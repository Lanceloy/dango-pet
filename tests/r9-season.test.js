'use strict';
// R9 seasonal environment + holiday calendar + night deepening:
// four-season ambient particles under a hard budget, holiday dialogue/props
// from the local date only, lantern/stars tied to the R2 day/night theme,
// and env.weather fed by manual pick or labelled seasonal derivation
// (never a weather API). Quiet / reduced-motion suppress fully.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SE = require(path.join(ROOT, 'web/engine/season-env.js'));
const DSL = require(path.join(ROOT, 'web/engine/condition-dsl.js'));
const BE = require(path.join(ROOT, 'web/engine/behavior-engine.js'));
const V = require(path.join(ROOT, 'web/engine/behavior-validator.js'));
const BEHAVIORS = require(path.join(ROOT, 'web/data/behaviors-base.js'));
const DIALOGUES = require(path.join(ROOT, 'web/data/dialogue-pools.js'));
const SEASON_DIALOGUES = require(path.join(ROOT, 'web/data/season-dialogue.js'));

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
const D = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

test('r9 season: meteorological seasons by local month', () => {
  assert.equal(SE.seasonForMonth(3), 'spring');
  assert.equal(SE.seasonForMonth(5), 'spring');
  assert.equal(SE.seasonForMonth(6), 'summer');
  assert.equal(SE.seasonForMonth(8), 'summer');
  assert.equal(SE.seasonForMonth(9), 'autumn');
  assert.equal(SE.seasonForMonth(11), 'autumn');
  assert.equal(SE.seasonForMonth(12), 'winter');
  assert.equal(SE.seasonForMonth(1), 'winter');
  assert.equal(SE.seasonForMonth(2), 'winter');
  assert.equal(SE.seasonForMonth(99), 'winter'); // hostile input degrades
  assert.equal(SE.resolveEnv(D(2026, 4, 15), null).season, 'spring');
  assert.equal(SE.resolveEnv(D(2026, 12, 27), null).season, 'winter');
});

test('r9 holiday: fixed-date calendar with prop + pool', () => {
  const cases = [
    [D(2027, 1, 1), 'new_year'], [D(2027, 2, 14), 'valentine'],
    [D(2027, 5, 1), 'labor_day'], [D(2027, 6, 1), 'children_day'],
    [D(2027, 10, 31), 'halloween'], [D(2026, 12, 24), 'christmas_eve'],
    [D(2026, 12, 25), 'christmas'], [D(2026, 12, 31), 'new_year_eve']
  ];
  for (const [date, id] of cases) {
    const h = SE.holidayForDate(date);
    assert.ok(h, id);
    assert.equal(h.id, id);
    assert.ok(h.prop && h.pool === 'holiday_' + id && h.name, id + ' meta');
  }
  assert.equal(SE.holidayForDate(D(2026, 12, 27)), null);
  assert.equal(SE.holidayForDate(new Date(NaN)), null);
  assert.equal(SE.holidayForDate('2026-12-25'), null);
});

test('r9 holiday: lunar new year, eve and mid-autumn from table', () => {
  assert.equal(SE.holidayForDate(D(2026, 2, 17)).id, 'spring_festival');
  assert.equal(SE.holidayForDate(D(2026, 2, 16)).id, 'spring_festival_eve');
  assert.equal(SE.holidayForDate(D(2027, 2, 6)).id, 'spring_festival');
  assert.equal(SE.holidayForDate(D(2027, 2, 5)).id, 'spring_festival_eve');
  assert.equal(SE.holidayForDate(D(2026, 9, 25)).id, 'mid_autumn');
  assert.equal(SE.holidayForDate(D(2025, 10, 6)).id, 'mid_autumn');
  // Outside the table lunar holidays stay silent rather than guessing.
  assert.equal(SE.holidayForDate(D(2040, 2, 12)), null);
});

