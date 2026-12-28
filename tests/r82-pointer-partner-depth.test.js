// r82 — pointer-partner depth (R71 prototype residual): drag hang +
// drop ring, idle staging at the station, true per-channel gating,
// quiet one-key stop. Geometry asserted, not eyeballed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const partner = require('../web/engine/pointer-partner.js');
const actionSystem = require('../web/engine/action-system.js');
const inputEvents = require('../web/engine/input-events.js');
const bone = require('../web/engine/bone-cat.js');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const HW = 67; // sprite visual half-width px at home size

test('r82 station edge flip: sprite edge clears cursor, side committed', () => {
  const pp = partner.createPartner();
  // Cursor near right edge, pet left of it: old clamp station sat
  // 52px from cursor (edge over the click area). Now flips left.
  const st = pp.followTarget(1380, 400, 1400, 72, 0, HW);
  assert.ok(st && st.x < 1380 - HW - 20, `station ${st && st.x} clears cursor`);
  assert.equal(pp.stationSide, -1, 'flipped side committed to hysteresis');
  // 2px cursor nudge must not ping-pong across the cursor.
  const st2 = pp.followTarget(1378, st.x, 1400, 72, 0.1, HW);
  assert.ok(!st2 || st2.x < 1378, 'no flip back across cursor');
  // Roomy station unchanged: 118 stand-off on the pet side.
  const pp2 = partner.createPartner();
  const mid = pp2.followTarget(900, 400, 1400, 72, 0, HW);
  assert.equal(mid.x, 900 - 118);
  assert.equal(mid.kind, 'cursor');
});

test('r82 idle shift: outward only, bounded, no room = null', () => {
  const pp = partner.createPartner();
  const sh = pp.onIdleShift(700, 582, 1400, 72, 0, () => 0.5);
  assert.ok(sh && sh.x < 582, 'shifts away from cursor, never inward');
  assert.ok(582 - sh.x >= 36 && 582 - sh.x <= 56, `shift ${582 - sh.x}px`);
  // Cursor station satisfied -> shift station is served.
  const st = pp.followTarget(700, 582, 1400, 72, 1, HW);
  assert.ok(st && st.kind === 'shift' && st.x === sh.x);
  // Cursor moved far: cursor station outranks the shift.
  const st2 = pp.followTarget(1200, 582, 1400, 72, 2, HW);
  assert.ok(st2 && st2.kind === 'cursor');
  // Pet pinned at the outward edge: no room, in-place tell instead.
  const pp2 = partner.createPartner();
  assert.equal(pp2.onIdleShift(300, 80, 1400, 72, 0, () => 0.5), null);
  // clearIdle ends the live shift (channel-off teardown).
  pp.clearIdle();
  assert.equal(pp.shiftTarget, null);
});

test('r82 partner idle stages: companion timings, station performances', () => {
  const stages = actionSystem.PARTNER_IDLE_STAGES;
  assert.deepEqual(stages.map((s) => s.id), ['gaze', 'shift', 'lie', 'sleep']);
  // Same clock as desktop companionship (input-events defaults).
  assert.equal(stages[1].afterMs, inputEvents.IDLE_DEFAULTS.playAfterMs);
  assert.equal(stages[2].afterMs, inputEvents.IDLE_DEFAULTS.lieAfterMs);
  assert.equal(stages[3].afterMs, inputEvents.IDLE_DEFAULTS.sleepAfterMs);
  for (const s of stages) assert.ok(s.panda && s.cat && s.panda !== s.cat, s.id);
});

test('r82 cat internal lie: companion 7s, partner disabled, restore exact', () => {
  const run = (cat, secs) => { for (let i = 0; i < secs * 60; i++) cat.update(1 / 60); };
  const companion = bone.createBoneCat({ rng: () => 0.5 });
  companion.setTarget(0, 0, { kind: 'cursor' });
  companion.setChaseEnabled(true);
  run(companion, 10);
  assert.equal(companion.state, 'idle-lie', 'companion parked lie at 7s');
  const partnerCat = bone.createBoneCat({ rng: () => 0.5 });
  partnerCat.setTarget(0, 0, { kind: 'cursor' });
  partnerCat.setChaseEnabled(true);
  assert.equal(partnerCat.setIdleLieAfter(Infinity), Infinity);
  run(partnerCat, 20);
  assert.notEqual(partnerCat.state, 'idle-lie', 'partner: vocab timeline only');
  assert.equal(partnerCat.setIdleLieAfter(null), 7, 'tuned value restored');
});

