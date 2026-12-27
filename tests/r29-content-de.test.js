'use strict';
// R29: German content completion (duo/mischief/season/feeding mirror of
// content-en.js + all 30 town letters in the i18n-de dictionary) and
// post-office preset dropdowns refreshing live on language switch.
// Parity is structural against the English pack (itself locked to the
// Chinese shapes by r27), so a wholesale German swap can never blank a
// voice; neutral never borrows a named character's lines.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const contentDe = require('../web/data/content-de.js');
const contentEn = require('../web/data/content-en.js');
const dialogueDe = require('../web/data/dialogue-de.js');
const catalog = require('../web/engine/town-catalog.js');
const enDict = require('../web/data/i18n-en.js');
const deDict = require('../web/data/i18n-de.js');
const duoEngine = require('../web/engine/duo-engine.js');
const misEngine = require('../web/engine/mischief-engine.js');
const duoZh = require('../web/data/duo-dialogue.js').lines;
const misZh = require('../web/data/mischief-dialogue.js').lines;
const duoScripts = require('../web/data/duo-scripts.js');

const CJK = /[㐀-鿿]/;
function collectStrings(v, out) {
  out = out || [];
  if (Array.isArray(v)) v.forEach((x) => collectStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => collectStrings(x, out));
  else if (typeof v === 'string') out.push(v);
  return out;
}
// Recursive shape: same keys, same array lengths, strings at leaves.
function assertShapeMirror(en, de, label) {
  if (Array.isArray(en)) {
    assert.ok(Array.isArray(de), label + ' not array');
    assert.equal(de.length, en.length, label + ' length');
    en.forEach((v, i) => assertShapeMirror(v, de[i], label + '[' + i + ']'));
  } else if (en && typeof en === 'object') {
    assert.ok(de && typeof de === 'object', label + ' not object');
    assert.deepEqual(Object.keys(de).sort(), Object.keys(en).sort(), label + ' keys');
    for (const k of Object.keys(en)) assertShapeMirror(en[k], de[k], label + '.' + k);
  } else if (typeof en === 'string') {
    assert.equal(typeof de, 'string', label + ' not string');
    assert.ok(de.trim().length > 0, label + ' empty');
  }
}

test('r29 content-de mirrors content-en shape exactly (duo/mischief/food)', () => {
  assert.equal(contentDe.locale, 'de');
  assertShapeMirror(contentEn.duoLines, contentDe.duoLines, 'duoLines');
  assertShapeMirror(contentEn.mischiefLines, contentDe.mischiefLines, 'mischiefLines');
  assertShapeMirror(contentEn.foodLines, contentDe.foodLines, 'foodLines');
  assert.equal(Object.keys(contentDe.duoLines.skits).length, 13);
  assert.equal(Object.keys(contentDe.mischiefLines.acts).length, 7);
  assert.equal(contentDe.mischiefLines.notes.length, 12);
  assert.equal(Object.keys(contentDe.foodLines.byId).length, 12);
});

test('r29 German lines carry no CJK and fit the speech bubble', () => {
  const all = collectStrings({
    duo: contentDe.duoLines, mis: contentDe.mischiefLines, food: contentDe.foodLines
  });
  assert.ok(all.length >= 500, 'content volume: ' + all.length);
  for (const line of all) {
    assert.equal(CJK.test(line), false, 'still CJK: ' + line);
    assert.ok(line.length <= 64, 'line too long: ' + line);
  }
  // Mischief validator (display-width caps incl. notes <= 48) passes.
  assert.deepEqual(misEngine.validateDialogue(contentDe.mischiefLines),
    { ok: true, errors: [] });
});

test('r29 neutral voice never borrows named-character lines', () => {
  const named = new Set();
  const neutral = [];
  (function walk(v, voice) {
    if (Array.isArray(v)) v.forEach((x) => walk(x, voice));
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        walk(x, ['tuanzi', 'juzi', 'neutral'].includes(k) ? k : voice);
      }
    } else if (typeof v === 'string') {
      if (voice === 'neutral') neutral.push(v);
      else if (voice) named.add(v);
    }
  })(contentDe.duoLines, null);
  assert.ok(neutral.length > 100);
  for (const line of neutral) assert.equal(named.has(line), false, line);
});

test('r29 season packs mirror English scenes with de_ ids and dailyCap', () => {
  for (const voice of ['tuanzi', 'juzi', 'neutral']) {
    const enScenes = contentEn.seasonPacks[voice].scenes;
    const dePack = contentDe.seasonPacks[voice];
    assert.equal(dePack.petId, voice);
    assert.deepEqual(Object.keys(dePack.scenes).sort(), Object.keys(enScenes).sort());
    for (const scene of Object.keys(enScenes)) {
      assert.equal(dePack.scenes[scene].length, enScenes[scene].length, voice + '.' + scene);
      dePack.scenes[scene].forEach((entry, i) => {
        assert.equal(entry.id, 'de_' + voice + '_' + scene + '_' + (i + 1));
        assert.equal(entry.dailyCap, 2);
        assert.equal(CJK.test(entry.text), false, entry.text);
      });
    }
  }
  // Merging German core + season scenes (host mergedLatinPacks shape)
  // yields core scenes plus the 18 seasonal scenes per voice.
  for (const voice of ['tuanzi', 'juzi', 'neutral']) {
    const core = Object.keys(dialogueDe.packs[voice].scenes).length;
    const season = Object.keys(contentDe.seasonPacks[voice].scenes).length;
    assert.equal(season, 18);
    assert.ok(core >= 19, voice + ' core scenes ' + core);
  }
});

