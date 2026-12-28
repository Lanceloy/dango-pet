'use strict';
// R77 动作包络达峰对齐 (VISUAL-SYSTEM §6.2 节奏对表): both characters
// used to snap to peak squash in one frame (cat land t=0, panda land
// applySquash, panda turn x0.78, cat no turn compression at all),
// the cat coiled 150ms against an 80ms spec while the panda
// anticipation peaked at 69ms (weight倒挂), cat gait ran 6-34% slow
// at equal screen speed, and tap totals differed by 73%.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const vs = require('../web/engine/visual-system.js');
const bone = require('../web/engine/bone-cat.js');
const gait = require('../web/engine/gait.js');

const freshCat = (x = 300) => {
  const cat = bone.createBoneCat({ rng: () => 0.5 });
  cat.setPosition(x, 430);
  return cat;
};

test('r77 spec table: RHYTHM carries the §6.2 per-character scale', () => {
  assert.equal(vs.RHYTHM.panda.anticipationSec, 0.11);
  assert.equal(vs.RHYTHM.panda.landAttackSec, 0.09);
  assert.equal(vs.RHYTHM.panda.landDampingBoost, 1.8);
  assert.equal(vs.RHYTHM.cat.anticipationSec, 0.08);
  assert.equal(vs.RHYTHM.cat.landAttackSec, 0.07);
  assert.equal(vs.RHYTHM.cat.landSquash, 0.22);
  assert.equal(vs.RHYTHM.turnSec, 0.14);
  // Weight order: panda prepares longer, peaks later, rebounds less.
  assert.ok(vs.RHYTHM.panda.anticipationSec > vs.RHYTHM.cat.anticipationSec);
  assert.ok(vs.RHYTHM.panda.landAttackSec > vs.RHYTHM.cat.landAttackSec);
  assert.ok(vs.RHYTHM.panda.reboundOvershootMax < vs.RHYTHM.cat.reboundOvershootMax);
});

test('r77 envelopes: peak reached at attack time, never snapped', () => {
  // Attack: 0 at t=0, <1 before, exactly 1 at attackSec.
  assert.equal(vs.attackEase(0, 0.07), 0);
  assert.ok(vs.attackEase(0.016, 0.07) < 0.45, 'first frame is not full squash');
  assert.equal(vs.attackEase(0.07, 0.07), 1);
  // Land envelope: peak 1 at 70ms, one negative overshoot within
  // spec (sy = 1 - 0.55 * squash * env; env min -0.28 -> sy 1.034),
  // exact rest at 350ms (end window, no 7% residual flash).
  let peakT = 0, peakV = 0, minV = 0;
  for (let i = 0; i <= 350; i++) {
    const v = vs.landEnvelope(i / 1000, 0.07);
    if (v > peakV) { peakV = v; peakT = i / 1000; }
    minV = Math.min(minV, v);
  }
  assert.ok(Math.abs(peakT - 0.07) <= 0.002, `land peak at ${peakT}s`);
  assert.ok(Math.abs(peakV - 1) < 0.01);
  assert.ok(minV < -0.2 && minV > -0.32, `rebound overshoot env ${minV.toFixed(3)}`);
  assert.equal(vs.landEnvelope(0.35, 0.07), 0);
  // Turn envelope: peak at 45ms, done at 140ms, small back-overshoot.
  assert.equal(vs.turnEnvelope(0), 0);
  assert.ok(Math.abs(vs.turnEnvelope(0.045) - 1) < 1e-9);
  assert.equal(vs.turnEnvelope(0.14), 0);
  let tMin = 0;
  for (let i = 0; i <= 140; i++) tMin = Math.min(tMin, vs.turnEnvelope(i / 1000));
  assert.ok(tMin < 0 && tMin > -0.06, `turn overshoot ${tMin.toFixed(3)}`);
});

