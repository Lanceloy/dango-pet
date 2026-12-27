// R14: pseudo-skeletal mesh deformation for imported PNGs + gait
// grading + expression/action transition continuity.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PR = require('../web/engine/pseudo-rig.js');
const AD = require('../web/engine/action-director.js');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const ANCHORS = {
  headTopX: 0.5, headTopY: 0.12, feetX: 0.5, feetY: 0.94,
  comX: 0.5, comY: 0.55, eyeX: 0.5, eyeY: 0.32, facing: 1
};
const BOUNDS = {
  minX: 0.16, maxX: 0.84, minY: 0.10, maxY: 0.95,
  headCenterX: 0.5, headWidth: 0.4, headCrownY: 0.12,
  eyeCenterX: 0.5, estEyeY: 0.32, estEyeWidth: 0.25
};

function fieldFor(pose, opts) {
  return PR.computeField(pose || {}, Object.assign({
    animTime: 1, stateKey: 'idle', drawW: 160, localFlip: 1
  }, opts || {}), PR.makeField());
}
function disp(rig, field, u, v) {
  return PR.displacePoint(u, v, rig, field, { dx: 0, dy: 0 });
}

test('r14 calibration: regions derived from anchors, tail opposite facing', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  assert.equal(rig.ok, true);
  assert.ok(rig.confidence >= 0.45);
  assert.ok(rig.neck.y > rig.eyeY && rig.neck.y < rig.feetY);
  assert.ok(rig.earL.x < rig.head.x && rig.earR.x > rig.head.x);
  assert.ok(rig.legL.x < rig.feetX && rig.legR.x > rig.feetX);
  assert.ok(rig.armL.y < rig.legL.y);
  assert.equal(rig.tailSide, -1, 'facing right => tail on left flank');
  const rigL = PR.calibrateRig({ ...ANCHORS, facing: -1 }, BOUNDS);
  assert.equal(rigL.tailSide, 1);
  const rigNull = PR.calibrateRig({ ...ANCHORS, facing: null }, BOUNDS);
  assert.equal(rigNull.tailSide, -1, 'unknown facing defaults left flank');
});

test('r14 calibration fallback: full-frame / degenerate / inverted rejected', () => {
  const full = PR.calibrateRig(ANCHORS, { minX: 0, maxX: 1, minY: 0, maxY: 1 });
  assert.equal(full.ok, false);
  assert.equal(full.reason, 'full-frame');
  const tiny = PR.calibrateRig(ANCHORS, { minX: 0.45, maxX: 0.55, minY: 0.4, maxY: 0.6 });
  assert.equal(tiny.ok, false);
  const inverted = PR.calibrateRig(
    { ...ANCHORS, headTopY: 0.9, feetY: 0.2, eyeY: 0.5 }, BOUNDS);
  assert.equal(inverted.ok, false);
  assert.equal(PR.calibrateRig(null, null).ok, false);
  assert.equal(PR.calibrateRig({}, {}).ok, true, 'defaults still calibrate');
});

test('r14 head tilt rotates head region about neck, feet stay pinned', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  const f = fieldFor({ headTilt: 2, breath: 0.5 });
  const headTop = disp(rig, f, rig.headTopX, rig.headTopY);
  const feet = disp(rig, f, rig.feetX, rig.feetY);
  const chest = disp(rig, f, rig.chest.x, rig.chest.y);
  assert.ok(headTop.dx > 0.008, `head top moves with tilt, got ${headTop.dx}`);
  assert.ok(Math.abs(feet.dx) < 0.002 && Math.abs(feet.dy) < 0.002,
    `feet pinned, got ${feet.dx},${feet.dy}`);
  assert.ok(Math.abs(chest.dx) < Math.abs(headTop.dx), 'chest moves less than head');
  const fNeg = fieldFor({ headTilt: -2, breath: 0.5 });
  assert.ok(disp(rig, fNeg, rig.headTopX, rig.headTopY).dx < -0.008);
  // Mirrored sprite: same screen tilt must flip local displacement.
  const fFlip = fieldFor({ headTilt: 2, breath: 0.5 }, { localFlip: -1 });
  assert.ok(disp(rig, fFlip, rig.headTopX, rig.headTopY).dx < -0.008);
});

test('r14 gaze shifts eye band more than head, direction follows gaze', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  const f = fieldFor({ gazeX: 1, gazeY: 0.5, breath: 0.5 });
  const eye = disp(rig, f, rig.eye.x, rig.eye.y);
  const headTop = disp(rig, f, rig.headTopX, rig.headTopY);
  assert.ok(eye.dx > 0.01, `eye band shifts toward gaze, got ${eye.dx}`);
  assert.ok(eye.dy > 0.002, 'eye band shifts down with gazeY');
  assert.ok(eye.dx > headTop.dx, 'eye moves more than crown (differential)');
  const fUp = fieldFor({ gazeX: -1, gazeY: -1, breath: 0.5 });
  const eyeUp = disp(rig, fUp, rig.eye.x, rig.eye.y);
  assert.ok(eyeUp.dx < -0.01 && eyeUp.dy < -0.002);
});

