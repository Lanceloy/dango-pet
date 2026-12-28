'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const SP = require('../web/engine/spatial-play.js');
const AD = require('../web/engine/action-director.js');

function env(patch) {
  return Object.assign({
    W: 1920, H: 1080, groundY: 1080, sz: 160, petX: 960, petY: 1080,
    quiet: false, focus: false, dragging: false, lifted: false, nap: false,
    thunderbolt: false, hidden: false, panelOpen: false, menuOpen: false,
    follow: false, foodPresent: false, gestureBusy: false, poseBusy: false,
    reducedMotion: false, lazy: false, summoned: false
  }, patch || {});
}

// Deterministic rng: queue of values, then a constant tail.
function seqRng(values, tail) {
  let i = 0;
  return () => (i < values.length ? values[i++] : (tail === undefined ? 0.5 : tail));
}

function decay(sp, e, seconds) {
  for (let t = 0; t < seconds; t += 0.25) sp.tick(0.25, e);
}

function run(sp, e, seconds, dt) {
  const step = dt || 1 / 30;
  const events = [];
  const phases = [];
  let out = null;
  const n = Math.ceil(seconds / step);
  for (let i = 0; i < n; i++) {
    out = sp.tick(step, e);
    for (const ev of out.events) events.push(ev.type);
    if (out.phase && phases[phases.length - 1] !== out.phase) phases.push(out.phase);
    if (!out.active && i > 2) break;
  }
  return { out, events, phases };
}

test('spatialSuppressed + canStart: every ambient/user gate blocks start', () => {
  const sp = SP.createSpatialPlay({ rng: () => 0 });
  assert.equal(sp.canStart(env(), 'climb'), true);
  for (const patch of [
    { quiet: true }, { focus: true }, { dragging: true }, { lifted: true },
    { nap: true }, { thunderbolt: true }, { hidden: true },
    { panelOpen: true }, { menuOpen: true }, { gestureBusy: true },
    { poseBusy: true }
  ]) {
    assert.equal(SP.spatialSuppressed(env(patch)), true, JSON.stringify(patch));
    assert.equal(sp.canStart(env(patch), 'climb'), false, JSON.stringify(patch));
    assert.equal(sp.start('climb', env(patch)), false, JSON.stringify(patch));
  }
  // Food is a priority claim, not a suppression lock, but still blocks start.
  assert.equal(sp.canStart(env({ foodPresent: true }), 'climb'), false);
  // Follow mode blocks autonomous tricks but a menu summon may interrupt it.
  assert.equal(sp.canStart(env({ follow: true }), 'weed'), false);
  assert.equal(sp.canStart(env({ follow: true, summoned: true }), 'weed'), true);
  // Tiny windows: no wall climb, sitting still fits.
  assert.equal(sp.canStart(env({ W: 380, H: 900, groundY: 900 }), 'climb'), false);
  assert.equal(SP.windowFits(env({ W: 500, H: 380, groundY: 380 }), 'climb'), false);
  assert.equal(sp.canStart(env({ W: 500, H: 500, groundY: 500 }), 'sit'), true);
});

test('rollKind: initial delays, cooldowns and probability bands', () => {
  const sp = SP.createSpatialPlay({ rng: () => 0 });
  // Fresh launch: nothing fires instantly.
  assert.equal(sp.rollKind(env()), '');
  decay(sp, env(), 20); // decay initial climb/sit delays
  assert.equal(sp.rollKind(env()), 'climb'); // rng 0 lands in climb band
  const sp2 = SP.createSpatialPlay({ rng: () => 0.2 });
  decay(sp2, env(), 20);
  assert.equal(sp2.rollKind(env()), 'sit'); // past climb band, inside sit band
  const sp3 = SP.createSpatialPlay({ rng: () => 0.99 });
  decay(sp3, env(), 200);
  assert.equal(sp3.rollKind(env()), ''); // most rolls do nothing
  // Suppressed / follow / food never roll.
  assert.equal(sp.rollKind(env({ quiet: true })), '');
  assert.equal(sp.rollKind(env({ follow: true })), '');
  assert.equal(sp.rollKind(env({ foodPresent: true })), '');
});