test('r29 setLines: duo/mischief swap German live and restore Chinese', () => {
  const scripts = duoScripts.scripts || duoScripts;
  const duo = duoEngine.createDuoDirector({ scripts, lines: duoZh, rng: () => 0.5 });
  assert.equal(duo.setLines(contentDe.duoLines), true);
  assert.equal(duo.setLines(null), false);
  assert.equal(duo.setLines(duoZh), true);
  const mis = misEngine.createMischiefDirector({ lines: misZh, nowMs: Date.now() });
  assert.equal(mis.setLines(contentDe.mischiefLines), true);
  assert.equal(mis.setLines({ acts: null }), false);
  assert.equal(mis.setLines(misZh), true);
});

test('r29 town letters: all 30 in German dictionary, keys still subset of English', () => {
  assert.equal(catalog.DAILY_LETTERS.length, 30);
  for (const letter of catalog.DAILY_LETTERS) {
    const de = deDict.DICT[letter];
    assert.ok(de, 'letter missing German: ' + letter.slice(0, 16));
    assert.equal(CJK.test(de), false, 'letter still CJK: ' + de.slice(0, 40));
    assert.ok(de.length > 40, 'letter translation suspiciously short');
  }
  for (const key of Object.keys(deDict.DICT)) {
    assert.ok(key in enDict.DICT, 'de key drifted from en dict: ' + key.slice(0, 24));
  }
  assert.equal(Object.keys(deDict.DICT).length, 1175); // R30 +323, R31 +61
});

test('r29 wiring: index loads content-de, app swaps German content wholesale', () => {
  const index = read('web/index.html');
  const enAt = index.indexOf('data/content-en.js');
  const deAt = index.indexOf('data/content-de.js');
  assert.ok(enAt >= 0 && deAt > enAt, 'content-de loads after content-en');
  const app = read('web/app.js');
  assert.match(app, /contentDe: 'data\/content-de\.js'/);
  assert.match(app, /contentDe: \(\) => window\.PetApp && window\.PetApp\.contentDe/);
  assert.match(app, /mergedLatinPacks\(locale\)/);
  assert.match(app, /locale === 'de' \? window\.PetApp\.contentDe : null/);
  assert.doesNotMatch(app, /seasonal\/duo\/mischief content stays Chinese/);
});

test('r29 post-office presets refresh live on locale change, custom text kept', () => {
  const app = read('web/app.js');
  assert.match(app, /dango-locale-changed/);
  const post = read('web/tools/post-office.js');
  assert.match(post, /function refreshPresetOptions\(\)/);
  assert.match(post, /addEventListener\('dango-locale-changed', onLocaleChanged\)/);
  assert.match(post, /removeEventListener\('dango-locale-changed', onLocaleChanged\)/);
  // Presets map by index across locales; non-preset (user-typed) values
  // fall through unchanged.
  assert.match(post, /pack\[key\]\.indexOf\(value\)/);
  assert.match(post, /return value;/);
  for (const cls of ['post-caption-preset', 'post-reason-preset', 'post-stamp-preset']) {
    assert.ok(post.includes(cls), cls + ' selectable for refresh');
  }
  // onShow refreshes too (shells without CustomEvent), caption length
  // cap follows locale.
  assert.match(post, /this\.onShow = \(\) => \{\s*refreshPresetOptions\(\);/);
  assert.match(post, /input\.maxLength = uiLocale\(\) === 'zh' \? 36 : 72/);
});

test('r29 docs/help/changelog state the new German scope honestly', () => {
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG.flatMap((g) => g.items || []);
  const item = items[items.length - 11]; // R37 shifted
  assert.match(item.zh, /德语内容补全/);
  assert.match(item.zh, /商店与帮助长文仍为中文/);
  const page = read('docs/changelog.html');
  assert.ok(page.includes(item.zh), 'docs changelog mirrors zh verbatim');
  assert.ok(page.includes(item.en), 'docs changelog mirrors en verbatim');
  assert.equal(items.length, 29); // R42 appended click-through fix // R31
  const readme = read('README.md');
  assert.match(readme, /1175 条/); // R31
  assert.match(readme, /30 封小镇来信/);
  assert.doesNotMatch(readme, /双人戏、来信与商店仍为中文/);
  const help = read('web/engine/first-run.js');
  assert.match(help, /全内容台词（190 句核心池、双人戏、恶作剧/);
  assert.doesNotMatch(help, /双人戏、来信与商店仍为中文/);
  const modules = read('MODULES.md');
  assert.match(modules, /web\/data\/content-de\.js/);
});
