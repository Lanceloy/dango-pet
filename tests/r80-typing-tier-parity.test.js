'use strict';
// R80 type-fast/frantic 双角色档位差对齐 (R77 残留): the panda
// typing tiers total 0.52/0.58/0.64s but the cat collapsed all
// three into one 0.44s tap — fast/frantic ran 32%/45% short of
// the <=20% same-class spec, the tier read only through
// continuous params, the visible arm peak landed at ~196ms
// (panda paw peak 50-60ms, retrigger lane 140ms), and reduced
// motion did not damp the cat tap at all.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const vs = require('../web/engine/visual-system.js');
const bone = require('../web/engine/bone-cat.js');
const directorMod = require('../web/engine/action-director.js');
const input = require('../web/engine/input-events.js');

const PARAMS = { intensity: 1, pawSpeedHz: 9, compress: 0.85, earPress: 1 };
const freshCat = (opts) => {
  const cat = bone.createBoneCat(Object.assign({ rng: () => 0.5 }, opts));
  cat.setPosition(300, 430);
  return cat;
};
// Drive one reaction at 240Hz; report state end + arm peak.
function measure(cat, fire) {
  fire();
  let peak = { t: 0, v: -9 }, end = null;
  for (let i = 0; i < 480; i++) {
    cat.update(1 / 240);
    const v = cat.pose().rotations.armL;
    if (v > peak.v) peak = { t: (i + 1) / 240, v };
    if (end === null && cat.state === 'idle') end = (i + 1) / 240;
  }
  return { peak, end };
}

test('r80 spec lock: typing tier totals within 20% per tier, tables agree', () => {
  const director = read('web/engine/action-director.js');
  const pandaTotal = (id) => {
    const m = director.match(new RegExp(
      `'?${id}'?: makeReactionDefs\\('${id}', ([0-9.]+), ([0-9.]+), ([0-9.]+)`));
    assert.ok(m, `director def ${id}`);
    return { total: Number(m[1]) + Number(m[2]) + Number(m[3]), start: Number(m[1]) };
  };
  const tiers = [
    ['type-tap', 'tapSec', 'tapPeakSec'],
    ['type-fast', 'fastSec', 'fastPeakSec'],
    ['type-frantic', 'franticSec', 'franticPeakSec']
  ];
  for (const [id, secKey, peakKey] of tiers) {
    const panda = pandaTotal(id);
    // Director defs, visual-system spec and bone-cat table agree.
    assert.ok(Math.abs(panda.total - vs.RHYTHM.typing.panda[secKey]) < 1e-9, id);
    assert.ok(Math.abs(panda.start - vs.RHYTHM.typing.panda[peakKey]) < 1e-9, id);
    assert.equal(bone.TAP_TIERS[id].dur, vs.RHYTHM.typing.cat[secKey], id);
    assert.equal(bone.TAP_TIERS[id].peak, vs.RHYTHM.typing.cat[peakKey], id);
    const ratio = Math.max(panda.total, bone.TAP_TIERS[id].dur) /
      Math.min(panda.total, bone.TAP_TIERS[id].dur);
    assert.ok(ratio <= 1.2, `${id}: panda ${panda.total} vs cat ${bone.TAP_TIERS[id].dur} x${ratio.toFixed(2)}`);
  }
  // Click paw parity kept; default (pounce/yarn/meow) stays base rate.
  assert.equal(bone.TAP_CLICK.dur, 0.44);
  assert.equal(bone.TAP_DEFAULT.dur, bone.ONE_SHOT['tap-left']);
  assert.equal(bone.TAP_DEFAULT.rate, 18, 'locomotion callers not retimed');
  // Tier order: longer total, earlier peak, bigger swing, faster chase.
  const t = bone.TAP_TIERS;
  assert.ok(t['type-tap'].dur < t['type-fast'].dur &&
    t['type-fast'].dur < t['type-frantic'].dur);
  assert.ok(t['type-tap'].peak > t['type-fast'].peak &&
    t['type-fast'].peak > t['type-frantic'].peak);
  assert.ok(t['type-tap'].amp < t['type-fast'].amp &&
    t['type-fast'].amp < t['type-frantic'].amp);
  assert.ok(t['type-tap'].rate < t['type-fast'].rate &&
    t['type-fast'].rate < t['type-frantic'].rate);
});

