const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const AD = require(path.join(__dirname, '..', 'web', 'engine', 'action-director.js'));

function advance(director, totalSec, stepSec = 0.02, ctx = {}) {
  let t = 0;
  let pose = director.pose;
  while (t < totalSec - 1e-9) {
    const dt = Math.min(stepSec, totalSec - t);
    pose = director.tick(dt, ctx);
    t += dt;
  }
  return pose;
}

test('event bus: known events map cleanly and unknown events are safely ignored', () => {
  const dir = AD.createActionDirector();
  const unk1 = dir.emit('unknown.event', { foo: 1 });
  assert.equal(unk1.accepted, false);
  assert.equal(unk1.ignored, true);

  const unk2 = dir.emit('', null);
  assert.equal(unk2.accepted, false);
  assert.equal(unk2.ignored, true);

  const unk3 = dir.emit(null);
  assert.equal(unk3.accepted, false);
  assert.equal(unk3.ignored, true);

  const ok = dir.emit('pet.poke');
  assert.equal(ok.accepted, true);
  assert.equal(ok.tapCount, 1);
});

test('priority arbitration: higher priority interrupts lower; lower rejected; same-layer same-priority rejected', () => {
  const dir = AD.createActionDirector();

  // Start P3 gaze on face layer
  const g = dir.emit('cursor.near', { dx: 120, dy: 0 });
  assert.equal(g.accepted, true);
  assert.equal(dir.getSlot('face').id, 'gaze');

  // P1 poke interrupts P3 gaze immediately
  const p = dir.emit('pet.poke');
  assert.equal(p.accepted, true);
  assert.equal(dir.getSlot('face').id, 'tap-face');
  assert.equal(dir.getSlot('face').priority, AD.PRIORITIES.P1);

  // Lower priority P3 gaze is rejected while P1 tap-face is active
  const g2 = dir.emit('cursor.near', { dx: 120, dy: 0 });
  assert.equal(g2.accepted, false);
  assert.equal(dir.getSlot('face').id, 'tap-face');

  // Same-layer same-priority different action is rejected while start/loop active
  const rivalOk = dir.startAction({
    id: 'rival-face',
    layer: 'face',
    priority: AD.PRIORITIES.P1,
    startDur: 0.1,
    loopDur: 0.2,
    stopDur: 0.1,
    producePose() {}
  });
  assert.equal(rivalOk, false);
  assert.equal(dir.getSlot('face').id, 'tap-face');
});

test('stop phase protection: same-priority cannot interrupt stop, higher priority CAN interrupt stop', () => {
  const dir = AD.createActionDirector();

  const started = dir.startAction({
    id: 'action-a',
    layer: 'body',
    priority: AD.PRIORITIES.P1,
    startDur: 0.05,
    loopDur: 0.05,
    stopDur: 0.2,
    producePose() {}
  });
  assert.equal(started, true);

  // Advance into stop phase (0.05 + 0.05 + 0.02 = 0.12s)
  advance(dir, 0.12, 0.02);
  assert.equal(dir.getSlot('body').id, 'action-a');
  assert.equal(dir.getSlot('body').phase, 'stop');

  // Same-priority (P1) different action MUST be rejected during stop
  const blockedOther = dir.startAction({
    id: 'action-b',
    layer: 'body',
    priority: AD.PRIORITIES.P1,
    startDur: 0.05,
    loopDur: 0.1,
    stopDur: 0.1,
    producePose() {}
  });
  assert.equal(blockedOther, false);
  assert.equal(dir.getSlot('body').id, 'action-a');
  assert.equal(dir.getSlot('body').phase, 'stop');

  // Same-priority (P1) same action refresh MUST also be rejected during stop
  const blockedSame = dir.startAction({
    id: 'action-a',
    layer: 'body',
    priority: AD.PRIORITIES.P1,
    startDur: 0.05,
    loopDur: 0.1,
    stopDur: 0.1,
    producePose() {}
  }, { allowRefresh: true });
  assert.equal(blockedSame, false);
  assert.equal(dir.getSlot('body').phase, 'stop');

  // Higher priority (P0) MUST interrupt stop immediately
  const interrupted = dir.startAction({
    id: 'sys-override',
    layer: 'body',
    priority: AD.PRIORITIES.P0,
    startDur: 0.05,
    loopDur: 0.1,
    stopDur: 0.05,
    producePose() {}
  });
  assert.equal(interrupted, true);
  assert.equal(dir.getSlot('body').id, 'sys-override');
  assert.equal(dir.getSlot('body').phase, 'start');
});

