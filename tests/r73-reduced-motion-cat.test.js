// r73 — 3h iteration round 2 (2026-12-28): reduced-motion reaches the
// bone cat. Before: `reduced` was captured once at creation (tail sway
// + breath/ear amp only); the whole motion controller — chase sprint,
// arrive pounce, auto somersault, skid, yarn bat — ignored it, and an
// OS toggle mid-session never arrived. The panda already reads the
// preference live every frame; this closes the cat side.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bone = require('../web/engine/bone-cat.js');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const mk = (rm) => bone.createBoneCat({ rng: () => 0.5, reducedMotion: rm });
const run = (cat, secs, fn) => {
  for (let i = 0; i < Math.round(secs * 60); i++) {
    cat.update(1 / 60);
    if (fn) fn(cat);
  }
};

test('r73 setReducedMotion toggles live and reports state', () => {
  const cat = mk(false);
  assert.equal(cat.reducedMotion, false);
  assert.equal(cat.setReducedMotion(true), true);
  assert.equal(cat.reducedMotion, true);
  assert.equal(cat.setReducedMotion(false), false);
  assert.equal(mk(true).reducedMotion, true, 'creation flag still honoured');
});

test('r73 reduced chase is capped but still arrives; toggling off restores speed', () => {
  const cat = mk(true);
  cat.setPosition(0, 0);
  cat.setTarget(4000, 0, { kind: 'cursor' });
  let maxVx = 0;
  run(cat, 4, (c) => { maxVx = Math.max(maxVx, Math.abs(c.motion.vx)); });
  assert.ok(maxVx <= 540 * 0.32 + 1, `capped, got ${maxVx}`);
  assert.ok(maxVx > 120, 'still actually travels (opt-in follow not disabled)');
  cat.setReducedMotion(false);
  run(cat, 2);
  assert.ok(cat.motion.vx > 400, 'full speed back after toggle off');
});

test('r73 no autonomous pounce/roll/skid under reduced (normal control does them)', () => {
  const phases = (rm) => {
    const cat = mk(rm);
    cat.setPosition(0, 0);
    cat.setTarget(600, 0, { kind: 'cursor' });
    const seen = new Set();
    let apex = 0;
    run(cat, 5, (c) => {
      seen.add(c.motion.phase);
      apex = Math.max(apex, c.motion.height);
    });
    return { seen, apex, x: cat.motion.x };
  };
  const normal = phases(false);
  assert.ok(normal.seen.has('air') && normal.seen.has('roll'),
    'control setup really triggers pounce+roll');
  const reduced = phases(true);
  assert.deepEqual([...reduced.seen], ['ground']);
  assert.equal(reduced.apex, 0, 'never leaves the ground autonomously');
  assert.ok(Math.abs(reduced.x - 600) < 40, 'still arrives at the target');
});

test('r73 manual jump is a damped hop; manual roll becomes grounded play', () => {
  const apex = (rm) => {
    const cat = mk(rm);
    cat.setPosition(0, 0);
    assert.equal(cat.jump(1), true);
    let a = 0;
    run(cat, 3, (c) => { a = Math.max(a, c.motion.height); });
    return a;
  };
  const [full, damped] = [apex(false), apex(true)];
  assert.ok(damped < full * 0.55, `apex ${damped} vs ${full} (velocity^2 law)`);
  assert.ok(damped > 25, 'still reads as a jump, not a no-op');

  const cat = mk(true);
  cat.setPosition(0, 0);
  assert.equal(cat.roll(1), true, 'click still answers');
  assert.equal(cat.state, 'idle-play');
  let maxRot = 0;
  run(cat, 3, (c) => { maxRot = Math.max(maxRot, Math.abs(c.motion.rotation)); });
  assert.equal(maxRot, 0, 'no 360 rotation under reduced');
  const normal = mk(false);
  normal.setPosition(0, 0);
  assert.equal(normal.roll(1), true);
  assert.equal(normal.motion.phase, 'roll', 'normal roll untouched');
});

test('r73 toggling reduced on mid-roll finishes the roll, starts no new one', () => {
  const cat = mk(false);
  cat.setPosition(0, 0);
  cat.roll(1);
  run(cat, 0.1);
  assert.equal(cat.motion.phase, 'roll');
  cat.setReducedMotion(true);
  run(cat, 2);
  assert.equal(cat.motion.phase, 'ground');
  assert.equal(cat.motion.rotation, 0, 'settles upright, no snap residue');
  cat.setTarget(cat.motion.x + 3000, 0, { kind: 'cursor' });
  const seen = new Set();
  run(cat, 4, (c) => seen.add(c.motion.phase));
  assert.deepEqual([...seen], ['ground']);
});

test('r73 yarn bat impulse damped and ball settles faster under reduced', () => {
  const bat = (rm) => {
    const cat = mk(rm);
    cat.setPosition(0, 0);
    const ball = bone.createYarnBall(40, -26);
    cat.setYarnBall(ball);
    assert.equal(cat.bat(), true);
    return ball;
  };
  const [n, r] = [bat(false), bat(true)];
  assert.ok(Math.abs(r.vx) <= Math.abs(n.vx) * 0.55);
  assert.ok(Math.abs(r.vy) <= Math.abs(n.vy) * 0.7);
  assert.ok(Math.abs(r.vy) > 150, 'ball still hops');

  const settle = (rm) => {
    const ball = bone.createYarnBall(0, -26);
    ball.vx = 300;
    for (let i = 0; i < 60; i++) {
      bone.updateYarnBall(ball, 1 / 60, 0, null, { reducedMotion: rm });
    }
    return Math.abs(ball.vx);
  };
  assert.ok(settle(true) < settle(false) * 0.4, 'rolling friction up');
});

test('r73 tremble states hold a static pose instead of oscillating', () => {
  const flips = (rm) => {
    const cat = mk(rm);
    cat.react('shake-gentle');
    let prev = 0;
    let count = 0;
    run(cat, 0.95, (c) => {
      const s = Math.sign(c.params.bodyRot);
      if (prev && s && s !== prev) count++;
      if (s) prev = s;
    });
    return count;
  };
  assert.ok(flips(false) > 5, 'control really trembles at 42Hz');
  assert.equal(flips(true), 0, 'reduced holds still (no freq-scaling into 3-50Hz band)');
});

test('r73 engine forwards OS toggles to the live cat and damps yarn spawn', () => {
  const engine = read('web/engine/pet-engine.js');
  const handler = engine.slice(engine.indexOf('const onReducedMotionChange'),
    engine.indexOf('addEventListener(\'change\''));
  assert.match(handler, /boneCat\.setReducedMotion\(prefersReducedMotion\)/);
  assert.match(engine, /yarnBall\.vx = dir \* \(prefersReducedMotion \? 130 : 260\)/);
  // Creation still seeds from the live preference (late-spawn sync).
  assert.match(engine, /createBoneCat\(\{ reducedMotion: prefersReducedMotion \}\)/);
});
