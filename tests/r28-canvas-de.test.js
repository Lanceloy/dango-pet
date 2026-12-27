'use strict';
// R28: trilingual share-card / weekly-gazette canvas text + German
// core dialogue subset. Canvas glyphs are invisible to the DOM
// translation layer, so the painter takes opts.locale; these tests
// lock that en/de cards carry no CJK in painter-drawn strings (user
// content aside), zh output is byte-identical to before, German long
// labels cannot collide with stat values, and the German dialogue
// pool mirrors the English subset shape exactly.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const shareCard = require('../web/engine/share-card.js');
const journal = require('../web/engine/town-journal.js');
const dialogueDe = require('../web/data/dialogue-de.js');
const dialogueEn = require('../web/data/dialogue-en.js');
const dialogueZh = require('../web/data/dialogue-pools.js');

const CJK = /[㐀-鿿]/;

// Recording ctx whose measureText scales with the current font size
// (CJK glyph = 1em, Latin = 0.55em) so fit/wrap/offset logic is real.
function fakeCtx() {
  const calls = { texts: [], drawn: [] };
  const gradient = { addColorStop() {} };
  const ctx = {
    calls,
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
    textAlign: '', textBaseline: '',
    save() {}, restore() {}, translate() {}, rotate() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, fill() {}, stroke() {},
    fillRect() {}, strokeRect() {},
    createLinearGradient() { return gradient; },
    createRadialGradient() { return gradient; },
    measureText(t) {
      const m = /(\d+(?:\.\d+)?)px/.exec(ctx.font || '');
      const px = m ? Number(m[1]) : 16;
      let w = 0;
      for (const ch of String(t)) w += CJK.test(ch) ? px : px * 0.55;
      return { width: w };
    },
    fillText(t, x, y) {
      calls.texts.push(String(t));
      calls.drawn.push({ text: String(t), x, y, font: ctx.font, align: ctx.textAlign });
    }
  };
  return ctx;
}
const noPet = () => {};
function assertNoCjk(texts, label) {
  for (const t of texts) {
    assert.equal(CJK.test(t), false, label + ' painter text still CJK: ' + t);
  }
}

test('r28 presets: three locales mirror slots, en/de carry no CJK, zh aliases intact', () => {
  for (const loc of ['zh', 'en', 'de']) {
    const p = shareCard.presetsFor(loc);
    assert.equal(p.locale, loc);
    assert.equal(p.captions.length, 4, loc + ' captions');
    assert.equal(p.reasons.length, 4, loc + ' reasons');
    assert.equal(p.stamps.length, 4, loc + ' stamps');
    if (loc !== 'zh') assertNoCjk([...p.captions, ...p.reasons, ...p.stamps], loc);
  }
  assert.equal(shareCard.CAPTION_PRESETS, shareCard.presetsFor('zh').captions);
  assert.equal(shareCard.WANTED_REASONS[1], '摸鱼被抓个正着');
  assert.equal(shareCard.presetsFor('fr').locale, 'zh', 'unknown locale falls back to zh');
  assert.equal(shareCard.normalizeLocale('de-DE'), 'de');
  assert.equal(shareCard.normalizeLocale(undefined), 'zh');
});

test('r28 postcard: en/de painter text localized, zh unchanged', () => {
  for (const sizeId of ['xhs', 'wide', 'square']) {
    const en = fakeCtx();
    const out = shareCard.drawShareCard(en, {
      size: sizeId, style: 'postcard', locale: 'en', petName: 'Dango',
      caption: shareCard.presetsFor('en').captions[0],
      dateKey: '2026-12-27', openDays: 12
    }, noPet);
    assert.equal(out.locale, 'en');
    assertNoCjk(en.calls.texts, 'en postcard ' + sizeId);
    assert.ok(en.calls.texts.some((t) => t.includes('Day 12 together')), sizeId);
    assert.ok(en.calls.texts.some((t) => t.includes('Pixel Desktop Pet')), sizeId);

    const de = fakeCtx();
    shareCard.drawShareCard(de, {
      size: sizeId, style: 'postcard', locale: 'de', petName: 'Dango',
      caption: shareCard.presetsFor('de').captions[2],
      dateKey: '2026-12-27', openDays: 12
    }, noPet);
    assertNoCjk(de.calls.texts, 'de postcard ' + sizeId);
    assert.ok(de.calls.texts.some((t) => t.includes('Tag 12 zusammen')), sizeId);
    assert.ok(de.calls.texts.some((t) => t.includes('Pixel-Desktophaustier')), sizeId);
  }
  const zh = fakeCtx();
  shareCard.drawShareCard(zh, {
    size: 'xhs', style: 'postcard', petName: '团子',
    caption: '工作暂停，先摸一把再说', dateKey: '2026-12-27', openDays: 12
  }, noPet);
  assert.ok(zh.calls.texts.some((t) => t.includes('陪伴第 12 天')));
  assert.ok(zh.calls.texts.some((t) => t === 'DangoPet 团子 · 桌面小牛仔'));
});

