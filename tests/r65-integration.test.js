'use strict';
// R65 integration: pixel cat deleted, bone cat under legacy id,
// motion system wired into pet-engine, telegraph shell deleted.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

test('r65 cat swap: sheet gone, bone registered under pixel-cat id', () => {
  assert.ok(!exists('web/characters/pixel-cat'), 'pixel-cat directory deleted');
  const orange = read('web/characters/orange-cat.js');
  assert.match(orange, /id: 'pixel-cat'/);
  assert.match(orange, /name: '小橘猫 · 橘子'/);
  assert.match(orange, /type: 'bone'/);
  assert.ok(!/sheetUrl|sheet\.png/.test(orange), 'no sprite sheet');
  assert.ok(!orange.includes('accessories'), 'accessories deleted (R69)');
  assert.match(orange, /linesEn:/); assert.match(orange, /linesDe:/);
  const index = read('web/index.html');
  assert.ok(index.includes('engine/bone-cat.js'));
  assert.ok(index.includes('characters/orange-cat.js'));
  assert.ok(!index.includes('pixel-cat/character.js'));
  const app = read('web/app.js');
  assert.match(app, /boneCat: 'engine\/bone-cat\.js'/);
  assert.match(app, /charPixelCat: 'characters\/orange-cat\.js'/);
  assert.match(app, /characters\.get\('pixel-cat', true\)/, 'save id still validated');
  // Registry has no sheet preload at all after the import cut.
  assert.ok(!/sheet|preload/i.test(read('web/characters/registry.js')), 'no sheet pipeline in registry');
  // Demo wall retained as playground.
  assert.ok(exists('web/demo-bone-cat.html'));
});

test('r65 renderer: bone branch, drawMotion, no accessory drawing', () => {
  const r = read('web/engine/sprite-renderer.js');
  assert.match(r, /charDef\.type === 'bone'/);
  assert.match(r, /cat\.drawMotion\(ctx, scale/);
  assert.ok(!/accessor/i.test(r), 'accessory drawing deleted (R69)');
  assert.ok(!r.includes('isPixelCatLazy'), 'pixel lazy special deleted');
});

test('r65 engine: chase reuses follow pref (default off), suppression, yarn, sticker, sfx', () => {
  const e = read('web/engine/pet-engine.js');
  assert.match(e, /function stepBoneCat\(dt, groundY\)/);
  assert.match(e, /cat\.setTarget\(steer\.targetX \/ s/);
  assert.match(e, /cat\.setChaseEnabled\(owns\)/);
  assert.match(e, /isFollowing\(\) && cursorKnown/); // R82 unified follow predicate
  assert.match(e, /function boneSuppressed\(\)/);
  for (const gate of ['quietMode', "pet.state === 'nap'", 'pet.isDragging']) {
    assert.ok(e.includes(gate), gate);
  }
  assert.match(e, /function toggleYarnBall\(\)/);
  assert.match(e, /createYarnBall\(/);
  assert.match(e, /drawYarnBall\(ctx, yarnBall, boneScale\(\), \{/); // R70 yarn follows finish+shadow
  assert.match(e, /boneStickerEnabled.*=== false/, 'R70 legacy sticker-off migrates to finish off');
  assert.match(e, /onMotionEvent/);
  assert.match(e, /boneCat\.react\(dec\.reaction, dec\.params\)/);
  // Panda untouched: follow steer still exists for non-bone characters.
  assert.match(e, /computeFollowTarget/);
  const defaults = require('../web/engine/default-prefs.js');
  assert.equal(defaults.BY_KEY.followCursorEnabled.def, false, 'follow stays default off');
  assert.equal(defaults.BY_KEY.boneStickerEnabled, undefined, 'R70 sticker pref merged into unified finish');
});

test('r65 menu: yarn item only for bone cat, panda menu stays four', () => {
  const m = read('web/engine/menu-bubble.js');
  assert.match(m, /host\.activeChar\.type === 'bone'/);
  assert.match(m, /label: '毛线球', action: 'yarn-ball'/);
  assert.match(m, /host\.toggleYarnBall\(\)/);
});

test('r65 shell: telegraph server and wiring deleted', () => {
  assert.ok(!exists('status-hook-server.js'));
  for (const f of ['main.js', 'preload.js', 'package.json']) {
    assert.ok(!read(f).includes('status-hook'), f);
    assert.ok(!read(f).includes('statusGetRuntime'), f);
  }
});

test('r65 landing: stage cat is bone, no sheet reference', () => {
  const stage = read('docs/assets/stage.js');
  assert.match(stage, /boneCat\.draw\(/);
  assert.ok(!stage.includes('pixel-cat/sheet.png'));
  for (const p of ['docs/index.html', 'docs/playground.html']) {
    assert.ok(read(p).includes('../web/engine/bone-cat.js'), p);
  }
});
