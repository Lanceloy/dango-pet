'use strict';
// R27: English content completion (duo/mischief/season/feeding/letters/
// catalog) + German core-interface subset. Parity is structural: the
// English pools must mirror the Chinese shapes exactly so wholesale
// locale swaps can never blank a voice, and the German dictionary keys
// must stay a subset of the English dictionary (no drift onto strings
// the UI no longer renders).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const i18n = require('../web/engine/i18n.js');
const contentEn = require('../web/data/content-en.js');
const duoZh = require('../web/data/duo-dialogue.js').lines;
const misZh = require('../web/data/mischief-dialogue.js').lines;
const seasonZh = require('../web/data/season-dialogue.js');
const catalog = require('../web/engine/town-catalog.js');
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
function assertVoiceParity(zhPool, enPool, label) {
  assert.deepEqual(Object.keys(enPool).sort(), Object.keys(zhPool).sort(), label + ' voices');
  for (const voice of Object.keys(zhPool)) {
    assert.equal(enPool[voice].length, zhPool[voice].length, label + '.' + voice + ' count');
    for (const line of enPool[voice]) {
      assert.equal(typeof line, 'string');
      assert.ok(line.trim().length > 0, label + ' empty line');
      assert.equal(CJK.test(line), false, label + ' still CJK: ' + line);
      assert.ok(line.length <= 56, label + ' line too long for bubble: ' + line);
    }
  }
}

test('r27 duo EN: full structural parity with zh (13 skits + poke/summon/dismiss/banter)', () => {
  const en = contentEn.duoLines;
  assert.deepEqual(Object.keys(en.skits).sort(), Object.keys(duoZh.skits).sort());
  let lines = 0;
  for (const skit of Object.keys(duoZh.skits)) {
    assert.deepEqual(Object.keys(en.skits[skit]).sort(),
      Object.keys(duoZh.skits[skit]).sort(), skit + ' beats');
    for (const beat of Object.keys(duoZh.skits[skit])) {
      assertVoiceParity(duoZh.skits[skit][beat], en.skits[skit][beat], skit + '.' + beat);
      lines += collectStrings(en.skits[skit][beat]).length;
    }
  }
  for (const key of ['poke', 'summon', 'dismiss']) {
    assertVoiceParity(duoZh[key], en[key], key);
    lines += collectStrings(en[key]).length;
  }
  assert.equal(en.banter.length, duoZh.banter.length);
  en.banter.forEach((pair, i) => {
    for (const side of ['a', 'b']) {
      assert.deepEqual(Object.keys(pair[side]).sort(),
        Object.keys(duoZh.banter[i][side]).sort(), 'banter' + i + side);
      for (const line of Object.values(pair[side])) {
        assert.equal(CJK.test(line), false, 'banter CJK: ' + line);
      }
    }
  });
  assert.ok(lines >= 290, 'duo EN line count ' + lines);
  // Neutral never borrows named-character identity (same iron rule).
  const neutral = [];
  for (const skit of Object.values(en.skits)) {
    for (const beat of Object.values(skit)) neutral.push(...beat.neutral);
  }
  neutral.push(...en.poke.neutral, ...en.summon.neutral, ...en.dismiss.neutral);
  for (const line of neutral) {
    assert.equal(/sheriff|juzi|tuanzi/i.test(line), false, 'neutral named: ' + line);
  }
  // Engine validator accepts the English pool against real scripts.
  const duoEngine = require('../web/engine/duo-engine.js');
  const scripts = require('../web/data/duo-scripts.js').scripts;
  assert.deepEqual(duoEngine.validateScripts(scripts, en), { ok: true, errors: [] });
});

test('r27 mischief EN: parity, validator passes, width cap still guards zh', () => {
  const en = contentEn.mischiefLines;
  assert.deepEqual(Object.keys(en.acts).sort(), Object.keys(misZh.acts).sort());
  for (const act of Object.keys(misZh.acts)) {
    for (const phase of Object.keys(misZh.acts[act])) {
      assertVoiceParity(misZh.acts[act][phase], en.acts[act][phase], act + '.' + phase);
    }
  }
  assertVoiceParity(misZh.shoo, en.shoo, 'shoo');
  assertVoiceParity(misZh.stop, en.stop, 'stop');
  assert.equal(en.notes.length, misZh.notes.length);
  for (const note of en.notes) {
    assert.equal(CJK.test(note), false, 'note CJK: ' + note);
    assert.ok(note.length <= 48, 'note too wide: ' + note);
  }
  const misEngine = require('../web/engine/mischief-engine.js');
  assert.deepEqual(misEngine.validateDialogue(en), { ok: true, errors: [] });
  assert.deepEqual(misEngine.validateDialogue(misZh), { ok: true, errors: [] });
  // Display-width cap: 29 CJK chars (58 units) still rejected, a natural
  // 50-char English line (50 units) accepted.
  const bad = JSON.parse(JSON.stringify(misZh));
  bad.acts.carry_orange.start.tuanzi[0] = '团'.repeat(29);
  assert.equal(misEngine.validateDialogue(bad).ok, false);
  const okEn = JSON.parse(JSON.stringify(en));
  okEn.acts.carry_orange.start.tuanzi[0] = 'x'.repeat(50);
  assert.equal(misEngine.validateDialogue(okEn).ok, true);
});