test('P0 suppression (quiet/drag/thunderbolt) clears active actions and resets pose to neutral', () => {
  const dir = AD.createActionDirector();
  dir.emit('pet.longpress.start');
  advance(dir, 0.2, 0.02);
  assert.equal(dir.pose.lifted, 1);
  assert.ok(dir.pose.hatDrop > 0);

  dir.emit('sys.quiet.on');
  assert.equal(dir.isSuppressed(), true);
  assert.equal(dir.pose.lifted, 0);
  assert.equal(dir.pose.hatDrop, 0);
  assert.equal(dir.pose.squashHint, null);
  assert.equal(dir.getSlot('body').active, false);

  // Lower priority events are rejected while suppressed
  assert.equal(dir.emit('pet.poke').accepted, false);
  assert.equal(dir.emit('cursor.near', { dx: 100, dy: 0 }).accepted, false);

  dir.emit('sys.quiet.off');
  assert.equal(dir.isSuppressed(), false);
  assert.equal(dir.emit('pet.poke').accepted, true);
});

test('tap loop: count accumulation, >=3 loop, speed-up & cap, 0.4s stop, >=6 annoyed escalation & decay', () => {
  const dir = AD.createActionDirector();

  // Poke 1 & 2 stay out of loop
  let r1 = dir.emit('pet.poke');
  assert.equal(r1.tapCount, 1);
  assert.equal(r1.inLoop, false);
  const f1 = dir.getTapFreq(false);

  advance(dir, 0.1, 0.02);
  let r2 = dir.emit('pet.poke');
  assert.equal(r2.tapCount, 2);
  assert.equal(r2.inLoop, false);
  assert.notEqual(r2.pawSide, r1.pawSide); // alternating paws

  // Poke 3 enters tap loop
  advance(dir, 0.1, 0.02);
  let r3 = dir.emit('pet.poke');
  assert.equal(r3.tapCount, 3);
  assert.equal(r3.enteredLoop, true);
  assert.equal(r3.inLoop, true);
  assert.ok(dir.getTapFreq(false) > f1);

  // Pokes 4, 5, 6 escalate annoyed to 1 at count 6
  advance(dir, 0.08, 0.02);
  assert.equal(dir.emit('pet.poke').annoyedTriggered, false); // 4
  advance(dir, 0.08, 0.02);
  assert.equal(dir.emit('pet.poke').annoyedTriggered, false); // 5
  advance(dir, 0.08, 0.02);
  const r6 = dir.emit('pet.poke'); // 6
  assert.equal(r6.tapCount, 6);
  assert.equal(r6.annoyedTriggered, true);

  advance(dir, 0.04, 0.02);
  assert.equal(dir.pose.annoyed, 1);

  // Frequency caps at configured ceiling for normal & reduced-motion
  for (let i = 0; i < 15; i++) {
    advance(dir, 0.04, 0.02);
    dir.emit('pet.poke');
  }
  assert.equal(dir.getTapFreq(false), dir.config.tapFreqCap);
  assert.equal(dir.getTapFreq(true), dir.config.tapFreqCapReduced);
  assert.ok(dir.getTapFreq(true) < dir.getTapFreq(false));

  // Stop poking: after 0.4s idle, tap enters stop phase, then returns to idle
  advance(dir, 0.42, 0.02);
  assert.equal(dir.getSlot('appendage').phase, 'stop');

  // Same-priority poke during stop is rejected
  const blocked = dir.emit('pet.poke');
  assert.equal(blocked.accepted, false);

  // Advance past stopDur (0.16s) -> slot clears to idle
  advance(dir, 0.2, 0.02);
  assert.equal(dir.getSlot('appendage').active, false);
  assert.equal(dir.pose.pawTap, 0);

  // After tapWindowSec (0.9s) + annoyed decay (~4s), annoyed drops back to 0 and tapCount resets
  advance(dir, 0.5, 0.05);
  assert.equal(dir.getDebugState().tapCount, 0);
  assert.ok(dir.pose.annoyed > 0); // still cooling down

  advance(dir, 4.5, 0.1);
  assert.equal(dir.pose.annoyed, 0);
});

