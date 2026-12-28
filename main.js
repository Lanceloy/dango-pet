const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, Notification, shell, net, globalShortcut, powerMonitor, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { fileURLToPath } = require('url');
const cursorFollow = require('./web/engine/cursor-follow.js');
const displayLayout = require('./web/engine/display-layout.js');
const healthLog = require('./web/engine/health-log.js'); // R25 scrub + recovery guard
const shortcutRegistry = require('./shortcut-registry.js');
const { createGlobalInputHook } = require('./global-input-hook.js');
const { fetchFollowingSameOriginRedirects } = require('./hot-update-fetch.js');
const {
  BUNDLE_SCHEME, BUNDLE_MAX_TOTAL_BYTES,
  createVerifiedBundleStore, createBundleProtocolHandler,
  assertManifestIndexBinding
} = require('./hot-update-bundle.js');

// R85: verified hot-update bytes are served from main-process memory
// over a privileged standard scheme (see hot-update-bundle.js), so
// the renderer executes exactly the bytes whose SHA-256 was checked
// — no loadURL second fetch (TOCTOU), no HTTP-cache staleness, no
// on-disk cache to race or tamper with. Scheme privileges must be
// registered before app ready.
const verifiedBundles = createVerifiedBundleStore();
try {
  protocol.registerSchemesAsPrivileged([{
    scheme: BUNDLE_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }]);
} catch (err) {
  console.warn('[HotUpdate] bundle scheme registration failed:', err && err.message);
}

let mainWindow = null;
let tray = null;
let trayIcon = null;
let currentMode = 'local'; // 'remote' | 'local'
let isLoadingUI = false;
let alwaysOnTop = true;
let displayListenersBound = false;

const LOCAL_ENTRY = path.resolve(path.join(__dirname, 'web', 'index.html'));
const MAX_STORAGE_BYTES = 16 * 1024 * 1024; // 16 MB storage cap
const MAX_STORAGE_KEYS = 200;
const NOTIFY_MIN_INTERVAL_MS = 1500;
const NOTIFY_WINDOW_MS = 60 * 1000;
const NOTIFY_MAX_PER_WINDOW = 5;
const MOUSE_BLOCK_WATCHDOG_MS = 30 * 1000;

let lastNotifyAt = 0;
let notifyTimestamps = [];
let isIgnoringMouse = true;
let mouseBlockTimer = null;
let lastCursorPoint = null;
// Cursor polling (authoritative desktop cursor source; forwarded mousemove
// through the click-through window proved unreliable on Windows).
let cursorPollTimer = null;
let cursorPollState = { quiet: false, followEnabled: false };
let cursorLastScreenPoint = null;
let cursorLastSentPoint = null;
let cursorLastMoveAt = 0;
let cursorPollSeq = 0;
let cursorPollSentCount = 0;
let cursorPollLastDelayMs = cursorFollow.CONFIG.pollIdleMs;
let cursorSuspended = false;

// R60: volume-key reaction rides the observe-only global input hook
// (global-input-hook.js recognises VC_VOLUME_* and forwards kind
// only). The old Electron globalShortcut registration is retired:
// RegisterHotKey intercepted and swallowed system volume keys, so
// it could never be default-on. Nothing in this shell registers
// VolumeUp/VolumeDown/VolumeMute any more.

// R44 global shortcuts (Alt+T toolbox / Alt+Q quiet / Alt+M sound by
// default, the rest opt-in per row in the wardrobe). The renderer owns
// the desired state (bindings + per-action switches in its storage);
// this shell validates every sync request against the registry
// whitelist and owns the actual globalShortcut registrations, so they
// are released on hide / navigation / hang / quit and restored on
// show / responsive — a hidden pet never keeps swallowing keys in
// other apps. Registration conflicts (combo held by another app) are
// reported back per action, never retried silently. Changing this
// block or shortcut-registry.js requires repacking the EXE; the web
// layer degrades to focused-window keydown on shells without it.
const petShortcuts = shortcutRegistry.createShortcutRegistry({
  globalShortcut,
  warn: (what, accel, err) => console.warn('[Shortcuts]', what, accel, err && err.message),
  onAction: (actionId) => {
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
    try { mainWindow.webContents.send('shortcut-action', actionId); } catch (_) {}
  }
});
// True while a rebind capture in the renderer owns the keyboard: the
// combo being captured must reach the page, not fire the old action.
let shortcutCaptureSuspended = false;

function notifyShortcutsState(status) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('shortcuts-state', status || petShortcuts.getStatus());
    } catch (_) {}
  }
}

// Suspend = release every pet accelerator but remember the desired
// state; resume re-registers and tells the renderer the fresh
// per-action result (a combo may have been taken while hidden).
function suspendPetShortcuts(reason) {
  petShortcuts.suspend(reason);
}
function resumePetShortcuts() {
  if (shortcutCaptureSuspended) return;
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
  notifyShortcutsState(petShortcuts.resume());
}

// R50 global input hook (uiohook-napi), ON by default per Lance
// 2026-12-28: the pet reacts to typing/clicking/scrolling anywhere.
// Events are sanitized in global-input-hook.js before they reach IPC:
// key = timestamp only (never keycode), mouse = button only, wheel =
// direction only. Native load failure degrades to hookless running
// with the reason reported to the renderer settings row. The renderer
// owns the on/off preference and syncs it via set-global-input-enabled.
//
// R83 trust boundary: the native hook itself (not just reaction
// suppression) runs only while desired && visible && !quiet &&
// renderer alive && not power-suspended. One reconciler owns every
// start/stop transition; IPC/window/power handlers only update inputs
// and call it. Desired + quiet are mirrored into shell-prefs.json so
// an opted-out (or quiet) user does not get a hook-running window on
// every launch before the renderer syncs (Gemini neon-high review).
let globalInputDesired = true; // shell-prefs mirror applied after load
let globalInputQuiet = false;
let globalInputRendererSuspended = false;
let globalInputPowerSuspended = false;
let lastNotifiedGlobalInputState = '';
const globalInputHook = createGlobalInputHook({
  warn: (what, err) => console.warn('[GlobalInput]', what, err),
  onEvent: (ev) => {
    if (!globalInputDesired || globalInputQuiet) return;
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
    try { mainWindow.webContents.send('global-input', ev); } catch (_) {}
  }
});
function globalInputSuspendedReason() {
  if (!globalInputDesired) return null;
  if (globalInputPowerSuspended) return 'power';
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return 'hidden';
  if (globalInputQuiet) return 'quiet';
  if (globalInputRendererSuspended) return 'renderer';
  return null;
}
function globalInputState() {
  const st = globalInputHook.status();
  return {
    ok: st.available, enabled: globalInputDesired, available: st.available,
    running: st.running, suspended: globalInputSuspendedReason(), error: st.error
  };
}
function notifyGlobalInputState(force) {
  const state = globalInputState();
  const key = JSON.stringify(state);
  if (!force && key === lastNotifiedGlobalInputState) return state;
  lastNotifiedGlobalInputState = key;
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send('global-input-state', state); } catch (_) {}
  }
  return state;
}
function applyGlobalInputDesired() {
  // Serialized by construction: uiohook start/stop are synchronous and
  // idempotent in global-input-hook.js; every caller funnels here.
  if (globalInputDesired && !globalInputSuspendedReason()) globalInputHook.start();
  else globalInputHook.stop();
  return notifyGlobalInputState(false);
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function normalizeFsPath(p) {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

const LOCAL_ENTRY_NORM = normalizeFsPath(LOCAL_ENTRY);

// Load shell configuration
function loadShellConfig() {
  const cfgPath = path.join(__dirname, 'shell-config.json');
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    if (isPlainObject(parsed)) return parsed;
  } catch (_) {}
  return { shellVersion: '1.0.0', remoteUrl: '', fallbackToLocal: true, remoteTimeoutMs: 6000 };
}

const SHELL_CONFIG = loadShellConfig();
const DATA_FILE = path.join(app.getPath('userData'), 'pet-data.json');
const SHELL_PREFS_FILE = path.join(app.getPath('userData'), 'shell-prefs.json');

// R25 diagnostics log: the portable EXE has no visible console, so
// crashes used to leave no trace a user could attach to a report.
// Bounded by construction: one 512KB file + one rotated generation,
// scrubbed text only (health-log.scrubText), rare events only (startup,
// recovery, storage corruption, renderer-forwarded errors) — never a
// per-frame or per-poll firehose. Writes are best-effort and can never
// throw into the app.
const LOG_DIR = path.join(app.getPath('userData'), 'logs');
const LOG_FILE = path.join(LOG_DIR, 'dango.log');
const LOG_MAX_BYTES = 512 * 1024;
function writeHealthLog(level, source, message) {
  try {
    if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
    try {
      if (fs.statSync(LOG_FILE).size > LOG_MAX_BYTES) {
        fs.renameSync(LOG_FILE, LOG_FILE + '.1');
      }
    } catch (_) {}
    const lv = healthLog.LEVELS.includes(level) ? level : 'info';
    const src = String(source || 'main').replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 32);
    const line = new Date().toISOString() + ' ' + lv + ' ' + src + ' ' +
      healthLog.scrubText(message, 600) + '\n';
    fs.appendFileSync(LOG_FILE, line, 'utf-8');
  } catch (_) {}
}

