'use strict';
// R15/R65 first-run: five surviving tools, usage bookkeeping that
// drops deleted-tab ids from old saves, first-60 disclosure copy.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const fr = require(path.join(ROOT, 'web/engine/first-run.js'));
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('r15 ia: four tools exactly, meta complete', () => {
  assert.deepEqual([...fr.TAB_IDS].sort(),
    ['pomodoro', 'todo', 'wardrobe', 'water']);
  for (const id of fr.TAB_IDS) {
    assert.ok(fr.TAB_META[id].label && fr.TAB_META[id].blurb, id);
  }
});

test('r15 usage: sanitized, deleted-tab ids dropped, counts capped', () => {
  const usage = fr.sanitizeUsage({
    wardrobe: { count: 5000, lastAt: 123 },
    town: { count: 9, lastAt: 1 },
    mischief: { count: 3, lastAt: 1 },
    todo: { count: -1, lastAt: 1 },
    water: 'nope'
  });
  assert.deepEqual(Object.keys(usage), ['wardrobe']);
  assert.equal(usage.wardrobe.count, 999);
  const next = fr.recordTabUse(usage, 'todo', 456);
  assert.equal(next.todo.count, 1);
  assert.equal(fr.recordTabUse(usage, 'town', 456).town, undefined);
});

test('r15 wiring: registry keeps deep links, no ceremony/help host', () => {
  const reg = read('web/tools/registry.js');
  assert.match(reg, /activateTab\(id\)/);
  const idx = read('web/index.html');
  assert.ok(!idx.includes('ceremony-overlay'));
  assert.ok(!idx.includes('guide-ui'));
  assert.ok(idx.includes('id="toolbox-nav"'));
});

test('r61 copy: disclosure verbatim in both locales', () => {
  assert.match(fr.first60Copy('hookDisclosure', 'zh'), /永不读你按了哪个键/);
  assert.match(fr.first60Copy('hookDisclosure', 'en'), /never read which key/);
  assert.equal(fr.first60Copy('invite', 'zh'), '');
});
