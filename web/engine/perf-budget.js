/**
 * perf-budget.js — R10 performance budget, single source of truth (UMD).
 *
 * Frame tiers and particle caps used to be literals scattered
 * across pet-engine.js / sprite-renderer.js. The values are
 * unchanged from the pre-R10 literals; hosts now read them from here so the
 * budget can be asserted in tests (tests/r10-structure-perf.test.js) and
 * tuned in exactly one place.
 *
 * Tick budgets are average milliseconds per call on a CI-class machine,
 * measured 2026-12-27 (see FIX-LOG R10) with roughly 20x headroom: they
 * exist to catch order-of-magnitude regressions (accidental O(n^2), per-tick
 * deep clones, unbounded arrays), not to micro-police jitter.
 *
 * R84 (idle CPU / forced layout): the frame-tier DECISION moved here as a
 * pure function so the idle contract is machine-verifiable (perf-audit
 * gates the whole matrix, tests/r84 locks it), the bone cat's pure idle
 * drops from the 33ms slow tier to the previously-unused 66ms calm tier,
 * and the click-through UI rect test gets a cache whose invalidation
 * rules live here too. Deterministic budgets (payload bytes, poll
 * floors, dirty-rect fraction, frame matrix) are hard gates; timing
 * budgets keep wide headroom and the heap gate only binds under
 * --expose-gc (without forced GC the reading is uncollected garbage).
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
    slow: 33, // blink / squash settle / walk (~30fps)
    calm: 66, // R84: skeletal-cat pure idle (~15fps)
    idle: 100,
    nap: 200
  });

  // R84: the scheduler parks on setTimeout(interval) and then waits for
  // the next rAF, so the effective period is interval + up to one vsync
  // (avg +8.3ms at 60Hz: a 66ms tier really ran ~74ms / 13.5fps, 33ms
  // ran ~41ms). Subtracting half a 60Hz vsync centres the effective
  // period on the tier value; on 120/144Hz displays the tier runs a
  // few ms fast, which only costs a little idle CPU, never judder.
  // dt fed to update() is real elapsed time either way.
  var FRAME_SCHEDULER_SLACK_MS = 8;

  // R84 idle contract ceilings (ms): the slowest frame interval each
  // resting state may use. perf-audit + r84 assert decideFrameIntervalMs
  // never exceeds these for the resting snapshots.
  var IDLE_FRAME_CEILING_MS = Object.freeze({
    boneIdle: 66,
    pandaIdle: 100,
    nap: 200,
    walk: 33
  });

  // Pure frame-tier decision (R84; logic verbatim from pet-engine's
  // getTargetFrameIntervalMs except the bone-idle calm tier and the
  // boneMicro promotion). Snapshot fields (all optional, falsy = off):
  //   boneMotion, boneTurning, dragging, dodge, fastParticles,
  //   slowParticles, food, airborne, bounce, vy, vx, squashVX,
  //   squashVY, directorFull, spatialActive, state, blink01, squashX,
  //   squashY, boneChar, boneMicro
  // boneMicro = skeletal blink / ear-spring / gaze-settle in flight:
  // a 0.26s blink is 4 samples at calm (closed apex can fall between
  // frames) and the ear spring (~3.8Hz) aliases at 15fps, so those
  // bursts ride slow and settle back to calm (Gemini R84 review).
  function decideFrameIntervalMs(s) {
    s = s || {};
    var state = s.state || 'idle';
    if (
      s.boneMotion ||
      s.boneTurning ||
      s.dragging ||
      s.dodge ||
      s.fastParticles ||
      s.food ||
      s.airborne ||
      (s.bounce || 0) > 0 ||
      Math.abs(s.vy || 0) > 1 ||
      Math.abs(s.vx || 0) > 2 ||
      Math.abs(s.squashVX || 0) >= 0.05 ||
      Math.abs(s.squashVY || 0) >= 0.05 ||
      s.directorFull ||
      s.spatialActive ||
      (state !== 'idle' && state !== 'nap' && state !== 'walk')
    ) {
      return FRAME_INTERVAL_MS.active; // full rAF for motion/physics/FX
    }
    // Slow tier (33ms): blink, squash settle, slow particles, walk
    // (66px/s) and bone micro-motion read fine at ~30fps.
    if (
      (s.blink01 || 0) > 0.02 ||
      Math.abs((s.squashX === undefined ? 1 : s.squashX) - 1) >= 0.001 ||
      Math.abs((s.squashY === undefined ? 1 : s.squashY) - 1) >= 0.001 ||
      s.slowParticles ||
      s.boneMicro ||
      state === 'walk'
    ) {
      return FRAME_INTERVAL_MS.slow;
    }
    // R84: skeletal-cat pure idle (breathing 0.42Hz, tail sway
    // 0.21Hz, settled gaze) used to pin the slow tier forever via
    // (isBoneChar && state !== 'nap') — 30fps of fullscreen-overlay
    // damage for a resting cat. Calm halves idle frames; reactions
    // still wake the loop immediately and gestures force full rate.
    if (s.boneChar && state === 'idle') return FRAME_INTERVAL_MS.calm;
    return state === 'nap' ? FRAME_INTERVAL_MS.nap : FRAME_INTERVAL_MS.idle;
  }

  // Hard particle ceiling: fx = pet-engine spawnParticles pool.
  var PARTICLE_CAPS = Object.freeze({
    fx: 120
  });

  // Average per-call tick budgets (ms) for the pure subsystems.
  // boneIdleTick measured 0.0166ms 2026-12-28 (min of 5x5000 batches,
  // update(1/15) incl. pose FK); budget ~12x.
  var TICK_BUDGET_MS = Object.freeze({
    behaviorDecide: 0.5,
    dslEvaluate: 0.1,
    directorTick: 0.5,
    boneIdleTick: 0.2
  });

  // Retained-heap growth allowed across 10k mixed pure ticks (bytes).
  // R84: tightened 16MB -> 4MB (measured ~0 under forced GC); the
  // audit only gates this when global.gc exists.
  var MEMORY_BUDGET = Object.freeze({
    heapGrowthBytesPer10kTicks: 4 * 1024 * 1024
  });

  // R84 startup payload ceilings. Measured 2026-12-28: 1231KB raw /
  // 370KB gzip / 7.8ms compile median. Bytes are deterministic (hard
  // gate, ~15-19% headroom); compile time is machine-noisy, so its
  // cap is ~6x and exists only to catch pathological growth.
  var PAYLOAD_BUDGET = Object.freeze({
    rawBytes: 1400 * 1024,
    gzipBytes: 440 * 1024,
    compileMedianMs: 50
  });

  // R84 cursor-poll floors (ms): main-process polling may never get
  // faster than these. Mirrors cursor-follow CONFIG; perf-audit and
  // r84 cross-check the two so neither side can drift alone.
  var CURSOR_POLL_FLOOR_MS = Object.freeze({
    pollActiveMs: 16,
    pollFollowMs: 33,
    pollIdleMs: 100,
    pollQuietMs: 250,
    pollHiddenMs: 500
  });

  // R84 dirty-rect pet span (pet-engine computeDirtyRect reads these;
  // margins cover aura/squash/hatLag/shadow — tightening risks ghost
  // trails on a transparent desktop for ~0.1% CPU, so the span stays
  // and only its area fraction is gated).
  var DIRTY_SPAN = Object.freeze({
    halfWFactor: 1.4,
    halfWPad: 90,
    topFactor: 2.0,
    topPad: 90,
    bottomPad: 48
  });
  // Fraction of a W x H window the resting pet's dirty rect covers.
  // sz=160 on 1920x1080: 628x458 = 0.138; cap 0.16.
  var DIRTY_RECT_FRACTION_CAP = 0.16;
  function dirtyRectFraction(sz, width, height) {
    if (!(sz > 0) || !(width > 0) || !(height > 0)) return 1;
    var w = Math.min(width, 2 * (DIRTY_SPAN.halfWFactor * sz + DIRTY_SPAN.halfWPad));
    var h = Math.min(height, DIRTY_SPAN.topFactor * sz + DIRTY_SPAN.topPad + DIRTY_SPAN.bottomPad);
    return (w * h) / (width * height);
  }

  function pointInRect(mx, my, r, pad) {
    if (!r || !(r.width > 0) || !(r.height > 0)) return false;
    var p = pad || 0;
    return mx >= r.left - p && mx <= r.right + p &&
      my >= r.top - p && my <= r.bottom + p;
  }

  // R84 click-through UI rect cache.
  //
  // The cursor poll drives isInteractivePoint at up to 62.5Hz while
  // the cursor moves; the old test allocated an 8-node array, did
  // 5x getElementById and a getBoundingClientRect per visible node on
  // every call. A rect read is cheap with clean layout but forces a
  // synchronous layout when anything dirtied it earlier (panel text
  // updates, say() text, theme class). This cache keeps node refs and
  // rects, and invalidates ALL rects on any event that can move or
  // resize a node:
  //   - attribute mutation (class/style/hidden/...) on any node or the
  //     root element (theme) — MutationObserver, attributes only, no
  //     subtree: panel content churn does not tax the idle path;
  //   - outer-size change of any node (label text, banner reflow,
  //     font swap, scrollbar) — ResizeObserver;
  //   - explicit invalidate() from the host (window resize: right/
  //     bottom-anchored nodes move without resizing; fonts.ready /
  //     loadingdone).
  // Invalidate-all (not per-node) also covers sibling shifts (banner
  // A hiding moves banner B). Known accepted staleness: pill :active
  // translate(2px) has no attribute mutation, but the 4px hit pad
  // absorbs it. Without MutationObserver AND ResizeObserver the
  // cache disables itself and every test reads live (old behaviour).
  function createInteractiveRectCache(opts) {
    opts = opts || {};
    var resolveNodes = typeof opts.resolveNodes === 'function'
      ? opts.resolveNodes : function () { return []; };
    var pad = typeof opts.pad === 'number' ? opts.pad : 4;
    var MO = opts.MutationObserverImpl || null;
    var RO = opts.ResizeObserverImpl || null;
    var caching = Boolean(MO || RO);
    var nodes = null;
    var rects = new Map();
    var generation = 0;
    var rectGeneration = -1;
    var nodesGeneration = -1;
    var stats = { rectReads: 0, cacheHits: 0, invalidations: 0 };
    var mo = null;
    var ro = null;

    function invalidate() {
      generation += 1;
      stats.invalidations += 1;
    }

    function observe() {
      if (MO) {
        if (!mo) mo = new MO(invalidate);
        mo.disconnect();
        nodes.forEach(function (node) {
          if (node) mo.observe(node, { attributes: true });
        });
        if (opts.rootNode) mo.observe(opts.rootNode, { attributes: true });
      }
      if (RO) {
        if (!ro) ro = new RO(invalidate);
        ro.disconnect();
        nodes.forEach(function (node) { if (node) ro.observe(node); });
      }
    }

    function ensureNodes() {
      var stale = !nodes;
      if (!stale) {
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          if (n && n.isConnected === false) { stale = true; break; }
          // A null slot (banner not in the DOM yet) re-resolves only
          // after an invalidation, never per call — otherwise one
          // missing id would clear the cache on every cursor move.
          if (!n && nodesGeneration !== generation) { stale = true; break; }
        }
      }
      if (stale) {
        nodes = resolveNodes() || [];
        nodesGeneration = generation;
        rects.clear();
        rectGeneration = -1;
        if (caching) observe();
      }
      return nodes;
    }

    function test(mx, my) {
      var list = ensureNodes();
      for (var i = 0; i < list.length; i++) {
        var node = list[i];
        if (!node) continue;
        if (node.classList && node.classList.contains('hidden')) continue;
        var r = null;
        if (caching && rectGeneration === generation && rects.has(node)) {
          r = rects.get(node);
          stats.cacheHits += 1;
        } else {
          var live = node.getBoundingClientRect();
          stats.rectReads += 1;
          r = {
            left: live.left, right: live.right,
            top: live.top, bottom: live.bottom,
            width: live.width, height: live.height
          };
          if (caching) {
            if (rectGeneration !== generation) {
              rects.clear();
              rectGeneration = generation;
            }
            rects.set(node, r);
          }
        }
        if (pointInRect(mx, my, r, pad)) return true;
      }
      return false;
    }

    function destroy() {
      if (mo) mo.disconnect();
      if (ro) ro.disconnect();
      nodes = null;
      rects.clear();
    }

    return {
      test: test,
      invalidate: invalidate,
      destroy: destroy,
      stats: stats,
      get caching() { return caching; }
    };
  }

  function withinTickBudget(name, avgMs) {
    var budget = TICK_BUDGET_MS[name];
    return typeof budget === 'number' && typeof avgMs === 'number' &&
      isFinite(avgMs) && avgMs >= 0 && avgMs <= budget;
  }

  return {
    FRAME_INTERVAL_MS: FRAME_INTERVAL_MS,
    FRAME_SCHEDULER_SLACK_MS: FRAME_SCHEDULER_SLACK_MS,
    IDLE_FRAME_CEILING_MS: IDLE_FRAME_CEILING_MS,
    decideFrameIntervalMs: decideFrameIntervalMs,
    PARTICLE_CAPS: PARTICLE_CAPS,
    TICK_BUDGET_MS: TICK_BUDGET_MS,
    MEMORY_BUDGET: MEMORY_BUDGET,
    PAYLOAD_BUDGET: PAYLOAD_BUDGET,
    CURSOR_POLL_FLOOR_MS: CURSOR_POLL_FLOOR_MS,
    DIRTY_SPAN: DIRTY_SPAN,
    DIRTY_RECT_FRACTION_CAP: DIRTY_RECT_FRACTION_CAP,
    dirtyRectFraction: dirtyRectFraction,
    pointInRect: pointInRect,
    createInteractiveRectCache: createInteractiveRectCache,
    withinTickBudget: withinTickBudget
  };
});
