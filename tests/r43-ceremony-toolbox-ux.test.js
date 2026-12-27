'use strict';
// R43: Lance real-machine 2026-12-27 — (1) 入镇仪式 ceremony card
// buttons dead (ceremony-overlay missing from click-through hit list
// while toolbox tabs worked); (2) toolbox 十页签三行太复杂. Fix:
// hit-list completeness + core-tabs-only default with 更多 fold.
// Principle: 桌宠不是游戏 — default zero-disturbance, shortest path
// to the common action, depth hidden behind one toggle.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('r43: every dialog/menu surface in index.html is in the click-through hit list', () => {
  const html = read('web/index.html');
  const engine = read('web/engine/pet-engine.js');
  const listMatch = engine.match(/INTERACTIVE_UI_IDS = \[([\s\S]*?)\]/);
  assert.ok(listMatch, 'INTERACTIVE_UI_IDS exists');
  const listed = [...listMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  // Surfaces rendered outside the toolbox panel need explicit listing;
  // help-overlay is inside the panel but listed defensively.
  for (const id of ['ceremony-overlay', 'help-overlay', 'update-banner',
    'storage-error-toast', 'startup-error-banner', 'loop-fatal-banner']) {
    assert.ok(listed.includes(id), id + ' in hit list');
  }
  const surfaces = [...html.matchAll(/id="([^"]+)"[^>]*role="(?:dialog|menu)"/g)].map((m) => m[1]);
  assert.ok(surfaces.length >= 3, 'dialog/menu surfaces found: ' + surfaces.join(','));
  for (const id of surfaces) {
    const covered = listed.includes(id) || id === 'context-menu';
    assert.ok(covered, 'surface #' + id + ' must be click-through interactive');
  }
  assert.match(engine, /INTERACTIVE_UI_IDS\.map\(\(id\) => document\.getElementById\(id\)\)/);
});

test('r43: toolbox defaults to five core tabs, rest folded behind 更多', () => {
  const reg = read('web/tools/registry.js');
  assert.match(reg, /CORE_TAB_IDS = \['pomodoro', 'water', 'todo', 'wardrobe', 'town'\]/);
  assert.match(reg, /tab-more-btn/);
  assert.match(reg, /aria-expanded/);
  assert.match(reg, /toolbox\.moreOpen\.v1/);
  // Folded tabs hidden for keyboard nav; search ignores fold;
  // activating a folded tab auto-expands (deep links stay reachable).
  assert.match(reg, /if \(!shown\.has\(entry\.plugin\.id\)\) entry\.btn\.classList\.add\('hidden'\)/);
  assert.match(reg, /Search: flat matches, fold state ignored/);
  assert.match(reg, /moreOpen = true;\s*\n\s*if \(storage\) storage\.set\('toolbox\.moreOpen\.v1', true\)/);
  // No group captions in the default bar (日常/陪伴/进阶 labels gone).
  assert.ok(!reg.includes('tab-group-cap'), 'group captions removed');
});

test('r43: 更多/收起 trilingual entries exist', () => {
  assert.match(read('web/data/i18n-en.js'), /'更多': 'More'/);
  assert.match(read('web/data/i18n-de.js'), /'更多': 'Mehr'/);
  assert.match(read('web/data/i18n-en.js'), /'收起': 'Collapse'/);
  assert.match(read('web/data/i18n-de.js'), /'收起': 'Einklappen'/);
});