test('climb -> perch -> top hang -> slip -> drop (full sequence)', () => {
  // rng: perch ratio .5, perch dur .5, top roll .1 (go), hang dur .5
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5, 0.5, 0.1, 0.5], 0.5) });
  assert.equal(sp.start('climb', env({ petX: 1500 }), { summoned: true }), true);
  const { out, events, phases } = run(sp, env({ petX: 1500 }), 90);
  assert.deepEqual(phases, ['toEdge', 'climbUp', 'perch', 'climbTop', 'hang', 'slip', 'none']);
  for (const t of ['start', 'climb-start', 'perch', 'climb-top', 'hang', 'slip', 'drop', 'end']) {
    assert.ok(events.includes(t), `missing event ${t}: ${events.join(',')}`);
  }
  assert.equal(out.active, false);
  assert.ok(out.y < 220, `drop starts near top, y=${out.y}`);
  // A completed hang rests the climb trick longer than a plain climb.
  assert.equal(sp.cooldowns.climb, SP.CONFIG.climbHangCooldownSec);
  assert.ok(sp.cooldowns.global > 0);
});

test('climb -> perch -> slide down -> spring landing event', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5, 0.5, 0.99], 0.5) });
  sp.start('climb', env({ petX: 300 }), { summoned: true });
  let maxHatRisk = 0;
  let landImpact = 0;
  const events = [];
  for (let i = 0; i < 30 * 60 && sp.isActive(); i++) {
    const out = sp.tick(1 / 30, env({ petX: 300 }));
    maxHatRisk = Math.max(maxHatRisk, out.pose.hatRisk);
    for (const ev of out.events) {
      events.push(ev.type);
      if (ev.type === 'land') landImpact = ev.impactVy;
    }
    assert.ok(Number.isFinite(out.x) && Number.isFinite(out.y));
    assert.ok(out.x >= 30 && out.x <= 1920 - 30);
  }
  assert.ok(events.includes('slide-start') && events.includes('land'));
  assert.ok(!events.includes('hang') && !events.includes('drop'));
  assert.ok(landImpact > 80, `slide builds speed, impact=${landImpact}`);
  assert.equal(sp.cooldowns.climb, SP.CONFIG.climbCooldownSec);
});

test('hang pose: pendulum sway, leg lag and hat-risk ramp', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5, 0.5, 0.1, 1], 0.5) });
  sp.start('climb', env({ petX: 1500 }), { summoned: true });
  let sawSway = false;
  let sawHatRisk = false;
  let hangTicks = 0;
  for (let i = 0; i < 30 * 90 && sp.isActive(); i++) {
    const out = sp.tick(1 / 30, env({ petX: 1500 }));
    if (out.phase === 'hang') {
      hangTicks++;
      if (Math.abs(out.pose.sway) > 0.1) sawSway = true;
      if (out.pose.hatRisk > 0.4) sawHatRisk = true;
      assert.ok(Math.abs(out.pose.sway) <= SP.CONFIG.hangSwayAmpRad + 1e-9);
      assert.equal(out.petState, 'idle'); // gaze stays live while hanging
    }
  }
  assert.ok(hangTicks > 60, `hang lasts seconds, ticks=${hangTicks}`);
  assert.ok(sawSway && sawHatRisk);
});

test('lazy profile: gives up mid-climb and slides home', () => {
  // rng: perch ratio .5, give-up roll .1 (<.55), give-up fraction .5
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5, 0.1, 0.5], 0.5) });
  const e = env({ petX: 300, lazy: true });
  sp.start('climb', e, { summoned: true });
  const { events, phases } = run(sp, e, 60);
  assert.ok(events.includes('giveup'), events.join(','));
  assert.ok(events.includes('land'));
  assert.ok(!phases.includes('perch') && !phases.includes('hang'));
});

