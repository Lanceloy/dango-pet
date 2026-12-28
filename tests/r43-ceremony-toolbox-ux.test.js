'use strict';
// R43/R65: click-through hit-list completeness + toolbox minimalism.
// Ceremony/help-center deleted in R65; the toolbox is settings +
// one Advanced list, tab bar hidden, deep links retained.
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
  for (const id of ['help-overlay', 'update-banner',
    'storage-error-toast', 'startup-error-banner', 'loop-fatal-banner']) {
    assert.ok(listed.includes(id), id + ' in hit list');
  }
  assert.ok(!listed.includes('ceremony-overlay'), 'ceremony deleted');
  assert.ok(!html.includes('ceremony-overlay'), 'ceremony DOM deleted');
  const surfaces = [...html.matchAll(/id="([^"]+)"[^>]*role="(?:dialog|menu)"/g)].map((m) => m[1]);
  assert.ok(surfaces.length >= 2, 'dialog/menu surfaces found: ' + surfaces.join(','));
  for (const id of surfaces) {
    const covered = listed.includes(id) || id === 'context-menu' || id === 'toolbox-advanced-list'; // inside panel
    assert.ok(covered, 'surface #' + id + ' must be click-through interactive');
  }
  assert.match(engine, /INTERACTIVE_UI_IDS\.map\(\(id\) => document\.getElementById\(id\)\)/);
});

test('r65: toolbox nav is settings + advanced only, tab bar hidden', () => {
  const html = read('web/index.html');
  assert.match(html, /id="nav-settings"/);
  assert.match(html, /id="nav-advanced"/);
  assert.match(html, /id="toolbox-advanced-list"/);
  const css = read('web/css/style.css');
  assert.match(css, /#toolbox-tabs \{ display: none !important; \}/);
  const reg = read('web/tools/registry.js');
  assert.match(reg, /activateTab\(id\)/); // deep links retained
});

test('r43: 设置/高级 trilingual entries exist', () => {
  const en = require('../web/data/i18n-en.js').DICT;
  const de = require('../web/data/i18n-de.js').DICT;
  assert.equal(en['设置'], 'Settings');
  assert.equal(de['设置'], 'Einstellungen');
  assert.equal(en['高级'], 'Advanced');
  assert.equal(de['高级'], 'Mehr');
});
