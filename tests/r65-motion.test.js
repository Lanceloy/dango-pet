'use strict';
// R65 motion system: sticker outline + chase locomotion (accel/arrive
// steering, turn lean, pounce jump, fast roll, capped squash&stretch,
// skid stop), yarn-ball chase/bat, idle->lie on a parked cursor.
// Lance 2026-12-28: 「橘猫不用再沿用像素风格了…我不要只是补丁，而是革新」
// — bone cat carries the full 橘子 duty set; pixel cat retires at
// integration under the same id. Technique/feel bar only, own character.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const bone = require('../web/engine/bone-cat.js');

const seeded = () => { let s = 42; return () => { s = (s * 1103515245 + 12346) % 2147483648; return s / 2147483648; }; };
const run = (cat, seconds, each) => {
  for (let t = 0; t < seconds; t += 1 / 60) { cat.update(1 / 60); if (each) each(cat.motion, cat); }
};
const freshCat = (x = 100) => {
  const cat = bone.createBoneCat({ rng: seeded() });
  cat.setPosition(x, 430);
  return cat;
};
// Counting mock ctx: records method calls + fill styles.
const mockCtx = () => {
  const calls = [];
  const ctx = new Proxy({}, {
    get: (t, k) => {
      if (k === 'calls') return calls;
      if (!(k in t)) t[k] = (...a) => calls.push([k, ...a]);
      return t[k];
    },
    set: (t, k, v) => { t[k] = v; calls.push(['set:' + k, v]); return true; }
  });
  return ctx;
};

test('r65 chase: accelerates, leans, rolls, pounces, arrives and idles', () => {
  const cat = freshCat();
  const events = [];
  cat.onMotionEvent((n) => events.push(n));
  cat.setTarget(700, 430, { kind: 'cursor' });
  let maxVx = 0, maxLean = 0, sawWalk = false;
  run(cat, 4, (m) => {
    maxVx = Math.max(maxVx, Math.abs(m.vx));
    maxLean = Math.max(maxLean, Math.abs(m.lean));
    if (cat.state === 'walk') sawWalk = true;
  });
  const m = cat.motion;
  assert.ok(maxVx > 420, `reaches run speed (${maxVx.toFixed(0)})`);
  assert.ok(maxLean > 0.12, 'banks into the run (turn lean)');
  assert.ok(sawWalk, 'walk gait while chasing');
  assert.ok(events.includes('roll'), 'fast sustained run earns a roll');
  assert.ok(events.includes('crouch') && events.includes('jump') && events.includes('land'),
    'arrival pounce: crouch -> jump -> land');
  assert.ok(events.includes('arrive'), 'arrive event fired');
  assert.ok(Math.abs(m.x - 700) <= bone.MOTION_DEFAULTS.stopRadius, `settles on target (${m.x.toFixed(0)})`);
  assert.ok(Math.abs(m.vx) < 5 && m.phase === 'ground', 'fully stopped, no jitter');
  assert.equal(cat.state, 'idle', 'parked cursor -> idle');
  assert.equal(m.facing, 1);
});

test('r65 jump: crouch/air/land phases, apex, land squash rebound', () => {
  const cat = freshCat(300);
  cat.setTarget(620, 430, { kind: 'cursor' });
  assert.equal(cat.jump(), true);
  const phases = [];
  let apex = 0, landSquash = 0, rebound = 0, crouchSquash = 0;
  run(cat, 2.2, (m, c) => {
    if (phases[phases.length - 1] !== m.phase) phases.push(m.phase);
    apex = Math.max(apex, m.height);
    if (m.phase === 'crouch') crouchSquash = Math.max(crouchSquash, c.pose().squash);
    // R77: movement lock ends after the attack; the rebound is a
    // visual overlay during ground, so measure from touchdown on.
    if (phases.includes('land')) {
      landSquash = Math.max(landSquash, c.pose().squash);
      rebound = Math.min(rebound, c.pose().squash);
    }
  });
  assert.deepEqual(phases.slice(0, 4), ['crouch', 'air', 'land', 'ground']);
  assert.ok(crouchSquash > 0.12, `预备蹲 compresses (${crouchSquash.toFixed(2)})`);
  assert.ok(apex > 130, `腾空 apex ${apex.toFixed(0)} units`);
  assert.ok(landSquash > 0.18, `落地压扁 peak (${landSquash.toFixed(2)})`);
  assert.ok(rebound < -0.02, `回弹 overshoots past neutral (${rebound.toFixed(2)})`);
  assert.ok(Math.abs(cat.motion.x - 620) < 45, 'arc lands on target');
});

