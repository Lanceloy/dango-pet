// r72 — 3h iteration round 1 (2026-12-28): resize/display-switch
// remap for the bone cat + yarn ball. Before: resizeCanvas remapped
// pet/food only; mid-chase the next frame overwrote pet.x from stale
// cat design coordinates, and the yarn could sit off-screen with
// stale bounds. Velocities stay absolute (draw scale unchanged).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bone = require('../web/engine/bone-cat.js');
const displayLayout = require('../web/engine/display-layout.js');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// Same mapper construction as pet-engine resizeCanvas.
function mappers(s, oldW, newW, oldGroundY, newGroundY) {
  const minY = Math.max(0, Math.min(90, newGroundY));
  return {
    mapX: (dx) => displayLayout.remapX(dx * s, oldW, newW, 70) / s,
    mapY: (dy) =>
      displayLayout.remapGroundY(dy * s, oldGroundY, newGroundY, minY) / s
  };
}

test('r72 cat remap: position/target/floor follow display law, velocity absolute', () => {
  const s = 0.8;
  const cat = bone.createBoneCat({ rng: () => 0.5 });
  // Pet at 72% of a 2560px screen, ground 1000px, chasing right.
  cat.setPosition((2560 * 0.72) / s, 1000 / s);
  cat.setTarget(2200 / s, 1000 / s, { kind: 'cursor' });
  for (let i = 0; i < 10; i++) cat.update(1 / 60);
  const before = cat.motion;
  assert.ok(before.vx > 0, 'cat is moving before resize');
  const { mapX, mapY } = mappers(s, 2560, 1366, 1000, 700);
  const after = cat.remap(mapX, mapY, {
    newFloorY: 700 / s,
    newBounds: { minX: 70 / s, maxX: (1366 - 70) / s }
  });
  assert.ok(Math.abs(after.x * s -
    displayLayout.remapX(before.x * s, 2560, 1366, 70)) < 1e-6);
  assert.ok(after.x * s < 1366 - 70 + 1e-6, 'cat inside new screen');
  assert.equal(after.floorY, 700 / s);
  assert.equal(after.y, after.floorY, 'grounded cat stays grounded');
  assert.equal(after.vx, before.vx, 'vx absolute, not width-scaled');
  assert.equal(after.vy, before.vy);
  assert.ok(Math.abs(after.target.x * s -
    displayLayout.remapX(before.target.x * s, 2560, 1366, 70)) < 1e-6);
  // Unbounded cat stays unbounded (engine pet-level clamp unchanged).
  assert.equal(cat.bounds, null);
});

test('r72 cat remap: airborne height scales with ground, phase/vy survive', () => {
  const s = 0.8;
  const cat = bone.createBoneCat({ rng: () => 0.5 });
  cat.setPosition(800 / s, 1000 / s);
  cat.setTarget(1600 / s, 1000 / s, { kind: 'cursor' });
  cat.jump(1);
  let guard = 0;
  while (cat.motion.phase !== 'air' && guard++ < 120) cat.update(1 / 60);
  for (let i = 0; i < 12; i++) cat.update(1 / 60);
  const before = cat.motion;
  assert.equal(before.phase, 'air');
  const heightBefore = (before.floorY - before.y) * s;
  assert.ok(heightBefore > 20, `airborne height ${heightBefore}`);
  const { mapX, mapY } = mappers(s, 1920, 1920, 1000, 600);
  const after = cat.remap(mapX, mapY, { newFloorY: 600 / s });
  assert.equal(after.phase, 'air', 'resize does not force ground phase');
  assert.equal(after.vy, before.vy);
  const heightAfter = (after.floorY - after.y) * s;
  assert.ok(Math.abs(heightAfter - heightBefore * 0.6) < 1.5,
    `height ${heightBefore} -> ${heightAfter}, expected ~x0.6`);
});

test('r72 cat remap: existing bounds refresh from viewport and clamp', () => {
  const cat = bone.createBoneCat({
    rng: () => 0.5, bounds: { minX: 100, maxX: 3000 }
  });
  cat.setPosition(2900, 1000);
  cat.setTarget(2950, 1000, { kind: 'point' });
  for (let i = 0; i < 20; i++) cat.update(1 / 60);
  const { mapX, mapY } = mappers(1, 3200, 1000, 1000, 1000);
  const after = cat.remap(mapX, mapY, {
    newFloorY: 1000, newBounds: { minX: 70, maxX: 930 }
  });
  assert.deepEqual(cat.bounds, { minX: 70, maxX: 930 },
    'bounds recomputed, not mapper-drifted');
  assert.ok(after.x <= 930 && after.x >= 70);
  assert.ok(after.target.x <= 1000);
});

test('r72 yarn remap: engine-side mapper keeps ball on the new screen', () => {
  const s = 0.8;
  const ball = bone.createYarnBall(2400 / s, 840 / s,
    { bounds: { minX: 70 / s, maxX: (2560 - 70) / s } });
  ball.vx = 260; ball.vy = -120;
  const { mapX, mapY } = mappers(s, 2560, 1366, 1000, 700);
  ball.x = mapX(ball.x);
  ball.y = mapY(ball.y);
  ball.bounds = { minX: 70 / s, maxX: (1366 - 70) / s };
  assert.ok(ball.x * s <= 1366 - 70 + 1e-6, `yarn px ${ball.x * s}`);
  assert.ok(ball.y * s < 700, 'yarn above new ground line');
  assert.equal(ball.vx, 260, 'yarn velocity absolute');
  assert.equal(ball.vy, -120);
});

test('r72 remap guards: invalid mappers are a no-op', () => {
  const cat = bone.createBoneCat({ rng: () => 0.5 });
  cat.setPosition(500, 900);
  const after = cat.remap(null, undefined, { newFloorY: 100 });
  assert.equal(after.x, 500);
  assert.equal(after.floorY, 900);
});

test('r72 engine wiring: resizeCanvas remaps cat+yarn only on real resize', () => {
  const src = read('web/engine/pet-engine.js');
  const start = src.indexOf('function resizeCanvas()');
  const body = src.slice(start, src.indexOf('function clearBatch3Motion', start));
  assert.match(body, /kind === 'resize' && oldW > 0 && oldH > 0/);
  assert.match(body, /boneCat\.remap\(mapX, mapY/);
  assert.match(body, /yarnBall\.x = mapX\(yarnBall\.x\)/);
  assert.match(body, /yarnBall\.bounds = \{ minX: 70 \/ s, maxX: \(W - 70\) \/ s \}/);
  assert.match(body, /displayLayout\.remapX\(dx \* s, oldW, W, 70\)/);
  assert.match(body, /displayLayout\.remapGroundY\(dy \* s, oldGroundY, newGroundY, minY\)/);
});
