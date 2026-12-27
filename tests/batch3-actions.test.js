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

test('batch3 dodge: direction away from cursor, window boundary clamping, thresholds, cooldown & P1.5 arbitration', () => {
  // 1. Pure evaluateDodge: cursor on left rushing right toward pet -> escapes right (+1)
  const rightDodge = AD.evaluateDodge({
    cursorX: 400, cursorY: 500,
    cursorVx: 1100, cursorVy: 0,
    petX: 500, petY: 500,
    windowWidth: 1200
  });
  assert.equal(rightDodge.trigger, true);
  assert.equal(rightDodge.awayDir, 1);
  assert.ok(rightDodge.targetX > 500 && rightDodge.targetX <= 1200 - AD.DEFAULT_CONFIG.dodgeMarginPx);

  // Cursor on right rushing left toward pet -> escapes left (-1)
  const leftDodge = AD.evaluateDodge({
    cursorX: 600, cursorY: 500,
    cursorVx: -1100, cursorVy: 0,
    petX: 500, petY: 500,
    windowWidth: 1200
  });
  assert.equal(leftDodge.trigger, true);
  assert.equal(leftDodge.awayDir, -1);
  assert.ok(leftDodge.targetX < 500 && leftDodge.targetX >= AD.DEFAULT_CONFIG.dodgeMarginPx);

  // 2. Boundary clamping: near right edge & near left edge never jump out of window/workArea
  const clampRight = AD.evaluateDodge({
    cursorX: 1050, cursorY: 500,
    cursorVx: 1400, cursorVy: 0,
    petX: 1130, petY: 500,
    windowWidth: 1200,
    marginPx: 60
  });
  assert.equal(clampRight.trigger, true);
  assert.equal(clampRight.awayDir, 1);
  assert.ok(clampRight.targetX <= 1140, `targetX ${clampRight.targetX} exceeded right bound 1140`);

  const clampLeft = AD.evaluateDodge({
    cursorX: 150, cursorY: 500,
    cursorVx: -1400, cursorVy: 0,
    petX: 70, petY: 500,
    windowWidth: 1200,
    marginPx: 60
  });
  assert.equal(clampLeft.trigger, true);
  assert.equal(clampLeft.awayDir, -1);
  assert.ok(clampLeft.targetX >= 60, `targetX ${clampLeft.targetX} exceeded left bound 60`);

  // Tiny narrow window never produces NaN or inverted bounds
  const clampNarrow = AD.evaluateDodge({
    cursorX: 20, cursorY: 100,
    cursorVx: 1200, cursorVy: 0,
    petX: 40, petY: 100,
    windowWidth: 80,
    marginPx: 60
  });
  assert.equal(clampNarrow.trigger, true);
  assert.ok(Number.isFinite(clampNarrow.targetX) && clampNarrow.targetX >= 0 && clampNarrow.targetX <= 80);

  // 3. Rejections: slow cursor, too far (>=160px), moving away from pet
  assert.equal(AD.evaluateDodge({
    cursorX: 420, cursorY: 500, cursorVx: 600, cursorVy: 0, petX: 500, petY: 500, windowWidth: 1200
  }).trigger, false);
  assert.equal(AD.evaluateDodge({
    cursorX: 300, cursorY: 500, cursorVx: 1200, cursorVy: 0, petX: 500, petY: 500, windowWidth: 1200
  }).trigger, false);
  assert.equal(AD.evaluateDodge({
    cursorX: 420, cursorY: 500, cursorVx: -1200, cursorVy: 0, petX: 500, petY: 500, windowWidth: 1200
  }).trigger, false);

  // 4. Director P1.5 arbitration & 1.2s cooldown
  const dir = AD.createActionDirector();
  // Start a P2 reaction -> P1.5 dodge MUST interrupt it
  assert.equal(dir.emit('tool.water.remind').accepted, true);
  assert.equal(dir.getSlot('body').priority, AD.PRIORITIES.P2);

  const dodgeArgs = {
    cursorX: 420, cursorY: 500, cursorVx: 1100, cursorVy: 0, petX: 500, petY: 500, windowWidth: 1200
  };
  const d1 = dir.emit('cursor.dodge', dodgeArgs);
  assert.equal(d1.accepted, true);
  assert.equal(d1.awayDir, 1);
  assert.equal(dir.getSlot('body').id, 'dodge-body');
  assert.equal(dir.getSlot('body').priority, AD.PRIORITIES.P1_5);

  // Advance through dodge & check squash cap <= 1.25
  advance(dir, 0.14, 0.02);
  assert.equal(dir.pose.reaction, 'dodge');
  assert.ok(dir.pose.dodgeArc > 0);
  if (dir.pose.squashHint) assert.ok(dir.pose.squashHint.y <= 1.25);

  // Cooldown prevents chain-hop within 1.2s even after dodge finishes (~0.44s)
  advance(dir, 0.5, 0.02);
  assert.equal(dir.getSlot('body').active, false);
  const dCooldown = dir.emit('cursor.dodge', dodgeArgs);
  assert.equal(dCooldown.accepted, false);
  assert.equal(dCooldown.cooldown, true);

  // After 1.2s cooldown elapses -> accepted again
  advance(dir, 0.7, 0.02);
  assert.equal(dir.emit('cursor.dodge', dodgeArgs).accepted, true);

  // 5. P1.5 MUST NOT interrupt P1 direct interaction (poke or lifted), nor trigger during quiet/drag/pause/nap
  const dirP1 = AD.createActionDirector();
  dirP1.emit('pet.poke');
  assert.equal(dirP1.getSlot('body').priority, AD.PRIORITIES.P1);
  const blockedByPoke = dirP1.emit('cursor.dodge', dodgeArgs);
  assert.equal(blockedByPoke.accepted, false);
  assert.equal(dirP1.getSlot('body').id, 'tap-body');

  const dirLift = AD.createActionDirector();
  dirLift.emit('pet.longpress.start');
  assert.equal(dirLift.emit('cursor.dodge', dodgeArgs).accepted, false);

  for (const lockEv of ['sys.quiet.on', 'pet.drag.start', 'sys.pause.on', 'pet.nap.start']) {
    const dLock = AD.createActionDirector();
    dLock.emit(lockEv);
    assert.equal(dLock.emit('cursor.dodge', dodgeArgs).accepted, false, `${lockEv} must suppress dodge`);
  }
});

