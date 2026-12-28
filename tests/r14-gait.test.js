// R14 (post-cut): gait grading + director gait integration +
// expression/action transition continuity. The pseudo-skeletal mesh
// half served imported PNGs only and was deleted with the custom-
// import pipeline (2026-12-28); gait.js is what remains.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const GAIT = require('../web/engine/gait.js');
const AD = require('../web/engine/action-director.js');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('r14 gait grading: monotonic freq/amp/lean, tier labels, reduced scaling', () => {
  const speeds = [0, 35, 66, 96, 135, 180, 230, 300];
  let prev = null;
  for (const s of speeds) {
    const g = GAIT.gaitForSpeed(s, {}, {});
    if (prev) {
      assert.ok(g.freqHz >= prev.freqHz, `freq monotonic at ${s}`);
      assert.ok(g.limbAmp >= prev.limbAmp);
      assert.ok(g.leanRad >= prev.leanRad);
      assert.ok(g.bobPx >= prev.bobPx);
    }
    prev = g;
  }
  assert.equal(GAIT.gaitForSpeed(0, {}, {}).tier, 'idle');
  assert.equal(GAIT.gaitForSpeed(66, {}, {}).tier, 'walk');
  assert.equal(GAIT.gaitForSpeed(135, {}, {}).tier, 'trot');
  assert.equal(GAIT.gaitForSpeed(230, {}, {}).tier, 'run');
  // No snap between neighbouring speeds.
  const a = GAIT.gaitForSpeed(80, {}, {});
  const b = GAIT.gaitForSpeed(82, {}, {});
  assert.ok(Math.abs(b.freqHz - a.freqHz) < 0.05);
  const reduced = GAIT.gaitForSpeed(230, { reducedMotion: true }, {});
  const normal = GAIT.gaitForSpeed(230, {}, {});
  assert.ok(reduced.limbAmp < normal.limbAmp * 0.6);
  assert.ok(reduced.freqHz < normal.freqHz);
  assert.equal(GAIT.gaitFrameStep({ gaitPhase: 0.3, gaitBlend: 1 }, 'walk', 4), 1);
  assert.equal(GAIT.gaitFrameStep({ gaitPhase: 0.3, gaitBlend: 1 }, 'idle', 4), -1);
  assert.equal(GAIT.gaitFrameStep(null, 'walk', 4), -1);
});

test('r14 director gait: phase integrates, blend crossfades, speed tiers', () => {
  const dir = AD.createActionDirector();
  const ctx = { petState: 'walk', speed: 66, animTime: 0, dir: 1 };
  let prevPhase = dir.pose.gaitPhase;
  let prevBlend = 0;
  for (let i = 0; i < 60; i++) {
    ctx.animTime += 1 / 60;
    dir.tick(1 / 60, ctx);
    assert.ok(dir.pose.gaitBlend >= prevBlend - 1e-9, 'blend eases in monotonically');
    prevBlend = dir.pose.gaitBlend;
    const dPhase = (dir.pose.gaitPhase - prevPhase + 1) % 1;
    assert.ok(dPhase < 0.08, `phase never teleports, step ${dPhase}`);
    prevPhase = dir.pose.gaitPhase;
  }
  assert.ok(dir.pose.gaitBlend > 0.95, 'blend reaches full walk');
  assert.equal(dir.pose.gaitTier, 'walk');
  assert.ok(dir.pose.gaitAmp > 0.5);
  // Speed up to follow-run: tier + amp grade up, phase stays continuous.
  ctx.speed = 230;
  for (let i = 0; i < 60; i++) {
    ctx.animTime += 1 / 60;
    dir.tick(1 / 60, ctx);
    const dPhase = (dir.pose.gaitPhase - prevPhase + 1) % 1;
    assert.ok(dPhase < 0.12, `run phase step ${dPhase}`);
    prevPhase = dir.pose.gaitPhase;
  }
  assert.equal(dir.pose.gaitTier, 'run');
  assert.ok(dir.pose.gaitAmp > 1.1, `run amp graded up ${dir.pose.gaitAmp}`);
  assert.ok(dir.pose.gaitLean > 0.08);
  // Stop: blend/amp ease out, do not snap to zero in one frame.
  ctx.petState = 'idle';
  ctx.speed = 0;
  dir.tick(1 / 60, ctx);
  assert.ok(dir.pose.gaitBlend > 0.5, 'gait blends out, no snap');
  for (let i = 0; i < 120; i++) dir.tick(1 / 60, ctx);
  assert.ok(dir.pose.gaitBlend < 0.02 && dir.pose.gaitAmp < 0.02);
  assert.equal(dir.pose.gaitTier, 'idle');
});

