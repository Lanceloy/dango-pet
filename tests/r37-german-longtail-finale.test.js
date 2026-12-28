// R37: German long-tail finale — the last 188 English-covered strings
// (dictionary 987 -> 1179; English 1182). Harvest rule: every English
// dictionary key appearing verbatim anywhere in web JS (outside the
// character packs) must have a German entry, so German mode cannot
// silently fall back to Chinese on covered UI again.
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

function webJsFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!p.includes('characters')) out.push(...webJsFiles(p));
    } else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

test('r37 harvest: every English-covered web string is German', () => {
  const corpus = webJsFiles(path.join(root, 'web'))
    .map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  let harvested = 0;
  for (const k of Object.keys(enDict.DICT)) {
    if (k.length >= 2 && corpus.includes(k)) {
      harvested += 1;
      assert.ok(deDict.DICT[k], 'missing German: ' + k.slice(0, 32));
      assert.ok(noCjk(deDict.DICT[k]), 'CJK value: ' + k.slice(0, 32));
    }
  }
  assert.ok(harvested >= 1166, 'harvest sanity: ' + harvested);
});

test('r37 dictionary integrity: 1202 entries, subset of English', () => {
  assert.equal(Object.keys(deDict.DICT).length, 1202);
  assert.equal(Object.keys(enDict.DICT).length, 1205);
  assert.equal(deDict.PATTERNS.length, 112);
  for (const [k, v] of Object.entries(deDict.DICT)) {
    assert.ok(k in enDict.DICT, 'de key drifted: ' + k.slice(0, 24));
    assert.ok(noCjk(v), 'CJK value for ' + k.slice(0, 24));
    assert.ok(v.trim().length > 0, 'empty value ' + k.slice(0, 24));
    assert.ok(!v.includes('Werkzeugkiste'), 'terminology drift: ' + v);
    assert.ok(!v.includes('Sticker-Rand'), 'terminology drift: ' + v);
    assert.ok(!v.includes('Steckbrief-Modus'), 'terminology drift: ' + v);
  }
});

test('r37 docs/changelog state the finale honestly', () => {
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  const item = items[items.length - 10]; // R38 appended after
  assert.match(item.zh, /德语长尾收尾/);
  assert.match(item.zh, /987→1175/);
  assert.match(item.zh, /仅用户自填内容与未覆盖的动态文本/);
  const page = read('docs/changelog.html');
  assert.ok(page.includes(item.zh), 'docs changelog mirrors zh verbatim');
  assert.ok(page.includes(item.en), 'docs changelog mirrors en verbatim');
  assert.match(read('README.md'), /1202 条词典\+112 条动态模式/);
  assert.match(read('README.md'), /英文已覆盖字符串全覆盖/);
  assert.match(read('MODULES.md'), /1202 条/);
});
