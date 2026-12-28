// r71 — Lance 2026-12-28: 「猫感觉太假，四只脚其两只脚永远不着地，
// 睡觉时扭成一团乱麻」+ pointer-partner direction (Cat Cursor 2.0
// structure, own IP). Geometry is asserted, not eyeballed: pose().feet
// carries the four foot bottoms in design units (0 = ground line).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bone = require('../web/engine/bone-cat.js');
const actionSystem = require('../web/engine/action-system.js');
const partner = require('../web/engine/pointer-partner.js');
const defaultPrefs = require('../web/engine/default-prefs.js');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
function run(cat, secs) {
  const n = Math.round(secs * 60);
  for (let i = 0; i < n; i++) cat.update(1 / 60);
  return cat;
}
const foot = (pose, id) => pose.feet.find((f) => f.id === id);

test('r71 idle: all four feet planted on the ground line', () => {
  const cat = run(bone.createBoneCat({ rng: () => 0.5 }), 3);
  for (const f of cat.pose().feet) {
    assert.ok(Math.abs(f.bottom) <= 1.2, `${f.id} bottom ${f.bottom.toFixed(2)}`);
  }
  // Front paws used to rest on the belly, 32 units above ground.
  assert.ok(foot(cat.pose(), 'frontL').bottom > -2);
  assert.ok(foot(cat.pose(), 'frontR').bottom > -2);
});

test('r71 walk: diagonal gait, stance planted, nothing penetrates', () => {
  const cat = bone.createBoneCat({ rng: () => 0.5 });
  cat.walk();
  let maxPen = -Infinity; let plantedFrames = 0; let frames = 0;
  let diagDiff = 0;
  for (let i = 0; i < 60 * 6; i++) {
    cat.update(1 / 60);
    if (i < 120) continue;
    frames++;
    const p = cat.pose();
    diagDiff = Math.max(diagDiff,
      Math.abs(p.armLiftL - p.legLiftR), Math.abs(p.armLiftR - p.legLiftL));
    const support = p.feet.filter((f) => f.lift < 0.35);
    for (const f of p.feet) maxPen = Math.max(maxPen, f.bottom);
    if (support.some((f) => Math.abs(f.bottom) <= 0.6)) plantedFrames++;
  }
  assert.ok(maxPen <= 0.6, `max penetration ${maxPen.toFixed(2)}`);
  assert.equal(plantedFrames, frames, 'a diagonal pair is planted every frame');
  assert.ok(diagDiff < 0.02, `diagonal lift sync diff ${diagDiff}`);
});

test('r71 chase/pounce/roll: landing and roll-end are four feet', () => {
  const cat = bone.createBoneCat({ rng: () => 0.5, x: 0, y: 0, floorY: 0 });
  cat.setTarget(700, 0, { kind: 'cursor' });
  let landPose = null;
  for (let i = 0; i < 60 * 8 && !landPose; i++) {
    cat.update(1 / 60);
    if (cat.motion.phase === 'land') landPose = cat.pose();
  }
  assert.ok(landPose, 'pounce landed');
  for (const f of landPose.feet) {
    assert.ok(f.bottom <= 0.6 && f.bottom > -7, `land ${f.id} ${f.bottom.toFixed(1)}`);
  }
  const rc = bone.createBoneCat({ rng: () => 0.5, x: 0, y: 0, floorY: 0 });
  rc.roll(1); run(rc, 2);
  assert.equal(rc.motion.phase, 'ground');
  for (const f of rc.pose().feet) assert.ok(Math.abs(f.bottom) <= 1.2, `roll-end ${f.id}`);
});

test('r71 sleep: one-sided crescent, joints clamped, no frog splay', () => {
  const cat = run(bone.createBoneCat({ rng: () => 0.5 }), 2);
  cat.sleep(); run(cat, 5);
  const p = cat.pose();
  assert.ok(p.curl > 0.95 && p.eyeOpen < 0.05);
  // Both hind legs fold the same way (old pose: legL +0.95 / legR -0.95).
  assert.ok(p.rotations.legL > 0.3 && p.rotations.legR > 0.2,
    `hind fold same side ${p.rotations.legL}/${p.rotations.legR}`);
  assert.ok(Math.abs(p.rotations.shinL) < 1.1 && Math.abs(p.rotations.shinR) < 1.1);
  for (const [id, lim] of Object.entries(bone.JOINT_LIMITS)) {
    assert.ok(p.rotations[id] >= lim[0] - 1e-9 && p.rotations[id] <= lim[1] + 1e-9, id);
  }
  // Body settles near the floor; no foot spears through it.
  for (const f of p.feet) assert.ok(f.bottom < 6, `sleep ${f.id} bottom ${f.bottom.toFixed(1)}`);
});

