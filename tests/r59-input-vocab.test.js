'use strict';
// R59 input vocabulary completion (roadmap G1 / R55): middle click,
// mouse shake two tiers, typing-stop, idle three-stage timeline,
// burst/overload + anti-spam budget, scene suppression matrix, and
// dual-character (pixel panda director pose / skeletal bone cat)
// coverage of every reaction id. Simulated input streams must not
// twitch, and must never steal drag/menu.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const input = require('../web/engine/input-events.js');
const directorMod = require('../web/engine/action-director.js');
const boneCat = require('../web/engine/bone-cat.js');
const expression = require('../web/engine/expression.js');

function accepted(list) { return list.filter((d) => d && d.accepted); }

// R74 poll contract: production polls every ~250ms while visible and
// never while hidden; a >5s poll gap means suspended/hidden and the
// idle clock freezes. Timeline tests therefore poll densely (250ms
// steps) like production and surface the first decision in the span.
function poller(v, startAt = 0) {
  let t = startAt;
  return (until, ctx = {}) => {
    let first = null;
    while (t < until) {
      t = Math.min(until, t + 250);
      const r = v.poll(t, ctx);
      if (!first && r) first = r;
    }
    return first;
  };
}

test('r59 vocab: middle click has its own reaction everywhere', () => {
  assert.equal(input.reactionFor({ type: 'mouse-down', button: 'middle' }), 'paw-middle');
  const v = input.createVocabEngine({ startAt: 0 });
  const dec = v.decide({ type: 'mouse-down', button: 'middle', at: 1000 }, {});
  assert.equal(dec.reaction, 'paw-middle');
  assert.equal(dec.accepted, true);
  // Director pose: both-paw channel + surprised face.
  const dir = directorMod.createActionDirector();
  assert.equal(dir.emit('input.reaction', { reaction: 'paw-middle', params: dec.params }).accepted, true);
  let pawBoth = 0;
  for (let i = 0; i < 40; i++) { dir.tick(1 / 60, { petState: 'idle' }); pawBoth = Math.max(pawBoth, dir.pose.pawBoth); }
  assert.ok(pawBoth > 0.5, 'panda both-paw channel');
  // Bone cat: dedicated state.
  const cat = boneCat.createBoneCat({ rng: () => 0.5 });
  assert.equal(cat.react('paw-middle', dec.params), true);
  assert.equal(cat.state, 'paw-middle');
});

test('r59 shake: gentle vs hard by speed+reversals, straight sweep never fires', () => {
  function shakeStream(stepPx, dtMs, steps) {
    const v = input.createVocabEngine({ startAt: 0 });
    const out = [];
    let x = 500;
    out.push(v.noteCursor(x, 300, 0, {}));
    for (let i = 1; i <= steps; i++) {
      x = i % 2 ? 500 + stepPx : 500;
      out.push(v.noteCursor(x, 300, i * dtMs, {}));
    }
    return out.filter(Boolean);
  }
  // Gentle: 45px per 50ms = 900px/s, reversals accumulate.
  const gentle = shakeStream(45, 50, 16);
  assert.ok(accepted(gentle).some((d) => d.reaction === 'shake-gentle'));
  assert.ok(!accepted(gentle).some((d) => d.reaction === 'shake-hard'));
  // Hard: 130px per 50ms = 2600px/s escalates past gentle to dizzy.
  const hard = shakeStream(130, 50, 16);
  assert.ok(accepted(hard).some((d) => d.reaction === 'shake-hard'),
    JSON.stringify(hard.map((d) => [d.reaction, d.accepted, d.reason])));
  // Straight fast sweep (dodge territory): no reversals, no shake.
  const v = input.createVocabEngine({ startAt: 0 });
  const sweep = [];
  for (let i = 0; i <= 20; i++) sweep.push(v.noteCursor(i * 140, 300, i * 50, {}));
  assert.equal(accepted(sweep.filter(Boolean)).length, 0);
  // Slow wiggle: below speed floor.
  const slow = shakeStream(20, 120, 16);
  assert.equal(accepted(slow).length, 0);
});

