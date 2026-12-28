'use strict';
// R74 hidden/suspend idle freeze: poll() runs every ~250ms while the
// window is visible and never while hidden, so a >5s poll gap means
// tray-hide / lock / OS sleep / background tab. That span must not
// count as idle (dt-based idle consumers already freeze); previously
// the wall-clock timeline jumped straight to idle-sleep on return,
// skipping play/lie, even if the user had been typing elsewhere.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const input = require('../web/engine/input-events.js');

const IDLE = { playAfterMs: 10000, lieAfterMs: 20000, sleepAfterMs: 30000 };
const HOUR = 3600000;

// Dense 250ms polling like production; returns first decision in span.
function poller(v, startAt = 0) {
  let t = startAt;
  const poll = (until, ctx = {}) => {
    let first = null;
    while (t < until) {
      t = Math.min(until, t + 250);
      const r = v.poll(t, ctx);
      if (!first && r) first = r;
    }
    return first;
  };
  poll.now = () => t;
  poll.jump = (until, ctx = {}) => { t = until; return v.poll(t, ctx); };
  return poll;
}

test('r74: one hidden hour does not count as idle (no jump to sleep)', () => {
  const v = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll = poller(v);
  assert.equal(poll(5000), null); // 5s idle, visible
  // Hidden for an hour: no polls, no input recorded.
  assert.equal(poll.jump(5000 + HOUR), null); // return: grace, not sleep
  assert.equal(v.idleStage, 'active');
  assert.equal(poll(5000 + HOUR + 1000), null); // still in resume grace
  // Idle resumes from the preserved 5s: play at +5s more, never sleep.
  const play = poll(5000 + HOUR + 6000);
  assert.equal(play.reaction, 'idle-play');
  assert.equal(v.idleStage, 'play');
});

test('r74: stage reached before hide resumes to the next stage', () => {
  const v = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll = poller(v);
  assert.equal(poll(11000).reaction, 'idle-play');
  assert.equal(poll.jump(11000 + HOUR), null);
  assert.equal(v.idleStage, 'play'); // preserved, not advanced
  const next = poll(11000 + HOUR + 10000);
  assert.equal(next.reaction, 'idle-lie'); // lie next, sleep not skipped to
});

test('r74: auto-sleep before hide stays asleep, input still wake-stretches', () => {
  const v = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll = poller(v);
  poll(11000); poll(21000);
  assert.equal(poll(31000).reaction, 'idle-sleep');
  assert.equal(poll.jump(31000 + HOUR), null); // no re-fire on return
  assert.equal(v.idleStage, 'sleep');
  const wake = v.decide({ type: 'key', at: 31000 + HOUR + 500 }, {});
  assert.equal(wake.reaction, 'wake-stretch');
  assert.equal(wake.fromIdleStage, 'sleep');
  assert.equal(wake.accepted, true);
});

test('r74: typing-stop expires across suspend and past freshness ceiling', () => {
  // Long hide: session ends, window hides, return an hour later.
  const v = input.createVocabEngine({ startAt: 0 });
  for (let i = 0; i < 20; i++) v.decide({ type: 'key', at: 1000 + i * 150 }, {});
  const poll = poller(v, 3850);
  assert.equal(poll(4000), null);
  assert.equal(poll.jump(4000 + HOUR), null); // no stale look-up
  assert.equal(poll(4000 + HOUR + 3000), null);
  // Short hide under the suspend threshold: silence 4s > ceiling 3s.
  const v2 = input.createVocabEngine({ startAt: 0 });
  for (let i = 0; i < 20; i++) v2.decide({ type: 'key', at: 1000 + i * 150 }, {});
  assert.equal(v2.poll(3900, {}), null);
  assert.equal(v2.poll(3850 + 4000, {}), null); // expired, not fired late
  assert.equal(v2.poll(3850 + 4500, {}), null);
  // Fresh silence inside the ceiling still fires.
  const v3 = input.createVocabEngine({ startAt: 0 });
  for (let i = 0; i < 20; i++) v3.decide({ type: 'key', at: 1000 + i * 150 }, {});
  assert.equal(v3.poll(3900, {}), null);
  const stop = v3.poll(3850 + 2900, {});
  assert.equal(stop.reaction, 'typing-stop');
  assert.equal(stop.accepted, true);
});

test('r74: due-but-suppressed stage waits out the resume grace', () => {
  const v = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll = poller(v);
  const held = poll(15000, { menuOpen: true });
  assert.equal(held.suppressed, true);
  assert.equal(v.idleStage, 'active');
  // Hide with play due; on return it must not fire instantly.
  assert.equal(poll.jump(15000 + HOUR), null);
  assert.equal(poll(15000 + HOUR + 1000), null); // grace
  const play = poll(15000 + HOUR + 2000);
  assert.equal(play.reaction, 'idle-play');
  assert.equal(play.accepted, true);
});