test('r28 wanted: subtitle/reason/bounty/stamp localized, cross-locale stamp honored', () => {
  const de = fakeCtx();
  shareCard.drawShareCard(de, {
    size: 'xhs', style: 'wanted', locale: 'de', petName: 'Dango',
    reason: shareCard.presetsFor('de').reasons[1], bountyMinutes: 45,
    dateKey: '2026-12-27'
  }, noPet);
  assertNoCjk(de.calls.texts, 'de wanted');
  const deAll = de.calls.texts.join('|');
  assert.ok(deAll.includes('WANTED'));
  assert.ok(deAll.includes('STECKBRIEF VOM SCHREIBTISCH'));
  assert.ok(deAll.includes('Gesucht wegen: Beim Faulenzen auf frischer Tat ertappt'),
    'German reason not truncated at the CJK 18-char budget');
  assert.ok(deAll.includes('Kopfgeld: 45 Min. Fokus'));
  assert.ok(deAll.includes('GEFANGEN'), 'default stamp follows locale');

  const en = fakeCtx();
  shareCard.drawShareCard(en, {
    size: 'square', style: 'wanted', locale: 'en', petName: 'Dango',
    reason: 'Caught slacking red-handed', bountyMinutes: 25,
    stampText: '已就擒', dateKey: '2026-12-27'
  }, noPet);
  const enAll = en.calls.texts.join('|');
  assert.ok(enAll.includes('DESK-EDGE WANTED POSTER'));
  assert.ok(enAll.includes('Wanted for: Caught slacking red-handed'));
  assert.ok(enAll.includes('Bounty: 25 min of focus'));
  assert.ok(enAll.includes('已就擒'), 'explicit stamp from another locale honored');

  const bad = fakeCtx();
  shareCard.drawShareCard(bad, {
    size: 'xhs', style: 'wanted', locale: 'en', petName: 'Dango',
    stampText: 'not-a-stamp', dateKey: '2026-12-27'
  }, noPet);
  assert.ok(bad.calls.texts.join('|').includes('CAPTURED'),
    'unknown stamp falls back to locale default');

  const zh = fakeCtx();
  shareCard.drawShareCard(zh, {
    size: 'xhs', style: 'wanted', petName: '团子', reason: '摸鱼被抓个正着',
    bountyMinutes: 45, stampText: '已就擒', dateKey: '2026-12-27'
  }, noPet);
  const zhAll = zh.calls.texts.join('|');
  assert.ok(zhAll.includes('西 部 桌 沿 通 缉 令'));
  assert.ok(zhAll.includes('通缉理由：摸鱼被抓个正着'));
  assert.ok(zhAll.includes('赏金：专注 45 分钟'));
  assert.ok(zhAll.includes('BOUNTY · 45 MIN FOCUS'));
});

function weeklyOpts(locale, headline) {
  return {
    locale, petName: locale === 'zh' ? '团子' : 'Dango', headline,
    weekStart: '2026-12-21', weekEnd: '2026-12-27', openDays: 30,
    totals: { focusMin: 320, todos: 6, water: 9, pets: 14, mischief: 3, duo: 4, letters: 2 },
    days: [40, 55, 0, 80, 65, 30, 50].map((focusMin, i) => ({
      weekday: '一二三四五六日'[i], focusMin, isToday: i === 6, isFuture: false
    })),
    activeDays: 6, focusDelta: 45
  };
}