test('r9 night: smooth factor aligned with R2 theme switch (19-07)', () => {
  assert.equal(SE.nightFactor(D(2026, 12, 27, 12)), 0);
  assert.equal(SE.nightFactor(D(2026, 12, 27, 23)), 1);
  assert.equal(SE.nightFactor(D(2026, 12, 27, 3)), 1);
  assert.ok(Math.abs(SE.nightFactor(D(2026, 12, 27, 19, 0)) - 0.5) < 1e-9);
  assert.ok(Math.abs(SE.nightFactor(D(2026, 12, 27, 6, 30)) - 0.5) < 1e-9);
  assert.equal(SE.isNightTheme(D(2026, 12, 27, 19)), true);
  assert.equal(SE.isNightTheme(D(2026, 12, 27, 6)), true);
  assert.equal(SE.isNightTheme(D(2026, 12, 27, 7)), false);
  assert.equal(SE.isNightTheme(D(2026, 12, 27, 18)), false);
});

test('r9 weather: deterministic seasonal derivation, manual wins, no API', () => {
  const a = SE.deriveWeather(D(2026, 12, 27), 'winter');
  assert.equal(a, SE.deriveWeather(D(2026, 12, 27, 23), 'winter'), 'same day same weather');
  assert.ok(SE.WEATHERS.includes(a));
  // Distribution over a winter: mostly clear/cloud, some snow, never rain.
  const counts = {};
  for (let i = 0; i < 90; i++) {
    const w = SE.deriveWeather(new Date(2026, 11, 1 + i), 'winter');
    counts[w] = (counts[w] || 0) + 1;
  }
  assert.ok(!counts.rain, 'winter derivation never rains');
  assert.ok(counts.snow > 0 && counts.clear > counts.snow, JSON.stringify(counts));
  const manual = SE.resolveEnv(D(2026, 7, 1), { weather: 'snow', season: 'auto', enabled: true });
  assert.equal(manual.weather, 'snow');
  assert.equal(manual.weatherManual, true);
  assert.equal(manual.season, 'summer');
  const src = fs.readFileSync(path.join(ROOT, 'web/engine/season-env.js'), 'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|navigator\.geolocation/.test(src), 'no network/geo');
});

test('r9 prefs: sanitize defaults on, rejects hostile values', () => {
  assert.deepEqual(SE.sanitizePrefs(null),
    { enabled: true, holidayProps: true, weather: 'auto', season: 'auto' });
  assert.deepEqual(SE.sanitizePrefs({ enabled: false, weather: 'hail', season: 'mars' }),
    { enabled: false, holidayProps: true, weather: 'auto', season: 'auto' });
  const polluted = JSON.parse('{"__proto__":{"x":1},"weather":"rain","season":"spring"}');
  const clean = SE.sanitizePrefs(polluted);
  assert.equal(clean.weather, 'rain');
  assert.equal({}.x, undefined);
  const env = SE.resolveEnv(D(2026, 12, 27), { season: 'spring', weather: 'auto' });
  assert.equal(env.season, 'spring');
  assert.equal(env.seasonManual, true);
});

test('r9 plan: four seasons map to their ambient kinds', () => {
  const plan = (date, prefs) => SE.planAmbient(SE.resolveEnv(date, prefs), { width: 1920 });
  const kinds = (p) => p.layers.map((l) => l.kind);
  assert.ok(kinds(plan(D(2026, 4, 10), { weather: 'clear' })).includes('petal'));
  assert.ok(kinds(plan(D(2026, 7, 10, 22), { weather: 'clear' })).includes('firefly'));
  assert.ok(kinds(plan(D(2026, 7, 10, 12), { weather: 'clear' })).includes('pollen'));
  assert.ok(kinds(plan(D(2026, 10, 10), { weather: 'clear' })).includes('leaf'));
  assert.ok(kinds(plan(D(2026, 1, 10), { weather: 'clear' })).includes('snow'));
  // Weather replaces the seasonal layer.
  const rain = plan(D(2026, 4, 10), { weather: 'rain' });
  assert.deepEqual(kinds(rain).filter((k) => k !== 'star'), ['rain']);
  const snow = plan(D(2026, 7, 10), { weather: 'snow' });
  assert.ok(kinds(snow).includes('snow') && !kinds(snow).includes('pollen'));
});

test('r9 plan: night stars, holiday sparkle, hard budget cap', () => {
  const night = SE.planAmbient(SE.resolveEnv(D(2026, 12, 25, 22), { weather: 'clear' }), { width: 1920 });
  const kinds = night.layers.map((l) => l.kind);
  assert.ok(kinds.includes('star'), 'stars at night');
  assert.ok(kinds.includes('sparkle'), 'holiday sparkle');
  assert.ok(night.total <= SE.MAX_AMBIENT, 'within budget');
  const day = SE.planAmbient(SE.resolveEnv(D(2026, 12, 25, 12), { weather: 'clear' }), { width: 1920 });
  assert.ok(!day.layers.some((l) => l.kind === 'star'), 'no stars by day');
  const rainNight = SE.planAmbient(SE.resolveEnv(D(2026, 12, 25, 22), { weather: 'rain' }), { width: 1920 });
  assert.ok(!rainNight.layers.some((l) => l.kind === 'star'), 'rain hides stars');
  assert.ok(rainNight.total <= SE.MAX_AMBIENT);
  // Restraint: every single-season plan stays well under the cap.
  for (const m of [1, 4, 7, 10]) {
    const p = SE.planAmbient(SE.resolveEnv(D(2026, m, 15, 22), { weather: 'auto' }), { width: 1920 });
    assert.ok(p.total <= 36 && p.total > 0, 'month ' + m + ' total ' + p.total);
  }
});

test('r9 plan: quiet / reduced-motion / disabled suppress, focus+narrow halve', () => {
  const env = SE.resolveEnv(D(2026, 4, 10), { weather: 'clear' });
  for (const opts of [{ quiet: true }, { reducedMotion: true }, { enabled: false }]) {
    const p = SE.planAmbient(env, Object.assign({ width: 1920 }, opts));
    assert.equal(p.total, 0, JSON.stringify(opts));
    assert.equal(p.suppressed, true);
  }
  const full = SE.planAmbient(env, { width: 1920 });
  const focus = SE.planAmbient(env, { width: 1920, focus: true });
  assert.ok(focus.total <= Math.ceil(full.total / 2), 'focus halves');
  const narrow = SE.planAmbient(env, { width: 500 });
  assert.ok(narrow.total <= Math.ceil(full.total / 2), 'narrow halves');
  const both = SE.planAmbient(env, { width: 500, focus: true });
  assert.ok(both.total <= Math.ceil(full.total / 4), 'focus+narrow quarters');
  const noProps = SE.planAmbient(
    SE.resolveEnv(D(2026, 12, 25, 12), { weather: 'clear' }),
    { width: 1920, holidayProps: false });
  assert.ok(!noProps.layers.some((l) => l.kind === 'sparkle'), 'props off kills sparkle');
});

test('r9 field: gradual spawn, cap, recycle, kind switch purge', () => {
  const field = SE.createAmbientField({ rng: seededRng(7) });
  const box = { cx: 960, groundY: 1000, halfW: 260, top: 680 };
  const plan = { layers: [{ kind: 'petal', count: 14 }], total: 14 };
  field.tick(0.016, plan, box);
  assert.ok(field.count() <= 3, 'no pop-in burst, got ' + field.count());
  for (let i = 0; i < 300; i++) field.tick(0.05, plan, box);
  assert.equal(field.count(), 14, 'fills to plan');
  for (const p of field.particles()) {
    assert.ok(p.x >= box.cx - box.halfW - 20 && p.x <= box.cx + box.halfW + 20, 'x in box');
    assert.ok(p.y >= box.top - 10 && p.y <= box.groundY + 8, 'y in box');
  }
  // Suppression purges everything on the next tick.
  field.tick(0.05, { layers: [], total: 0 }, box);
  assert.equal(field.count(), 0);
  // Rain fills faster but never exceeds the hard cap.
  const rain = { layers: [{ kind: 'rain', count: 26 }, { kind: 'sparkle', count: 6 }], total: 32 };
  for (let i = 0; i < 300; i++) field.tick(0.05, rain, box);
  assert.ok(field.count() <= SE.MAX_AMBIENT);
  assert.equal(field.count(), 32);
  // Halving trims immediately.
  field.tick(0.05, { layers: [{ kind: 'rain', count: 13 }], total: 13 }, box);
  assert.equal(field.count(), 13);
});

test('r9 field: performance budget (tick well under frame)', () => {
  const field = SE.createAmbientField({ rng: seededRng(3) });
  const box = { cx: 960, groundY: 1000, halfW: 260, top: 680 };
  const plan = { layers: [{ kind: 'rain', count: 26 }, { kind: 'star', count: 10 }], total: 36 };
  for (let i = 0; i < 200; i++) field.tick(0.05, plan, box);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 2000; i++) field.tick(0.016, plan, box);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  // R10: threshold aligned to perf-budget seasonStep (0.05ms flaked under
  // parallel test-file CPU contention; measured avg ~0.004ms unloaded).
  const budget = require('../web/engine/perf-budget.js');
  assert.ok(budget.withinTickBudget('seasonStep', ms / 2000), 'avg tick ' + (ms / 2000).toFixed(4) + 'ms');
});

