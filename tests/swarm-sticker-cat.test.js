'use strict';
// Swarm A: sticker orange cat — chase-the-cursor motion system.
// Lance 定调: 脱离像素, 贴纸白描边 + 流线骨骼 + 完整条纹尾巴, 追光标
// 跑跳翻滚/身体拉伸/毛线球互动, 自有形象不抄 IP, 极简被动零操作,
// 全局钩子默认开只计数. Baseline R65 landed the motion controller but
// not drawCat/updateYarnBall/drawYarnBall (module did not even load);
// this suite pins the completed system end to end.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const bone = require('../web/engine/bone-cat.js');

const seeded = () => { let s = 42; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; };
const FLOOR = 374;
const makeCat = (extra) => bone.createBoneCat(Object.assign(
  { rng: seeded(), x: 180, y: FLOOR, floorY: FLOOR, bounds: { minX: 64, maxX: 704 } }, extra || {}));
// Run and collect the motion trace a screenshot sequence would show.
function trace(cat, seconds, onFrame) {
  const ev = [];
  const off = cat.onMotionEvent((n) => ev.push(n));
  const tr = { ev, phases: new Set(), states: new Set(), maxV: 0, maxStretch: 0, maxH: 0, minY: Infinity };
  for (let t = 0; t < seconds; t += 1 / 60) {
    cat.update(1 / 60);
    const m = cat.motion;
    tr.phases.add(m.phase); tr.states.add(cat.state);
    tr.maxV = Math.max(tr.maxV, Math.abs(m.vx));
    tr.maxStretch = Math.max(tr.maxStretch, m.stretch);
    tr.maxH = Math.max(tr.maxH, m.height);
    tr.minY = Math.min(tr.minY, FLOOR - m.y); // <=0 means below floor
    if (onFrame) onFrame(cat, t);
  }
  off();
  return tr;
}

test('swarm sticker: defaults — white outline on, stretch capped, exports complete', () => {
  assert.equal(bone.MOTION_DEFAULTS.sticker, true, 'sticker outline default on');
  assert.equal(bone.MOTION_DEFAULTS.stickerColor, '#ffffff');
  assert.ok(bone.MOTION_DEFAULTS.stickerWidth >= 4, 'readable outline width');
  assert.ok(bone.MOTION_DEFAULTS.stretchMax <= 0.2, 'restrained stretch, not jelly');
  for (const fn of ['drawCat', 'createYarnBall', 'updateYarnBall', 'drawYarnBall', 'createBoneCat']) {
    assert.equal(typeof bone[fn], 'function', `${fn} exported (R65 gap closed)`);
  }
  const cat = makeCat();
  assert.equal(cat.sticker, true);
  assert.equal(cat.setSticker(false), false);
  assert.equal(cat.setSticker(true, 999), true);
  assert.ok(cat.motionParams.stickerWidth <= 24, 'sticker width clamped');
});

test('swarm chase: far cursor — run, roll, pounce, arrive, settle idle', () => {
  const cat = makeCat();
  cat.setTarget(690, FLOOR, { kind: 'cursor' });
  const tr = trace(cat, 4.5);
  for (const phase of ['ground', 'roll', 'crouch', 'air', 'land']) {
    assert.ok(tr.phases.has(phase), `phase ${phase} visited`);
  }
  assert.ok(tr.ev.includes('roll') && tr.ev.includes('jump') && tr.ev.includes('arrive'),
    `events ${tr.ev}`);
  assert.ok(tr.maxV > 450 && tr.maxV <= bone.MOTION_DEFAULTS.maxSpeed + 1, 'top speed reached, not exceeded');
  assert.ok(tr.maxStretch > 0.1 && tr.maxStretch <= bone.MOTION_DEFAULTS.stretchMax + 1e-9,
    'velocity stretch visible and capped');
  assert.ok(Math.abs(cat.motion.x - 690) <= bone.MOTION_DEFAULTS.stopRadius, 'arrived at cursor');
  assert.equal(cat.motion.arrived, true);
  assert.equal(cat.state, 'idle', 'settles to idle, zero disturbance');
});

test('swarm chase: near cursor — pounce arc lands on it and paws', () => {
  const cat = makeCat();
  cat.setTarget(350, FLOOR, { kind: 'cursor' });
  const tr = trace(cat, 3);
  assert.ok(tr.phases.has('air'), 'pounced instead of walking the last stretch');
  assert.ok(tr.maxH > 100, 'real jump height');
  assert.ok([...tr.states].some((s) => s.startsWith('tap-')), 'pawed the cursor on landing');
  assert.ok(Math.abs(cat.motion.x - 350) <= bone.MOTION_DEFAULTS.stopRadius);
});

