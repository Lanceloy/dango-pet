const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, Notification, shell, net, globalShortcut, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { fileURLToPath } = require('url');
const cursorFollow = require('./web/engine/cursor-follow.js');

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

// Media-key subset for pet volume reaction (opt-in only; renderer defaults to OFF).
// WARNING (key-swallowing risk): Electron globalShortcut uses Win32 RegisterHotKey / OS global hotkeys,
// which can intercept and swallow system VolumeUp/VolumeDown/VolumeMute default behavior on Windows/Linux.
// Must be verified on real hardware; therefore shortcuts are ONLY registered when the user explicitly
// enables the setting, unregistered immediately when toggled off, and never retried on registration failure.
const VOLUME_KEY_ACCELS = [
  { accel: 'VolumeUp', kind: 'up' },
  { accel: 'VolumeDown', kind: 'down' },
  { accel: 'VolumeMute', kind: 'mute' }
];
const registeredVolumeAccels = new Set();
// P1-4: user's opt-in intent, remembered across hide/show. Keys are only
// actually registered while the window is visible and responsive.
let volumeKeysDesired = false;

function unregisterVolumeKeys() {
  for (const accel of Array.from(registeredVolumeAccels)) {
    try {
      globalShortcut.unregister(accel);
    } catch (err) {
      console.warn('[VolumeKeys] Failed to unregister', accel, err && err.message);
    }
    registeredVolumeAccels.delete(accel);
  }
}

function registerVolumeKeys() {
  const registered = [];
  const failed = [];
  for (const entry of VOLUME_KEY_ACCELS) {
    if (registeredVolumeAccels.has(entry.accel)) {
      registered.push(entry.accel);
      continue;
    }
    let ok = false;
    try {
      ok = Boolean(globalShortcut.register(entry.accel, () => {
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
          mainWindow.webContents.send('volume-key', entry.kind);
        }
      }));
    } catch (err) {
      console.warn('[VolumeKeys] Register threw for', entry.accel, err && err.message);
      ok = false;
    }
    if (ok) {
      registeredVolumeAccels.add(entry.accel);
      registered.push(entry.accel);
    } else {
      console.warn('[VolumeKeys] Failed to register globalShortcut (no retry):', entry.accel);
      failed.push(entry.accel);
    }
  }
  // P1-13: partial registration is failure, not success.
  return { ok: failed.length === 0 && registered.length === VOLUME_KEY_ACCELS.length, registered, failed };
}

function notifyVolumeKeysState(res) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('volume-keys-state', {
        ok: Boolean(res && res.ok),
        registered: (res && res.registered) || [],
        failed: (res && res.failed) || []
      });
    } catch (_) {}
  }
}

// Re-register after show/responsive if the user opted in; report failure to
// the renderer so its switch can roll back with a reason (P1-4 + P1-13).
function restoreVolumeKeysIfDesired() {
  if (!volumeKeysDesired) return;
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
  const res = registerVolumeKeys();
  if (!res.ok) {
    unregisterVolumeKeys();
    volumeKeysDesired = false;
    notifyVolumeKeysState(res);
  }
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

// 读取外壳偏好（独立于渲染层 pet-data.json，损坏或读取失败时回退默认）
function loadPreferredDisplayId() {
  try {
    if (!fs.existsSync(SHELL_PREFS_FILE)) return null;
    const raw = fs.readFileSync(SHELL_PREFS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (isPlainObject(parsed) && typeof parsed.displayId === 'number' && Number.isFinite(parsed.displayId)) {
      return parsed.displayId;
    }
    console.warn('[Display] Invalid shell-prefs.json, falling back to default display');
    return null;
  } catch (err) {
    console.warn('[Display] Failed to read shell-prefs.json:', err.message);
    return null;
  }
}

function savePreferredDisplayId(displayId) {
  try {
    const dir = path.dirname(SHELL_PREFS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${SHELL_PREFS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ displayId }, null, 2), 'utf-8');
    fs.renameSync(tmp, SHELL_PREFS_FILE);
    return true;
  } catch (err) {
    console.warn('[Display] Failed to save shell-prefs.json:', err.message);
    return false;
  }
}

let preferredDisplayId = loadPreferredDisplayId();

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
  savePreferredDisplayId(displayId);
  syncWindowBounds();
  rebuildTrayMenu();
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
  return ordered.map((d) => {
    const isPrimary = primaryId !== null && d.id === primaryId;
    const idx = isPrimary ? 1 : nonPrimaryNum++;
    return {
      label: formatDisplayLabel(d, isPrimary, idx),
      type: 'radio',
      checked: d.id === actualId,
      click: () => selectDisplay(d.id)
    };
  });
}

