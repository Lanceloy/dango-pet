'use strict';
// R51 route A: red-panda extreme pixel refinement. The blur was baked
// into the intermediate canvas (storybook finish smoothing + fractional
// dilation stamps + fractional fillRect sizes + fixed 160px offscreen
// resampled at 75/125/150%), so nearest-neighbour at the end could not
// un-blur it. Lock the crisp chain: integer edges everywhere.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function loadCowboy() {
  let def = null;
  const window = { PetApp: { characters: { register(d) { def = d; } } } };
  new Function('window', read('web/characters/cowboy-panda.js'))(window);
  return def;
}
const idlePet = {
  animTime: 0.35, state: 'idle', dir: 1, x: 0, y: 0,
  isBlinking: false, blink01: 0, hatLagY: 0, targetFood: null,
  pose: { tailSeg0Y: 0, tailSeg1Y: 0, tailSeg2Y: 0, earLagYL: 0, earLagYR: 0,
    expression: { eyeOpen: 1, eyeArc: 0, eyeWide: 0, browRaise: 0,
      browAngle: 0, mouthCurve: 0.3, mouthOpen: 0, mouthWidth: 0.5, cheek: 0.4 } }
};
function ops(pixelUnit, pet, options) {
  const out = [];
  const ctx = { fillStyle: '', globalAlpha: 1,
    fillRect(x, y, w, h) { out.push({ x, y, w, h, c: this.fillStyle }); } };
  loadCowboy().draw(ctx, pet || idlePet,
    Object.assign({ accessories: {} }, options || {}, { pixelUnit }));
  return out;
}

test('r51 cowboy: every fillRect edge integer-snapped at all scale presets', () => {
  // pixelUnit = display px per grid unit at 75/100/125/150%.
  for (const pu of [3, 4, 5, 6]) {
    const list = ops(pu);
    assert.ok(list.length > 85, 'clean ops at pu=' + pu + ': ' + list.length); // R66 flat shapes
    for (const o of list) {
      for (const v of [o.x, o.y, o.w, o.h]) {
        assert.ok(Math.abs(v * pu - Math.round(v * pu)) < 1e-9,
          'edge on integer display px pu=' + pu + ' ' + JSON.stringify(o));
      }
      assert.ok(o.x >= -0.01 && o.y >= -0.01 &&
        o.x + o.w <= 40.01 && o.y + o.h <= 40.01, 'inside grid ' + JSON.stringify(o));
    }
  }
});

test('r51 cowboy: anchors/grid unchanged, animation+accessories compatible', () => {
  const def = loadCowboy();
  assert.equal(def.gridSize, 40);
  assert.equal(def.baseScale, 4);
  assert.deepEqual(def.accessoryAnchors,
    { headTop: { x: 0.5375, y: 0.125 }, eyes: { x: 0.5375, y: 0.425, width: 0.325 } });
  const salute = ops(4, { ...idlePet, state: 'salute' });
  assert.ok(salute.length > ops(4).length, 'salute still redraws raised paw');
  for (const acc of [{ sunglasses: true }, { blueScarf: true }, { santaHat: true }]) {
    assert.ok(ops(5, idlePet, { accessories: acc }).length > 85,
      'accessory draw ' + JSON.stringify(acc));
  }
  // Default (thumbnails, no pixelUnit) stays quarter-grid snapped.
  const plain = [];
  const ctx = { fillStyle: '', globalAlpha: 1,
    fillRect(x, y, w, h) { plain.push({ x, y, w, h }); } };
  def.draw(ctx, idlePet, { accessories: {} });
  for (const o of plain) {
    assert.ok(Math.abs(o.w * 4 - Math.round(o.w * 4)) < 1e-9, 'default w snapped');
  }
});

test('r51 finish: no smoothing anywhere, integer stamps, crisp ink', () => {
  const src = read('web/engine/storybook-finish.js');
  assert.doesNotMatch(src, /imageSmoothingEnabled = true/,
    'finish chain must never bilinear');
  assert.match(src, /Math\.round\(offs\[i\]\.x \* scale\)/, 'integer dilation stamps');
  assert.match(src, /dx = Math\.round\(dx\)/, 'integer final blit origin');
  const finish = require('../web/engine/storybook-finish.js');
  const inkAlpha = Number(finish.SPEC.inkColor.match(/([\d.]+)\)$/)[1]);
  assert.ok(inkAlpha >= 0.8, 'ink edge solid, not translucent halo: ' + inkAlpha);
  assert.ok(parseFloat(finish.SPEC.washWarm.match(/([\d.]+)\)$/)[1]) <= 0.08,
    'wash faint enough not to muddy detail');
});

test('r51 renderer+css: display-sized offscreen, integer translate, pixelated wins', () => {
  const renderer = read('web/engine/sprite-renderer.js');
  assert.match(renderer, /offCanvas\.width !== displaySize/,
    'offscreen equals display size (1:1 blit at every preset)');
  assert.match(renderer, /pixelUnit: SS/, 'draw() receives pixelUnit');
  assert.match(renderer, /ctx\.translate\(Math\.round\(pet\.x \+ swayPx\), Math\.round\(pet\.y\)\)/,
    'integer screen translation');
  assert.match(renderer, /Math\.abs\(v - 1\) < 0\.012 \? 1 : v/,
    'squash deadzone snaps idle to exact 1');
  assert.ok(renderer.split('\n').length - 1 <= 2250, 'renderer ceiling held');
  const css = read('web/css/style.css');
  const stage = css.match(/#stage \{[^}]+\}/)[0];
  assert.ok(stage.indexOf('image-rendering: pixelated') >
    stage.indexOf('image-rendering: crisp-edges'),
    'pixelated declared last so it wins');
});
