'use strict';
// R70 unified visual system (Lance 2026-12-28): one desktop world, two
// characters; shared outline/shadow/expression/rhythm law; panda never
// gets a sticker outer edge; one finish switch drives both companions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vs = require('../web/engine/visual-system.js');
const ground25 = require('../web/engine/ground25.js');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('r70 panda never receives a sticker outer edge in any mode', () => {
  for (const mode of ['storybook', 'sticker', 'off', 'bogus']) {
    assert.equal(vs.pandaStickerEdge(mode), false, mode);
  }
  assert.equal(vs.OUTLINE.pandaStickerWidth, 0);
  const finish = read('web/engine/storybook-finish.js');
  assert.match(finish, /var stickerR = 0;/, 'finish stamps no white edge on panda');
});

test('r70 one finish switch maps both characters', () => {
  assert.equal(vs.catEdgeFor('storybook').enabled, true);
  assert.equal(vs.catEdgeFor('storybook').width, vs.OUTLINE.catStickerWidth);
  assert.ok(vs.catEdgeFor('sticker').width > vs.catEdgeFor('storybook').width,
    'sticker mode widens the cat die-cut border');
  assert.equal(vs.catEdgeFor('off').enabled, false);
  assert.equal(vs.finishFor('off').panda.ink, false);
  assert.equal(vs.finishFor('storybook').panda.ink, true);
  const renderer = read('web/engine/sprite-renderer.js');
  // R78: live totalScale feeds the border law (was mode-only).
  assert.match(renderer, /catEdgeFor\(fin\.currentMode\(\), totalScale\)/);
  const wardrobe = read('web/tools/wardrobe.js');
  assert.ok(!wardrobe.includes('btn-pref-sticker'), 'separate sticker toggle deleted');
});

test('r70 shadow law shared with ground25 geometry', () => {
  assert.equal(vs.SHADOW.rxRatio, ground25.CONFIG.shadowRxRatio);
  const sh = ground25.shadowAt(0.82, 0, 160);
  assert.ok(Math.abs(sh.ry / sh.rx - vs.SHADOW.ryRatio) < 0.01);
});

test('r70 expression grammar and rhythm tokens complete', () => {
  for (const id of ['neutral', 'happy', 'shy', 'surprised', 'sleepy', 'focused']) {
    assert.ok(vs.EXPRESSIONS[id], id);
    assert.ok(vs.EXPRESSIONS[id].eyes && vs.EXPRESSIONS[id].mouth, id);
  }
  assert.ok(vs.RHYTHM.anticipationSec > 0 && vs.RHYTHM.landSettleSec > 0);
  assert.ok(vs.RHYTHM.stretchCap <= 1.25, 'stretch stays restrained');
});

test('r70 visual-system wired into index and app registries', () => {
  assert.match(read('web/index.html'), /engine\/visual-system\.js/);
  const app = read('web/app.js');
  assert.match(app, /visualSystem: 'engine\/visual-system\.js'/);
  assert.match(app, /visualSystem: \(\) =>/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'web/demo-visual-duo.html')),
    'static duo contrast page exists');
});