// 读取外壳偏好（独立于渲染层 pet-data.json，损坏或读取失败时回退默认）
// R24: prefs also carry followCursorDisplay (default OFF; old files
// without the flag keep the manual display choice exactly as before).
function loadShellPrefs() {
  const fallback = {
    displayId: null, followCursorDisplay: false,
    globalInputEnabled: true, quietMode: false, lastVerifiedVersion: null
  };
  try {
    if (!fs.existsSync(SHELL_PREFS_FILE)) return fallback;
    const parsed = JSON.parse(fs.readFileSync(SHELL_PREFS_FILE, 'utf-8'));
    if (!isPlainObject(parsed)) {
      console.warn('[Display] Invalid shell-prefs.json, falling back to default display');
      return fallback;
    }
    return {
      displayId: (typeof parsed.displayId === 'number' && Number.isFinite(parsed.displayId))
        ? parsed.displayId : null,
      followCursorDisplay: parsed.followCursorDisplay === true,
      // R83 mirrors: default ON only when never recorded; an explicit
      // opt-out / quiet must hold from process start, before renderer sync.
      globalInputEnabled: parsed.globalInputEnabled !== false,
      quietMode: parsed.quietMode === true,
      lastVerifiedVersion: (typeof parsed.lastVerifiedVersion === 'string'
        && /^\d{8}-\d{6}$/.test(parsed.lastVerifiedVersion))
        ? parsed.lastVerifiedVersion : null
    };
  } catch (err) {
    console.warn('[Display] Failed to read shell-prefs.json:', err.message);
    return fallback;
  }
}

function saveShellPrefs() {
  try {
    const dir = path.dirname(SHELL_PREFS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${SHELL_PREFS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({
      displayId: preferredDisplayId, followCursorDisplay,
      globalInputEnabled: globalInputDesired, quietMode: globalInputQuiet,
      lastVerifiedVersion
    }, null, 2), 'utf-8');
    fs.renameSync(tmp, SHELL_PREFS_FILE);
    return true;
  } catch (err) {
    console.warn('[Display] Failed to save shell-prefs.json:', err.message);
    return false;
  }
}

const shellPrefs = loadShellPrefs();
let preferredDisplayId = shellPrefs.displayId;
let followCursorDisplay = shellPrefs.followCursorDisplay;
globalInputDesired = shellPrefs.globalInputEnabled;
globalInputQuiet = shellPrefs.quietMode;
let lastVerifiedVersion = shellPrefs.lastVerifiedVersion;
// Display the follow mode currently parks on; never overwrites the
// manual preference, so turning follow off returns to the chosen screen.
let followDisplayId = null;
let followDisplayState = { candidateId: null, candidateSince: 0, lastSwitchAt: 0 };

function getPrimaryDisplaySafe() {
  try {
    return screen.getPrimaryDisplay() || null;
  } catch (err) {
    console.warn('[Display] getPrimaryDisplay failed:', err.message);
    return null;
  }
}

function getAllDisplaysSafe() {
  try {
    const list = screen.getAllDisplays();
    if (Array.isArray(list) && list.length > 0) return list;
  } catch (err) {
    console.warn('[Display] getAllDisplays failed:', err.message);
  }
  const primary = getPrimaryDisplaySafe();
  return primary ? [primary] : [];
}

// 目标显示器：偏好 id 仍在线则用它，否则回退主屏（不抹掉偏好，重连自动回去）
function getTargetDisplay() {
  const displays = getAllDisplaysSafe();
  if (followCursorDisplay && followDisplayId !== null) {
    const followed = displays.find((d) => d && d.id === followDisplayId);
    if (followed) return followed;
  }
  if (preferredDisplayId !== null) {
    const matched = displays.find((d) => d && d.id === preferredDisplayId);
    if (matched) return matched;
  }
  return getPrimaryDisplaySafe() || displays[0] || null;
}

// 统一建窗与同步的 bounds：workArea 宽/高各减 1px（防 Windows DWM 全屏遮挡判定），最小 1 防极端值
function getDisplayWindowBounds(display) {
  const area = (display && (display.workArea || display.bounds)) || null;
  if (!area) return null;
  const x = Number.isFinite(area.x) ? Math.round(area.x) : 0;
  const y = Number.isFinite(area.y) ? Math.round(area.y) : 0;
  const width = Math.max(1, (Number.isFinite(area.width) ? Math.round(area.width) : 1) - 1);
  const height = Math.max(1, (Number.isFinite(area.height) ? Math.round(area.height) : 1) - 1);
  return { x, y, width, height };
}

function getActualDisplayId(displays) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      const winBounds = typeof mainWindow.getBounds === 'function' ? mainWindow.getBounds() : null;
      if (winBounds && typeof screen.getDisplayMatching === 'function') {
        const matched = screen.getDisplayMatching(winBounds);
        if (matched && typeof matched.id === 'number' && displays.some((d) => d && d.id === matched.id)) {
          return matched.id;
        }
      }
    } catch (err) {
      console.warn('[Display] getDisplayMatching failed:', err.message);
    }
  }
  const target = getTargetDisplay();
  return target ? target.id : null;
}

function syncWindowBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const target = getTargetDisplay();
  const bounds = getDisplayWindowBounds(target);
  if (!bounds) return null;
  try {
    mainWindow.setBounds(bounds);
  } catch (err) {
    console.warn('[Display] setBounds failed:', err.message);
  }
  return target;
}

function formatDisplayLabel(display, isPrimary, indexNum) {
  const size = (display && (display.size || display.bounds || display.workArea)) || {};
  const scale = (display && Number.isFinite(display.scaleFactor) && display.scaleFactor > 0)
    ? display.scaleFactor
    : 1;
  const w = Math.round((Number(size.width) || 0) * scale);
  const h = Math.round((Number(size.height) || 0) * scale);
  const res = (w > 0 && h > 0) ? `（${w}×${h}）` : '';
  return isPrimary ? `主显示器${res}` : `显示器 ${indexNum}${res}`;
}

function selectDisplay(displayId) {
  if (typeof displayId !== 'number' || !Number.isFinite(displayId)) return;
  preferredDisplayId = displayId;
  // An explicit manual choice wins over follow mode.
  followCursorDisplay = false;
  followDisplayId = null;
  saveShellPrefs();
  syncWindowBounds();
  rebuildTrayMenu();
}

function setFollowCursorDisplay(enabled) {
  followCursorDisplay = Boolean(enabled);
  if (!followCursorDisplay) {
    followDisplayId = null;
    followDisplayState = { candidateId: null, candidateSince: 0, lastSwitchAt: 0 };
    syncWindowBounds(); // back to the manually preferred display
  }
  saveShellPrefs();
  rebuildTrayMenu();
}

// R24 follow-the-cursor's-display: evaluated on the existing cursor
// poll (no new timer). The pure decision dwells 1.2s on the other
// display and cools down 3s between switches; quiet mode never jumps.
function maybeFollowCursorDisplay(screenPoint) {
  if (!followCursorDisplay) return;
  let cursorDisplayId = null;
  try {
    const near = typeof screen.getDisplayNearestPoint === 'function'
      ? screen.getDisplayNearestPoint(screenPoint) : null;
    if (near && typeof near.id === 'number') cursorDisplayId = near.id;
  } catch (_) {}
  const displays = getAllDisplaysSafe();
  const decision = displayLayout.nextFollowDisplay(followDisplayState, {
    enabled: followCursorDisplay,
    quiet: Boolean(cursorPollState && cursorPollState.quiet),
    cursorDisplayId,
    currentDisplayId: getActualDisplayId(displays),
    now: Date.now()
  });
  followDisplayState = decision.state;
  if (decision.switchTo !== null && decision.switchTo !== undefined) {
    followDisplayId = decision.switchTo;
    syncWindowBounds();
    rebuildTrayMenu();
  }
}

function buildDisplaySubmenu() {
  const displays = getAllDisplaysSafe();
  if (displays.length === 0) {
    return [{ label: '未检测到显示器', enabled: false }];
  }
  const primary = getPrimaryDisplaySafe();
  const primaryId = primary ? primary.id : null;
  const actualId = getActualDisplayId(displays);

  // 主显示器置顶，其余按系统顺序编号为 2、3…
  const ordered = primaryId !== null
    ? [
        ...displays.filter((d) => d && d.id === primaryId),
        ...displays.filter((d) => d && d.id !== primaryId)
      ]
    : displays.filter(Boolean);

  let nonPrimaryNum = primaryId !== null ? 2 : 1;
  const items = ordered.map((d) => {
    const isPrimary = primaryId !== null && d.id === primaryId;
    const idx = isPrimary ? 1 : nonPrimaryNum++;
    return {
      label: formatDisplayLabel(d, isPrimary, idx),
      type: 'radio',
      checked: d.id === actualId,
      click: () => selectDisplay(d.id)
    };
  });
  if (ordered.length > 1) {
    items.push({ type: 'separator' });
    items.push({
      label: '跟随光标所在屏（停留1秒后跟过去）',
      type: 'checkbox',
      checked: followCursorDisplay,
      click: (item) => setFollowCursorDisplay(Boolean(item && item.checked))
    });
  }
  return items;
}

function handleDisplayChange() {
  if (followDisplayId !== null &&
      !getAllDisplaysSafe().some((d) => d && d.id === followDisplayId)) {
    followDisplayId = null; // unplugged: fall back to preferred/primary
  }
  syncWindowBounds();
  rebuildTrayMenu();
}

function bindDisplayListeners() {
  if (displayListenersBound) return;
  if (!screen || typeof screen.on !== 'function') return;
  displayListenersBound = true;
  screen.on('display-metrics-changed', handleDisplayChange);
  screen.on('display-added', handleDisplayChange);
  screen.on('display-removed', handleDisplayChange);
}

