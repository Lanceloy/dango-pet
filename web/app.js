(async function bootstrap() {
  const health = window.PetApp && window.PetApp.healthLog;
  if (health) { health.startup.mark('navigation', 0); health.startup.mark('bootstrap', performance.now()); }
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
      if (engineApi && typeof engineApi.setIgnoreMouse === 'function') {
        engineApi.setIgnoreMouse(true);
      } else if (IS_ELECTRON && window.desktopPet && window.desktopPet.setIgnoreMouse) {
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
    healthLog: 'engine/health-log.js',
    i18n: 'engine/i18n.js',
    a11yAnnouncer: 'engine/a11y-announcer.js',
    i18nEnDict: 'data/i18n-en.js',
    i18nDeDict: 'data/i18n-de.js',
    storage: 'engine/storage.js',
    commerce: 'engine/commerce.js',
    iconSet: 'engine/icon-set.js',
    storybookFinish: 'engine/storybook-finish.js',
    license: 'engine/license.js',
    audio: 'engine/audio.js',
    perfBudget: 'engine/perf-budget.js',
    displayLayout: 'engine/display-layout.js',
    firstRun: 'engine/first-run.js',
    saveVault: 'engine/save-vault.js',
    spriteMaps: 'engine/sprite-maps.js',
    spriteAnchors: 'engine/sprite-anchors.js',
    pseudoRig: 'engine/pseudo-rig.js',
    spriteRenderer: 'engine/sprite-renderer.js',
    characters: 'characters/registry.js',
    tools: 'tools/registry.js',
    inputEvents: 'engine/input-events.js',
    secondaryMotion: 'engine/secondary-motion.js',
    spatialPlay: 'engine/spatial-play.js',
    expression: 'engine/expression.js',
    actionDirector: 'engine/action-director.js',
    conditionDsl: 'engine/condition-dsl.js',
    behaviorValidator: 'engine/behavior-validator.js',
    behaviorEngine: 'engine/behavior-engine.js',
    dialoguePools: 'data/dialogue-pools.js',
    behaviorsBase: 'data/behaviors-base.js',
    townCatalog: 'engine/town-catalog.js',
    townJournal: 'engine/town-journal.js',
    townEngine: 'engine/town-engine.js',
    statusStateMachine: 'engine/status-state-machine.js',
    duoScripts: 'data/duo-scripts.js',
    duoDialogue: 'data/duo-dialogue.js',
    duoEngine: 'engine/duo-engine.js',
    seasonEnv: 'engine/season-env.js',
    seasonDialogue: 'data/season-dialogue.js',
    dialogueExpansion: 'data/dialogue-expansion.js',
    dialogueEn: 'data/dialogue-en.js',
    dialogueDe: 'data/dialogue-de.js',
    contentEn: 'data/content-en.js',
    contentDe: 'data/content-de.js',
    mischiefDialogue: 'data/mischief-dialogue.js',
    mischiefEngine: 'engine/mischief-engine.js',
    petPack: 'engine/pet-pack.js',
    shareCard: 'engine/share-card.js',
    gifEncoder: 'engine/gif-encoder.js',
    petHelpers: 'engine/pet-helpers.js',
    fxSprites: 'engine/fx-sprites.js',
    defaultPrefs: 'engine/default-prefs.js',
    menuBubble: 'engine/menu-bubble.js',
    hotUpdate: 'engine/hot-update.js',
    packHost: 'engine/pack-host.js',
    guideUi: 'tools/guide-ui.js',
    settingsCare: 'tools/settings-care.js',
    // R22: the retry registry now covers EVERY script index.html loads.
    // Tool tabs / builtin characters used to be verified loudly but never
    // cache-bust retried, so a hot-update propagation 404 on e.g.
    // tools/town.js hard-failed instead of self-healing like engine modules.
    cursorFollow: 'engine/cursor-follow.js',
    charCowboyPanda: 'characters/cowboy-panda.js',
    charPixelCat: 'characters/pixel-cat/character.js',
    toolPomodoro: 'tools/pomodoro.js',
    toolWater: 'tools/water.js',
    toolTodo: 'tools/todo.js',
    toolWardrobe: 'tools/wardrobe.js',
    toolTown: 'tools/town.js',
    toolStatusHook: 'tools/status-hook.js',
    toolDuoStation: 'tools/duo-station.js',
    toolMischief: 'tools/mischief.js',
    toolPostOffice: 'tools/post-office.js',
    toolImporter: 'tools/importer.js',
    createEngine: 'engine/pet-engine.js'
  };
  function toolRegistered(id) {
    const tools = window.PetApp && window.PetApp.tools;
    return Boolean(tools && typeof tools.getRegisteredIds === 'function' &&
      tools.getRegisteredIds().includes(id));
  }
  const MODULE_GETTERS = {
    healthLog: () => window.PetApp && window.PetApp.healthLog,
    i18n: () => window.PetApp && window.PetApp.i18n,
    a11yAnnouncer: () => window.PetApp && window.PetApp.a11yAnnouncer,
    i18nEnDict: () => window.PetApp && window.PetApp.i18nEnDict,
    i18nDeDict: () => window.PetApp && window.PetApp.i18nDeDict,
    storage: () => window.PetApp && window.PetApp.storage,
    commerce: () => window.PetApp && window.PetApp.commerce,
    iconSet: () => window.PetApp && window.PetApp.iconSet,
    storybookFinish: () => window.PetApp && window.PetApp.storybookFinish,
    license: () => window.PetApp && window.PetApp.license,
    audio: () => window.PetApp && window.PetApp.audio,
    perfBudget: () => window.PetApp && window.PetApp.perfBudget,
    displayLayout: () => window.PetApp && window.PetApp.displayLayout,
    firstRun: () => window.PetApp && window.PetApp.firstRun,
    saveVault: () => window.PetApp && window.PetApp.saveVault,
    spriteMaps: () => window.PetApp && window.PetApp.spriteMaps,
    spriteAnchors: () => window.PetApp && window.PetApp.spriteAnchors,
    pseudoRig: () => window.PetApp && window.PetApp.pseudoRig,
    spriteRenderer: () => window.PetApp && window.PetApp.spriteRenderer,
    characters: () => window.PetApp && window.PetApp.characters,
    tools: () => window.PetApp && window.PetApp.tools,
    secondaryMotion: () => window.PetApp && window.PetApp.secondaryMotion,
    spatialPlay: () => window.PetApp && window.PetApp.spatialPlay,
    expression: () => window.PetApp && window.PetApp.expression,
    actionDirector: () => window.PetApp && window.PetApp.actionDirector,
    conditionDsl: () => window.PetApp && window.PetApp.conditionDsl,
    behaviorValidator: () => window.PetApp && window.PetApp.behaviorValidator,
    behaviorEngine: () => window.PetApp && window.PetApp.behaviorEngine,
    dialoguePools: () => window.PetApp && window.PetApp.dialoguePools,
    behaviorsBase: () => window.PetApp && window.PetApp.behaviorsBase,
    townCatalog: () => window.PetApp && window.PetApp.townCatalog,
    townJournal: () => window.PetApp && window.PetApp.townJournal,
    townEngine: () => window.PetApp && window.PetApp.townEngine,
    statusStateMachine: () => window.PetApp && window.PetApp.statusStateMachine,
    duoScripts: () => window.PetApp && window.PetApp.duoScripts,
    duoDialogue: () => window.PetApp && window.PetApp.duoDialogue,
    duoEngine: () => window.PetApp && window.PetApp.duoEngine,
    seasonEnv: () => window.PetApp && window.PetApp.seasonEnv,
    seasonDialogue: () => window.PetApp && window.PetApp.seasonDialogue,
    dialogueExpansion: () => window.PetApp && window.PetApp.dialogueExpansion,
    dialogueEn: () => window.PetApp && window.PetApp.dialogueEn,
    dialogueDe: () => window.PetApp && window.PetApp.dialogueDe,
    contentEn: () => window.PetApp && window.PetApp.contentEn,
    contentDe: () => window.PetApp && window.PetApp.contentDe,
    mischiefDialogue: () => window.PetApp && window.PetApp.mischiefDialogue,
    mischiefEngine: () => window.PetApp && window.PetApp.mischiefEngine,
    petPack: () => window.PetApp && window.PetApp.petPack,
    shareCard: () => window.PetApp && window.PetApp.shareCard,
    gifEncoder: () => window.PetApp && window.PetApp.gifEncoder,
    petHelpers: () => window.PetApp && window.PetApp.petHelpers,
    fxSprites: () => window.PetApp && window.PetApp.fxSprites,
    menuBubble: () => window.PetApp && window.PetApp.menuBubble,
    hotUpdate: () => window.PetApp && window.PetApp.hotUpdate,
    guideUi: () => window.PetApp && window.PetApp.guideUi,
    settingsCare: () => window.PetApp && window.PetApp.settingsCare,
    cursorFollow: () => window.PetApp && window.PetApp.cursorFollow,
    charCowboyPanda: () => window.PetApp && window.PetApp.characters &&
      window.PetApp.characters.get('cowboy-panda', true),
    charPixelCat: () => window.PetApp && window.PetApp.characters &&
      window.PetApp.characters.get('pixel-cat', true),
    toolPomodoro: () => toolRegistered('pomodoro'),
    toolWater: () => toolRegistered('water'),
    toolTodo: () => toolRegistered('todo'),
    toolWardrobe: () => toolRegistered('wardrobe'),
    toolTown: () => toolRegistered('town'),
    toolStatusHook: () => toolRegistered('status-hook'),
    toolDuoStation: () => toolRegistered('duo-station'),
    toolMischief: () => toolRegistered('mischief'),
    toolPostOffice: () => toolRegistered('post-office'),
    toolImporter: () => toolRegistered('importer'),
    createEngine: () => window.PetApp && window.PetApp.createEngine
  };

  function loadScriptBust(src) {
    return new Promise((resolve) => {
      const script = document.createElement('script');
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolve(); } };
      script.async = false; // parallel fetch, in-order execution (R25)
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
    // R25: retry in parallel (async=false keeps execution order); the old
    // serial loop could stack a 4s timeout per missing module.
    await Promise.all(missing
      .filter((name) => MODULE_SCRIPTS[name])
      .map((name) => loadScriptBust(MODULE_SCRIPTS[name])));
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
    const expectedTools = ['pomodoro', 'water', 'todo', 'wardrobe', 'town', 'status-hook', 'duo-station', 'mischief', 'post-office', 'importer'];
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

    // R25: optional-character probe runs in parallel with storage init
    // below; a slow 404 on the remote bundle used to block first paint
    // for up to the 1.5s probe timeout before storage even started.
    const optionalCharacterReady = loadOptionalCharacter();

    const storage = window.PetApp.storage;

    let storageToastTimer = null;
    if (typeof storage.onError === 'function') {
      storage.onError((msg) => {
        if (engineApi && typeof engineApi.say === 'function') {
          engineApi.say(`${msg}`, 5000, true);
        }
        const el = showToastBanner('storage-error-toast', `${msg}`, { isError: true });
        clearTimeout(storageToastTimer);
        storageToastTimer = setTimeout(() => {
          if (el && el.parentNode) el.remove();
        }, 7000);
      });
    }

    await storage.init();
    await optionalCharacterReady;
    if (health) health.startup.mark('storage', performance.now());

    if (window.PetApp.license) {
      window.PetApp.license.init(storage);
    }
    if (window.PetApp.characters && window.PetApp.characters.loadSavedCustoms) {
      window.PetApp.characters.loadSavedCustoms(storage);
    }

    const audio = window.PetApp.audio;
    audio.init(storage);

    engineApi = window.PetApp.createEngine({ storage, audio });
    if (health) health.startup.mark('engine', performance.now());
    window.PetApp.tools.mountAll(engineApi);
    // R25: pet-engine stops its loop after repeated frame failures and
    // raises this instead of freezing silently; offer one explicit reload.
    window.addEventListener('dango-loop-fatal', () => {
      if (health) health.log.record('error', 'loop', 'frame loop stopped after repeated failures');
      showToastBanner('loop-fatal-banner',
        '团子刚才卡住了（已记录诊断信息），点重试即可恢复，存档不受影响。',
        { isError: true, showReload: true });
      if (engineApi && typeof engineApi.setIgnoreMouse === 'function') {
        engineApi.setIgnoreMouse(false);
      } else if (IS_ELECTRON && window.desktopPet && window.desktopPet.setIgnoreMouse) {
        window.desktopPet.setIgnoreMouse(false);
      }
    });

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
      btnMute.innerHTML = window.PetApp.iconSet ? window.PetApp.iconSet.iconSvg(muted ? 'volumeOff' : 'volume', 16) : '';
      btnMute.setAttribute('aria-label', muted ? '开关音效：当前关' : '开关音效：当前开');
    };
    syncMuteIcon();
    btnMute.addEventListener('click', () => {
      audio.toggleMute(storage);
      syncMuteIcon();
      if (!audio.isMuted() && typeof audio.star === 'function') audio.star();
    });

    // R24: a user-dragged panel keeps its relative spot across display
    // switches (proportional remap, then clamp); the default right-
    // anchored position needs nothing — CSS right:16px already holds.
    const displayLayout = window.PetApp.displayLayout;
    let panelViewport = { width: window.innerWidth, height: window.innerHeight };
    function clampPanelPosition() {
      // Hidden during a switch: keep the old viewport so opening the
      // panel still remaps from where the user left it.
      if (panel.classList.contains('hidden')) return;
      const nextViewport = { width: window.innerWidth, height: window.innerHeight };
      const prevViewport = panelViewport;
      panelViewport = nextViewport;
      if (panel.style.left && panel.style.left !== 'auto') {
        const rect = panel.getBoundingClientRect();
        const pos = displayLayout.remapPanel(
          { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
          prevViewport, nextViewport, 8);
        panel.style.left = `${pos.x}px`;
        panel.style.top = `${pos.y}px`;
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

    // R60: optional deep-link tab — menu/tray 设置 entry opens on
    // the wardrobe/settings first screen; plain toggles (pill,
    // Alt+T) keep the last tab.
    const toggleToolbox = (tabId) => {
      panel.classList.toggle('hidden');
      syncToolboxExpanded();
      syncMuteIcon(); // wardrobe/volume-key may have changed SFX state
      if (!panel.classList.contains('hidden')) {
        if (typeof tabId === 'string' && window.PetApp.tools &&
            typeof window.PetApp.tools.activateTab === 'function') {
          window.PetApp.tools.activateTab(tabId);
        }
        requestAnimationFrame(clampPanelPosition);
      } else if (helpOverlay) {
        helpOverlay.classList.add('hidden');
      }
    };
    window.PetApp.toggleToolbox = toggleToolbox;

    syncToolboxExpanded();
    // R49: pill hidden by default (pet-only screen); opt-in pref.
    if (storage && storage.get('showToolboxPill', false)) pillBtn.classList.remove('pill-hidden');
    pillBtn.addEventListener('click', toggleToolbox);
    btnClose.addEventListener('click', () => {
      panel.classList.add('hidden');
      syncToolboxExpanded();
      if (helpOverlay) helpOverlay.classList.add('hidden');
    });

    // R15: guide-ui owns the help center (search/sections/replay) and
    // the ceremony card; static list in index.html is only a fallback.
    const guideUi = window.PetApp.guideUi || null;
    if (guideUi && typeof guideUi.mount === 'function') {
      guideUi.mount(engineApi, {
        openToolbox: () => {
          if (panel.classList.contains('hidden')) toggleToolbox();
        },
        closeToolbox: () => {
          panel.classList.add('hidden');
          syncToolboxExpanded();
          if (helpOverlay) helpOverlay.classList.add('hidden');
        }
      });
    } else {
      if (btnHelp && helpOverlay) {
        btnHelp.addEventListener('click', () => helpOverlay.classList.toggle('hidden'));
      }
      if (btnCloseHelp && helpOverlay) {
        btnCloseHelp.addEventListener('click', () => helpOverlay.classList.add('hidden'));
      }
    }

    // R12 audit P2 (a11y): Escape closed the context menu and thunderbolt
    // mode but not the toolbox/help overlay — keyboard users had to Tab to
    // the close button. Help first, then panel; context menu keeps its own
    // Escape handling (guarded here so one press never closes two layers).
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const ctxMenu = document.getElementById('context-menu');
      if (ctxMenu && !ctxMenu.classList.contains('hidden')) return;
      if (guideUi && typeof guideUi.isCeremonyOpen === 'function' && guideUi.isCeremonyOpen()) {
        guideUi.skipCeremony();
        return;
      }
      if (helpOverlay && !helpOverlay.classList.contains('hidden')) {
        helpOverlay.classList.add('hidden');
        if (btnHelp) btnHelp.focus();
        return;
      }
      if (!panel.classList.contains('hidden')) {
        panel.classList.add('hidden');
        syncToolboxExpanded();
        pillBtn.focus();
      }
    });

    let panelDrag = null;
    dragHandle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      // R24: dragging re-anchors the panel to the current viewport, so a
      // later switch remaps from here even if the open-clamp raced it.
      panelViewport = { width: window.innerWidth, height: window.innerHeight };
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

    // R44: sync global shortcuts at boot (core three by default) —
    // they must work before the wardrobe tab is ever opened.
    if (window.PetApp.settingsCare &&
        typeof window.PetApp.settingsCare.install === 'function') {
      window.PetApp.settingsCare.install(engineApi);
    }

    if (IS_ELECTRON) {
      // Tray 打开工具箱 / 换装 is the same deep link as right-click 设置…
      window.desktopPet.onToggleToolbox(() => toggleToolbox('wardrobe'));
      window.desktopPet.onResetPet(() => engineApi.resetPetPosition());
      window.desktopPet.onSetScale((s) => engineApi.setScale(s));
    }


    // R26 i18n + screen-reader announcements host. Locale persists in
    // ui.locale.v1 (default zh); the DOM translator covers chrome
    // roots only, dialogue swaps to the English subset pool, and the
    // announcer (opt-in, a11y.announce.v1) polls existing snapshots.
    const i18nApi = window.PetApp.i18n;
    const dictTranslator = i18nApi.createDomTranslator(document, {
      en: { dict: window.PetApp.i18nEnDict || {}, patterns: window.PetApp.i18nEnPatterns || [] },
      de: { dict: window.PetApp.i18nDeDict || {}, patterns: window.PetApp.i18nDePatterns || [] }
    });
    const announcerApi = window.PetApp.a11yAnnouncer;
    const announcer = announcerApi.createAnnouncer({
      enabled: storage.get(announcerApi.STORAGE_KEY, false) === true,
      locale: 'zh'
    });
    const liveEl = document.getElementById('pet-status-live');
    const alertEl = document.getElementById('pet-status-alert');
    const btnLang = document.getElementById('btn-lang');
    function mergedZhPacks() {
      const base = window.PetApp.dialoguePools && window.PetApp.dialoguePools.packs;
      if (!base) return null;
      const extras = [window.PetApp.seasonDialogue, window.PetApp.dialogueExpansion]
        .map((d) => (d && d.packs) || null).filter(Boolean);
      const out = {};
      Object.keys(base).forEach((voice) => {
        const scenes = {};
        const add = (src) => Object.keys(src || {}).forEach((scene) => {
          if (Array.isArray(src[scene])) scenes[scene] = (scenes[scene] || []).concat(src[scene]);
        });
        add(base[voice].scenes);
        extras.forEach((extra) => add(extra[voice] && extra[voice].scenes));
        out[voice] = Object.assign({}, base[voice], { scenes });
      });
      return out;
    }
    // R27/R29: English/German dialogue = core subset + seasonal scenes.
    function mergedLatinPacks(locale) {
      const core = locale === 'de' ? window.PetApp.dialogueDe : window.PetApp.dialogueEn;
      const content = locale === 'de' ? window.PetApp.contentDe : window.PetApp.contentEn;
      const base = core && core.packs;
      if (!base) return null;
      const season = content && content.seasonPacks;
      if (!season) return base;
      const out = {};
      Object.keys(base).forEach((voice) => {
        const scenes = {};
        const add = (src) => Object.keys(src || {}).forEach((scene) => {
          if (Array.isArray(src[scene])) scenes[scene] = (scenes[scene] || []).concat(src[scene]);
        });
        add(base[voice].scenes);
        add(season[voice] && season[voice].scenes);
        out[voice] = Object.assign({}, base[voice], { scenes });
      });
      return out;
    }
    function applyUiLocale(next, persist) {
      const locale = i18nApi.setCurrentLocale(next);
      if (persist) storage.set(i18nApi.STORAGE_KEY, locale);
      dictTranslator.setLocale(locale);
      announcer.setLocale(locale);
      if (btnLang) {
        // Button shows the NEXT locale in the zh -> en -> de cycle.
        btnLang.textContent = locale === 'zh' ? 'EN' : (locale === 'en' ? 'DE' : '中');
        btnLang.setAttribute('aria-label', locale === 'en'
          ? 'Switch interface language to German'
          : (locale === 'de' ? '界面语言切换为中文'
            : '切换界面语言 Switch interface language'));
      }
      if (engineApi && typeof engineApi.setDialoguePacks === 'function') {
        // R29: German swaps in its 190-line core pool plus the German
        // seasonal/holiday scenes from content-de.js.
        const packs = locale === 'zh' ? mergedZhPacks() : mergedLatinPacks(locale);
        if (packs) engineApi.setDialoguePacks(packs);
      }
      // R27/R29 content layer: English and German swap duo/mischief/
      // feeding lines wholesale; zh restores the Chinese pools (nulls).
      if (engineApi && typeof engineApi.setContentLines === 'function') {
        const content = locale === 'en' ? window.PetApp.contentEn
          : (locale === 'de' ? window.PetApp.contentDe : null);
        engineApi.setContentLines(
          content ? content.duoLines : null,
          content ? content.mischiefLines : null,
          content ? content.foodLines : null);
      }
      syncCanvasLabel();
      // R29: let mounted tools refresh locale-built controls in place
      // (post-office preset dropdowns) instead of waiting for a remount.
      try {
        window.dispatchEvent(new CustomEvent('dango-locale-changed', {
          detail: { locale }
        }));
      } catch (_) { /* older shells without CustomEvent: onShow refresh */ }
      return locale;
    }
    function petSnapshotForA11y() {
      const town = engineApi && engineApi.getTownSnapshot ? engineApi.getTownSnapshot() : null;
      const status = engineApi && engineApi.getStatusSnapshot ? engineApi.getStatusSnapshot() : null;
      const spatial = engineApi && engineApi.getSpatialState ? engineApi.getSpatialState() : null;
      const rank = { waiting: 0, error: 1, thinking: 2, done: 3 };
      const primary = status && Array.isArray(status.agents)
        ? status.agents.filter((a) => a && rank[a.status] !== undefined)
            .sort((a, b) => rank[a.status] - rank[b.status])[0] || null
        : null;
      return {
        mood: town && town.state ? town.state.mood : 60,
        energy: town && town.state ? town.state.energy : 60,
        bondLevel: town ? town.bondLevel : 0,
        resting: Boolean(town && town.state && town.state.resting),
        quiet: Boolean(engineApi && engineApi.getQuietMode && engineApi.getQuietMode()),
        spatialKind: spatial && spatial.active ? spatial.kind : '',
        agentStatus: primary ? primary.status : 'idle',
        agentLabel: primary ? (primary.title || primary.agentId || '') : ''
      };
    }
    function syncCanvasLabel() {
      const canvas = document.getElementById('stage');
      if (!canvas) return;
      const name = storage.get('petDisplayName', '') || '';
      canvas.setAttribute('aria-label', announcerApi.canvasLabel(
        i18nApi.getCurrentLocale(), name, petSnapshotForA11y()));
    }
    function speakAnnouncements(list) {
      (list || []).forEach((item) => {
        const el = item.priority === 'assertive' ? alertEl : liveEl;
        if (!el) return;
        el.textContent = '';
        // Re-set in a tick so identical consecutive text re-announces.
        setTimeout(() => { el.textContent = item.text; }, 30);
      });
    }
    window.PetApp.getUiLocale = () => i18nApi.getCurrentLocale();
    window.PetApp.setUiLocale = (next) => applyUiLocale(next, true);
    window.PetApp.getAnnounceEnabled = () => announcer.isEnabled();
    window.PetApp.setAnnounceEnabled = (flag) => {
      storage.set(announcerApi.STORAGE_KEY, Boolean(flag));
      speakAnnouncements(announcer.setEnabled(Boolean(flag), Date.now()));
      return announcer.isEnabled();
    };
    if (btnLang) {
      btnLang.addEventListener('click', () => {
        applyUiLocale(i18nApi.nextLocale(i18nApi.getCurrentLocale()), true);
      });
    }
    dictTranslator.start();
    applyUiLocale(storage.get(i18nApi.STORAGE_KEY, 'zh'), false);
    setInterval(() => {
      if (announcer.isEnabled()) {
        speakAnnouncements(announcer.observe(petSnapshotForA11y(), Date.now()));
      }
      syncCanvasLabel();
    }, 5000);

    engineApi.start();
    if (health) {
      health.startup.mark('started', performance.now());
      health.log.record('info', 'startup',
        'started in ' + health.startup.summary().totalMs + 'ms');
    }
  } catch (err) {
    if (health) {
      health.log.record('error', 'bootstrap', err && err.message, err);
      health.forwardToShell('error', 'bootstrap', err && err.message);
    }
    console.error('[Bootstrap] Startup failed:', err);
    // R48: in the Electron shell, a bootstrap failure on the remote
    // bundle (partial deploy) falls back to the bundled local UI via
    // the shell instead of stranding the user on an error banner.
    // Old shells lack the channel; local mode shows the banner as-is.
    if (IS_ELECTRON && window.desktopPet &&
        typeof window.desktopPet.loadLocalFallback === 'function' &&
        /^https?:$/i.test(window.location.protocol)) {
      window.desktopPet.loadLocalFallback();
      return;
    }
    const detail = (err && err.message) ? err.message : '未知初始化错误';
    showToastBanner('startup-error-banner', `桌宠启动失败：${detail}`, { isError: true, showReload: true });
    if (IS_ELECTRON && window.desktopPet && window.desktopPet.setIgnoreMouse) {
      // Allow clicking the error banner's retry/close buttons; close restores click-through
      window.desktopPet.setIgnoreMouse(false);
    }
  }
})();