test('r14 ears perk asymmetrically from lag, chest expands with breath', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  const f = fieldFor({ earPerk: 1, earLagYL: -0.8, earLagYR: 0.4, breath: 0.5 });
  const earL = disp(rig, f, rig.earL.x, rig.earL.y);
  const earR = disp(rig, f, rig.earR.x, rig.earR.y);
  assert.ok(earL.dy < -0.01, `left ear lifts, got ${earL.dy}`);
  assert.ok(earL.dy < earR.dy, 'asymmetric lag preserved');
  const inhale = fieldFor({ breath: 1 });
  const exhale = fieldFor({ breath: 0 });
  const chestRIn = disp(rig, inhale, rig.chest.x + rig.chest.rx * 0.7, rig.chest.y);
  const chestLIn = disp(rig, inhale, rig.chest.x - rig.chest.rx * 0.7, rig.chest.y);
  const chestREx = disp(rig, exhale, rig.chest.x + rig.chest.rx * 0.7, rig.chest.y);
  assert.ok(chestRIn.dx > 0.004 && chestLIn.dx < -0.004, 'chest widens both sides');
  assert.ok(chestREx.dx < chestRIn.dx, 'exhale narrower than inhale');
});

test('r14 tail wag moves tail flank, opposite flank stays quiet', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  const f = fieldFor({ tailSeg2Y: 3, breath: 0.5 });
  const tip = disp(rig, f, rig.tailTip.x, rig.tailTip.y);
  const opposite = disp(rig, f, 1 - rig.tailTip.x, rig.tailTip.y);
  assert.ok(Math.abs(tip.dy) > 0.008, `tail tip wags, got ${tip.dy}`);
  assert.ok(Math.abs(opposite.dy) < Math.abs(tip.dy) * 0.45);
  const happy = fieldFor({ tailMood: 'happy', breath: 0.5 }, { animTime: 0.17 });
  const sleepy = fieldFor({ tailMood: 'sleepy', breath: 0.5 }, { animTime: 0.17 });
  assert.ok(Math.abs(happy.tailWag) >= Math.abs(sleepy.tailWag));
});

test('r14 limbs swing/lift in opposition with gait phase, paw tap lifts arm', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  const f = fieldFor({ gaitPhase: 0.25, gaitAmp: 1, gaitBlend: 1, breath: 0.5 },
    { stateKey: 'walk' });
  // sin(0.25 cycles) = 1: left leg forward+lifted, right leg back.
  const legL = disp(rig, f, rig.legL.x, rig.legL.y);
  const legR = disp(rig, f, rig.legR.x, rig.legR.y);
  assert.ok(legL.dx > 0.006 && legL.dy < -0.004, `legL swing/lift ${legL.dx},${legL.dy}`);
  assert.ok(legR.dx < -0.006, 'legR opposite phase');
  const armL = disp(rig, f, rig.armL.x, rig.armL.y);
  assert.ok(armL.dx < 0, 'arm counter-swings against same-side leg');
  const tap = fieldFor({ pawTap: 1, pawSide: 1, breath: 0.5 });
  const armR = disp(rig, tap, rig.armR.x, rig.armR.y);
  const armL2 = disp(rig, tap, rig.armL.x, rig.armL.y);
  assert.ok(armR.dy < -0.01 && armR.dy < armL2.dy, 'tapped-side arm lifts');
});

test('r14 displacement caps, continuity, reduced-motion scaling', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  const wild = fieldFor({
    headTilt: 2, gazeX: 1, gazeY: 1, earPerk: 1, breath: 1,
    tailSeg2Y: 4, gaitPhase: 0.25, gaitAmp: 1.4, gaitBlend: 1, pawTap: 1
  }, { stateKey: 'walk', baseLeanPx: 30, baseWobblePx: 20, bellyBulge: 0.16, headSquish: 0.34 });
  const verts = PR.meshVertices(rig, wild, 8, 10, new Float32Array(9 * 11 * 2));
  for (let j = 0; j <= 10; j++) {
    for (let i = 0; i <= 8; i++) {
      const k = (j * 9 + i) * 2;
      assert.ok(Math.abs(verts[k] - i / 8) <= PR.CONFIG.maxDisp + 1e-6);
      assert.ok(Math.abs(verts[k + 1] - j / 10) <= PR.CONFIG.maxDisp + 1e-6);
      assert.ok(Number.isFinite(verts[k]) && Number.isFinite(verts[k + 1]));
    }
  }
  // Shared-vertex field is continuous: neighbouring vertices cannot
  // tear apart by more than a fraction of a cell.
  for (let j = 0; j <= 10; j++) {
    for (let i = 0; i < 8; i++) {
      const a = (j * 9 + i) * 2;
      const b = (j * 9 + i + 1) * 2;
      assert.ok(Math.abs((verts[b] - verts[a]) - 1 / 8) < 0.05, 'no horizontal tear');
    }
  }
  const reduced = fieldFor({ headTilt: 2, breath: 1 }, { reducedMotion: true });
  const normal = fieldFor({ headTilt: 2, breath: 1 });
  assert.ok(Math.abs(reduced.headRot) < Math.abs(normal.headRot) * 0.5);
  assert.ok(Math.abs(reduced.chest) < Math.abs(normal.chest) * 0.5);
});

