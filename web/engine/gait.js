// gait.js — speed-graded gait parameters for the two built-in
// companions (cycle Hz / bob / limb amplitude / lean, smoothly
// interpolated between anchors so tiers never snap the motion).
//
// Split from the deleted pseudo-rig.js (2026-12-28): the mesh
// deformation half served imported single PNGs only and was cut with
// the custom-import pipeline; the gait half drives the built-in
// characters' walk and stays. Pure UMD, zero DOM.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.gait = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Gait grading anchors: [speed px/s, leg-cycle Hz, bob grid-px,
  // limb amplitude factor, forward lean rad]. Real speeds in the engine:
  // idle stroll 66, follow amble 96, food chase 135, follow run 230.
  // Values interpolate smoothly (smoothstep) between anchors — tiers are
  // labels for humans, never a snap in the motion itself.
  const GAIT_ANCHORS = Object.freeze([
    Object.freeze([0, 0, 0, 0, 0]),
    Object.freeze([35, 1.05, 0.6, 0.42, 0.010]),
    Object.freeze([66, 1.5, 1.1, 0.68, 0.026]),
    Object.freeze([96, 1.85, 1.45, 0.85, 0.042]),
    Object.freeze([135, 2.3, 1.9, 1.0, 0.062]),
    Object.freeze([180, 2.75, 2.3, 1.12, 0.088]),
    Object.freeze([230, 3.2, 2.7, 1.26, 0.115]),
    Object.freeze([300, 3.55, 3.0, 1.36, 0.135])
  ]);

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function finite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function smoothstep(t) {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function gaitTierName(speed) {
    if (speed < 12) return 'idle';
    if (speed < 50) return 'amble';
    if (speed < 82) return 'walk';
    if (speed < 115) return 'brisk';
    if (speed < 160) return 'trot';
    if (speed < 260) return 'run';
    return 'dash';
  }

  // Continuous gait parameters for a ground speed. `blend` is a 0..1
  // locomotion intensity used to crossfade walk cycles in/out.
  function gaitForSpeed(speed, opts, out) {
    const o = opts || {};
    const g = out || {};
    const s = clamp(Math.abs(finite(speed, 0)), 0, 340);
    let i = 0;
    while (i < GAIT_ANCHORS.length - 2 && s > GAIT_ANCHORS[i + 1][0]) i++;
    const a = GAIT_ANCHORS[i];
    const b = GAIT_ANCHORS[i + 1];
    const span = Math.max(1, b[0] - a[0]);
    const t = smoothstep((s - a[0]) / span);
    const lerp = (j) => a[j] + (b[j] - a[j]) * t;
    const reduced = Boolean(o.reducedMotion);
    const lazy = Boolean(o.lazy);
    g.speed = s;
    g.tier = gaitTierName(s);
    g.freqHz = lerp(1) * (reduced ? 0.7 : 1) * (lazy ? 0.85 : 1);
    g.bobPx = lerp(2) * (reduced ? 0.45 : 1) * (lazy ? 0.8 : 1);
    g.limbAmp = lerp(3) * (reduced ? 0.45 : 1) * (lazy ? 0.78 : 1);
    g.leanRad = lerp(4) * (reduced ? 0.5 : 1);
    g.blend = clamp(s / 66, 0, 1);
    return g;
  }

  // Smoothed ground-speed tracker with a teleport guard.
  function createSpeedTracker() {
    let prevX = null;
    let smooth = 0;
    return {
      sample(x, dt) {
        if (prevX !== null && dt > 0.0005 && Number.isFinite(x)) {
          const frameDx = Math.abs(x - prevX);
          if (frameDx > 90) smooth = 0;
          else smooth += (Math.min(frameDx / dt, 420) - smooth) * 0.45;
        }
        if (Number.isFinite(x)) prevX = x;
        return smooth;
      },
      reset() { prevX = null; smooth = 0; },
      get speed() { return smooth; }
    };
  }

  // Walk frame step from integrated gait phase; -1 = use authored fps.
  function gaitFrameStep(pose, stateKey, frameCount) {
    if (stateKey !== 'walk' || !pose || !Number.isFinite(pose.gaitPhase) ||
        (Number(pose.gaitBlend) || 0) <= 0.05 || !(frameCount > 0)) return -1;
    const phase = ((pose.gaitPhase % 1) + 1) % 1;
    return Math.floor(phase * frameCount) % frameCount;
  }


  // Walk-cycle parameters from pose (angle/amp/lean).
  function gaitCycle(pose, drawW, out) {
    const g = out || {};
    g.has = Boolean(pose && Number.isFinite(pose.gaitPhase) &&
      (Number(pose.gaitBlend) || 0) > 0.05);
    g.angle = g.has ? pose.gaitPhase * Math.PI * 2 : null;
    g.ampScale = g.has ? clamp((Number(pose.gaitAmp) || 0.68) / 0.68, 0.55, 1.6) : 1;
    g.leanPx = g.has ? (Number(pose.gaitLean) || 0) * Math.max(1, finite(drawW, 160)) * 0.55 : 0;
    return g;
  }

  return {
    GAIT_ANCHORS,
    gaitForSpeed,
    gaitTierName,
    createSpeedTracker,
    gaitFrameStep,
    gaitCycle
  };
});
