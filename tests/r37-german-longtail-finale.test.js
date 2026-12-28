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
  assert.ok(harvested >= 300, // R81 dead purge: harvested tracks live chrome keys only
     'harvest sanity: ' + harvested);
});

test('r37 dictionary integrity: 346 entries, subset of English', () => {
  assert.equal(Object.keys(deDict.DICT).length, 346);
  assert.equal(Object.keys(enDict.DICT).length, 346);
  assert.equal(deDict.PATTERNS.length, 26);
  for (const [k, v] of Object.entries(deDict.DICT)) {
    assert.ok(k in enDict.DICT, 'de key drifted: ' + k.slice(0, 24));
    assert.ok(noCjk(v), 'CJK value for ' + k.slice(0, 24));
    assert.ok(v.trim().length > 0, 'empty value ' + k.slice(0, 24));
    assert.ok(!v.includes('Werkzeugkiste'), 'terminology drift: ' + v);
    assert.ok(!v.includes('Sticker-Rand'), 'terminology drift: ' + v);
    assert.ok(!v.includes('Steckbrief-Modus'), 'terminology drift: ' + v);
  }
});


test('r37 docs/changelog mirror + dictionary counts honest after cut', () => {
  const commerce = require('../web/engine/release-info.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  const page = read('docs/changelog.html');
  for (const item of items) assert.ok(page.includes(item.zh), 'docs mirrors: ' + item.zh.slice(0, 20));
  assert.match(read('README.md'), /346 条.*界面词典 \+ 26 条动态模式/);
  assert.match(read('MODULES.md'), /346 条/);
});
