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

    return {
      drawPixelApple: drawPixelApple,
      drawPixelBamboo: drawPixelBamboo,
      drawPixelHeart: drawPixelHeart,
      drawPixelStar: drawPixelStar
    };
  }

  return {
    createFxSprites: createFxSprites,
    PIXEL_APPLE_MAP: PIXEL_APPLE_MAP,
    PIXEL_BAMBOO_MAP: PIXEL_BAMBOO_MAP,
    PIXEL_HEART_MAP: PIXEL_HEART_MAP
  };
});
