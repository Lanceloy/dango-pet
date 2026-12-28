'use strict';
// R30: German shop/postcard completion + help-center core chapters.
// The shop catalog, postcard collection, badges, bond titles, stamp
// lines and offline reports join the German dictionary; town and
// post-office tab UI literals that English covers are now all German;
// help core chapters (start/play/town/privacy) are German long text
// while tools/share/pro stay Chinese — subset stated, locked here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const catalog = require('../web/engine/town-catalog.js');
const firstRun = require('../web/engine/first-run.js');
const i18n = require('../web/engine/i18n.js');
const enDict = require('../web/data/i18n-en.js');
const deDict = require('../web/data/i18n-de.js');

const CJK = /[㐀-鿿]/;
function collectStrings(v, out) {
  out = out || [];
  if (Array.isArray(v)) v.forEach((x) => collectStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => collectStrings(x, out));
  else if (typeof v === 'string') out.push(v);
  return out;
}
const t = (s) => i18n.translateText(s, deDict.DICT, deDict.PATTERNS);

test('r30 catalog: every English-covered catalog string is German', () => {
  const strings = [...new Set(collectStrings(catalog).filter((s) => CJK.test(s)))];
  const covered = strings.filter((s) => s in enDict.DICT);
  assert.ok(covered.length >= 138, 'catalog coverage surface shrank: ' + covered.length);
  for (const s of covered) {
    assert.ok(s in deDict.DICT, 'catalog string missing German: ' + s.slice(0, 30));
    assert.equal(CJK.test(deDict.DICT[s]), false, 'still CJK: ' + s.slice(0, 30));
  }
});

test('r30 shop/postcard specifics: foods, accessories, postcards, badges', () => {
  assert.equal(catalog.FOOD_CATALOG.length, 12);
  for (const f of catalog.FOOD_CATALOG) assert.ok(deDict.DICT[f.name], 'food ' + f.name);
  assert.equal(catalog.ACCESSORY_CATALOG.length, 16);
  for (const a of catalog.ACCESSORY_CATALOG) {
    assert.ok(deDict.DICT[a.name], 'accessory ' + a.name);
    assert.ok(deDict.DICT[a.desc], 'accessory desc ' + a.name);
  }
  assert.equal(catalog.POSTCARDS.length, 12);
  for (const p of catalog.POSTCARDS) {
    assert.ok(deDict.DICT[p.title], 'postcard ' + p.title);
    assert.ok(deDict.DICT[p.body].length > 60, 'postcard body ' + p.title);
  }
  assert.ok(deDict.DICT[catalog.THANKS_POSTCARD.title]);
  assert.ok(deDict.DICT[catalog.THANKS_POSTCARD.body]);
  assert.equal(catalog.BADGES.length, 8);
  for (const b of catalog.BADGES) {
    assert.ok(deDict.DICT[b.name], 'badge ' + b.name);
    assert.ok(deDict.DICT[b.desc], 'badge desc ' + b.name);
  }
  for (const lvl of catalog.BOND_LEVELS) assert.ok(deDict.DICT[lvl.title || lvl.name || lvl], 'bond title');
});

test('r30 town/post-office/help UI: English-covered strings all German', () => {
  // Substring harvest (quote-pairing regexes drift across code and
  // miss literals — audit catch): every English dictionary key that
  // appears in these sources must have a German entry.
  for (const file of ['web/tools/town.js', 'web/tools/post-office.js', 'web/tools/guide-ui.js']) {
    const src = read(file);
    const missing = Object.keys(enDict.DICT)
      .filter((k) => k.length >= 2 && src.includes(k) && !(k in deDict.DICT));
    assert.deepEqual(missing, [], file + ' German gaps');
  }
});

test('r30 help core chapters German (tools/share/pro completed in R31)', () => {
  const core = ['start', 'play', 'town', 'privacy'];
  let coreItems = 0;
  for (const section of firstRun.HELP_SECTIONS) {
    assert.ok(deDict.DICT[section.title], 'section title ' + section.id);
    for (const item of section.items) {
      if (core.includes(section.id)) {
        coreItems += 1;
        assert.ok(deDict.DICT[item.title], 'help title ' + item.title);
        const body = deDict.DICT[item.body];
        assert.ok(body && !CJK.test(body), 'help body ' + item.title);
        assert.ok(body.length > 40, 'help body too short ' + item.title);
      } else {
        // R31 completed these chapters; see r31 test for full lock.
        assert.ok(deDict.DICT[item.body], 'German body ' + item.title);
      }
    }
  }
  assert.equal(coreItems, 18);
  assert.equal(firstRun.HELP_SECTIONS.length, 7);
});