test('r82 drag hang: clears drop line, critically damped, edge shrinks', () => {
  const pp = partner.createPartner();
  // Grab pet left of cursor: hangs left, edge clears cursor x.
  assert.equal(pp.beginDrag(700, 640, 1400), -1);
  let off = 0;
  for (let i = 0; i < 120; i++) off = pp.dragOffset(1 / 60, true, 700, 1400, 55, HW, false);
  assert.ok(Math.abs(off + (HW + 22)) < 1, `hang offset ${off}`);
  assert.ok(700 + off + HW < 700 - 20, 'sprite edge clear of drop line');
  // No overshoot across zero while easing in or out.
  const pp2 = partner.createPartner();
  pp2.beginDrag(700, 760, 1400);
  let prev = 0;
  for (let i = 0; i < 180; i++) {
    const o = pp2.dragOffset(1 / 60, i < 60, 700, 1400, 55, HW, false);
    assert.ok(o >= 0 && o <= HW + 22 + 0.001, `overshoot ${o}`);
    if (i >= 60) assert.ok(o <= prev + 0.001, 'monotonic ease-out to 0');
    prev = o;
  }
  assert.equal(pp2.dragOffsetX, 0, 'show off settles exactly 0');
  // Near right edge: offset shrinks inward, never flips side.
  const pp3 = partner.createPartner();
  pp3.beginDrag(1300, 1360, 1400); // pet right of grab, little room
  let off3 = 0;
  for (let i = 0; i < 120; i++) off3 = pp3.dragOffset(1 / 60, true, 1300, 1400, 55, HW, false);
  assert.ok(off3 > 0 && off3 < HW + 22 && 1300 + off3 <= 1400 - 55 + 0.001,
    `edge offset shrinks, no flip: ${off3}`);
  // Centre grab tie-breaks to the roomier side.
  const pp4 = partner.createPartner();
  assert.equal(pp4.beginDrag(300, 302, 1400), 1);
  assert.equal(pp4.beginDrag(1100, 1098, 1400), -1);
  // Reduced motion: near-rigid (settles in a few frames).
  const pp5 = partner.createPartner();
  pp5.beginDrag(700, 640, 1400);
  let off5 = 0;
  for (let i = 0; i < 6; i++) off5 = pp5.dragOffset(1 / 60, true, 700, 1400, 55, HW, true);
  assert.ok(Math.abs(off5 + (HW + 22)) < 6, `reduced offset ${off5}`);
});

test('r82 drop projection: ballistic landing, clamped, honest ring', () => {
  // Released at rest 310px above ground: lands under pet x.
  const rest = partner.dropProjection(600, 400, 0, 0, 710, 1400, 55);
  assert.equal(rest.x, 600);
  assert.ok(Math.abs(rest.t - Math.sqrt(2 * 310 / 1550)) < 0.01);
  // Thrown right: ring leads the pet by vx * airtime.
  const thrown = partner.dropProjection(600, 400, 500, -300, 710, 1400, 55);
  assert.ok(thrown.x > 800 && thrown.x < 1100, `thrown ring ${thrown.x}`);
  // Clamped inside margins; garbage input stays finite.
  assert.ok(partner.dropProjection(1390, 400, 900, 0, 710, 1400, 55).x <= 1346);
  const junk = partner.dropProjection(NaN, NaN, NaN, NaN, 710, 1400, 55);
  assert.ok(Number.isFinite(junk.x) && Number.isFinite(junk.t));
  // Draw: hollow ring + tether, no throw on fake ctx.
  const calls = [];
  const ctx = new Proxy({}, { get: (t, k) => (...a) => calls.push(k),
    set: () => true });
  partner.drawDropRing(ctx, 600, 710, 700, 300, 610, 380, 'pixel-cat');
  assert.ok(calls.includes('ellipse') && calls.includes('setLineDash'));
});

test('r82 channel teardown geometry: clearClick ends marker + chase', () => {
  const pp = partner.createPartner();
  pp.onClick(1200, 200, 400, 0);
  assert.ok(pp.marker && pp.clickTarget);
  pp.clearClick();
  assert.equal(pp.marker, null);
  assert.equal(pp.clickTarget, null);
  const st = pp.followTarget(700, 400, 1400, 72, 0.5, HW);
  assert.ok(!st || st.kind === 'cursor', 'no zombie click chase');
});

test('r82 wiring: unified station, drag gate scope, quiet stop, idle gate', () => {
  const engine = read('web/engine/pet-engine.js');
  for (const s of [
    'function isFollowing()',
    'function partnerDragShow()',
    'partnerHangOffset(dt)',
    'drawDropRing',
    'dropProjection',
    "partnerGate('drag-lift')",
    "partnerGate('drag-drop')",
    'airborneFromDrag = true',
    'onIdleShift',
    'setIdleLieAfter(pointerPartnerEnabled ? Infinity : null)',
    'partnerIdleOff',
    'clearClick()',
    'clearIdle()',
    'inputAutoIdleSleep && pet.state === \'nap\'',
    'if (!pet.isDragging && !pet.isLifted) cancelActivePointer()',
    '!dec.coalesced && pointerPartnerEnabled',
    'followEnabled: isFollowing() && !quietMode'
  ]) assert.ok(engine.includes(s), s);
  // Panda partner must not use the generic follow geometry.
  assert.ok(engine.includes('else if (!pointerPartnerEnabled) {'),
    'generic follow only outside partner mode');
  // Autonomous wander/spatial guarded by the unified predicate.
  assert.ok(!engine.includes('!followCursorEnabled && !focusMode && !quietMode && tryAutonomousSpatial'),
    'spatial guard uses isFollowing');
  // Quiet render gate on the click marker.
  assert.ok(engine.includes('!quietMode && pointerPartnerEnabled && pointerPartner && pointerPartner.marker'));
  // Drag-lift/drop table entries are dispatched, not dead spec.
  const sys = read('web/engine/action-system.js');
  assert.ok(sys.includes('PARTNER_IDLE_STAGES'));
});
