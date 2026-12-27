'use strict';
// R19 weekly report + achievement atlas: town journal ledger (sanitize /
// record / prune / ISO-week summary / atlas progress), town-engine
// recording hooks + persistence, storybook weekly card painter, and UI
// wiring (atlas section in town tab, weekly box in post office).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const journal = require(path.join(ROOT, 'web/engine/town-journal.js'));
const townEngine = require(path.join(ROOT, 'web/engine/town-engine.js'));
const shareCard = require(path.join(ROOT, 'web/engine/share-card.js'));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function memStorage() {
  return {
    m: {},
    get(k) { return this.m[k]; },
    set(k, v) { this.m[k] = JSON.parse(JSON.stringify(v)); }
  };
}

// ---------- journal sanitize / record ----------

test('r19 journal: sanitize drops junk, proto keys and bad dates', () => {
  const j = journal.sanitizeJournal({
    days: {
      '2026-12-27': { focusMin: 25, patrols: -3, bogus: 9, water: 'x' },
      'not-a-date': { focusMin: 99 },
      '__proto__': { focusMin: 99 }
    },
    seenDuo: { skit_feed_snatch: 2, 'Bad Id!': 5, constructor: 3 },
    seenLetters: { letter_0: 1, letter_1: 0 }
  });
  assert.equal(j.days['2026-12-27'].focusMin, 25);
  assert.equal(j.days['2026-12-27'].patrols, 0);
  assert.equal(j.days['2026-12-27'].bogus, undefined);
  assert.equal(Object.keys(j.days).length, 1);
  assert.equal(j.seenDuo.skit_feed_snatch, 2);
  assert.equal(j.seenDuo['Bad Id!'], undefined);
  assert.equal(j.seenLetters.letter_0, 1);
  assert.equal(j.seenLetters.letter_1, undefined);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.keys(journal.sanitizeJournal(null).days).length, 0);
  assert.equal(Object.keys(journal.sanitizeJournal([1, 2]).seenDuo).length, 0);
});

test('r19 journal: record validates kind/date/amount and prunes to 28 days', () => {
  const j = journal.sanitizeJournal(null);
  journal.record(j, 'focusMin', 25, '2026-12-27');
  journal.record(j, 'nope', 5, '2026-12-27');
  journal.record(j, 'water', 1, 'garbage');
  journal.record(j, 'water', -2, '2026-12-27');
  journal.record(j, 'water', 1, '2026-12-27');
  assert.equal(j.days['2026-12-27'].focusMin, 25);
  assert.equal(j.days['2026-12-27'].water, 1);
  for (let i = 0; i < 40; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i));
    journal.record(j, 'pets', 1, d.toISOString().slice(0, 10));
  }
  assert.ok(Object.keys(j.days).length <= journal.MAX_DAYS_KEPT);
});

test('r19 journal: recordSeen buckets, id shape and cap', () => {
  const j = journal.sanitizeJournal(null);
  journal.recordSeen(j, 'seenDuo', 'skit_feed_snatch');
  journal.recordSeen(j, 'seenDuo', 'skit_feed_snatch');
  journal.recordSeen(j, 'seenEvil', 'skit_feed_snatch');
  journal.recordSeen(j, 'seenMischief', 'Bad Id');
  assert.equal(j.seenDuo.skit_feed_snatch, 2);
  assert.equal(j.seenEvil, undefined);
  assert.equal(Object.keys(j.seenMischief).length, 0);
});

// ---------- week summary ----------