test('r28 weekly: en/de gazette fully localized, zh unchanged', () => {
  const en = fakeCtx();
  const out = shareCard.drawWeeklyReport(en,
    weeklyOpts('en', journal.headlineFor({ focusMin: 320, todos: 6, mischief: 3 }, 6, 'en')), noPet);
  assert.equal(out.locale, 'en');
  assertNoCjk(en.calls.texts, 'en weekly');
  const enAll = en.calls.texts.join('|');
  assert.ok(enAll.includes('TOWN GAZETTE'));
  assert.ok(enAll.includes('FULL PATROL'));
  assert.ok(enAll.includes('Day 30 together'));
  assert.ok(enAll.includes('Focus patrol'));
  assert.ok(enAll.includes('320 min (last week +45)'));
  assert.ok(enAll.includes('6 posters'));
  assert.ok(enAll.includes('4 scenes · 2 letters'));
  assert.ok(enAll.includes('Dango by your side · 6 days in town this week'));
  for (const wd of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
    assert.ok(en.calls.texts.includes(wd), 'weekday ' + wd);
  }

  const de = fakeCtx();
  shareCard.drawWeeklyReport(de,
    weeklyOpts('de', journal.headlineFor({ focusMin: 320, todos: 6, mischief: 3 }, 6, 'de')), noPet);
  assertNoCjk(de.calls.texts, 'de weekly');
  const deAll = de.calls.texts.join('|');
  assert.ok(deAll.includes('STADTZEITUNG'));
  assert.ok(deAll.includes('VOLLE PATROUILLE'));
  assert.ok(deAll.includes('Tag 30 zusammen'));
  assert.ok(deAll.includes('Fokus-Patrouille'));
  assert.ok(deAll.includes('320 Min. (Vorwoche +45)'));
  assert.ok(deAll.includes('6 Steckbriefe'));
  assert.ok(deAll.includes('14-mal'));
  assert.ok(deAll.includes('Dango an deiner Seite · 6 Tage in der Stadt'));
  for (const wd of ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']) {
    assert.ok(de.calls.texts.includes(wd), 'weekday ' + wd);
  }

  const zh = fakeCtx();
  shareCard.drawWeeklyReport(zh,
    weeklyOpts('zh', journal.headlineFor({ focusMin: 320, todos: 6, mischief: 3 }, 6, 'zh')), noPet);
  const zhAll = zh.calls.texts.join('|');
  assert.ok(zhAll.includes('小 镇 周 报'));
  assert.ok(zhAll.includes('全勤巡逻'));
  assert.ok(zhAll.includes('陪伴第 30 天'));
  assert.ok(zhAll.includes('专注巡逻'));
  assert.ok(zhAll.includes('320 分钟 (上周+45)'));
  assert.ok(zhAll.includes('团子 与你同行 · 本周到镇 6 天'));
  assert.ok(zh.calls.texts.includes('周一') && zh.calls.texts.includes('周日'));
});

test('r28 weekly: German stat labels never collide with values', () => {
  const de = fakeCtx();
  shareCard.drawWeeklyReport(de, weeklyOpts('de', 'Eine ruhige Woche.'), noPet);
  const labels = ['Fokus-Patrouille', 'Fälle erledigt', 'Wasser',
    'Streicheln', 'Streiche', 'Duo-Szenen'];
  for (const label of labels) {
    const labelDraw = de.calls.drawn.find((d) => d.text === label);
    assert.ok(labelDraw, 'label drawn: ' + label);
    const px = Number(/(\d+)px/.exec(labelDraw.font)[1]);
    const labelEnd = labelDraw.x + label.length * px * 0.55;
    // Value sits either right of the label (same baseline, past the
    // label end) or under it (next baseline) — never overlapping.
    const valueDraw = de.calls.drawn.find((d) =>
      d.align === 'left' && d !== labelDraw &&
      ((d.y === labelDraw.y && d.x > labelDraw.x) ||
       (d.y === labelDraw.y + 38 && d.x === labelDraw.x)));
    assert.ok(valueDraw, 'value drawn for ' + label);
    if (valueDraw.y === labelDraw.y) {
      assert.ok(valueDraw.x >= labelEnd,
        label + ' value x ' + valueDraw.x + ' overlaps label end ' + labelEnd);
    }
  }
});