test('r65 stretch: velocity-aligned and hard-capped by params', () => {
  const cat = freshCat();
  cat.setTarget(760, 430, { kind: 'cursor' });
  let peak = 0;
  run(cat, 3, (m) => {
    assert.ok(m.stretch <= bone.MOTION_DEFAULTS.stretchMax + 1e-9,
      `stretch ${m.stretch} exceeds cap`);
    peak = Math.max(peak, m.stretch);
  });
  assert.ok(peak > 0.12, `stretch is visible at speed (${peak.toFixed(2)})`);
  // Custom cap is honoured too.
  const cat2 = freshCat();
  cat2.setMotionParams({ stretchMax: 0.08 });
  cat2.setTarget(760, 430, { kind: 'cursor' });
  run(cat2, 2, (m) => assert.ok(m.stretch <= 0.08 + 1e-9));
  assert.equal(cat2.motionParams.stretchMax, 0.08);
  // Params are centralised and clamped.
  cat2.setMotionParams({ stretchMax: 9, nonsense: 1 });
  assert.ok(cat2.motionParams.stretchMax <= 0.45, 'stretch cap clamped');
  assert.equal(cat2.motionParams.nonsense, undefined);
});

test('r65 roll: full rotation, tail follow, ends upright facing travel', () => {
  const cat = freshCat(300);
  const events = [];
  cat.onMotionEvent((n) => events.push(n));
  assert.equal(cat.roll(1), true);
  let maxRot = 0, tailMoved = 0;
  const tail0 = cat.pose().rotations.tail2;
  run(cat, 1.2, (m, c) => {
    maxRot = Math.max(maxRot, Math.abs(m.rotation));
    tailMoved = Math.max(tailMoved, Math.abs(c.pose().rotations.tail2 - tail0));
  });
  assert.ok(maxRot > Math.PI * 1.6, `rotates through upside-down (${maxRot.toFixed(2)} rad)`);
  assert.ok(tailMoved > 0.25, 'tail whips with the roll (follow-through)');
  assert.equal(cat.motion.phase, 'ground');
  assert.equal(cat.motion.rotation, 0, '回正 exactly upright');
  assert.equal(cat.motion.facing, 1);
  assert.ok(events.includes('roll') && events.includes('roll-end'));
  assert.ok(cat.motion.x > 380, 'roll travels forward');
});

test('r65 skid: target reversal at speed skids and leans back', () => {
  const cat = freshCat(120);
  cat.setTarget(780, 430, { kind: 'cursor' });
  run(cat, 0.45);
  assert.ok(cat.motion.vx > 350, 'at run speed before reversal');
  const events = [];
  cat.onMotionEvent((n) => events.push(n));
  cat.setTarget(60, 430, { kind: 'cursor' }); // cursor whips back
  let sawSkid = false, leanBack = 0;
  run(cat, 3, (m) => {
    if (m.phase === 'skid') { sawSkid = true; leanBack = Math.min(leanBack, m.lean); }
  });
  assert.ok(sawSkid && events.includes('skid'), '急停滑步 phase + event');
  assert.ok(leanBack < -0.08, `leans back against momentum while skidding (${leanBack.toFixed(2)})`);
  assert.ok(Math.abs(cat.motion.x - 60) <= 34, 'recovers and arrives at new target');
});

test('r65 sticker: default on, toggle removes the silhouette pass', () => {
  const cat = freshCat(300);
  run(cat, 0.8);
  assert.equal(cat.sticker, true, 'sticker outline default on');
  assert.equal(bone.MOTION_DEFAULTS.sticker, true);
  const on = mockCtx();
  cat.drawMotion(on, 1.2);
  cat.setSticker(false);
  assert.equal(cat.sticker, false);
  const off = mockCtx();
  cat.drawMotion(off, 1.2);
  assert.ok(on.calls.length > off.calls.length * 1.35,
    `sticker pass adds silhouette ops (${on.calls.length} vs ${off.calls.length})`);
  const whites = on.calls.filter(([k, v]) => k === 'set:fillStyle' && v === '#ffffff').length;
  assert.ok(whites >= 4, 'white silhouette shapes drawn');
  // Standalone drawCat honours opts.sticker both ways.
  const pose = cat.pose();
  const a = mockCtx(); bone.drawCat(a, pose, 200, 400, 1.2, { sticker: true });
  const b = mockCtx(); bone.drawCat(b, pose, 200, 400, 1.2, { sticker: false });
  assert.ok(a.calls.length > b.calls.length);
});