test('r19 week: ISO Monday start, totals, future days, prev-week delta', () => {
  // 2026-12-27 is a Sunday; its ISO week is Mon 12-21 .. Sun 12-27.
  assert.equal(journal.weekStartKey('2026-12-27'), '2026-12-21');
  assert.equal(journal.weekStartKey('2026-12-21'), '2026-12-21');
  const j = journal.sanitizeJournal(null);
  journal.record(j, 'focusMin', 50, '2026-12-21');
  journal.record(j, 'focusMin', 25, '2026-12-23');
  journal.record(j, 'todos', 3, '2026-12-23');
  journal.record(j, 'focusMin', 100, '2026-12-15'); // previous week
  journal.record(j, 'focusMin', 999, '2026-12-26'); // after "today" below
  const s = journal.weekSummary(j, '2026-12-25'); // Friday
  assert.equal(s.weekStart, '2026-12-21');
  assert.equal(s.weekEnd, '2026-12-27');
  assert.equal(s.days.length, 7);
  assert.equal(s.days[4].isToday, true);
  assert.equal(s.days[5].isFuture, true);
  assert.equal(s.days[6].isFuture, true);
  assert.equal(s.totals.todos, 3);
  assert.equal(s.prevFocusMin, 100);
  assert.equal(s.bestDay.dateKey, '2026-12-21');
  assert.ok(s.activeDays >= 2);
  assert.ok(typeof s.headline === 'string' && s.headline.length > 0);
});

test('r19 week: empty journal is gentle, never shaming', () => {
  const s = journal.weekSummary(null, '2026-12-27');
  assert.equal(s.totals.focusMin, 0);
  assert.equal(s.activeDays, 0);
  assert.equal(s.bestDay, null);
  assert.ok(!/懒|失败|落后|差劲/.test(s.headline));
});

test('r19 atlas: progress rows clamp and overall pct', () => {
  const p = journal.atlasProgress({
    badgesHave: 99, badgesTotal: 8,
    duoHave: 5, duoTotal: 10,
    mischiefHave: 7, mischiefTotal: 7,
    lettersHave: 3, lettersTotal: 14,
    postcardsHave: 0, postcardsTotal: 12
  });
  assert.equal(p.rows.length, 5);
  assert.equal(p.rows[0].have, 8, 'have clamps to total');
  assert.equal(p.rows[2].complete, true);
  assert.equal(p.have, 8 + 5 + 7 + 3);
  assert.equal(p.total, 8 + 10 + 7 + 14 + 12);
  assert.equal(p.pct, Math.round((p.have / p.total) * 100));
  assert.equal(journal.atlasProgress(null).pct, 0);
});

// ---------- town-engine integration ----------

test('r19 town: life events land in the journal and persist', () => {
  const storage = memStorage();
  const now = () => new Date('2026-12-27T10:00:00').getTime();
  const store = townEngine.createTownStore({ storage, now });
  store.startup(); // daily letter
  store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 10 });
  store.settleWater({});
  store.applyInteraction('pet_head');
  assert.deepEqual(store.recordJournal('duo', 'skit_feed_snatch'), { ok: true });
  assert.deepEqual(store.recordJournal('mischief', 'carry_orange'), { ok: true });
  assert.equal(store.recordJournal('evil', 'x').ok, false);

  const snap = store.getSnapshot();
  const day = snap.journal.days['2026-12-27'];
  assert.equal(day.focusMin, 25);
  assert.equal(day.patrols, 1);
  assert.equal(day.water, 1);
  assert.equal(day.pets, 1);
  assert.equal(day.duo, 1);
  assert.equal(day.mischief, 1);
  assert.equal(day.letters, 1);
  assert.ok(day.stars > 0);
  assert.equal(snap.journal.seenDuo.skit_feed_snatch, 1);
  assert.equal(snap.journal.seenLetters.letter_0, 1);

  // Persisted under its own key and reloaded by a fresh store.
  assert.ok(storage.m['town.journal']);
  const store2 = townEngine.createTownStore({ storage, now });
  assert.equal(store2.getSnapshot().journal.days['2026-12-27'].focusMin, 25);
});

test('r19 town: aborted pomodoro still counts focus, not patrol', () => {
  const storage = memStorage();
  const now = () => new Date('2026-12-27T10:00:00').getTime();
  const store = townEngine.createTownStore({ storage, now });
  store.settlePomodoro({ elapsedMinutes: 15, completed: false, hour: 10 });
  const day = store.getSnapshot().journal.days['2026-12-27'];
  assert.equal(day.focusMin, 15);
  assert.equal(day.patrols, 0);
});

