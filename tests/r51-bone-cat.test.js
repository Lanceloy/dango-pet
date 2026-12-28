'use strict';
// R51 route B: skeletal orange cat prototype (bone-cat.js).
// Lance: 「橘猫形象走绝对cat cursor骨骼路线，进行完美复刻」— technique and
// liveliness bar, own character art. Parallel opt-in path: pixel-cat and
// the default renderer are untouched; demo page is the entry point.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const bone = require('../web/engine/bone-cat.js');

const seeded = () => { let s = 42; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; };
const run = (cat, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) cat.update(1 / 60); };

test('r51 skeleton: hierarchy is a valid tree, parents before children', () => {
  const seen = new Set();
  for (const b of bone.BONES) {
    assert.ok(!seen.has(b.id), `duplicate bone ${b.id}`);
    if (b.parent) assert.ok(seen.has(b.parent), `${b.id} parent ${b.parent} must come first`);
    assert.equal(b.pivot.length, 2);
    seen.add(b.id);
  }
  // Required parts: head/ears/body/tail chain/limbs/eyes/mouth.
  for (const id of ['head', 'earL', 'earR', 'torso', 'hips', 'tail1', 'tail2', 'tail3', 'tail4',
    'armL', 'foreL', 'armR', 'foreR', 'legL', 'shinL', 'legR', 'shinR', 'eyeL', 'eyeR', 'mouth']) {
    assert.ok(seen.has(id), `missing bone ${id}`);
  }
});

test('r51 FK: rest pose geometry + parent rotation carries children', () => {
  const rest = bone.evaluateFK({}, 0, 0);
  assert.ok(rest.head.y < rest.torso.y && rest.torso.y < rest.hips.y, 'head above torso above hips');
  assert.ok(rest.earL.x < 0 && rest.earR.x > 0, 'ears symmetric');
  assert.ok(rest.tail4.x > rest.tail1.x, 'tail chains outward');
  const turned = bone.evaluateFK({ head: Math.PI / 2 }, 0, 0);
  // Rotating the head +90° (clockwise, +y down) swings the left ear from
  // up-left of the head to up-right of it, at the same radius.
  assert.ok(turned.earL.x > turned.head.x + 15, 'ear carried by head rotation');
  assert.ok(turned.earL.y < turned.head.y - 15, 'ear swung up');
  const rRest = Math.hypot(rest.earL.x - rest.head.x, rest.earL.y - rest.head.y);
  const rTurn = Math.hypot(turned.earL.x - turned.head.x, turned.earL.y - turned.head.y);
  assert.ok(Math.abs(rRest - rTurn) < 1e-9, 'rigid bone: radius preserved');
  assert.equal(turned.hips.x, rest.hips.x, 'unrelated bones unmoved');
});

test('r51 states: one-shots return to locomotion, sleep persists until wake', () => {
  const cat = bone.createBoneCat({ rng: seeded() });
  assert.equal(cat.state, 'idle');
  cat.walk(); run(cat, 0.5);
  assert.equal(cat.state, 'walk');
  cat.tap('left'); assert.equal(cat.state, 'tap-left');
  run(cat, 0.6);
  assert.equal(cat.state, 'walk', 'tap returns to walk, not idle');
  cat.headTilt(1); assert.equal(cat.state, 'head-tilt');
  run(cat, 1.4);
  assert.equal(cat.state, 'walk');
  cat.sleep(); run(cat, 2);
  assert.equal(cat.state, 'sleep-curl');
  assert.equal(cat.tap('left'), false, 'no tapping while asleep');
  assert.equal(cat.headTilt(1), false);
  cat.walk(); assert.equal(cat.state, 'sleep-curl', 'walk does not override sleep');
  cat.wake(); assert.equal(cat.state, 'idle');
});

test('r51 input vocabulary: R49 reactions map, typing alternates paws', () => {
  const cat = bone.createBoneCat({ rng: seeded() });
  const sides = [];
  for (let i = 0; i < 4; i++) {
    cat.react('type-tap');
    sides.push(cat.state);
    run(cat, 0.4);
  }
  assert.deepEqual(sides, ['tap-left', 'tap-right', 'tap-left', 'tap-right']);
  cat.react('paw-right'); assert.equal(cat.state, 'tap-right'); run(cat, 0.4);
  cat.react('wheel-down'); assert.equal(cat.state, 'head-tilt'); run(cat, 1.2);
  cat.react('wheel-up'); assert.equal(cat.state, 'head-tilt'); run(cat, 1.2);
  assert.equal(cat.react('volume-meow'), true);
  run(cat, 0.2);
  assert.ok(cat.pose().mouthOpen > 0.2, 'meow opens mouth');
  assert.equal(cat.react('nonsense'), false);
});

test('r51 pose: tap raises the correct paw, tilt turns head, curl closes eyes', () => {
  const cat = bone.createBoneCat({ rng: seeded() });
  run(cat, 1);
  const idleArm = cat.pose().rotations.armL;
  cat.tap('left'); run(cat, 0.12);
  assert.ok(cat.pose().rotations.armL > idleArm + 0.7, 'left paw lifted');
  assert.ok(Math.abs(cat.pose().rotations.armR) < 0.4, 'right paw stays');
  run(cat, 0.5);
  cat.headTilt(1); run(cat, 0.4);
  assert.ok(cat.pose().rotations.head > 0.25, 'head tilted');
  assert.ok(cat.pose().browUp > 0.4, 'brows up with curiosity');
  run(cat, 1);
  cat.sleep(); run(cat, 3);
  const p = cat.pose();
  assert.ok(p.curl > 0.95, 'fully curled');
  assert.ok(p.eyeOpen < 0.05, 'eyes closed asleep');
  assert.ok(p.squash > 0.1, 'body spreads into loaf');
});

