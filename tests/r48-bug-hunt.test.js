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
  for (const id of ['ceremony-overlay', 'help-overlay', 'update-banner',
    'storage-error-toast', 'startup-error-banner', 'loop-fatal-banner']) {
    assert.ok(engine.includes("'" + id + "'"), id + ' in INTERACTIVE_UI_IDS');
  }
  assert.match(engine, /const uiNodes = \[pillBtn, panel, ctxMenu, thunderboltHud,/);
  // Display-only fixed surfaces must never eat clicks.
  for (const sel of ['#speech-bubble', '#duo-bubble']) {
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
    assert.ok(engine.includes("'" + id + "'") || id === 'context-menu',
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

test('r48 import: header sniff rejects spoofed/bomb images pre-decode', () => {
  const importer = read('web/tools/importer.js');
  assert.match(importer, /function sniffImageHeader\(bytes\)/);
  assert.match(importer, /function headerDimsTooBig\(sniff\)/);
  // PNG IHDR, JPEG SOF walk, WebP VP8/VP8L/VP8X all covered.
  assert.match(importer, /bytes\[12\] === 0x49/);
  assert.match(importer, /marker === 0xc0 \|\| marker === 0xc1 \|\| marker === 0xc2/);
  assert.match(importer, /tag === 'VP8X'/);
  assert.match(importer, /tag === 'VP8L'/);
  // Direct import sniffs before decode and uses the sniffed type.
  assert.match(importer, /const sniff = sniffImageHeader\(new Uint8Array\(buf\)\);/);
  assert.match(importer, /new Blob\(\[buf\], \{ type: sniff\.type \}\)/);
  // Pack import sniffs the embedded image too.
  assert.match(importer, /packSniff = sniffImageHeader\(head\);/);
  // Encode failure no longer leaves loading stuck.
  assert.match(importer, /nextDataUrl = encodeNormalizedCanvas\(img\);\n          \} catch/);
});

test('r48 import sniff logic: real headers parse, spoofs reject', () => {
  const importer = read('web/tools/importer.js');
  const start = importer.indexOf('function sniffImageHeader');
  const end = importer.indexOf('function headerDimsTooBig');
  const sniff = new Function(importer.slice(start, end) +
    '; return sniffImageHeader;')();
  // Minimal PNG header 800x600.
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
    0x49, 0x48, 0x44, 0x52, 0, 0, 0x03, 0x20, 0, 0, 0x02, 0x58]);
  assert.deepEqual(sniff(png), { type: 'image/png', width: 800, height: 600 });
  // Bomb header 16000x16000 parses (caller rejects on dims).
  const bomb = Uint8Array.from(png);
  bomb.set([0, 0, 0x3e, 0x80], 16); bomb.set([0, 0, 0x3e, 0x80], 20);
  assert.equal(sniff(bomb).width, 16000);
  // SVG / GIF / exe renamed to .png: no magic match.
  assert.equal(sniff(new TextEncoder().encode('<svg onload=alert(1)>   ')), null);
  assert.equal(sniff(new TextEncoder().encode('GIF89a................')), null);
  assert.equal(sniff(new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0,
    4, 0, 0, 0, 0xff, 0xff, 0, 0])), null);
  assert.equal(sniff(new Uint8Array(0)), null);
  // JPEG SOF0 1024x768.
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16,
    0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
    0xff, 0xc0, 0, 17, 8, 0x03, 0x00, 0x04, 0x00, 3]);
  assert.deepEqual(sniff(jpg), { type: 'image/jpeg', width: 1024, height: 768 });
  // WebP VP8X 640x480 (stored minus one).
  const webp = new Uint8Array(30);
  webp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x58]);
  webp.set([0x7f, 0x02, 0], 24); webp.set([0xdf, 0x01, 0], 27);
  assert.deepEqual(sniff(webp), { type: 'image/webp', width: 640, height: 480 });
});

test('r48 duo/idle: props scale with pet, gradients cached', () => {
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /ctx\.scale\(userScale, userScale\);/);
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
