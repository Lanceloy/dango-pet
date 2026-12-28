// R38: German dynamic patterns parity — 54 patterns added (46 -> 100),
// matching English pattern-for-pattern so dynamic strings (trial days,
// counts, prefixes, countdowns) stop falling back to Chinese.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const deDict = require('../web/data/i18n-de.js');
const enDict = require('../web/data/i18n-en.js');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const noCjk = (s) => !/[\u4e00-\u9fff]/.test(s.replace(/中文/g, ''));

function applyPatterns(patterns, dict, text) {
  for (const p of patterns) {
    const m = text.match(p.re);
    if (!m) continue;
    if (typeof p.to === 'function') {
      const out = p.to(null, m);
      if (out != null) return out;
    } else {
      return text.replace(p.re, p.to);
    }
  }
  return dict[text] || text;
}
const t = (s) => applyPatterns(deDict.PATTERNS, deDict.DICT, s);

test('r38 parity: every English pattern has a German twin', () => {
  assert.equal(enDict.PATTERNS.length, 26); // paid/import patterns cut 2026-12-28
  assert.equal(deDict.PATTERNS.length, 26);
  const deSrc = new Set(deDict.PATTERNS.map((p) => String(p.re)));
  for (const p of enDict.PATTERNS) {
    assert.ok(deSrc.has(String(p.re)), 'missing German pattern: ' + String(p.re));
  }
});

test('r38 dynamic strings render German', () => {
  assert.equal(t('3 位伙伴'), '3 Partner');
  assert.equal(t('3 / 8 杯'), '3 / 8 Gläser'); // R81: live pattern fixture (dead templates purged)
  assert.equal(t('安静勿扰：开'), 'Ruhemodus: An');
  assert.equal(t('屏幕阅读器播报: 关'), 'Screenreader-Ansagen: Aus');
  assert.ok(noCjk(t('开关工具箱，当前 Alt+T，点击改绑')));
});


test('r38 docs/changelog mirror + pattern counts honest after cut', () => {
  const commerce = require('../web/engine/release-info.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  const page = read('docs/changelog.html');
  for (const item of items) assert.ok(page.includes(item.zh), 'docs mirrors: ' + item.zh.slice(0, 20));
  assert.match(read('README.md'), /346 条.*界面词典 \+ 26 条动态模式/);
  assert.match(read('MODULES.md'), /26 条模式规则/);
});
