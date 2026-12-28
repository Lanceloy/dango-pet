'use strict';
// Swarm A 2.5D ground plane: perspective law, locomotion, shadow,
// hit zone, depth sort, suppression, and engine wiring.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../web/engine/ground25.js');
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

test('plane: horizon/near edges, web inset, small-window clamp', () => {
  const p = G.planeFor(1080, true);
  assert.equal(p.nearY, 1080);
  assert.equal(p.horizonY, 432);
  assert.equal(G.planeFor(1080, false).nearY, 1044);
  const small = G.planeFor(300, true);
  assert.ok(small.horizonY < small.nearY - 100);
  assert.equal(G.groundYAt(0, p), p.horizonY);
  assert.equal(G.groundYAt(1, p), p.nearY);
  assert.equal(G.depthAtY(p.horizonY, p), 0);
  assert.equal(G.depthAtY(p.nearY, p), 1);
  assert.equal(G.depthAtY(-999, p), 0);
  assert.equal(G.depthAtY(99999, p), 1);
  for (const d of [0.1, 0.37, 0.82]) {
    assert.ok(Math.abs(G.depthAtY(G.groundYAt(d, p), p) - d) < 1e-9);
  }
});

test('perspective scale: far small, near big, convex curve', () => {
  assert.equal(G.scaleAt(0), G.CONFIG.farScale);
  assert.equal(G.scaleAt(1), G.CONFIG.nearScale);
  assert.ok(G.scaleAt(0.15) < G.scaleAt(0.5));
  assert.ok(G.scaleAt(0.5) < G.scaleAt(0.85));
  // convex: second half grows more than first half
  assert.ok(G.scaleAt(1) - G.scaleAt(0.5) > G.scaleAt(0.5) - G.scaleAt(0));
  assert.ok(G.scaleAt(0.85) / G.scaleAt(0.15) > 1.8, 'far/near read clearly');
  assert.equal(G.scaleAt(-3), G.CONFIG.farScale);
  assert.equal(G.scaleAt(NaN), G.scaleAt(G.CONFIG.homeDepth));
  assert.ok(G.speedAt(0.1, 66) < G.speedAt(0.9, 66));
});

test('stepToward: diagonal plane walk arrives, facing + depthDir', () => {
  const plane = G.planeFor(1000, true);
  let pos = { x: 200, depth: 0.15, dir: 1 };
  const target = { x: 800, depth: 0.9 };
  let steps = 0;
  while (steps < 600) {
    const st = G.stepToward(pos, target, G.speedAt(pos.depth, 120), 1 / 60, plane);
    pos = { x: st.x, depth: st.depth, dir: st.dir };
    steps++;
    if (st.arrived) break;
    assert.equal(st.dir, 1);
    assert.equal(st.depthDir, 1);
  }
  assert.ok(steps < 600);
  assert.equal(pos.x, 800);
  assert.equal(pos.depth, 0.9);
  // pure depth walk keeps facing, reports depthDir
  const st = G.stepToward({ x: 500, depth: 0.8, dir: -1 },
    { x: 502, depth: 0.2 }, 90, 1 / 60, plane);
  assert.equal(st.dir, -1);
  assert.equal(st.depthDir, -1);
  assert.ok(st.depth < 0.8);
  // already there: arrived, no jitter
  const still = G.stepToward({ x: 500, depth: 0.5, dir: 1 },
    { x: 503, depth: 0.505 }, 90, 1 / 60, plane);
  assert.equal(still.arrived, true);
});

test('wander target covers floor, biased mid/near, inside margins', () => {
  let seed = 42;
  const rand = () => { seed = (seed * 1103515245 + 12346) % 2147483648; return seed / 2147483648; };
  let depthSum = 0;
  for (let i = 0; i < 400; i++) {
    const t = G.wanderTarget(rand, 1600, 80);
    assert.ok(t.x >= 80 && t.x <= 1520);
    assert.ok(t.depth >= G.CONFIG.wanderMinDepth && t.depth <= G.CONFIG.wanderMaxDepth);
    depthSum += t.depth;
  }
  assert.ok(depthSum / 400 > 0.5, 'biased toward viewer');
});

test('follow depth: standoff, parked cursor asks nothing', () => {
  const plane = G.planeFor(1000, true);
  const t = G.followDepthTarget(plane.nearY, plane);
  assert.ok(t < 1 && t > 0.9);
  assert.equal(G.followDepthTarget(0, plane), 0);
  assert.equal(G.parkedCursor(500, 0), true);
  assert.equal(G.parkedCursor(50, 0), false);
  assert.equal(G.parkedCursor(5000, 300), false);
});

test('jump parabola + shadow separation law', () => {
  assert.equal(G.jumpHeightAt(0, 160), 0);
  assert.equal(G.jumpHeightAt(0.5, 160), 160);
  assert.equal(G.jumpHeightAt(1, 160), 0);
  const grounded = G.shadowAt(0.85, 0, 160);
  const airborne = G.shadowAt(0.85, 200, 160);
  assert.ok(airborne.rx < grounded.rx);
  assert.ok(airborne.alpha < grounded.alpha);
  const far = G.shadowAt(0.12, 0, 160);
  assert.ok(far.rx < grounded.rx * 0.65, 'far shadow small with body');
  assert.ok(G.shadowAt(0.85, 9999, 160).alpha >= 0.26, 'shadow never vanishes');
});