test('edge sit: leg swing alternates, faces inward, ends cleanly', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5], 0.5) });
  const e = env({ petX: 1700 });
  sp.start('sit', e, { summoned: true });
  let sawPositive = false;
  let sawNegative = false;
  let sitDir = 0;
  const events = [];
  for (let i = 0; i < 30 * 40 && sp.isActive(); i++) {
    const out = sp.tick(1 / 30, e);
    for (const ev of out.events) events.push(ev.type);
    if (out.phase === 'sit') {
      sitDir = out.dir;
      if (out.pose.legSwing > 0.5) sawPositive = true;
      if (out.pose.legSwing < -0.5) sawNegative = true;
      assert.equal(out.petState, 'idle'); // cursor gaze while sitting
      assert.equal(out.y, 1080 - 12); // ledge height, feet dangle visible
    }
  }
  assert.ok(events.includes('sit') && events.includes('end'));
  assert.ok(sawPositive && sawNegative);
  assert.equal(sitDir, -1); // sat on right edge, faces the room
  assert.equal(sp.cooldowns.sit, SP.CONFIG.sitCooldownSec);
});

test('lazy sit: dozes off, legs stop, sleep event once', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5], 0.5) });
  const e = env({ petX: 300, lazy: true });
  sp.start('sit', e, { summoned: true });
  let sleepEvents = 0;
  let lateLegSwing = null;
  let sitTime = 0;
  for (let i = 0; i < 30 * 40 && sp.isActive(); i++) {
    const out = sp.tick(1 / 30, e);
    for (const ev of out.events) if (ev.type === 'sleep') sleepEvents++;
    if (out.phase === 'sit') {
      sitTime += 1 / 30;
      if (sitTime > SP.CONFIG.lazySleepAfterSec + 2) {
        lateLegSwing = Math.abs(out.pose.legSwing);
        assert.equal(out.pose.lazySleep, true);
      }
    }
  }
  assert.equal(sleepEvents, 1);
  assert.ok(lateLegSwing !== null && lateLegSwing < 0.05);
});

test('reduced motion: gentle sway, slide exit instead of drop', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5, 0.5, 0.05, 0.5], 0.5) });
  const e = env({ petX: 1500, reducedMotion: true });
  sp.start('climb', e, { summoned: true });
  const events = [];
  for (let i = 0; i < 30 * 120 && sp.isActive(); i++) {
    const out = sp.tick(1 / 30, e);
    for (const ev of out.events) events.push(ev.type);
    assert.ok(Math.abs(out.pose.sway) <= SP.CONFIG.hangSwayAmpReducedRad + 1e-9);
  }
  assert.ok(events.includes('hang'), events.join(','));
  assert.ok(!events.includes('drop') && !events.includes('slip'));
  assert.ok(events.includes('land'));
});

test('abort: ambient suppression slides, user grab drops, repeat abort is safe', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5], 0.99) });
  const e = env({ petX: 300 });
  sp.start('climb', e, { summoned: true });
  // Walk + climb partway up.
  for (let i = 0; i < 30 * 20 && sp.getPhase() !== 'climbUp'; i++) sp.tick(1 / 30, e);
  run(sp, e, 3);
  assert.equal(sp.getPhase(), 'climbUp');
  const res = sp.abort('suppress', e);
  assert.equal(res.mode, 'slide');
  assert.equal(sp.getPhase(), 'slideDown');
  // Quiet mode re-checks every frame: must not cancel the slide.
  assert.equal(sp.abort('suppress', e).mode, 'slide');
  const { events } = run(sp, e, 30);
  assert.ok(events.includes('land'));

  const sp2 = SP.createSpatialPlay({ rng: seqRng([0.5], 0.99) });
  sp2.start('climb', e, { summoned: true });
  for (let i = 0; i < 30 * 20 && sp2.getPhase() !== 'climbUp'; i++) sp2.tick(1 / 30, e);
  const grab = sp2.abort('poke', e);
  assert.equal(grab.mode, 'drop');
  assert.equal(sp2.isActive(), false);
});

