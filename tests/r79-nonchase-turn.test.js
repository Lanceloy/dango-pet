'use strict';
// R79 橘子非追逐态转身瞬翻修复 (R77 残留): chase/yarn turns played
// the 140ms compression envelope, but every non-chase flip (wander /
// food / follow-fallback / spatial / dodge / wall / drag / pat /
// partner-suppressed — 11 pet.dir assignment sites) drew facing=
// pet.dir directly: instant mirror snap, and the cat internal facing
// went stale so chase entry could snap too. Fix: engine feeds
// pet.dir into cat.setFacing (mode-owned: non-chase pushes, chase
// syncs back, entry syncs once with preserveTurn), renderer draws
// visualFacing + turn scales. Held/airborne flips stay instant
// (hand/ballistics owned, like cat air/roll); reduced-motion and
// sleep-curl snap; first sync is spawn init, not a turn.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const bone = require('../web/engine/bone-cat.js');

const freshCat = (opts) => {
  const cat = bone.createBoneCat(Object.assign({ rng: () => 0.5 }, opts));
  cat.setPosition(500, 430);
  cat.setChaseEnabled(false);
  return cat;
};
// Prime the spawn sync so the next flip is a real turn.
const primed = (opts) => {
  const cat = freshCat(opts);
  cat.setFacing(1);
  cat.update(1 / 60);
  return cat;
};
const step = (cat, sec) => {
  const n = Math.round(sec * 240);
  for (let i = 0; i < n; i++) cat.update(1 / 240);
};

test('r79 non-chase turn: 140ms envelope, peak flip, sy compensation', () => {
  const cat = primed();
  cat.setFacing(-1);
  let minX = 1, peakAt = 0, maxY = 1, visAt = null, t = 0, prevX = 1;
  for (let i = 0; i < 60; i++) {
    cat.update(1 / 240); t += 1 / 240;
    const m = cat.motion;
    assert.ok(Math.abs(m.turnScaleX - prevX) < 0.05,
      `no sx snap frame to frame (${prevX.toFixed(3)} -> ${m.turnScaleX.toFixed(3)})`);
    prevX = m.turnScaleX;
    if (m.turnScaleX < minX) { minX = m.turnScaleX; peakAt = t; }
    if (m.turnScaleY > maxY) maxY = m.turnScaleY;
    if (visAt === null && m.visualFacing === -1) visAt = t;
  }
  assert.ok(minX > 0.76 && minX < 0.83, `sx peak ${minX.toFixed(3)} ~0.80`);
  assert.ok(peakAt > 0.03 && peakAt < 0.07, `peak at ${peakAt.toFixed(3)}s ~45ms`);
  assert.ok(maxY > 1.03 && maxY < 1.05, `sy peak ${maxY.toFixed(3)} ~1.04`);
  assert.ok(visAt !== null && visAt >= 0.04 && visAt < 0.07,
    `visual flip at peak (${visAt && visAt.toFixed(3)}s), not frame 0`);
  assert.equal(cat.motion.turnScaleX, 1, 'envelope done by 140ms+');
  assert.equal(cat.motion.turnScaleY, 1);
  assert.equal(cat.turning, false);
});

test('r79 retrigger: pre-peak and post-peak折返 stay continuous', () => {
  // Pre-peak折返: visual never flipped, compression releases from
  // current value instead of snapping, ends facing the original way.
  const a = primed();
  a.setFacing(-1); step(a, 0.02);
  const beforeA = a.motion.turnScaleX;
  assert.ok(beforeA < 0.97 && a.motion.visualFacing === 1);
  a.setFacing(1);
  a.update(1 / 240);
  assert.ok(Math.abs(a.motion.turnScaleX - beforeA) < 0.05,
    `pre-peak retrigger continuity ${beforeA.toFixed(3)} -> ${a.motion.turnScaleX.toFixed(3)}`);
  step(a, 0.2);
  assert.equal(a.motion.visualFacing, 1);
  assert.equal(a.motion.turnScaleX, 1);
  // Post-peak折返: sy derives from the same e, so it must not pop
  // back to 1 while sx is still compressed (Gemini review point).
  const b = primed();
  b.setFacing(-1); step(b, 0.08);
  assert.equal(b.motion.visualFacing, -1);
  const bx = b.motion.turnScaleX, by = b.motion.turnScaleY;
  b.setFacing(1);
  b.update(1 / 240);
  assert.ok(Math.abs(b.motion.turnScaleX - bx) < 0.05, 'post-peak sx continuity');
  assert.ok(Math.abs(b.motion.turnScaleY - by) < 0.02, 'post-peak sy continuity');
  step(b, 0.2);
  assert.equal(b.motion.visualFacing, 1);
  assert.equal(b.motion.turnScaleX, 1);
});

