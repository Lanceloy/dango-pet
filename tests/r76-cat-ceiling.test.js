'use strict';
// R76 cat ceiling: the bone cat gets the short-window headroom law
// the panda got in R75. Pounce/manual-jump apex is capped by
// setCeiling (visible top stops 8px below the window edge), gravity
// untouched; auto-pounce below 30% apex is suppressed (run in on
// foot); an air-phase clamp backstops resize/depth drift mid-flight.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bone = require('../web/engine/bone-cat.js');
const G = require('../web/engine/ground25.js');
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

function freshCat(ceilingY) {
  const cat = bone.createBoneCat({});
  cat.setPosition(500, 900);
  cat.setFloor(900);
  if (ceilingY !== undefined) cat.setCeiling(ceilingY);
  return cat;
}
function run(cat, sec, fn) {
  const steps = Math.round(sec * 60);
  for (let i = 0; i < steps; i++) {
    cat.update(1 / 60);
    if (fn) fn(cat.motion, cat, i);
  }
}

test('r76: uncapped jump unchanged (apex, phases, land squash)', () => {
  const cat = freshCat();
  cat.setChaseEnabled(false);
  assert.equal(cat.ceiling, null);
  assert.equal(cat.motion.headroom, null);
  cat.jump(1);
  let apex = 0, landSquash = 0;
  const phases = [];
  run(cat, 2, (m, c) => {
    if (phases[phases.length - 1] !== m.phase) phases.push(m.phase);
    apex = Math.max(apex, m.height);
    if (m.phase === 'land') landSquash = Math.max(landSquash, c.pose().squash);
  });
  assert.deepEqual(phases.slice(0, 4), ['crouch', 'air', 'land', 'ground']);
  assert.ok(apex > 170 && apex < 195, `full apex ${apex.toFixed(1)}`);
  assert.ok(landSquash > 0.18, `full land squash ${landSquash.toFixed(3)}`);
});

test('r76: capped jump apex fits headroom, lands soft', () => {
  const cat = freshCat(840); // headroom 60 units
  cat.setChaseEnabled(false);
  assert.equal(cat.motion.headroom, 60);
  cat.jump(1);
  let apex = 0, landSquash = 0, minY = Infinity;
  run(cat, 2, (m, c) => {
    apex = Math.max(apex, m.height);
    minY = Math.min(minY, m.y);
    if (m.phase === 'land') landSquash = Math.max(landSquash, c.pose().squash);
  });
  assert.ok(apex <= 60, `apex ${apex.toFixed(1)} <= headroom 60`);
  assert.ok(apex > 45, `apex ${apex.toFixed(1)} still a real hop`);
  assert.ok(minY >= 840, 'feet origin never above ceiling');
  assert.ok(landSquash < 0.19, `capped land squash softer (${landSquash.toFixed(3)})`);
  assert.equal(cat.motion.phase, 'ground');
});

test('r76: zero/negative headroom — no NaN, no inverted roll', () => {
  for (const ceiling of [900, 950]) {
    const cat = freshCat(ceiling);
    // jump() with no dir and no target: the dx=0 / airT=0 NaN trap
    cat.jump();
    run(cat, 2, (m) => {
      assert.ok(Number.isFinite(m.x + m.y + m.vx + m.vy),
        `finite motion at ceiling ${ceiling}`);
      assert.ok(m.height <= 0.001, 'no hop without headroom');
    });
    assert.equal(cat.motion.phase, 'ground');
    const roller = freshCat(ceiling);
    roller.setChaseEnabled(false);
    roller.roll(1);
    run(roller, 1.5, (m) => {
      assert.ok(m.y <= 900 + 1e-9, 'roll arc never sinks below floor');
      assert.ok(Number.isFinite(m.x + m.y));
    });
    assert.equal(roller.motion.phase, 'ground');
  }
  // roll arc caps at headroom instead of the full 30
  const capped = freshCat(890);
  capped.setChaseEnabled(false);
  capped.roll(1);
  let apex = 0;
  run(capped, 1.5, (m) => { apex = Math.max(apex, m.height); });
  assert.ok(apex <= 10 && apex > 8, `roll arc capped (${apex.toFixed(1)})`);
});

test('r76: auto-pounce suppressed below apex floor, capped above it', () => {
  function chase(ceiling) {
    const cat = bone.createBoneCat({});
    cat.setPosition(300, 900);
    cat.setFloor(900);
    cat.setCeiling(ceiling);
    cat.setTarget(760, 900, { kind: 'cursor' });
    let apex = 0, crouched = false;
    run(cat, 6, (m) => {
      apex = Math.max(apex, m.height);
      if (m.phase === 'crouch') crouched = true;
    });
    return { apex, crouched, cat };
  }
  // headroom 40 < MIN_POUNCE_APEX (56): no pounce crouch, runs in
  // (a capped roll arc of 30 is still allowed and stays under 40)
  const low = chase(860);
  assert.equal(low.crouched, false, 'no micro-pounce under low ceiling');
  assert.ok(low.apex <= 40, `apex ${low.apex.toFixed(1)} within headroom`);
  assert.ok(Math.abs(low.cat.motion.x - 760) < 45, 'arrives on foot');
  // headroom 120: pounce happens, apex capped at 120, lands on target
  const mid = chase(780);
  assert.equal(mid.crouched, true, 'pounce above apex floor');
  assert.ok(mid.apex <= 120 && mid.apex > 90,
    `capped pounce apex ${mid.apex.toFixed(1)}`);
  assert.ok(Math.abs(mid.cat.motion.x - 760) < 45, 'arc lands on target');
  assert.equal(bone.MIN_POUNCE_APEX_UNITS, 56);
});

