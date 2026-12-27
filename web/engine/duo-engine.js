(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.duoEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // 双宠纯逻辑引擎（零DOM依赖，Node可require，浏览器挂 window.PetApp.duoEngine）
  const CONFIG = Object.freeze({
    // 舞台与紧凑屏参数
    minScreenW: 640,
    compactScreenW: 1024,
    stageMargin: 60,
    standardScale: 1,
    compactScale: 0.85,
    standardTravelScale: 1,
    compactTravelScale: 0.65,
    // 分离与软排斥
    minDistStandard: 86,
    minDistCompact: 72,
    minDistContact: 58,
    softRepelOuter: 108,
    softRepelStrength: 180,
    // 入离场与跟随滞回
    enterLeaveSpeed: 260,
    followStartDist: 165,
    followStopDist: 112,
    followOffset: 118,
    sideFlipEdgeDist: 128,
    sideFlipCooldownMs: 1200,
    followSpeedNear: 135,
    followSpeedFar: 220,
    followFarDist: 260,
    followAccel: 420,
    runPoseSpeedThreshold: 180,
    // 待机 / 同步打盹 / 戳 / 拎起
    idleVariantMinMs: 6000,
    idleVariantMaxMs: 10000,
    napSyncDelayMs: 5000,
    napSyncDist: 96,
    pokeCooldownMs: 2500,
    pokePoseMs: 900,
    pokeBubbleMs: 2600,
    holdKeepMs: 4000,
    // 拜访模式
    visitDurationMs: 1800000,
    visitExpiringLeadMs: 60000,
    // 戏码与插话调度
    globalSkitCooldownMs: 180000,
    manualSkitCooldownMs: 60000,
    autoRollIntervalMs: 30000,
    autoSkitChance: 0.22,
    banterCooldownMs: 600000,
    banterChance: 0.35,
    banterReplyDelayMs: 2200,
    banterBubbleMs: 3200,
    banterMinBondLevel: 3,
    tumbleweedTakeoverChance: 0.65,
    recentLimit: 3,
    propHeadOffsetY: 118,
    // 帧率节流提示
    frameIntervalActiveMs: 33,
    frameIntervalIdleMs: 66,
    frameIntervalSlowMs: 166,
    // PNG 形变与脚本校验阈值
    deformScaleMin: 0.8,
    deformScaleMax: 1.2,
    expectedSkitCount: 13, // R23: 10 core + 3 holiday skits
    skitMinDurationMs: 8000,
    skitMaxDurationMs: 20000,
    minLinesPerVoice: 2,
    // 性能档位阈值
    perfTier1FrameMs: 10,
    perfTier1Cpu: 4,
    perfTier1Frames: 15,
    perfTier1CpuMs: 3000,
    perfTier2FrameMs: 16,
    perfTier2Cpu: 6.5,
    perfTier2Frames: 15,
    perfTier2CpuMs: 3000,
    perfTier3Cpu: 9,
    perfTier3CpuMs: 10000,
    perfRecoverMs: 10000
  });

  const BAD_KEYS = Object.assign(Object.create(null), { __proto__: 1, constructor: 1, prototype: 1 });
  const VOICES = Object.assign(Object.create(null), { tuanzi: 1, juzi: 1, neutral: 1 });
  const IDLE_VARIANTS = ['groom', 'yawn', 'tailWag'];
  const POSE_ALIASES = Object.assign(Object.create(null), {
    highfive: 'hop',
    tug: 'eat',
    steal: 'shock',
    groom: 'idle',
    yawn: 'idle',
    tailWag: 'idle',
    petted: 'nuzzle',
    look_up: 'idle'
  });
  const EVENT_SKITS = Object.assign(Object.create(null), {
    'tool:feed': 'skit_feed_snatch',
    'tool:pomodoro_complete': 'skit_focus_highfive',
    'spatial:tumbleweed': 'skit_tumbleweed_chase'
  });

  function finite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function smoothstep(u) {
    const t = clamp(u, 0, 1);
    return t * t * (3 - 2 * t);
  }

  function hasOwn(obj, key) {
    return obj != null && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isSafeKey(key, maxLen) {
    return typeof key === 'string' && key.length > 0 && key.length <= (maxLen || 96) && !BAD_KEYS[key];
  }

  function normalizeVoice(v) {
    return typeof v === 'string' && VOICES[v] ? v : 'neutral';
  }

  function inTimeWindow(tw, hour, minute) {
    if (!tw || typeof tw !== 'object') return true;
    const s = finite(tw.startMin, -1);
    const e = finite(tw.endMin, -1);
    if (s < 0 || e < 0) return false;
    const cur = clamp(finite(hour, 0), 0, 23) * 60 + clamp(finite(minute, 0), 0, 59);
    // startMin > endMin 表示跨午夜时段（如 23:00-04:59）
    return s <= e ? (cur >= s && cur <= e) : (cur >= s || cur <= e);
  }

  function defaultDuoState() {
    return {
      version: 1,
      secondaryId: null,
      mode: null,
      askedMode: false,
      active: false,
      expiresAt: null,
      lastSunsetDate: null,
      cooldowns: {},
      recent: [],
      lineUsage: {},
      completedCounts: {},
      lastSkitEndAt: 0,
      lastBanterAt: 0
    };
  }

  function sanitizeNumberMap(raw, maxEntries, maxVal, integerOnly) {
    const out = Object.create(null);;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const keys = Object.keys(raw);
    let count = 0;
    for (let i = 0; i < keys.length && count < maxEntries; i++) {
      const k = keys[i];
      if (!isSafeKey(k, 96) || !hasOwn(raw, k)) continue;
      const n = Number(raw[k]);
      if (!Number.isFinite(n) || n < 0) continue;
      const clamped = clamp(n, 0, maxVal);
      out[k] = integerOnly ? Math.floor(clamped) : clamped;
      count++;
    }
    return out;
  }

  function sanitizeDuoState(raw, defaults) {
    const base = defaultDuoState();
    if (defaults && typeof defaults === 'object' && !Array.isArray(defaults)) {
      const cleanDef = sanitizeDuoState(defaults);
      Object.assign(base, cleanDef);
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return base;
    }

    const out = {
      version: 1,
      secondaryId: base.secondaryId,
      mode: base.mode,
      askedMode: base.askedMode,
      active: base.active,
      expiresAt: base.expiresAt,
      lastSunsetDate: base.lastSunsetDate,
      cooldowns: Object.assign({}, base.cooldowns),
      recent: base.recent.slice(0, CONFIG.recentLimit),
      lineUsage: Object.assign({}, base.lineUsage),
      completedCounts: Object.assign({}, base.completedCounts),
      lastSkitEndAt: base.lastSkitEndAt,
      lastBanterAt: base.lastBanterAt
    };

    if (hasOwn(raw, 'secondaryId')) {
      out.secondaryId = (typeof raw.secondaryId === 'string' && raw.secondaryId.length > 0)
        ? raw.secondaryId.slice(0, 64) : null;
    }
    if (hasOwn(raw, 'mode')) {
      out.mode = (raw.mode === 'resident' || raw.mode === 'visit') ? raw.mode : null;
    }
    if (hasOwn(raw, 'askedMode')) {
      out.askedMode = Boolean(raw.askedMode);
    }
    if (hasOwn(raw, 'active')) {
      out.active = Boolean(raw.active);
    }
    if (hasOwn(raw, 'expiresAt')) {
      const n = Number(raw.expiresAt);
      out.expiresAt = (raw.expiresAt !== null && Number.isFinite(n) && n >= 0)
        ? clamp(n, 0, 1e15) : null;
    }
    if (hasOwn(raw, 'lastSunsetDate')) {
      out.lastSunsetDate = (typeof raw.lastSunsetDate === 'string' && raw.lastSunsetDate.length > 0)
        ? raw.lastSunsetDate.slice(0, 32) : null;
    }
    if (hasOwn(raw, 'cooldowns')) {
      out.cooldowns = sanitizeNumberMap(raw.cooldowns, 128, 1e15, false);
    }
    if (hasOwn(raw, 'recent') && Array.isArray(raw.recent)) {
      const rec = [];
      for (let i = 0; i < raw.recent.length; i++) {
        const s = raw.recent[i];
        if (typeof s === 'string' && s.length > 0) rec.push(s.slice(0, 64));
      }
      out.recent = rec.slice(-CONFIG.recentLimit);
    }
    if (hasOwn(raw, 'lineUsage')) {
      out.lineUsage = sanitizeNumberMap(raw.lineUsage, 512, 1e15, false);
    }
    if (hasOwn(raw, 'completedCounts')) {
      out.completedCounts = sanitizeNumberMap(raw.completedCounts, 128, 1e9, true);
    }
    if (hasOwn(raw, 'lastSkitEndAt')) {
      const n = Number(raw.lastSkitEndAt);
      out.lastSkitEndAt = Number.isFinite(n) ? clamp(n, 0, 1e15) : 0;
    }
    if (hasOwn(raw, 'lastBanterAt')) {
      const n = Number(raw.lastBanterAt);
      out.lastBanterAt = Number.isFinite(n) ? clamp(n, 0, 1e15) : 0;
    }
    return out;
  }

  function stageBounds(W) {
    const width = Math.max(0, finite(W, 1280));
    const margin = CONFIG.stageMargin;
    const minX = width >= margin * 2 ? margin : width / 2;
    const maxX = width >= margin * 2 ? width - margin : width / 2;
    const compact = width < CONFIG.compactScreenW;
    return {
      W: width,
      margin,
      minX,
      maxX,
      width: Math.max(0, maxX - minX),
      compact,
      scale: compact ? CONFIG.compactScale : CONFIG.standardScale,
      minDist: compact ? CONFIG.minDistCompact : CONFIG.minDistStandard,
      travelScale: compact ? CONFIG.compactTravelScale : CONFIG.standardTravelScale,
      tooNarrow: width < CONFIG.minScreenW
    };
  }

  function solveSeparation(primaryX, secondaryX, bounds, opts) {
    const b = bounds && typeof bounds === 'object' ? bounds : stageBounds(1280);
    const o = opts || {};
    const allowContact = Boolean(o.allowContact);
    const primaryMoving = Boolean(o.primaryMoving);
    const minX = finite(b.minX, CONFIG.stageMargin);
    const maxX = Math.max(minX, finite(b.maxX, 1280 - CONFIG.stageMargin));
    const px = finite(primaryX, (minX + maxX) / 2);
    const sxIn = clamp(finite(secondaryX, px), minX, maxX);
    const baseMin = finite(b.minDist, b.compact ? CONFIG.minDistCompact : CONFIG.minDistStandard);
    const minDist = allowContact ? CONFIG.minDistContact : baseMin;
    const softOuter = allowContact ? minDist : Math.max(minDist, CONFIG.softRepelOuter);

    let sign = sxIn === px ? (px <= (minX + maxX) / 2 ? 1 : -1) : (sxIn > px ? 1 : -1);
    let sx = sxIn;
    const rawDist = Math.abs(sx - px);

    if (rawDist < minDist) {
      const candA = clamp(px + sign * minDist, minX, maxX);
      const candB = clamp(px - sign * minDist, minX, maxX);
      // 首选当前侧，若靠边被截断则翻到空间更充裕的一侧
      if (Math.abs(candB - px) > Math.abs(candA - px) + 0.5) {
        sx = candB;
        sign = -sign;
      } else {
        sx = candA;
      }
    }

    const dist = Math.abs(sx - px);
    let repelVx = 0;
    if (!allowContact && dist < softOuter) {
      const span = Math.max(1, softOuter - minDist);
      const t = clamp((softOuter - dist) / span, 0, 1);
      // 主宠静止时全力推副宠；主宠移动中仍柔和避让
      const factor = primaryMoving ? 0.65 : 1;
      const atWall = (sign < 0 && sx <= minX + 0.5) || (sign > 0 && sx >= maxX - 0.5);
      repelVx = atWall ? 0 : sign * t * CONFIG.softRepelStrength * factor;
    }

    return { secondaryX: sx, repelVx, dist, minDist };
  }

  function evalParabolicArc(x0, y0, x1, y1, h, u) {
    const t = clamp(finite(u, 0), 0, 1);
    const sx = finite(x0, 0);
    const sy = finite(y0, 0);
    const ex = finite(x1, sx);
    const ey = finite(y1, sy);
    const height = finite(h, 0);
    return {
      x: sx + (ex - sx) * t,
      y: sy + (ey - sy) * t - 4 * height * t * (1 - t)
    };
  }

  function computePngDeform(opts) {
    const o = opts || {};
    const rawPose = typeof o.pose === 'string' ? o.pose : 'idle';
    const pose = POSE_ALIASES[rawPose] || rawPose;
    const t = Math.max(0, finite(o.elapsedMs, 0)) / 1000;
    const d = o.dir < 0 ? -1 : 1;
    const m = o.reducedMotion ? 0.35 : 1;

    let scaleX = 1;
    let scaleY = 1;
    let rot = 0;
    let dy = 0;
    let sticker = null;

    if (pose === 'walk') {
      const s = Math.sin(t * 8);
      scaleX = 1 + 0.04 * s * m;
      scaleY = 1 - 0.04 * s * m;
      rot = 0.06 * s * m * d;
      dy = -Math.abs(s) * 4 * m;
    } else if (pose === 'run') {
      const s = Math.sin(t * 14);
      scaleX = 1.05 + 0.05 * s * m;
      scaleY = 0.95 - 0.05 * s * m;
      rot = (0.1 + 0.07 * s) * m * d;
      dy = -Math.abs(s) * 7 * m;
    } else if (pose === 'hop') {
      const s = Math.abs(Math.sin(t * 6));
      scaleX = 1 - 0.08 * s * m;
      scaleY = 1 + 0.1 * s * m;
      rot = 0.05 * Math.sin(t * 6) * m * d;
      dy = -s * 14 * m;
      if (rawPose === 'highfive') sticker = 'sparkle';
    } else if (pose === 'nuzzle') {
      const s = Math.sin(t * 5);
      scaleX = 1.06 + 0.03 * s * m;
      scaleY = 0.94 - 0.03 * s * m;
      rot = (0.08 + 0.04 * s) * m * d;
      sticker = 'heart';
    } else if (pose === 'nap') {
      const s = Math.sin(t * 1.4);
      scaleX = 1.12 + 0.02 * s * m;
      scaleY = 0.86 - 0.02 * s * m;
      dy = 4;
      sticker = 'zzz';
    } else if (pose === 'eat') {
      const s = Math.abs(Math.sin(t * 9));
      scaleX = 1 + 0.06 * s * m;
      scaleY = 1 - 0.06 * s * m;
      rot = 0.05 * s * m * d;
      dy = s * 2 * m;
    } else if (pose === 'shock') {
      const s = Math.sin(t * 28);
      scaleX = 0.88;
      scaleY = 1.14;
      rot = 0.09 * s * m;
      dy = -6 * m;
      sticker = '!';
    } else {
      // idle 及未识别别名回退呼吸微动
      const s = Math.sin(t * 2.4);
      scaleX = 1 + 0.02 * s * m;
      scaleY = 1 - 0.02 * s * m;
    }

    scaleX = clamp(scaleX, CONFIG.deformScaleMin, CONFIG.deformScaleMax);
    scaleY = clamp(scaleY, CONFIG.deformScaleMin, CONFIG.deformScaleMax);

    return {
      scaleX,
      scaleY,
      rot,
      dy,
      sticker,
      anchors: {
        head: [0.5, 0.18],
        neck: [0.5, 0.42],
        mouth: [d < 0 ? 0.32 : 0.68, 0.48]
      }
    };
  }

  function resolveDualBubbleOverlap(rectA, rectB, workArea) {
    const area = workArea || {};
    const wx = finite(area.x, 0);
    const wy = finite(area.y, 0);
    const ww = Math.max(0, finite(area.w !== undefined ? area.w : area.width, 1920));
    const wh = Math.max(0, finite(area.h !== undefined ? area.h : area.height, 1080));

    function normRect(r) {
      const o = r || {};
      const w = Math.max(0, finite(o.w !== undefined ? o.w : o.width, 0));
      const h = Math.max(0, finite(o.h !== undefined ? o.h : o.height, 0));
      return { x: finite(o.x, wx), y: finite(o.y, wy), w, h };
    }

    function clampPos(x, y, w, h) {
      return {
        x: clamp(x, wx, Math.max(wx, wx + ww - w)),
        y: clamp(y, wy, Math.max(wy, wy + wh - h))
      };
    }

    function overlaps(ax, ay, aw, ah, bx, by, bw, bh, pad) {
      return ax < bx + bw + pad && ax + aw + pad > bx &&
        ay < by + bh + pad && ay + ah + pad > by;
    }

    const rA = normRect(rectA);
    const rB = normRect(rectB);
    const pA0 = clampPos(rA.x, rA.y, rA.w, rA.h);
    const pB0 = clampPos(rB.x, rB.y, rB.w, rB.h);

    if (!overlaps(pA0.x, pA0.y, rA.w, rA.h, pB0.x, pB0.y, rB.w, rB.h, 0)) {
      return { a: pA0, b: pB0 };
    }

    function pickBest(gap) {
      const cands = [];
      function pushCand(ax, ay, bx, by) {
        const a = clampPos(ax, ay, rA.w, rA.h);
        const b = clampPos(bx, by, rB.w, rB.h);
        if (!overlaps(a.x, a.y, rA.w, rA.h, b.x, b.y, rB.w, rB.h, 0)) {
          const cost = Math.abs(a.x - pA0.x) + Math.abs(a.y - pA0.y) +
            Math.abs(b.x - pB0.x) + Math.abs(b.y - pB0.y);
          cands.push({ a, b, cost });
        }
      }

      // 优先纵向避让（上移一个气泡）
      pushCand(pA0.x, pA0.y, pB0.x, pA0.y - rB.h - gap);
      pushCand(pA0.x, pB0.y - rA.h - gap, pB0.x, pB0.y);
      pushCand(pA0.x, pA0.y, pB0.x, pA0.y + rA.h + gap);
      pushCand(pA0.x, pB0.y + rB.h + gap, pB0.x, pB0.y);

      // 横向推开
      if (pA0.x <= pB0.x) {
        pushCand(pA0.x, pA0.y, pA0.x + rA.w + gap, pB0.y);
        pushCand(pB0.x - rA.w - gap, pA0.y, pB0.x, pB0.y);
        const midX = (pA0.x + rA.w / 2 + pB0.x + rB.w / 2) / 2;
        const leftX = clamp(midX - (rA.w + rB.w + gap) / 2, wx, Math.max(wx, wx + ww - rA.w - rB.w - gap));
        pushCand(leftX, pA0.y, leftX + rA.w + gap, pB0.y);
      } else {
        pushCand(pB0.x + rB.w + gap, pA0.y, pB0.x, pB0.y);
        pushCand(pA0.x, pA0.y, pA0.x - rB.w - gap, pB0.y);
        const midX = (pA0.x + rA.w / 2 + pB0.x + rB.w / 2) / 2;
        const leftX = clamp(midX - (rA.w + rB.w + gap) / 2, wx, Math.max(wx, wx + ww - rA.w - rB.w - gap));
        pushCand(leftX + rB.w + gap, pA0.y, leftX, pB0.y);
      }

      // 兜底：纵列紧排
      const stackTopB = clamp(Math.min(pA0.y, pB0.y), wy, Math.max(wy, wy + wh - rA.h - rB.h - gap));
      pushCand(pA0.x, stackTopB + rB.h + gap, pB0.x, stackTopB);
      pushCand(pA0.x, stackTopB, pB0.x, stackTopB + rA.h + gap);

      if (cands.length === 0) return null;
      cands.sort(function (u, v) { return u.cost - v.cost; });
      return { a: cands[0].a, b: cands[0].b };
    }

    return pickBest(8) || pickBest(0) || { a: pA0, b: pB0 };
  }

  function createPerfTracker() {
    let tier = 0;
    let t1Frames = 0;
    let t2Frames = 0;
    let t1CpuSince = null;
    let t2CpuSince = null;
    let t3CpuSince = null;
    let lowSince = null;

    function reset() {
      tier = 0;
      t1Frames = 0;
      t2Frames = 0;
      t1CpuSince = null;
      t2CpuSince = null;
      t3CpuSince = null;
      lowSince = null;
    }

    function isLowForCurrentTier(f, c) {
      if (tier === 3) return c <= CONFIG.perfTier3Cpu;
      if (tier === 2) return f <= CONFIG.perfTier2FrameMs && c <= CONFIG.perfTier2Cpu;
      if (tier === 1) return f <= CONFIG.perfTier1FrameMs && c <= CONFIG.perfTier1Cpu;
      return true;
    }

    function sample(frameMs, cpuPct, nowMs) {
      const f = finite(frameMs, 0);
      const c = finite(cpuPct, 0);
      const now = finite(nowMs, 0);

      t1Frames = f > CONFIG.perfTier1FrameMs ? t1Frames + 1 : 0;
      t2Frames = f > CONFIG.perfTier2FrameMs ? t2Frames + 1 : 0;

      if (c > CONFIG.perfTier1Cpu) {
        if (t1CpuSince === null) t1CpuSince = now;
      } else {
        t1CpuSince = null;
      }
      if (c > CONFIG.perfTier2Cpu) {
        if (t2CpuSince === null) t2CpuSince = now;
      } else {
        t2CpuSince = null;
      }
      if (c > CONFIG.perfTier3Cpu) {
        if (t3CpuSince === null) t3CpuSince = now;
      } else {
        t3CpuSince = null;
      }

      let req = 0;
      if (t1Frames >= CONFIG.perfTier1Frames ||
          (t1CpuSince !== null && now - t1CpuSince >= CONFIG.perfTier1CpuMs)) {
        req = 1;
      }
      if (t2Frames >= CONFIG.perfTier2Frames ||
          (t2CpuSince !== null && now - t2CpuSince >= CONFIG.perfTier2CpuMs)) {
        req = 2;
      }
      if (t3CpuSince !== null && now - t3CpuSince >= CONFIG.perfTier3CpuMs) {
        req = 3;
      }

      if (req > tier) {
        tier = req;
        lowSince = null;
      } else if (tier > 0 && isLowForCurrentTier(f, c)) {
        if (lowSince === null) {
          lowSince = now;
        } else if (now - lowSince >= CONFIG.perfRecoverMs) {
          tier -= 1;
          lowSince = tier > 0 ? now : null;
        }
      } else {
        lowSince = null;
      }

      return tier;
    }

    return {
      sample,
      getTier: function () { return tier; },
      reset
    };
  }

  function validateScripts(scripts, lines) {
    const errors = [];
    if (!Array.isArray(scripts)) {
      return { ok: false, errors: ['scripts must be an array'] };
    }
    if (scripts.length !== CONFIG.expectedSkitCount) {
      errors.push('expected ' + CONFIG.expectedSkitCount + ' scripts, got ' + scripts.length);
    }
    const skitsLines = lines && typeof lines === 'object' && lines.skits && typeof lines.skits === 'object'
      ? lines.skits : null;
    if (!skitsLines) {
      errors.push('lines.skits missing');
    }

    const seenIds = {};
    const validModes = { autonomous: 1, event: 1, time_window: 1 };

    function checkWindow(win, label) {
      if (!win || typeof win !== 'object') {
        errors.push(label + ' invalid window');
        return;
      }
      if (!Number.isFinite(win.startMin) || win.startMin < 0 || win.startMin > 1440 ||
          !Number.isFinite(win.endMin) || win.endMin < 0 || win.endMin > 1440) {
        errors.push(label + ' startMin/endMin out of range 0..1440');
      }
    }

    for (let i = 0; i < scripts.length; i++) {
      const s = scripts[i];
      const tag = 'scripts[' + i + ']';
      if (!s || typeof s !== 'object') {
        errors.push(tag + ' must be an object');
        continue;
      }
      const id = typeof s.id === 'string' && s.id.length > 0 ? s.id : '';
      if (!id) {
        errors.push(tag + ' missing id');
      } else if (seenIds[id]) {
        errors.push(tag + ' duplicate id ' + id);
      } else {
        seenIds[id] = 1;
      }
      const label = id || tag;

      if (typeof s.title !== 'string' || !s.title.length) {
        errors.push(label + ' missing title');
      }
      if (!Number.isFinite(s.durationMs) || s.durationMs < CONFIG.skitMinDurationMs || s.durationMs > CONFIG.skitMaxDurationMs) {
        errors.push(label + ' durationMs must be within 8000..20000');
      }
      if (s.priority !== 2 && s.priority !== 2.5) {
        errors.push(label + ' priority must be 2 or 2.5');
      }
      if (!Number.isInteger(s.minBondLevel) || s.minBondLevel < 0 || s.minBondLevel > 3) {
        errors.push(label + ' minBondLevel must be integer 0..3');
      }

      const tr = s.trigger;
      if (!tr || typeof tr !== 'object') {
        errors.push(label + ' missing trigger');
      } else {
        if (!validModes[tr.mode]) {
          errors.push(label + ' invalid trigger.mode');
        }
        if (tr.mode === 'event' && (typeof tr.event !== 'string' || !tr.event.length)) {
          errors.push(label + ' event trigger missing event name');
        }
        if (!Number.isFinite(tr.weight) || tr.weight < 0) {
          errors.push(label + ' invalid trigger.weight');
        }
        if (!Number.isFinite(tr.cooldownMs) || tr.cooldownMs < 0) {
          errors.push(label + ' invalid trigger.cooldownMs');
        }
        if (tr.mode === 'time_window' && !tr.timeWindow) {
          errors.push(label + ' time_window mode requires trigger.timeWindow');
        }
        if (tr.timeWindow !== null && tr.timeWindow !== undefined) {
          checkWindow(tr.timeWindow, label + '.trigger.timeWindow');
        }
        if (tr.maxPerDay !== null && tr.maxPerDay !== undefined) {
          if (!Number.isInteger(tr.maxPerDay) || tr.maxPerDay < 1) {
            errors.push(label + ' invalid trigger.maxPerDay');
          }
        }
        if (tr.weightWindows !== null && tr.weightWindows !== undefined) {
          if (!Array.isArray(tr.weightWindows)) {
            errors.push(label + ' trigger.weightWindows must be array');
          } else {
            for (let w = 0; w < tr.weightWindows.length; w++) {
              const ww = tr.weightWindows[w];
              checkWindow(ww, label + '.weightWindows[' + w + ']');
              if (!ww || !Number.isFinite(ww.mult) || ww.mult < 0) {
                errors.push(label + '.weightWindows[' + w + '] invalid mult');
              }
            }
          }
        }
        // R23 holiday gate: trigger.holidays lists festival ids (season-env
        // HOLIDAYS keys); autonomous play only fires on those days.
        if (tr.holidays !== null && tr.holidays !== undefined) {
          if (!Array.isArray(tr.holidays) || tr.holidays.length === 0 ||
              tr.holidays.length > 4 ||
              tr.holidays.some((h) => typeof h !== 'string' || !/^[a-z_]{3,32}$/.test(h))) {
            errors.push(label + ' trigger.holidays must be 1-4 festival ids');
          }
        }
      }

      if (!Array.isArray(s.beats) || s.beats.length === 0) {
        errors.push(label + ' beats must be a non-empty array');
      } else {
        let prevAt = -1;
        for (let j = 0; j < s.beats.length; j++) {
          const b = s.beats[j];
          const bTag = label + '.beats[' + j + ']';
          if (!b || typeof b !== 'object') {
            errors.push(bTag + ' must be object');
            continue;
          }
          if (!Number.isFinite(b.atMs) || b.atMs < 0 ||
              (Number.isFinite(s.durationMs) && b.atMs >= s.durationMs)) {
            errors.push(bTag + ' atMs out of range');
          } else if (b.atMs <= prevAt) {
            errors.push(bTag + ' atMs must be strictly increasing');
          } else {
            prevAt = b.atMs;
          }
          if (typeof b.allowContact !== 'boolean') {
            errors.push(bTag + ' allowContact must be boolean');
          }

          const actors = ['A', 'B'];
          for (let aIdx = 0; aIdx < actors.length; aIdx++) {
            const act = b[actors[aIdx]];
            if (act === null || act === undefined) continue;
            if (typeof act !== 'object') {
              errors.push(bTag + '.' + actors[aIdx] + ' must be object');
              continue;
            }
            if (act.say !== null && act.say !== undefined) {
              if (typeof act.say !== 'string' || !act.say.length) {
                errors.push(bTag + '.' + actors[aIdx] + '.say must be non-empty string');
              } else {
                const pool = skitsLines && id && skitsLines[id] ? skitsLines[id][act.say] : null;
                if (!pool || typeof pool !== 'object') {
                  errors.push(bTag + ' missing lineKey ' + act.say);
                } else {
                  const tList = Array.isArray(pool.tuanzi) ? pool.tuanzi.filter(function (x) { return typeof x === 'string' && x.length > 0; }) : [];
                  const jList = Array.isArray(pool.juzi) ? pool.juzi.filter(function (x) { return typeof x === 'string' && x.length > 0; }) : [];
                  if (tList.length < CONFIG.minLinesPerVoice) {
                    errors.push(bTag + ' lineKey ' + act.say + ' tuanzi lines < ' + CONFIG.minLinesPerVoice);
                  }
                  if (jList.length < CONFIG.minLinesPerVoice) {
                    errors.push(bTag + ' lineKey ' + act.say + ' juzi lines < ' + CONFIG.minLinesPerVoice);
                  }
                }
              }
            }
          }
        }
      }

      if (s.cleanupProps !== undefined && !Array.isArray(s.cleanupProps)) {
        errors.push(label + ' cleanupProps must be array');
      }
    }

    return { ok: errors.length === 0, errors };
  }

  function createDuoDirector(options) {
    const opts = options || {};
    const scripts = Array.isArray(opts.scripts) ? opts.scripts.slice() : [];
    let lines = opts.lines && typeof opts.lines === 'object' ? opts.lines : {};
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    const state = sanitizeDuoState(opts.persisted);

    const scriptById = Object.create(null);
    for (let i = 0; i < scripts.length; i++) {
      const s = scripts[i];
      if (s && typeof s.id === 'string' && s.id.length > 0) {
        scriptById[s.id] = s;
      }
    }

    let dirty = false;
    function markDirty() { dirty = true; }

    // Persisted visit already expired -> off (no flash-appear + farewell).
    if (state.active && state.mode === 'visit' && state.expiresAt !== null &&
        state.expiresAt <= Date.now()) {
      state.active = false;
      state.expiresAt = null;
    }
    // 运行时态（不直接持久化）: resident active restores via host boot
    // summon (entering run-in), never teleport-appears mid-screen.
    let phase = 'off';
    let secX = 200;
    let secY = 600;
    let secVx = 0;
    let secDir = 1;
    let secPose = 'idle';
    let secState = 'off';
    let poseElapsedMs = 0;
    let lastPose = 'idle';
    let isFollowing = false;
    let currentFollowSide = -1;
    let sideFlipCooldownUntil = 0;
    let idleVariantIdx = 0;
    let idleVariantNextAt = 0;
    let isHeld = false;
    let holdKeepUntil = 0;
    let pokeCooldownUntil = 0;
    let pokePoseUntil = 0;
    let leaveReason = 'manual';
    let leaveTargetX = null;
    let visitExpiringSent = false;
    let primaryNapMs = 0;
    let prevPrimaryX = null;
    let lastAutoRollAt = null;
    let lastBanterIdx = -1;
    let pendingBanterReply = null;
    let lastNowMs = 0;
    let lastW = 1280;
    let lastGroundY = 600;
    let lastQuiet = false;
    let lastSecondaryVoice = 'neutral';
    let usageSeq = 0;

    const manualCooldowns = Object.create(null);
    const dailyCounts = Object.create(null);
    const pendingEvents = [];
    const queuedBubbles = [];
    let activeSkit = null;

    function isNightSkit(script) {
      if (!script) return false;
      if (script.trigger && script.trigger.mode === 'time_window') return true;
      return /sunset|night|midnight/i.test(script.id || '');
    }

    function extractPoolList(poolObj, voice) {
      if (!poolObj || typeof poolObj !== 'object') return null;
      const v = normalizeVoice(voice);
      function asList(val) {
        if (typeof val === 'string' && val.length > 0) return [val];
        if (Array.isArray(val)) {
          const filtered = [];
          for (let i = 0; i < val.length; i++) {
            if (typeof val[i] === 'string' && val[i].length > 0) filtered.push(val[i]);
          }
          return filtered.length > 0 ? filtered : null;
        }
        return null;
      }
      return asList(poolObj[v]) || (v !== 'neutral' ? asList(poolObj.neutral) : null);
    }

    function pickLine(poolObj, voice, scope, nowMs) {
      const list = extractPoolList(poolObj, voice);
      if (!list || list.length === 0) return null;

      let chosenIdx = 0;
      if (list.length > 1) {
        // 找出最近使用过的一条，保证同 lineKey 连续两次不重复
        let latestIdx = -1;
        let latestTs = 0;
        for (let i = 0; i < list.length; i++) {
          const ts = state.lineUsage[scope + ':' + i] || 0;
          if (ts > latestTs) {
            latestTs = ts;
            latestIdx = i;
          }
        }
        // 在其余候选中挑最久未用（LRU），平手用 rng 抽选
        let minTs = Infinity;
        let tied = [];
        for (let i = 0; i < list.length; i++) {
          if (i === latestIdx) continue;
          const ts = state.lineUsage[scope + ':' + i] || 0;
          if (ts < minTs) {
            minTs = ts;
            tied = [i];
          } else if (ts === minTs) {
            tied.push(i);
          }
        }
        chosenIdx = tied[Math.min(tied.length - 1, Math.floor(rng() * tied.length))];
      }

      let maxTs = 0;
      for (let i = 0; i < list.length; i++) {
        const ts = state.lineUsage[scope + ':' + i] || 0;
        if (ts > maxTs) maxTs = ts;
      }
      usageSeq += 1;
      state.lineUsage[scope + ':' + chosenIdx] = Math.max(finite(nowMs, 0), maxTs + 1, usageSeq);
      // 防止 lineUsage 无限膨胀
      const usageKeys = Object.keys(state.lineUsage);
      if (usageKeys.length > 512) {
        usageKeys.sort(function (a, b) { return (state.lineUsage[a] || 0) - (state.lineUsage[b] || 0); });
        for (let i = 0; i < usageKeys.length - 512; i++) {
          delete state.lineUsage[usageKeys[i]];
        }
      }
      markDirty();
      return list[chosenIdx];
    }

    function computeFollowTargetX(primaryX, primaryDir, W, nowMs, bounds) {
      let desiredSide = primaryDir < 0 ? 1 : -1;
      // 身后距边 < 128px 镜像到身前
      const behindEdgeDist = desiredSide < 0 ? primaryX : (W - primaryX);
      if (behindEdgeDist < CONFIG.sideFlipEdgeDist) {
        desiredSide = -desiredSide;
      }
      if (desiredSide !== currentFollowSide && nowMs >= sideFlipCooldownUntil) {
        currentFollowSide = desiredSide;
        sideFlipCooldownUntil = nowMs + CONFIG.sideFlipCooldownMs;
      }
      return clamp(primaryX + currentFollowSide * CONFIG.followOffset, bounds.minX, bounds.maxX);
    }

    function cloneState() {
      return {
        version: 1,
        secondaryId: state.secondaryId,
        mode: state.mode,
        askedMode: state.askedMode,
        active: state.active,
        expiresAt: state.expiresAt,
        lastSunsetDate: state.lastSunsetDate,
        cooldowns: Object.assign({}, state.cooldowns),
        recent: state.recent.slice(),
        lineUsage: Object.assign({}, state.lineUsage),
        completedCounts: Object.assign({}, state.completedCounts),
        lastSkitEndAt: state.lastSkitEndAt,
        lastBanterAt: state.lastBanterAt
      };
    }

    function getState() {
      return cloneState();
    }

    function exportPersisted() {
      return sanitizeDuoState(state);
    }

    function setSecondaryId(id) {
      state.secondaryId = (typeof id === 'string' && id.length > 0) ? id.slice(0, 64) : null;
      markDirty();
    }

    function setMode(mode, nowMs) {
      if (mode !== 'resident' && mode !== 'visit') return { ok: false, reason: 'invalid_mode' };
      state.mode = mode;
      state.askedMode = true;
      visitExpiringSent = false;
      const now = finite(nowMs, lastNowMs > 0 ? lastNowMs : Date.now());
      if (state.active) {
        state.expiresAt = mode === 'resident' ? null : now + CONFIG.visitDurationMs;
      }
      markDirty();
      return { ok: true };
    }

    function summon(nowMs, env) {
      const e = env || {};
      const now = finite(nowMs, lastNowMs);
      const W = finite(e.W, lastW);
      lastNowMs = now;
      lastW = W;
      if (W < CONFIG.minScreenW) {
        return { ok: false, reason: 'screen_too_narrow' };
      }
      if (!state.askedMode) {
        return { ok: false, reason: 'needs_ask' };
      }
      if (state.active && phase !== 'leaving' && phase !== 'off') {
        return { ok: true };
      }

      const groundY = finite(e.groundY, lastGroundY);
      lastGroundY = groundY;
      const primaryX = finite(e.primaryX, W / 2);
      const primaryDir = e.primaryDir < 0 ? -1 : 1;
      lastQuiet = Boolean(e.quiet);
      if (e.secondaryVoice) lastSecondaryVoice = normalizeVoice(e.secondaryVoice);

      const wasLeaving = phase === 'leaving';
      state.active = true;
      state.expiresAt = state.mode === 'visit' ? now + CONFIG.visitDurationMs : null;
      visitExpiringSent = false;
      phase = 'entering';
      if (!wasLeaving) secX = primaryX <= W / 2 ? 0 : W;
      secY = groundY;
      secVx = 0;
      secDir = primaryX >= secX ? 1 : -1;
      secPose = 'run';
      secState = 'walk';
      currentFollowSide = primaryDir < 0 ? 1 : -1;
      sideFlipCooldownUntil = 0;
      isFollowing = false;
      isHeld = false;
      holdKeepUntil = 0;
      pokePoseUntil = 0;
      visitExpiringSent = false;
      leaveTargetX = null;
      primaryNapMs = 0;
      lastAutoRollAt = now;
      idleVariantNextAt = now + CONFIG.idleVariantMinMs +
        rng() * (CONFIG.idleVariantMaxMs - CONFIG.idleVariantMinMs);

      if (!e.quiet && lines.summon) {
        const text = pickLine(lines.summon, lastSecondaryVoice, 'summon', now);
        if (text) {
          queuedBubbles.push({
            speaker: 'secondary',
            text,
            durationMs: CONFIG.pokeBubbleMs,
            theme: lastSecondaryVoice
          });
        }
      }

      pendingEvents.push({ type: 'summoned', mode: state.mode });
      markDirty();
      return { ok: true };
    }

    function interrupt(priority, nowMs) {
      if (!activeSkit) {
        return { ok: false, progress: 0 };
      }
      const p = finite(priority, 0);
      const now = finite(nowMs, lastNowMs);
      const s = activeSkit.script;
      const progress = clamp(activeSkit.elapsedMs / Math.max(1, s.durationMs), 0, 1);

      if (p === 1.5) {
        if (activeSkit.allowContact) {
          return { ok: false, reason: 'contact', progress };
        }
        if (s.priority < 2.5) {
          return { ok: false, reason: 'priority', progress };
        }
      } else if (p === 2) {
        if (s.priority <= 2) {
          return { ok: false, reason: 'priority', progress };
        }
      }

      const skitId = activeSkit.id;
      const wasManual = activeSkit.manual;
      activeSkit.props = {};
      activeSkit = null;
      queuedBubbles.length = 0;
      pendingBanterReply = null;
      if (state.active && phase === 'skit') {
        phase = 'idle';
      }

      // P0 不记冷却；P1 冷却减半；P1.5/P2 减半避免立刻重抽
      if (p > 0) {
        if (wasManual) {
          manualCooldowns[skitId] = now + Math.round(CONFIG.manualSkitCooldownMs / 2);
        } else {
          const baseCd = finite(s.trigger && s.trigger.cooldownMs, 0);
          state.cooldowns[skitId] = now + Math.round(baseCd / 2);
        }
        if (p < 2) {
          state.lastSkitEndAt = now;
        }
        markDirty();
      }

      pendingEvents.push({
        type: 'skit_end',
        id: skitId,
        progress,
        completed: false,
        interruptPriority: p
      });
      return { ok: true, progress };
    }

    function dismiss(nowMs, reason) {
      const now = finite(nowMs, lastNowMs);
      lastNowMs = now;
      if (!state.active || phase === 'off') {
        return { ok: false, reason: 'not_active' };
      }
      if (phase === 'leaving') return { ok: true, reason: 'already_leaving' };
      if (activeSkit) {
        interrupt(0, now);
      }
      isHeld = false;
      holdKeepUntil = 0;
      pendingBanterReply = null;
      phase = 'leaving';
      leaveReason = typeof reason === 'string' && reason.length > 0 ? reason : 'manual';
      leaveTargetX = null;

      if (!lastQuiet && lines.dismiss) {
        const text = pickLine(lines.dismiss, lastSecondaryVoice, 'dismiss', now);
        if (text) {
          queuedBubbles.push({
            speaker: 'secondary',
            text,
            durationMs: CONFIG.pokeBubbleMs,
            theme: lastSecondaryVoice
          });
        }
      }
      return { ok: true };
    }

    function checkMaxPerDay(script, dateKey) {
      const limit = script.trigger && script.trigger.maxPerDay;
      if (limit === null || limit === undefined || !dateKey) return true;
      if (limit === 1 && state.lastSunsetDate === dateKey) return false;
      const used = dailyCounts[dateKey + ':' + script.id] || 0;
      return used < limit;
    }

    function playSkit(id, nowMs, env, playOpts) {
      const s = scriptById[id];
      if (!s) return { ok: false, reason: 'not_found' };
      const e = env || {};
      const o = playOpts || {};
      const manual = Boolean(o.manual);
      const fromEvent = Boolean(o._fromEvent);
      const now = finite(nowMs, lastNowMs);
      lastNowMs = now;

      if (!state.active || phase === 'off' || phase === 'leaving') {
        return { ok: false, reason: 'not_active' };
      }
      if (isHeld) {
        return { ok: false, reason: 'held' };
      }
      if (e.quiet) {
        return { ok: false, reason: 'quiet' };
      }
      if (e.focus && !(fromEvent && id === 'skit_focus_highfive')) {
        return { ok: false, reason: 'focus' };
      }
      if (e.primaryBusy) {
        return { ok: false, reason: 'primary_busy' };
      }

      const bondLevel = finite(e.bondLevel, 0);
      if (bondLevel < s.minBondLevel) {
        return { ok: false, reason: 'locked' };
      }

      if (manual) {
        if (now < (manualCooldowns[id] || 0)) {
          return { ok: false, reason: 'cooldown' };
        }
      } else {
        if (now < (state.cooldowns[id] || 0)) {
          return { ok: false, reason: 'cooldown' };
        }
      }

      if (s.trigger && s.trigger.timeWindow) {
        if (!inTimeWindow(s.trigger.timeWindow, e.hour, e.minute)) {
          return { ok: false, reason: 'time_window' };
        }
      }
      // R23: holiday skits only auto-fire on their festival day; a manual
      // catalog preview bypasses the gate (same rule as mischief preview).
      if (!manual && s.trigger && Array.isArray(s.trigger.holidays) &&
          s.trigger.holidays.indexOf(e.holiday) === -1) {
        return { ok: false, reason: 'holiday' };
      }

      const dateKey = typeof e.dateKey === 'string' ? e.dateKey : '';
      if (!checkMaxPerDay(s, dateKey)) {
        return { ok: false, reason: 'max_per_day' };
      }

      if (activeSkit) {
        // 低数值为高优先级：事件 P2 可打断自主 P2.5，同级或更低拒绝
        if (s.priority < activeSkit.script.priority) {
          const res = interrupt(2, now);
          if (!res.ok) return { ok: false, reason: 'busy' };
        } else {
          return { ok: false, reason: 'busy' };
        }
      }

      const W = finite(e.W, lastW);
      const groundY = finite(e.groundY, lastGroundY);
      lastW = W;
      lastGroundY = groundY;
      const bounds = stageBounds(W);
      const originX = clamp(finite(e.primaryX, W / 2), bounds.minX, bounds.maxX);
      const dirSign = originX < W / 2 ? 1 : -1;
      const pDir = e.primaryDir < 0 ? -1 : 1;

      pendingBanterReply = null;
      isFollowing = false;
      secVx = 0;

      activeSkit = {
        script: s,
        id: s.id,
        manual,
        fromEvent,
        startMs: now,
        elapsedMs: 0,
        originX,
        dirSign,
        compactScale: bounds.scale,
        travelScale: bounds.travelScale,
        nextBeatIdx: 0,
        allowContact: false,
        isNightTheme: isNightSkit(s),
        a: {
          x: originX, y: groundY, startX: originX, targetX: originX,
          moveElapsedMs: 0, durMs: 0, hopH: 0,
          pose: 'idle', dir: pDir, state: 'idle'
        },
        b: {
          x: clamp(secX, bounds.minX, bounds.maxX), y: groundY,
          startX: clamp(secX, bounds.minX, bounds.maxX),
          targetX: clamp(secX, bounds.minX, bounds.maxX),
          moveElapsedMs: 0, durMs: 0, hopH: 0,
          pose: 'idle', dir: secDir, state: 'idle'
        },
        props: {}
      };
      // Daily cap counts from skit START (sunset ritual: interrupted
      // still counts, no same-day replay farming).
      if (s.trigger && s.trigger.maxPerDay != null && dateKey) {
        dailyCounts[dateKey + ':' + s.id] = (dailyCounts[dateKey + ':' + s.id] || 0) + 1;
        if (s.trigger.maxPerDay === 1) state.lastSunsetDate = dateKey;
        markDirty();
      }
      phase = 'skit';
      pendingEvents.push({ type: 'skit_start', id: s.id });
      return { ok: true, id: s.id };
    }

    function notifyEvent(name, nowMs, env) {
      const e = env || {};
      if (!state.active || phase === 'off' || phase === 'leaving') {
        return { ok: false, reason: 'not_active' };
      }
      if (e.quiet) {
        return { ok: false, reason: 'quiet' };
      }
      const skitId = EVENT_SKITS[name];
      if (!skitId) {
        return { ok: false, reason: 'unknown_event' };
      }
      if (name === 'spatial:tumbleweed') {
        if (rng() >= CONFIG.tumbleweedTakeoverChance) {
          return { ok: false, reason: 'not_taken' };
        }
      }
      return playSkit(skitId, nowMs, e, { manual: false, _fromEvent: true });
    }

    function pokeSecondary(nowMs, env) {
      const e = env || {};
      const now = finite(nowMs, lastNowMs);
      lastNowMs = now;
      if (!state.active || phase === 'off' || phase === 'leaving') {
        return { ok: false, reason: 'not_active' };
      }
      if (now < pokeCooldownUntil) {
        return { ok: false, reason: 'cooldown' };
      }
      if (activeSkit) {
        interrupt(1, now);
      }
      pokeCooldownUntil = now + CONFIG.pokeCooldownMs;
      pokePoseUntil = now + CONFIG.pokePoseMs;

      const voice = e.secondaryVoice ? normalizeVoice(e.secondaryVoice) : lastSecondaryVoice;
      lastSecondaryVoice = voice;
      if (!e.quiet && lines.poke) {
        const text = pickLine(lines.poke, voice, 'poke', now);
        if (text) {
          queuedBubbles.push({
            speaker: 'secondary',
            text,
            durationMs: CONFIG.pokeBubbleMs,
            theme: voice
          });
        }
      }
      pendingEvents.push({ type: 'poked' });
      return { ok: true };
    }

    function holdSecondary(x, y, nowMs) {
      const now = finite(nowMs, lastNowMs);
      lastNowMs = now;
      if (!state.active || phase === 'off' || phase === 'leaving') {
        return { ok: false, reason: 'not_active' };
      }
      if (activeSkit) {
        interrupt(1, now);
      }
      isHeld = true;
      isFollowing = false;
      holdKeepUntil = 0;
      secX = finite(x, secX);
      secY = finite(y, secY);
      secVx = 0;
      phase = 'held';
      return { ok: true };
    }

    function releaseHold(nowMs) {
      const now = finite(nowMs, lastNowMs);
      lastNowMs = now;
      if (!isHeld) return { ok: false };
      isHeld = false;
      holdKeepUntil = now + CONFIG.holdKeepMs;
      if (state.active && phase === 'held') {
        phase = 'idle';
      }
      return { ok: true };
    }

    function getCatalog(bondLevel, nowMs) {
      const bond = finite(bondLevel, 0);
      const now = finite(nowMs, lastNowMs);
      const list = [];
      for (let i = 0; i < scripts.length; i++) {
        const s = scripts[i];
        const cdUntil = manualCooldowns[s.id] || 0;
        list.push({
          id: s.id,
          title: s.title,
          minBondLevel: s.minBondLevel,
          unlocked: bond >= s.minBondLevel,
          cooldownLeftMs: Math.max(0, cdUntil - now),
          completed: state.completedCounts[s.id] || 0,
          holidays: (s.trigger && Array.isArray(s.trigger.holidays)) ? s.trigger.holidays.slice() : null
        });
      }
      return list;
    }

    function tryAutonomousRoll(now, env, bondLevel, hour, minute, dateKey, primaryVoice, secondaryVoice, bubbles, events) {
      // 先判定自主戏码
      const globalReady = state.lastSkitEndAt === 0 || (now - state.lastSkitEndAt >= CONFIG.globalSkitCooldownMs);
      if (globalReady && rng() < CONFIG.autoSkitChance) {
        const cands = [];
        let totalWeight = 0;
        for (let i = 0; i < scripts.length; i++) {
          const s = scripts[i];
          const tr = s.trigger;
          if (!tr || (tr.mode !== 'autonomous' && tr.mode !== 'time_window')) continue;
          if (bondLevel < s.minBondLevel) continue;
          if (now < (state.cooldowns[s.id] || 0)) continue;
          if (state.recent.indexOf(s.id) !== -1) continue;
          if (tr.timeWindow && !inTimeWindow(tr.timeWindow, hour, minute)) continue;
          if (Array.isArray(tr.holidays) && tr.holidays.indexOf(env.holiday) === -1) continue;
          if (!checkMaxPerDay(s, dateKey)) continue;

          let w = finite(tr.weight, 1);
          if (Array.isArray(tr.weightWindows)) {
            for (let j = 0; j < tr.weightWindows.length; j++) {
              const ww = tr.weightWindows[j];
              if (inTimeWindow(ww, hour, minute)) {
                w *= finite(ww.mult, 1);
              }
            }
          }
          if (w > 0) {
            totalWeight += w;
            cands.push({ script: s, weight: w });
          }
        }
        if (cands.length > 0 && totalWeight > 0) {
          let pick = rng() * totalWeight;
          let chosen = cands[cands.length - 1].script;
          for (let i = 0; i < cands.length; i++) {
            pick -= cands[i].weight;
            if (pick < 0) {
              chosen = cands[i].script;
              break;
            }
          }
          const res = playSkit(chosen.id, now, env, { manual: false });
          if (res.ok) {
            while (pendingEvents.length) events.push(pendingEvents.shift());
            return;
          }
        }
      }

      // 未起戏时检查羁绊 Lv.3 双人插话
      const banterReady = state.lastBanterAt === 0 || (now - state.lastBanterAt >= CONFIG.banterCooldownMs);
      if (!activeSkit && bondLevel >= CONFIG.banterMinBondLevel &&
          banterReady &&
          Array.isArray(lines.banter) && lines.banter.length > 0 &&
          rng() < CONFIG.banterChance) {
        const poolLen = lines.banter.length;
        let idx = Math.min(poolLen - 1, Math.floor(rng() * poolLen));
        if (poolLen > 1 && idx === lastBanterIdx) {
          idx = (idx + 1) % poolLen;
        }
        lastBanterIdx = idx;
        const pair = lines.banter[idx];
        const textA = pair && pair.a ? pickLine(pair.a, primaryVoice, 'banter:' + idx + ':a', now) : null;
        const textB = pair && pair.b ? pickLine(pair.b, secondaryVoice, 'banter:' + idx + ':b', now) : null;
        if (textA) {
          bubbles.push({
            speaker: 'primary',
            text: textA,
            durationMs: CONFIG.banterBubbleMs,
            theme: primaryVoice
          });
        }
        if (textB) {
          pendingBanterReply = {
            atMs: now + CONFIG.banterReplyDelayMs,
            bubble: {
              speaker: 'secondary',
              text: textB,
              durationMs: CONFIG.banterBubbleMs,
              theme: secondaryVoice
            }
          };
        }
        if (textA || textB) {
          state.lastBanterAt = now;
          markDirty();
          events.push({ type: 'banter', index: idx });
        }
      }
    }

    function stepSkit(dtMs, now, groundY, bounds, quiet, reducedMotion, primaryVoice, secondaryVoice, dateKey, bubbles, propsOut, fxOut, events) {
      const sk = activeSkit;
      const script = sk.script;
      sk.elapsedMs += dtMs;

      function prepAction(actor, act) {
        actor.startX = actor.x;
        actor.targetX = clamp(
          sk.originX + finite(act.dx, 0) * sk.dirSign * sk.travelScale,
          bounds.minX,
          bounds.maxX
        );
        actor.moveElapsedMs = 0;
        actor.durMs = Math.max(0, finite(act.durMs, 0));
        actor.hopH = finite(act.hopH, 0) * (reducedMotion ? 0.5 : 1);
        if (typeof act.pose === 'string' && act.pose.length > 0) {
          actor.pose = act.pose;
        }
      }

      function applyFaceAndSay(actor, other, act, speakerKey, voice) {
        if (act.face === 'dir') {
          actor.dir = sk.dirSign;
        } else if (act.face === '-dir') {
          actor.dir = -sk.dirSign;
        } else if (act.face === 'A' || act.face === 'B') {
          const refX = act.face === 'A' ? sk.a.targetX : sk.b.targetX;
          if (refX !== actor.targetX) {
            actor.dir = refX > actor.targetX ? 1 : -1;
          } else if (other.x !== actor.x) {
            actor.dir = other.x > actor.x ? 1 : -1;
          }
        } else if (actor.targetX !== actor.startX) {
          actor.dir = actor.targetX > actor.startX ? 1 : -1;
        }

        if (act.say && !quiet) {
          const skitPool = lines.skits && lines.skits[sk.id];
          const keyPool = skitPool && skitPool[act.say];
          const text = pickLine(keyPool, voice, sk.id + ':' + act.say, now);
          if (text) {
            bubbles.push({
              speaker: speakerKey,
              text,
              durationMs: finite(act.sayMs, 2500),
              theme: sk.isNightTheme ? 'night' : voice
            });
          }
        }
      }

      const beats = script.beats || [];
      while (sk.nextBeatIdx < beats.length && beats[sk.nextBeatIdx].atMs <= sk.elapsedMs) {
        const beat = beats[sk.nextBeatIdx];
        sk.nextBeatIdx += 1;
        sk.allowContact = Boolean(beat.allowContact);

        // 先算双方目标位再定朝向，确保 face:'A'/'B' 指向本拍落点
        if (beat.A) prepAction(sk.a, beat.A);
        if (beat.B) prepAction(sk.b, beat.B);
        if (beat.A) applyFaceAndSay(sk.a, sk.b, beat.A, 'primary', primaryVoice);
        if (beat.B) applyFaceAndSay(sk.b, sk.a, beat.B, 'secondary', secondaryVoice);

        if (beat.prop && typeof beat.prop.id === 'string') {
          if (beat.prop.visible === false) {
            delete sk.props[beat.prop.id];
          } else {
            // One stage prop at a time: switching id retires the old prop
            // (biscuit -> biscuit_half must not leave the whole biscuit).
            for (const oldId of Object.keys(sk.props)) {
              if (oldId !== beat.prop.id) delete sk.props[oldId];
            }
            sk.props[beat.prop.id] = {
              id: beat.prop.id,
              dx: finite(beat.prop.dx, 0),
              dy: finite(beat.prop.dy, 0),
              attach: beat.prop.attach || null,
              visible: true
            };
          }
        }

        if (beat.fx && !reducedMotion) {
          let fxX = (sk.a.x + sk.b.x) / 2;
          let fxY = groundY - 50;
          if (beat.fx.at === 'A') {
            fxX = sk.a.x;
            fxY = groundY - 40;
          } else if (beat.fx.at === 'B') {
            fxX = sk.b.x;
            fxY = groundY - 40;
          }
          const cnt = Math.max(0, Math.floor(finite(beat.fx.count, 1)));
          if (cnt > 0) {
            fxOut.push({ type: beat.fx.type, x: fxX, y: fxY, count: cnt });
          }
        }
      }

      function stepActor(actor) {
        if (actor.durMs > 0 && actor.moveElapsedMs < actor.durMs) {
          actor.moveElapsedMs = Math.min(actor.durMs, actor.moveElapsedMs + dtMs);
          const su = smoothstep(actor.moveElapsedMs / actor.durMs);
          const pos = evalParabolicArc(actor.startX, groundY, actor.targetX, groundY, actor.hopH, su);
          actor.x = clamp(pos.x, bounds.minX, bounds.maxX);
          actor.y = pos.y;
          actor.state = actor.hopH > 0 ? 'hop' : 'walk';
        } else {
          actor.x = clamp(actor.targetX, bounds.minX, bounds.maxX);
          actor.y = groundY;
          actor.state = actor.pose === 'nap' ? 'nap' : 'idle';
        }
      }

      stepActor(sk.a);
      stepActor(sk.b);

      const sep = solveSeparation(sk.a.x, sk.b.x, bounds, {
        allowContact: sk.allowContact,
        primaryMoving: sk.a.state !== 'idle'
      });
      sk.b.x = sep.secondaryX;
      secX = sk.b.x;
      secY = sk.b.y;
      secDir = sk.b.dir;
      secPose = sk.b.pose;
      secState = sk.b.state;

      const propKeys = Object.keys(sk.props);
      for (let i = 0; i < propKeys.length; i++) {
        const p = sk.props[propKeys[i]];
        if (!p || !p.visible) continue;
        let px;
        let py;
        if (p.attach === 'A') {
          px = sk.a.x + p.dx * sk.dirSign;
          py = groundY - CONFIG.propHeadOffsetY + p.dy;
        } else if (p.attach === 'B') {
          px = secX + p.dx * sk.dirSign;
          py = groundY - CONFIG.propHeadOffsetY + p.dy;
        } else {
          px = clamp(sk.originX + p.dx * sk.dirSign * sk.travelScale, bounds.minX, bounds.maxX);
          py = groundY + p.dy;
        }
        propsOut.push({ id: p.id, x: px, y: py, rot: 0, alpha: 1, attach: p.attach });
      }

      const patch = { x: sk.a.x, y: sk.a.y, dir: sk.a.dir, pose: sk.a.pose, state: sk.a.state };
      const allowContact = sk.allowContact;

      if (sk.elapsedMs >= script.durationMs) {
        propsOut.length = 0;
        sk.props = {};
        state.recent.push(sk.id);
        if (state.recent.length > CONFIG.recentLimit) {
          state.recent.shift();
        }
        if (sk.manual) {
          manualCooldowns[sk.id] = now + CONFIG.manualSkitCooldownMs;
        } else {
          state.cooldowns[sk.id] = now + finite(script.trigger && script.trigger.cooldownMs, 0);
        }
        state.completedCounts[sk.id] = (state.completedCounts[sk.id] || 0) + 1;
        state.lastSkitEndAt = now;
        // maxPerDay already counted at skit start.
        markDirty();
        events.push({ type: 'skit_end', id: sk.id, progress: 1, completed: true });
        activeSkit = null;
        phase = 'idle';
      }

      return { primaryPatch: patch, allowContact };
    }

    function makeOffFrame(events) {
      return {
        active: false,
        phase: 'off',
        secondary: {
          visible: false, x: secX, y: secY, dir: secDir,
          pose: 'idle', state: 'off', squashX: 1, squashY: 1, rot: 0, zIndex: 0
        },
        primaryPatch: null,
        bubbles: [],
        props: [],
        fx: [],
        events,
        skit: null,
        allowContact: false,
        needsFullFrame: false,
        frameIntervalMs: CONFIG.frameIntervalSlowMs
      };
    }

    function tick(dtMs, env) {
      const dt = Math.max(0, finite(dtMs, 0));
      const dtSec = dt / 1000;
      const e = env || {};
      const now = finite(e.nowMs, lastNowMs + dt);
      lastNowMs = now;

      const W = finite(e.W, lastW);
      const groundY = finite(e.groundY, lastGroundY);
      lastW = W;
      lastGroundY = groundY;
      const bounds = stageBounds(W);

      const quiet = Boolean(e.quiet);
      lastQuiet = quiet;
      const focus = Boolean(e.focus);
      const reducedMotion = Boolean(e.reducedMotion);
      const speedMult = reducedMotion ? 0.5 : 1;
      const primaryX = finite(e.primaryX, W / 2);
      const primaryDir = e.primaryDir < 0 ? -1 : 1;
      const primaryState = typeof e.primaryState === 'string' ? e.primaryState : 'idle';
      const primarySpatial = typeof e.primarySpatial === 'string' ? e.primarySpatial : '';
      const primaryVoice = normalizeVoice(e.primaryVoice);
      const secondaryVoice = e.secondaryVoice ? normalizeVoice(e.secondaryVoice) : lastSecondaryVoice;
      lastSecondaryVoice = secondaryVoice;
      const bondLevel = finite(e.bondLevel, 0);
      const primaryBusy = Boolean(e.primaryBusy);
      const hour = finite(e.hour, 12);
      const minute = finite(e.minute, 0);
      const dateKey = typeof e.dateKey === 'string' ? e.dateKey : '';

      const events = pendingEvents.splice(0);
      const bubbles = [];
      const props = [];
      const fx = [];
      let primaryPatch = null;
      let allowContact = false;

      if (quiet) {
        queuedBubbles.length = 0;
        pendingBanterReply = null;
      } else {
        while (queuedBubbles.length) bubbles.push(queuedBubbles.shift());
        if (pendingBanterReply && now >= pendingBanterReply.atMs) {
          bubbles.push(pendingBanterReply.bubble);
          pendingBanterReply = null;
        }
      }

      if (!state.active || phase === 'off') {
        return makeOffFrame(events);
      }

      // 拜访模式到期检查（resident 永不到期）
      if (state.mode === 'visit' && state.expiresAt !== null && phase !== 'leaving') {
        if (now >= state.expiresAt) {
          dismiss(now, 'timeout');
          while (pendingEvents.length) events.push(pendingEvents.shift());
        } else if (!visitExpiringSent && state.expiresAt - now <= CONFIG.visitExpiringLeadMs) {
          visitExpiringSent = true;
          events.push({ type: 'visit_expiring', remainingMs: Math.max(0, state.expiresAt - now) });
        }
      }

      // quiet 立即 P0 中断；演戏途中主宠 busy 则 P1 中断
      if (quiet && activeSkit) {
        interrupt(0, now);
        while (pendingEvents.length) events.push(pendingEvents.shift());
        bubbles.length = 0;
      } else if (focus && activeSkit && activeSkit.id !== 'skit_focus_highfive') {
        interrupt(0, now);
        while (pendingEvents.length) events.push(pendingEvents.shift());
        bubbles.length = 0;
      } else if (primaryBusy && activeSkit) {
        interrupt(1, now);
        while (pendingEvents.length) events.push(pendingEvents.shift());
      }

      const primaryMoving = prevPrimaryX !== null && Math.abs(primaryX - prevPrimaryX) > 0.5;
      prevPrimaryX = primaryX;
      primaryNapMs = primaryState === 'nap' ? primaryNapMs + dt : 0;

      if (phase === 'entering') {
        const targetX = computeFollowTargetX(primaryX, primaryDir, W, now, bounds);
        const speed = CONFIG.enterLeaveSpeed * speedMult;
        const dx = targetX - secX;
        const step = speed * dtSec;
        secY = groundY;
        if (Math.abs(dx) <= Math.max(1, step)) {
          secX = targetX;
          secVx = 0;
          secDir = primaryX >= secX ? 1 : -1;
          phase = 'idle';
          secState = 'idle';
          secPose = IDLE_VARIANTS[idleVariantIdx];
        } else {
          secDir = dx >= 0 ? 1 : -1;
          secX += secDir * step;
          secVx = secDir * speed;
          secState = 'walk';
          secPose = speed > CONFIG.runPoseSpeedThreshold ? 'run' : 'walk';
        }
      } else if (phase === 'leaving') {
        if (leaveTargetX === null) {
          leaveTargetX = secX <= W / 2 ? 0 : W;
        }
        const speed = CONFIG.enterLeaveSpeed * speedMult;
        const dx = leaveTargetX - secX;
        const step = speed * dtSec;
        secY = groundY;
        if (Math.abs(dx) <= Math.max(1, step)) {
          secX = leaveTargetX;
          secVx = 0;
          state.active = false;
          state.expiresAt = null;
          phase = 'off';
          markDirty();
          events.push({ type: 'dismissed', reason: leaveReason });
          return makeOffFrame(events);
        }
        secDir = dx >= 0 ? 1 : -1;
        secX += secDir * step;
        secVx = secDir * speed;
        secState = 'walk';
        secPose = speed > CONFIG.runPoseSpeedThreshold ? 'run' : 'walk';
      } else if (phase === 'held') {
        secVx = 0;
        secPose = 'idle';
        secState = 'held';
      } else if (activeSkit) {
        const res = stepSkit(
          dt, now, groundY, bounds, quiet, reducedMotion,
          primaryVoice, secondaryVoice, dateKey, bubbles, props, fx, events
        );
        primaryPatch = primaryBusy ? null : res.primaryPatch;
        allowContact = res.allowContact;
      } else {
        // 非戏码常规态：仰望 > 同步打盹 > 松手停留 > 跟随/待机
        secY = groundY;
        if (primarySpatial === 'climb' || primarySpatial === 'hang') {
          isFollowing = false;
          secVx = 0;
          const sep = solveSeparation(primaryX, secX, bounds, { allowContact: false, primaryMoving });
          secX = sep.secondaryX;
          secDir = primaryX >= secX ? 1 : -1;
          phase = 'look_up';
          secPose = 'look_up';
          secState = 'idle';
        } else if (primaryState === 'nap' && primaryNapMs >= CONFIG.napSyncDelayMs && now >= holdKeepUntil) {
          const napSide = secX >= primaryX ? 1 : -1;
          const napTargetX = clamp(primaryX + napSide * CONFIG.napSyncDist, bounds.minX, bounds.maxX);
          const dx = napTargetX - secX;
          const speed = CONFIG.followSpeedNear * speedMult;
          if (Math.abs(dx) <= Math.max(2, speed * dtSec)) {
            secX = napTargetX;
            secVx = 0;
            secDir = primaryX >= secX ? 1 : -1;
            phase = 'nap_sync';
            secPose = 'nap';
            secState = 'nap';
          } else {
            secDir = dx >= 0 ? 1 : -1;
            secX += secDir * speed * dtSec;
            secVx = secDir * speed;
            phase = 'follow';
            secPose = 'walk';
            secState = 'walk';
          }
        } else if (now < holdKeepUntil) {
          isFollowing = false;
          secVx = 0;
          const sep = solveSeparation(primaryX, secX, bounds, { allowContact: false, primaryMoving });
          secX = sep.secondaryX;
          phase = 'idle';
          secState = 'idle';
          secPose = IDLE_VARIANTS[idleVariantIdx];
        } else {
          const targetX = computeFollowTargetX(primaryX, primaryDir, W, now, bounds);
          const distToPrimary = Math.abs(secX - primaryX);
          const distToTarget = Math.abs(targetX - secX);

          if (!isFollowing && distToPrimary > CONFIG.followStartDist) {
            isFollowing = true;
          } else if (isFollowing && (distToPrimary < CONFIG.followStopDist || distToTarget <= 2)) {
            isFollowing = false;
          }

          if (isFollowing) {
            const baseSpeed = distToPrimary > CONFIG.followFarDist
              ? CONFIG.followSpeedFar : CONFIG.followSpeedNear;
            const desiredSpeed = baseSpeed * speedMult * (focus ? 0.65 : 1);
            const moveDir = targetX >= secX ? 1 : -1;
            const desiredVx = moveDir * desiredSpeed;
            const maxDelta = CONFIG.followAccel * dtSec;
            if (Math.abs(desiredVx - secVx) <= maxDelta) {
              secVx = desiredVx;
            } else {
              secVx += (desiredVx > secVx ? 1 : -1) * maxDelta;
            }
            const step = secVx * dtSec;
            if ((moveDir > 0 && secX + step >= targetX) || (moveDir < 0 && secX + step <= targetX)) {
              secX = targetX;
              secVx = 0;
              isFollowing = false;
            } else {
              secX += step;
            }
            secDir = moveDir;
          } else {
            const decel = CONFIG.followAccel * dtSec;
            if (Math.abs(secVx) <= decel) secVx = 0;
            else secVx -= (secVx > 0 ? 1 : -1) * decel;
          }

          const sep = solveSeparation(primaryX, secX, bounds, { allowContact: false, primaryMoving });
          secX = sep.secondaryX;
          if (!isFollowing && sep.repelVx !== 0) {
            secX = clamp(secX + sep.repelVx * dtSec, bounds.minX, bounds.maxX);
          }

          const absSpeed = Math.abs(secVx);
          if (isFollowing && absSpeed > 5) {
            phase = 'follow';
            secState = 'walk';
            secPose = absSpeed > CONFIG.runPoseSpeedThreshold ? 'run' : 'walk';
          } else {
            phase = 'idle';
            secState = 'idle';
            if (now >= idleVariantNextAt) {
              idleVariantIdx = (idleVariantIdx + 1) % IDLE_VARIANTS.length;
              idleVariantNextAt = now + CONFIG.idleVariantMinMs +
                rng() * (CONFIG.idleVariantMaxMs - CONFIG.idleVariantMinMs);
            }
            secPose = IDLE_VARIANTS[idleVariantIdx];
          }
        }

        // 戳一戳动作覆盖（900ms）
        if (now < pokePoseUntil && phase !== 'nap_sync') {
          secPose = 'petted';
          secState = 'idle';
        }

        // 自主起戏与双人插话定时掷骰
        if (lastAutoRollAt === null) lastAutoRollAt = now;
        if (!quiet && !focus && !primaryBusy &&
            (phase === 'idle' || phase === 'follow') &&
            now - lastAutoRollAt >= CONFIG.autoRollIntervalMs) {
          lastAutoRollAt = now;
          tryAutonomousRoll(
            now, e, bondLevel, hour, minute, dateKey,
            primaryVoice, secondaryVoice, bubbles, events
          );
        }
      }

      if (secPose !== lastPose) {
        lastPose = secPose;
        poseElapsedMs = 0;
      } else {
        poseElapsedMs += dt;
      }

      const deform = computePngDeform({
        pose: secPose,
        elapsedMs: poseElapsedMs,
        dir: secDir,
        reducedMotion
      });

      const isActiveMotion = phase === 'skit' || phase === 'entering' ||
        phase === 'leaving' || phase === 'follow' || phase === 'held';
      let frameIntervalMs = CONFIG.frameIntervalIdleMs;
      if (isActiveMotion) {
        frameIntervalMs = CONFIG.frameIntervalActiveMs;
      } else if (phase === 'nap_sync' || quiet || focus) {
        frameIntervalMs = CONFIG.frameIntervalSlowMs;
      }

      return {
        active: state.active,
        phase,
        secondary: {
          visible: true,
          x: secX,
          y: secY,
          dir: secDir,
          pose: secPose,
          state: secState,
          squashX: deform.scaleX,
          squashY: deform.scaleY,
          rot: deform.rot,
          zIndex: phase === 'held' ? 20 : 11
        },
        primaryPatch,
        bubbles,
        props,
        fx,
        events,
        skit: activeSkit
          ? { id: activeSkit.id, progress: clamp(activeSkit.elapsedMs / Math.max(1, activeSkit.script.durationMs), 0, 1) }
          : null,
        allowContact,
        needsFullFrame: isActiveMotion,
        frameIntervalMs
      };
    }

    // R27: hot-swap dialogue pools on locale change. Shape-checked so a
    // malformed pack can never blank the duo voices mid-scene.
    function setLines(next) {
      if (!next || typeof next !== 'object' || !next.skits ||
          typeof next.skits !== 'object') return false;
      lines = next;
      return true;
    }

    return {
      getState,
      setLines,
      exportPersisted,
      isDirty: function () { return dirty; },
      markClean: function () { dirty = false; },
      setSecondaryId,
      setMode,
      summon,
      dismiss,
      playSkit,
      notifyEvent,
      interrupt,
      pokeSecondary,
      holdSecondary,
      releaseHold,
      getCatalog,
      tick
    };
  }

  return {
    CONFIG,
    defaultDuoState,
    sanitizeDuoState,
    stageBounds,
    solveSeparation,
    evalParabolicArc,
    computePngDeform,
    resolveDualBubbleOverlap,
    createPerfTracker,
    validateScripts,
    createDuoDirector
  };
});
