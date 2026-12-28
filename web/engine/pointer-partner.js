// pointer-partner.js — R71 optional pointer-partner mode, R82 depth.
//
// Opt-in only (default OFF; desktop companionship stays the default).
// When the user turns it on, the companion keeps station beside the
// pointer instead of wandering the desktop:
//   - a hollow ring marks the exact click point and a paw print sits
//     offset beside it — the marker never covers the click position,
//   - the follow target stands off to the side the pet already is on,
//     so it never crosses under the cursor to get there,
//   - a click earns a paw pat (near) or a short chase/pounce (far),
//     performed per character via action-system's table.
// Pure logic + one canvas draw; pet-engine owns prefs, suppression
// (quiet/nap/drag/menu/panel) and the actual locomotion. No pointer
// coordinates are stored or sent anywhere: the marker lives ~1s in
// memory, exactly like the paw prints the pet already leaves.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.pointerPartner = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var DEFAULTS = {
    standOff: 118,        // px beside the cursor the pet keeps station
    deadZone: 26,         // px of cursor drift ignored (no jitter chase)
    markerLife: 1.05,     // s the click marker stays visible
    markerOffset: 21,     // px paw-print offset from the click point
    patRange: 210,        // px: inside = pat in place, outside = chase
    chaseHold: 2.6,       // s a click target holds the follow station
    // R82: station/drag clearance is visual, not fractional — the
    // sprite edge must clear the cursor/drop line by this margin.
    clearMargin: 22,      // px between sprite edge and cursor line
    shiftMin: 36,         // R82 idle 挪步: outward-only station shift
    shiftMax: 56,
    shiftHold: 6          // s a shift station holds before re-stationing
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function finite(v, fb) { var n = Number(v); return Number.isFinite(n) ? n : fb; }

  function createPartner(opts) {
    var P = {};
    Object.keys(DEFAULTS).forEach(function (k) { P[k] = DEFAULTS[k]; });
    if (opts) Object.keys(opts).forEach(function (k) { if (k in P) P[k] = opts[k]; });

    var marker = null;    // {x,y,pawX,pawY,age,side}
    var clickTarget = null; // {x, until} seconds clock supplied by caller
    var shiftTarget = null; // R82 {x, until} idle outward shift station
    var stationSide = 1;  // which side of the cursor the pet stations on
    // R82 drag hang: side chosen at grab, offset eased (critically
    // damped exp approach, never overshoots the drop line).
    var dragSide = 1;
    var dragOffsetX = 0;

    return {
      params: P,
      get marker() { return marker; },
      get stationSide() { return stationSide; },

      // Register a click at (x,y). petX decides the paw-print side so
      // the print lands between pet and click point, offset enough
      // that neither print nor ring covers the click position.
      onClick: function (x, y, petX, nowSec) {
        var side = petX <= x ? -1 : 1; // print on the pet's side
        marker = {
          x: finite(x, 0), y: finite(y, 0),
          pawX: finite(x, 0) + side * P.markerOffset,
          pawY: finite(y, 0) + P.markerOffset * 0.55,
          age: 0, side: side
        };
        var dist = Math.abs(finite(x, 0) - finite(petX, 0));
        var action = dist <= P.patRange ? 'pat' : 'chase';
        if (action === 'chase') {
          clickTarget = { x: marker.x, until: finite(nowSec, 0) + P.chaseHold };
          stationSide = side;
        }
        return { action: action, dist: dist, marker: marker };
      },

      // Follow station for this frame. Returns null inside the dead
      // zone (pet stays put — zero disturbance), else the stand-off
      // target x clamped to [margin, width-margin]. A fresh click
      // target outranks the cursor station, which outranks an idle
      // shift station, until each expires. halfWidth = sprite visual
      // half-width px (R82): when edge clamping would leave the
      // sprite edge within clearMargin of the cursor, flip station
      // side (committed into stationSide so hysteresis cannot
      // ping-pong across the cursor on a 2px nudge).
      followTarget: function (cursorX, petX, width, margin, nowSec, halfWidth) {
        var m = finite(margin, 58);
        var hi = Math.max(m, finite(width, 0) - m);
        var hw = Math.max(0, finite(halfWidth, 0));
        var need = hw + P.clearMargin; // centre distance that clears
        var now = finite(nowSec, 0);
        if (clickTarget && now <= clickTarget.until) {
          var ct = clamp(clickTarget.x + stationSide * P.standOff * 0.72, m, hi);
          if (Math.abs(ct - clickTarget.x) < need) {
            var altC = clamp(clickTarget.x - stationSide * P.standOff * 0.72, m, hi);
            if (Math.abs(altC - clickTarget.x) > Math.abs(ct - clickTarget.x)) {
              stationSide = -stationSide; ct = altC;
            }
          }
          return Math.abs(ct - petX) > P.deadZone * 0.6 ? { x: ct, kind: 'click' } : null;
        }
        clickTarget = null;
        // Keep the side the pet is already on; flip only when the
        // cursor has clearly crossed to the other side of the pet.
        if (cursorX > petX + P.standOff * 0.5) stationSide = -1;
        else if (cursorX < petX - P.standOff * 0.5) stationSide = 1;
        var tx = clamp(cursorX + stationSide * P.standOff, m, hi);
        if (Math.abs(tx - cursorX) < need) {
          var alt = clamp(cursorX - stationSide * P.standOff, m, hi);
          if (Math.abs(alt - cursorX) > Math.abs(tx - cursorX)) {
            stationSide = -stationSide; tx = alt;
          }
        }
        if (Math.abs(tx - petX) > P.deadZone) return { x: tx, kind: 'cursor' };
        // R82 idle shift station: only while the cursor station is
        // already satisfied, so a shift never fights the follow.
        if (shiftTarget && now <= shiftTarget.until) {
          var sx = clamp(shiftTarget.x, m, hi);
          return Math.abs(sx - petX) > P.deadZone * 0.6
            ? { x: sx, kind: 'shift' } : null;
        }
        shiftTarget = null;
        return null;
      },

      // R82 idle 挪步 (45s stage): shift the station OUTWARD only —
      // away from the cursor, never inward over the click area —
      // by shiftMin..shiftMax (rng injectable). Returns the shift
      // target, or null when the edge leaves no outward room (the
      // engine then performs the in-place gaze tell instead).
      onIdleShift: function (cursorX, petX, width, margin, nowSec, rng) {
        var m = finite(margin, 58);
        var hi = Math.max(m, finite(width, 0) - m);
        var side = petX <= cursorX ? -1 : 1;
        var r = typeof rng === 'function' ? clamp(finite(rng(), 0.5), 0, 1) : 0.5;
        var dist = P.shiftMin + r * (P.shiftMax - P.shiftMin);
        var x = clamp(petX + side * dist, m, hi);
        if (Math.abs(x - petX) < P.shiftMin * 0.6) { shiftTarget = null; return null; }
        stationSide = side;
        shiftTarget = { x: x, until: finite(nowSec, 0) + P.shiftHold };
        return { x: x, kind: 'shift', side: side };
      },
      get shiftTarget() { return shiftTarget; },
      get clickTarget() { return clickTarget; },
      // Per-channel teardown (R82 true gating): switching a channel
      // off ends its live performance, not just future triggers.
      clearClick: function () { marker = null; clickTarget = null; },
      clearIdle: function () { shiftTarget = null; },

      // R82 drag hang. beginDrag picks the hang side: the side the
      // pet already is on relative to the grab point; a centre grab
      // ties-break to the side with more screen room. dragOffset
      // eases toward side*(halfWidth+clearMargin) while the show is
      // on, back to 0 when off/quiet — exp approach is critically
      // damped, so the body never overshoots across the drop line.
      // Near an edge the offset shrinks toward the inward room
      // instead of flipping across the cursor mid-carry.
      beginDrag: function (grabX, petX, width) {
        var w = finite(width, 0);
        if (Math.abs(petX - grabX) > 6) dragSide = petX < grabX ? -1 : 1;
        else dragSide = grabX <= w / 2 ? 1 : -1;
        return dragSide;
      },
      dragOffset: function (dt, on, grabX, width, margin, halfWidth, reduced) {
        var hw = Math.max(0, finite(halfWidth, 0));
        var want = 0;
        if (on) {
          var m = finite(margin, 55);
          var room = dragSide < 0
            ? finite(grabX, 0) - m
            : Math.max(m, finite(width, 0) - m) - finite(grabX, 0);
          want = dragSide * Math.max(0, Math.min(hw + P.clearMargin, room));
        }
        var rate = reduced ? 30 : 11; // reduced: near-rigid, no sway
        var k = 1 - Math.exp(-clamp(finite(dt, 0), 0, 0.1) * rate);
        dragOffsetX += (want - dragOffsetX) * k;
        if (Math.abs(dragOffsetX) < 0.05 && want === 0) dragOffsetX = 0;
        return dragOffsetX;
      },
      get dragSide() { return dragSide; },
      get dragOffsetX() { return dragOffsetX; },
      endDrag: function () { dragOffsetX = 0; },

      update: function (dt) {
        if (!marker) return null;
        marker.age += clamp(finite(dt, 0), 0, 0.1);
        if (marker.age >= P.markerLife) { marker = null; return null; }
        return marker;
      },
      clear: function () {
        // Drag offset deliberately survives: dragOffset(on=false)
        // eases the held pet back under the cursor, no snap.
        marker = null; clickTarget = null; shiftTarget = null;
      },
      // Marker alpha: quick in, soft out (never a hard pop).
      alpha: function () {
        if (!marker) return 0;
        var t = marker.age / P.markerLife;
        return t < 0.14 ? t / 0.14 : 1 - Math.max(0, (t - 0.55) / 0.45);
      }
    };
  }

  // Draw: hollow ring on the exact click point (centre stays clear)
  // + paw print offset beside it. Colours follow the character:
  // panda warm brown, cat orange; white halo keeps it readable.
  function drawMarker(ctx, marker, alpha, characterId) {
    if (!ctx || !marker || !(alpha > 0.01)) return;
    var ink = characterId === 'pixel-cat' ? '217,116,38' : '122,82,48';
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    // Ring around the click point.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(marker.x, marker.y, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(' + ink + ',0.95)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(marker.x, marker.y, 7, 0, Math.PI * 2); ctx.stroke();
    // Paw print: pad + three toes, tilted toward the click point.
    ctx.translate(marker.pawX, marker.pawY);
    ctx.rotate(marker.side * -0.5);
    var print = function (grow, style) {
      ctx.fillStyle = style;
      ctx.beginPath(); ctx.ellipse(0, 2.5, 6.4 + grow, 5.2 + grow, 0, 0, Math.PI * 2); ctx.fill();
      [[-6.4, -3.4], [0, -5.6], [6.4, -3.4]].forEach(function (t) {
        ctx.beginPath();
        ctx.ellipse(t[0], t[1], 2.7 + grow, 3.4 + grow, t[0] * 0.04, 0, Math.PI * 2);
        ctx.fill();
      });
    };
    print(2.2, 'rgba(255,255,255,0.9)');
    print(0, 'rgba(' + ink + ',0.92)');
    ctx.restore();
  }

  // R82 drop projection: where the pet actually lands if released
  // now (ballistic, reference gravity 1550 like the engine throw).
  // The ring marks THIS point — honest aiming: the pet hangs beside
  // the cursor, the ring shows the landing, never a fake cursor x.
  function dropProjection(x, y, vx, vy, groundY, width, margin) {
    var g = 1550;
    var dy = Math.max(0, finite(groundY, 0) - finite(y, 0));
    var v = finite(vy, 0);
    var t = (v + Math.sqrt(v * v + 2 * g * dy)) / g;
    if (!Number.isFinite(t) || t < 0) t = 0;
    var m = finite(margin, 55);
    var hi = Math.max(m, finite(width, 0) - m);
    return { x: clamp(finite(x, 0) + finite(vx, 0) * t, m, hi), t: t };
  }

  // Hollow drop ring on the ground line (centre clear, pet feet
  // land inside it) + faint tether from grab point to pet head so
  // the hang offset reads as held, not misaligned. Drawn above the
  // pet so a low carry never hides the ring.
  function drawDropRing(ctx, ringX, groundY, grabX, grabY, headX, headY, characterId) {
    if (!ctx || !Number.isFinite(ringX) || !Number.isFinite(groundY)) return;
    var ink = characterId === 'pixel-cat' ? '217,116,38' : '122,82,48';
    ctx.save();
    if (Number.isFinite(grabX) && Number.isFinite(headX)) {
      ctx.strokeStyle = 'rgba(' + ink + ',0.35)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(grabX, grabY); ctx.lineTo(headX, headY); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.ellipse(ringX, groundY, 17, 6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(' + ink + ',0.95)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(ringX, groundY, 17, 6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  return {
    DEFAULTS: DEFAULTS, createPartner: createPartner,
    drawMarker: drawMarker, dropProjection: dropProjection,
    drawDropRing: drawDropRing
  };
});