test('hit box scales with depth, never exceeds body', () => {
  const far = G.hitBox(500, 500, 160, 0.12);
  const near = G.hitBox(500, 950, 160, 0.92);
  assert.ok(near.right - near.left > (far.right - far.left) * 1.8);
  assert.ok(near.bottom - near.top <= near.size);
  assert.equal(far.bottom, 504);
});

test('depth sort: far first, stable on ties', () => {
  const items = [{ id: 'near', y: 900 }, { id: 'far', y: 450 },
    { id: 'mid', y: 650 }, { id: 'mid2', y: 650 }];
  const sorted = G.sortByGroundY(items, (i) => i.y).map((i) => i.id);
  assert.deepEqual(sorted, ['far', 'mid', 'mid2', 'near']);
});

test('suppression: quiet/nap/drag/focus/panel freeze depth motion', () => {
  assert.equal(G.depthMotionSuppressed({}), false);
  for (const k of ['quiet', 'nap', 'dragging', 'lifted', 'focus',
    'hidden', 'panelOpen', 'menuOpen', 'spatial', 'foodPresent']) {
    assert.equal(G.depthMotionSuppressed({ [k]: true }), true, k);
  }
});

test('engine wiring: one depth law for panda + bone cat', () => {
  const e = read('web/engine/pet-engine.js');
  assert.match(e, /window\.PetApp\.ground25/);
  assert.match(e, /function getGroundY\(\) \{\s*return ground25\.groundYAt\(petDepth/);
  assert.match(e, /getDisplaySize\(activeChar, userScale\) \* getDepthScale\(\)/);
  assert.match(e, /function boneScale\(\) \{[^}]*getDepthScale\(\)/);
  assert.match(e, /drawCharOpts\.userScale = userScale \* getDepthScale\(\)/);
  assert.match(e, /getHitBounds\(activeChar, pet, userScale \* getDepthScale\(\)\)/);
  assert.match(e, /ground25\.stepToward\(/);
  assert.match(e, /ground25\.wanderTarget\(/);
  assert.match(e, /ground25\.followDepthTarget\(pointerY/);
  assert.match(e, /ground25\.shadowAt\(petDepth, heightAbove/);
  assert.match(e, /sortByGroundY\(foods/);
  assert.match(e, /getGround25State\(\)/);
  const idx = read('web/index.html');
  assert.match(idx, /engine\/ground25\.js/);
  assert.ok(idx.indexOf('ground25.js') < idx.indexOf('pet-engine.js'));
  const app = read('web/app.js');
  assert.match(app, /ground25: 'engine\/ground25\.js'/);
  assert.match(app, /ground25: \(\) => window\.PetApp && window\.PetApp\.ground25/);
});

test('r68: spatial tricks run on current depth row, no teleport', () => {
  const e = read('web/engine/pet-engine.js');
  assert.doesNotMatch(e, /setPetDepth\(0\.92\)/);
  assert.match(e, /spatialEnv\.groundY = getGroundY\(\)/);
  assert.match(e, /spatialEnv\.sz = getSpriteSize\(\)/);
});

test('r68: carrying the pet up/down the screen carries it far/near', () => {
  const e = read('web/engine/pet-engine.js');
  assert.match(e, /Carrying the pet up\/down the screen carries it far\/near/);
});

test('r68: depth persists and restores, food depth follows resize', () => {
  const e = read('web/engine/pet-engine.js');
  assert.match(e, /storage\.get\('petDepth'/);
  assert.match(e, /storage\.set\('petDepth'/);
  assert.match(e, /for \(const f of foods\) \{/);
  const vault = read('web/engine/save-vault.js');
  assert.match(vault, /'petDepth'/);
});

test('r68: bone rescale preserves velocity/phase, engine uses it', () => {
  const bone = read('web/engine/bone-cat.js');
  assert.match(bone, /rescale: function \(factor\)/);
  const e = read('web/engine/pet-engine.js');
  assert.match(e, /cat\.rescale\(k\)/);
  assert.doesNotMatch(e, /Math\.abs\(s - lastBoneScale\) > 0\.001\) \{\n\s*cat\.setPosition/);
});

test('r68: food keeps depth row on resize and spawn', () => {
  const e = read('web/engine/pet-engine.js');
  assert.doesNotMatch(e, /f\.depth = ground25\.depthAtY\(f\.y/);
  assert.match(e, /const newFg = ground25\.groundYAt\(fd, getPlane\(\)\)/);
  assert.doesNotMatch(e, /depthAtY\(fy \+ 12/);
});

test('r68: clampDepth rejects null/false/empty-string saves', () => {
  assert.equal(G.clampDepth(null), G.CONFIG.homeDepth);
  assert.equal(G.clampDepth(false), G.CONFIG.homeDepth);
  assert.equal(G.clampDepth(''), G.CONFIG.homeDepth);
  assert.equal(G.clampDepth(0), 0);
  assert.equal(G.clampDepth(1), 1);
});