test('r79 reduced motion: instant flip, mid-turn toggle snaps', () => {
  const cat = primed({ reducedMotion: true });
  cat.setFacing(-1);
  assert.equal(cat.motion.visualFacing, -1, 'no 45ms lag');
  assert.equal(cat.motion.turnScaleX, 1);
  assert.equal(cat.turning, false);
  // Toggling reduced ON mid-turn: visual flips now, scale exactly 1
  // (derived from turnT, never a frozen cached squash).
  const c2 = primed();
  c2.setFacing(-1); step(c2, 0.02);
  assert.ok(c2.motion.turnScaleX < 0.97 && c2.motion.visualFacing === 1);
  c2.setReducedMotion(true);
  assert.equal(c2.motion.visualFacing, -1);
  assert.equal(c2.motion.turnScaleX, 1);
  assert.equal(c2.motion.turnScaleY, 1);
});

test('r79 instant paths: held/airborne opt, sleep-curl, air phase, bad dir', () => {
  const held = primed();
  held.setFacing(-1, { instant: true });
  assert.equal(held.motion.visualFacing, -1);
  assert.equal(held.motion.turnScaleX, 1);
  // Instant request toward the same facing cancels a lagging turn
  // (drag grabs the cat mid-turn: hand owns orientation now).
  const grab = primed();
  grab.setFacing(-1); step(grab, 0.02);
  grab.setFacing(-1, { instant: true });
  assert.equal(grab.motion.visualFacing, -1);
  assert.equal(grab.motion.turnScaleX, 1);
  // Sleep-curl: flips snap, and entering sleep cancels an in-flight
  // turn so the curled sleeper does not keep squishing.
  const sleepy = primed();
  sleepy.setFacing(-1); step(sleepy, 0.02);
  assert.ok(sleepy.motion.turnScaleX < 0.97);
  sleepy.sleep();
  assert.equal(sleepy.motion.turnScaleX, 1, 'sleep entry cancels turn');
  assert.equal(sleepy.motion.visualFacing, -1);
  sleepy.setFacing(1);
  assert.equal(sleepy.motion.visualFacing, 1, 'flip while curled snaps');
  // Air phase is ballistic: instant, like chase air/roll.
  const air = primed();
  air.jump(1); step(air, 0.12);
  assert.equal(air.motion.phase, 'air');
  air.setFacing(-1);
  assert.equal(air.motion.visualFacing, -1);
  assert.equal(air.motion.turnScaleX, 1);
  // Invalid dir is ignored, never normalised into a flip.
  const bad = primed();
  for (const v of [0, NaN, undefined, null, 'left']) bad.setFacing(v);
  assert.equal(bad.motion.facing, 1);
  assert.equal(bad.motion.visualFacing, 1);
  assert.equal(bad.motion.turnScaleX, 1);
});

test('r79 first sync is spawn init; chase entry preserves the turn', () => {
  const spawn = freshCat();
  spawn.setFacing(-1); // pet spawned facing left: no spurious turn
  assert.equal(spawn.motion.visualFacing, -1);
  assert.equal(spawn.motion.turnScaleX, 1);
  assert.equal(spawn.turning, false);
  // Non-chase turn mid-flight -> chase entry setPosition preserveTurn
  // keeps scale and visual facing continuous; default reset snaps.
  const cat = primed();
  cat.setFacing(-1); step(cat, 0.02);
  const sx = cat.motion.turnScaleX;
  cat.setFacing(-1); // entry sync, same dir: no-op
  cat.setPosition(500, 430, { preserveTurn: true });
  assert.ok(Math.abs(cat.motion.turnScaleX - sx) < 1e-9, 'entry keeps compression');
  assert.equal(cat.motion.visualFacing, 1, 'entry keeps unflipped visual');
  step(cat, 0.2);
  assert.equal(cat.motion.visualFacing, -1, 'turn finishes after entry');
  const tele = primed();
  tele.setFacing(-1); step(tele, 0.02);
  tele.setPosition(500, 430);
  assert.equal(tele.motion.turnScaleX, 1, 'default setPosition still resets');
  assert.equal(tele.motion.visualFacing, -1);
  // Chase exit: engine feeds pet.dir (= cat facing) — envelope that
  // started in chase keeps playing, no restart, no snap.
  const exit = primed();
  exit.setChaseEnabled(true);
  exit.setTarget(200, 430, { kind: 'cursor' });
  step(exit, 0.02);
  assert.ok(exit.motion.turnScaleX < 0.99, 'chase turn started');
  const ex = exit.motion.turnScaleX;
  exit.setChaseEnabled(false); exit.clearTarget();
  exit.setFacing(exit.motion.facing); // exit-frame feed
  exit.update(1 / 240);
  assert.ok(Math.abs(exit.motion.turnScaleX - ex) < 0.05, 'exit continuity');
});