test('swarm jump/roll: manual moves, rotation about centre, never underground', () => {
  const cat = makeCat();
  const jumpEv = [];
  cat.onMotionEvent((n) => jumpEv.push(n)); // crouch fires synchronously in jump()
  assert.equal(cat.jump(1), true);
  assert.equal(cat.motion.phase, 'crouch', '预备蹲 before launch');
  const tj = trace(cat, 1.6);
  assert.deepEqual(jumpEv.filter((e) => ['crouch', 'jump', 'land'].includes(e)),
    ['crouch', 'jump', 'land'], 'crouch -> jump -> land order');
  assert.ok(tj.maxH > 120, 'apex clears a body height');
  assert.equal(cat.motion.phase, 'ground');
  assert.equal(cat.motion.y, FLOOR, 'back on the floor');

  let maxRot = 0;
  assert.equal(cat.roll(1), true);
  const tr = trace(cat, 1.6, (c) => { maxRot = Math.max(maxRot, Math.abs(c.motion.rotation)); });
  assert.ok(maxRot > Math.PI * 0.85, 'roll passes upside-down');
  assert.ok(tr.minY >= -0.001, 'roll hop arc keeps the cat off/under floor correctly');
  assert.equal(cat.motion.rotation, 0, 'rotation resets');
  assert.equal(cat.state, 'idle', 'motion-driven walk settles (no eternal walk-in-place)');
});

test('swarm skid: cursor reversal under a fast cat brakes with a skid', () => {
  const cat = makeCat();
  cat.setTarget(704, FLOOR, { kind: 'cursor' });
  trace(cat, 0.8);
  assert.ok(cat.motion.vx > 250, 'running fast before reversal');
  cat.setTarget(80, FLOOR, { kind: 'cursor' });
  const tr = trace(cat, 3.5);
  assert.ok(tr.phases.has('skid'), 'skid phase on reversal');
  assert.ok(tr.ev.includes('skid'));
  assert.ok(Math.abs(cat.motion.x - 80) <= bone.MOTION_DEFAULTS.stopRadius, 'still arrives');
});

test('swarm parked cursor: arrive -> 趴卧, re-issued target does not wake, moved does', () => {
  const cat = makeCat();
  cat.setTarget(215, FLOOR, { kind: 'cursor' });
  trace(cat, 9.5);
  assert.equal(cat.state, 'idle-lie', 'still cursor -> lie down');
  // Global hook re-issuing the same parked point every frame:
  for (let i = 0; i < 120; i++) { cat.setTarget(215, FLOOR, { kind: 'cursor' }); cat.update(1 / 60); }
  assert.equal(cat.state, 'idle-lie', 'parked cursor never re-wakes the cat');
  cat.setTarget(620, FLOOR, { kind: 'cursor' });
  trace(cat, 0.4);
  assert.notEqual(cat.state, 'idle-lie', 'moved cursor wakes it');
  assert.ok(cat.motion.vx > 100, 'and it chases');
});

test('swarm sleep: 蜷缩 suppresses chase and bat until wake', () => {
  const cat = makeCat();
  const ball = bone.createYarnBall(215, FLOOR - 26);
  cat.setYarnBall(ball);
  cat.sleep();
  cat.setTarget(690, FLOOR, { kind: 'cursor' });
  const tr = trace(cat, 2.5);
  assert.equal(cat.state, 'sleep-curl');
  assert.equal(cat.motion.x, 180, 'no chasing while asleep');
  assert.ok(!tr.ev.includes('bat'), 'no batting while asleep');
  assert.ok(cat.pose().curl > 0.95 && cat.pose().eyeOpen < 0.05, 'curled, eyes closed');
  cat.wake();
  trace(cat, 0.5);
  assert.ok(cat.motion.x > 180, 'chase resumes after wake (yarn target)');
});

test('swarm yarn: chase, bat it flying, bounds keep the game in the playground', () => {
  const cat = makeCat();
  const ball = bone.createYarnBall(520, FLOOR - 26);
  cat.setYarnBall(ball);
  let ballRose = false, inside = true;
  const tr = trace(cat, 8, (c) => {
    if (ball.y < FLOOR - ball.r - 18) ballRose = true;
    if (c.motion.x < 64 || c.motion.x > 704 || ball.x < 64 || ball.x > 704) inside = false;
  });
  assert.ok(tr.ev.includes('bat'), `batted the ball (${tr.ev.join(',')})`);
  assert.ok(ballRose, 'ball actually flew after the bat');
  assert.ok(inside, 'cat and ball stayed inside bounds for 8s of play');
});

