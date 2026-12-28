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
  assert.equal(enDict.PATTERNS.length, 112); // R48 +1 shell status
  assert.equal(deDict.PATTERNS.length, 112);
  const deSrc = new Set(deDict.PATTERNS.map((p) => String(p.re)));
  for (const p of enDict.PATTERNS) {
    assert.ok(deSrc.has(String(p.re)), 'missing German pattern: ' + String(p.re));
  }
});

test('r38 dynamic strings render German', () => {
  assert.equal(t('3 位伙伴'), '3 Partner');
  assert.equal(t('Pro 试用中 · 还剩 7 天'), 'Pro-Test · noch 7 Tag(e)');
  assert.equal(t('试用中 · 还剩 2 天'), 'Testphase · noch 2 Tag(e)');
  assert.equal(t('1 位可选'), '1 verfügbar');
  assert.equal(t('今天已演 2 出 · 累计 9 出 · 被你赶走 1 次'),
    'Heute 2 Szenen · 9 gesamt · 1× von dir verscheucht');
  assert.equal(t('串门中 · 剩 12 分 30 秒'), 'Zu Besuch · noch 12 Min. 30 Sek.');
  assert.equal(t('安静勿扰：开'), 'Ruhemodus: An');
  assert.equal(t('屏幕阅读器播报: 关'), 'Screenreader-Ansagen: Aus');
  assert.ok(noCjk(t('主宠：牛仔小熊猫')));
  assert.ok(noCjk(t('开演啦：「偷帽子」')));
  assert.ok(noCjk(t('今日小镇：冬季 · 多云（本地推导，非实时）；安静勿扰与减少动态效果时自动抑制')));
  assert.ok(noCjk(t('开关工具箱，当前 Alt+T，点击改绑')));
  assert.ok(noCjk(t('Bond Lv.2 · 巡逻副手')));
});

test('r38 docs/changelog state the parity honestly', () => {
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  const item = items[items.length - 9];
  assert.match(item.zh, /德语动态模式补齐/);
  assert.match(item.zh, /46→100/);
  assert.match(item.zh, /剩余中文仅用户自填内容/);
  const page = read('docs/changelog.html');
  assert.ok(page.includes(item.zh), 'docs changelog mirrors zh verbatim');
  assert.ok(page.includes(item.en), 'docs changelog mirrors en verbatim');
  assert.match(read('README.md'), /1202 条词典\+112 条动态模式/);
  assert.match(read('MODULES.md'), /112 条模式规则/);
});