test('batch3 stare: 2s dwell -> curious tilt + ears -> +2s small 2-step approach, fast move resets, dodge wins', () => {
  const dir = AD.createActionDirector();

  // Low-speed cursor inside gaze radius (180px to the right, speed 20px/s)
  dir.emit('cursor.near', { dx: 180, dy: -20, speed: 20, reducedMotion: false });
  advance(dir, 1.0, 0.05, { petState: 'idle' });
  assert.equal(dir.getDebugState().starePhase, 'dwell');
  assert.equal(dir.pose.earPerk, 0);
  // Idle 10fps throttling remains intact during steady dwell
  assert.equal(dir.needsFullFrame(), false);

  // Cross 2.0s -> curious tilt + perked ear
  advance(dir, 1.15, 0.05, { petState: 'idle' });
  assert.equal(dir.getDebugState().starePhase, 'tilt');
  assert.equal(dir.pose.starePhase, 'tilt');
  assert.ok(dir.pose.earPerk > 0.9, `earPerk ramps continuously to ~1, got ${dir.pose.earPerk}`);
  assert.ok(dir.pose.headTilt > 1.9, `headTilt proportional to gaze, got ${dir.pose.headTilt}`);
  // R2: ear perk is a continuous ramp + spring, so full frame is correct
  // during the ~0.4s transition, then idle 10fps throttling resumes.
  advance(dir, 0.6, 0.05, { petState: 'idle' });
  assert.equal(dir.needsFullFrame(), false);

  // Another ~1.4s -> approach request emitted (toward cursor, small step, stops before getting in cursor's face)
  advance(dir, 1.6, 0.05, { petState: 'idle' });
  const req = dir.consumePendingApproach();
  assert.ok(req !== null, 'expected pending approach after ~4s dwell');
  assert.equal(req.dir, 1);
  assert.ok(req.stepDist > 0 && req.stepDist <= dir.config.stareApproachStepPx * 2);
  assert.ok(180 - req.stepDist >= dir.config.stareApproachMinDistPx, 'must not step into cursor face');
  // Consumed once
  assert.equal(dir.consumePendingApproach(), null);

  // Fast cursor move resets stare timer cleanly
  dir.emit('cursor.near', { dx: 180, dy: -20, speed: 500, reducedMotion: false });
  advance(dir, 0.05, 0.05, { petState: 'idle' });
  assert.equal(dir.getDebugState().starePhase, 'none');
  assert.equal(dir.getDebugState().stareTimer, 0);

  // Cursor already close (< stareApproachMinDistPx) tilts curiously but does NOT creep closer
  const dirClose = AD.createActionDirector();
  dirClose.emit('cursor.near', { dx: 60, dy: 0, speed: 0, reducedMotion: false });
  advance(dirClose, 4.5, 0.05, { petState: 'idle' });
  assert.equal(dirClose.getDebugState().starePhase, 'tilt');
  assert.equal(dirClose.consumePendingApproach(), null);

  // Conflict: dodge overrides & resets stare immediately
  const dirConflict = AD.createActionDirector();
  dirConflict.emit('cursor.near', { dx: 120, dy: 0, speed: 10, reducedMotion: false });
  advance(dirConflict, 2.4, 0.05, { petState: 'idle' });
  assert.equal(dirConflict.getDebugState().starePhase, 'tilt');
  const dRes = dirConflict.emit('cursor.dodge', {
    cursorX: 380, cursorY: 500, cursorVx: 1200, cursorVy: 0, petX: 500, petY: 500, windowWidth: 1200
  });
  assert.equal(dRes.accepted, true);
  assert.equal(dirConflict.getDebugState().starePhase, 'none');
  assert.equal(dirConflict.getDebugState().stareTimer, 0);

  // Suppressed under nap & quiet
  const dirNap = AD.createActionDirector();
  dirNap.emit('pet.nap.start');
  advance(dirNap, 0.7, 0.05, { petState: 'nap' });
  dirNap.emit('cursor.near', { dx: 140, dy: 0, speed: 0 });
  advance(dirNap, 3.0, 0.05, { petState: 'nap' });
  assert.equal(dirNap.getDebugState().starePhase, 'none');
});

