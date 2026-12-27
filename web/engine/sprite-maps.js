/**
 * sprite-maps.js — R10 split from sprite-renderer.js: hoisted pixel-art maps
 * & palettes for universal accessories and emotion overlays (UMD, pure data).
 *
 * Verbatim move (per-frame allocation avoidance unchanged): sprite-renderer
 * aliases these exact arrays. Rows are rectangular; '.' = transparent.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.spriteMaps = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const ACC_SHADES_MAP = [
    'oooooooooooooo',
    'owwkko..owwkko',
    'okwkko..okwkko',
    'okkkoo..okkkoo',
    '.oooo....oooo.'
  ];
  const ACC_SHADES_PAL = { o: '#141118', k: '#282436', w: '#e8f6ff' };
  const ACC_SPROUT_MAP = [
    '.gg..gg.',
    'glggglgg',
    '.gg..gg.',
    '...dd...',
    '...dd...',
    '...dd...'
  ];
  const ACC_SPROUT_PAL = { g: '#4ea843', l: '#8ce35d', d: '#2f6e2a' };
  const ACC_CROWN_MAP = [
    'o...ooo...o',
    'oy..oyo..yo',
    'oyyooyyooyo',
    'oyryoybyryo',
    'oyyyyyyyyyo',
    '.ooooooooo.'
  ];
  const ACC_CROWN_PAL = { o: '#3a2318', y: '#ffd447', r: '#e84359', b: '#4fa3f7' };
  const ACC_HALO_MAP = [
    '..gggggggg..',
    '.gllggggllg.',
    'gg........gg',
    '.gllggggllg.',
    '..gggggggg..'
  ];
  const ACC_HALO_PAL = { g: '#ffcf40', l: '#fff4a3' };
  const OVERLAY_SWEAT_MAP = [
    '..b..',
    '.bwb.',
    'bwwbb',
    'bbbbb',
    '.bbb.'
  ];
  const OVERLAY_QMARK_MAP = [
    '.ooo.',
    'o...o',
    '...o.',
    '..o..',
    '.....',
    '..o..'
  ];
  const OVERLAY_PAW_MAP = [
    '.o.o.',
    'o.o.o',
    '.ooo.',
    '.ooo.'
  ];
  const UNIVERSAL_ACC_IDS = ['halo', 'sprout', 'crown', 'shades'];

  return {
    ACC_SHADES_MAP: ACC_SHADES_MAP,
    ACC_SHADES_PAL: ACC_SHADES_PAL,
    ACC_SPROUT_MAP: ACC_SPROUT_MAP,
    ACC_SPROUT_PAL: ACC_SPROUT_PAL,
    ACC_CROWN_MAP: ACC_CROWN_MAP,
    ACC_CROWN_PAL: ACC_CROWN_PAL,
    ACC_HALO_MAP: ACC_HALO_MAP,
    ACC_HALO_PAL: ACC_HALO_PAL,
    OVERLAY_SWEAT_MAP: OVERLAY_SWEAT_MAP,
    OVERLAY_QMARK_MAP: OVERLAY_QMARK_MAP,
    OVERLAY_PAW_MAP: OVERLAY_PAW_MAP,
    UNIVERSAL_ACC_IDS: UNIVERSAL_ACC_IDS
  };
});