test('r80 tap envelope: easeOutQuad attack, pow release, exact rest', () => {
  const e = bone.tapEnvelopeAt;
  assert.equal(e(0, 0.54, 0.07), 0);
  assert.equal(e(0.54, 0.54, 0.07), 0);
  assert.equal(e(0.9, 0.54, 0.07), 0);
  assert.ok(Math.abs(e(0.07, 0.54, 0.07) - 1) < 1e-9, 'peak at peakSec');
  assert.ok(Math.abs(e(0.035, 0.54, 0.07) - 0.75) < 1e-9, 'easeOutQuad midpoint');
  // Release: monotonic, no flat shoulder (u at 140ms retrigger
  // point is well off the peak so the next strike reads).
  let prev = 1;
  for (let ms = 71; ms < 540; ms += 10) {
    const v = e(ms / 1000, 0.54, 0.07);
    assert.ok(v < prev, `release monotonic at ${ms}ms`);
    prev = v;
  }
  assert.ok(e(0.14, 0.54, 0.07) < 0.82, 'shoulder removed');
  // Invalid inputs never NaN.
  for (const args of [[NaN, 0.5, 0.07], [0.1, 0, 0.07], [0.1, 0.5, NaN], [0.1, 0.5, 9]]) {
    assert.ok(Number.isFinite(e(...args)), JSON.stringify(args));
  }
});

test('r80 measured cat: tier totals, arm peak inside 140ms lane, ordered', () => {
  const got = {};
  for (const id of ['type-tap', 'type-fast', 'type-frantic']) {
    const cat = freshCat();
    got[id] = measure(cat, () => cat.react(id, PARAMS));
    const spec = bone.TAP_TIERS[id];
    assert.ok(Math.abs(got[id].end - spec.dur) <= 1 / 240 + 1e-9,
      `${id} state end ${got[id].end} vs dur ${spec.dur}`);
    assert.ok(got[id].peak.t < 0.14,
      `${id} arm peak ${got[id].peak.t}s inside retrigger lane`);
    assert.ok(got[id].peak.t > 0.09, `${id} arm peak not snapped`);
  }
  // Peak order matches panda (frantic earliest), amplitude ordered.
  assert.ok(got['type-frantic'].peak.t < got['type-fast'].peak.t);
  assert.ok(got['type-fast'].peak.t <= got['type-tap'].peak.t);
  assert.ok(got['type-tap'].peak.v < got['type-fast'].peak.v);
  assert.ok(got['type-fast'].peak.v < got['type-frantic'].peak.v);
  // Default tap (pounce/yarn/meow) keeps the 0.44s total.
  const cat = freshCat();
  const dflt = measure(cat, () => cat.tap('left'));
  assert.ok(Math.abs(dflt.end - 0.44) <= 1 / 240 + 1e-9);
  // Click paw via react uses the click spec, same total.
  const cat2 = freshCat();
  const click = measure(cat2, () => cat2.react('paw-left', PARAMS));
  assert.ok(Math.abs(click.end - 0.44) <= 1 / 240 + 1e-9);
  assert.ok(click.peak.t < 0.14, 'click arm peak inside lane');
});

test('r80 reduced motion: amplitude damped x0.35, duration unchanged', () => {
  const catF = freshCat();
  const frantic = measure(catF, () => catF.react('type-frantic', PARAMS));
  const catR = freshCat({ reducedMotion: true });
  const reduced = measure(catR, () => catR.react('type-frantic', PARAMS));
  assert.ok(Math.abs(reduced.end - frantic.end) <= 1 / 240,
    'total unchanged under reduced (panda law)');
  const excursion = (m) => m.peak.v - (-0.10);
  const ratio = excursion(reduced) / excursion(frantic);
  assert.ok(ratio > 0.25 && ratio < 0.5,
    `reduced excursion ratio ${ratio.toFixed(2)} (target ~0.35)`);
  // Toggling reduced ON mid-tap eases down, never snaps.
  const cat = freshCat();
  cat.react('type-frantic', PARAMS);
  let prev = cat.pose().rotations.armL, maxStep = 0;
  for (let i = 0; i < 240; i++) {
    if (i === 36) cat.setReducedMotion(true);
    cat.update(1 / 240);
    const v = cat.pose().rotations.armL;
    maxStep = Math.max(maxStep, Math.abs(v - prev));
    prev = v;
  }
  assert.ok(maxStep < 0.12, `mid-tap toggle max frame step ${maxStep.toFixed(3)}`);
});

