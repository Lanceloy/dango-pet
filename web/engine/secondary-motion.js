// secondary-motion.js — R2 follow-through spring chains + unified easing.
//
// One material rule for motion: every appendage (ears / hat / scarf tail /
// ringed tail) is a damped spring chain driven by the body, never a binary
// or integer-stepped pose value. Segment i follows segment i-1 with a lower
// natural frequency, so motion arrives late and settles soft — the lag IS
// the follow-through. All tunables live in CONFIG below; nothing else in
// the codebase hard-codes spring numbers.
//
// Units: offsets are in sprite-grid pixels (cowboy grid 40, drawn x4, so
// 0.25 grid px = 1 screen px). Rotation is radians. Times are seconds.
// Reduced-motion: amplitude scaled, damping raised (no overshoot wobble),
// walk/breath sway nearly frozen — retained from earlier rounds.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.secondaryMotion = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const CONFIG = {
    // Unified transition easing (seconds). One family everywhere:
    // start = easeOutCubic, stop = easeInOutCubic, loops = cosine wave.
    ease: {
      startDur: 0.22,   // action enter
      stopDur: 0.26,    // action exit (slightly longer: soft landing)
      faceDur: 0.16,    // ear perk / mouth / brow
      gazeDur: 0.18     // pupil + head tilt settle
    },
    // Spring chains. omega = natural frequency rad/s, zeta = damping ratio.
    // Lower omega per segment => visible per-segment lag (~40-90ms).
    ear:   { omega: 26, zeta: 0.42, clamp: 1.1, asym: 0.82 }, // R ear slower
    hat:   { omega: 17, zeta: 0.38, clampX: 1.6, clampY: 2.2, clampRot: 0.09 },
    scarf: { omega: [18, 14, 10.5], zeta: 0.45, clamp: 2.4 },
    tail:  { omega: [16, 12, 9], zeta: 0.42, clamp: 3.2 },
    // Lazy profile (orange cat / spritesheet whole-body lag): slower,
    // smaller, more damped — she cannot be bothered.
    lazy: { ampScale: 0.62, omegaScale: 0.72, zetaAdd: 0.18 },
    reduced: { ampScale: 0.3, zetaAdd: 0.55, swayScale: 0.15 },
    // Body excitation gains: how strongly body accel/velocity drags parts.
    drive: {
      accelToOffset: 0.0016,  // grid px per (px/s^2), clamped by part clamp
      velToDrag: 0.0022,      // grid px per (px/s) horizontal drag (scarf/tail)
      walkBobAmp: 0.55,       // grid px vertical bob while walking
      walkSwayAmp: 0.35,      // grid px horizontal sway while walking
      breathAmp: 0.22,        // grid px idle breathing rise
      breathHz: 0.42,         // ~2.4s per breath (calm, not panting)
      napBreathHz: 0.26
    },
    blink: { closeDur: 0.09, holdDur: 0.04, openDur: 0.13 },
    substepHz: 120,
    maxDt: 0.25,
    snapPos: 0.004,   // grid px; below this + low velocity => exact rest
    snapVel: 0.02
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function finite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  // ---- Unified easing family -------------------------------------------
  function easeOutCubic(p) {
    const t = clamp(finite(p, 0), 0, 1);
    return 1 - Math.pow(1 - t, 3);
  }
  function easeInOutCubic(p) {
    const t = clamp(finite(p, 0), 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function smoothstep(p) {
    const t = clamp(finite(p, 0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  // Action envelope: eased 0..1 for start/stop, 1 in loop.
  // phase: 'start'|'loop'|'stop', progress: raw 0..1 within the phase
  // (for stop, progress is already 1->0 remaining fraction).
  function envelope(phase, progress) {
    if (phase === 'loop') return 1;
    // Smoothstep both ways: zero slope at both ends, so even an 80ms
    // start phase cannot jump half its range in the first frame.
    if (phase === 'start' || phase === 'stop') return smoothstep(progress);
    return 0;
  }
  // Loop wave: raised cosine 0..1, continuous derivative at both ends.
  function loopWave(elapsed, freqHz) {
    return 0.5 - 0.5 * Math.cos(finite(elapsed, 0) * finite(freqHz, 1) * Math.PI * 2);
  }
  // Exponential approach with a time constant (frame-rate independent).
  function approach(cur, target, dt, tau) {
    const t = Math.max(0.001, finite(tau, 0.1));
    const k = 1 - Math.exp(-Math.max(0, finite(dt, 0)) / t);
    return cur + (target - cur) * k;
  }

  // Continuous blink: 0 open -> 1 closed -> 0, eased both ways.
  // phaseSec is time since blink start; total = close+hold+open.
  function blinkEnvelope(phaseSec, cfg) {
    const c = cfg || CONFIG.blink;
    const t = finite(phaseSec, 0);
    if (t <= 0) return 0;
    if (t < c.closeDur) return smoothstep(t / c.closeDur);
    if (t < c.closeDur + c.holdDur) return 1;
    const openT = t - c.closeDur - c.holdDur;
    if (openT < c.openDur) return 1 - smoothstep(openT / c.openDur);
    return 0;
  }
  function blinkTotalDur(cfg) {
    const c = cfg || CONFIG.blink;
    return c.closeDur + c.holdDur + c.openDur;
  }
  // Breathing 0..1 raised sine; nap slows it down.
  function breathWave(timeSec, isNap, cfg) {
    const d = (cfg && cfg.drive) || CONFIG.drive;
    const hz = isNap ? d.napBreathHz : d.breathHz;
    return 0.5 - 0.5 * Math.cos(finite(timeSec, 0) * hz * Math.PI * 2);
  }

  // ---- Spring chain ------------------------------------------------------
  // segments: [{x,y,vx,vy}]. omegaList per segment (root first).
  function createChain(omegaList, zeta, clampAbs) {
    const segs = [];
    for (let i = 0; i < omegaList.length; i++) {
      segs.push({ x: 0, y: 0, vx: 0, vy: 0 });
    }
    return {
      segs,
      lastTx: 0,
      lastTy: 0,
      omega: omegaList.slice(),
      zeta: finite(zeta, 0.45),
      clampAbs: Math.abs(finite(clampAbs, 2)) || 2,
      // Drive root toward (tx,ty); each later segment chases the previous
      // segment's current position (plus optional per-segment sway target
      // added by caller via swayX/swayY arrays, may be null).
      step(dt, tx, ty, opts) {
        const o = opts || {};
        const amp = finite(o.ampScale, 1);
        const omegaScale = finite(o.omegaScale, 1);
        const zeta = clamp(this.zeta + finite(o.zetaAdd, 0), 0.05, 2.5);
        const cap = this.clampAbs * Math.max(0.05, amp);
        this.lastTx = finite(tx, 0) * amp;
        this.lastTy = finite(ty, 0) * amp;
        let remaining = clamp(finite(dt, 0), 0, CONFIG.maxDt);
        if (remaining <= 0) return this.segs;
        const hMax = 1 / CONFIG.substepHz;
        while (remaining > 0) {
          const h = Math.min(hMax, remaining);
          remaining -= h;
          for (let i = 0; i < this.segs.length; i++) {
            const s = this.segs[i];
            const w = Math.max(1, this.omega[i] * omegaScale);
            const k = w * w;
            const c = 2 * zeta * w;
            let gx;
            let gy;
            if (i === 0) {
              gx = tx * amp;
              gy = ty * amp;
            } else {
              const prev = this.segs[i - 1];
              gx = prev.x + (o.swayX ? finite(o.swayX[i], 0) * amp : 0);
              gy = prev.y + (o.swayY ? finite(o.swayY[i], 0) * amp : 0);
            }
            s.vx += (k * (gx - s.x) - c * s.vx) * h;
            s.vy += (k * (gy - s.y) - c * s.vy) * h;
            s.x = clamp(s.x + s.vx * h, -cap, cap);
            s.y = clamp(s.y + s.vy * h, -cap, cap);
            if (Math.abs(s.x) >= cap && Math.sign(s.vx) === Math.sign(s.x)) s.vx = 0;
            if (Math.abs(s.y) >= cap && Math.sign(s.vy) === Math.sign(s.y)) s.vy = 0;
          }
        }
        // Rest snap: kills 10fps idle micro-jitter, keeps exact zero.
        for (let i = 0; i < this.segs.length; i++) {
          const s = this.segs[i];
          const gx = i === 0 ? tx * amp : this.segs[i - 1].x;
          const gy = i === 0 ? ty * amp : this.segs[i - 1].y;
          if (Math.abs(s.x - gx) < CONFIG.snapPos && Math.abs(s.vx) < CONFIG.snapVel) { s.x = gx; s.vx = 0; }
          if (Math.abs(s.y - gy) < CONFIG.snapPos && Math.abs(s.vy) < CONFIG.snapVel) { s.y = gy; s.vy = 0; }
        }
        return this.segs;
      },
      impulse(vx, vy, segIndex) {
        const i = clamp(Math.floor(finite(segIndex, 0)), 0, this.segs.length - 1);
        this.segs[i].vx += finite(vx, 0);
        this.segs[i].vy += finite(vy, 0);
      },
      isSettled() {
        for (let i = 0; i < this.segs.length; i++) {
          const s = this.segs[i];
          if (Math.abs(s.vx) > 0.05 || Math.abs(s.vy) > 0.05) return false;
        }
        return true;
      },
      reset() {
        for (let i = 0; i < this.segs.length; i++) {
          const s = this.segs[i];
          s.x = 0; s.y = 0; s.vx = 0; s.vy = 0;
        }
      }
    };
  }

  // ---- Whole-pet secondary motion state ----------------------------------
  // step(input) -> out (reused object, grid-px offsets):
  //   earYL, earYR, earX, hatX, hatY, hatRot,
  //   scarfX[3], scarfY[3], tailX[3], tailY[3],
  //   bodySwayX, bodyBobY, breath (0..1)
  // input: { dt, vx, vy, dir, state, reducedMotion, lazy, timeSec,
  //          tailRootX, tailRootY, tailSwayY[3], earPerk (0..1),
  //          hatLift (0..1 salute/lift), quiet }
  function createSecondaryMotion(userConfig) {
    const cfg = userConfig || CONFIG;
    const earL = createChain([cfg.ear.omega], cfg.ear.zeta, cfg.ear.clamp);
    const earR = createChain([cfg.ear.omega * cfg.ear.asym], cfg.ear.zeta, cfg.ear.clamp);
    const hat = createChain([cfg.hat.omega], cfg.hat.zeta, Math.max(cfg.hat.clampX, cfg.hat.clampY));
    const scarf = createChain(cfg.scarf.omega, cfg.scarf.zeta, cfg.scarf.clamp);
    const tail = createChain(cfg.tail.omega, cfg.tail.zeta, cfg.tail.clamp);

    const out = {
      earYL: 0, earYR: 0, earX: 0,
      hatX: 0, hatY: 0, hatRot: 0,
      scarfX: [0, 0, 0], scarfY: [0, 0, 0],
      tailX: [0, 0, 0], tailY: [0, 0, 0],
      bodySwayX: 0, bodyBobY: 0, breath: 0
    };
    let prevVx = 0;
    let prevVy = 0;
    let accelX = 0;
    let accelY = 0;
    let hatRotState = { x: 0, v: 0 };
    const swayScratchX = [0, 0, 0];
    const swayScratchY = [0, 0, 0];

    function profile(reduced, lazy) {
      let amp = 1;
      let omegaScale = 1;
      let zetaAdd = 0;
      if (lazy) {
        amp *= cfg.lazy.ampScale;
        omegaScale *= cfg.lazy.omegaScale;
        zetaAdd += cfg.lazy.zetaAdd;
      }
      if (reduced) {
        amp *= cfg.reduced.ampScale;
        zetaAdd += cfg.reduced.zetaAdd;
      }
      return { ampScale: amp, omegaScale, zetaAdd };
    }

    function step(input) {
      const inp = input || {};
      const dt = clamp(finite(inp.dt, 0), 0, cfg.maxDt);
      const reduced = Boolean(inp.reducedMotion);
      const lazy = Boolean(inp.lazy);
      const prof = profile(reduced, lazy);
      const vx = finite(inp.vx, 0);
      const vy = finite(inp.vy, 0);
      const dir = inp.dir === -1 ? -1 : 1;
      const state = typeof inp.state === 'string' ? inp.state : 'idle';
      const t = finite(inp.timeSec, 0);
      const isWalk = state === 'walk';
      const isNap = state === 'nap';

      // Filtered body acceleration: the excitation every part reacts to.
      if (dt > 0.0001) {
        const rawAx = clamp((vx - prevVx) / dt, -6000, 6000);
        const rawAy = clamp((vy - prevVy) / dt, -6000, 6000);
        accelX = approach(accelX, rawAx, dt, 0.045);
        accelY = approach(accelY, rawAy, dt, 0.045);
      }
      prevVx = vx;
      prevVy = vy;

      const d = cfg.drive;
      const lagX = clamp(-accelX * d.accelToOffset - vx * d.velToDrag, -2.6, 2.6);
      const lagY = clamp(-accelY * d.accelToOffset, -2.2, 2.2);
      const walkPhase = t * 9.5 * Math.PI * 0.5;
      const walkBob = isWalk ? -Math.abs(Math.sin(walkPhase)) * d.walkBobAmp : 0;
      const walkSway = isWalk ? Math.sin(walkPhase) * d.walkSwayAmp * dir : 0;
      const breath = breathWave(t, isNap, cfg);
      const swayScale = reduced ? cfg.reduced.swayScale : 1;

      out.breath = breath;
      out.bodyBobY = (walkBob - breath * d.breathAmp * (isWalk ? 0 : 1)) * swayScale * (lazy ? 0.7 : 1);
      out.bodySwayX = walkSway * swayScale * (lazy ? 0.7 : 1);

      // Ears: perk raises them, body lag drags them; R ear a touch slower.
      const perk = clamp(finite(inp.earPerk, 0), 0, 1);
      earL.step(dt, lagX * 0.35, lagY * 0.4 - perk * 0.9 + walkBob * 0.35, prof);
      earR.step(dt, lagX * 0.35, lagY * 0.4 - perk * 0.9 + walkBob * 0.3, prof);
      out.earYL = earL.segs[0].y;
      out.earYR = earR.segs[0].y;
      out.earX = (earL.segs[0].x + earR.segs[0].x) * 0.5;

      // Hat: heaviest lag, slight rotation from horizontal lag.
      const hatLift = clamp(finite(inp.hatLift, 0), 0, 1);
      hat.step(dt,
        clamp(lagX * 0.8, -cfg.hat.clampX, cfg.hat.clampX),
        clamp(lagY * 0.85 + walkBob * 0.5 - hatLift * 1.6, -cfg.hat.clampY, cfg.hat.clampY),
        prof);
      out.hatX = hat.segs[0].x;
      out.hatY = hat.segs[0].y;
      {
        const w = cfg.hat.omega * 0.8 * prof.omegaScale;
        const zeta = clamp(cfg.hat.zeta + prof.zetaAdd, 0.05, 2.5);
        const target = clamp(-out.hatX * 0.045, -cfg.hat.clampRot, cfg.hat.clampRot);
        let remaining = dt;
        const hMax = 1 / cfg.substepHz;
        while (remaining > 0) {
          const h = Math.min(hMax, remaining);
          remaining -= h;
          hatRotState.v += (w * w * (target - hatRotState.x) - 2 * zeta * w * hatRotState.v) * h;
          hatRotState.x = clamp(hatRotState.x + hatRotState.v * h, -cfg.hat.clampRot, cfg.hat.clampRot);
        }
        out.hatRot = hatRotState.x;
      }

      // Scarf tail: trails opposite travel, segments droop + sway late.
      swayScratchX[0] = 0;
      swayScratchX[1] = lagX * 0.45;
      swayScratchX[2] = lagX * 0.7;
      swayScratchY[0] = 0;
      swayScratchY[1] = 0.35 + walkBob * 0.3;
      swayScratchY[2] = 0.55 + Math.sin(t * 3.1 - 0.9) * 0.18 * swayScale;
      scarf.step(dt, lagX * 0.55, lagY * 0.5 + walkBob * 0.4,
        { ampScale: prof.ampScale, omegaScale: prof.omegaScale, zetaAdd: prof.zetaAdd, swayX: swayScratchX, swayY: swayScratchY });
      for (let i = 0; i < 3; i++) {
        out.scarfX[i] = scarf.segs[i].x;
        out.scarfY[i] = scarf.segs[i].y;
      }

      // Tail: root target comes from the mood machine (director); the chain
      // adds lag + horizontal drag so the tip always arrives last.
      swayScratchX[0] = 0;
      swayScratchX[1] = lagX * 0.3;
      swayScratchX[2] = lagX * 0.55;
      const tailSwayY = Array.isArray(inp.tailSwayY) ? inp.tailSwayY : null;
      swayScratchY[0] = 0;
      swayScratchY[1] = tailSwayY ? finite(tailSwayY[1], 0) : 0;
      swayScratchY[2] = tailSwayY ? finite(tailSwayY[2], 0) : 0;
      tail.step(dt,
        finite(inp.tailRootX, 0) + lagX * 0.4,
        finite(inp.tailRootY, 0) + lagY * 0.35,
        { ampScale: prof.ampScale, omegaScale: prof.omegaScale, zetaAdd: prof.zetaAdd, swayX: swayScratchX, swayY: swayScratchY });
      for (let i = 0; i < 3; i++) {
        out.tailX[i] = tail.segs[i].x;
        out.tailY[i] = tail.segs[i].y;
      }
      return out;
    }

    // Landing / brake impulse: hat + ears + scarf tip kick, scaled.
    function impulse(strength, reduced, lazy) {
      const s = clamp(finite(strength, 0), 0, 1.5) *
        (reduced ? 0.35 : 1) * (lazy ? cfg.lazy.ampScale : 1);
      hat.impulse(0, -40 * s, 0);
      earL.impulse(0, -20 * s, 0);
      earR.impulse(0, -17 * s, 0);
      scarf.impulse(0, -16 * s, 2);
      tail.impulse(0, -10 * s, 2);
    }

    // Hat+ear spring energy only: tail/scarf sway is ambient and must not
    // force 60fps during idle; a landing impulse must.
    function impulseEnergy() {
      let e = 0;
      const chains = [earL, earR, hat];
      for (let i = 0; i < chains.length; i++) {
        const seg = chains[i].segs[0];
        // KE + PE proxy: velocity alone hits 0 at bounce apex (max
        // deflection) and would drop to 10fps exactly at the peak.
        e += Math.abs(seg.vx) + Math.abs(seg.vy) +
          6 * (Math.abs(seg.x - chains[i].lastTx) +
               Math.abs(seg.y - chains[i].lastTy));
      }
      return e;
    }
    function isSettled() {
      return earL.isSettled() && earR.isSettled() && hat.isSettled() &&
        scarf.isSettled() && tail.isSettled();
    }
    function reset() {
      earL.reset(); earR.reset(); hat.reset(); scarf.reset(); tail.reset();
      hatRotState = { x: 0, v: 0 };
      prevVx = 0; prevVy = 0; accelX = 0; accelY = 0;
    }

    return { step, impulse, impulseEnergy, isSettled, reset, out, config: cfg };
  }

  return {
    CONFIG,
    clamp,
    easeOutCubic,
    easeInOutCubic,
    smoothstep,
    envelope,
    loopWave,
    approach,
    blinkEnvelope,
    blinkTotalDur,
    breathWave,
    createChain,
    createSecondaryMotion
  };
});