test('r9 greeting: once per holiday day, waking hours, quiet/focus defer', () => {
  const env = SE.resolveEnv(D(2026, 12, 25, 10), null);
  assert.equal(SE.shouldGreetHoliday(env, { hour: 10, lastGreetKey: '' }), true);
  assert.equal(SE.shouldGreetHoliday(env,
    { hour: 10, lastGreetKey: 'christmas@2026-12-25' }), false, 'already greeted');
  assert.equal(SE.shouldGreetHoliday(env, { hour: 3, lastGreetKey: '' }), false, 'night');
  assert.equal(SE.shouldGreetHoliday(env, { hour: 23, lastGreetKey: '' }), false, 'late');
  assert.equal(SE.shouldGreetHoliday(env, { hour: 10, quiet: true }), false);
  assert.equal(SE.shouldGreetHoliday(env, { hour: 10, focus: true }), false);
  const plain = SE.resolveEnv(D(2026, 12, 27, 10), null);
  assert.equal(SE.shouldGreetHoliday(plain, { hour: 10 }), false, 'no holiday no greeting');
});

test('r9 DSL: env.season / env.holiday fields evaluate + validate', () => {
  assert.ok(DSL.ALLOWED_FIELDS.includes('env.season'));
  assert.ok(DSL.ALLOWED_FIELDS.includes('env.holiday'));
  const snap = { hour: 10, season: 'spring', holiday: 'valentine', weather: 'rain' };
  assert.equal(DSL.evaluate({ field: 'env.season', op: 'eq', value: 'spring' }, snap), true);
  assert.equal(DSL.evaluate({ field: 'env.season', op: 'eq', value: 'winter' }, snap), false);
  assert.equal(DSL.evaluate({ field: 'env.holiday', op: 'eq', value: 'valentine' }, snap), true);
  assert.equal(DSL.evaluate({ field: 'env.holiday', op: 'eq', value: '' }, snap), false);
  assert.equal(DSL.evaluate({ field: 'env.holiday', op: 'eq', value: '' }, { hour: 10 }), true);
  assert.deepEqual(DSL.validateCondition({ field: 'env.season', op: 'eq', value: 'spring' }), []);
});

