'use strict';
// R40: German landing page (docs/index.html full data-de), site.js trilingual
// with English fallback on not-yet-translated docs pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

function attrs(html, name) {
  return [...html.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map((m) => m[1]);
}

test('R40 landing page: every data-zh/data-en string has a German twin', () => {
  const page = read('docs/index.html');
  const zh = attrs(page, 'data-zh'); const en = attrs(page, 'data-en'); const de = attrs(page, 'data-de');
  assert.ok(zh.length >= 100, `landing strings harvested (${zh.length})`);
  assert.equal(en.length, zh.length);
  assert.equal(de.length, zh.length, 'German coverage is complete, not a subset');
  for (const v of de) {
    assert.ok(v.trim().length > 0, 'no empty German string');
    assert.ok(!/[\u4e00-\u9fff]/.test(v), `no CJK left in German: ${v.slice(0, 40)}`);
  }
  // Fact anchors survive translation: price band, trial, version, placeholders.
  const all = de.join('\n');
  for (const anchor of ['¥18–30', '7 Tage', 'v1.2.0', 'SHA-256', 'SmartScreen', 'Taskleiste', 'noch nicht im Verkauf', 'bald verfügbar']) {
    assert.ok(all.includes(anchor), `German page keeps ${anchor}`);
  }
  // Numbers per-string match the English source (no fact drift in translation).
  const nums = (s) => (s.match(/\d+(?:[./]\d+)?/g) || []).join(',');
  en.forEach((e, i) => assert.equal(nums(de[i]), nums(e), `numbers drift at string ${i}`));
});

test('R40 site.js: de locale, English fallback, German toasts; DE button on all docs pages', () => {
  const js = read('docs/assets/site.js');
  assert.match(js, /lang !== 'en' && lang !== 'de'/, 'stored de locale accepted');
  assert.match(js, /'de' \? 'de'/, 'html lang switches to de');
  assert.match(js, /if \(v == null && lang === 'de'\) v = el\.getAttribute\('data-en'\)/,
    'untranslated docs pages fall back to English, never blank/Chinese');
  assert.match(js, /Link kopiert/, 'German toast present');
  assert.match(js, /data-de', 'Link für deinen PC kopieren'/, 'mobile download label German');
  for (const page of ['docs/index.html', 'docs/changelog.html', 'docs/playground.html', 'docs/privacy.html']) {
    assert.ok(read(page).includes('data-lang-btn="de"'), `${page} has DE button`);
  }
});

test('R40 changelog states the German landing page honestly', () => {
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  const item = items[items.length - 7]; // R41 appended after
  assert.match(item.zh, /德语落地页/);
  assert.match(item.zh, /更新日志\/隐私\/演示墙.*英文|英文回退/, 'untranslated pages disclosed');
  const page = read('docs/changelog.html');
  assert.ok(page.includes(item.zh) && page.includes(item.en), 'docs changelog mirrors verbatim');
});
