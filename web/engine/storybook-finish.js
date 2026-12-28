/**
 * storybook-finish.js — R17 picture-book finish for the character body.
 *
 * The flagship pets keep their code-pixel identity (cowboy hat, tail
 * rings, orange-cat sprite frames); this layer only adds the printed
 * picture-book surface on top of the finished sprite:
 *   - storybook: warm-brown ink outline hugging the silhouette +
 *     translucent watercolor wash (warm light top-left, cool shade
 *     bottom-right) + deterministic paper grain, all clipped to the
 *     sprite alpha so recognition shapes never move.
 *   - sticker:   the same, plus a wider cream-white die-cut border
 *     outside the ink line (optional, wardrobe preference).
 *   - off:       plain sprite, byte-for-byte the old draw.
 *
 * Hosts stay line-neutral (god-file ceilings): sprite-renderer swaps
 * its two drawImage calls for drawFinishedCanvas / drawFinishedFrame.
 * Imported single-PNG characters are deliberately untouched — their
 * owner's art keeps its own edges (pseudo-rig path unchanged).
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.storybookFinish = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var MODES = Object.freeze(['storybook', 'sticker', 'off']);
  var MODE_LABELS = Object.freeze({
    storybook: '绘本描边',
    sticker: '贴纸白边',
    off: '原像素'
  });
  var STORAGE_KEY = 'storybookFinish';

  // Finish recipe. Radii are fractions of the sprite's longer side so
  // the ink line scales with the pet instead of the window.
  var SPEC = Object.freeze({
    inkColor: 'rgba(74, 44, 26, 0.88)',
    inkRadiusRatio: 0.016,
    stickerColor: 'rgba(255, 250, 238, 0.97)',
    stickerRadiusRatio: 0.045,
    washWarm: 'rgba(255, 183, 102, 0.07)',
    washCool: 'rgba(96, 120, 168, 0.05)',
    grainCount: 90,
    grainAlpha: 0.03,
    dilationSteps: 12
  });

  function normalizeMode(value) {
    return MODES.indexOf(value) >= 0 ? value : 'storybook';
  }
  function nextMode(value) {
    var cur = normalizeMode(value);
    return MODES[(MODES.indexOf(cur) + 1) % MODES.length];
  }

  // Ring offsets for silhouette dilation (outline = tinted copies of
  // the sprite stamped around a circle, original drawn back on top).
  function dilationOffsets(radius, steps) {
    var out = [];
    var n = Math.max(4, Math.round(steps) || SPEC.dilationSteps);
    if (!(radius >0)) return out;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      out.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
    }
    return out;
  }

  // Deterministic paper grain: same seed -> same speckle field, so the
  // texture does not boil between frames.
  function grainPoints(width, height, count, seed) {
    var s = (seed >>>0) || 0x9e3779b9;
    function rnd() {
      s = (s + 0x6d2b79f5) >>>0;
      var t = s;
      t = Math.imul(t ^ (t >>>15), t | 1);
      t ^= t + Math.imul(t ^ (t >>>7), t | 61);
      return ((t ^ (t >>>14)) >>>0) / 4294967296;
    }
    var pts = [];
    var n = Math.max(0, Math.round(count) || 0);
    for (var i = 0; i < n; i++) {
      pts.push({
        x: rnd() * width,
        y: rnd() * height,
        r: 0.5 + rnd() * 1.1,
        a: 0.35 + rnd() * 0.65,
        dark: rnd() >0.45
      });
    }
    return pts;
  }

  // ---- browser canvas machinery (inert under Node tests) ----
  var scratch = null;   // {out, outCtx, sil, silCtx}
  var frameCache = new Map();
  var FRAME_CACHE_CAP = 72;
  var modeCache = { value: 'storybook', at: 0 };

  function currentMode() {
    var now = Date.now();
    if (now - modeCache.at < 400) return modeCache.value;
    modeCache.at = now;
    try {
      var storage = root && root.PetApp && root.PetApp.storage;
      modeCache.value = normalizeMode(storage && storage.get(STORAGE_KEY, 'storybook'));
    } catch (_) {
      modeCache.value = 'storybook';
    }
    return modeCache.value;
  }
  function setMode(value) {
    var mode = normalizeMode(value);
    modeCache = { value: mode, at: Date.now() };
    frameCache.clear();
    try {
      var storage = root && root.PetApp && root.PetApp.storage;
      if (storage) storage.set(STORAGE_KEY, mode);
    } catch (_) { /* preference is best-effort */ }
    return mode;
  }

  function ensureScratch() {
    if (!scratch) {
      var doc = root.document;
      scratch = {
        out: doc.createElement('canvas'),
        sil: doc.createElement('canvas')
      };
      scratch.outCtx = scratch.out.getContext('2d');
      scratch.silCtx = scratch.sil.getContext('2d');
    }
    return scratch;
  }

  function tintedSilhouette(src, w, h, color) {
    var sc = ensureScratch();
    if (sc.sil.width !== w || sc.sil.height !== h) {
      sc.sil.width = w; sc.sil.height = h;
    }
    var c = sc.silCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false; // R51: never bilinear the silhouette
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, w, h);
    c.drawImage(src, 0, 0, w, h);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'source-over';
    return sc.sil;
  }

  /**
   * Render `src` (a canvas already holding the sprite at w x h) with
   * the finish applied. Returns {canvas, pad} where pad is the extra
   * margin (in src pixels) the outline added on every side; the
   * returned canvas is scratch space — draw it before the next call.
   */
  var washCache = { key: '', canvas: null };
  function washCanvas(w, h, longSide) {
    var key = w + 'x' + h;
    if (washCache.key === key && washCache.canvas) return washCache.canvas;
    var doc = root.document;
    var c = doc.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    var warm = g.createRadialGradient(
      w * 0.3, h * 0.22, longSide * 0.08,
      w * 0.3, h * 0.22, longSide * 0.95);
    warm.addColorStop(0, SPEC.washWarm);
    warm.addColorStop(1, 'rgba(255, 183, 102, 0)');
    g.fillStyle = warm;
    g.fillRect(0, 0, w, h);
    var cool = g.createRadialGradient(
      w * 0.78, h * 0.88, longSide * 0.08,
      w * 0.78, h * 0.88, longSide * 0.9);
    cool.addColorStop(0, SPEC.washCool);
    cool.addColorStop(1, 'rgba(96, 120, 168, 0)');
    g.fillStyle = cool;
    g.fillRect(0, 0, w, h);
    var pts = grainPoints(w, h, SPEC.grainCount, 0x51ab3);
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      g.fillStyle = p.dark
        ? 'rgba(90, 58, 34,' + (SPEC.grainAlpha * p.a).toFixed(3) + ')'
        : 'rgba(255, 252, 244,' + (SPEC.grainAlpha * p.a).toFixed(3) + ')';
      // R51: square 1px grain, not AA arcs (pixel surface, not paper blur)
      g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    washCache = { key: key, canvas: c };
    return c;
  }

  function applyFinish(src, w, h, mode) {
    var m = normalizeMode(mode);
    var longSide = Math.max(w, h);
    var inkR = Math.max(1, longSide * SPEC.inkRadiusRatio);
    var stickerR = m === 'sticker' ? Math.max(inkR + 1, longSide * SPEC.stickerRadiusRatio) : 0;
    var pad = Math.ceil(Math.max(inkR, stickerR)) + 1;
    var ow = w + pad * 2;
    var oh = h + pad * 2;
    var sc = ensureScratch();
    if (sc.out.width !== ow || sc.out.height !== oh) {
      sc.out.width = ow; sc.out.height = oh;
    }
    var ctx = sc.outCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, ow, oh);
    ctx.imageSmoothingEnabled = false; // R51: smoothing here baked the blur halo

    function stamp(color, radius) {
      var sil = tintedSilhouette(src, w, h, color);
      // R42 CPU fix: this runs every frame for the procedural pet.
      // The ink radius is ~2.6px at display size — 8 directions on a
      // single ring cover it; the old 12x2=24 full-sprite stamps were
      // the renderer's top CPU cost (drawImage 863ms/5s idle in
      // profiling). Wider sticker borders keep the denser stamp.
      var steps = radius <= 3.5 ? 8 : SPEC.dilationSteps;
      var rings = radius <= 3.5 ? 1 : 2;
      var offs = dilationOffsets(radius, steps);
      // Two rings (outer + half radius) keep the line solid at corners.
      // R51: integer stamp offsets (deduped) — fractional cos/sin stamps
      // with smoothing smeared the ink into a soft halo around every edge.
      var seen = {};
      for (var ring = 0; ring < rings; ring++) {
        var scale = ring === 0 ? 1 : 0.55;
        for (var i = 0; i < offs.length; i++) {
          var ox = Math.round(offs[i].x * scale);
          var oy = Math.round(offs[i].y * scale);
          var k = ox + ',' + oy;
          if (seen[k]) continue;
          seen[k] = 1;
          ctx.drawImage(sil, pad + ox, pad + oy, w, h);
        }
      }
    }
    if (stickerR >0) stamp(SPEC.stickerColor, stickerR);
    stamp(SPEC.inkColor, inkR);

    ctx.drawImage(src, pad, pad, w, h);

    // Watercolor wash + paper grain, clipped to sprite alpha.
    // R42: pre-rendered once per sprite size (gradients + 90 grain
    // arcs per frame were pure repeat work; the field is seeded and
    // static), then stamped with a single source-atop drawImage.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(washCanvas(w, h, longSide), pad, pad, w, h);
    ctx.globalCompositeOperation = 'source-over';
    return { canvas: sc.out, pad: pad };
  }

  // Host entry: procedural sprite already rendered into `src`canvas;
  // draw it into ctx at (dx, dy, dw, dh), finish included. Off mode
  // (or any failure) is exactly the old plain drawImage.
  function drawFinishedCanvas(ctx, src, dx, dy, dw, dh) {
    ctx.imageSmoothingEnabled = false; // R51 full-chain nearest
    dx = Math.round(dx); dy = Math.round(dy);
    dw = Math.round(dw); dh = Math.round(dh);
    var mode = currentMode();
    if (mode === 'off' || !src || !src.width) {
      ctx.drawImage(src, dx, dy, dw, dh);
      return;
    }
    try {
      var fin = applyFinish(src, src.width, src.height, mode);
      var scaleX = dw / src.width;
      var scaleY = dh / src.height;
      ctx.drawImage(fin.canvas,
        dx - fin.pad * scaleX, dy - fin.pad * scaleY,
        dw + fin.pad * 2 * scaleX, dh + fin.pad * 2 * scaleY);
    } catch (_) {
      ctx.drawImage(src, dx, dy, dw, dh);
    }
  }

  // Host entry: one spritesheet frame. Finished frames are cached
  // (static art), keyed by caller-supplied identity + mode.
  function drawFinishedFrame(ctx, img, sx, sy, fw, fh, dx, dy, dw, dh, cacheKey) {
    ctx.imageSmoothingEnabled = false; // R51 full-chain nearest
    dx = Math.round(dx); dy = Math.round(dy);
    dw = Math.round(dw); dh = Math.round(dh);
    var mode = currentMode();
    if (mode === 'off' || !cacheKey) {
      ctx.drawImage(img, sx, sy, fw, fh, dx, dy, dw, dh);
      return;
    }
    try {
      var key = cacheKey + '|' + mode + '|' + fw + 'x' + fh;
      var hit = frameCache.get(key);
      if (!hit) {
        // Supersample the pixel frame x3 (nearest) so the ink line and
        // watercolor wash render smooth instead of one chunky frame px.
        var SS = 3;
        var doc = root.document;
        var frame = doc.createElement('canvas');
        frame.width = fw * SS; frame.height = fh * SS;
        var fctx = frame.getContext('2d');
        fctx.imageSmoothingEnabled = false;
        fctx.drawImage(img, sx, sy, fw, fh, 0, 0, fw * SS, fh * SS);
        var fin = applyFinish(frame, fw * SS, fh * SS, mode);
        var keep = doc.createElement('canvas');
        keep.width = fin.canvas.width; keep.height = fin.canvas.height;
        var kctx = keep.getContext('2d'); kctx.imageSmoothingEnabled = false; kctx.drawImage(fin.canvas, 0, 0);
        hit = { canvas: keep, padRatio: fin.pad / (fw * SS) };
        if (frameCache.size >= FRAME_CACHE_CAP) frameCache.clear();
        frameCache.set(key, hit);
      }
      ctx.drawImage(hit.canvas,
        dx - hit.padRatio * dw, dy - hit.padRatio * dh,
        dw + hit.padRatio * 2 * dw, dh + hit.padRatio * 2 * dh);
    } catch (_) {
      ctx.drawImage(img, sx, sy, fw, fh, dx, dy, dw, dh);
    }
  }

  return Object.freeze({
    MODES: MODES,
    MODE_LABELS: MODE_LABELS,
    STORAGE_KEY: STORAGE_KEY,
    SPEC: SPEC,
    FRAME_CACHE_CAP: FRAME_CACHE_CAP,
    normalizeMode: normalizeMode,
    nextMode: nextMode,
    dilationOffsets: dilationOffsets,
    grainPoints: grainPoints,
    currentMode: currentMode,
    setMode: setMode,
    applyFinish: applyFinish,
    drawFinishedCanvas: drawFinishedCanvas,
    drawFinishedFrame: drawFinishedFrame
  });
});