// Parse and validate HTTPS-only remoteUrl once
const REMOTE_URL_INFO = (() => {
  const raw = typeof SHELL_CONFIG.remoteUrl === 'string' ? SHELL_CONFIG.remoteUrl.trim() : '';
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') {
      console.warn('[Security] Ignoring non-HTTPS remoteUrl:', u.protocol);
      return null;
    }
    return { href: u.href, origin: u.origin };
  } catch (_) {
    console.warn('[Security] Ignoring invalid remoteUrl');
    return null;
  }
})();

const ALLOWED_REMOTE_ORIGIN = REMOTE_URL_INFO ? REMOTE_URL_INFO.origin : null;

function isAllowedAppUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_) {
    return false;
  }
  if (parsed.protocol === 'file:') {
    try {
      return normalizeFsPath(fileURLToPath(parsed)) === LOCAL_ENTRY_NORM;
    } catch (_) {
      return false;
    }
  }
  if (parsed.protocol === 'https:' && ALLOWED_REMOTE_ORIGIN) {
    return parsed.origin === ALLOWED_REMOTE_ORIGIN;
  }
  // R85: the verified-bundle entry page (exact retained version).
  // Subresource URLs under the scheme are not app pages and never
  // trusted IPC senders.
  if (parsed.protocol === `${BUNDLE_SCHEME}:`) {
    return verifiedBundles.isTrustedEntryUrl(rawUrl);
  }
  return false;
}

function isSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

function isTrustedIpcSender(event) {
  if (!event || !mainWindow || mainWindow.isDestroyed()) return false;
  if (event.sender !== mainWindow.webContents) return false;
  const frame = event.senderFrame;
  if (!frame) return false;
  if (mainWindow.webContents.mainFrame && frame !== mainWindow.webContents.mainFrame) return false;
  return isAllowedAppUrl(frame.url);
}

function setWindowIgnoreMouse(win, ignore) {
  if (!win || win.isDestroyed()) return;
  const next = Boolean(ignore);
  const changed = isIgnoringMouse !== next;
  isIgnoringMouse = next;
  // R42: shell-forced flips (watchdog/hide/hang/navigation) must reach
  // the renderer, whose deduped cache otherwise desyncs and clicks
  // pass through forever. Renderer re-syncs from its cursor point.
  if (changed && win.webContents && !win.webContents.isDestroyed()) {
    try { win.webContents.send('ignore-mouse-state', next); } catch (_) {}
  }
  // R84: the renderer heartbeat resends the same value every 1.5s
  // (R42 desync defence). If the shell state already matches, skip
  // the OS setIgnoreMouseEvents call — it can invalidate the
  // transparent window's composition on Windows. A shell-forced
  // flip makes `changed` true, so resync still lands. The mouse-
  // block watchdog is still re-armed below on the unchanged path.
  if (!changed && next) return;
  if (next) {
    if (mouseBlockTimer) {
      clearTimeout(mouseBlockTimer);
      mouseBlockTimer = null;
    }
    win.setIgnoreMouseEvents(true, { forward: true });
    return;
  }

  if (changed) win.setIgnoreMouseEvents(false);
  if (mouseBlockTimer) clearTimeout(mouseBlockTimer);
  try {
    lastCursorPoint = screen.getCursorScreenPoint();
  } catch (_) {
    lastCursorPoint = null;
  }
  // Failsafe: if window stays unfocused with mouse-ignore disabled and cursor idle, restore click-through
  const checkWatchdog = () => {
    mouseBlockTimer = null;
    if (!mainWindow || mainWindow.isDestroyed() || isIgnoringMouse) return;
    let moved = false;
    try {
      const cur = screen.getCursorScreenPoint();
      if (lastCursorPoint && (cur.x !== lastCursorPoint.x || cur.y !== lastCursorPoint.y)) {
        moved = true;
      }
      lastCursorPoint = cur;
    } catch (_) {}
    if (!mainWindow.isFocused() && !moved) {
      console.warn('[Security] Resetting stuck set-ignore-mouse(false) to click-through');
      setWindowIgnoreMouse(mainWindow, true);
      return;
    }
    mouseBlockTimer = setTimeout(checkWatchdog, MOUSE_BLOCK_WATCHDOG_MS);
  };
  mouseBlockTimer = setTimeout(checkWatchdog, MOUSE_BLOCK_WATCHDOG_MS);
}

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
    }
  });
}

function backupCorruptDataFile() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      fs.copyFileSync(DATA_FILE, `${DATA_FILE}.corrupt.${Date.now()}`);
      writeHealthLog('error', 'storage', 'pet-data.json unreadable; corrupt copy kept');
      // R25: keep only the newest 3 corrupt copies — a persistently
      // corrupt store used to mint a fresh full-size copy every launch.
      const dir = path.dirname(DATA_FILE);
      const prefix = path.basename(DATA_FILE) + '.corrupt.';
      const copies = fs.readdirSync(dir)
        .filter((name) => name.startsWith(prefix))
        .sort();
      for (const stale of copies.slice(0, Math.max(0, copies.length - 3))) {
        try { fs.unlinkSync(path.join(dir, stale)); } catch (_) {}
      }
    }
  } catch (_) {}
}

// Persistent local JSON storage helpers (shared across online/offline modes)
// R48: last-good backup. A corrupt pet-data.json used to reset ALL
// progress to {} (only a .corrupt copy was kept for forensics). Every
// successful write now rotates the previous good file to .bak first;
// a corrupt/missing primary recovers from .bak instead of empty.
const DATA_BAK_FILE = DATA_FILE + '.bak';
const DATA_BAK_MAX_BYTES = 8 * 1024 * 1024;
function tryReadPetDataFile(file) {
  const stat = fs.statSync(file);
  if (stat.size > MAX_STORAGE_BYTES) throw new Error('exceeds size limit: ' + stat.size);
  const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
  if (!isPlainObject(parsed)) throw new Error('root is not an object');
  return parsed;
}
function readPetData() {
  if (!fs.existsSync(DATA_FILE)) {
    try {
      const recovered = tryReadPetDataFile(DATA_BAK_FILE);
      writeHealthLog('warn', 'storage', 'pet-data.json missing; recovered from .bak');
      return recovered;
    } catch (_) {
      return {};
    }
  }
  try {
    return tryReadPetDataFile(DATA_FILE);
  } catch (err) {
    console.error('[Storage] Failed to read pet-data.json:', err);
    backupCorruptDataFile();
    try {
      const recovered = tryReadPetDataFile(DATA_BAK_FILE);
      writeHealthLog('warn', 'storage', 'pet-data.json corrupt; recovered from .bak');
      return recovered;
    } catch (_) {
      return {};
    }
  }
}
function rotatePetDataBackup() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    if (fs.statSync(DATA_FILE).size > DATA_BAK_MAX_BYTES) return;
    // Never rotate a corrupt primary over a good backup (first save
    // after a corrupt boot would poison .bak with the bad bytes).
    tryReadPetDataFile(DATA_FILE);
    const bakTmp = DATA_BAK_FILE + '.tmp';
    fs.copyFileSync(DATA_FILE, bakTmp);
    fs.renameSync(bakTmp, DATA_BAK_FILE);
  } catch (_) { /* backup is best-effort; primary write still proceeds */ }
}

function writePetData(data) {
  if (!isPlainObject(data)) {
    console.warn('[Storage] Rejected non-object storage payload');
    return false;
  }
  const keys = Object.keys(data);
  if (keys.length > MAX_STORAGE_KEYS) {
    console.warn('[Storage] Rejected storage payload with too many keys:', keys.length);
    return false;
  }
  for (const k of keys) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype' || k.length > 128) {
      console.warn('[Storage] Rejected unsafe storage key:', k);
      return false;
    }
  }
  let serialized;
  try {
    serialized = JSON.stringify(data, null, 2);
  } catch (err) {
    console.error('[Storage] Failed to serialize pet-data:', err);
    return false;
  }
  if (typeof serialized !== 'string') return false;
  const byteLen = Buffer.byteLength(serialized, 'utf-8');
  if (byteLen > MAX_STORAGE_BYTES) {
    console.warn('[Storage] Rejected oversized storage payload:', byteLen);
    return false;
  }
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, serialized, 0, 'utf-8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    rotatePetDataBackup();
    fs.renameSync(tmp, DATA_FILE);
    return true;
  } catch (err) {
    console.error('[Storage] Failed to write pet-data.json:', err);
    return false;
  }
}

// Procedurally generate a 16x16 pixel cowboy red panda tray icon
function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    buf[idx] = b;
    buf[idx + 1] = g;
    buf[idx + 2] = r;
    buf[idx + 3] = a;
  };
  for (let x = 2; x <= 13; x++) setPx(x, 4, 140, 82, 40);
  for (let x = 4; x <= 11; x++) {
    setPx(x, 3, 140, 82, 40);
    setPx(x, 2, 181, 113, 61);
  }
  setPx(7, 3, 246, 201, 69);
  setPx(8, 3, 246, 201, 69);
  for (let y = 5; y <= 13; y++) {
    for (let x = 3; x <= 12; x++) {
      if ((y === 5 || y === 13) && (x === 3 || x === 12)) continue;
      setPx(x, y, 216, 90, 38);
    }
  }
  for (let y = 8; y <= 11; y++) {
    setPx(3, y, 255, 247, 235);
    setPx(4, y, 255, 247, 235);
    setPx(11, y, 255, 247, 235);
    setPx(12, y, 255, 247, 235);
  }
  for (let x = 6; x <= 9; x++) {
    setPx(x, 10, 255, 247, 235);
    setPx(x, 11, 255, 247, 235);
  }
  setPx(5, 8, 30, 18, 13);
  setPx(10, 8, 30, 18, 13);
  setPx(7, 10, 30, 18, 13);
  setPx(8, 10, 30, 18, 13);
  for (let x = 4; x <= 11; x++) setPx(x, 14, 217, 56, 58);

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

