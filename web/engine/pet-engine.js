window.PetApp = window.PetApp || {};

(function () {
  const IS_ELECTRON = Boolean(window.desktopPet && window.desktopPet.isElectron);

  function createEngine({ storage, audio }) {
    const stage = document.getElementById('stage');
    const ctx = stage.getContext('2d');
    const bubbleEl = document.getElementById('speech-bubble');
    const ctxMenu = document.getElementById('context-menu');
    const pillBtn = document.getElementById('toolbox-pill');
    const panel = document.getElementById('toolbox-panel');
    const panelTitle = document.getElementById('panel-title');

    let W = window.innerWidth;
    let H = window.innerHeight;
    let dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    let bubbleTimeout = null;
    let focusMode = false;
    let userScale = Math.max(0.5, Math.min(2.0, Number(storage.get('scale', 1.0)) || 1.0));
    let showShadow = storage.get('showShadow', true) !== false;
    let quietMode = Boolean(storage.get('quietMode', false));
    let autoHotUpdate = storage.get('autoHotUpdate', true) !== false;
    let hourlyChimeEnabled = Boolean(storage.get('hourlyChimeEnabled', false));
    let volumeReactEnabled = Boolean(storage.get('volumeReactEnabled', false));
    let followCursorEnabled = Boolean(storage.get('followCursorEnabled', false));
    const showHiddenChars = Boolean(storage.get('showHiddenChars', false));
    function isCharLocked(ch) {
      if (!ch || !ch.proOnly) return false;
      return !(window.PetApp.license && window.PetApp.license.isPro());
    }

    const fallbackChar = () => window.PetApp.characters.get('cowboy-panda', true) || window.PetApp.characters.getDefault();
    let activeChar = window.PetApp.characters.get(storage.get('characterId', 'cowboy-panda'), showHiddenChars) || fallbackChar();
    if (isCharLocked(activeChar)) {
      activeChar = fallbackChar();
    }
    const rawAccMap = storage.get('accessories', {});
    let accessoriesMap = (rawAccMap && typeof rawAccMap === 'object' && !Array.isArray(rawAccMap)) ? rawAccMap : {};
    const rawAdjMap = storage.get('accessoryAdjust', {});
    let accessoryAdjustMap = (rawAdjMap && typeof rawAdjMap === 'object' && !Array.isArray(rawAdjMap)) ? rawAdjMap : {};
    let cachedAccCharId = '';
    let cachedCharAccessories = null;
    let cachedAdjCharId = '';
    let cachedCharAccessoryAdjust = null;
    let lastStageCursor = '';
    const scaleListeners = [];
    const prefListeners = [];
    const affectionListeners = [];
    const thunderboltListeners = [];
    let dragLineCooldownUntil = 0;

    function setStageCursor(cursor) {
      if (lastStageCursor !== cursor) {
        lastStageCursor = cursor;
        stage.style.cursor = cursor;
      }
    }

    function invalidateAccessoryCache() {
      cachedAccCharId = '';
      cachedCharAccessories = null;
      cachedAdjCharId = '';
      cachedCharAccessoryAdjust = null;
    }

    function getActiveLines() {
      return (activeChar && activeChar.lines && typeof activeChar.lines === 'object') ? activeChar.lines : {};
    }

    function emitListeners(list, ...args) {
      const snapshot = list.slice();
      for (let i = 0; i < snapshot.length; i++) {
        try { snapshot[i](...args); } catch (_) {}
      }
    }

    // Reduced-motion preference (photosensitivity safeguard for Thunderbolt effects)
    const reducedMotionQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    let prefersReducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    const onReducedMotionChange = (e) => { prefersReducedMotion = Boolean(e && e.matches); };
    if (reducedMotionQuery) {
      if (typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', onReducedMotionChange);
      } else if (typeof reducedMotionQuery.addListener === 'function') {
        reducedMotionQuery.addListener(onReducedMotionChange);
      }
    }

    function addListener(list, fn) {
      if (typeof fn !== 'function') return () => {};
      if (!list.includes(fn)) list.push(fn);
      return () => {
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      };
    }

    // === Thunderbolt (十万伏特 · 指哪电哪) State ===
    let thunderboltMode = false;
    let thunderboltHolding = false;
    let thunderboltHoldTimer = 0;
    let thunderboltArmedAt = 0;
    let thunderboltVoiceCooldownUntil = 0;
    let thunderboltSfxCooldownUntil = 0;
    let pointerX = Math.round(window.innerWidth * 0.5);
    let pointerY = Math.round(window.innerHeight * 0.5);
    const lightningBolts = [];
    const impactRings = [];

    // Shared Electron mouse-ignore state (prevents desync between Thunderbolt mode & blur/mousemove)
    let electronIsIgnoring = true;
    function setElectronIgnoreMouse(flag, force = false) {
      if (!IS_ELECTRON || !window.desktopPet || !window.desktopPet.setIgnoreMouse) return;
      const next = Boolean(flag);
      if (force || electronIsIgnoring !== next) {
        electronIsIgnoring = next;
        window.desktopPet.setIgnoreMouse(next);
      }
    }

    // Create floating pixel HUD banner for Thunderbolt aim mode
    let thunderboltHud = document.getElementById('thunderbolt-hud');
    if (!thunderboltHud) {
      thunderboltHud = document.createElement('div');
      thunderboltHud.id = 'thunderbolt-hud';
      thunderboltHud.className = 'hidden';
      thunderboltHud.innerHTML = `
        <span class="tb-hud-text">⚡ 十万伏特瞄准中：左键点哪电哪（按住可扫射）｜ 右键 / ESC 退出</span>
        <button class="icon-btn tb-hud-exit" id="btn-exit-thunderbolt">✖ 退出</button>
      `;
      document.body.appendChild(thunderboltHud);
    }
    const btnExitThunderbolt = thunderboltHud.querySelector('#btn-exit-thunderbolt');

    // === Cloud Hot-Update Silent Auto-Poller & Banner ===
    const IS_REMOTE_HTTP = window.location && /^https?:$/i.test(window.location.protocol);
    const UPDATE_POLL_INTERVAL_MS = 30 * 60 * 1000; // 每 30 分钟后台静默检测一次
    const UPDATE_IDLE_CHECK_MS = 8000;
    const UPDATE_FETCH_TIMEOUT_MS = 8000;
    const VERSION_TS_RE = /^\d{8}-\d{6}$/;
    const metaVersionEl = document.querySelector('meta[name="app-version"]');
    const initialLoadedVersion = (metaVersionEl && typeof metaVersionEl.content === 'string' && metaVersionEl.content.trim())
      ? metaVersionEl.content.trim()
      : null;
    const updateListeners = [];
    const updateState = {
      supported: IS_REMOTE_HTTP,
      loadedVersion: initialLoadedVersion,
      remoteVersion: null,
      note: '',
      available: false,
      checking: false,
      dismissed: false,
      lastCheckedAt: 0,
      minShellVersion: null,
      shellTooOld: false
    };

    // P1-10: semver-ish compare for shell versions ("1.1.0" vs "1.0.1").
    function compareShellVersions(a, b) {
      const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
      const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d !== 0) return d;
      }
      return 0;
    }

    function isNewerVersion(remoteVer, loadedVer) {
      if (!remoteVer || !loadedVer) return false;
      if (remoteVer === loadedVer) return false;
      if (VERSION_TS_RE.test(remoteVer) && VERSION_TS_RE.test(loadedVer)) {
        return remoteVer > loadedVer;
      }
      return true;
    }

    let updateBanner = document.getElementById('update-banner');
    if (!updateBanner) {
      updateBanner = document.createElement('div');
      updateBanner.id = 'update-banner';
      updateBanner.className = 'hidden';
      updateBanner.innerHTML = `
        <span class="upd-text" id="upd-text">✨ 发现云端新版本！</span>
        <button class="px-btn primary upd-btn-now" id="btn-upd-now">↻ 立即更新</button>
        <button class="icon-btn upd-btn-later" id="btn-upd-later" title="稍后更新">稍后</button>
      `;
      document.body.appendChild(updateBanner);
    }
    const updTextEl = updateBanner.querySelector('#upd-text');
    const btnUpdNow = updateBanner.querySelector('#btn-upd-now');
    const btnUpdLater = updateBanner.querySelector('#btn-upd-later');

    function emitUpdateChange() {
      const snap = Object.assign({}, updateState);
      emitListeners(updateListeners, snap);
    }

    function refreshUpdateBanner() {
      const showBanner = updateState.available && !updateState.dismissed && !thunderboltMode;
      updateBanner.classList.toggle('hidden', !showBanner);
      if (showBanner && updTextEl) {
        const shortNote = updateState.note ? `：${updateState.note.slice(0, 22)}` : '';
        updTextEl.textContent = `✨ 发现新版本${shortNote}`;
      }
    }

    function applyUpdate(isAuto = false) {
      try {
        if (updateState.remoteVersion) {
          sessionStorage.setItem('dango_last_auto_reload_ver', String(updateState.remoteVersion));
        }
      } catch (_) {}
      if (typeof storage.flush === 'function') {
        try { storage.flush(); } catch (_) {}
      }
      updateBanner.classList.add('hidden');
      const delay = isAuto ? 1400 : 250;
      if (isAuto) {
        const noteTip = updateState.note ? `（${updateState.note}）` : '';
        say(`✨ 检测到云端新版本${noteTip}，正在无感升级…`, 1800, true);
      }
      setTimeout(() => {
        if (IS_ELECTRON && window.desktopPet && typeof window.desktopPet.reloadApp === 'function') {
          window.desktopPet.reloadApp();
        } else {
          window.location.reload();
        }
      }, delay);
    }

    function isSafeForAutoReload() {
      if (!updateState.available || !autoHotUpdate || updateState.dismissed) return false;
      if (focusMode || pet.isDragging || thunderboltMode) return false;
      if (foods.length > 0) return false;
      if (panel && !panel.classList.contains('hidden')) return false;
      if (ctxMenu && !ctxMenu.classList.contains('hidden')) return false;
      // Guard against infinite reload loop if CDN briefly returns cached bundle
      try {
        if (sessionStorage.getItem('dango_last_auto_reload_ver') === String(updateState.remoteVersion)) {
          return false;
        }
      } catch (_) {}
      return true;
    }

    async function fetchRemoteVersion() {
      if (!IS_REMOTE_HTTP) return null;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), UPDATE_FETCH_TIMEOUT_MS) : null;
      try {
        const res = await fetch(`version.json?t=${Date.now()}`, {
          cache: 'no-store',
          signal: controller ? controller.signal : undefined
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (!data || !data.version) return null;
        return {
          version: String(data.version).trim(),
          note: String(data.note || '').trim(),
          updatedAt: String(data.updatedAt || ''),
          minShellVersion: (typeof data.minShellVersion === 'string' && data.minShellVersion.trim())
            ? data.minShellVersion.trim()
            : null
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    async function checkForUpdate(manual = false) {
      if (!IS_REMOTE_HTTP) {
        if (manual && IS_ELECTRON && window.desktopPet && typeof window.desktopPet.reloadApp === 'function') {
          window.desktopPet.reloadApp();
        }
        return { ok: false, status: 'offline-local', message: '本地预览模式无需云端检测' };
      }
      if (updateState.checking) return { ok: false, status: 'busy', message: '正在检测中...' };

      updateState.checking = true;
      emitUpdateChange();
      if (manual && director) {
        director.emit('pet.loading.start');
        wakeLoopNow();
      }
      try {
        const info = await fetchRemoteVersion();
        updateState.lastCheckedAt = Date.now();
        if (!info) {
          return { ok: false, status: 'unavailable', message: '暂未获取到云端版本信息' };
        }
        if (!updateState.loadedVersion) {
          updateState.loadedVersion = info.version;
          return { ok: true, status: 'latest', version: info.version, message: '✅ 当前已是最新版本' };
        }
        updateState.minShellVersion = info.minShellVersion || null;
        // P1-10: remote web bundle may require a newer desktop shell than the
        // running EXE. Never hot-reload into it; tell the user to download the
        // new EXE instead (shell itself also enforces this at load time).
        if (info.minShellVersion && IS_ELECTRON && window.desktopPet &&
            typeof window.desktopPet.getShellInfo === 'function') {
          try {
            const shellInfo = await window.desktopPet.getShellInfo();
            const shellVer = shellInfo && shellInfo.shellVersion;
            if (shellVer && compareShellVersions(shellVer, info.minShellVersion) < 0) {
              updateState.shellTooOld = true;
              updateState.available = false;
              if (manual) {
                say(`⚠️ 云端新版本需要桌面壳 v${info.minShellVersion} 或更高（当前 v${shellVer}），请到发布页下载新版 EXE`, 5200, true);
              }
              return { ok: false, status: 'shell-too-old', version: info.version, minShellVersion: info.minShellVersion, message: '桌面壳版本过旧，需下载新版 EXE' };
            }
          } catch (_) {}
        }
        updateState.shellTooOld = false;
        if (isNewerVersion(info.version, updateState.loadedVersion)) {
          const isNewlyFound = updateState.remoteVersion !== info.version;
          updateState.remoteVersion = info.version;
          updateState.note = info.note;
          updateState.available = true;
          if (isNewlyFound || manual) updateState.dismissed = false;
          refreshUpdateBanner();

          if (manual) {
            say(`✨ 发现新版本（${info.note || info.version}），正在刷新升级…`, 2200, true);
            applyUpdate(false);
            return { ok: true, status: 'updating', version: info.version, message: '✨ 发现新版本，正在升级...' };
          }

          if (isSafeForAutoReload()) {
            applyUpdate(true);
          } else if (isNewlyFound) {
            const noteTip = info.note ? `（${info.note}）` : '';
            say(`✨ 发现云端新版本${noteTip}！点击顶部「立即更新」即可秒升级~`, 4500, true);
          }
          return { ok: true, status: 'available', version: info.version, note: info.note, message: '✨ 发现新版本！' };
        }

        if (manual) {
          say('✅ 当前已经是最新云端版本啦！', 2200, true);
        }
        return { ok: true, status: 'latest', version: info.version, message: '✅ 当前已是最新版本' };
      } catch (_) {
        if (manual) {
          say('☁️ 暂时连不上更新服务器，请稍后再试~', 2400, true);
        }
        return { ok: false, status: 'error', message: '网络暂时不可用' };
      } finally {
        updateState.checking = false;
        if (manual && director) {
          director.emit('pet.loading.end');
          wakeLoopNow();
        }
        emitUpdateChange();
      }
    }

    let pollerStarted = false;
    let pollerInitTimer = null;
    let pollerMainInterval = null;
    let pollerIdleInterval = null;
    const onVisibilityUpdateCheck = () => {
      if (document.visibilityState === 'visible' && Date.now() - updateState.lastCheckedAt > 10 * 60 * 1000) {
        checkForUpdate(false);
      }
    };

    function startAutoUpdatePoller() {
      if (!IS_REMOTE_HTTP || pollerStarted) return;
      pollerStarted = true;
      pollerInitTimer = setTimeout(() => { checkForUpdate(false); }, 4000);
      pollerMainInterval = setInterval(() => { checkForUpdate(false); }, UPDATE_POLL_INTERVAL_MS);
      pollerIdleInterval = setInterval(() => {
        if (updateState.available && isSafeForAutoReload()) {
          applyUpdate(true);
        }
      }, UPDATE_IDLE_CHECK_MS);
      document.addEventListener('visibilitychange', onVisibilityUpdateCheck);
    }

    function stopAutoUpdatePoller() {
      if (!pollerStarted) return;
      pollerStarted = false;
      clearTimeout(pollerInitTimer);
      clearInterval(pollerMainInterval);
      clearInterval(pollerIdleInterval);
      pollerInitTimer = null;
      pollerMainInterval = null;
      pollerIdleInterval = null;
      document.removeEventListener('visibilitychange', onVisibilityUpdateCheck);
    }

    if (btnUpdNow) {
      btnUpdNow.addEventListener('click', (e) => {
        e.stopPropagation();
        applyUpdate(false);
      });
    }
    if (btnUpdLater) {
      btnUpdLater.addEventListener('click', (e) => {
        e.stopPropagation();
        updateState.dismissed = true;
        refreshUpdateBanner();
      });
    }

    function emitPrefChange() {
      emitListeners(prefListeners);
    }

    function getGroundY() {
      return IS_ELECTRON ? H : H - 36;
    }

    function getSpriteSize() {
      return window.PetApp.spriteRenderer.getDisplaySize(activeChar, userScale);
    }

    function getCharAccessories() {
      if (cachedCharAccessories && cachedAccCharId === activeChar.id) {
        return cachedCharAccessories;
      }
      const saved = (accessoriesMap && accessoriesMap[activeChar.id] && typeof accessoriesMap[activeChar.id] === 'object')
        ? accessoriesMap[activeChar.id]
        : {};
      const merged = {};
      (activeChar.accessories || []).forEach((a) => {
        merged[a.id] = Object.prototype.hasOwnProperty.call(saved, a.id) ? Boolean(saved[a.id]) : Boolean(a.default);
      });
      cachedAccCharId = activeChar.id;
      cachedCharAccessories = merged;
      return merged;
    }

    function clampAdjNum(val, min, max, fallback) {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, n));
    }

    function getCharAccessoryAdjust(charId) {
      const id = charId || activeChar.id;
      if (id === activeChar.id && cachedCharAccessoryAdjust && cachedAdjCharId === id) {
        return cachedCharAccessoryAdjust;
      }
      const raw = (accessoryAdjustMap && accessoryAdjustMap[id] && typeof accessoryAdjustMap[id] === 'object')
        ? accessoryAdjustMap[id]
        : {};
      const norm = (g) => ({
        dx: Math.round(clampAdjNum(g && g.dx, -90, 90, 0)),
        dy: Math.round(clampAdjNum(g && g.dy, -90, 90, 0)),
        scale: clampAdjNum(g && g.scale !== undefined ? g.scale : 1, 0.35, 2.2, 1)
      });
      const res = {
        shades: norm(raw.shades),
        headgear: norm(raw.headgear)
      };
      if (id === activeChar.id) {
        cachedAdjCharId = id;
        cachedCharAccessoryAdjust = res;
      }
      return res;
    }

    // Procedural squash-and-stretch spring & landing physics constants
    const SQUASH_MIN = 0.68;
    const SQUASH_MAX = 1.38;
    const SPRING_K = 340; // ANIM 2026-12-26 livelier squash
    const SPRING_C = 11;
    const REDUCED_SPRING_K = 180;
    const REDUCED_SPRING_C = 28;
    const MAX_SPRING_SUBSTEP = 1 / 120;
    const LAND_MIN_IMPACT_VY = 80;
    const LAND_BOUNCE_MIN_VY = 300;
    const LAND_MIN_REBOUND_VY = 140;
    const LAND_MAX_BOUNCES = 3;
    const LAND_SFX_MIN_VY = 320;
    const LAND_SFX_REPEAT_MIN_VY = 420;
    const MAX_PARTICLES = 120;
    const LIFT_SQUASH_MAX = 1.25;
    const LIFT_THROW_MAX_VX = 280;
    const LIFT_THROW_MIN_VY = -220;
    const LIFT_THROW_MAX_VY = 180;
    const POKE_CHAT_COOLDOWN_MS = 2400;
    const POKE_ANNOYED_COOLDOWN_MS = 4500;
    const ANNOYED_LINES = [
      '别戳啦别戳啦…帽子都要歪掉啦！',
      '喂喂！再拍爪子都跟不上你啦 >_<',
      '停手呀搭档，团子快被戳晕啦…'
    ];

    const director = (window.PetApp.actionDirector && typeof window.PetApp.actionDirector.createActionDirector === 'function')
      ? window.PetApp.actionDirector.createActionDirector()
      : null;
    let pointerInsideWindow = true;
    // Desktop cursor polling is authoritative when fresh; forwarded
    // mousemove through the click-through window is only a fallback.
    const cursorFollow = (window.PetApp && window.PetApp.cursorFollow) || null;
    let cursorKnown = false;
    let cursorPollFreshAt = 0;
    let cursorPollSeq = 0;
    let cursorUnsub = null;
    let followWalkActive = false;
    let followWalkSpeed = cursorFollow ? cursorFollow.CONFIG.followWalkSpeed : 96;
    function syncCursorPollState() {
      if (IS_ELECTRON && window.desktopPet && typeof window.desktopPet.setCursorPollState === 'function') {
        window.desktopPet.setCursorPollState({ quiet: quietMode, followEnabled: followCursorEnabled });
      }
    }
    function cursorPollIsFresh() {
      return IS_ELECTRON && cursorPollFreshAt > 0 && performance.now() - cursorPollFreshAt < 5000;
    }
    let pokeChatCooldownUntil = 0;
    let pokeAnnoyedCooldownUntil = 0;
    let liftHeadAnchorOffset = 120;
    // Batch 3: cursor velocity & short trail buffer (reuses existing mousemove), dodge glide & stare approach
    let cursorVx = 0;
    let cursorVy = 0;
    let cursorSpeed = 0;
    let lastCursorSampleX = null;
    let lastCursorSampleY = null;
    let lastCursorSampleMs = 0;
    const cursorTrail = [];
    let dodgeMotion = null;
    let approachTargetX = null;
    let hourlyChimeTimer = null;
    let lastChimedHourKey = '';
    let volumeKeyUnsub = null;
    let volumeKeyStateUnsub = null;
    let volumeReactError = '';
    let volumeReactSeq = 0;

    const pet = {
      x: Math.max(140, window.innerWidth * 0.72),
      y: getGroundY(),
      vx: 0,
      vy: 0,
      dir: -1,
      state: 'idle',
      stateTimer: 3.5,
      idleTime: 0,
      animTime: 0,
      blinkTimer: 2.8,
      isBlinking: false,
      squashX: 1,
      squashY: 1,
      squashVX: 0,
      squashVY: 0,
      bounceCount: 0,
      hatLagY: 0,
      isDragging: false,
      isLifted: false,
      dragOffsetX: 0,
      dragOffsetY: 0,
      dragStartX: 0,
      dragStartY: 0,
      lastDragTime: 0,
      dragMoved: false,
      lastMouseX: 0,
      lastMouseY: 0,
      petRubScore: 0,
      petRubLastX: 0,
      petCooldownUntil: 0,
      targetFood: null,
      eatTimer: 0,
      pose: director ? director.pose : null
    };

    if (director && quietMode) {
      director.emit('sys.quiet.on');
    }

    function clampSquash(v) {
      return Math.max(SQUASH_MIN, Math.min(SQUASH_MAX, v));
    }

    // All deformation assignments go through applySquash: clamp to safe range & zero spring velocity
    // so releasing from any impulse consistently accelerates back toward equilibrium.
    function applySquash(sx, sy) {
      pet.squashX = clampSquash(sx);
      pet.squashY = clampSquash(sy);
      pet.squashVX = 0;
      pet.squashVY = 0;
    }

    function stepSquashSpring(dt, targetX, targetY) {
      if (dt <= 0) return;
      const k = prefersReducedMotion ? REDUCED_SPRING_K : SPRING_K;
      const c = prefersReducedMotion ? REDUCED_SPRING_C : SPRING_C;
      // Fixed-cap substepping with semi-implicit Euler keeps 30fps/60fps/120fps and lag spikes stable
      const steps = Math.max(1, Math.ceil(dt / MAX_SPRING_SUBSTEP));
      const h = dt / steps;
      let sx = pet.squashX;
      let sy = pet.squashY;
      let vx = pet.squashVX;
      let vy = pet.squashVY;
      for (let i = 0; i < steps; i++) {
        vx += (k * (targetX - sx) - c * vx) * h;
        vy += (k * (targetY - sy) - c * vy) * h;
        sx += vx * h;
        sy += vy * h;
      }
      if (sx < SQUASH_MIN) { sx = SQUASH_MIN; if (vx < 0) vx = 0; }
      else if (sx > SQUASH_MAX) { sx = SQUASH_MAX; if (vx > 0) vx = 0; }
      if (sy < SQUASH_MIN) { sy = SQUASH_MIN; if (vy < 0) vy = 0; }
      else if (sy > SQUASH_MAX) { sy = SQUASH_MAX; if (vy > 0) vy = 0; }

      if (Math.abs(sx - targetX) < 0.001 && Math.abs(vx) < 0.01) {
        sx = targetX;
        vx = 0;
      }
      if (Math.abs(sy - targetY) < 0.001 && Math.abs(vy) < 0.01) {
        sy = targetY;
        vy = 0;
      }
      pet.squashX = sx;
      pet.squashY = sy;
      pet.squashVX = vx;
      pet.squashVY = vy;
    }

    const MAX_FOOD_QUEUE = 5;
    const foods = [];
    const particles = [];

    const THUNDERBOLT_LINES = [
      '皮卡——丘——！！⚡',
      '十万伏特！！⚡⚡',
      '噼里啪啦！精准命中！⚡',
      '皮卡皮卡！高压电流发射！⚡✨',
      '看招！十万伏特全功率输出！⚡'
    ];

    function playThunderboltSfx(isSweep = false) {
      if (quietMode) return;
      if (!audio || typeof audio.withContext !== 'function') return;
      if (typeof audio.isMuted === 'function' && audio.isMuted()) return;
      const nowMs = performance.now();
      if (nowMs < thunderboltSfxCooldownUntil) return;
      thunderboltSfxCooldownUntil = nowMs + (isSweep ? 150 : 90);

      audio.withContext((ac) => {
        const t0 = ac.currentTime;
        const dur = isSweep ? 0.14 : 0.34;

        // 1. Filtered electric noise crackle
        const bufSize = Math.floor(ac.sampleRate * dur);
        const buf = ac.createBuffer(1, bufSize, ac.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          const env = Math.pow(1 - i / bufSize, 1.3);
          const crackle = (Math.random() < 0.12 ? 1.8 : 0.65);
          ch[i] = (Math.random() * 2 - 1) * env * crackle;
        }
        const noise = ac.createBufferSource();
        noise.buffer = buf;

        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(isSweep ? 2600 : 3400, t0);
        bp.frequency.exponentialRampToValueAtTime(700, t0 + dur);
        bp.Q.value = 1.4;

        const nGain = ac.createGain();
        nGain.gain.setValueAtTime(isSweep ? 0.12 : 0.22, t0);
        nGain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(ac.destination);
        noise.start(t0);

        // 2. Electric sawtooth zap sweep
        const osc = ac.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(isSweep ? 480 : 660, t0);
        osc.frequency.exponentialRampToValueAtTime(120, t0 + dur * 0.9);

        const oGain = ac.createGain();
        oGain.gain.setValueAtTime(isSweep ? 0.05 : 0.095, t0);
        oGain.gain.exponentialRampToValueAtTime(0.001, t0 + dur * 0.9);

        osc.connect(oGain);
        oGain.connect(ac.destination);
        osc.start(t0);
        osc.stop(t0 + dur);
      });
    }

    // Build jagged lightning polyline between (x1, y1) and (x2, y2)
    function buildJaggedPolyline(x1, y1, x2, y2, segments, spread) {
      const pts = [{ x: x1, y: y1 }];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      for (let i = 1; i < segments; i++) {
        const t = i / segments;
        // Taper displacement slightly at endpoints so origin & target stay pinpoint accurate
        const taper = Math.sin(t * Math.PI);
        const offset = (Math.random() - 0.5) * 2 * spread * taper;
        pts.push({
          x: x1 + dx * t + nx * offset,
          y: y1 + dy * t + ny * offset
        });
      }
      pts.push({ x: x2, y: y2 });
      return pts;
    }

    function buildBoltGeometry(x1, y1, x2, y2, isSweep) {
      const dist = Math.hypot(x2 - x1, y2 - y1);
      const segs = Math.max(6, Math.min(20, Math.round(dist / 36)));
      const spread = Math.min(54, Math.max(14, dist * 0.11));
      const main = buildJaggedPolyline(x1, y1, x2, y2, segs, spread);

      const branches = [];
      const branchCount = isSweep ? 2 : 4;
      for (let b = 0; b < branchCount; b++) {
        const idx = Math.max(1, Math.min(main.length - 2, Math.floor((0.2 + Math.random() * 0.65) * main.length)));
        const origin = main[idx];
        const baseAngle = Math.atan2(y2 - y1, x2 - x1);
        const sideAngle = baseAngle + (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.65);
        const bLen = Math.max(28, Math.min(130, dist * (0.18 + Math.random() * 0.2)));
        const bx2 = origin.x + Math.cos(sideAngle) * bLen;
        const by2 = origin.y + Math.sin(sideAngle) * bLen;
        branches.push(buildJaggedPolyline(origin.x, origin.y, bx2, by2, 4, 16));
      }
      return { main, branches };
    }

    function fireThunderboltAt(tx, ty, isSweep = false) {
      const sz = getSpriteSize();
      pet.dir = tx >= pet.x ? 1 : -1;
      pet.idleTime = 0;
      pet.state = 'thunderbolt';
      pet.stateTimer = isSweep ? 0.35 : 0.78;

      if (!isSweep) {
        applySquash(1.2, 0.82);
      }

      // Launch from Pikachu's charged cheeks/body
      const ox = pet.x + pet.dir * sz * 0.16;
      const oy = pet.y - sz * 0.52;
      const dist = Math.hypot(tx - ox, ty - oy);

      if (!isSweep && dist < Math.max(44, sz * 0.32)) {
        // Clicking directly on Pikachu unleashes a 360° radial Discharge burst!
        const burstCount = 6;
        const burstRadius = Math.max(130, sz * 1.15);
        for (let k = 0; k < burstCount; k++) {
          const ang = (k / burstCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
          const bx = ox + Math.cos(ang) * burstRadius;
          const by = oy + Math.sin(ang) * burstRadius;
          const g = buildBoltGeometry(ox, oy, bx, by, false);
          lightningBolts.push({
            x1: ox, y1: oy, x2: bx, y2: by,
            main: g.main, branches: g.branches,
            isSweep: false, life: 0, maxLife: 0.45, rejitTimer: 0
          });
        }
        impactRings.push({ x: ox, y: oy, maxR: Math.max(84, sz * 0.75), life: 0, maxLife: 0.42 });
        spawnParticles('electricSpark', 18, ox, oy);
      } else {
        const geom = buildBoltGeometry(ox, oy, tx, ty, isSweep);
        lightningBolts.push({
          x1: ox,
          y1: oy,
          x2: tx,
          y2: ty,
          main: geom.main,
          branches: geom.branches,
          isSweep,
          life: 0,
          maxLife: isSweep ? 0.16 : 0.48,
          rejitTimer: 0
        });

        impactRings.push({
          x: tx,
          y: ty,
          maxR: isSweep ? 34 : 68,
          life: 0,
          maxLife: isSweep ? 0.24 : 0.42
        });

        // Explosive pixel electric sparks at impact target + Pikachu cheeks
        spawnParticles('electricSpark', isSweep ? 5 : 16, tx, ty);
        spawnParticles('electricSpark', isSweep ? 2 : 6, ox, oy);
      }

      playThunderboltSfx(isSweep);

      const nowMs = performance.now();
      if (!isSweep || nowMs >= thunderboltVoiceCooldownUntil) {
        if (nowMs >= thunderboltVoiceCooldownUntil) {
          thunderboltVoiceCooldownUntil = nowMs + 2000;
          say(THUNDERBOLT_LINES[Math.floor(Math.random() * THUNDERBOLT_LINES.length)], 2000, true);
        }
      }
    }

    function emitThunderboltChange() {
      emitListeners(thunderboltListeners, thunderboltMode);
    }

    // Dirty-rect clearing state (logical px): null forces a full-screen clear on next render
    // (first frame, post-resize, during/immediately after Thunderbolt full-screen veil).
    const DIRTY_PAD = 12;
    let prevDirtyRect = null;
    const floatTrailPts = [];
    let lastFloatCharId = '';
    let lastFloatX = null;
    let lastFloatY = null;
    let lastFloatMoveTime = 0;
    let floatTrailIdleFrames = 0;

    function setThunderboltMode(flag) {
      const next = Boolean(flag);
      if (thunderboltMode === next) return;
      thunderboltMode = next;
      prevDirtyRect = null;
      thunderboltHolding = false;
      thunderboltHud.classList.toggle('hidden', !thunderboltMode);
      stage.classList.toggle('thunderbolt-aiming', thunderboltMode);

      if (thunderboltMode) {
        cancelActivePointer();
        clearBatch3Motion();
        if (director) director.emit('sys.thunderbolt.on');
        thunderboltArmedAt = performance.now() + 90;
        pet.idleTime = 0;
        if (pet.state === 'nap' || pet.state === 'walk') pet.state = 'idle';
        setStageCursor('crosshair');
        setElectronIgnoreMouse(false, true);
        spawnParticles('electricSpark', 8);
        playThunderboltSfx(true);
        say('⚡ 十万伏特蓄电完成！鼠标点哪里我就电哪里！（右键或按 ESC 退出）', 3200, true);
      } else {
        if (director) director.emit('sys.thunderbolt.off');
        setStageCursor('default');
        setElectronIgnoreMouse(true, true);
        say('皮卡~ 十万伏特收工啦！⚡', 1800, true);
      }
      refreshUpdateBanner();
      emitThunderboltChange();
      wakeLoopNow();
    }

    if (btnExitThunderbolt) {
      btnExitThunderbolt.addEventListener('click', (e) => {
        e.stopPropagation();
        setThunderboltMode(false);
      });
    }

    let lastBubbleX = null;
    let lastBubbleY = null;

    function resizeCanvas() {
      W = window.innerWidth;
      H = window.innerHeight;
      dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      stage.width = Math.round(W * dpr);
      stage.height = Math.round(H * dpr);
      stage.style.width = `${W}px`;
      stage.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      const groundY = getGroundY();
      const minY = Math.max(0, Math.min(90, groundY));
      pet.y = Math.min(Math.max(pet.y, minY), Math.max(minY, groundY));
      pet.x = Math.min(Math.max(pet.x, 70), Math.max(70, W - 70));
      lastBubbleX = null;
      lastBubbleY = null;
      prevDirtyRect = null;
      dodgeMotion = null;
      approachTargetX = null;
      floatTrailPts.length = 0;
      lastFloatX = null;
      lastFloatY = null;
      wakeLoopNow();
    }

    function clearBatch3Motion() {
      dodgeMotion = null;
      approachTargetX = null;
      cursorTrail.length = 0;
    }

    function clearHourlyChimeTimer() {
      if (hourlyChimeTimer !== null) {
        clearTimeout(hourlyChimeTimer);
        hourlyChimeTimer = null;
      }
    }

    function computeNextHourDelayMs(nowDate) {
      if (window.PetApp.actionDirector && typeof window.PetApp.actionDirector.computeMsUntilNextHour === 'function') {
        return window.PetApp.actionDirector.computeMsUntilNextHour(nowDate);
      }
      const d = nowDate instanceof Date ? nowDate : new Date();
      const msPast = (d.getMinutes() * 60 + d.getSeconds()) * 1000 + d.getMilliseconds();
      return msPast > 0 ? (3600000 - msPast) : 3600000;
    }

    function onHourlyChimeTick() {
      hourlyChimeTimer = null;
      if (!started || !hourlyChimeEnabled) return;
      const now = new Date();
      const msPast = (now.getMinutes() * 60 + now.getSeconds()) * 1000 + now.getMilliseconds();
      // Guard against early timer wakeups a few ms before :00:00
      if (msPast > 3595000) {
        hourlyChimeTimer = setTimeout(onHourlyChimeTick, Math.max(20, 3600000 - msPast + 25));
        return;
      }
      const hourKey = `${getLocalDateKey(now)}-${now.getHours()}`;
      // P1-7/P1-8: focus/quiet/hidden/thunderbolt suppress the chime, and the
      // hour key is consumed either way so a suppressed chime never replays
      // late (e.g. after waking from nap or leaving focus mode).
      if (lastChimedHourKey !== hourKey) {
        lastChimedHourKey = hourKey;
        if (!document.hidden && !quietMode && !focusMode && !thunderboltMode) {
          const hr = String(now.getHours()).padStart(2, '0');
          emitPetEvent('sys.chime.hour', {
            hour: now.getHours(),
            line: `🔔 叮咚~ 现在是 ${hr}:00 整点啦！`,
            duration: 3400
          });
        }
      }
      // Always align cleanly to the following hour (min 5s guard prevents double-fire on :00 boundary)
      hourlyChimeTimer = setTimeout(onHourlyChimeTick, Math.max(5000, computeNextHourDelayMs(new Date())));
    }

    function scheduleHourlyChime() {
      clearHourlyChimeTimer();
      if (!started || !hourlyChimeEnabled) return;
      hourlyChimeTimer = setTimeout(onHourlyChimeTick, computeNextHourDelayMs(new Date()));
    }

    function syncElectronVolumeKeys(flag) {
      if (!IS_ELECTRON || !window.desktopPet || typeof window.desktopPet.setVolumeKeysEnabled !== 'function') {
        return Promise.resolve({ ok: false, registered: [], failed: [] });
      }
      return Promise.resolve(window.desktopPet.setVolumeKeysEnabled(Boolean(flag))).catch(() => ({
        ok: false,
        registered: [],
        failed: []
      }));
    }

    function handleVolumeKeyInput(kind) {
      if (!started || !volumeReactEnabled || document.hidden || focusMode) return;
      emitPetEvent('sys.volume.change', { kind: typeof kind === 'string' ? kind : 'change' });
    }

    function updateBubblePosition(force = false) {
      if (!bubbleEl.classList.contains('visible')) return;
      const sz = getSpriteSize();
      const bx = Math.round(Math.min(Math.max(pet.x, 125), Math.max(125, W - 125)));
      const by = Math.round(Math.max(70, pet.y - sz + 14));
      if (!force && bx === lastBubbleX && by === lastBubbleY) return;
      lastBubbleX = bx;
      lastBubbleY = by;
      bubbleEl.style.transform = `translate3d(${bx}px, ${by}px, 0) translate(-50%, -100%)`;
    }

    function say(text, duration = 3200, forceShow = false) {
      if (quietMode && !forceShow) return;
      bubbleEl.textContent = text;
      bubbleEl.classList.add('visible');
      updateBubblePosition(true);
      clearTimeout(bubbleTimeout);
      bubbleTimeout = setTimeout(() => {
        bubbleEl.classList.remove('visible');
        lastBubbleX = null;
        lastBubbleY = null;
      }, duration);
    }

    const CONFETTI_COLORS = ['#f6c945', '#f07d3c', '#ff9f43', '#ffe57f'];

    function spawnParticles(type, count = 5, customX, customY, extra) {
      const addCount = Math.min(MAX_PARTICLES, Math.max(0, Math.floor(Number(count) || 0)));
      if (addCount <= 0) return;
      const overflow = particles.length + addCount - MAX_PARTICLES;
      if (overflow > 0) {
        particles.splice(0, Math.min(particles.length, overflow));
      }
      const sz = getSpriteSize();
      const ox = customX !== undefined ? customX : pet.x;
      const oy = customY !== undefined ? customY : pet.y - sz * 0.72;
      for (let i = 0; i < addCount; i++) {
        const isBat = type === 'bat';
        const isArcane = type === 'arcane';
        const isSpark = type === 'electricSpark';
        const isSweat = type === 'sweat';
        if (isSpark) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 95 + Math.random() * 210;
          particles.push({
            type,
            x: ox + (Math.random() - 0.5) * 14,
            y: oy + (Math.random() - 0.5) * 14,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 35,
            life: 0,
            maxLife: 0.28 + Math.random() * 0.28,
            size: Math.random() < 0.4 ? 5 : 3
          });
          continue;
        }
        if (isSweat) {
          particles.push({
            type,
            x: ox + (Math.random() - 0.5) * 18,
            y: oy + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * 32,
            vy: -(18 + Math.random() * 22),
            life: 0,
            maxLife: 0.65 + Math.random() * 0.25
          });
          continue;
        }
        if (type === 'confetti') {
          particles.push({
            type,
            x: ox + (Math.random() - 0.5) * 42,
            y: oy + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 120,
            vy: -(65 + Math.random() * 85),
            life: 0,
            maxLife: 1.05 + Math.random() * 0.55,
            size: Math.random() < 0.5 ? 2 : 3,
            color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]
          });
          continue;
        }
        if (type === 'waterDrop') {
          particles.push({
            type,
            x: ox + (Math.random() - 0.5) * 28,
            y: oy + (Math.random() - 0.5) * 12,
            vx: (Math.random() - 0.5) * 44,
            vy: -(32 + Math.random() * 34),
            life: 0,
            maxLife: 0.72 + Math.random() * 0.28,
            size: 2
          });
          continue;
        }
        if (type === 'check') {
          particles.push({
            type,
            x: ox + (Math.random() - 0.5) * 24,
            y: oy - 6 + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * 20,
            vy: -(40 + Math.random() * 22),
            life: 0,
            maxLife: 0.95 + Math.random() * 0.25
          });
          continue;
        }
        if (type === 'twinkleStar') {
          particles.push({
            type,
            x: ox + (Math.random() - 0.5) * 56,
            y: oy + (Math.random() - 0.5) * 18,
            vx: (Math.random() - 0.5) * 10,
            vy: -(10 + Math.random() * 12),
            life: 0,
            maxLife: 1.45 + Math.random() * 0.5
          });
          continue;
        }
        particles.push({
          type,
          x: ox + (Math.random() - 0.5) * (isBat || isArcane ? 64 : 36),
          y: oy + (Math.random() - 0.5) * (isArcane ? 44 : 20),
          vx: (Math.random() - 0.5) * (type === 'dust' ? 95 : (isBat ? 78 : 48)),
          vy: type === 'dust' ? -(25 + Math.random() * 45) : -(34 + Math.random() * (isBat ? 52 : 42)),
          life: 0,
          maxLife: type === 'zzz' ? 1.8 : (isBat ? 1.45 + Math.random() * 0.4 : 1.0 + Math.random() * 0.45),
          alphaScale: (extra && Number.isFinite(extra.alphaScale)) ? extra.alphaScale : 1
        });
      }
    }

    function startNap(duration = 60, line = null, forceShow = false) {
      clearBatch3Motion();
      pet.state = 'nap';
      pet.stateTimer = duration;
      zzzTimer = 0;
      if (director) director.emit('pet.nap.start');
      if (line) say(line, 2400, Boolean(forceShow));
      wakeLoopNow();
    }

    function wakeFromNap(opts) {
      const o = opts || {};
      const napActive = pet.state === 'nap' || Boolean(director && director.pose && director.pose.napPhase !== 'awake');
      if (!napActive) return false;
      pet.idleTime = 0;
      if (o.immediate || !director) {
        if (director) director.emit('pet.nap.wake', { immediate: true });
        if (pet.state === 'nap') {
          pet.state = 'idle';
          pet.stateTimer = 3.5;
        }
      } else {
        director.emit('pet.nap.wake', { reducedMotion: prefersReducedMotion });
        // Keep pet.state === 'nap' until director finishes 'waking' transition cleanly
      }
      if (o.playPop && !quietMode) audio.pop();
      if (o.line) say(o.line, 2200, Boolean(o.forceShow));
      wakeLoopNow();
      return true;
    }

    function emitPetEvent(name, payload) {
      if (!director) return { accepted: false, ignored: true };
      const p = payload && typeof payload === 'object' ? Object.assign({}, payload) : {};
      p.reducedMotion = prefersReducedMotion;
      const res = director.emit(name, p);
      if (!res || !res.accepted) return res || { accepted: false };

      const sz = getSpriteSize();
      if (
        name === 'tool.pomodoro.done' ||
        name === 'tool.water.remind' ||
        name === 'tool.water.done' ||
        name === 'tool.todo.done' ||
        name === 'sys.chime.hour'
      ) {
        if (pet.state === 'nap') {
          // P1-8: tool completions wake through the director 'waking'
          // transition (reaction plays over the stretch); never teleport
          // nap -> idle. Chime/volume are suppressed while napping in the
          // director, so they never reach this branch asleep.
          wakeFromNap({});
        }
        pet.idleTime = 0;
        if (name === 'tool.pomodoro.done') {
          spawnParticles('confetti', prefersReducedMotion ? 4 : 12, pet.x, pet.y - sz * 0.82);
        } else if (name === 'tool.water.remind') {
          spawnParticles('waterDrop', prefersReducedMotion ? 2 : 5, pet.x + pet.dir * sz * 0.2, pet.y - sz * 0.65);
        } else if (name === 'tool.water.done') {
          spawnParticles('waterDrop', prefersReducedMotion ? 1 : 3, pet.x, pet.y - sz * 0.72);
        } else if (name === 'tool.todo.done') {
          spawnParticles('check', prefersReducedMotion ? 1 : 2, pet.x + pet.dir * sz * 0.14, pet.y - sz * 0.86);
          if (!prefersReducedMotion) spawnParticles('star', 2, pet.x, pet.y - sz * 0.78);
        } else if (name === 'sys.chime.hour') {
          spawnParticles('twinkleStar', prefersReducedMotion ? 2 : 5, pet.x + pet.dir * sz * 0.24, pet.y - sz * 0.82);
          if (!quietMode && audio && typeof audio.chime === 'function') {
            audio.chime();
          }
        }
        if (res.sayAllowed && p.line) {
          say(p.line, p.duration || 3000);
        }
      } else if (name === 'sys.volume.change') {
        pet.idleTime = 0;
        spawnParticles('twinkleStar', prefersReducedMotion ? 1 : 2, pet.x, pet.y - sz * 0.88);
        if (!quietMode && audio && !(typeof audio.isMuted === 'function' && audio.isMuted()) && typeof audio.squeak === 'function') {
          audio.squeak();
        }
      } else if (name === 'cursor.nearby.pat') {
        pet.idleTime = 0;
        if (res.patDir) pet.dir = res.patDir;
        spawnParticles('star', prefersReducedMotion ? 1 : 3, pet.x + pet.dir * sz * 0.32, pet.y - sz * 0.45);
        if (!quietMode && audio && typeof audio.pop === 'function') {
          audio.pop();
        }
      }
      wakeLoopNow();
      return res;
    }

    function spawnFood(kind, x, y) {
      if (foods.length >= MAX_FOOD_QUEUE) {
        say('零食已经堆满啦，等我吃完再喂吧~', 2000, true);
        return false;
      }
      const fx = Math.min(Math.max(x, 60), W - 60);
      const fy = Math.min(Math.max(y, 60), getGroundY() - 24);
      foods.push({ kind, x: fx, y: fy, vy: 0, eaten: false });
      if (!quietMode) audio.pop();
      if (pet.state === 'nap') {
        wakeFromNap({ immediate: true });
      }
      say(kind === 'apple' ? '哇！是脆脆的红苹果！' : '哇！鲜嫩的小竹笋！', 2200);
      wakeLoopNow();
      return true;
    }

    function triggerAction(actionId, duration = 1.4, particle = 'star', line = null, sfx = 'pop') {
      clearBatch3Motion();
      if (pet.state === 'nap') wakeFromNap({ immediate: true });
      pet.state = actionId;
      pet.stateTimer = duration;
      pet.idleTime = 0;
      if (particle) spawnParticles(particle, 4);
      if (!quietMode && sfx && typeof audio[sfx] === 'function') audio[sfx]();
      if (line) say(line, 2800);
      wakeLoopNow();
    }

    // Hoisted constant pixel maps/palettes & cached radial sprites (zero per-frame GC)
    const PIXEL_APPLE_MAP = [
      '....gg....', '...g.s....', '..ooooooo.', '.orrrrrrro', 'orhhrrrrro',
      'orrhrrrrro', 'orrrrrrdro', 'orrrrrddro', '.orrrddro.', '..oooooo..'
    ];
    const PIXEL_APPLE_PAL = { o: '#2b1810', r: '#e03c3c', h: '#ff9696', d: '#9c1e24', s: '#6e4222', g: '#54b054' };
    const PIXEL_BAMBOO_MAP = [
      '...oo...', '..oggo..', '..olgo..', '.ooggoo.', '.olgggo.',
      '.ooccoo.', 'oolgggoo', 'ooccccoo', 'oolggdoo', '.oooooo.'
    ];
    const PIXEL_BAMBOO_PAL = { o: '#2b1810', g: '#63b34d', l: '#9be06e', d: '#3c7a30', c: '#d9c88a' };
    const PIXEL_HEART_MAP = ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'];
    const CRIMSON_HEART_MAP = ['.vv.vv.', 'vrrvrrv', 'vrhrrrv', '.vrrrv.', '..vrv..', '...v...'];
    const CRIMSON_HEART_PAL = { v: '#6d1b4b', r: '#e91e63', h: '#ff9ec7' };
    const PIXEL_BAT_MAP_A = ['k.......k', 'kk.k.k.kk', 'kkkkrkkkk', '.kkvvvkk.', '...kvk...'];
    const PIXEL_BAT_MAP_B = ['...k.k...', '.kkkrkkk.', 'kkkvvvkkk', 'kk..k..kk', 'k.......k'];
    const PIXEL_BAT_PAL = { k: '#1e1026', v: '#5e1a4a', r: '#ff3868' };

    let shadowSprite = null;
    let blastSprite = null;
    function getShadowSprite() {
      if (!shadowSprite) {
        const c = document.createElement('canvas');
        c.width = 64;
        c.height = 64;
        const sctx = c.getContext('2d');
        const g = sctx.createRadialGradient(32, 32, 3.2, 32, 32, 32);
        g.addColorStop(0, 'rgba(20, 15, 12, 0.22)');
        g.addColorStop(0.55, 'rgba(20, 15, 12, 0.09)');
        g.addColorStop(1, 'rgba(20, 15, 12, 0)');
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, 64, 64);
        shadowSprite = c;
      }
      return shadowSprite;
    }

    function getBlastSprite() {
      if (!blastSprite) {
        const c = document.createElement('canvas');
        c.width = 96;
        c.height = 96;
        const bctx = c.getContext('2d');
        const g = bctx.createRadialGradient(48, 48, 2, 48, 48, 48);
        g.addColorStop(0, 'rgba(255, 255, 255, 1)');
        g.addColorStop(0.45, 'rgba(255, 232, 56, 0.8)');
        g.addColorStop(1, 'rgba(255, 200, 0, 0)');
        bctx.fillStyle = g;
        bctx.fillRect(0, 0, 96, 96);
        blastSprite = c;
      }
      return blastSprite;
    }

    // Soft natural elliptical ground shadow using cached radial sprite (zero per-frame gradient alloc)
    function drawSoftGroundShadow(cx, groundY, sz, heightAbove) {
      if (!showShadow) return;
      const scale = Math.max(0.28, 1 - heightAbove / 420);
      const rx = Math.max(18, sz * 0.25 * scale);
      const ry = Math.max(3.5, rx * 0.2);
      const sy = groundY - ry * 0.7;

      ctx.save();
      ctx.globalAlpha = scale;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(getShadowSprite(), cx - rx, sy - ry, rx * 2, ry * 2);
      ctx.restore();
    }

    function drawPixelApple(cx, cy) {
      const s = 3;
      const ox = Math.round(cx - 5 * s);
      const oy = Math.round(cy - 6 * s);
      for (let r = 0; r < PIXEL_APPLE_MAP.length; r++) {
        const row = PIXEL_APPLE_MAP[r];
        for (let c = 0; c < row.length; c++) {
          const col = PIXEL_APPLE_PAL[row[c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(ox + c * s, oy + r * s, s, s);
          }
        }
      }
    }

    function drawPixelBamboo(cx, cy) {
      const s = 3;
      const ox = Math.round(cx - 4 * s);
      const oy = Math.round(cy - 7 * s);
      for (let r = 0; r < PIXEL_BAMBOO_MAP.length; r++) {
        const row = PIXEL_BAMBOO_MAP[r];
        for (let c = 0; c < row.length; c++) {
          const col = PIXEL_BAMBOO_PAL[row[c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(ox + c * s, oy + r * s, s, s);
          }
        }
      }
    }

    function drawPixelHeart(x, y, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 3;
      ctx.fillStyle = '#ff5b7f';
      for (let r = 0; r < PIXEL_HEART_MAP.length; r++) {
        const row = PIXEL_HEART_MAP[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] === 'r') ctx.fillRect(Math.round(x + c * s), Math.round(y + r * s), s, s);
        }
      }
      ctx.restore();
    }

    function drawPixelStar(x, y, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 3;
      ctx.fillStyle = '#ffd64d';
      ctx.fillRect(Math.round(x + s), Math.round(y), s, s * 3);
      ctx.fillRect(Math.round(x), Math.round(y + s), s * 3, s);
      ctx.restore();
    }

    // Glowing crimson-violet pixel heart (Lilith signature particle)
    function drawCrimsonHeart(x, y, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 3;
      for (let r = 0; r < CRIMSON_HEART_MAP.length; r++) {
        const row = CRIMSON_HEART_MAP[r];
        for (let c = 0; c < row.length; c++) {
          const col = CRIMSON_HEART_PAL[row[c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(Math.round(x + c * s), Math.round(y + r * s), s, s);
          }
        }
      }
      ctx.restore();
    }

    // Animated 2-frame flapping pixel mini-bat
    function drawPixelBat(x, y, alpha, life) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 2;
      const map = (Math.floor(life * 10) % 2 === 0) ? PIXEL_BAT_MAP_A : PIXEL_BAT_MAP_B;
      for (let r = 0; r < map.length; r++) {
        const row = map[r];
        for (let c = 0; c < row.length; c++) {
          const col = PIXEL_BAT_PAL[row[c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(Math.round(x + c * s), Math.round(y + r * s), s, s);
          }
        }
      }
      ctx.restore();
    }

    // Arcane magenta-violet twinkling magic sparkle
    function drawArcaneSparkle(x, y, alpha, life) {
      ctx.save();
      ctx.globalAlpha = alpha * (0.65 + 0.35 * Math.sin(life * 18));
      const s = 3;
      const ox = Math.round(x);
      const oy = Math.round(y);
      ctx.fillStyle = '#c84bff';
      ctx.fillRect(ox + s, oy, s, s * 3);
      ctx.fillRect(ox, oy + s, s * 3, s);
      ctx.fillStyle = '#ffd1f3';
      ctx.fillRect(ox + s, oy + s, s, s);
      ctx.restore();
    }

    function drawElectricSpark(p, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = p.size || 4;
      const ox = Math.round(p.x);
      const oy = Math.round(p.y);
      ctx.fillStyle = '#ffbf00';
      ctx.fillRect(ox - 1, oy - 1, s + 2, s + 2);
      ctx.fillStyle = alpha > 0.55 ? '#ffffff' : '#fff04d';
      ctx.fillRect(ox, oy, s, s);
      ctx.restore();
    }

    function strokePolyline(pts) {
      if (!pts || pts.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    }

    function drawLightningFX() {
      if (lightningBolts.length === 0 && impactRings.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 1. Impact shockwave rings & target flash
      for (const ring of impactRings) {
        const prog = ring.life / ring.maxLife;
        const alpha = Math.max(0, 1 - prog);
        const r = 8 + ring.maxR * (1 - Math.pow(1 - prog, 2));

        // Bright golden radial blast at target (cached sprite; omitted under reduced-motion)
        if (!prefersReducedMotion && prog < 0.55) {
          const blastA = (1 - prog / 0.55) * 0.65;
          const br = r * 0.9;
          ctx.save();
          ctx.globalAlpha = blastA;
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(getBlastSprite(), ring.x - br, ring.y - br, br * 2, br * 2);
          ctx.restore();
        }

        // Outer electric ring
        ctx.strokeStyle = `rgba(255, 224, 48, ${(alpha * 0.9).toFixed(2)})`;
        ctx.lineWidth = Math.max(1.5, 4.5 * alpha);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
        ctx.stroke();

        // Crisp inner white ring
        ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.85).toFixed(2)})`;
        ctx.lineWidth = Math.max(1, 2 * alpha);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, r * 0.68, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 2. Multi-layer jagged Thunderbolt beams
      for (const b of lightningBolts) {
        const alpha = Math.max(0, 1 - b.life / b.maxLife);
        const baseW = b.isSweep ? 0.72 : 1.0;

        // Layer 1: Wide warm electric outer glow
        ctx.strokeStyle = `rgba(255, 210, 20, ${(alpha * 0.36).toFixed(2)})`;
        ctx.lineWidth = 17 * baseW * (0.55 + 0.45 * alpha);
        strokePolyline(b.main);

        // Layer 2: Intense golden-yellow main bolt + forks
        ctx.strokeStyle = `rgba(255, 238, 64, ${(alpha * 0.95).toFixed(2)})`;
        ctx.lineWidth = 6.5 * baseW * (0.5 + 0.5 * alpha);
        strokePolyline(b.main);

        ctx.lineWidth = 3.2 * baseW * alpha;
        for (const br of b.branches) strokePolyline(br);

        // Layer 3: Blinding white-hot inner core
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 2.6 * baseW * alpha;
        strokePolyline(b.main);

        ctx.lineWidth = 1.3 * baseW * alpha;
        for (const br of b.branches) strokePolyline(br);

        // Origin electric burst star at Pikachu
        const starR = (b.isSweep ? 11 : 18) * alpha;
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(b.x1, b.y1, starR * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    function enterLiftedFromGesture() {
      const sz = getSpriteSize();
      let headTopOffset = Math.round(sz * 0.82);
      if (window.PetApp.spriteRenderer && typeof window.PetApp.spriteRenderer.getHitBounds === 'function') {
        const b = window.PetApp.spriteRenderer.getHitBounds(activeChar, pet, userScale);
        if (b && Number.isFinite(b.top)) {
          headTopOffset = Math.max(40, Math.min(sz * 1.1, Math.round(pet.y - b.top)));
        }
      }
      liftHeadAnchorOffset = headTopOffset;
      pet.isDragging = true;
      pet.isLifted = true;
      pet.dragMoved = true;
      pet.state = 'drag';
      pet.idleTime = 0;
      pet.vx = 0;
      pet.vy = 0;
      pet.bounceCount = 0;
      pet.lastDragTime = performance.now();
      pet.lastMouseX = pointerX;
      pet.lastMouseY = pointerY;
      setStageCursor('grabbing');
      if (!quietMode) audio.pop();
      wakeLoopNow();
    }

    function cancelActivePointer() {
      clearBatch3Motion();
      const prev = director
        ? director.pointerCancel()
        : (pet.isDragging ? (pet.isLifted ? 'lifted' : 'drag') : 'idle');
      const wasActive = pet.isDragging || pet.isLifted || prev !== 'idle';
      pet.isDragging = false;
      pet.isLifted = false;
      pet.dragMoved = false;
      if (wasActive) {
        pet.vx = Math.max(-LIFT_THROW_MAX_VX, Math.min(LIFT_THROW_MAX_VX, pet.vx * 0.25));
        pet.vy = Math.max(0, Math.min(LIFT_THROW_MAX_VY, pet.vy * 0.25));
        if (pet.state === 'drag' && pet.y >= getGroundY() - 0.5) {
          pet.state = 'idle';
          pet.stateTimer = 2.0;
        }
        setStageCursor(thunderboltMode ? 'crosshair' : 'default');
        wakeLoopNow();
      }
    }

    let lastTime = performance.now();
    let zzzTimer = 0;
    // Hoisted reusable payload/context objects for zero per-frame allocation in update()
    const gazePayload = { dx: 0, dy: 0, speed: 0, reducedMotion: false };
    const dodgePayload = {
      cursorX: 0, cursorY: 0, cursorVx: 0, cursorVy: 0,
      petX: 0, petY: 0, windowWidth: 0, marginPx: 58, reducedMotion: false
    };
    const nearbyPetCenter = { x: 0, y: 0 };
    const nearbyHeuristicOpts = { nearRadius: 200, minDist: 28, nowMs: 0 };
    const directorTickCtx = { reducedMotion: false, blockLift: false, petState: 'idle', vx: 0, vy: 0 };
    const idleVariantOpts = { idleSec: 0, hour: 12 };
    const hatImpulsePayload = { strength: 0, reducedMotion: false };
    const zzzAlphaExtra = { alphaScale: 1 };

    function tryDetectNearbyPat(nowMs) {
      if (!director || quietMode || focusMode || thunderboltMode || pet.isDragging || pet.isLifted) return false;
      if (pet.state !== 'idle' || dodgeMotion || director.getGestureState() !== 'idle') return false;
      if (cursorTrail.length < 4) return false;
      if (hitTestPet(pointerX, pointerY)) return false;
      const detect = window.PetApp.actionDirector && window.PetApp.actionDirector.detectNearbyClickHeuristic;
      if (typeof detect !== 'function') return false;

      const sz = getSpriteSize();
      nearbyPetCenter.x = pet.x;
      nearbyPetCenter.y = pet.y - sz * 0.5;
      nearbyHeuristicOpts.nearRadius = director.config.pawPatNearRadiusPx;
      nearbyHeuristicOpts.minDist = director.config.pawPatMinDistPx;
      nearbyHeuristicOpts.nowMs = nowMs;

      const hit = detect(cursorTrail, nearbyPetCenter, nearbyHeuristicOpts);
      if (!hit.triggered) return false;
      cursorTrail.length = 0;
      const res = emitPetEvent('cursor.nearby.pat', { dx: hit.dx, dy: hit.dy });
      return Boolean(res && res.accepted);
    }

    function update(dt) {
      const groundY = getGroundY();
      const sz = getSpriteSize();
      const nowMs = performance.now();
      pet.animTime += dt;

      // Decay cursor velocity to 0 shortly after mouse stops moving so stare dwell & abrupt-stop work accurately
      if (lastCursorSampleMs > 0 && nowMs - lastCursorSampleMs > 120) {
        cursorVx = 0;
        cursorVy = 0;
        cursorSpeed = 0;
      }

      if (director) {
        const canGaze = cursorKnown &&
          !quietMode &&
          !focusMode &&
          !thunderboltMode &&
          !pet.isDragging &&
          !pet.isLifted &&
          (pet.state === 'idle' || pet.state === 'walk');
        if (canGaze) {
          const dx = pointerX - pet.x;
          const dy = pointerY - (pet.y - sz * 0.55);
          if (Math.hypot(dx, dy) < director.config.gazeRadius) {
            gazePayload.dx = dx;
            gazePayload.dy = dy;
            gazePayload.speed = cursorSpeed;
            gazePayload.reducedMotion = prefersReducedMotion;
            director.emit('cursor.near', gazePayload);
          } else {
            director.emit('cursor.away');
          }
        } else {
          director.emit('cursor.away');
        }

        const prevGesture = director.getGestureState();
        directorTickCtx.reducedMotion = prefersReducedMotion;
        directorTickCtx.blockLift = quietMode || thunderboltMode;
        directorTickCtx.petState = pet.state;
        directorTickCtx.vx = pet.vx;
        directorTickCtx.vy = pet.vy;
        director.tick(dt, directorTickCtx);
        if (prevGesture === 'pending' && director.getGestureState() === 'lifted') {
          clearBatch3Motion();
          enterLiftedFromGesture();
        }
        pet.pose = director.pose;

        // Consume curious stare approach request (2 small steps toward cursor, clamped & never in cursor's face)
        const approachReq = typeof director.consumePendingApproach === 'function' ? director.consumePendingApproach() : null;
        if (
          approachReq &&
          !quietMode &&
          !focusMode &&
          !thunderboltMode &&
          !pet.isDragging &&
          !pet.isLifted &&
          !dodgeMotion &&
          pet.state === 'idle' &&
          director.getGestureState() === 'idle'
        ) {
          const margin = Math.max(58, sz * 0.45);
          const lo = Math.min(margin, W * 0.5);
          const hi = Math.max(lo, W - margin);
          const nextTarget = Math.min(Math.max(pet.x + approachReq.dir * approachReq.stepDist, lo), hi);
          if (Math.abs(nextTarget - pet.x) >= 6) {
            approachTargetX = nextTarget;
            pet.state = 'walk';
            pet.dir = nextTarget >= pet.x ? 1 : -1;
            pet.stateTimer = Math.max(0.25, Math.abs(nextTarget - pet.x) / 66 + 0.05);
            wakeLoopNow();
          }
        }

        // Check abrupt-stop nearby-click heuristic when mouse recently halted near pet
        if (cursorTrail.length >= 4 && nowMs - lastCursorSampleMs >= 110 && nowMs - lastCursorSampleMs <= 340) {
          tryDetectNearbyPat(nowMs);
        }
      }

      pet.blinkTimer -= dt;
      if (pet.blinkTimer <= 0) {
        pet.isBlinking = !pet.isBlinking;
        pet.blinkTimer = pet.isBlinking ? 0.13 : 2.2 + Math.random() * 3.2;
      }

      pet.hatLagY *= Math.exp(-dt * 10);

      for (let i = foods.length - 1; i >= 0; i--) {
        const f = foods[i];
        if (f.y < groundY - 12) {
          f.vy += 900 * dt;
          f.y += f.vy * dt;
          if (f.y >= groundY - 12) {
            f.y = groundY - 12;
            f.vy = 0;
          }
        }
      }

      // Priority: food only claims pet from interruptible ground states (never interrupts drag/pending-hold/airborne/thunderbolt/actions)
      const isPointerPending = Boolean(director && director.getGestureState() === 'pending');
      const isAirborne = pet.y < groundY || pet.vy < 0;
      const canChaseFood = !pet.isDragging && !isPointerPending && !isAirborne && !thunderboltMode
        && (pet.state === 'idle' || pet.state === 'walk' || pet.state === 'nap');
      if (canChaseFood && foods.length > 0) {
        if (pet.state === 'nap') wakeFromNap({ immediate: true });
        pet.targetFood = foods[0];
        pet.state = 'eat';
        pet.eatTimer = 0;
      }

      let contactSquashApplied = false;

      if (isPointerPending && !pet.isDragging) {
        // Press-and-hold disambiguation window (<=450ms): freeze locomotion/physics so a
        // walking/eating/airborne pet does not wander or fall away from the held cursor
        // before the gesture resolves to poke / drag / lifted.
        pet.idleTime = 0;
      } else if (pet.isDragging) {
        pet.state = 'drag';
        pet.idleTime = 0;
        if (pet.isLifted) {
          const minLiftY = Math.max(90, Math.min(liftHeadAnchorOffset, groundY - 12));
          const maxLiftY = Math.max(minLiftY, groundY - 10);
          const targetX = Math.min(Math.max(pointerX, 55), W - 55);
          const targetY = Math.min(Math.max(pointerY + liftHeadAnchorOffset, minLiftY), maxLiftY);
          const follow = 1 - Math.exp(-dt * 22);
          pet.x += (targetX - pet.x) * follow;
          pet.y += (targetY - pet.y) * follow;
        }
        if (performance.now() - pet.lastDragTime > 30) {
          const dragDecay = Math.exp(-dt * 12);
          pet.vx *= dragDecay;
          pet.vy *= dragDecay;
        }
        pet.hatLagY = Math.max(-2, Math.min(2, -pet.vy * 0.003));
      } else if (isAirborne) {
        pet.vy += 1550 * dt;
        pet.x += pet.vx * dt;
        pet.y += pet.vy * dt;
        pet.hatLagY = Math.max(-2.5, Math.min(2, -pet.vy * 0.004));

        const margin = Math.max(48, sz * 0.4);
        if (pet.x < margin || pet.x > W - margin) {
          const hitLeft = pet.x < margin;
          const impactVx = Math.abs(pet.vx);
          pet.x = hitLeft ? margin : W - margin;
          pet.vx = hitLeft ? Math.abs(pet.vx) * 0.6 : -Math.abs(pet.vx) * 0.6;
          pet.dir = hitLeft ? 1 : -1;
          if (impactVx > 90) {
            const wallNorm = Math.min(1, (impactVx - 90) / 660);
            const wallAmt = (0.04 + 0.12 * wallNorm) * (prefersReducedMotion ? 0.35 : 1);
            applySquash(1 - wallAmt, 1 + wallAmt * 0.85);
            contactSquashApplied = true;
            if (director && impactVx > 160) {
              hatImpulsePayload.strength = Math.min(0.8, impactVx / 650);
              hatImpulsePayload.reducedMotion = prefersReducedMotion;
              director.emit('pet.hat.impulse', hatImpulsePayload);
            }
          }
        }

        if (pet.y >= groundY) {
          pet.y = groundY;
          const impactVy = Math.abs(pet.vy);
          if (impactVy >= LAND_MIN_IMPACT_VY) {
            const u = Math.min(1, (impactVy - LAND_MIN_IMPACT_VY) / 1120);
            const rawAmt = 0.05 + 0.27 * Math.pow(u, 0.75);
            const amt = prefersReducedMotion ? rawAmt * 0.35 : rawAmt;
            const sx = clampSquash(1 + amt);
            applySquash(sx, 1 / sx);
            contactSquashApplied = true;
          }
          if (director && impactVy >= 200) {
            hatImpulsePayload.strength = Math.min(1, impactVy / 700);
            hatImpulsePayload.reducedMotion = prefersReducedMotion;
            director.emit('pet.hat.impulse', hatImpulsePayload);
          }
          if (impactVy >= 150) {
            let dustCount = Math.min(10, Math.max(2, Math.round((impactVy - 100) / 110)));
            if (prefersReducedMotion) dustCount = Math.min(3, dustCount);
            spawnParticles('dust', dustCount, pet.x, groundY - 4);
          }
          if (!quietMode && impactVy >= LAND_SFX_MIN_VY && (pet.bounceCount === 0 || impactVy >= LAND_SFX_REPEAT_MIN_VY)) {
            audio.land();
          }

          let reboundVy = 0;
          if (!prefersReducedMotion && impactVy >= LAND_BOUNCE_MIN_VY && pet.bounceCount < LAND_MAX_BOUNCES) {
            const t = Math.min(1, (impactVy - LAND_BOUNCE_MIN_VY) / 1100);
            const restitution = 0.42 - 0.14 * t;
            const candidate = impactVy * restitution;
            if (candidate >= LAND_MIN_REBOUND_VY) {
              reboundVy = candidate;
            }
          }

          if (reboundVy > 0) {
            pet.vy = -reboundVy;
            pet.vx *= 0.72;
            pet.bounceCount += 1;
          } else {
            pet.vy = 0;
            pet.vx *= 0.4;
            pet.bounceCount = 0;
            if (pet.state === 'drag') {
              pet.state = 'idle';
              pet.stateTimer = 2.5;
            }
          }
        }
      } else {
        pet.y = groundY;
        pet.vy = 0;
        pet.bounceCount = 0;
        pet.vx *= Math.pow(0.05, dt);
        if (pet.state === 'drag') {
          pet.state = 'idle';
          pet.stateTimer = 2.5;
        }

        // Follow-cursor mode: steer toward stand-off target; suppressed by
        // quiet/focus/thunderbolt/drag/lift/nap/eat/dodge (see cursor-follow).
        let followSteer = null;
        if (cursorFollow && !cursorFollow.followSuppressed({
          enabled: followCursorEnabled, quiet: quietMode, focus: focusMode,
          thunderbolt: thunderboltMode, dragging: pet.isDragging, lifted: pet.isLifted,
          pending: isPointerPending, dodging: Boolean(dodgeMotion), state: pet.state,
          hidden: document.hidden || (panel && !panel.classList.contains('hidden')) || (ctxMenu && !ctxMenu.classList.contains('hidden')), cursorKnown, cursorInside: pointerInsideWindow
        }) && foods.length === 0) {
          followSteer = cursorFollow.computeFollowTarget({
            petX: pet.x, cursorX: pointerX, windowWidth: W,
            margin: Math.max(58, sz * 0.45), cursorSpeed
          });
        }
        if (followSteer && followSteer.shouldMove && (pet.state === 'idle' || pet.state === 'walk')) {
          followWalkActive = true;
          followWalkSpeed = followSteer.speed;
          approachTargetX = followSteer.targetX;
          pet.dir = followSteer.dir;
          pet.state = 'walk';
          pet.stateTimer = Math.max(pet.stateTimer, 0.6);
          pet.idleTime = 0;
        } else if (followWalkActive && (!followSteer || !followSteer.shouldMove)) {
          followWalkActive = false;
          approachTargetX = null;
          if (pet.state === 'walk') { pet.state = 'idle'; pet.stateTimer = 3; }
        }

        if (dodgeMotion) {
          dodgeMotion.elapsed += dt;
          const p = Math.min(1, dodgeMotion.elapsed / Math.max(0.05, dodgeMotion.duration));
          const ease = 1 - Math.pow(1 - p, 2);
          const margin = Math.max(58, sz * 0.45);
          const lo = Math.min(margin, W * 0.5);
          const hi = Math.max(lo, W - margin);
          pet.x = Math.min(Math.max(dodgeMotion.startX + (dodgeMotion.targetX - dodgeMotion.startX) * ease, lo), hi);
          if (p >= 1) {
            dodgeMotion = null;
          }
        } else if (pet.state === 'eat') {
          if (!pet.targetFood || pet.targetFood.eaten) {
            pet.targetFood = foods[0] || null;
            pet.eatTimer = 0;
          }
          if (!pet.targetFood) {
            pet.state = 'idle';
            pet.stateTimer = 2;
            pet.eatTimer = 0;
          } else {
            const dx = pet.targetFood.x - pet.x;
            if (Math.abs(dx) > 34) {
              pet.dir = dx >= 0 ? 1 : -1;
              pet.x += pet.dir * 135 * dt;
            } else {
              pet.eatTimer += dt;
              if (pet.eatTimer > 0.35 && Math.random() < dt * 8) {
                spawnParticles('crumb', 2, pet.targetFood.x, groundY - 18);
              }
              if (pet.eatTimer >= 1.15) {
                if (!quietMode) audio.eat();
                const idx = foods.indexOf(pet.targetFood);
                if (idx >= 0) foods.splice(idx, 1);
                pet.targetFood.eaten = true;
                pet.targetFood = null;
                pet.eatTimer = 0;
                if (typeof activeChar.onEatComplete === 'function' && activeChar.onEatComplete(api)) {
                  // Handled by character hook
                } else {
                  spawnParticles('heart', 4);
                  pet.state = 'petted';
                  pet.stateTimer = 1.4;
                  say(getActiveLines().eat || '啊呜~ 真香！', 2200);
                }
              }
            }
          }
        } else if (pet.state === 'walk') {
          if (quietMode || focusMode) {
            approachTargetX = null;
            pet.state = 'idle';
            pet.stateTimer = 4;
          } else {
            pet.x += pet.dir * (followWalkActive ? followWalkSpeed : 66) * dt;
            pet.stateTimer -= dt;
            const margin = Math.max(58, sz * 0.45);
            const lo = Math.min(margin, W * 0.5);
            const hi = Math.max(lo, W - margin);
            let flipped = false;
            if (pet.x < lo) { pet.x = lo; pet.dir = 1; flipped = true; approachTargetX = null; }
            if (pet.x > hi) { pet.x = hi; pet.dir = -1; flipped = true; approachTargetX = null; }
            if (flipped && director) {
              hatImpulsePayload.strength = 0.48;
              hatImpulsePayload.reducedMotion = prefersReducedMotion;
              director.emit('pet.hat.impulse', hatImpulsePayload);
            }
            const reachedApproach = approachTargetX !== null &&
              ((pet.dir > 0 && pet.x >= approachTargetX) || (pet.dir < 0 && pet.x <= approachTargetX));
            if (reachedApproach) {
              pet.x = Math.min(Math.max(approachTargetX, lo), hi);
              approachTargetX = null;
              followWalkActive = false;
              pet.state = 'idle';
              pet.stateTimer = 3 + Math.random() * 2.5;
              if (director) {
                hatImpulsePayload.strength = 0.4;
                hatImpulsePayload.reducedMotion = prefersReducedMotion;
                director.emit('pet.hat.impulse', hatImpulsePayload);
              }
            } else if (pet.stateTimer <= 0 && !followWalkActive) {
              approachTargetX = null;
              pet.state = 'idle';
              pet.stateTimer = 3 + Math.random() * 4;
              if (director) {
                hatImpulsePayload.strength = 0.55;
                hatImpulsePayload.reducedMotion = prefersReducedMotion;
                director.emit('pet.hat.impulse', hatImpulsePayload);
              }
            }
          }
        } else if (pet.state === 'nap') {
          const napPhase = (director && pet.pose) ? pet.pose.napPhase : 'sleeping';
          if (director && napPhase === 'awake') {
            pet.state = 'idle';
            pet.idleTime = 0;
            pet.stateTimer = 4 + Math.random() * 3;
          } else {
            if (napPhase === 'sleeping' || (napPhase === 'entering' && pet.pose && pet.pose.napProgress >= 0.5)) {
              zzzTimer += dt;
              if (zzzTimer > 1.35) {
                zzzTimer = 0;
                zzzAlphaExtra.alphaScale = napPhase === 'entering' ? 0.45 : 1;
                spawnParticles('zzz', 1, pet.x + pet.dir * 16, pet.y - sz * 0.72, zzzAlphaExtra);
              }
            }
            if (napPhase === 'sleeping' && pet.stateTimer > 0) {
              pet.stateTimer -= dt;
              if (pet.stateTimer <= 0) {
                wakeFromNap({ line: getActiveLines().wake || '伸个懒腰醒啦~' });
              }
            }
          }
        } else if (pet.state !== 'idle') {
          pet.stateTimer -= dt;
          if (pet.stateTimer <= 0) {
            pet.state = 'idle';
            pet.stateTimer = 3 + Math.random() * 3;
          }
        } else {
          pet.idleTime += dt;
          pet.stateTimer -= dt;
          const poseBusy = Boolean(pet.pose && (pet.pose.reaction || pet.pose.idleVariant));
          if (thunderboltMode) {
            pet.dir = pointerX >= pet.x ? 1 : -1;
            pet.stateTimer = 2;
          } else if (pet.idleTime > 26 && !followCursorEnabled && !focusMode && !quietMode && !poseBusy) {
            startNap(45 + Math.random() * 45, getActiveLines().nap || '打个盹… Zzz');
          } else {
            if (!focusMode && !quietMode && !isPointerPending && !poseBusy && director && director.canTryIdleVariant(pet.idleTime)) {
              idleVariantOpts.idleSec = pet.idleTime;
              idleVariantOpts.hour = new Date().getHours();
              const vRes = director.tryTriggerIdleVariant(idleVariantOpts);
              if (vRes.accepted) {
                if (vRes.variant === 'countStars') {
                  spawnParticles('twinkleStar', prefersReducedMotion ? 1 : 2, pet.x, pet.y - sz * 0.94);
                }
                wakeLoopNow();
              }
            }
            if (pet.stateTimer <= 0) {
              if (isPointerPending || (pet.pose && (pet.pose.reaction || pet.pose.idleVariant))) {
                pet.stateTimer = 1.5;
              } else if (!focusMode && !quietMode && typeof activeChar.onIdleCheck === 'function' && activeChar.onIdleCheck(api)) {
                // Handled by character autonomous idle behavior (e.g., late-night wine sip)
              } else if (!followCursorEnabled && !focusMode && !quietMode && Math.random() < 0.65) {
                pet.state = 'walk';
                pet.dir = Math.random() < 0.5 ? -1 : 1;
                pet.stateTimer = 2.2 + Math.random() * 3.5;
              } else {
                pet.stateTimer = 3 + Math.random() * 3;
              }
            }
          }
        }
      }

      // Spring equilibrium offset for lift / drag / airborne stretch (cleared immediately on ground settle).
      // Skip spring integration on the exact impact contact frame so peak squish renders for one frame.
      if (!contactSquashApplied) {
        let targetSX = 1;
        let targetSY = 1;
        const poseLiftActive = Boolean(pet.isLifted || (pet.pose && pet.pose.lifted > 0));
        if (poseLiftActive && pet.pose && pet.pose.squashHint) {
          targetSX = pet.pose.squashHint.x;
          targetSY = Math.min(LIFT_SQUASH_MAX, pet.pose.squashHint.y);
        } else if (pet.isDragging) {
          const dragScale = prefersReducedMotion ? 0.25 : 1;
          const hx = Math.min(1, Math.abs(pet.vx) / 950) * 0.08 * dragScale;
          const hy = Math.min(1, Math.abs(pet.vy) / 950) * 0.09 * dragScale;
          targetSX = 1 + hx - hy * 0.7;
          targetSY = 1 + hy - hx * 0.7;
        } else if (pet.y < groundY || pet.vy < 0) {
          const airNorm = Math.min(1, Math.abs(pet.vy) / 1100);
          const airStretch = airNorm * (prefersReducedMotion ? 0.015 : 0.07);
          targetSY = 1 + airStretch;
          targetSX = 1 - airStretch * 0.85;
        } else if (pet.pose && pet.pose.squashHint) {
          targetSX = pet.pose.squashHint.x;
          targetSY = Math.min(LIFT_SQUASH_MAX, pet.pose.squashHint.y);
        }
        stepSquashSpring(dt, targetSX, targetSY);
        if (poseLiftActive && pet.squashY > LIFT_SQUASH_MAX) {
          pet.squashY = LIFT_SQUASH_MAX;
          if (pet.squashVY > 0) pet.squashVY = 0;
        }
      }

      // Continuous sweeping Thunderbolt when holding left mouse button
      if (thunderboltMode && thunderboltHolding) {
        thunderboltHoldTimer += dt;
        const sweepInterval = prefersReducedMotion ? 0.18 : 0.068;
        if (thunderboltHoldTimer >= sweepInterval) {
          thunderboltHoldTimer = 0;
          fireThunderboltAt(pointerX, pointerY, true);
        }
      }

      // Update active lightning bolts & dynamic crackle re-jitter (disabled under reduced-motion)
      for (let i = lightningBolts.length - 1; i >= 0; i--) {
        const b = lightningBolts[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          lightningBolts.splice(i, 1);
          continue;
        }
        if (!prefersReducedMotion) {
          b.rejitTimer += dt;
          if (b.rejitTimer >= 0.045) {
            b.rejitTimer = 0;
            const ox = pet.x + pet.dir * sz * 0.16;
            const oy = pet.y - sz * 0.52;
            b.x1 = ox;
            b.y1 = oy;
            const g = buildBoltGeometry(ox, oy, b.x2, b.y2, b.isSweep);
            b.main = g.main;
            b.branches = g.branches;
          }
        }
      }

      for (let i = impactRings.length - 1; i >= 0; i--) {
        const r = impactRings[i];
        r.life += dt;
        if (r.life >= r.maxLife) impactRings.splice(i, 1);
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.type === 'dust' || p.type === 'crumb' || p.type === 'sweat') p.vy += 180 * dt;
        else if (p.type === 'confetti') {
          p.vx *= Math.pow(0.35, dt);
          p.vy += 110 * dt;
        } else if (p.type === 'waterDrop') {
          p.vy += 160 * dt;
        } else if (p.type === 'electricSpark') {
          p.vx *= Math.pow(0.18, dt);
          p.vy += 260 * dt;
        }
      }
    }

    function drawThunderboltReticle(mx, my, t) {
      ctx.save();
      const pulse = 1 + 0.14 * Math.sin(t * 14);
      const r = 13 * pulse;
      ctx.strokeStyle = 'rgba(255, 224, 40, 0.92)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 1.5;
      const g = 6;
      const l = 19;
      ctx.beginPath();
      ctx.moveTo(mx - l, my); ctx.lineTo(mx - g, my);
      ctx.moveTo(mx + g, my); ctx.lineTo(mx + l, my);
      ctx.moveTo(mx, my - l); ctx.lineTo(mx, my - g);
      ctx.moveTo(mx, my + g); ctx.lineTo(mx, my + l);
      ctx.stroke();

      ctx.fillStyle = '#fff566';
      ctx.fillRect(Math.round(mx - 2), Math.round(my - 2), 4, 4);
      ctx.restore();
    }

    const drawCharOpts = {
      userScale: 1,
      isFocus: false,
      accessories: null,
      accessoryAdjust: null,
      thunderboltReady: false,
      reducedMotion: false
    };

    // Conservative logical-pixel union of everything drawn by render().
    // Returns null on any invalid/uncertain state so the next frame falls back to full clear.
    function computeDirtyRect(sz, groundY) {
      if (!Number.isFinite(W) || !Number.isFinite(H) || W <= 0 || H <= 0) return null;
      if (!Number.isFinite(sz) || sz <= 0 || !Number.isFinite(groundY)) return null;
      if (!Number.isFinite(pet.x) || !Number.isFinite(pet.y)) return null;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let invalid = false;

      const include = (x1, y1, x2, y2) => {
        if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) {
          invalid = true;
          return;
        }
        if (x1 < minX) minX = x1;
        if (y1 < minY) minY = y1;
        if (x2 > maxX) maxX = x2;
        if (y2 > maxY) maxY = y2;
      };

      // Pet body + accessories (incl. user adjust) + aura + squash/float/hatLag + ground shadow
      const petHalfW = sz * 1.4 + 90;
      const petTopSpan = sz * 2.0 + 90;
      const petBottomY = Math.max(groundY, pet.y) + 48;
      include(pet.x - petHalfW, pet.y - petTopSpan, pet.x + petHalfW, petBottomY);

      // Float preset draws up to 4 lagging afterimages in spriteRenderer while moving
      const isFloat = Boolean(activeChar && activeChar.isStaticSingle && activeChar.motionPreset === 'float');
      if (isFloat) {
        if (lastFloatCharId !== activeChar.id) {
          lastFloatCharId = activeChar.id;
          floatTrailPts.length = 0;
          lastFloatX = pet.x;
          lastFloatY = pet.y;
          lastFloatMoveTime = pet.animTime;
          floatTrailIdleFrames = 0;
        }
        const moved = lastFloatX === null || Math.abs(pet.x - lastFloatX) > 0.5 || Math.abs(pet.y - lastFloatY) > 0.5;
        if (moved) {
          if (floatTrailPts.length === 0 && lastFloatX !== null && lastFloatY !== null) {
            floatTrailPts.push({ x: lastFloatX, y: lastFloatY, t: pet.animTime });
          }
          lastFloatX = pet.x;
          lastFloatY = pet.y;
          lastFloatMoveTime = pet.animTime;
          floatTrailIdleFrames = 0;
          floatTrailPts.push({ x: pet.x, y: pet.y, t: pet.animTime });
          while (floatTrailPts.length > 6 && pet.animTime - floatTrailPts[0].t > 0.5) {
            floatTrailPts.shift();
          }
          if (floatTrailPts.length > 64) return null;
        } else if (floatTrailPts.length > 0) {
          floatTrailIdleFrames += 1;
          if (floatTrailIdleFrames >= 6 && pet.animTime - lastFloatMoveTime >= 0.45) {
            floatTrailPts.length = 0;
          }
        }
        for (let i = 0; i < floatTrailPts.length; i++) {
          const tp = floatTrailPts[i];
          include(tp.x - petHalfW, tp.y - petTopSpan, tp.x + petHalfW, Math.max(groundY, tp.y) + 48);
        }
      } else if (floatTrailPts.length > 0) {
        floatTrailPts.length = 0;
        lastFloatCharId = '';
        lastFloatX = null;
        lastFloatY = null;
      }

      for (let i = 0; i < foods.length; i++) {
        const f = foods[i];
        include(f.x - 56, f.y - 56, f.x + 56, f.y + 56);
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        include(p.x - 56, p.y - 56, p.x + 56, p.y + 56);
      }

      for (let i = 0; i < lightningBolts.length; i++) {
        const b = lightningBolts[i];
        include(
          Math.min(b.x1, b.x2) - 72,
          Math.min(b.y1, b.y2) - 72,
          Math.max(b.x1, b.x2) + 72,
          Math.max(b.y1, b.y2) + 72
        );
        // Branches can extend >72px past endpoints; include actual polyline vertices too
        if (b.main) {
          for (let j = 0; j < b.main.length; j++) {
            const pt = b.main[j];
            include(pt.x - 24, pt.y - 24, pt.x + 24, pt.y + 24);
          }
        }
        if (b.branches) {
          for (let j = 0; j < b.branches.length; j++) {
            const br = b.branches[j];
            for (let k = 0; k < br.length; k++) {
              const pt = br[k];
              include(pt.x - 24, pt.y - 24, pt.x + 24, pt.y + 24);
            }
          }
        }
      }

      for (let i = 0; i < impactRings.length; i++) {
        const r = impactRings[i];
        const pad = (Number(r.maxR) || 0) + 24;
        include(r.x - pad, r.y - pad, r.x + pad, r.y + pad);
      }

      if (invalid || !Number.isFinite(minX) || !Number.isFinite(maxX)) return null;

      // Expand by DIRTY_PAD and round outward (floor TL, ceil BR) to prevent AA/halo residue
      const x1 = Math.max(0, Math.floor(minX - DIRTY_PAD));
      const y1 = Math.max(0, Math.floor(minY - DIRTY_PAD));
      const x2 = Math.min(W, Math.ceil(maxX + DIRTY_PAD));
      const y2 = Math.min(H, Math.ceil(maxY + DIRTY_PAD));
      if (x2 <= x1 || y2 <= y1) return null;
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }

    function render() {
      const nextDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      if (nextDpr !== dpr) resizeCanvas();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Clear only previous frame's dirty rect; fall back to full clear on first frame,
      // post-resize, or while/immediately after Thunderbolt's full-screen veil is active.
      if (thunderboltMode || !prevDirtyRect) {
        ctx.clearRect(0, 0, W, H);
      } else {
        ctx.clearRect(prevDirtyRect.x, prevDirtyRect.y, prevDirtyRect.w, prevDirtyRect.h);
      }
      // Reset before drawing so any mid-frame error safely triggers a full clear next frame.
      prevDirtyRect = null;
      ctx.imageSmoothingEnabled = false;

      // CRITICAL for Windows Electron transparent windows:
      // Pixels with alpha === 0 are treated as click-through by Windows DWM even when
      // setIgnoreMouseEvents(false) is set. A 0.012 alpha veil is invisible to human eyes
      // yet guarantees 100% of screen pixels catch left/right clicks during Thunderbolt mode!
      if (thunderboltMode) {
        ctx.fillStyle = 'rgba(255, 238, 110, 0.014)';
        ctx.fillRect(0, 0, W, H);
      }

      const groundY = getGroundY();
      const sz = getSpriteSize();
      const floatShadowLift = (activeChar.isStaticSingle && activeChar.motionPreset === 'float') ? 48 * userScale : 0;
      const heightAbove = Math.max(0, groundY - pet.y) + floatShadowLift;

      // Soft natural oval shadow
      drawSoftGroundShadow(pet.x, groundY, sz, heightAbove);

      for (const f of foods) {
        if (f.kind === 'apple') drawPixelApple(f.x, f.y);
        else drawPixelBamboo(f.x, f.y);
      }

      drawCharOpts.userScale = userScale;
      drawCharOpts.isFocus = focusMode;
      drawCharOpts.accessories = getCharAccessories();
      drawCharOpts.accessoryAdjust = getCharAccessoryAdjust(activeChar.id);
      drawCharOpts.thunderboltReady = thunderboltMode;
      drawCharOpts.reducedMotion = prefersReducedMotion;
      window.PetApp.spriteRenderer.drawCharacter(ctx, activeChar, pet, drawCharOpts);

      drawLightningFX();
      if (thunderboltMode) {
        drawThunderboltReticle(pointerX, pointerY, pet.animTime);
      }

      for (const p of particles) {
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        if (p.type === 'heart') drawPixelHeart(p.x, p.y, alpha);
        else if (p.type === 'electricSpark') drawElectricSpark(p, alpha);
        else if (p.type === 'crimsonHeart') drawCrimsonHeart(p.x, p.y, alpha);
        else if (p.type === 'bat') drawPixelBat(p.x, p.y, alpha, p.life);
        else if (p.type === 'arcane') drawArcaneSparkle(p.x, p.y, alpha, p.life);
        else if (p.type === 'star') drawPixelStar(p.x, p.y, alpha);
        else if (p.type === 'zzz') {
          ctx.save();
          ctx.globalAlpha = alpha * (p.alphaScale !== undefined ? p.alphaScale : 1);
          ctx.fillStyle = '#3a2318';
          ctx.font = 'bold 16px "Courier New", monospace';
          ctx.fillText('Z', Math.round(p.x), Math.round(p.y));
          ctx.restore();
        } else if (p.type === 'confetti') {
          ctx.save();
          ctx.globalAlpha = alpha;
          const s = p.size || 3;
          ctx.fillStyle = p.color || '#f6c945';
          ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
          ctx.restore();
        } else if (p.type === 'waterDrop') {
          const ox = Math.round(p.x);
          const oy = Math.round(p.y);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#53b7ff';
          ctx.fillRect(ox + 1, oy, 2, 2);
          ctx.fillRect(ox, oy + 2, 4, 3);
          ctx.fillStyle = '#a6e1ff';
          ctx.fillRect(ox + 1, oy + 2, 1, 1);
          ctx.restore();
        } else if (p.type === 'check') {
          const ox = Math.round(p.x);
          const oy = Math.round(p.y);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#4ea843';
          ctx.fillRect(ox, oy + 4, 2, 2);
          ctx.fillRect(ox + 2, oy + 6, 2, 2);
          ctx.fillRect(ox + 4, oy + 4, 2, 2);
          ctx.fillRect(ox + 6, oy + 2, 2, 2);
          ctx.fillRect(ox + 8, oy, 2, 2);
          ctx.fillStyle = '#8ce35d';
          ctx.fillRect(ox + 4, oy + 4, 2, 1);
          ctx.fillRect(ox + 6, oy + 2, 2, 1);
          ctx.restore();
        } else if (p.type === 'twinkleStar') {
          const ox = Math.round(p.x);
          const oy = Math.round(p.y);
          const tw = 0.55 + 0.45 * Math.sin(p.life * 10);
          ctx.save();
          ctx.globalAlpha = alpha * tw;
          ctx.fillStyle = '#ffd64d';
          ctx.fillRect(ox + 2, oy, 2, 6);
          ctx.fillRect(ox, oy + 2, 6, 2);
          ctx.fillStyle = '#fff8cf';
          ctx.fillRect(ox + 2, oy + 2, 2, 2);
          ctx.restore();
        } else if (p.type === 'sweat') {
          const ox = Math.round(p.x);
          const oy = Math.round(p.y);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#53b7ff';
          ctx.fillRect(ox + 2, oy, 2, 2);
          ctx.fillRect(ox, oy + 2, 6, 4);
          ctx.fillRect(ox + 2, oy + 6, 2, 2);
          ctx.fillStyle = '#e8f8ff';
          ctx.fillRect(ox + 2, oy + 2, 2, 2);
          ctx.restore();
        } else if (p.type === 'crumb') {
          ctx.fillStyle = `rgba(216, 90, 38, ${alpha})`;
          ctx.fillRect(Math.round(p.x), Math.round(p.y), 4, 4);
        } else {
          ctx.fillStyle = `rgba(180, 150, 125, ${alpha})`;
          ctx.fillRect(Math.round(p.x), Math.round(p.y), 5, 5);
        }
      }

      // Leave prevDirtyRect null while Thunderbolt veil covers the entire screen
      // so the first frame after exiting Thunderbolt always clears the full viewport.
      if (!thunderboltMode) {
        prevDirtyRect = computeDirtyRect(sz, groundY);
      }

      updateBubblePosition();
    }

    let started = false;
    let rafId = null;
    let loopTimer = null;
    let onboardingTimer = null;
    let licenseUnsub = null;

    // Progressive first-run onboarding: one hint at a time, advanced only by
    // actually doing the action, persisted per step so an interrupted first
    // session resumes instead of being marked "seen" unseen. Legacy users
    // (hasSeenOnboarding from the old single bubble, no step list) are
    // treated as done and never re-onboarded.
    const ONBOARDING_STEPS = [
      { id: 'greet', hint: '👋 初次见面！点我一下打个招呼，或在我头顶来回搓搓摸摸头' },
      { id: 'drag', hint: '试试按住我拖一拖再松手抛出去，看我 Q 弹落地' },
      { id: 'menu', hint: '右键点我，可以投喂零食、做专属动作，或开启安静勿扰' },
      { id: 'toolbox', hint: '最后点右上角「工具箱」：能换装，还能导入你自己的图片上桌' }
    ];
    let onboardingRetries = 0;
    let onboardingShownStepId = null;
    let onboardingCongratsPending = false;

    function getOnboardingDone() {
      const raw = storage.get('onboardingDoneSteps', null);
      if (Array.isArray(raw)) {
        const known = new Set(ONBOARDING_STEPS.map((s) => s.id));
        return new Set(raw.filter((id) => known.has(id)));
      }
      if (storage.get('hasSeenOnboarding', false)) {
        return new Set(ONBOARDING_STEPS.map((s) => s.id));
      }
      return new Set();
    }

    function isOnboardingComplete() {
      return getOnboardingDone().size >= ONBOARDING_STEPS.length;
    }

    function scheduleOnboardingHint(delayMs) {
      clearTimeout(onboardingTimer);
      onboardingTimer = setTimeout(() => {
        onboardingTimer = null;
        if (!started) return;
        const done = getOnboardingDone();
        const next = ONBOARDING_STEPS.find((s) => !done.has(s.id)) || null;
        if (!next && !onboardingCongratsPending) return;
        // Never force a hint over quiet mode, a hidden window, the open
        // context menu, or the open toolbox panel; retry briefly, then
        // wait for the next start / visibility / quiet-off / completed step.
        const blocked = document.hidden || quietMode ||
          !ctxMenu.classList.contains('hidden') ||
          !panel.classList.contains('hidden');
        if (blocked) {
          onboardingRetries += 1;
          if (onboardingRetries <= 10) scheduleOnboardingHint(4000);
          return;
        }
        onboardingRetries = 0;
        if (!next) {
          onboardingCongratsPending = false;
          say('🎉 新手引导完成！工具箱右上角「?」里随时能重看玩法指南', 5200, true);
          return;
        }
        if (next.id === onboardingShownStepId) return; // already shown this session; don't nag
        onboardingShownStepId = next.id;
        say(`${next.hint}（新手引导 ${done.size}/${ONBOARDING_STEPS.length}）`, 6500, true);
      }, Math.max(0, delayMs || 0));
    }

    function completeOnboardingStep(id, hintDelayMs) {
      const done = getOnboardingDone();
      if (done.has(id)) return false;
      done.add(id);
      storage.set('onboardingDoneSteps', ONBOARDING_STEPS.filter((s) => done.has(s.id)).map((s) => s.id));
      if (done.size >= ONBOARDING_STEPS.length) {
        storage.set('hasSeenOnboarding', true);
        onboardingCongratsPending = true;
      }
      onboardingRetries = 0;
      scheduleOnboardingHint(hintDelayMs === undefined ? 3200 : hintDelayMs);
      return true;
    }

    // Daily "first glance" greeting: tracks local calendar days opened, celebrates
    // companionship milestones / warm reunions / time-of-day once per day, and
    // defers without marking shown when quietMode, focusMode, or window is hidden.
    const DAILY_KEYS = {
      firstDate: 'dailyGreetingFirstDate',
      lastOpenDate: 'dailyGreetingLastOpenDate',
      openDays: 'dailyGreetingOpenDays',
      lastShownDate: 'dailyGreetingLastShownDate',
      lastMilestone: 'dailyGreetingLastMilestone',
      pendingGap: 'dailyGreetingPendingGap'
    };
    const DAILY_MILESTONES = [7, 30, 100, 365];
    const DAILY_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
    const DAILY_MAX_RETRIES = 10;
    let dailyGreetingTimer = null;
    let dailyGreetingRetries = 0;
    let dailyGreetingPending = false;
    let dailyGreetingSession = null;

    function getLocalDateKey(date) {
      const d = date instanceof Date ? date : new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }

    // Parse YYYY-MM-DD strictly via UTC day index so DST transitions never skew day diffs
    function parseLocalDateDayNum(val) {
      if (typeof val !== 'string') return null;
      const m = DAILY_DATE_RE.exec(val.trim());
      if (!m) return null;
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      const utcMs = Date.UTC(y, mo - 1, d);
      const check = new Date(utcMs);
      if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
        return null;
      }
      return Math.floor(utcMs / 86400000);
    }

    function parseSafeNonNegInt(val) {
      if (typeof val === 'number') {
        return Number.isSafeInteger(val) && val >= 0 ? val : 0;
      }
      if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
        const n = Number(val.trim());
        return Number.isSafeInteger(n) && n >= 0 ? n : 0;
      }
      return 0;
    }

    function parsePendingGap(raw, todayNum) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 0;
      const dateNum = parseLocalDateDayNum(raw.date);
      if (dateNum === null || dateNum !== todayNum) return 0;
      return (typeof raw.gapDays === 'number' && Number.isSafeInteger(raw.gapDays) && raw.gapDays >= 3)
        ? raw.gapDays
        : 0;
    }

    function recordDailyVisit(now) {
      const date = now instanceof Date ? now : new Date();
      const todayKey = getLocalDateKey(date);
      const todayNum = parseLocalDateDayNum(todayKey);

      const rawFirst = storage.get(DAILY_KEYS.firstDate, null);
      const rawLastOpen = storage.get(DAILY_KEYS.lastOpenDate, null);
      const rawShown = storage.get(DAILY_KEYS.lastShownDate, null);
      const rawPendingGap = storage.get(DAILY_KEYS.pendingGap, null);
      const firstNum = parseLocalDateDayNum(rawFirst);
      const lastOpenNum = parseLocalDateDayNum(rawLastOpen);
      const shownNum = parseLocalDateDayNum(rawShown);
      const storedDays = parseSafeNonNegInt(storage.get(DAILY_KEYS.openDays, 0));
      const alreadyShownToday = shownNum !== null && shownNum === todayNum;

      let openDays;
      let gapDays = 0;
      let clockRolledBack = false;

      if (lastOpenNum === null) {
        openDays = Math.max(1, storedDays);
      } else if (lastOpenNum === todayNum) {
        openDays = Math.max(1, storedDays);
        if (!alreadyShownToday) {
          gapDays = parsePendingGap(rawPendingGap, todayNum);
        }
      } else if (lastOpenNum < todayNum) {
        gapDays = todayNum - lastOpenNum;
        openDays = storedDays + 1;
      } else {
        // Stored date is in the future (clock rollback or corrupt): clamp to today without negative gap or extra day
        clockRolledBack = true;
        openDays = Math.max(1, storedDays);
      }

      let firstDate = todayKey;
      if (firstNum !== null && firstNum <= todayNum) {
        firstDate = rawFirst.trim();
        if (lastOpenNum !== null && lastOpenNum <= todayNum && firstNum > lastOpenNum) {
          firstDate = rawLastOpen.trim();
        }
      } else if (lastOpenNum !== null && lastOpenNum <= todayNum) {
        firstDate = rawLastOpen.trim();
      }

      storage.set(DAILY_KEYS.firstDate, firstDate);
      storage.set(DAILY_KEYS.lastOpenDate, todayKey);
      storage.set(DAILY_KEYS.openDays, openDays);

      // Clear a corrupted or future lastShownDate so today's greeting is not permanently suppressed
      if (rawShown !== null && rawShown !== undefined && (shownNum === null || shownNum > todayNum)) {
        storage.set(DAILY_KEYS.lastShownDate, null);
      }

      // Keep today's unshown reunion gap across same-day reopens; clear stale, future, or corrupt entries
      if (!clockRolledBack && !alreadyShownToday && gapDays >= 3) {
        if (parsePendingGap(rawPendingGap, todayNum) !== gapDays || rawPendingGap.date !== todayKey) {
          storage.set(DAILY_KEYS.pendingGap, { date: todayKey, gapDays });
        }
      } else if (rawPendingGap !== null && rawPendingGap !== undefined) {
        storage.set(DAILY_KEYS.pendingGap, null);
      }

      return {
        todayKey,
        todayNum,
        firstDate,
        openDays,
        gapDays,
        clockRolledBack,
        alreadyShownToday
      };
    }

    function getTimeOfDayBucket(hour) {
      if (hour >= 5 && hour < 11) return 'morning';
      if (hour >= 11 && hour < 14) return 'noon';
      if (hour >= 14 && hour < 18) return 'afternoon';
      if (hour >= 18 && hour < 22) return 'evening';
      return 'lateNight';
    }

    function pickRotatingLine(pool, seed) {
      return pool[Math.abs(seed) % pool.length];
    }

    function buildDailyGreeting(visit, now) {
      const date = now instanceof Date ? now : new Date();
      const charName = (activeChar && typeof activeChar.name === 'string') ? activeChar.name.trim() : '';
      const seed = (visit.todayNum || 0) + (visit.openDays || 0);
      const rawMilestone = parseSafeNonNegInt(storage.get(DAILY_KEYS.lastMilestone, 0));
      const lastMilestone = rawMilestone <= visit.openDays ? rawMilestone : 0;

      // 1. Companionship milestone (played once per milestone)
      if (!visit.clockRolledBack && DAILY_MILESTONES.includes(visit.openDays) && visit.openDays > lastMilestone) {
        const d = visit.openDays;
        const milestonePools = {
          7: [
            `已经一起度过第 ${d} 天啦！桌角因为有你热闹多了`,
            charName ? `第 ${d} 天打卡！${charName}很开心能一直待在你的桌面上` : `第 ${d} 天打卡！很开心能一直待在你的桌面上`,
            `不知不觉满 ${d} 天了，今后也请继续多多关照~`
          ],
          30: [
            `累计相伴第 ${d} 天！整整一个月的日常都有彼此在`,
            charName ? `第 ${d} 天纪念！${charName}已经成为你桌面的老搭档啦` : `第 ${d} 天纪念！已经成为你桌面的老搭档啦`,
            `已经陪伴 ${d} 天了，谢谢你每次打开时都留我在桌边`
          ],
          100: [
            `第 ${d} 天达成！一百个平凡日子，谢谢你一路带着我`,
            charName ? `累计 ${d} 天啦！${charName}在桌角给你比个大大的赞` : `累计 ${d} 天啦！在桌角给你比个大大的赞`,
            `一百天里程碑！愿后面的每一天都照样轻松自在`
          ],
          365: [
            `整整 ${d} 天了！春夏秋冬，桌角一直有彼此作伴`,
            charName ? `第 ${d} 天！${charName}和你一起走过满满一年的桌面时光` : `第 ${d} 天！和你一起走过满满一年的桌面时光`,
            `陪伴满 ${d} 天啦，这一年的每个日常都很珍贵~`
          ]
        };
        return {
          kind: 'milestone',
          milestone: d,
          duration: 4800,
          text: pickRotatingLine(milestonePools[d], seed)
        };
      }

      // 2. Warm reunion without guilt-tripping (>= 7 days, >= 3 days)
      if (visit.gapDays >= 7) {
        const pool = [
          '好久不见呀！这阵子辛苦了，桌角的位置一直留着呢',
          charName ? `好久不见！${charName}在桌角打个招呼，今天慢慢来` : '好久不见！在桌角打个招呼，今天慢慢来',
          '隔了一阵再碰面真开心，今天也要顺顺利利的~'
        ];
        return { kind: 'reunion-long', duration: 4400, text: pickRotatingLine(pool, seed) };
      }
      if (visit.gapDays >= 3) {
        const pool = [
          '几天没见，欢迎回到桌面！今天准备忙点什么？',
          charName ? `又碰面啦！${charName}已经就位，随时陪你开工` : '又碰面啦！已经就位，随时陪你开工',
          '这几天过得还好吗？新的一天，桌角继续陪着你~'
        ];
        return { kind: 'reunion-short', duration: 4200, text: pickRotatingLine(pool, seed) };
      }

      // 3. Time-of-day greeting (5 buckets covering 0-23h)
      const bucket = getTimeOfDayBucket(date.getHours());
      const timePools = {
        morning: [
          '早安！新的一天开始了，先喝口温水醒醒神吧',
          charName ? `上午好！${charName}在桌角报到，今天也稳稳推进~` : '上午好！在桌角报到，今天也稳稳推进~',
          '早呀，窗外光线不错的话，抬头看一眼再开工~'
        ],
        noon: [
          '中午好！忙完手头这小段，记得好好吃顿午饭',
          '午间打卡~ 吃饱了稍微闭眼歇几分钟更舒服',
          charName ? `午安呀，${charName}陪你度过松弛的午休时间` : '午安呀，陪你度过松弛的午休时间'
        ],
        afternoon: [
          '下午好！感觉有点犯困的话，活动一下肩膀吧',
          charName ? `午后开工啦，${charName}在桌边安静陪你把事一件件做完` : '午后开工啦，在桌边安静陪你把事一件件做完',
          '下午茶时间到~ 顺手补口水，效率会轻松不少'
        ],
        evening: [
          '傍晚好！今天也辛苦了，收尾节奏可以放慢一点',
          '天色暗下来啦，记得开盏护眼灯，晚饭别凑合哦',
          charName ? `晚上好呀，${charName}还在桌角陪着你，忙完早点放松~` : '晚上好呀，还在桌角陪着你，忙完早点放松~'
        ],
        lateNight: [
          '夜深了，辛苦啦，手头告一段落就让自己歇歇吧',
          charName ? `这么晚还在忙呀，${charName}陪着你，记得护眼、别太累` : '这么晚还在忙呀，陪着你，记得护眼、别太累',
          '深夜时段，安静陪你一会儿，累了随时收工~'
        ]
      };
      return {
        kind: bucket,
        duration: 4000,
        text: pickRotatingLine(timePools[bucket], seed)
      };
    }

    function isDailyGreetingBlocked() {
      return document.hidden || quietMode || focusMode ||
        !ctxMenu.classList.contains('hidden') ||
        !panel.classList.contains('hidden');
    }

    function scheduleDailyGreeting(delayMs) {
      clearTimeout(dailyGreetingTimer);
      dailyGreetingTimer = setTimeout(() => {
        dailyGreetingTimer = null;
        if (!started || !dailyGreetingPending || !isOnboardingComplete()) return;

        const now = new Date();
        const currentKey = getLocalDateKey(now);
        if (!dailyGreetingSession || dailyGreetingSession.todayKey !== currentKey) {
          dailyGreetingSession = recordDailyVisit(now);
        }

        if (storage.get(DAILY_KEYS.lastShownDate, null) === dailyGreetingSession.todayKey) {
          dailyGreetingPending = false;
          if (storage.get(DAILY_KEYS.pendingGap, null) !== null) {
            storage.set(DAILY_KEYS.pendingGap, null);
          }
          return;
        }

        if (isDailyGreetingBlocked()) {
          dailyGreetingRetries += 1;
          if (dailyGreetingRetries <= DAILY_MAX_RETRIES) {
            scheduleDailyGreeting(4000);
          }
          return;
        }

        dailyGreetingRetries = 0;
        dailyGreetingPending = false;
        const greeting = buildDailyGreeting(dailyGreetingSession, now);
        say(greeting.text, greeting.duration);
        storage.set(DAILY_KEYS.lastShownDate, dailyGreetingSession.todayKey);
        if (storage.get(DAILY_KEYS.pendingGap, null) !== null) {
          storage.set(DAILY_KEYS.pendingGap, null);
        }
        if (greeting.kind === 'milestone' && greeting.milestone) {
          storage.set(DAILY_KEYS.lastMilestone, greeting.milestone);
        }
      }, Math.max(0, delayMs || 0));
    }

    function getTargetFrameIntervalMs() {
      // P1-2: nap 'zzz' particles are slow ambient drift; they must not force
      // full 60fps for the whole nap (spawn 1.35s / life 1.8s = never empty).
      let hasActiveParticles = false;
      for (let i = 0; i < particles.length; i++) {
        if (particles[i].type !== 'zzz') { hasActiveParticles = true; break; }
      }
      if (
        pet.isDragging ||
        dodgeMotion !== null ||
        thunderboltMode ||
        lightningBolts.length > 0 ||
        impactRings.length > 0 ||
        hasActiveParticles ||
        foods.length > 0 ||
        pet.y < getGroundY() - 0.5 ||
        pet.bounceCount > 0 ||
        Math.abs(pet.vy) > 1 ||
        Math.abs(pet.vx) > 2 ||
        Math.abs(pet.squashX - 1) >= 0.001 ||
        Math.abs(pet.squashY - 1) >= 0.001 ||
        Math.abs(pet.squashVX) >= 0.01 ||
        Math.abs(pet.squashVY) >= 0.01 ||
        (director && director.needsFullFrame()) ||
        (pet.state !== 'idle' && pet.state !== 'nap')
      ) {
        return 0; // full 60fps for active motion / physics / FX
      }
      return pet.state === 'nap' ? 200 : 100; // nap 5fps, idle 10fps
    }

    function cancelScheduledFrame() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (loopTimer !== null) {
        clearTimeout(loopTimer);
        loopTimer = null;
      }
    }

    // P1-1: exactly one rAF/timer chain may exist. scheduleNextFrame always
    // cancels any pending frame first, and wakeLoopNow() during loop()
    // only flags an immediate next frame instead of spawning a second chain
    // whose handle would be overwritten (orphan chain = permanent 2x CPU).
    let inLoop = false;
    let loopWakeRequested = false;

    function scheduleNextFrame() {
      if (!started || (typeof document !== 'undefined' && document.hidden)) return;
      cancelScheduledFrame();
      const intervalMs = loopWakeRequested ? 0 : getTargetFrameIntervalMs();
      loopWakeRequested = false;
      if (intervalMs <= 0) {
        rafId = requestAnimationFrame(loop);
      } else {
        loopTimer = setTimeout(() => {
          loopTimer = null;
          if (started && rafId === null && !(typeof document !== 'undefined' && document.hidden)) {
            rafId = requestAnimationFrame(loop);
          }
        }, intervalMs);
      }
    }

    function wakeLoopNow() {
      if (!started || (typeof document !== 'undefined' && document.hidden)) return;
      if (inLoop) {
        loopWakeRequested = true;
        return;
      }
      if (loopTimer !== null) {
        clearTimeout(loopTimer);
        loopTimer = null;
      }
      if (rafId === null) {
        rafId = requestAnimationFrame(loop);
      }
    }

    function onVisibilityLoopControl() {
      if (!started) return;
      if (document.hidden) {
        // P1-3: same reset as the blur path — a hidden window must not keep
        // thunderbolt sweep armed or a pointer gesture half-open, or it
        // auto-fires / blocks the desktop when shown again.
        thunderboltHolding = false;
        thunderboltHoldTimer = 0;
        cancelActivePointer();
        cancelScheduledFrame();
      } else {
        lastTime = performance.now();
        wakeLoopNow();
        if (hourlyChimeEnabled) scheduleHourlyChime();
        // Resume an unseen onboarding hint once the window is visible again
        onboardingRetries = 0;
        scheduleOnboardingHint(1200);
        if (dailyGreetingPending) {
          dailyGreetingRetries = 0;
          scheduleDailyGreeting(1200);
        }
      }
    }

    function loop(now) {
      rafId = null;
      if (!started || (typeof document !== 'undefined' && document.hidden)) return;
      const dt = Math.min(0.25, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      inLoop = true;
      try {
        update(dt);
        render();
      } finally {
        inLoop = false;
      }
      scheduleNextFrame();
    }

    function hitTestPet(mx, my) {
      if (window.PetApp.spriteRenderer && typeof window.PetApp.spriteRenderer.getHitBounds === 'function') {
        const b = window.PetApp.spriteRenderer.getHitBounds(activeChar, pet, userScale);
        return mx >= b.left - 4 && mx <= b.right + 4 && my >= b.top - 4 && my <= b.bottom + 4;
      }
      const sz = getSpriteSize();
      const halfW = sz * 0.4;
      return mx >= pet.x - halfW && mx <= pet.x + halfW && my >= pet.y - sz + 8 && my <= pet.y + 8;
    }

    function isOverHead(mx, my) {
      if (window.PetApp.spriteRenderer && typeof window.PetApp.spriteRenderer.getHitBounds === 'function') {
        const b = window.PetApp.spriteRenderer.getHitBounds(activeChar, pet, userScale);
        return mx >= b.left && mx <= b.right && my >= b.top - 4 && my <= b.headBottom;
      }
      const sz = getSpriteSize();
      const halfW = sz * 0.3;
      return mx >= pet.x - halfW && mx <= pet.x + halfW && my >= pet.y - sz + 10 && my <= pet.y - sz * 0.46;
    }

    let ctxMenuPrevFocus = null;

    function getCtxMenuItems() {
      return Array.from(ctxMenu.querySelectorAll('[role="menuitem"]'));
    }

    function buildContextMenu() {
      ctxMenu.textContent = '';

      const addItem = ({ label, action, customId, danger }) => {
        const div = document.createElement('div');
        div.className = danger ? 'ctx-item danger' : 'ctx-item';
        div.setAttribute('role', 'menuitem');
        div.setAttribute('tabindex', '-1');
        if (action) div.dataset.action = action;
        if (customId) div.dataset.custom = String(customId);
        const span = document.createElement('span');
        span.textContent = String(label || '');
        div.appendChild(span);
        ctxMenu.appendChild(div);
      };

      const addSep = () => {
        const sep = document.createElement('div');
        sep.className = 'ctx-sep';
        sep.setAttribute('role', 'separator');
        sep.setAttribute('aria-hidden', 'true');
        ctxMenu.appendChild(sep);
      };

      addItem({ label: '🍎 投喂红苹果', action: 'feed-apple' });
      addItem({ label: '🎋 投喂小竹笋', action: 'feed-bamboo' });
      addSep();

      for (const a of (activeChar.customActions || [])) {
        if (!a || typeof a !== 'object' || !a.id) continue;
        addItem({ label: a.label, customId: a.id });
      }

      addItem({ label: `💤 ${pet.state === 'nap' ? '叫醒伙伴' : '打个小盹'}`, action: 'nap' });
      addItem({ label: `🤫 安静勿扰：${quietMode ? '开' : '关'}`, action: 'quiet' });
      addItem({ label: `🐾 跟随光标：${followCursorEnabled ? '开' : '关'}`, action: 'follow-cursor' });
      addItem({ label: '🧰 工具箱 / 换装', action: 'toolbox' });
      addItem({ label: '📸 生成分享卡', action: 'share-card' });
      addSep();
      addItem({ label: '↺ 回到任务栏中央', action: 'reset' });
      if (IS_ELECTRON) {
        addItem({ label: '✖ 退出桌宠', action: 'quit', danger: true });
      }
    }

    function restoreFocusOrPill(target) {
      const canRestore = Boolean(
        target &&
        target !== document.body &&
        target !== document.documentElement &&
        !ctxMenu.contains(target) &&
        document.body.contains(target) &&
        !(typeof target.closest === 'function' && target.closest('.hidden')) &&
        typeof target.focus === 'function'
      );
      if (canRestore) {
        target.focus();
      } else if (pillBtn && typeof pillBtn.focus === 'function') {
        pillBtn.focus();
      }
    }

    function hideCtxMenu(opts) {
      const restoreFocus = Boolean(opts && opts.restoreFocus);
      const prev = ctxMenuPrevFocus;
      ctxMenuPrevFocus = null;
      ctxMenu.classList.add('hidden');
      if (!restoreFocus) return;
      restoreFocusOrPill(prev);
    }

    function activateCtxMenuItem(item) {
      if (!item) return;
      const action = item.dataset.action;
      const customId = item.dataset.custom;
      hideCtxMenu();

      if (customId) {
        const def = (activeChar.customActions || []).find((a) => a.id === customId);
        if (def) {
          if (typeof def.run === 'function') def.run(api);
          else triggerAction(def.id, def.duration || 1.4, def.particle || 'star', def.line, def.sfx || 'happy');
        }
        return;
      }

      if (action === 'feed-apple') {
        spawnFood('apple', pet.x + (pet.x > W / 2 ? -150 : 150), pet.y - 140);
      } else if (action === 'feed-bamboo') {
        spawnFood('bamboo', pet.x + (pet.x > W / 2 ? -150 : 150), pet.y - 140);
      } else if (action === 'nap') {
        if (pet.state === 'nap') {
          wakeFromNap({ playPop: true, line: getActiveLines().wake || '伸个懒腰醒啦~', forceShow: true });
        } else {
          startNap(180, getActiveLines().nap || '晚安一小会儿… Zzz', true);
        }
      } else if (action === 'quiet') {
        api.setQuietMode(!quietMode);
      } else if (action === 'follow-cursor') {
        api.setFollowCursorEnabled(!followCursorEnabled);
      } else if (action === 'toolbox') {
        completeOnboardingStep('toolbox', 4000);
        if (typeof window.PetApp.toggleToolbox === 'function') {
          window.PetApp.toggleToolbox();
        } else {
          panel.classList.toggle('hidden');
          if (pillBtn) {
            pillBtn.setAttribute('aria-expanded', String(!panel.classList.contains('hidden')));
          }
        }
      } else if (action === 'share-card') {
        generateShareCard();
      } else if (action === 'reset') {
        resetPetPosition();
      } else if (action === 'quit' && window.desktopPet) {
        window.desktopPet.quitApp();
      }
    }

    stage.addEventListener('mousedown', (e) => {
      hideCtxMenu();
      if (thunderboltMode) {
        if (performance.now() < thunderboltArmedAt) return;
        if (e.button === 2) {
          e.preventDefault();
          setThunderboltMode(false);
          return;
        }
        if (e.button === 0) {
          pointerX = e.clientX;
          pointerY = e.clientY;
          thunderboltHolding = true;
          thunderboltHoldTimer = 0;
          fireThunderboltAt(e.clientX, e.clientY, false);
          return;
        }
        return;
      }
      if (e.button !== 0 || !hitTestPet(e.clientX, e.clientY)) return;
      clearBatch3Motion();
      pointerX = e.clientX;
      pointerY = e.clientY;
      pointerInsideWindow = true;
      pet.dragMoved = false;
      pet.isLifted = false;
      pet.dragOffsetX = pet.x - e.clientX;
      pet.dragOffsetY = pet.y - e.clientY;
      pet.dragStartX = e.clientX;
      pet.dragStartY = e.clientY;
      pet.lastDragTime = performance.now();
      pet.lastMouseX = e.clientX;
      pet.lastMouseY = e.clientY;
      pet.vx = 0;
      pet.vy = 0;
      pet.bounceCount = 0;
      pet.idleTime = 0;
      if (director) {
        director.pointerDown(e.clientX, e.clientY);
      } else {
        pet.isDragging = true;
      }
      setStageCursor('grabbing');
      wakeLoopNow();
    });

    function handleCursorSample(x, y) {
      // Friendly cursor feedback when hovering pet (only writes DOM style on change)
      const overPetNow = hitTestPet(x, y);
      setStageCursor(overPetNow ? 'grab' : 'default');

      // Batch 3: cursor velocity & trajectory sampling (reuses existing mousemove forwarding)
      const sampleNow = performance.now();
      if (lastCursorSampleX !== null) {
        const dtMs = sampleNow - lastCursorSampleMs;
        if (dtMs >= 4 && dtMs <= 180) {
          const instVx = ((x - lastCursorSampleX) / dtMs) * 1000;
          const instVy = ((y - lastCursorSampleY) / dtMs) * 1000;
          cursorVx = cursorVx * 0.35 + instVx * 0.65;
          cursorVy = cursorVy * 0.35 + instVy * 0.65;
          cursorSpeed = Math.hypot(cursorVx, cursorVy);
        } else if (dtMs > 180) {
          cursorVx = 0;
          cursorVy = 0;
          cursorSpeed = 0;
        }
      }
      lastCursorSampleX = x;
      lastCursorSampleY = y;
      lastCursorSampleMs = sampleNow;

      cursorTrail.push({ x: x, y: y, t: sampleNow });
      while (cursorTrail.length > 20 || (cursorTrail.length > 0 && sampleNow - cursorTrail[0].t > 650)) {
        cursorTrail.shift();
      }

      // Batch 3: reflex dodge check (P1.5 — conflicts with stare/paw-pat resolve in favor of dodge;
      // only while grounded in idle/walk so mid-air throws, eating, napping, or active gestures are never disrupted)
      let dodgedNow = false;
      const groundedForDodge = pet.y >= getGroundY() - 0.5 && Math.abs(pet.vy) < 1;
      if (
        director &&
        !quietMode &&
        !focusMode &&
        !thunderboltMode &&
        !pet.isDragging &&
        !pet.isLifted &&
        !dodgeMotion &&
        groundedForDodge &&
        (pet.state === 'idle' || pet.state === 'walk') &&
        director.getGestureState() === 'idle' &&
        cursorSpeed > director.config.dodgeSpeedThresholdPx
      ) {
        const szNow = getSpriteSize();
        dodgePayload.cursorX = x;
        dodgePayload.cursorY = y;
        dodgePayload.cursorVx = cursorVx;
        dodgePayload.cursorVy = cursorVy;
        dodgePayload.petX = pet.x;
        dodgePayload.petY = pet.y - szNow * 0.5;
        dodgePayload.windowWidth = W;
        dodgePayload.marginPx = Math.max(58, Math.round(szNow * 0.45));
        dodgePayload.reducedMotion = prefersReducedMotion;
        const dRes = director.emit('cursor.dodge', dodgePayload);
        if (dRes && dRes.accepted) {
          dodgedNow = true;
          approachTargetX = null;
          cursorTrail.length = 0;
          if (pet.state === 'walk') pet.state = 'idle';
          pet.dir = dRes.awayDir || pet.dir;
          pet.idleTime = 0;
          dodgeMotion = {
            startX: pet.x,
            targetX: dRes.targetX,
            elapsed: 0,
            duration: director.config.dodgeStartDur + director.config.dodgeLoopDur
          };
          spawnParticles('dust', prefersReducedMotion ? 2 : 5, pet.x, getGroundY() - 4);
          if (!quietMode && audio && typeof audio.pop === 'function') audio.pop();
          wakeLoopNow();
        }
      }

      // Batch 3: nearby-click jitter heuristic (never fires over pet hitbox or right after dodge)
      if (!dodgedNow && !overPetNow) {
        tryDetectNearbyPat(sampleNow);
      }

      // Lightweight wake-up when cursor enters gaze radius (no heavy work in mousemove)
      if (director && !quietMode && !focusMode && (pet.state === 'idle' || pet.state === 'walk')) {
        const gdx = pointerX - pet.x;
        const gdy = pointerY - (pet.y - getSpriteSize() * 0.55);
        const wakeR = director.config.gazeRadius + 24;
        if (gdx * gdx + gdy * gdy <= wakeR * wakeR || (pet.pose && (pet.pose.gazeX !== 0 || pet.pose.gazeY !== 0))) {
          wakeLoopNow();
        }
      }

      // Head petting with 3s cooldown & 220px rub threshold
      // P1-7: head-rub reaction is ambient interaction; suppressed in focus.
      if (pet.state !== 'drag' && !focusMode && isOverHead(x, y)) {
        const now = performance.now();
        if (now < (pet.petCooldownUntil || 0)) return;

        const move = Math.abs(x - pet.petRubLastX);
        pet.petRubLastX = x;
        if (move > 2 && move < 50) {
          pet.petRubScore += move;
          if (pet.petRubScore > 220) {
            pet.petRubScore = 0;
            pet.petCooldownUntil = now + 3000;
            pet.idleTime = 0;
            completeOnboardingStep('greet', 3600);
            wakeLoopNow();
            if (pet.state !== 'eat' && typeof activeChar.onPet === 'function' && activeChar.onPet(api)) {
              // Handled by character hook
            } else {
              if (pet.state !== 'eat') {
                pet.state = 'petted';
                pet.stateTimer = 2.0;
              }
              spawnParticles('heart', 3);
              if (!quietMode) audio.happy();
              say(getActiveLines().petted || '呼噜呼噜~', 2400);
            }
          }
        }
      } else {
        pet.petRubScore = Math.max(0, pet.petRubScore - 4);
      }
    }

    window.addEventListener('mousemove', (e) => {
      // Polling is authoritative on desktop: forwarded mousemove only
      // drives drag/pending/thunderbolt (real button-down interactions)
      // or acts as fallback when polling is stale/absent.
      const pollFresh = cursorPollIsFresh();
      if (!pollFresh || pet.isDragging || thunderboltMode ||
          (director && director.getGestureState() === 'pending')) {
        pointerX = e.clientX;
        pointerY = e.clientY;
        pointerInsideWindow = true;
        cursorKnown = true;
      }
      if (thunderboltMode) {
        pet.dir = pointerX >= pet.x ? 1 : -1;
        setStageCursor('crosshair');
        return;
      }
      if (director && director.getGestureState() === 'pending') {
        const res = director.pointerMove(e.clientX, e.clientY);
        if (res.transition === 'drag') {
          const now = performance.now();
          pet.isDragging = true;
          pet.isLifted = false;
          pet.dragMoved = true;
          pet.state = 'drag';
          if (typeof activeChar.onDragStart === 'function' && now >= dragLineCooldownUntil) {
            dragLineCooldownUntil = now + 6000;
            activeChar.onDragStart(api);
          }
          const dx = e.clientX - pet.lastMouseX;
          const dy = e.clientY - pet.lastMouseY;
          const dtMs = Math.max(8, Math.min(80, now - pet.lastDragTime));
          pet.vx = (dx / dtMs) * 1000 * 0.55;
          pet.vy = (dy / dtMs) * 1000 * 0.55;
          pet.x = Math.min(Math.max(e.clientX + pet.dragOffsetX, 55), W - 55);
          pet.y = Math.min(Math.max(e.clientY + pet.dragOffsetY, 90), getGroundY());
          if (Math.abs(dx) > 1.5) pet.dir = dx > 0 ? 1 : -1;
          pet.lastMouseX = e.clientX;
          pet.lastMouseY = e.clientY;
          pet.lastDragTime = now;
          wakeLoopNow();
        }
        return;
      }
      if (pet.isDragging) {
        const now = performance.now();
        const dx = e.clientX - pet.lastMouseX;
        const dy = e.clientY - pet.lastMouseY;
        const dtMs = Math.max(8, Math.min(80, now - pet.lastDragTime));
        const instVx = (dx / dtMs) * 1000;
        const instVy = (dy / dtMs) * 1000;
        pet.vx = pet.vx * 0.45 + instVx * 0.55;
        pet.vy = pet.vy * 0.45 + instVy * 0.55;

        if (pet.isLifted) {
          if (director) director.pointerMove(e.clientX, e.clientY);
          const groundY = getGroundY();
          const minLiftY = Math.max(90, Math.min(liftHeadAnchorOffset, groundY - 12));
          const maxLiftY = Math.max(minLiftY, groundY - 10);
          pet.x = Math.min(Math.max(e.clientX, 55), W - 55);
          pet.y = Math.min(Math.max(e.clientY + liftHeadAnchorOffset, minLiftY), maxLiftY);
        } else {
          // Cumulative displacement from drag origin so slow drags are never misread as clicks
          if (!pet.dragMoved && Math.hypot(e.clientX - pet.dragStartX, e.clientY - pet.dragStartY) > 4) {
            pet.dragMoved = true;
            if (typeof activeChar.onDragStart === 'function' && now >= dragLineCooldownUntil) {
              dragLineCooldownUntil = now + 6000;
              activeChar.onDragStart(api);
            }
          }
          pet.x = Math.min(Math.max(e.clientX + pet.dragOffsetX, 55), W - 55);
          pet.y = Math.min(Math.max(e.clientY + pet.dragOffsetY, 90), getGroundY());
        }
        if (Math.abs(dx) > 1.5) pet.dir = dx > 0 ? 1 : -1;

        pet.lastMouseX = e.clientX;
        pet.lastMouseY = e.clientY;
        pet.lastDragTime = now;
        return;
      }

      if (!cursorPollIsFresh()) handleCursorSample(e.clientX, e.clientY);
    });

    document.documentElement.addEventListener('mouseleave', () => {
      if (cursorPollIsFresh()) return;
      pointerInsideWindow = false;
      cursorKnown = false;
      cursorVx = 0;
      cursorVy = 0;
      cursorSpeed = 0;
      lastCursorSampleX = null;
      lastCursorSampleY = null;
      cursorTrail.length = 0;
      if (director) {
        const hadGaze = pet.pose && (pet.pose.gazeX !== 0 || pet.pose.gazeY !== 0);
        director.emit('cursor.away');
        if (hadGaze) wakeLoopNow();
      }
    });

    window.addEventListener('mouseup', () => {
      thunderboltHolding = false;
      const gState = director ? director.getGestureState() : (pet.isDragging ? (pet.dragMoved ? 'drag' : 'pending') : 'idle');
      if (gState === 'idle' && !pet.isDragging) return;

      if (gState === 'pending') {
        pet.isDragging = false;
        pet.isLifted = false;
        pet.idleTime = 0;
        setStageCursor(hitTestPet(pointerX, pointerY) ? 'grab' : 'default');
        wakeLoopNow();

        if (!focusMode && typeof activeChar.onClick === 'function' && activeChar.onClick(api)) {
          if (director) director.pointerUp({ skipPoke: true });
          applySquash(0.93, 1.08);
          completeOnboardingStep('greet', 3600);
          return;
        }

        const upRes = director ? director.pointerUp({ reducedMotion: prefersReducedMotion }) : null;
        const poke = (upRes && upRes.pokeResult) || { accepted: true, tapCount: 1, annoyedTriggered: false, wokeFromNap: false };
        if (poke.accepted) {
          const wokeSmoothly = Boolean(pet.state === 'nap' && poke.wokeFromNap && director);
          if (pet.state === 'nap' && !wokeSmoothly) {
            pet.state = 'idle';
            pet.stateTimer = 3.0;
          }
          const sqX = prefersReducedMotion ? 0.98 : 0.95;
          const sqY = prefersReducedMotion ? 1.02 : 1.05;
          applySquash(sqX, sqY);
          pet.hatLagY = Math.max(-2.5, pet.hatLagY - (prefersReducedMotion ? 0.5 : 1.3));
          if (!quietMode) audio.pop();

          const nowMs = performance.now();
          if (poke.tapCount === 1) {
            if (!wokeSmoothly && !focusMode && !quietMode && (!pet.pose || pet.pose.annoyed === 0) && Math.random() < 0.15) {
              pet.state = 'salute';
              pet.stateTimer = 0.85;
            }
            spawnParticles('star', 1);
            if (wokeSmoothly) {
              say(getActiveLines().wake || '伸个懒腰醒啦~', 2200, true);
            } else if (nowMs >= pokeChatCooldownUntil) {
              pokeChatCooldownUntil = nowMs + POKE_CHAT_COOLDOWN_MS;
              const lines = getActiveLines();
              const pool = focusMode ? (lines.focus || []) : (lines.chat || []);
              if (pool.length > 0) {
                say(pool[Math.floor(Math.random() * pool.length)], 3000, true);
              }
            }
          } else {
            if (pet.state === 'salute') {
              pet.state = 'idle';
              pet.stateTimer = 2.5;
            }
            if (poke.tapCount % 3 === 0) {
              spawnParticles('star', 1);
            }
          }

          if (poke.annoyedTriggered) {
            const sz = getSpriteSize();
            spawnParticles('sweat', 2, pet.x + pet.dir * sz * 0.22, pet.y - sz * 0.72);
            if (nowMs >= pokeAnnoyedCooldownUntil) {
              pokeAnnoyedCooldownUntil = nowMs + POKE_ANNOYED_COOLDOWN_MS;
              pokeChatCooldownUntil = nowMs + 3200;
              say(ANNOYED_LINES[Math.floor(Math.random() * ANNOYED_LINES.length)], 2800, true);
            }
          }
        }
        completeOnboardingStep('greet', 3600);
        return;
      }

      if (gState === 'lifted' || pet.isLifted) {
        if (director) director.pointerUp();
        pet.isDragging = false;
        pet.isLifted = false;
        setStageCursor(hitTestPet(pointerX, pointerY) ? 'grab' : 'default');
        const pauseSec = Math.max(0, (performance.now() - pet.lastDragTime) / 1000);
        const decay = Math.exp(-pauseSec * 14);
        pet.vx = Math.max(-LIFT_THROW_MAX_VX, Math.min(LIFT_THROW_MAX_VX, pet.vx * decay));
        pet.vy = Math.max(LIFT_THROW_MIN_VY, Math.min(LIFT_THROW_MAX_VY, pet.vy * decay));
        completeOnboardingStep('drag', 3000);
        wakeLoopNow();
        return;
      }

      if (director) director.pointerUp();
      pet.isDragging = false;
      pet.isLifted = false;
      setStageCursor('grab');
      wakeLoopNow();
      const pauseSec = Math.max(0, (performance.now() - pet.lastDragTime) / 1000);
      const decay = Math.exp(-pauseSec * 14);
      pet.vx = Math.max(-750, Math.min(750, pet.vx * decay));
      pet.vy = Math.max(-850, Math.min(600, pet.vy * decay));
      completeOnboardingStep('drag', 3000);
    });

    window.addEventListener('blur', () => {
      cancelActivePointer();
      thunderboltHolding = false;
      setStageCursor(thunderboltMode ? 'crosshair' : 'default');
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && thunderboltMode) {
        setThunderboltMode(false);
      }
    });

    stage.addEventListener('contextmenu', (e) => {
      if (thunderboltMode) {
        e.preventDefault();
        setThunderboltMode(false);
        return;
      }
      cancelActivePointer();
      if (!hitTestPet(e.clientX, e.clientY)) return;
      e.preventDefault();
      if (ctxMenu.classList.contains('hidden') || !ctxMenu.contains(document.activeElement)) {
        ctxMenuPrevFocus = document.activeElement || null;
      }
      buildContextMenu();
      ctxMenu.classList.remove('hidden');
      // Measure real menu size (item count varies with custom actions) so it never clips off-screen
      const menuW = ctxMenu.offsetWidth || 180;
      const menuH = ctxMenu.offsetHeight || 310;
      const mx = Math.max(0, Math.min(e.clientX, W - menuW - 4));
      const my = Math.max(0, Math.min(e.clientY, H - menuH - 4));
      ctxMenu.style.left = `${mx}px`;
      ctxMenu.style.top = `${my}px`;
      const firstItem = getCtxMenuItems()[0];
      if (firstItem && typeof firstItem.focus === 'function') {
        firstItem.focus();
      }
      completeOnboardingStep('menu', 4000);
    });

    window.addEventListener('mousedown', (e) => {
      if (!ctxMenu.contains(e.target)) hideCtxMenu();
    });

    ctxMenu.addEventListener('click', (e) => {
      const item = e.target.closest('.ctx-item');
      if (!item) return;
      activateCtxMenuItem(item);
    });

    ctxMenu.addEventListener('keydown', (e) => {
      if (ctxMenu.classList.contains('hidden') || !ctxMenu.contains(e.target)) return;
      const items = getCtxMenuItems();
      if (items.length === 0) return;

      const currentItem = (e.target && typeof e.target.closest === 'function')
        ? e.target.closest('[role="menuitem"]')
        : null;
      const currentIdx = currentItem ? items.indexOf(currentItem) : -1;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
        items[nextIdx].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = currentIdx < 0 ? items.length - 1 : (currentIdx - 1 + items.length) % items.length;
        items[prevIdx].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        const targetItem = currentItem || items[0];
        const prevFocus = ctxMenuPrevFocus;
        const action = targetItem && targetItem.dataset ? targetItem.dataset.action : '';
        activateCtxMenuItem(targetItem);
        if (action === 'quit') return;
        if (action === 'toolbox' && panel && !panel.classList.contains('hidden')) {
          const closeBtn = document.getElementById('btn-close-panel');
          if (closeBtn && panel.contains(closeBtn) && typeof closeBtn.focus === 'function') {
            closeBtn.focus();
          } else {
            restoreFocusOrPill(prevFocus);
          }
        } else {
          restoreFocusOrPill(prevFocus);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hideCtxMenu({ restoreFocus: true });
      } else if (e.key === 'Tab') {
        // Move focus to #toolbox-pill before hiding so browser Tab leaves the menu naturally
        if (pillBtn && typeof pillBtn.focus === 'function') {
          pillBtn.focus();
        }
        hideCtxMenu();
      }
    });

    if (pillBtn) {
      pillBtn.addEventListener('click', () => completeOnboardingStep('toolbox', 4000));
    }

    function resetPetPosition() {
      cancelActivePointer();
      wakeFromNap({ immediate: true });
      pet.x = W * 0.5;
      pet.y = getGroundY();
      pet.vx = 0;
      pet.vy = 0;
      pet.bounceCount = 0;
      applySquash(1, 1);
      pet.state = 'salute';
      pet.stateTimer = 1.0;
      pet.idleTime = 0;
      say('咻——瞬间回到中央！', 2000, true);
      wakeLoopNow();
    }

    let shareCardBusy = false;

    function getShareCropRect() {
      let left, right, top, bottom;
      if (window.PetApp.spriteRenderer && typeof window.PetApp.spriteRenderer.getHitBounds === 'function') {
        const b = window.PetApp.spriteRenderer.getHitBounds(activeChar, pet, userScale);
        if (b && Number.isFinite(b.left) && Number.isFinite(b.right) && Number.isFinite(b.top) && Number.isFinite(b.bottom)) {
          left = b.left;
          right = b.right;
          top = b.top;
          bottom = b.bottom;
        }
      }
      if (!Number.isFinite(left)) {
        const sz = Math.max(16, Number(getSpriteSize()) || 160);
        const halfW = sz * 0.4;
        left = pet.x - halfW;
        right = pet.x + halfW;
        top = pet.y - sz + 8;
        bottom = pet.y + 8;
      }

      const minX = Math.min(left, right);
      const maxX = Math.max(left, right);
      const minY = Math.min(top, bottom);
      const maxY = Math.max(top, bottom);
      const bw = Math.max(16, maxX - minX);
      const bh = Math.max(16, maxY - minY);
      const pad = Math.max(bw, bh) * 0.45;

      const cssX1 = Math.max(0, Math.min(W, minX - pad));
      const cssY1 = Math.max(0, Math.min(H, minY - pad));
      const cssX2 = Math.max(0, Math.min(W, maxX + pad));
      const cssY2 = Math.max(0, Math.min(H, maxY + pad));

      const sx = Math.max(0, Math.min(stage.width, Math.floor(cssX1 * dpr)));
      const sy = Math.max(0, Math.min(stage.height, Math.floor(cssY1 * dpr)));
      const sx2 = Math.max(0, Math.min(stage.width, Math.ceil(cssX2 * dpr)));
      const sy2 = Math.max(0, Math.min(stage.height, Math.ceil(cssY2 * dpr)));
      const sw = sx2 - sx;
      const sh = sy2 - sy;
      if (sw <= 0 || sh <= 0) throw new Error('empty crop bounds');
      return { sx, sy, sw, sh };
    }

    function fitShareCardText(cardCtx, rawText, maxChars, maxWidth, fallback) {
      const clean = (typeof rawText === 'string' ? rawText.trim() : '') || fallback;
      let chars = Array.from(clean);
      let clipped = false;
      if (chars.length > maxChars) {
        chars = chars.slice(0, maxChars);
        clipped = true;
      }
      let out = clipped ? `${chars.join('')}…` : chars.join('');
      while (chars.length > 1 && cardCtx.measureText(out).width > maxWidth) {
        chars.pop();
        out = `${chars.join('')}…`;
      }
      return out;
    }

    async function generateShareCard() {
      if (shareCardBusy) return;
      shareCardBusy = true;
      try {
        if (!stage || stage.width <= 0 || stage.height <= 0 || W <= 0 || H <= 0) {
          throw new Error('stage unavailable');
        }
        const { sx, sy, sw, sh } = getShareCropRect();

        const CARD_SIZE = 900;
        const cardCanvas = document.createElement('canvas');
        cardCanvas.width = CARD_SIZE;
        cardCanvas.height = CARD_SIZE;
        const cardCtx = cardCanvas.getContext('2d');
        if (!cardCtx) throw new Error('2d context unavailable');

        // Warm paper gradient background
        const bgGrad = cardCtx.createLinearGradient(0, 0, CARD_SIZE, CARD_SIZE);
        bgGrad.addColorStop(0, '#FBF6EE');
        bgGrad.addColorStop(0.55, '#F5ECE0');
        bgGrad.addColorStop(1, '#ECE0CF');
        cardCtx.fillStyle = bgGrad;
        cardCtx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);

        // Soft warm spotlight behind pet
        const spot = cardCtx.createRadialGradient(450, 366, 30, 450, 366, 340);
        spot.addColorStop(0, 'rgba(255, 252, 246, 0.85)');
        spot.addColorStop(1, 'rgba(255, 252, 246, 0)');
        cardCtx.fillStyle = spot;
        cardCtx.fillRect(32, 32, CARD_SIZE - 64, 676);

        // Restrained inner hairline frame
        cardCtx.save();
        cardCtx.strokeStyle = 'rgba(120, 92, 66, 0.16)';
        cardCtx.lineWidth = 1.5;
        if (typeof cardCtx.roundRect === 'function') {
          cardCtx.beginPath();
          cardCtx.roundRect(32, 32, CARD_SIZE - 64, CARD_SIZE - 64, 20);
          cardCtx.stroke();
        } else {
          cardCtx.strokeRect(32, 32, CARD_SIZE - 64, CARD_SIZE - 64);
        }
        cardCtx.restore();

        // Crop pet only from #stage (never captures desktop) and aspect-fit into hero zone
        const heroX = 72;
        const heroY = 58;
        const heroW = 756;
        const heroH = 618;
        const fitScale = Math.min(heroW / sw, heroH / sh);
        const dw = Math.max(1, Math.round(sw * fitScale));
        const dh = Math.max(1, Math.round(sh * fitScale));
        const dx = Math.round(heroX + (heroW - dw) / 2);
        const dy = Math.round(heroY + (heroH - dh) / 2);

        cardCtx.save();
        cardCtx.imageSmoothingEnabled = Boolean(activeChar && activeChar.isStaticSingle);
        if (cardCtx.imageSmoothingEnabled) cardCtx.imageSmoothingQuality = 'high';
        cardCtx.drawImage(stage, sx, sy, sw, sh, dx, dy, dw, dh);
        cardCtx.restore();

        // Footer divider
        cardCtx.strokeStyle = 'rgba(120, 92, 66, 0.18)';
        cardCtx.lineWidth = 1;
        cardCtx.beginPath();
        cardCtx.moveTo(68, 708);
        cardCtx.lineTo(832, 708);
        cardCtx.stroke();

        const sansFont = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        const monoFont = 'ui-monospace, "SF Mono", Menlo, Consolas, "PingFang SC", sans-serif';
        const openDays = parseSafeNonNegInt(storage.get(DAILY_KEYS.openDays, 0));
        const dateKey = getLocalDateKey(new Date());

        // Left footer: character name + optional companionship days
        cardCtx.textAlign = 'left';
        cardCtx.textBaseline = 'alphabetic';
        cardCtx.font = `600 40px ${sansFont}`;
        cardCtx.fillStyle = '#3B2E26';
        const displayName = fitShareCardText(cardCtx, activeChar && activeChar.name, 16, 480, '团子');
        cardCtx.fillText(displayName, 68, openDays > 0 ? 768 : 792);

        if (openDays > 0) {
          cardCtx.font = `500 24px ${sansFont}`;
          cardCtx.fillStyle = '#8C6B54';
          cardCtx.fillText(`陪伴第 ${openDays} 天`, 68, 818);
        }

        // Right footer: local date + subtle brand watermark
        cardCtx.textAlign = 'right';
        cardCtx.font = `500 22px ${monoFont}`;
        cardCtx.fillStyle = '#8C7768';
        cardCtx.fillText(dateKey, 832, 766);

        cardCtx.font = `500 20px ${sansFont}`;
        cardCtx.fillStyle = 'rgba(110, 88, 72, 0.62)';
        cardCtx.fillText('团子桌宠 DangoPet', 832, 818);

        // Export PNG blob (catches sync SecurityError on tainted canvas and null blob)
        const blob = await new Promise((resolve, reject) => {
          try {
            if (typeof cardCanvas.toBlob !== 'function') {
              reject(new Error('toBlob unavailable'));
              return;
            }
            cardCanvas.toBlob((b) => {
              if (b) resolve(b);
              else reject(new Error('toBlob returned null'));
            }, 'image/png');
          } catch (blobErr) {
            reject(blobErr);
          }
        });

        // Primary delivery: copy PNG to clipboard
        let copied = false;
        if (
          navigator.clipboard &&
          typeof navigator.clipboard.write === 'function' &&
          typeof window.ClipboardItem === 'function'
        ) {
          try {
            await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
            copied = true;
          } catch (_clipErr) {
            copied = false;
          }
        }

        if (copied) {
          say('📸 分享卡已复制，去粘贴分享吧~', 3600, true);
          return;
        }

        // Fallback delivery: download PNG file
        if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
          throw new Error('createObjectURL unavailable');
        }
        const fileName = `dango-share-${dateKey}.png`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        try {
          a.href = url;
          a.download = fileName;
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
        } finally {
          if (a.parentNode) a.parentNode.removeChild(a);
          setTimeout(() => {
            try { URL.revokeObjectURL(url); } catch (_e) {}
          }, 1500);
        }
        say(`📸 分享卡已下载（${fileName}）`, 3800, true);
      } catch (err) {
        const msg = (err && err.name === 'SecurityError')
          ? '⚠️ 分享卡生成失败：当前图片受安全限制无法导出'
          : '⚠️ 分享卡生成失败，请稍后重试';
        say(msg, 3600, true);
      } finally {
        shareCardBusy = false;
      }
    }

    // Electron Smart Mouse Passthrough
    if (IS_ELECTRON) {
      let pointerDown = false;
      let lastCheck = 0;

      const isInteractivePoint = (mx, my) => {
        if (thunderboltMode) return true;
        const extraToasts = [
          document.getElementById('storage-error-toast'),
          document.getElementById('startup-error-banner')
        ];
        const uiNodes = [pillBtn, panel, ctxMenu, thunderboltHud, updateBanner, ...extraToasts];
        for (const node of uiNodes) {
          if (!node || node.classList.contains('hidden')) continue;
          const r = node.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if (mx >= r.left - 4 && mx <= r.right + 4 && my >= r.top - 4 && my <= r.bottom + 4) return true;
        }
        if (hitTestPet(mx, my)) return true;
        for (const f of foods) {
          if (Math.hypot(mx - f.x, my - f.y) < 28) return true;
        }
        return false;
      };

      const syncMouseIgnore = (mx, my) => {
        if (thunderboltMode) {
          setElectronIgnoreMouse(false);
          return;
        }
        if (pointerDown) return;
        setElectronIgnoreMouse(!isInteractivePoint(mx, my));
      };

      // Sync initial click-through state explicitly on startup
      setElectronIgnoreMouse(true, true);

      window.addEventListener('mousedown', (e) => {
        pointerX = e.clientX;
        pointerY = e.clientY;
        pointerDown = true;
        setElectronIgnoreMouse(false);
      }, true);
      window.addEventListener('mouseup', (e) => {
        pointerX = e.clientX;
        pointerY = e.clientY;
        pointerDown = false;
        syncMouseIgnore(e.clientX, e.clientY);
      }, true);
      // Re-evaluate after click handlers close menus/panels so cursor over empty space doesn't stay stuck blocking
      window.addEventListener('click', (e) => {
        pointerX = e.clientX;
        pointerY = e.clientY;
        setTimeout(() => syncMouseIgnore(pointerX, pointerY), 0);
      });
      document.documentElement.addEventListener('mouseleave', () => {
        if (!pointerDown && !thunderboltMode) setElectronIgnoreMouse(true);
      });
      window.addEventListener('blur', () => {
        pointerDown = false;
        // Never restore mouse passthrough while Thunderbolt aiming is active!
        if (!thunderboltMode) {
          setElectronIgnoreMouse(true);
        } else {
          setElectronIgnoreMouse(false, true);
        }
      });
      // P1-3: hiding the window (tray) mid-press must clear the captured
      // pointerDown flag too, else click-through stays disabled on re-show.
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          pointerDown = false;
          if (!thunderboltMode) setElectronIgnoreMouse(true);
        }
      });

      window.addEventListener('mousemove', (e) => {
        if (thunderboltMode) {
          setElectronIgnoreMouse(false);
          return;
        }
        if (pointerDown) return;
        const now = performance.now();
        if (now - lastCheck < 25) return;
        lastCheck = now;
        setElectronIgnoreMouse(!isInteractivePoint(e.clientX, e.clientY));
      }, { passive: true });
    }

    const api = {
      storage,
      audio,
      say,
      spawnParticles,
      triggerAction,
      emitEvent: emitPetEvent,
      resetPetPosition,
      wakeUp() {
        wakeFromNap({ immediate: true });
        pet.idleTime = 0;
        wakeLoopNow();
      },
      setFocusMode(flag) {
        focusMode = Boolean(flag);
        // P1-7: focus is a director-level ambient lock (gaze/stare/dodge/
        // paw-pat/idle/chime/volume), not a pile of per-call-site checks.
        // Tool-completion reactions and direct poke/lift still pass.
        if (director) director.emit(focusMode ? 'sys.focus.on' : 'sys.focus.off');
        if (focusMode) {
          clearBatch3Motion();
          if (pet.state === 'walk' || pet.state === 'nap') {
            wakeFromNap({ immediate: true });
            pet.state = 'idle';
            pet.stateTimer = 3;
            pet.idleTime = 0;
          }
        }
        if (!focusMode && dailyGreetingPending) {
          dailyGreetingRetries = 0;
          scheduleDailyGreeting(1200);
        }
        wakeLoopNow();
      },
      setPillBadge(label, active) {
        document.getElementById('pill-label').textContent = label;
        document.getElementById('pill-dot').classList.toggle('active', Boolean(active));
      },
      notify(title, body) {
        // P1-6: quiet mode means no proactive popups, tools included.
        if (quietMode) return;
        if (IS_ELECTRON && window.desktopPet.notify) {
          window.desktopPet.notify(title, body);
        }
      },
      getShadowEnabled() { return showShadow; },
      setShadowEnabled(flag) {
        showShadow = Boolean(flag);
        storage.set('showShadow', showShadow);
        emitPrefChange();
        wakeLoopNow();
      },
      getQuietMode() { return quietMode; },
      setQuietMode(flag) {
        quietMode = Boolean(flag);
        storage.set('quietMode', quietMode);
        if (quietMode) {
          cancelActivePointer();
          if (director) director.emit('sys.quiet.on');
          if (pet.state === 'walk') pet.state = 'idle';
          say('🤫 已开启安静陪伴模式，我会乖乖待着不打扰你~', 2600, true);
        } else {
          if (director) director.emit('sys.quiet.off');
          say('✨ 安静模式已关闭，继续巡逻啦！', 2200, true);
          onboardingRetries = 0;
          scheduleOnboardingHint(2800);
          if (dailyGreetingPending) {
            dailyGreetingRetries = 0;
            scheduleDailyGreeting(2800);
          }
        }
        syncCursorPollState();
        emitPrefChange();
        wakeLoopNow();
      },
      getFollowCursorEnabled() { return followCursorEnabled; },
      setFollowCursorEnabled(flag) {
        followCursorEnabled = Boolean(flag);
        storage.set('followCursorEnabled', followCursorEnabled);
        if (!followCursorEnabled) {
          followWalkActive = false;
          approachTargetX = null;
          if (pet.state === 'walk') { pet.state = 'idle'; pet.stateTimer = 3; }
        } else if (pet.state === 'nap') {
          wakeFromNap({ immediate: true });
        }
        syncCursorPollState();
        emitPrefChange();
        say(followCursorEnabled ? '🐾 跟随光标开啦，我会待在你光标附近~' : '🐾 跟随光标关啦，我自己巡逻~', 2400, true);
        wakeLoopNow();
      },
      async getCursorDiagnostics() {
        let shell = null;
        if (IS_ELECTRON && window.desktopPet && typeof window.desktopPet.getCursorDiagnostics === 'function') {
          try { shell = await window.desktopPet.getCursorDiagnostics(); } catch (_) {}
        }
        return {
          shell,
          renderer: {
            cursorKnown,
            pointerX, pointerY,
            inside: pointerInsideWindow,
            pollFresh: cursorPollIsFresh(),
            pollSeq: cursorPollSeq,
            followEnabled: followCursorEnabled,
            followWalkActive,
            gazeX: pet.pose ? pet.pose.gazeX : 0,
            gazeY: pet.pose ? pet.pose.gazeY : 0,
            petState: pet.state
          }
        };
      },
      getAutoUpdate() { return autoHotUpdate; },
      setAutoUpdate(flag) {
        autoHotUpdate = Boolean(flag);
        storage.set('autoHotUpdate', autoHotUpdate);
        emitPrefChange();
      },
      getHourlyChimeEnabled() { return hourlyChimeEnabled; },
      setHourlyChimeEnabled(flag) {
        hourlyChimeEnabled = Boolean(flag);
        storage.set('hourlyChimeEnabled', hourlyChimeEnabled);
        if (hourlyChimeEnabled) {
          scheduleHourlyChime();
        } else {
          clearHourlyChimeTimer();
        }
        emitPrefChange();
      },
      getVolumeReactEnabled() { return volumeReactEnabled; },
      getVolumeReactError() { return volumeReactError; },
      // P1-13: enabling is only kept when the shell confirms ALL THREE media
      // keys registered. Old shell (no IPC), non-desktop, total or partial
      // registration failure all roll the switch back to OFF with a reason,
      // instead of showing "on" while nothing (or only some keys) works.
      setVolumeReactEnabled(flag) {
        const want = Boolean(flag);
        const seq = ++volumeReactSeq;
        if (!want) {
          volumeReactEnabled = false;
          volumeReactError = '';
          storage.set('volumeReactEnabled', false);
          emitPrefChange();
          if (IS_ELECTRON) syncElectronVolumeKeys(false);
          return Promise.resolve({ ok: true, enabled: false });
        }
        if (!IS_ELECTRON || !window.desktopPet || typeof window.desktopPet.setVolumeKeysEnabled !== 'function') {
          volumeReactEnabled = false;
          volumeReactError = IS_ELECTRON
            ? '当前桌面壳版本过旧，不支持音量键反应，请下载新版 EXE'
            : '音量键反应仅桌面版可用';
          storage.set('volumeReactEnabled', false);
          emitPrefChange();
          say(`⚠️ ${volumeReactError}`, 3600, true);
          return Promise.resolve({ ok: false, enabled: false, error: volumeReactError });
        }
        volumeReactEnabled = true;
        volumeReactError = '';
        storage.set('volumeReactEnabled', true);
        emitPrefChange();
        return syncElectronVolumeKeys(true).then((res) => {
          if (seq !== volumeReactSeq) return res; // superseded by a newer toggle
          const registered = (res && Array.isArray(res.registered)) ? res.registered : [];
          const failed = (res && Array.isArray(res.failed)) ? res.failed : [];
          if (!res || res.ok !== true || registered.length < 3 || failed.length > 0) {
            volumeReactEnabled = false;
            volumeReactError = registered.length > 0
              ? `系统音量键仅注册成功 ${registered.length}/3（其余被其他程序占用），已自动关闭`
              : '系统音量键注册失败（可能被其他程序占用），已自动关闭';
            storage.set('volumeReactEnabled', false);
            emitPrefChange();
            syncElectronVolumeKeys(false); // release any partial registration
            say(`⚠️ ${volumeReactError}`, 4000, true);
            return { ok: false, enabled: false, error: volumeReactError };
          }
          return { ok: true, enabled: true };
        });
      },
      getUpdateInfo() { return Object.assign({}, updateState); },
      checkForUpdate,
      applyUpdate,
      onUpdateChanged(fn) { return addListener(updateListeners, fn); },
      onPrefChanged(fn) { return addListener(prefListeners, fn); },
      setState(stateName, duration) {
        clearBatch3Motion();
        if (stateName === 'nap') {
          startNap(duration !== undefined ? duration : 180);
          return;
        }
        if (pet.state === 'nap') {
          wakeFromNap({ immediate: true });
        }
        pet.state = stateName;
        if (duration !== undefined) pet.stateTimer = duration;
        pet.idleTime = 0;
        wakeLoopNow();
      },
      notifyAffectionChanged(info) {
        emitListeners(affectionListeners, info);
      },
      onAffectionChanged(fn) { return addListener(affectionListeners, fn); },
      getThunderboltMode() { return thunderboltMode; },
      setThunderboltMode,
      toggleThunderboltMode() { setThunderboltMode(!thunderboltMode); },
      fireThunderboltAt,
      onThunderboltChanged(fn) { return addListener(thunderboltListeners, fn); },
      isCharacterLocked: isCharLocked,
      getCharacter() { return activeChar; },
      setCharacter(charId) {
        const allowHidden = Boolean(storage.get('showHiddenChars', false));
        const next = window.PetApp.characters.get(charId, allowHidden);
        if (!next) return false;
        if (isCharLocked(next)) {
          if (!quietMode) audio.pop();
          say(next.proTeaser || `👑「${next.name}」为 Pro 专属角色，输入激活码即可解锁！`, 3400, true);
          return false;
        }
        if (thunderboltMode && !next.hasThunderbolt) {
          setThunderboltMode(false);
        }
        cancelActivePointer();
        wakeFromNap({ immediate: true });
        activeChar = next;
        invalidateAccessoryCache();
        storage.set('characterId', activeChar.id);
        panelTitle.textContent = activeChar.shortTitle || `✨ ${activeChar.name}`;
        pet.state = 'salute';
        pet.stateTimer = 1.2;
        applySquash(0.88, 1.14);
        spawnParticles(next.id === 'lilith-succubus' ? 'crimsonHeart' : 'star', 5);
        if (next.id === 'lilith-succubus') spawnParticles('bat', 2);
        if (!quietMode) audio.happy();
        say(getActiveLines().greeting || `你好，我是 ${activeChar.name}！`, 2800, true);
        wakeLoopNow();
        return true;
      },
      getAccessories() { return Object.assign({}, getCharAccessories()); },
      toggleAccessory(accId) {
        if (!(activeChar.accessories || []).some((a) => a.id === accId)) return; // imported PNG: no accessories
        const cur = Object.assign({}, getCharAccessories());
        cur[accId] = !cur[accId];
        accessoriesMap[activeChar.id] = cur;
        invalidateAccessoryCache();
        storage.set('accessories', accessoriesMap);
        if (!quietMode) audio.pop();
        spawnParticles('star', 3);
        wakeLoopNow();
      },
      getAccessoryAdjust(charId) { return getCharAccessoryAdjust(charId); },
      setAccessoryAdjust(group, patch, opts) {
        const key = group === 'headgear' ? 'headgear' : 'shades';
        const prev = getCharAccessoryAdjust(activeChar.id);
        const merged = Object.assign({}, prev[key], patch);
        const cur = {
          shades: Object.assign({}, prev.shades),
          headgear: Object.assign({}, prev.headgear)
        };
        cur[key] = {
          dx: Math.round(clampAdjNum(merged.dx, -90, 90, 0)),
          dy: Math.round(clampAdjNum(merged.dy, -90, 90, 0)),
          scale: clampAdjNum(merged.scale, 0.35, 2.2, 1)
        };
        accessoryAdjustMap[activeChar.id] = cur;
        invalidateAccessoryCache();
        if (!opts || opts.persist !== false) {
          storage.set('accessoryAdjust', accessoryAdjustMap);
        }
        wakeLoopNow();
      },
      resetAccessoryAdjust(group) {
        const key = group === 'headgear' ? 'headgear' : 'shades';
        const prev = getCharAccessoryAdjust(activeChar.id);
        const cur = {
          shades: Object.assign({}, prev.shades),
          headgear: Object.assign({}, prev.headgear)
        };
        cur[key] = { dx: 0, dy: 0, scale: 1 };
        accessoryAdjustMap[activeChar.id] = cur;
        invalidateAccessoryCache();
        storage.set('accessoryAdjust', accessoryAdjustMap);
        if (!quietMode) audio.pop();
        wakeLoopNow();
      },
      purgeCharacterData(charId) {
        if (!charId) return null;
        const snap = {
          accessories: Object.prototype.hasOwnProperty.call(accessoriesMap, charId)
            ? Object.assign({}, accessoriesMap[charId])
            : null,
          accessoryAdjust: Object.prototype.hasOwnProperty.call(accessoryAdjustMap, charId)
            ? JSON.parse(JSON.stringify(accessoryAdjustMap[charId]))
            : null
        };
        let changedAcc = false;
        let changedAdj = false;
        if (Object.prototype.hasOwnProperty.call(accessoriesMap, charId)) {
          delete accessoriesMap[charId];
          changedAcc = true;
        }
        if (Object.prototype.hasOwnProperty.call(accessoryAdjustMap, charId)) {
          delete accessoryAdjustMap[charId];
          changedAdj = true;
        }
        if (changedAcc || changedAdj) invalidateAccessoryCache();
        if (changedAcc) storage.set('accessories', accessoriesMap);
        if (changedAdj) storage.set('accessoryAdjust', accessoryAdjustMap);
        return snap;
      },
      restoreCharacterData(charId, snap) {
        if (!charId || !snap) return;
        if (snap.accessories) {
          accessoriesMap[charId] = snap.accessories;
          storage.set('accessories', accessoriesMap);
        }
        if (snap.accessoryAdjust) {
          accessoryAdjustMap[charId] = snap.accessoryAdjust;
          storage.set('accessoryAdjust', accessoryAdjustMap);
        }
        invalidateAccessoryCache();
      },
      getScale() { return userScale; },
      setScale(val) {
        userScale = Math.max(0.5, Math.min(2.0, Number(val) || 1.0));
        storage.set('scale', userScale);
        applySquash(1.12, 0.9);
        if (!quietMode) audio.pop();
        emitListeners(scaleListeners, userScale);
        wakeLoopNow();
      },
      onScaleChanged(fn) { return addListener(scaleListeners, fn); },
      start() {
        if (started) return;
        started = true;
        if (window.PetApp.license && window.PetApp.license.onChange) {
          licenseUnsub = window.PetApp.license.onChange((st) => {
            if (!st.isPro && activeChar && activeChar.proOnly) {
              api.setCharacter('cowboy-panda');
            }
          });
        }
        panelTitle.textContent = activeChar.shortTitle || `✨ ${activeChar.name}`;
        window.addEventListener('resize', resizeCanvas);
        document.addEventListener('visibilitychange', onVisibilityLoopControl);
        resizeCanvas();
        lastTime = performance.now();
        if (!document.hidden) {
          rafId = requestAnimationFrame(loop);
        }
        startAutoUpdatePoller();
        if (hourlyChimeEnabled) scheduleHourlyChime();
        if (IS_ELECTRON && window.desktopPet) {
          syncCursorPollState();
          if (typeof window.desktopPet.onCursorPosition === 'function') {
            cursorUnsub = window.desktopPet.onCursorPosition((payload) => {
              const point = cursorFollow ? cursorFollow.sanitizeCursorPayload(payload) : null;
              if (!point || document.hidden) return;
              cursorPollSeq = point.seq;
              cursorPollFreshAt = performance.now();
              const changed = !cursorKnown || point.x !== pointerX || point.y !== pointerY || point.inside !== pointerInsideWindow;
              pointerX = point.x;
              pointerY = point.y;
              pointerInsideWindow = point.inside;
              cursorKnown = true;
              if (!changed) return;
              if (!pet.isDragging && !thunderboltMode &&
                  !(director && director.getGestureState() === 'pending')) {
                handleCursorSample(point.x, point.y);
              }
              wakeLoopNow();
            });
          }
          if (typeof window.desktopPet.onVolumeKey === 'function') {
            volumeKeyUnsub = window.desktopPet.onVolumeKey(handleVolumeKeyInput);
          }
          // Shell re-registers media keys on window show (P1-4); if that
          // fails it reports here and the switch rolls back with a reason.
          if (typeof window.desktopPet.onVolumeKeysState === 'function') {
            volumeKeyStateUnsub = window.desktopPet.onVolumeKeysState((st) => {
              if (!volumeReactEnabled || !st) return;
              const registered = Array.isArray(st.registered) ? st.registered : [];
              if (st.ok !== true || registered.length < 3) {
                volumeReactEnabled = false;
                volumeReactError = '系统音量键重新注册失败（可能被其他程序占用），已自动关闭';
                storage.set('volumeReactEnabled', false);
                emitPrefChange();
                syncElectronVolumeKeys(false);
                say(`⚠️ ${volumeReactError}`, 4000, true);
              }
            });
          }
          if (volumeReactEnabled) {
            // Re-validate a persisted ON at startup through the same
            // rollback path (old shell / keys now taken => switch off).
            api.setVolumeReactEnabled(true);
          }
        }
        // Always record real open dates (even before onboarding completes) so day counts stay accurate
        dailyGreetingSession = recordDailyVisit(new Date());
        if (isOnboardingComplete()) {
          if (dailyGreetingSession.alreadyShownToday) {
            dailyGreetingPending = false;
            dailyGreetingTimer = setTimeout(() => {
              dailyGreetingTimer = null;
              if (!started || isDailyGreetingBlocked()) return;
              say(getActiveLines().greeting || '你好搭档！', 3000);
            }, 450);
          } else {
            dailyGreetingPending = true;
            dailyGreetingRetries = 0;
            scheduleDailyGreeting(450);
          }
        } else {
          dailyGreetingPending = false;
          onboardingRetries = 0;
          scheduleOnboardingHint(450);
        }
      },
      stop() {
        if (!started) return;
        started = false;
        cancelScheduledFrame();
        clearTimeout(onboardingTimer);
        onboardingTimer = null;
        clearTimeout(dailyGreetingTimer);
        dailyGreetingTimer = null;
        clearHourlyChimeTimer();
        clearBatch3Motion();
        if (typeof cursorUnsub === 'function') {
          cursorUnsub();
          cursorUnsub = null;
        }
        if (typeof volumeKeyUnsub === 'function') {
          volumeKeyUnsub();
          volumeKeyUnsub = null;
        }
        if (typeof volumeKeyStateUnsub === 'function') {
          volumeKeyStateUnsub();
          volumeKeyStateUnsub = null;
        }
        if (IS_ELECTRON && volumeReactEnabled) {
          syncElectronVolumeKeys(false);
        }
        dailyGreetingPending = false;
        dailyGreetingRetries = 0;
        dailyGreetingSession = null;
        window.removeEventListener('resize', resizeCanvas);
        document.removeEventListener('visibilitychange', onVisibilityLoopControl);
        stopAutoUpdatePoller();
        if (audio && typeof audio.suspend === 'function') {
          audio.suspend();
        }
        if (typeof licenseUnsub === 'function') {
          licenseUnsub();
          licenseUnsub = null;
        }
      }
    };

    return api;
  }

  window.PetApp.createEngine = createEngine;
})();