test('r9 data: season/holiday behaviors + pools complete and valid', () => {
  const byId = Object.fromEntries(BEHAVIORS.behaviors.map((b) => [b.id, b]));
  for (const s of SE.SEASONS) assert.ok(byId['talk.season_' + s], s);
  assert.ok(byId['talk.night_patrol']);
  assert.ok(byId['talk.weather_snow'] && byId['talk.weather_cloud']);
  for (const id of Object.keys(SE.HOLIDAYS)) {
    const b = byId['talk.holiday_' + id];
    assert.ok(b, id);
    assert.deepEqual(b.conditions, { field: 'env.holiday', op: 'eq', value: id });
    assert.equal(b.dialoguePool, 'holiday_' + id);
    assert.ok(b.dailyCap <= 3 && b.cooldownMs >= 3600000, id + ' restrained');
  }
  // Every referenced pool exists in all three voices with real lines.
  for (const voice of ['tuanzi', 'juzi', 'neutral']) {
    const scenes = SEASON_DIALOGUES.packs[voice].scenes;
    for (const b of BEHAVIORS.behaviors) {
      if (!/^(season_|holiday_|night_patrol|weather_snow|weather_cloud)/.test(b.dialoguePool || '')) continue;
      assert.ok(Array.isArray(scenes[b.dialoguePool]) && scenes[b.dialoguePool].length >= 1,
        voice + ' pool ' + b.dialoguePool);
    }
    const rd = V.validateDialogues(SEASON_DIALOGUES.packs[voice]);
    assert.equal(rd.valid, true, voice + ' ' + JSON.stringify(rd.errors));
    for (const lines of Object.values(scenes)) {
      for (const line of lines) assert.ok(line.text.length <= 28, line.id + ' short');
    }
  }
});

