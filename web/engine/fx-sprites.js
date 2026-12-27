/**
 * fx-sprites.js — R10 split from pet-engine.js: pixel FX painters (UMD).
 *
 * Verbatim move of the food/particle pixel painters and their hoisted
 * maps/palettes. They closed over exactly one thing — the stage 2D context —
 * so the factory injects it: createFxSprites(ctx) returns painters with the
 * identical names/signatures pet-engine call sites already use. Node tests
 * drive them with a recording fake ctx.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.fxSprites = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Hoisted constant pixel maps/palettes & cached radial sprites (zero per-frame GC)
  const PIXEL_APPLE_MAP = [
    '....gg....', '...g.s....', '..ooooooo.', '.orrrrrrro', 'orhhrrrrro',
    'orrhrrrrro', 'orrrrrrdro', 'orrrrrddro', '.orrrddro.', '..oooooo..'
  ];
  const PIXEL_APPLE_PAL = { o: '#2b1810', r: '#e03c3c', h: '#ff9696', d: '#9c1e24', s: '#6e4222', g: '#54b054' };
  const PIXEL_BAMBOO_MAP = [
    '...oo...', '..oggo..', '..olgo..', '.ooggoo.', '.olgggo.',
    '.ooccoo.', 'oolgggoo', 'ooccccoo', 'oolggdoo', '.oooooo.'
  ];
  const PIXEL_BAMBOO_PAL = { o: '#2b1810', g: '#63b34d', l: '#9be06e', d: '#3c7a30', c: '#d9c88a' };
  const PIXEL_HEART_MAP = ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'];
  const CRIMSON_HEART_MAP = ['.vv.vv.', 'vrrvrrv', 'vrhrrrv', '.vrrrv.', '..vrv..', '...v...'];
  const CRIMSON_HEART_PAL = { v: '#6d1b4b', r: '#e91e63', h: '#ff9ec7' };
  const PIXEL_BAT_MAP_A = ['k.......k', 'kk.k.k.kk', 'kkkkrkkkk', '.kkvvvkk.', '...kvk...'];
  const PIXEL_BAT_MAP_B = ['...k.k...', '.kkkrkkk.', 'kkkvvvkkk', 'kk..k..kk', 'k.......k'];
  const PIXEL_BAT_PAL = { k: '#1e1026', v: '#5e1a4a', r: '#ff3868' };

  function createFxSprites(ctx) {
    function drawPixelApple(cx, cy) {
      const s = 3;
      const ox = Math.round(cx - 5 * s);
      const oy = Math.round(cy - 6 * s);
      for (let r = 0; r < PIXEL_APPLE_MAP.length; r++) {
        const row = PIXEL_APPLE_MAP[r];
        for (let c = 0; c < row.length; c++) {
          const col = PIXEL_APPLE_PAL[row[c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(ox + c * s, oy + r * s, s, s);
          }
        }
      }
    }

    function drawPixelBamboo(cx, cy) {
      const s = 3;
      const ox = Math.round(cx - 4 * s);
      const oy = Math.round(cy - 7 * s);
      for (let r = 0; r < PIXEL_BAMBOO_MAP.length; r++) {
        const row = PIXEL_BAMBOO_MAP[r];
        for (let c = 0; c < row.length; c++) {
          const col = PIXEL_BAMBOO_PAL[row[c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(ox + c * s, oy + r * s, s, s);
          }
        }
      }
    }

    function drawPixelHeart(x, y, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 3;
      ctx.fillStyle = '#ff5b7f';
      for (let r = 0; r < PIXEL_HEART_MAP.length; r++) {
        const row = PIXEL_HEART_MAP[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] === 'r') ctx.fillRect(Math.round(x + c * s), Math.round(y + r * s), s, s);
        }
      }
      ctx.restore();
    }

    function drawPixelStar(x, y, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 3;
      ctx.fillStyle = '#ffd64d';
      ctx.fillRect(Math.round(x + s), Math.round(y), s, s * 3);
      ctx.fillRect(Math.round(x), Math.round(y + s), s * 3, s);
      ctx.restore();
    }

    // Glowing crimson-violet pixel heart (Lilith signature particle)
    function drawCrimsonHeart(x, y, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 3;
      for (let r = 0; r < CRIMSON_HEART_MAP.length; r++) {
        const row = CRIMSON_HEART_MAP[r];
        for (let c = 0; c < row.length; c++) {
          const col = CRIMSON_HEART_PAL[row[c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(Math.round(x + c * s), Math.round(y + r * s), s, s);
          }
        }
      }
      ctx.restore();
    }

    // Animated 2-frame flapping pixel mini-bat
    function drawPixelBat(x, y, alpha, life) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = 2;
      const map = (Math.floor(life * 10) % 2 === 0) ? PIXEL_BAT_MAP_A : PIXEL_BAT_MAP_B;
      for (let r = 0; r < map.length; r++) {
        const row = map[r];
        for (let c = 0; c < row.length; c++) {
          const col = PIXEL_BAT_PAL[row[c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(Math.round(x + c * s), Math.round(y + r * s), s, s);
          }
        }
      }
      ctx.restore();
    }

    // Arcane magenta-violet twinkling magic sparkle
    function drawArcaneSparkle(x, y, alpha, life) {
      ctx.save();
      ctx.globalAlpha = alpha * (0.65 + 0.35 * Math.sin(life * 18));
      const s = 3;
      const ox = Math.round(x);
      const oy = Math.round(y);
      ctx.fillStyle = '#c84bff';
      ctx.fillRect(ox + s, oy, s, s * 3);
      ctx.fillRect(ox, oy + s, s * 3, s);
      ctx.fillStyle = '#ffd1f3';
      ctx.fillRect(ox + s, oy + s, s, s);
      ctx.restore();
    }

    function drawElectricSpark(p, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const s = p.size || 4;
      const ox = Math.round(p.x);
      const oy = Math.round(p.y);
      ctx.fillStyle = '#ffbf00';
      ctx.fillRect(ox - 1, oy - 1, s + 2, s + 2);
      ctx.fillStyle = alpha > 0.55 ? '#ffffff' : '#fff04d';
      ctx.fillRect(ox, oy, s, s);
      ctx.restore();
    }

    function strokePolyline(pts) {
      if (!pts || pts.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    }

    return {
      drawPixelApple: drawPixelApple,
      drawPixelBamboo: drawPixelBamboo,
      drawPixelHeart: drawPixelHeart,
      drawPixelStar: drawPixelStar,
      drawCrimsonHeart: drawCrimsonHeart,
      drawPixelBat: drawPixelBat,
      drawArcaneSparkle: drawArcaneSparkle,
      drawElectricSpark: drawElectricSpark,
      strokePolyline: strokePolyline
    };
  }

  return {
    createFxSprites: createFxSprites,
    PIXEL_APPLE_MAP: PIXEL_APPLE_MAP,
    PIXEL_BAMBOO_MAP: PIXEL_BAMBOO_MAP,
    PIXEL_HEART_MAP: PIXEL_HEART_MAP,
    CRIMSON_HEART_MAP: CRIMSON_HEART_MAP,
    PIXEL_BAT_MAP_A: PIXEL_BAT_MAP_A,
    PIXEL_BAT_MAP_B: PIXEL_BAT_MAP_B
  };
});