// R12 audit P1: hot-update fetches previously buffered the whole response
// with no size cap — a compromised or misconfigured origin could stream
// unbounded bytes into the main process at startup (OOM / stall before the
// local fallback ever runs). Every fetch now streams with a hard cap and
// aborts the moment the cap is exceeded. Caps are generous vs today's
// bundle (index ~7KB, version.json ~6KB, largest file pet-engine ~311KB).
const FETCH_CAP_HTML_BYTES = 512 * 1024;
const FETCH_CAP_MANIFEST_BYTES = 256 * 1024;
const FETCH_CAP_FILE_BYTES = 4 * 1024 * 1024;

async function readBodyCapped(res, maxBytes) {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Response too large (${declared} > ${maxBytes} bytes)`);
  }
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch (_) {}
        throw new Error(`Response too large (> ${maxBytes} bytes)`);
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) {
    throw new Error(`Response too large (${buf.length} > ${maxBytes} bytes)`);
  }
  return buf;
}

async function fetchHttpsText(url, timeoutMs, maxBytes = FETCH_CAP_HTML_BYTES) {
  const fetchFn = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : global.fetch;
  if (typeof fetchFn !== 'function') throw new Error('fetch unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Platform follows redirects, final URL same-origin validated (CF 307s /index.html -> /);
    // cross-origin/downgrade hops throw. See hot-update-fetch.js.
    const res = await fetchFollowingSameOriginRedirects(fetchFn, url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentType = String(res.headers.get('content-type') || '');
    const text = (await readBodyCapped(res, maxBytes)).toString('utf-8');
    return { contentType, text };
  } finally {
    clearTimeout(timer);
  }
}

// Byte-exact variant for manifest hash checks (text decoding would corrupt
// binary assets such as PNG sprite sheets).
async function fetchHttpsBytes(url, timeoutMs, maxBytes = FETCH_CAP_FILE_BYTES) {
  const fetchFn = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : global.fetch;
  if (typeof fetchFn !== 'function') throw new Error('fetch unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Platform follows redirects, final URL same-origin validated (CF 307s /index.html -> /);
    // cross-origin/downgrade hops throw. See hot-update-fetch.js.
    const res = await fetchFollowingSameOriginRedirects(fetchFn, url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await readBodyCapped(res, maxBytes);
  } finally {
    clearTimeout(timer);
  }
}

function compareShellVersions(a, b) {
  const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

// P0-7 signed manifest (R83 staged enforcement — see README):
// release manifest = web/version.json carrying
//   { version, minShellVersion, indexSha256, files: {relPath: sha256hex},
//     signature: base64 Ed25519 over canonicalManifestPayload() }
// Enforced NOW (cloud manifest already satisfies all of it, so the
// existing hot-update path keeps working): a manifest must be present,
// carry a timestamp version + indexSha256 + a non-empty per-file hash
// table, every hash must verify, and the version must not roll back
// below the bundled bundle (or below the last signature-verified
// version, once signing is on). Signature enforcement itself stays
// staged: no production keypair exists yet (owner custody decision),
// the deployed cloud manifest is unsigned, and flipping
// requireSignedManifest before the cloud serves signed manifests
// would pin every new EXE to its local bundle. Until then hashes are
// same-origin integrity-against-accidents, NOT a trust root, and the
// preflight/loadURL TOCTOU was closed in R85 (verified bytes are
// retained and served from memory over dango-bundle://; see
// hot-update-bundle.js). 接入步骤见 README「热更新签名」。
// Decision matrix (Gemini neon-high review, R83): no pinned key +
// signed manifest -> allow with warning (rejecting adds no security,
// an attacker strips the field, and it would self-DoS intermediate
// EXEs the day the cloud starts signing); pinned key + bad signature
// -> reject even in transition; pinned key + unsigned -> allow with
// warning until requireSignedManifest flips; required + no key ->
// reject (misconfigured build, fail closed).
function canonicalManifestPayload(manifest) {
  // R39: payload also covers minShellVersion + indexSha256 (previously
  // unsigned update-behaviour fields), and the sorted table is rebuilt on a
  // null-prototype object so a "__proto__" path cannot silently vanish.
  // Byte-identical to scripts/sign-manifest.mjs (golden-vector test-locked).
  const files = (manifest && isPlainObject(manifest.files)) ? manifest.files : {};
  const sorted = Object.create(null);
  Object.keys(files).sort().forEach((k) => { sorted[k] = files[k]; });
  return JSON.stringify({
    version: String((manifest && manifest.version) || ''),
    minShellVersion: String((manifest && manifest.minShellVersion) || ''),
    indexSha256: String((manifest && manifest.indexSha256) || ''),
    files: sorted
  });
}

function pinnedUpdatePublicKeys(config) {
  const cfg = config || SHELL_CONFIG;
  const keys = [];
  if (Array.isArray(cfg.updatePublicKeyPems)) {
    cfg.updatePublicKeyPems.forEach((pem) => {
      if (typeof pem === 'string' && pem.trim()) keys.push(pem.trim());
    });
  }
  // Legacy single-key field stays honoured (rotation overlap: pin the
  // next key in the array while the current one still signs).
  if (typeof cfg.updatePublicKeyPem === 'string' && cfg.updatePublicKeyPem.trim()) {
    keys.push(cfg.updatePublicKeyPem.trim());
  }
  return keys;
}

function verifyManifestSignature(manifest, config) {
  const cfg = config || SHELL_CONFIG;
  const pems = pinnedUpdatePublicKeys(cfg);
  const required = cfg.requireSignedManifest === true;
  const sig = (manifest && typeof manifest.signature === 'string') ? manifest.signature.trim() : '';
  if (pems.length === 0) {
    if (required) throw new Error('Signed manifest required but no update public key pinned in shell-config');
    return { checked: false, reason: sig ? 'unverifiable-no-pinned-key' : 'not-configured' };
  }
  if (!sig) {
    if (required) throw new Error('Remote manifest is unsigned');
    return { checked: false, reason: 'unsigned-transition' };
  }
  // R39: strict base64 of exactly 64 bytes (Node's decoder silently
  // ignores junk characters and bad padding otherwise).
  if (!/^[A-Za-z0-9+/]{86}==$/.test(sig)) {
    throw new Error('Remote manifest signature is not strict base64 of 64 bytes');
  }
  const payload = Buffer.from(canonicalManifestPayload(manifest), 'utf-8');
  const sigBytes = Buffer.from(sig, 'base64');
  let lastError = null;
  for (const pem of pems) {
    try {
      if (crypto.verify(null, payload, crypto.createPublicKey(pem), sigBytes)) {
        return { checked: true, valid: true };
      }
    } catch (err) { lastError = err; }
  }
  if (lastError) throw new Error(`Manifest signature verification error: ${lastError.message}`);
  throw new Error('Remote manifest signature mismatch');
}

const MANIFEST_VERSION_RE = /^\d{8}-\d{6}$/;

// R83: shape + anti-rollback gate for the remote manifest. Pure (the
// floor is passed in) so tests can drive it without Electron. The
// floor is max(bundled version, last signature-verified version);
// equal is allowed (same-version reload), older is a rollback and
// falls back to the local bundle. Intentional rollback of a bad
// release re-publishes the old content under a NEWER timestamp.
function validateRemoteManifest(manifest, floorVersion) {
  if (!isPlainObject(manifest)) throw new Error('Remote manifest is not an object');
  const version = typeof manifest.version === 'string' ? manifest.version.trim() : '';
  if (!MANIFEST_VERSION_RE.test(version)) {
    throw new Error(`Remote manifest version is not a publish timestamp: ${version || '(missing)'}`);
  }
  if (typeof manifest.indexSha256 !== 'string'
      || !/^[a-f0-9]{64}$/.test(manifest.indexSha256.trim().toLowerCase())) {
    throw new Error('Remote manifest indexSha256 missing or invalid');
  }
  if (!isPlainObject(manifest.files) || Object.keys(manifest.files).length === 0) {
    throw new Error('Remote manifest files table missing or empty');
  }
  if (typeof floorVersion === 'string' && MANIFEST_VERSION_RE.test(floorVersion)
      && version < floorVersion) {
    throw new Error(`Remote manifest version ${version} rolls back below ${floorVersion}; using local bundle`);
  }
  return version;
}

let localBundleVersionCache; // undefined = unread, null = unreadable
function readLocalBundleVersion() {
  if (localBundleVersionCache !== undefined) return localBundleVersionCache;
  try {
    const parsed = JSON.parse(fs.readFileSync(
      path.join(__dirname, 'web', 'version.json'), 'utf-8'));
    localBundleVersionCache = (parsed && typeof parsed.version === 'string'
      && MANIFEST_VERSION_RE.test(parsed.version.trim()))
      ? parsed.version.trim() : null;
  } catch (_) { localBundleVersionCache = null; }
  return localBundleVersionCache;
}

// R39: was 64 while the bundle grew to 73 files — every remote manifest
// was rejected and users silently fell back to the local bundle. 256 keeps
// a hard DoS bound with headroom; tests lock manifest count < this cap.
const MANIFEST_MAX_FILES = 256;
const MANIFEST_PATH_RE = /^[A-Za-z0-9._\/-]+$/;

// Verify every file listed in the manifest against its SHA-256 by fetching
// it from the same origin. Caps count, rejects path traversal / absolute /
// cross-origin entries. Throws on any mismatch (caller falls back local).
// R85: the verified bytes are RETAINED and returned — they are what the
// renderer will execute, served from memory (hot-update-bundle.js).
// A total-size cap bounds the retained map (per-file/count caps alone
// allowed 256 x 4MiB); it is checked on decompressed bytes as read.
async function verifyManifestFiles(manifest, timeoutMs) {
  const files = (manifest && isPlainObject(manifest.files)) ? manifest.files : null;
  // R83: a manifest without a hash table verifies nothing; that is a
  // failed check (local fallback), not a skipped one.
  if (!files) throw new Error('Remote manifest files table missing');
  const entries = Object.entries(files);
  if (entries.length === 0) throw new Error('Remote manifest files table empty');
  if (entries.length > MANIFEST_MAX_FILES) {
    throw new Error(`Remote manifest lists too many files (${entries.length})`);
  }
  // R12 audit P1: per-file timeouts alone allowed ~9 batches x 5s of
  // invisible startup stall on a hanging origin before local fallback.
  // One overall deadline bounds the whole verification; expiry throws and
  // the caller falls back to the intact local bundle.
  const deadlineMs = Date.now() + Math.min(20000, Math.max(timeoutMs * 2, 10000));
  const verifiedFiles = new Map();
  let totalBytes = 0;
  const verifyOne = async ([relPath, expectedRaw]) => {
    const expected = typeof expectedRaw === 'string' ? expectedRaw.trim().toLowerCase() : '';
    if (!/^[a-f0-9]{64}$/.test(expected)) {
      throw new Error(`Remote manifest has invalid hash for ${relPath}`);
    }
    if (!MANIFEST_PATH_RE.test(relPath) || relPath.includes('..') || relPath.startsWith('/')) {
      throw new Error(`Remote manifest has unsafe path ${relPath}`);
    }
    // CF assets canonicalizes /index.html -> / with a 307; fetch the
    // directory root directly for index entries (hash is over the same
    // bytes). Other .html entries rely on same-origin redirect following.
    const fetchPath = relPath === 'index.html' ? ''
      : relPath.endsWith('/index.html') ? relPath.slice(0, -'index.html'.length)
      : relPath;
    const fileUrl = new URL(fetchPath, REMOTE_URL_INFO.href);
    if (fileUrl.origin !== ALLOWED_REMOTE_ORIGIN) {
      throw new Error(`Remote manifest path escapes origin: ${relPath}`);
    }
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) {
      throw new Error('Remote manifest verification exceeded overall deadline');
    }
    fileUrl.searchParams.set('t', String(Date.now()));
    const bytes = await fetchHttpsBytes(fileUrl.href, Math.min(timeoutMs, 5000, remainingMs));
    const actual = crypto.createHash('sha256').update(bytes).digest('hex');
    if (actual !== expected) {
      throw new Error(`Remote file SHA-256 mismatch: ${relPath}`);
    }
    totalBytes += bytes.length;
    if (totalBytes > BUNDLE_MAX_TOTAL_BYTES) {
      throw new Error(`Remote bundle too large (> ${BUNDLE_MAX_TOTAL_BYTES} bytes total)`);
    }
    verifiedFiles.set(relPath, bytes);
  };
  // Bounded parallelism: sequential fetches could stall startup on a slow
  // CDN; unbounded would hammer it. Batches of 6 keep both in check.
  for (let i = 0; i < entries.length; i += 6) {
    await Promise.all(entries.slice(i, i + 6).map(verifyOne));
  }
  return { checked: true, count: entries.length, files: verifiedFiles, totalBytes };
}

// Remote-first loader (HTTPS-only + integrity) with automatic local
// offline fallback. Integrity state (P0-7/R83 + R85): mandatory
// manifest + shape/anti-rollback gate + per-file hash checks + CSP
// narrowed in web/index.html; signature verification staged until
// the owner pins a key and the cloud serves signed manifests.
// R85 closed the preflight/loadURL TOCTOU: the hash-verified bytes
// are retained in memory and served to the renderer over
// dango-bundle:// (hot-update-bundle.js), so executed bytes are the
// verified bytes — no second network fetch, no HTTP-cache staleness,
// no disk cache. Any failure falls back to the intact bundled local
// web (never a brick, never an unverified second load; next launch
// retries remote). Offline stale-bundle loading is deliberately not
// enabled: the in-memory bundle dies with the process.
let lastLoadStartedAt = 0;
const LOAD_MIN_INTERVAL_MS = 3000;

// Dev-only escape hatch: absent from shipped shell-config AND inert
// in packaged builds, so a user-writable config can never enable it.
function allowUnverifiedRemoteDev() {
  return SHELL_CONFIG.allowUnverifiedRemote === true && !app.isPackaged;
}

async function loadPetUI(force) {
  if (!mainWindow || mainWindow.isDestroyed() || isLoadingUI) return;
  // R12 audit P2: renderer IPC (reload-app / check-hot-update) could loop
  // full reloads; isLoadingUI only serializes, it does not rate-limit.
  // R25 recovery passes force=true: its own guard (max 3 reloads per
  // 10 minutes, health-log.recoveryDecision) is the rate limit there,
  // and a crash 1s after load must not be swallowed by this interval.
  const nowMs = Date.now();
  if (!force && lastLoadStartedAt && nowMs - lastLoadStartedAt < LOAD_MIN_INTERVAL_MS) return;
  lastLoadStartedAt = nowMs;
  isLoadingUI = true;
  const fallbackToLocal = SHELL_CONFIG.fallbackToLocal !== false;
  const timeoutMs = Math.max(1500, Math.min(30000, Number(SHELL_CONFIG.remoteTimeoutMs) || 6000));

  try {
    setWindowIgnoreMouse(mainWindow, true);

    if (REMOTE_URL_INFO) {
      const sep = REMOTE_URL_INFO.href.includes('?') ? '&' : '?';
      const targetUrl = `${REMOTE_URL_INFO.href}${sep}t=${Date.now()}`;
      let pendingBundleVersion = null;
      try {
        // Release manifest (version.json): R83 mandatory, R85 fetched
        // FIRST — the manifest drives verification, and the verified
        // index bytes (not a separate preflight fetch) are what runs.
        // allowUnverifiedRemote is a dev-only escape hatch (see
        // allowUnverifiedRemoteDev), never active in shipped builds.
        let manifest = null;
        try {
          const verUrl = new URL('version.json', REMOTE_URL_INFO.href);
          verUrl.searchParams.set('t', String(Date.now()));
          if (verUrl.origin === ALLOWED_REMOTE_ORIGIN) {
            const verRes = await fetchHttpsText(verUrl.href, Math.min(timeoutMs, 3000), FETCH_CAP_MANIFEST_BYTES);
            const parsed = JSON.parse(verRes.text);
            if (isPlainObject(parsed)) manifest = parsed;
          }
        } catch (manifestErr) {
          if (!allowUnverifiedRemoteDev()) throw manifestErr;
          console.warn('[HotUpdate] Manifest fetch failed, allowUnverifiedRemote dev override:', manifestErr.message);
        }

        let entryUrl;
        if (manifest) {
          const floorVersion = [readLocalBundleVersion(), lastVerifiedVersion]
            .filter((v) => typeof v === 'string' && MANIFEST_VERSION_RE.test(v))
            .sort().pop() || null;
          const remoteVersion = validateRemoteManifest(manifest, floorVersion);
          if (typeof manifest.minShellVersion === 'string' && manifest.minShellVersion.trim()) {
            const shellVer = String(SHELL_CONFIG.shellVersion || '0');
            if (compareShellVersions(shellVer, manifest.minShellVersion.trim()) < 0) {
              throw new Error(`Remote bundle requires shell >= ${manifest.minShellVersion} (running ${shellVer}); using local bundle, download the new EXE`);
            }
          }
          const sigState = verifyManifestSignature(manifest);
          if (!sigState.checked) {
            console.warn('[HotUpdate] Manifest signature not verified:', sigState.reason);
          }
          // The executed index must be the checked index.
          assertManifestIndexBinding(manifest);
          const pinnedSha = typeof SHELL_CONFIG.integritySha256 === 'string'
            ? SHELL_CONFIG.integritySha256.trim().toLowerCase()
            : '';
          if (pinnedSha && (!/^[a-f0-9]{64}$/.test(pinnedSha)
              || manifest.indexSha256.trim().toLowerCase() !== pinnedSha)) {
            throw new Error('Remote HTML SHA-256 mismatch against shell-config');
          }
          const verified = await verifyManifestFiles(manifest, timeoutMs);
          // Marker check on the verified index bytes themselves.
          const indexHtml = verified.files.get('index.html').toString('utf-8');
          if (!indexHtml.includes('id="stage"') || !indexHtml.includes('engine/pet-engine.js')) {
            throw new Error('Remote HTML failed integrity marker check');
          }
          // High-water mark advances ONLY on a signature-verified
          // manifest: an unsigned-era attacker must not poison it with
          // a far-future version and DoS hot updates after they leave.
          if (sigState.checked && (!lastVerifiedVersion || remoteVersion > lastVerifiedVersion)) {
            lastVerifiedVersion = remoteVersion;
            saveShellPrefs();
          }
          // Publish the verified bytes as the active bundle BEFORE
          // loadURL: the renderer mounts during load and queries
          // get-shell-info / subresources immediately.
          pendingBundleVersion = remoteVersion;
          entryUrl = verifiedBundles.setActive(remoteVersion, verified.files);
        } else if (allowUnverifiedRemoteDev()) {
          // Dev-only: no manifest, load the origin directly as before
          // R83. Unreachable in packaged builds.
          const { contentType, text: html } = await fetchHttpsText(targetUrl, timeoutMs);
          if (!/text\/html/i.test(contentType)) {
            throw new Error(`Unexpected content-type: ${contentType}`);
          }
          if (!html.includes('id="stage"') || !html.includes('engine/pet-engine.js')) {
            throw new Error('Remote HTML failed integrity marker check');
          }
          entryUrl = targetUrl;
        } else {
          throw new Error('Remote manifest unavailable; using local bundle');
        }

        // Set mode BEFORE loadURL: renderer mounts during load and queries
        // get-shell-info immediately; assigning after loadURL resolves made
        // the toolbox label race and stick on the previous mode (local).
        currentMode = 'remote';
        let loadTimer = null;
        try {
          await Promise.race([
            mainWindow.loadURL(entryUrl),
            new Promise((_, reject) => {
              loadTimer = setTimeout(() => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                  try { mainWindow.webContents.stop(); } catch (_) {}
                }
                reject(new Error('Remote load timeout'));
              }, timeoutMs);
            })
          ]);
        } finally {
          if (loadTimer) clearTimeout(loadTimer);
        }

        return;
      } catch (err) {
        console.warn('[HotUpdate] Remote load failed:', err.message);
        // A bundle that failed to load must not stay trusted/served.
        // (A previously running bundle of another version is kept
        // until the local fallback below replaces its page.)
        if (pendingBundleVersion
            && verifiedBundles.activeVersion() === pendingBundleVersion) {
          verifiedBundles.remove(pendingBundleVersion);
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          try { mainWindow.webContents.stop(); } catch (_) {}
        }
        if (!fallbackToLocal) return;
      }
    }
    currentMode = 'local';
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadFile(LOCAL_ENTRY);
    }
  } finally {
    isLoadingUI = false;
  }
}


function getCursorDiagnostics() {
  let bounds = null;
  let scaleFactor = 1;
  try {
    if (mainWindow && !mainWindow.isDestroyed()) bounds = mainWindow.getContentBounds();
    const display = bounds && typeof screen.getDisplayMatching === 'function'
      ? screen.getDisplayMatching(bounds) : getTargetDisplay();
    if (display && Number.isFinite(display.scaleFactor)) scaleFactor = display.scaleFactor;
  } catch (_) {}
  return {
    running: cursorPollTimer !== null,
    suspended: cursorSuspended,
    quiet: cursorPollState.quiet,
    followEnabled: cursorPollState.followEnabled,
    pollDelayMs: cursorPollLastDelayMs,
    sentCount: cursorPollSentCount,
    lastPoint: cursorLastSentPoint,
    windowBounds: bounds,
    scaleFactor
  };
}

function scheduleCursorPoll(delayMs) {
  if (cursorPollTimer) clearTimeout(cursorPollTimer);
  cursorPollLastDelayMs = delayMs;
  cursorPollTimer = setTimeout(runCursorPoll, delayMs);
  if (cursorPollTimer && typeof cursorPollTimer.unref === 'function') cursorPollTimer.unref();
}

function runCursorPoll() {
  cursorPollTimer = null;
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents || mainWindow.webContents.isDestroyed()) return;
  const visible = mainWindow.isVisible();
  const now = Date.now();
  if (visible && !cursorSuspended) {
    try {
      const screenPoint = screen.getCursorScreenPoint();
      if (!cursorLastScreenPoint || screenPoint.x !== cursorLastScreenPoint.x || screenPoint.y !== cursorLastScreenPoint.y) {
        cursorLastScreenPoint = { x: screenPoint.x, y: screenPoint.y };
        cursorLastMoveAt = now;
      }
      maybeFollowCursorDisplay(screenPoint);
      const bounds = mainWindow.getContentBounds();
      const point = cursorFollow.screenToWindowPoint(screenPoint, bounds);
      if (point && cursorFollow.shouldSendCursor(cursorLastSentPoint, point)) {
        cursorLastSentPoint = point;
        cursorPollSeq += 1;
        cursorPollSentCount += 1;
        mainWindow.webContents.send('cursor-position', {
          x: point.x, y: point.y, inside: point.inside, seq: cursorPollSeq
        });
      }
    } catch (err) {
      console.warn('[CursorPoll] poll failed:', err && err.message);
    }
  }
  scheduleCursorPoll(cursorFollow.nextPollDelay({
    visible,
    suspended: cursorSuspended,
    quiet: cursorPollState.quiet,
    followEnabled: cursorPollState.followEnabled,
    stillMs: cursorLastMoveAt ? now - cursorLastMoveAt : 0
  }));
}

function startCursorPolling() {
  if (cursorPollTimer) return;
  cursorLastMoveAt = Date.now();
  scheduleCursorPoll(cursorFollow.CONFIG.pollActiveMs);
}

function stopCursorPolling() {
  if (cursorPollTimer) clearTimeout(cursorPollTimer);
  cursorPollTimer = null;
}

// R25 crash recovery: a dead/hung renderer used to leave a transparent
// click-through ghost (mouse restored, pet gone, no reload, no log).
// Recovery reloads the UI with backoff under the shared guard; when the
// guard budget is spent we stop retrying and leave the tray as the
// manual escape hatch instead of reload-looping forever.
let recoveryHistory = [];
let unresponsiveTimer = null;
function scheduleRecovery(reason) {
  writeHealthLog('error', 'recovery', 'renderer failure: ' + reason);
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const decision = healthLog.recoveryDecision(recoveryHistory, Date.now());
  recoveryHistory = decision.history;
  if (!decision.allowed) {
    writeHealthLog('error', 'recovery',
      'auto-reload budget spent (' + decision.reloadsInWindow +
      ' in 10min); tray reload remains available');
    return;
  }
  recoveryHistory.push(Date.now());
  writeHealthLog('warn', 'recovery',
    'auto-reload in ' + decision.delayMs + 'ms (attempt ' +
    (decision.reloadsInWindow + 1) + '/' + healthLog.RECOVERY.maxReloads + ')');
  setTimeout(() => { loadPetUI(true); }, decision.delayMs);
}

// A main-process throw used to kill the pet with an OS dialog and no
// trace. Storage writes are atomic (tmp+fsync+rename) and the status
// server is isolated, so the deliberate choice for a desktop pet is:
// log it, reload the UI under the same guard, keep the tray alive.
// (Not a general licence to ignore bugs — every occurrence is logged.)
process.on('uncaughtException', (err) => {
  writeHealthLog('error', 'main', 'uncaughtException: ' + (err && err.message));
  scheduleRecovery('uncaughtException');
});
process.on('unhandledRejection', (reason) => {
  writeHealthLog('error', 'main',
    'unhandledRejection: ' + ((reason && reason.message) || String(reason)));
});
app.on('child-process-gone', (_event, details) => {
  writeHealthLog('warn', 'main',
    'child-process-gone: ' + ((details && details.type) || '?') + ' ' +
    ((details && details.reason) || ''));
});

function createWindow() {
  const initialBounds = getDisplayWindowBounds(getTargetDisplay()) || { x: 0, y: 0, width: 800, height: 600 };

  mainWindow = new BrowserWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    // 宽或高少 1px（视觉完全无感），防止 Windows DWM 判定为全屏遮挡窗口而掐断底层视频渲染
    width: initialBounds.width,
    height: initialBounds.height,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setAlwaysOnTop(true, 'floating');
  try { mainWindow.webContents.setZoomFactor(1); } catch (_) {}
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  setWindowIgnoreMouse(mainWindow, true);

  // Audit P0: deny renderer permissions by default. In particular
  // clipboard-read must never let renderer code read back clipboard
  // content placed there by main-process copy actions.
  // clipboard-sanitized-write stays allowed for the share-card PNG copy;
  // paste import uses the paste event, which needs no permission.
  try {
    const ses = mainWindow.webContents.session;
    ses.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'clipboard-sanitized-write');
    });
    ses.setPermissionCheckHandler((_wc, permission) => permission === 'clipboard-sanitized-write');
  } catch (_) {}

  // Enforce HTTPS-only network requests inside the Electron session (block plaintext HTTP)
  mainWindow.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    if (details.url && /^http:\/\//i.test(details.url)) {
      console.warn('[Security] Blocked plaintext HTTP request:', details.url);
      callback({ cancel: true });
      return;
    }
    callback({ cancel: false });
  });

  // Security guard: exact origin match for HTTPS remoteUrl or exact local web/index.html only
  mainWindow.webContents.on('will-navigate', (event, navUrl) => {
    if (isAllowedAppUrl(navUrl)) return;
    event.preventDefault();
    if (isSafeExternalUrl(navUrl)) shell.openExternal(navUrl);
  });

  mainWindow.webContents.on('will-redirect', (event, navUrl) => {
    if (isAllowedAppUrl(navUrl)) return;
    console.warn('[Security] Blocked disallowed redirect:', navUrl);
    event.preventDefault();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Restore click-through whenever navigation restarts, the window
  // hides, or the renderer hangs/crashes.
  mainWindow.webContents.on('did-start-navigation', () => {
    setWindowIgnoreMouse(mainWindow, true);
    // Reload: release pet shortcuts until the new renderer syncs its
    // desired state (an old web build that never syncs stays clean).
    shortcutCaptureSuspended = false;
    suspendPetShortcuts('navigation');
    // R83: no renderer = no sensing; the new renderer re-syncs its
    // preference (set-global-input-enabled clears this) after boot.
    globalInputRendererSuspended = true;
    applyGlobalInputDesired();
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    setWindowIgnoreMouse(mainWindow, true);
    shortcutCaptureSuspended = false;
    suspendPetShortcuts('renderer-gone');
    globalInputRendererSuspended = true;
    applyGlobalInputDesired();
    const reason = (details && details.reason) || 'unknown';
    if (reason !== 'clean-exit') scheduleRecovery('render-process-gone:' + reason);
  });
  mainWindow.on('unresponsive', () => {
    setWindowIgnoreMouse(mainWindow, true);
    suspendPetShortcuts('unresponsive');
    globalInputRendererSuspended = true;
    applyGlobalInputDesired();
    writeHealthLog('warn', 'recovery', 'renderer unresponsive; watching 15s');
    // A GC pause or a heavy GIF encode can trip 'unresponsive' briefly;
    // only a sustained hang earns a reload.
    if (unresponsiveTimer) clearTimeout(unresponsiveTimer);
    unresponsiveTimer = setTimeout(() => {
      unresponsiveTimer = null;
      scheduleRecovery('unresponsive-15s');
    }, 15000);
  });
  mainWindow.on('responsive', () => {
    if (unresponsiveTimer) { clearTimeout(unresponsiveTimer); unresponsiveTimer = null; }
    resumePetShortcuts();
    globalInputRendererSuspended = false;
    applyGlobalInputDesired();
  });
  mainWindow.on('hide', () => {
    setWindowIgnoreMouse(mainWindow, true);
    // Hidden pet = no global keys held hostage; tray/second-instance
    // brings it back and 'show' re-registers the desired set.
    suspendPetShortcuts('hidden');
    // R83: hidden pet does not sense input at all (native hook stops,
    // cursor poll already gates on visibility).
    applyGlobalInputDesired();
  });
  mainWindow.on('show', () => {
    resumePetShortcuts();
    cursorLastMoveAt = Date.now();
    scheduleCursorPoll(cursorFollow.CONFIG.pollActiveMs);
    applyGlobalInputDesired();
  });
  mainWindow.on('closed', () => {
    if (mouseBlockTimer) {
      clearTimeout(mouseBlockTimer);
      mouseBlockTimer = null;
    }
    petShortcuts.dispose();
    stopCursorPolling();
  });

  loadPetUI();
  startCursorPolling();
  bindDisplayListeners();
}

function sendToPet(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.webContents.send(channel, payload);
  }
}

// R61 autostart: default OFF, never set without the user asking
// (tray checkbox or Settings toggle, same login item either way).
// Portable builds run from a temporary unpack dir; register the real
// portable EXE path.
function autoLaunchExePath() {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}
function getAutoLaunch() {
  try {
    return Boolean(app.getLoginItemSettings({ path: autoLaunchExePath() }).openAtLogin);
  } catch (_) { return false; }
}
function setAutoLaunch(openAtLogin) {
  try {
    app.setLoginItemSettings({ openAtLogin: Boolean(openAtLogin), path: autoLaunchExePath() });
  } catch (_) {}
  rebuildTrayMenu();
  return getAutoLaunch();
}

function rebuildTrayMenu() {
  if (!tray || (typeof tray.isDestroyed === 'function' && tray.isDestroyed())) return;

  const openAtLogin = getAutoLaunch();

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '始终置顶',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: (item) => {
        alwaysOnTop = Boolean(item.checked);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setAlwaysOnTop(alwaysOnTop, alwaysOnTop ? 'screen-saver' : 'normal');
        }
      }
    },
    {
      label: '显示 / 隐藏桌宠',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isVisible()) mainWindow.hide();
        else mainWindow.show();
      }
    },
    {
      label: '打开工具箱 / 换装',
      click: () => sendToPet('toggle-toolbox')
    },
    {
      label: '宠物缩放大小',
      submenu: [
        { label: '75%（迷你）', click: () => sendToPet('set-scale', 0.75) },
        { label: '100%（标准）', click: () => sendToPet('set-scale', 1.0) },
        { label: '125%（偏大）', click: () => sendToPet('set-scale', 1.25) },
        { label: '150%（超大）', click: () => sendToPet('set-scale', 1.5) }
      ]
    },
    {
      label: '显示器',
      submenu: buildDisplaySubmenu()
    },
    {
      label: '重置位置到中央',
      click: () => sendToPet('reset-pet')
    },
    { type: 'separator' },
    {
      label: '检查热更新 / 重载',
      click: () => loadPetUI()
    },
    {
      label: '打开日志文件夹',
      click: () => {
        try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch (_) {}
        shell.openPath(LOG_DIR);
      }
    },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: openAtLogin,
      click: (item) => { setAutoLaunch(item.checked); }
    },
    { type: 'separator' },
    {
      label: '退出桌宠',
      click: () => app.quit()
    }
  ]);

  tray.setContextMenu(contextMenu);
}

function createTray() {
  if (tray && !(typeof tray.isDestroyed === 'function' && tray.isDestroyed())) {
    rebuildTrayMenu();
    return;
  }
  trayIcon = createTrayIcon();
  tray = new Tray(trayIcon);
  tray.setToolTip('像素桌宠 · 团子');
  rebuildTrayMenu();
  tray.on('double-click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
}

// IPC Handlers (all validate trusted main-frame sender)
ipcMain.on('set-ignore-mouse', (event, ignore) => {
  if (!isTrustedIpcSender(event)) return;
  if (typeof ignore !== 'boolean') return;
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  if (!win.isVisible()) {
    setWindowIgnoreMouse(win, true);
    return;
  }
  setWindowIgnoreMouse(win, ignore);
});

ipcMain.handle('storage-load', (event) => {
  if (!isTrustedIpcSender(event)) return {};
  return readPetData();
});

ipcMain.handle('storage-save', (event, data) => {
  if (!isTrustedIpcSender(event)) return false;
  return writePetData(data);
});

ipcMain.on('storage-save-sync', (event, data) => {
  if (!isTrustedIpcSender(event)) {
    event.returnValue = false;
    return;
  }
  event.returnValue = writePetData(data);
});

function shellInfoFor(event) {
  // Actual load source is authoritative: derive from the sender frame URL
  // so the label can never disagree with where the UI really came from.
  let mode = currentMode;
  try {
    const url = event && event.senderFrame && event.senderFrame.url;
    if (typeof url === 'string') {
      if (/^https:/i.test(url)) mode = 'remote';
      // R85: verified-bundle pages are remote mode even though the
      // bytes are served from main-process memory, not the network.
      else if (verifiedBundles.isTrustedEntryUrl(url)) mode = 'remote';
      else if (/^file:/i.test(url)) mode = 'local';
    }
  } catch (_) {}
  return {
    shellVersion: String(SHELL_CONFIG.shellVersion || '1.0.0'),
    mode,
    hasRemote: Boolean(ALLOWED_REMOTE_ORIGIN),
    // R44: this shell registers global shortcuts; older shells omit
    // the flag (and the preload bridge), so the web layer falls back
    // to focused-window keydown and says so in the settings rows.
    globalShortcuts: true,
    // R50: this shell can run the global input hook; older shells omit
    // the flag (and the preload bridge), so the web layer shows the
    // settings row as desktop-shell-upgrade-required instead of lying.
    globalInput: true,
    // R61: Settings can read/write the autostart login item.
    autoLaunch: true
  };
}

ipcMain.handle('get-shell-info', (event) => {
  if (!isTrustedIpcSender(event)) return null;
  return shellInfoFor(event);
});

// Toolbox "检查更新" and tray "检查热更新 / 重载" share this exact path.
ipcMain.handle('check-hot-update', async (event) => {
  if (!isTrustedIpcSender(event)) return null;
  await loadPetUI();
  // Sender frame may still be the pre-reload page; trust the loader result.
  return {
    shellVersion: String(SHELL_CONFIG.shellVersion || '1.0.0'),
    mode: currentMode,
    hasRemote: Boolean(ALLOWED_REMOTE_ORIGIN)
  };
});

// R85: renderer update poller version probe. The remote page no
// longer lives on the HTTPS origin (verified bytes are served over
// dango-bundle://), so its relative version.json fetch would hit the
// bundle store, and a cross-origin fetch would face CORS. The shell
// fetches the manifest instead (same capped, same-origin-redirect-
// validated path as loadPetUI) and returns only display fields.
// Read-only: this never advances the anti-rollback high-water mark
// and never loads anything; applying an update still goes through
// loadPetUI's full verification. 60s result cache + in-flight dedupe
// bound IPC-driven fetch rate.
let remoteVersionCache = { at: 0, value: null };
let remoteVersionInFlight = null;
const REMOTE_VERSION_CACHE_MS = 60000;
ipcMain.handle('get-remote-version-info', async (event) => {
  if (!isTrustedIpcSender(event)) return null;
  if (!REMOTE_URL_INFO) return null;
  const nowMs = Date.now();
  if (nowMs - remoteVersionCache.at < REMOTE_VERSION_CACHE_MS) {
    return remoteVersionCache.value;
  }
  if (remoteVersionInFlight) return remoteVersionInFlight;
  remoteVersionInFlight = (async () => {
    try {
      const verUrl = new URL('version.json', REMOTE_URL_INFO.href);
      verUrl.searchParams.set('t', String(Date.now()));
      if (verUrl.origin !== ALLOWED_REMOTE_ORIGIN) return null;
      const timeoutMs = Math.max(1500, Math.min(30000, Number(SHELL_CONFIG.remoteTimeoutMs) || 6000));
      const verRes = await fetchHttpsText(verUrl.href, Math.min(timeoutMs, 8000), FETCH_CAP_MANIFEST_BYTES);
      const parsed = JSON.parse(verRes.text);
      if (!isPlainObject(parsed) || typeof parsed.version !== 'string' || !parsed.version.trim()) {
        return null;
      }
      return {
        version: parsed.version.trim().slice(0, 64),
        note: typeof parsed.note === 'string' ? parsed.note.slice(0, 200) : '',
        minShellVersion: (typeof parsed.minShellVersion === 'string' && parsed.minShellVersion.trim())
          ? parsed.minShellVersion.trim().slice(0, 32) : null
      };
    } catch (_) {
      return null;
    }
  })();
  try {
    const value = await remoteVersionInFlight;
    remoteVersionCache = { at: Date.now(), value };
    return value;
  } finally {
    remoteVersionInFlight = null;
  }
});

ipcMain.on('notify', (event, payload) => {
  if (!isTrustedIpcSender(event)) return;
  if (!Notification.isSupported()) return;
  if (!isPlainObject(payload)) return;

  const now = Date.now();
  notifyTimestamps = notifyTimestamps.filter((ts) => now - ts < NOTIFY_WINDOW_MS);
  if (now - lastNotifyAt < NOTIFY_MIN_INTERVAL_MS || notifyTimestamps.length >= NOTIFY_MAX_PER_WINDOW) {
    console.warn('[Security] Rate-limited notify IPC');
    return;
  }
  lastNotifyAt = now;
  notifyTimestamps.push(now);

  const cleanText = (val, maxLen, fallback) => {
    if (typeof val !== 'string') return fallback;
    const s = val.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
    return s || fallback;
  };
  const title = cleanText(payload.title, 100, '像素桌宠提醒');
  const body = cleanText(payload.body, 300, '');
  new Notification({ title, body, icon: trayIcon || undefined }).show();
});

// R44: renderer syncs its desired shortcut state (boot, rebind, clear,
// toggle, reset, capture suspend/resume). Trusted main-frame sender
// only; the registry re-validates action whitelist + binding format
// and rejects a malformed request whole, leaving the previous
// registration set untouched. Returns per-action state so conflicts
// are shown in the settings rows, never silent.
ipcMain.handle('sync-shortcuts', (event, payload) => {
  if (!isTrustedIpcSender(event)) return { ok: false, error: 'untrusted-sender' };
  const clean = shortcutRegistry.sanitizeShortcutRequest(payload);
  if (!clean.ok) {
    return Object.assign({ ok: false, error: 'invalid-request' }, petShortcuts.getStatus());
  }
  shortcutCaptureSuspended = clean.captureSuspended;
  const visible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
  const status = petShortcuts.sync(clean.entries, {
    active: visible && !shortcutCaptureSuspended,
    reason: shortcutCaptureSuspended ? 'capture' : 'hidden'
  });
  return Object.assign({ ok: true }, status);
});

// R50: renderer syncs its global-input preference (default ON in the
// renderer storage; shell also defaults ON until first sync). Trusted
// main-frame sender only. Returns availability so a missing native
// module shows as degraded in settings, never as silently-on.
ipcMain.handle('set-global-input-enabled', (event, enabled) => {
  if (!isTrustedIpcSender(event)) return { ok: false, enabled: false, available: false, running: false, error: 'untrusted-sender' };
  if (typeof enabled !== 'boolean') return Object.assign(globalInputState(), { ok: false, error: 'invalid' });
  globalInputDesired = enabled;
  globalInputRendererSuspended = false; // a syncing renderer is alive
  saveShellPrefs(); // R83 mirror: opt-out holds from next process start
  return applyGlobalInputDesired();
});

// R61: Settings autostart toggle shares the tray login item. Trusted
// main-frame sender only; old shells omit the bridge and the web layer
// points at the tray instead of pretending.
ipcMain.handle('get-auto-launch', (event) => {
  if (!isTrustedIpcSender(event)) return { ok: false, openAtLogin: null };
  return { ok: true, openAtLogin: getAutoLaunch() };
});
ipcMain.handle('set-auto-launch', (event, enabled) => {
  if (!isTrustedIpcSender(event)) return { ok: false, openAtLogin: null };
  if (typeof enabled !== 'boolean') return { ok: false, openAtLogin: getAutoLaunch() };
  return { ok: true, openAtLogin: setAutoLaunch(enabled) };
});

ipcMain.on('cursor-poll-state', (event, payload) => {
  if (!isTrustedIpcSender(event)) return;
  const clean = cursorFollow.sanitizePollState(payload);
  if (!clean) return;
  cursorPollState = clean;
  // R83: quiet stops the native hook, not just reactions. Mirror +
  // reconcile only on change (this IPC also fires on follow toggles).
  if (globalInputQuiet !== clean.quiet) {
    globalInputQuiet = clean.quiet;
    saveShellPrefs();
    applyGlobalInputDesired();
  }
  // Wake promptly when follow turns on / quiet turns off.
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    scheduleCursorPoll(cursorFollow.CONFIG.pollActiveMs);
  }
});

ipcMain.handle('get-cursor-diagnostics', (event) => {
  if (!isTrustedIpcSender(event)) return null;
  return getCursorDiagnostics();
});

// R25: renderer-forwarded diagnostics (window errors, loop failures).
// Untrusted input: whitelist level, pattern-clean source, scrub + cap
// the message, and rate-limit so a broken renderer cannot fill the disk.
let healthReportTimestamps = [];
ipcMain.on('report-health', (event, payload) => {
  if (!isTrustedIpcSender(event)) return;
  if (!isPlainObject(payload)) return;
  const nowMs = Date.now();
  healthReportTimestamps = healthReportTimestamps.filter((t) => nowMs - t < 60000);
  if (healthReportTimestamps.length >= 30) return;
  healthReportTimestamps.push(nowMs);
  writeHealthLog(
    healthLog.LEVELS.includes(payload.level) ? payload.level : 'info',
    typeof payload.source === 'string' ? payload.source : 'renderer',
    typeof payload.message === 'string' ? payload.message : '');
});

ipcMain.on('reload-app', (event) => {
  if (!isTrustedIpcSender(event)) return;
  loadPetUI();
});

// R48: remote bundle loaded its HTML but a sub-resource failed (partial
// deploy / CDN propagation), leaving only a startup-error banner whose
// retry reloads the same broken remote. Renderer bootstrap failure in
// remote mode asks the shell to load the bundled local UI instead —
// zero-disturbance recovery, pet keeps working on the last shipped web.
let localFallbackUsedAt = 0;
ipcMain.on('load-local-fallback', (event) => {
  if (!isTrustedIpcSender(event)) return;
  if (currentMode !== 'remote') return;
  const nowMs = Date.now();
  if (nowMs - localFallbackUsedAt < 60000) return;
  localFallbackUsedAt = nowMs;
  writeHealthLog('warn', 'hot-update', 'remote bootstrap failed; loading local bundle');
  currentMode = 'local';
  // R85: the remote bundle is deemed broken; stop serving/trusting it.
  verifiedBundles.clear();
  if (mainWindow && !mainWindow.isDestroyed()) {
    setWindowIgnoreMouse(mainWindow, true);
    mainWindow.loadFile(LOCAL_ENTRY).catch((err) => {
      writeHealthLog('error', 'hot-update', 'local fallback load failed: ' + (err && err.message));
    });
  }
});

ipcMain.on('quit-app', (event) => {
  if (!isTrustedIpcSender(event)) return;
  app.quit();
});

// 关闭外壳 GPU 硬件加速，彻底避免与 Chrome/Edge 的硬件视频叠加层 (MPO) 冲突导致黑屏
// （2D 像素桌宠纯软渲染占用极低，还能顺便省下 50~100MB 内存）
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

app.whenReady().then(() => {
  // R85: serve hash-verified bundle bytes from memory. Registered
  // before createWindow/loadPetUI so the first remote load resolves.
  try {
    protocol.handle(BUNDLE_SCHEME, createBundleProtocolHandler(verifiedBundles));
  } catch (err) {
    // Without the handler every remote load fails closed to the
    // bundled local web in loadPetUI; never brick startup.
    console.warn('[HotUpdate] bundle protocol handler failed:', err && err.message);
    writeHealthLog('warn', 'hot-update', 'bundle protocol handler failed; remote loads will fall back local');
  }
  writeHealthLog('info', 'main',
    'start shell=' + String(SHELL_CONFIG.shellVersion || '?') +
    ' platform=' + process.platform + ' arch=' + process.arch +
    ' electron=' + process.versions.electron);
  try {
    // R83: sleep/lock stops the native hook; wake reconciles with a
    // fresh start (also recovers from silent OS unhook on resume).
    const onPowerSuspend = () => {
      cursorSuspended = true;
      globalInputPowerSuspended = true;
      applyGlobalInputDesired();
    };
    powerMonitor.on('suspend', onPowerSuspend);
    powerMonitor.on('lock-screen', onPowerSuspend);
    const onWake = () => {
      cursorSuspended = false;
      cursorLastMoveAt = Date.now();
      globalInputPowerSuspended = false;
      applyGlobalInputDesired();
    };
    powerMonitor.on('resume', onWake);
    powerMonitor.on('unlock-screen', onWake);
  } catch (_) {}
  createWindow();
  createTray();
  // R50: global input hook defaults ON; renderer preference syncs over
  // IPC right after boot and can turn it off. Load failure is logged
  // and reported, never fatal.
  applyGlobalInputDesired();
});

app.on('will-quit', () => {
  try { globalInputHook.stop(); } catch (_) {}
  try { petShortcuts.dispose(); } catch (_) {}
  try {
    globalShortcut.unregisterAll();
  } catch (err) {
    console.warn('[Shortcuts] unregisterAll failed on will-quit:', err && err.message);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