// ---------- weekly card painter ----------

function fakeCtx() {
  const texts = [];
  const grad = { addColorStop() {} };
  return {
    texts,
    save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
    fillRect() {}, strokeRect() {}, translate() {}, rotate() {},
    createLinearGradient() { return grad; },
    measureText(t) { return { width: String(t).length * 20 }; },
    fillText(t) { texts.push(String(t)); }
  };
}

test('r19 card: weekly report paints masthead, stats, bars, stamp', () => {
  const ctx = fakeCtx();
  let petDrawn = 0;
  const j = journal.sanitizeJournal(null);
  journal.record(j, 'focusMin', 75, '2026-12-21');
  journal.record(j, 'todos', 4, '2026-12-22');
  const s = journal.weekSummary(j, '2026-12-27');
  const out = shareCard.drawWeeklyReport(ctx, {
    petName: '团子', headline: s.headline, weekStart: s.weekStart,
    weekEnd: s.weekEnd, totals: s.totals, days: s.days,
    activeDays: s.activeDays, focusDelta: s.focusDelta, openDays: 12
  }, () => { petDrawn++; });
  assert.equal(out.width, 1080);
  assert.equal(out.height, 1440);
  assert.equal(petDrawn, 1);
  const all = ctx.texts.join('|');
  assert.ok(all.includes('小 镇 周 报'));
  assert.ok(all.includes('75 分钟'));
  assert.ok(all.includes('4 张通缉令'));
  assert.ok(all.includes('周一') && all.includes('周日'));
  assert.ok(all.includes('陪伴第 12 天'));
});

test('r19 card: hostile numbers and names are clamped/cleaned', () => {
  const ctx = fakeCtx();
  shareCard.drawWeeklyReport(ctx, {
    petName: 'x'.repeat(80) + '\n注入',
    headline: 'y'.repeat(200),
    totals: { focusMin: 1e12, todos: -5, water: NaN },
    days: [{ weekday: '一', focusMin: 1e12 }],
    activeDays: 99, focusDelta: 'x', openDays: -1
  }, () => {});
  const all = ctx.texts.join('|');
  assert.ok(!all.includes('1000000000000'));
  assert.ok(!all.includes('\n'));
  assert.ok(all.includes('100000 分钟'), 'focus clamps to painter cap');
});

// ---------- UI wiring ----------

test('r19 wiring: module registered, atlas + weekly surfaces present', () => {
  const index = read('web/index.html');
  const app = read('web/app.js');
  assert.ok(index.includes('engine/town-journal.js'));
  assert.ok(index.indexOf('town-journal.js') < index.indexOf('town-engine.js'),
    'journal loads before town-engine');
  assert.ok(app.includes("townJournal: 'engine/town-journal.js'"));
  const town = read('web/tools/town.js');
  assert.ok(town.includes('成就图鉴'));
  assert.ok(town.includes('双人戏目录'));
  assert.ok(town.includes('atlasProgress'));
  const post = read('web/tools/post-office.js');
  assert.ok(post.includes('小镇周报（免费）'));
  assert.ok(post.includes('drawWeeklyReport'));
  assert.ok(post.includes('weekSummary'));
  const pet = read('web/engine/pet-engine.js');
  assert.ok(pet.includes("recordJournal('duo', ev.id)"));
  assert.ok(pet.includes("recordJournal('mischief', ev.id)"));
  const css = read('web/css/style.css');
  assert.ok(css.includes('.town-atlas-chip'));
  // No font-size below the R18 11px floor in the new CSS block.
  const block = css.slice(css.indexOf('R19 achievement atlas'));
  assert.ok(!/font-size:\s*(?:[0-9]|10(?:\.\d+)?)px/.test(block));
});
