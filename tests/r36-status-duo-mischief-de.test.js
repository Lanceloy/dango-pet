// R36: German long-tail part two — telegraph station, duo station and
// mischief strings (143 entries, dictionary 844 -> 987). Harvest rule:
// every English-dictionary key appearing verbatim in those three tool
// files must have a German entry.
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
  'web/tools/status-hook.js',
  'web/tools/duo-station.js',
  'web/tools/mischief.js',
];

test('r36 harvest: status/duo/mischief keys all German', () => {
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
  assert.ok(harvested >= 143, 'harvest sanity: ' + harvested);
});

test('r36 privacy wording stays precise in German', () => {
  const notice = deDict.DICT['只在本机 127.0.0.1 收推送，不连公网、不上传；不读屏幕、不读窗口标题、不读键盘内容、不读你的文件；开关默认关，随时可关；事件记录只存本机，最多100条/7天，可一键清空。'];
  assert.match(notice, /127\.0\.0\.1/);
  assert.match(notice, /kein Internet, kein Upload/);
  assert.match(notice, /100 Einträge \/ 7 Tage/);
  const rule = deDict.DICT['绝不抢真光标、不动你的窗口和文件；假光标只是系绳的卡通道具。'];
  assert.match(rule, /nie deinen echten Cursor/);
});

test('r36 dictionary integrity: 1202 entries, subset of English', () => {
  assert.equal(Object.keys(deDict.DICT).length, 1202);
  assert.equal(deDict.PATTERNS.length, 112);
  for (const [k, v] of Object.entries(deDict.DICT)) {
    assert.ok(k in enDict.DICT, 'de key drifted: ' + k.slice(0, 24));
    assert.ok(noCjk(v), 'CJK value for ' + k.slice(0, 24));
    assert.ok(v.trim().length > 0, 'empty value ' + k.slice(0, 24));
  }
});

test('r36 docs/changelog state the long-tail honestly', () => {
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  const item = items[items.length - 11]; // R37 appended after
  assert.match(item.zh, /德语长尾补全二/);
  assert.match(item.zh, /844→987/);
  assert.match(item.zh, /其余长尾.*仍待补/);
  const page = read('docs/changelog.html');
  assert.ok(page.includes(item.zh), 'docs changelog mirrors zh verbatim');
  assert.ok(page.includes(item.en), 'docs changelog mirrors en verbatim');
  assert.match(read('README.md'), /1202 条词典\+112 条动态模式/);
  assert.match(read('README.md'), /电报站\/搭档驿站\/通缉恶作剧\/Pro价值页\/快捷键\/剧目名长尾/);
  assert.match(read('MODULES.md'), /1202 条/);
});