test('longpress lifted gesture: stationary 450ms triggers lift, early move triggers drag, release drops', () => {
  // Case 1: stationary hold >= 450ms triggers lifted
  const dir1 = AD.createActionDirector();
  dir1.pointerDown(100, 100);
  assert.equal(dir1.getGestureState(), 'pending');

  // Small jitter < 6px does not trigger drag
  const mvSmall = dir1.pointerMove(103, 103); // dist = 4.24 < 6
  assert.equal(mvSmall.transition, null);
  assert.equal(dir1.getGestureState(), 'pending');

  // Hold 0.40s: still pending
  advance(dir1, 0.4, 0.02);
  assert.equal(dir1.getGestureState(), 'pending');
  assert.equal(dir1.pose.lifted, 0);

  // Hold another 0.08s (total 0.48s >= 0.45s): enters lifted!
  advance(dir1, 0.08, 0.02);
  assert.equal(dir1.getGestureState(), 'lifted');
  assert.equal(dir1.getSlot('body').id, 'lift-body');

  // Advance through lift startDur (0.18s) -> lifted=1, hatDrop>0, squashY <= 1.25
  advance(dir1, 0.2, 0.02);
  assert.equal(dir1.pose.lifted, 1);
  assert.equal(dir1.pose.hatDrop, dir1.config.liftHatDropMax);
  assert.ok(dir1.pose.squashHint !== null);
  assert.ok(dir1.pose.squashHint.y <= 1.25);

  // Release -> enters stop then idle
  const up1 = dir1.pointerUp();
  assert.equal(up1.outcome, 'lifted');
  assert.equal(dir1.getSlot('body').phase, 'stop');
  advance(dir1, 0.2, 0.02);
  assert.equal(dir1.getSlot('body').active, false);
  assert.equal(dir1.pose.lifted, 0);
  assert.equal(dir1.pose.hatDrop, 0);

  // Case 2: moving >= 6px before 450ms enters normal drag (NOT lifted)
  const dir2 = AD.createActionDirector();
  dir2.pointerDown(100, 100);
  advance(dir2, 0.1, 0.02);
  const mvBig = dir2.pointerMove(108, 100); // dist = 8 >= 6
  assert.equal(mvBig.transition, 'drag');
  assert.equal(dir2.getGestureState(), 'drag');
  assert.equal(dir2.isSuppressed(), true); // P0 drag active
  advance(dir2, 0.5, 0.05);
  assert.equal(dir2.pose.lifted, 0);
  assert.equal(dir2.pointerUp().outcome, 'drag');
  assert.equal(dir2.isSuppressed(), false);

  // Case 3: quick click (<450ms, <6px) emits poke
  const dir3 = AD.createActionDirector();
  dir3.pointerDown(100, 100);
  advance(dir3, 0.1, 0.02);
  const up3 = dir3.pointerUp();
  assert.equal(up3.outcome, 'poke');
  assert.equal(up3.pokeResult.accepted, true);
  assert.equal(up3.pokeResult.tapCount, 1);

  // Case 4: cancel (blur/hidden/contextmenu) exits lifted cleanly without sticking
  const dir4 = AD.createActionDirector();
  dir4.pointerDown(100, 100);
  advance(dir4, 0.5, 0.02);
  assert.equal(dir4.getGestureState(), 'lifted');
  assert.equal(dir4.pointerCancel(), 'lifted');
  assert.equal(dir4.getGestureState(), 'idle');
  advance(dir4, 0.2, 0.02);
  assert.equal(dir4.pose.lifted, 0);
});

