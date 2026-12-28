'use strict';
// R66: cowboy red-panda extreme-pixel clean pass. Owner feedback
// 2026-12-28: the scarf was "several rectangles stacked together, very
// muddy" — clean visual beats detail density. Lock it: the scarf is a
// single flat colour (no hi/dk shade strips, no paisley), and the
// hat/vest/paws/tail carry no stacked highlight/shade strips either.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(
  path.join(root, 'web/characters/cowboy-panda.js'), 'utf8');

function loadCowboy() {
  let def = null;
  const window = { PetApp: { characters: { register(d) { def = d; } } } };
  new Function('window', src)(window);
  return def;
}
const idlePet = {
  animTime: 0.35, state: 'idle', dir: 1, x: 0, y: 0,
  isBlinking: false, blink01: 0, hatLagY: 0, targetFood: null,
  pose: { tailSeg0Y: 0, tailSeg1Y: 0, tailSeg2Y: 0, earLagYL: 0, earLagYR: 0,
    scarf0X: 0, scarf0Y: 0, scarf1X: 0, scarf1Y: 0, scarf2X: 0, scarf2Y: 0,
    expression: { eyeOpen: 1, eyeArc: 0, eyeWide: 0, browRaise: 0,
      browAngle: 0, mouthCurve: 0.3, mouthOpen: 0, mouthWidth: 0.5, cheek: 0.4 } }
};
function ops(pu, accessories) {
  const out = [];
  const ctx = { fillStyle: '', globalAlpha: 1,
    fillRect(x, y, w, h) { out.push({ x, y, w, h, c: this.fillStyle }); } };
  loadCowboy().draw(ctx, idlePet,
    { accessories: accessories || {}, pixelUnit: pu });
  return out;
}

test('r66 scarf: one flat colour, fringe teeth, no shade strips', () => {
  // Palette carries no scarf shade colours at all.
  assert.doesNotMatch(src, /scarfHi|scarfDk/);
  for (const [acc, colour] of [[{}, '#d9383a'], [{ blueScarf: true }, '#3973b5']]) {
    const list = ops(5, acc);
    const scarf = list.filter((o) => o.c === colour);
    // 3 trailing fills + wrap + knot + hanging tail + 3 fringe teeth.
    assert.equal(scarf.length, 9, 'scarf ops ' + JSON.stringify(acc));
    const fringe = scarf.filter((o) => o.w < 1 && o.h === 1);
    assert.equal(fringe.length, 3, 'three fringe teeth in scarf colour');
    // The old mud colours never appear.
    for (const mud of ['#f25e56', '#981f24', '#639ee0', '#224a7a']) {
      assert.equal(list.filter((o) => o.c === mud).length, 0, mud + ' gone');
    }
  }
});

test('r66 audit: hat/vest/paws/tail carry no stacked strips', () => {
  assert.doesNotMatch(src, /hatHi|vestHi|pawHi|bootHi|santaHi|creamSh/);
  const list = ops(5);
  // Flat-shape budget: 95 idle ops / 19 colours at R66 (125/26 at R65).
  assert.ok(list.length <= 100, 'idle ops ' + list.length);
  assert.ok(new Set(list.map((o) => o.c)).size <= 20, 'colour census');
  // Sub-grid ops are only soles + fringe + mouth segments.
  const sub = list.filter((o) => o.w < 1 || o.h < 1);
  assert.ok(sub.length <= 10, 'sub-grid ops ' + sub.length);
  assert.equal(list.filter((o) => o.w < 0.5 || o.h < 0.5).length, 0);
  // Tail rings survive the clean-up (identity), as wide bands.
  assert.equal(list.filter((o) => o.c === '#f2b872').length, 3);
  // Santa hat is flat red + white, no highlight block.
  const santa = ops(5, { santaHat: true });
  assert.equal(santa.filter((o) => o.c === '#f56262').length, 0);
  assert.ok(santa.filter((o) => o.c === '#d9383a').length >= 3);
});

test('r66 scales: 125%/150% edges stay integer, grid/anchors unchanged', () => {
  const def = loadCowboy();
  assert.equal(def.gridSize, 40);
  assert.equal(def.baseScale, 4);
  assert.deepEqual(def.accessoryAnchors,
    { headTop: { x: 0.5375, y: 0.125 }, eyes: { x: 0.5375, y: 0.425, width: 0.325 } });
  for (const pu of [5, 6]) { // 125% / 150%
    for (const o of ops(pu)) {
      for (const v of [o.x, o.y, o.w, o.h]) {
        assert.ok(Math.abs(v * pu - Math.round(v * pu)) < 1e-9,
          'integer edge pu=' + pu + ' ' + JSON.stringify(o));
      }
      assert.ok(o.x >= -0.01 && o.y >= -0.01 &&
        o.x + o.w <= 40.01 && o.y + o.h <= 40.01, 'inside grid');
    }
  }
});