test('r30 dictionary integrity: 1202 entries after R37, keys subset of English', () => {
  assert.equal(Object.keys(deDict.DICT).length, 1202); // R31 +61
  assert.equal(deDict.PATTERNS.length, 112);
  for (const key of Object.keys(deDict.DICT)) {
    assert.ok(key in enDict.DICT, 'de key drifted: ' + key.slice(0, 24));
  }
  // Only intentional CJK value is the language name itself.
  const cjkValues = Object.entries(deDict.DICT)
    .filter(([, v]) => CJK.test(v.replace(/中文/g, ''))).map(([k]) => k);
  assert.deepEqual(cjkValues, []); // R31 help body keeps only the language name
});

test('r30 patterns: shop dynamics with name/title/stamp mapping', () => {
  assert.equal(t('买下了一份酒馆黄油饼干。'), 'Einmal Butterkekse aus der Taverne gekauft.');
  assert.equal(t('把「麦秆巡逻草帽」带回小镇啦。'), '„Patrouillen-Strohhut“ in die Stadt zurückgebracht.');
  assert.equal(t('亲密度 Lv.3 · 并肩搭档'), 'Bindung Lv.3 · Partner Seite an Seite');
  assert.equal(t('Lv.5 小镇守护者'), 'Lv.5 Beschützer der Stadt');
  assert.equal(t('Lv.5 未知称号'), 'Lv.5 未知称号'); // null fallthrough, no invention
  assert.equal(t('印章：摸鱼现行'), 'Stempel: Beim Faulenzen erwischt');
  assert.equal(t('74 · 平静值守'), '74 · Ruhig auf Wache');
  assert.equal(t('小镇 ★320 · 心情80 精力60 亲密Lv.2'),
    'Stadt ★320 · Stimmung 80 Energie 60 Bindung Lv.2');
  assert.equal(t('星星还差 45★，做会儿事慢慢攒'), 'Noch 45★ fehlen, sammle sie in deinem Tempo');
  assert.equal(t('存 3'), 'Besitz ×3');
  assert.equal(t('来信碎片 2/4'), 'Brief-Fragmente 2/4');
  assert.equal(t('铜·150★'), 'Bronze · 150★');
  assert.equal(t('三件小事 1/3'), 'Drei kleine Dinge 1/3');
  assert.equal(t('赏金：专注 25 分钟'), 'Belohnung: 25 Minuten Fokus');
  // German output is stable (no oscillation back), whitespace preserved.
  assert.equal(t('  Butterkekse aus der Taverne  '), '  Butterkekse aus der Taverne  ');
  assert.equal(t(' 水塔上的夕阳 '), ' Sonnenuntergang auf dem Wasserturm ');
});

test('r30 docs/help/changelog state the new German scope honestly', () => {
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  assert.equal(items.length, 33); // R42 appended click-through fix // R36 appended German long-tail two
  const item = items[items.length - 14];
  assert.match(item.zh, /商店与明信片说德语/);
  assert.match(item.zh, /工具箱\/分享与进阶\/Pro 三章仍为中文/);
  const page = read('docs/changelog.html');
  assert.ok(page.includes(item.zh), 'docs changelog mirrors zh verbatim');
  assert.ok(page.includes(item.en), 'docs changelog mirrors en verbatim');
  const readme = read('README.md');
  assert.match(readme, /1202 条词典\+112 条动态模式/); // R31
  assert.doesNotMatch(readme, /商店与帮助长文仍为中文/);
  const help = read('web/engine/first-run.js');
  assert.match(help, /商店目录、12 张明信片收藏/);
  assert.doesNotMatch(help, /商店与帮助长文仍为中文/);
  const modules = read('MODULES.md');
  assert.match(modules, /1202 条/); // R31
});