test('tumbleweed: chase, pounce, catch hug-roll, weed fades', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.1], 0.5) }); // catch roll
  const e = env({ petX: 700 });
  assert.equal(sp.start('weed', e, { summoned: true }), true);
  const events = [];
  const phases = [];
  let sawWeed = false;
  let hugRot = 0;
  for (let i = 0; i < 30 * 40 && sp.isActive(); i++) {
    const out = sp.tick(1 / 30, e);
    for (const ev of out.events) events.push(ev.type);
    if (phases[phases.length - 1] !== out.phase) phases.push(out.phase);
    if (out.weed) sawWeed = true;
    if (out.phase === 'hug') hugRot = Math.max(hugRot, Math.abs(out.pose.rot));
  }
  assert.deepEqual(phases, ['chase', 'pounce', 'hug', 'none']);
  for (const t of ['weed-spawn', 'pounce', 'catch', 'end']) {
    assert.ok(events.includes(t), `missing ${t}: ${events.join(',')}`);
  }
  assert.ok(sawWeed);
  assert.ok(hugRot > 2.5, `hug rolls a full turn, maxRot=${hugRot}`);
  assert.equal(sp.cooldowns.weed, SP.CONFIG.weedSummonCooldownSec);
});

test('tumbleweed: miss brakes, weed exits alone, pet freed', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.99], 0.5) }); // miss roll
  const e = env({ petX: 700 });
  sp.start('weed', e, { summoned: true });
  const events = [];
  let sawPetFree = false;
  for (let i = 0; i < 30 * 60 && sp.isActive(); i++) {
    const out = sp.tick(1 / 30, e);
    for (const ev of out.events) events.push(ev.type);
    if (out.petFree) sawPetFree = true;
  }
  assert.ok(events.includes('miss'), events.join(','));
  assert.ok(sawPetFree);
  assert.equal(sp.isActive(), false);
});

test('tumbleweed: chase timeout lets it escape; abort rolls it out', () => {
  const sp = SP.createSpatialPlay({
    rng: () => 0.5, config: { chaseTimeoutSec: 0.6 }
  });
  const e = env({ petX: 960 });
  sp.start('weed', e, { summoned: true });
  const { events } = run(sp, e, 60);
  assert.ok(events.includes('escape'), events.join(','));

  const sp2 = SP.createSpatialPlay({ rng: () => 0.5 });
  sp2.start('weed', e, { summoned: true });
  run(sp2, e, 2);
  const res = sp2.abort('suppress', e);
  assert.equal(res.mode, 'weed-exit');
  const out = sp2.tick(1 / 30, e);
  assert.equal(out.petFree, true);
  assert.ok(out.weed, 'weed keeps rolling instead of popping out');
});

test('paw prints: bounded pool, stepped fade, expiry, clear', () => {
  const pool = SP.createPawPrints();
  for (let i = 0; i < 40; i++) pool.add(i * 24, 1077, 1, i % 2 ? 1 : -1, 2.9, 16);
  assert.equal(pool.count(), 16); // ring cap, oldest recycled
  assert.equal(pool.list[0].x, 24 * 24);
  const firstAlpha = pool.list[0].alpha;
  pool.step(1.5);
  assert.ok(pool.list[0].alpha < firstAlpha);
  pool.step(2);
  assert.equal(pool.count(), 0); // all expired
  pool.add(0, 0, 1, 1, 2.9, 16);
  pool.clear();
  assert.equal(pool.count(), 0);
});

test('resize mid-climb: clamps to the new wall, no NaN, lands safely', () => {
  const sp = SP.createSpatialPlay({ rng: seqRng([0.5], 0.99) });
  const e = env({ petX: 1700 });
  sp.start('climb', e, { summoned: true });
  for (let i = 0; i < 30 * 30 && sp.getPhase() !== 'climbUp'; i++) sp.tick(1 / 30, e);
  e.W = 900; e.H = 700; e.groundY = 700; // window shrinks under the pet
  for (let i = 0; i < 30 * 5; i++) {
    const out = sp.tick(1 / 30, e);
    assert.ok(Number.isFinite(out.x) && Number.isFinite(out.y));
    assert.ok(out.x <= 900 - 30 && out.y <= 700);
  }
  sp.abort('suppress', e);
  const { events } = run(sp, e, 30);
  assert.ok(events.includes('land'));
});