test('batch3 hourly chime: next-hour alignment math, default OFF, P2 event & quiet suppression without replay', () => {
  // Pure alignment helper
  assert.equal(AD.computeMsUntilNextHour(new Date(2026, 11, 26, 14, 0, 0, 0)), 3600000);
  assert.equal(AD.computeMsUntilNextHour(new Date(2026, 11, 26, 14, 30, 0, 0)), 1800000);
  assert.equal(AD.computeMsUntilNextHour(new Date(2026, 11, 26, 14, 59, 59, 500)), 500);
  assert.equal(AD.computeMsUntilNextHour(new Date(2026, 11, 26, 23, 59, 0, 0)), 60000);

  // Director P2 hourly chime lifecycle + speech throttling
  const dir = AD.createActionDirector();
  const c1 = dir.emit('sys.chime.hour', { hour: 15 });
  assert.equal(c1.accepted, true);
  assert.equal(c1.sayAllowed, true);
  assert.equal(dir.getSlot('body').priority, AD.PRIORITIES.P2);
  advance(dir, 0.3, 0.02);
  assert.equal(dir.pose.reaction, 'hourly-chime');
  assert.equal(dir.pose.reactionPhase, 'loop');

  // Quiet mode suppresses with NO queued replay
  const dirQ = AD.createActionDirector();
  dirQ.emit('sys.quiet.on');
  const suppressed = dirQ.emit('sys.chime.hour', { hour: 16 });
  assert.equal(suppressed.accepted, false);
  assert.equal(suppressed.suppressed, true);
  assert.equal(suppressed.sayAllowed, false);
  dirQ.emit('sys.quiet.off');
  advance(dirQ, 0.1, 0.02);
  assert.equal(dirQ.pose.reaction, '');

  // Verify default OFF & timer cleanup in pet-engine.js + UI toggle in wardrobe.js
  const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'engine', 'pet-engine.js'), 'utf8');
  assert.ok(engineSrc.includes("storage.get('hourlyChimeEnabled', false)"), 'hourlyChimeEnabled must default to false');
  assert.ok(engineSrc.includes('clearHourlyChimeTimer()'), 'hourly chime timer must be cleared on disable/stop');
  const wardrobeSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'tools', 'wardrobe.js'), 'utf8');
  assert.ok(wardrobeSrc.includes('btn-pref-chime'), 'settings UI toggle for hourly chime must exist');
});