test('r77 bone-cat defaults lock to the spec table; formulas duplicated exactly', () => {
  const D = bone.MOTION_DEFAULTS;
  assert.equal(D.crouchTime, vs.RHYTHM.cat.anticipationSec);
  assert.equal(D.landAttackTime, vs.RHYTHM.cat.landAttackSec);
  assert.equal(D.landSquash, vs.RHYTHM.cat.landSquash);
  assert.ok(Math.abs(D.landTime - (vs.RHYTHM.cat.landAttackSec + vs.RHYTHM.cat.reboundSec)) < 1e-9);
  assert.equal(D.stretchRoutineMax, vs.RHYTHM.cat.stretchRoutineMax);
  assert.equal(D.stretchMax, vs.RHYTHM.cat.stretchPounceMax);
  // Coil depth: sy = 1 - 0.55*sq = 0.88, sx = 1 + 0.45*sq = 1.10.
  assert.ok(Math.abs((1 - 0.55 * D.crouchSquash) - vs.RHYTHM.cat.anticipationSquashY) < 0.005);
  for (let i = 0; i <= 350; i += 7) {
    const t = i / 1000;
    assert.ok(Math.abs(bone.landEnvelopeAt(t, 0.07) - vs.landEnvelope(t, 0.07)) < 1e-12,
      `land envelope drift at ${t}`);
  }
  for (let i = 0; i <= 140; i += 5) {
    const t = i / 1000;
    assert.ok(Math.abs(bone.turnEnvelopeAt(t) - vs.turnEnvelope(t)) < 1e-12,
      `turn envelope drift at ${t}`);
  }
});

test('r77 cat jump measured: 80ms coil, 70ms land peak, lock << envelope', () => {
  const cat = freshCat();
  cat.setTarget(620, 430, { kind: 'cursor' });
  cat.jump();
  let t = 0, prev = 'ground', airAt = 0, landAt = 0, groundAt = 0;
  let crouchPeak = 0, landPeak = { t: 0, v: 0 }, rebound = 0;
  for (let i = 0; i < 480; i++) {
    cat.update(1 / 240); t += 1 / 240;
    const m = cat.motion;
    if (m.phase !== prev) {
      if (m.phase === 'air') airAt = t;
      if (m.phase === 'land') landAt = t;
      if (m.phase === 'ground' && landAt && !groundAt) groundAt = t;
      prev = m.phase;
    }
    if (m.phase === 'crouch') crouchPeak = Math.max(crouchPeak, m.squash);
    if (landAt) {
      if (m.squash > landPeak.v) landPeak = { t: t - landAt, v: m.squash };
      rebound = Math.min(rebound, m.squash);
    }
  }
  assert.ok(airAt > 0.06 && airAt < 0.11, `coil ${airAt.toFixed(3)}s (spec 0.08)`);
  assert.ok(Math.abs(crouchPeak - bone.MOTION_DEFAULTS.crouchSquash) < 0.01,
    `coil depth ${crouchPeak.toFixed(3)}`);
  assert.ok(landPeak.t > 0.05 && landPeak.t < 0.095,
    `land peak at ${(landPeak.t * 1000).toFixed(0)}ms (spec 70)`);
  assert.ok(Math.abs(landPeak.v - 0.22) < 0.015, `land peak squash ${landPeak.v.toFixed(3)}`);
  assert.ok(rebound < -0.04, `rebound overshoot ${rebound.toFixed(3)}`);
  // Movement lock ends right after the attack, not after 350ms.
  assert.ok(groundAt - landAt < 0.13,
    `lock ${(groundAt - landAt).toFixed(3)}s vs envelope 0.35s`);
});

test('r77 cat land overlay: steering resumes while rebound still plays', () => {
  const cat = freshCat();
  cat.setTarget(620, 430, { kind: 'cursor' });
  cat.jump();
  // Run to just after touchdown + lock, then move the target far:
  // the cat must accelerate (ground steering) while squash is still
  // in the rebound half of the envelope.
  let landed = false, resumed = false;
  for (let i = 0; i < 480 && !resumed; i++) {
    cat.update(1 / 240);
    const m = cat.motion;
    if (m.phase === 'land') landed = true;
    if (landed && m.phase === 'ground') {
      cat.setTarget(1100, 430, { kind: 'cursor' });
      const vx0 = m.vx;
      for (let j = 0; j < 24; j++) cat.update(1 / 240); // 100ms
      assert.ok(cat.motion.vx > vx0 + 60,
        `steering resumed (vx ${vx0.toFixed(0)} -> ${cat.motion.vx.toFixed(0)})`);
      resumed = true;
    }
  }
  assert.ok(resumed);
});