test('director: spatial P3 slot, pose stream, suppression and priority', () => {
  const d = AD.createActionDirector();
  const start = d.emit('pet.spatial.start', { kind: 'climb', phase: 'climbUp', side: -1 });
  assert.equal(start.accepted, true);
  d.emit('pet.spatial.pose', {
    phase: 'hang', side: -1, beat: 0.5, sway: 0.2, legSwing: -0.5,
    hatRisk: 0.8, lazySleep: false
  });
  d.tick(1 / 60, { petState: 'idle' });
  assert.equal(d.pose.spatialKind, 'climb');
  assert.equal(d.pose.spatialPhase, 'hang');
  assert.equal(d.pose.spatialHatRisk, 0.8);
  assert.equal(d.needsFullFrame(), true);
  // Idle variants never stack on a spatial trick.
  assert.equal(d.canTryIdleVariant(30), false);
  // End clears the stream.
  d.emit('pet.spatial.end');
  d.tick(0.2, { petState: 'idle' });
  assert.equal(d.pose.spatialKind, '');
  // Focus and quiet reject spatial starts (ambient P3 suppression).
  d.emit('sys.focus.on');
  assert.equal(d.emit('pet.spatial.start', { kind: 'sit' }).accepted, false);
  d.emit('sys.focus.off');
  d.emit('sys.quiet.on');
  assert.equal(d.emit('pet.spatial.start', { kind: 'weed' }).accepted, false);
  d.emit('sys.quiet.off');
  // A higher-priority locomotion occupant (dodge P1.5) blocks the trick.
  const ok = d.startAction({
    id: 'fake-dodge', layer: 'locomotion', priority: AD.PRIORITIES.P1_5,
    startDur: 0, loopDur: 5, stopDur: 0, producePose() {}
  });
  assert.equal(ok, true);
  assert.equal(d.emit('pet.spatial.start', { kind: 'climb' }).accepted, false);
});

test('director: sitEdge joined the idle variant pool', () => {
  assert.ok(AD.IDLE_VARIANTS.includes('sitEdge'));
  assert.ok(AD.getIdleVariantWeight('sitEdge', 14) > 0);
  assert.equal(
    AD.pickIdleVariant({ variants: ['sitEdge'], hour: 14, rng: () => 0 }),
    'sitEdge'
  );
  const d = AD.createActionDirector();
  const res = d.tryTriggerIdleVariant({ idleSec: 30, hour: 14, variant: 'sitEdge' });
  assert.equal(res.accepted, true);
  d.tick(1 / 60, { petState: 'idle' });
  assert.equal(d.pose.idleVariant, 'sitEdge');
});

test('wiring: script load order, menu summon, module registry', () => {
  const root = path.join(__dirname, '..');
  const index = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const spatialAt = index.indexOf('engine/spatial-play.js');
  const engineAt = index.indexOf('engine/pet-engine.js');
  assert.ok(spatialAt > 0 && spatialAt < engineAt, 'spatial-play loads before pet-engine');
  // R18: menu labels/dispatch moved to menu-bubble.js (verbatim split).
  const engine = fs.readFileSync(path.join(root, 'web/engine/pet-engine.js'), 'utf8') +
    fs.readFileSync(path.join(root, 'web/engine/menu-bubble.js'), 'utf8');
  // R49: spatial play is autonomous-only now, no menu summon items.
  for (const label of ['爬墙表演', '坐边晃腿', '召唤风滚草']) {
    assert.ok(!engine.includes(label), `menu item ${label} removed`);
  }
  assert.ok(engine.includes('tryAutonomousSpatial'));
  assert.ok(engine.includes('drawPawPrints') && engine.includes('drawTumbleweed'));
  const app = fs.readFileSync(path.join(root, 'web/app.js'), 'utf8');
  assert.ok(app.includes('spatialPlay'), 'bootstrap module check covers spatialPlay');
});