test('r59 typing-stop: look up once after a real session, not after 2 keys', () => {
  const v = input.createVocabEngine({ startAt: 0 });
  for (let i = 0; i < 20; i++) v.decide({ type: 'key', at: 1000 + i * 150 }, {});
  assert.equal(v.poll(1000 + 19 * 150 + 500, {}), null); // still within silence window
  const stop = v.poll(1000 + 19 * 150 + 1500, {});
  assert.equal(stop.reaction, 'typing-stop');
  assert.equal(stop.accepted, true);
  assert.equal(v.poll(1000 + 19 * 150 + 4000, {}), null); // once per session
  const v2 = input.createVocabEngine({ startAt: 0 });
  v2.decide({ type: 'key', at: 1000 }, {});
  v2.decide({ type: 'key', at: 1200 }, {});
  assert.equal(v2.poll(5000, {}), null); // too short to be a session
});

test('r59 idle timeline: play -> lie -> sleep, any input wakes with stretch', () => {
  // Stage spacing exceeds the 30s per-stage budget cooldown, like
  // production (45/150/300s); compressed 10/20/30s spacing would
  // make later stages coalesce against earlier ones (R74 dense poll).
  const v = input.createVocabEngine({
    startAt: 0, idle: { playAfterMs: 10000, lieAfterMs: 45000, sleepAfterMs: 80000 }
  });
  const poll = poller(v);
  assert.equal(poll(5000), null);
  const play = poll(11000);
  assert.equal(play.reaction, 'idle-play');
  assert.equal(play.accepted, true);
  assert.equal(poll(12000), null); // stage fires once
  const lie = poll(46000);
  assert.equal(lie.reaction, 'idle-lie');
  assert.equal(lie.accepted, true);
  // Input during lie: wake-stretch instead of the click reaction.
  const wake = v.decide({ type: 'mouse-down', button: 'left', at: 47000 }, {});
  assert.equal(wake.reaction, 'wake-stretch');
  assert.equal(wake.fromIdleStage, 'lie');
  assert.equal(v.idleStage, 'active');
  // Full run to sleep, then a key wakes.
  assert.equal(poll(58000).reaction, 'idle-play');
  assert.equal(poll(93000).reaction, 'idle-lie');
  assert.equal(poll(128000).reaction, 'idle-sleep');
  const wake2 = v.decide({ type: 'key', at: 129000 }, {});
  assert.equal(wake2.reaction, 'wake-stretch');
  assert.equal(wake2.fromIdleStage, 'sleep');
  // Cursor movement also wakes / resets the timeline.
  assert.equal(poll(140000).reaction, 'idle-play');
  assert.equal(poll(175000).reaction, 'idle-lie');
  const wake3 = v.noteCursor(10, 10, 176000, {});
  assert.equal(wake3.reaction, 'wake-stretch');
  assert.equal(poll(179000), null);
});

test('r59 idle timeline: suppressed stage is not consumed (menu/quiet)', () => {
  const v = input.createVocabEngine({
    startAt: 0, idle: { playAfterMs: 10000, lieAfterMs: 20000, sleepAfterMs: 30000 }
  });
  const poll = poller(v);
  const held = poll(15000, { menuOpen: true });
  assert.equal(held.suppressed, true);
  assert.equal(held.reason, 'menuOpen');
  assert.equal(v.idleStage, 'active');
  const after = poll(16000);
  assert.equal(after.reaction, 'idle-play');
  assert.equal(after.accepted, true);
});

