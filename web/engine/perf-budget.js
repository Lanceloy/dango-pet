/**
 * perf-budget.js — R10 performance budget, single source of truth (UMD).
 *
 * Frame tiers, particle caps and cache caps used to be literals scattered
 * across pet-engine.js / sprite-renderer.js / season-env.js. The values are
 * unchanged from the pre-R10 literals; hosts now read them from here so the
 * budget can be asserted in tests (tests/r10-structure-perf.test.js) and
 * tuned in exactly one place.
 *
 * Tick budgets are average milliseconds per call on a CI-class machine,
 * measured 2026-12-27 (see FIX-LOG R10) with roughly 20x headroom: they
 * exist to catch order-of-magnitude regressions (accidental O(n^2), per-tick
 * deep clones, unbounded arrays), not to micro-police jitter.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.perfBudget = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Frame pacing tiers (pet-engine getTargetFrameIntervalMs).
  // active 0 = full rAF rate; idle 100ms = 10fps; nap 200ms = 5fps.
  var FRAME_INTERVAL_MS = Object.freeze({
    active: 0,
    duoActive: 33, // mischief / duo skit / follow (~30fps)
    calm: 66, // duo idle, status overlay, R9 ambient field (~15fps)
    duoNap: 166, // duo nap-sync / quiet duo (~6fps)
    idle: 100,
    nap: 200
  });

  // Hard particle ceilings. fx = pet-engine spawnParticles pool;
  // ambient = season-env local field (season-env keeps its own MAX_AMBIENT
  // constant; the R10 gate test asserts the two never drift apart).
  var PARTICLE_CAPS = Object.freeze({
    fx: 120,
    ambient: 36
  });

  // sprite-renderer LRU ceilings.
  var CACHE_CAPS = Object.freeze({
    image: 32,
    bounds: 256
  });

  // R14 pseudo-rig mesh ceilings (pseudo-rig.js CONFIG mirrors these;
  // the R14 gate test asserts they never drift apart).
  var MESH_CAPS = Object.freeze({
    cols: 8,
    rows: 10,
    colsReduced: 6,
    rowsReduced: 8,
    maxDisp: 0.055
  });

  // Average per-call tick budgets (ms) for the pure subsystems.
  var TICK_BUDGET_MS = Object.freeze({
    duoTick: 0.5,
    behaviorDecide: 0.5,
    townStoreOp: 1.0,
    seasonStep: 0.5,
    dslEvaluate: 0.1,
    directorTick: 0.5,
    pseudoRigMesh: 0.25
  });

  // Retained-heap growth allowed across 10k mixed pure ticks (bytes).
  // Generous on purpose: catches leaks / unbounded retention, not GC noise.
  var MEMORY_BUDGET = Object.freeze({
    heapGrowthBytesPer10kTicks: 16 * 1024 * 1024
  });

  function withinTickBudget(name, avgMs) {
    var budget = TICK_BUDGET_MS[name];
    return typeof budget === 'number' && typeof avgMs === 'number' &&
      isFinite(avgMs) && avgMs >= 0 && avgMs <= budget;
  }

  return {
    FRAME_INTERVAL_MS: FRAME_INTERVAL_MS,
    PARTICLE_CAPS: PARTICLE_CAPS,
    CACHE_CAPS: CACHE_CAPS,
    MESH_CAPS: MESH_CAPS,
    TICK_BUDGET_MS: TICK_BUDGET_MS,
    MEMORY_BUDGET: MEMORY_BUDGET,
    withinTickBudget: withinTickBudget
  };
});