test('r14 affine quad mapping and degenerate rejection', () => {
  const m = PR.affineFromQuad(10, 20, 30, 22, 12, 44, {});
  assert.ok(m);
  // Unit corners map to quad corners.
  assert.equal(m.e, 10);
  assert.equal(m.f, 20);
  assert.equal(m.a + m.e, 30);
  assert.equal(m.c + m.e, 12);
  assert.equal(PR.affineFromQuad(0, 0, 1, 1, 2, 2, {}), null, 'collinear rejected');
  assert.equal(PR.affineFromQuad(0, 0, NaN, 0, 0, 1, {}), null);
});

test('r14 gait grading: monotonic freq/amp/lean, tier labels, reduced scaling', () => {
  const speeds = [0, 35, 66, 96, 135, 180, 230, 300];
  let prev = null;
  for (const s of speeds) {
    const g = PR.gaitForSpeed(s, {}, {});
    if (prev) {
      assert.ok(g.freqHz >= prev.freqHz, `freq monotonic at ${s}`);
      assert.ok(g.limbAmp >= prev.limbAmp);
      assert.ok(g.leanRad >= prev.leanRad);
      assert.ok(g.bobPx >= prev.bobPx);
    }
    prev = g;
  }
  assert.equal(PR.gaitForSpeed(0, {}, {}).tier, 'idle');
  assert.equal(PR.gaitForSpeed(66, {}, {}).tier, 'walk');
  assert.equal(PR.gaitForSpeed(135, {}, {}).tier, 'trot');
  assert.equal(PR.gaitForSpeed(230, {}, {}).tier, 'run');
  // No snap between neighbouring speeds.
  const a = PR.gaitForSpeed(80, {}, {});
  const b = PR.gaitForSpeed(82, {}, {});
  assert.ok(Math.abs(b.freqHz - a.freqHz) < 0.05);
  const reduced = PR.gaitForSpeed(230, { reducedMotion: true }, {});
  const normal = PR.gaitForSpeed(230, {}, {});
  assert.ok(reduced.limbAmp < normal.limbAmp * 0.6);
  assert.ok(reduced.freqHz < normal.freqHz);
  assert.equal(PR.gaitFrameStep({ gaitPhase: 0.3, gaitBlend: 1 }, 'walk', 4), 1);
  assert.equal(PR.gaitFrameStep({ gaitPhase: 0.3, gaitBlend: 1 }, 'idle', 4), -1);
  assert.equal(PR.gaitFrameStep(null, 'walk', 4), -1);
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
  const tr = PR.createSpeedTracker();
  assert.equal(tr.sample(100, 1 / 60), 0);
  let v = 0;
  for (let i = 1; i <= 30; i++) v = tr.sample(100 + i * 1.1, 1 / 60);
  assert.ok(v > 50 && v < 80, `tracks ~66px/s, got ${v}`);
  assert.equal(tr.sample(900, 1 / 60), 0, 'teleport resets');
  tr.reset();
  assert.equal(tr.speed, 0);
});

