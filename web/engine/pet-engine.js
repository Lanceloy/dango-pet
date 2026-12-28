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
    const FRAME_MS = perfBudget.FRAME_INTERVAL_MS;
    const SQUASH_MIN = petHelpers.SQUASH_MIN;
    const SQUASH_MAX = petHelpers.SQUASH_MAX;
    const compareShellVersions = petHelpers.compareShellVersions;
    const isNewerVersion = petHelpers.isNewerVersion;
    const clampAdjNum = petHelpers.clampAdjNum;
    const clampSquash = petHelpers.clampSquash;
    const buildJaggedPolyline = petHelpers.buildJaggedPolyline;
    const buildBoltGeometry = petHelpers.buildBoltGeometry;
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
    const drawCrimsonHeart = fxSprites.drawCrimsonHeart;
    const drawPixelBat = fxSprites.drawPixelBat;
    const drawArcaneSparkle = fxSprites.drawArcaneSparkle;
    const drawElectricSpark = fxSprites.drawElectricSpark;
    const strokePolyline = fxSprites.strokePolyline;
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
      get townSnap() { return townSnap; },
      get duoDirector() { return duoDirector; },
      get duoChar() { return duoChar; },
      get mischiefDirector() { return mischiefDirector; },
      get statusBubbleEventId() { return statusBubbleEventId; },
      get getSpriteSize() { return getSpriteSize; },
      get getActiveLines() { return getActiveLines; },
      get spawnFood() { return spawnFood; },
      get triggerAction() { return triggerAction; },
      get startSpatial() { return startSpatial; },
      get startNap() { return startNap; },
      get wakeFromNap() { return wakeFromNap; },
      get duoResolveChar() { return duoResolveChar; },
      get getDuoSnapshot() { return getDuoSnapshot; },
      get duoSummon() { return duoSummon; },
      get duoDismiss() { return duoDismiss; },
      get mischiefStopAll() { return mischiefStopAll; },
      get statusInteraction() { return statusInteraction; },
      get completeOnboardingStep() { return completeOnboardingStep; },
      get generateShareCard() { return generateShareCard; },
      get resetPetPosition() { return resetPetPosition; }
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
    let dpr = displayLayout.effectiveDpr(window.devicePixelRatio, W, H);
    let focusMode = false;
    let userScale = Math.max(0.5, Math.min(2.0, Number(storage.get('scale', 1.0)) || 1.0));
    // R60 default tier table (engine/default-prefs.js): the default
    // is the finished product — hook reactions + volume reaction ON,
    // sound/follow/quiet one-click OFF, town/telegraph/atlas deep.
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
    let followCursorEnabled = bootPrefs.followCursorEnabled;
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
    // === R9 seasonal environment + holiday calendar + night deepening ===
    // Pure logic in engine/season-env.js (local date only, no network, no
    // weather API: weather is manual or a labelled per-day town derivation).
    // Ambient particles live in a budgeted local field around the pet so the
    // dirty rect stays small; quiet / reduced-motion suppress fully.
    const seasonApi = (window.PetApp && window.PetApp.seasonEnv) || null;
    let seasonPrefs = seasonApi
      ? seasonApi.sanitizePrefs(storage.get('seasonEnv.v1', null))
      : { enabled: false, holidayProps: false, weather: 'auto', season: 'auto' };
    let seasonEnvCache = null;
    let seasonEnvCacheMinute = -1;
    const ambientField = seasonApi ? seasonApi.createAmbientField({}) : null;
    let ambientPlan = { layers: [], total: 0 };
    let holidayPropX = null; // smoothed ground-prop anchor beside the pet
    let seasonTimer = null;

    function getSeasonEnv() {
      if (!seasonApi) return null;
      const now = new Date();
      const minuteKey = Math.floor(now.getTime() / 60000);
      if (!seasonEnvCache || minuteKey !== seasonEnvCacheMinute) {
        seasonEnvCache = seasonApi.resolveEnv(now, seasonPrefs);
        seasonEnvCacheMinute = minuteKey;
      }
      return seasonEnvCache;
    }
    function refreshAmbientPlan() {
      const env = getSeasonEnv();
      ambientPlan = (seasonApi && env)
        ? seasonApi.planAmbient(env, {
            enabled: seasonPrefs.enabled,
            holidayProps: seasonPrefs.holidayProps,
            quiet: quietMode,
            focus: focusMode,
            reducedMotion: prefersReducedMotion,
            width: W
          })
        : { layers: [], total: 0 };
      return ambientPlan;
    }
    // Once-a-day holiday greeting (waking hours, never quiet/focus). The
    // persisted key is written only when the line actually shows, so a
    // quiet morning defers instead of consuming the greeting.
    function maybeHolidayGreeting() {
      if (!seasonApi || document.hidden) return;
      const env = getSeasonEnv();
      const last = storage.get('seasonEnv.lastHolidayGreet', '');
      if (!seasonApi.shouldGreetHoliday(env, {
        hour: new Date().getHours(), quiet: quietMode, focus: focusMode,
        lastGreetKey: typeof last === 'string' ? last : ''
      })) return;
      const packs = window.PetApp && window.PetApp.seasonDialogue
        ? window.PetApp.seasonDialogue.packs : null;
      if (!packs) return;
      let voice = 'neutral';
      if (activeChar && activeChar.id === 'cowboy-panda') voice = 'tuanzi';
      else if (activeChar && activeChar.id === 'pixel-cat') voice = 'juzi';
      const scenes = (packs[voice] && packs[voice].scenes) || {};
      const lines = scenes[env.holiday.pool] ||
        ((packs.neutral && packs.neutral.scenes) || {})[env.holiday.pool] || [];
      if (!lines.length) return;
      const line = lines[Math.floor(Math.random() * lines.length)];
      say(line.text, 4600, false);
      spawnParticles('twinkleStar', prefersReducedMotion ? 1 : 4,
        pet.x, pet.y - getSpriteSize() * 0.9);
      storage.set('seasonEnv.lastHolidayGreet', env.holiday.id + '@' + env.holiday.dateKey);
    }
    function stepSeasonEnv(dt, groundY) {
      if (!seasonApi || !ambientField) return;
      refreshAmbientPlan();
      const halfW = Math.max(120, Math.min(260, W * 0.28));
      ambientField.tick(dt, ambientPlan, {
        cx: Math.max(halfW * 0.4, Math.min(W - halfW * 0.4, pet.x)),
        groundY: groundY,
        halfW: halfW,
        top: Math.max(0, groundY - 320)
      });
      // Holiday prop eases toward its spot beside the pet (no teleporting
      // with every step, no chasing across the screen).
      const env = getSeasonEnv();
      if (env && env.holiday && seasonPrefs.enabled && seasonPrefs.holidayProps && !quietMode) {
        // Only track while the pet is on the ground; climbing/hanging
        // leaves the prop where it stands instead of sliding after it.
        const anchorX = pet.y >= groundY - 4 ? pet.x
          : (holidayPropX !== null ? holidayPropX - (pet.dir >= 0 ? 118 : -118) : pet.x);
        const target = Math.max(48, Math.min(W - 48, anchorX + (pet.dir >= 0 ? 118 : -118)));
        holidayPropX = holidayPropX === null
          ? target
          : holidayPropX + (target - holidayPropX) * Math.min(1, dt * 1.6);
      } else {
        holidayPropX = null;
      }
    }
    function drawAmbientParticles() {
      if (!ambientField || ambientPlan.total <= 0) return;
      const t = pet.animTime;
      ctx.save();
      for (const p of ambientField.particles()) {
        const x = Math.round(p.x), y = Math.round(p.y);
        if (p.kind === 'petal') {
          ctx.globalAlpha = 0.75;
          ctx.fillStyle = p.seed > 0.5 ? '#F4B8C9' : '#F9D3DE';
          ctx.fillRect(x, y, Math.round(p.size), Math.max(2, Math.round(p.size * 0.6)));
        } else if (p.kind === 'pollen') {
          ctx.globalAlpha = 0.5;
          ctx.fillStyle = '#F2D98C';
          ctx.fillRect(x, y, 2, 2);
        } else if (p.kind === 'firefly') {
          const glow = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.8 + p.phase * 3));
          ctx.globalAlpha = glow * 0.35;
          ctx.fillStyle = '#FFE98A';
          ctx.fillRect(x - 3, y - 3, 8, 8);
          ctx.globalAlpha = glow;
          ctx.fillStyle = '#FFF6C4';
          ctx.fillRect(x, y, 2, 2);
        } else if (p.kind === 'leaf') {
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = p.seed > 0.66 ? '#C96F3B' : (p.seed > 0.33 ? '#D9A441' : '#A85638');
          const s = Math.round(p.size);
          ctx.fillRect(x, y, s, Math.max(2, s - 2));
          ctx.fillRect(x + s, y + 1, 2, 1);
        } else if (p.kind === 'snow') {
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = '#FFFFFF';
          const s = Math.round(p.size);
          ctx.fillRect(x, y, s, s);
        } else if (p.kind === 'rain') {
          ctx.globalAlpha = 0.45;
          ctx.fillStyle = '#9FC6E8';
          ctx.fillRect(x, y, 2, Math.round(p.size));
        } else if (p.kind === 'star') {
          const tw = prefersReducedMotion ? 0.8 : 0.45 + 0.55 * Math.abs(Math.sin(t * 1.3 + p.phase * 4));
          ctx.globalAlpha = tw * 0.9;
          ctx.fillStyle = '#FFEFC0';
          ctx.fillRect(x, y, 2, 2);
          if (p.seed > 0.7) { ctx.fillRect(x - 2, y + 0, 6, 1); ctx.fillRect(x + 0, y - 2, 1, 6); }
        } else if (p.kind === 'sparkle') {
          ctx.globalAlpha = 0.8;
          ctx.fillStyle = '#FFD64D';
          ctx.fillRect(x + 1, y, 2, 5);
          ctx.fillRect(x, y + 1, 5, 2);
        }
      }
      ctx.restore();
    }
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
    // Night deepening: a small lantern beside the pet + warm halo whose
    // strength follows the smooth night factor (R2 theme stays the switch).
    // Quiet suppresses it; reduced-motion keeps it static (no flicker).
    function drawNightLantern(sz, groundY) {
      const env = getSeasonEnv();
      if (!env || !seasonPrefs.enabled || quietMode) return;
      if (env.nightFactor <= 0.02 || pet.y < groundY - 4) return;
      const lx = pet.x - pet.dir * sz * 0.62;
      const ly = groundY - sz * 0.34;
      const flicker = prefersReducedMotion ? 1 : 1 + Math.sin(pet.animTime * 7.3) * 0.05;
      const radius = sz * 1.15 * flicker;
      ctx.save();
      ctx.globalAlpha = Math.min(1, env.nightFactor);
      ctx.drawImage(getGlowSprite('night-lantern', [[0, 'rgba(255, 196, 96, 0.34)'], [0.55, 'rgba(255, 170, 80, 0.14)'], [1, 'rgba(255, 170, 80, 0)']]), lx - radius, ly - radius, radius * 2, radius * 2);
      ctx.globalAlpha = 1;
      // Lantern body: cap, warm glass, base, handle.
      ctx.globalAlpha = Math.min(1, 0.35 + env.nightFactor);
      ctx.fillStyle = '#4A3428';
      ctx.fillRect(Math.round(lx - 6), Math.round(ly - 13), 12, 4);
      ctx.fillRect(Math.round(lx - 6), Math.round(ly + 9), 12, 4);
      ctx.fillRect(Math.round(lx - 1), Math.round(ly - 18), 2, 5);
      ctx.fillStyle = '#FFC460';
      ctx.fillRect(Math.round(lx - 5), Math.round(ly - 9), 10, 18);
      ctx.fillStyle = '#FFF0C8';
      ctx.fillRect(Math.round(lx - 2), Math.round(ly - 5), 4, 10);
      ctx.restore();
    }
    // Holiday ground prop (pixel, procedural; beside the pet, never a
    // click target). One small prop per holiday, drawn behind the pet.
    function drawHolidayProp(groundY) {
      const env = getSeasonEnv();
      if (!env || !env.holiday || holidayPropX === null) return;
      if (!seasonPrefs.enabled || !seasonPrefs.holidayProps || quietMode) return;
      const x = Math.round(holidayPropX), y = Math.round(groundY);
      ctx.save();
      switch (env.holiday.prop) {
        case 'lantern_red':
          ctx.fillStyle = '#4A3428'; ctx.fillRect(x - 2, y - 64, 4, 64);
          ctx.fillRect(x - 2, y - 64, 26, 4);
          ctx.fillStyle = '#C73E2E';
          ctx.beginPath(); ctx.ellipse(x + 22, y - 44, 13, 16, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#F2C14E';
          ctx.fillRect(x + 16, y - 62, 12, 4); ctx.fillRect(x + 16, y - 30, 12, 4);
          ctx.fillRect(x + 21, y - 26, 2, 12);
          ctx.fillStyle = '#FFE9B8'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('福', x + 22, y - 40); ctx.textAlign = 'left';
          break;
        case 'pine_tree':
          ctx.fillStyle = '#6B4A2F'; ctx.fillRect(x - 4, y - 14, 8, 14);
          ctx.fillStyle = '#3E6B4F';
          ctx.beginPath(); ctx.moveTo(x, y - 84); ctx.lineTo(x + 26, y - 40); ctx.lineTo(x - 26, y - 40); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(x, y - 64); ctx.lineTo(x + 32, y - 12); ctx.lineTo(x - 32, y - 12); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#FFD64D'; ctx.fillRect(x - 3, y - 92, 6, 6);
          ctx.fillStyle = '#C73E2E'; ctx.fillRect(x - 14, y - 34, 5, 5); ctx.fillRect(x + 10, y - 48, 5, 5);
          ctx.fillStyle = '#F2C14E'; ctx.fillRect(x + 14, y - 24, 5, 5); ctx.fillRect(x - 8, y - 56, 5, 5);
          break;
        case 'pumpkin':
          ctx.fillStyle = '#D97A2B';
          ctx.beginPath(); ctx.ellipse(x, y - 16, 22, 16, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#3E6B4F'; ctx.fillRect(x - 3, y - 38, 6, 8);
          ctx.fillStyle = '#3A2318';
          ctx.fillRect(x - 12, y - 22, 6, 6); ctx.fillRect(x + 6, y - 22, 6, 6);
          ctx.fillRect(x - 10, y - 10, 20, 4); ctx.fillRect(x - 4, y - 6, 4, 4); ctx.fillRect(x + 4, y - 6, 4, 4);
          ctx.fillStyle = 'rgba(255,196,96,0.85)';
          ctx.fillRect(x - 11, y - 21, 4, 4); ctx.fillRect(x + 7, y - 21, 4, 4);
          break;
        case 'mooncake':
          ctx.fillStyle = '#8A6642'; ctx.fillRect(x - 24, y - 8, 48, 8);
          ctx.fillStyle = '#D9A441';
          ctx.beginPath(); ctx.ellipse(x, y - 16, 18, 9, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#B57F2E'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('月', x, y - 12); ctx.textAlign = 'left';
          ctx.fillStyle = '#F7EEDD';
          ctx.beginPath(); ctx.arc(x + 30, y - 52, 11, 0, Math.PI * 2); ctx.fill();
          break;
        case 'rose':
          ctx.fillStyle = '#3E6B4F'; ctx.fillRect(x - 2, y - 34, 4, 34);
          ctx.fillRect(x - 12, y - 20, 10, 5); ctx.fillRect(x + 2, y - 26, 10, 5);
          ctx.fillStyle = '#C73E5E';
          ctx.beginPath(); ctx.arc(x, y - 42, 10, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#E56B8C';
          ctx.beginPath(); ctx.arc(x - 3, y - 45, 5, 0, Math.PI * 2); ctx.fill();
          break;
        case 'pinwheel':
          ctx.fillStyle = '#8A6642'; ctx.fillRect(x - 2, y - 44, 4, 44);
          for (let i = 0; i < 4; i++) {
            const a = pet.animTime * (prefersReducedMotion ? 0 : 2.2) + i * Math.PI / 2;
            ctx.fillStyle = ['#C73E2E', '#F2C14E', '#4E7FA8', '#7A9B6D'][i];
            ctx.beginPath();
            ctx.moveTo(x, y - 52);
            ctx.lineTo(x + Math.cos(a) * 18, y - 52 + Math.sin(a) * 18);
            ctx.lineTo(x + Math.cos(a + 0.7) * 12, y - 52 + Math.sin(a + 0.7) * 12);
            ctx.closePath(); ctx.fill();
          }
          ctx.fillStyle = '#F7EEDD'; ctx.fillRect(x - 3, y - 55, 6, 6);
          break;
        case 'firework':
          ctx.fillStyle = '#4A3428'; ctx.fillRect(x - 5, y - 22, 10, 22);
          ctx.fillStyle = '#C73E2E'; ctx.fillRect(x - 5, y - 22, 10, 6);
          for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4 + (prefersReducedMotion ? 0 : Math.sin(pet.animTime * 2) * 0.1);
            ctx.fillStyle = i % 2 ? '#FFD64D' : '#E56B8C';
            ctx.fillRect(Math.round(x + Math.cos(a) * 22) - 2, Math.round(y - 58 + Math.sin(a) * 22) - 2, 4, 4);
            ctx.fillRect(Math.round(x + Math.cos(a) * 13) - 1, Math.round(y - 58 + Math.sin(a) * 13) - 1, 3, 3);
          }
          break;
        case 'wrench_flag':
          ctx.fillStyle = '#4A3428'; ctx.fillRect(x - 2, y - 66, 4, 66);
          ctx.fillStyle = '#C73E2E'; ctx.fillRect(x + 2, y - 66, 34, 20);
          ctx.fillStyle = '#F7EEDD'; ctx.font = 'bold 11px sans-serif';
          ctx.fillText('★', x + 8, y - 51);
          break;
        default:
          break;
      }
      ctx.restore();
    }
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
    const characterListeners = [];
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
    const INTERACTIVE_UI_IDS = ['ceremony-overlay', 'help-overlay',
      'update-banner', 'storage-error-toast', 'startup-error-banner',
      'loop-fatal-banner'];
    function isInteractivePoint(mx, my) {
      if (thunderboltMode) return true;
      const uiNodes = [pillBtn, panel, ctxMenu, thunderboltHud,
        ...INTERACTIVE_UI_IDS.map((id) => document.getElementById(id))];
      for (const node of uiNodes) {
        if (!node || node.classList.contains('hidden')) continue;
        const r = node.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (mx >= r.left - 4 && mx <= r.right + 4 && my >= r.top - 4 && my <= r.bottom + 4) return true;
      }
      if (hitTestPet(mx, my) || hitTestCompanion(mx, my)) return true;
      for (const f of foods) {
        if (Math.hypot(mx - f.x, my - f.y) < 28) return true;
      }
      return false;
    }

    function syncMouseIgnoreFromPoint(mx, my) {
      if (thunderboltMode) {
        setElectronIgnoreMouse(false);
        return;
      }
      if (electronPointerDown) return;
      setElectronIgnoreMouse(!isInteractivePoint(mx, my));
    }

    // Create floating pixel HUD banner for Thunderbolt aim mode
    let thunderboltHud = document.getElementById('thunderbolt-hud');
    if (!thunderboltHud) {
      thunderboltHud = document.createElement('div');
      thunderboltHud.id = 'thunderbolt-hud';
      thunderboltHud.className = 'hidden';
      thunderboltHud.innerHTML = `
        <span class="tb-hud-text">十万伏特瞄准中：左键点哪电哪（按住可扫射）｜ 右键 / ESC 退出</span>
        <button class="icon-btn tb-hud-exit" id="btn-exit-thunderbolt">× 退出</button>
      `;
      document.body.appendChild(thunderboltHud);
    }
    const btnExitThunderbolt = thunderboltHud.querySelector('#btn-exit-thunderbolt');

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
      get thunderboltMode() { return thunderboltMode; },
      get autoHotUpdate() { return autoHotUpdate; },
      get focusMode() { return focusMode; },
      get pet() { return pet; },
      get foods() { return foods; },
      get director() { return director; },
      get wakeLoopNow() { return wakeLoopNow; },
      get quietMode() { return quietMode; },
      get petState() { return pet ? pet.state : ''; },
      get duoActive() { return Boolean(duoFrame && duoFrame.active); },
      get mischiefActive() { return Boolean(mischiefFrame && mischiefFrame.active); },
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
      nap: false, thunderbolt: false, hidden: false,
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
      pose: director ? director.pose : null
    };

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
    // R9+R23: merge seasonal/holiday + expansion scenes into the dialogue
    // packs by CONCATENATING line arrays per scene (clone per voice so the
    // source data stays untouched for pack export; a missing extra pack
    // degrades to the base pool instead of dropping dialogue entirely).
    const mergedDialoguePacks = (() => {
      const base = window.PetApp.dialoguePools ? window.PetApp.dialoguePools.packs : null;
      if (!base) return base;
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

    // === R8 pet packs: host wiring lives in pack-host.js (R41 verbatim
    // move). Aliases keep every call site below unchanged;
    // packVoiceByCharId is read through the module getter (reassigned on
    // rebuild), packListeners keeps its stable array identity.
    const packHost = window.PetApp.packHost.createPackHost({
      storage,
      behaviorEngine,
      emitListeners,
      get activeChar() { return activeChar; }
    });
    const packListeners = packHost.packListeners;
    const getPackSnapshot = packHost.getPackSnapshot;
    const installPack = packHost.installPack;
    const setPackEnabled = packHost.setPackEnabled;
    const uninstallPack = packHost.uninstallPack;
    const getPackRecord = packHost.getPackRecord;
    // === R5 status visualization (telegraph station host) ===
    // Bubble priority queue + agent persistent states live in the pure
    // status-state-machine; this host only renders commands. The bubble is
    // display-only this round: it keeps pointer-events:none so the
    // click-through window never toggles ignore-mouse for it (no flicker);
    // hover-freeze is computed from the cursor poll position instead.
    const statusSM = (window.PetApp && window.PetApp.statusStateMachine) || null;
    let statusState = statusSM ? statusSM.createStatusState() : null;
    let statusConfig = statusSM
      ? statusSM.sanitizeStatusConfig(storage.get('statusHook.config', null))
      : { soundEnabled: false, builtins: { network: true, powerIdle: true } };
    let statusRecentEvents = statusSM
      ? statusSM.pruneRecentEvents(storage.get('statusHook.recentEvents', []), Date.now())
      : [];
    const statusListeners = [];
    let statusBubbleEventId = null;
    let statusSnoozeTimers = [];
    let statusWakeCooldownUntil = 0;
    let statusNetTimer = null;
    let statusNetWasOffline = false;
    let statusLastTickAt = Date.now();
    let statusHoverBubble = false;
    let statusIntervalTimer = null;
    let statusUnsubs = [];

    function statusEnv() {
      return {
        quietMode,
        focusMode,
        soundEnabled: Boolean(statusConfig.soundEnabled),
        characterId: behaviorVoiceId()
      };
    }

    function getStatusSnapshot() {
      const agents = statusState
        ? Object.keys(statusState.agents).map((k) => Object.assign({}, statusState.agents[k]))
        : [];
      agents.sort((a, b) => b.updatedAt - a.updatedAt);
      return {
        config: JSON.parse(JSON.stringify(statusConfig)),
        agents,
        badges: statusState ? statusState.badges.slice() : [],
        trayDotColor: statusState ? statusState.trayDotColor : null,
        recentEvents: statusRecentEvents.slice(),
        quietMode,
        focusMode
      };
    }

    function emitStatusChanged() {
      emitListeners(statusListeners, getStatusSnapshot());
    }

    function syncStatusEnvFlags() {
      if (IS_ELECTRON && window.desktopPet && typeof window.desktopPet.statusSyncEnvFlags === 'function') {
        try { window.desktopPet.statusSyncEnvFlags({ quietMode, focusMode }); } catch (_) {}
      }
    }

    const STATUS_ICON_GLYPHS = Object.assign(Object.create(null), {
      star: 'star', badge: 'medal', hat: 'hat', bell: 'bell', coffee: 'coffee', water: 'droplet',
      wrench: 'wrench', hammer: 'hammer', check: 'check', cross: 'x', question: 'help',
      bolt: 'bolt', wifi: 'wifi', clock: 'timer', cookie: 'cookie', scroll: 'scroll'
    });

    function renderStatusBubble(payload) {
      clearBubbleTimer();
      statusBubbleEventId = payload.eventId;
      bubbleEl.className = 'visible status-bubble status-' + (payload.style || 'paper') +
        (payload.compact ? ' status-compact' : '');
      bubbleEl.textContent = '';
      const titleEl = document.createElement('div');
      titleEl.className = 'status-bubble-title';
      const glyph = payload.icon ? STATUS_ICON_GLYPHS[payload.icon] : null;
      if (glyph && window.PetApp.iconSet) titleEl.appendChild(window.PetApp.iconSet.iconSpan(document, glyph, 14)); titleEl.appendChild(document.createTextNode(payload.title || ''));
      bubbleEl.appendChild(titleEl);
      if (payload.body) {
        const bodyEl = document.createElement('div');
        bodyEl.className = 'status-bubble-body';
        bodyEl.textContent = payload.body;
        bubbleEl.appendChild(bodyEl);
      }
      updateBubblePosition(true);
    }

    function hideStatusBubble() {
      statusBubbleEventId = null;
      statusHoverBubble = false;
      bubbleEl.classList.remove('visible');
      bubbleEl.className = '';
      resetBubblePositionCache();
    }

    function applyStatusCommands(commands) {
      if (!Array.isArray(commands)) return;
      for (const cmd of commands) {
        if (!cmd || !cmd.kind) continue;
        const p = cmd.payload || {};
        if (cmd.kind === 'SHOW_BUBBLE') {
          renderStatusBubble(p);
        } else if (cmd.kind === 'HIDE_BUBBLE') {
          if (statusBubbleEventId === p.eventId) hideStatusBubble();
        } else if (cmd.kind === 'TRIGGER_ACTION') {
          pet.idleTime = 0;
          if (pet.state === 'nap' && (p.action === 'cheer' || p.action === 'tapBoard')) {
            wakeFromNap({});
          }
          const sz = getSpriteSize();
          if (p.action === 'cheer') spawnParticles('confetti', prefersReducedMotion ? 3 : 10, pet.x, pet.y - sz * 0.82);
          else if (p.action === 'tapBoard') spawnParticles('star', prefersReducedMotion ? 1 : 3, pet.x + pet.dir * sz * 0.3, pet.y - sz * 0.8);
          else if (p.action === 'nudgeCup') spawnParticles('waterDrop', prefersReducedMotion ? 1 : 4, pet.x + pet.dir * sz * 0.2, pet.y - sz * 0.65);
          else if (p.action === 'checkOff') spawnParticles('check', prefersReducedMotion ? 1 : 2, pet.x + pet.dir * sz * 0.14, pet.y - sz * 0.86);
          else if (p.action === 'scratch') spawnParticles('sweat', 1, pet.x + pet.dir * sz * 0.24, pet.y - sz * 0.8);
          else if (p.action === 'salute' || p.action === 'nod' || p.action === 'waveFlag') {
            spawnParticles('twinkleStar', prefersReducedMotion ? 1 : 3, pet.x, pet.y - sz * 0.85);
          }
        } else if (cmd.kind === 'PLAY_SOUND') {
          if (!quietMode && audio && typeof audio[p.sound] === 'function') audio[p.sound]();
        } else if (cmd.kind === 'UPDATE_TRAY_DOT') {
          if (IS_ELECTRON && window.desktopPet && typeof window.desktopPet.statusSetTrayDot === 'function') {
            try { window.desktopPet.statusSetTrayDot(p.color || null); } catch (_) {}
          }
        } else if (cmd.kind === 'SCHEDULE_SNOOZE') {
          const timer = setTimeout(() => {
            statusSnoozeTimers = statusSnoozeTimers.filter((t) => t !== timer);
            if (p.event) ingestStatusEvent(p.event, { log: false });
          }, Math.max(0, Number(p.delayMs) || 600000));
          statusSnoozeTimers.push(timer);
        } else if (cmd.kind === 'OPEN_TOOLBOX') {
          const tabBtn = document.querySelector(`[data-tab="${p.toolId || 'status-hook'}"]`);
          if (panel.classList.contains('hidden') && typeof window.PetApp.toggleToolbox === 'function') {
            window.PetApp.toggleToolbox();
          }
          if (tabBtn) tabBtn.click();
        }
      }
    }

    // Defense in depth: the main-process server already validated external
    // events, but the renderer re-whitelists before anything reaches the
    // DOM (title/body are only ever assigned via textContent regardless).
    function sanitizeIncomingStatusEvent(ev) {
      if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return null;
      const TYPES = ['focus.start', 'focus.end', 'build.success', 'build.fail', 'download.done',
        'agent.thinking', 'agent.waiting', 'agent.done', 'agent.error', 'custom'];
      if (!TYPES.includes(ev.type)) return null;
      const cleanText = (v, max) => {
        if (typeof v !== 'string') return null;
        const s = v.replace(/[\u0000-\u001f\u007f]/g, '').replace(/<[^>]*>/g, '').trim().slice(0, max);
        return s || null;
      };
      const cleanId = (v, fallback) => (typeof v === 'string' && /^[a-zA-Z0-9._-]{1,32}$/.test(v) && v !== '__proto__' && v !== 'constructor' && v !== 'prototype' ? v : fallback); // R55 F1
      const action = (ev.action && typeof ev.action === 'object' && !Array.isArray(ev.action)) ? ev.action : {};
      return {
        id: typeof ev.id === 'string' && ev.id.length <= 64 ? ev.id : 'evt_' + Math.random().toString(36).slice(2, 14),
        origin: ev.origin === 'builtin' ? 'builtin' : 'http',
        type: ev.type,
        subtype: cleanText(ev.subtype, 32),
        title: cleanText(ev.title, 60),
        body: cleanText(ev.body, 200),
        level: ['info', 'success', 'warn', 'error'].includes(ev.level) ? ev.level : 'info',
        priority: Number.isInteger(ev.priority) ? Math.max(0, Math.min(3, ev.priority)) : 0,
        ttl: Number.isFinite(ev.ttl) ? ev.ttl : null,
        icon: typeof ev.icon === 'string' && STATUS_ICON_GLYPHS[ev.icon] ? ev.icon : null,
        sound: ['chime', 'woodblock', 'spur'].includes(ev.sound) ? ev.sound : null,
        source: cleanId(ev.source, 'external'),
        agentId: cleanId(ev.agentId, ev.type.indexOf('agent.') === 0 ? 'default' : null),
        dedupeKey: cleanText(ev.dedupeKey, 64),
        silent: ev.silent === true,
        action: {
          kind: 'open_tool',
          toolId: cleanId(action.toolId, 'status-hook'),
          snoozable: action.snoozable === true,
          snoozeCount: Number.isInteger(action.snoozeCount) ? Math.max(0, Math.min(3, action.snoozeCount)) : 0
        },
        receivedAt: Number.isFinite(ev.receivedAt) ? ev.receivedAt : Date.now(),
        suppressedReason: null
      };
    }

    function ingestStatusEvent(event, opts) {
      if (!statusSM || !statusState) return null;
      const clean = sanitizeIncomingStatusEvent(event);
      if (!clean) return null;
      const now = Date.now();
      const res = statusSM.ingestEvent(statusState, clean, now, statusEnv());
      statusState = res.nextState;
      clean.suppressedReason = res.suppressedReason || null;
      if (!opts || opts.log !== false) {
        statusRecentEvents = statusSM.appendRecentEvent(statusRecentEvents, clean, now);
        storage.set('statusHook.recentEvents', statusRecentEvents);
      }
      applyStatusCommands(res.commands);
      emitStatusChanged();
      wakeLoopNow();
      return res;
    }

    function ingestBuiltinStatus(partial) {
      if (!statusSM) return null;
      return ingestStatusEvent(statusSM.makeBuiltinEvent(partial, Date.now()));
    }

    function statusInteraction(interaction) {
      if (!statusSM || !statusState) return;
      const res = statusSM.handleBubbleInteraction(statusState, interaction, Date.now(), statusEnv());
      statusState = res.nextState;
      applyStatusCommands(res.commands);
      emitStatusChanged();
      wakeLoopNow();
    }

    function statusEnvChanged(prevEnv) {
      if (!statusSM || !statusState) return;
      const res = statusSM.onEnvChange(statusState, prevEnv, statusEnv(), Date.now());
      statusState = res.nextState;
      applyStatusCommands(res.commands);
      syncStatusEnvFlags();
      emitStatusChanged();
    }

    function tickStatusHost() {
      if (!statusSM || !statusState) return;
      const now = Date.now();
      // State machine deep-clones per tick; 10 ticks/s is plenty for
      // bubble countdown/preempt (300ms) and agent expiry.
      if (now - statusLastTickAt < 100) return;
      const deltaMs = Math.max(0, now - statusLastTickAt);
      statusLastTickAt = now;
      // Hover-freeze from cursor position (bubble itself is click-through).
      if (statusBubbleEventId && cursorKnown) {
        const rect = bubbleEl.getBoundingClientRect();
        const inside = pointerX >= rect.left && pointerX <= rect.right &&
          pointerY >= rect.top && pointerY <= rect.bottom;
        if (inside !== statusHoverBubble) {
          statusHoverBubble = inside;
          statusInteraction({ type: inside ? 'HOVER_ENTER' : 'HOVER_LEAVE' });
        }
      }
      const prevAgentCount = Object.keys(statusState.agents).length;
      const prevBadgeCount = statusState.badges.length;
      const res = statusSM.tickStatus(statusState, deltaMs, now, statusEnv());
      statusState = res.nextState;
      const membershipChanged =
        Object.keys(statusState.agents).length !== prevAgentCount ||
        statusState.badges.length !== prevBadgeCount;
      if ((res.commands && res.commands.length) || membershipChanged) {
        applyStatusCommands(res.commands);
        emitStatusChanged();
        wakeLoopNow();
      }
    }

    function drawStatusOverlay(sz) {
      if (!statusSM || !statusState) return;
      const primary = statusSM.getPrimaryAgent(statusState);
      const badges = statusState.badges || [];
      if (!primary && badges.length === 0) return;
      const now = Date.now();
      const still = prefersReducedMotion || quietMode;
      ctx.save();
      if (quietMode) {
        // Quiet iron rule: one static 8px dot, nothing animated.
        const color = statusState.trayDotColor || (badges[0] && badges[0].color) || '#E08A4C';
        ctx.fillStyle = color;
        ctx.strokeStyle = '#F7EEDD';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pet.x + sz * 0.42, pet.y - sz * 0.8, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        return;
      }
      if (primary) {
        const hatColors = { thinking: '#3E4A6B', waiting: '#E08A4C', done: '#7A9B6D', error: '#B5543F' };
        const hat = hatColors[primary.status] || '#3E4A6B';
        const hx = pet.x;
        const hy = pet.y - sz * 0.84;
        const tilt = primary.status === 'error' ? -0.24 : 0;
        ctx.translate(hx, hy);
        ctx.rotate(tilt);
        ctx.fillStyle = hat;
        ctx.fillRect(-sz * 0.3, -3, sz * 0.6, 5); // brim
        ctx.fillRect(-sz * 0.19, -sz * 0.13, sz * 0.38, sz * 0.13); // crown
        ctx.fillStyle = '#F7EEDD';
        ctx.fillRect(-sz * 0.19, -6, sz * 0.38, 3); // band
        ctx.rotate(-tilt);
        ctx.translate(-hx, -hy);
        if (primary.status === 'thinking') {
          ctx.fillStyle = '#4A3428';
          for (let i = 0; i < 3; i++) {
            const bob = still ? 0 : Math.sin(now / 190 + i * 1.1) * 3;
            ctx.beginPath();
            ctx.arc(hx - 14 + i * 14, hy - sz * 0.3 + bob, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (primary.status === 'waiting' || primary.status === 'error') {
          // Held sign board at the pet's side + breathing question bubble.
          const sx = pet.x + pet.dir * sz * 0.46;
          const sy = pet.y - sz * 0.58;
          const sway = still ? 0 : Math.sin(now / 380) * 2;
          ctx.fillStyle = '#8C6239';
          ctx.fillRect(sx - 2, sy + 8, 4, 18);
          ctx.fillStyle = '#F7EEDD';
          ctx.strokeStyle = primary.status === 'waiting' ? '#E08A4C' : '#B5543F';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(sx - 15 + sway, sy - 16, 30, 26, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#4A3428';
          ctx.font = 'bold 15px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(primary.status === 'waiting' ? '批' : '卡', sx + sway, sy - 2);
          const alpha = still ? 0.95 : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(now / 380));
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#F3E3C8';
          ctx.strokeStyle = '#E08A4C';
          ctx.beginPath();
          ctx.arc(hx + sz * 0.34, hy - sz * 0.34, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#B5543F';
          ctx.font = 'bold 14px sans-serif';
          ctx.fillText('?', hx + sz * 0.34, hy - sz * 0.34 + 1);
        } else if (primary.status === 'done') {
          ctx.fillStyle = '#7A9B6D';
          ctx.font = 'bold 20px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', hx + sz * 0.32, hy - sz * 0.3);
        }
        const agentCount = Object.keys(statusState.agents).length;
        if (agentCount >= 2) {
          ctx.fillStyle = '#F7EEDD';
          ctx.strokeStyle = '#8C6239';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pet.x + sz * 0.44, pet.y - 8, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#4A3428';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(agentCount), pet.x + sz * 0.44, pet.y - 7);
        }
      } else if (badges.length > 0) {
        const badge = badges[badges.length - 1];
        ctx.fillStyle = badge.color || '#E08A4C';
        ctx.strokeStyle = '#F7EEDD';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pet.x + sz * 0.42, pet.y - sz * 0.8, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    let focusStartedAtMs = 0;
    let behaviorTickAccumSec = 0;
    let behaviorPersistTimer = null;

    function behaviorVoiceId() {
      // R8: an enabled pet pack attached to the active character owns
      // its voice; pack scenes win, missing pools fall back to neutral
      // inside the behavior engine.
      if (activeChar && packHost.packVoiceByCharId[activeChar.id]) {
        return 'pack:' + packHost.packVoiceByCharId[activeChar.id];
      }
      if (activeChar && activeChar.id === 'cowboy-panda') return 'tuanzi';
      if (activeChar && activeChar.id === 'pixel-cat') return 'juzi';
      return 'neutral'; // imported PNG: neutral pool, never a named voice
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
        // R4: real three-state values drive DSL conditions + weights.
        energy: townSnap ? Math.round(townSnap.state.energy) : 60,
        mood: townSnap ? Math.round(townSnap.state.mood) : 60,
        bondLevel: townSnap ? townSnap.bondLevel : 0,
        weightMultipliers: townModifiers() ? townModifiers().multipliers : null,
        petState,
        edge,
        idleMs: Math.round((pet.idleTime || 0) * 1000),
        awayHours: behaviorAwayHours,
        combo: 0,
        // R9: env from local date / manual pick / labelled town derivation
        // (season-env.js); never a weather API.
        weather: getSeasonEnv() ? getSeasonEnv().weather : 'unknown',
        season: getSeasonEnv() ? getSeasonEnv().season : '',
        holiday: getSeasonEnv() && getSeasonEnv().holiday ? getSeasonEnv().holiday.id : '',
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

    // === R4 town: three-state nurturing + star bounty economy ===
    // Pure logic lives in engine/town-engine.js; the host owns timers,
    // speech gating (quiet/focus via say), the food queue and rendering.
    // Missing module degrades to pre-R4 behavior everywhere.
    const townCatalog = (window.PetApp && window.PetApp.townEngine) || null;
    let townStore = null;
    let townSnap = null;
    let townModsCache = null;
    let townModsCacheAt = 0;
    let townHeartbeatTimer = null;
    try {
      if (townCatalog && typeof townCatalog.createTownStore === 'function') {
        townStore = townCatalog.createTownStore({
          storage,
          now: () => Date.now(),
          rng: Math.random,
          getCharId: () => activeChar.id
        });
      }
    } catch (_) { townStore = null; }

    function refreshTownSnap() {
      townSnap = townStore ? townStore.getSnapshot() : null;
      townModsCache = null;
    }
    function townModifiers() {
      if (!townStore || !townSnap || !townCatalog) return null;
      const now = Date.now();
      if (townModsCache && now - townModsCacheAt < 5000) return townModsCache;
      try {
        townModsCache = townCatalog.computeWeightMultipliers(townSnap.state, {
          hour: new Date().getHours(),
          patrolling: focusMode,
          idleLong: (pet.idleTime || 0) > 5400
        });
      } catch (_) { townModsCache = null; }
      townModsCacheAt = now;
      return townModsCache;
    }
    // Badge / bond-level celebrations: delayed so they never overwrite the
    // tool-completion line, and always through say() (quiet hard gate).
    function townAnnounce(result) {
      if (!result || typeof result !== 'object') return;
      const badges = Array.isArray(result.newBadges) ? result.newBadges : [];
      badges.forEach((b, i) => {
        setTimeout(() => {
          if (quietMode || focusMode) return;
          say(`解锁徽章「${b.name}」！${b.desc || ''}`, 3600);
          spawnParticles('twinkleStar', prefersReducedMotion ? 1 : 4, pet.x, pet.y - getSpriteSize() * 0.9);
        }, 2700 + i * 3800);
      });
      if (result.leveledUpTo != null && townCatalog && townCatalog.BOND_LEVELS) {
        const lvl = townCatalog.BOND_LEVELS[result.leveledUpTo];
        setTimeout(() => {
          if (!quietMode && !focusMode && lvl) {
            say(`亲密度 Lv.${result.leveledUpTo}「${lvl.title}」——搭档，越来越默契了。`, 3800);
          }
        }, 2700 + badges.length * 3800);
      }
    }
    // Logical-day rollover: yesterday's completed warrants move to the
    // town archive (cap 500); active ones stay on the board untouched.
    function archiveTodosOnRollover() {
      try {
        const raw = storage.get('todos', []);
        if (!Array.isArray(raw)) return;
        const today = townCatalog ? townCatalog.getLogicalDate(new Date()) : '';
        const keep = [];
        const archive = [];
        for (const t of raw) {
          if (t && t.done && t.completedAt &&
              townCatalog && townCatalog.getLogicalDate(new Date(t.completedAt)) !== today) {
            archive.push(t);
          } else keep.push(t);
        }
        if (archive.length === 0) return;
        const prev = storage.get('town.archive', []);
        const prevList = Array.isArray(prev) ? prev : [];
        const seenIds = new Set(prevList.map((t) => t && t.id));
        const fresh = archive.filter((t) => !(t && seenIds.has(t.id))); // R55 E5 dedupe
        const merged = prevList.concat(fresh).slice(-500);
        storage.set('town.archive', merged);
        storage.set('todos', keep);
        // R55 E5: bump a version so an open todo panel reloads instead
        // of resurrecting archived rows on its next save.
        storage.set('todos.archiveVersion', (Number(storage.get('todos.archiveVersion', 0)) || 0) + 1);
      } catch (_) {}
    }
    if (townStore) {
      refreshTownSnap();
      townStore.subscribe(() => refreshTownSnap());
      let townStart = null;
      try { townStart = townStore.startup(); } catch (_) { townStart = null; }
      if (townStart && townStart.rolledOver) archiveTodosOnRollover();
      if (townStart && Array.isArray(townStart.generated) && townStart.generated.length > 0) {
        setTimeout(() => {
          if (!quietMode && !focusMode && !document.hidden) {
            say('小镇邮箱有新来信，去工具箱「小镇」页签看看吧~', 4200);
          }
        }, 3600);
      }
      // 60s heartbeat: decay/regen + rollover, never per-frame.
      townHeartbeatTimer = setInterval(() => {
        try {
          const res = townStore.tick({
            elapsedMs: 60000,
            hour: new Date().getHours(),
            isNapping: pet.state === 'nap',
            patrolling: focusMode
          });
          archiveTodosOnRollover();
          if (res && res.rolledOver) {
            // Always-open pet still gets the new day's letter at 04:00.
            try {
              const mailRes = townStore.startup();
              if (mailRes && mailRes.generated && mailRes.generated.length > 0 &&
                  !quietMode && !focusMode && !document.hidden) {
                say('小镇邮箱有新来信，去工具箱「小镇」页签看看吧~', 4200);
              }
            } catch (_) {}
          }
        } catch (_) {}
      }, 60000);
      const townBeforeFlush = () => {
        refundUneatenTownFoods();
        try { townStore.flush(); } catch (_) {}
      };
      if (storage.onBeforeFlush) storage.onBeforeFlush(townBeforeFlush);
      else window.addEventListener('beforeunload', townBeforeFlush);
    }
    function refundUneatenTownFoods() {
      if (!townStore) return;
      // R6: food reserved into the snatch skit is not in `foods`; refund
      // shop food if we exit mid-skit so inventory never evaporates.
      if (typeof duoPendingFood !== 'undefined' && duoPendingFood) {
        const k = duoPendingFood.kind;
        duoPendingFood = null;
        if (k !== 'apple' && k !== 'bamboo') {
          try { townStore.refundFeed(k); } catch (_) {}
        }
      }
      for (const f of foods) {
        if (f.kind !== 'apple' && f.kind !== 'bamboo' && !f.eaten) {
          try { townStore.refundFeed(f.kind); } catch (_) {}
          f.eaten = true;
        }
      }
    }
    function townInteract(type) {
      if (!townStore) return;
      try { townAnnounce(townStore.applyInteraction(type)); } catch (_) {}
    }
    // Shop food -> existing food queue (MAX_FOOD_QUEUE). Reserve consumes
    // inventory only when the pet is not full; spawn failure refunds.
    function feedTownFood(foodId) {
      if (!townStore) return { ok: false, reason: 'no_town' };
      if ((typeof duoPendingFood !== 'undefined' && duoPendingFood) ||
          foods.some((f) => f.kind !== 'apple' && f.kind !== 'bamboo')) {
        say('先把嘴里这份吃完，下一份在马鞍袋里等着~', 2400);
        return { ok: false, reason: 'in_flight' };
      }
      let res;
      try { res = townStore.reserveFeed(foodId); } catch (_) { return { ok: false, reason: 'error' }; }
      if (!res || !res.ok) {
        if (res && res.reason === 'full_cooldown') {
          say('肚子圆了，食物先留在马鞍袋里，待会儿再吃~', 2600);
        }
        return res || { ok: false, reason: 'error' };
      }
      const food = townCatalog && (townCatalog.FOOD_CATALOG || []).find((f) => f.id === foodId);
      const spawned = spawnFood(foodId, pet.x + (pet.x > W / 2 ? -150 : 150), pet.y - 140);
      if (!spawned) {
        try { townStore.refundFeed(foodId); } catch (_) {}
        return { ok: false, reason: 'queue_full' };
      }
      return { ok: true, line: food ? `投喂${food.name}~` : '' };
    }

    // === R6 duo: lightweight companion FSM + duo-skit director ===
    // Pure logic lives in engine/duo-engine.js + data/duo-scripts.js +
    // data/duo-dialogue.js (lines never hard-coded in scripts/host).
    // Companion reuses spriteRenderer.drawCharacter with a pet-like state
    // at 0.875 scale; single window/canvas, existing dirty-rect union
    // extended with the companion box (measured: +16% clear area at
    // follow distance, far cheaper than a second window/process).
    // Bond is the SAME R4 town bond: skit unlocks read bondLevel and
    // completions grant town bond via applyInteraction('duo_skit').
    // Duo is 100% free (companion layer, never Pro-gated). Default mode
    // is resident; first summon asks resident-vs-visit once. The summon
    // shortcut is off by default (IDE/IME surface; R44 opt-in per row
    // in the wardrobe); summon via menu/station. Dual PNG unsupported in
    // v1: at most one imported PNG on screen (primary XOR secondary).
    const duoApi = (window.PetApp && window.PetApp.duoEngine) || null;
    const duoScriptsData = (window.PetApp && window.PetApp.duoScripts) || null;
    const duoDialogueData = (window.PetApp && window.PetApp.duoDialogue) || null;
    let duoDirector = null;
    try {
      if (duoApi && duoScriptsData && duoDialogueData &&
          typeof duoApi.createDuoDirector === 'function') {
        duoDirector = duoApi.createDuoDirector({
          scripts: duoScriptsData.scripts || [],
          lines: duoDialogueData.lines || {},
          rng: Math.random,
          persisted: storage.get('duo.state.v1', null)
        });
      }
    } catch (_) { duoDirector = null; }
    const duoListeners = [];
    let duoFrame = null;
    // R7 mischief director state (assigned in the mischief section below;
    // declared here so duoEnv/update closures can read it safely).
    let mischiefDirector = null;
    let mischiefFrame = null;
    const mischiefListeners = [];
    let duoChar = null;          // resolved secondary character def
    let duoPersistTimer = null;
    let duoPendingEvent = null;  // {name, expiresAt} waiting out focus mode
    let duoPendingFood = null; // {kind, charId} reserved into feed skit
    let duoDodgeTimer = null;
    let duoBootTimer = null;
    let duoDrag = null;          // companion drag {moved, startX, startY, offX}
    let duoBubbleTimeout = null;
    const duoBubbleEl = document.getElementById('duo-bubble');
    const duoPet = {
      x: 120, y: getGroundY(), vx: 0, vy: 0, dir: 1, state: 'idle',
      stateTimer: 3, idleTime: 0, animTime: 0, blinkTimer: 2.4,
      blinkPhase: -1, blink01: 0, isBlinking: false,
      squashX: 1, squashY: 1, squashVX: 0, squashVY: 0, bounceCount: 0,
      hatLagY: 0, isDragging: false, isLifted: false,
      targetFood: null, eatTimer: 0,
      spatialKind: '', spatialPhase: 'none', spatialSide: -1,
      spatialBeat: 0, spatialLegSwing: 0, spatialHatRisk: 0,
      spatialLazySleep: false, renderRot: 0, pose: null
    };
    const DUO_POSE_STATE = {
      walk: 'walk', run: 'walk', march: 'walk', eat: 'eat', nap: 'nap',
      petted: 'petted', salute: 'salute', dance: 'dance', drag: 'drag',
      idle: 'idle', sit: 'idle', stare: 'idle', hop: 'idle', shock: 'idle',
      look_up: 'idle', groom: 'idle', yawn: 'idle', tailWag: 'idle',
      highfive: 'salute', nuzzle: 'petted', tug: 'petted', steal: 'idle'
    };
    function duoVoiceOf(charDef) {
      if (charDef && charDef.id === 'cowboy-panda') return 'tuanzi';
      if (charDef && charDef.id === 'pixel-cat') return 'juzi';
      return 'neutral';
    }
    function duoDefaultSecondaryId() {
      return activeChar.id === 'pixel-cat' ? 'cowboy-panda' : 'pixel-cat';
    }
    function duoResolveChar() {
      if (!duoDirector) { duoChar = null; return null; }
      const st = duoDirector.getState();
      let id = st.secondaryId;
      const chars = window.PetApp.characters;
      let def = id ? chars.get(id, showHiddenChars) : null;
      const bothCustom = def && activeChar && def.isCustom && activeChar.isCustom;
      if (!def || def.id === activeChar.id || bothCustom || isCharLocked(def)) {
        id = duoDefaultSecondaryId();
        def = chars.get(id, true);
        if (def && st.secondaryId !== id) duoDirector.setSecondaryId(id);
      }
      duoChar = def || null;
      return duoChar;
    }
    if (duoDirector) duoResolveChar();
    function duoEnv() {
      const now = new Date();
      return {
        nowMs: Date.now(),
        hour: now.getHours(),
        minute: now.getMinutes(),
        dateKey: getLocalDateKey(now),
        quiet: quietMode,
        focus: focusMode,
        bondLevel: townSnap ? townSnap.bondLevel : 0,
        primaryX: pet.x, primaryY: pet.y, primaryDir: pet.dir,
        primaryState: pet.state,
        primarySpatial: pet.spatialKind || '',
        primaryVoice: behaviorVoiceId(),
        secondaryVoice: duoVoiceOf(duoChar),
        holiday: (() => { const e = getSeasonEnv(); return e && e.holiday ? e.holiday.id : null; })(),
        W, groundY: getGroundY(),
        reducedMotion: prefersReducedMotion,
        primaryBusy: Boolean(pet.isDragging || pet.isLifted || thunderboltMode ||
          spatialOwnsPet() || pet.state === 'eat' || pet.state === 'drag' ||
          (mischiefFrame && mischiefFrame.active) ||
          (director && director.getGestureState() !== 'idle'))
      };
    }
    function duoPersist() {
      if (!duoDirector || !duoDirector.isDirty()) return;
      storage.set('duo.state.v1', duoDirector.exportPersisted());
      duoDirector.markClean();
    }
    function duoEmitChanged() {
      emitListeners(duoListeners, getDuoSnapshot());
    }
    function duoSaySecondary(text, durationMs, theme) {
      if (!duoBubbleEl || quietMode || !text) return;
      duoBubbleEl.className = 'duo-bubble visible' + (theme ? ` theme-${theme}` : '');
      duoBubbleEl.textContent = text;
      duoPositionBubble();
      clearTimeout(duoBubbleTimeout);
      duoBubbleTimeout = setTimeout(() => {
        duoBubbleEl.classList.remove('visible');
      }, durationMs || 2400);
    }
    function duoPositionBubble() {
      if (!duoBubbleEl || !duoBubbleEl.classList.contains('visible')) return;
      const sz = getSpriteSize() * 0.875;
      const duoAnchor = displayLayout.bubbleAnchor(duoPet.x, duoPet.y, sz, { width: W, height: H }, 110, { lift: 10, minY: 64 });
      let bx = duoAnchor.x; let by = duoAnchor.y;
      // Dual-bubble de-overlap: if the primary bubble is up and close,
      // shift the secondary bubble away horizontally (pure helper).
      if (bubbleEl.classList.contains('visible') && duoApi &&
          typeof duoApi.resolveDualBubbleOverlap === 'function') {
        const pr = bubbleEl.getBoundingClientRect();
        const sr = duoBubbleEl.getBoundingClientRect();
        if (pr.width > 0 && sr.width > 0) {
          const res = duoApi.resolveDualBubbleOverlap(
            { x: pr.left, y: pr.top, w: pr.width, h: pr.height },
            { x: bx - sr.width / 2, y: by - sr.height, w: sr.width, h: sr.height },
            { x: 0, y: 0, width: W, height: H });
          if (res && res.b) {
            bx = Math.round(res.b.x + sr.width / 2);
            by = Math.round(res.b.y + sr.height);
          }
        }
      }
      duoBubbleEl.style.transform = `translate3d(${bx}px, ${by}px, 0) translate(-50%, -100%)`;
    }
    function duoOwnsPrimary() {
      return Boolean(duoFrame && duoFrame.skit && duoFrame.primaryPatch);
    }
    function duoInterrupt(priority) {
      if (!duoDirector) return { ok: false };
      let res;
      try { res = duoDirector.interrupt(priority, Date.now()); }
      catch (_) { return { ok: false }; }
      if (res && res.ok && duoFrame) {
        duoFrame.skit = null;
        duoFrame.primaryPatch = null;
        duoFrame.props = [];
        if (pet.state === 'walk' || pet.state === 'nap') {
          pet.state = 'idle'; pet.stateTimer = 2.0; pet.y = getGroundY();
        }
      }
      return res;
    }
    function duoHandleEvents(events) {
      for (const ev of events || []) {
        if (!ev || typeof ev.type !== 'string') continue;
        if (ev.type === 'skit_end') {
          // Same R4 bond, never negative; progress gates the grant.
          if (townStore) {
            try { townAnnounce(townStore.applyInteraction('duo_skit', { progress: ev.progress })); }
            catch (_) {}
          }
          // R19 journal: only a substantially-played skit enters the atlas.
          if (townStore && (ev.progress || 0) >= 0.4 && typeof townStore.recordJournal === 'function') {
            try { townStore.recordJournal('duo', ev.id); } catch (_) {}
          }
          if (ev.id === 'skit_feed_snatch' && duoPendingFood) {
            const pending = duoPendingFood;
            duoPendingFood = null;
            if (townStore) {
              try {
                if ((ev.progress || 0) >= 0.4) {
                  const fr = (pending.kind === 'apple' || pending.kind === 'bamboo')
                    ? townStore.completeBasicFeed(pending.kind, pending.charId)
                    : townStore.completeFeed(pending.kind, pending.charId);
                  townAnnounce(fr);
                } else if (pending.kind !== 'apple' && pending.kind !== 'bamboo') {
                  // Interrupted before the bite: shop food goes back.
                  townStore.refundFeed(pending.kind);
                }
              } catch (_) {}
            }
            spawnParticles('heart', prefersReducedMotion ? 1 : 3, pet.x, pet.y - getSpriteSize() * 0.8);
          }
          duoEmitChanged();
        } else if (ev.type === 'skit_start' || ev.type === 'banter') {
          duoEmitChanged();
        } else if (ev.type === 'visit_expiring') {
          say('串门时间快到啦，搭档要回小镇了——想让它常驻，去「搭档」页签打开常驻同屏（免费）。', 4200);
        } else if (ev.type === 'dismissed') {
          if (duoBubbleEl) duoBubbleEl.classList.remove('visible');
          duoEmitChanged();
        }
      }
    }
    function stepDuo(dt) {
      if (!duoDirector) { duoFrame = null; return; }
      // Pending event (pomodoro finish) fires once focus has lifted.
      if (duoPendingEvent) {
        if (Date.now() > duoPendingEvent.expiresAt) duoPendingEvent = null;
        else if (!focusMode && !quietMode) {
          const name = duoPendingEvent.name;
          duoPendingEvent = null;
          try { duoDirector.notifyEvent(name, Date.now(), duoEnv()); } catch (_) {}
        }
      }
      let frame = null;
      try { frame = duoDirector.tick(Math.min(100, Math.max(0, dt * 1000)), duoEnv()); }
      catch (_) { frame = null; }
      duoFrame = frame;
      if (!frame) return;
      const sec = frame.secondary || {};
      if (sec.visible) {
        duoPet.x = sec.x; duoPet.y = sec.y;
        duoPet.dir = sec.dir === -1 ? -1 : 1;
        duoPet.state = DUO_POSE_STATE[sec.state] || DUO_POSE_STATE[sec.pose] || 'idle';
        if (duoPet.state === 'eat') duoPet.targetFood = { x: duoPet.x, eaten: false };
        else duoPet.targetFood = null;
        duoPet.squashX = Number.isFinite(sec.squashX) ? sec.squashX : 1;
        duoPet.squashY = Number.isFinite(sec.squashY) ? sec.squashY : 1;
        duoPet.renderRot = Number.isFinite(sec.rot) ? sec.rot : 0;
        duoPet.animTime += dt;
        // Companion blink (continuous envelope, same as primary).
        if (duoPet.blinkPhase >= 0) {
          duoPet.blinkPhase += dt;
          if (duoPet.blinkPhase >= 0.225) {
            duoPet.blinkPhase = -1; duoPet.blink01 = 0;
            duoPet.blinkTimer = 2.4 + Math.random() * 3.4;
          } else {
            duoPet.blink01 = Math.sin(Math.min(1, duoPet.blinkPhase / 0.225) * Math.PI);
          }
        } else {
          duoPet.blink01 = 0;
          duoPet.blinkTimer -= dt;
          if (duoPet.blinkTimer <= 0) duoPet.blinkPhase = 0;
        }
        duoPet.isBlinking = duoPet.blink01 > 0.5;
        // Deform single source: duo-engine tick already applied
        // computePngDeform into sec.squash/rot (PNG companion included);
        // host must not multiply a second time.
      }
      if (frame.primaryPatch && !pet.isDragging && !pet.isLifted) {
        const p = frame.primaryPatch;
        if (Number.isFinite(p.x)) pet.x = Math.min(Math.max(p.x, 55), Math.max(55, W - 55));
        if (Number.isFinite(p.y)) pet.y = p.y;
        if (p.dir === 1 || p.dir === -1) pet.dir = p.dir;
        const mapped = DUO_POSE_STATE[p.state] || DUO_POSE_STATE[p.pose] || 'idle';
        if (mapped !== 'eat') pet.state = mapped;
        else if (mapped === 'eat') { pet.state = 'petted'; pet.stateTimer = 0.6; }
        pet.idleTime = 0;
        pet.stateTimer = Math.max(pet.stateTimer, 1.2);
        approachTargetX = null;
        followWalkActive = false;
      }
      for (const b of frame.bubbles || []) {
        if (!b || !b.text || quietMode) continue;
        if (b.speaker === 'secondary') duoSaySecondary(b.text, b.durationMs, b.theme);
        else say(b.text, b.durationMs || 2400);
      }
      for (const f of frame.fx || []) {
        if (!f || quietMode) continue;
        const type = f.type === 'spark' ? 'star'
          : (['heart', 'star', 'dust', 'crumb', 'zzz'].includes(f.type) ? f.type : 'star');
        spawnParticles(type, Math.min(8, f.count || 3), f.x, f.y);
      }
      duoHandleEvents(frame.events);
      if (duoBubbleEl && duoBubbleEl.classList.contains('visible')) duoPositionBubble();
    }
    function duoNotify(name) {
      if (!duoDirector) return { ok: false };
      if (focusMode && name === 'tool:pomodoro_complete') {
        duoPendingEvent = { name, expiresAt: Date.now() + 10000 };
        return { ok: false, reason: 'pending_focus' };
      }
      try { return duoDirector.notifyEvent(name, Date.now(), duoEnv()); }
      catch (_) { return { ok: false }; }
    }
    function getDuoSnapshot() {
      if (!duoDirector) return { available: false };
      duoResolveChar();
      const st = duoDirector.getState();
      const chars = window.PetApp.characters;
      const candidates = [];
      for (const id of ['cowboy-panda', 'pixel-cat']) {
        if (id === activeChar.id) continue;
        const def = chars.get(id, true);
        if (def) candidates.push({ id, name: def.name, isCustom: false });
      }
      const all = typeof chars.getAll === 'function' ? chars.getAll(false) : [];
      for (const c of all || []) {
        if (c && c.id && c.id !== activeChar.id && c.isCustom && !c.proOnly) {
          candidates.push({ id: c.id, name: c.name || c.id, isCustom: true });
        }
      }
      let catalog = [];
      try { catalog = duoDirector.getCatalog(townSnap ? townSnap.bondLevel : 0, Date.now()); }
      catch (_) { catalog = []; }
      return {
        available: true,
        active: Boolean(st.active),
        phase: duoFrame ? duoFrame.phase : (st.active ? 'follow' : 'off'),
        mode: st.mode, askedMode: Boolean(st.askedMode),
        expiresAt: st.expiresAt || null,
        secondaryId: st.secondaryId,
        secondaryName: duoChar ? duoChar.name : '',
        primaryName: activeChar.name,
        primaryIsCustom: Boolean(activeChar.isCustom),
        bondLevel: townSnap ? townSnap.bondLevel : 0,
        bondTitle: townSnap ? townSnap.bondTitle : '',
        catalog, candidates
      };
    }
    function duoSummon(mode) {
      if (!duoDirector) return { ok: false, reason: 'unavailable' };
      duoResolveChar();
      if (mode === 'resident' || mode === 'visit') duoDirector.setMode(mode, Date.now());
      const st = duoDirector.getState();
      const phaseNow = duoFrame ? duoFrame.phase : 'off';
      if (st.active && phaseNow !== 'leaving' && phaseNow !== 'off') {
        duoPersist(); duoEmitChanged(); wakeLoopNow(); return { ok: true, mode: st.mode };
      }
      let res;
      try { res = duoDirector.summon(Date.now(), duoEnv()); }
      catch (_) { res = { ok: false, reason: 'error' }; }
      if (res && res.ok) {
        if (!quietMode) audio.happy();
        spawnParticles('star', prefersReducedMotion ? 1 : 4, duoPet.x, duoPet.y - 90);
      } else if (res && res.reason === 'screen_too_narrow') {
        say('当前屏幕太窄，搭档挤不进来啦（需要至少 640px 宽）。', 3200, true);
      }
      duoPersist(); duoEmitChanged(); wakeLoopNow();
      return res || { ok: false };
    }
    function duoSetMode(mode) {
      // Mode-only change (station toggle): never summons a standby pet.
      if (!duoDirector || (mode !== 'resident' && mode !== 'visit')) {
        return { ok: false, reason: 'invalid_mode' };
      }
      duoDirector.setMode(mode, Date.now());
      duoPersist(); duoEmitChanged(); wakeLoopNow();
      return { ok: true, mode };
    }
    function duoDismiss() {
      if (!duoDirector) return { ok: false };
      let res;
      try { res = duoDirector.dismiss(Date.now(), 'user'); }
      catch (_) { res = { ok: false }; }
      duoPersist(); duoEmitChanged(); wakeLoopNow();
      return res || { ok: true };
    }
    function duoSetSecondary(id) {
      if (!duoDirector || typeof id !== 'string') return { ok: false, reason: 'invalid' };
      const def = window.PetApp.characters.get(id, showHiddenChars);
      if (!def) return { ok: false, reason: 'not_found' };
      if (def.id === activeChar.id) return { ok: false, reason: 'same_as_primary' };
      if (def.isCustom && activeChar.isCustom) {
        say('双导入图同屏还在路上——先让一位内置搭档陪它吧。', 3200, true);
        return { ok: false, reason: 'dual_png_unsupported' };
      }
      if (isCharLocked(def)) return { ok: false, reason: 'locked' };
      duoDirector.setSecondaryId(id);
      duoResolveChar();
      duoPersist(); duoEmitChanged(); wakeLoopNow();
      return { ok: true };
    }
    function duoSwap() {
      if (!duoDirector) return { ok: false };
      duoResolveChar();
      if (!duoChar) return { ok: false, reason: 'no_secondary' };
      const oldPrimaryId = activeChar.id;
      const targetId = duoChar.id;
      if (!api.setCharacter(targetId)) return { ok: false, reason: 'switch_failed' };
      duoDirector.setSecondaryId(oldPrimaryId);
      duoResolveChar();
      duoPersist(); duoEmitChanged(); wakeLoopNow();
      return { ok: true };
    }
    function duoPlaySkit(id) {
      if (!duoDirector) return { ok: false, reason: 'unavailable' };
      let res;
      try { res = duoDirector.playSkit(id, Date.now(), duoEnv(), { manual: true }); }
      catch (_) { res = { ok: false, reason: 'error' }; }
      duoPersist(); wakeLoopNow();
      return res || { ok: false };
    }
    function hitTestCompanion(mx, my) {
      if (!duoDirector || !duoChar || !duoFrame || !duoFrame.secondary ||
          !duoFrame.secondary.visible) return false;
      const sr = window.PetApp.spriteRenderer;
      if (sr && typeof sr.getHitBounds === 'function') {
        const b = sr.getHitBounds(duoChar, duoPet, userScale * 0.875);
        return mx >= b.left - 4 && mx <= b.right + 4 && my >= b.top - 4 && my <= b.bottom + 4;
      }
      const sz = getSpriteSize() * 0.875;
      return Math.abs(mx - duoPet.x) <= sz * 0.4 && my >= duoPet.y - sz && my <= duoPet.y + 8;
    }
    function drawDuoProps(groundY, glowOnly) {
      if (!duoFrame || !Array.isArray(duoFrame.props)) return;
      for (const prop of duoFrame.props) {
        if (!prop || !prop.id) continue;
        if (glowOnly !== (prop.id === 'sunset_glow')) continue;
        const x = prop.x;
        // Attached props: engine y assumes scale 1; rescale head offset.
        let y = prop.y;
        if (prop.attach) {
          const f = userScale * (prop.attach === 'B' ? 0.875 : 1);
          y = groundY - (groundY - prop.y) * f;
        }
        ctx.save();
        ctx.globalAlpha = Number.isFinite(prop.alpha) ? prop.alpha : 1;
        if (prop.rot) { ctx.translate(x, y); ctx.rotate(prop.rot); ctx.translate(-x, -y); }
        // R48: scale prop geometry with the pet (glow keeps radius).
        if (prop.id !== 'sunset_glow' && userScale !== 1) { ctx.translate(x, y); ctx.scale(userScale, userScale); ctx.translate(-x, -y); }
        if (prop.id === 'sheriff_hat') {
          ctx.fillStyle = '#8a5a33'; ctx.fillRect(x - 26, y - 6, 52, 7);
          ctx.fillStyle = '#a06a3b'; ctx.fillRect(x - 16, y - 20, 32, 15);
          ctx.fillStyle = '#4A3428'; ctx.fillRect(x - 16, y - 9, 32, 4);
          ctx.fillStyle = '#E08A4C'; ctx.fillRect(x - 3, y - 16, 6, 6);
        } else if (prop.id === 'red_scarf') {
          ctx.fillStyle = '#B5543F'; ctx.fillRect(x - 18, y - 4, 36, 9);
          ctx.fillRect(x + 8, y + 4, 8, 18);
          ctx.fillStyle = '#F7EEDD'; ctx.fillRect(x - 18, y - 1, 36, 2);
        } else if (prop.id === 'star_biscuit' || prop.id === 'biscuit_half') {
          ctx.fillStyle = '#d9a05b';
          ctx.beginPath();
          if (prop.id === 'biscuit_half') ctx.arc(x, y, 13, Math.PI / 2, Math.PI * 1.5);
          else ctx.arc(x, y, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#8a5a33';
          if (prop.id === 'biscuit_half') {
            // Half-disc redraw (never destination-out on the main canvas:
            // that punches a transparent hole through shadow/companion).
            ctx.clearRect(0, 0, 0, 0);
            ctx.fillStyle = '#d9a05b';
            ctx.beginPath(); ctx.arc(x, y, 13, Math.PI / 2, Math.PI * 1.5); ctx.fill();
            ctx.fillStyle = '#8a5a33';
            ctx.fillRect(x - 7, y - 2, 7, 4);
          } else {
            ctx.fillRect(x - 2, y - 7, 4, 14); ctx.fillRect(x - 7, y - 2, 14, 4);
          }
        } else if (prop.id === 'food_bowl') {
          ctx.fillStyle = '#7A9B6D'; ctx.fillRect(x - 20, y - 8, 40, 10);
          ctx.fillStyle = '#E08A4C'; ctx.fillRect(x - 14, y - 13, 28, 6);
        } else if (prop.id === 'tumbleweed') {
          ctx.strokeStyle = '#b08d57'; ctx.lineWidth = 2.5;
          for (let i = 0; i < 5; i++) {
            ctx.beginPath();
            ctx.arc(x, y, 16 - i * 2.5, i * 0.9, i * 0.9 + 4.2);
            ctx.stroke();
          }
        } else if (prop.id === 'sunset_glow') {
          ctx.drawImage(getGlowSprite('sunset', [[0, 'rgba(224,138,76,0.32)'], [1, 'rgba(224,138,76,0)']]), x - 140, y - 170, 280, 175);
        }
        ctx.restore();
      }
    }
    if (duoDirector) {
      duoPersistTimer = setInterval(duoPersist, 30000);
      if (storage.onBeforeFlush) storage.onBeforeFlush(duoPersist); else window.addEventListener('beforeunload', duoPersist);
      // Resident mode: companion auto-enters on launch (free, remembered).
      const duoBoot = duoDirector.getState();
      // Respect the last user choice: only auto-enter if the companion
      // was on screen (resident) when the app closed.
      if (duoBoot.active && duoBoot.mode === 'resident' && duoBoot.askedMode &&
          W >= 640) {
        duoBootTimer = setTimeout(() => { duoBootTimer = null; duoSummon('resident'); }, 1600);
      }
    }

    // === R7 mischief mode (wanted mode): opt-in, default off ===
    // Pure logic in engine/mischief-engine.js + data/mischief-dialogue.js.
    // Iron rules enforced by the engine and re-checked here: never touches
    // the real cursor/windows/files (fake cursor is a cartoon prop),
    // bottom-lane out-and-back acts only, quiet/focus fully suppress,
    // frequency caps, one-key stop (panel + context menu), click the
    // actor to shoo. Props are draw-only, never hit targets, so click
    // through behaviour is unchanged.
    const mischiefApi = (window.PetApp && window.PetApp.mischiefEngine) || null;
    const mischiefDialogueData = (window.PetApp && window.PetApp.mischiefDialogue) || null;
    try {
      if (mischiefApi && mischiefDialogueData &&
          typeof mischiefApi.createMischiefDirector === 'function') {
        mischiefDirector = mischiefApi.createMischiefDirector({
          lines: mischiefDialogueData.lines || {},
          persisted: storage.get('mischief.state.v1', null),
          nowMs: Date.now()
        });
      }
    } catch (_) { mischiefDirector = null; }
    let mischiefPersistTimer = null;
    const MISCHIEF_POSE_STATE = {
      walk: 'walk', run: 'walk', sneak: 'walk', carry: 'walk',
      pounce: 'walk', dig: 'idle', sit: 'idle', shock: 'idle',
      hop: 'idle', idle: 'idle'
    };
    function mischiefPersist() {
      if (!mischiefDirector || !mischiefDirector.isDirty()) return;
      storage.set('mischief.state.v1', mischiefDirector.exportPersisted());
      mischiefDirector.markClean();
    }
    function mischiefEmitChanged() {
      emitListeners(mischiefListeners, getMischiefSnapshot());
    }
    function mischiefActive() {
      return Boolean(mischiefFrame && mischiefFrame.active);
    }
    function mischiefOwnsPrimary() {
      return Boolean(mischiefFrame && mischiefFrame.active &&
        (mischiefFrame.actorRole === 'primary' || mischiefFrame.partner));
    }
    function mischiefEnv() {
      const duoSec = duoFrame && duoFrame.secondary;
      const duoPresent = Boolean(duoDirector && duoChar && duoSec && duoSec.visible);
      const statusPrimary = (statusSM && statusState)
        ? statusSM.getPrimaryAgent(statusState) : null;
      const statusUrgent = Boolean(statusPrimary &&
        (statusPrimary.status === 'waiting' || statusPrimary.status === 'error'));
      return {
        nowMs: Date.now(),
        dateKey: getLocalDateKey(new Date()),
        quiet: quietMode,
        focus: focusMode,
        hidden: document.hidden,
        panelOpen: Boolean(panel && !panel.classList.contains('hidden')),
        menuOpen: Boolean(ctxMenu && !ctxMenu.classList.contains('hidden')),
        busy: Boolean(pet.isDragging || pet.isLifted || thunderboltMode ||
          spatialOwnsPet() || pet.state === 'nap' || pet.state === 'eat' ||
          pet.state === 'drag' || foods.length > 0 || statusUrgent ||
          (duoFrame && duoFrame.skit) || duoDrag ||
          (director && director.getGestureState() !== 'idle')),
        duoPresent,
        primaryX: pet.x, primaryDir: pet.dir,
        duoX: duoPet.x,
        primaryVoice: behaviorVoiceId(),
        secondaryVoice: duoVoiceOf(duoChar),
        holiday: (() => { const e = getSeasonEnv(); return e && e.holiday ? e.holiday.id : null; })(),
        W, groundY: getGroundY(),
        reducedMotion: prefersReducedMotion,
        cursorX: pointerX, cursorY: pointerY,
        cursorRecent: Boolean(cursorKnown &&
          performance.now() - lastCursorSampleMs < 3000)
      };
    }
    function mischiefApplyPatch(target, patch, isPrimary) {
      if (!patch) return;
      if (Number.isFinite(patch.x)) {
        target.x = Math.min(Math.max(patch.x, 55), Math.max(55, W - 55));
      }
      target.y = getGroundY();
      if (patch.dir === 1 || patch.dir === -1) target.dir = patch.dir;
      target.state = MISCHIEF_POSE_STATE[patch.pose] || 'idle';
      if (Number.isFinite(patch.squashX)) target.squashX = patch.squashX;
      if (Number.isFinite(patch.squashY)) target.squashY = patch.squashY;
      if (Number.isFinite(patch.rot)) target.renderRot = patch.rot;
      if (isPrimary) {
        pet.idleTime = 0;
        pet.stateTimer = Math.max(pet.stateTimer, 1.2);
        approachTargetX = null;
        followWalkActive = false;
      }
    }
    function stepMischief(dt) {
      if (!mischiefDirector) { mischiefFrame = null; return; }
      // Host-side hard stops the engine cannot see coming: companion
      // dismissed mid-act, window shrunk below the lane minimum.
      if (mischiefActive() && mischiefFrame.actorRole === 'secondary') {
        const duoSec = duoFrame && duoFrame.secondary;
        if (!duoDirector || !duoChar || !duoSec || !duoSec.visible) {
          mischiefDirector.interrupt('duo_gone', Date.now());
        }
      }
      if (mischiefActive() && W < 640) {
        mischiefDirector.interrupt('narrow', Date.now());
      }
      if (mischiefActive() && ((duoFrame && duoFrame.skit) || spatialOwnsPet())) {
        // A duo skit / spatial trick that started the same frame wins;
        // the prank yields instead of fighting over the same pet.
        mischiefDirector.interrupt('busy', Date.now());
      }
      let frame = null;
      try {
        frame = mischiefDirector.tick(
          Math.min(100, Math.max(0, dt * 1000)), mischiefEnv());
      } catch (_) { frame = null; }
      mischiefFrame = frame;
      if (!frame) return;
      if (frame.active && frame.actor) {
        if (frame.actorRole === 'secondary') {
          mischiefApplyPatch(duoPet, frame.actor, false);
          duoPet.animTime += dt;
          if (frame.partner) mischiefApplyPatch(pet, frame.partner, true);
        } else {
          mischiefApplyPatch(pet, frame.actor, true);
        }
      }
      // Duo bubble must follow the mischief actor, not the duo FSM
      // position stepDuo used before this patch landed.
      if (duoBubbleEl && duoBubbleEl.classList.contains('visible')) {
        duoPositionBubble();
      }
      for (const b of frame.bubbles || []) {
        if (!b || !b.text || quietMode) continue;
        const actorIsSecondary = frame.actorRole === 'secondary';
        const secondarySpeaks = actorIsSecondary
          ? b.speaker === 'actor' : b.speaker === 'partner';
        if (secondarySpeaks) duoSaySecondary(b.text, b.durationMs, 'mischief');
        else say(b.text, b.durationMs || 2400);
      }
      for (const ev of frame.events || []) {
        if (ev && (ev.type === 'act_start' || ev.type === 'act_end' ||
            ev.type === 'act_shooed' || ev.type === 'act_interrupted')) {
          // R19 journal: completed acts only (shooed/interrupted don't count).
          if (ev.type === 'act_end' && townStore && typeof townStore.recordJournal === 'function') {
            try { townStore.recordJournal('mischief', ev.id); } catch (_) {}
          }
          mischiefPersist();
          mischiefEmitChanged();
          wakeLoopNow();
        }
      }
    }
    function mischiefInterrupt(reason) {
      if (!mischiefDirector || !mischiefActive()) return;
      try { mischiefDirector.interrupt(reason || 'host', Date.now()); }
      catch (_) {}
      mischiefFrame = null;
      mischiefPersist();
      mischiefEmitChanged();
    }
    function getMischiefSnapshot() {
      if (!mischiefDirector || !mischiefApi) return { available: false };
      const st = mischiefDirector.getState();
      const cfg = mischiefApi.CONFIG || {};
      const tier = (cfg.intensities && cfg.intensities[st.intensity]) || null;
      let suppressedReason = st.suppressedReason || '';
      try {
        suppressedReason = mischiefDirector.getSuppression(
          mischiefEnv(), Date.now()) || suppressedReason;
      } catch (_) {}
      const acts = (mischiefApi.ACTS || []).map((a) => ({
        id: a.id, label: a.label, icon: a.icon,
        minIntensity: a.minIntensity, desc: a.desc,
        count: (st.counts && st.counts[a.id]) || 0
      }));
      const actDef = acts.find((a) => a.id === st.actId) || null;
      return {
        available: true,
        intensity: st.intensity,
        confirmed: st.confirmed,
        active: st.active,
        actId: st.actId,
        actLabel: actDef ? actDef.label : '',
        todayCount: st.todayCount,
        hourCap: tier ? tier.hourlyCap : 0,
        dayCap: tier ? tier.dailyCap : 0,
        nextInMs: st.intensity === 'off' || st.active
          ? 0 : Math.max(0, (st.nextAtMs || 0) - Date.now()),
        suppressedReason,
        counts: st.counts,
        shooedCount: st.shooedCount,
        totalCount: st.totalCount,
        acts
      };
    }
    function mischiefSetIntensity(level, confirmed) {
      if (!mischiefDirector) return { ok: false, reason: 'unavailable' };
      let res;
      try {
        res = confirmed
          ? mischiefDirector.confirmAndSetIntensity(level, Date.now())
          : mischiefDirector.setIntensity(level, Date.now());
      } catch (_) { return { ok: false, reason: 'error' }; }
      if (res && res.ok) {
        mischiefPersist();
        mischiefEmitChanged();
        wakeLoopNow();
      }
      return res || { ok: false, reason: 'error' };
    }
    function mischiefStopAll() {
      if (!mischiefDirector) return { ok: false, reason: 'unavailable' };
      let res;
      try { res = mischiefDirector.stopAll(Date.now()); }
      catch (_) { return { ok: false, reason: 'error' }; }
      mischiefFrame = null;
      mischiefPersist();
      mischiefEmitChanged();
      wakeLoopNow();
      return res || { ok: true };
    }
    function mischiefPreview(actId) {
      if (!mischiefDirector) return { ok: false, reason: 'unavailable' };
      let res;
      try { res = mischiefDirector.preview(actId, Date.now(), mischiefEnv()); }
      catch (_) { return { ok: false, reason: 'error' }; }
      if (res && res.ok) {
        mischiefPersist();
        mischiefEmitChanged();
        // Preview is clicked inside the toolbox; close it so the act
        // on the bottom lane is actually visible.
        if (panel && !panel.classList.contains('hidden')) {
          panel.classList.add('hidden');
          if (pillBtn) pillBtn.setAttribute('aria-expanded', 'false');
        }
        wakeLoopNow();
      }
      return res || { ok: false, reason: 'error' };
    }
    function mischiefShoo() {
      if (!mischiefDirector || !mischiefActive()) return { ok: false };
      let res;
      try { res = mischiefDirector.shoo(Date.now()); }
      catch (_) { return { ok: false }; }
      if (res && res.ok) {
        if (res.speech && res.speech.text && !quietMode) {
          if (mischiefFrame && mischiefFrame.actorRole === 'secondary') {
            duoSaySecondary(res.speech.text, res.speech.durationMs || 2200, 'mischief');
          } else {
            say(res.speech.text, res.speech.durationMs || 2200);
          }
        }
        mischiefFrame = null;
        mischiefPersist();
        mischiefEmitChanged();
        wakeLoopNow();
      }
      return res || { ok: false };
    }
    function drawMischiefPrints() {
      if (!mischiefFrame || !Array.isArray(mischiefFrame.prints)) return;
      if (mischiefFrame.prints.length === 0) return;
      ctx.save();
      for (const pr of mischiefFrame.prints) {
        if (!pr || !(pr.alpha > 0)) continue;
        ctx.globalAlpha = Math.max(0, Math.min(1, pr.alpha)) * 0.75;
        ctx.fillStyle = '#8e5329';
        const ox = Math.round(pr.x);
        const oy = Math.round(pr.y);
        const flip = pr.flip ? 1 : -1;
        if (pr.kind === 'hoof') {
          ctx.fillRect(ox - 5, oy - 2, 4, 5);
          ctx.fillRect(ox + 2, oy - 2 + flip, 4, 5);
        } else {
          ctx.fillRect(ox - 3, oy - 1, 7, 3);
          ctx.fillRect(ox + flip * 4 - 1, oy - 4, 3, 3);
          ctx.fillRect(ox - 1, oy - 5, 3, 3);
          ctx.fillRect(ox - flip * 4 - 1, oy - 4, 3, 3);
        }
      }
      ctx.restore();
    }
    function drawMischiefProps(groundY) {
      if (!mischiefFrame || !Array.isArray(mischiefFrame.props)) return;
      for (const prop of mischiefFrame.props) {
        if (!prop || !prop.id) continue;
        const x = prop.x;
        const y = prop.y;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (prop.id === 'tumbleweed') {
          drawTumbleweed({ x, y, r: 18, rot: prop.rot || 0,
            alpha: Number.isFinite(prop.alpha) ? prop.alpha : 1 });
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Number.isFinite(prop.alpha) ? prop.alpha : 1;
        if (prop.rot) {
          ctx.translate(x, y); ctx.rotate(prop.rot); ctx.translate(-x, -y);
        }
        if (prop.id === 'orange') {
          ctx.fillStyle = '#E08A4C';
          ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#c96f33';
          ctx.fillRect(x - 9, y + 5, 18, 4);
          ctx.fillStyle = '#7A9B6D';
          ctx.fillRect(x - 2, y - 18, 5, 6);
          ctx.fillRect(x + 2, y - 20, 9, 4);
          ctx.fillStyle = '#F7EEDD';
          ctx.fillRect(x - 7, y - 7, 5, 5);
        } else if (prop.id === 'wanted_note') {
          // Parchment poster with the joke text; draw-only, never a
          // hit target, pinned low in the lane.
          ctx.fillStyle = '#F7EEDD';
          ctx.fillRect(x - 48, y - 58, 96, 58);
          ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 2;
          ctx.strokeRect(x - 48, y - 58, 96, 58);
          ctx.fillStyle = '#B5543F';
          ctx.fillRect(x - 48, y - 58, 96, 14);
          ctx.fillStyle = '#F7EEDD';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('★ 通 缉 令 ★', x, y - 47);
          ctx.fillStyle = '#4A3428';
          const note = String(prop.text || '');
          const perLine = 8;
          const noteLines = [];
          for (let i = 0; i < note.length; i += perLine) {
            noteLines.push(note.slice(i, i + perLine));
          }
          ctx.font = noteLines.length > 2 ? '10px sans-serif' : '11px sans-serif';
          noteLines.slice(0, 3).forEach((line, i) => {
            ctx.fillText(line, x, y - 30 + i * 13);
          });
          ctx.fillStyle = '#8a5a33';
          ctx.fillRect(x - 3, y - 62, 6, 6);
        } else if (prop.id === 'sheriff_hat') {
          ctx.fillStyle = '#8a5a33'; ctx.fillRect(x - 26, y - 6, 52, 7);
          ctx.fillStyle = '#a06a3b'; ctx.fillRect(x - 16, y - 20, 32, 15);
          ctx.fillStyle = '#4A3428'; ctx.fillRect(x - 16, y - 9, 32, 4);
          ctx.fillStyle = '#E08A4C'; ctx.fillRect(x - 3, y - 16, 6, 6);
        } else if (prop.id === 'cactus') {
          ctx.fillStyle = '#7A9B6D';
          ctx.fillRect(x - 11, y - 86, 22, 86);
          ctx.fillRect(x - 34, y - 62, 14, 11);
          ctx.fillRect(x - 34, y - 84, 11, 33);
          ctx.fillRect(x + 20, y - 50, 14, 11);
          ctx.fillRect(x + 23, y - 68, 11, 29);
          ctx.fillStyle = '#5d7d53';
          ctx.fillRect(x - 2, y - 80, 4, 74);
          ctx.fillRect(x - 30, y - 80, 3, 26);
          ctx.fillStyle = '#B5543F';
          ctx.fillRect(x - 5, y - 96, 10, 10);
        } else if (prop.id === 'fake_cursor') {
          // Cartoon fake cursor: oversized, orange outline, on a string
          // to the actor. It is a prop, never the real cursor.
          const actorX = mischiefFrame.actor ? mischiefFrame.actor.x : x - 60;
          ctx.strokeStyle = '#4A3428'; ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(actorX, groundY - 52);
          ctx.quadraticCurveTo((actorX + x) / 2, Math.min(y, groundY - 52) - 18, x, y - 6);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(x, y - 34);
          ctx.lineTo(x, y + 2);
          ctx.lineTo(x + 10, y - 7);
          ctx.lineTo(x + 17, y + 8);
          ctx.lineTo(x + 24, y + 4);
          ctx.lineTo(x + 17, y - 10);
          ctx.lineTo(x + 30, y - 10);
          ctx.closePath();
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#E08A4C'; ctx.lineWidth = 3;
          ctx.stroke();
        } else if (prop.id === 'saddlebag') {
          ctx.fillStyle = '#8a5a33';
          ctx.fillRect(x - 24, y - 30, 48, 30);
          ctx.fillStyle = '#a06a3b';
          ctx.fillRect(x - 24, y - 30, 48, 12);
          ctx.fillStyle = '#4A3428';
          ctx.fillRect(x - 4, y - 22, 8, 10);
          ctx.fillStyle = '#E08A4C';
          ctx.fillRect(x - 2, y - 19, 4, 4);
        } else if (prop.id === 'sock') {
          ctx.fillStyle = '#F7EEDD';
          ctx.fillRect(x - 6, y - 24, 12, 18);
          ctx.fillRect(x - 6, y - 8, 18, 8);
          ctx.fillStyle = '#B5543F';
          ctx.fillRect(x - 6, y - 24, 12, 5);
          ctx.fillRect(x - 6, y - 15, 12, 3);
        } else if (prop.id === 'star_badge') {
          ctx.fillStyle = '#E8B84B';
          ctx.fillRect(x - 3, y - 16, 6, 32);
          ctx.fillRect(x - 16, y - 3, 32, 6);
          ctx.fillRect(x - 11, y - 11, 22, 22);
          ctx.fillStyle = '#B5543F';
          ctx.fillRect(x - 3, y - 3, 6, 6);
        }
        ctx.restore();
      }
    }
    if (mischiefDirector) {
      mischiefPersistTimer = setInterval(mischiefPersist, 30000);
      if (storage.onBeforeFlush) storage.onBeforeFlush(mischiefPersist); else window.addEventListener('beforeunload', mischiefPersist);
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
      '皮卡——丘——！！',
      '十万伏特！！',
      '噼里啪啦！精准命中！',
      '皮卡皮卡！高压电流发射！',
      '看招！十万伏特全功率输出！'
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
        nGain.connect((audio.master && audio.master()) || ac.destination);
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
        oGain.connect((audio.master && audio.master()) || ac.destination);
        osc.start(t0);
        osc.stop(t0 + dur);
      });
    }

    // Build jagged lightning polyline between (x1, y1) and (x2, y2)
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
        abortSpatial('suppress');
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
        say('十万伏特蓄电完成！鼠标点哪里我就电哪里！（右键或按 ESC 退出）', 3200, true);
      } else {
        if (director) director.emit('sys.thunderbolt.off');
        setStageCursor('default');
        setElectronIgnoreMouse(true, true);
        say('皮卡~ 十万伏特收工啦！', 1800, true);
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


    function resizeCanvas() {
      // R24: a display switch is a remap, not a clamp — proportional in
      // open floor, edge/ground anchored for spatial play, duo keeps its
      // signed gap to the primary; DPI-only changes keep motion state.
      const oldW = W, oldGroundY = getGroundY(), petOldX = pet.x;
      W = window.innerWidth; H = window.innerHeight;
      const nextDpr = displayLayout.effectiveDpr(window.devicePixelRatio, W, H);
      const kind = displayLayout.classifyResize(
        { width: oldW, height: oldGroundY, dpr }, { width: W, height: getGroundY(), dpr: nextDpr });
      dpr = nextDpr;
      stage.width = Math.round(W * dpr); stage.height = Math.round(H * dpr);
      stage.style.width = `${W}px`; stage.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = false;
      displayLayout.remapCast({ pet, duo: duoPet, foods, petOldX },
        { width: oldW }, { width: W }, oldGroundY, getGroundY());
      resetBubblePositionCache(); prevDirtyRect = null; holidayPropX = null;
      if (W < 640 && duoDirector && duoDirector.getState().active) {
        try { duoDirector.dismiss(Date.now(), 'narrow_screen'); } catch (_) {}
        duoPersist(); duoEmitChanged();
      }
      if (kind === 'resize') {
        dodgeMotion = null; approachTargetX = null;
        floatTrailPts.length = 0; lastFloatX = null; lastFloatY = null;
      }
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
    function handleVolumeKeyInput(kind) {
      if (!started || !volumeReactEnabled || document.hidden) return;
      if (quietMode || pet.state === 'nap') return;
      if (audio && typeof audio.handleVolumeKey === 'function' &&
          typeof audio.getSettings === 'function' && audio.getSettings().enabled) {
        audio.handleVolumeKey(kind, storage);
      }
      if (focusMode) return;
      pet.idleTime = 0;
      emitPetEvent('sys.volume.change', { kind: typeof kind === 'string' ? kind : 'change' });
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
        menuOpen: Boolean(ctxMenu && !ctxMenu.classList.contains('hidden'))
      };
    }

    // R59: one dispatch path for vocab decisions (global input, cursor
    // shake, typing-stop/idle poll). Suppressed/coalesced decisions
    // never start an action; coalesced ones still refresh the
    // director's continuous params.
    function dispatchInputDecision(dec) {
      if (!dec || !dec.reaction || dec.suppressed) return false;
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
        startNap(3600, null); // long idle: sleep + Zz, any input wakes
        inputAutoIdleSleep = true;
        wakeLoopNow();
        return true;
      }
      if (dec.reaction === 'idle-play' && startSpatial('weed', false)) {
        wakeLoopNow(); // short idle: plays with the tumbleweed
        return true;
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
    let first60InviteTimer = null;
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
    function ceremonySettled() {
      const c = storage.get('firstRun.v1', null);
      return Boolean(c && (c.completedAt || c.skipped || c.startedAt));
    }
    // Deferred optional invite: once ever, ignorable forever, never a
    // form. Skipped entirely if the ceremony was already touched.
    function scheduleFirst60Invite() {
      if (first60InviteTimer || ceremonySettled()) return;
      if (storage.get('first60InviteShown', false)) return;
      first60InviteTimer = setTimeout(() => {
        first60InviteTimer = null;
        if (!started || ceremonySettled()) return;
        if (quietMode || document.hidden) { scheduleFirst60Invite(); return; }
        say(first60Text('invite'), 6500, true);
        storage.set('first60InviteShown', true);
      }, first60Timing('inviteAfterDisclosureMs', 25000));
    }
    function maybeGlobalInputDisclosure(delayMs) {
      if (!IS_ELECTRON || !globalInputEnabled) return;
      if (storage.get('globalInputDisclosed', false)) return;
      clearTimeout(globalInputDisclosureTimer);
      // R55 D2: only mark disclosed once the bubble actually shows;
      // quiet defers instead of swallowing the one-time notice.
      globalInputDisclosureTimer = setTimeout(() => {
        globalInputDisclosureTimer = null;
        if (!started || !globalInputEnabled) return;
        if (quietMode || document.hidden) { maybeGlobalInputDisclosure(4000); return; }
        say('我会数你打字的节奏跟着拍爪——永不读你按了哪个键（音量键除外，只为竖耳回应，不拦系统音量），本地处理。设置里可关。', 5200, true);
        storage.set('globalInputDisclosed', true);
        scheduleFirst60Invite();
      }, delayMs === undefined ? first60Timing('disclosureFallbackMs', 90000) : delayMs);
    }
    function noteFirstInputReaction() {
      if (first60Reacted) return;
      first60Reacted = true;
      if (!storage.get('globalInputDisclosed', false)) {
        maybeGlobalInputDisclosure(first60Timing('disclosureAfterReactionMs', 1200));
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
        scheduleFirst60Invite();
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
      duoInterrupt(1);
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
      // R5: built-in tool events also feed the status machine (badge + log
      // only, silent — the director/behavior line above already spoke).
      if (name === 'tool.pomodoro.done') duoNotify('tool:pomodoro_complete');
      if (name === 'tool.water.remind') ingestBuiltinStatus({ type: 'custom', subtype: 'water.remind', source: 'water', silent: true });
      else if (name === 'tool.water.done') ingestBuiltinStatus({ type: 'custom', subtype: 'water.logged', source: 'water', silent: true });
      else if (name === 'tool.todo.done') ingestBuiltinStatus({ type: 'custom', subtype: 'todo.done', source: 'todo', silent: true });
      else if (name === 'sys.chime.hour') ingestBuiltinStatus({ type: 'custom', subtype: 'clock.hourly', source: 'clock', silent: true });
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
      // R6: duo present -> feed becomes the snatch skit; the bowl prop
      // represents the food and town settlement happens on skit_end.
      if (duoDirector && duoDirector.getState().active && !quietMode && !focusMode && !duoPendingFood) {
        const duoRes = duoNotify('tool:feed');
        if (duoRes && duoRes.ok) {
          duoPendingFood = { kind, charId: activeChar.id };
          if (pet.state === 'nap') wakeFromNap({ immediate: true });
          wakeLoopNow();
          return true;
        }
      }
      foods.push({ kind, x: fx, y: fy, vy: 0, eaten: false });
      if (!quietMode) audio.pop();
      if (pet.state === 'nap') {
        wakeFromNap({ immediate: true });
      }
      if (kind === 'apple') say('哇！是脆脆的红苹果！', 2200);
      else if (kind === 'bamboo') say('哇！鲜嫩的小竹笋！', 2200);
      else {
        const food = townCatalog && (townCatalog.FOOD_CATALOG || []).find((f) => f.id === kind);
        say(food ? `哇！是${food.name}！` : '哇！好吃的来啦！', 2200);
      }
      wakeLoopNow();
      return true;
    }

    function triggerAction(actionId, duration = 1.4, particle = 'star', line = null, sfx = 'pop') {
      duoInterrupt(1);
      abortSpatial('poke');
      clearBatch3Motion();
      if (pet.state === 'nap') wakeFromNap({ immediate: true });
      pet.state = actionId;
      pet.stateTimer = duration;
      pet.idleTime = 0;
      // R20 anticipation: crouch impulse into the squash spring, so
      // salute/dance/petted wind up and settle instead of pose-snapping.
      if (!prefersReducedMotion) { pet.squashVY -= 1.6; pet.squashVX += 1.1; }
      if (particle) spawnParticles(particle, 4);
      const sfxId = sfx === 'pop' && actionId === 'salute' ? 'salute'
        : sfx === 'pop' && actionId === 'dance' ? 'star' : sfx;
      if (!quietMode && sfxId && typeof audio[sfxId] === 'function') audio[sfxId]();
      if (line) say(line, 2800);
      wakeLoopNow();
    }

    // === R1 spatial play pack (climb / hang / sit-edge / paw prints / tumbleweed) ===
    function fillSpatialEnv(summoned) {
      spatialEnv.W = W;
      spatialEnv.H = H;
      spatialEnv.groundY = getGroundY();
      spatialEnv.sz = getSpriteSize();
      spatialEnv.petX = pet.x;
      spatialEnv.petY = pet.y;
      spatialEnv.quiet = quietMode;
      spatialEnv.focus = focusMode;
      spatialEnv.dragging = pet.isDragging;
      spatialEnv.lifted = pet.isLifted;
      spatialEnv.nap = pet.state === 'nap';
      spatialEnv.thunderbolt = thunderboltMode;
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
      // R6: tumbleweed with duo present may become the duo chase skit.
      if (kind === 'weed' && duoDirector && duoDirector.getState().active &&
          !quietMode && !focusMode) {
        const duoRes = duoNotify('spatial:tumbleweed');
        if (duoRes && duoRes.ok) { wakeLoopNow(); return true; }
      }
      if (!spatial || !director) return false;
      if (mischiefActive()) {
        if (summoned) say('正演通缉戏呢，等这一出收场~', 2000, true);
        return false;
      }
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
      approachTargetX = null;
      followWalkActive = false;
      pet.idleTime = 0;
      pet.vx = 0;
      pet.vy = 0;
      pet.bounceCount = 0;
      wakeLoopNow();
      return true;
    }

    function tryAutonomousSpatial() {
      if (!spatial || !director || mischiefActive()) return false;
      const env = fillSpatialEnv(false);
      const kind = spatial.rollKind(env);
      if (!kind) return false;
      // R4: sleepy/cozy states climb and chase less (multiplier < 1 gates).
      const mods = townModifiers();
      if (mods && mods.multipliers) {
        const key = kind === 'climb' ? 'wallClimb'
          : kind === 'hang' ? 'ceilingHang'
          : kind === 'weed' ? 'tumbleweed' : 'sitEdge';
        const m = mods.multipliers[key];
        if (typeof m === 'number' && m < 1 && Math.random() > m) return false;
      }
      return startSpatial(kind, false);
    }

    // Ambient interruptions (quiet/focus/food/thunderbolt/hidden) degrade an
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
        } else if (quietMode || focusMode || thunderboltMode || document.hidden) {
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

    // R1: fading pixel paw print (main pad + three toes), alpha stepped
    // by the pool so the fade reads as pixel-art, not a smooth gradient.
    function drawPawPrints() {
      if (!pawPrints || pawPrints.count() === 0) return;
      ctx.save();
      ctx.fillStyle = '#8e5329'; // cowboy hat tone
      const list = pawPrints.list;
      for (let i = 0; i < list.length; i++) {
        const pr = list[i];
        ctx.globalAlpha = pr.alpha;
        const ox = Math.round(pr.x);
        const oy = Math.round(pr.y);
        const d = pr.dir;
        ctx.fillRect(ox - 3, oy - 1, 7, 3);              // main pad
        ctx.fillRect(ox + d * 4 - 1, oy - 4, 3, 3);      // front toe
        ctx.fillRect(ox + d * 1 - 1, oy - 5, 3, 3);      // middle toe
        ctx.fillRect(ox - d * 3 - 1, oy - 4, 3, 3);      // back toe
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

    function townItemById(id) {
      if (!townCatalog) return null;
      return (townCatalog.ACCESSORY_CATALOG || []).find((a) => a.id === id) || null;
    }
    function drawTownFoodParcel(cx, cy, foodId) {
      const food = townCatalog && (townCatalog.FOOD_CATALOG || []).find((f) => f.id === foodId);
      const x = Math.round(cx), y = Math.round(cy);
      ctx.fillStyle = '#8A6642';
      ctx.fillRect(x - 13, y - 4, 26, 16);
      ctx.fillStyle = (food && food.color) || '#E08A4C';
      ctx.fillRect(x - 13, y - 10, 26, 8);
      ctx.fillStyle = '#F7EEDD';
      ctx.fillRect(x - 2, y - 10, 4, 22);
      ctx.fillRect(x - 13, y + 2, 26, 3);
    }
    // Shop wearables: simple storybook shapes anchored to the pet box.
    // Existing free accessories keep their own renderer channel.
    function drawTownWearables(sz) {
      if (!townSnap || !townSnap.inventory) return;
      const eq = (townSnap.inventory.equippedByChar || {})[activeChar.id] || {};
      const x = pet.x, ground = pet.y;
      const u = Math.max(0.7, sz / 110);
      ctx.save();
      const hat = eq.hat && townItemById(eq.hat);
      if (hat) {
        const hy = ground - sz * 0.98;
        ctx.fillStyle = hat.color || '#E08A4C';
        ctx.fillRect(Math.round(x - 30 * u), Math.round(hy), Math.round(60 * u), Math.round(7 * u));
        ctx.fillRect(Math.round(x - 18 * u), Math.round(hy - 14 * u), Math.round(36 * u), Math.round(15 * u));
        ctx.fillStyle = '#4A3428';
        ctx.fillRect(Math.round(x - 18 * u), Math.round(hy - 4 * u), Math.round(36 * u), Math.round(4 * u));
      }
      const scarf = eq.scarf && townItemById(eq.scarf);
      if (scarf) {
        const sy = ground - sz * 0.66;
        ctx.fillStyle = scarf.color || '#B5543F';
        ctx.beginPath();
        ctx.moveTo(x - 20 * u, sy);
        ctx.lineTo(x + 20 * u, sy);
        ctx.lineTo(x + pet.dir * 6 * u, sy + 26 * u);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(247,238,221,0.85)';
        ctx.fillRect(Math.round(x - 20 * u), Math.round(sy), Math.round(40 * u), Math.round(4 * u));
      }
      const badge = eq.badge && townItemById(eq.badge);
      if (badge) {
        const bx = x + pet.dir * sz * 0.16, by = ground - sz * 0.52;
        ctx.fillStyle = badge.color || '#D4AF37';
        const r = 9 * u;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const ang = -Math.PI / 2 + i * Math.PI / 5;
          const rad = i % 2 === 0 ? r : r * 0.45;
          const px = bx + Math.cos(ang) * rad, py = by + Math.sin(ang) * rad;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
      const prop = eq.prop && townItemById(eq.prop);
      if (prop) {
        const px = x + pet.dir * sz * 0.52, py = ground;
        ctx.fillStyle = prop.color || '#E8A33D';
        ctx.fillRect(Math.round(px - 9 * u), Math.round(py - 26 * u), Math.round(18 * u), Math.round(26 * u));
        ctx.fillStyle = '#4A3428';
        ctx.fillRect(Math.round(px - 11 * u), Math.round(py - 30 * u), Math.round(22 * u), Math.round(5 * u));
        if (prop.id === 'acc_oil_lantern') {
          const hour = new Date().getHours();
          if (hour >= 19 || hour < 7) {
            ctx.drawImage(getGlowSprite('oil-lantern', [[0, 'rgba(232,163,61,0.35)'], [1, 'rgba(232,163,61,0)']]), px - 44 * u, py - 58 * u, 88 * u, 88 * u);
          }
        }
      }
      ctx.restore();
    }
    function drawTownDecor(groundY) {
      if (!townSnap || !townSnap.inventory) return;
      const decors = townSnap.inventory.deskDecors || [];
      ctx.save();
      decors.forEach((id, i) => {
        const item = townItemById(id);
        if (!item) return;
        const x = W - 70 - i * 68, y = groundY;
        ctx.fillStyle = item.color || '#8A6642';
        if (id === 'acc_cactus_pot') {
          ctx.fillRect(x - 12, y - 16, 24, 16);
          ctx.fillStyle = '#7A9B6D';
          ctx.fillRect(x - 5, y - 44, 10, 30);
          ctx.fillRect(x - 14, y - 36, 7, 14);
          ctx.fillRect(x + 7, y - 32, 7, 12);
          ctx.fillStyle = '#E08A4C';
          ctx.fillRect(x - 3, y - 50, 6, 6);
        } else if (id === 'acc_mail_post') {
          ctx.fillRect(x - 4, y - 34, 8, 34);
          ctx.fillRect(x - 16, y - 58, 32, 26);
          ctx.fillStyle = '#F7EEDD';
          ctx.fillRect(x - 11, y - 50, 22, 4);
          if (townSnap.unclaimedMail > 0) {
            ctx.fillStyle = '#B5543F';
            ctx.fillRect(x + 14, y - 66, 12, 8);
            ctx.fillRect(x + 14, y - 66, 3, 18);
          }
        } else if (id === 'acc_clock_tower') {
          ctx.fillRect(x - 14, y - 72, 28, 72);
          ctx.beginPath();
          ctx.moveTo(x - 18, y - 72); ctx.lineTo(x, y - 90); ctx.lineTo(x + 18, y - 72);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#F7EEDD';
          ctx.beginPath(); ctx.arc(x, y - 56, 10, 0, Math.PI * 2); ctx.fill();
          const now = new Date();
          const ha = ((now.getHours() % 12) + now.getMinutes() / 60) / 12 * Math.PI * 2 - Math.PI / 2;
          const ma = now.getMinutes() / 60 * Math.PI * 2 - Math.PI / 2;
          ctx.strokeStyle = '#4A3428'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x, y - 56); ctx.lineTo(x + Math.cos(ha) * 6, y - 56 + Math.sin(ha) * 6); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x, y - 56); ctx.lineTo(x + Math.cos(ma) * 8, y - 56 + Math.sin(ma) * 8); ctx.stroke();
        } else if (id === 'acc_wind_vane') {
          ctx.fillRect(x - 2, y - 56, 4, 56);
          ctx.fillRect(x - 20, y - 62, 40, 4);
          ctx.beginPath();
          ctx.moveTo(x + 20, y - 66); ctx.lineTo(x + 30, y - 60); ctx.lineTo(x + 20, y - 54);
          ctx.closePath(); ctx.fill();
          ctx.fillRect(x - 8, y - 76, 14, 10);
        } else { // wood sign + any future decor
          ctx.fillRect(x - 3, y - 40, 6, 40);
          ctx.fillRect(x - 24, y - 62, 48, 24);
          ctx.fillStyle = '#F7EEDD';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('落日镇', x, y - 46);
          ctx.textAlign = 'left';
        }
      });
      ctx.restore();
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
      const pickupSpeech = behaviorInteractionSpeech('pickup', 0);
      if (pickupSpeech) say(pickupSpeech.text, pickupSpeech.durationMs, true);
      wakeLoopNow();
    }

    function cancelActivePointer() {
      if (duoDrag) {
        duoDrag = null;
        if (duoDirector) { try { duoDirector.releaseHold(Date.now()); } catch (_) {} }
      }
      if (duoDodgeTimer) { clearTimeout(duoDodgeTimer); duoDodgeTimer = null; }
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
    const directorTickCtx = { reducedMotion: false, blockLift: false, petState: 'idle', vx: 0, vy: 0, animTime: 0, dir: 1, lazy: false, speed: 0 }; // R20 expression signals (mood/energy/focus set per tick)
    // R14 gait speed tracker (duo/mischief/spatial bypass pet.vx).
    const gaitTracker = window.PetApp.pseudoRig ? window.PetApp.pseudoRig.createSpeedTracker() : null;
    const idleVariantOpts = { idleSec: 0, hour: 12 };
    const hatImpulsePayload = { strength: 0, reducedMotion: false };
    const zzzAlphaExtra = { alphaScale: 1 };

    function tryDetectNearbyPat(nowMs) {
      if (!director || quietMode || focusMode || thunderboltMode || pet.isDragging || pet.isLifted) return false;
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
      tickStatusHost();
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
          (pet.state === 'idle' || pet.state === 'walk' || pet.state === 'climb');
        if (canGaze) {
          const dx = pointerX - pet.x;
          const dy = pointerY - (pet.y - sz * 0.55);
          const gazeMods = townModifiers();
          const gazeR = director.config.gazeRadius * (gazeMods ? gazeMods.gazeMultiplier : 1);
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
        directorTickCtx.blockLift = quietMode || thunderboltMode;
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
        const townModsNow = townModifiers();
        directorTickCtx.townTailEmotion = townModsNow ? townModsNow.idleTailEmotion : '';
        directorTickCtx.mood = townSnap ? townSnap.state.mood : 60; directorTickCtx.energy = townSnap ? townSnap.state.energy : 60; directorTickCtx.focus = focusMode;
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

      // R6 duo tick: companion FSM + skit director (primary patch wins
      // over idle/walk below via duoOwnsPrimary branch).
      stepDuo(dt);
      stepMischief(dt); // R7: after duo so actor patch wins this frame
      stepSeasonEnv(dt, groundY); // R9 ambient field + holiday prop anchor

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
        && !spatialOwnsPet() && !duoOwnsPrimary() && !mischiefOwnsPrimary()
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
      } else if (spatialOwnsPet()) {
        // R1: position/state owned by stepSpatial above (climb/hang/sit/
        // chase). Drop/land hand back to gravity + squash spring below.
        pet.vx = 0;
        pet.vy = 0;
      } else if (duoOwnsPrimary()) {
        // R6: duo director owns primary position/pose this frame.
        pet.vx = 0;
        pet.vy = 0;
        pet.bounceCount = 0;
      } else if (mischiefOwnsPrimary()) {
        // R7: mischief act owns primary position this frame (lane only).
        pet.vx = 0;
        pet.vy = 0;
        pet.bounceCount = 0;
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
                const eatenKind = pet.targetFood.kind;
                const idx = foods.indexOf(pet.targetFood);
                if (idx >= 0) foods.splice(idx, 1);
                pet.targetFood.eaten = true;
                pet.targetFood = null;
                pet.eatTimer = 0;
                // R4: shop food applies preference gains; free apple/bamboo
                // small gains, both under the 30min satiety cooldown.
                let townFeedLine = '';
                if (townStore) {
                  try {
                    const fr = (eatenKind === 'apple' || eatenKind === 'bamboo')
                      ? townStore.completeBasicFeed(eatenKind, activeChar.id)
                      : townStore.completeFeed(eatenKind, activeChar.id);
                    if (fr && fr.line) townFeedLine = fr.line;
                    townAnnounce(fr);
                  } catch (_) {}
                }
                if (typeof activeChar.onEatComplete === 'function' && activeChar.onEatComplete(api)) {
                  // Handled by character hook
                } else {
                  spawnParticles('heart', 4);
                  pet.state = 'petted';
                  pet.stateTimer = 1.4;
                  say(townFeedLine || getActiveLines().eat || '啊呜~ 真香！', 2600);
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
          } else if (pet.idleTime > 26 && !inputVocab && !followCursorEnabled && !focusMode && !quietMode && !poseBusy && !duoOwnsPrimary() && !mischiefOwnsPrimary()) {
            startNap(45 + Math.random() * 45, getActiveLines().nap || '打个盹… Zzz');
          } else {
            if (behaviorEngine && !quietMode && !isPointerPending && !poseBusy && !duoOwnsPrimary() && !mischiefActive()) {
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
            } else if (!focusMode && !quietMode && !isPointerPending && !poseBusy && director && director.canTryIdleVariant(pet.idleTime)) {
              idleVariantOpts.idleSec = pet.idleTime;
              idleVariantOpts.hour = new Date().getHours();
              idleVariantOpts.weightMultipliers = townModifiers() ? townModifiers().multipliers : null;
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
              } else if (!focusMode && !quietMode && typeof activeChar.onIdleCheck === 'function' && activeChar.onIdleCheck(api)) {
                // Handled by character autonomous idle behavior (e.g., late-night wine sip)
              } else if (!followCursorEnabled && !focusMode && !quietMode && !duoOwnsPrimary() && tryAutonomousSpatial()) {
                // R1 spatial trick started (climb / sit-edge / tumbleweed)
              } else if (!followCursorEnabled && !focusMode && !quietMode && !duoOwnsPrimary() && Math.random() < 0.65) {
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

      maybeSpawnPawPrint(groundY);

      // Spring equilibrium offset for lift / drag / airborne stretch (cleared immediately on ground settle).
      // Skip spring integration on the exact impact contact frame so peak squish renders for one frame.
      if (!contactSquashApplied) {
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
      // R6 companion + duo props join the same dirty union (tight box:
      // companion is 0.875 scale, no accessory halo).
      if (duoFrame && duoFrame.secondary && duoFrame.secondary.visible) {
        const dHalf = sz * 0.95 + 46;
        include(duoPet.x - dHalf, duoPet.y - sz * 1.55 - 46,
          duoPet.x + dHalf, Math.max(groundY, duoPet.y) + 40);
        for (const prop of duoFrame.props || []) {
          if (prop && Number.isFinite(prop.x) && Number.isFinite(prop.y)) {
            const pr = prop.id === 'sunset_glow' ? 150 : 64;
            include(prop.x - pr, prop.y - pr - 30, prop.x + pr, prop.y + pr);
          }
        }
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

      // R4 desk decor slots (fixed ground slots, bottom-right)
      if (townSnap && townSnap.inventory && Array.isArray(townSnap.inventory.deskDecors)) {
        townSnap.inventory.deskDecors.forEach((id, i) => {
          const dx = W - 70 - i * 68;
          include(dx - 44, groundY - 96, dx + 44, groundY + 16);
        });
      }

      if (pawPrints) {
        const prints = pawPrints.list;
        for (let i = 0; i < prints.length; i++) {
          include(prints[i].x - 18, prints[i].y - 14, prints[i].x + 18, prints[i].y + 10);
        }
      }
      if (mischiefFrame) {
        for (const prop of mischiefFrame.props || []) {
          if (prop && Number.isFinite(prop.x) && Number.isFinite(prop.y)) {
            include(prop.x - 70, prop.y - 84, prop.x + 70, prop.y + 30);
          }
        }
        for (const pr of mischiefFrame.prints || []) {
          if (pr && Number.isFinite(pr.x) && Number.isFinite(pr.y)) {
            include(pr.x - 18, pr.y - 14, pr.x + 18, pr.y + 10);
          }
        }
        // Fake-cursor string reaches back to the actor.
        if (mischiefFrame.active && mischiefFrame.actor) {
          include(mischiefFrame.actor.x - 40, groundY - 120,
            mischiefFrame.actor.x + 40, groundY + 16);
        }
      }
      if (spatialWeed) {
        const wr = spatialWeed.r + 10;
        include(spatialWeed.x - wr, spatialWeed.y - wr, spatialWeed.x + wr, spatialWeed.y + wr);
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        include(p.x - 56, p.y - 56, p.x + 56, p.y + 56);
      }

      // R9 ambient field box + holiday prop + lantern halo join the union.
      if (ambientField && ambientPlan.total > 0) {
        const halfW = Math.max(120, Math.min(260, W * 0.28));
        const cx = Math.max(halfW * 0.4, Math.min(W - halfW * 0.4, pet.x));
        include(cx - halfW - 20, Math.max(0, groundY - 340), cx + halfW + 20, groundY + 16);
      }
      if (holidayPropX !== null) {
        include(holidayPropX - 56, groundY - 104, holidayPropX + 72, groundY + 16);
      }
      const envNow = getSeasonEnv();
      if (envNow && envNow.nightFactor > 0.02 && seasonPrefs.enabled && !quietMode) {
        const lr = sz * 1.3;
        include(pet.x - lr - sz, groundY - sz * 0.4 - lr, pet.x + lr + sz, groundY + 16);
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
      const nextDpr = displayLayout.effectiveDpr(window.devicePixelRatio, W, H);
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
      drawPawPrints();
      drawMischiefPrints();
      drawTumbleweed(spatialWeed);
      drawSpatialContactCues(sz);

      for (const f of foods) {
        if (f.kind === 'apple') drawPixelApple(f.x, f.y);
        else if (f.kind === 'bamboo') drawPixelBamboo(f.x, f.y);
        else drawTownFoodParcel(f.x, f.y, f.kind);
      }
      drawTownDecor(groundY);
      drawAmbientParticles(); // R9 seasonal field (behind characters)
      drawHolidayProp(groundY);
      drawNightLantern(sz, groundY);

      // R6 companion (zIndex 11 default = slightly in front; skits may
      // flip it). Props under/over handled in drawDuoProps order below.
      const duoSec = duoFrame && duoFrame.secondary;
      const duoVisible = Boolean(duoDirector && duoChar && duoSec && duoSec.visible);
      const duoInFront = !duoSec || (duoSec.zIndex || 11) >= 10;
      const drawCompanion = () => {
        if (!duoVisible) return;
        drawSoftGroundShadow(duoPet.x, groundY, sz * 0.875, Math.max(0, groundY - duoPet.y));
        window.PetApp.spriteRenderer.drawCharacter(ctx, duoChar, duoPet, {
          userScale: userScale * 0.875,
          isFocus: focusMode,
          accessories: {},
          accessoryAdjust: null,
          thunderboltReady: false,
          reducedMotion: prefersReducedMotion
        });
      };
      if (!duoInFront) drawCompanion();
      drawDuoProps(groundY, true); // sunset glow behind characters
      drawCharOpts.userScale = userScale;
      drawCharOpts.isFocus = focusMode;
      drawCharOpts.accessories = getCharAccessories();
      drawCharOpts.accessoryAdjust = getCharAccessoryAdjust(activeChar.id);
      drawCharOpts.thunderboltReady = thunderboltMode;
      drawCharOpts.reducedMotion = prefersReducedMotion;
      window.PetApp.spriteRenderer.drawCharacter(ctx, activeChar, pet, drawCharOpts);
      if (duoInFront) drawCompanion();
      drawDuoProps(groundY, false); // hat/scarf/biscuit in front
      drawMischiefProps(groundY);
      drawTownWearables(sz);
      drawStatusOverlay(sz);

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
      // R6 duo frame tiers, but never throttle primary physics/drag:
      // airborne, spatial, foods, companion drag stay full-rate below.
      if (mischiefFrame && mischiefFrame.active && !quietMode) return FRAME_MS.duoActive;
      const duoGroundCalm = duoFrame && duoFrame.active && !pet.isDragging &&
        !duoDrag && duoFrame.phase !== 'held' && !thunderboltMode &&
        lightningBolts.length === 0 && !hasActiveParticles &&
        foods.length === 0 && pet.y >= getGroundY() - 0.5 &&
        !spatialOwnsPet() && Math.abs(pet.vy) <= 1;
      if (duoGroundCalm) {
        if (duoFrame.skit || duoFrame.phase === 'entering' ||
            duoFrame.phase === 'leaving' || duoFrame.phase === 'follow') return FRAME_MS.duoActive;
        if (duoFrame.phase === 'nap_sync' || quietMode) return FRAME_MS.duoNap;
        if (pet.state === 'idle') return FRAME_MS.calm;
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
        Math.abs(pet.squashVX) >= 0.05 ||
        Math.abs(pet.squashVY) >= 0.05 ||
        (director && director.needsFullFrame()) ||
        (spatial && spatial.isActive()) ||
        (pet.state !== 'idle' && pet.state !== 'nap' && pet.state !== 'walk')
      ) {
        return 0; // full 60fps for active motion / physics / FX
      }
      // R56 H4 slow tier (33ms): blink, squash settle, slow particles
      // and walk (66px/s) read fine at ~30fps; they used to pin 60.
      if (
        pet.blink01 > 0.02 ||
        Math.abs(pet.squashX - 1) >= 0.001 ||
        Math.abs(pet.squashY - 1) >= 0.001 ||
        hasSlowParticles ||
        pet.state === 'walk'
      ) {
        return FRAME_MS.duoActive;
      }
      // R5: thinking/waiting overlay animates at ~15fps; static otherwise.
      if (statusSM && statusState && !quietMode && !prefersReducedMotion) {
        const primary = statusSM.getPrimaryAgent(statusState);
        if (primary && (primary.status === 'thinking' || primary.status === 'waiting')) return FRAME_MS.calm;
      }
      // R56 H4: ambient-only (no rain layer) drops to idle 100ms;
      // rain keeps calm 66ms so streaks stay smooth.
      if (ambientPlan.total > 0 && pet.state !== 'nap') {
        const hasRain = (ambientPlan.layers || []).some((l) => l && l.kind === 'rain');
        return hasRain ? FRAME_MS.calm : FRAME_MS.idle;
      }
      return pet.state === 'nap' ? FRAME_MS.nap : FRAME_MS.idle; // nap 5fps, idle 10fps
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
        mischiefInterrupt('hidden');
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
      if (e.button !== 0) return;
      // R7: clicking the mischief actor shoos it (ends the act, no
      // penalty). Clicking anyone else keeps normal behaviour.
      if (mischiefActive()) {
        const actorHit = mischiefFrame.actorRole === 'secondary'
          ? hitTestCompanion(e.clientX, e.clientY)
          : hitTestPet(e.clientX, e.clientY);
        if (actorHit) { mischiefShoo(); return; }
        if (hitTestPet(e.clientX, e.clientY) ||
            hitTestCompanion(e.clientX, e.clientY)) {
          mischiefInterrupt('grab'); // grabbing anyone ends the prank
        }
      }
      if (!hitTestPet(e.clientX, e.clientY) && hitTestCompanion(e.clientX, e.clientY)) {
        // R6 companion direct touch: click=poke, drag=hold-place.
        duoInterrupt(1);
        if (duoDodgeTimer) { clearTimeout(duoDodgeTimer); duoDodgeTimer = null; }
        duoDrag = { moved: false, startX: e.clientX, startY: e.clientY, offX: duoPet.x - e.clientX };
        pointerX = e.clientX; pointerY = e.clientY;
        setStageCursor('grabbing');
        wakeLoopNow();
        return;
      }
      if (!hitTestPet(e.clientX, e.clientY)) return;
      duoInterrupt(1); // grabbing primary interrupts a skit (no penalty)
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
      setStageCursor((overPetNow || hitTestCompanion(x, y)) ? 'grab' : 'default');
      // R6 companion reflex dodge: fast cursor sweep near companion ->
      // single hop aside via hold API (no second listener, same poll).
      if (duoDirector && duoFrame && duoFrame.active && !duoFrame.skit &&
          !quietMode && !focusMode && cursorSpeed > 900 &&
          Math.abs(x - duoPet.x) < 90 && Math.abs(y - (duoPet.y - 60)) < 90 &&
          Date.now() > (duoPet._dodgeUntil || 0)) {
        duoPet._dodgeUntil = Date.now() + 1400;
        const away = x >= duoPet.x ? -1 : 1;
        const nx = Math.min(Math.max(duoPet.x + away * 72, 60), Math.max(60, W - 60));
        if (typeof duoDirector.holdSecondary === 'function') {
          try { duoDirector.holdSecondary(nx, getGroundY(), Date.now()); } catch (_) {}
          if (duoDodgeTimer) clearTimeout(duoDodgeTimer);
          duoDodgeTimer = setTimeout(() => {
            duoDodgeTimer = null;
            if (!duoDrag) { try { duoDirector.releaseHold(Date.now()); } catch (_) {} }
          }, 650);
        }
        duoPet.squashX = 0.9; duoPet.squashY = 1.12;
        spawnParticles('dust', prefersReducedMotion ? 1 : 3, duoPet.x, getGroundY() - 4);
        wakeLoopNow();
      }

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
            townInteract('pet_head');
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
      if (duoDrag) {
        pointerX = e.clientX; pointerY = e.clientY;
        if (Math.hypot(e.clientX - duoDrag.startX, e.clientY - duoDrag.startY) > 5) {
          duoDrag.moved = true;
          const nx = Math.min(Math.max(e.clientX + duoDrag.offX, 55), Math.max(55, W - 55));
          if (duoDirector && typeof duoDirector.holdSecondary === 'function') {
            try { duoDirector.holdSecondary(nx, getGroundY(), Date.now()); } catch (_) {}
          }
          duoPet.x = nx;
          wakeLoopNow();
        }
        return;
      }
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
      if (duoDrag) {
        const wasDrag = duoDrag.moved;
        duoDrag = null;
        if (duoDirector && typeof duoDirector.releaseHold === 'function') {
          try { duoDirector.releaseHold(Date.now()); } catch (_) {}
        }
        if (!wasDrag && duoDirector && typeof duoDirector.pokeSecondary === 'function') {
          let pokeRes = null;
          try { pokeRes = duoDirector.pokeSecondary(Date.now(), duoEnv()); } catch (_) {}
          if (pokeRes && pokeRes.ok && !quietMode) {
            audio.pop();
            spawnParticles('heart', prefersReducedMotion ? 1 : 2, duoPet.x, duoPet.y - getSpriteSize() * 0.75);
            townInteract('poke');
          }
        }
        setStageCursor('default');
        wakeLoopNow();
        return;
      }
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
          if (poke.annoyedTriggered || poke.tapCount >= 4) townInteract('poke_combo');
          else townInteract('poke');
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
      if (!hitTestPet(e.clientX, e.clientY) && !hitTestCompanion(e.clientX, e.clientY)) return;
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
          say('分享卡已复制，去粘贴分享吧~', 3600, true);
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
        say(`分享卡已下载（${fileName}）`, 3800, true);
      } catch (err) {
        const msg = (err && err.name === 'SecurityError')
          ? '分享卡生成失败：当前图片受安全限制无法导出'
          : '分享卡生成失败，请稍后重试';
        say(msg, 3600, true);
      } finally {
        shareCardBusy = false;
      }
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
        if (!electronPointerDown && !thunderboltMode) setElectronIgnoreMouse(true);
      });
      window.addEventListener('blur', () => {
        clearElectronPointerDown();
        // Never restore mouse passthrough while Thunderbolt aiming is active!
        if (!thunderboltMode) {
          setElectronIgnoreMouse(true);
        } else {
          setElectronIgnoreMouse(false, true);
        }
      });
      // P1-3: hiding the window (tray) mid-press must clear the captured
      // electronPointerDown flag too, else click-through stays disabled on re-show.
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          clearElectronPointerDown();
          if (!thunderboltMode) setElectronIgnoreMouse(true);
        }
      });

      window.addEventListener('mousemove', (e) => {
        if (thunderboltMode) {
          setElectronIgnoreMouse(false);
          return;
        }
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
      town: townStore,
      townCatalog,
      feedTownFood,
      townResting() { return Boolean(townSnap && townSnap.state && townSnap.state.resting); },
      getTownSnapshot() { return townSnap; }, setDialoguePacks: (p) => Boolean(behaviorEngine && behaviorEngine.setDialoguePacks && behaviorEngine.setDialoguePacks(p)), setContentLines: (duo, mischief, food) => { let ok = true; if (duoDirector && duoDirector.setLines) ok = duoDirector.setLines(duo || (window.PetApp.duoDialogue || {}).lines) && ok; if (mischiefDirector && mischiefDirector.setLines) ok = mischiefDirector.setLines(mischief || (window.PetApp.mischiefDialogue || {}).lines) && ok; if (townStore && townStore.setFoodLines) townStore.setFoodLines(food || null); return ok; }, // R27 locale content swap; nulls restore Chinese pools
      townAnnounce,
      say,
      spawnParticles,
      triggerAction,
      emitEvent: emitPetEvent,
      // R5 status hook host API (telegraph station tool + builtins)
      emitStatusEvent(partial) { return ingestBuiltinStatus(partial || {}); },
      getStatusSnapshot,
      setStatusConfig(partial) {
        const p = (partial && typeof partial === 'object') ? partial : {};
        const merged = {
          soundEnabled: p.soundEnabled !== undefined ? p.soundEnabled : statusConfig.soundEnabled,
          builtins: Object.assign({}, statusConfig.builtins,
            (p.builtins && typeof p.builtins === 'object') ? p.builtins : {})
        };
        statusConfig = statusSM ? statusSM.sanitizeStatusConfig(merged) : merged;
        storage.set('statusHook.config', statusConfig);
        emitStatusChanged();
        return getStatusSnapshot();
      },
      clearStatusAgent(agentId) { statusInteraction({ type: 'CLEAR_AGENT', agentId }); },
      clearStatusLog() {
        statusRecentEvents = [];
        storage.set('statusHook.recentEvents', statusRecentEvents);
        emitStatusChanged();
      },
      onStatusChanged(fn) { return addListener(statusListeners, fn); },
      // R6 duo station host API (all free; no Pro gate anywhere here)
      getDuoSnapshot,
      duoSummon,
      duoSetMode,
      duoDismiss,
      duoSwap,
      duoSetSecondary,
      duoPlaySkit,
      onDuoChanged(fn) { return addListener(duoListeners, fn); },
      // R7 mischief host API (free, default off, one-key stop)
      getMischiefSnapshot,
      mischiefSetIntensity,
      mischiefStopAll,
      mischiefPreview,
      onMischiefChanged(fn) { return addListener(mischiefListeners, fn); },
      // R8 pet-pack host API (post-office tab; export is Pro-gated in UI,
      // install/enable/share-card/GIF are free)
      getPackSnapshot,
      installPack,
      setPackEnabled,
      uninstallPack,
      getPackRecord,
      onPackChanged(fn) { return addListener(packListeners, fn); },
      getOpenDays() {
        return parseSafeNonNegInt(storage.get(DAILY_KEYS.openDays, 0));
      },
      resetPetPosition,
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
        const prevStatusEnv = statusEnv();
        const focusChanged = nextFocus !== focusMode;
        focusMode = nextFocus;
        focusStartedAtMs = focusMode ? Date.now() : 0;
        // P1-7: focus is a director-level ambient lock (gaze/stare/dodge/
        // paw-pat/idle/chime/volume), not a pile of per-call-site checks.
        // Tool-completion reactions and direct poke/lift still pass.
        if (director) director.emit(focusMode ? 'sys.focus.on' : 'sys.focus.off');
        if (focusMode) {
          mischiefInterrupt('focus');
          duoInterrupt(0); // focus: no duo skit continues (highfive is event-only)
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
        if (focusChanged) {
          // R5 focus state: start = badge/dot only (env focus suppresses
          // the bubble; pomodoro line already spoke), end = silent star
          // badge + deferred Q1 flush via onEnvChange after 5s.
          statusEnvChanged(prevStatusEnv);
          if (focusMode) ingestBuiltinStatus({ type: 'focus.start', source: 'pomodoro' });
          else ingestBuiltinStatus({ type: 'focus.end', source: 'pomodoro', silent: true });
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
        const prevStatusEnv = statusEnv();
        quietMode = Boolean(flag);
        storage.set('quietMode', quietMode);
        if (quietMode) {
          mischiefInterrupt('quiet');
          duoInterrupt(0);
          if (duoBubbleEl) duoBubbleEl.classList.remove('visible');
          abortSpatial('suppress');
          if (pawPrints) pawPrints.clear();
          cancelActivePointer();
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
        // R5: quiet on hides any status bubble + clears its queue at once
        // (agents/badges/tray dot stay as the silent channel).
        statusEnvChanged(prevStatusEnv);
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
        say(followCursorEnabled ? '跟随光标开啦，我会待在你光标附近~' : '跟随光标关啦，我自己巡逻~', 2400, true);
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
      getDayNightEnabled() { return dayNightEnabled; },
      getTheme() { return document.documentElement.dataset.theme || 'day'; },
      setDayNightEnabled(flag) {
        dayNightEnabled = Boolean(flag);
        storage.set('dayNightEnabled', dayNightEnabled);
        applyDayNightTheme();
        emitPrefChange();
      },
      getSeasonEnvPrefs() { return Object.assign({}, seasonPrefs); },
      getSeasonEnv() {
        const env = getSeasonEnv();
        return env ? Object.assign({}, env) : null;
      },
      setSeasonEnvPrefs(partial) {
        if (!seasonApi || !partial || typeof partial !== 'object') return Object.assign({}, seasonPrefs);
        seasonPrefs = seasonApi.sanitizePrefs(Object.assign({}, seasonPrefs, partial));
        storage.set('seasonEnv.v1', seasonPrefs);
        seasonEnvCache = null; // re-resolve under new prefs immediately
        refreshAmbientPlan();
        if (!seasonPrefs.enabled && ambientField) ambientField.clear();
        emitPrefChange();
        wakeLoopNow();
        return Object.assign({}, seasonPrefs);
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
      setGlobalInputEnabled(flag) {
        globalInputEnabled = Boolean(flag);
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
          say(next.proTeaser || `「${next.name}」为 Pro 专属角色，输入激活码即可解锁！`, 3400, true);
          return false;
        }
        if (thunderboltMode && !next.hasThunderbolt) {
          setThunderboltMode(false);
        }
        duoInterrupt(0);
        abortSpatial('switch');
        cancelActivePointer();
        wakeFromNap({ immediate: true });
        activeChar = next;
        if (duoDirector) { duoResolveChar(); duoPersist(); duoEmitChanged(); }
        invalidateAccessoryCache();
        storage.set('characterId', activeChar.id);
        characterListeners.slice().forEach((fn) => { try { fn(activeChar); } catch (_) {} });
        panelTitle.textContent = activeChar.shortTitle || `${activeChar.name}`;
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
        // R4 shop items share this channel: equip/unequip via town store.
        if (townStore && townItemById(accId)) {
          const res = townStore.equipItem(accId);
          if (res && res.ok) {
            if (!quietMode) audio.pop();
            spawnParticles('star', 3);
          } else if (res && res.reason === 'decor_full') {
            say('桌面摆件位满啦，亲密度提升后能多摆一件~', 2800, true);
          } else if (res && res.reason === 'not_owned') {
            say('这件还没买下，去「小镇」杂货铺看看~', 2800, true);
          }
          wakeLoopNow();
          return res;
        }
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
        duoResolveChar(); // deleted custom may have been the companion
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
        panelTitle.textContent = activeChar.shortTitle || `${activeChar.name}`;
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
        // R9: holiday greeting shortly after start, then re-check each
        // minute (date rollover / quiet-off deferral both resolve here).
        setTimeout(maybeHolidayGreeting, 12000);
        if (seasonTimer) clearInterval(seasonTimer);
        seasonTimer = setInterval(() => { refreshAmbientPlan(); maybeHolidayGreeting(); }, 60000);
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
              else if (!electronPointerDown && !thunderboltMode) setElectronIgnoreMouse(true);
              else if (electronPointerDown && !thunderboltMode) {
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
              if (!pet.isDragging && !thunderboltMode &&
                  !(director && director.getGestureState() === 'pending')) {
                handleCursorSample(point.x, point.y);
              }
              // R56 H1: far cursor movement must not pin the loop at
              // 60fps. handleCursorSample already wakes for gaze /
              // dodge / head-rub; here only follow/drag/aim/gesture
              // and inside-boundary transitions wake immediately.
              // Click-through sync above is NOT gated (R42 lesson).
              if (followCursorEnabled || pet.isDragging || pet.isLifted ||
                  thunderboltMode ||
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
        // R5 status hook wiring: external events (main-process loopback
        // server, opt-in), agent clear, wake signal, network online/offline.
        // Nothing here reads screen/keyboard/files; network uses the
        // renderer's own online/offline events with 3s debounce.
        syncStatusEnvFlags();
        statusLastTickAt = Date.now();
        if (statusIntervalTimer) clearInterval(statusIntervalTimer);
        statusIntervalTimer = setInterval(tickStatusHost, 1000);
        if (IS_ELECTRON && window.desktopPet) {
          if (typeof window.desktopPet.onStatusEvent === 'function') {
            statusUnsubs.push(window.desktopPet.onStatusEvent((event) => ingestStatusEvent(event)));
          }
          if (typeof window.desktopPet.onStatusAgentCleared === 'function') {
            statusUnsubs.push(window.desktopPet.onStatusAgentCleared((payload) => {
              if (payload && payload.agentId) {
                statusInteraction({ type: 'CLEAR_AGENT', agentId: payload.agentId });
              } else if (statusState) {
                // Station switched off: clear all external agent visuals.
                Object.keys(statusState.agents).forEach((id) =>
                  statusInteraction({ type: 'CLEAR_AGENT', agentId: id }));
              }
            }));
          }
          if (typeof window.desktopPet.onStatusSystemSignal === 'function') {
            statusUnsubs.push(window.desktopPet.onStatusSystemSignal((signal) => {
              if (!signal || signal.kind !== 'wake') return;
              if (!statusConfig.builtins.powerIdle) return;
              if (!(signal.awayDurationMs >= 1800000)) return;
              if (Date.now() < statusWakeCooldownUntil) return;
              statusWakeCooldownUntil = Date.now() + 3600000;
              ingestBuiltinStatus({ type: 'custom', subtype: 'system.wake', source: 'system' });
            }));
          }
        }
        const onNetOffline = () => {
          if (statusNetTimer) clearTimeout(statusNetTimer);
          statusNetTimer = setTimeout(() => {
            statusNetTimer = null;
            if (navigator.onLine) return; // transient blip, stay silent
            statusNetWasOffline = true;
            if (statusConfig.builtins.network) {
              ingestBuiltinStatus({ type: 'custom', subtype: 'net.offline', source: 'network' });
            }
          }, 3000);
        };
        const onNetOnline = () => {
          if (statusNetTimer) { clearTimeout(statusNetTimer); statusNetTimer = null; }
          if (!statusNetWasOffline) return;
          statusNetWasOffline = false;
          if (statusConfig.builtins.network) {
            ingestBuiltinStatus({ type: 'custom', subtype: 'net.online', source: 'network' });
          }
        };
        window.addEventListener('offline', onNetOffline);
        window.addEventListener('online', onNetOnline);
        statusUnsubs.push(() => {
          window.removeEventListener('offline', onNetOffline);
          window.removeEventListener('online', onNetOnline);
        });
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
        clearTimeout(first60InviteTimer);
        first60InviteTimer = null;
        clearTimeout(first60FailureTimer);
        first60FailureTimer = null;
        clearTimeout(first60AutostartTimer);
        first60AutostartTimer = null;
        clearTimeout(dailyGreetingTimer);
        dailyGreetingTimer = null;
        if (dayNightTimer) { clearInterval(dayNightTimer); dayNightTimer = null; }
        if (seasonTimer) { clearInterval(seasonTimer); seasonTimer = null; }
        if (behaviorPersistTimer) { clearInterval(behaviorPersistTimer); behaviorPersistTimer = null; }
        persistBehaviorState();
        if (townHeartbeatTimer) { clearInterval(townHeartbeatTimer); townHeartbeatTimer = null; }
        if (duoPersistTimer) { clearInterval(duoPersistTimer); duoPersistTimer = null; }
        if (duoBootTimer) { clearTimeout(duoBootTimer); duoBootTimer = null; }
        if (duoDodgeTimer) { clearTimeout(duoDodgeTimer); duoDodgeTimer = null; }
        duoDrag = null;
        duoInterrupt(0);
        duoPersist();
        clearTimeout(duoBubbleTimeout);
        refundUneatenTownFoods();
        if (townStore) { try { townStore.flush(); } catch (_) {} }
        clearHourlyChimeTimer();
        if (statusIntervalTimer) { clearInterval(statusIntervalTimer); statusIntervalTimer = null; }
        if (statusNetTimer) { clearTimeout(statusNetTimer); statusNetTimer = null; }
        statusSnoozeTimers.forEach((t) => clearTimeout(t));
        statusSnoozeTimers = [];
        statusUnsubs.forEach((fn) => { try { fn(); } catch (_) {} });
        statusUnsubs = [];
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
