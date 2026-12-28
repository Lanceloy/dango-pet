'use strict';
// R75 jump-height depth law: the pixel panda must obey the same law
// the bone cat gets for free from design-unit simulation — screen
// apex proportional to k = scaleAt(depth) * userScale, air time
// constant, shadow lift and landing impact judged in reference
// units. User throws keep reference gravity (screen velocity).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../web/engine/ground25.js');
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const near = (a, b, eps) => Math.abs(a - b) <= (eps || 1e-9);

test('r75: apex/body and air time constant across depth and userScale', () => {
  const ref = G.jumpPhysicsAt(0.82, 1);
  for (const d of [0, 0.25, 0.5, 0.82, 1]) {
    for (const us of [0.5, 1, 2]) {
      const p = G.jumpPhysicsAt(d, us);
      const bodyPx = 160 * p.effectiveScale;
      assert.ok(near(p.apexPx / bodyPx, ref.apexPx / (160 * ref.effectiveScale), 1e-9),
        `apex/body drift at depth ${d} userScale ${us}`);
      assert.ok(near(p.airTimeSec, ref.airTimeSec, 1e-9),
        `air time drift at depth ${d} userScale ${us}`);
      // physics self-consistency: apex = vy^2 / 2g
      assert.ok(near(p.apexPx, p.takeoffVy * p.takeoffVy / (2 * p.gravity), 1e-6));
    }
  }
  // home feel preserved: old code at depth 0.82 apex ~134.7px, air ~0.834s
  assert.ok(Math.abs(ref.apexPx - 134.7) < 2, 'home apex preserved');
  assert.ok(Math.abs(ref.airTimeSec - 0.834) < 0.02, 'home air time preserved');
  // far jump is no longer half-height: apex/body ~0.83 everywhere
  assert.ok(G.jumpPhysicsAt(0, 1).apexPx / (160 * G.scaleAt(0)) > 0.8);
});

test('r75: simulated jump traces the law (semi-implicit Euler like engine)', () => {
  for (const d of [0, 0.82, 1]) {
    const p = G.jumpPhysicsAt(d, 1);
    let vy = -p.takeoffVy, y = 0, apex = 0, t = 0;
    const dt = 1 / 240;
    while (t < 3) {
      vy += p.gravity * dt; y += vy * dt; t += dt;
      apex = Math.max(apex, -y);
      if (y >= 0 && vy > 0) break;
    }
    assert.ok(Math.abs(apex - p.apexPx) / p.apexPx < 0.02, `apex trace depth ${d}`);
    assert.ok(Math.abs(t - p.airTimeSec) < 0.03, `air trace depth ${d}`);
    assert.ok(Math.abs(vy - p.takeoffVy) / p.takeoffVy < 0.03, 'lands at take-off speed');
  }
});

test('r75: headroom caps apex without touching gravity', () => {
  const full = G.jumpPhysicsAt(1, 2);
  const capped = G.jumpPhysicsAt(1, 2, 100);
  assert.equal(capped.apexPx, 100);
  assert.equal(capped.gravity, full.gravity);
  assert.ok(capped.takeoffVy < full.takeoffVy);
  assert.ok(capped.airTimeSec < full.airTimeSec);
  assert.equal(G.jumpPhysicsAt(1, 2, 0).apexPx, 0);
  assert.equal(G.jumpPhysicsAt(1, 2, -50).apexPx, 0);
  assert.equal(G.jumpPhysicsAt(1, 2, NaN).apexPx, full.apexPx, 'NaN headroom = uncapped');
  assert.equal(G.jumpPhysicsAt(1, 2, undefined).apexPx, full.apexPx);
  // userScale clamps like the engine preference (0.5..2)
  assert.equal(G.jumpPhysicsAt(0.5, 99).effectiveScale, G.jumpPhysicsAt(0.5, 2).effectiveScale);
  assert.equal(G.jumpPhysicsAt(0.5, 0).effectiveScale, G.jumpPhysicsAt(0.5, 0.5).effectiveScale);
  assert.equal(G.jumpPhysicsAt(0.5, NaN).effectiveScale, G.jumpPhysicsAt(0.5, 1).effectiveScale);
});

test('r75: shadow lift at jump apex identical far/near/size', () => {
  const lifts = [];
  for (const d of [0, 0.5, 0.82, 1]) {
    for (const us of [0.5, 1, 2]) {
      const p = G.jumpPhysicsAt(d, us);
      lifts.push(G.shadowAt(d, p.apexPx, 160 * us).lift);
    }
  }
  for (const l of lifts) assert.ok(Math.abs(l - lifts[0]) < 1e-9, 'lift drift');
  assert.ok(Math.abs(lifts[0] - 0.69) < 0.01, 'home lift preserved ~0.69');
  // grounded shadow unchanged by the normalization
  assert.equal(G.shadowAt(0.82, 0, 160).lift, 1);
  assert.ok(G.shadowAt(0, 99999, 160).alpha >= 0.26, 'shadow never vanishes');
  // corrupt base size cannot explode the lift
  assert.ok(Number.isFinite(G.shadowAt(0.5, 100, NaN).lift));
  assert.ok(Number.isFinite(G.shadowAt(0.5, 100, 0).lift));
});

test('r75: normalizeImpact — jump lands at 640 everywhere, throw as-is', () => {
  for (const d of [0, 0.5, 1]) {
    for (const us of [0.5, 1, 2]) {
      const p = G.jumpPhysicsAt(d, us);
      assert.ok(near(G.normalizeImpact(p.takeoffVy, p.gravity), 640, 1e-6),
        `jump impact depth ${d} us ${us}`);
    }
  }
  // throw: reference gravity -> screen impact judged unchanged,
  // a gentle 30px far drop (305px/s) is NOT amplified into a slam
  assert.equal(G.normalizeImpact(305, 1550), 305);
  assert.equal(G.normalizeImpact(0, 806), 0);
  assert.ok(Number.isFinite(G.normalizeImpact(NaN, NaN)));
  assert.ok(Number.isFinite(G.normalizeImpact(500, 0)));
});

test('r75: engine wiring — snapshot gravity, throws reset, no old law', () => {
  const e = read('web/engine/pet-engine.js');
  assert.match(e, /ground25\.jumpPhysicsAt\(petDepth, userScale,/);
  assert.match(e, /airGravity = jp\.gravity;/);
  assert.match(e, /pet\.vy \+= airGravity \* dt;/);
  assert.match(e, /ground25\.normalizeImpact\(impactVy, airGravity\)/);
  assert.ok(!/640 \* Math\.max\(0\.55/.test(e), 'old k^2 jump law gone');
  assert.ok(!/pet\.vy \+= 1550 \* dt/.test(e), 'constant gravity gone');
  // every user-throw / spatial-drop path resets to reference gravity
  const resets = e.match(/airGravity = 1550;/g) || [];
  assert.ok(resets.length >= 6, `gravity resets: ${resets.length}`);
  // landing thresholds all read normImpact, rebound keeps screen floor
  assert.match(e, /normImpact >= LAND_BOUNCE_MIN_VY/);
  assert.match(e, /Math\.max\(90, LAND_MIN_REBOUND_VY \* \(airGravity \/ 1550\)\)/);
  assert.match(e, /1100 \* \(airGravity \/ 1550\)/, 'airNorm normalized');
});