test('batch3 volume media keys: >=800ms throttling, quiet/nap suppression, opt-in default OFF & graceful failure', () => {
  // 1. Director rate limiting (>=800ms) & pose fields
  const dir = AD.createActionDirector();
  assert.ok(dir.config.volumeCooldownSec >= 0.8);

  const v1 = dir.emit('sys.volume.change', { kind: 'up' });
  assert.equal(v1.accepted, true);
  assert.equal(dir.getSlot('body').priority, AD.PRIORITIES.P2);
  advance(dir, 0.12, 0.02);
  assert.equal(dir.pose.reaction, 'volume-change');
  assert.ok(dir.pose.earPerk > 0.8, `earPerk continuous ramp, got ${dir.pose.earPerk}`);
  assert.ok(dir.pose.mouthOpen > 0.8, `mouthOpen continuous ramp, got ${dir.pose.mouthOpen}`);

  // Repeat within 800ms coalesces (no double sound/restart)
  advance(dir, 0.2, 0.02);
  const v2 = dir.emit('sys.volume.change', { kind: 'up' });
  assert.equal(v2.accepted, false);
  assert.equal(v2.coalesced, true);

  // After >= 850ms total elapsed -> accepted again
  advance(dir, 0.6, 0.02);
  const v3 = dir.emit('sys.volume.change', { kind: 'down' });
  assert.equal(v3.accepted, true);

  // Quiet mode & sleeping suppress without replay
  const dirQ = AD.createActionDirector();
  dirQ.emit('sys.quiet.on');
  assert.equal(dirQ.emit('sys.volume.change', { kind: 'up' }).accepted, false);
  dirQ.emit('sys.quiet.off');
  advance(dirQ, 0.1, 0.02);
  assert.equal(dirQ.pose.reaction, '');

  const dirNap = AD.createActionDirector();
  dirNap.emit('pet.nap.start');
  advance(dirNap, 0.7, 0.02);
  assert.equal(dirNap.pose.napPhase, 'sleeping');
  assert.equal(dirNap.emit('sys.volume.change', { kind: 'up' }).accepted, false);
  assert.equal(dirNap.pose.napPhase, 'sleeping');

  // 2. Verify main.js & preload.js opt-in safety, no-retry graceful failure, and unregisterAll on will-quit
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(mainSrc.includes('RegisterHotKey'), 'main.js must document RegisterHotKey key-swallowing risk');
  assert.ok(mainSrc.includes("VolumeUp") && mainSrc.includes("VolumeDown") && mainSrc.includes("VolumeMute"));
  assert.ok(mainSrc.includes('globalShortcut.unregisterAll()'), 'main.js must call unregisterAll on exit');
  assert.ok(mainSrc.includes("ipcMain.handle('set-volume-keys-enabled'"));
  assert.ok(mainSrc.includes('unregisterVolumeKeys()'));

  const preloadSrc = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  assert.ok(preloadSrc.includes('setVolumeKeysEnabled'));
  assert.ok(preloadSrc.includes('onVolumeKey'));

  const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'engine', 'pet-engine.js'), 'utf8');
  assert.ok(engineSrc.includes("storage.get('volumeReactEnabled', false)"), 'volumeReactEnabled should default OFF for key-swallow safety');
});

