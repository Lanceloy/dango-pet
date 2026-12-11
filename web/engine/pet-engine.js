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
    let bubbleTimeout = null;
    let focusMode = false;
    let userScale = Number(storage.get('scale', 1.0)) || 1.0;
    let showShadow = storage.get('showShadow', true) !== false;
    let quietMode = Boolean(storage.get('quietMode', false));
    let autoHotUpdate = storage.get('autoHotUpdate', true) !== false;
    const showHiddenChars = Boolean(storage.get('showHiddenChars', false));
    function isCharLocked(ch) {
      if (!ch || !ch.proOnly) return false;
      return !(window.PetApp.license && window.PetApp.license.isPro());
    }

    let activeChar = window.PetApp.characters.get(storage.get('characterId', 'cowboy-panda'), showHiddenChars);
    if (isCharLocked(activeChar)) {
      activeChar = window.PetApp.characters.get('cowboy-panda', showHiddenChars);
    }
    let accessoriesMap = storage.get('accessories', {});
    let accessoryAdjustMap = storage.get('accessoryAdjust', {});
    const scaleListeners = [];
    const prefListeners = [];
    const affectionListeners = [];
    const thunderboltListeners = [];
    let dragLineCooldownUntil = 0;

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
    let zapAudioCtx = null;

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
    const updateListeners = [];
    const updateState = {
      supported: IS_REMOTE_HTTP,
      loadedVersion: null,
      remoteVersion: null,
      note: '',
      available: false,
      checking: false,
      dismissed: false,
      lastCheckedAt: 0
    };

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
      updateListeners.forEach((fn) => {
        try { fn(snap); } catch (_) {}
      });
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
      if (!updateState.available || !autoHotUpdate) return false;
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
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || !data.version) return null;
      return {
        version: String(data.version).trim(),
        note: String(data.note || '').trim(),
        updatedAt: String(data.updatedAt || '')
      };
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
        if (info.version !== updateState.loadedVersion) {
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
        emitUpdateChange();
      }
    }

    function startAutoUpdatePoller() {
      if (!IS_REMOTE_HTTP) return;
      // Record initial version baseline shortly after startup
      setTimeout(() => { checkForUpdate(false); }, 4000);
      // Periodic silent check every 30 minutes
      setInterval(() => { checkForUpdate(false); }, UPDATE_POLL_INTERVAL_MS);
      // When an update is waiting for user to become idle, check every 8 seconds
      setInterval(() => {
        if (updateState.available && isSafeForAutoReload()) {
          applyUpdate(true);
        }
      }, UPDATE_IDLE_CHECK_MS);
      // Also check after computer wakes up / window returns to foreground (>10 min since last check)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - updateState.lastCheckedAt > 10 * 60 * 1000) {
          checkForUpdate(false);
        }
      });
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
      prefListeners.forEach((fn) => {
        try { fn(); } catch (_) {}
      });
    }

    function getGroundY() {
      return IS_ELECTRON ? H : H - 36;
    }

    function getSpriteSize() {
      return window.PetApp.spriteRenderer.getDisplaySize(activeChar, userScale);
    }

    function getCharAccessories() {
      const saved = accessoriesMap[activeChar.id] || {};
      const merged = {};
      (activeChar.accessories || []).forEach((a) => {
        merged[a.id] = Object.prototype.hasOwnProperty.call(saved, a.id) ? Boolean(saved[a.id]) : Boolean(a.default);
      });
      return merged;
    }

    function getCharAccessoryAdjust(charId) {
      const id = charId || activeChar.id;
      const raw = (accessoryAdjustMap && accessoryAdjustMap[id]) || {};
      const norm = (g) => ({
        dx: Number(g && g.dx) || 0,
        dy: Number(g && g.dy) || 0,
        scale: g && g.scale !== undefined ? Number(g.scale) : 1
      });
      return {
        shades: norm(raw.shades),
        headgear: norm(raw.headgear)
      };
    }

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
      hatLagY: 0,
      isDragging: false,
      dragOffsetX: 0,
      dragOffsetY: 0,
      dragMoved: false,
      lastMouseX: 0,
      lastMouseY: 0,
      petRubScore: 0,
      petRubLastX: 0,
      petCooldownUntil: 0,
      targetFood: null,
      eatTimer: 0
    };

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
      if (audio && typeof audio.isMuted === 'function' && audio.isMuted()) return;
      const nowMs = performance.now();
      if (nowMs < thunderboltSfxCooldownUntil) return;
      thunderboltSfxCooldownUntil = nowMs + (isSweep ? 150 : 90);

      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!zapAudioCtx) zapAudioCtx = new AC();
        if (zapAudioCtx.state === 'suspended') zapAudioCtx.resume();

        const t0 = zapAudioCtx.currentTime;
        const dur = isSweep ? 0.14 : 0.34;

        // 1. Filtered electric noise crackle
        const bufSize = Math.floor(zapAudioCtx.sampleRate * dur);
        const buf = zapAudioCtx.createBuffer(1, bufSize, zapAudioCtx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          const env = Math.pow(1 - i / bufSize, 1.3);
          const crackle = (Math.random() < 0.12 ? 1.8 : 0.65);
          ch[i] = (Math.random() * 2 - 1) * env * crackle;
        }
        const noise = zapAudioCtx.createBufferSource();
        noise.buffer = buf;

        const bp = zapAudioCtx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(isSweep ? 2600 : 3400, t0);
        bp.frequency.exponentialRampToValueAtTime(700, t0 + dur);
        bp.Q.value = 1.4;

        const nGain = zapAudioCtx.createGain();
        nGain.gain.setValueAtTime(isSweep ? 0.12 : 0.22, t0);
        nGain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(zapAudioCtx.destination);
        noise.start(t0);

        // 2. Electric sawtooth zap sweep
        const osc = zapAudioCtx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(isSweep ? 480 : 660, t0);
        osc.frequency.exponentialRampToValueAtTime(120, t0 + dur * 0.9);

        const oGain = zapAudioCtx.createGain();
        oGain.gain.setValueAtTime(isSweep ? 0.05 : 0.095, t0);
        oGain.gain.exponentialRampToValueAtTime(0.001, t0 + dur * 0.9);

        osc.connect(oGain);
        oGain.connect(zapAudioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + dur);
      } catch (_) {}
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
        pet.squashX = 1.2;
        pet.squashY = 0.82;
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
      thunderboltListeners.forEach((fn) => {
        try { fn(thunderboltMode); } catch (_) {}
      });
    }

    function setThunderboltMode(flag) {
      const next = Boolean(flag);
      if (thunderboltMode === next) return;
      thunderboltMode = next;
      thunderboltHolding = false;
      thunderboltHud.classList.toggle('hidden', !thunderboltMode);
      stage.classList.toggle('thunderbolt-aiming', thunderboltMode);

      if (thunderboltMode) {
        thunderboltArmedAt = performance.now() + 90;
        pet.idleTime = 0;
        if (pet.state === 'nap' || pet.state === 'walk') pet.state = 'idle';
        stage.style.cursor = 'crosshair';
        setElectronIgnoreMouse(false, true);
        spawnParticles('electricSpark', 8);
        playThunderboltSfx(true);
        say('⚡ 十万伏特蓄电完成！鼠标点哪里我就电哪里！（右键或按 ESC 退出）', 3200, true);
      } else {
        stage.style.cursor = 'default';
        setElectronIgnoreMouse(true, true);
        say('皮卡~ 十万伏特收工啦！⚡', 1800, true);
      }
      refreshUpdateBanner();
      emitThunderboltChange();
    }

    if (btnExitThunderbolt) {
      btnExitThunderbolt.addEventListener('click', (e) => {
        e.stopPropagation();
        setThunderboltMode(false);
      });
    }

    function resizeCanvas() {
      W = window.innerWidth;
      H = window.innerHeight;
      stage.width = W;
      stage.height = H;
      ctx.imageSmoothingEnabled = false;
      if (pet.y > getGroundY()) pet.y = getGroundY();
      if (pet.x > W - 70) pet.x = Math.max(70, W - 70);
    }

    function say(text, duration = 3200, forceShow = false) {
      if (quietMode && !forceShow) return;
      bubbleEl.textContent = text;
      bubbleEl.classList.add('visible');
      clearTimeout(bubbleTimeout);
      bubbleTimeout = setTimeout(() => bubbleEl.classList.remove('visible'), duration);
    }

    function updateBubblePosition() {
      if (!bubbleEl.classList.contains('visible')) return;
      const sz = getSpriteSize();
      const bx = Math.min(Math.max(pet.x, 125), W - 125);
      const by = Math.max(70, pet.y - sz + 14);
      bubbleEl.style.left = `${bx}px`;
      bubbleEl.style.top = `${by}px`;
    }

    function spawnParticles(type, count = 5, customX, customY) {
      const sz = getSpriteSize();
      const ox = customX !== undefined ? customX : pet.x;
      const oy = customY !== undefined ? customY : pet.y - sz * 0.72;
      for (let i = 0; i < count; i++) {
        const isBat = type === 'bat';
        const isArcane = type === 'arcane';
        const isSpark = type === 'electricSpark';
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
        particles.push({
          type,
          x: ox + (Math.random() - 0.5) * (isBat || isArcane ? 64 : 36),
          y: oy + (Math.random() - 0.5) * (isArcane ? 44 : 20),
          vx: (Math.random() - 0.5) * (type === 'dust' ? 95 : (isBat ? 78 : 48)),
          vy: type === 'dust' ? -(25 + Math.random() * 45) : -(34 + Math.random() * (isBat ? 52 : 42)),
          life: 0,
          maxLife: type === 'zzz' ? 1.8 : (isBat ? 1.45 + Math.random() * 0.4 : 1.0 + Math.random() * 0.45)
        });
      }
    }

    function spawnFood(kind, x, y) {
      const fx = Math.min(Math.max(x, 60), W - 60);
      const fy = Math.min(Math.max(y, 60), getGroundY() - 24);
      foods.push({ kind, x: fx, y: fy, vy: 0, eaten: false });
      if (!quietMode) audio.pop();
      if (pet.state === 'nap') {
        pet.state = 'idle';
        pet.idleTime = 0;
      }
      say(kind === 'apple' ? '哇！是脆脆的红苹果！' : '哇！鲜嫩的小竹笋！', 2200);
    }

    function triggerAction(actionId, duration = 1.4, particle = 'star', line = null, sfx = 'pop') {
      pet.state = actionId;
      pet.stateTimer = duration;
      pet.idleTime = 0;
      if (particle) spawnParticles(particle, 4);
      if (!quietMode && sfx && typeof audio[sfx] === 'function') audio[sfx]();
      if (line) say(line, 2800);
    }

    // Soft natural elliptical radial-gradient ground shadow (no harsh rectangle!)
    function drawSoftGroundShadow(cx, groundY, sz, heightAbove) {
      if (!showShadow) return;
      const scale = Math.max(0.28, 1 - heightAbove / 420);
      const rx = Math.max(18, sz * 0.25 * scale);
      const ry = Math.max(3.5, rx * 0.2);
      const alphaCenter = 0.22 * scale;
      const alphaMid = 0.09 * scale;
      const sy = groundY - ry * 0.7;

      ctx.save();
      ctx.translate(cx, sy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      grad.addColorStop(0, `rgba(20, 15, 12, ${alphaCenter.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(20, 15, 12, ${alphaMid.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(20, 15, 12, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawPixelApple(cx, cy) {
      const s = 3;
      const ox = Math.round(cx - 5 * s);
      const oy = Math.round(cy - 6 * s);
      const map = [
        '....gg....', '...g.s....', '..ooooooo.', '.orrrrrrro', 'orhhrrrrro',
        'orrhrrrrro', 'orrrrrrdro', 'orrrrrddro', '.orrrddro.', '..oooooo..'
      ];
      const pal = { o: '#2b1810', r: '#e03c3c', h: '#ff9696', d: '#9c1e24', s: '#6e4222', g: '#54b054' };
      for (let r = 0; r < map.length; r++) {
        for (let c = 0; c < map[r].length; c++) {
          const col = pal[map[r][c]];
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
      const map = [
        '...oo...', '..oggo..', '..olgo..', '.ooggoo.', '.olgggo.',
        '.ooccoo.', 'oolgggoo', 'ooccccoo', 'oolggdoo', '.oooooo.'
      ];
      const pal = { o: '#2b1810', g: '#63b34d', l: '#9be06e', d: '#3c7a30', c: '#d9c88a' };
      for (let r = 0; r < map.length; r++) {
        for (let c = 0; c < map[r].length; c++) {
          const col = pal[map[r][c]];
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
      const map = ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'];
      ctx.fillStyle = '#ff5b7f';
      for (let r = 0; r < map.length; r++) {
        for (let c = 0; c < map[r].length; c++) {
          if (map[r][c] === 'r') ctx.fillRect(Math.round(x + c * s), Math.round(y + r * s), s, s);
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
      const map = [
        '.vv.vv.',
        'vrrvrrv',
        'vrhrrrv',
        '.vrrrv.',
        '..vrv..',
        '...v...'
      ];
      const pal = { v: '#6d1b4b', r: '#e91e63', h: '#ff9ec7' };
      for (let r = 0; r < map.length; r++) {
        for (let c = 0; c < map[r].length; c++) {
          const col = pal[map[r][c]];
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
      const flap = Math.floor(life * 10) % 2 === 0;
      const map = flap
        ? [
            'k.......k',
            'kk.k.k.kk',
            'kkkkrkkkk',
            '.kkvvvkk.',
            '...kvk...'
          ]
        : [
            '...k.k...',
            '.kkkrkkk.',
            'kkkvvvkkk',
            'kk..k..kk',
            'k.......k'
          ];
      const pal = { k: '#1e1026', v: '#5e1a4a', r: '#ff3868' };
      for (let r = 0; r < map.length; r++) {
        for (let c = 0; c < map[r].length; c++) {
          const col = pal[map[r][c]];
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

        // Bright golden radial blast at target
        if (prog < 0.55) {
          const blastA = (1 - prog / 0.55) * 0.65;
          const g = ctx.createRadialGradient(ring.x, ring.y, 2, ring.x, ring.y, r * 0.9);
          g.addColorStop(0, `rgba(255, 255, 255, ${blastA.toFixed(2)})`);
          g.addColorStop(0.45, `rgba(255, 232, 56, ${(blastA * 0.8).toFixed(2)})`);
          g.addColorStop(1, 'rgba(255, 200, 0, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(ring.x, ring.y, r * 0.9, 0, Math.PI * 2);
          ctx.fill();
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

    let lastTime = performance.now();
    let zzzTimer = 0;

    function update(dt) {
      const groundY = getGroundY();
      const sz = getSpriteSize();
      pet.animTime += dt;

      pet.blinkTimer -= dt;
      if (pet.blinkTimer <= 0) {
        pet.isBlinking = !pet.isBlinking;
        pet.blinkTimer = pet.isBlinking ? 0.13 : 2.2 + Math.random() * 3.2;
      }

      pet.squashX += (1 - pet.squashX) * Math.min(1, dt * 12);
      pet.squashY += (1 - pet.squashY) * Math.min(1, dt * 12);
      pet.hatLagY += (0 - pet.hatLagY) * Math.min(1, dt * 10);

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

      if (!pet.isDragging && foods.length > 0 && pet.state !== 'eat') {
        pet.targetFood = foods[0];
        pet.state = 'eat';
        pet.eatTimer = 0;
      }

      if (pet.isDragging) {
        pet.state = 'drag';
        pet.idleTime = 0;
        pet.hatLagY = Math.max(-2, Math.min(2, -pet.vy * 0.003));
      } else if (pet.y < groundY || pet.vy < 0) {
        pet.vy += 1550 * dt;
        pet.x += pet.vx * dt;
        pet.y += pet.vy * dt;
        pet.hatLagY = Math.max(-2.5, Math.min(2, -pet.vy * 0.004));

        const margin = Math.max(48, sz * 0.4);
        if (pet.x < margin) { pet.x = margin; pet.vx = Math.abs(pet.vx) * 0.6; pet.dir = 1; }
        if (pet.x > W - margin) { pet.x = W - margin; pet.vx = -Math.abs(pet.vx) * 0.6; pet.dir = -1; }

        if (pet.y >= groundY) {
          pet.y = groundY;
          if (Math.abs(pet.vy) > 220) {
            pet.squashX = 1.24;
            pet.squashY = 0.78;
            spawnParticles('dust', 6, pet.x, groundY - 4);
            if (!quietMode) audio.land();
          }
          pet.vy = 0;
          pet.vx *= 0.4;
          if (pet.state === 'drag') {
            pet.state = 'idle';
            pet.stateTimer = 2.5;
          }
        }
      } else {
        pet.y = groundY;
        pet.vx *= Math.pow(0.05, dt);

        if (pet.state === 'eat') {
          if (!pet.targetFood || pet.targetFood.eaten) pet.targetFood = foods[0] || null;
          if (!pet.targetFood) {
            pet.state = 'idle';
            pet.stateTimer = 2;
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
                if (typeof activeChar.onEatComplete === 'function' && activeChar.onEatComplete(api)) {
                  // Handled by character hook
                } else {
                  spawnParticles('heart', 4);
                  pet.state = 'petted';
                  pet.stateTimer = 1.4;
                  say(activeChar.lines.eat || '啊呜~ 真香！', 2200);
                }
              }
            }
          }
        } else if (pet.state === 'walk') {
          if (quietMode) {
            pet.state = 'idle';
            pet.stateTimer = 4;
          } else {
            pet.x += pet.dir * 66 * dt;
            pet.stateTimer -= dt;
            const margin = Math.max(58, sz * 0.45);
            if (pet.x < margin) { pet.x = margin; pet.dir = 1; }
            if (pet.x > W - margin) { pet.x = W - margin; pet.dir = -1; }
            if (pet.stateTimer <= 0) {
              pet.state = 'idle';
              pet.stateTimer = 3 + Math.random() * 4;
            }
          }
        } else if (pet.state === 'nap') {
          zzzTimer += dt;
          if (zzzTimer > 1.35) {
            zzzTimer = 0;
            spawnParticles('zzz', 1, pet.x + pet.dir * 16, pet.y - sz * 0.72);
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
          if (thunderboltMode) {
            pet.dir = pointerX >= pet.x ? 1 : -1;
            pet.stateTimer = 2;
          } else if (pet.idleTime > 26 && !focusMode && !quietMode) {
            pet.state = 'nap';
            say(activeChar.lines.nap || '打个盹… Zzz', 2400);
          } else if (pet.stateTimer <= 0) {
            if (!focusMode && !quietMode && typeof activeChar.onIdleCheck === 'function' && activeChar.onIdleCheck(api)) {
              // Handled by character autonomous idle behavior (e.g., late-night wine sip)
            } else if (!focusMode && !quietMode && Math.random() < 0.65) {
              pet.state = 'walk';
              pet.dir = Math.random() < 0.5 ? -1 : 1;
              pet.stateTimer = 2.2 + Math.random() * 3.5;
            } else {
              pet.stateTimer = 3 + Math.random() * 3;
            }
          }
        }
      }

      // Continuous sweeping Thunderbolt when holding left mouse button
      if (thunderboltMode && thunderboltHolding) {
        thunderboltHoldTimer += dt;
        if (thunderboltHoldTimer >= 0.068) {
          thunderboltHoldTimer = 0;
          fireThunderboltAt(pointerX, pointerY, true);
        }
      }

      // Update active lightning bolts & dynamic crackle re-jitter
      for (let i = lightningBolts.length - 1; i >= 0; i--) {
        const b = lightningBolts[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          lightningBolts.splice(i, 1);
          continue;
        }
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
        if (p.type === 'dust' || p.type === 'crumb') p.vy += 180 * dt;
        else if (p.type === 'electricSpark') {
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

    function render() {
      ctx.clearRect(0, 0, W, H);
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

      window.PetApp.spriteRenderer.drawCharacter(ctx, activeChar, pet, {
        userScale,
        isFocus: focusMode,
        accessories: getCharAccessories(),
        accessoryAdjust: getCharAccessoryAdjust(activeChar.id),
        thunderboltReady: thunderboltMode
      });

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
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#3a2318';
          ctx.font = 'bold 16px "Courier New", monospace';
          ctx.fillText('Z', Math.round(p.x), Math.round(p.y));
          ctx.restore();
        } else if (p.type === 'crumb') {
          ctx.fillStyle = `rgba(216, 90, 38, ${alpha})`;
          ctx.fillRect(Math.round(p.x), Math.round(p.y), 4, 4);
        } else {
          ctx.fillStyle = `rgba(180, 150, 125, ${alpha})`;
          ctx.fillRect(Math.round(p.x), Math.round(p.y), 5, 5);
        }
      }

      updateBubblePosition();
    }

    function loop(now) {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      update(dt);
      render();
      requestAnimationFrame(loop);
    }

    function hitTestPet(mx, my) {
      const sz = getSpriteSize();
      const halfW = sz * 0.4;
      return mx >= pet.x - halfW && mx <= pet.x + halfW && my >= pet.y - sz + 8 && my <= pet.y + 8;
    }

    function isOverHead(mx, my) {
      const sz = getSpriteSize();
      const halfW = sz * 0.3;
      return mx >= pet.x - halfW && mx <= pet.x + halfW && my >= pet.y - sz + 10 && my <= pet.y - sz * 0.46;
    }

    function buildContextMenu() {
      const customHtml = (activeChar.customActions || [])
        .map((a) => `<div class="ctx-item" data-custom="${a.id}"><span>${a.label}</span></div>`)
        .join('');

      ctxMenu.innerHTML = `
        <div class="ctx-item" data-action="feed-apple"><span>🍎 投喂红苹果</span></div>
        <div class="ctx-item" data-action="feed-bamboo"><span>🎋 投喂小竹笋</span></div>
        <div class="ctx-sep"></div>
        ${customHtml}
        <div class="ctx-item" data-action="nap"><span>💤 ${pet.state === 'nap' ? '叫醒伙伴' : '打个小盹'}</span></div>
        <div class="ctx-item" data-action="quiet"><span>🤫 安静勿扰：${quietMode ? '开' : '关'}</span></div>
        <div class="ctx-item" data-action="toolbox"><span>🧰 工具箱 / 换装</span></div>
        <div class="ctx-sep"></div>
        <div class="ctx-item" data-action="reset"><span>↺ 回到任务栏中央</span></div>
        ${IS_ELECTRON ? '<div class="ctx-item danger" data-action="quit"><span>✖ 退出桌宠</span></div>' : ''}
      `;
    }

    function hideCtxMenu() { ctxMenu.classList.add('hidden'); }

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
      pet.isDragging = true;
      pet.dragMoved = false;
      pet.dragOffsetX = pet.x - e.clientX;
      pet.dragOffsetY = pet.y - e.clientY;
      pet.lastMouseX = e.clientX;
      pet.lastMouseY = e.clientY;
      pet.vx = 0;
      pet.vy = 0;
      pet.idleTime = 0;
      stage.style.cursor = 'grabbing';
    });

    window.addEventListener('mousemove', (e) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
      if (thunderboltMode) {
        pet.dir = pointerX >= pet.x ? 1 : -1;
        stage.style.cursor = 'crosshair';
        return;
      }
      if (pet.isDragging) {
        const dx = e.clientX - pet.lastMouseX;
        const dy = e.clientY - pet.lastMouseY;
        if (!pet.dragMoved && Math.hypot(dx, dy) > 3) {
          pet.dragMoved = true;
          const nowDrag = performance.now();
          if (typeof activeChar.onDragStart === 'function' && nowDrag >= dragLineCooldownUntil) {
            dragLineCooldownUntil = nowDrag + 6000;
            activeChar.onDragStart(api);
          }
        }

        pet.vx = dx * 22;
        pet.vy = dy * 22;
        pet.x = Math.min(Math.max(e.clientX + pet.dragOffsetX, 55), W - 55);
        pet.y = Math.min(Math.max(e.clientY + pet.dragOffsetY, 90), getGroundY());
        if (Math.abs(dx) > 1.5) pet.dir = dx > 0 ? 1 : -1;

        pet.lastMouseX = e.clientX;
        pet.lastMouseY = e.clientY;
        return;
      }

      // Friendly cursor feedback when hovering pet
      stage.style.cursor = hitTestPet(e.clientX, e.clientY) ? 'grab' : 'default';

      // Head petting with 3s cooldown & 220px rub threshold
      if (pet.state !== 'drag' && isOverHead(e.clientX, e.clientY)) {
        const now = performance.now();
        if (now < (pet.petCooldownUntil || 0)) return;

        const move = Math.abs(e.clientX - pet.petRubLastX);
        pet.petRubLastX = e.clientX;
        if (move > 2 && move < 50) {
          pet.petRubScore += move;
          if (pet.petRubScore > 220) {
            pet.petRubScore = 0;
            pet.petCooldownUntil = now + 3000;
            pet.idleTime = 0;
            if (pet.state !== 'eat' && typeof activeChar.onPet === 'function' && activeChar.onPet(api)) {
              // Handled by character hook
            } else {
              if (pet.state !== 'eat') {
                pet.state = 'petted';
                pet.stateTimer = 2.0;
              }
              spawnParticles('heart', 3);
              if (!quietMode) audio.happy();
              say(activeChar.lines.petted || '呼噜呼噜~', 2400);
            }
          }
        }
      } else {
        pet.petRubScore = Math.max(0, pet.petRubScore - 4);
      }
    });

    window.addEventListener('mouseup', () => {
      thunderboltHolding = false;
      if (!pet.isDragging) return;
      pet.isDragging = false;
      stage.style.cursor = 'grab';

      if (!pet.dragMoved) {
        pet.idleTime = 0;
        if (!focusMode && typeof activeChar.onClick === 'function' && activeChar.onClick(api)) {
          pet.squashX = 0.93;
          pet.squashY = 1.08;
        } else {
          pet.state = 'salute';
          pet.stateTimer = 1.1;
          pet.squashX = 0.92;
          pet.squashY = 1.1;
          spawnParticles('star', 3);
          if (!quietMode) audio.pop();
          const pool = focusMode ? (activeChar.lines.focus || []) : (activeChar.lines.chat || []);
          if (pool.length > 0) {
            say(pool[Math.floor(Math.random() * pool.length)], 3000, true);
          }
        }
      } else {
        pet.vx = Math.max(-750, Math.min(750, pet.vx));
        pet.vy = Math.max(-850, Math.min(600, pet.vy));
      }
    });

    window.addEventListener('blur', () => {
      pet.isDragging = false;
      thunderboltHolding = false;
      stage.style.cursor = thunderboltMode ? 'crosshair' : 'default';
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
      if (!hitTestPet(e.clientX, e.clientY)) return;
      e.preventDefault();
      buildContextMenu();
      const mx = Math.min(e.clientX, W - 180);
      const my = Math.min(e.clientY, H - 310);
      ctxMenu.style.left = `${mx}px`;
      ctxMenu.style.top = `${my}px`;
      ctxMenu.classList.remove('hidden');
    });

    window.addEventListener('mousedown', (e) => {
      if (!ctxMenu.contains(e.target)) hideCtxMenu();
    });

    ctxMenu.addEventListener('click', (e) => {
      const item = e.target.closest('.ctx-item');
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
          pet.state = 'idle';
          pet.idleTime = 0;
          if (!quietMode) audio.pop();
          say(activeChar.lines.wake || '伸个懒腰醒啦~', 2200, true);
        } else {
          pet.state = 'nap';
          say(activeChar.lines.nap || '晚安一小会儿… Zzz', 2200, true);
        }
      } else if (action === 'quiet') {
        api.setQuietMode(!quietMode);
      } else if (action === 'toolbox') {
        if (typeof window.PetApp.toggleToolbox === 'function') window.PetApp.toggleToolbox();
        else panel.classList.toggle('hidden');
      } else if (action === 'reset') {
        resetPetPosition();
      } else if (action === 'quit' && window.desktopPet) {
        window.desktopPet.quitApp();
      }
    });

    function resetPetPosition() {
      pet.x = W * 0.5;
      pet.y = getGroundY();
      pet.vx = 0;
      pet.vy = 0;
      pet.state = 'salute';
      pet.stateTimer = 1.0;
      pet.idleTime = 0;
      say('咻——瞬间回到中央！', 2000, true);
    }

    // Electron Smart Mouse Passthrough
    if (IS_ELECTRON) {
      let pointerDown = false;
      let lastCheck = 0;

      window.addEventListener('mousedown', () => { pointerDown = true; setElectronIgnoreMouse(false); }, true);
      window.addEventListener('mouseup', () => {
        pointerDown = false;
        if (thunderboltMode) setElectronIgnoreMouse(false);
      }, true);
      window.addEventListener('blur', () => {
        pointerDown = false;
        // Never restore mouse passthrough while Thunderbolt aiming is active!
        if (!thunderboltMode) {
          setElectronIgnoreMouse(true);
        } else {
          setElectronIgnoreMouse(false, true);
        }
      });

      const isInteractivePoint = (mx, my) => {
        if (thunderboltMode) return true;
        const uiNodes = [pillBtn, panel, ctxMenu, thunderboltHud, updateBanner];
        for (const node of uiNodes) {
          if (node.classList.contains('hidden')) continue;
          const r = node.getBoundingClientRect();
          if (mx >= r.left - 4 && mx <= r.right + 4 && my >= r.top - 4 && my <= r.bottom + 4) return true;
        }
        if (hitTestPet(mx, my)) return true;
        for (const f of foods) {
          if (Math.hypot(mx - f.x, my - f.y) < 28) return true;
        }
        return false;
      };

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
      resetPetPosition,
      wakeUp() {
        if (pet.state === 'nap') pet.state = 'idle';
        pet.idleTime = 0;
      },
      setFocusMode(flag) {
        focusMode = Boolean(flag);
      },
      setPillBadge(label, active) {
        document.getElementById('pill-label').textContent = label;
        document.getElementById('pill-dot').classList.toggle('active', Boolean(active));
      },
      notify(title, body) {
        if (IS_ELECTRON && window.desktopPet.notify) {
          window.desktopPet.notify(title, body);
        }
      },
      getShadowEnabled() { return showShadow; },
      setShadowEnabled(flag) {
        showShadow = Boolean(flag);
        storage.set('showShadow', showShadow);
        emitPrefChange();
      },
      getQuietMode() { return quietMode; },
      setQuietMode(flag) {
        quietMode = Boolean(flag);
        storage.set('quietMode', quietMode);
        if (quietMode) {
          if (pet.state === 'walk') pet.state = 'idle';
          say('🤫 已开启安静陪伴模式，我会乖乖待着不打扰你~', 2600, true);
        } else {
          say('✨ 安静模式已关闭，继续巡逻啦！', 2200, true);
        }
        emitPrefChange();
      },
      getAutoUpdate() { return autoHotUpdate; },
      setAutoUpdate(flag) {
        autoHotUpdate = Boolean(flag);
        storage.set('autoHotUpdate', autoHotUpdate);
        emitPrefChange();
      },
      getUpdateInfo() { return Object.assign({}, updateState); },
      checkForUpdate,
      applyUpdate,
      onUpdateChanged(fn) { updateListeners.push(fn); },
      onPrefChanged(fn) { prefListeners.push(fn); },
      setState(stateName, duration) {
        pet.state = stateName;
        if (duration !== undefined) pet.stateTimer = duration;
        pet.idleTime = 0;
      },
      notifyAffectionChanged(info) {
        affectionListeners.forEach((fn) => {
          try { fn(info); } catch (_) {}
        });
      },
      onAffectionChanged(fn) { affectionListeners.push(fn); },
      getThunderboltMode() { return thunderboltMode; },
      setThunderboltMode,
      toggleThunderboltMode() { setThunderboltMode(!thunderboltMode); },
      fireThunderboltAt,
      onThunderboltChanged(fn) { thunderboltListeners.push(fn); },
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
        activeChar = next;
        storage.set('characterId', activeChar.id);
        panelTitle.textContent = activeChar.shortTitle || `✨ ${activeChar.name}`;
        pet.state = 'salute';
        pet.stateTimer = 1.2;
        pet.squashX = 0.88;
        pet.squashY = 1.14;
        spawnParticles(next.id === 'lilith-succubus' ? 'crimsonHeart' : 'star', 5);
        if (next.id === 'lilith-succubus') spawnParticles('bat', 2);
        if (!quietMode) audio.happy();
        say(activeChar.lines.greeting || `你好，我是 ${activeChar.name}！`, 2800, true);
        return true;
      },
      getAccessories() { return getCharAccessories(); },
      toggleAccessory(accId) {
        const cur = getCharAccessories();
        cur[accId] = !cur[accId];
        accessoriesMap[activeChar.id] = cur;
        storage.set('accessories', accessoriesMap);
        if (!quietMode) audio.pop();
        spawnParticles('star', 3);
      },
      getAccessoryAdjust(charId) { return getCharAccessoryAdjust(charId); },
      setAccessoryAdjust(group, patch) {
        const key = group === 'headgear' ? 'headgear' : 'shades';
        const cur = getCharAccessoryAdjust(activeChar.id);
        cur[key] = Object.assign({}, cur[key], patch);
        accessoryAdjustMap[activeChar.id] = cur;
        storage.set('accessoryAdjust', accessoryAdjustMap);
      },
      resetAccessoryAdjust(group) {
        const key = group === 'headgear' ? 'headgear' : 'shades';
        const cur = getCharAccessoryAdjust(activeChar.id);
        cur[key] = { dx: 0, dy: 0, scale: 1 };
        accessoryAdjustMap[activeChar.id] = cur;
        storage.set('accessoryAdjust', accessoryAdjustMap);
        if (!quietMode) audio.pop();
      },
      getScale() { return userScale; },
      setScale(val) {
        userScale = Math.max(0.5, Math.min(2.0, Number(val) || 1.0));
        storage.set('scale', userScale);
        pet.squashX = 1.12;
        pet.squashY = 0.9;
        if (!quietMode) audio.pop();
        scaleListeners.forEach((fn) => fn(userScale));
      },
      onScaleChanged(fn) { scaleListeners.push(fn); },
      start() {
        if (window.PetApp.license && window.PetApp.license.onChange) {
          window.PetApp.license.onChange((st) => {
            if (!st.isPro && activeChar && activeChar.proOnly) {
              api.setCharacter('cowboy-panda');
            }
          });
        }
        panelTitle.textContent = activeChar.shortTitle || `✨ ${activeChar.name}`;
        window.addEventListener('resize', resizeCanvas);
        resizeCanvas();
        requestAnimationFrame(loop);
        startAutoUpdatePoller();
        setTimeout(() => {
          const seen = Boolean(storage.get('hasSeenOnboarding', false));
          if (!seen) {
            storage.set('hasSeenOnboarding', true);
            say('👋 初次见面！点我聊天、拖我起飞、右键投喂，右上角可换装或导入图片~', 5200, true);
          } else {
            say(activeChar.lines.greeting || '你好搭档！', 3000);
          }
        }, 450);
      }
    };

    return api;
  }

  window.PetApp.createEngine = createEngine;
})();