test('cursor gaze: 4 quadrants, outside radius returns 0, continuous values, smooth slew & full-frame drop', () => {
  // 4 quadrants
  const q1 = AD.computeGazeTarget(100, -100, 280, false); // top-right
  assert.equal(q1.inRange, true);
  assert.ok(q1.x > 0 && q1.y < 0);

  const q2 = AD.computeGazeTarget(-100, -100, 280, false); // top-left
  assert.equal(q2.inRange, true);
  assert.ok(q2.x < 0 && q2.y < 0);

  const q3 = AD.computeGazeTarget(-100, 100, 280, false); // bottom-left
  assert.equal(q3.inRange, true);
  assert.ok(q3.x < 0 && q3.y > 0);

  const q4 = AD.computeGazeTarget(100, 100, 280, false); // bottom-right
  assert.equal(q4.inRange, true);
  assert.ok(q4.x > 0 && q4.y > 0);

  // Cardinal pure right & pure up quantize to +/-1
  const right = AD.computeGazeTarget(200, 0, 280, false);
  assert.equal(right.x, 1);
  assert.equal(right.y, 0);

  // Outside radius -> 0 and inRange=false
  const far = AD.computeGazeTarget(281, 0, 280, false);
  assert.equal(far.inRange, false);
  assert.equal(far.x, 0);
  assert.equal(far.y, 0);

  // R2: gaze is continuous (no 0.5-step quantization); intermediate
  // angles must produce intermediate values inside [-1, 1].
  let sawIntermediate = false;
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const g = AD.computeGazeTarget(Math.cos(rad) * 150, Math.sin(rad) * 150, 280, false);
    assert.ok(g.x >= -1 && g.x <= 1, `gazeX out of range ${g.x}`);
    assert.ok(g.y >= -1 && g.y <= 1, `gazeY out of range ${g.y}`);
    if (![-1, -0.5, 0, 0.5, 1].includes(g.x)) sawIntermediate = true;
  }
  assert.ok(sawIntermediate, 'gaze must take continuous intermediate values');

  // Reduced-motion halves gaze amplitude (max 0.5)
  const rm = AD.computeGazeTarget(200, 0, 280, true);
  assert.equal(rm.x, 0.5);
  assert.equal(rm.y, 0);

  // Smooth slew + needsFullFrame drops back to false after settling
  const dir = AD.createActionDirector();
  dir.emit('cursor.near', { dx: 200, dy: 0, reducedMotion: false });
  assert.equal(dir.needsFullFrame(), true);

  advance(dir, 0.35, 0.02);
  assert.equal(dir.pose.gazeX, 1);
  assert.equal(dir.pose.gazeY, 0);
  assert.equal(dir.pose.headTilt, 2); // widened gaze tilt
  // Once settled at target in loop phase, idle 10fps throttling resumes!
  assert.equal(dir.needsFullFrame(), false);

  // Cursor moves away -> smoothly returns to 0 then clears
  dir.emit('cursor.away');
  assert.equal(dir.needsFullFrame(), true);
  advance(dir, 0.4, 0.02);
  assert.equal(dir.pose.gazeX, 0);
  assert.equal(dir.pose.gazeY, 0);
  assert.equal(dir.pose.headTilt, 0);
  assert.equal(dir.needsFullFrame(), false);
});

test('pose reuse, continuous pose values, and hard 1.25x stretch cap (plus reduced-motion cap)', () => {
  // Even if caller passes a higher liftSquashMaxY, director enforces hard 1.25x cap
  const dir = AD.createActionDirector({ liftSquashMaxY: 1.6 });
  const initialPoseRef = dir.pose;

  dir.emit('pet.longpress.start');
  const tickedRef = advance(dir, 0.25, 0.02, { reducedMotion: false });
  assert.equal(tickedRef, initialPoseRef); // zero per-frame pose allocation
  assert.ok(tickedRef.squashHint.y <= 1.25);
  assert.equal(tickedRef.squashHint.y, 1.25);

  // Reduced-motion uses gentler stretch & lower hatDrop
  const rmPose = advance(dir, 0.04, 0.02, { reducedMotion: true });
  assert.ok(rmPose.squashHint.y <= 1.1);
  assert.equal(rmPose.hatDrop, dir.config.liftHatDropMaxReduced);
});

