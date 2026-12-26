(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.cursorFollow = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Central tuning for cursor awareness. Distances are CSS px in the
  // renderer / DIP in Electron main (the two are 1:1 at zoomFactor 1).
  const CONFIG = Object.freeze({
    // 280px only covered ~7cm on a typical desktop and, combined with a
    // 1px pupil shift, read as "no reaction" on real hardware. 420px makes
    // gaze engage while the cursor is merely in the pet's neighbourhood;
    // stare/dodge keep their own tighter thresholds in action-director.
    gazeRadius: 420,
    followDistance: 150,      // stand-off from cursor: never under the click point
    followDeadband: 26,       // arrival hysteresis, stops oscillation/tremor chasing
    followWalkSpeed: 96,      // px/s, unhurried amble
    followRunSpeed: 230,      // px/s when cursor is far / moved fast
    followRunDistance: 430,   // gap above which the pet trots
    followMargin: 58,
    pollActiveMs: 16,         // ~60Hz while cursor recently moved
    pollFollowMs: 33,         // ~30Hz follow steering
    pollIdleMs: 100,          // cursor still, pet awake
    pollQuietMs: 250,         // quiet mode or long-still cursor
    pollHiddenMs: 500         // hidden window: check only, never send
  });

  function finite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // Electron screen.getCursorScreenPoint() and window bounds are both DIP.
  // Renderer CSS px == DIP at zoom 1, so conversion is a plain translation;
  // scaleFactor is carried for diagnostics only and must NOT be multiplied
  // in (that is the classic mixed-DPI double-scaling bug). Negative virtual
  // coordinates (monitors left/above primary) are preserved.
  function screenToWindowPoint(cursor, bounds) {
    if (!cursor || !bounds) return null;
    const cx = Number(cursor.x); const cy = Number(cursor.y);
    const bx = Number(bounds.x); const by = Number(bounds.y);
    const bw = Number(bounds.width); const bh = Number(bounds.height);
    if (![cx, cy, bx, by, bw, bh].every(Number.isFinite) || bw <= 0 || bh <= 0) return null;
    const x = Math.round(cx - bx);
    const y = Math.round(cy - by);
    return { x, y, inside: x >= 0 && y >= 0 && x < bw && y < bh };
  }

  // Adaptive poll tier. Main owns movement recency; renderer only reports
  // intent (quiet / followEnabled). Returns delay ms; hidden still returns
  // a slow check delay so show/resume recovers without extra wiring.
  function nextPollDelay(state) {
    const s = state || {};
    if (s.visible === false || s.suspended) return CONFIG.pollHiddenMs;
    if (s.quiet) return CONFIG.pollQuietMs;
    const stillMs = Math.max(0, finite(s.stillMs, 0));
    if (stillMs < 1500) return CONFIG.pollActiveMs;
    if (s.followEnabled) return CONFIG.pollFollowMs;
    if (stillMs < 10000) return CONFIG.pollIdleMs;
    return CONFIG.pollQuietMs;
  }

  function shouldSendCursor(prev, next) {
    if (!next) return false;
    if (!prev) return true;
    return Math.abs(next.x - prev.x) >= 1 ||
      Math.abs(next.y - prev.y) >= 1 ||
      Boolean(prev.inside) !== Boolean(next.inside);
  }

  // Follow steering target: stand followDistance away from the cursor on
  // the pet's current side, clamped inside the window. Pure + testable.
  function computeFollowTarget(params) {
    const p = params || {};
    const petX = finite(p.petX, 0);
    const cursorX = finite(p.cursorX, petX);
    const width = Math.max(1, finite(p.windowWidth, 1));
    const margin = Math.max(40, finite(p.margin, CONFIG.followMargin));
    const distance = Math.max(80, finite(p.distance, CONFIG.followDistance));
    const deadband = Math.max(4, finite(p.deadband, CONFIG.followDeadband));
    const lo = Math.min(margin, width / 2);
    const hi = Math.max(lo, width - margin);
    const side = petX <= cursorX ? -1 : 1;
    let targetX = clamp(cursorX + side * distance, lo, hi);
    // If clamping pushed the pet under the cursor (cursor near edge),
    // flip to the other side when there is room.
    if (Math.abs(targetX - cursorX) < distance * 0.55) {
      const alt = clamp(cursorX - side * distance, lo, hi);
      if (Math.abs(alt - cursorX) > Math.abs(targetX - cursorX)) targetX = alt;
    }
    const gap = targetX - petX;
    const absGap = Math.abs(gap);
    const cursorSpeed = Math.abs(finite(p.cursorSpeed, 0));
    const running = absGap > CONFIG.followRunDistance || cursorSpeed > 700;
    return {
      targetX: Math.round(targetX),
      gap,
      shouldMove: absGap > deadband,
      dir: gap >= 0 ? 1 : -1,
      speed: running ? CONFIG.followRunSpeed : CONFIG.followWalkSpeed,
      running
    };
  }

  function followSuppressed(state) {
    const s = state || {};
    return Boolean(
      !s.enabled || s.quiet || s.focus || s.thunderbolt ||
      s.dragging || s.lifted || s.pending || s.dodging ||
      s.state === 'nap' || s.state === 'eat' || s.state === 'drag' ||
      s.hidden || !s.cursorKnown || !s.cursorInside
    );
  }

  // Strict IPC payload validation (renderer side; main validates inbound).
  function sanitizeCursorPayload(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const x = Number(payload.x); const y = Number(payload.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (Math.abs(x) > 20000 || Math.abs(y) > 20000) return null;
    return {
      x: Math.round(x),
      y: Math.round(y),
      inside: Boolean(payload.inside),
      seq: Number.isFinite(Number(payload.seq)) ? Number(payload.seq) : 0
    };
  }

  function sanitizePollState(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return { quiet: Boolean(payload.quiet), followEnabled: Boolean(payload.followEnabled) };
  }

  return {
    CONFIG,
    screenToWindowPoint,
    nextPollDelay,
    shouldSendCursor,
    computeFollowTarget,
    followSuppressed,
    sanitizeCursorPayload,
    sanitizePollState
  };
});
