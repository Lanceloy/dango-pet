(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.actionDirector = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const LAYERS = ['locomotion', 'body', 'face', 'appendage', 'fx'];

  const PRIORITIES = {
    P0: 0,     // System: drag / quiet / pause / thunderbolt
    P1: 1,     // Direct interaction: poke / tap / longpress
    P1_5: 1.5, // Reflex dodge: interrupts P2/P3 & idle variants, never interrupts P1 direct interaction or P0
    P2: 2,     // Event reaction: pomodoro / water / todo / loading / chime / volume / paw-pat
    P3: 3      // Autonomous: cursor gaze / stare / idle variants
  };

  const IDLE_VARIANTS = ['sky', 'scratch', 'yawn', 'tailPlay', 'countStars'];
  const TAIL_MOODS = ['neutral', 'happy', 'curious', 'tucked', 'sleepy', 'playful'];
  const NAP_PHASES = ['awake', 'entering', 'sleeping', 'waking'];

  const DEFAULT_CONFIG = {
    gazeRadius: 420, // widened 280->420: desktop QA read 280px+1px pupil as no reaction
    gazeDeadzone: 8,
    gazeSpeed: 6.5,
    tapWindowSec: 0.9,
    tapLoopThreshold: 3,
    tapStopIdleSec: 0.4,
    tapAnnoyedThreshold: 6,
    tapFreqBase: 4.5,
    tapFreqStep: 1.1,
    tapFreqCap: 12,
    tapFreqCapReduced: 5,
    annoyedDecayRate: 0.25,
    longPressDelaySec: 0.45,
    dragMoveThresholdPx: 6,
    liftStartDur: 0.18,
    liftStopDur: 0.14,
    liftSquashMaxY: 1.25,
    liftSquashMinX: 0.88,
    liftSquashMaxYReduced: 1.1,
    liftSquashMinXReduced: 0.95,
    liftHatDropMax: 4,
    liftHatDropMaxReduced: 2,
    // Batch 2: tool event cooldowns & speech throttling (seconds)
    pomodoroCooldownSec: 2.5,
    waterRemindCooldownSec: 3.0,
    waterDoneCooldownSec: 1.5,
    todoDoneCooldownSec: 1.2,
    sayCooldownSec: 3.2,
    // Batch 2: nap transition durations
    napEnterDur: 0.55,
    napWakeDur: 0.6,
    // Batch 2: idle variant pacing
    idleVariantMinIdleSec: 5.5,
    idleVariantCooldownSec: 10.0,
    // Batch 2: hat pop spring (brake/landing)
    hatSpringK: 210,
    hatSpringC: 14,
    hatPopMaxPx: 4,
    hatPopMaxPxReduced: 2,
    // Batch 3: cursor dodge (reflex P1.5 — centralized tunable constants)
    dodgeSpeedThresholdPx: 900,
    dodgeTriggerDistPx: 160,
    dodgeApproachCosMin: 0.45,
    dodgeCooldownSec: 1.2,
    dodgeStepMinPx: 54,
    dodgeStepMaxPx: 92,
    dodgeMarginPx: 58,
    dodgeStartDur: 0.08,
    dodgeLoopDur: 0.22,
    dodgeStopDur: 0.14,
    // Batch 3: cursor stare (low-speed dwell -> curious tilt -> 2-step approach)
    stareSpeedMaxPx: 120,
    stareResetSpeedPx: 320,
    stareTiltDelaySec: 2.0,
    stareApproachDelaySec: 2.0,
    stareApproachMinDistPx: 88,
    stareApproachStepPx: 26,
    stareApproachCooldownSec: 6.0,
    // Batch 3: hourly chime & volume key reaction & nearby paw-pat heuristic
    chimeCooldownSec: 5.0,
    volumeCooldownSec: 0.85,
    pawPatNearRadiusPx: 200,
    pawPatMinDistPx: 28,
    pawPatCooldownSec: 6.5
  };

  const IDLE_VARIANT_TIMING = {
    sky:        { startDur: 0.25, loopDur: 1.7, stopDur: 0.25 },
    scratch:    { startDur: 0.2,  loopDur: 1.5, stopDur: 0.22 },
    yawn:       { startDur: 0.3,  loopDur: 1.35, stopDur: 0.3 },
    tailPlay:   { startDur: 0.22, loopDur: 1.75, stopDur: 0.25 },
    countStars: { startDur: 0.28, loopDur: 2.1, stopDur: 0.28 }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  // Quantize to 0.5 step symmetrically, avoiding -0
  function quantizeHalf(v) {
    const q = Math.round(v * 2) / 2;
    return q === 0 ? 0 : q;
  }

  // Quantize to integer pixel step, avoiding -0
  function quantizeInt(v) {
    const q = Math.round(v);
    return q === 0 ? 0 : q;
  }

  function moveToward(cur, target, maxDelta) {
    const diff = target - cur;
    if (Math.abs(diff) <= maxDelta) return target;
    return cur + (diff > 0 ? maxDelta : -maxDelta);
  }

  // Pure cursor-gaze vector computation (screen coordinates: +x right, +y down)
  function computeGazeTarget(dx, dy, radius, reducedMotion, deadzone) {
    const r = radius > 0 ? radius : DEFAULT_CONFIG.gazeRadius;
    const dz = deadzone !== undefined ? deadzone : DEFAULT_CONFIG.gazeDeadzone;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      return { x: 0, y: 0, inRange: false };
    }
    const dist = Math.hypot(dx, dy);
    if (!Number.isFinite(dist) || dist >= r) {
      return { x: 0, y: 0, inRange: false };
    }
    if (dist <= dz) {
      return { x: 0, y: 0, inRange: true };
    }
    const scale = reducedMotion ? 0.5 : 1;
    const nx = clamp((dx / dist) * scale, -1, 1);
    const ny = clamp((dy / dist) * scale, -1, 1);
    return {
      x: quantizeHalf(nx),
      y: quantizeHalf(ny),
      inRange: true
    };
  }

  // Batch 3 pure helper: evaluate whether fast cursor motion toward pet triggers a side-hop dodge,
  // computing horizontal escape direction (away from cursor) and window-clamped targetX.
  function evaluateDodge(params) {
    const p = params || {};
    const cursorX = Number(p.cursorX);
    const cursorY = Number(p.cursorY);
    const cursorVx = Number(p.cursorVx);
    const cursorVy = Number(p.cursorVy);
    const petX = Number(p.petX);
    const petY = Number(p.petY);
    const windowWidth = Number(p.windowWidth);
    if (
      !Number.isFinite(cursorX) || !Number.isFinite(cursorY) ||
      !Number.isFinite(cursorVx) || !Number.isFinite(cursorVy) ||
      !Number.isFinite(petX) || !Number.isFinite(petY) ||
      !Number.isFinite(windowWidth) || windowWidth <= 0
    ) {
      return { trigger: false, awayDir: 0, targetX: petX || 0, deltaX: 0, speed: 0, dist: Infinity };
    }

    const speedThreshold = Number.isFinite(p.speedThreshold) ? p.speedThreshold : DEFAULT_CONFIG.dodgeSpeedThresholdPx;
    const triggerDist = Number.isFinite(p.triggerDist) ? p.triggerDist : DEFAULT_CONFIG.dodgeTriggerDistPx;
    const approachCosMin = Number.isFinite(p.approachCosMin) ? p.approachCosMin : DEFAULT_CONFIG.dodgeApproachCosMin;
    const stepMin = Number.isFinite(p.stepMin) ? p.stepMin : DEFAULT_CONFIG.dodgeStepMinPx;
    const stepMax = Number.isFinite(p.stepMax) ? p.stepMax : DEFAULT_CONFIG.dodgeStepMaxPx;
    const margin = Math.max(40, Number.isFinite(p.marginPx) ? p.marginPx : DEFAULT_CONFIG.dodgeMarginPx);
    const reduced = Boolean(p.reducedMotion);

    const speed = Math.hypot(cursorVx, cursorVy);
    const toPetX = petX - cursorX;
    const toPetY = petY - cursorY;
    const dist = Math.hypot(toPetX, toPetY);

    if (speed <= speedThreshold || dist >= triggerDist) {
      return { trigger: false, awayDir: 0, targetX: petX, deltaX: 0, speed, dist };
    }

    if (dist > 1e-3) {
      const cosAngle = (cursorVx * toPetX + cursorVy * toPetY) / (speed * dist);
      if (cosAngle < approachCosMin) {
        return { trigger: false, awayDir: 0, targetX: petX, deltaX: 0, speed, dist };
      }
    }

    // Escape horizontally away from cursor's horizontal side relative to pet
    let awayDir;
    if (Math.abs(toPetX) >= 4) {
      awayDir = toPetX > 0 ? 1 : -1;
    } else if (Math.abs(cursorVx) >= 10) {
      awayDir = cursorVx > 0 ? 1 : -1;
    } else {
      awayDir = petX <= windowWidth * 0.5 ? 1 : -1;
    }

    const rawStep = clamp(stepMin + (speed - speedThreshold) * 0.03, stepMin, stepMax);
    const step = reduced ? rawStep * 0.65 : rawStep;
    const lo = Math.min(margin, windowWidth * 0.5);
    const hi = Math.max(lo, windowWidth - margin);
    const clampedPetX = clamp(petX, lo, hi);
    const targetX = clamp(clampedPetX + awayDir * step, lo, hi);
    const deltaX = targetX - petX;

    return {
      trigger: true,
      awayDir,
      targetX,
      deltaX,
      speed,
      dist
    };
  }

  // Batch 3 pure helper: milliseconds remaining until the next exact hour (:00:00.000)
  function computeMsUntilNextHour(now) {
    const d = now instanceof Date
      ? now
      : new Date(Number.isFinite(now) ? now : Date.now());
    if (Number.isNaN(d.getTime())) return 3600000;
    const msPastHour = (d.getMinutes() * 60 + d.getSeconds()) * 1000 + d.getMilliseconds();
    const remaining = 3600000 - msPastHour;
    return remaining > 0 ? remaining : 3600000;
  }

  // Batch 3 pure helper: heuristic detector for nearby click-like mousemove patterns (NOT true native click detection).
  // Detects either:
  //   1) rapid small back-and-forth jitter near pet, OR
  //   2) brisk short approach followed by an abrupt halt near pet.
  // Thresholds are intentionally conservative to limit false positives; real-desktop tuning is still needed.
  function detectNearbyClickHeuristic(points, petPos, opts) {
    const noHit = { triggered: false, pattern: null, dx: 0, dy: 0, dir: 0 };
    if (!Array.isArray(points) || points.length < 4 || !petPos) return noHit;
    const petX = Number(petPos.x);
    const petY = Number(petPos.y);
    if (!Number.isFinite(petX) || !Number.isFinite(petY)) return noHit;

    const o = opts || {};
    const nearRadius = Number.isFinite(o.nearRadius) ? o.nearRadius : DEFAULT_CONFIG.pawPatNearRadiusPx;
    const minDist = Number.isFinite(o.minDist) ? o.minDist : DEFAULT_CONFIG.pawPatMinDistPx;
    const lastPt = points[points.length - 1];
    if (!lastPt || !Number.isFinite(lastPt.x) || !Number.isFinite(lastPt.y) || !Number.isFinite(lastPt.t)) {
      return noHit;
    }

    const nowMs = Number.isFinite(o.nowMs) ? o.nowMs : lastPt.t;
    const endDx = lastPt.x - petX;
    const endDy = lastPt.y - petY;
    const endDist = Math.hypot(endDx, endDy);
    if (endDist < minDist || endDist >= nearRadius) return noHit;

    const dir = endDx >= 0 ? 1 : -1;

    // 1. Pattern A: rapid small back-and-forth jitter within [nowMs - 550ms, nowMs]
    const jitterWindowStart = nowMs - 550;
    const jitterPts = [];
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y) || !Number.isFinite(pt.t)) continue;
      if (pt.t >= jitterWindowStart && pt.t <= nowMs) jitterPts.push(pt);
    }

    if (jitterPts.length >= 4) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let reversals = 0;
      let peakSpeed = 0;
      let prevUx = 0, prevUy = 0;
      let hasPrevVec = false;
      let allNear = true;

      for (let i = 0; i < jitterPts.length; i++) {
        const pt = jitterPts[i];
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
        if (Math.hypot(pt.x - petX, pt.y - petY) >= nearRadius + 40) {
          allNear = false;
          break;
        }
        if (i > 0) {
          const prev = jitterPts[i - 1];
          const dtMs = pt.t - prev.t;
          if (dtMs <= 0) continue;
          const sdx = pt.x - prev.x;
          const sdy = pt.y - prev.y;
          const segLen = Math.hypot(sdx, sdy);
          const spd = (segLen / dtMs) * 1000;
          if (spd > peakSpeed) peakSpeed = spd;
          if (segLen >= 4 && segLen <= 48) {
            const ux = sdx / segLen;
            const uy = sdy / segLen;
            if (hasPrevVec) {
              const dot = prevUx * ux + prevUy * uy;
              if (dot <= -0.35) reversals += 1;
            }
            prevUx = ux;
            prevUy = uy;
            hasPrevVec = true;
          }
        }
      }

      const span = Math.hypot(maxX - minX, maxY - minY);
      const durMs = jitterPts[jitterPts.length - 1].t - jitterPts[0].t;
      if (allNear && reversals >= 2 && span >= 6 && span <= 72 && peakSpeed >= 140 && durMs >= 60 && durMs <= 550) {
        return { triggered: true, pattern: 'jitter', dx: endDx, dy: endDy, dir };
      }
    }

    // 2. Pattern B: brisk short approach into near zone followed by an abrupt halt
    const stopWindowStart = nowMs - 650;
    const recentPts = [];
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y) || !Number.isFinite(pt.t)) continue;
      if (pt.t >= stopWindowStart && pt.t <= nowMs) recentPts.push(pt);
    }

    if (recentPts.length >= 4) {
      let stopIdx = recentPts.length - 1;
      while (stopIdx > 0) {
        const cand = recentPts[stopIdx - 1];
        if (Math.hypot(cand.x - lastPt.x, cand.y - lastPt.y) <= 4.5) {
          stopIdx -= 1;
        } else {
          break;
        }
      }
      const stopStartPt = recentPts[stopIdx];
      const stopDurMs = nowMs - stopStartPt.t;
      if (stopDurMs >= 110 && stopDurMs <= 340 && stopIdx >= 2) {
        let tailMove = 0;
        for (let i = stopIdx + 1; i < recentPts.length; i++) {
          tailMove += Math.hypot(recentPts[i].x - recentPts[i - 1].x, recentPts[i].y - recentPts[i - 1].y);
        }
        const tailSpeed = stopDurMs > 0 ? (tailMove / stopDurMs) * 1000 : Infinity;

        // Approach phase: up to 420ms prior to stopStartPt
        const approachFloorT = stopStartPt.t - 420;
        let approachStartIdx = stopIdx;
        let approachPeakSpeed = 0;
        for (let i = stopIdx; i > 0; i--) {
          const cur = recentPts[i];
          const prev = recentPts[i - 1];
          if (prev.t < approachFloorT) break;
          const dtMs = cur.t - prev.t;
          if (dtMs <= 0) continue;
          const segLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
          const spd = (segLen / dtMs) * 1000;
          if (spd > approachPeakSpeed) approachPeakSpeed = spd;
          approachStartIdx = i - 1;
        }
        const approachOrigin = recentPts[approachStartIdx];
        const approachDist = Math.hypot(stopStartPt.x - approachOrigin.x, stopStartPt.y - approachOrigin.y);
        if (tailSpeed <= 25 && approachPeakSpeed >= 450 && approachDist >= 36 && approachDist <= 280) {
          return { triggered: true, pattern: 'abrupt-stop', dx: endDx, dy: endDy, dir };
        }
      }
    }

    return noHit;
  }

  // Pure time-of-day weight for each idle variant (hour in 0..23)
  function getIdleVariantWeight(variantId, hour) {
    const rawH = Number.isFinite(hour) ? Math.floor(hour) : 12;
    const h = ((rawH % 24) + 24) % 24;
    const isNight = h >= 21 || h < 5;
    const isLateOrEarly = h >= 22 || h < 9;

    switch (variantId) {
      case 'countStars':
        return isNight ? 3.5 : 0;
      case 'yawn':
        return isLateOrEarly ? 3.0 : 0.8;
      case 'sky':
        return isNight ? 1.0 : 2.2;
      case 'scratch':
        return 1.8;
      case 'tailPlay':
        return (h >= 8 && h < 23) ? 2.0 : 0.6;
      default:
        return 0;
    }
  }

  // Pure deterministic idle variant selector: time-of-day weighting + anti-repeat
  function pickIdleVariant(options) {
    const opts = options || {};
    const variants = Array.isArray(opts.variants) && opts.variants.length > 0 ? opts.variants : IDLE_VARIANTS;
    const hour = opts.hour !== undefined ? opts.hour : 12;
    const lastVariant = opts.lastVariant || '';
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;

    let total = 0;
    const weights = new Array(variants.length);
    for (let i = 0; i < variants.length; i++) {
      const id = variants[i];
      let w = getIdleVariantWeight(id, hour);
      if (w < 0 || !Number.isFinite(w)) w = 0;
      if (id === lastVariant) w = 0;
      weights[i] = w;
      total += w;
    }

    // Fallback if excluding lastVariant zeroed every candidate
    if (total <= 0) {
      for (let i = 0; i < variants.length; i++) {
        const w = Math.max(0, getIdleVariantWeight(variants[i], hour));
        weights[i] = w;
        total += w;
      }
    }
    if (total <= 0) return variants[0] || '';

    const r = clamp(Number(rng()) || 0, 0, 0.9999999) * total;
    let acc = 0;
    for (let i = 0; i < variants.length; i++) {
      if (weights[i] <= 0) continue;
      acc += weights[i];
      if (r < acc) return variants[i];
    }
    for (let i = variants.length - 1; i >= 0; i--) {
      if (weights[i] > 0) return variants[i];
    }
    return variants[0] || '';
  }

  // Pure tail emotion resolver (deterministic priority order)
  function resolveTailMood(signals) {
    const s = signals || {};
    if (s.lifted || s.dragging || (Number(s.annoyed) || 0) >= 0.5) {
      return 'tucked';
    }
    if (
      s.reaction === 'pomodoro-done' ||
      s.reaction === 'todo-done' ||
      s.reaction === 'water-done' ||
      s.reaction === 'hourly-chime' ||
      s.petState === 'petted' ||
      s.petState === 'dance' ||
      s.petState === 'salute' ||
      s.petState === 'eat'
    ) {
      return 'happy';
    }
    if (s.idleVariant === 'tailPlay' || s.reaction === 'paw-pat') {
      return 'playful';
    }
    if (
      s.gazeActive ||
      s.idleVariant === 'sky' ||
      s.idleVariant === 'countStars' ||
      s.reaction === 'loading' ||
      s.reaction === 'water-remind' ||
      s.reaction === 'volume-change' ||
      s.reaction === 'dodge'
    ) {
      return 'curious';
    }
    if (s.petState === 'nap' || s.napPhase === 'entering' || s.napPhase === 'sleeping') {
      return 'sleepy';
    }
    return 'neutral';
  }

  // Pure tail mood kinematics table (reducedMotion dampens amplitude & frequency)
  function getTailMoodParams(mood, reducedMotion) {
    const rm = Boolean(reducedMotion);
    let amp, freq, tipHookY, droopY, tuckX;
    switch (mood) {
      case 'happy':
        amp = rm ? 1.0 : 2.3;
        freq = rm ? 6.5 : 13.5;
        tipHookY = rm ? 0 : -1;
        droopY = 0;
        tuckX = 0;
        break;
      case 'playful':
        amp = rm ? 1.1 : 2.5;
        freq = rm ? 5.5 : 10.5;
        tipHookY = rm ? -1 : -1;
        droopY = 0;
        tuckX = 0;
        break;
      case 'curious':
        amp = rm ? 0.4 : 0.9;
        freq = rm ? 2.8 : 4.2;
        tipHookY = rm ? -1 : -2;
        droopY = 0;
        tuckX = 0;
        break;
      case 'tucked':
        amp = rm ? 0.15 : 0.35;
        freq = rm ? 2.0 : 3.2;
        tipHookY = 0;
        droopY = rm ? 2 : 3;
        tuckX = rm ? 1 : 2;
        break;
      case 'sleepy':
        amp = rm ? 0.15 : 0.4;
        freq = 1.8;
        tipHookY = 0;
        droopY = rm ? 1 : 2;
        tuckX = 1;
        break;
      default:
        amp = rm ? 0.5 : 1.1;
        freq = rm ? 2.5 : 4.2;
        tipHookY = 0;
        droopY = 0;
        tuckX = 0;
        break;
    }
    return { amp, freq, tipHookY, droopY, tuckX };
  }

  // Pure 3-segment damped follow chain (substepped, in-place mutation for zero allocation in hot loop)
  function stepTailChain(chain, targetRootY, tipHookY, dt, lateralVel) {
    if (!chain || dt <= 0) return chain;
    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    const h = dt / steps;
    const velDrag = clamp(-(Number(lateralVel) || 0) * 0.0025, -1.2, 1.2);

    const k0 = 140, c0 = 16;
    const k1 = 110, c1 = 13;
    const k2 = 85,  c2 = 11;

    for (let i = 0; i < steps; i++) {
      const t0 = targetRootY;
      chain.v0 += ((t0 - chain.y0) * k0 - chain.v0 * c0) * h;
      chain.y0 = clamp(chain.y0 + chain.v0 * h, -4, 4);

      const t1 = chain.y0 + velDrag * 0.5;
      chain.v1 += ((t1 - chain.y1) * k1 - chain.v1 * c1) * h;
      chain.y1 = clamp(chain.y1 + chain.v1 * h, -4, 4);

      const t2 = chain.y1 + tipHookY + velDrag;
      chain.v2 += ((t2 - chain.y2) * k2 - chain.v2 * c2) * h;
      chain.y2 = clamp(chain.y2 + chain.v2 * h, -4, 4);
    }

    const t0 = targetRootY;
    const t1 = chain.y0 + velDrag * 0.5;
    const t2 = chain.y1 + tipHookY + velDrag;
    if (Math.abs(chain.y0 - t0) < 0.01 && Math.abs(chain.v0) < 0.02) { chain.y0 = t0; chain.v0 = 0; }
    if (Math.abs(chain.y1 - t1) < 0.01 && Math.abs(chain.v1) < 0.02) { chain.y1 = t1; chain.v1 = 0; }
    if (Math.abs(chain.y2 - t2) < 0.01 && Math.abs(chain.v2) < 0.02) { chain.y2 = t2; chain.v2 = 0; }
    return chain;
  }

  function phaseProgress(slot) {
    if (slot.phase === 'start') {
      return slot.startDur > 0 ? clamp(slot.phaseElapsed / slot.startDur, 0, 1) : 1;
    }
    if (slot.phase === 'stop') {
      return slot.stopDur > 0 ? clamp(1 - slot.phaseElapsed / slot.stopDur, 0, 1) : 0;
    }
    return 1;
  }

  // Default data-driven action definitions (one slot per layer)
  function createDefaultActions(cfg) {
    function makeReactionDefs(reactionId, startDur, loopDur, stopDur, opts) {
      const freq = (opts && opts.beatFreq) || 4;
      const bodySquash = (opts && opts.bodySquash) || null;
      return {
        body: {
          id: `react-${reactionId}-body`,
          layer: 'body',
          priority: PRIORITIES.P2,
          startDur,
          loopDur,
          stopDur,
          producePose(slot, pose, ctx, internal) {
            const reduced = Boolean(ctx && ctx.reducedMotion);
            pose.reaction = reactionId;
            pose.reactionPhase = slot.phase;
            const env = phaseProgress(slot);
            if (slot.phase === 'loop') {
              const wave = 0.5 - 0.5 * Math.cos(slot.phaseElapsed * freq * Math.PI * 2);
              pose.reactionBeat = quantizeHalf(wave);
            } else {
              pose.reactionBeat = quantizeHalf(env);
            }
            if (bodySquash) {
              const scale = reduced ? 0.35 : 1;
              const sx = bodySquash(slot, env, pose.reactionBeat, scale, internal.squashHintObj);
              if (sx) pose.squashHint = internal.squashHintObj;
            }
          }
        },
        appendage: {
          id: `react-${reactionId}-app`,
          layer: 'appendage',
          priority: PRIORITIES.P2,
          startDur,
          loopDur,
          stopDur,
          producePose(slot, pose) {
            if (!pose.reaction) {
              pose.reaction = reactionId;
              pose.reactionPhase = slot.phase;
            }
          }
        },
        face: {
          id: `react-${reactionId}-face`,
          layer: 'face',
          priority: PRIORITIES.P2,
          startDur,
          loopDur,
          stopDur,
          producePose(slot, pose, ctx, internal) {
            const reduced = Boolean(ctx && ctx.reducedMotion);
            if (reactionId === 'loading' && !reduced) {
              pose.headTilt = slot.phase === 'stop' ? 0 : 1;
            } else if (reactionId === 'volume-change') {
              pose.earPerk = 1;
              pose.mouthOpen = slot.phase === 'stop' ? 0 : 1;
            } else if (reactionId === 'paw-pat') {
              pose.patDir = internal.patDir;
              pose.gazeX = quantizeHalf(internal.patDir * (reduced ? 0.5 : 1));
            }
          }
        },
        fx: {
          id: `react-${reactionId}-fx`,
          layer: 'fx',
          priority: PRIORITIES.P2,
          startDur,
          loopDur,
          stopDur,
          producePose() {}
        }
      };
    }

    function makeIdleVariantDefs(variantId) {
      const timing = IDLE_VARIANT_TIMING[variantId] || { startDur: 0.25, loopDur: 1.6, stopDur: 0.25 };
      return {
        body: {
          id: `idle-${variantId}-body`,
          layer: 'body',
          priority: PRIORITIES.P3,
          startDur: timing.startDur,
          loopDur: timing.loopDur,
          stopDur: timing.stopDur,
          producePose(slot, pose, ctx, internal) {
            const reduced = Boolean(ctx && ctx.reducedMotion);
            pose.idleVariant = variantId;
            pose.idlePhase = slot.phase;
            const env = phaseProgress(slot);
            if (slot.phase === 'loop') {
              const wave = 0.5 - 0.5 * Math.cos(slot.phaseElapsed * 2.4 * Math.PI * 2);
              pose.idleBeat = quantizeHalf(wave);
            } else {
              pose.idleBeat = quantizeHalf(env);
            }
            if (variantId === 'yawn') {
              const s = (reduced ? 0.03 : 0.08) * env;
              if (s > 0.005) {
                internal.squashHintObj.x = clamp(1 - s * 0.65, 0.9, 1.1);
                internal.squashHintObj.y = clamp(1 + s, 0.9, 1.12);
                pose.squashHint = internal.squashHintObj;
              }
            }
          }
        },
        appendage: {
          id: `idle-${variantId}-app`,
          layer: 'appendage',
          priority: PRIORITIES.P3,
          startDur: timing.startDur,
          loopDur: timing.loopDur,
          stopDur: timing.stopDur,
          producePose() {}
        },
        face: {
          id: `idle-${variantId}-face`,
          layer: 'face',
          priority: PRIORITIES.P3,
          startDur: timing.startDur,
          loopDur: timing.loopDur,
          stopDur: timing.stopDur,
          producePose(slot, pose, ctx) {
            const reduced = Boolean(ctx && ctx.reducedMotion);
            const env = phaseProgress(slot);
            if (variantId === 'sky') {
              pose.gazeY = env >= 0.5 ? (reduced ? -0.5 : -1) : 0;
              pose.headTilt = (!reduced && env >= 0.5) ? 1 : 0;
            } else if (variantId === 'countStars') {
              pose.gazeY = env >= 0.5 ? (reduced ? -0.5 : -1) : 0;
              if (slot.phase === 'loop') {
                const scan = Math.sin(slot.phaseElapsed * 1.9);
                pose.gazeX = quantizeHalf(clamp(scan * (reduced ? 0.5 : 0.8), -1, 1));
              }
            } else if (variantId === 'tailPlay') {
              pose.gazeX = env >= 0.5 ? (reduced ? -0.5 : -1) : 0;
              pose.gazeY = env >= 0.5 ? 0.5 : 0;
            }
          }
        }
      };
    }

    const reactions = {
      'pomodoro-done': makeReactionDefs('pomodoro-done', 0.35, 1.6, 0.3, {
        beatFreq: 3.4,
        bodySquash(slot, env, beat, scale, out) {
          if (slot.phase === 'start') {
            // Satisfying upward stretch before cheering
            const amt = 0.14 * env * scale;
            out.x = clamp(1 - amt * 0.65, 0.88, 1.16);
            out.y = clamp(1 + amt, 0.88, 1.2);
            return true;
          }
          if (slot.phase === 'loop') {
            const amt = 0.08 * beat * scale;
            out.x = clamp(1 - amt * 0.55, 0.9, 1.12);
            out.y = clamp(1 + amt, 0.9, 1.15);
            return true;
          }
          return false;
        }
      }),
      'water-remind': makeReactionDefs('water-remind', 0.28, 1.8, 0.3, {
        beatFreq: 2.2,
        bodySquash(slot, env, beat, scale, out) {
          if (slot.phase === 'loop' && beat >= 0.5) {
            const amt = 0.04 * scale;
            out.x = clamp(1 + amt, 0.94, 1.06);
            out.y = clamp(1 - amt * 0.7, 0.94, 1.06);
            return true;
          }
          return false;
        }
      }),
      'water-done': makeReactionDefs('water-done', 0.16, 0.95, 0.2, {
        beatFreq: 2.4,
        bodySquash(slot, env, beat, scale, out) {
          if (slot.phase === 'loop') {
            const amt = 0.05 * beat * scale;
            out.x = clamp(1 + amt * 0.7, 0.94, 1.06);
            out.y = clamp(1 - amt * 0.7, 0.94, 1.06);
            return true;
          }
          return false;
        }
      }),
      'todo-done': makeReactionDefs('todo-done', 0.12, 0.72, 0.18, {
        beatFreq: 3.0,
        bodySquash(slot, env, beat, scale, out) {
          if (slot.phase === 'start') {
            const amt = 0.1 * env * scale;
            out.x = clamp(1 + amt, 0.9, 1.12);
            out.y = clamp(1 - amt * 0.85, 0.88, 1.12);
            return true;
          }
          if (slot.phase === 'loop') {
            const amt = 0.12 * beat * scale;
            out.x = clamp(1 - amt * 0.6, 0.88, 1.12);
            out.y = clamp(1 + amt, 0.88, 1.16);
            return true;
          }
          return false;
        }
      }),
      loading: makeReactionDefs('loading', 0.15, Infinity, 0.18, {
        beatFreq: 2.0
      }),
      'hourly-chime': makeReactionDefs('hourly-chime', 0.2, 1.65, 0.25, {
        beatFreq: 3.2,
        bodySquash(slot, env, beat, scale, out) {
          if (slot.phase === 'loop') {
            const amt = 0.06 * beat * scale;
            out.x = clamp(1 - amt * 0.55, 0.92, 1.1);
            out.y = clamp(1 + amt, 0.92, 1.12);
            return true;
          }
          return false;
        }
      }),
      'volume-change': makeReactionDefs('volume-change', 0.08, 0.42, 0.14, {
        beatFreq: 4.5,
        bodySquash(slot, env, beat, scale, out) {
          const amt = (slot.phase === 'start' ? 0.11 * env : (slot.phase === 'loop' ? 0.06 * beat : 0)) * scale;
          if (amt > 0.005) {
            out.x = clamp(1 - amt * 0.65, 0.9, 1.12);
            out.y = clamp(1 + amt, 0.9, 1.14);
            return true;
          }
          return false;
        }
      }),
      'paw-pat': makeReactionDefs('paw-pat', 0.1, 0.52, 0.16, {
        beatFreq: 4.2,
        bodySquash(slot, env, beat, scale, out) {
          if (slot.phase === 'loop') {
            const amt = 0.06 * beat * scale;
            out.x = clamp(1 + amt * 0.6, 0.92, 1.1);
            out.y = clamp(1 - amt * 0.5, 0.92, 1.1);
            return true;
          }
          return false;
        }
      })
    };

    // Batch 3: reflex dodge action (priority P1.5 interrupts P2/P3 & idle variants, never P1/P0)
    const dodge = {
      locomotion: {
        id: 'dodge-loco',
        layer: 'locomotion',
        priority: PRIORITIES.P1_5,
        startDur: cfg.dodgeStartDur,
        loopDur: cfg.dodgeLoopDur,
        stopDur: cfg.dodgeStopDur,
        producePose(slot, pose) {
          if (slot.phase === 'start') pose.dodgeArc = 0.5;
          else if (slot.phase === 'loop') pose.dodgeArc = 1;
          else pose.dodgeArc = quantizeHalf(phaseProgress(slot) * 0.5);
        }
      },
      body: {
        id: 'dodge-body',
        layer: 'body',
        priority: PRIORITIES.P1_5,
        startDur: cfg.dodgeStartDur,
        loopDur: cfg.dodgeLoopDur,
        stopDur: cfg.dodgeStopDur,
        producePose(slot, pose, ctx, internal) {
          const reduced = Boolean(ctx && ctx.reducedMotion);
          const scale = reduced ? 0.4 : 1;
          const env = phaseProgress(slot);
          pose.reaction = 'dodge';
          pose.reactionPhase = slot.phase;
          pose.reactionBeat = quantizeHalf(env);
          if (slot.phase === 'start') {
            const amt = 0.12 * env * scale;
            internal.squashHintObj.x = clamp(1 + amt, 0.88, 1.16);
            internal.squashHintObj.y = clamp(1 - amt * 0.8, 0.86, 1.16);
            pose.squashHint = internal.squashHintObj;
          } else if (slot.phase === 'loop') {
            const amt = 0.14 * scale;
            internal.squashHintObj.x = clamp(1 - amt * 0.65, 0.88, 1.16);
            internal.squashHintObj.y = clamp(1 + amt, 0.88, 1.18);
            pose.squashHint = internal.squashHintObj;
          } else if (slot.phase === 'stop') {
            const amt = 0.08 * env * scale;
            internal.squashHintObj.x = clamp(1 + amt, 0.9, 1.14);
            internal.squashHintObj.y = clamp(1 - amt * 0.75, 0.9, 1.14);
            pose.squashHint = internal.squashHintObj;
          }
        }
      },
      appendage: {
        id: 'dodge-app',
        layer: 'appendage',
        priority: PRIORITIES.P1_5,
        startDur: cfg.dodgeStartDur,
        loopDur: cfg.dodgeLoopDur,
        stopDur: cfg.dodgeStopDur,
        producePose() {}
      },
      face: {
        id: 'dodge-face',
        layer: 'face',
        priority: PRIORITIES.P1_5,
        startDur: cfg.dodgeStartDur,
        loopDur: cfg.dodgeLoopDur,
        stopDur: cfg.dodgeStopDur,
        producePose(slot, pose) {
          pose.earPerk = 1;
        }
      },
      fx: {
        id: 'dodge-fx',
        layer: 'fx',
        priority: PRIORITIES.P1_5,
        startDur: cfg.dodgeStartDur,
        loopDur: cfg.dodgeLoopDur,
        stopDur: cfg.dodgeStopDur,
        producePose() {}
      }
    };

    const idleVariants = Object.create(null);
    for (let i = 0; i < IDLE_VARIANTS.length; i++) {
      idleVariants[IDLE_VARIANTS[i]] = makeIdleVariantDefs(IDLE_VARIANTS[i]);
    }

    return {
      reactions,
      dodge,
      idleVariants,
      gaze: {
        id: 'gaze',
        layer: 'face',
        priority: PRIORITIES.P3,
        startDur: 0.08,
        loopDur: Infinity,
        stopDur: 0.16,
        producePose(slot, pose, ctx, internal) {
          const reduced = Boolean(ctx && ctx.reducedMotion);
          pose.gazeX = quantizeHalf(clamp(internal.gazeCurX, -1, 1));
          pose.gazeY = quantizeHalf(clamp(internal.gazeCurY, -1, 1));
          if (reduced) {
            pose.headTilt = 0;
          } else if (pose.gazeX >= 0.5) {
            pose.headTilt = 2; // 2px pixel-quantized tilt: visible on desktop
          } else if (pose.gazeX <= -0.5) {
            pose.headTilt = -2;
          } else {
            pose.headTilt = 0;
          }
        }
      },
      tapBody: {
        id: 'tap-body',
        layer: 'body',
        priority: PRIORITIES.P1,
        startDur: 0.06,
        loopDur: 0.12,
        stopDur: 0.16,
        producePose(slot, pose, ctx, internal) {
          if (slot.phase === 'stop') return;
          const reduced = Boolean(ctx && ctx.reducedMotion);
          const pulse = pose.pawTap;
          if (pulse > 0) {
            const amp = reduced ? 0.02 : 0.05;
            internal.squashHintObj.x = clamp(1 - amp * pulse, 0.88, 1.12);
            internal.squashHintObj.y = clamp(1 + amp * pulse, 0.88, 1.12);
            pose.squashHint = internal.squashHintObj;
          }
        }
      },
      tapAppendage: {
        id: 'tap-appendage',
        layer: 'appendage',
        priority: PRIORITIES.P1,
        startDur: 0.06,
        loopDur: 0.12,
        stopDur: 0.16,
        producePose(slot, pose, ctx, internal) {
          if (slot.phase === 'start') {
            const p = slot.startDur > 0 ? clamp(slot.phaseElapsed / slot.startDur, 0, 1) : 1;
            pose.pawTap = quantizeHalf(p);
          } else if (slot.phase === 'loop') {
            if (internal.tapInLoop) {
              const wave = 0.5 - 0.5 * Math.cos(internal.tapPhase * Math.PI * 2);
              pose.pawTap = quantizeHalf(wave);
            } else {
              pose.pawTap = 1;
            }
          } else if (slot.phase === 'stop') {
            const p = slot.stopDur > 0 ? clamp(1 - slot.phaseElapsed / slot.stopDur, 0, 1) : 0;
            pose.pawTap = quantizeHalf(p);
          }
          pose.pawSide = pose.pawTap > 0 ? internal.pawSide : 0;
        }
      },
      tapFace: {
        id: 'tap-face',
        layer: 'face',
        priority: PRIORITIES.P1,
        startDur: 0.06,
        loopDur: 0.12,
        stopDur: 0.16,
        producePose(slot, pose, ctx, internal) {
          pose.annoyed = quantizeHalf(clamp(internal.annoyedLevel, 0, 1));
        }
      },
      tapFx: {
        id: 'tap-fx',
        layer: 'fx',
        priority: PRIORITIES.P1,
        startDur: 0.05,
        loopDur: 0.12,
        stopDur: 0.1,
        producePose() {}
      },
      liftBody: {
        id: 'lift-body',
        layer: 'body',
        priority: PRIORITIES.P1,
        startDur: cfg.liftStartDur,
        loopDur: Infinity,
        stopDur: cfg.liftStopDur,
        producePose(slot, pose, ctx, internal) {
          const reduced = Boolean(ctx && ctx.reducedMotion);
          let raw = 0;
          if (slot.phase === 'start') {
            raw = slot.startDur > 0 ? clamp(slot.phaseElapsed / slot.startDur, 0, 1) : 1;
          } else if (slot.phase === 'loop') {
            raw = 1;
          } else if (slot.phase === 'stop') {
            raw = slot.stopDur > 0 ? clamp(1 - slot.phaseElapsed / slot.stopDur, 0, 1) : 0;
          }
          const qLift = quantizeHalf(raw);
          pose.lifted = qLift;
          const maxY = reduced ? cfg.liftSquashMaxYReduced : cfg.liftSquashMaxY;
          const minX = reduced ? cfg.liftSquashMinXReduced : cfg.liftSquashMinX;
          const cappedMaxY = Math.min(1.25, maxY);
          if (qLift > 0) {
            internal.squashHintObj.x = 1 - (1 - minX) * qLift;
            internal.squashHintObj.y = Math.min(1.25, 1 + (cappedMaxY - 1) * qLift);
            pose.squashHint = internal.squashHintObj;
          }
        }
      },
      liftAppendage: {
        id: 'lift-appendage',
        layer: 'appendage',
        priority: PRIORITIES.P1,
        startDur: cfg.liftStartDur,
        loopDur: Infinity,
        stopDur: cfg.liftStopDur,
        producePose(slot, pose, ctx) {
          const reduced = Boolean(ctx && ctx.reducedMotion);
          const maxDrop = reduced ? cfg.liftHatDropMaxReduced : cfg.liftHatDropMax;
          pose.hatDrop = quantizeInt(pose.lifted * maxDrop);
        }
      },
      liftFace: {
        id: 'lift-face',
        layer: 'face',
        priority: PRIORITIES.P1,
        startDur: cfg.liftStartDur,
        loopDur: Infinity,
        stopDur: cfg.liftStopDur,
        producePose() {}
      }
    };
  }

  function makeEmptySlot(layer) {
    return {
      layer,
      active: false,
      id: '',
      priority: PRIORITIES.P3,
      phase: 'idle', // 'idle' | 'start' | 'loop' | 'stop'
      phaseElapsed: 0,
      startDur: 0,
      loopDur: 0,
      stopDur: 0,
      def: null
    };
  }

  function clearSlot(slot) {
    slot.active = false;
    slot.id = '';
    slot.priority = PRIORITIES.P3;
    slot.phase = 'idle';
    slot.phaseElapsed = 0;
    slot.startDur = 0;
    slot.loopDur = 0;
    slot.stopDur = 0;
    slot.def = null;
  }

  function createActionDirector(userConfig) {
    const cfg = Object.assign({}, DEFAULT_CONFIG, userConfig || {});
    const actions = createDefaultActions(cfg);

    // Pre-allocated layer slots (zero per-frame allocation)
    const slots = Object.create(null);
    for (let i = 0; i < LAYERS.length; i++) {
      slots[LAYERS[i]] = makeEmptySlot(LAYERS[i]);
    }

    // Reused pose output object (never re-allocated in tick)
    const squashHintObj = { x: 1, y: 1 };
    const pose = {
      gazeX: 0,
      gazeY: 0,
      headTilt: 0,
      pawTap: 0,
      pawSide: 0,
      hatDrop: 0,
      annoyed: 0,
      lifted: 0,
      squashHint: null,
      // Batch 2 fields (defensive defaults)
      reaction: '',
      reactionPhase: 'idle',
      reactionBeat: 0,
      idleVariant: '',
      idlePhase: 'idle',
      idleBeat: 0,
      napPhase: 'awake',
      napProgress: 0,
      hatPopY: 0,
      hatMode: 'normal',
      hatOffsetX: 0,
      tailMood: 'neutral',
      tailSeg0Y: 0,
      tailSeg1Y: 0,
      tailSeg2Y: 0,
      tailTipHook: 0,
      tailTuck: 0,
      // Batch 3 fields (defensive defaults)
      earPerk: 0,
      mouthOpen: 0,
      dodgeArc: 0,
      starePhase: 'none',
      patDir: 0
    };

    const p0Locks = {
      drag: false,
      quiet: false,
      thunderbolt: false,
      pause: false,
      // P1-7 focus (pomodoro running): ambient-suppression lock. Unlike the
      // hard P0 locks above it does NOT block direct interaction (poke/lift)
      // or tool-completion reactions (pomodoro/water/todo done) — see
      // FOCUS_SUPPRESSED_REACTIONS and the focus gates in the handlers below.
      focus: false
    };

    // Reactions suppressed while focus mode is on (ambient/system events).
    // Tool-completion reactions are deliberately absent: finishing a
    // pomodoro / drinking water / completing a todo must still celebrate.
    const FOCUS_SUPPRESSED_REACTIONS = new Set(['hourly-chime', 'volume-change', 'paw-pat']);
    const FOCUS_ALLOWED_REACTION_PREFIXES = [
      'react-pomodoro-done-', 'react-water-remind-', 'react-water-done-',
      'react-todo-done-', 'react-loading-'
    ];

    const eventLastEmitAt = Object.create(null);
    const eventLastSayAt = Object.create(null);
    const tailChain = { y0: 0, v0: 0, y1: 0, v1: 0, y2: 0, v2: 0 };
    const tailSignals = {
      lifted: false,
      dragging: false,
      annoyed: 0,
      reaction: '',
      petState: 'idle',
      idleVariant: '',
      gazeActive: false,
      napPhase: 'awake'
    };

    const internal = {
      squashHintObj,
      elapsedTime: 0,
      // Gaze continuous state
      gazeInRange: false,
      gazeTargetX: 0,
      gazeTargetY: 0,
      gazeCurX: 0,
      gazeCurY: 0,
      // Tap burst & annoyed state
      tapCount: 0,
      tapInLoop: false,
      timeSinceLastPoke: Infinity,
      tapPhase: 0,
      pawSide: 1,
      annoyedLevel: 0,
      annoyedSignaled: false,
      // Lift state
      isLifted: false,
      // Batch 2: Nap transition state machine
      napPhase: 'awake', // 'awake' | 'entering' | 'sleeping' | 'waking'
      napElapsed: 0,
      // Batch 2: Idle variant tracking
      lastIdleVariant: '',
      idleVariantCooldown: 0,
      // Batch 2: Hat pop spring (brake / landing)
      hatSpringY: 0,
      hatSpringVY: 0,
      // Batch 2: Tail emotion & chain physics
      tailMood: 'neutral',
      tailWavePhase: 0,
      tailChain,
      // Batch 3: Dodge, stare dwell, and nearby paw-pat state
      dodgeCooldown: 0,
      dodgeDir: 0,
      cursorDx: 0,
      cursorDy: 0,
      cursorSpeed: 0,
      cursorHasSpeed: false,
      stareTimer: 0,
      starePhase: 'none', // 'none' | 'dwell' | 'tilt' | 'approach'
      stareApproachCooldown: 0,
      pendingApproach: null,
      patDir: 1,
      // Pointer gesture disambiguator
      gesture: {
        state: 'idle',
        elapsed: 0,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0
      }
    };

    function resetPoseToNeutral() {
      pose.gazeX = 0;
      pose.gazeY = 0;
      pose.headTilt = 0;
      pose.pawTap = 0;
      pose.pawSide = 0;
      pose.hatDrop = 0;
      pose.annoyed = 0;
      pose.lifted = 0;
      pose.squashHint = null;
      pose.reaction = '';
      pose.reactionPhase = 'idle';
      pose.reactionBeat = 0;
      pose.idleVariant = '';
      pose.idlePhase = 'idle';
      pose.idleBeat = 0;
      pose.napPhase = 'awake';
      pose.napProgress = 0;
      pose.hatPopY = 0;
      pose.hatMode = 'normal';
      pose.hatOffsetX = 0;
      pose.tailMood = 'neutral';
      pose.tailSeg0Y = 0;
      pose.tailSeg1Y = 0;
      pose.tailSeg2Y = 0;
      pose.tailTipHook = 0;
      pose.tailTuck = 0;
      pose.earPerk = 0;
      pose.mouthOpen = 0;
      pose.dodgeArc = 0;
      pose.starePhase = 'none';
      pose.patDir = 0;
    }

    function resetStare() {
      internal.stareTimer = 0;
      internal.starePhase = 'none';
      internal.pendingApproach = null;
    }

    function isP0Suppressed() {
      return p0Locks.drag || p0Locks.quiet || p0Locks.thunderbolt || p0Locks.pause;
    }

    function isFocusSuppressed() {
      return Boolean(p0Locks.focus);
    }

    // Entering focus: drop ambient slots (gaze/stare P3, dodge P1.5,
    // chime/volume/paw-pat P2, idle variants) but keep direct P1 interaction
    // and tool-completion/loading reactions already playing.
    function clearFocusAmbientSlots() {
      for (let i = 0; i < LAYERS.length; i++) {
        const s = slots[LAYERS[i]];
        if (!s.active || s.priority <= PRIORITIES.P1) continue;
        const allowed = FOCUS_ALLOWED_REACTION_PREFIXES.some((pre) => s.id.indexOf(pre) === 0);
        if (!allowed) clearSlot(s);
      }
      internal.gazeInRange = false;
      internal.gazeTargetX = 0;
      internal.gazeTargetY = 0;
      internal.cursorHasSpeed = false;
      internal.cursorSpeed = 0;
      resetStare();
    }

    function clearAllLowerSlots(thresholdPriority) {
      for (let i = 0; i < LAYERS.length; i++) {
        const s = slots[LAYERS[i]];
        if (s.active && s.priority > thresholdPriority) {
          clearSlot(s);
        }
      }
    }

    function clearNapState() {
      internal.napPhase = 'awake';
      internal.napElapsed = 0;
    }

    function applyP0Suppression(preserveNap) {
      clearAllLowerSlots(PRIORITIES.P0);
      internal.gazeInRange = false;
      internal.gazeTargetX = 0;
      internal.gazeTargetY = 0;
      internal.gazeCurX = 0;
      internal.gazeCurY = 0;
      internal.tapCount = 0;
      internal.tapInLoop = false;
      internal.timeSinceLastPoke = Infinity;
      internal.tapPhase = 0;
      internal.annoyedLevel = 0;
      internal.annoyedSignaled = false;
      internal.isLifted = false;
      internal.hatSpringY = 0;
      internal.hatSpringVY = 0;
      resetStare();
      if (!preserveNap) {
        clearNapState();
      } else {
        // Settle transient nap transitions immediately when quietMode engages so they never freeze mid-phase
        if (internal.napPhase === 'entering') {
          internal.napPhase = 'sleeping';
          internal.napElapsed = 0;
        } else if (internal.napPhase === 'waking') {
          internal.napPhase = 'awake';
          internal.napElapsed = 0;
        }
      }
      resetPoseToNeutral();
      if (preserveNap && internal.napPhase === 'sleeping') {
        pose.napPhase = 'sleeping';
        pose.napProgress = 1;
        pose.hatMode = 'pillow';
      }
    }

    function enterPhase(slot, phase) {
      slot.phase = phase;
      slot.phaseElapsed = 0;
      if (phase === 'start' && slot.startDur <= 0) {
        enterPhase(slot, 'loop');
      } else if (phase === 'loop' && slot.loopDur <= 0) {
        enterPhase(slot, 'stop');
      } else if (phase === 'stop' && slot.stopDur <= 0) {
        clearSlot(slot);
      }
    }

    function startAction(def, opts) {
      if (!def || !def.layer || !slots[def.layer]) return false;
      const prio = typeof def.priority === 'number' ? def.priority : PRIORITIES.P3;
      if (isP0Suppressed() && prio > PRIORITIES.P0) return false;

      const slot = slots[def.layer];
      const allowRefresh = Boolean(opts && opts.allowRefresh);
      const overrideLoopDur = (opts && opts.loopDur !== undefined) ? opts.loopDur : def.loopDur;
      const overrideStopDur = (opts && opts.stopDur !== undefined) ? opts.stopDur : def.stopDur;

      if (slot.active) {
        if (prio > slot.priority) {
          return false;
        }
        if (prio === slot.priority) {
          if (slot.phase === 'stop') return false;
          if (allowRefresh && slot.id === def.id) {
            slot.loopDur = overrideLoopDur !== undefined ? overrideLoopDur : slot.loopDur;
            slot.stopDur = Math.max(0, Number(overrideStopDur) || 0);
            if (slot.phase === 'loop') {
              slot.phaseElapsed = 0;
            }
            return true;
          }
          return false;
        }
        clearSlot(slot);
      }

      slot.active = true;
      slot.id = def.id;
      slot.priority = prio;
      slot.startDur = Math.max(0, Number(def.startDur) || 0);
      slot.loopDur = overrideLoopDur === Infinity ? Infinity : Math.max(0, Number(overrideLoopDur) || 0);
      slot.stopDur = Math.max(0, Number(overrideStopDur) || 0);
      slot.def = def;
      enterPhase(slot, 'start');
      return true;
    }

    function stopActionById(layer, id) {
      const slot = slots[layer];
      if (!slot || !slot.active || slot.id !== id) return false;
      if (slot.phase === 'stop') return true;
      enterPhase(slot, 'stop');
      return true;
    }

    function getTapFreq(reducedMotion) {
      if (reducedMotion) {
        return Math.min(cfg.tapFreqCapReduced, 3.0 + Math.max(0, internal.tapCount - 1) * 0.4);
      }
      return Math.min(cfg.tapFreqCap, cfg.tapFreqBase + Math.max(0, internal.tapCount - 1) * cfg.tapFreqStep);
    }

    function triggerHatImpulse(strength, reducedMotion) {
      if (isP0Suppressed() || internal.isLifted || internal.napPhase === 'sleeping') {
        return { accepted: false };
      }
      const cap = reducedMotion ? cfg.hatPopMaxPxReduced : cfg.hatPopMaxPx;
      const s = clamp(Number(strength) || 0, 0, 1);
      if (s <= 0) return { accepted: false };
      // Negative velocity pops the hat upward before the spring pulls it back down
      const targetVel = -(22 + 34 * s) * (reducedMotion ? 0.55 : 1);
      if (targetVel < internal.hatSpringVY) {
        internal.hatSpringVY = targetVel;
      }
      internal.hatSpringY = clamp(internal.hatSpringY, -cap, 1);
      return { accepted: true, velocity: internal.hatSpringVY };
    }

    function handleNapStart() {
      if (p0Locks.drag || p0Locks.thunderbolt || p0Locks.pause || internal.isLifted) {
        return { accepted: false, napPhase: internal.napPhase };
      }
      if (internal.napPhase === 'entering' || internal.napPhase === 'sleeping') {
        return { accepted: true, napPhase: internal.napPhase };
      }
      // Clear autonomous P3 slots cleanly when going to sleep, and stop any
      // loading spinner so it never plays over the sleeping pose.
      clearAllLowerSlots(PRIORITIES.P2);
      resetStare();
      stopActionById('body', actions.reactions.loading.body.id);
      stopActionById('appendage', actions.reactions.loading.appendage.id);
      stopActionById('face', actions.reactions.loading.face.id);
      stopActionById('fx', actions.reactions.loading.fx.id);
      internal.napPhase = p0Locks.quiet ? 'sleeping' : 'entering';
      internal.napElapsed = 0;
      return { accepted: true, napPhase: internal.napPhase };
    }

    function handleNapWake(payload) {
      const immediate = Boolean((payload && payload.immediate) || p0Locks.quiet);
      if (internal.napPhase === 'awake') {
        return { accepted: false, napPhase: 'awake' };
      }
      if (immediate) {
        clearNapState();
        return { accepted: true, napPhase: 'awake' };
      }
      if (internal.napPhase === 'waking') {
        return { accepted: true, napPhase: 'waking' };
      }
      internal.napPhase = 'waking';
      internal.napElapsed = 0;
      triggerHatImpulse(0.55, Boolean(payload && payload.reducedMotion));
      return { accepted: true, napPhase: 'waking' };
    }

    function handleToolReaction(eventName, reactionId, cooldownSec, payload) {
      if (isP0Suppressed()) {
        return { accepted: false, suppressed: true, coalesced: false, sayAllowed: false, reaction: reactionId };
      }
      // P1-7: focus suppresses ambient reactions only; tool completions pass.
      if (isFocusSuppressed() && FOCUS_SUPPRESSED_REACTIONS.has(reactionId)) {
        return { accepted: false, suppressed: true, reason: 'focus', coalesced: false, sayAllowed: false, reaction: reactionId };
      }
      // P1-8 unified wake policy: hourly chime never wakes a napping pet and
      // is not replayed later (same rule as volume change). Explicit tool
      // completions below still wake through the 'waking' transition.
      if (reactionId === 'hourly-chime' && (internal.napPhase === 'entering' || internal.napPhase === 'sleeping')) {
        return { accepted: false, suppressed: true, reason: 'nap', coalesced: false, sayAllowed: false, reaction: reactionId };
      }
      const defs = actions.reactions[reactionId];
      if (!defs) return { accepted: false, ignored: true };

      const now = internal.elapsedTime;
      const lastEmit = eventLastEmitAt[eventName];
      const withinCooldown = lastEmit !== undefined && (now - lastEmit) < cooldownSec;

      // If same reaction is currently in stop phase, same-priority cannot interrupt stop
      if (slots.body.active && slots.body.priority === PRIORITIES.P2 && slots.body.phase === 'stop') {
        return { accepted: false, suppressed: false, coalesced: true, sayAllowed: false, reaction: reactionId };
      }

      if (withinCooldown) {
        // Coalesce repeat trigger: refresh active same-reaction loop gently, suppress duplicate speech/particles
        if (slots.body.active && slots.body.id === defs.body.id && slots.body.phase === 'loop') {
          slots.body.phaseElapsed = Math.min(slots.body.phaseElapsed, slots.body.loopDur * 0.35);
          if (slots.appendage.active && slots.appendage.id === defs.appendage.id) {
            slots.appendage.phaseElapsed = slots.body.phaseElapsed;
          }
          if (slots.face.active && slots.face.id === defs.face.id) {
            slots.face.phaseElapsed = slots.body.phaseElapsed;
          }
        }
        return { accepted: false, suppressed: false, coalesced: true, sayAllowed: false, reaction: reactionId };
      }

      // If a different P2 reaction is active in start/loop (not stop), clear it so the new tool event responds cleanly
      const layersToReplace = ['body', 'appendage', 'face', 'fx'];
      for (let i = 0; i < layersToReplace.length; i++) {
        const s = slots[layersToReplace[i]];
        if (s.active && s.priority === PRIORITIES.P2 && s.id !== defs[layersToReplace[i]].id) {
          if (s.phase === 'stop') {
            return { accepted: false, suppressed: false, coalesced: false, sayAllowed: false, reaction: reactionId };
          }
        }
      }
      for (let i = 0; i < layersToReplace.length; i++) {
        const s = slots[layersToReplace[i]];
        if (s.active && s.priority === PRIORITIES.P2 && s.id !== defs[layersToReplace[i]].id && s.phase !== 'stop') {
          clearSlot(s);
        }
      }

      // Wake through the waking transition if napping when an explicit tool
      // event fires: reaction plays over the wake stretch instead of the
      // nap state being cleared instantly (no pillow -> cup teleport).
      if (internal.napPhase === 'entering' || internal.napPhase === 'sleeping') {
        internal.napPhase = 'waking';
        internal.napElapsed = 0;
        triggerHatImpulse(0.55, Boolean(payload && payload.reducedMotion));
      }

      const okBody = startAction(defs.body, { allowRefresh: true });
      const okApp = startAction(defs.appendage, { allowRefresh: true });
      const okFace = startAction(defs.face, { allowRefresh: true });
      startAction(defs.fx, { allowRefresh: true });

      const accepted = okBody || okApp || okFace;
      if (!accepted) {
        return { accepted: false, suppressed: false, coalesced: false, sayAllowed: false, reaction: reactionId };
      }

      eventLastEmitAt[eventName] = now;
      const lastSay = eventLastSayAt[eventName];
      const sayCooldown = (payload && Number.isFinite(payload.sayCooldownSec)) ? payload.sayCooldownSec : cfg.sayCooldownSec;
      const sayAllowed = lastSay === undefined || (now - lastSay) >= sayCooldown;
      if (sayAllowed) {
        eventLastSayAt[eventName] = now;
      }

      if (reactionId === 'pomodoro-done' || reactionId === 'todo-done') {
        triggerHatImpulse(reactionId === 'pomodoro-done' ? 0.6 : 0.45, Boolean(payload && payload.reducedMotion));
      }

      return { accepted: true, suppressed: false, coalesced: false, sayAllowed, reaction: reactionId };
    }

    function handleLoadingStart(payload) {
      if (isP0Suppressed()) {
        return { accepted: false, suppressed: true, reaction: 'loading' };
      }
      // A sleeping pet does not spin a loading indicator; the matching
      // loading.end then no-ops. Waking/awake pets show it normally.
      if (internal.napPhase === 'entering' || internal.napPhase === 'sleeping') {
        return { accepted: false, suppressed: true, reason: 'nap', reaction: 'loading' };
      }
      const defs = actions.reactions.loading;
      if (slots.body.active && slots.body.id === defs.body.id && slots.body.phase !== 'stop') {
        return { accepted: true, coalesced: true, reaction: 'loading' };
      }
      const okBody = startAction(defs.body, { allowRefresh: true });
      const okApp = startAction(defs.appendage, { allowRefresh: true });
      const okFace = startAction(defs.face, { allowRefresh: true });
      startAction(defs.fx, { allowRefresh: true });
      return { accepted: okBody || okApp || okFace, coalesced: false, reaction: 'loading' };
    }

    function handleLoadingEnd() {
      const defs = actions.reactions.loading;
      const s1 = stopActionById('body', defs.body.id);
      const s2 = stopActionById('appendage', defs.appendage.id);
      const s3 = stopActionById('face', defs.face.id);
      const s4 = stopActionById('fx', defs.fx.id);
      return { accepted: s1 || s2 || s3 || s4, reaction: 'loading' };
    }

    function handleIdleVariant(payload) {
      if (isP0Suppressed() || isFocusSuppressed() || internal.isLifted || internal.napPhase !== 'awake') {
        return { accepted: false, variant: '' };
      }
      const p = payload || {};
      const variantId = (typeof p.variant === 'string' && actions.idleVariants[p.variant])
        ? p.variant
        : pickIdleVariant({
            hour: p.hour,
            lastVariant: internal.lastIdleVariant,
            rng: p.rng
          });
      const defs = actions.idleVariants[variantId];
      if (!defs) return { accepted: false, variant: '' };

      // Do not disturb active P1/P2 or another active P3 body/appendage/face action
      if (slots.body.active || slots.appendage.active) {
        return { accepted: false, variant: '' };
      }
      if (slots.face.active && slots.face.id !== 'gaze') {
        return { accepted: false, variant: '' };
      }
      // If gaze is currently active, let cursor gaze hold priority so we don't yank eyes away from cursor
      if (slots.face.active && slots.face.id === 'gaze') {
        return { accepted: false, variant: '' };
      }

      const okBody = startAction(defs.body);
      const okApp = startAction(defs.appendage);
      const okFace = startAction(defs.face);
      if (okBody || okApp || okFace) {
        internal.lastIdleVariant = variantId;
        internal.idleVariantCooldown = cfg.idleVariantCooldownSec;
        return { accepted: true, variant: variantId };
      }
      return { accepted: false, variant: '' };
    }

    function canTryIdleVariant(idleSec) {
      if (isP0Suppressed() || isFocusSuppressed() || internal.isLifted || internal.napPhase !== 'awake') return false;
      if ((Number(idleSec) || 0) < cfg.idleVariantMinIdleSec) return false;
      if (internal.idleVariantCooldown > 0) return false;
      if (slots.body.active || slots.appendage.active || slots.face.active) return false;
      return true;
    }

    function tryTriggerIdleVariant(opts) {
      const o = opts || {};
      if (!canTryIdleVariant(o.idleSec)) {
        return { accepted: false, variant: '' };
      }
      return handleIdleVariant(o);
    }

    function handlePoke(payload) {
      if (isP0Suppressed() || internal.isLifted) {
        return { accepted: false, tapCount: internal.tapCount, enteredLoop: false, annoyedTriggered: false, pawSide: internal.pawSide, wokeFromNap: false };
      }

      const appSlot = slots.appendage;
      if (appSlot.active && appSlot.priority === PRIORITIES.P1 && appSlot.phase === 'stop') {
        return { accepted: false, tapCount: internal.tapCount, enteredLoop: false, annoyedTriggered: false, pawSide: internal.pawSide, wokeFromNap: false };
      }

      // If poked while napping, trigger smooth waking transition instead of teleporting to idle
      let wokeFromNap = false;
      if (internal.napPhase === 'sleeping' || internal.napPhase === 'entering') {
        handleNapWake({ reducedMotion: Boolean(payload && payload.reducedMotion) });
        wokeFromNap = true;
      }

      const withinWindow = internal.timeSinceLastPoke <= cfg.tapWindowSec;
      internal.tapCount = withinWindow ? (internal.tapCount + 1) : 1;
      internal.timeSinceLastPoke = 0;
      internal.pawSide = internal.pawSide >= 0 ? -1 : 1;

      const wasLoop = internal.tapInLoop;
      if (internal.tapCount >= cfg.tapLoopThreshold) {
        internal.tapInLoop = true;
      }

      let annoyedTriggered = false;
      if (internal.tapCount >= cfg.tapAnnoyedThreshold) {
        internal.annoyedLevel = 1;
        if (!internal.annoyedSignaled) {
          internal.annoyedSignaled = true;
          annoyedTriggered = true;
        }
      }

      const loopDur = internal.tapInLoop ? Infinity : 0.12;
      const stopDur = internal.tapInLoop ? 0.16 : 0.08;
      const bodyOk = startAction(actions.tapBody, { allowRefresh: true, loopDur, stopDur });
      const appOk = startAction(actions.tapAppendage, { allowRefresh: true, loopDur, stopDur });
      const faceOk = startAction(actions.tapFace, { allowRefresh: true, loopDur, stopDur });
      startAction(actions.tapFx, { allowRefresh: true, loopDur: 0.1, stopDur: 0.06 });

      return {
        accepted: bodyOk || appOk || faceOk,
        tapCount: internal.tapCount,
        enteredLoop: !wasLoop && internal.tapInLoop,
        inLoop: internal.tapInLoop,
        annoyedTriggered,
        pawSide: internal.pawSide,
        wokeFromNap
      };
    }

    function handleLongPressStart() {
      if (isP0Suppressed()) return { accepted: false };
      if (slots.body.active && slots.body.id === 'tap-body' && slots.body.phase !== 'stop') clearSlot(slots.body);
      if (slots.appendage.active && slots.appendage.id === 'tap-appendage' && slots.appendage.phase !== 'stop') clearSlot(slots.appendage);
      if (slots.face.active && slots.face.id === 'tap-face' && slots.face.phase !== 'stop') clearSlot(slots.face);
      // Clear any lower-priority P2/P3 slots across all layers (including fx) so nothing lingers under lift
      clearAllLowerSlots(PRIORITIES.P1);
      resetStare();
      internal.tapInLoop = false;
      internal.tapCount = 0;
      internal.timeSinceLastPoke = Infinity;
      clearNapState();

      internal.isLifted = true;
      const okBody = startAction(actions.liftBody, { allowRefresh: true });
      const okApp = startAction(actions.liftAppendage, { allowRefresh: true });
      const okFace = startAction(actions.liftFace, { allowRefresh: true });
      if (!okBody && !okApp && !okFace) {
        internal.isLifted = false;
      }
      return { accepted: okBody || okApp || okFace };
    }

    function handleLongPressEnd() {
      internal.isLifted = false;
      const s1 = stopActionById('body', 'lift-body');
      const s2 = stopActionById('appendage', 'lift-appendage');
      const s3 = stopActionById('face', 'lift-face');
      return { accepted: s1 || s2 || s3 };
    }

    function handleCursorNear(payload) {
      if (isP0Suppressed() || !payload) {
        return { accepted: false };
      }
      // P1-7: no gaze tracking / stare dwell during focus.
      if (isFocusSuppressed()) {
        handleCursorAway();
        return { accepted: false, suppressed: true, reason: 'focus' };
      }
      const reduced = Boolean(payload.reducedMotion);
      const target = computeGazeTarget(payload.dx, payload.dy, cfg.gazeRadius, reduced, cfg.gazeDeadzone);
      if (!target.inRange) {
        return handleCursorAway();
      }
      internal.gazeInRange = true;
      internal.gazeTargetX = target.x;
      internal.gazeTargetY = target.y;
      internal.cursorDx = Number(payload.dx) || 0;
      internal.cursorDy = Number(payload.dy) || 0;
      if (payload.speed !== undefined && Number.isFinite(Number(payload.speed))) {
        internal.cursorHasSpeed = true;
        internal.cursorSpeed = Math.max(0, Number(payload.speed));
        if (internal.cursorSpeed > cfg.stareResetSpeedPx) {
          resetStare();
        }
      } else {
        internal.cursorHasSpeed = false;
        internal.cursorSpeed = 0;
      }
      const ok = startAction(actions.gaze, { allowRefresh: true });
      return { accepted: ok, targetX: target.x, targetY: target.y };
    }

    function handleCursorAway() {
      internal.gazeInRange = false;
      internal.gazeTargetX = 0;
      internal.gazeTargetY = 0;
      internal.cursorHasSpeed = false;
      internal.cursorSpeed = 0;
      resetStare();
      const faceSlot = slots.face;
      if (faceSlot.active && faceSlot.id === 'gaze' && faceSlot.phase !== 'stop') {
        enterPhase(faceSlot, 'stop');
        return { accepted: true };
      }
      return { accepted: false };
    }

    function handleDodge(payload) {
      if (
        isP0Suppressed() ||
        isFocusSuppressed() ||
        internal.isLifted ||
        internal.napPhase !== 'awake' ||
        internal.gesture.state !== 'idle'
      ) {
        return { accepted: false, suppressed: true };
      }
      if (internal.dodgeCooldown > 0) {
        return { accepted: false, cooldown: true };
      }
      // P1.5 never interrupts P0 or P1 direct interactions, and cannot interrupt an active P1.5 stop phase
      for (let i = 0; i < LAYERS.length; i++) {
        const s = slots[LAYERS[i]];
        if (!s.active) continue;
        if (s.priority < PRIORITIES.P1_5) {
          return { accepted: false, blockedByPriority: true };
        }
        if (s.priority === PRIORITIES.P1_5) {
          return { accepted: false, blockedByPriority: true };
        }
      }

      const p = payload || {};
      const evalRes = evaluateDodge({
        cursorX: p.cursorX,
        cursorY: p.cursorY,
        cursorVx: p.cursorVx,
        cursorVy: p.cursorVy,
        petX: p.petX,
        petY: p.petY,
        windowWidth: p.windowWidth,
        marginPx: p.marginPx !== undefined ? p.marginPx : cfg.dodgeMarginPx,
        speedThreshold: cfg.dodgeSpeedThresholdPx,
        triggerDist: cfg.dodgeTriggerDistPx,
        approachCosMin: cfg.dodgeApproachCosMin,
        stepMin: cfg.dodgeStepMinPx,
        stepMax: cfg.dodgeStepMaxPx,
        reducedMotion: Boolean(p.reducedMotion)
      });
      if (!evalRes.trigger) {
        return { accepted: false, reason: 'threshold', evalRes };
      }

      resetStare();
      const okLoco = startAction(actions.dodge.locomotion);
      const okBody = startAction(actions.dodge.body);
      const okApp = startAction(actions.dodge.appendage);
      const okFace = startAction(actions.dodge.face);
      startAction(actions.dodge.fx);
      if (!okLoco && !okBody && !okApp && !okFace) {
        return { accepted: false };
      }

      internal.dodgeCooldown = cfg.dodgeCooldownSec;
      internal.dodgeDir = evalRes.awayDir;
      triggerHatImpulse(0.68, Boolean(p.reducedMotion));
      return {
        accepted: true,
        awayDir: evalRes.awayDir,
        targetX: evalRes.targetX,
        deltaX: evalRes.deltaX,
        speed: evalRes.speed,
        dist: evalRes.dist
      };
    }

    function handleVolumeChange(payload) {
      if (isP0Suppressed() || isFocusSuppressed() || internal.isLifted) {
        return { accepted: false, suppressed: true, coalesced: false, sayAllowed: false, reaction: 'volume-change' };
      }
      // Do not wake a sleeping pet just because system volume was adjusted
      if (internal.napPhase === 'entering' || internal.napPhase === 'sleeping') {
        return { accepted: false, suppressed: true, reason: 'nap', coalesced: false, sayAllowed: false, reaction: 'volume-change' };
      }
      return handleToolReaction('sys.volume.change', 'volume-change', cfg.volumeCooldownSec, payload);
    }

    function handleNearbyPat(payload) {
      if (
        isP0Suppressed() ||
        isFocusSuppressed() ||
        internal.isLifted ||
        internal.napPhase !== 'awake' ||
        internal.gesture.state !== 'idle'
      ) {
        return { accepted: false, suppressed: true, reaction: 'paw-pat' };
      }
      // Never interrupt P1 direct interaction or P1.5 dodge
      if (slots.body.active && slots.body.priority < PRIORITIES.P2) {
        return { accepted: false, blockedByPriority: true, reaction: 'paw-pat' };
      }
      const p = payload || {};
      const patDir = Number(p.dx) < 0 ? -1 : 1;
      const res = handleToolReaction('cursor.nearby.pat', 'paw-pat', cfg.pawPatCooldownSec, p);
      if (res && res.accepted) {
        internal.patDir = patDir;
        res.patDir = patDir;
      }
      return res;
    }

    // Event bus: maps named events to layer actions; unknown events are safely ignored.
    function emit(name, payload) {
      if (typeof name !== 'string' || !name) return { accepted: false, ignored: true };
      switch (name) {
        case 'pet.poke':
          return handlePoke(payload);
        case 'pet.longpress.start':
          return handleLongPressStart(payload);
        case 'pet.longpress.end':
          return handleLongPressEnd(payload);
        case 'cursor.near':
          return handleCursorNear(payload);
        case 'cursor.away':
          return handleCursorAway(payload);
        case 'cursor.dodge':
          return handleDodge(payload);
        case 'cursor.nearby.pat':
          return handleNearbyPat(payload);
        case 'sys.chime.hour':
          return handleToolReaction(name, 'hourly-chime', cfg.chimeCooldownSec, payload);
        case 'sys.volume.change':
          return handleVolumeChange(payload);
        case 'tool.pomodoro.done':
          return handleToolReaction(name, 'pomodoro-done', cfg.pomodoroCooldownSec, payload);
        case 'tool.water.remind':
          return handleToolReaction(name, 'water-remind', cfg.waterRemindCooldownSec, payload);
        case 'tool.water.done':
          return handleToolReaction(name, 'water-done', cfg.waterDoneCooldownSec, payload);
        case 'tool.todo.done':
          return handleToolReaction(name, 'todo-done', cfg.todoDoneCooldownSec, payload);
        case 'pet.loading.start':
          return handleLoadingStart(payload);
        case 'pet.loading.end':
          return handleLoadingEnd();
        case 'pet.nap.start':
          return handleNapStart(payload);
        case 'pet.nap.wake':
          return handleNapWake(payload);
        case 'pet.idle.variant':
          return handleIdleVariant(payload);
        case 'pet.hat.impulse':
          return triggerHatImpulse(payload && payload.strength, Boolean(payload && payload.reducedMotion));
        case 'pet.drag.start':
          p0Locks.drag = true;
          applyP0Suppression(false);
          return { accepted: true };
        case 'pet.drag.end':
          p0Locks.drag = false;
          return { accepted: true };
        case 'sys.quiet.on':
          p0Locks.quiet = true;
          applyP0Suppression(true);
          return { accepted: true };
        case 'sys.quiet.off':
          p0Locks.quiet = false;
          return { accepted: true };
        case 'sys.thunderbolt.on':
          p0Locks.thunderbolt = true;
          applyP0Suppression(false);
          return { accepted: true };
        case 'sys.thunderbolt.off':
          p0Locks.thunderbolt = false;
          return { accepted: true };
        case 'sys.pause.on':
          p0Locks.pause = true;
          applyP0Suppression(false);
          return { accepted: true };
        case 'sys.pause.off':
          p0Locks.pause = false;
          return { accepted: true };
        case 'sys.focus.on':
          p0Locks.focus = true;
          clearFocusAmbientSlots();
          return { accepted: true };
        case 'sys.focus.off':
          p0Locks.focus = false;
          return { accepted: true };
        default:
          return { accepted: false, ignored: true };
      }
    }

    function pointerDown(x, y) {
      const g = internal.gesture;
      // P0-1 deadlock guard: a second pointerDown (lost mouseup during drag/lift,
      // pen+mouse dual device) must first terminate the previous gesture so its
      // P0 drag lock / lift slot is released instead of leaking forever.
      if (g.state !== 'idle') pointerCancel();
      g.state = 'pending';
      g.elapsed = 0;
      g.startX = Number(x) || 0;
      g.startY = Number(y) || 0;
      g.lastX = g.startX;
      g.lastY = g.startY;
      return g.state;
    }

    function pointerMove(x, y) {
      const g = internal.gesture;
      g.lastX = Number(x) || 0;
      g.lastY = Number(y) || 0;
      if (g.state === 'pending') {
        const dist = Math.hypot(g.lastX - g.startX, g.lastY - g.startY);
        if (dist >= cfg.dragMoveThresholdPx) {
          g.state = 'drag';
          emit('pet.drag.start');
          return { transition: 'drag', state: 'drag' };
        }
      }
      return { transition: null, state: g.state };
    }

    function stepGesture(dt, opts) {
      const g = internal.gesture;
      if (g.state !== 'pending') return { transition: null, state: g.state };
      const allowLift = !isP0Suppressed() && !(opts && opts.blockLift);
      g.elapsed += dt;
      if (allowLift && g.elapsed >= cfg.longPressDelaySec) {
        const dist = Math.hypot(g.lastX - g.startX, g.lastY - g.startY);
        if (dist < cfg.dragMoveThresholdPx) {
          g.state = 'lifted';
          emit('pet.longpress.start');
          return { transition: 'lifted', state: 'lifted' };
        }
      }
      return { transition: null, state: g.state };
    }

    function pointerUp(opts) {
      const g = internal.gesture;
      const prev = g.state;
      g.state = 'idle';
      g.elapsed = 0;
      if (prev === 'pending') {
        const res = (opts && opts.skipPoke) ? { accepted: false } : emit('pet.poke', opts);
        return { outcome: 'poke', pokeResult: res };
      }
      if (prev === 'drag') {
        emit('pet.drag.end');
        return { outcome: 'drag' };
      }
      if (prev === 'lifted') {
        emit('pet.longpress.end');
        return { outcome: 'lifted' };
      }
      return { outcome: 'none' };
    }

    function pointerCancel() {
      const g = internal.gesture;
      const prev = g.state;
      g.state = 'idle';
      g.elapsed = 0;
      if (prev === 'drag') {
        emit('pet.drag.end');
      } else if (prev === 'lifted') {
        emit('pet.longpress.end');
      }
      return prev;
    }

    function getGestureState() {
      return internal.gesture.state;
    }

    // Advance all active layer slots & timers and compute the merged pose object (in-place)
    function tick(rawDt, context) {
      const dt = Math.max(0, Math.min(0.25, Number(rawDt) || 0));
      const ctx = context || {};
      const reduced = Boolean(ctx.reducedMotion);
      internal.elapsedTime += dt;

      if (internal.idleVariantCooldown > 0) {
        internal.idleVariantCooldown = Math.max(0, internal.idleVariantCooldown - dt);
      }
      if (internal.dodgeCooldown > 0) {
        internal.dodgeCooldown = Math.max(0, internal.dodgeCooldown - dt);
      }
      if (internal.stareApproachCooldown > 0) {
        internal.stareApproachCooldown = Math.max(0, internal.stareApproachCooldown - dt);
      }

      if (isP0Suppressed()) {
        resetPoseToNeutral();
        if (p0Locks.drag) {
          // Even during drag P0, keep tail tucked gently so drag feels expressive
          pose.tailMood = 'tucked';
          pose.tailTuck = reduced ? 1 : 2;
          pose.tailSeg0Y = 1;
          pose.tailSeg1Y = 2;
          pose.tailSeg2Y = reduced ? 2 : 3;
        } else if (p0Locks.quiet && internal.napPhase !== 'awake') {
          pose.napPhase = internal.napPhase;
          pose.napProgress = internal.napPhase === 'sleeping' ? 1 : 0;
          if (internal.napPhase === 'sleeping') pose.hatMode = 'pillow';
        }
        return pose;
      }

      // 1. Advance gesture timer if pending long-press
      if (internal.gesture.state === 'pending') {
        stepGesture(dt, ctx);
      }

      // 1b. If pet leaves idle for walk/eat/petted/salute/dance, clear P3 idle variants immediately
      if (ctx.petState && ctx.petState !== 'idle') {
        for (let i = 0; i < LAYERS.length; i++) {
          const s = slots[LAYERS[i]];
          if (s.active && s.priority === PRIORITIES.P3 && s.id.indexOf('idle-') === 0) {
            clearSlot(s);
          }
        }
      }

      // 2. Advance nap transition state machine
      if (internal.napPhase === 'entering') {
        internal.napElapsed += dt;
        if (internal.napElapsed >= cfg.napEnterDur) {
          internal.napPhase = 'sleeping';
          internal.napElapsed = 0;
        }
      } else if (internal.napPhase === 'waking') {
        internal.napElapsed += dt;
        if (internal.napElapsed >= cfg.napWakeDur) {
          internal.napPhase = 'awake';
          internal.napElapsed = 0;
        }
      }

      // 3. Advance tap timers, loop oscillation, and annoyed decay
      if (Number.isFinite(internal.timeSinceLastPoke)) {
        internal.timeSinceLastPoke += dt;
      }

      if (internal.tapInLoop) {
        const freq = getTapFreq(reduced);
        const prevCycle = Math.floor(internal.tapPhase);
        internal.tapPhase += freq * dt;
        const nextCycle = Math.floor(internal.tapPhase);
        if (nextCycle > prevCycle) {
          internal.pawSide = internal.pawSide >= 0 ? -1 : 1;
        }
        if (internal.timeSinceLastPoke >= cfg.tapStopIdleSec) {
          internal.tapInLoop = false;
          stopActionById('body', 'tap-body');
          stopActionById('appendage', 'tap-appendage');
          stopActionById('face', 'tap-face');
          stopActionById('fx', 'tap-fx');
        }
      }

      const tapSlotActive =
        (slots.body.active && slots.body.id === 'tap-body') ||
        (slots.appendage.active && slots.appendage.id === 'tap-appendage');

      if (!tapSlotActive && internal.timeSinceLastPoke > cfg.tapWindowSec) {
        internal.tapCount = 0;
        internal.annoyedSignaled = false;
      }

      if (internal.annoyedLevel > 0 && internal.timeSinceLastPoke > cfg.tapWindowSec) {
        internal.annoyedLevel = Math.max(0, internal.annoyedLevel - cfg.annoyedDecayRate * dt);
      }

      // 4. Advance continuous gaze toward target & stare dwell state machine
      const faceSlot = slots.face;
      const gazeActive = faceSlot.active && faceSlot.id === 'gaze';
      if (gazeActive) {
        const maxDelta = cfg.gazeSpeed * dt;
        const tx = faceSlot.phase === 'stop' ? 0 : internal.gazeTargetX;
        const ty = faceSlot.phase === 'stop' ? 0 : internal.gazeTargetY;
        internal.gazeCurX = moveToward(internal.gazeCurX, tx, maxDelta);
        internal.gazeCurY = moveToward(internal.gazeCurY, ty, maxDelta);
      } else {
        internal.gazeCurX = 0;
        internal.gazeCurY = 0;
      }

      const stareEligible =
        gazeActive &&
        faceSlot.phase !== 'stop' &&
        internal.gazeInRange &&
        internal.cursorHasSpeed &&
        !internal.isLifted &&
        internal.napPhase === 'awake' &&
        internal.gesture.state === 'idle' &&
        !slots.body.active &&
        (!ctx.petState || ctx.petState === 'idle');

      if (stareEligible) {
        if (internal.cursorSpeed > cfg.stareResetSpeedPx) {
          resetStare();
        } else if (internal.cursorSpeed <= cfg.stareSpeedMaxPx) {
          internal.stareTimer += dt;
          if (internal.stareTimer < cfg.stareTiltDelaySec) {
            internal.starePhase = 'dwell';
          } else if (internal.stareTimer < cfg.stareTiltDelaySec + cfg.stareApproachDelaySec) {
            internal.starePhase = 'tilt';
          } else if (
            internal.stareApproachCooldown <= 0 &&
            Math.abs(internal.cursorDx) > cfg.stareApproachMinDistPx
          ) {
            const approachDir = internal.cursorDx >= 0 ? 1 : -1;
            const maxReach = Math.max(0, Math.abs(internal.cursorDx) - cfg.stareApproachMinDistPx);
            const stepDist = Math.min(cfg.stareApproachStepPx * 2, maxReach);
            if (stepDist >= 8) {
              internal.starePhase = 'approach';
              internal.pendingApproach = { dir: approachDir, stepDist };
              internal.stareApproachCooldown = cfg.stareApproachCooldownSec;
              // Hold timer at tilt threshold so pet remains curious without immediately re-approaching
              internal.stareTimer = cfg.stareTiltDelaySec;
            } else {
              internal.starePhase = 'tilt';
            }
          } else {
            internal.starePhase = 'tilt';
          }
        }
      } else if (internal.starePhase !== 'none') {
        resetStare();
      }

      // 5. Advance hat pop damped spring (substepped for stability)
      if (Math.abs(internal.hatSpringY) > 0.005 || Math.abs(internal.hatSpringVY) > 0.01) {
        const k = reduced ? cfg.hatSpringK * 0.8 : cfg.hatSpringK;
        const c = reduced ? cfg.hatSpringC * 1.9 : cfg.hatSpringC;
        const cap = reduced ? cfg.hatPopMaxPxReduced : cfg.hatPopMaxPx;
        const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
        const h = dt / steps;
        let hy = internal.hatSpringY;
        let hv = internal.hatSpringVY;
        for (let i = 0; i < steps; i++) {
          hv += (-k * hy - c * hv) * h;
          hy += hv * h;
          if (hy < -cap) { hy = -cap; if (hv < 0) hv = 0; }
          else if (hy > 1) { hy = 1; if (hv > 0) hv = 0; }
        }
        if (Math.abs(hy) < 0.04 && Math.abs(hv) < 0.15) {
          hy = 0;
          hv = 0;
        }
        internal.hatSpringY = hy;
        internal.hatSpringVY = hv;
      }

      // 6. Advance layer slot phases (start -> loop -> stop -> idle)
      for (let i = 0; i < LAYERS.length; i++) {
        const slot = slots[LAYERS[i]];
        if (!slot.active) continue;
        slot.phaseElapsed += dt;
        if (slot.phase === 'start' && slot.phaseElapsed >= slot.startDur) {
          enterPhase(slot, 'loop');
        } else if (slot.phase === 'loop' && slot.loopDur !== Infinity && slot.phaseElapsed >= slot.loopDur) {
          enterPhase(slot, 'stop');
        } else if (slot.phase === 'stop' && slot.phaseElapsed >= slot.stopDur) {
          if (slot.id === 'gaze' && (Math.abs(internal.gazeCurX) > 0.01 || Math.abs(internal.gazeCurY) > 0.01)) {
            continue;
          }
          clearSlot(slot);
        }
      }

      // 7. Merge layer poses in deterministic layer order
      resetPoseToNeutral();
      if (slots.appendage.active && slots.appendage.id === 'tap-appendage' && slots.appendage.def) {
        slots.appendage.def.producePose(slots.appendage, pose, ctx, internal);
      }
      if (slots.locomotion.active && slots.locomotion.def) {
        slots.locomotion.def.producePose(slots.locomotion, pose, ctx, internal);
      }
      if (slots.body.active && slots.body.def) {
        slots.body.def.producePose(slots.body, pose, ctx, internal);
      }
      if (slots.appendage.active && slots.appendage.id !== 'tap-appendage' && slots.appendage.def) {
        slots.appendage.def.producePose(slots.appendage, pose, ctx, internal);
      }
      if (slots.face.active && slots.face.def) {
        slots.face.def.producePose(slots.face, pose, ctx, internal);
      }
      if (slots.fx.active && slots.fx.def) {
        slots.fx.def.producePose(slots.fx, pose, ctx, internal);
      }

      if (internal.annoyedLevel > 0 && pose.lifted === 0) {
        const qAnnoyed = quantizeHalf(clamp(internal.annoyedLevel, 0, 1));
        if (qAnnoyed > pose.annoyed) pose.annoyed = qAnnoyed;
      }

      // 7b. Apply curious stare tilt & ear perk when gaze slot holds steady
      if (gazeActive && faceSlot.phase !== 'stop' && (internal.starePhase === 'tilt' || internal.starePhase === 'approach')) {
        pose.starePhase = internal.starePhase;
        pose.earPerk = 1;
        if (!reduced && pose.headTilt === 0) {
          pose.headTilt = internal.cursorDx >= 0 ? 1 : -1;
        }
      } else if (gazeActive && internal.starePhase === 'dwell') {
        pose.starePhase = 'dwell';
      }

      // 8. Apply nap transition pose (pillow hat + gentle wake stretch)
      pose.napPhase = internal.napPhase;
      if (internal.napPhase === 'entering') {
        const p = cfg.napEnterDur > 0 ? clamp(internal.napElapsed / cfg.napEnterDur, 0, 1) : 1;
        pose.napProgress = quantizeHalf(p);
        pose.hatMode = p >= 0.5 ? 'pillow' : 'normal';
      } else if (internal.napPhase === 'sleeping') {
        pose.napProgress = 1;
        pose.hatMode = 'pillow';
      } else if (internal.napPhase === 'waking') {
        const p = cfg.napWakeDur > 0 ? clamp(internal.napElapsed / cfg.napWakeDur, 0, 1) : 1;
        pose.napProgress = quantizeHalf(1 - p);
        pose.hatMode = 'normal';
        // Stretch upward during first half of waking, then shake settle
        if (!pose.squashHint) {
          const stretchEnv = Math.sin(clamp(p / 0.65, 0, 1) * Math.PI);
          const amt = (reduced ? 0.04 : 0.12) * stretchEnv;
          if (amt > 0.005) {
            internal.squashHintObj.x = clamp(1 - amt * 0.65, 0.9, 1.12);
            internal.squashHintObj.y = clamp(1 + amt, 0.9, 1.14);
            pose.squashHint = internal.squashHintObj;
          }
        }
        // Subtle 1px fur/hat shake in second half of waking
        if (!reduced && p >= 0.55 && p < 0.92) {
          const shakeStep = Math.floor((p - 0.55) * 26) % 2;
          pose.hatOffsetX = shakeStep === 0 ? 1 : -1;
        }
      }

      // 9. Hat pop spring output (quantized integer pixels; suppressed while lifted/pillow)
      if (pose.lifted === 0 && pose.hatMode === 'normal') {
        pose.hatPopY = quantizeInt(internal.hatSpringY);
      } else {
        pose.hatPopY = 0;
      }

      // 10. Tail emotion state machine & 3-segment chain lag (quantized integer pixels)
      tailSignals.lifted = pose.lifted > 0;
      tailSignals.dragging = Boolean(ctx.petState === 'drag');
      tailSignals.annoyed = pose.annoyed;
      tailSignals.reaction = pose.reaction;
      tailSignals.petState = ctx.petState || 'idle';
      tailSignals.idleVariant = pose.idleVariant;
      tailSignals.gazeActive = gazeActive && (pose.gazeX !== 0 || pose.gazeY !== 0);
      tailSignals.napPhase = internal.napPhase;

      const mood = resolveTailMood(tailSignals);
      internal.tailMood = mood;
      const tailParams = getTailMoodParams(mood, reduced);
      internal.tailWavePhase += dt * tailParams.freq;
      if (internal.tailWavePhase > 1e6) internal.tailWavePhase %= (Math.PI * 2);

      const waveRoot = Math.sin(internal.tailWavePhase) * tailParams.amp + tailParams.droopY;
      stepTailChain(internal.tailChain, waveRoot, tailParams.tipHookY, dt, ctx.vx || 0);

      pose.tailMood = mood;
      pose.tailSeg0Y = quantizeInt(internal.tailChain.y0);
      pose.tailSeg1Y = quantizeInt(internal.tailChain.y1);
      pose.tailSeg2Y = quantizeInt(internal.tailChain.y2);
      pose.tailTipHook = quantizeInt(tailParams.tipHookY);
      pose.tailTuck = quantizeInt(tailParams.tuckX);

      return pose;
    }

    // Returns true only when full 60fps is needed (keeps idle 10fps / nap 5fps intact otherwise)
    function needsFullFrame() {
      if (isP0Suppressed()) return false;
      if (internal.gesture.state === 'pending' || internal.gesture.state === 'lifted') return true;
      if (internal.napPhase === 'entering' || internal.napPhase === 'waking') return true;
      if (Math.abs(internal.hatSpringY) > 0.04 || Math.abs(internal.hatSpringVY) > 0.15) return true;
      for (let i = 0; i < LAYERS.length; i++) {
        const slot = slots[LAYERS[i]];
        if (!slot.active) continue;
        if (slot.id === 'gaze') {
          const tx = slot.phase === 'stop' ? 0 : internal.gazeTargetX;
          const ty = slot.phase === 'stop' ? 0 : internal.gazeTargetY;
          if (Math.abs(internal.gazeCurX - tx) > 0.001 || Math.abs(internal.gazeCurY - ty) > 0.001) {
            return true;
          }
          if (slot.phase === 'start' || slot.phase === 'stop') return true;
          continue;
        }
        return true;
      }
      return false;
    }

    function getSlot(layer) {
      const s = slots[layer];
      if (!s) return null;
      return {
        layer: s.layer,
        active: s.active,
        id: s.id,
        priority: s.priority,
        phase: s.phase,
        phaseElapsed: s.phaseElapsed
      };
    }

    function consumePendingApproach() {
      const req = internal.pendingApproach;
      internal.pendingApproach = null;
      return req;
    }

    function getDebugState() {
      return {
        suppressed: isP0Suppressed(),
        p0Locks: Object.assign({}, p0Locks),
        elapsedTime: internal.elapsedTime,
        tapCount: internal.tapCount,
        tapInLoop: internal.tapInLoop,
        annoyedLevel: internal.annoyedLevel,
        isLifted: internal.isLifted,
        gestureState: internal.gesture.state,
        gazeCurX: internal.gazeCurX,
        gazeCurY: internal.gazeCurY,
        gazeTargetX: internal.gazeTargetX,
        gazeTargetY: internal.gazeTargetY,
        napPhase: internal.napPhase,
        napElapsed: internal.napElapsed,
        lastIdleVariant: internal.lastIdleVariant,
        idleVariantCooldown: internal.idleVariantCooldown,
        hatSpringY: internal.hatSpringY,
        hatSpringVY: internal.hatSpringVY,
        tailMood: internal.tailMood,
        dodgeCooldown: internal.dodgeCooldown,
        starePhase: internal.starePhase,
        stareTimer: internal.stareTimer
      };
    }

    return {
      pose,
      config: cfg,
      emit,
      tick,
      startAction,
      stopActionById,
      canTryIdleVariant,
      tryTriggerIdleVariant,
      consumePendingApproach,
      needsFullFrame,
      pointerDown,
      pointerMove,
      stepGesture,
      pointerUp,
      pointerCancel,
      getGestureState,
      getTapFreq,
      getSlot,
      getDebugState,
      isSuppressed: isP0Suppressed,
      isFocusSuppressed
    };
  }

  return {
    LAYERS,
    PRIORITIES,
    IDLE_VARIANTS,
    TAIL_MOODS,
    NAP_PHASES,
    DEFAULT_CONFIG,
    quantizeHalf,
    quantizeInt,
    computeGazeTarget,
    evaluateDodge,
    computeMsUntilNextHour,
    detectNearbyClickHeuristic,
    getIdleVariantWeight,
    pickIdleVariant,
    resolveTailMood,
    getTailMoodParams,
    stepTailChain,
    createActionDirector
  };
});