test('r14 mesh draw: cell count, clip/affine path, fallback on bad rig', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  const field = fieldFor({ headTilt: 1, breath: 0.8 });
  let draws = 0;
  let clips = 0;
  const ctx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
    closePath() {}, clip() { clips++; }, transform() {},
    setTransform() {}, getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    drawImage() { draws++; }
  };
  const ok = PR.drawMeshSprite(ctx, {}, 0, 0, 160, 160, -80, -160, 160, 160,
    rig, field, false);
  assert.equal(ok, true);
  assert.equal(draws, PR.CONFIG.meshCols * PR.CONFIG.meshRows);
  assert.equal(clips, 0, 'no per-cell clip (perf)');
  draws = 0;
  const okReduced = PR.drawMeshSprite(ctx, {}, 0, 0, 160, 160, -80, -160, 160, 160,
    rig, field, true);
  assert.equal(okReduced, true);
  assert.equal(draws, PR.CONFIG.meshColsReduced * PR.CONFIG.meshRowsReduced);
  assert.equal(PR.drawMeshSprite(ctx, {}, 0, 0, 160, 160, 0, 0, 160, 160,
    { ok: false }, field, false), false);
  // drawRigged end-to-end with lean out-params.
  const out = {};
  const drew = PR.drawRigged(ctx, {}, 0, 0, 160, 160, -80, -160, 160, 160,
    'test-char', BOUNDS, ANCHORS, { headTilt: 2, breath: 0.5 },
    1, 'idle', false, 1, 0, 0, 0, 0, out);
  assert.equal(drew, true);
  assert.ok(out.headLeanPx > 0.5, `head lean reported ${out.headLeanPx}`);
  const drewFull = PR.drawRigged(ctx, {}, 0, 0, 160, 160, -80, -160, 160, 160,
    'test-full', { minX: 0, maxX: 1, minY: 0, maxY: 1 }, ANCHORS,
    { headTilt: 2, breath: 0.5 }, 1, 'idle', false, 1, 0, 0, 0, 0, {});
  assert.equal(drewFull, false, 'full-frame falls back to slices');
  PR.evictRig('test-char');
});

test('r14 perf: field+mesh evaluation well inside frame budget', () => {
  const rig = PR.calibrateRig(ANCHORS, BOUNDS);
  const field = PR.makeField();
  const verts = new Float32Array(9 * 11 * 2);
  const pose = {
    headTilt: 1, gazeX: 0.5, breath: 0.7, tailSeg2Y: 1,
    gaitPhase: 0.3, gaitAmp: 1, gaitBlend: 1, earPerk: 0.5
  };
  const opts = { animTime: 1, stateKey: 'walk', drawW: 160, localFlip: 1, baseLeanPx: 5 };
  const N = 4000;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) {
    pose.gaitPhase = (i % 100) / 100;
    PR.computeField(pose, opts, field);
    PR.meshVertices(rig, field, 8, 10, verts);
  }
  const avgMs = Number(process.hrtime.bigint() - t0) / 1e6 / N;
  assert.ok(avgMs < 0.25, `mesh eval avg ${avgMs.toFixed(4)}ms`);
});

test('r14 perf budget: mesh caps mirror perf-budget single source', () => {
  const budget = require('../web/engine/perf-budget.js');
  assert.equal(PR.CONFIG.meshCols, budget.MESH_CAPS.cols);
  assert.equal(PR.CONFIG.meshRows, budget.MESH_CAPS.rows);
  assert.equal(PR.CONFIG.meshColsReduced, budget.MESH_CAPS.colsReduced);
  assert.equal(PR.CONFIG.meshRowsReduced, budget.MESH_CAPS.rowsReduced);
  assert.equal(PR.CONFIG.maxDisp, budget.MESH_CAPS.maxDisp);
  assert.equal(budget.withinTickBudget('pseudoRigMesh', 0.01), true);
});

test('r14 wiring: load order, registry, renderer fallback, flagship gait', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/pseudo-rig.js') > index.indexOf('engine/sprite-anchors.js'));
  assert.ok(index.indexOf('engine/pseudo-rig.js') < index.indexOf('engine/sprite-renderer.js'));
  assert.ok(index.indexOf('engine/pseudo-rig.js') < index.indexOf('engine/action-director.js'));
  const app = read('web/app.js');
  assert.ok(app.includes("pseudoRig: 'engine/pseudo-rig.js'"));
  assert.ok(app.includes('window.PetApp.pseudoRig'));
  const renderer = read('web/engine/sprite-renderer.js');
  assert.ok(renderer.includes('pr.drawRigged'), 'single PNG mesh path');
  assert.ok(renderer.includes('drawSlicedSprite'), 'slice fallback retained');
  assert.ok(renderer.includes('gaitFrameStep'), 'multi-frame gait frames');
  const cowboy = read('web/characters/cowboy-panda.js');
  assert.ok(cowboy.includes('pose.gaitPhase'), 'flagship reads gait phase');
  assert.ok(cowboy.includes('gaitLeanPx'), 'flagship forward lean');
  const engine = read('web/engine/pet-engine.js');
  assert.ok(engine.includes('directorTickCtx.speed'), 'host passes ground speed');
  assert.ok(engine.includes('createSpeedTracker'));
  const director = read('web/engine/action-director.js');
  assert.ok(director.includes('stepGait') && director.includes('smoothFace'));
  // No IP characters referenced by the new module.
  const rig = read('web/engine/pseudo-rig.js');
  assert.ok(!/lilith|reborn/i.test(rig));
  assert.ok(!/\beval\s*\(|new Function/.test(rig));
});
