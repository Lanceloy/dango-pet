/**
 * sprite-maps.js — R10 split from sprite-renderer.js: hoisted pixel-art maps
 * & palettes for universal accessories and emotion overlays (UMD, pure data).
 *
 * Verbatim move (per-frame allocation avoidance unchanged): sprite-renderer
 * aliases these exact arrays. Rows are rectangular; '.' = transparent.
 *
 * R47: universal accessories redrawn at 2x density (shades 14x5 -> 28x10,
 * sprout 8x6 -> 16x12, crown 11x6 -> 22x12, halo 12x5 -> 24x10) to match
 * the R45 detail pass on the built-in characters. Physical on-desktop
 * size is unchanged: sprite-renderer derives the pixel unit from the
 * map dimensions, so anchors and footprint stay exactly where they were.
 * Hard pixel edges only (no alpha ramp in the maps); extra palette
 * shades carry the detail (lens shine diagonal, leaf veins, crown gems
 * + band shading, halo inner shadow + corner sparkles).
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
    '.orrrrrrrro......orrrrrrrro.',
    'offfffffffforrrroffffffffffo',
    'ooflbbswlfooffffooflbbswlfoo',
    '.ofllbswllfo.....ofllbswllfo',
    '.ofllbswldfo.....ofllbswldfo',
    '.oflbswlldfo.....oflbswlldfo',
    '.ofbswllddfo.....ofbswllddfo',
    '..ofswllddfo......ofswllddfo',
    '..offfffffo.......offfffffo.',
    '...oooooo..........oooooo...'
  ];
  const ACC_SHADES_PAL = {
    o: '#141118', f: '#252a34', r: '#4a5264',
    d: '#0d1b2a', l: '#1b3a5c', b: '#3874a8',
    s: '#a8e6ff', w: '#ffffff'
  };
  const ACC_SPROUT_MAP = [
    '.oooo......oooo.',
    'ohhhlo....olhhho',
    'ohlvggo..oggvlho',
    'oglgvggooggvglgo',
    '.oggdvgoogvdggo.',
    '..ooddvttvddoo..',
    '...oooottoooo...',
    '......otto......',
    '......otto......',
    '......otto......',
    '.....otttto.....',
    '.....oooooo.....'
  ];
  const ACC_SPROUT_PAL = {
    o: '#1b431e', d: '#2e7d32', t: '#388e3c',
    g: '#4caf50', l: '#81c784', h: '#c8f77a', v: '#e8ffb3'
  };
  const ACC_CROWN_MAP = [
    '.........oooo.........',
    '.ooo....owllwo....ooo.',
    'owlo....oggggo....olwo',
    'ogdo.....ollo.....odgo',
    '.oo.....olgglo.....oo.',
    '.ogo...olgggglo...ogo.',
    '.olgo.olgggggglo.oglo.',
    '..ollllllllllllllllo..',
    '..oggwbgggwwgggbwggo..',
    '..odgbbgggrrgggbbgdo..',
    '..oddddddddddddddddo..',
    '...oooooooooooooooo...'
  ];
  const ACC_CROWN_PAL = {
    o: '#4a2b00', d: '#b8760a', g: '#f2b705', l: '#ffe066',
    w: '#fffdf0', r: '#e5253f', b: '#2196f3'
  };
  const ACC_HALO_MAP = [
    '..h..................h..',
    '.hwh...oooooooooo...hwh.',
    '..h.ooohhllllllhhooo.h..',
    '.oohhlsssssssssssslhhoo.',
    'oohlso............oslhoo',
    'ooggso............osggoo',
    '.ooggllssssssssssllggoo.',
    '..oogghhllllllllhhggoo..',
    '....oooggggggggggooo....',
    '.......oooooooooo.......'
  ];
  const ACC_HALO_PAL = {
    o: '#8a5300', s: '#c87d0a', g: '#f7b917',
    l: '#ffe566', h: '#fff9c4', w: '#ffffff'
  };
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