test('r27 season EN: scene parity and clean merge with core dialogue pool', () => {
  for (const voice of ['tuanzi', 'juzi', 'neutral']) {
    const zhScenes = seasonZh.packs[voice].scenes;
    const enScenes = contentEn.seasonPacks[voice].scenes;
    assert.deepEqual(Object.keys(enScenes).sort(), Object.keys(zhScenes).sort(), voice);
    for (const scene of Object.keys(zhScenes)) {
      assert.equal(enScenes[scene].length, zhScenes[scene].length, voice + '.' + scene);
      for (const item of enScenes[scene]) {
        assert.equal(CJK.test(item.text), false, 'season CJK: ' + item.text);
        assert.ok(item.id.startsWith('en_'), 'season id prefix');
      }
    }
  }
  const dialogueEn = require('../web/data/dialogue-en.js');
  const ids = new Set();
  for (const pack of [dialogueEn.packs, contentEn.seasonPacks]) {
    for (const voice of Object.values(pack)) {
      for (const scene of Object.values(voice.scenes)) {
        for (const item of scene) {
          assert.equal(ids.has(item.id), false, 'dup id ' + item.id);
          ids.add(item.id);
        }
      }
    }
  }
  assert.ok(ids.size >= 190 + 130, 'merged EN dialogue ids ' + ids.size);
});

test('r27 feeding EN: every food covered, town store swaps and restores', () => {
  for (const food of catalog.FOOD_CATALOG) {
    const entry = contentEn.foodLines.byId[food.id];
    assert.ok(entry && entry.cowboy && entry.cat, 'food lines ' + food.id);
    assert.equal(CJK.test(entry.cowboy + entry.cat), false);
  }
  const town = require('../web/engine/town-engine.js');
  const map = Object.create(null);
  const storage = {
    get: (k, fb) => (k in map ? map[k] : fb),
    set: (k, v) => { map[k] = v; }
  };
  map['town.wallet'] = { stars: 5000 };
  let nowMs = new Date(2026, 11, 27, 10, 0, 0).getTime();
  const store = town.createTownStore({
    storage, now: () => nowMs, rng: () => 0.5, getCharId: () => 'cowboy-panda'
  });
  store.buyItem('food', 'food_saloon_biscuit');
  store.buyItem('food', 'food_saloon_biscuit');
  store.buyItem('food', 'food_saloon_biscuit');
  assert.equal(store.setFoodLines(contentEn.foodLines), true);
  store.reserveFeed('food_saloon_biscuit');
  const enFeed = store.completeFeed('food_saloon_biscuit', 'cowboy-panda');
  assert.equal(enFeed.line, contentEn.foodLines.byId.food_saloon_biscuit.cowboy);
  // Immediate re-feed hits the full-belly line, also localized.
  const full = store.completeFeed('food_saloon_biscuit', 'cowboy-panda');
  assert.equal(full.line, contentEn.foodLines.full);
  // Clearing restores Chinese exactly.
  assert.equal(store.setFoodLines(null), false);
  nowMs += 31 * 60000;
  store.reserveFeed('food_saloon_biscuit');
  const zhFeed = store.completeFeed('food_saloon_biscuit', 'cowboy-panda');
  assert.equal(zhFeed.line, catalog.FOOD_BY_ID.food_saloon_biscuit.lineCowboy);
});

