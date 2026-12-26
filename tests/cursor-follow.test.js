'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const CF = require('../web/engine/cursor-follow.js');
const AD = require('../web/engine/action-director.js');

test('screenToWindowPoint: DIP translation, negative monitors, inside flag', () => {
  // Primary 1920x1080 work area
  assert.deepEqual(
    CF.screenToWindowPoint({ x: 960, y: 540 }, { x: 0, y: 0, width: 1919, height: 1039 }),
    { x: 960, y: 540, inside: true });
  // Monitor left of primary (negative virtual coords), 150% scale display:
  // bounds/cursor are DIP, scaleFactor must not be multiplied in.
  assert.deepEqual(
    CF.screenToWindowPoint({ x: -800, y: 300 }, { x: -1707, y: 0, width: 1706, height: 959 }),
    { x: 907, y: 300, inside: true });
  // Cursor on the other display: outside, coordinates preserved for gaze.
  const out = CF.screenToWindowPoint({ x: 2500, y: 300 }, { x: 0, y: 0, width: 1919, height: 1039 });
  assert.equal(out.inside, false);
  assert.equal(out.x, 2500);
  // Invalid inputs
  assert.equal(CF.screenToWindowPoint(null, { x: 0, y: 0, width: 10, height: 10 }), null);
  assert.equal(CF.screenToWindowPoint({ x: NaN, y: 0 }, { x: 0, y: 0, width: 10, height: 10 }), null);
  assert.equal(CF.screenToWindowPoint({ x: 0, y: 0 }, { x: 0, y: 0, width: 0, height: 10 }), null);
});

test('nextPollDelay: adaptive tiers, quiet/hidden bounded', () => {
  assert.equal(CF.nextPollDelay({ visible: true, stillMs: 0 }), 16);
  assert.equal(CF.nextPollDelay({ visible: true, stillMs: 1499 }), 16);
  assert.equal(CF.nextPollDelay({ visible: true, stillMs: 2000, followEnabled: true }), 33);
  assert.equal(CF.nextPollDelay({ visible: true, stillMs: 2000 }), 100);
  assert.equal(CF.nextPollDelay({ visible: true, stillMs: 20000 }), 250);
  assert.equal(CF.nextPollDelay({ visible: true, stillMs: 0, quiet: true }), 250);
  assert.equal(CF.nextPollDelay({ visible: false, stillMs: 0 }), 500);
  assert.equal(CF.nextPollDelay({ visible: true, suspended: true, stillMs: 0 }), 500);
});

test('shouldSendCursor: suppress unchanged, send inside flips', () => {
  assert.equal(CF.shouldSendCursor(null, { x: 1, y: 2, inside: true }), true);
  assert.equal(CF.shouldSendCursor({ x: 1, y: 2, inside: true }, { x: 1, y: 2, inside: true }), false);
  assert.equal(CF.shouldSendCursor({ x: 1, y: 2, inside: true }, { x: 2, y: 2, inside: true }), true);
  assert.equal(CF.shouldSendCursor({ x: 1, y: 2, inside: true }, { x: 1, y: 2, inside: false }), true);
  assert.equal(CF.shouldSendCursor({ x: 1, y: 2, inside: true }, null), false);
});

test('computeFollowTarget: stand-off, deadband, run speed, edge flip, clamp', () => {
  // Pet left of cursor: stands 150px left of cursor
  let r = CF.computeFollowTarget({ petX: 400, cursorX: 1000, windowWidth: 1920 });
  assert.equal(r.targetX, 850);
  assert.equal(r.shouldMove, true);
  assert.equal(r.dir, 1);
  assert.equal(r.speed, CF.CONFIG.followRunSpeed); // gap 450 > run distance
  // Already at stand-off: deadband, no move
  r = CF.computeFollowTarget({ petX: 840, cursorX: 1000, windowWidth: 1920 });
  assert.equal(r.shouldMove, false);
  // Pet right of cursor, short gap: walk speed, dir -1
  r = CF.computeFollowTarget({ petX: 1250, cursorX: 1000, windowWidth: 1920 });
  assert.equal(r.targetX, 1150);
  assert.equal(r.dir, -1);
  assert.equal(r.speed, CF.CONFIG.followWalkSpeed);
  // Cursor near left edge, pet left of it: flips to right side, not under cursor
  r = CF.computeFollowTarget({ petX: 60, cursorX: 90, windowWidth: 1920 });
  assert.ok(Math.abs(r.targetX - 90) >= 80, `target ${r.targetX} too close to cursor`);
  // Clamp inside window
  r = CF.computeFollowTarget({ petX: 100, cursorX: 5000, windowWidth: 1280 });
  assert.ok(r.targetX <= 1280 - 58);
  r = CF.computeFollowTarget({ petX: 1200, cursorX: -500, windowWidth: 1280 });
  assert.ok(r.targetX >= 58);
});

test('followSuppressed: every suppression gate', () => {
  const base = { enabled: true, state: 'idle', cursorKnown: true, cursorInside: true };
  assert.equal(CF.followSuppressed(base), false);
  for (const patch of [
    { enabled: false }, { quiet: true }, { focus: true }, { thunderbolt: true },
    { dragging: true }, { lifted: true }, { pending: true }, { dodging: true },
    { state: 'nap' }, { state: 'eat' }, { hidden: true },
    { cursorKnown: false }, { cursorInside: false }
  ]) {
    assert.equal(CF.followSuppressed({ ...base, ...patch }), true, JSON.stringify(patch));
  }
});

test('sanitize payloads: strict shapes', () => {
  assert.deepEqual(CF.sanitizeCursorPayload({ x: 10.6, y: -3, inside: 1, seq: 7 }),
    { x: 11, y: -3, inside: true, seq: 7 });
  assert.equal(CF.sanitizeCursorPayload(null), null);
  assert.equal(CF.sanitizeCursorPayload([1, 2]), null);
  assert.equal(CF.sanitizeCursorPayload({ x: 'a', y: 1 }), null);
  assert.equal(CF.sanitizeCursorPayload({ x: 99999, y: 1 }), null);
  assert.deepEqual(CF.sanitizePollState({ quiet: 1, followEnabled: 0, pollMs: 0 }),
    { quiet: true, followEnabled: false });
  assert.equal(CF.sanitizePollState('active'), null);
});

test('gaze radius widened to 420 and head tilt is 2px', () => {
  assert.equal(AD.DEFAULT_CONFIG.gazeRadius, 420);
  assert.equal(CF.CONFIG.gazeRadius, 420);
  const d = AD.createActionDirector();
  d.emit('cursor.near', { dx: 300, dy: 0, speed: 0, reducedMotion: false });
  for (let i = 0; i < 30; i++) d.tick(1 / 60, { petState: 'idle' });
  assert.ok(d.pose.gazeX >= 0.5, `gazeX ${d.pose.gazeX}`);
  assert.equal(d.pose.headTilt, 2);
});