test('batch3 nearby click paw-pat heuristic: positive jitter & abrupt-stop, negative anti-false-positive, P2 >=6s cooldown', () => {
  const petPos = { x: 500, y: 500 };

  // Positive 1: rapid small back-and-forth jitter to the right of pet (dist ~90px)
  const jitterRight = [
    { x: 590, y: 495, t: 1000 },
    { x: 604, y: 496, t: 1050 },
    { x: 588, y: 494, t: 1105 },
    { x: 603, y: 497, t: 1160 },
    { x: 590, y: 495, t: 1215 }
  ];
  const hit1 = AD.detectNearbyClickHeuristic(jitterRight, petPos);
  assert.equal(hit1.triggered, true);
  assert.equal(hit1.pattern, 'jitter');
  assert.equal(hit1.dir, 1);

  // Positive 2: rapid small back-and-forth jitter to the left of pet
  const jitterLeft = [
    { x: 410, y: 505, t: 2000 },
    { x: 396, y: 504, t: 2045 },
    { x: 412, y: 506, t: 2095 },
    { x: 398, y: 505, t: 2145 }
  ];
  const hit2 = AD.detectNearbyClickHeuristic(jitterLeft, petPos);
  assert.equal(hit2.triggered, true);
  assert.equal(hit2.dir, -1);

  // Positive 3: brisk short approach + abrupt halt near pet
  const abruptStop = [
    { x: 690, y: 500, t: 3000 },
    { x: 650, y: 500, t: 3060 },
    { x: 605, y: 500, t: 3120 },
    { x: 585, y: 500, t: 3165 },
    { x: 585, y: 500, t: 3320 } // abrupt halt for 155ms at dist=85px
  ];
  const hit3 = AD.detectNearbyClickHeuristic(abruptStop, petPos, { nowMs: 3330 });
  assert.equal(hit3.triggered, true);
  assert.equal(hit3.pattern, 'abrupt-stop');
  assert.equal(hit3.dir, 1);

  // Negative 1: slow drift near pet (should NOT trigger)
  const slowDrift = [
    { x: 590, y: 500, t: 1000 },
    { x: 596, y: 500, t: 1180 },
    { x: 590, y: 500, t: 1360 },
    { x: 596, y: 500, t: 1540 }
  ];
  assert.equal(AD.detectNearbyClickHeuristic(slowDrift, petPos).triggered, false);

  // Negative 2: straight smooth pass-through across near zone (no reversals, no stop)
  const passThrough = [
    { x: 380, y: 500, t: 1000 },
    { x: 430, y: 500, t: 1060 },
    { x: 480, y: 500, t: 1120 },
    { x: 540, y: 500, t: 1180 },
    { x: 600, y: 500, t: 1240 }
  ];
  assert.equal(AD.detectNearbyClickHeuristic(passThrough, petPos).triggered, false);

  // Negative 3: far away (>= 200px)
  const farJitter = jitterRight.map((p) => ({ x: p.x + 200, y: p.y, t: p.t }));
  assert.equal(AD.detectNearbyClickHeuristic(farJitter, petPos).triggered, false);

  // Negative 4: directly on top of pet center (< minDist 28px -> avoids colliding with head rub)
  const onPet = [
    { x: 502, y: 500, t: 1000 },
    { x: 514, y: 500, t: 1050 },
    { x: 500, y: 500, t: 1100 },
    { x: 512, y: 500, t: 1150 }
  ];
  assert.equal(AD.detectNearbyClickHeuristic(onPet, petPos).triggered, false);

  // Negative 5: micro hand noise (1-2px segments)
  const microNoise = [
    { x: 580, y: 500, t: 1000 },
    { x: 582, y: 500, t: 1030 },
    { x: 580, y: 501, t: 1060 },
    { x: 582, y: 500, t: 1090 },
    { x: 580, y: 500, t: 1120 }
  ];
  assert.equal(AD.detectNearbyClickHeuristic(microNoise, petPos).triggered, false);

  // Negative 6: long parked cursor after approach (stopDurMs > 340)
  const staleStop = [
    { x: 690, y: 500, t: 3000 },
    { x: 630, y: 500, t: 3060 },
    { x: 585, y: 500, t: 3120 },
    { x: 585, y: 500, t: 3600 }
  ];
  assert.equal(AD.detectNearbyClickHeuristic(staleStop, petPos, { nowMs: 3600 }).triggered, false);

  // Director P2 cooldown (>=6s) & suppression
  const dir = AD.createActionDirector();
  assert.ok(dir.config.pawPatCooldownSec >= 6.0);
  const p1 = dir.emit('cursor.nearby.pat', { dx: -90, dy: 10 });
  assert.equal(p1.accepted, true);
  assert.equal(p1.patDir, -1);
  assert.equal(dir.getSlot('body').priority, AD.PRIORITIES.P2);
  advance(dir, 0.2, 0.02);
  assert.equal(dir.pose.reaction, 'paw-pat');
  assert.equal(dir.pose.patDir, -1);

  // Still blocked at +3s (cooldown is 6.5s)
  advance(dir, 3.0, 0.05);
  assert.equal(dir.emit('cursor.nearby.pat', { dx: 90, dy: 0 }).accepted, false);

  // Allowed after cooldown expires (+4s more = 7.2s total)
  advance(dir, 4.0, 0.05);
  assert.equal(dir.emit('cursor.nearby.pat', { dx: 90, dy: 0 }).accepted, true);

  // Suppressed in quiet / drag / lifted / nap
  for (const lockEv of ['sys.quiet.on', 'pet.drag.start', 'pet.longpress.start', 'pet.nap.start']) {
    const dLock = AD.createActionDirector();
    dLock.emit(lockEv);
    assert.equal(dLock.emit('cursor.nearby.pat', { dx: 90, dy: 0 }).accepted, false, `${lockEv} must suppress paw-pat`);
  }
});