test('r65 yarn: chase, pounce, bat sends ball flying, chase resumes', () => {
  const cat = freshCat(180);
  const ball = bone.createYarnBall(560, 430 - 26, { bounds: { minX: 30, maxX: 800 } });
  const events = [];
  cat.onMotionEvent((n) => events.push(n));
  cat.setYarnBall(ball);
  let batAt = null;
  run(cat, 3.2, (m) => { if (events.includes('bat') && batAt === null) batAt = m.x; });
  assert.ok(events.includes('bat'), `拍球 fired (${events.join(',')})`);
  assert.ok(Math.abs(ball.x - 560) > 60 || Math.abs(ball.vx) > 40,
    `ball moved from rest (${ball.x.toFixed(0)})`);
  assert.equal(cat.yarnBall, ball);
  cat.clearYarnBall();
  assert.equal(cat.yarnBall, null);
  // Ball physics: thrown ball bounces, rolls, settles on the floor.
  const b2 = bone.createYarnBall(100, 200, {});
  b2.vx = 300; b2.vy = -200;
  for (let t = 0; t < 4; t += 1 / 60) bone.updateYarnBall(b2, 1 / 60, 430);
  assert.equal(b2.y, 430 - b2.r);
  assert.ok(Math.abs(b2.vx) < 20, 'rolling friction settles the ball');
  assert.ok(b2.x > 200, 'ball travelled');
});

test('r65 idle: parked cursor -> lie down; cursor move wakes; sleep blocks chase', () => {
  const cat = freshCat(300);
  cat.setMotionParams({ idleLieAfter: 1.2 });
  cat.setTarget(340, 430, { kind: 'cursor' });
  run(cat, 3);
  assert.equal(cat.state, 'idle-lie', 'still cursor + arrived -> 趴卧');
  cat.setTarget(700, 430, { kind: 'cursor' });
  run(cat, 0.4);
  assert.notEqual(cat.state, 'idle-lie', 'cursor movement wakes');
  assert.ok(cat.motion.vx > 60, 'chasing again');
  // Chase toggle off: cat brakes to a stop and stays put.
  cat.setChaseEnabled(false);
  run(cat, 1.6);
  const x1 = cat.motion.x;
  run(cat, 1);
  assert.ok(Math.abs(cat.motion.x - x1) < 2, 'chase off = zero disturbance');
  assert.equal(cat.state, 'idle');
  // Sleep suppresses chasing entirely.
  cat.setChaseEnabled(true);
  cat.sleep();
  cat.setTarget(120, 430, { kind: 'cursor' });
  const xs = cat.motion.x;
  run(cat, 1.5);
  assert.ok(Math.abs(cat.motion.x - xs) < 30, 'no chasing while asleep');
  assert.equal(cat.state, 'sleep-curl');
});

test('r65 anchors + def: bone cat carries full duty set for integration', () => {
  const cat = freshCat(300);
  run(cat, 0.8);
  const a = cat.anchors();
  for (const k of ['headTop', 'earL', 'earR', 'neck', 'chest', 'pawL', 'pawR', 'tailTip']) {
    assert.ok(a[k] && Number.isFinite(a[k].x) && Number.isFinite(a[k].y), `anchor ${k}`);
  }
  assert.ok(a.headTop.y < a.neck.y && a.neck.y < a.chest.y, 'anchors stacked head->chest');
  assert.ok(a.earL.x < a.earR.x, 'ears ordered');
  const def = bone.characterDef();
  assert.equal(def.motion.chase, true);
  assert.equal(def.motion.sticker, true);
  assert.ok(def.anchors.includes('headTop'));
  assert.ok(def.animations.jump && def.animations.roll);
});

test('r65 demo: playground wall, yarn drag, cursor chase wired', () => {
  const demo = read('web/demo-bone-cat.html');
  for (const act of ['walk', 'jump', 'roll', 'paw', 'tilt', 'sleep', 'chase', 'sticker', 'yarn']) {
    assert.ok(demo.includes(`data-act="${act}"`), `action wall button ${act}`);
  }
  assert.ok(demo.includes('cat.setTarget'), 'cursor chase wired');
  assert.ok(demo.includes('cat.setYarnBall'), 'yarn mode wired');
  assert.ok(demo.includes('ball.held'), 'yarn drag/throw wired');
  assert.ok(demo.includes('cat.drawMotion'), 'motion draw path');
  assert.ok(demo.includes('drawYarnBall'), 'yarn ball rendered');
  // Engine stays asset-free: sticker/motion are code, not bitmaps.
  const src = read('web/engine/bone-cat.js');
  assert.ok(!/drawImage|sheet\.png/.test(src), 'no bitmap parts');
  assert.ok(src.includes('MOTION_DEFAULTS'), 'centralised motion params');
});