test('r9 engine: holiday talk fires only on the holiday, quiet suppresses', () => {
  const packs = {};
  for (const voice of Object.keys(DIALOGUES.packs)) {
    packs[voice] = Object.assign({}, DIALOGUES.packs[voice], {
      scenes: Object.assign({}, DIALOGUES.packs[voice].scenes,
        SEASON_DIALOGUES.packs[voice].scenes)
    });
  }
  const engine = BE.createBehaviorEngine({
    behaviors: BEHAVIORS, dialoguePacks: packs, rng: seededRng(11)
  });
  const base = {
    petId: 'tuanzi', hour: 10, minute: 0, weekday: 5, focus: false, quiet: false,
    energy: 60, mood: 60, petState: 'idle', edge: 'none', idleMs: 60000,
    awayHours: 0, combo: 0, weather: 'clear', season: 'winter', holiday: 'christmas',
    activePriority: null, event: {}
  };
  let holidayLines = 0;
  let now = Date.UTC(2026, 11, 25, 10, 0, 0);
  for (let i = 0; i < 40; i++) {
    const decision = engine.tick(base, now + i * 30000);
    if (decision && decision.speech && /圣诞|礼物|松树|红帽子|雪花球/.test(decision.speech.text)) {
      holidayLines += 1;
    }
  }
  assert.ok(holidayLines >= 1, 'christmas line fired on christmas');
  const quietEngine = BE.createBehaviorEngine({
    behaviors: BEHAVIORS, dialoguePacks: packs, rng: seededRng(11)
  });
  for (let i = 0; i < 20; i++) {
    const decision = quietEngine.tick(
      Object.assign({}, base, { quiet: true }), now + i * 30000);
    assert.ok(!decision || !decision.speech, 'quiet never speaks');
  }
});

test('r9 wiring: host, wardrobe switches, script order, free (no Pro lock)', () => {
  const host = fs.readFileSync(path.join(ROOT, 'web/engine/pet-engine.js'), 'utf8');
  assert.ok(host.includes('seasonEnv.v1'), 'prefs persisted');
  assert.ok(host.includes('drawAmbientParticles') && host.includes('drawNightLantern')
    && host.includes('drawHolidayProp'), 'renderers wired');
  assert.ok(host.includes('maybeHolidayGreeting'), 'greeting wired');
  assert.ok(host.includes('getSeasonEnvPrefs') && host.includes('setSeasonEnvPrefs'), 'API');
  assert.ok(!/isPro\(\)[^\n]*season/i.test(host), 'season layer not Pro-locked');
  const wardrobe = fs.readFileSync(path.join(ROOT, 'web/tools/wardrobe.js'), 'utf8');
  assert.ok(wardrobe.includes('btn-pref-season') && wardrobe.includes('btn-pref-weather')
    && wardrobe.includes('btn-pref-seasonpick'), 'switches in wardrobe prefs');
  assert.ok(wardrobe.includes('本地推导'), 'weather labelled as derivation');
  const index = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  const order = ['season-env.js', 'season-dialogue.js', 'pet-engine.js']
    .map((f) => index.indexOf(f));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), 'script order');
  const app = fs.readFileSync(path.join(ROOT, 'web/app.js'), 'utf8');
  assert.ok(app.includes("seasonEnv: 'engine/season-env.js'"), 'app module list');
  assert.ok(app.includes('PetApp.seasonDialogue'), 'app getter');
});