function handleDisplayChange() {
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
  isIgnoringMouse = next;
  if (next) {
    if (mouseBlockTimer) {
      clearTimeout(mouseBlockTimer);
      mouseBlockTimer = null;
    }
    win.setIgnoreMouseEvents(true, { forward: true });
    return;
  }

  win.setIgnoreMouseEvents(false);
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
    }
  } catch (_) {}
}

// Persistent local JSON storage helpers (shared across online/offline modes)
function readPetData() {
  try {
    if (!fs.existsSync(DATA_FILE)) return {};
    const stat = fs.statSync(DATA_FILE);
    if (stat.size > MAX_STORAGE_BYTES) {
      console.error('[Storage] pet-data.json exceeds size limit:', stat.size);
      backupCorruptDataFile();
      return {};
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      console.error('[Storage] pet-data.json root is not an object');
      backupCorruptDataFile();
      return {};
    }
    return parsed;
  } catch (err) {
    console.error('[Storage] Failed to read pet-data.json:', err);
    backupCorruptDataFile();
    return {};
  }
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

async function fetchHttpsText(url, timeoutMs) {
  const fetchFn = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : global.fetch;
  if (typeof fetchFn !== 'function') throw new Error('fetch unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { redirect: 'error', cache: 'no-store', signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentType = String(res.headers.get('content-type') || '');
    const text = await res.text();
    return { contentType, text };
  } finally {
    clearTimeout(timer);
  }
}

// Byte-exact variant for manifest hash checks (text decoding would corrupt
// binary assets such as PNG sprite sheets).
async function fetchHttpsBytes(url, timeoutMs) {
  const fetchFn = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : global.fetch;
  if (typeof fetchFn !== 'function') throw new Error('fetch unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { redirect: 'error', cache: 'no-store', signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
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

// P0-7 signed-manifest skeleton (NOT yet enforced — no key pinned yet):
// release manifest = web/version.json carrying
//   { version, minShellVersion, indexSha256, files: {relPath: sha256hex},
//     signature: base64 Ed25519 over canonicalManifestPayload() }
// Once shell-config.json pins updatePublicKeyPem and requireSignedManifest
// is true, an unsigned/tampered manifest falls back to the local bundle.
// Until then per-file hashes (when present) still catch partial/corrupt
// deploys, but they are same-origin self-attestation, NOT a trust root.
// Server/release接入步骤见 README「热更新签名接入（发布侧待办）」。
function canonicalManifestPayload(manifest) {
  const files = (manifest && isPlainObject(manifest.files)) ? manifest.files : {};
  const sorted = {};
  Object.keys(files).sort().forEach((k) => { sorted[k] = files[k]; });
  return JSON.stringify({ version: String(manifest.version || ''), files: sorted });
}

function verifyManifestSignature(manifest) {
  const pem = typeof SHELL_CONFIG.updatePublicKeyPem === 'string'
    ? SHELL_CONFIG.updatePublicKeyPem.trim()
    : '';
  const required = SHELL_CONFIG.requireSignedManifest === true;
  if (!pem) {
    if (required) throw new Error('Signed manifest required but no update public key pinned in shell-config');
    return { checked: false, reason: 'not-configured' };
  }
  const sig = (manifest && typeof manifest.signature === 'string') ? manifest.signature.trim() : '';
  if (!sig) {
    if (required) throw new Error('Remote manifest is unsigned');
    return { checked: false, reason: 'unsigned' };
  }
  let ok = false;
  try {
    ok = crypto.verify(
      null,
      Buffer.from(canonicalManifestPayload(manifest), 'utf-8'),
      crypto.createPublicKey(pem),
      Buffer.from(sig, 'base64')
    );
  } catch (err) {
    throw new Error(`Manifest signature verification error: ${err.message}`);
  }
  if (!ok) throw new Error('Remote manifest signature mismatch');
  return { checked: true, valid: true };
}

const MANIFEST_MAX_FILES = 64;
const MANIFEST_PATH_RE = /^[A-Za-z0-9._\/-]+$/;

// Verify every file listed in the manifest against its SHA-256 by fetching
// it from the same origin. Caps count, rejects path traversal / absolute /
// cross-origin entries. Throws on any mismatch (caller falls back local).
async function verifyManifestFiles(manifest, timeoutMs) {
  const files = (manifest && isPlainObject(manifest.files)) ? manifest.files : null;
  if (!files) return { checked: false, count: 0 };
  const entries = Object.entries(files);
  if (entries.length === 0) return { checked: false, count: 0 };
  if (entries.length > MANIFEST_MAX_FILES) {
    throw new Error(`Remote manifest lists too many files (${entries.length})`);
  }
  const verifyOne = async ([relPath, expectedRaw]) => {
    const expected = typeof expectedRaw === 'string' ? expectedRaw.trim().toLowerCase() : '';
    if (!/^[a-f0-9]{64}$/.test(expected)) {
      throw new Error(`Remote manifest has invalid hash for ${relPath}`);
    }
    if (!MANIFEST_PATH_RE.test(relPath) || relPath.includes('..') || relPath.startsWith('/')) {
      throw new Error(`Remote manifest has unsafe path ${relPath}`);
    }
    const fileUrl = new URL(relPath, REMOTE_URL_INFO.href);
    if (fileUrl.origin !== ALLOWED_REMOTE_ORIGIN) {
      throw new Error(`Remote manifest path escapes origin: ${relPath}`);
    }
    fileUrl.searchParams.set('t', String(Date.now()));
    const bytes = await fetchHttpsBytes(fileUrl.href, Math.min(timeoutMs, 5000));
    const actual = crypto.createHash('sha256').update(bytes).digest('hex');
    if (actual !== expected) {
      throw new Error(`Remote file SHA-256 mismatch: ${relPath}`);
    }
  };
  // Bounded parallelism: sequential fetches could stall startup on a slow
  // CDN; unbounded would hammer it. Batches of 6 keep both in check.
  for (let i = 0; i < entries.length; i += 6) {
    await Promise.all(entries.slice(i, i + 6).map(verifyOne));
  }
  return { checked: true, count: entries.length };
}

// Remote-first loader (HTTPS-only + integrity basics) with automatic local offline fallback.
// Integrity state (P0-7, partial): manifest signature verification skeleton
// above + per-file hash checks when the manifest carries them + CSP narrowed
// in web/index.html. Residual: preflight fetch and loadURL are separate
// requests (TOCTOU) until signed manifests are enforced; local fallback is
// always intact so a failed check never bricks startup.
async function loadPetUI() {
  if (!mainWindow || mainWindow.isDestroyed() || isLoadingUI) return;
  isLoadingUI = true;
  const fallbackToLocal = SHELL_CONFIG.fallbackToLocal !== false;
  const timeoutMs = Math.max(1500, Math.min(30000, Number(SHELL_CONFIG.remoteTimeoutMs) || 6000));

  try {
    setWindowIgnoreMouse(mainWindow, true);

    if (REMOTE_URL_INFO) {
      const sep = REMOTE_URL_INFO.href.includes('?') ? '&' : '?';
      const targetUrl = `${REMOTE_URL_INFO.href}${sep}t=${Date.now()}`;
      try {
        // Preflight HTTPS entry: reject non-2xx, cross-origin redirects, non-HTML, and malformed pages
        const { contentType, text: html } = await fetchHttpsText(targetUrl, timeoutMs);
        if (!/text\/html/i.test(contentType)) {
          throw new Error(`Unexpected content-type: ${contentType}`);
        }
        if (!html.includes('id="stage"') || !html.includes('engine/pet-engine.js')) {
          throw new Error('Remote HTML failed integrity marker check');
        }

        const htmlSha256 = crypto.createHash('sha256').update(html, 'utf-8').digest('hex');
        const pinnedSha = typeof SHELL_CONFIG.integritySha256 === 'string'
          ? SHELL_CONFIG.integritySha256.trim().toLowerCase()
          : '';
        if (pinnedSha && (!/^[a-f0-9]{64}$/.test(pinnedSha) || htmlSha256 !== pinnedSha)) {
          throw new Error('Remote HTML SHA-256 mismatch against shell-config');
        }

        // Release manifest (version.json): minShellVersion gate, signature
        // skeleton, index + per-file hash checks. A manifest that is merely
        // unreachable keeps old behaviour (load remote); a manifest that
        // answers but fails a check aborts to the local bundle.
        let manifest = null;
        try {
          const verUrl = new URL('version.json', REMOTE_URL_INFO.href);
          verUrl.searchParams.set('t', String(Date.now()));
          if (verUrl.origin === ALLOWED_REMOTE_ORIGIN) {
            const verRes = await fetchHttpsText(verUrl.href, Math.min(timeoutMs, 3000));
            const parsed = JSON.parse(verRes.text);
            if (isPlainObject(parsed)) manifest = parsed;
          }
        } catch (manifestErr) {
          if (SHELL_CONFIG.requireSignedManifest === true) throw manifestErr;
          console.warn('[HotUpdate] Manifest fetch failed, continuing without it:', manifestErr.message);
        }
        if (manifest) {
          if (typeof manifest.minShellVersion === 'string' && manifest.minShellVersion.trim()) {
            const shellVer = String(SHELL_CONFIG.shellVersion || '0');
            if (compareShellVersions(shellVer, manifest.minShellVersion.trim()) < 0) {
              throw new Error(`Remote bundle requires shell >= ${manifest.minShellVersion} (running ${shellVer}); using local bundle, download the new EXE`);
            }
          }
          verifyManifestSignature(manifest);
          if (typeof manifest.indexSha256 === 'string' && manifest.indexSha256.trim()) {
            const expected = manifest.indexSha256.trim().toLowerCase();
            if (!/^[a-f0-9]{64}$/.test(expected) || htmlSha256 !== expected) {
              throw new Error('Remote HTML SHA-256 mismatch against version.json');
            }
          }
          await verifyManifestFiles(manifest, timeoutMs);
        } else if (SHELL_CONFIG.requireSignedManifest === true) {
          throw new Error('Signed manifest required but version.json unavailable');
        }

        // Set mode BEFORE loadURL: renderer mounts during load and queries
        // get-shell-info immediately; assigning after loadURL resolves made
        // the toolbox label race and stick on the previous mode (local).
        currentMode = 'remote';
        let loadTimer = null;
        try {
          await Promise.race([
            mainWindow.loadURL(targetUrl),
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

  // Restore click-through & release opt-in volume shortcuts whenever
  // navigation restarts, the window hides, or the renderer hangs/crashes.
  // P1-4: media keys must never stay registered while hidden/unresponsive
  // (they would swallow system volume keys with no pet visible); on
  // show/responsive they re-register iff the user left the switch on.
  mainWindow.webContents.on('did-start-navigation', () => {
    setWindowIgnoreMouse(mainWindow, true);
    unregisterVolumeKeys();
  });
  mainWindow.webContents.on('render-process-gone', () => {
    setWindowIgnoreMouse(mainWindow, true);
    unregisterVolumeKeys();
  });
  mainWindow.on('unresponsive', () => {
    setWindowIgnoreMouse(mainWindow, true);
    unregisterVolumeKeys();
  });
  mainWindow.on('responsive', () => restoreVolumeKeysIfDesired());
  mainWindow.on('hide', () => {
    setWindowIgnoreMouse(mainWindow, true);
    unregisterVolumeKeys();
  });
  mainWindow.on('show', () => { restoreVolumeKeysIfDesired(); cursorLastMoveAt = Date.now(); scheduleCursorPoll(cursorFollow.CONFIG.pollActiveMs); });
  mainWindow.on('closed', () => {
    if (mouseBlockTimer) {
      clearTimeout(mouseBlockTimer);
      mouseBlockTimer = null;
    }
    unregisterVolumeKeys();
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

function rebuildTrayMenu() {
  if (!tray || (typeof tray.isDestroyed === 'function' && tray.isDestroyed())) return;

  let openAtLogin = false;
  try {
    openAtLogin = Boolean(app.getLoginItemSettings({
      path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
    }).openAtLogin);
  } catch (_) {}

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
      label: '开机自启',
      type: 'checkbox',
      checked: openAtLogin,
      click: (item) => {
        // Portable builds run from a temporary unpack dir; register the real portable EXE path
        const exePath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
        app.setLoginItemSettings({ openAtLogin: item.checked, path: exePath });
      }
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
      else if (/^file:/i.test(url)) mode = 'local';
    }
  } catch (_) {}
  return {
    shellVersion: String(SHELL_CONFIG.shellVersion || '1.0.0'),
    mode,
    hasRemote: Boolean(ALLOWED_REMOTE_ORIGIN)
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

ipcMain.handle('set-volume-keys-enabled', (event, enabled) => {
  if (!isTrustedIpcSender(event)) return { ok: false, enabled: false, registered: [], failed: [] };
  if (typeof enabled !== 'boolean') return { ok: false, enabled: false, registered: [], failed: [] };
  if (!enabled) {
    volumeKeysDesired = false;
    unregisterVolumeKeys();
    return { ok: true, enabled: false, registered: [], failed: [] };
  }
  volumeKeysDesired = true;
  // Hidden window: remember intent, register on show (P1-4). Report ok with
  // the full accel list as "pending" so the renderer switch stays on.
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) {
    return {
      ok: true,
      enabled: true,
      registered: VOLUME_KEY_ACCELS.map((e) => e.accel),
      failed: [],
      pendingShow: true
    };
  }
  const res = registerVolumeKeys();
  if (!res.ok) {
    // Partial/total failure: release everything, forget intent (P1-13).
    unregisterVolumeKeys();
    volumeKeysDesired = false;
  }
  return Object.assign({ enabled: res.ok }, res);
});


ipcMain.on('cursor-poll-state', (event, payload) => {
  if (!isTrustedIpcSender(event)) return;
  const clean = cursorFollow.sanitizePollState(payload);
  if (!clean) return;
  cursorPollState = clean;
  // Wake promptly when follow turns on / quiet turns off.
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    scheduleCursorPoll(cursorFollow.CONFIG.pollActiveMs);
  }
});

ipcMain.handle('get-cursor-diagnostics', (event) => {
  if (!isTrustedIpcSender(event)) return null;
  return getCursorDiagnostics();
});

ipcMain.on('reload-app', (event) => {
  if (!isTrustedIpcSender(event)) return;
  loadPetUI();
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
  try {
    powerMonitor.on('suspend', () => { cursorSuspended = true; });
    powerMonitor.on('lock-screen', () => { cursorSuspended = true; });
    powerMonitor.on('resume', () => { cursorSuspended = false; cursorLastMoveAt = Date.now(); });
    powerMonitor.on('unlock-screen', () => { cursorSuspended = false; cursorLastMoveAt = Date.now(); });
  } catch (_) {}
  createWindow();
  createTray();
});

app.on('will-quit', () => {
  try {
    globalShortcut.unregisterAll();
  } catch (err) {
    console.warn('[VolumeKeys] unregisterAll failed on will-quit:', err && err.message);
  }
  registeredVolumeAccels.clear();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