test('r59 overload: click burst, wheel spam, sustained frantic; then hold + cooldown', () => {
  // Click burst: 8 clicks in 2s.
  const v = input.createVocabEngine({ startAt: 0 });
  const clicks = [];
  for (let i = 0; i < 10; i++) clicks.push(v.decide({ type: 'mouse-down', button: 'left', at: 1000 + i * 150 }, {}));
  assert.ok(accepted(clicks).some((d) => d.reaction === 'overload'));
  // Wheel spam: 9 notches in 2s (hook throttles to 80ms, so 100ms steps).
  const v2 = input.createVocabEngine({ startAt: 0 });
  const wheels = [];
  for (let i = 0; i < 12; i++) wheels.push(v2.decide({ type: 'wheel', delta: 1, at: 1000 + i * 100 }, {}));
  assert.ok(accepted(wheels).some((d) => d.reaction === 'overload'));
  // Sustained frantic typing (>=5 keys/s for >=4s).
  const v3 = input.createVocabEngine({ startAt: 0 });
  const keys = [];
  for (let i = 0; i < 60; i++) keys.push(v3.decide({ type: 'key', at: 1000 + i * 130 }, {}));
  assert.ok(accepted(keys).some((d) => d.reaction === 'overload'),
    JSON.stringify(accepted(keys).map((d) => d.reaction)));
  // Overload does not wedge the vocabulary: typing reactions resume.
  const after = [];
  for (let i = 0; i < 30; i++) after.push(v3.decide({ type: 'key', at: 1000 + 60 * 130 + i * 200 }, {}));
  assert.ok(accepted(after).some((d) => d.reaction.indexOf('type-') === 0));
});

test('r59 simulation: 60s continuous typing does not twitch', () => {
  const v = input.createVocabEngine({ startAt: 0 });
  const dir = directorMod.createActionDirector();
  const decisions = [];
  let reactionSwitches = 0;
  let lastReaction = '';
  let maxIntensity = 0;
  // 60s at ~7.7 keys/s with director ticking at 60fps in lockstep.
  let nextKey = 0;
  for (let frame = 0; frame < 60 * 60; frame++) {
    const at = frame * (1000 / 60);
    while (nextKey <= at) {
      const dec = v.decide({ type: 'key', at: nextKey }, {});
      decisions.push(dec);
      if (dec && !dec.suppressed) {
        dir.emit('input.reaction', { reaction: dec.reaction, params: dec.params });
      }
      nextKey += 130;
    }
    dir.tick(1 / 60, { petState: 'idle' });
    if (dir.pose.reaction && dir.pose.reaction !== lastReaction) {
      reactionSwitches++;
      lastReaction = dir.pose.reaction;
    }
    maxIntensity = Math.max(maxIntensity, dir.pose.inputIntensity);
    assert.ok(dir.pose.inputPawSpeedHz >= 1.5 && dir.pose.inputPawSpeedHz <= 10);
    assert.ok(dir.pose.inputCompress >= 0 && dir.pose.inputCompress <= 1);
  }
  const acc = accepted(decisions);
  // Anti-spam: accepted actions are cooldown/budget bounded, far below
  // the raw key count (~462), and the pose does not thrash reactions.
  assert.ok(acc.length < decisions.length * 0.75, `accepted ${acc.length}/${decisions.length}`);
  assert.ok(acc.length <= 60 * 6, `accepted ${acc.length} in 60s`);
  assert.ok(reactionSwitches <= 40, `reaction switches ${reactionSwitches}`);
  assert.ok(maxIntensity > 0.7, 'continuous intensity tracks rhythm');
  // Params decay after input stops (no stuck compression).
  for (let i = 0; i < 180; i++) dir.tick(1 / 60, { petState: 'idle' });
  assert.ok(dir.pose.inputIntensity < 0.05);
  assert.ok(dir.pose.inputCompress < 0.05);
});