test('r27 rendered content EN: letters/postcards/badges/catalog 100% via dictionary', () => {
  const strings = [];
  strings.push(...catalog.DAILY_LETTERS);
  for (const c of catalog.POSTCARDS) strings.push(c.title, c.body);
  strings.push(catalog.THANKS_POSTCARD.title, catalog.THANKS_POSTCARD.body);
  for (const b of catalog.BADGES) strings.push(b.name, b.desc);
  for (const f of catalog.FOOD_CATALOG) strings.push(f.name);
  for (const a of catalog.ACCESSORY_CATALOG) strings.push(a.name, a.desc);
  for (const b of catalog.BOND_LEVELS) strings.push(b.title);
  for (const t of Object.values(catalog.BOUNTY_TIERS)) strings.push(t.label);
  strings.push(...catalog.STAMP_LINES, ...catalog.EMPTY_BOARD_LINES);
  for (const tier of Object.values(catalog.OFFLINE_REPORT_BODIES)) strings.push(...tier);
  strings.push(catalog.WEEKLY_PARCEL_BODY);
  for (const skit of require('../web/data/duo-scripts.js').scripts) strings.push(skit.title);
  for (const act of require('../web/engine/mischief-engine.js').ACTS) {
    strings.push(act.label, act.desc);
  }
  const cov = i18n.coverage(strings, enDict.DICT, enDict.PATTERNS);
  assert.equal(cov.ratio, 1, 'untranslated content: ' + cov.missed.slice(0, 3).join(' / '));
  assert.equal(i18n.translateText('小镇来信 · 第3天', enDict.DICT, enDict.PATTERNS),
    'Town Letter · Day 3');
  assert.equal(i18n.translateText('驿站补给包裹 · 第7天', enDict.DICT, enDict.PATTERNS),
    'Station Supply Parcel · Day 7');
  assert.ok(Object.keys(enDict.DICT).length >= 1090, 'en dict size');
});

test('r27 German subset: keys subset of EN, core surface present, values clean', () => {
  const deKeys = Object.keys(deDict.DICT);
  assert.ok(deKeys.length >= 240, 'de entries ' + deKeys.length);
  for (const k of deKeys) {
    assert.ok(k in enDict.DICT, 'de key not in en dict (drift): ' + k);
    const v = deDict.DICT[k];
    assert.equal(CJK.test(v.replace('中文', '')), false, 'de value CJK: ' + k + ' -> ' + v);
  }
  const core = ['工具箱', '日常', '陪伴', '进阶', '专注', '酒馆喝水', '待办',
    '换装', '小镇', '搭档', '通缉', '导入', '电报站', '邮局', '取消', '删除',
    '保存', '关闭', '安静勿扰', '语言: Deutsch', '屏幕阅读器播报: 关'];
  for (const s of core) {
    const out = i18n.translateText(s, deDict.DICT, deDict.PATTERNS);
    assert.notEqual(out, s, 'de core untranslated: ' + s);
  }
  assert.equal(i18n.translateText('小镇来信 · 第3天', deDict.DICT, deDict.PATTERNS),
    'Stadtbrief · Tag 3');
  assert.equal(i18n.translateText('语言: Deutsch', deDict.DICT, deDict.PATTERNS),
    'Sprache: Deutsch');
  // Honest subset overall (R31 completed help long text, but the
  // German dictionary still covers only part of the English surface).
  assert.ok(deKeys.length < Object.keys(enDict.DICT).length,
    'de must stay a subset');
});

test('r27 i18n: de normalization, cycle, html lang and title', () => {
  assert.deepEqual([...i18n.LOCALES], ['zh', 'en', 'de']);
  assert.equal(i18n.normalizeLocale('de'), 'de');
  assert.equal(i18n.normalizeLocale('de-DE'), 'de');
  assert.equal(i18n.normalizeLocale('Deutsch'), 'de');
  assert.equal(i18n.normalizeLocale('german'), 'de');
  assert.equal(i18n.HTML_LANG.de, 'de');
  assert.match(i18n.DOC_TITLE.de, /DangoPet/);
  assert.equal(i18n.nextLocale(i18n.nextLocale(i18n.nextLocale('zh'))), 'zh');
});

test('r27 DOM translator: zh->en->de->zh restores originals verbatim', () => {
  function textNode(v, parent) {
    return { nodeType: 3, nodeValue: v, parentElement: parent, childNodes: [] };
  }
  function el(children, attrs) {
    const node = {
      nodeType: 1, childNodes: children || [], parentElement: null,
      _attrs: attrs || {},
      hasAttribute: () => false,
      getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
      setAttribute(k, v) { this._attrs[k] = v; }
    };
    node.childNodes.forEach((c) => { c.parentElement = node; });
    return node;
  }
  const tab = textNode('专注');
  const letter = textNode(catalog.DAILY_LETTERS[0]);
  const rootEl = el([el([tab]), el([letter])], { title: '工具箱' });
  rootEl.childNodes.forEach((c) => { c.parentElement = rootEl; });
  const doc = {
    body: el([rootEl]),
    documentElement: {},
    title: '',
    querySelector: (sel) => (sel === '#toolbox-panel' ? rootEl : null),
    getElementById: () => null
  };
  rootEl.parentElement = doc.body;
  const tr = i18n.createDomTranslator(doc, {
    en: { dict: enDict.DICT, patterns: enDict.PATTERNS },
    de: { dict: deDict.DICT, patterns: deDict.PATTERNS }
  });
  tr.setLocale('en');
  assert.equal(tab.nodeValue, 'Focus');
  // Regression: repeated sweeps must be stable (the R26 restore branch
  // flipped every translated node back to Chinese on the next sweep).
  tr.sweep(); tr.sweep();
  assert.equal(tab.nodeValue, 'Focus', 'sweep oscillation regression');
  assert.equal(CJK.test(letter.nodeValue), false, 'letter translated in en');
  assert.equal(rootEl._attrs.title, 'Toolbox');
  assert.equal(doc.documentElement.lang, 'en');
  tr.setLocale('de');
  assert.equal(tab.nodeValue, 'Fokus', 'en->de re-translates from zh source');
  // R29: letters joined the German dictionary, so de shows German
  // (re-translated from the zh source, not stuck in English).
  assert.equal(letter.nodeValue, deDict.DICT[catalog.DAILY_LETTERS[0]],
    'de letter translated from zh source');
  assert.equal(rootEl._attrs.title, 'Werkzeugkasten');
  assert.equal(doc.documentElement.lang, 'de');
  tr.setLocale('zh');
  assert.equal(tab.nodeValue, '专注');
  assert.equal(letter.nodeValue, catalog.DAILY_LETTERS[0]);
  assert.equal(rootEl._attrs.title, '工具箱');
  assert.equal(doc.title, i18n.DOC_TITLE.zh);
});

