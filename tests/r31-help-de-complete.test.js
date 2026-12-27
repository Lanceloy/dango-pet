'use strict';
// R31: German help completion — tools/share/pro chapters (17 entries)
// plus the static quick play guide in index.html (18 lines). All seven
// help chapters (35 entries) now cover zh/en/de; dictionary 601 -> 668.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const firstRun = require('../web/engine/first-run.js');
const i18n = require('../web/engine/i18n.js');
const enDict = require('../web/data/i18n-en.js');
const deDict = require('../web/data/i18n-de.js');

const CJK = /[㐀-鿿]/;
const noCjk = (s) => !CJK.test(String(s).replace(/中文/g, ''));
const t = (s) => i18n.translateText(s, deDict.DICT, deDict.PATTERNS);

test('r31 help: all 7 chapters / 35 entries German title+body', () => {
  assert.equal(firstRun.HELP_SECTIONS.length, 7);
  let total = 0;
  const counts = {};
  for (const section of firstRun.HELP_SECTIONS) {
    counts[section.id] = section.items.length;
    assert.ok(deDict.DICT[section.title], 'section ' + section.id);
    assert.ok(noCjk(deDict.DICT[section.title]), 'section CJK ' + section.id);
    for (const item of section.items) {
      total += 1;
      const title = deDict.DICT[item.title];
      const body = deDict.DICT[item.body];
      assert.ok(title && noCjk(title), 'title ' + item.title);
      assert.ok(body && noCjk(body), 'body ' + item.title);
      assert.ok(body.length > 40, 'body too short ' + item.title);
      assert.ok(enDict.DICT[item.title] && enDict.DICT[item.body],
        'english mirror ' + item.title);
    }
  }
  assert.equal(total, 35);
  assert.deepEqual(counts,
    { start: 3, play: 6, town: 6, tools: 10, share: 3, pro: 4, privacy: 3 });
});

test('r31 help facts survive translation (keys, numbers, promises)', () => {
  const byTitle = {};
  for (const s of firstRun.HELP_SECTIONS) {
    for (const it of s.items) byTitle[it.title] = deDict.DICT[it.body];
  }
  assert.match(byTitle['自定义快捷键'], /Alt\+T/);
  assert.match(byTitle['自定义快捷键'], /Alt\+S/);
  assert.match(byTitle['自定义快捷键'], /gelten global/); // R44: core three global by default
  assert.match(byTitle['存档备份与恢复'], /Prüfsumme/);
  assert.match(byTitle['存档备份与恢复'], /keinerlei Zugangsdaten/);
  assert.match(byTitle['像素音效（默认关）'], /^18 /);
  assert.match(byTitle['免费版和 Pro 有什么区别'], /¥18–30/);
  assert.match(byTitle['免费版和 Pro 有什么区别'], /endgültige Preis steht noch nicht fest/);
  assert.match(byTitle['免费试用 Pro 7 天'], /ohne Konto, ohne Karte, komplett offline/);
  assert.match(byTitle['激活与解绑'], /14 Tage Offline/);
  assert.match(byTitle['电报站'], /127\.0\.0\.1/);
  assert.match(byTitle['系统托盘与多显示器'], /250%\/300%/);
  assert.match(byTitle['英文/德语界面与屏幕阅读器播报'], /alle sieben Hilfekapitel/);
  assert.doesNotMatch(byTitle['英文/德语界面与屏幕阅读器播报'], /bleiben vorerst auf Chinesisch/);
});

test('r31 static quick guide: every index.html fragment German', () => {
  const html = read('web/index.html');
  const lis = [...html.matchAll(/<li>(.*?)<\/li>/gs)].map((m) => m[1]);
  assert.equal(lis.length, 18);
  let fragments = 0;
  for (const li of lis) {
    for (const part of li.split(/<[^>]+>/).filter(Boolean)) {
      fragments += 1;
      assert.ok(part in enDict.DICT, 'en fragment ' + part.slice(0, 24));
      const de = deDict.DICT[part];
      assert.ok(de && noCjk(de), 'de fragment ' + part.slice(0, 24));
      // DOM translator sees these exact text nodes; round-trip stable.
      assert.equal(t(part), de);
      assert.equal(t(de), de);
    }
  }
  assert.equal(fragments, 36);
  assert.match(html, /帮助中心七章与快捷指南/);
  assert.doesNotMatch(html, /帮助核心章/);
});

test('r31 audit: starter-task card strings German', () => {
  for (const task of firstRun.STARTER_TASKS) {
    assert.ok(deDict.DICT[task.title] && noCjk(deDict.DICT[task.title]), task.title);
    assert.ok(deDict.DICT[task.hint] && noCjk(deDict.DICT[task.hint]), task.hint);
  }
});

test('r31 dictionary integrity: 1194 entries, subset of English, no CJK values', () => {
  assert.equal(Object.keys(deDict.DICT).length, 1194);
  assert.equal(deDict.PATTERNS.length, 112);
  for (const [k, v] of Object.entries(deDict.DICT)) {
    assert.ok(k in enDict.DICT, 'de key drifted: ' + k.slice(0, 24));
    assert.ok(noCjk(v), 'CJK value for ' + k.slice(0, 24));
    assert.ok(v.trim().length > 0, 'empty value ' + k.slice(0, 24));
  }
});

test('r31 docs/help/changelog state the completed German help honestly', () => {
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  assert.equal(items.length, 31); // R42 appended click-through fix // R35 +1
  const item = items[items.length - 11]; // R35 appended after
  assert.match(item.zh, /德语帮助补全/);
  assert.match(item.zh, /601→668/);
  assert.match(item.zh, /长尾字符串仍可能回退中文/);
  const page = read('docs/changelog.html');
  assert.ok(page.includes(item.zh), 'docs changelog mirrors zh verbatim');
  assert.ok(page.includes(item.en), 'docs changelog mirrors en verbatim');
  const readme = read('README.md');
  assert.match(readme, /1194 条词典\+112 条动态模式/);
  assert.match(readme, /帮助中心七章长文与快捷玩法指南/);
  assert.doesNotMatch(readme, /三章长文仍为中文/);
  const help = read('web/engine/first-run.js');
  assert.match(help, /帮助中心七章长文与快捷玩法指南也已全部德语/);
  assert.doesNotMatch(help, /三章长文仍为中文/);
  const modules = read('MODULES.md');
  assert.match(modules, /1194 条/);
  assert.doesNotMatch(modules, /三章长文仍中文/);
});