test('r59 simulation: click burst + wheel spam + shake stay budgeted', () => {
  const v = input.createVocabEngine({ startAt: 0 });
  const all = [];
  // 10s of mixed abuse on ONE chronological timeline: clicks every
  // 90ms, wheel every 80ms, cursor shake samples every 50ms.
  const events = [];
  for (let at = 0; at < 10000; at += 90) {
    events.push({ at, run: () => v.decide({ type: 'mouse-down', button: at % 270 ? 'left' : 'middle', at }, {}) });
  }
  for (let at = 40; at < 10000; at += 80) {
    events.push({ at, run: () => v.decide({ type: 'wheel', delta: at % 160 ? 1 : -1, at }, {}) });
  }
  for (let i = 0; i < 200; i++) {
    const at = i * 50;
    const x = i % 2 ? 140 : 0;
    events.push({ at, run: () => v.noteCursor(x, 0, at, {}) });
  }
  events.sort((a, b) => a.at - b.at);
  for (const e of events) all.push(e.run());
  const acc = accepted(all.filter(Boolean));
  // Global budget: <=10 accepted per rolling 2s => <=~60 in 10s even
  // though streams overlap in simulated time.
  assert.ok(acc.length <= 70, `accepted ${acc.length}`);
  assert.ok(acc.some((d) => d.reaction === 'overload'));
  assert.ok(acc.some((d) => d.reaction === 'shake-hard' || d.reaction === 'shake-gentle'));
});

test('r59 suppression matrix: scenes x categories (vocab + director defense)', () => {
  // Quiet/dragging/menu/fullscreen: everything suppressed.
  for (const scene of ['quiet', 'dragging', 'menuOpen', 'fullscreen']) {
    for (const reaction of input.REACTIONS) {
      const ctx = {}; ctx[scene] = true;
      assert.equal(input.suppressionReason(reaction, ctx), scene, `${scene}/${reaction}`);
    }
  }
  // Focus: work-coupled stays, theatrical goes.
  for (const r of ['type-tap', 'type-fast', 'type-frantic', 'typing-stop', 'paw-left', 'paw-middle']) {
    assert.equal(input.suppressionReason(r, { focus: true }), null, `focus allows ${r}`);
  }
  for (const r of ['shake-hard', 'wheel-down', 'volume-meow', 'overload', 'idle-play', 'wake-stretch']) {
    assert.equal(input.suppressionReason(r, { focus: true }), 'focus', `focus suppresses ${r}`);
  }
  // Manual nap: nothing wakes, not even shake/overload.
  const v = input.createVocabEngine({ startAt: 0 });
  const napClick = v.decide({ type: 'mouse-down', button: 'left', at: 1000 }, { napping: true });
  assert.equal(napClick.suppressed, true);
  assert.equal(napClick.reason, 'napping');
  // Director defense in depth: menu/fullscreen payload, drag P0, nap.
  const dir = directorMod.createActionDirector();
  assert.equal(dir.emit('input.reaction', { reaction: 'type-tap', menuOpen: true }).suppressed, true);
  assert.equal(dir.emit('input.reaction', { reaction: 'shake-hard', fullscreen: true }).suppressed, true);
  dir.emit('pet.drag.start');
  assert.equal(dir.emit('input.reaction', { reaction: 'paw-left' }).accepted, false);
  dir.emit('pet.drag.end');
  dir.emit('sys.focus.on');
  assert.equal(dir.emit('input.reaction', { reaction: 'shake-hard' }).accepted, false);
  assert.equal(dir.emit('input.reaction', { reaction: 'type-fast' }).accepted, true);
  dir.emit('sys.focus.off');
  dir.emit('pet.nap.start');
  for (let i = 0; i < 60; i++) dir.tick(1 / 60, { petState: 'nap' });
  assert.equal(dir.emit('input.reaction', { reaction: 'overload' }).accepted, false);
  assert.equal(dir.emit('input.reaction', { reaction: 'wake-stretch' }).accepted, false);
  assert.equal(dir.emit('input.reaction', { reaction: 'wake-stretch', fromIdleStage: 'sleep' }).accepted, true);
});

