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

test('r45 cowboy: grid/anchors unchanged, quarter-grid detail present', () => {
  const def = loadCharacter('web/characters/cowboy-panda.js');
  assert.equal(def.gridSize, 40);
  assert.equal(def.baseScale, 4);
  const ops = drawOps(def, idlePet, { accessories: {} });
  // Pre-R45 idle issued ~92 fillRects; detail layer roughly triples it.
  assert.ok(ops.length > 220, 'detail ops ' + ops.length);
  // Sub-grid detail exists (w or h below one grid unit = 1-2 display px).
  const sub = ops.filter((o) => o.w < 1 || o.h < 1);
  assert.ok(sub.length > 80, 'sub-grid detail ops ' + sub.length);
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
    assert.ok(ops.length > 200, 'accessory draw ' + JSON.stringify(acc));
  }
});

test('r45 pixel-cat: 64x64 frames, display size unchanged, sheet matches', () => {
  const def = loadCharacter('web/characters/pixel-cat/character.js');
  assert.equal(def.frameWidth, 64);
  assert.equal(def.frameHeight, 64);
  assert.equal(def.frameWidth * def.baseScale, 144); // was 32 * 4.5
  const png = fs.readFileSync(path.join(root, 'web/characters/pixel-cat/sheet.png'));
  assert.equal(png.readUInt32BE(16), 256); // 4 cols
  assert.equal(png.readUInt32BE(20), 320); // 5 rows
  for (const [name, anim] of Object.entries(def.animations)) {
    assert.ok(anim.row < 5 && anim.frames <= 4, name + ' fits sheet');
  }
});