test('r79 invariants: feet, gait, position and target untouched', () => {
  const cat = primed();
  cat.walk();
  step(cat, 0.3);
  const poseBefore = cat.pose();
  const mBefore = cat.motion;
  cat.setFacing(-1);
  // setFacing touches only turn fields: pose (feet/gait) identical,
  // position/target identical — partner station cannot drift.
  assert.deepEqual(cat.pose().rotations, poseBefore.rotations);
  assert.deepEqual(cat.pose().feet, poseBefore.feet);
  assert.equal(cat.motion.x, mBefore.x);
  assert.equal(cat.motion.y, mBefore.y);
  assert.equal(cat.motion.target, mBefore.target);
  // Through the turn the stance feet stay planted (ground solver in
  // pose space; turnScaleY scales about the ground origin, so a
  // planted bottom at y=0 stays at 0) and gait keeps advancing.
  let sawPlanted = 0;
  for (let i = 0; i < 40; i++) {
    cat.update(1 / 240);
    const feet = cat.pose().feet;
    if (feet.some((f) => Math.abs(f.bottom) < 1.5)) sawPlanted++;
  }
  assert.ok(sawPlanted >= 30, `stance foot planted through turn (${sawPlanted}/40)`);
  assert.equal(cat.state, 'walk', 'gait state survives the turn');
});

test('r79 drawn cat: turn scales reach the canvas transform', () => {
  const scales = [];
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k === 'scale') return (x, y) => scales.push([x, y]);
      return () => {};
    },
    set() { return true; }
  });
  const cat = primed();
  cat.setFacing(-1); step(cat, 0.045);
  const m = cat.motion;
  cat.draw(ctx, 200, 200, 0.8, {
    shadow: false, sticker: false,
    facing: m.visualFacing, turnScaleX: m.turnScaleX, turnScaleY: m.turnScaleY
  });
  // Facing scale (visual still +1 at/before peak) then turn scale.
  assert.ok(scales.some(([x, y]) => Math.abs(x - m.turnScaleX) < 1e-9 &&
    Math.abs(y - m.turnScaleY) < 1e-9), 'turn scale applied verbatim');
  assert.ok(m.turnScaleX < 0.85, 'drawn at real compression, not identity');
});

test('r79 wiring: engine feed, entry sync, renderer, frame rate', () => {
  const engine = read('web/engine/pet-engine.js');
  const renderer = read('web/engine/sprite-renderer.js');
  // Mode-owned ownership: non-chase pushes pet.dir, chase syncs back.
  assert.match(engine, /if \(!owns && typeof cat\.setFacing === 'function'\)/);
  assert.match(engine, /cat\.setFacing\(pet\.dir, \{/);
  assert.match(engine, /instant: pet\.isDragging \|\| pet\.isLifted \|\|/);
  assert.match(engine, /pet\.y < groundY - 0\.5 \|\| pet\.vy < 0/);
  assert.match(engine, /cat\.setFacing\(pet\.dir\);\s*\n\s*cat\.setPosition\(pet\.x \/ s, groundY \/ s, \{ preserveTurn: true \}\)/);
  assert.match(engine, /pet\.dir = m\.facing;/, 'chase still syncs pet.dir from logical facing');
  // Full frame rate while the envelope plays (33ms tier skips peak).
  // R84: snapshot field feeding perfBudget.decideFrameIntervalMs.
  assert.match(engine, /boneTurning: Boolean\(bone && bone\.turning\)/);
  // Renderer draws visual facing + turn scales for the live cat;
  // pet.dir only survives as the no-engine fallback.
  assert.match(renderer, /facing: m \? m\.visualFacing : pet\.dir/);
  assert.match(renderer, /turnScaleX: m \? m\.turnScaleX : 1/);
  assert.match(renderer, /turnScaleY: m \? m\.turnScaleY : 1/);
  assert.doesNotMatch(renderer, /facing: pet\.dir, shadow/);
});