test('r51 overlays: breathing moves, blink closes, gaze leads head', () => {
  const cat = bone.createBoneCat({ rng: seeded() });
  const breaths = new Set();
  let sawBlink = false;
  for (let t = 0; t < 8; t += 1 / 60) {
    cat.update(1 / 60);
    const p = cat.pose();
    breaths.add(p.breath.toFixed(2));
    if (cat.state === 'idle' && p.eyeOpen < 0.3) sawBlink = true;
  }
  assert.ok(breaths.size > 20, 'breathing is continuous, not stepped');
  assert.ok(sawBlink, 'blink overlay fires while idle');
  cat.setGaze(1, 0); run(cat, 0.6);
  assert.ok(cat.pose().gaze.x > 0.8, 'gaze reaches cursor side');
  assert.ok(cat.pose().rotations.head > 0.08, 'head follows gaze');
  cat.setGaze(5, -9); run(cat, 0.6);
  assert.ok(cat.pose().gaze.x <= 1 && cat.pose().gaze.y >= -1, 'gaze clamped');
});

test('r51 springs: tail chain converges, overshoots, settles to rest', () => {
  const s = bone.createSpring(12, 0.42, 0);
  let peak = 0;
  for (let t = 0; t < 3; t += 1 / 60) { s.step(1, 1 / 60); peak = Math.max(peak, s.x); }
  assert.ok(peak > 1.05, 'underdamped spring overshoots (follow-through)');
  assert.ok(Math.abs(s.x - 1) < 1e-3 && s.v === 0, 'converges to exact rest');
  // Whole-cat: after a tap disturbs the tail, rotations settle finite/stable.
  const cat = bone.createBoneCat({ rng: seeded() });
  run(cat, 1); cat.tap('right'); run(cat, 4);
  const r1 = cat.pose().rotations;
  run(cat, 1);
  const r2 = cat.pose().rotations;
  for (const id of ['tail1', 'tail2', 'tail3', 'tail4']) {
    assert.ok(Number.isFinite(r2[id]));
    assert.ok(Math.abs(r2[id] - r1[id]) < 0.2, `${id} settled, not diverging`);
  }
});

test('r51 walk: legs counter-swing and lift alternately', () => {
  const cat = bone.createBoneCat({ rng: seeded() });
  cat.walk();
  let maxDiff = 0, liftL = 0, liftR = 0;
  for (let t = 0; t < 2; t += 1 / 60) {
    cat.update(1 / 60);
    const p = cat.pose();
    maxDiff = Math.max(maxDiff, Math.abs(p.rotations.legL - p.rotations.legR));
    liftL = Math.max(liftL, p.legLiftL);
    liftR = Math.max(liftR, p.legLiftR);
  }
  assert.ok(maxDiff > 0.5, 'legs swing against each other');
  assert.ok(liftL > 0.7 && liftR > 0.7, 'both feet lift in cycle');
});

test('r65 integration: bone cat is 橘子, pixel cat deleted', () => {
  const def = bone.characterDef();
  assert.equal(def.type, 'bone');
  assert.equal(def.id, 'pixel-cat', 'legacy id keeps saves working');
  assert.ok(!def.hidden, 'shipped character, not hidden');
  assert.ok(read('web/index.html').includes('engine/bone-cat.js'),
    'index.html loads bone-cat');
  assert.ok(read('web/index.html').includes('characters/orange-cat.js'));
  assert.ok(!read('web/index.html').includes('pixel-cat/character.js'),
    'pixel sheet registration gone');
  const demo = read('web/demo-bone-cat.html');
  assert.ok(demo.includes('engine/bone-cat.js'), 'demo loads the module');
  assert.ok(demo.includes("cat.react('type-tap')"), 'demo wires R49 vocabulary');
  // No sprite/IP assets: parts are code-vector only.
  const src = read('web/engine/bone-cat.js');
  assert.ok(!/sheet\.png|drawImage/.test(src), 'no bitmap parts');
});

test('r65 redraw: streamlined silhouettes, complete tapered tail, paws on belly', () => {
  const src = read('web/engine/bone-cat.js');
  // One bezier silhouette per big shape + tapered ribbons for limbs/tail;
  // the old ringed-segment tail and capsule joints are gone.
  assert.ok((src.match(/bezierCurveTo/g) || []).length >= 10, 'bezier silhouettes');
  assert.ok(src.includes('function ribbon'), 'tapered ribbon limbs/tail');
  assert.ok(!/i % 2 \? PALETTE\.furDark/.test(src), 'no ringed tail segments');
  assert.ok(!src.includes('function capsule'), 'no capsule-joint limbs');
  // Rest pose: front paws angle inward onto the belly, not hanging at sides.
  assert.ok(bone.PARAM_DEFAULTS.armL < 0 && bone.PARAM_DEFAULTS.armR > 0,
    'rest arms inward');
  const cat = bone.createBoneCat({ rng: seeded() });
  run(cat, 1.2);
  const world = bone.evaluateFK(cat.pose().rotations, 0, 0);
  assert.ok(Math.abs(world.foreL.x) < Math.abs(world.armL.x), 'left paw tucks in');
  assert.ok(Math.abs(world.foreR.x) < Math.abs(world.armR.x), 'right paw tucks in');
  // Tail chain reaches well clear of the body with a complete tip segment.
  assert.ok(world.tail4.x > 45, 'tail extends beyond hip');
  assert.ok(world.tail4.y < world.tail1.y - 20, 'tail curls up, tip present');
});