test('batch3 cowboy-panda defensive draw: dodge, stare tilt, hourly-chime bell, volume squeak, paw-pat & missing pose', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'web', 'characters', 'cowboy-panda.js'), 'utf8');
  let registered = null;
  const sandbox = {
    window: { PetApp: { characters: { register(def) { registered = def; } } } },
    Math, Object, Boolean, Number
  };
  vm.runInNewContext(code, sandbox);
  assert.ok(registered && typeof registered.draw === 'function');

  const fakeCtx = {
    fillStyle: '',
    fillRect(x, y, w, h) {
      assert.ok(Number.isInteger(x * 4) && Number.isInteger(y * 4), `rect off quarter-grid (${x},${y})`);
      assert.ok(x >= -4 && y >= -4 && x <= 44 && y <= 44, `rect out of sprite bounds (${x},${y})`);
      assert.ok(x >= 0 && y >= 0 && x + w <= 42 && y + h <= 42, `out-of-grid rect (${x},${y},${w},${h})`);
    }
  };

  const wardrobeCombos = [
    {},
    { sunglasses: true },
    { santaHat: true, blueScarf: true },
    { sunglasses: true, santaHat: true }
  ];

  const batch3Poses = [
    null,
    { reaction: 'dodge', reactionPhase: 'loop', reactionBeat: 1, dodgeArc: 1, earPerk: 1, hatPopY: -2 },
    { starePhase: 'tilt', earPerk: 1, headTilt: 1, gazeX: 1, gazeY: 0 },
    { starePhase: 'tilt', earPerk: 1, headTilt: -1, gazeX: -1, gazeY: 0 },
    { reaction: 'hourly-chime', reactionPhase: 'loop', reactionBeat: 1 },
    { reaction: 'hourly-chime', reactionPhase: 'loop', reactionBeat: 0 },
    { reaction: 'volume-change', reactionPhase: 'start', earPerk: 1, mouthOpen: 1 },
    { reaction: 'volume-change', reactionPhase: 'loop', earPerk: 1, mouthOpen: 1 },
    { reaction: 'paw-pat', reactionPhase: 'loop', reactionBeat: 1, patDir: 1, gazeX: 1 }
  ];

  for (const acc of wardrobeCombos) {
    for (const pose of batch3Poses) {
      for (const reducedMotion of [false, true]) {
        for (const dir of [-1, 1]) {
          registered.draw(fakeCtx, {
            animTime: 0.75,
            state: 'idle',
            dir,
            isBlinking: false,
            hatLagY: 0,
            targetFood: null,
            pose
          }, { accessories: acc, isFocus: false, reducedMotion });
        }
      }
    }
  }
});

