'use strict';
// R48: full bug hunt — click-through surfaces, save corruption
// recovery, duo props, abnormal image import, hot-update fallback,
// i18n residue, idle CPU, console errors. Each fix gets a regression
// lock here; live Electron/Xvfb verification is in FIX-LOG R48.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('r48 click-through: every fixed surface is interactive or display-only', () => {
  const css = read('web/css/style.css');
  const engine = read('web/engine/pet-engine.js');
  const index = read('web/index.html');
  // Interactive surfaces the engine must hit-test.
  for (const id of ['help-overlay', 'update-banner',
    'storage-error-toast', 'startup-error-banner', 'loop-fatal-banner']) {
    assert.ok(engine.includes("'" + id + "'"), id + ' in INTERACTIVE_UI_IDS');
  }
  // R84: node list moved into the rect cache's resolveNodes.
  assert.match(engine, /resolveNodes: \(\) => \[pillBtn, panel, ctxMenu,/);
  assert.ok(!engine.includes('thunderboltHud'), 'thunderbolt HUD deleted');
  // Display-only fixed surfaces must never eat clicks.
  for (const sel of ['#speech-bubble']) {
    const block = css.slice(css.indexOf(sel + ' {'), css.indexOf(sel + ' {') + 300);
    assert.match(block, /pointer-events: none/, sel + ' pointer-events none');
  }
  // Browser taskbar never shows in Electron.
  assert.match(css, /html\.electron-mode #browser-taskbar \{ display: none !important; \}/);
  // Every role=dialog/menu surface in index.html is accounted for:
  // inside the panel (panel rect covers it) or in INTERACTIVE_UI_IDS.
  const dialogIds = [...index.matchAll(/id="([^"]+)"[^>]*role="(?:dialog|menu)"/g)]
    .map((m) => m[1]);
  for (const id of dialogIds) {
    assert.ok(engine.includes("'" + id + "'") || id === 'context-menu' || id === 'toolbox-advanced-list',
      id + ' covered by click-through hit test');
  }
});

test('r48 save: last-good .bak recovery + no corrupt rotation', () => {
  const main = read('main.js');
  assert.match(main, /const DATA_BAK_FILE = DATA_FILE \+ '\.bak';/);
  assert.match(main, /pet-data\.json corrupt; recovered from \.bak/);
  assert.match(main, /pet-data\.json missing; recovered from \.bak/);
  // Rotation validates the current primary before copying it over .bak.
  const rotate = main.slice(main.indexOf('function rotatePetDataBackup'),
    main.indexOf('function writePetData'));
  assert.match(rotate, /tryReadPetDataFile\(DATA_FILE\);/);
  assert.ok(rotate.indexOf('tryReadPetDataFile') < rotate.indexOf('copyFileSync'),
    'validate before rotate');
  // Rotation happens before the atomic rename replaces the primary.
  const write = main.slice(main.indexOf('function writePetData'));
  assert.ok(write.indexOf('rotatePetDataBackup();') <
    write.indexOf('fs.renameSync(tmp, DATA_FILE);'));
});

test('r48 save: async flush cannot clear dirty for a newer write', () => {
  const storage = read('web/engine/storage.js');
  assert.match(storage, /let writeGen = 0;/);
  assert.match(storage, /const gen = writeGen;/);
  assert.match(storage, /if \(writeGen === gen\) dirty = false;/);
  assert.match(storage, /writeGen \+= 1;/);
});

test('r48 hot-update: sync flush before reload + local fallback channel', () => {
  const hot = read('web/engine/hot-update.js');
  assert.match(hot, /host\.storage\.flushSync\(\)/);
  assert.ok(hot.indexOf('flushSync') < hot.indexOf('host.storage.flush()'),
    'sync flush preferred');
  const main = read('main.js');
  assert.match(main, /ipcMain\.on\('load-local-fallback'/);
  assert.match(main, /if \(currentMode !== 'remote'\) return;/);
  assert.match(read('preload.js'), /loadLocalFallback:/);
  const app = read('web/app.js');
  assert.match(app, /window\.desktopPet\.loadLocalFallback\(\)/);
  // Old shells without the channel still get the error banner.
  assert.match(app, /typeof window\.desktopPet\.loadLocalFallback === 'function'/);
});

test('r48 idle: gradients cached', () => {
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /function getGlowSprite\(key, stops\)/);
  // No per-frame gradient construction left in the three glow sites.
  assert.doesNotMatch(engine, /createRadialGradient\(lx, ly/);
  assert.doesNotMatch(engine, /createRadialGradient\(x, y - 30/);
  assert.doesNotMatch(engine, /createRadialGradient\(px, py/);
});

test('r48 i18n: shell status line pattern in en+de, parity kept', () => {
  const en = require(path.join(root, 'web/data/i18n-en.js'));
  const de = require(path.join(root, 'web/data/i18n-de.js'));
  assert.equal(en.PATTERNS.length, de.PATTERNS.length);
  const apply = (patterns, text) => {
    for (const p of patterns) {
      const m = text.match(p.re);
      if (m) return typeof p.to === 'function' ? p.to(text, m) : text.replace(p.re, p.to);
    }
    return text;
  };
  assert.equal(apply(en.PATTERNS, '外壳 v1.2.0 · 本地离线'),
    'Shell v1.2.0 · Local / offline');
  assert.equal(apply(en.PATTERNS, '外壳 v1.2.0 · 云端热更'),
    'Shell v1.2.0 · Cloud hot update');
  assert.equal(apply(de.PATTERNS, '外壳 v1.2.0 · 本地离线'),
    'Shell v1.2.0 · Lokal offline');
  assert.equal(apply(de.PATTERNS, '外壳 v1.2.0 · 云端热更'),
    'Shell v1.2.0 · Cloud-Hot-Update');
});

test('r48 css: reduced-motion kills pill animation (r17 regression)', () => {
  const css = read('web/css/style.css');
  const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /animation: none/);
  assert.match(reduced, /transition: none/);
});