test('r27 setLines: duo/mischief swap live, malformed packs rejected', () => {
  const duoEngine = require('../web/engine/duo-engine.js');
  const scripts = require('../web/data/duo-scripts.js').scripts;
  const duo = duoEngine.createDuoDirector({ scripts, lines: duoZh, rng: () => 0.5 });
  assert.equal(duo.setLines(null), false);
  assert.equal(duo.setLines({}), false);
  assert.equal(duo.setLines(contentEn.duoLines), true);
  assert.equal(duo.setLines(duoZh), true);
  const misEngine = require('../web/engine/mischief-engine.js');
  const mis = misEngine.createMischiefDirector({ lines: misZh, nowMs: Date.now() });
  assert.equal(mis.setLines(null), false);
  assert.equal(mis.setLines({ acts: null }), false);
  assert.equal(mis.setLines(contentEn.mischiefLines), true);
  assert.equal(mis.setLines(misZh), true);
});

test('r27 announcer: German templates for every message and canvas label', () => {
  const announcer = require('../web/engine/a11y-announcer.js');
  for (const key of Object.keys(announcer.MESSAGES)) {
    const de = announcer.message(key, 'de', { level: 2, kind: 'x', label: 'y' });
    assert.ok(de.length > 0, key);
    assert.equal(CJK.test(de), false, key + ' de still CJK: ' + de);
  }
  assert.match(announcer.canvasLabel('de', '', { mood: 80, energy: 80, bondLevel: 1 }),
    /Pixel-Desktophaustier/);
  assert.equal(announcer.spatialKindLabel('climb', 'de'), 'Wandklettern');
  const ann = announcer.createAnnouncer({ enabled: true, locale: 'de' });
  assert.equal(ann.getLocale(), 'de');
  ann.setLocale('fr');
  assert.equal(ann.getLocale(), 'zh');
});

test('r27 wiring: load order, retry registry, cycle buttons, changelog, ceilings', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('data/i18n-en.js') < index.indexOf('data/i18n-de.js'));
  assert.ok(index.indexOf('data/dialogue-en.js') < index.indexOf('data/content-en.js'));
  assert.ok(index.indexOf('data/content-en.js') < index.indexOf('src="app.js'));
  const app = read('web/app.js');
  assert.match(app, /i18nDeDict: 'data\/i18n-de\.js'/);
  assert.match(app, /contentEn: 'data\/content-en\.js'/);
  assert.match(app, /mergedLatinPacks/); // R29 generalized en/de
  assert.match(app, /setContentLines/);
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /cur === 'en' \? 'de' : 'zh'/);
  assert.match(wardrobe, /Deutsch/);
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG[0].items;
  assert.equal(items.length, 29); // R42 appended click-through fix // R36 appended German long-tail two
  assert.match(items[items.length - 13].zh, /小镇说外语/); // R37 shifted
  assert.match(items[items.length - 13].en, /German as a core-interface subset/);
  assert.match(items[items.length - 11].zh, /德语内容补全/); // R37 shifted
  const firstRun = require('../web/engine/first-run.js');
  assert.match(JSON.stringify(firstRun.HELP_SECTIONS), /德语为核心界面（/);
  assert.ok(read('web/engine/pet-engine.js').split('\n').length - 1 <= 7100,
    'pet-engine ceiling held');
  assert.ok(read('web/engine/town-engine.js').split('\n').length - 1 <= 2200,
    'town-engine ceiling held');
});