test('r76: mid-flight ceiling clamp backstops resize/depth drift', () => {
  const cat = freshCat();
  cat.setChaseEnabled(false);
  cat.jump(1);
  let clamped = false, violations = 0;
  run(cat, 3, (m) => {
    if (!clamped && m.phase === 'air' && m.height > 20) {
      cat.setCeiling(850); // window shrank: headroom now 50
      clamped = true;
    }
    if (clamped && m.y < 850 - 1e-9) violations++;
    assert.ok(Number.isFinite(m.x + m.y + m.vx + m.vy));
  });
  assert.ok(clamped, 'ceiling was lowered mid-flight');
  assert.equal(violations, 0, 'never above the new ceiling');
  assert.equal(cat.motion.phase, 'ground', 'still lands cleanly');
});

test('r76: ceiling contract — rescale/remap leave it, null/NaN uncap', () => {
  const cat = freshCat(840);
  cat.rescale(0.5);
  assert.equal(cat.ceiling, 840,
    'rescale must not scale visualTop + 8/s (caller re-sets)');
  cat.remap((x) => x + 10, (y) => y - 100, { newFloorY: 800 });
  assert.equal(cat.ceiling, 840, 'remap must not move the ceiling');
  cat.setCeiling(null);
  assert.equal(cat.ceiling, null);
  cat.setCeiling(NaN);
  assert.equal(cat.ceiling, null, 'NaN ceiling = uncapped, never NaN motion');
  cat.setCeiling(700);
  assert.equal(cat.ceiling, 700);
});

test('r76: dual law — ear top stays below window edge in short windows', () => {
  // Engine formula: ceilingY = VISUAL_TOP_UNITS + 8/s, s = draw scale.
  // Capped apex (design) = max(0, floorY - ceilingY); the ear anchor
  // reaches ~160 units above the feet, so ear-top px at capped apex
  // must stay >= 0 (in fact >= 8 + (176-160)*s) for every window.
  for (const H of [300, 400, 540, 720, 1080]) {
    for (const us of [0.5, 1, 1.5, 2]) {
      for (const d of [0, 0.5, 0.82, 1]) {
        const plane = G.planeFor(H, true);
        const groundY = G.groundYAt(d, plane);
        const s = 0.8 * us * G.scaleAt(d);
        const ceilingY = bone.VISUAL_TOP_UNITS + 8 / s;
        const apexDesign = Math.max(0, groundY / s - ceilingY);
        const earTopPx = groundY - apexDesign * s - 160 * s;
        // Only where the rest pose itself fits (groundY >= 160*s).
        // With positive headroom the ear stops >= 8px below the
        // edge; with none the hop is zero and the ear stays exactly
        // at its rest position — a jump never makes clipping worse.
        const restEarTopPx = groundY - 160 * s;
        if (restEarTopPx >= 0) {
          assert.ok(earTopPx >= Math.min(8, restEarTopPx) - 1e-9,
            `H${H} us${us} d${d}: ear top ${earTopPx.toFixed(1)}px`);
        }
      }
    }
  }
  // measured bound behind VISUAL_TOP_UNITS: ear anchor in jump /
  // gaze-up / roll never exceeds it
  for (const setup of [
    (c) => { c.setChaseEnabled(false); c.jump(1); },
    (c) => { c.setChaseEnabled(false); c.setGaze(0, -1); },
    (c) => { c.setChaseEnabled(false); c.roll(1); }
  ]) {
    const cat = freshCat();
    setup(cat);
    run(cat, 2, (m, c) => {
      const a = c.pose().anchors;
      assert.ok(a.earL.y >= -bone.VISUAL_TOP_UNITS &&
        a.earR.y >= -bone.VISUAL_TOP_UNITS,
        `ear anchor ${Math.min(a.earL.y, a.earR.y).toFixed(1)} within top law`);
    });
  }
});

test('r76: engine wiring — ceiling set after rescale, before update', () => {
  const e = read('web/engine/pet-engine.js');
  assert.match(e, /cat\.setCeiling\(window\.PetApp\.boneCat\.VISUAL_TOP_UNITS \+ 8 \/ s\);/);
  const iRescale = e.indexOf('cat.rescale(k)');
  const iCeiling = e.indexOf('cat.setCeiling(');
  const iUpdate = e.indexOf('cat.update(dt)');
  assert.ok(iRescale > -1 && iCeiling > iRescale && iUpdate > iCeiling,
    'order: rescale -> setCeiling -> update');
  const b = read('web/engine/bone-cat.js');
  assert.match(b, /VISUAL_TOP_UNITS: VISUAL_TOP_UNITS/);
  assert.match(b, /apexUnits\(pouncePower\) >= MIN_POUNCE_APEX_UNITS/);
  assert.match(b, /clampToCeiling\(m\)/);
});
