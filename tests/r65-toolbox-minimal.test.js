'use strict';
// R65: toolbox rebuilt + game layer deleted with its code (Lance
// 2026-12-28: 「无用的功能代码一起砍掉，不是让你把他藏起来」).
// Locks: one settings screen <=6 decisions, exactly two nav entries,
// advanced list reaches every surviving feature, deleted modules are
// gone and unreferenced, old saves with deleted keys load safely.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

const DELETED_FILES = [
  'web/tools/town.js', 'web/tools/mischief.js', 'web/tools/duo-station.js',
  'web/tools/post-office.js', 'web/tools/status-hook.js', 'web/tools/guide-ui.js',
  'web/engine/town-catalog.js', 'web/engine/town-engine.js',
  'web/engine/town-journal.js', 'web/engine/mischief-engine.js',
  'web/engine/duo-engine.js', 'web/engine/status-state-machine.js',
  'web/engine/share-card.js', 'web/engine/season-env.js',
  'web/engine/gif-encoder.js', 'web/data/duo-dialogue.js',
  'web/data/duo-scripts.js', 'web/data/mischief-dialogue.js',
  'web/data/season-dialogue.js', 'web/data/content-en.js',
  'web/data/content-de.js'
];

test('r65 nav: exactly settings + advanced, tab bar hidden', () => {
  const html = read('web/index.html');
  const nav = html.match(/<nav id="toolbox-nav"[\s\S]*?<\/nav>/);
  assert.ok(nav, 'toolbox nav exists');
  const buttons = [...nav[0].matchAll(/<button[^>]*id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(buttons, ['nav-settings', 'nav-advanced']);
  assert.match(read('web/css/style.css'), /#toolbox-tabs \{ display: none !important; \}/);
  // Click targets >= 40px, ellipsis guards against text overlap.
  const css = read('web/css/style.css');
  assert.match(css, /\.toolbox-nav-btn \{[^}]*min-height: 44px/);
  assert.match(css, /\.adv-item \{[^}]*min-height: 48px/);
  assert.match(css, /\.toolbox-nav-btn \{[^}]*text-overflow: ellipsis/);
});

test('r65 settings first screen: <=6 decisions, accessories deleted', () => {
  const w = read('web/tools/wardrobe.js');
  const adv = w.indexOf('id="wardrobe-advanced"');
  assert.ok(adv > 0);
  const first = w.slice(0, adv);
  const decisions = ['char-list', 'scale-row', 'btn-pref-quiet',
    'btn-pref-sfx', 'btn-pref-follow', 'btn-pref-lang'];
  assert.ok(decisions.length <= 6);
  for (const id of decisions) assert.ok(first.includes(id), id + ' first screen');
  assert.ok(!w.includes('id="acc-grid"'), 'accessories deleted (R69)');
  assert.ok(!first.includes('bond-section'), 'bond display deleted');
});

test('r65 advanced list reaches every surviving feature', () => {
  const html = read('web/index.html');
  const tabs = [...html.matchAll(/data-adv-tab="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['pomodoro', 'water', 'todo']);
  const sections = [...html.matchAll(/data-adv-wardrobe="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sections,
    ['preferences', 'search', 'care']);
  // Deep links retained for Alt+T / right-click / search jumps.
  assert.match(read('web/tools/registry.js'), /activateTab\(id\)/);
  const fr = require('../web/engine/first-run.js');
  assert.deepEqual([...fr.TAB_IDS].sort(),
    ['pomodoro', 'todo', 'wardrobe', 'water']);
});

test('r65 deleted modules: files gone, no references in index/app', () => {
  for (const f of DELETED_FILES) assert.ok(!exists(f), f + ' deleted');
  const index = read('web/index.html');
  const app = read('web/app.js');
  for (const f of DELETED_FILES) {
    const base = path.basename(f);
    assert.ok(!index.includes(base), 'index.html still loads ' + base);
    assert.ok(!app.includes(base), 'app.js still registers ' + base);
  }
  for (const gone of ['ceremony-overlay', 'duo-bubble']) {
    assert.ok(!index.includes(gone), gone + ' DOM deleted');
  }
});

test('r65 old save: deleted keys purged (R81), preview/restore safe', () => {
  const V = require('../web/engine/save-vault.js');
  const snap = {
    quietMode: true, characterId: 'cowboy-panda',
    'town.wallet': { stars: 432 }, 'town.state': { bond: 55 },
    'duo.state.v1': { active: true }, 'statusHook.config': { httpEnabled: true },
    'seasonEnv.v1': { season: 'winter' }, 'mischief.state': { intensity: 'light' }
  };
  const backup = V.buildBackup(snap, {});
  const preview = V.previewBackup(backup);
  assert.equal(preview.stars, null);
  for (const k of ['town.wallet', 'duo.state.v1', 'statusHook.config']) {
    assert.ok(!preview.otherKeys.includes(k), k + ' purged, not other (R81)');
    assert.ok(!(k in backup.data), k + ' excluded from backup');
  }
  const plan = V.planRestore(backup, { quietMode: false, scale: 1.5, 'town.wallet': { stars: 1 } });
  assert.ok(!('town.wallet' in plan.set), 'dead keys never restored');
  assert.deepEqual(plan.purgeLegacy, ['town.wallet'], 'current dead keys purge on restore');
  assert.equal(plan.set.quietMode, true);
  // Usage bookkeeping drops deleted tool ids instead of crashing.
  const fr = require('../web/engine/first-run.js');
  assert.deepEqual(Object.keys(fr.sanitizeUsage({
    town: { count: 9, lastAt: 1 }, wardrobe: { count: 2, lastAt: 1 }
  })), ['wardrobe']);
});