test('r28 wrap: Latin captions wrap on word boundaries, CJK keeps char wrap', () => {
  const caption = 'Beim Fokussieren ist es stiller als alle anderen zusammen';
  const de = fakeCtx();
  shareCard.drawShareCard(de, {
    size: 'wide', style: 'postcard', locale: 'de', petName: 'Dango',
    caption, dateKey: '2026-12-27', openDays: 3
  }, noPet);
  const words = new Set(caption.split(' '));
  const captionLines = de.calls.texts.filter((t) =>
    t.split(' ').every((w) => words.has(w)) && t.length > 3);
  assert.ok(captionLines.length >= 2, 'caption wrapped: ' + captionLines.join(' / '));
  assert.equal(captionLines.join(' '), caption, 'no word sliced or lost');

  const zh = fakeCtx();
  shareCard.drawShareCard(zh, {
    size: 'xhs', style: 'postcard', petName: '团子',
    caption: '专注的时候它比谁都安静守在桌边一动不动像个小警长',
    dateKey: '2026-12-27', openDays: 3
  }, noPet);
  assert.ok(zh.calls.texts.some((t) => t.startsWith('专注的时候')), 'zh caption drawn');
});

test('r28 journal headline: 8 branches x 3 locales, weekSummary locale, zh fallback', () => {
  const cases = [
    [{ focusMin: 300, todos: 0, mischief: 0 }, 1],
    [{ focusMin: 150, todos: 0, mischief: 0 }, 1],
    [{ focusMin: 50, todos: 0, mischief: 0 }, 1],
    [{ focusMin: 0, todos: 5, mischief: 0 }, 1],
    [{ focusMin: 0, todos: 0, mischief: 3 }, 1],
    [{ focusMin: 0, todos: 0, mischief: 0 }, 3],
    [{ focusMin: 0, todos: 0, mischief: 0 }, 1],
    [{ focusMin: 0, todos: 0, mischief: 0 }, 0]
  ];
  const seen = { zh: new Set(), en: new Set(), de: new Set() };
  for (const [totals, activeDays] of cases) {
    for (const loc of ['zh', 'en', 'de']) {
      const line = journal.headlineFor(totals, activeDays, loc);
      assert.ok(line && line.length > 4, loc + ' headline');
      if (loc !== 'zh') assert.equal(CJK.test(line), false, loc + ': ' + line);
      seen[loc].add(line);
    }
  }
  for (const loc of ['zh', 'en', 'de']) assert.equal(seen[loc].size, 8, loc + ' 8 distinct');
  assert.equal(journal.headlineFor(cases[0][0], 1, 'fr'),
    journal.headlineFor(cases[0][0], 1, 'zh'), 'unknown locale zh fallback');
  assert.equal(journal.weekSummary(null, '2026-12-27', 'de').headline,
    journal.headlineFor({ focusMin: 0, todos: 0, mischief: 0 }, 0, 'de'));
  assert.equal(journal.weekSummary(null, '2026-12-27').headline,
    '新的一周刚翻页，周报等你来写第一行。', 'default zh headline unchanged');
});

test('r28 dialogue-de: mirrors English subset shape, 190 lines, no CJK', () => {
  assert.equal(dialogueDe.locale, 'de');
  assert.deepEqual(Object.keys(dialogueDe.packs).sort(),
    Object.keys(dialogueEn.packs).sort());
  let total = 0;
  const ids = new Set();
  const texts = new Set();
  for (const voice of Object.keys(dialogueEn.packs)) {
    const deScenes = dialogueDe.packs[voice].scenes;
    const enScenes = dialogueEn.packs[voice].scenes;
    assert.deepEqual(Object.keys(deScenes).sort(), Object.keys(enScenes).sort(),
      voice + ' scenes');
    for (const scene of Object.keys(enScenes)) {
      assert.equal(deScenes[scene].length, enScenes[scene].length,
        voice + '.' + scene + ' count');
      for (const line of deScenes[scene]) {
        total += 1;
        assert.ok(line.id.startsWith('de_' + voice + '_'), line.id);
        assert.equal(line.dailyCap, 2);
        assert.ok(line.text.trim().length > 0);
        assert.equal(CJK.test(line.text), false, 'still CJK: ' + line.text);
        assert.ok(line.text.length <= 64, 'bubble length: ' + line.text);
        assert.equal(ids.has(line.id), false, 'dup id ' + line.id);
        assert.equal(texts.has(line.text), false, 'dup text ' + line.text);
        ids.add(line.id);
        texts.add(line.text);
      }
    }
  }
  assert.equal(total, 190);
});