test('r59 dual character: every vocab reaction implemented in panda + bone cat', () => {
  for (const reaction of input.REACTIONS) {
    // Pixel panda: director accepts and poses it (idle-sleep is played
    // as the nap pose by pet-engine; director def still exists).
    const dir = directorMod.createActionDirector();
    const payload = { reaction, params: { intensity: 0.6, pawSpeedHz: 6, compress: 0.5, earPress: 0.4 } };
    if (reaction === 'wake-stretch') payload.fromIdleStage = 'lie';
    const res = dir.emit('input.reaction', payload);
    assert.equal(res.accepted, true, `director ${reaction}: ${JSON.stringify(res)}`);
    let sawReaction = false;
    for (let i = 0; i < 90; i++) {
      dir.tick(1 / 60, { petState: 'idle' });
      if (dir.pose.reaction === reaction) sawReaction = true;
    }
    assert.ok(sawReaction, `director pose ${reaction}`);
    // Expression face exists for the panda renderer.
    assert.ok(expression.REACTION_EMOTION[reaction], `expression ${reaction}`);
    // Skeletal orange cat: react() accepts (wake-stretch from sleep).
    const cat = boneCat.createBoneCat({ rng: () => 0.5 });
    if (reaction === 'wake-stretch') { cat.react('idle-sleep'); }
    assert.equal(cat.react(reaction, payload.params), true, `bone ${reaction}`);
    for (let i = 0; i < 30; i++) cat.update(1 / 60);
    const pose = cat.pose();
    assert.ok(Number.isFinite(pose.squash) && Number.isFinite(pose.eyeOpen));
  }
  // Audit: every reaction def has anticipation + follow-through.
  const rows = directorMod.auditActionTiming().filter((r) => r.group === 'reaction');
  for (const reaction of input.REACTIONS) {
    const mine = rows.filter((r) => r.name === reaction);
    assert.ok(mine.length >= 4, `audit layers ${reaction}`);
    assert.ok(mine.every((r) => r.anticipation && r.followThrough), `audit timing ${reaction}`);
  }
});

test('r59 wiring: pet-engine dispatch, cursor shake, poll, matrix doc', () => {
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /createVocabEngine\(\)/);
  assert.match(engine, /function dispatchInputDecision/);
  assert.match(engine, /inputVocab\.noteCursor\(x, y, Date\.now\(\), inputSceneCtx\(\)\)/);
  assert.match(engine, /inputVocab\.poll\(Date\.now\(\), inputSceneCtx\(\)\)/);
  assert.match(engine, /inputAutoIdleSleep = true/);
  assert.match(engine, /menuOpen: Boolean\(ctxMenu/);
  // Parallel R60/R61 work preserved in the same handler.
  assert.match(engine, /handleVolumeKeyInput\(\['up', 'down', 'mute'\]/);
  assert.match(engine, /noteFirstInputReaction\(\); \/\/ R61/);
  // Privacy: vocab engine keeps no key identity surface.
  const vocab = read('web/engine/input-events.js');
  assert.ok(!/keycode|raw\.key\b/.test(vocab.replace(/No keycode[^\n]*/, '')));
});

test('r68: suppressed wake does not consume idle-sleep stage', () => {
  const v = input.createVocabEngine({
    startAt: 0, idle: { playAfterMs: 10000, lieAfterMs: 20000, sleepAfterMs: 30000 }
  });
  const poll = poller(v);
  poll(11000); poll(21000);
  assert.equal(poll(31000).reaction, 'idle-sleep');
  assert.equal(v.idleStage, 'sleep');
  // Typing behind an open menu: wake suppressed, stage kept.
  const held = v.decide({ type: 'key', at: 32000 }, { menuOpen: true });
  assert.equal(held.reaction, 'wake-stretch');
  assert.equal(held.suppressed, true);
  assert.equal(v.idleStage, 'sleep');
  // Menu closed, next key really wakes.
  const wake = v.decide({ type: 'key', at: 33000 }, {});
  assert.equal(wake.reaction, 'wake-stretch');
  assert.equal(wake.accepted, true);
  assert.equal(v.idleStage, 'active');
});

test('r68: panelOpen suppresses like menuOpen', () => {
  const v = input.createVocabEngine({ startAt: 0 });
  const dec = v.decide({ type: 'key', at: 1000 }, { panelOpen: true });
  assert.equal(dec.suppressed, true);
  assert.equal(dec.reason, 'panelOpen');
});
