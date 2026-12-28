'use strict';
// R45: sprite detail pass. Cowboy-panda keeps its 40-grid shape/anchor
// system and gains a quarter-grid (1 display px) detail layer; pixel-cat
// sheet is redrawn at 64x64 native frames with baseScale halved so the
// on-desktop size is unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function loadCharacter(rel) {
  let def = null;
  const window = { PetApp: { characters: { register(d) { def = d; } } } };
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  new Function('window', src)(window);
  assert.ok(def, rel + ' registers a character');
  return def;
}

function drawOps(def, pet, options) {
  const ops = [];
  const ctx = {
    fillStyle: '', globalAlpha: 1,
    fillRect(x, y, w, h) { ops.push({ x, y, w, h, c: this.fillStyle }); }
  };
  def.draw(ctx, pet, options);
  return ops;
}

const idlePet = {
  animTime: 0.35, state: 'idle', dir: 1, x: 0, y: 0,
  isBlinking: false, blink01: 0, hatLagY: 0, targetFood: null,
  pose: { tailSeg0Y: 0, tailSeg1Y: 0, tailSeg2Y: 0, earLagYL: 0, earLagYR: 0,
    expression: { eyeOpen: 1, eyeArc: 0, eyeWide: 0, browRaise: 0,
      browAngle: 0, mouthCurve: 0.3, mouthOpen: 0, mouthWidth: 0.5, cheek: 0.4 } }
};

test('r45 cowboy: grid/anchors unchanged, clean big-shape detail (R65)', () => {
  const def = loadCharacter('web/characters/cowboy-panda.js');
  assert.equal(def.gridSize, 40);
  assert.equal(def.baseScale, 4);
  const ops = drawOps(def, idlePet, { accessories: {} });
  // R65/R66 clean passes superseded the R45 detail-density goal: owner
  // found stacked small rects (paisley/stitch/ticks, then shade strips
  // on every part) read as mud at desktop size, so parts merged into
  // flat blocks (~95 idle ops, was 280+ at R45, 125 at R65).
  assert.ok(ops.length > 85, 'clean ops ' + ops.length);
  assert.ok(ops.length < 110, 'no detail-density relapse: ' + ops.length);
  // Only soles, fringe teeth and mouth segments stay sub-grid; nothing
  // thinner than half a grid unit may be drawn.
  const sub = ops.filter((o) => o.w < 1 || o.h < 1);
  assert.ok(sub.length <= 10, 'sub-grid ops stay rare ' + sub.length);
  const tiny = ops.filter((o) => o.w < 0.5 || o.h < 0.5);
  assert.equal(tiny.length, 0, 'no sub-half-grid mud: ' + JSON.stringify(tiny));
  // Everything stays inside the 40-grid (no anchor drift / clipping).
  for (const o of ops) {
    assert.ok(o.x >= -0.01 && o.y >= -0.01 && o.x + o.w <= 40.01 && o.y + o.h <= 40.01,
      'op inside grid: ' + JSON.stringify(o));
  }
});

test('r45 cowboy: salute paw + accessories still draw', () => {
  const def = loadCharacter('web/characters/cowboy-panda.js');
  const salute = drawOps(def, { ...idlePet, state: 'salute' }, { accessories: {} });
  const idle = drawOps(def, idlePet, { accessories: {} });
  assert.ok(salute.length > idle.length, 'salute redraws raised paw');
  for (const acc of [{ sunglasses: true }, { blueScarf: true }, { santaHat: true }]) {
    const ops = drawOps(def, idlePet, { accessories: acc });
    assert.ok(ops.length > 85, 'accessory draw ' + JSON.stringify(acc)); // R66 clean counts
  }
});

test('r65 bone-cat: pixel sheet deleted, display size unchanged', () => {
  const def = loadCharacter('web/characters/orange-cat.js');
  assert.equal(def.id, 'pixel-cat'); // legacy id, zero save migration
  assert.equal(def.type, 'bone');
  assert.equal(def.frameWidth * def.baseScale, 160); // R70 same footprint as panda
  assert.ok(!fs.existsSync(path.join(root, 'web/characters/pixel-cat')),
    'pixel-cat sheet directory deleted');
});