test('r80 sustained typing: budget lane intact, no shared-channel dip', () => {
  // Vocab budget: typing lane still 140ms, coalesced params flow.
  const v = input.createVocabEngine({ startAt: 0 });
  const acceptedAt = [];
  for (let i = 0; i < 40; i++) {
    const at = 1000 + i * 100; // 10 keys/s = frantic
    const dec = v.decide({ type: 'key', at }, {});
    if (dec && dec.accepted && dec.reaction.startsWith('type-')) acceptedAt.push(at);
  }
  assert.ok(acceptedAt.length >= 5, 'frantic typing accepted');
  for (let i = 1; i < acceptedAt.length; i++) {
    assert.ok(acceptedAt[i] - acceptedAt[i - 1] >= 140,
      'typing lane spacing >=140ms');
  }
  // Suppression matrix untouched for typing tiers.
  for (const scene of ['quiet', 'dragging', 'napping', 'menuOpen', 'panelOpen', 'fullscreen']) {
    const ctx = {}; ctx[scene] = true;
    assert.equal(input.suppressionReason('type-frantic', ctx), scene);
  }
  assert.equal(input.suppressionReason('type-frantic', { focus: true }), null);
  // Cat sustained retrigger: alternating paws, torso bob latched
  // (bodyY does not dip toward rest on each 140ms reset).
  const cat = freshCat();
  const sides = [];
  let mn = 9, mx = -9;
  for (let i = 0; i < 720; i++) {
    if (i % 34 === 0) {
      cat.react('type-frantic', PARAMS);
      sides.push(cat.state);
    }
    cat.update(1 / 240);
    if (i > 480) {
      mn = Math.min(mn, cat.params.bodyY);
      mx = Math.max(mx, cat.params.bodyY);
    }
  }
  assert.ok(sides.every((s, i) => i === 0 || s !== sides[i - 1]),
    'paws alternate under sustained typing');
  assert.ok(mn > 2.0, `bodyY latched, min ${mn.toFixed(2)} (no dip)`);
  assert.ok(mx - mn < 1.0, `bodyY steady, range ${(mx - mn).toFixed(2)}`);
});

test('r80 tier switch, sleep entry, walk yield keep invariants', () => {
  // Downgrade retrigger applies the shorter tier cleanly.
  const cat = freshCat();
  cat.react('type-frantic', PARAMS);
  for (let i = 0; i < 48; i++) cat.update(1 / 240);
  cat.react('type-tap', PARAMS);
  let end = null;
  for (let i = 0; i < 480; i++) {
    cat.update(1 / 240);
    if (end === null && cat.state === 'idle') end = (i + 1) / 240;
  }
  assert.ok(Math.abs(end - 0.44) <= 1 / 240 + 1e-9, `downgrade end ${end}`);
  // Sleep-curl refuses typing taps; entry mid-tap does not leak
  // the frantic spec into the next default tap.
  const cat2 = freshCat();
  cat2.react('type-frantic', PARAMS);
  for (let i = 0; i < 24; i++) cat2.update(1 / 240);
  cat2.sleep();
  assert.equal(cat2.react('type-frantic', PARAMS), false);
  for (let i = 0; i < 240; i++) cat2.update(1 / 240);
  cat2.wake();
  const after = measure(cat2, () => cat2.tap('left'));
  assert.ok(Math.abs(after.end - 0.44) <= 1 / 240 + 1e-9,
    'no frantic spec leak after sleep');
  // Walk yield: fast-moving cat resumes walk after the strike,
  // not during the attack.
  const cat3 = bone.createBoneCat({ rng: () => 0.5 });
  cat3.setPosition(100, 430);
  cat3.setTarget(1400, 430, { kind: 'cursor' });
  for (let i = 0; i < 120; i++) cat3.update(1 / 60);
  assert.ok(Math.abs(cat3.motion.vx) > 120, 'cat at speed');
  cat3.react('type-frantic', PARAMS);
  let walkAt = null;
  for (let i = 0; i < 240; i++) {
    cat3.update(1 / 240);
    if (walkAt === null && cat3.state === 'walk') walkAt = (i + 1) / 240;
  }
  assert.ok(walkAt !== null && walkAt > 0.18 && walkAt < 0.3,
    `walk yield at ${walkAt}s (after strike, before release end)`);
  // Paw clearance at frantic + max compress: paw stays well
  // below head top (no head/ear clipping).
  const cat4 = freshCat();
  cat4.react('type-frantic', PARAMS);
  let pawTop = 9, headTop = 0;
  for (let i = 0; i < 240; i++) {
    cat4.update(1 / 240);
    const a = cat4.pose().anchors;
    if (a) { pawTop = Math.min(pawTop, a.pawL.y); headTop = a.headTop.y; }
  }
  assert.ok(pawTop > headTop + 30,
    `paw top ${pawTop.toFixed(1)} vs head top ${headTop.toFixed(1)}`);
});

test('r80 panda peak timing unchanged (reference side of the pair)', () => {
  for (const [id, peakSec] of [['type-tap', 0.06], ['type-fast', 0.06],
    ['type-frantic', 0.05]]) {
    const dir = directorMod.createActionDirector();
    const res = dir.emit('input.reaction', { reaction: id, params: PARAMS });
    assert.equal(res.accepted, true, id);
    let peak = { t: 0, v: -9 };
    for (let i = 0; i < 240; i++) {
      const pose = dir.tick(1 / 240, { petState: 'idle' });
      if (pose.pawTap > peak.v) peak = { t: (i + 1) / 240, v: pose.pawTap };
    }
    assert.ok(Math.abs(peak.t - peakSec) <= 1 / 60,
      `${id} panda paw peak ${peak.t}s vs ${peakSec}s`);
  }
});