test('r74: sub-threshold gap still counts as idle; first poll after launch-to-tray', () => {
  const v = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll = poller(v);
  assert.equal(poll(5000), null);
  assert.equal(poll.jump(9000), null); // 4s gap counts: idle now 9s
  assert.equal(poll(11000).reaction, 'idle-play');
  // Created, immediately hidden for an hour, first poll on show.
  const v2 = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll2 = poller(v2);
  assert.equal(poll2.jump(HOUR), null);
  assert.equal(v2.idleStage, 'active');
  assert.equal(poll2(HOUR + 11000).reaction, 'idle-play');
});

test('r74: backward clock skew rebases instead of wedging idle/reactions', () => {
  const v = input.createVocabEngine({ startAt: 0 }); // default 45s play
  v.decide({ type: 'key', at: 1000 }, {});
  const poll = poller(v, 1000);
  assert.equal(poll(20000), null); // 19s idle
  const skewed = 20000 - HOUR;
  assert.equal(poll.jump(skewed), null); // clock jumps back 1h
  // Idle elapsed preserved (19s): play after 26s more in the new clock.
  const play = poll(skewed + 27000);
  assert.equal(play.reaction, 'idle-play');
  // Budget/rhythm future stamps must not block reactions after skew.
  const v2 = input.createVocabEngine({ startAt: 0 });
  assert.equal(v2.decide({ type: 'key', at: 10000 }, {}).accepted, true);
  assert.equal(v2.poll(11000, {}), null);
  assert.equal(v2.poll(11000 - HOUR, {}), null);
  const after = v2.decide({ type: 'key', at: 11000 - HOUR + 100 }, {});
  assert.equal(after.accepted, true);
  assert.equal(after.reaction, 'type-tap');
  // Shake detector reseeds after skew instead of sticking on dt<0.
  const shake = input.createShakeDetector();
  shake.note(500, 300, 10000);
  assert.equal(shake.note(545, 300, 10000 - HOUR), null);
  let fired = null;
  let x = 545;
  for (let i = 1; i <= 16 && !fired; i++) {
    x = i % 2 ? 500 : 545;
    fired = shake.note(x, 300, 10000 - HOUR + i * 50);
  }
  assert.equal(fired, 'shake-gentle');
});

test('r74: overload hold and budget expire across hide (not frozen)', () => {
  const v = input.createVocabEngine({ startAt: 0 });
  let overload = null;
  for (let i = 0; i < 10; i++) {
    const d = v.decide({ type: 'mouse-down', button: 'left', at: 1000 + i * 150 }, {});
    if (d && d.reaction === 'overload' && d.accepted) overload = d;
  }
  assert.ok(overload, 'burst produced overload');
  const poll = poller(v, 2350);
  assert.equal(poll(3000), null);
  assert.equal(poll.jump(3000 + HOUR), null);
  const click = v.decide({ type: 'mouse-down', button: 'left', at: 3000 + HOUR + 100 }, {});
  assert.equal(click.reaction, 'paw-left');
  assert.equal(click.accepted, true); // not overload-hold, not coalesced
});

test('r74: boundaries — input-first return, exact gap, input during grace', () => {
  // Input arrives before the first poll after return: plain reaction,
  // timeline reset, no idle stage owed.
  const v = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll = poller(v);
  assert.equal(poll(11000).reaction, 'idle-play');
  const key = v.decide({ type: 'key', at: 11000 + HOUR }, {});
  assert.equal(key.reaction, 'type-tap');
  assert.equal(key.accepted, true);
  assert.equal(v.idleStage, 'active');
  assert.equal(poll.jump(11000 + HOUR + 250), null);
  // Gap of exactly the threshold counts; 1ms over freezes.
  const v2 = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll2 = poller(v2);
  assert.equal(poll2(5000), null);
  assert.equal(poll2.jump(10000).reaction, 'idle-play'); // 5000 gap: idle 10s
  const v3 = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll3 = poller(v3);
  assert.equal(poll3(5000), null);
  assert.equal(poll3.jump(10001), null); // 5001 gap: frozen at 5s + grace
  assert.equal(v3.idleStage, 'active');
  // Input during resume grace cancels the due stage entirely.
  const v4 = input.createVocabEngine({ startAt: 0, idle: IDLE });
  const poll4 = poller(v4);
  poll4(15000, { menuOpen: true }); // play due, suppressed
  assert.equal(poll4.jump(15000 + HOUR), null); // grace starts
  const tap = v4.decide({ type: 'key', at: 15000 + HOUR + 300 }, {});
  assert.equal(tap.accepted, true);
  assert.equal(poll4(15000 + HOUR + 5000), null); // no stage owed anymore
  assert.equal(v4.idleStage, 'active');
});

test('r74: wiring contract — poll and input both gated on visibility', () => {
  assert.equal(input.SUSPEND_GAP_MS, 5000);
  assert.equal(input.RESUME_GRACE_MS, 1200);
  const engine = read('web/engine/pet-engine.js');
  // Poll only while visible (gap = hidden), global input discarded
  // while hidden (no hidden activity recording — privacy by design).
  assert.match(engine, /if \(inputVocab && started && !document\.hidden\) \{\s*\n\s*inputPollAccumSec/);
  assert.match(engine, /function handleGlobalInput\(raw\) \{\s*\n\s*if \(!started \|\| !globalInputEnabled \|\| document\.hidden/);
});