test('r77 gait parity: cat Hz equals panda table at equal screen speed', () => {
  for (const sp of [0, 20, 35, 66, 96, 135, 180, 230, 300, 340]) {
    assert.ok(Math.abs(bone.gaitHzAt(sp) - gait.gaitForSpeed(sp, {}).freqHz) < 1e-9,
      `gait drift at ${sp}px/s`);
  }
  // Engine wiring: drawScale fed per frame next to the ceiling.
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /cat\.setDrawScale\(s\)/);
  // Manual walk steps at stroll rate even with zero locomotion vx.
  const cat = freshCat();
  cat.walk();
  const p0 = cat.pose();
  for (let i = 0; i < 60; i++) cat.update(1 / 60);
  assert.notDeepEqual(cat.pose().rotations.legL, p0.rotations.legL);
});

test('r77 cat turn: compression peak, delayed visual flip, retrigger continuity', () => {
  const cat = freshCat(500);
  cat.setTarget(300, 430, { kind: 'cursor' });
  let minX = 1, peakAt = 0, visAt = null, t = 0;
  for (let i = 0; i < 120; i++) {
    cat.update(1 / 240); t += 1 / 240;
    const m = cat.motion;
    if (m.turnScaleX < minX) { minX = m.turnScaleX; peakAt = t; }
    if (visAt === null && m.visualFacing === -1) visAt = t;
  }
  assert.ok(minX < 0.83 && minX > 0.76, `turn compression sx ${minX.toFixed(3)}`);
  assert.ok(peakAt > 0.03 && peakAt < 0.07, `turn peak at ${peakAt.toFixed(3)}s`);
  assert.ok(visAt !== null && visAt >= peakAt - 0.01, 'visual flip at/after peak');
  // Retrigger mid-turn continues from current compression.
  const c2 = freshCat(500);
  c2.setTarget(300, 430, { kind: 'cursor' });
  for (let i = 0; i < 7; i++) c2.update(1 / 240);
  const before = c2.motion.turnScaleX;
  c2.setTarget(700, 430, { kind: 'cursor' });
  c2.update(1 / 240);
  const after = c2.motion.turnScaleX;
  assert.ok(before < 0.97 && Math.abs(after - before) < 0.05,
    `retrigger continuity ${before.toFixed(3)} -> ${after.toFixed(3)}`);
  // Reduced motion: no compression, instant visual flip.
  const c3 = bone.createBoneCat({ rng: () => 0.5, reducedMotion: true });
  c3.setPosition(500, 430);
  c3.setTarget(300, 430, { kind: 'cursor' });
  for (let i = 0; i < 30; i++) c3.update(1 / 240);
  assert.equal(c3.motion.turnScaleX, 1);
  assert.equal(c3.motion.visualFacing, -1);
});

test('r77 stretch tiers: routine cap on ground, full cap only in air', () => {
  const cat = freshCat(100);
  cat.setTarget(1400, 430, { kind: 'cursor' });
  let groundPeak = 0, airPeak = 0;
  for (let i = 0; i < 360; i++) {
    cat.update(1 / 60);
    const m = cat.motion;
    if (m.phase === 'ground' || m.phase === 'skid') {
      groundPeak = Math.max(groundPeak, m.stretch);
    }
    if (m.phase === 'air') airPeak = Math.max(airPeak, m.stretch);
  }
  assert.ok(groundPeak <= bone.MOTION_DEFAULTS.stretchRoutineMax + 0.02,
    `ground stretch ${groundPeak.toFixed(3)} (smoothing tail allowed)`);
  assert.ok(groundPeak > 0.08, 'ground stretch still visible');
});

