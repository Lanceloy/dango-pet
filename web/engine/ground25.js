(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.ground25 = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // 2.5D ground plane (Swarm A, 2026-12-28): the whole screen is the
  // floor. World position is (x, depth) with depth in [0,1]:
  //   depth 0 = far edge (horizon line, small), 1 = near edge (big).
  // Screen Y of the feet and the render scale are both pure functions
  // of depth, so the pixel panda and the bone cat share one rule set:
  // same depth -> same ground line, same scale multiplier, same shadow.
  // Jump height is separate (heightAbove the depth ground line), which
  // is what lets the shadow stay glued to the floor while the body
  // separates from it on a parabola.
  const CONFIG = Object.freeze({
    horizonRatio: 0.40,   // far edge of the floor, fraction of height
    horizonMinPx: 150,    // never let the far edge creep into the menu zone
    nearInsetWebPx: 36,   // web page keeps a strip below the floor
    farScale: 0.52,       // render scale at depth 0
    nearScale: 1.16,      // render scale at depth 1
    scaleCurve: 1.35,     // >1: scale grows faster as the pet nears
    homeDepth: 0.82,      // spawn/reset depth (near, like the old floor)
    wanderMinDepth: 0.08,
    wanderMaxDepth: 0.98,
    followDepthStandoff: 0.05, // stop a touch far of the cursor's depth
    arriveDeadbandPx: 10,      // screen-space arrival radius
    shadowRxRatio: 0.27,       // shadow half-width / sprite size
    shadowLiftPx: 430          // heightAbove that shrinks shadow to floor
  });

  function finite(v, fallback) {
    // R68: only real numbers count — Number(null/false/'') === 0 used
    // to restore a corrupted save onto the horizon at far scale.
    if (typeof v !== 'number') return fallback;
    return Number.isFinite(v) ? v : fallback;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function clampDepth(d) { return clamp(finite(d, CONFIG.homeDepth), 0, 1); }

  // The floor rectangle for a window. Pure: same inputs, same plane.
  function planeFor(height, isElectron) {
    const h = Math.max(240, finite(height, 720));
    const nearY = isElectron ? h : h - CONFIG.nearInsetWebPx;
    const horizonY = clamp(h * CONFIG.horizonRatio, CONFIG.horizonMinPx, nearY - 120);
    return { horizonY, nearY, spanY: Math.max(1, nearY - horizonY), height: h };
  }

  function groundYAt(depth, plane) {
    return plane.horizonY + clampDepth(depth) * plane.spanY;
  }
  function depthAtY(y, plane) {
    return clamp((finite(y, plane.nearY) - plane.horizonY) / plane.spanY, 0, 1);
  }
  // Perspective: far small, near big, convex curve so the last stretch
  // toward the viewer reads as approaching, not just sliding down.
  function scaleAt(depth) {
    const d = clampDepth(depth);
    return CONFIG.farScale +
      (CONFIG.nearScale - CONFIG.farScale) * Math.pow(d, CONFIG.scaleCurve);
  }
  // Screen-space speed also scales with depth: a far pet crossing the
  // same world distance covers fewer screen px per second.
  function speedAt(depth, baseSpeed) {
    return Math.max(8, finite(baseSpeed, 66) * (0.45 + 0.55 * scaleAt(depth) / CONFIG.nearScale));
  }

  // One locomotion step in plane coordinates. Distance is measured in
  // screen px (dx, and depth delta converted through the plane span),
  // so diagonal walks keep a constant screen speed and facing follows
  // the dominant horizontal component; pure depth walks keep the old
  // facing (side-view sprites) but report depthDir for lean/gaze.
  function stepToward(pos, target, speed, dt, plane) {
    const x = finite(pos && pos.x, 0);
    const depth = clampDepth(pos && pos.depth);
    const tx = finite(target && target.x, x);
    const tDepth = clampDepth(target && target.depth);
    const dx = tx - x;
    const dyScreen = (tDepth - depth) * plane.spanY;
    const dist = Math.hypot(dx, dyScreen);
    const step = Math.max(0, finite(speed, 0)) * Math.max(0, finite(dt, 0));
    if (dist <= Math.max(CONFIG.arriveDeadbandPx, step)) {
      return {
        x: tx, depth: tDepth, arrived: true, movedPx: dist,
        dir: Math.abs(dx) > 4 ? (dx >= 0 ? 1 : -1) : (pos && pos.dir) || 1,
        depthDir: Math.abs(tDepth - depth) > 0.01 ? Math.sign(tDepth - depth) : 0
      };
    }
    const k = step / dist;
    return {
      x: x + dx * k,
      depth: clampDepth(depth + (tDepth - depth) * k),
      arrived: false, movedPx: step,
      dir: Math.abs(dx) > 4 ? (dx >= 0 ? 1 : -1) : (pos && pos.dir) || 1,
      depthDir: Math.abs(dyScreen) > 6 ? Math.sign(dyScreen) : 0
    };
  }

  function distancePx(a, b, plane) {
    return Math.hypot(finite(b.x, 0) - finite(a.x, 0),
      (clampDepth(b.depth) - clampDepth(a.depth)) * plane.spanY);
  }

  // Wander target anywhere on the floor, biased mid/near so the pet
  // does not spend its life tiny at the horizon. rand: () => [0,1).
  function wanderTarget(rand, width, margin) {
    const r = typeof rand === 'function' ? rand : Math.random;
    const m = Math.max(40, finite(margin, 70));
    const w = Math.max(2 * m + 1, finite(width, 800));
    const depth = CONFIG.wanderMinDepth +
      (CONFIG.wanderMaxDepth - CONFIG.wanderMinDepth) * Math.pow(clamp(r(), 0, 1), 0.75);
    return { x: m + r() * (w - 2 * m), depth };
  }

  // Cursor chase in plane coordinates: x stand-off is handled by
  // cursor-follow; here the depth half. The pet stops slightly far of
  // the cursor's depth so it never parks under the click point, and a
  // parked cursor (no movement, pet already arrived) asks for no
  // motion at all — it must never wake or drag the pet around.
  function followDepthTarget(cursorY, plane) {
    return clamp(depthAtY(cursorY, plane) - CONFIG.followDepthStandoff, 0, 1);
  }
  function parkedCursor(stillMs, cursorSpeed) {
    return finite(cursorSpeed, 0) <= 0 && finite(stillMs, 0) > 120;
  }

  // Jump parabola: heightAbove ground over normalized jump time.
  // The body follows this; the shadow does not — that separation is
  // the whole point. Gravity integration in pet-engine traces the
  // same curve; this helper is the shared reference for demo/tests.
  function jumpHeightAt(t01, peakPx) {
    const t = clamp(finite(t01, 0), 0, 1);
    return 4 * Math.max(0, finite(peakPx, 0)) * t * (1 - t);
  }

  // Ground shadow: glued to the depth ground line, sized by depth
  // scale, shrinking and fading as the body leaves the floor.
  function shadowAt(depth, heightAbove, baseSpriteSize) {
    const lift = clamp(1 - Math.max(0, finite(heightAbove, 0)) / CONFIG.shadowLiftPx, 0.26, 1);
    const rx = Math.max(10, finite(baseSpriteSize, 160) * scaleAt(depth) *
      CONFIG.shadowRxRatio * lift);
    return { rx, ry: Math.max(2.5, rx * 0.2), alpha: lift, lift };
  }

  // Click hot zone scales with depth exactly like the body: a far pet
  // is a small target and blocks almost nothing; a near pet is the
  // familiar big one. Never larger than the drawn body.
  function hitBox(cx, feetY, baseSpriteSize, depth) {
    const sz = finite(baseSpriteSize, 160) * scaleAt(depth);
    const halfW = sz * 0.36;
    return {
      left: cx - halfW, right: cx + halfW,
      top: feetY - sz * 0.9, bottom: feetY + 4, size: sz
    };
  }

  // Painter's order on the floor: smaller ground Y (farther) first.
  // Stable for equal depth so same-row entities never flicker-swap.
  function sortByGroundY(items, groundYOf) {
    return items
      .map((item, i) => ({ item, i, y: finite(groundYOf(item), 0) }))
      .sort((a, b) => (a.y - b.y) || (a.i - b.i))
      .map((e) => e.item);
  }

  // Depth locomotion obeys the same suppression law as every other
  // autonomous motion: quiet / nap / drag / lift / focus / hidden /
  // open panel or menu / spatial trick / food chase all freeze it.
  function depthMotionSuppressed(s) {
    const st = s || {};
    return Boolean(st.quiet || st.nap || st.dragging || st.lifted ||
      st.focus || st.hidden || st.panelOpen || st.menuOpen ||
      st.spatial || st.foodPresent || st.thunderbolt || st.pending);
  }

  return {
    CONFIG, clampDepth, planeFor, groundYAt, depthAtY, scaleAt,
    speedAt, stepToward, distancePx, wanderTarget, followDepthTarget,
    parkedCursor, jumpHeightAt, shadowAt, hitBox, sortByGroundY,
    depthMotionSuppressed
  };
});