test('cowboy-panda defensive draw: works with missing pose and with gaze/tap/annoyed/lifted poses', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'web', 'characters', 'cowboy-panda.js'), 'utf8');
  let registered = null;
  const sandbox = {
    window: {
      PetApp: {
        characters: {
          register(def) { registered = def; }
        }
      }
    },
    Math,
    Object,
    Boolean,
    Number
  };
  vm.runInNewContext(code, sandbox);
  assert.ok(registered && typeof registered.draw === 'function');

  const drawCalls = [];
  const fakeCtx = {
    fillStyle: '',
    fillRect(x, y, w, h) {
      assert.ok(Number.isInteger(x * 4) && Number.isInteger(y * 4), `rect off quarter-grid (${x},${y})`);
      assert.ok(x >= -4 && y >= -4 && x <= 44 && y <= 44, `rect out of sprite bounds (${x},${y})`);
      drawCalls.push({ x, y, w, h });
    }
  };

  // 1. Missing pose (like thumbnail renderer)
  drawCalls.length = 0;
  registered.draw(fakeCtx, { animTime: 0, state: 'idle', isBlinking: false, hatLagY: 0, targetFood: null }, { accessories: {}, isFocus: false });
  assert.ok(drawCalls.length > 40);

  // 2. Gaze + headTilt (with and without sunglasses/focus)
  for (const acc of [{}, { sunglasses: true }]) {
    registered.draw(fakeCtx, {
      animTime: 0.5, state: 'idle', dir: -1, isBlinking: false, hatLagY: 0, targetFood: null,
      pose: { gazeX: 1, gazeY: -0.5, headTilt: 1, pawTap: 0, pawSide: 0, hatDrop: 0, annoyed: 0, lifted: 0 }
    }, { accessories: acc, isFocus: false });
  }

  // 3. Tap + annoyed
  registered.draw(fakeCtx, {
    animTime: 0.5, state: 'idle', dir: 1, isBlinking: false, hatLagY: -1, targetFood: null,
    pose: { gazeX: 0, gazeY: 0, headTilt: 0, pawTap: 1, pawSide: -1, hatDrop: 0, annoyed: 1, lifted: 0 }
  }, { accessories: {}, isFocus: false });

  // 4. Lifted + hatDrop + santaHat
  registered.draw(fakeCtx, {
    animTime: 0.5, state: 'drag', dir: 1, isBlinking: false, hatLagY: 0, targetFood: null,
    pose: { gazeX: 0, gazeY: 0, headTilt: 0, pawTap: 0, pawSide: 0, hatDrop: 4, annoyed: 0, lifted: 1 }
  }, { accessories: { santaHat: true }, isFocus: false });
});

test('tap cadence regression: normal human click pace (~0.30s) reaches loop >=3 without dropped clicks', () => {
  const dir = AD.createActionDirector();
  const r1 = dir.emit('pet.poke');
  assert.equal(r1.accepted, true);
  assert.equal(r1.tapCount, 1);

  advance(dir, 0.30, 0.02); // past single-tap stop (0.06+0.12+0.08 = 0.26s)
  const r2 = dir.emit('pet.poke');
  assert.equal(r2.accepted, true);
  assert.equal(r2.tapCount, 2);

  advance(dir, 0.30, 0.02);
  const r3 = dir.emit('pet.poke');
  assert.equal(r3.accepted, true);
  assert.equal(r3.tapCount, 3);
  assert.equal(r3.inLoop, true);
});

test('quietMode gesture safety: blocks longpress lift and poke, but still allows normal drag', () => {
  const dir = AD.createActionDirector();
  dir.emit('sys.quiet.on');

  // Holding stationary 500ms in quietMode does NOT trigger lifted
  dir.pointerDown(100, 100);
  advance(dir, 0.5, 0.02, { blockLift: true });
  assert.equal(dir.getGestureState(), 'pending');
  assert.equal(dir.pose.lifted, 0);

  // Moving >= 6px still allows dragging pet out of the way in quietMode
  const mv = dir.pointerMove(112, 100);
  assert.equal(mv.transition, 'drag');
  assert.equal(dir.getGestureState(), 'drag');
  assert.equal(dir.pointerUp().outcome, 'drag');

  // Quiet mode stays suppressed after drag ends
  assert.equal(dir.isSuppressed(), true);
  assert.equal(dir.emit('pet.poke').accepted, false);
});