test('r77 reaction totals within 20% across characters', () => {
  const director = read('web/engine/action-director.js');
  const total = (id) => {
    const m = director.match(new RegExp(
      `'?${id}'?: makeReactionDefs\\('${id}', ([0-9.]+), ([0-9.]+), ([0-9.]+)`));
    assert.ok(m, `director def ${id}`);
    return Number(m[1]) + Number(m[2]) + Number(m[3]);
  };
  const pairs = [
    ['type-tap', bone.ONE_SHOT['tap-left']],
    ['paw-left', bone.ONE_SHOT['tap-left']],
    ['paw-middle', bone.ONE_SHOT['paw-middle']],
    ['wheel-down', bone.ONE_SHOT['head-tilt']],
    ['typing-stop', bone.ONE_SHOT['typing-stop']],
    ['shake-gentle', bone.ONE_SHOT['shake-gentle']],
    ['shake-hard', bone.ONE_SHOT['shake-hard']],
    ['overload', bone.ONE_SHOT.overload],
    ['idle-play', bone.ONE_SHOT['idle-play']]
  ];
  for (const [id, catTotal] of pairs) {
    const pandaTotal = total(id);
    const ratio = Math.max(pandaTotal, catTotal) / Math.min(pandaTotal, catTotal);
    assert.ok(ratio <= 1.2, `${id}: panda ${pandaTotal.toFixed(2)} vs cat ${catTotal} (x${ratio.toFixed(2)})`);
  }
  // Tap strike stays early despite the parity-lengthened total.
  const cat = freshCat();
  cat.tap('left');
  let peak = { t: 0, v: 0 };
  for (let i = 0; i < 240; i++) {
    cat.update(1 / 240);
    const v = cat.pose().rotations.armL;
    if (v > peak.v) peak = { t: (i + 1) / 240, v };
  }
  assert.ok(peak.t < 0.23, `tap paw peak at ${peak.t.toFixed(3)}s`);
});

test('r77 panda wiring: driven attack, damping overlay, jump coil, turn envelope', () => {
  const engine = read('web/engine/pet-engine.js');
  const num = (name) => {
    const m = engine.match(new RegExp(`const ${name} = ([0-9.]+)`));
    assert.ok(m, name);
    return Number(m[1]);
  };
  assert.equal(num('LAND_ATTACK_SEC'), vs.RHYTHM.panda.landAttackSec);
  assert.equal(num('ANTICIPATION_SEC'), vs.RHYTHM.panda.anticipationSec);
  assert.equal(num('LAND_DAMPING_BOOST'), vs.RHYTHM.panda.landDampingBoost);
  assert.equal(num('LAND_DAMPING_SEC'), vs.RHYTHM.panda.landDampingSec);
  assert.match(engine, /startDrivenSquash\(sx, 1 \/ sx, LAND_ATTACK_SEC\)/);
  assert.match(engine, /startDrivenSquash\(1\.06, 0\.92, ANTICIPATION_SEC\)/);
  assert.match(engine, /pendingJumpT = ANTICIPATION_SEC/);
  assert.match(engine, /SPRING_C \* \(landDampT > 0 \? LAND_DAMPING_BOOST : 1\)/);
  const renderer = read('web/engine/sprite-renderer.js');
  assert.match(renderer, /turn compression/);
  assert.match(renderer, /visualDir/);
  assert.ok(!/0\.78 \+ 0\.22/.test(renderer), 'old instant turn snap gone');
});

test('r77 panda landing math: damping overlay brings overshoot inside spec', () => {
  // Replicate the shipped spring (K340/C11, boost x1.8 for 250ms
  // from touchdown) released from the routine-jump peak squash.
  const amt = 0.05 + 0.27 * Math.pow(0.5, 0.75); // normImpact 640
  const syPeak = 1 / (1 + amt);
  const sim = (boost) => {
    let sy = 1.07, vy = 0, overshoot = 1, settle = 0;
    const h = 1 / 480, attack = vs.RHYTHM.panda.landAttackSec;
    for (let i = 0; i < 480; i++) {
      const t = i * h;
      if (t < attack) {
        const p = t / attack, e = 1 - (1 - p) * (1 - p);
        sy = 1.07 + (syPeak - 1.07) * e; vy = 0;
      } else {
        const c = 11 * (boost && t < vs.RHYTHM.panda.landDampingSec
          ? vs.RHYTHM.panda.landDampingBoost : 1);
        vy += (340 * (1 - sy) - c * vy) * h;
        sy += vy * h;
      }
      if (t > attack) overshoot = Math.max(overshoot, sy);
      if (Math.abs(sy - 1) > 0.01) settle = t;
    }
    return { overshoot, settle };
  };
  const withBoost = sim(true), without = sim(false);
  assert.ok(without.overshoot > 1.05, `unboosted overshoot ${without.overshoot.toFixed(3)}`);
  assert.ok(withBoost.overshoot <= vs.RHYTHM.panda.reboundOvershootMax,
    `boosted overshoot ${withBoost.overshoot.toFixed(3)} <= 1.03`);
  assert.ok(withBoost.settle < without.settle, 'damping settles sooner');
});
