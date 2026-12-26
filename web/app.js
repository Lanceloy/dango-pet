(async function bootstrap() {
  const IS_ELECTRON = Boolean(window.desktopPet && window.desktopPet.isElectron);
  if (IS_ELECTRON) {
    document.documentElement.classList.add('electron-mode');
  }

  function showToastBanner(id, message, { isError = true, showReload = false } = {}) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = isError ? 'app-error-banner' : 'app-info-banner';
      document.body.appendChild(el);
    }
    el.textContent = '';

    const msgSpan = document.createElement('span');
    msgSpan.textContent = message;
    el.appendChild(msgSpan);

    if (showReload) {
      const retryBtn = document.createElement('button');
      retryBtn.className = 'px-btn primary';
      retryBtn.style.flex = '0 0 auto';
      retryBtn.textContent = '↻ 重试';
      retryBtn.addEventListener('click', () => {
        if (IS_ELECTRON && window.desktopPet && typeof window.desktopPet.reloadApp === 'function') {
          window.desktopPet.reloadApp();
        } else {
          window.location.reload();
        }
      });
      el.appendChild(retryBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn';
    closeBtn.textContent = '×';
    closeBtn.title = '关闭提示';
    closeBtn.addEventListener('click', () => {
      el.remove();
      if (IS_ELECTRON && window.desktopPet && window.desktopPet.setIgnoreMouse) {
        window.desktopPet.setIgnoreMouse(true);
      }
    });
    el.appendChild(closeBtn);
    return el;
  }

  let engineApi = null;

  // Optional self-use character: present in the source tree / local build,
  // excluded from release packages and deployments (P0-5). Absence (404 in
  // release) is normal and must never block startup; presence registers it
  // before the engine picks the saved character.
  function loadOptionalCharacter() {
    return new Promise((resolve) => {
      const meta = document.querySelector('meta[name="app-version"]');
      const ver = meta && meta.content ? meta.content.trim() : '';
      const script = document.createElement('script');
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      script.src = `characters/lilith/character.js${ver ? `?v=${encodeURIComponent(ver)}` : ''}`;
      script.onload = done;
      script.onerror = done;
      setTimeout(done, 1500);
      document.body.appendChild(script);
    });
  }

  // Module name -> script path, for one automatic cache-bust retry when a
  // hot-update deploy is still propagating (new index.html arrived but a
  // sub-script 404'd / served stale). Classic scripts run in order, so a
  // missing module here means load failure, not a timing race.
  const MODULE_SCRIPTS = {
    storage: 'engine/storage.js',
    license: 'engine/license.js',
    audio: 'engine/audio.js',
    spriteAnchors: 'engine/sprite-anchors.js',
    spriteRenderer: 'engine/sprite-renderer.js',
    characters: 'characters/registry.js',
    tools: 'tools/registry.js',
    actionDirector: 'engine/action-director.js',
    createEngine: 'engine/pet-engine.js'
  };
  const MODULE_GETTERS = {
    storage: () => window.PetApp && window.PetApp.storage,
    license: () => window.PetApp && window.PetApp.license,
    audio: () => window.PetApp && window.PetApp.audio,
    spriteAnchors: () => window.PetApp && window.PetApp.spriteAnchors,
    spriteRenderer: () => window.PetApp && window.PetApp.spriteRenderer,
    characters: () => window.PetApp && window.PetApp.characters,
    tools: () => window.PetApp && window.PetApp.tools,
    actionDirector: () => window.PetApp && window.PetApp.actionDirector,
    createEngine: () => window.PetApp && window.PetApp.createEngine
  };

  function loadScriptBust(src) {
    return new Promise((resolve) => {
      const script = document.createElement('script');
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolve(); } };
      script.src = `${src}?retry=${Date.now()}`;
      script.onload = done;
      script.onerror = done;
      setTimeout(done, 4000);
      document.body.appendChild(script);
    });
  }

  async function ensureModules() {
    let missing = Object.keys(MODULE_GETTERS).filter((name) => !MODULE_GETTERS[name]());
    if (missing.length === 0) return missing;
    // One silent retry after a short propagation delay; only surface the
    // error banner if modules are still missing afterwards.
    await new Promise((r) => setTimeout(r, 800));
    for (const name of missing) {
      if (MODULE_SCRIPTS[name]) await loadScriptBust(MODULE_SCRIPTS[name]);
    }
    missing = Object.keys(MODULE_GETTERS).filter((name) => !MODULE_GETTERS[name]());
    return missing;
  }

  try {
    // P1-12: verify the FULL module set, not a subset — a partially deployed
    // bundle must fail loudly here (with retry) instead of silently
    // degrading or crashing later inside a tool.
    const missingModules = await ensureModules();
    if (missingModules.length > 0) {
      throw new Error(`核心脚本加载不完整（缺失 ${missingModules.join(', ')}），请检查网络或重新加载`);
    }
    const expectedTools = ['pomodoro', 'water', 'todo', 'wardrobe', 'importer'];
    const registeredTools = typeof window.PetApp.tools.getRegisteredIds === 'function'
      ? window.PetApp.tools.getRegisteredIds()
      : [];
    const missingTools = expectedTools.filter((id) => !registeredTools.includes(id));
    if (missingTools.length > 0) {
      throw new Error(`工具脚本加载不完整（缺失 ${missingTools.join(', ')}），请检查网络或重新加载`);
    }
    if (!window.PetApp.characters.get('cowboy-panda', true) ||
        !window.PetApp.characters.get('pixel-cat', true)) {
      throw new Error('内置角色脚本加载不完整，请检查网络或重新加载');
    }

    await loadOptionalCharacter();

    const storage = window.PetApp.storage;

    let storageToastTimer = null;
    if (typeof storage.onError === 'function') {
      storage.onError((msg) => {
        if (engineApi && typeof engineApi.say === 'function') {
          engineApi.say(`⚠️ ${msg}`, 5000, true);
        }
        const el = showToastBanner('storage-error-toast', `⚠️ ${msg}`, { isError: true });
        clearTimeout(storageToastTimer);
        storageToastTimer = setTimeout(() => {
          if (el && el.parentNode) el.remove();
        }, 7000);
      });
    }

    await storage.init();

    if (window.PetApp.license) {
      window.PetApp.license.init(storage);
    }
    if (window.PetApp.characters && window.PetApp.characters.loadSavedCustoms) {
      window.PetApp.characters.loadSavedCustoms(storage);
    }

    const audio = window.PetApp.audio;
    audio.init(storage);

    engineApi = window.PetApp.createEngine({ storage, audio });
    window.PetApp.tools.mountAll(engineApi);

    const pillBtn = document.getElementById('toolbox-pill');
    const panel = document.getElementById('toolbox-panel');
    const btnHelp = document.getElementById('btn-help');
    const helpOverlay = document.getElementById('help-overlay');
    const btnCloseHelp = document.getElementById('btn-close-help');
    const btnMute = document.getElementById('btn-mute');
    const btnClose = document.getElementById('btn-close-panel');
    const dragHandle = document.getElementById('panel-drag-handle');

    const syncMuteIcon = () => {
      const muted = audio.isMuted();
      btnMute.textContent = muted ? '🔇' : '🔊';
      btnMute.setAttribute('aria-label', muted ? '开关音效：当前关' : '开关音效：当前开');
    };
    syncMuteIcon();
    btnMute.addEventListener('click', () => {
      audio.toggleMute(storage);
      syncMuteIcon();
    });

    // Clamp panel neatly inside the screen so it never clips off right/bottom edges
    function clampPanelPosition() {
      if (panel.classList.contains('hidden')) return;
      if (panel.style.left && panel.style.left !== 'auto') {
        const rect = panel.getBoundingClientRect();
        const maxX = Math.max(8, window.innerWidth - rect.width - 12);
        const maxY = Math.max(8, window.innerHeight - rect.height - 12);
        const nx = Math.min(Math.max(8, rect.left), maxX);
        const ny = Math.min(Math.max(8, rect.top), maxY);
        panel.style.left = `${nx}px`;
        panel.style.top = `${ny}px`;
      }
    }

    function resetPanelPosition() {
      panel.style.left = 'auto';
      panel.style.right = '16px';
      panel.style.top = '62px';
    }

    const syncToolboxExpanded = () => {
      pillBtn.setAttribute('aria-expanded', String(!panel.classList.contains('hidden')));
    };

    const toggleToolbox = () => {
      panel.classList.toggle('hidden');
      syncToolboxExpanded();
      if (!panel.classList.contains('hidden')) {
        requestAnimationFrame(clampPanelPosition);
      } else if (helpOverlay) {
        helpOverlay.classList.add('hidden');
      }
    };
    window.PetApp.toggleToolbox = toggleToolbox;

    syncToolboxExpanded();
    pillBtn.addEventListener('click', toggleToolbox);
    btnClose.addEventListener('click', () => {
      panel.classList.add('hidden');
      syncToolboxExpanded();
      if (helpOverlay) helpOverlay.classList.add('hidden');
    });

    if (btnHelp && helpOverlay) {
      btnHelp.addEventListener('click', () => helpOverlay.classList.toggle('hidden'));
    }
    if (btnCloseHelp && helpOverlay) {
      btnCloseHelp.addEventListener('click', () => helpOverlay.classList.add('hidden'));
    }

    let panelDrag = null;
    dragHandle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      const rect = panel.getBoundingClientRect();
      panelDrag = { ox: e.clientX - rect.left, oy: e.clientY - rect.top };
    });
    dragHandle.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      resetPanelPosition();
    });
    window.addEventListener('mousemove', (e) => {
      if (!panelDrag) return;
      const nx = Math.min(Math.max(8, e.clientX - panelDrag.ox), Math.max(8, window.innerWidth - panel.offsetWidth - 12));
      const ny = Math.min(Math.max(8, e.clientY - panelDrag.oy), Math.max(8, window.innerHeight - panel.offsetHeight - 12));
      panel.style.left = `${nx}px`;
      panel.style.top = `${ny}px`;
      panel.style.right = 'auto';
    });
    window.addEventListener('mouseup', () => { panelDrag = null; });
    window.addEventListener('resize', clampPanelPosition);

    if (IS_ELECTRON) {
      window.desktopPet.onToggleToolbox(toggleToolbox);
      window.desktopPet.onResetPet(() => engineApi.resetPetPosition());
      window.desktopPet.onSetScale((s) => engineApi.setScale(s));
    }

    engineApi.start();
  } catch (err) {
    console.error('[Bootstrap] Startup failed:', err);
    const detail = (err && err.message) ? err.message : '未知初始化错误';
    showToastBanner('startup-error-banner', `❌ 桌宠启动失败：${detail}`, { isError: true, showReload: true });
    if (IS_ELECTRON && window.desktopPet && window.desktopPet.setIgnoreMouse) {
      // Allow clicking the error banner's retry/close buttons; close restores click-through
      window.desktopPet.setIgnoreMouse(false);
    }
  }
})();