test('batch3 audit regressions: quiet mid-action, P1.5 vs P1/P2 arbitration, and main.js globalShortcut lifecycle', () => {
  // 1. Quiet mode turned on mid-dodge & mid-stare resets pose cleanly and never replays
  const dir = AD.createActionDirector();
  const dodgeArgs = {
    cursorX: 420, cursorY: 500, cursorVx: 1100, cursorVy: 0, petX: 500, petY: 500, windowWidth: 1200
  };
  assert.equal(dir.emit('cursor.dodge', dodgeArgs).accepted, true);
  advance(dir, 0.1, 0.02);
  assert.equal(dir.pose.reaction, 'dodge');
  // P2 reactions cannot interrupt active P1.5 dodge
  assert.equal(dir.emit('sys.volume.change', { kind: 'up' }).accepted, false);
  assert.equal(dir.emit('cursor.nearby.pat', { dx: 90, dy: 0 }).accepted, false);
  assert.equal(dir.getSlot('body').id, 'dodge-body');

  // Quiet mode immediately clears dodge & drops needsFullFrame
  dir.emit('sys.quiet.on');
  assert.equal(dir.pose.reaction, '');
  assert.equal(dir.pose.dodgeArc, 0);
  assert.equal(dir.needsFullFrame(), false);
  dir.emit('sys.quiet.off');
  advance(dir, 0.05, 0.02);
  assert.equal(dir.pose.reaction, '');

  // P1 direct interaction CAN interrupt active P1.5 dodge
  const dir2 = AD.createActionDirector();
  assert.equal(dir2.emit('cursor.dodge', dodgeArgs).accepted, true);
  assert.equal(dir2.getSlot('body').priority, AD.PRIORITIES.P1_5);
  assert.equal(dir2.emit('pet.poke').accepted, true);
  assert.equal(dir2.getSlot('body').id, 'tap-body');
  assert.equal(dir2.getSlot('body').priority, AD.PRIORITIES.P1);

  // 2. Verify pet-engine & main.js self-audit guards are in place
  const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'engine', 'pet-engine.js'), 'utf8');
  assert.ok(engineSrc.includes('groundedForDodge'), 'dodge must check grounded state to avoid mid-air glide bug');
  assert.ok(engineSrc.includes('clearBatch3Motion()'), 'mousedown/focus/quiet/nap/stop must clear batch3 motion');

  // 3. Mocked Electron globalShortcut test on main.js register/fail/unregister/will-quit lifecycle
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(mainSrc.includes("mainWindow.webContents.on('did-start-navigation'"));
  assert.ok(mainSrc.includes("if (typeof enabled !== 'boolean')"));

  // Run isolated registerVolumeKeys / unregisterVolumeKeys behavior against a mocked globalShortcut
  const registeredMap = new Map();
  let registerAttempts = 0;
  let unregisterAllCalls = 0;
  const mockGlobalShortcut = {
    register(accel, cb) {
      registerAttempts += 1;
      if (accel === 'VolumeMute') return false; // simulate failure on one key (must NOT retry)
      registeredMap.set(accel, cb);
      return true;
    },
    unregister(accel) {
      registeredMap.delete(accel);
    },
    unregisterAll() {
      unregisterAllCalls += 1;
      registeredMap.clear();
    }
  };
  const ipcSent = [];
  const fakeWin = {
    isDestroyed: () => false,
    isVisible: () => true,
    webContents: { send: (ch, kind) => ipcSent.push({ ch, kind }) }
  };

  // Extract volume key block cleanly from main.js to test real implementation
  const startMark = 'const VOLUME_KEY_ACCELS = [';
  const endMark = 'let preferredDisplayId';
  const sliceStart = mainSrc.indexOf(startMark);
  assert.ok(sliceStart >= 0);
  const fnEnd = mainSrc.indexOf('return { ok: failed.length === 0 && registered.length === VOLUME_KEY_ACCELS.length, registered, failed };', sliceStart);
  assert.ok(fnEnd > sliceStart);
  const blockEnd = mainSrc.indexOf('\n}', fnEnd) + 2;
  const snippet = mainSrc.slice(sliceStart, blockEnd) + '\nmodule.exports = { registerVolumeKeys, unregisterVolumeKeys, registeredVolumeAccels };';
  const mod = { exports: {} };
  vm.runInNewContext(snippet, {
    module: mod,
    globalShortcut: mockGlobalShortcut,
    mainWindow: fakeWin,
    console: { warn() {} },
    Set, Array, Boolean
  });

  const regRes = mod.exports.registerVolumeKeys();
  assert.deepEqual(Array.from(regRes.registered), ['VolumeUp', 'VolumeDown']);
  assert.deepEqual(Array.from(regRes.failed), ['VolumeMute']);
  assert.equal(regRes.ok, false, 'partial registration is failure, not success (P1-13)');
  assert.equal(registerAttempts, 3, 'failed shortcut must NOT be retried');

  // Trigger callback -> sends IPC without popping hidden window
  registeredMap.get('VolumeUp')();
  assert.deepEqual(ipcSent, [{ ch: 'volume-key', kind: 'up' }]);

  // Hidden window does NOT receive volume-key events
  fakeWin.isVisible = () => false;
  registeredMap.get('VolumeDown')();
  assert.equal(ipcSent.length, 1);

  // Unregister cleans up all registered accelerators
  mod.exports.unregisterVolumeKeys();
  assert.equal(registeredMap.size, 0);
  assert.equal(mod.exports.registeredVolumeAccels.size, 0);
  mockGlobalShortcut.unregisterAll();
  assert.equal(unregisterAllCalls, 1);
});