test('swarm yarn physics: bounce, friction rest, held freeze, wall bounce', () => {
  const ball = bone.createYarnBall(300, 200);
  ball.vx = 300;
  let bounced = false, prevVy = 0;
  for (let t = 0; t < 4; t += 1 / 60) {
    bone.updateYarnBall(ball, 1 / 60, FLOOR, { minX: 64, maxX: 704 });
    if (prevVy > 150 && ball.vy < 0) bounced = true;
    prevVy = ball.vy;
  }
  assert.ok(bounced, 'bounces off the floor');
  assert.equal(ball.y, FLOOR - ball.r, 'rests on the floor');
  assert.equal(ball.vx, 0, 'rolling friction stops it');
  ball.held = true; ball.vx = 500;
  const x0 = ball.x;
  bone.updateYarnBall(ball, 1 / 60, FLOOR);
  assert.equal(ball.x, x0, 'held ball is frozen (drag owns it)');
  ball.held = false; ball.x = 695; ball.vx = 600; ball.y = FLOOR - ball.r;
  bone.updateYarnBall(ball, 1 / 60, FLOOR, { minX: 64, maxX: 704 });
  assert.ok(ball.x <= 704 - ball.r && ball.vx < 0, 'wall bounce');
});

test('swarm draw: sticker pass under the cat, facing mirror, motion coords scaled', () => {
  function mockCtx() {
    const calls = [];
    const ctx = { calls };
    for (const m of ['save', 'restore', 'translate', 'rotate', 'scale', 'beginPath',
      'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'closePath',
      'arc', 'ellipse', 'fill', 'stroke', 'clip']) {
      ctx[m] = (...a) => calls.push([m, ...a, ctx.fillStyle]);
    }
    return ctx;
  }
  const cat = makeCat();
  trace(cat, 0.5);
  const on = mockCtx(); cat.drawMotion(on, 1.25);
  const off = mockCtx(); cat.setSticker(false); cat.drawMotion(off, 1.25);
  const fills = (c) => c.calls.filter((k) => k[0] === 'fill').length;
  assert.ok(fills(on) > fills(off), 'sticker pass adds a silhouette layer');
  assert.ok(on.calls.some((k) => k[0] === 'fill' && k[k.length - 1] === '#ffffff'),
    'white sticker layer drawn');
  const tr = on.calls.find((k) => k[0] === 'translate');
  assert.ok(Math.abs(tr[1] - cat.motion.x * 1.25) < 0.01 &&
            Math.abs(tr[2] - cat.motion.y * 1.25) < 0.01,
    'drawMotion converts design units to canvas px');
  // Facing left mirrors x.
  const left = makeCat();
  left.setTarget(80, FLOOR, { kind: 'cursor' });
  trace(left, 0.6);
  assert.equal(left.motion.facing, -1);
  const lc = mockCtx(); left.drawMotion(lc, 1);
  assert.ok(lc.calls.some((k) => k[0] === 'scale' && k[1] < 0), 'mirrored when running left');
});

test('swarm manual walk persists without a target; chase toggle gates motion', () => {
  const cat = makeCat();
  cat.walk();
  trace(cat, 1);
  assert.equal(cat.state, 'walk', 'manual walk() is not cancelled by vx=0');
  cat.idle();
  cat.setChaseEnabled(false);
  cat.setTarget(690, FLOOR, { kind: 'cursor' });
  trace(cat, 1);
  assert.equal(cat.motion.x, 180, 'chase off: cursor ignored');
  cat.setChaseEnabled(true);
  trace(cat, 0.5);
  assert.ok(cat.motion.x > 220, 'chase on: runs');
});

test('swarm demo: playground page wiring, count-only typing, default app untouched', () => {
  const demo = read('web/demo-sticker-cat.html');
  assert.ok(demo.includes('engine/bone-cat.js'), 'demo loads bone-cat');
  assert.ok(demo.includes("setTarget(cursor.x, FLOOR, { kind: 'cursor' })"), 'cursor chase wired');
  assert.ok(demo.includes('drawMotion'), 'motion draw path');
  assert.ok(demo.includes('drawYarnBall') && demo.includes('ball.held'), 'yarn drag/throw wired');
  assert.ok(demo.includes('typeCount++'), 'typing counted');
  assert.ok(!/e\.key|event\.key|\.keyCode/.test(demo), 'key identity never read (count only)');
  for (const scene of ['chase', 'jump', 'roll', 'paw', 'sleep', 'lie', 'yarn']) {
    assert.ok(demo.includes(scene), `QA scene ${scene}`);
  }
  assert.ok(!read('web/index.html').includes('demo-sticker-cat'),
    'index.html untouched (wiring is a separate integration step)');
  const src = read('web/engine/bone-cat.js');
  assert.ok(!/drawImage|sheet\.png/.test(src), 'own code-vector character, no IP assets');
});