test('r14 expression continuity: gaze/tilt slew-limited across slot clear', () => {
  const dir = AD.createActionDirector();
  dir.emit('cursor.near', { dx: 200, dy: 0, reducedMotion: false });
  let prevGaze = 0;
  let prevTilt = 0;
  for (let i = 0; i < 30; i++) {
    dir.tick(1 / 60, { petState: 'idle', animTime: i / 60 });
    assert.ok(Math.abs(dir.pose.gazeX - prevGaze) <= 6.5 / 60 + 1e-6,
      'gaze per-frame delta bounded');
    assert.ok(Math.abs(dir.pose.headTilt - prevTilt) <= 13 / 60 + 1e-6,
      'tilt per-frame delta bounded');
    prevGaze = dir.pose.gazeX;
    prevTilt = dir.pose.headTilt;
  }
  assert.equal(dir.pose.gazeX, 1);
  assert.equal(dir.pose.headTilt, 2);
  dir.emit('cursor.away');
  for (let i = 0; i < 40; i++) {
    dir.tick(1 / 60, { petState: 'idle', animTime: 1 + i / 60 });
    assert.ok(Math.abs(dir.pose.gazeX - prevGaze) <= 6.5 / 60 + 1e-6,
      'gaze return bounded after clear');
    prevGaze = dir.pose.gazeX;
  }
  assert.equal(dir.pose.gazeX, 0);
  assert.equal(dir.pose.headTilt, 0);
});

test('r14 speed tracker: smoothing, teleport guard, reset', () => {
  const tr = GAIT.createSpeedTracker();
  assert.equal(tr.sample(100, 1 / 60), 0);
  let v = 0;
  for (let i = 1; i <= 30; i++) v = tr.sample(100 + i * 1.1, 1 / 60);
  assert.ok(v > 50 && v < 80, `tracks ~66px/s, got ${v}`);
  assert.equal(tr.sample(900, 1 / 60), 0, 'teleport resets');
  tr.reset();
  assert.equal(tr.speed, 0);
});

test('r14 wiring: gait load order, registry, flagship gait, mesh gone', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/gait.js') > -1);
  assert.ok(index.indexOf('engine/gait.js') < index.indexOf('engine/sprite-renderer.js'));
  assert.ok(index.indexOf('engine/gait.js') < index.indexOf('engine/action-director.js'));
  assert.ok(!index.includes('pseudo-rig'));
  const app = read('web/app.js');
  assert.ok(app.includes("gait: 'engine/gait.js'"));
  assert.ok(app.includes('window.PetApp.gait'));
  const cowboy = read('web/characters/cowboy-panda.js');
  assert.ok(cowboy.includes('pose.gaitPhase'), 'flagship reads gait phase');
  assert.ok(cowboy.includes('gaitLeanPx'), 'flagship forward lean');
  const engine = read('web/engine/pet-engine.js');
  assert.ok(engine.includes('directorTickCtx.speed'), 'host passes ground speed');
  assert.ok(engine.includes('createSpeedTracker'));
  const director = read('web/engine/action-director.js');
  assert.ok(director.includes('stepGait') && director.includes('smoothFace'));
  const gait = read('web/engine/gait.js');
  assert.ok(!/lilith|reborn/i.test(gait));
  assert.ok(!/\beval\s*\(|new Function/.test(gait));
  assert.ok(!fs.existsSync(path.join(root, 'web/engine/pseudo-rig.js')));
});
