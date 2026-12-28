'use strict';
// R12 full audit regression: security (hot-update fetch caps/deadline,
// a11y (tab semantics/keyboard, Escape layers),
// anti-slop (bond/skill tokenized), consistency (unique tab order).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('r65 security: telegraph shell deleted with the game layer', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'status-hook-server.js')),
    'status-hook-server.js deleted');
  for (const f of ['main.js', 'preload.js', 'package.json']) {
    assert.ok(!read(f).includes('status-hook'), f + ' has no status-hook wiring');
    assert.ok(!read(f).includes('statusGetRuntime'), f + ' has no status bridges');
  }
});

test('r12 security: hot-update fetches are size-capped with an overall manifest deadline', () => {
  const main = read('main.js');
  assert.match(main, /readBodyCapped/);
  assert.match(main, /FETCH_CAP_HTML_BYTES = 512 \* 1024/);
  assert.match(main, /FETCH_CAP_MANIFEST_BYTES = 256 \* 1024/);
  assert.match(main, /FETCH_CAP_FILE_BYTES = 4 \* 1024 \* 1024/);
  assert.match(main, /getReader\(\)/, 'streaming cap, not post-buffer check only');
  assert.match(main, /overall deadline/, 'manifest verification bounded in total');
  assert.ok(!/await res\.text\(\)/.test(main), 'no uncapped res.text() in main');
  assert.ok(!/await res\.arrayBuffer\(\)\)/.test(main.replace('Buffer.from(await res.arrayBuffer())', '')),
    'arrayBuffer only inside capped fallback');
  // Renderer-triggered reload loop guard.
  assert.match(main, /LOAD_MIN_INTERVAL_MS = 3000/);
  // Renderer-side manifest poll capped too (R32: moved to hot-update.js).
  const engine = read('web/engine/hot-update.js');
  assert.match(engine, /rawText\.length > 256 \* 1024/);
});

test('r12 security: storage init strips prototype-pollution keys from loaded data', () => {
  const storage = read('web/engine/storage.js');
  assert.match(storage, /'__proto__', 'constructor', 'prototype'/);
  const idxStrip = storage.indexOf('delete loadedData[k]');
  const idxAssign = storage.indexOf('Object.assign({}, loadedData, pendingWrites)');
  assert.ok(idxStrip > 0 && idxStrip < idxAssign, 'strip happens before merge');
});

test('r12 a11y: toolbox tabs expose tablist semantics and arrow-key navigation', () => {
  const registry = read('web/tools/registry.js');
  assert.match(registry, /setAttribute\('role', 'tablist'\)/);
  assert.match(registry, /setAttribute\('role', 'tab'\)/);
  assert.match(registry, /setAttribute\('role', 'tabpanel'\)/);
  assert.match(registry, /aria-selected/);
  assert.match(registry, /aria-controls/);
  assert.match(registry, /aria-labelledby/);
  assert.match(registry, /ArrowRight/);
  assert.match(registry, /ArrowLeft/);
  assert.match(registry, /tabIndex = -1/, 'roving tabindex');
});

test('r12 a11y: Escape closes help overlay then panel; dialog/region roles present', () => {
  const app = read('web/app.js');
  assert.match(app, /e\.key !== 'Escape'/);
  assert.match(app, /helpOverlay\.classList\.add\('hidden'\)/);
  const index = read('web/index.html');
  assert.match(index, /id="help-overlay"[^>]*role="dialog"/);
  assert.match(index, /id="toolbox-panel"[^>]*role="region"/);
});

test('r12 ux: four tool orders are unique 1..4 in the shipped visual sequence', () => {
  const files = ['pomodoro', 'water', 'todo', 'wardrobe'];
  const orders = files.map((f) => {
    const m = read(`web/tools/${f}.js`).match(/order: (\d+),/);
    assert.ok(m, `${f} declares order`);
    return Number(m[1]);
  });
  assert.deepEqual(orders, [1, 2, 3, 4]);
});

test('r12 anti-slop: no pink-purple gradient remains; skill/lock/tuner CSS deleted', () => {
  const css = read('web/css/style.css');
  for (const slop of ['#fff0f6', '#f8ebff', '#e91e63', '#9c27b0', '#5e1a4a']) {
    assert.ok(!css.toLowerCase().includes(slop), `legacy slop colour ${slop} gone`);
  }
  assert.ok(!css.includes('.skill-hint'), 'thunderbolt skill box CSS deleted');
  assert.ok(!css.includes('.char-card.locked'), 'Pro lock card CSS deleted');
  assert.ok(!css.includes('.acc-tune'), 'accessory tuner CSS deleted');
  assert.ok(!css.includes('#faf3ea'), 'locked-card light slab gone');
  assert.ok(!css.includes('#ffe8c8'), 'dropzone/advanced light slab gone');
});

test('r12 contrast: effective day/night text token pairs stay >= 4.5:1', () => {
  const lum = (h) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const cr = (a, b) => {
    const [hi, lo] = [Math.max(lum(a), lum(b)), Math.min(lum(a), lum(b))];
    return (hi + 0.05) / (lo + 0.05);
  };
  const pairs = [
    ['#6E5241', '#F7EEDD'], ['#6E5241', '#EFE3CD'], ['#9B3F2C', '#F7EEDD'],
    ['#9B4A1F', '#F7EEDD'], ['#2B1D15', '#E08A4C'], ['#2B1D15', '#7A9B6D'],
    ['#F7EEDD', '#3E4A6B'], ['#C8BDA9', '#252C3F'], ['#C8BDA9', '#313A54'],
    ['#E38A76', '#252C3F'], ['#F2B078', '#252C3F']
  ];
  for (const [fg, bg] of pairs) {
    assert.ok(cr(fg, bg) >= 4.5, `${fg} on ${bg} = ${cr(fg, bg).toFixed(2)}`);
  }
  // And the tokens in the stylesheet still carry those values.
  const css = read('web/css/style.css');
  for (const hex of ['#6E5241', '#9B3F2C', '#C8BDA9', '#E38A76']) {
    assert.ok(css.includes(hex), `token ${hex} present`);
  }
});
