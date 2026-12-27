/**
 * display-layout.js — R24 multi-monitor + DPI layout pure logic (UMD).
 *
 * One transparent window lives on ONE display's work area (main.js owns
 * which); everything here is the geometry of surviving a display switch:
 * proportional remapping instead of absolute clamping (a pet at 72% of a
 * 2560px screen used to slam into the edge of a 1366px laptop screen),
 * edge/ground anchoring for spatial play, duo gap preservation, panel /
 * menu / bubble placement on narrow or short viewports, an honest DPR
 * (250%/300% Windows scaling was capped at 2 and rendered blurry), and
 * the dwell-debounced "follow the cursor's display" decision main.js
 * polls with. No DOM, no Electron: Node tests drive it directly, the
 * renderer and main process share the same numbers.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.displayLayout = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var CONFIG = Object.freeze({
    // Windows offers 250%/300% scaling on small 4K panels; capping DPR
    // at 2 upscaled the whole stage and read as blur. 3 covers it, and
    // the backing-pixel budget keeps a giant CSS viewport (ultrawide at
    // 100% is already 7.4M px) from allocating an unbounded canvas.
    maxDpr: 3,
    maxBackingPixels: 24 * 1000 * 1000,
    edgeAnchorPx: 120,   // within this of an edge, keep edge distance
    groundSnapPx: 4,     // within this of the ground counts as standing
    duoMinGapPx: 72,     // duo never lands on top of the primary
    followDwellMs: 1200, // cursor must rest on the other display
    followCooldownMs: 3000
  });

  function finite(v, fallback) {
    var n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // Effective canvas DPR: honour the real device ratio up to 3, then
  // trade sharpness for the backing-pixel budget on huge viewports.
  // Never below 1 (a sub-1 canvas is blurrier than the CSS it covers).
  function effectiveDpr(rawDpr, width, height) {
    var dpr = clamp(finite(rawDpr, 1) || 1, 1, CONFIG.maxDpr);
    var px = Math.max(1, finite(width, 1)) * Math.max(1, finite(height, 1));
    if (px * dpr * dpr > CONFIG.maxBackingPixels) {
      dpr = Math.max(1, Math.sqrt(CONFIG.maxBackingPixels / px));
    }
    // Round to 1/100 so 1.4999999 vs 1.5 never thrashes resizeCanvas.
    return Math.round(dpr * 100) / 100;
  }

  // What actually changed? A same-size switch to a different-DPI display
  // (or a pure move) must not reset dodge/approach/trail motion state
  // the way a real resize does.
  function classifyResize(oldSize, newSize) {
    var o = oldSize || {}; var n = newSize || {};
    var sizeChanged = Math.abs(finite(o.width, 0) - finite(n.width, 0)) > 0.5 ||
      Math.abs(finite(o.height, 0) - finite(n.height, 0)) > 0.5;
    var dprChanged = Math.abs(finite(o.dpr, 1) - finite(n.dpr, 1)) > 0.005;
    if (sizeChanged) return 'resize';
    if (dprChanged) return 'dpi-only';
    return 'same';
  }

  function axisMargin(margin, extent) {
    return Math.min(Math.max(0, finite(margin, 0)), Math.max(0, extent / 2));
  }

  // X across a display switch: edge-anchored near the walls (climb/sit
  // play keeps its wall), proportional in open floor.
  function remapX(x, oldWidth, newWidth, margin) {
    var ow = Math.max(1, finite(oldWidth, 1));
    var nw = Math.max(1, finite(newWidth, 1));
    var px = finite(x, nw / 2);
    var m = axisMargin(margin, nw);
    var next;
    if (px <= CONFIG.edgeAnchorPx) next = px;
    else if (ow - px <= CONFIG.edgeAnchorPx) next = nw - (ow - px);
    else next = px * nw / ow;
    return clamp(next, m, Math.max(m, nw - m));
  }

  // Y across a switch: standing stays standing, hanging/climbing near
  // the top keeps its top distance, airborne height scales with the
  // ground line so a jump does not teleport to the floor.
  function remapGroundY(y, oldGroundY, newGroundY, minY) {
    var og = Math.max(1, finite(oldGroundY, 1));
    var ng = Math.max(1, finite(newGroundY, 1));
    var py = finite(y, ng);
    var floor = Math.max(0, finite(minY, 0));
    var offset = og - py;
    var next;
    if (offset <= CONFIG.groundSnapPx) next = ng;
    else if (py <= CONFIG.edgeAnchorPx) next = py;
    else next = ng - offset * (ng / og);
    return clamp(next, Math.min(floor, ng), ng);
  }

  // Remap the whole cast in place. The duo keeps its signed gap to the
  // primary (the pair crosses screens together); if the new floor is
  // too narrow for that gap it flips to the roomier side instead of
  // landing on top of the primary. Foods keep their floor spots.
  function remapCast(cast, oldSize, newSize, oldGroundY, newGroundY) {
    var c = cast || {};
    var ow = Math.max(1, finite(oldSize && oldSize.width, 1));
    var nw = Math.max(1, finite(newSize && newSize.width, 1));
    var minY = Math.max(0, Math.min(90, finite(newGroundY, 0)));
    if (c.pet) {
      c.pet.x = remapX(c.pet.x, ow, nw, 70);
      c.pet.y = remapGroundY(c.pet.y, oldGroundY, newGroundY, minY);
    }
    if (c.duo && c.pet) {
      var gap = finite(c.duo.x, c.pet.x) - finite(c.petOldX, c.pet.x);
      var m = axisMargin(55, nw);
      var nx = clamp(c.pet.x + gap, m, Math.max(m, nw - m));
      if (Math.abs(nx - c.pet.x) < CONFIG.duoMinGapPx && nw > CONFIG.duoMinGapPx * 2 + 110) {
        var flipped = clamp(c.pet.x - gap, m, Math.max(m, nw - m));
        if (Math.abs(flipped - c.pet.x) > Math.abs(nx - c.pet.x)) nx = flipped;
      }
      c.duo.x = nx;
      c.duo.y = remapGroundY(c.duo.y, oldGroundY, newGroundY, minY);
    } else if (c.duo) {
      c.duo.x = remapX(c.duo.x, ow, nw, 55);
      c.duo.y = remapGroundY(c.duo.y, oldGroundY, newGroundY, minY);
    }
    if (Array.isArray(c.foods)) {
      for (var i = 0; i < c.foods.length; i++) {
        var f = c.foods[i];
        if (!f) continue;
        f.x = remapX(f.x, ow, nw, 40);
        f.y = remapGroundY(f.y, oldGroundY, newGroundY, 0);
      }
    }
    return c;
  }

  // Panel placement: clamp a rect inside the viewport; a panel larger
  // than the viewport pins to the margin instead of going negative.
  function clampPanel(rect, viewport, margin) {
    var r = rect || {}; var v = viewport || {};
    var m = Math.max(0, finite(margin, 8));
    var w = Math.max(0, finite(r.width, 0));
    var h = Math.max(0, finite(r.height, 0));
    var vw = Math.max(1, finite(v.width, 1));
    var vh = Math.max(1, finite(v.height, 1));
    return {
      x: clamp(finite(r.x, m), m, Math.max(m, vw - w - m)),
      y: clamp(finite(r.y, m), m, Math.max(m, vh - h - m))
    };
  }

  // A user-dragged panel keeps its relative spot across a switch
  // (right-anchored panels never reach here; CSS right:16px holds).
  function remapPanel(rect, oldViewport, newViewport, margin) {
    var r = rect || {};
    var ow = Math.max(1, finite(oldViewport && oldViewport.width, 1));
    var oh = Math.max(1, finite(oldViewport && oldViewport.height, 1));
    var nw = Math.max(1, finite(newViewport && newViewport.width, 1));
    var nh = Math.max(1, finite(newViewport && newViewport.height, 1));
    return clampPanel({
      x: finite(r.x, 0) * nw / ow,
      y: finite(r.y, 0) * nh / oh,
      width: r.width, height: r.height
    }, newViewport, margin);
  }

  // Context menu: flip to the other side of the cursor near an edge
  // (clamping alone slid the menu under the pet and away from the
  // click point); clamp only when neither side fits.
  function menuPosition(clientX, clientY, menuW, menuH, viewport) {
    var v = viewport || {};
    var vw = Math.max(1, finite(v.width, 1));
    var vh = Math.max(1, finite(v.height, 1));
    var w = Math.max(0, finite(menuW, 180));
    var h = Math.max(0, finite(menuH, 310));
    var x = finite(clientX, 0);
    var y = finite(clientY, 0);
    if (x + w > vw - 4 && x - w >= 4) x = x - w;
    if (y + h > vh - 4 && y - h >= 4) y = y - h;
    return {
      x: Math.round(clamp(x, 0, Math.max(0, vw - w - 4))),
      y: Math.round(clamp(y, 0, Math.max(0, vh - h - 4)))
    };
  }

  // Speech-bubble anchor: the old fixed 125px half-width clamp pushed
  // the bubble off-screen on viewports narrower than 250px.
  function bubbleAnchor(petX, petY, spriteSize, viewport, halfWidth, opts) {
    var v = viewport || {};
    var o = opts || {};
    var vw = Math.max(1, finite(v.width, 1));
    var vh = Math.max(1, finite(v.height, 1));
    var half = Math.min(Math.max(0, finite(halfWidth, 125)), Math.max(0, vw / 2 - 4));
    return {
      x: Math.round(clamp(finite(petX, vw / 2), half, Math.max(half, vw - half))),
      y: Math.round(clamp(finite(petY, vh) - finite(spriteSize, 160) + finite(o.lift, 14),
        Math.min(finite(o.minY, 70), vh), vh))
    };
  }

  // "Follow the cursor's display" decision (main.js polls): switch only
  // after the cursor rests on another display for the dwell time, never
  // in quiet mode, never twice inside the cooldown — sweeping the mouse
  // across screens must not drag the pet along like a trailer.
  function nextFollowDisplay(state, input) {
    var s = state || {};
    var next = {
      candidateId: (s.candidateId === undefined ? null : s.candidateId),
      candidateSince: finite(s.candidateSince, 0),
      lastSwitchAt: finite(s.lastSwitchAt, 0)
    };
    var inp = input || {};
    var now = finite(inp.now, 0);
    var cursorId = (inp.cursorDisplayId === undefined ? null : inp.cursorDisplayId);
    var currentId = (inp.currentDisplayId === undefined ? null : inp.currentDisplayId);
    if (!inp.enabled || inp.quiet || cursorId === null || cursorId === currentId) {
      next.candidateId = null;
      next.candidateSince = 0;
      return { state: next, switchTo: null };
    }
    if (next.candidateId !== cursorId) {
      next.candidateId = cursorId;
      next.candidateSince = now;
      return { state: next, switchTo: null };
    }
    if (now - next.candidateSince >= CONFIG.followDwellMs &&
        now - next.lastSwitchAt >= CONFIG.followCooldownMs) {
      next.candidateId = null;
      next.candidateSince = 0;
      next.lastSwitchAt = now;
      return { state: next, switchTo: cursorId };
    }
    return { state: next, switchTo: null };
  }

  return {
    CONFIG: CONFIG,
    effectiveDpr: effectiveDpr,
    classifyResize: classifyResize,
    remapX: remapX,
    remapGroundY: remapGroundY,
    remapCast: remapCast,
    clampPanel: clampPanel,
    remapPanel: remapPanel,
    menuPosition: menuPosition,
    bubbleAnchor: bubbleAnchor,
    nextFollowDisplay: nextFollowDisplay
  };
});