test('r71 sleep/wake transitions: one morph rate, no joint snap', () => {
  const cat = run(bone.createBoneCat({ rng: () => 0.5 }), 2);
  const maxStep = (secs) => {
    let prev = { ...cat.pose().rotations }; let m = 0;
    for (let i = 0; i < secs * 60; i++) {
      cat.update(1 / 60);
      const r = cat.pose().rotations;
      for (const k in r) m = Math.max(m, Math.abs(r[k] - prev[k]));
      prev = { ...r };
    }
    return m;
  };
  cat.sleep();
  assert.ok(maxStep(3) < 0.12, 'falling asleep is one coherent curl');
  cat.wake();
  assert.ok(maxStep(3) < 0.12, 'waking unfolds without a snap');
  for (const f of cat.pose().feet) assert.ok(Math.abs(f.bottom) <= 1.2);
});

test('r71 action-system: channels, timing table, gate semantics', () => {
  assert.deepEqual(actionSystem.CHANNELS.map((c) => c.id),
    ['click', 'wheel', 'drag', 'idle']);
  for (const [id, a] of Object.entries(actionSystem.ACTIONS)) {
    assert.ok(a.panda && a.cat && a.panda !== a.cat || id.startsWith('type'),
      `${id} has per-character performance`);
    assert.ok(Number.isFinite(a.cooldownMs));
  }
  const off = { partner: true, channels: { click: false, wheel: true, drag: true, idle: true } };
  assert.equal(actionSystem.gate('paw-left', off, {}).allowed, false);
  assert.equal(actionSystem.gate('wheel-up', off, {}).allowed, true);
  // Outside partner mode the switches never mute companion reactions.
  assert.equal(actionSystem.gate('paw-left',
    { partner: false, channels: { click: false } }, {}).allowed, true);
  // Suppression scenes always win; dragging spares the drag show.
  assert.equal(actionSystem.gate('paw-left', off, { quiet: true }).allowed, false);
  assert.equal(actionSystem.gate('drag-drop',
    { partner: true, channels: { drag: true } }, { dragging: true }).allowed, true);
  assert.equal(actionSystem.gate('nope', off, {}).allowed, false);
});

test('r71 pointer-partner: marker never covers click, station geometry', () => {
  const pp = partner.createPartner();
  const near = pp.onClick(300, 200, 240, 0);
  assert.equal(near.action, 'pat');
  const m = pp.marker;
  assert.ok(Math.hypot(m.pawX - m.x, m.pawY - m.y) >= 18, 'paw print offset');
  const far = pp.onClick(900, 200, 240, 1);
  assert.equal(far.action, 'chase');
  // Click station outranks cursor and stands off the click point.
  const st = pp.followTarget(300, 240, 1400, 58, 1.5);
  assert.ok(st && st.kind === 'click' && Math.abs(st.x - 900) > 60);
  // Dead zone: cursor parked beside the pet = no movement order.
  const pp2 = partner.createPartner();
  assert.equal(pp2.followTarget(358, 240, 1400, 58, 0), null);
  const move = pp2.followTarget(900, 240, 1400, 58, 0);
  assert.ok(move && move.x < 900 && move.x > 240, 'stations beside, not under');
  // Marker ages out.
  for (let i = 0; i < 90; i++) pp2.onClick(100, 100, 90, i) && pp2.update(1 / 60);
  const pp3 = partner.createPartner();
  pp3.onClick(100, 100, 90, 0);
  for (let i = 0; i < 90; i++) pp3.update(1 / 60);
  assert.equal(pp3.marker, null);
});

test('r71 prefs: partner opt-in default off, channels default on, old saves win', () => {
  const fresh = defaultPrefs.resolvePrefs((k, d) => d);
  assert.equal(fresh.pointerPartnerEnabled, false);
  for (const k of ['partnerClickEnabled', 'partnerWheelEnabled',
    'partnerDragEnabled', 'partnerIdleEnabled']) assert.equal(fresh[k], true, k);
  const stored = defaultPrefs.resolvePrefs((k, d) =>
    k === 'pointerPartnerEnabled' ? true : k === 'partnerClickEnabled' ? false : d);
  assert.equal(stored.pointerPartnerEnabled, true);
  assert.equal(stored.partnerClickEnabled, false);
});

test('r71 wiring: engine gate/marker/API, settings one screen, scripts loaded', () => {
  const engine = read('web/engine/pet-engine.js');
  for (const s of ['partnerGate(dec.reaction)', 'pointerPartner.onClick',
    'drawMarker', 'getPointerPartnerEnabled', 'setPartnerChannel',
    'pointerPartner.update(dt)']) assert.ok(engine.includes(s), s);
  const wardrobe = read('web/tools/wardrobe.js');
  for (const s of ['btn-pref-partner', 'data-partner-channel="click"',
    'data-partner-channel="wheel"', 'data-partner-channel="drag"',
    'data-partner-channel="idle"']) assert.ok(wardrobe.includes(s), s);
  const index = read('web/index.html');
  assert.ok(index.includes('engine/action-system.js'));
  assert.ok(index.includes('engine/pointer-partner.js'));
  const vault = read('web/engine/save-vault.js');
  assert.ok(vault.includes("'pointerPartnerEnabled'"));
});
