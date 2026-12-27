// R35: German long-tail part one — wardrobe preferences, settings/save
// care and importer strings (176 entries, dictionary 668 -> 844).
// Harvest rule: every English-dictionary key that appears verbatim in
// those three tool files must have a German entry, so the pages cannot
// silently fall back to Chinese in German mode again.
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

const FILES = [
  'web/tools/wardrobe.js',
  'web/tools/settings-care.js',
  'web/tools/importer.js',
];

test('r35 harvest: wardrobe/settings/importer keys all German', () => {
  let harvested = 0;
  for (const f of FILES) {
    const src = read(f);
    for (const k of Object.keys(enDict.DICT)) {
      if (k.length >= 2 && src.includes(k)) {
        harvested += 1;
        assert.ok(deDict.DICT[k], f + ' missing German: ' + k.slice(0, 32));
        assert.ok(noCjk(deDict.DICT[k]), f + ' CJK value: ' + k.slice(0, 32));
      }
    }
  }
  assert.ok(harvested >= 176, 'harvest sanity: ' + harvested);
});

test('r35 dictionary integrity: 1194 entries, subset of English', () => {
  assert.equal(Object.keys(deDict.DICT).length, 1194);
  assert.equal(deDict.PATTERNS.length, 112);
  for (const [k, v] of Object.entries(deDict.DICT)) {
    assert.ok(k in enDict.DICT, 'de key drifted: ' + k.slice(0, 24));
    assert.ok(noCjk(v), 'CJK value for ' + k.slice(0, 24));
    assert.ok(v.trim().length > 0, 'empty value ' + k.slice(0, 24));
  }
});

test('r35 terminology: no Sticker-Rand / Werkzeugkiste drift', () => {
  for (const v of Object.values(deDict.DICT)) {
    assert.ok(!v.includes('Sticker-Rand'), v);
    assert.ok(!v.includes('Werkzeugkiste'), v);
    assert.ok(!v.includes('Haustierpaket'), v);
    assert.ok(!v.includes('Desktop-Haustier'), v);
  }
});

test('r35 docs/changelog state the long-tail honestly', () => {
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  const item = items[items.length - 10]; // R36 appended after
  assert.match(item.zh, /德语长尾补全一/);
  assert.match(item.zh, /668→844/);
  assert.match(item.zh, /电报站\/搭档\/通缉页长尾仍待补/);
  const page = read('docs/changelog.html');
  assert.ok(page.includes(item.zh), 'docs changelog mirrors zh verbatim');
  assert.ok(page.includes(item.en), 'docs changelog mirrors en verbatim');
  assert.match(read('README.md'), /1194 条词典\+112 条动态模式/);
  assert.match(read('README.md'), /换装偏好\/设置存档\/导入页\/电报站\/搭档驿站\/通缉恶作剧\/Pro价值页\/快捷键\/剧目名长尾/); // R36 extended
  assert.match(read('MODULES.md'), /1194 条/);
  assert.match(read('web/tools/wardrobe.js'), /换装\/设置\/导入页与全内容台词/);
});