test('r28 behavior engine: German pack swaps in and back out', () => {
  const behavior = require('../web/engine/behavior-engine.js');
  const behaviors = require('../web/data/behaviors-base.js');
  const engine = behavior.createBehaviorEngine({
    behaviors, dialoguePacks: dialogueZh.packs, persistedState: null
  });
  assert.equal(engine.setDialoguePacks(dialogueDe.packs), true);
  assert.equal(engine.setDialoguePacks(dialogueEn.packs), true);
  assert.equal(engine.setDialoguePacks(dialogueZh.packs), true);
});

test('r28 linesDe: both flagships mirror linesEn shape, no CJK', () => {
  global.window = global;
  require('../web/characters/registry.js');
  require('../web/characters/cowboy-panda.js');
  require('../web/characters/pixel-cat/character.js');
  const chars = global.PetApp.characters;
  for (const id of ['cowboy-panda', 'pixel-cat']) {
    const def = chars.get(id, true);
    assert.ok(def && def.linesDe, id + ' linesDe');
    assert.deepEqual(Object.keys(def.linesDe).sort(),
      Object.keys(def.linesEn).sort(), id + ' keys');
    assert.equal(def.linesDe.chat.length, def.linesEn.chat.length, id + ' chat');
    assert.equal(def.linesDe.focus.length, def.linesEn.focus.length, id + ' focus');
    const flat = JSON.stringify(def.linesDe);
    assert.equal(CJK.test(flat), false, id + ' linesDe still CJK');
  }
});

test('r28 wiring: load order, registry, locale plumbing, docs, ceilings', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('data/dialogue-en.js') < index.indexOf('data/dialogue-de.js'));
  assert.ok(index.indexOf('data/dialogue-de.js') < index.indexOf('src="app.js'));
  const app = read('web/app.js');
  assert.match(app, /dialogueDe: 'data\/dialogue-de\.js'/);
  assert.match(app, /dialogueDe: \(\) => window\.PetApp && window\.PetApp\.dialogueDe/);
  assert.match(app, /locale === 'de'/);
  const post = read('web/tools/post-office.js');
  assert.match(post, /locale: uiLocale\(\)/);
  assert.match(post, /weekSummary\(snap && snap\.journal, dateKey\(\), uiLocale\(\)\)/);
  assert.match(post, /cardPresets\(\)\.captions/);
  const pet = read('web/engine/pet-engine.js');
  assert.match(pet, /linesDe/);
  assert.ok(pet.split('\n').length - 1 <= 7100, 'pet-engine ceiling held');
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG[0].items;
  assert.equal(items.length, 30); // R42 appended click-through fix // R36 appended German long-tail two
  assert.match(items[items.length - 12].zh, /德语内容补全/); // R37 shifted
  assert.match(items[items.length - 13].en, /German spoken here/); // R37 shifted
  assert.match(items[items.length - 12].en, /German content completion/);
  const docs = read('docs/changelog.html');
  assert.ok(docs.includes(items[items.length - 6].zh), 'docs changelog zh synced');
  assert.ok(docs.includes(items[items.length - 6].en), 'docs changelog en synced');
  const firstRun = require('../web/engine/first-run.js');
  assert.match(JSON.stringify(firstRun.HELP_SECTIONS), /190 句核心池/); // R29 help reworded
  assert.match(read('README.md'), /190 句核心池/); // R29
  assert.match(read('MODULES.md'), /dialogue-de\.js/);
});
