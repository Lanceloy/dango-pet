window.PetApp = window.PetApp || {};

(function () {
  const IS_ELECTRON = Boolean(window.desktopPet && window.desktopPet.isElectron);

  function createEngine({ storage, audio }) {
    // R10: pure helpers + performance budget live in pet-helpers.js /
    // perf-budget.js (loaded before this script; app.js ensureModules
    // retries a missing module). Aliases keep every call site unchanged.
    const petHelpers = window.PetApp.petHelpers;
    const perfBudget = window.PetApp.perfBudget;
    const displayLayout = window.PetApp.displayLayout; // R24 multi-monitor/DPI geometry
    const ground25 = window.PetApp.ground25; // 2.5D floor plane (depth/scale/shadow law)
    const SQUASH_MIN = petHelpers.SQUASH_MIN;
    const SQUASH_MAX = petHelpers.SQUASH_MAX;
    const compareShellVersions = petHelpers.compareShellVersions;
    const isNewerVersion = petHelpers.isNewerVersion;
    const clampSquash = petHelpers.clampSquash;
    const getLocalDateKey = petHelpers.getLocalDateKey;
    const parseLocalDateDayNum = petHelpers.parseLocalDateDayNum;
    const parseSafeNonNegInt = petHelpers.parseSafeNonNegInt;
    const parsePendingGap = petHelpers.parsePendingGap;
    const getTimeOfDayBucket = petHelpers.getTimeOfDayBucket;
    const pickRotatingLine = petHelpers.pickRotatingLine;
    const stage = document.getElementById('stage');
    const ctx = stage.getContext('2d');
    // R10: pixel FX painters live in fx-sprites.js (ctx injected).
    const fxSprites = window.PetApp.fxSprites.createFxSprites(ctx);
    const drawPixelApple = fxSprites.drawPixelApple;
    const drawPixelBamboo = fxSprites.drawPixelBamboo;
    const drawPixelHeart = fxSprites.drawPixelHeart;
    const drawPixelStar = fxSprites.drawPixelStar;
    const bubbleEl = document.getElementById('speech-bubble');
    const ctxMenu = document.getElementById('context-menu');
    const pillBtn = document.getElementById('toolbox-pill');
    const panel = document.getElementById('toolbox-panel');
    const panelTitle = document.getElementById('panel-title');

    // R18: context-menu + speech-bubble DOM live in menu-bubble.js
    // (verbatim move). Live getters keep every host read current;
    // aliases keep all call sites below unchanged.
    const menuBubble = window.PetApp.menuBubble.createMenuBubble({
      document, window, bubbleEl, ctxMenu, pillBtn, panel,
      isElectron: IS_ELECTRON,
      get W() { return W; },
      get H() { return H; },
      get pet() { return pet; },
      get api() { return api; },
      get activeChar() { return activeChar; },
      get quietMode() { return quietMode; },
      get followCursorEnabled() { return followCursorEnabled; },
      get getSpriteSize() { return getSpriteSize; },
      get getActiveLines() { return getActiveLines; },
      get spawnFood() { return spawnFood; },
      get triggerAction() { return triggerAction; },
      get startSpatial() { return startSpatial; },
      get startNap() { return startNap; },
      get wakeFromNap() { return wakeFromNap; },
      get completeOnboardingStep() { return completeOnboardingStep; },
      get resetPetPosition() { return resetPetPosition; },
      get toggleYarnBall() { return toggleYarnBall; },
      get yarnActive() { return Boolean(yarnBall); }
    });
    const say = menuBubble.say;
    const updateBubblePosition = menuBubble.updateBubblePosition;
    const hideCtxMenu = menuBubble.hideCtxMenu;
    const activateCtxMenuItem = menuBubble.activateCtxMenuItem;
    const showContextMenu = menuBubble.showContextMenu;
    const handleCtxMenuKeydown = menuBubble.handleCtxMenuKeydown;
    const clearBubbleTimer = menuBubble.clearBubbleTimer;
    const resetBubblePositionCache = menuBubble.resetBubblePositionCache;

    let W = window.innerWidth;
    let H = window.innerHeight;
    // 2.5D: petDepth (0 far .. 1 near) is the floor-position truth;
    // ground Y / scale / shadow / hit zone derive via ground25.
    // R68: restore last floor depth so a restart does not teleport the
    // pet back to the near edge; legacy saves without it use homeDepth.
    let petDepth = ground25
      ? ground25.clampDepth(storage.get('petDepth', ground25.CONFIG.homeDepth))
      : 0.82;
    let petDepthPersistAt = 0;
    let petDepthPersisted = petDepth;
    let petDepthDir = 0, petVDepth = 0; // depth velocity while airborne
    let dpr = displayLayout.effectiveDpr(window.devicePixelRatio, W, H);
    let focusMode = false;
    let userScale = Math.max(0.5, Math.min(2.0, Number(storage.get('scale', 1.0)) || 1.0));
    // R60 default tier table (engine/default-prefs.js): the default
    // is the finished product — hook reactions + volume reaction ON,
    // sound/follow/quiet one-click OFF.
    // Stored values always win; only absent keys take tier defaults
    // (old saves keep their settings). Inline fallback mirrors the
    // table for shells whose index predates the module.
    const bootPrefs = (window.PetApp && window.PetApp.defaultPrefs)
      ? window.PetApp.defaultPrefs.resolvePrefs((k, d) => storage.get(k, d))
      : {
        showShadow: storage.get('showShadow', true) !== false,
        quietMode: Boolean(storage.get('quietMode', false)),
        autoHotUpdate: storage.get('autoHotUpdate', true) !== false,
        hourlyChimeEnabled: Boolean(storage.get('hourlyChimeEnabled', false)),
        volumeReactEnabled: storage.get('volumeReactEnabled', true) !== false,
        globalInputEnabled: storage.get('globalInputEnabled', true) !== false,
        followCursorEnabled: Boolean(storage.get('followCursorEnabled', false)),
        pointerPartnerEnabled: Boolean(storage.get('pointerPartnerEnabled', false)),
        partnerClickEnabled: storage.get('partnerClickEnabled', true) !== false,
        partnerWheelEnabled: storage.get('partnerWheelEnabled', true) !== false,
        partnerDragEnabled: storage.get('partnerDragEnabled', true) !== false,
        partnerIdleEnabled: storage.get('partnerIdleEnabled', true) !== false,
        dayNightEnabled: storage.get('dayNightEnabled', true) !== false
      };
    let showShadow = bootPrefs.showShadow;
    let quietMode = bootPrefs.quietMode;
    let autoHotUpdate = bootPrefs.autoHotUpdate;
    let hourlyChimeEnabled = bootPrefs.hourlyChimeEnabled;
    // R60: volume reaction ON by default via the observe-only hook
    // (never swallows system volume); sound itself stays default OFF.
    let volumeReactEnabled = bootPrefs.volumeReactEnabled;
    // R50 global input hook: ON by default (Lance 2026-12-28). Only an
    // explicit stored false turns it off. Counts rhythm, never key identity
    // (volume keys excepted, kind only — see global-input-hook.js).
    let globalInputEnabled = bootPrefs.globalInputEnabled;
    let globalInputError = '';
    let globalInputAvailable = null; // null = shell not yet reported
    let globalInputRunning = null; // R83 live native-hook state
    let globalInputSuspended = null; // 'quiet'|'hidden'|'power'|'renderer'|null
    let followCursorEnabled = bootPrefs.followCursorEnabled;
    // R71 pointer-partner mode (opt-in, default OFF) + per-channel
    // switches (default ON inside partner mode). action-system owns
    // the gate; pointer-partner owns marker/station geometry.
    let pointerPartnerEnabled = Boolean(bootPrefs.pointerPartnerEnabled);
    const partnerChannels = {
      click: bootPrefs.partnerClickEnabled !== false,
      wheel: bootPrefs.partnerWheelEnabled !== false,
      drag: bootPrefs.partnerDragEnabled !== false,
      idle: bootPrefs.partnerIdleEnabled !== false
    };
    const pointerPartner = (window.PetApp && window.PetApp.pointerPartner)
      ? window.PetApp.pointerPartner.createPartner() : null;
    function partnerPrefs() {
      return { partner: pointerPartnerEnabled, channels: partnerChannels };
    }
    function partnerGate(reactionId) {
      const sys = window.PetApp && window.PetApp.actionSystem;
      if (!sys) return true;
      return sys.gate(reactionId, partnerPrefs(), inputSceneCtx()).allowed;
    }
    // R82 single follow predicate: wander/spatial suppression, poll
    // rate and station keeping all broke the same way (checking the
    // plain-follow flag, forgetting partner mode).
    function isFollowing() { return followCursorEnabled || pointerPartnerEnabled; }
    // R82 drag performance gate: the drag itself is never gated, the
    // show (hang offset, drop ring, lift pop/speech, landing bounce)
    // is — partner drag channel + quiet, evaluated live so toggling
    // mid-carry/mid-air takes effect at once / at landing.
    function partnerDragShow() {
      return !quietMode && (!pointerPartnerEnabled || partnerChannels.drag);
    }
    let airborneFromDrag = false; // R82: bounce gate scope (drag landings only)
    // R82 lifted hang offset px: partner+drag-on hangs the body
    // beside the cursor (edge clears the drop line); any other
    // state eases back to the exact companion carry. dt<=0 (mouse
    // event path) reads the current eased value without advancing.
    function partnerHangOffset(dt) {
      if (!pointerPartner) return 0;
      const on = pointerPartnerEnabled && partnerDragShow();
      return pointerPartner.dragOffset(dt, on, pointerX, W, 55,
        getSpriteSize() * 0.42, prefersReducedMotion);
    }
    // R2 storybook town day/night color temperature (default on, can disable;
    // night = lantern-lit indigo surfaces, day = cream parchment).
    let dayNightEnabled = bootPrefs.dayNightEnabled;
    let dayNightTimer = null;
    function applyDayNightTheme() {
      let theme = 'day';
      if (dayNightEnabled) {
        const hour = new Date().getHours();
        theme = (hour >= 19 || hour < 7) ? 'night' : 'day';
      }
      if (document.documentElement.dataset.theme !== theme) {
        document.documentElement.dataset.theme = theme;
      }
      return theme;
    }
    applyDayNightTheme();
    const glowSpriteCache = new Map(); // R48: cached glow sprites
    function getGlowSprite(key, stops) {
      let sprite = glowSpriteCache.get(key); if (sprite) return sprite;
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 128;
      const g = sprite.getContext('2d');
      const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      for (const [offset, color] of stops) grad.addColorStop(offset, color);
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
      glowSpriteCache.set(key, sprite); return sprite;
    }
    const fallbackChar = () => window.PetApp.characters.get('cowboy-panda') || window.PetApp.characters.getDefault();
    // Old saves may name a cut character (self-use/imported): get()
    // returns null and the red panda takes over, no crash.
    let activeChar = window.PetApp.characters.get(storage.get('characterId', 'cowboy-panda')) || fallbackChar();
    // R81: persist the fallback so a cut character id does not linger
    // in the store (and every backup) forever.
    if (storage.get('characterId', null) !== activeChar.id) {
      storage.set('characterId', activeChar.id);
    }
    let lastStageCursor = '';
    const scaleListeners = [];
    const prefListeners = [];
    const characterListeners = [];
    const affectionListeners = [];
    let dragLineCooldownUntil = 0;

    function setStageCursor(cursor) {
      if (lastStageCursor !== cursor) {
        lastStageCursor = cursor;
        stage.style.cursor = cursor;
      }
    }

    function getActiveLines() { // R26/R28: en/de UI prefers linesEn/linesDe fallback
      if (!activeChar) return {};
      const loc = window.PetApp.i18n && window.PetApp.i18n.getCurrentLocale(); const lines = (loc === 'en' && activeChar.linesEn) ? activeChar.linesEn : ((loc === 'de' && activeChar.linesDe) ? activeChar.linesDe : activeChar.lines);
      return (lines && typeof lines === 'object') ? lines : {};
    }

    function emitListeners(list, ...args) {
      const snapshot = list.slice();
      for (let i = 0; i < snapshot.length; i++) {
        try { snapshot[i](...args); } catch (_) {}
      }
    }

    // Reduced-motion preference (photosensitivity safeguard for FX)
    const reducedMotionQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    let prefersReducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    const onReducedMotionChange = (e) => {
      prefersReducedMotion = Boolean(e && e.matches);
      // R73: the panda reads prefersReducedMotion live every frame,
      // but the bone cat captured it once at creation — forward OS
      // toggles so chase/pounce/roll damping follows mid-session.
      // (boneCat is declared below; this only runs on a change event,
      // long after engine init has executed the declaration.)
      if (boneCat && typeof boneCat.setReducedMotion === 'function') {
        boneCat.setReducedMotion(prefersReducedMotion);
      }
    };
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


    // Shared Electron mouse-ignore state (prevents desync between blur/mousemove)
    // R42 click-through fix: the shell can flip ignore state on its own
    // (watchdog / hide / unresponsive), so a deduped renderer cache can
    // silently desync and every click passes through forever. Defences:
    // (1) heartbeat resend — same value re-sent if >1.5s since last send;
    // (2) shell notifies 'ignore-mouse-state', renderer re-syncs at once;
    // (3) sync is driven by cursor polling, not only forwarded mousemove
    // (forwarding through the click-through window is unreliable on
    // Windows — the same root cause that killed desktop gaze earlier).
    let electronIsIgnoring = true;
    let electronIgnoreSentAt = 0;
    let electronPointerDown = false;
    let electronPointerOutsideSince = 0; // R55 A1
    function clearElectronPointerDown() { electronPointerDown = false; electronPointerOutsideSince = 0; }
    const IGNORE_HEARTBEAT_MS = 1500;
    function setElectronIgnoreMouse(flag, force = false) {
      if (!IS_ELECTRON || !window.desktopPet || !window.desktopPet.setIgnoreMouse) return;
      const next = Boolean(flag);
      const now = performance.now();
      if (force || electronIsIgnoring !== next || now - electronIgnoreSentAt > IGNORE_HEARTBEAT_MS) {
        electronIsIgnoring = next;
        electronIgnoreSentAt = now;
        window.desktopPet.setIgnoreMouse(next);
      }
    }

    // Interactive-point test for click-through toggling. Hoisted to
    // engine scope so cursor polling can drive it. NOTE: the update
    // banner lives in hot-update.js (R32 split) — look it up by id;
    // a bare `updateBanner` reference here threw ReferenceError on
    // every mousemove and froze the window in click-through (R42).
    // R43: floating surfaces outside the panel must be listed or
    // clicks pass through (ceremony-overlay was missing, Lance
    // 2026-12-27). r43 test scans index.html dialog/menu ids.
    const INTERACTIVE_UI_IDS = ['help-overlay',
      'update-banner', 'storage-error-toast', 'startup-error-banner',
      'loop-fatal-banner'];
    // R84: rect cache (perf-budget) — cursor polling drives this at
    // up to 62.5Hz while the cursor moves; the old per-call array +
    // 5x getElementById + rect-per-visible-node could force a
    // synchronous layout whenever panel text / say() / theme had
    // dirtied it. Invalidation: attribute mutation on any node or
    // <html> (theme), ResizeObserver size change, window resize
    // (right-anchored nodes move without resizing), font loads.
    // Pet/food math below stays per-call and uncached.
    const interactiveRectCache = perfBudget.createInteractiveRectCache({
      resolveNodes: () => [pillBtn, panel, ctxMenu,
        ...INTERACTIVE_UI_IDS.map((id) => document.getElementById(id))],
      rootNode: document.documentElement,
      MutationObserverImpl: typeof MutationObserver === 'function' ? MutationObserver : null,
      ResizeObserverImpl: typeof ResizeObserver === 'function' ? ResizeObserver : null,
      pad: 4
    });
    window.addEventListener('resize', () => interactiveRectCache.invalidate());
    if (document.fonts) {
      if (document.fonts.ready && typeof document.fonts.ready.then === 'function') {
        document.fonts.ready.then(() => interactiveRectCache.invalidate());
      }
      if (typeof document.fonts.addEventListener === 'function') {
        document.fonts.addEventListener('loadingdone', () => interactiveRectCache.invalidate());
      }
    }
    function isInteractivePoint(mx, my) {
      if (interactiveRectCache.test(mx, my)) return true;
      if (hitTestPet(mx, my)) return true;
      for (const f of foods) {
        if (Math.hypot(mx - f.x, my - f.y) < 28 * ground25.scaleAt(f.depth !== undefined ? f.depth : petDepth)) return true;
      }
      return false;
    }

    function syncMouseIgnoreFromPoint(mx, my) {
      if (electronPointerDown) return;
      setElectronIgnoreMouse(!isInteractivePoint(mx, my));
    }

    // R32: cloud hot-update poller + banner live in hot-update.js
    // (verbatim move). Live getters keep every host read current
    // (pet/foods/director are declared later; getters are lazy);
    // aliases keep all call sites below unchanged.
    const hotUpdate = window.PetApp.hotUpdate.createHotUpdate({
      document, window, sessionStorage, storage, panel, ctxMenu,
      isElectron: IS_ELECTRON,
      fetch: window.fetch ? window.fetch.bind(window) : null,
      get say() { return say; },
      get emitListeners() { return emitListeners; },
      get compareShellVersions() { return compareShellVersions; },
      get isNewerVersion() { return isNewerVersion; },
      get autoHotUpdate() { return autoHotUpdate; },
      get focusMode() { return focusMode; },
      get pet() { return pet; },
      get foods() { return foods; },
      get director() { return director; },
      get wakeLoopNow() { return wakeLoopNow; },
      get quietMode() { return quietMode; },
      get petState() { return pet ? pet.state : ''; },
      get typingRecently() {
        try { return Boolean(inputBus && inputBus.rhythm && inputBus.rhythm.rate() > 0); }
        catch (_) { return false; }
      }
    });
    const updateState = hotUpdate.updateState;
    const updateListeners = hotUpdate.updateListeners;
    const refreshUpdateBanner = hotUpdate.refreshUpdateBanner;
    const applyUpdate = hotUpdate.applyUpdate;
    const checkForUpdate = hotUpdate.checkForUpdate;
    const startAutoUpdatePoller = hotUpdate.startAutoUpdatePoller;
    const stopAutoUpdatePoller = hotUpdate.stopAutoUpdatePoller;

    function emitPrefChange() {
      emitListeners(prefListeners);
    }

    function getPlane() { return ground25.planeFor(H, IS_ELECTRON); }
    function getNearGroundY() { return getPlane().nearY; }
    function getDepthScale() { return ground25.scaleAt(petDepth); }
    function setPetDepth(d) {
      petDepth = ground25.clampDepth(d);
      try { pet.depth = petDepth; } catch (_) { /* pet not built yet */ }
      // Persist at most every 5s: depth changes per frame while walking.
      const nowMs = Date.now();
      if (nowMs - petDepthPersistAt > 5000 &&
          Math.abs(petDepth - petDepthPersisted) > 0.02) {
        petDepthPersistAt = nowMs;
        petDepthPersisted = petDepth;
        try { storage.set('petDepth', Math.round(petDepth * 1000) / 1000); } catch (_) { /* quota */ }
      }
      return petDepth;
    }
    function getGroundY() { return ground25.groundYAt(petDepth, getPlane()); }

    function getSpriteSize() {
      return window.PetApp.spriteRenderer.getDisplaySize(activeChar, userScale) * getDepthScale();
    }
    function getBaseSpriteSize() { return window.PetApp.spriteRenderer.getDisplaySize(activeChar, userScale); }

    // Procedural squash-and-stretch spring & landing physics constants
    const SPRING_K = 340; // ANIM 2026-12-26 livelier squash
    const SPRING_C = 11;
    // R77 envelope timing (VISUAL-SYSTEM §6.2 panda column; values
    // locked to visual-system RHYTHM.panda by r77 tests). The panda
    // used to snap to full land squash in the touchdown frame and
    // its anticipation impulse peaked at 69ms; now both peaks are
    // reached over a driven easeOutQuad attack from the current
    // squash (air stretch included), then the spring releases.
    const LAND_ATTACK_SEC = 0.09;
    const ANTICIPATION_SEC = 0.11;
    const LAND_DAMPING_BOOST = 1.8; // §6.3: C x1.8 after landing...
    const LAND_DAMPING_SEC = 0.25;  // ...for 250ms (one small overshoot)
    let drivenSquash = null; // {t,dur,fromX,fromY,toX,toY}
    let landDampT = 0;
    let pendingJumpT = 0; // anticipation coil before takeoff
    const REDUCED_SPRING_K = 180;
    const REDUCED_SPRING_C = 28;
    const MAX_SPRING_SUBSTEP = 1 / 120;
    const LAND_MIN_IMPACT_VY = 80;
    const LAND_BOUNCE_MIN_VY = 300;
    const LAND_MIN_REBOUND_VY = 140;
    const LAND_MAX_BOUNCES = 3;
    const LAND_SFX_MIN_VY = 320;
    const LAND_SFX_REPEAT_MIN_VY = 420;
    const MAX_PARTICLES = perfBudget.PARTICLE_CAPS.fx; // R10: perf-budget single source (120)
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
    // R1 spatial play pack: pure state machine + bounded paw-print pool.
    // Missing module degrades gracefully (no spatial tricks, pet unharmed).
    const spatialApi = (window.PetApp && window.PetApp.spatialPlay) || null;
    const spatial = (spatialApi && typeof spatialApi.createSpatialPlay === 'function')
      ? spatialApi.createSpatialPlay()
      : null;
    const pawPrints = (spatialApi && typeof spatialApi.createPawPrints === 'function')
      ? spatialApi.createPawPrints()
      : null;
    let spatialWeed = null;      // last tumbleweed draw state (or null)
    let spatialPetFree = false;  // weed rolling out alone; pet is free
    let spatialSquashX = null;   // spring target while spatial owns the pet
    let spatialSquashY = null;
    let lastPawX = null;
    let lastPawSide = 1;
    const spatialEnv = {
      W: 0, H: 0, groundY: 0, sz: 160, petX: 0, petY: 0,
      quiet: false, focus: false, dragging: false, lifted: false,
      nap: false, hidden: false,
      panelOpen: false, menuOpen: false, follow: false,
      foodPresent: false, gestureBusy: false, poseBusy: false,
      reducedMotion: false, lazy: false, summoned: false
    };
    function spatialOwnsPet() {
      return Boolean(spatial && spatial.isActive() && !spatialPetFree);
    }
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
        window.desktopPet.setCursorPollState({ quiet: quietMode, followEnabled: isFollowing() && !quietMode });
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
    let approachTargetDepth = null;
    let hourlyChimeTimer = null;
    let lastChimedHourKey = '';
    let globalInputUnsub = null;
    let globalInputStateUnsub = null;
    const inputBus = (window.PetApp && window.PetApp.inputEvents)
      ? window.PetApp.inputEvents.createBus() : null;
    // R59 vocab engine: shake/typing-stop/idle timeline/overload/budget.
    const inputVocab = (window.PetApp && window.PetApp.inputEvents &&
      typeof window.PetApp.inputEvents.createVocabEngine === 'function')
      ? window.PetApp.inputEvents.createVocabEngine() : null;
    let inputAutoIdleSleep = false; // auto idle-sleep (wakes on input),
    // as opposed to a manual nap (never wakes from input)
    let inputPollAccumSec = 0;

    // R75: gravity for the current airborne phase. Autonomous jumps
    // snapshot ground25.jumpPhysicsAt gravity (1550*k) so apex/body
    // and air time match the bone cat at every depth; throws/drops
    // carry user screen velocity and reset to reference 1550, or a
    // far pet would float in slow motion. Landing impact is judged
    // via ground25.normalizeImpact(impact, airGravity).
    let airGravity = 1550;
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
      blinkPhase: -1, // <0 not blinking; else seconds into blink envelope
      blink01: 0,     // continuous eyelid 0 open .. 1 shut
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
      // R1 spatial play render mirror (director pose is the priority-gated
      // stream; these keep rendering continuous during a P0 slide-down)
      spatialKind: '',
      spatialPhase: 'none',
      spatialSide: -1,
      spatialBeat: 0,
      spatialLegSwing: 0,
      spatialHatRisk: 0,
      spatialLazySleep: false,
      renderRot: 0,
      depth: petDepth, depthDir: 0,
      pose: director ? director.pose : null
    };


    // === R65 bone cat (橘子) motion integration ===
    // The bone cat replaced the pixel sheet under id 'pixel-cat'.
    // Chase reuses the existing follow-cursor preference (default OFF,
    // one-click tier): follow ON + bone cat = run/pounce/roll after a
    // stand-off target; follow OFF = the cat ambles like the panda and
    // only the yarn ball (right-click, bone cat only) starts a chase.
    // Quiet / nap / drag / focus / panel / food / spatial suppress the
    // chase; the panda path is untouched.
    let boneCat = null;
    let yarnBall = null;
    let boneMotionOwns = false;
    // R70 unified finish migration: the old cat-only sticker toggle is
    // gone; a user who had it off (and never picked a finish mode)
    // lands on 'off' instead of silently regaining the white border.
    const boneStickerAbsent = {};
    if (storage.get('boneStickerEnabled', boneStickerAbsent) !== boneStickerAbsent) {
      if (storage.get('boneStickerEnabled', true) === false &&
          !storage.get('storybookFinish', null) &&
          window.PetApp.storybookFinish) {
        window.PetApp.storybookFinish.setMode('off');
      }
      // R81: migration consumed (or already superseded by a finish
      // choice) — delete the legacy toggle so it leaves the store
      // and backups. Runs after setMode persists the new key.
      if (typeof storage.remove === 'function') {
        storage.remove('boneStickerEnabled');
      }
    }
    let lastBonePetState = '';
    let lastBoneScale = 0;
    function isBoneChar() { return Boolean(activeChar && activeChar.type === 'bone'); }
    function boneScale() { return (activeChar.baseScale || 0.72) * userScale * getDepthScale(); }
    function ensureBoneCat() {
      if (!boneCat && window.PetApp.boneCat) {
        boneCat = window.PetApp.boneCat.createBoneCat({ reducedMotion: prefersReducedMotion });
        boneCat.setChaseEnabled(false);
        boneCat.onMotionEvent((name) => {
          if (quietMode || !audio) return;
          if (name === 'jump' && audio.squeak) audio.squeak();
          else if (name === 'land' && audio.land) audio.land();
          else if (name === 'bat' && audio.pat) audio.pat();
          else if (name === 'roll' && audio.pop) audio.pop();
          else if (name === 'skid' && audio.dodge) audio.dodge();
        });
      }
      return boneCat;
    }
    function boneSuppressed() {
      return quietMode || focusMode || pet.isDragging ||
        pet.isLifted || pet.state === 'nap' || document.hidden ||
        foods.length > 0 || spatialOwnsPet() || Boolean(dodgeMotion) ||
        Boolean(panel && !panel.classList.contains('hidden')) ||
        Boolean(ctxMenu && !ctxMenu.classList.contains('hidden'));
    }
    function boneSetCursorTarget(cursorX) {
      const cat = ensureBoneCat();
      if (!cat || !cursorFollow) return;
      const margin = Math.max(58, getSpriteSize() * 0.45);
      // R71 partner mode stations beside the pointer (dead zone +
      // stand-off, click target outranks cursor); plain follow keeps
      // the cursor-follow steering.
      if (pointerPartnerEnabled && pointerPartner) {
        const st = pointerPartner.followTarget(cursorX, pet.x, W, margin,
          performance.now() / 1000, getSpriteSize() * 0.42);
        const s2 = boneScale();
        if (st) cat.setTarget(st.x / s2, getGroundY() / s2, { kind: 'cursor' });
        else cat.setTarget(pet.x / s2, getGroundY() / s2, { kind: 'cursor' });
        return;
      }
      const steer = cursorFollow.computeFollowTarget({
        petX: pet.x, cursorX, windowWidth: W,
        margin, cursorSpeed
      });
      const s = boneScale();
      cat.setTarget(steer.targetX / s, getGroundY() / s, { kind: 'cursor' });
    }
    function toggleYarnBall() {
      if (!isBoneChar()) return false;
      const cat = ensureBoneCat();
      if (!cat) return false;
      if (yarnBall) {
        yarnBall = null;
        cat.clearYarnBall();
        say('毛线球收起来啦~', 1800, true);
        wakeLoopNow();
        return false;
      }
      const s = boneScale();
      const groundY = getGroundY();
      const dir = pet.x > W / 2 ? -1 : 1;
      yarnBall = window.PetApp.boneCat.createYarnBall(
        (pet.x + dir * 220) / s,
        (groundY - (prefersReducedMotion ? 80 : 160)) / s,
        { bounds: { minX: 70 / s, maxX: (W - 70) / s } });
      yarnBall.vx = dir * (prefersReducedMotion ? 130 : 260);
      cat.setYarnBall(yarnBall);
      if (pet.state === 'nap') wakeFromNap({ immediate: true });
      say('毛线球来啦，看我拍它！', 2000, true);
      wakeLoopNow();
      return true;
    }
    // Per-frame bone step. Returns true when the motion system owns
    // pet position this frame (physics branch below then stands down).
    function stepBoneCat(dt, groundY) {
      if (!isBoneChar()) {
        if (yarnBall) { yarnBall = null; if (boneCat) boneCat.clearYarnBall(); }
        boneMotionOwns = false;
        return false;
      }
      const cat = ensureBoneCat();
      if (!cat) { boneMotionOwns = false; return false; }
      // 2.5D chase: depth walks toward the cursor's depth first.
      const chaseDepthWanted = !boneSuppressed() && isFollowing() && cursorKnown &&
        pointerInsideWindow && !yarnBall && (pet.state === 'idle' || pet.state === 'walk');
      if (chaseDepthWanted) {
        const tDepth = ground25.followDepthTarget(pointerY, getPlane());
        const dDelta = tDepth - petDepth;
        const maxStep = dt * 0.38;
        if (Math.abs(dDelta) > 0.004) {
          setPetDepth(petDepth + Math.max(-maxStep, Math.min(maxStep, dDelta)));
          petDepthDir = Math.sign(dDelta);
          if (pet.y >= groundY - 0.5) pet.y = getGroundY();
        }
      }
      groundY = getGroundY();
      const s = boneScale();
      const suppressed = boneSuppressed();
      const chaseWanted = !suppressed && isFollowing() && cursorKnown &&
        pointerInsideWindow && (pet.state === 'idle' || pet.state === 'walk');
      const yarnWanted = !suppressed && Boolean(yarnBall) &&
        (pet.state === 'idle' || pet.state === 'walk');
      const owns = chaseWanted || yarnWanted;
      if (owns && !boneMotionOwns) {
        // R79: entry sync — pet.dir is truth until chase steering
        // takes over; preserveTurn keeps a non-chase turn envelope
        // playing across the same-position handoff.
        if (typeof cat.setFacing === 'function') cat.setFacing(pet.dir);
        cat.setPosition(pet.x / s, groundY / s, { preserveTurn: true });
        if (yarnBall) {
          yarnBall.bounds = { minX: 70 / s, maxX: (W - 70) / s };
          cat.setYarnBall(yarnBall);
        }
      } else if (owns && Math.abs(s - lastBoneScale) > 0.001) {
        // R68: depth chase changes s every frame; rescale internal
        // coordinates so velocity/phase survive (setPosition reset
        // them, making depth chase and bone motion mutually exclusive).
        const k = lastBoneScale / s;
        if (typeof cat.rescale === 'function') cat.rescale(k);
        if (yarnBall) {
          yarnBall.x *= k; yarnBall.y *= k;
          yarnBall.vx *= k; yarnBall.vy *= k;
          yarnBall.bounds = { minX: 70 / s, maxX: (W - 70) / s };
          cat.setYarnBall(yarnBall);
        }
      }
      lastBoneScale = s;
      cat.setChaseEnabled(owns);
      if (!owns) cat.clearTarget();
      else if (chaseWanted && !yarnBall) boneSetCursorTarget(pointerX);
      cat.setFloor(groundY / s);
      // R76: short-window ceiling, the cat half of the R75 headroom
      // law. Visible top (VISUAL_TOP_UNITS design units) stops 8px
      // below the window edge — same margin as the panda's
      // groundY - spriteSize - 8. Recomputed every frame after any
      // rescale above and before cat.update below, because the
      // margin term depends on the current draw scale s.
      if (typeof cat.setCeiling === 'function' && window.PetApp.boneCat) {
        cat.setCeiling(window.PetApp.boneCat.VISUAL_TOP_UNITS + 8 / s);
      }
      // R77: gait parity reads screen speed (design vx * drawScale).
      if (typeof cat.setDrawScale === 'function') cat.setDrawScale(s);
      // R82: partner mode disables the cat's internal 7s parked lie;
      // the unified 45/150/300 idle timeline drives both characters.
      if (typeof cat.setIdleLieAfter === 'function') {
        cat.setIdleLieAfter(pointerPartnerEnabled ? Infinity : null);
      }
      // Gaze follows the cursor like the panda's director gaze.
      if (cursorKnown && !quietMode && pet.state !== 'nap') {
        cat.setGaze(Math.max(-1, Math.min(1, (pointerX - pet.x) / 320)),
          Math.max(-1, Math.min(1, (pointerY - (pet.y - getSpriteSize() * 0.55)) / 320)));
      }
      // Visual state sync when motion does not own locomotion.
      if (!owns) {
        if (pet.state === 'nap') { if (cat.state !== 'sleep-curl') cat.sleep(); }
        else {
          if (cat.state === 'sleep-curl') cat.wake();
          if (pet.state === 'walk') { if (cat.state !== 'walk') cat.walk(); }
          else if (cat.state === 'walk') cat.idle();
          if (pet.state !== lastBonePetState) {
            if (pet.state === 'petted' || pet.state === 'salute') cat.headTilt(pet.dir);
            else if (pet.state === 'meow' || pet.state === 'eat') { cat.meow(); cat.tap(); }
          }
        }
      }
      lastBonePetState = pet.state;
      // R79: non-chase facing ownership — engine pet.dir (wander /
      // food / follow-fallback / spatial / dodge / pat / partner-
      // suppressed) feeds the cat turn envelope every frame, so
      // the renderer never mirror-snaps. Held or pet-airborne
      // flips (drag/lift/wall-bounce) stay instant: orientation is
      // hand/ballistics owned, like the cat air/roll rule. In
      // chase the cat owns facing and pet.dir syncs from it below.
      if (!owns && typeof cat.setFacing === 'function') {
        cat.setFacing(pet.dir, {
          instant: pet.isDragging || pet.isLifted ||
            pet.y < groundY - 0.5 || pet.vy < 0
        });
      }
      cat.update(dt);
      if (owns) {
        const m = cat.motion;
        const margin = Math.max(58, getSpriteSize() * 0.45);
        pet.x = Math.min(Math.max(m.x * s, margin), Math.max(margin, W - margin));
        pet.y = m.y * s;
        pet.dir = m.facing;
        pet.vx = m.vx * s;
        pet.vy = m.vy * s;
        pet.state = m.speed > 40 ? 'walk' : 'idle';
        if (m.speed > 40) pet.idleTime = 0;
        pet.stateTimer = Math.max(pet.stateTimer, 0.6);
      } else if (boneMotionOwns) {
        // Hand back: ground the pet where the chase left it.
        pet.y = getGroundY();
        pet.vx = 0; pet.vy = 0;
        if (pet.state === 'walk') { pet.state = 'idle'; pet.stateTimer = 3; }
      }
      boneMotionOwns = owns;
      return owns;
    }

    if (director && quietMode) {
      director.emit('sys.quiet.on');
    }

    // === R3 data-driven behavior system ===
    // Discrete decisions (idle variant choice, time/weekday talk, tool
    // reactions, interaction lines) come from behavior-engine + data
    // tables; gaze/dodge/gestures/physics stay hard-coded. Missing
    // modules degrade to the pre-R3 hard-coded paths below.
    const behaviorApi = (window.PetApp && window.PetApp.behaviorEngine) || null;
    const behaviorPersisted = storage.get('pet.behavior.daily.v1', null);
    // R23: merge expansion scenes into the dialogue
    // packs by CONCATENATING line arrays per scene (clone per voice so the
    // source data stays untouched; a missing extra pack
    // degrades to the base pool instead of dropping dialogue entirely).
    const mergedDialoguePacks = (() => {
      const base = window.PetApp.dialoguePools ? window.PetApp.dialoguePools.packs : null;
      if (!base) return base;
      const extras = [window.PetApp.dialogueExpansion]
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
    })();
    const behaviorEngine = (behaviorApi && window.PetApp.behaviorsBase && mergedDialoguePacks)
      ? behaviorApi.createBehaviorEngine({
          behaviors: window.PetApp.behaviorsBase,
          dialoguePacks: mergedDialoguePacks,
          persistedState: (behaviorPersisted && typeof behaviorPersisted === 'object') ? behaviorPersisted : null
        })
      : null;
    let behaviorAwayHours = 0;
    if (behaviorPersisted && Number.isFinite(behaviorPersisted.lastActiveMs) && behaviorPersisted.lastActiveMs > 0) {
      behaviorAwayHours = Math.max(0, (Date.now() - behaviorPersisted.lastActiveMs) / 3600000);
    }

    let focusStartedAtMs = 0;
    let behaviorTickAccumSec = 0;
    let behaviorPersistTimer = null;

    function behaviorVoiceId() {
      if (activeChar && activeChar.id === 'pixel-cat') return 'juzi';
      return 'tuanzi';
    }

    function behaviorSnapshot(extraEvent) {
      const now = new Date();
      let petState = 'idle';
      if (pet.state === 'nap') petState = 'napping';
      else if (pet.isDragging || pet.isLifted) petState = 'dragging';
      else if (pet.spatialKind === 'climb') petState = 'climbing';
      else if (pet.spatialKind === 'hang') petState = 'hanging';
      else if (pet.spatialKind === 'sit') petState = 'sitting_edge';
      let edge = 'none';
      if (pet.x <= 90) edge = 'left';
      else if (pet.x >= W - 90) edge = 'right';
      else if (pet.y >= getGroundY() - 2) edge = 'bottom';
      let activePriority = null;
      if (pet.isDragging || pet.isLifted || (director && director.getGestureState() !== 'idle')) activePriority = 'P1';
      else if (pet.pose && pet.pose.reaction) activePriority = 'P2';
      else if (pet.pose && pet.pose.idleVariant) activePriority = 'P3';
      const event = {
        durationMin: 0,
        waterCount: 0,
        todoDoneToday: 0,
        focusElapsedMin: focusMode && focusStartedAtMs > 0
          ? Math.max(0, (Date.now() - focusStartedAtMs) / 60000) : 0
      };
      if (extraEvent && typeof extraEvent === 'object') {
        if (Number.isFinite(extraEvent.durationMin)) event.durationMin = extraEvent.durationMin;
        if (Number.isFinite(extraEvent.waterCount)) event.waterCount = extraEvent.waterCount;
        else if (Number.isFinite(extraEvent.cups)) event.waterCount = extraEvent.cups;
        if (Number.isFinite(extraEvent.todoDoneToday)) event.todoDoneToday = extraEvent.todoDoneToday;
        if (Number.isFinite(extraEvent.focusElapsedMin)) event.focusElapsedMin = extraEvent.focusElapsedMin;
      }
      return {
        petId: behaviorVoiceId(),
        hour: now.getHours(),
        minute: now.getMinutes(),
        weekday: now.getDay(),
        focus: focusMode,
        quiet: quietMode,
        energy: 60, mood: 60, bondLevel: 0, weightMultipliers: null,
        petState,
        edge,
        idleMs: Math.round((pet.idleTime || 0) * 1000),
        awayHours: behaviorAwayHours,
        combo: 0,
        weather: 'unknown', season: '', holiday: '',
        activePriority,
        event
      };
    }

    function persistBehaviorState() {
      if (!behaviorEngine || !behaviorEngine.isDirty()) return;
      storage.set('pet.behavior.daily.v1', behaviorEngine.exportPersistedState(Date.now()));
      behaviorEngine.markClean();
    }
    if (behaviorEngine) {
      behaviorPersistTimer = setInterval(persistBehaviorState, 30000);
      if (storage.onBeforeFlush) storage.onBeforeFlush(persistBehaviorState); else window.addEventListener('beforeunload', persistBehaviorState);
      // Reunion greeting once per launch when away >= 18h (engine gates
      // the condition + 12h cooldown + daily cap; quiet/focus suppress).
      if (behaviorAwayHours >= 18) {
        setTimeout(() => {
          if (document.hidden || quietMode || focusMode) return;
          const decision = behaviorEngine.dispatchEvent(
            'app.user_returned', {}, behaviorSnapshot(), Date.now());
          if (decision && decision.speech) {
            say(decision.speech.text, decision.speech.durationMs, false);
            spawnParticles('star', prefersReducedMotion ? 1 : 3);
          }
          persistBehaviorState();
        }, 2500);
      }
    }

    // Engine decision for a tool/system event, or null. Speech from the
    // engine wins; the tool's own line stays as fallback so a missing
    // or exhausted pool never goes silent.
    function behaviorEventDecision(name, payload) {
      if (!behaviorEngine) return null;
      try {
        return behaviorEngine.dispatchEvent(name, payload || {}, behaviorSnapshot(payload), Date.now());
      } catch (_) {
        return null;
      }
    }

    function behaviorInteractionSpeech(action, combo) {
      if (!behaviorEngine) return null;
      try {
        const snap = behaviorSnapshot();
        snap.combo = combo || 0;
        const decision = behaviorEngine.dispatchInteraction(action, { combo: combo || 0 }, snap, Date.now());
        return decision && decision.speech ? decision.speech : null;
      } catch (_) {
        return null;
      }
    }

    // All deformation assignments go through applySquash: clamp to safe range & zero spring velocity
    // so releasing from any impulse consistently accelerates back toward equilibrium.
    function applySquash(sx, sy) {
      drivenSquash = null; // instant contact owns the axis
      pet.squashX = clampSquash(sx);
      pet.squashY = clampSquash(sy);
      pet.squashVX = 0;
      pet.squashVY = 0;
    }

    // R77 driven envelope attack: easeOutQuad from the CURRENT
    // squash (touchdown starts from air stretch, not from 1.0, so
    // there is no first-frame collapse) to the peak over dur, zero
    // derivative at the peak, then the spring releases from rest.
    function startDrivenSquash(toX, toY, dur) {
      drivenSquash = {
        t: 0, dur: Math.max(0.01, dur),
        fromX: pet.squashX, fromY: pet.squashY,
        toX: clampSquash(toX), toY: clampSquash(toY)
      };
      pet.squashVX = 0;
      pet.squashVY = 0;
    }
    function stepDrivenSquash(dt) {
      if (!drivenSquash) return false;
      drivenSquash.t += dt;
      const p = Math.min(1, drivenSquash.t / drivenSquash.dur);
      const e = 1 - (1 - p) * (1 - p);
      pet.squashX = drivenSquash.fromX + (drivenSquash.toX - drivenSquash.fromX) * e;
      pet.squashY = drivenSquash.fromY + (drivenSquash.toY - drivenSquash.fromY) * e;
      pet.squashVX = 0;
      pet.squashVY = 0;
      if (p >= 1) drivenSquash = null;
      return true;
    }

    function stepSquashSpring(dt, targetX, targetY) {
      if (dt <= 0) return;
      const k = prefersReducedMotion ? REDUCED_SPRING_K : SPRING_K;
      // R77 §6.3: landing damping overlay (global spring untouched,
      // it also drives walk/drag deformation). Overshoot at routine
      // impact drops 1.065 -> ~1.025, inside the <=1.03 spec.
      const c = prefersReducedMotion ? REDUCED_SPRING_C
        : SPRING_C * (landDampT > 0 ? LAND_DAMPING_BOOST : 1);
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

    // Dirty-rect clearing state (logical px): null forces a full-screen clear on next render
    // (first frame, post-resize).
    const DIRTY_PAD = 12;
    let prevDirtyRect = null;
    const floatTrailPts = [];
    let lastFloatCharId = '';
    let lastFloatX = null;
    let lastFloatY = null;
    let lastFloatMoveTime = 0;
    let floatTrailIdleFrames = 0;

    function resizeCanvas() {
      // R24: a display switch is a remap, not a clamp — proportional in
      // open floor, edge/ground anchored for spatial play, duo keeps its
      // signed gap to the primary; DPI-only changes keep motion state.
      const oldW = W, oldGroundY = getGroundY(), petOldX = pet.x;
      const oldPlane = getPlane(), oldH = H;
      W = window.innerWidth; H = window.innerHeight;
      const nextDpr = displayLayout.effectiveDpr(window.devicePixelRatio, W, H);
      const kind = displayLayout.classifyResize(
        { width: oldW, height: oldH, dpr }, { width: W, height: H, dpr: nextDpr });
      dpr = nextDpr;
      stage.width = Math.round(W * dpr); stage.height = Math.round(H * dpr);
      stage.style.width = `${W}px`; stage.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = false;
      displayLayout.remapCast({ pet, duo: null, foods, petOldX },
        { width: oldW }, { width: W }, oldGroundY, getGroundY());
      // R68: food keeps its depth row across resize; y is re-derived
      // from the new plane (remapCast used the pet's row and teleported
      // near food onto it, then depth was overwritten from that y).
      for (const f of foods) {
        const fd = f.depth !== undefined ? f.depth : petDepth;
        const newFg = ground25.groundYAt(fd, getPlane());
        const oldFg = ground25.groundYAt(fd, oldPlane);
        const above = Math.max(0, (oldFg - 12) - f.y);
        f.y = newFg - 12 - above * (getPlane().spanY / Math.max(1, oldPlane.spanY));
      }
      // R72: the bone cat and yarn ball live in design units
      // (px / boneScale) and were not remapped: on display switch
      // mid-chase the next frame overwrote pet.x from stale cat
      // coordinates (undoing remapCast), and the yarn could sit
      // off-screen with stale bounds. Remap both through the same
      // display-layout law as pet/food, in px, then back to design
      // units. Velocities stay absolute (draw scale unchanged).
      // DPI-only/same: CSS px did not move, nothing to remap.
      if (kind === 'resize' && oldW > 0 && oldH > 0 && W > 0 && H > 0 &&
          (boneCat || yarnBall)) {
        const s = boneScale();
        const newGroundY = getGroundY();
        const minY = Math.max(0, Math.min(90, newGroundY));
        const mapX = (dx) => displayLayout.remapX(dx * s, oldW, W, 70) / s;
        const mapY = (dy) =>
          displayLayout.remapGroundY(dy * s, oldGroundY, newGroundY, minY) / s;
        if (boneCat && typeof boneCat.remap === 'function') {
          boneCat.remap(mapX, mapY, {
            newFloorY: newGroundY / s,
            newBounds: { minX: 70 / s, maxX: (W - 70) / s }
          });
        }
        if (yarnBall) {
          yarnBall.x = mapX(yarnBall.x);
          yarnBall.y = mapY(yarnBall.y);
          yarnBall.bounds = { minX: 70 / s, maxX: (W - 70) / s };
          if (boneCat) boneCat.setYarnBall(yarnBall);
        }
      }
      resetBubblePositionCache(); prevDirtyRect = null;
      if (kind === 'resize') {
        dodgeMotion = null; approachTargetX = null; approachTargetDepth = null;
        floatTrailPts.length = 0; lastFloatX = null; lastFloatY = null;
      }
      wakeLoopNow();
    }

    function clearBatch3Motion() {
      dodgeMotion = null;
      approachTargetX = null; approachTargetDepth = null;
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
      // P1-7/P1-8: focus/quiet/hidden suppress the chime, and the
      // hour key is consumed either way so a suppressed chime never replays
      // late (e.g. after waking from nap or leaving focus mode).
      if (lastChimedHourKey !== hourKey) {
        lastChimedHourKey = hourKey;
        if (!document.hidden && !quietMode && !focusMode) {
          const hr = String(now.getHours()).padStart(2, '0');
          emitPetEvent('sys.chime.hour', {
            hour: now.getHours(),
            line: `叮咚~ 现在是 ${hr}:00 整点啦！`,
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

    // R60: volume keys arrive through the observe-only global hook
    // (kind only, system volume untouched — the RegisterHotKey path
    // that swallowed them is retired). Reaction is default ON;
    // sound stays default OFF: the SFX level linkage only steps
    // when pixel sound is already enabled, so pressing system
    // volume-up can never turn the pet's sound on by itself.
    let lastVolumeReactAt = 0;
    function handleVolumeKeyInput(kind) {
      if (!started || !volumeReactEnabled || document.hidden) return;
      if (quietMode || pet.state === 'nap') return;
      // R68: same suppression scenes as the vocab matrix, plus a
      // cooldown — holding the key repeats ~30/s and used to spam
      // particles/reactions with no budget at all.
      if (pet.isDragging || pet.isLifted) return;
      if (ctxMenu && !ctxMenu.classList.contains('hidden')) return;
      if (panel && !panel.classList.contains('hidden')) return;
      const nowMs = Date.now();
      if (nowMs - lastVolumeReactAt < 350) return;
      lastVolumeReactAt = nowMs;
      if (audio && typeof audio.handleVolumeKey === 'function' &&
          typeof audio.getSettings === 'function' && audio.getSettings().enabled) {
        audio.handleVolumeKey(kind, storage);
      }
      if (focusMode) return;
      pet.idleTime = 0;
      emitPetEvent('sys.volume.change', { kind: typeof kind === 'string' ? kind : 'change' });
      if (isBoneChar() && ensureBoneCat()) boneCat.react('volume-meow');
      wakeLoopNow();
    }

    // R50: global input events arrive pre-sanitized (key = timestamp
    // only). The bus re-sanitizes and tracks typing rhythm; the
    // reaction vocabulary decides, quiet/nap/drag suppress here and
    // again in the director (defense in depth, never wake from nap).
    // R59 scene context for the suppression matrix (input-events).
    // fullscreen: no reliable producer in shell/renderer yet, so it is
    // deliberately omitted rather than faked (see matrix doc residual).
    function inputSceneCtx() {
      return {
        quiet: quietMode,
        focus: focusMode,
        dragging: pet.isDragging || pet.isLifted,
        napping: pet.state === 'nap' && !inputAutoIdleSleep,
        menuOpen: Boolean(ctxMenu && !ctxMenu.classList.contains('hidden')),
        panelOpen: Boolean(panel && !panel.classList.contains('hidden'))
      };
    }

    // R59: one dispatch path for vocab decisions (global input, cursor
    // shake, typing-stop/idle poll). Suppressed/coalesced decisions
    // never start an action; coalesced ones still refresh the
    // director's continuous params.
    function dispatchInputDecision(dec) {
      if (!dec || !dec.reaction || dec.suppressed) return false;
      // R71 partner channel switches mute only their own reactions,
      // and only inside partner mode (companion default untouched).
      if (!partnerGate(dec.reaction)) return false;
      // R71 partner click: ring + offset paw print at the pointer,
      // pat in place when near, short chase station when far. The
      // marker never covers the click point (pointer-partner).
      // R82: accepted clicks update the marker 1:1 (fast clicks at
      // new coordinates must move the ring); coalesced spam neither
      // creates nor extends it.
      if (!dec.coalesced && pointerPartnerEnabled && pointerPartner && cursorKnown &&
          (dec.reaction === 'paw-left' || dec.reaction === 'paw-right' ||
           dec.reaction === 'paw-middle')) {
        pointerPartner.onClick(pointerX, pointerY, pet.x, performance.now() / 1000);
        wakeLoopNow();
      }
      if (dec.coalesced) {
        if (director && dec.params) {
          emitPetEvent('input.reaction', {
            reaction: dec.reaction, params: dec.params,
            menuOpen: inputSceneCtx().menuOpen
          });
        }
        return false;
      }
      if (dec.reaction === 'idle-sleep') {
        if (pointerPartner) pointerPartner.clearIdle();
        startNap(3600, null); // long idle: sleep + Zz, any input wakes
        inputAutoIdleSleep = true;
        wakeLoopNow();
        return true;
      }
      // R82 partner idle 45s: outward 挪步 at the station (same
      // timing as companionship, different show) instead of leaving
      // the cursor to chase a tumbleweed. No outward room = the
      // in-place gaze/idle-play tell below still plays.
      if (dec.reaction === 'idle-play' && pointerPartnerEnabled && pointerPartner) {
        if (cursorKnown) {
          pointerPartner.onIdleShift(pointerX, pet.x, W,
            Math.max(58, getSpriteSize() * 0.45), performance.now() / 1000);
        }
        // fall through: director/bone idle-play tell + station walk
      } else if (dec.reaction === 'idle-play' && startSpatial('weed', false)) {
        wakeLoopNow(); // short idle: plays with the tumbleweed
        return true;
      }
      if (dec.reaction === 'idle-lie' && pointerPartner) {
        pointerPartner.clearIdle(); // curl at the station, no shift
      }
      if (dec.reaction === 'wake-stretch') {
        inputAutoIdleSleep = false;
        if (pet.state === 'nap') wakeFromNap({});
      }
      const res = emitPetEvent('input.reaction', {
        reaction: dec.reaction, params: dec.params,
        rhythmTier: dec.rhythmTier || null,
        fromIdleStage: dec.fromIdleStage || null, menuOpen: false
      });
      if (isBoneChar() && ensureBoneCat()) boneCat.react(dec.reaction, dec.params);
      if (dec.reaction.indexOf('idle-') !== 0) pet.idleTime = 0;
      wakeLoopNow();
      return Boolean(res && res.accepted);
    }

    function handleGlobalInput(raw) {
      if (!started || !globalInputEnabled || document.hidden || !inputBus) return;
      // R60 volume branch: kind (up/down/mute) is not part of the
      // bus vocabulary shape, and the reaction must fire once —
      // handle here instead of also emitting input.reaction.
      if (raw && raw.type === 'volume') {
        // R59: still counts as activity / can wake auto idle-sleep.
        if (inputVocab) {
          const dec = inputVocab.decide({
            type: 'volume', at: Date.now(),
            direction: raw.kind === 'down' ? 'down' : 'up'
          }, inputSceneCtx());
          if (dec && dec.reaction === 'wake-stretch') dispatchInputDecision(dec);
        }
        handleVolumeKeyInput(['up', 'down', 'mute'].includes(raw.kind) ? raw.kind : 'up');
        // R83: a volume key can be the very first sensed input; the
        // disclosure follows it too (only when a reaction can show —
        // the after-reaction copy anchors to visible movement).
        if (volumeReactEnabled && !quietMode) noteFirstInputReaction();
        return;
      }
      const ev = inputBus.emit(raw);
      if (!ev) return;
      if (inputVocab) {
        const dec = inputVocab.decide(ev, inputSceneCtx());
        if (dispatchInputDecision(dec)) {
          noteFirstInputReaction(); // R61: disclosure follows first reaction
        }
        return;
      }
      const api = window.PetApp.inputEvents;
      const reaction = api.reactionFor(ev, {
        quiet: quietMode,
        napping: pet.state === 'nap',
        dragging: pet.isDragging || pet.isLifted,
        rhythmTier: ev.rhythmTier
      });
      if (!reaction) return;
      pet.idleTime = 0;
      emitPetEvent('input.reaction', { reaction, rhythmTier: ev.rhythmTier || null });
      noteFirstInputReaction(); // R61: disclosure follows first reaction
      wakeLoopNow();
    }

    function syncElectronGlobalInput(flag) {
      if (!IS_ELECTRON || !window.desktopPet || typeof window.desktopPet.setGlobalInputEnabled !== 'function') {
        return Promise.resolve({ ok: false, enabled: false, available: false, error: 'no-shell-bridge' });
      }
      return Promise.resolve(window.desktopPet.setGlobalInputEnabled(Boolean(flag)))
        .then((res) => {
          if (res && typeof res.available === 'boolean') globalInputAvailable = res.available;
          if (res && typeof res.running === 'boolean') globalInputRunning = res.running;
          if (res && 'suspended' in res) globalInputSuspended = res.suspended || null;
          globalInputError = (res && res.error) ? String(res.error) : '';
          return res || { ok: false, enabled: false, available: false };
        })
        .catch(() => ({ ok: false, enabled: false, available: false, error: 'ipc-failed' }));
    }

    // R61 first 60 seconds (planFirst60 in first-run.js): pet first,
    // first input reaction, then this one disclosure bubble, then the
    // optional naming/partner invite. Default ON must never be silent,
    // but it also must not interrogate before the pet has reacted:
    // armed with a 90s no-input fallback, pulled forward to 1.2s after
    // the first reaction. Replayable from Settings (replayHookDisclosure).
    let globalInputDisclosureTimer = null;
    let first60FailureTimer = null;
    let first60AutostartTimer = null;
    let first60Reacted = false;
    let autoLaunchOn = null; // null = shell has not reported / old shell
    function first60Timing(key, fallback) {
      const fr = window.PetApp.firstRun;
      const v = fr && fr.FIRST60_TIMING ? fr.FIRST60_TIMING[key] : null;
      return Number.isFinite(v) ? v : fallback;
    }
    function first60Text(key) {
      const fr = window.PetApp.firstRun;
      if (!fr) return '';
      const locale = window.PetApp.getUiLocale ? window.PetApp.getUiLocale() : 'zh';
      return fr.first60Copy(key, locale);
    }
    function maybeGlobalInputDisclosure(delayMs, reactedVariant) {
      if (!IS_ELECTRON || !globalInputEnabled) return;
      if (storage.get('globalInputDisclosed', false)) return;
      clearTimeout(globalInputDisclosureTimer);
      // R55 D2: only mark disclosed once the bubble actually shows;
      // quiet defers instead of swallowing the one-time notice.
      // R83: two copy variants (after-reaction anchor vs fallback),
      // localized via first60Text (was hardcoded zh), and gated on
      // the hook actually being available — a blocked hook gets the
      // failure disclosure instead of a sensing claim, and the
      // one-time flag stays unset so a later fixed hook still tells.
      globalInputDisclosureTimer = setTimeout(() => {
        globalInputDisclosureTimer = null;
        if (!started || !globalInputEnabled) return;
        if (globalInputAvailable === false) { maybeHookFailureDisclosure(); return; }
        if (quietMode || document.hidden) { maybeGlobalInputDisclosure(4000, false); return; }
        say(first60Text(reactedVariant ? 'hookDisclosureReacted' : 'hookDisclosure'), 8000, true);
        storage.set('globalInputDisclosed', true);
      }, delayMs === undefined ? first60Timing('disclosureFallbackMs', 90000) : delayMs);
    }
    function noteFirstInputReaction() {
      if (first60Reacted) return;
      first60Reacted = true;
      if (!storage.get('globalInputDisclosed', false)) {
        maybeGlobalInputDisclosure(first60Timing('disclosureAfterReactionMs', 1200), true);
      }
    }
    // Hook load failure (native module missing / blocked): say so once,
    // plainly, and keep accompanying. Never fake reactions, never die.
    function maybeHookFailureDisclosure() {
      if (!IS_ELECTRON || !globalInputEnabled) return;
      if (globalInputAvailable !== false) return;
      if (storage.get('globalInputFailureDisclosed', false)) return;
      if (first60FailureTimer) return;
      first60FailureTimer = setTimeout(() => {
        first60FailureTimer = null;
        if (!started || !globalInputEnabled || globalInputAvailable !== false) return;
        if (quietMode || document.hidden) { maybeHookFailureDisclosure(); return; }
        say(first60Text('hookFailure'), 6500, true);
        storage.set('globalInputFailureDisclosed', true);
      }, 2500);
    }
    // Autostart: default off, never asked on first launch. One bubble
    // on a later open day when the shell reports it off (planAutostartInvite).
    function maybeAutostartInvite() {
      const fr = window.PetApp.firstRun;
      if (!fr || first60AutostartTimer) return;
      first60AutostartTimer = setTimeout(() => {
        first60AutostartTimer = null;
        if (!started) return;
        const ok = fr.planAutostartInvite({
          isElectron: IS_ELECTRON,
          autoLaunchOn,
          inviteShown: Boolean(storage.get('first60AutostartInviteShown', false)),
          openDays: storage.get('dailyGreetingOpenDays', 0)
        });
        if (!ok) return;
        if (quietMode || document.hidden) { maybeAutostartInvite(); return; }
        say(first60Text('autostartInvite'), 6500, true);
        storage.set('first60AutostartInviteShown', true);
      }, first60Timing('autostartInviteDelayMs', 8000));
    }
    function refreshAutoLaunch() {
      if (!IS_ELECTRON || !window.desktopPet ||
          typeof window.desktopPet.getAutoLaunch !== 'function') return;
      Promise.resolve(window.desktopPet.getAutoLaunch()).then((res) => {
        autoLaunchOn = res && typeof res.openAtLogin === 'boolean' ? res.openAtLogin : null;
        emitPrefChange();
        maybeAutostartInvite();
      }).catch(() => { autoLaunchOn = null; });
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
        const isSweat = type === 'sweat';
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
          x: ox + (Math.random() - 0.5) * 36,
          y: oy + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * (type === 'dust' ? 95 : 48),
          vy: type === 'dust' ? -(25 + Math.random() * 45) : -(34 + Math.random() * 42),
          life: 0,
          maxLife: type === 'zzz' ? 1.8 : 1.0 + Math.random() * 0.45,
          alphaScale: (extra && Number.isFinite(extra.alphaScale)) ? extra.alphaScale : 1
        });
      }
    }

    function startNap(duration = 60, line = null, forceShow = false) {
      abortSpatial('suppress');
      clearBatch3Motion();
      pet.state = 'nap';
      pet.stateTimer = duration;
      zzzTimer = 0;
      if (director) director.emit('pet.nap.start');
      if (line) say(line, 2400, Boolean(forceShow));
      wakeLoopNow();
    }

    function wakeFromNap(opts) {
      inputAutoIdleSleep = false;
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
      // R3: behavior engine decides the line (pool/cooldown/caps); the
      // director still owns the reaction animation + say throttling.
      const bDecision = (
        name === 'tool.pomodoro.start' || name === 'tool.pomodoro.pause' ||
        name === 'tool.pomodoro.done' || name === 'tool.water.remind' ||
        name === 'tool.water.done' || name === 'tool.todo.done' ||
        name === 'sys.chime.hour'
      ) ? behaviorEventDecision(name, p) : null;
      const res = director.emit(name, p);
      if (!res || !res.accepted) {
        // Pomodoro start/pause have no director reaction; the engine
        // line (or the tool fallback line) is the whole feedback.
        if (name === 'tool.pomodoro.start' || name === 'tool.pomodoro.pause') {
          pet.idleTime = 0;
          if (name === 'tool.pomodoro.start') {
            spawnParticles('star', prefersReducedMotion ? 1 : 3, pet.x, pet.y - getSpriteSize() * 0.82);
          }
          if (!quietMode) {
            // Sleep-guard pause carries its own line; pool must not override.
            if (p.reason === 'sleep' && p.line) say(p.line, p.duration || 3200, true);
            else if (bDecision && bDecision.speech) say(bDecision.speech.text, bDecision.speech.durationMs, true);
            else if (p.line) say(p.line, p.duration || 2600, true);
          }
          wakeLoopNow();
          return { accepted: true, behavior: bDecision ? bDecision.behaviorId : null };
        }
        return res || { accepted: false };
      }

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
        if (res.sayAllowed && bDecision && bDecision.speech) {
          say(bDecision.speech.text, bDecision.speech.durationMs);
        } else if (res.sayAllowed && p.line) {
          say(p.line, p.duration || 3000);
        }
      } else if (name === 'sys.volume.change') {
        pet.idleTime = 0;
        spawnParticles('twinkleStar', prefersReducedMotion ? 1 : 2, pet.x, pet.y - sz * 0.88);
        // SFX preview already played by handleVolumeKey linkage.
      } else if (name === 'cursor.nearby.pat') {
        pet.idleTime = 0;
        if (res.patDir) pet.dir = res.patDir;
        spawnParticles('star', prefersReducedMotion ? 1 : 3, pet.x + pet.dir * sz * 0.32, pet.y - sz * 0.45);
        if (!quietMode && audio && typeof audio.pat === 'function') audio.pat();
      }
      wakeLoopNow();
      return res;
    }

    function spawnFood(kind, x, y, depth) {
      if (foods.length >= MAX_FOOD_QUEUE) {
        say('零食已经堆满啦，等我吃完再喂吧~', 2000, true);
        return false;
      }
      const fx = Math.min(Math.max(x, 60), W - 60);
      const fy = Math.min(Math.max(y, 60), getNearGroundY() - 24);
      // R68: food lands on the pet's row; spawn height is animation,
      // not a floor row (was depthAtY(fy+12): ~0.2 depth too far).
      const fDepth = depth !== undefined ? ground25.clampDepth(depth) : petDepth;
      foods.push({ kind, x: fx, y: fy, vy: 0, eaten: false, depth: fDepth });
      if (!quietMode) audio.pop();
      if (pet.state === 'nap') {
        wakeFromNap({ immediate: true });
      }
      if (kind === 'apple') say('哇！是脆脆的红苹果！', 2200);
      else if (kind === 'bamboo') say('哇！鲜嫩的小竹笋！', 2200);
      else say('哇！好吃的来啦！', 2200);
      wakeLoopNow();
      return true;
    }

    function triggerAction(actionId, duration = 1.4, particle = 'star', line = null, sfx = 'pop') {
      abortSpatial('poke');
      clearBatch3Motion();
      if (pet.state === 'nap') wakeFromNap({ immediate: true });
      pet.state = actionId;
      pet.stateTimer = duration;
      pet.idleTime = 0;
      // R77 anticipation: driven coil to sy 0.92/sx 1.06 peaking at
      // 110ms (§6.2 panda column; the old spring impulse peaked at
      // 69ms, faster than the cat's 80ms coil — weight倒挂). Jump
      // takeoff waits for the coil, like the cat's crouch.
      if (!prefersReducedMotion && !isBoneChar()) {
        startDrivenSquash(1.06, 0.92, ANTICIPATION_SEC);
      }
      if (particle) spawnParticles(particle, 4);
      const sfxId = sfx === 'pop' && actionId === 'salute' ? 'salute'
        : sfx === 'pop' && actionId === 'dance' ? 'star' : sfx;
      if (!quietMode && sfxId && typeof audio[sfxId] === 'function') audio[sfxId]();
      // 2.5D hop: parabola above depth ground; shadow separates.
      // R75 depth law: vy AND gravity scale by k (see ground25), so
      // apex/body ~0.83 and air time ~0.83s at every depth, matching
      // the bone cat. Headroom caps apex below the window top.
      if (actionId === 'jump' && !isBoneChar() && !quietMode &&
          !pet.isDragging && !pet.isLifted && pet.y >= getGroundY() - 0.5) {
        if (prefersReducedMotion) {
          const jp = ground25.jumpPhysicsAt(petDepth, userScale,
            getGroundY() - getSpriteSize() - 8);
          pet.vy = -jp.takeoffVy; airborneFromDrag = false; // R82 autonomous jump
          airGravity = jp.gravity;
          pet.vx = pet.dir * 60 * jp.effectiveScale;
          pet.bounceCount = 0;
        } else {
          pendingJumpT = ANTICIPATION_SEC; // coil first, then launch
        }
      }
      if (isBoneChar() && ensureBoneCat()) {
        if (actionId === 'meow') { boneCat.meow(); boneCat.tap(); }
        else if (actionId === 'salute') boneCat.headTilt(pet.dir);
        else if (actionId === 'jump') boneCat.jump(pet.dir);
        else if (actionId === 'roll') boneCat.roll(pet.dir);
      }
      if (line) say(line, 2800);
      wakeLoopNow();
    }

    // === R1 spatial play pack (climb / hang / sit-edge / paw prints / tumbleweed) ===
    function fillSpatialEnv(summoned) {
      spatialEnv.W = W;
      spatialEnv.H = H;
      // R68: tricks run on the pet's current depth row, not the near
      // edge — env ground/sprite size must match the depth law or the
      // pet lands floating/sunk relative to its shadow after a trick.
      spatialEnv.groundY = getGroundY();
      spatialEnv.sz = getSpriteSize();
      spatialEnv.petX = pet.x;
      spatialEnv.petY = pet.y;
      spatialEnv.quiet = quietMode;
      spatialEnv.focus = focusMode;
      spatialEnv.dragging = pet.isDragging;
      spatialEnv.lifted = pet.isLifted;
      spatialEnv.nap = pet.state === 'nap';
      spatialEnv.hidden = Boolean(document.hidden);
      spatialEnv.panelOpen = Boolean(panel && !panel.classList.contains('hidden'));
      spatialEnv.menuOpen = Boolean(ctxMenu && !ctxMenu.classList.contains('hidden'));
      spatialEnv.follow = followCursorEnabled;
      spatialEnv.foodPresent = foods.length > 0;
      spatialEnv.gestureBusy = Boolean(director && director.getGestureState() !== 'idle');
      spatialEnv.poseBusy = Boolean(pet.pose && (pet.pose.reaction || pet.pose.idleVariant));
      spatialEnv.reducedMotion = prefersReducedMotion;
      spatialEnv.lazy = activeChar.id === 'pixel-cat'; // 橘子懒版
      spatialEnv.summoned = Boolean(summoned);
      return spatialEnv;
    }

    function clearSpatialMirror() {
      pet.spatialKind = '';
      pet.spatialPhase = 'none';
      pet.spatialBeat = 0;
      pet.spatialLegSwing = 0;
      pet.spatialHatRisk = 0;
      pet.spatialLazySleep = false;
      pet.renderRot = 0;
      spatialWeed = null;
      spatialPetFree = false;
      spatialSquashX = null;
      spatialSquashY = null;
    }

    function startSpatial(kind, summoned) {
      if (!spatial || !director) return false;
      if (spatial.isActive()) {
        if (summoned) say('正忙着呢，等我玩完这一轮~', 2000, true);
        return false;
      }
      if (quietMode || focusMode) {
        if (summoned) {
          say(quietMode ? '安静模式中，先关掉再陪我玩~' : '专注中，先把手头的事做完~', 2400, true);
        }
        return false;
      }
      if (pet.state === 'nap') wakeFromNap({ immediate: true });
      // R68: no depth teleport — the trick plays where the pet stands.
      pet.y = getGroundY();
      const env = fillSpatialEnv(summoned);
      // A summoned trick may interrupt walk/idle, never drag/lift/food.
      env.poseBusy = false;
      if (!spatial.start(kind, env, { summoned: Boolean(summoned) })) {
        if (summoned) say('现在还玩不了这个，换个时机试试~', 2200, true);
        return false;
      }
      const res = director.emit('pet.spatial.start', {
        kind, phase: spatial.getPhase(), side: pet.x <= W / 2 ? -1 : 1
      });
      if (!res || !res.accepted) {
        spatial.reset(); // director priority said no; no cooldown consumed
        return false;
      }
      clearBatch3Motion();
      approachTargetX = null; approachTargetDepth = null;
      followWalkActive = false;
      pet.idleTime = 0;
      pet.vx = 0;
      pet.vy = 0;
      pet.bounceCount = 0;
      wakeLoopNow();
      return true;
    }

    function tryAutonomousSpatial() {
      if (!spatial || !director) return false;
      const env = fillSpatialEnv(false);
      const kind = spatial.rollKind(env);
      if (!kind) return false;
      return startSpatial(kind, false);
    }

    // Ambient interruptions (quiet/focus/food/hidden) degrade an
    // airborne trick to a controlled slide; user grabs cancel outright and
    // engine gravity owns the fall. See spatial-play abort().
    function abortSpatial(reason) {
      if (!spatial || !spatial.isActive()) {
        clearSpatialMirror();
        return;
      }
      const res = spatial.abort(reason, fillSpatialEnv(false));
      if (res.mode === 'slide' || res.mode === 'weed-exit') {
        spatialPetFree = res.mode === 'weed-exit';
        wakeLoopNow();
        return; // sequence continues; director slot ends with it
      }
      if (director) director.emit('pet.spatial.end');
      clearSpatialMirror();
      if (res.mode === 'drop' && !pet.isDragging && !pet.isLifted) {
        pet.vx = Number(res.vx) || 0;
        pet.vy = Math.max(0, pet.vy);
        airGravity = 1550; // spatial hand-back fall: reference gravity
        airborneFromDrag = false;
        pet.bounceCount = 0;
        pet.state = 'idle';
        pet.stateTimer = 2.5;
      } else if (pet.y >= getGroundY() - 0.5 &&
          (pet.state === 'climb' || pet.state === 'pounce')) {
        pet.state = 'idle';
        pet.stateTimer = 2.5;
      }
      pet.idleTime = 0;
      wakeLoopNow();
    }

    function handleSpatialEvents(events, groundY, sz) {
      const lazy = activeChar.id === 'pixel-cat';
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'climb-start') {
          say(lazy ? '喵…墙好高，爬一半也算我赢…' : '看我的！这面墙今天必须征服', 2600);
        } else if (ev.type === 'perch') {
          if (Math.random() < 0.55) say(lazy ? '歇会儿…风景还行，就是有点高' : '高处风景不错，就是腿有点抖…', 2400);
        } else if (ev.type === 'hang') {
          say(lazy ? '挂住啦…帽子你别掉，爪子你争气' : '挂住啦！帽子你别掉——', 2600);
          spawnParticles('star', prefersReducedMotion ? 1 : 3, pet.x, pet.y - sz * 0.9);
        } else if (ev.type === 'slip') {
          spawnParticles('sweat', 2, pet.x + pet.dir * 18, pet.y - sz * 0.82);
          say('爪子爪子爪子——！', 1600);
        } else if (ev.type === 'giveup') {
          say('喵，爬到这里已经很努力了…滑下去歇着', 2600);
        } else if (ev.type === 'land') {
          const impact = Number(ev.impactVy) || 0;
          const amt = (prefersReducedMotion ? 0.35 : 1) *
            Math.min(0.2, 0.06 + impact / 1400);
          applySquash(1 + amt, 1 - amt * 0.85);
          if (director && impact > 90) {
            director.emit('pet.hat.impulse', {
              strength: Math.min(0.8, impact / 320), reducedMotion: prefersReducedMotion
            });
          }
          spawnParticles('dust', prefersReducedMotion ? 2 : 4, pet.x, groundY - 4);
          if (!quietMode && impact > 150 && audio && typeof audio.land === 'function') audio.land();
          const napPending = director && director.pose && director.pose.napPhase !== 'awake';
          pet.state = napPending ? 'nap' : 'idle';
          pet.stateTimer = napPending ? Math.max(pet.stateTimer, 30) : 2.5 + Math.random() * 2;
          pet.idleTime = 0;
        } else if (ev.type === 'sit') {
          say(lazy ? '坐边边晃晃腿…晃着晃着就困了' : '坐边边晃晃腿，看你干活~', 2600);
        } else if (ev.type === 'sleep') {
          spawnParticles('zzz', 1, pet.x + pet.dir * 16, pet.y - sz * 0.72);
        } else if (ev.type === 'weed-spawn') {
          say('风滚草来啦！西部追逐开始！', 2400);
        } else if (ev.type === 'catch') {
          spawnParticles('heart', prefersReducedMotion ? 2 : 5);
          if (!prefersReducedMotion) spawnParticles('confetti', 6, pet.x, pet.y - sz * 0.7);
          if (!quietMode && audio && typeof audio.happy === 'function') audio.happy();
          say(lazy ? '抓到啦…抱住滚一圈，累死喵了' : '抓到啦！抱住滚一圈~', 2600);
        } else if (ev.type === 'miss') {
          spawnParticles('sweat', 2, pet.x + pet.dir * 16, pet.y - sz * 0.8);
          say(lazy ? '没抓到…算了，它跑它的，我歇我的' : '差一点点！它跑得比我还快…', 2400);
        } else if (ev.type === 'escape') {
          say('让它跑了…下次一定抓到！', 2200);
        } else if (ev.type === 'drop') {
          pet.vx = Number(ev.vx) || 0;
          pet.vy = 0;
          airGravity = 1550; // spatial hand-back fall: reference gravity
        airborneFromDrag = false;
          pet.bounceCount = 0;
          pet.state = (director && director.pose && director.pose.napPhase !== 'awake') ? 'nap' : 'idle';
          pet.stateTimer = 2.5;
          pet.idleTime = 0;
        }
      }
    }

    // Tick the spatial machine before the director so the merged pose and
    // the pet position agree within the same frame. Also decays cooldowns
    // and the paw-print pool while no trick is running.
    function stepSpatial(dt, groundY, sz) {
      if (pawPrints) pawPrints.step(dt);
      if (!spatial) return;
      if (spatial.isActive()) {
        // Mid-run suppression: ambient locks degrade to slide/weed-exit,
        // user control cancels. Panel/menu opening does not interrupt.
        if (pet.isDragging || pet.isLifted) {
          abortSpatial('drag');
        } else if (quietMode || focusMode || document.hidden) {
          abortSpatial('suppress');
        } else if (foods.length > 0 && !spatialPetFree &&
            spatial.getPhase() !== 'slideDown' && spatial.getPhase() !== 'weedExit') {
          abortSpatial('food');
        }
      }
      const out = spatial.tick(dt, fillSpatialEnv(false));
      spatialWeed = out.weed || null;
      spatialPetFree = Boolean(out.petFree);
      if (out.events.length > 0) handleSpatialEvents(out.events, groundY, sz);
      if (!out.active) {
        if (pet.spatialKind || spatialWeed) {
          if (director) director.emit('pet.spatial.end');
          if ((pet.state === 'climb' || pet.state === 'pounce') &&
              pet.y >= groundY - 0.5) {
            pet.state = 'idle';
            pet.stateTimer = 2.5;
          }
        }
        clearSpatialMirror();
        return;
      }
      if (!out.petFree) {
        pet.x = out.x;
        pet.y = out.y;
        pet.dir = out.dir;
        pet.state = out.petState;
        pet.idleTime = 0;
        pet.spatialKind = out.kind;
        pet.spatialPhase = out.phase;
        pet.spatialSide = out.pose.side;
        pet.spatialBeat = out.pose.beat;
        pet.spatialLegSwing = out.pose.legSwing;
        pet.spatialHatRisk = out.pose.hatRisk;
        pet.spatialLazySleep = out.pose.lazySleep;
        pet.renderRot = out.pose.rot;
        spatialSquashX = out.pose.squashX;
        spatialSquashY = out.pose.squashY;
        if (director) {
          director.emit('pet.spatial.pose', {
            phase: out.phase, side: out.pose.side, beat: out.pose.beat,
            sway: out.pose.sway, legSwing: out.pose.legSwing,
            hatRisk: out.pose.hatRisk, lazySleep: out.pose.lazySleep
          });
        }
        if (out.pose.lazySleep) {
          zzzTimer += dt;
          if (zzzTimer > 1.5) {
            zzzTimer = 0;
            spawnParticles('zzz', 1, pet.x + pet.dir * 16, pet.y - sz * 0.72);
          }
        }
      } else {
        pet.spatialKind = '';
        pet.spatialPhase = 'none';
        pet.renderRot = 0;
        spatialSquashX = null;
        spatialSquashY = null;
      }
    }

    function maybeSpawnPawPrint(groundY) {
      if (!pawPrints || quietMode) return;
      const grounded = pet.y >= groundY - 0.5;
      const walking = pet.state === 'walk' ||
        (pet.state === 'eat' && pet.targetFood && Math.abs(pet.x - pet.targetFood.x) > 36);
      if (!grounded || !walking) { lastPawX = null; return; }
      const cfg = spatialApi.CONFIG;
      const spacing = prefersReducedMotion ? cfg.pawSpacingReducedPx : cfg.pawSpacingPx;
      if (lastPawX === null) { lastPawX = pet.x; return; }
      if (Math.abs(pet.x - lastPawX) < spacing) return;
      lastPawX = pet.x;
      lastPawSide = lastPawSide > 0 ? -1 : 1;
      pawPrints.add(
        pet.x - pet.dir * 8,
        groundY - 3 + lastPawSide * 2,
        pet.dir, lastPawSide,
        prefersReducedMotion ? cfg.pawLifeReducedSec : cfg.pawLifeSec,
        prefersReducedMotion ? cfg.pawMaxReduced : cfg.pawMax
      );
    }

    let shadowSprite = null;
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

    // Soft natural elliptical ground shadow using cached radial sprite (zero per-frame gradient alloc)
    function drawSoftGroundShadow(cx, groundY, sz, heightAbove) {
      if (!showShadow) return;
      // Shadow glued to depth ground line; height only shrinks/fades it.
      const sh = ground25.shadowAt(petDepth, heightAbove, getBaseSpriteSize());
      const rx = sh.rx, ry = sh.ry, sy = groundY - ry * 0.7;

      ctx.save();
      ctx.globalAlpha = sh.alpha;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(getShadowSprite(), cx - rx, sy - ry, rx * 2, ry * 2);
      ctx.restore();
    }

    // R1: fading pixel paw print (main pad + three toes), alpha stepped
    // by the pool so the fade reads as pixel-art, not a smooth gradient.
    function drawPawPrints(petGroundY, front) {
      if (!pawPrints || pawPrints.count() === 0) return;
      ctx.save();
      ctx.fillStyle = '#8e5329'; // cowboy hat tone
      const list = pawPrints.list;
      const plane = getPlane();
      for (let i = 0; i < list.length; i++) {
        const pr = list[i];
        // Depth sort: prints far of the pet draw under it, near prints over.
        if (petGroundY !== undefined && (pr.y > petGroundY) !== Boolean(front)) continue;
        ctx.globalAlpha = pr.alpha;
        const k = ground25.scaleAt(ground25.depthAtY(pr.y, plane));
        const ox = Math.round(pr.x), oy = Math.round(pr.y), d = pr.dir;
        const u = Math.max(1, Math.round(3 * k));
        ctx.fillRect(ox - u, oy - 1, u * 2 + 1, Math.max(1, Math.round(3 * k)));
        ctx.fillRect(ox + d * 4 * k - 1, oy - 4 * k, u, u);
        ctx.fillRect(ox + d * 1 * k - 1, oy - 5 * k, u, u);
        ctx.fillRect(ox - d * 3 * k - 1, oy - 4 * k, u, u);
      }
      ctx.restore();
    }

    // R1: pixel tumbleweed — rim dashes + spokes rotating around its hub,
    // drawn with rects only so it stays crisp at any scale.
    function drawTumbleweed(weed) {
      if (!weed || weed.alpha <= 0) return;
      const r = weed.r;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, weed.alpha));
      ctx.translate(Math.round(weed.x), Math.round(weed.y));
      ctx.rotate(weed.rot);
      const rim = '#b97440';   // hat highlight tone
      const spoke = '#8e5329'; // hat tone
      const hi = '#f2b872';    // tail stripe tone
      ctx.fillStyle = rim;
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const rr = r * (i % 2 === 0 ? 1 : 0.86);
        ctx.fillRect(Math.round(Math.cos(a) * rr) - 2, Math.round(Math.sin(a) * rr) - 2, 4, 4);
      }
      ctx.fillStyle = spoke;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        for (let t = 0.25; t <= 0.92; t += 0.22) {
          ctx.fillRect(Math.round(Math.cos(a) * r * t) - 1, Math.round(Math.sin(a) * r * t) - 1, 3, 3);
        }
      }
      ctx.fillStyle = hi;
      ctx.fillRect(-3, -3, 5, 5);
      ctx.fillStyle = spoke;
      ctx.fillRect(-1, -1, 3, 3);
      ctx.restore();
    }

    // R1 contact cues: a thin shadow strip where the body presses the
    // wall, and grip straps from the top edge to the raised paws while
    // hanging (front-facing sprite arms cannot reach y=0 on their own).
    // Restrained single-tone pixel rects from the character palette.
    function drawSpatialContactCues(sz) {
      const phase = pet.spatialPhase;
      if (!pet.spatialKind) return;
      ctx.save();
      if (phase === 'climbUp' || phase === 'climbTop' || phase === 'slideDown' || phase === 'perch') {
        ctx.fillStyle = 'rgba(43, 24, 16, 0.20)';
        const x = pet.spatialSide < 0 ? 0 : W - 3;
        ctx.fillRect(x, Math.max(0, Math.round(pet.y - sz * 0.92)), 3, Math.round(sz * 0.92));
      } else if (phase === 'hang' || phase === 'slip') {
        const armOff = sz * 0.19;
        const armW = Math.max(6, Math.round(sz * 0.045));
        const pawY = Math.round(pet.y - sz * 0.62);
        for (let i = -1; i <= 1; i += 2) {
          const ax = Math.round(pet.x + i * armOff - armW / 2);
          const slipped = phase === 'slip' && i === pet.dir;
          const len = slipped ? Math.round(pawY * 0.35) : pawY;
          ctx.fillStyle = '#352018';
          ctx.fillRect(ax, 0, armW, Math.max(0, len));
          ctx.fillStyle = '#fff7eb';
          ctx.fillRect(ax, 0, armW, 4); // paw pad gripping the edge
        }
      }
      ctx.restore();
    }

    function enterLiftedFromGesture() {
      const sz = getSpriteSize();
      let headTopOffset = Math.round(sz * 0.82);
      if (window.PetApp.spriteRenderer && typeof window.PetApp.spriteRenderer.getHitBounds === 'function') {
        const b = window.PetApp.spriteRenderer.getHitBounds(activeChar, pet, userScale * getDepthScale());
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
      // R82 drag-lift performance gate (action-system drag channel):
      // hang side chosen now, pop/speech muted when the show is off.
      if (pointerPartner) pointerPartner.beginDrag(pointerX, pet.x, W);
      if (partnerGate('drag-lift') && partnerDragShow()) {
        audio.pop();
        const pickupSpeech = behaviorInteractionSpeech('pickup', 0);
        if (pickupSpeech) say(pickupSpeech.text, pickupSpeech.durationMs, true);
      }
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
        petVDepth = Math.max(-0.7, Math.min(0.7, pet.vy / getPlane().spanY));
        pet.vy = Math.max(0, Math.min(LIFT_THROW_MAX_VY, pet.vy * 0.25));
        airGravity = 1550; // user throw: screen velocity, reference gravity
        airborneFromDrag = true; // R82 bounce gate scope
        if (pet.state === 'drag' && pet.y >= getGroundY() - 0.5) {
          pet.state = 'idle';
          pet.stateTimer = 2.0;
        }
        setStageCursor('default');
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
    const directorTickCtx = { reducedMotion: false, blockLift: false, petState: 'idle', vx: 0, vy: 0, animTime: 0, dir: 1, lazy: false, speed: 0 }; // R20 expression signals (mood/energy/focus set per tick)
    // R14 gait speed tracker (duo/mischief/spatial bypass pet.vx).
    const gaitTracker = window.PetApp.gait ? window.PetApp.gait.createSpeedTracker() : null;
    const idleVariantOpts = { idleSec: 0, hour: 12 };
    const hatImpulsePayload = { strength: 0, reducedMotion: false };
    const zzzAlphaExtra = { alphaScale: 1 };

    function tryDetectNearbyPat(nowMs) {
      if (!director || quietMode || focusMode || pet.isDragging || pet.isLifted) return false;
      if (pet.state !== 'idle' || dodgeMotion || spatialOwnsPet() || director.getGestureState() !== 'idle') return false;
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
      if (pointerPartner) pointerPartner.update(dt); // R71 marker aging
      // R59: typing-stop + idle timeline poll (4Hz is plenty; the
      // vocab engine owns last-input time and stage transitions).
      if (inputVocab && started && !document.hidden) {
        inputPollAccumSec += dt;
        if (inputPollAccumSec >= 0.25) {
          inputPollAccumSec = 0;
          dispatchInputDecision(inputVocab.poll(Date.now(), inputSceneCtx()));
        }
      }
      const groundY = getGroundY();
      const sz = getSpriteSize();
      pet.depth = petDepth; pet.depthDir = petDepthDir;
      const nowMs = performance.now();
      pet.animTime += dt;
      // R77 jump coil: launch when the anticipation envelope peaks;
      // any interruption (drag/quiet/state change) cancels cleanly.
      if (pendingJumpT > 0) {
        pendingJumpT -= dt;
        if (pendingJumpT <= 0) {
          pendingJumpT = 0;
          if (!isBoneChar() && !quietMode && !pet.isDragging && !pet.isLifted &&
              pet.state === 'jump' && pet.y >= getGroundY() - 0.5) {
            const jp = ground25.jumpPhysicsAt(petDepth, userScale,
              getGroundY() - getSpriteSize() - 8);
            pet.vy = -jp.takeoffVy; airborneFromDrag = false; // R82 autonomous jump
            airGravity = jp.gravity;
            pet.vx = pet.dir * 60 * jp.effectiveScale;
            pet.bounceCount = 0;
          }
        }
      }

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
          !pet.isDragging &&
          !pet.isLifted &&
          (pet.state === 'idle' || pet.state === 'walk' || pet.state === 'climb');
        if (canGaze) {
          const dx = pointerX - pet.x;
          const dy = pointerY - (pet.y - sz * 0.55);
          const gazeR = director.config.gazeRadius;
          if (Math.hypot(dx, dy) < gazeR) {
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

        stepSpatial(dt, groundY, sz);
        const prevGesture = director.getGestureState();
        directorTickCtx.reducedMotion = prefersReducedMotion;
        directorTickCtx.blockLift = quietMode;
        directorTickCtx.petState = pet.state;
        directorTickCtx.vx = pet.vx;
        directorTickCtx.vy = pet.vy;
        directorTickCtx.animTime = pet.animTime;
        directorTickCtx.dir = pet.dir;
        directorTickCtx.lazy = Boolean(activeChar && activeChar.id === 'pixel-cat');
        // R14 ground speed (known exact + measured; director gates state).
        const measuredSpeed = gaitTracker ? gaitTracker.sample(pet.x, dt) : 0;
        let knownSpeed = 0;
        if (pet.state === 'walk') knownSpeed = followWalkActive ? followWalkSpeed : 66;
        else if (pet.state === 'eat' && pet.targetFood &&
          Math.abs(pet.x - pet.targetFood.x) > 34) knownSpeed = 135;
        directorTickCtx.speed = Math.max(knownSpeed,
          (pet.state === 'walk' || knownSpeed > 0) ? measuredSpeed : 0);
        directorTickCtx.townTailEmotion = '';
        directorTickCtx.mood = 60; directorTickCtx.energy = 60; directorTickCtx.focus = focusMode;
        director.tick(dt, directorTickCtx);
        if (prevGesture === 'pending' && director.getGestureState() === 'lifted') {
          clearBatch3Motion();
          enterLiftedFromGesture();
        }
        pet.pose = director.pose;
        if (boneCat && isBoneChar() && pet.pose && pet.pose.expression) {
          boneCat.setExpression(pet.pose.expression);
        }

        // Consume curious stare approach request (2 small steps toward cursor, clamped & never in cursor's face)
        const approachReq = typeof director.consumePendingApproach === 'function' ? director.consumePendingApproach() : null;
        if (
          approachReq &&
          !quietMode &&
          !focusMode &&
          !pet.isDragging &&
          !pet.isLifted &&
          !dodgeMotion &&
          !spatialOwnsPet() &&
          pet.state === 'idle' &&
          director.getGestureState() === 'idle'
        ) {
          const margin = Math.max(58, sz * 0.45);
          const lo = Math.min(margin, W * 0.5);
          const hi = Math.max(lo, W - margin);
          const nextTarget = Math.min(Math.max(pet.x + approachReq.dir * approachReq.stepDist, lo), hi);
          if (Math.abs(nextTarget - pet.x) >= 6) {
            approachTargetX = nextTarget;
            approachTargetDepth = petDepth;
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

      // Continuous blink envelope (close/hold/open eased, secondary-motion);
      // isBlinking kept as derived compat flag for older consumers.
      const SMblink = window.PetApp && window.PetApp.secondaryMotion;
      if (pet.blinkPhase >= 0) {
        pet.blinkPhase += dt;
        const total = SMblink ? SMblink.blinkTotalDur() : 0.225;
        if (pet.blinkPhase >= total) {
          pet.blinkPhase = -1;
          pet.blink01 = 0;
          pet.blinkTimer = 2.2 + Math.random() * 3.2;
        } else {
          pet.blink01 = SMblink ? SMblink.blinkEnvelope(pet.blinkPhase) : 1;
        }
      } else {
        pet.blink01 = 0;
        pet.blinkTimer -= dt;
        if (pet.blinkTimer <= 0) pet.blinkPhase = 0;
      }
      pet.isBlinking = pet.blink01 > 0.5;

      pet.hatLagY *= Math.exp(-dt * 10);

      for (let i = foods.length - 1; i >= 0; i--) {
        const f = foods[i];
        const fGroundY = ground25.groundYAt(f.depth !== undefined ? f.depth : petDepth, getPlane());
        if (f.y < fGroundY - 12) {
          f.vy += 900 * dt;
          f.y += f.vy * dt;
          if (f.y >= fGroundY - 12) {
            f.y = fGroundY - 12;
            f.vy = 0;
          }
        }
      }

      // Priority: food only claims pet from interruptible ground states (never interrupts drag/pending-hold/airborne/actions)
      const isPointerPending = Boolean(director && director.getGestureState() === 'pending');
      const isAirborne = pet.y < groundY || pet.vy < 0;
      const canChaseFood = !pet.isDragging && !isPointerPending && !isAirborne
        && !spatialOwnsPet()
        && (pet.state === 'idle' || pet.state === 'walk' || pet.state === 'nap');
      if (canChaseFood && foods.length > 0) {
        if (pet.state === 'nap') wakeFromNap({ immediate: true });
        pet.targetFood = foods[0];
        pet.state = 'eat';
        pet.eatTimer = 0;
      }

      const boneOwns = stepBoneCat(dt, groundY);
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
          const minLiftY = Math.max(90, Math.min(liftHeadAnchorOffset, getNearGroundY() - 12));
          const maxLiftY = Math.max(minLiftY, getNearGroundY() - 10);
          const targetX = Math.min(Math.max(
            pointerX + partnerHangOffset(dt), 55), W - 55);
          const targetY = Math.min(Math.max(pointerY + liftHeadAnchorOffset, minLiftY), maxLiftY);
          const follow = 1 - Math.exp(-dt * 22);
          pet.x += (targetX - pet.x) * follow;
          pet.y += (targetY - pet.y) * follow;
        }
        // Carrying the pet up/down the screen carries it far/near.
        setPetDepth(ground25.depthAtY(pet.y, getPlane()));
        if (performance.now() - pet.lastDragTime > 30) {
          const dragDecay = Math.exp(-dt * 12);
          pet.vx *= dragDecay;
          pet.vy *= dragDecay;
        }
        pet.hatLagY = Math.max(-2, Math.min(2, -pet.vy * 0.003));
      } else if (boneOwns) {
        // R65: bone-cat motion system owns position (chase/yarn).
      } else if (spatialOwnsPet()) {
        // R1: position/state owned by stepSpatial above (climb/hang/sit/
        // chase). Drop/land hand back to gravity + squash spring below.
        pet.vx = 0;
        pet.vy = 0;
      } else if (isAirborne) {
        // Parabola in height, drift in depth when thrown far/near.
        if (petVDepth !== 0) {
          setPetDepth(petDepth + petVDepth * dt);
          petVDepth *= Math.exp(-dt * 1.6);
          if (Math.abs(petVDepth) < 0.01) petVDepth = 0;
        }
        pet.vy += airGravity * dt;
        pet.x += pet.vx * dt;
        pet.y += pet.vy * dt;
        // hatLag is in local (pre-scale) units: judge vy in reference
        // units or a far jump barely moves the hat and a huge near
        // one pins it for the whole flight.
        pet.hatLagY = Math.max(-2.5, Math.min(2,
          -pet.vy / (airGravity / 1550) * 0.004));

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

        if (pet.y >= getGroundY()) {
          pet.y = getGroundY(); petVDepth = 0;
          const impactVy = Math.abs(pet.vy);
          // R75: squash/sfx/dust/bounce thresholds were tuned at k=1.
          // Autonomous jumps land at 640*k; normalize by the gravity
          // actually flown so every depth lands alike. Throws fly at
          // reference gravity (velScale 1) and stay screen-judged.
          const normImpact = ground25.normalizeImpact(impactVy, airGravity);
          if (normImpact >= LAND_MIN_IMPACT_VY) {
            const u = Math.min(1, (normImpact - LAND_MIN_IMPACT_VY) / 1120);
            const rawAmt = 0.05 + 0.27 * Math.pow(u, 0.75);
            const amt = prefersReducedMotion ? rawAmt * 0.35 : rawAmt;
            const sx = clampSquash(1 + amt);
            // R77: peak squash reached over 90ms from the current
            // (air-stretched) squash; damping overlay from touchdown.
            if (prefersReducedMotion) applySquash(sx, 1 / sx);
            else startDrivenSquash(sx, 1 / sx, LAND_ATTACK_SEC);
            landDampT = LAND_DAMPING_SEC;
            contactSquashApplied = true;
          }
          if (director && normImpact >= 200) {
            hatImpulsePayload.strength = Math.min(1, normImpact / 700);
            hatImpulsePayload.reducedMotion = prefersReducedMotion;
            director.emit('pet.hat.impulse', hatImpulsePayload);
          }
          if (normImpact >= 150) {
            let dustCount = Math.min(10, Math.max(2, Math.round((normImpact - 100) / 110)));
            if (prefersReducedMotion) dustCount = Math.min(3, dustCount);
            spawnParticles('dust', dustCount, pet.x, groundY - 4);
          }
          if (!quietMode && normImpact >= LAND_SFX_MIN_VY && (pet.bounceCount === 0 || normImpact >= LAND_SFX_REPEAT_MIN_VY)) {
            audio.land();
          }

          let reboundVy = 0;
          // R82 drag-drop gate, scoped to drag landings only: partner
          // drag-off / quiet = plain landing (squash physics stays);
          // autonomous jump/spatial landings keep companion bounce.
          // Evaluated at landing time, so mid-air toggles count.
          const dragShow = !airborneFromDrag ||
            (partnerGate('drag-drop') && partnerDragShow());
          if (dragShow && !prefersReducedMotion && normImpact >= LAND_BOUNCE_MIN_VY && pet.bounceCount < LAND_MAX_BOUNCES) {
            const t = Math.min(1, (normImpact - LAND_BOUNCE_MIN_VY) / 1100);
            const restitution = 0.42 - 0.14 * t;
            const candidate = impactVy * restitution;
            // Screen floor: a proportional rebound under ~90px/s is a
            // few px of jitter, not a bounce worth extra air time.
            if (candidate >= Math.max(90, LAND_MIN_REBOUND_VY * (airGravity / 1550))) {
              reboundVy = candidate;
            }
          }

          if (reboundVy > 0) {
            pet.vy = -reboundVy;
            pet.vx *= 0.72;
            pet.bounceCount += 1;
          } else {
            pet.vy = 0;
            airGravity = 1550;
            airborneFromDrag = false; // R82: no stale gate scope
            if (pointerPartner) pointerPartner.endDrag();
            pet.vx *= 0.4;
            pet.bounceCount = 0;
            if (pet.state === 'drag') {
              pet.state = 'idle';
              pet.stateTimer = 2.5;
            }
          }
        }
      } else {
        pet.y = getGroundY();
        pet.vy = 0;
        petVDepth = 0; // R68: downward throw lands here; no stale drift
        pet.bounceCount = 0;
        pet.vx *= Math.pow(0.05, dt);
        if (pet.state === 'drag') {
          pet.state = 'idle';
          pet.stateTimer = 2.5;
        }

        // Follow-cursor mode: steer toward stand-off target; suppressed by
        // quiet/focus/drag/lift/nap/eat/dodge (see cursor-follow).
        let followSteer = null;
        if (cursorFollow && !cursorFollow.followSuppressed({
          enabled: isFollowing(), quiet: quietMode, focus: focusMode,
          dragging: pet.isDragging, lifted: pet.isLifted,
          pending: isPointerPending, dodging: Boolean(dodgeMotion), state: pet.state,
          hidden: document.hidden || (panel && !panel.classList.contains('hidden')) || (ctxMenu && !ctxMenu.classList.contains('hidden')), cursorKnown, cursorInside: pointerInsideWindow
        }) && foods.length === 0) {
          if (pointerPartnerEnabled && pointerPartner && !isBoneChar()) {
            // R82: panda partner uses the SAME station geometry as
            // the cat (118 stand-off, side hysteresis, click chase,
            // idle shift, edge flip) — one mode, one geometry. The
            // bone cat steers itself in stepBoneCat.
            const st = pointerPartner.followTarget(pointerX, pet.x, W,
              Math.max(58, sz * 0.45), performance.now() / 1000, sz * 0.42);
            if (st) {
              const gap = st.x - pet.x;
              followSteer = {
                targetX: st.x, gap, shouldMove: true,
                dir: gap >= 0 ? 1 : -1,
                // Shift 挪步 ambles; click chase trots when far.
                speed: st.kind === 'shift' ? 52
                  : (Math.abs(gap) > 430 || cursorSpeed > 700 ? 230 : 96),
                keepDepth: st.kind === 'shift'
              };
            }
          } else if (!pointerPartnerEnabled) {
            followSteer = cursorFollow.computeFollowTarget({
              petX: pet.x, cursorX: pointerX, windowWidth: W,
              margin: Math.max(58, sz * 0.45), cursorSpeed
            });
          }
        }
        const followTargetDepth = followSteer
          ? (followSteer.keepDepth ? petDepth
            : ground25.followDepthTarget(pointerY, getPlane())) : null;
        const followDepthGapPx = followSteer ? Math.abs(followTargetDepth - petDepth) * getPlane().spanY : 0;
        if (followSteer && (followSteer.shouldMove || followDepthGapPx > 26) && (pet.state === 'idle' || pet.state === 'walk')) {
          followWalkActive = true;
          followWalkSpeed = followSteer.speed;
          approachTargetX = followSteer.targetX;
          approachTargetDepth = followTargetDepth;
          if (Math.abs(followSteer.targetX - pet.x) > 4) pet.dir = followSteer.dir;
          pet.state = 'walk';
          pet.stateTimer = Math.max(pet.stateTimer, 0.6);
          pet.idleTime = 0;
        } else if (followWalkActive && (!followSteer || (!followSteer.shouldMove && followDepthGapPx <= 26))) {
          followWalkActive = false;
          approachTargetX = null; approachTargetDepth = null;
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
            const foodDepth = pet.targetFood.depth !== undefined ? pet.targetFood.depth : petDepth;
            const foodDist = ground25.distancePx({ x: pet.x, depth: petDepth },
              { x: pet.targetFood.x, depth: foodDepth }, getPlane());
            if (foodDist > 34 * getDepthScale()) {
              const st = ground25.stepToward({ x: pet.x, depth: petDepth, dir: pet.dir },
                { x: pet.targetFood.x, depth: foodDepth },
                ground25.speedAt(petDepth, 135), dt, getPlane());
              pet.x = st.x; setPetDepth(st.depth); pet.dir = st.dir;
              petDepthDir = st.depthDir; pet.y = getGroundY();
            } else {
              pet.eatTimer += dt;
              if (pet.eatTimer > 0.35 && Math.random() < dt * 8) {
                spawnParticles('crumb', 2, pet.targetFood.x, getGroundY() - 18 * getDepthScale());
              }
              if (pet.eatTimer >= 1.15) {
                if (!quietMode) audio.eat();
                const eatenKind = pet.targetFood.kind;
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
                  say(getActiveLines().eat || '啊呜~ 真香！', 2600);
                }
              }
            }
          }
        } else if (pet.state === 'walk') {
          if (quietMode || focusMode) {
            approachTargetX = null; approachTargetDepth = null;
            pet.state = 'idle';
            pet.stateTimer = 4;
          } else {
            // 2.5D locomotion: plane step toward (targetX, targetDepth);
            // wander / stare / follow share it, facing follows x.
            const margin = Math.max(48, sz * 0.45);
            const lo = Math.min(margin, W * 0.5);
            const hi = Math.max(lo, W - margin);
            if (approachTargetX === null) {
              const wt = ground25.wanderTarget(Math.random, W, margin);
              approachTargetX = wt.x;
              approachTargetDepth = wt.depth;
            }
            const baseSpeed = followWalkActive ? followWalkSpeed : 66;
            const st = ground25.stepToward({ x: pet.x, depth: petDepth, dir: pet.dir },
              { x: Math.min(Math.max(approachTargetX, lo), hi),
                depth: approachTargetDepth !== null ? approachTargetDepth : petDepth },
              ground25.speedAt(petDepth, baseSpeed), dt, getPlane());
            pet.x = Math.min(Math.max(st.x, lo), hi);
            setPetDepth(st.depth); pet.dir = st.dir; petDepthDir = st.depthDir;
            pet.y = getGroundY();
            pet.stateTimer -= dt;
            if (st.arrived || (pet.stateTimer <= 0 && !followWalkActive)) {
              approachTargetX = null; approachTargetDepth = null;
              followWalkActive = false; petDepthDir = 0;
              pet.state = 'idle';
              pet.stateTimer = 3 + Math.random() * (st.arrived ? 2.5 : 4);
              if (director) {
                hatImpulsePayload.strength = st.arrived ? 0.4 : 0.55;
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
          if (pet.idleTime > 26 && !inputVocab && !isFollowing() && !focusMode && !quietMode && !poseBusy) {
            startNap(45 + Math.random() * 45, getActiveLines().nap || '打个盹… Zzz');
          } else {
            // R82: partner idle channel off mutes autonomous idle
            // variants/speech too, not just the vocab stages.
            const partnerIdleOff = pointerPartnerEnabled && !partnerChannels.idle;
            if (behaviorEngine && !quietMode && !partnerIdleOff && !isPointerPending && !poseBusy) {
              // R3: 2s decision tick (never per-frame). In focus only the
              // focus-companion behavior can pass the engine filters.
              behaviorTickAccumSec += dt;
              if (behaviorTickAccumSec >= 2) {
                behaviorTickAccumSec = 0;
                if (focusMode || (director && director.canTryIdleVariant(pet.idleTime))) {
                  let decision = null;
                  try {
                    decision = behaviorEngine.tick(behaviorSnapshot(), Date.now());
                  } catch (_) { decision = null; }
                  if (decision) {
                    let played = false;
                    if (!focusMode && decision.actionRef && decision.actionRef.indexOf('idle:') === 0 && director) {
                      idleVariantOpts.idleSec = pet.idleTime;
                      idleVariantOpts.hour = new Date().getHours();
                      idleVariantOpts.variant = decision.actionRef.slice(5);
                      const vRes = director.tryTriggerIdleVariant(idleVariantOpts);
                      played = Boolean(vRes.accepted);
                      if (played && vRes.variant === 'countStars') {
                        spawnParticles('twinkleStar', prefersReducedMotion ? 1 : 2, pet.x, pet.y - sz * 0.94);
                      }
                    }
                    if (decision.speech && (played || decision.actionRef === 'none' || focusMode)) {
                      say(decision.speech.text, decision.speech.durationMs, decision.speech.forceShow);
                    }
                    if (played || decision.speech) wakeLoopNow();
                  }
                }
              }
            } else if (!focusMode && !quietMode && !partnerIdleOff && !isPointerPending && !poseBusy && director && director.canTryIdleVariant(pet.idleTime)) {
              idleVariantOpts.idleSec = pet.idleTime;
              idleVariantOpts.hour = new Date().getHours();
              idleVariantOpts.weightMultipliers = null;
              delete idleVariantOpts.variant;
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
              } else if (!focusMode && !quietMode && !partnerIdleOff && typeof activeChar.onIdleCheck === 'function' && activeChar.onIdleCheck(api)) {
                // Handled by character autonomous idle behavior (e.g., late-night wine sip)
              } else if (!isFollowing() && !focusMode && !quietMode && tryAutonomousSpatial()) {
                // R1 spatial trick started (climb / sit-edge / tumbleweed)
              } else if (!isFollowing() && !focusMode && !quietMode && Math.random() < 0.65) {
                const wt = ground25.wanderTarget(Math.random, W, Math.max(48, sz * 0.45));
                approachTargetX = wt.x;
                approachTargetDepth = wt.depth;
                pet.state = 'walk';
                pet.dir = wt.x >= pet.x ? 1 : -1;
                const wanderDist = ground25.distancePx({ x: pet.x, depth: petDepth }, wt, getPlane());
                pet.stateTimer = Math.min(9, Math.max(1.6,
                  wanderDist / Math.max(20, ground25.speedAt(petDepth, 66)) + 0.4));
              } else {
                pet.stateTimer = 3 + Math.random() * 3;
              }
            }
          }
        }
      }

      maybeSpawnPawPrint(getGroundY());

      if (landDampT > 0) landDampT = Math.max(0, landDampT - dt);
      // R77 driven envelope (anticipation/landing attack) owns the
      // squash axis until its peak, including the contact frame.
      if (stepDrivenSquash(dt)) {
        // peak reached this frame -> spring releases next frame
      } else if (!contactSquashApplied) {
        // Spring equilibrium offset for lift / drag / airborne stretch.
        // Skip spring integration on the exact impact contact frame.
        let targetSX = 1;
        let targetSY = 1;
        const poseLiftActive = Boolean(pet.isLifted || (pet.pose && pet.pose.lifted > 0));
        if (spatialOwnsPet() && spatialSquashX !== null) {
          targetSX = spatialSquashX;
          targetSY = spatialSquashY;
        } else if (poseLiftActive && pet.pose && pet.pose.squashHint) {
          targetSX = pet.pose.squashHint.x;
          targetSY = Math.min(LIFT_SQUASH_MAX, pet.pose.squashHint.y);
        } else if (pet.isDragging) {
          const dragScale = prefersReducedMotion ? 0.25 : 1;
          const hx = Math.min(1, Math.abs(pet.vx) / 950) * 0.08 * dragScale;
          const hy = Math.min(1, Math.abs(pet.vy) / 950) * 0.09 * dragScale;
          targetSX = 1 + hx - hy * 0.7;
          targetSY = 1 + hy - hx * 0.7;
        } else if (pet.y < groundY || pet.vy < 0) {
          const airNorm = Math.min(1, Math.abs(pet.vy) / (1100 * (airGravity / 1550)));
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
        }
      }
    }

    const drawCharOpts = {
      userScale: 1,
      isFocus: false,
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

      // Pet body + aura + squash/float/hatLag + ground shadow
      // (R84: span constants live in perfBudget.DIRTY_SPAN so the
      // dirty-area fraction is gated in perf-audit, values unchanged)
      const span = perfBudget.DIRTY_SPAN;
      const petHalfW = sz * span.halfWFactor + span.halfWPad;
      const petTopSpan = sz * span.topFactor + span.topPad;
      const petBottomY = Math.max(groundY, pet.y) + span.bottomPad;
      include(pet.x - petHalfW, pet.y - petTopSpan, pet.x + petHalfW, petBottomY);
      if (!quietMode && pointerPartnerEnabled && pointerPartner && pointerPartner.marker) {
        const mk = pointerPartner.marker;
        include(Math.min(mk.x, mk.pawX) - 26, Math.min(mk.y, mk.pawY) - 26,
          Math.max(mk.x, mk.pawX) + 26, Math.max(mk.y, mk.pawY) + 26);
      }
      if (pointerPartnerEnabled && partnerDragShow() && pet.isDragging) {
        include(Math.min(pointerX, pet.x) - 40, Math.min(pointerY, pet.y) - 40,
          Math.max(pointerX, pet.x) + 40, groundY + 24);
      }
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
          include(tp.x - petHalfW, tp.y - petTopSpan, tp.x + petHalfW, Math.max(groundY, tp.y) + span.bottomPad);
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

      if (pawPrints) {
        const prints = pawPrints.list;
        for (let i = 0; i < prints.length; i++) {
          include(prints[i].x - 18, prints[i].y - 14, prints[i].x + 18, prints[i].y + 10);
        }
      }
      if (spatialWeed) {
        const wr = spatialWeed.r + 10;
        include(spatialWeed.x - wr, spatialWeed.y - wr, spatialWeed.x + wr, spatialWeed.y + wr);
      }
      if (yarnBall) {
        const ys = boneScale();
        const yr = yarnBall.r * ys + 16;
        include(yarnBall.x * ys - yr, yarnBall.y * ys - yr,
          yarnBall.x * ys + yr * 2, yarnBall.y * ys + yr);
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        include(p.x - 56, p.y - 56, p.x + 56, p.y + 56);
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
      const nextDpr = displayLayout.effectiveDpr(window.devicePixelRatio, W, H);
      if (nextDpr !== dpr) resizeCanvas();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Clear only previous frame's dirty rect; fall back to full clear on first frame,
      // post-resize.
      if (!prevDirtyRect) {
        ctx.clearRect(0, 0, W, H);
      } else {
        ctx.clearRect(prevDirtyRect.x, prevDirtyRect.y, prevDirtyRect.w, prevDirtyRect.h);
      }
      // Reset before drawing so any mid-frame error safely triggers a full clear next frame.
      prevDirtyRect = null;
      ctx.imageSmoothingEnabled = false;

      const groundY = getGroundY();
      const sz = getSpriteSize();
      const heightAbove = Math.max(0, groundY - pet.y);

      // Soft natural oval shadow, glued to the depth ground line
      drawSoftGroundShadow(pet.x, groundY, sz, heightAbove);
      drawPawPrints(groundY, false);
      drawTumbleweed(spatialWeed);
      drawSpatialContactCues(sz);

      // Depth sort: far food under pet, near food over, own scale each.
      const drawFood = (f) => {
        const k = ground25.scaleAt(f.depth !== undefined ? f.depth : petDepth);
        ctx.save();
        ctx.translate(f.x, f.y); ctx.scale(k, k); ctx.translate(-f.x, -f.y);
        if (f.kind === 'bamboo') drawPixelBamboo(f.x, f.y); else drawPixelApple(f.x, f.y);
        ctx.restore();
      };
      const foodGroundY = (f) => ground25.groundYAt(f.depth !== undefined ? f.depth : petDepth, getPlane());
      for (const f of ground25.sortByGroundY(foods, foodGroundY)) if (foodGroundY(f) <= groundY) drawFood(f);
      drawCharOpts.userScale = userScale * getDepthScale();
      drawCharOpts.isFocus = focusMode;
      drawCharOpts.reducedMotion = prefersReducedMotion;
      drawCharOpts.boneCat = isBoneChar() ? ensureBoneCat() : null;
      drawCharOpts.boneMotion = boneMotionOwns;
      window.PetApp.spriteRenderer.drawCharacter(ctx, activeChar, pet, drawCharOpts);
      for (const f of ground25.sortByGroundY(foods, foodGroundY)) if (foodGroundY(f) > groundY) drawFood(f);
      drawPawPrints(groundY, true);
      // R71 partner click marker (ring + offset paw print), above pet.
      // R82: quiet is a one-key stop — no marker drawn in quiet.
      if (!quietMode && pointerPartnerEnabled && pointerPartner && pointerPartner.marker &&
          window.PetApp.pointerPartner) {
        window.PetApp.pointerPartner.drawMarker(ctx, pointerPartner.marker,
          pointerPartner.alpha(), activeChar && activeChar.id);
      }
      // R82 partner drag: hollow drop ring at the true ballistic
      // landing projection + tether to the grab point, above pet.
      if (pointerPartnerEnabled && partnerDragShow() && pet.isDragging &&
          window.PetApp.pointerPartner) {
        const proj = window.PetApp.pointerPartner.dropProjection(
          pet.x, pet.y, pet.vx, pet.vy, groundY, W, 55);
        window.PetApp.pointerPartner.drawDropRing(ctx, proj.x, groundY,
          pointerX, pointerY, pet.x, pet.y - sz * 0.82,
          activeChar && activeChar.id);
      }
      if (yarnBall && isBoneChar() && window.PetApp.boneCat) {
        window.PetApp.boneCat.drawYarnBall(ctx, yarnBall, boneScale(), {
          shadow: showShadow,
          sticker: !window.PetApp.storybookFinish ||
            window.PetApp.storybookFinish.currentMode() !== 'off'
        });
      }

      for (const p of particles) {
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        if (p.type === 'heart') drawPixelHeart(p.x, p.y, alpha);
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

      prevDirtyRect = computeDirtyRect(sz, groundY);

      updateBubblePosition();
    }

    let started = false;
    let rafId = null;
    let loopTimer = null;
    let onboardingTimer = null;

    // Progressive first-run onboarding: one hint at a time, advanced only by
    // actually doing the action, persisted per step so an interrupted first
    // session resumes instead of being marked "seen" unseen. Legacy users
    // (hasSeenOnboarding from the old single bubble, no step list) are
    // treated as done and never re-onboarded.
    // R57: one sentence, no counter, no congrats bubble.
    const ONBOARDING_STEPS = [
      { id: 'welcome', hint: '我是团子，右键找我，平时不用管我', hintEn: "I'm Dango — right-click me; otherwise just leave me be" }
    ];
    let onboardingRetries = 0;
    let onboardingShownStepId = null;
    let onboardingCongratsPending = false;
    function getOnboardingDone() {
      const raw = storage.get('onboardingDoneSteps', null);
      if (Array.isArray(raw)) {
        if (raw.includes('greet') || raw.includes('menu')) return new Set(['welcome']);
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
        if (!next) { onboardingCongratsPending = false; return; }
        if (next.id === onboardingShownStepId) return; // already shown this session; don't nag
        onboardingShownStepId = next.id;
        say(window.PetApp.getUiLocale && window.PetApp.getUiLocale() === 'en' ? next.hintEn : next.hint, 6500, true);
      }, Math.max(0, delayMs || 0));
    }
    function completeOnboardingStep(id, hintDelayMs) {
      // R57: legacy greet/menu completions finish the one sentence.
      if (id === 'greet' || id === 'menu') id = 'welcome';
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
    const DAILY_MAX_RETRIES = 10;
    let dailyGreetingTimer = null;
    let dailyGreetingRetries = 0;
    let dailyGreetingPending = false;
    let dailyGreetingSession = null;

    // Parse YYYY-MM-DD strictly via UTC day index so DST transitions never skew day diffs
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
      // R56 H4: slow particles (dust/star/heart/zzz/twinkle) ride the
      // 33ms tier; only fast FX (confetti/electric/water/sweat/crumb)
      // force full rate.
      let hasActiveParticles = false;
      let hasSlowParticles = false;
      for (let i = 0; i < particles.length; i++) {
        const t = particles[i].type;
        if (t === 'zzz' || t === 'dust' || t === 'star' || t === 'heart' || t === 'twinkleStar') {
          hasSlowParticles = true;
        } else { hasActiveParticles = true; break; }
      }
      // R84: decision is the pure perfBudget.decideFrameIntervalMs
      // (machine-verifiable idle contract; bone pure idle now calm
      // 66ms instead of pinning slow 33ms, blink/ear/gaze bursts
      // promote back to slow via boneMicro). This host only snapshots.
      const bone = isBoneChar() && boneCat ? boneCat : null;
      return perfBudget.decideFrameIntervalMs({
        boneMotion: boneMotionOwns,
        boneTurning: Boolean(bone && bone.turning),
        boneMicro: Boolean(bone && bone.microMotionActive),
        boneChar: Boolean(bone),
        dragging: pet.isDragging,
        dodge: dodgeMotion !== null,
        fastParticles: hasActiveParticles,
        slowParticles: hasSlowParticles,
        food: foods.length > 0,
        airborne: pet.y < getGroundY() - 0.5,
        bounce: pet.bounceCount,
        vy: pet.vy,
        vx: pet.vx,
        squashVX: pet.squashVX,
        squashVY: pet.squashVY,
        squashX: pet.squashX,
        squashY: pet.squashY,
        blink01: pet.blink01,
        directorFull: Boolean(director && director.needsFullFrame()),
        spatialActive: Boolean(spatial && spatial.isActive()),
        state: pet.state
      });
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
    let loopFailures = 0; // R25 consecutive frame failures

    function scheduleNextFrame() {
      if (!started || (typeof document !== 'undefined' && document.hidden)) return;
      cancelScheduledFrame();
      const intervalMs = loopWakeRequested ? 0 : getTargetFrameIntervalMs();
      loopWakeRequested = false;
      if (intervalMs <= 0) {
        rafId = requestAnimationFrame(loop);
      } else {
        // R84 vsync slack: setTimeout(interval) + rAF wait overshoots
        // the tier by up to one vsync (66ms tier ran ~74ms avg).
        const delayMs = Math.max(0, intervalMs - perfBudget.FRAME_SCHEDULER_SLACK_MS);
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
        // a pointer gesture half-open, or it blocks the desktop when shown again.
        abortSpatial('suppress');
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
      const health = window.PetApp && window.PetApp.healthLog;
      try {
        update(dt); render(); loopFailures = 0;
      } catch (err) {
        // R25: one throwing frame used to kill the chain forever and
        // freeze the pet tracelessly. Record + keep alive; 5 consecutive
        // failures stop and raise dango-loop-fatal (app.js banner).
        loopFailures += 1;
        if (health) { health.log.record('error', 'loop', err && err.message, err); health.forwardToShell('error', 'loop', err && err.message); }
        if (loopFailures >= 5) { started = false;
          try { window.dispatchEvent(new CustomEvent('dango-loop-fatal')); } catch (_) {} }
      } finally { inLoop = false;
        if (health) health.frameStats.record(performance.now() - now); }
      scheduleNextFrame();
    }

    function hitTestPet(mx, my) {
      if (window.PetApp.spriteRenderer && typeof window.PetApp.spriteRenderer.getHitBounds === 'function') {
        const b = window.PetApp.spriteRenderer.getHitBounds(activeChar, pet, userScale * getDepthScale());
        return mx >= b.left - 4 && mx <= b.right + 4 && my >= b.top - 4 && my <= b.bottom + 4;
      }
      const sz = getSpriteSize();
      const halfW = sz * 0.4;
      return mx >= pet.x - halfW && mx <= pet.x + halfW && my >= pet.y - sz + 8 && my <= pet.y + 8;
    }

    function isOverHead(mx, my) {
      if (window.PetApp.spriteRenderer && typeof window.PetApp.spriteRenderer.getHitBounds === 'function') {
        const b = window.PetApp.spriteRenderer.getHitBounds(activeChar, pet, userScale * getDepthScale());
        return mx >= b.left && mx <= b.right && my >= b.top - 4 && my <= b.headBottom;
      }
      const sz = getSpriteSize();
      const halfW = sz * 0.3;
      return mx >= pet.x - halfW && mx <= pet.x + halfW && my >= pet.y - sz + 10 && my <= pet.y - sz * 0.46;
    }


    stage.addEventListener('mousedown', (e) => {
      hideCtxMenu();
      if (e.button !== 0) return;
      if (!hitTestPet(e.clientX, e.clientY)) return;
      abortSpatial('poke'); // grabbing the pet always wins over a trick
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
      if (pointerPartner) pointerPartner.beginDrag(e.clientX, pet.x, W); // R82 hang side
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
      if (isBoneChar() && followCursorEnabled && !boneSuppressed() &&
          (pet.state === 'idle' || pet.state === 'walk')) {
        boneSetCursorTarget(x);
      }
      // R59: cursor movement is activity for the idle timeline and
      // feeds the shake detector (speed + direction reversals; not
      // dependent on grabbing the pet). Suppression matrix applies.
      if (inputVocab && started && !document.hidden) {
        const dec = inputVocab.noteCursor(x, y, Date.now(), inputSceneCtx());
        // Activity tracking runs even with the global hook off (the
        // idle timeline must not sleep through an active mouse), but
        // shake reactions respect the hook opt-out.
        const shakeOptedOut = dec && dec.reaction.indexOf('shake-') === 0 && !globalInputEnabled;
        if (dec && !shakeOptedOut && dispatchInputDecision(dec)) noteFirstInputReaction();
      }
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
        !pet.isDragging &&
        !pet.isLifted &&
        !dodgeMotion &&
        groundedForDodge &&
        !spatialOwnsPet() &&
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
          approachTargetX = null; approachTargetDepth = null;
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
      if (pet.state !== 'drag' && !focusMode && !spatialOwnsPet() && isOverHead(x, y)) {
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
              const petSpeech = behaviorInteractionSpeech('pet', 0);
              if (petSpeech) say(petSpeech.text, petSpeech.durationMs, true);
              else say(getActiveLines().petted || '呼噜呼噜~', 2400);
            }
          }
        }
      } else {
        pet.petRubScore = Math.max(0, pet.petRubScore - 4);
      }
    }

    window.addEventListener('mousemove', (e) => {
      // Polling is authoritative on desktop: forwarded mousemove only
      // drives drag/pending (real button-down interactions)
      // or acts as fallback when polling is stale/absent.
      const pollFresh = cursorPollIsFresh();
      if (!pollFresh || pet.isDragging ||
          (director && director.getGestureState() === 'pending')) {
        pointerX = e.clientX;
        pointerY = e.clientY;
        pointerInsideWindow = true;
        cursorKnown = true;
      }
      if (director && director.getGestureState() === 'pending') {
        const res = director.pointerMove(e.clientX, e.clientY);
        if (res.transition === 'drag') {
          const now = performance.now();
          pet.isDragging = true;
          pet.isLifted = false;
          pet.dragMoved = true;
          pet.state = 'drag';
          if (typeof activeChar.onDragStart === 'function' && now >= dragLineCooldownUntil && partnerDragShow()) {
            dragLineCooldownUntil = now + 6000;
            activeChar.onDragStart(api);
          }
          const dx = e.clientX - pet.lastMouseX;
          const dy = e.clientY - pet.lastMouseY;
          const dtMs = Math.max(8, Math.min(80, now - pet.lastDragTime));
          pet.vx = (dx / dtMs) * 1000 * 0.55;
          pet.vy = (dy / dtMs) * 1000 * 0.55;
          pet.x = Math.min(Math.max(e.clientX + pet.dragOffsetX, 55), W - 55);
          pet.y = Math.min(Math.max(e.clientY + pet.dragOffsetY, 90), getNearGroundY());
          setPetDepth(ground25.depthAtY(pet.y, getPlane()));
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
          const groundY = getNearGroundY();
          const minLiftY = Math.max(90, Math.min(liftHeadAnchorOffset, groundY - 12));
          const maxLiftY = Math.max(minLiftY, groundY - 10);
          pet.x = Math.min(Math.max(e.clientX + partnerHangOffset(0), 55), W - 55);
          pet.y = Math.min(Math.max(e.clientY + liftHeadAnchorOffset, minLiftY), maxLiftY);
          setPetDepth(ground25.depthAtY(pet.y, getPlane()));
        } else {
          // Cumulative displacement from drag origin so slow drags are never misread as clicks
          if (!pet.dragMoved && Math.hypot(e.clientX - pet.dragStartX, e.clientY - pet.dragStartY) > 4) {
            pet.dragMoved = true;
            if (typeof activeChar.onDragStart === 'function' && now >= dragLineCooldownUntil && partnerDragShow()) {
              dragLineCooldownUntil = now + 6000;
              activeChar.onDragStart(api);
            }
          }
          pet.x = Math.min(Math.max(e.clientX + pet.dragOffsetX, 55), W - 55);
          pet.y = Math.min(Math.max(e.clientY + pet.dragOffsetY, 90), getNearGroundY());
          setPetDepth(ground25.depthAtY(pet.y, getPlane()));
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

          if (poke.tapCount >= 3 && !poke.annoyedTriggered && nowMs >= pokeChatCooldownUntil) {
            const pokeSpeech = behaviorInteractionSpeech('poke', poke.tapCount);
            if (pokeSpeech) {
              pokeChatCooldownUntil = nowMs + POKE_CHAT_COOLDOWN_MS;
              say(pokeSpeech.text, pokeSpeech.durationMs, true);
            }
          }
          if (poke.annoyedTriggered) {
            const sz = getSpriteSize();
            spawnParticles('sweat', 2, pet.x + pet.dir * sz * 0.22, pet.y - sz * 0.72);
            if (nowMs >= pokeAnnoyedCooldownUntil) {
              pokeAnnoyedCooldownUntil = nowMs + POKE_ANNOYED_COOLDOWN_MS;
              pokeChatCooldownUntil = nowMs + 3200;
              const annoyedSpeech = behaviorInteractionSpeech('poke', poke.tapCount);
              if (annoyedSpeech) say(annoyedSpeech.text, annoyedSpeech.durationMs, true);
              else say(ANNOYED_LINES[Math.floor(Math.random() * ANNOYED_LINES.length)], 2800, true);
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
        airGravity = 1550; // user throw: screen velocity, reference gravity
        airborneFromDrag = true; // R82 bounce gate scope
        petVDepth = Math.max(-0.7, Math.min(0.7, pet.vy / getPlane().spanY));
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
      airGravity = 1550; // user throw: screen velocity, reference gravity
        airborneFromDrag = true; // R82 bounce gate scope
      petVDepth = Math.max(-0.7, Math.min(0.7, pet.vy / getPlane().spanY));
      completeOnboardingStep('drag', 3000);
    });

    window.addEventListener('blur', () => {
      cancelActivePointer();
      setStageCursor('default');
    });

    stage.addEventListener('contextmenu', (e) => {
      cancelActivePointer();
      if (!hitTestPet(e.clientX, e.clientY)) return;
      e.preventDefault();
      showContextMenu(e.clientX, e.clientY);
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
      handleCtxMenuKeydown(e);
    });

    if (pillBtn) {
      pillBtn.addEventListener('click', () => completeOnboardingStep('toolbox', 4000));
    }

    function resetPetPosition() {
      abortSpatial('reset');
      cancelActivePointer();
      wakeFromNap({ immediate: true });
      pet.x = W * 0.5;
      setPetDepth(ground25.CONFIG.homeDepth);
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

    // Electron Smart Mouse Passthrough (sync logic hoisted above;
    // driven by cursor polling + forwarded mousemove fallback)
    if (IS_ELECTRON) {
      let lastCheck = 0;

      // Sync initial click-through state explicitly on startup
      setElectronIgnoreMouse(true, true);

      window.addEventListener('mousedown', (e) => {
        pointerX = e.clientX;
        pointerY = e.clientY;
        electronPointerDown = true;
        electronPointerOutsideSince = 0;
        setElectronIgnoreMouse(false);
      }, true);
      window.addEventListener('mouseup', (e) => {
        pointerX = e.clientX;
        pointerY = e.clientY;
        clearElectronPointerDown();
        syncMouseIgnoreFromPoint(e.clientX, e.clientY);
      }, true);
      // Re-evaluate after click handlers close menus/panels so cursor over empty space doesn't stay stuck blocking
      window.addEventListener('click', (e) => {
        pointerX = e.clientX;
        pointerY = e.clientY;
        setTimeout(() => syncMouseIgnoreFromPoint(pointerX, pointerY), 0);
      });
      document.documentElement.addEventListener('mouseleave', () => {
        if (!electronPointerDown) setElectronIgnoreMouse(true);
      });
      window.addEventListener('blur', () => {
        clearElectronPointerDown();
        setElectronIgnoreMouse(true);
      });
      // P1-3: hiding the window (tray) mid-press must clear the captured
      // electronPointerDown flag too, else click-through stays disabled on re-show.
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          clearElectronPointerDown();
          setElectronIgnoreMouse(true);
        }
      });

      window.addEventListener('mousemove', (e) => {
        // R55 A1: released outside the window => no mouseup arrives;
        // a move with no buttons held proves the press is over.
        if (electronPointerDown && e.buttons === 0) {
          clearElectronPointerDown();
          syncMouseIgnoreFromPoint(e.clientX, e.clientY);
          return;
        }
        if (electronPointerDown) return;
        const now = performance.now();
        if (now - lastCheck < 25) return;
        lastCheck = now;
        syncMouseIgnoreFromPoint(e.clientX, e.clientY);
      }, { passive: true });
      // Shell flipped ignore state on its own (watchdog/hide/hang):
      // adopt it, then immediately re-sync from the last known cursor
      // point so a cursor resting on the panel/pet regains clicks.
      if (window.desktopPet && typeof window.desktopPet.onIgnoreMouseState === 'function') {
        window.desktopPet.onIgnoreMouseState((state) => {
          if (typeof state !== 'boolean') return;
          if (state === electronIsIgnoring) return;
          electronIsIgnoring = state;
          electronIgnoreSentAt = 0; // force next sync to actually send
          if (cursorKnown) syncMouseIgnoreFromPoint(pointerX, pointerY);
        });
      }
    }

    const api = {
      // R42: app.js banner paths route through here so the ignore
      // cache never desyncs from direct desktopPet calls.
      setIgnoreMouse: (flag) => setElectronIgnoreMouse(flag, true),
      storage,
      audio,
      setDialoguePacks: (p) => Boolean(behaviorEngine && behaviorEngine.setDialoguePacks && behaviorEngine.setDialoguePacks(p)),
      say,
      spawnParticles,
      triggerAction,
      emitEvent: emitPetEvent,
      getOpenDays() {
        return parseSafeNonNegInt(storage.get(DAILY_KEYS.openDays, 0));
      },
      resetPetPosition,
      // 2.5D floor state (demo/QA).
      getGround25State() {
        const plane = getPlane();
        return { depth: petDepth, depthDir: petDepthDir, scale: getDepthScale(),
          groundY: getGroundY(), horizonY: plane.horizonY, nearY: plane.nearY,
          spriteSize: getSpriteSize(), x: pet.x, y: pet.y, state: pet.state };
      },
      setPetDepth(d) {
        setPetDepth(d);
        if (!pet.isDragging && !pet.isLifted) pet.y = getGroundY();
        wakeLoopNow(); return petDepth;
      },
      startSpatialPlay(kind) { return startSpatial(kind, true); },
      summonTumbleweed() { return startSpatial('weed', true); },
      getSpatialState() {
        return spatial ? {
          active: spatial.isActive(),
          kind: spatial.getKind(),
          phase: spatial.getPhase(),
          petFree: spatialPetFree,
          pawPrints: pawPrints ? pawPrints.count() : 0
        } : { active: false, kind: '', phase: 'none', petFree: false, pawPrints: 0 };
      },
      wakeUp() {
        wakeFromNap({ immediate: true });
        pet.idleTime = 0;
        wakeLoopNow();
      },
      setFocusMode(flag) {
        const nextFocus = Boolean(flag);
        const focusChanged = nextFocus !== focusMode;
        focusMode = nextFocus;
        focusStartedAtMs = focusMode ? Date.now() : 0;
        // P1-7: focus is a director-level ambient lock (gaze/stare/dodge/
        // paw-pat/idle/chime/volume), not a pile of per-call-site checks.
        // Tool-completion reactions and direct poke/lift still pass.
        if (director) director.emit(focusMode ? 'sys.focus.on' : 'sys.focus.off');
        if (focusMode) {
          abortSpatial('suppress');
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
          abortSpatial('suppress');
          if (pawPrints) pawPrints.clear();
          // R82 one-key stop: clear partner marker/click/shift at
          // once; a pet held in the hand is NOT dropped — the drag
          // continues plainly, performances off (partnerDragShow).
          if (pointerPartner) pointerPartner.clear();
          if (!pet.isDragging && !pet.isLifted) cancelActivePointer();
          if (director) director.emit('sys.quiet.on');
          if (pet.state === 'walk') pet.state = 'idle';
          say('已开启安静陪伴模式，我会乖乖待着不打扰你~', 2600, true);
        } else {
          if (director) director.emit('sys.quiet.off');
          say('安静模式已关闭，继续巡逻啦！', 2200, true);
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
      toggleYarnBall,
      getYarnActive() { return Boolean(yarnBall); },
      getFollowCursorEnabled() { return followCursorEnabled; },
      setFollowCursorEnabled(flag) {
        followCursorEnabled = Boolean(flag);
        storage.set('followCursorEnabled', followCursorEnabled);
        if (!followCursorEnabled) {
          followWalkActive = false;
          approachTargetX = null; approachTargetDepth = null;
          if (pet.state === 'walk') { pet.state = 'idle'; pet.stateTimer = 3; }
        } else if (pet.state === 'nap') {
          wakeFromNap({ immediate: true });
        }
        syncCursorPollState();
        emitPrefChange();
        say(followCursorEnabled ? '跟随光标开啦，我会待在你光标附近~' : '跟随光标关啦，我自己巡逻~', 2400, true);
        wakeLoopNow();
      },
      getPointerPartnerEnabled() { return pointerPartnerEnabled; },
      setPointerPartnerEnabled(flag) {
        pointerPartnerEnabled = Boolean(flag);
        storage.set('pointerPartnerEnabled', pointerPartnerEnabled);
        if (!pointerPartnerEnabled && pointerPartner) {
          pointerPartner.clear();
          if (!followCursorEnabled) {
            followWalkActive = false;
            approachTargetX = null; approachTargetDepth = null;
            if (pet.state === 'walk') { pet.state = 'idle'; pet.stateTimer = 3; }
          }
        }
        if (pointerPartnerEnabled && pet.state === 'nap') wakeFromNap({ immediate: true });
        syncCursorPollState();
        emitPrefChange();
        say(pointerPartnerEnabled
          ? '指针伙伴开啦，我陪在光标旁边，点击有爪印~'
          : '指针伙伴关啦，回到桌面陪伴~', 2400, true);
        wakeLoopNow();
      },
      getPartnerChannels() { return Object.assign({}, partnerChannels); },
      setPartnerChannel(channel, flag) {
        const sys = window.PetApp && window.PetApp.actionSystem;
        const def = sys && sys.CHANNELS.find((c) => c.id === channel);
        if (!def) return false;
        partnerChannels[channel] = Boolean(flag);
        storage.set(def.prefKey, partnerChannels[channel]);
        // R82 true gating: switching off ends the live performance.
        if (!partnerChannels[channel] && pointerPartner) {
          if (channel === 'click') pointerPartner.clearClick();
          if (channel === 'idle') {
            pointerPartner.clearIdle();
            // Wake only the AUTO idle sleep; a manual nap is the
            // user's explicit choice and stays.
            if (inputAutoIdleSleep && pet.state === 'nap') {
              inputAutoIdleSleep = false;
              wakeFromNap({ immediate: true });
            }
            if (isBoneChar() && ensureBoneCat() && boneCat.state === 'idle-lie') {
              boneCat.wake();
            }
          }
          // drag off: hang offset eases to 0, ring vanishes (render
          // gate); wheel off: head-tilt is instantaneous, gate only.
        }
        emitPrefChange();
        wakeLoopNow();
        return partnerChannels[channel];
      },
      getAutoUpdate() { return autoHotUpdate; },
      setAutoUpdate(flag) {
        autoHotUpdate = Boolean(flag);
        storage.set('autoHotUpdate', autoHotUpdate);
        emitPrefChange();
      },
      getDayNightEnabled() { return dayNightEnabled; },
      getTheme() { return document.documentElement.dataset.theme || 'day'; },
      setDayNightEnabled(flag) {
        dayNightEnabled = Boolean(flag);
        storage.set('dayNightEnabled', dayNightEnabled);
        applyDayNightTheme();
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
      // Hint, not an error: the reaction rides the global hook, so
      // with the hook off (or unavailable) the switch is on but inert.
      getVolumeReactError() {
        if (!volumeReactEnabled) return '';
        if (!IS_ELECTRON) return '音量键反应仅桌面版可用';
        if (!globalInputEnabled) return '全局输入反应已关，音量键反应随之暂停（打开全局输入反应即可）';
        if (globalInputAvailable === false) return '全局输入钩子不可用，音量键反应暂停';
        return '';
      },
      // R60: plain preference toggle. No shell registration, nothing
      // to roll back — the observe-only hook never swallows volume
      // keys, so there is no failure mode to confirm with the shell.
      setVolumeReactEnabled(flag) {
        volumeReactEnabled = Boolean(flag);
        storage.set('volumeReactEnabled', volumeReactEnabled);
        emitPrefChange();
        return Promise.resolve({ ok: true, enabled: volumeReactEnabled });
      },
      getGlobalInputEnabled() { return globalInputEnabled; },
      getGlobalInputError() { return globalInputError; },
      getGlobalInputAvailable() { return globalInputAvailable; },
      getGlobalInputRunning() { return globalInputRunning; },
      getGlobalInputSuspended() { return globalInputSuspended; },
      setGlobalInputEnabled(flag) {
        globalInputEnabled = Boolean(flag);
        // R83: turning sensing off cancels a pending disclosure —
        // no delayed bubble claiming it is active.
        if (!globalInputEnabled && globalInputDisclosureTimer) {
          clearTimeout(globalInputDisclosureTimer);
          globalInputDisclosureTimer = null;
        }
        storage.set('globalInputEnabled', globalInputEnabled);
        emitPrefChange();
        if (!IS_ELECTRON) return Promise.resolve({ ok: false, enabled: globalInputEnabled, available: false });
        return syncElectronGlobalInput(globalInputEnabled).then((res) => {
          emitPrefChange();
          return res;
        });
      },
      // R61: settings re-view of the one-sentence hook disclosure.
      replayHookDisclosure() {
        say(first60Text('hookDisclosure'), 6500, true);
      },
      getAutoLaunchOn() { return autoLaunchOn; },
      setAutoLaunch(flag) {
        if (!IS_ELECTRON || !window.desktopPet ||
            typeof window.desktopPet.setAutoLaunch !== 'function') {
          return Promise.resolve({ ok: false, openAtLogin: autoLaunchOn });
        }
        return Promise.resolve(window.desktopPet.setAutoLaunch(Boolean(flag)))
          .then((res) => {
            if (res && typeof res.openAtLogin === 'boolean') autoLaunchOn = res.openAtLogin;
            emitPrefChange();
            return res || { ok: false, openAtLogin: autoLaunchOn };
          })
          .catch(() => ({ ok: false, openAtLogin: autoLaunchOn }));
      },
      getUpdateInfo() { return Object.assign({}, updateState); },
      checkForUpdate,
      applyUpdate,
      onUpdateChanged(fn) { return addListener(updateListeners, fn); },
      onPrefChanged(fn) { return addListener(prefListeners, fn); },
      onCharacterChanged(fn) { return addListener(characterListeners, fn); },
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
      getCharacter() { return activeChar; },
      setCharacter(charId) {
        const next = window.PetApp.characters.get(charId);
        if (!next) return false;
        abortSpatial('switch');
        clearBatch3Motion();
        followWalkActive = false;
        approachTargetX = null; approachTargetDepth = null;
        if (pet.targetFood) { pet.targetFood = null; }
        if (yarnBall) { yarnBall = null; if (boneCat) boneCat.clearYarnBall(); }
        boneMotionOwns = false;
        cancelActivePointer();
        wakeFromNap({ immediate: true });
        activeChar = next;
        storage.set('characterId', activeChar.id);
        characterListeners.slice().forEach((fn) => { try { fn(activeChar); } catch (_) {} });
        panelTitle.textContent = String(activeChar.name || '').split('·')[0].trim();
        pet.state = 'salute';
        pet.stateTimer = 1.2;
        applySquash(0.88, 1.14);
        spawnParticles('star', 5);
        if (!quietMode) audio.happy();
        say(getActiveLines().greeting || `你好，我是 ${activeChar.name}！`, 2800, true);
        wakeLoopNow();
        return true;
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
        panelTitle.textContent = String(activeChar.name || '').split('·')[0].trim();
        window.addEventListener('resize', resizeCanvas);
        document.addEventListener('visibilitychange', onVisibilityLoopControl);
        resizeCanvas();
        lastTime = performance.now();
        if (!document.hidden) {
          rafId = requestAnimationFrame(loop);
        }
        startAutoUpdatePoller();
        applyDayNightTheme();
        if (dayNightTimer) clearInterval(dayNightTimer);
        dayNightTimer = setInterval(applyDayNightTheme, 5 * 60 * 1000);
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
              // R42: cursor polling is authoritative for click-through
              // too — forwarded mousemove alone left the window stuck
              // ignoring clicks when forwarding failed on Windows.
              if (point.inside) { electronPointerOutsideSince = 0; syncMouseIgnoreFromPoint(point.x, point.y); }
              else if (!electronPointerDown) setElectronIgnoreMouse(true);
              else if (electronPointerDown) {
                // R55 A1: press held outside >800ms = released out there
                // (or abandoned); clear so the transparent window stops
                // blocking desktop clicks. Inside drags unaffected.
                if (!electronPointerOutsideSince) electronPointerOutsideSince = performance.now();
                else if (performance.now() - electronPointerOutsideSince > 800) {
                  clearElectronPointerDown();
                  setElectronIgnoreMouse(true);
                }
              }
              if (!changed) return;
              if (!pet.isDragging &&
                  !(director && director.getGestureState() === 'pending')) {
                handleCursorSample(point.x, point.y);
              }
              // R56 H1: far cursor movement must not pin the loop at
              // 60fps. handleCursorSample already wakes for gaze /
              // dodge / head-rub; here only follow/drag/aim/gesture
              // and inside-boundary transitions wake immediately.
              // Click-through sync above is NOT gated (R42 lesson).
              if (followCursorEnabled || pet.isDragging || pet.isLifted ||
                  (director && director.getGestureState() === 'pending')) {
                wakeLoopNow();
              }
            });
          }
          // R60: no volume-key registration to wire or re-validate —
          // volume events arrive via onGlobalInput below.
          // R50 global input: subscribe + sync preference (default ON).
          // Old shell without the bridge: mark unavailable, stay quiet.
          if (typeof window.desktopPet.onGlobalInput === 'function') {
            globalInputUnsub = window.desktopPet.onGlobalInput(handleGlobalInput);
            if (typeof window.desktopPet.onGlobalInputState === 'function') {
              globalInputStateUnsub = window.desktopPet.onGlobalInputState((st) => {
                if (!st) return;
                if (typeof st.available === 'boolean') globalInputAvailable = st.available;
                if (typeof st.running === 'boolean') globalInputRunning = st.running;
                if ('suspended' in st) globalInputSuspended = st.suspended || null;
                globalInputError = st.error ? String(st.error) : '';
                emitPrefChange();
                maybeHookFailureDisclosure(); // R61 degraded, said plainly
              });
            }
            syncElectronGlobalInput(globalInputEnabled).then(() => {
              emitPrefChange();
              maybeHookFailureDisclosure();
            });
            maybeGlobalInputDisclosure(); // 90s fallback; reaction pulls it up
          } else {
            globalInputAvailable = false;
            globalInputError = '当前桌面壳版本过旧，不支持全局输入反应，请下载新版 EXE';
            maybeHookFailureDisclosure();
          }
          refreshAutoLaunch(); // R61 settings state + day-2 invite gate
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
        clearTimeout(globalInputDisclosureTimer);
        globalInputDisclosureTimer = null;
        clearTimeout(first60FailureTimer);
        first60FailureTimer = null;
        clearTimeout(first60AutostartTimer);
        first60AutostartTimer = null;
        clearTimeout(dailyGreetingTimer);
        dailyGreetingTimer = null;
        if (dayNightTimer) { clearInterval(dayNightTimer); dayNightTimer = null; }
        if (behaviorPersistTimer) { clearInterval(behaviorPersistTimer); behaviorPersistTimer = null; }
        persistBehaviorState();
        clearHourlyChimeTimer();
        clearBatch3Motion();
        if (typeof cursorUnsub === 'function') {
          cursorUnsub();
          cursorUnsub = null;
        }
        if (typeof globalInputUnsub === 'function') {
          globalInputUnsub();
          globalInputUnsub = null;
        }
        if (typeof globalInputStateUnsub === 'function') {
          globalInputStateUnsub();
          globalInputStateUnsub = null;
        }
        if (IS_ELECTRON && globalInputEnabled) {
          syncElectronGlobalInput(false);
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
      }
    };

    return api;
  }

  window.PetApp.createEngine = createEngine;
})();
