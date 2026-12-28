'use strict';
// R69 (owner feedback 2026-12-28, screenshots): changelog out of the
// toolbox, accessories deleted with their code, every Advanced button
// audited. Locks the three fixes so they cannot creep back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

test('r69 changelog: docs page only, toolbox is settings-only', () => {
  const care = read('web/tools/settings-care.js');
  assert.ok(!care.includes('whats-new'), 'no whats-new box in toolbox');
  assert.ok(!care.includes('新版看点'), 'no changelog text in toolbox');
  assert.ok(!care.includes('复制反馈'), 'no feedback box in toolbox');
  assert.ok(!care.includes('mountWhatsNew'), 'mountWhatsNew deleted');
  const docs = read('docs/changelog.html');
  assert.ok(docs.includes('更新日志只在这一页'), 'docs states sole home');
  assert.ok(!docs.includes('新版看点与反馈'), 'docs no longer points into toolbox');
  const rel = require('../web/engine/release-info.js');
  assert.equal(rel.buildFeedbackReport, undefined, 'feedback builder deleted');
  assert.ok(rel.CHANGELOG[0].items.some((i) => i.zh.includes('工具箱只留设置')), 'R69 item in changelog');
  assert.ok(docs.includes(rel.CHANGELOG[0].items[0].zh), 'docs mirrors R69 item');
});

test('r69 accessories: system deleted with its code, old saves safe', () => {
  assert.ok(!exists('web/engine/sprite-maps.js'), 'sprite-maps deleted');
  for (const f of ['web/index.html', 'web/app.js', 'web/tools/wardrobe.js',
    'web/engine/sprite-renderer.js', 'web/engine/pet-engine.js',
    'web/characters/cowboy-panda.js',
    'web/characters/orange-cat.js']) {
    assert.ok(!/accessor/i.test(read(f)), f + ' has no accessory code');
  }
  // R81: save-vault/storage may NAME the dead keys in the purge list,
  // but carry no accessory logic beyond that list.
  for (const f of ['web/engine/save-vault.js', 'web/engine/storage.js']) {
    const stripped = read(f).replace(/'accessories', 'accessoryAdjust',/g, '');
    assert.ok(!/accessor/i.test(stripped), f + ' names dead keys only in purge list');
  }
  const html = read('web/index.html');
  assert.ok(!html.includes('data-adv-wardrobe="accessories"'), 'no accessories nav item');
  assert.ok(!html.includes('配件'), 'help text has no accessories');
  // R81: old accessory keys are purged from backups, never crash.
  const vault = require('../web/engine/save-vault.js');
  const backup = vault.buildBackup(
    { characterId: 'pixel-cat', accessories: { crown: true }, accessoryAdjust: {} },
    { appVersion: '1.2.0' });
  assert.ok(!('accessories' in backup.data) && !('accessoryAdjust' in backup.data),
    'accessory keys purged from backup');
  const parsed = vault.parseBackup(vault.serializeBackup(backup));
  assert.equal(parsed.ok, true, 'old save with accessory keys still parses');
  assert.ok(!vault.SETTINGS.some((s) => s.id === 'accessories'), 'search has no accessories');
});

test('r69 advanced audit: dead buttons fixed or removed', () => {
  const w = read('web/tools/wardrobe.js');
  // Finish listener registered exactly once (was re-added per render).
  assert.equal(w.split("btnPrefFinish.addEventListener('click'").length - 1, 1,
    'finish listener once');
  const renderPrefs = w.slice(w.indexOf('const renderPrefs'),
    w.indexOf('function createCharCardEntry'));
  assert.ok(!renderPrefs.includes('addEventListener'),
    'renderPrefs registers no listeners');
  // Announce label reflects real state.
  assert.ok(renderPrefs.includes('屏幕阅读器播报: 开'), 'announce on-label rendered');
  // Preferences entry scrolls to preferences, not the old accessory wall.
  assert.ok(w.includes("preferences: '#pref-section'"), 'preferences target fixed');
  assert.ok(w.includes('id="pref-section"'), 'pref-section exists');
  // SFX volume unmutes instead of cycling silently.
  assert.ok(w.includes('api.audio.setEnabled(true, api.storage)'),
    'sfx volume unmutes');
  // Developer cursor self-check removed from user UI + engine api.
  assert.ok(!w.includes('cursor-diagnostics'), 'no cursor self-check UI');
  assert.ok(!read('web/engine/pet-engine.js').includes('getCursorDiagnostics'),
    'no cursor diagnostics api');
  // Search finds every advanced pref that exists.
  const vault = require('../web/engine/save-vault.js');
  for (const q of ['全局输入', '开机自启', '贴纸']) {
    assert.ok(vault.searchSettings(q).length > 0, 'search finds ' + q);
  }
  for (const entry of vault.SETTINGS) {
    if (entry.focusId) {
      const host = entry.tabId === 'wardrobe' ? w + read('web/tools/settings-care.js') : '';
      assert.ok(host.includes(entry.focusId) || entry.focusId === 'char-list' ||
        entry.focusId === 'scale-row', 'focusId exists: ' + entry.focusId);
    }
  }
});
