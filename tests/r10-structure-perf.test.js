'use strict';
// R10: god-file first cut (town-catalog / sprite-maps / pet-helpers /
// fx-sprites / perf-budget) + performance budget gates.
// Split is verbatim-move only: identity, behaviour tables and wiring order
// are asserted so a future edit cannot silently drift the hosts apart.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const lineCount = (rel) => read(rel).split('\n').length;

const helpers = require('../web/engine/pet-helpers.js');
const maps = require('../web/engine/sprite-maps.js');
const fx = require('../web/engine/fx-sprites.js');
const budget = require('../web/engine/perf-budget.js');

function seededRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}
function avgMs(n, fn) {
  for (let i = 0; i < Math.min(200, n); i++) fn(i);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < n; i++) fn(i);
  return Number(process.hrtime.bigint() - t0) / 1e6 / n;
}

// ---------- structure: verbatim-move identity ----------


test('r10 pet-helpers: version compare + hot-update freshness table', () => {
  assert.ok(helpers.compareShellVersions('1.1.0', '1.0.1') > 0);
  assert.ok(helpers.compareShellVersions('1.0.1', '1.1.0') < 0);
  assert.equal(helpers.compareShellVersions('1.1', '1.1.0'), 0);
  assert.equal(helpers.compareShellVersions(null, '0'), 0);
  assert.equal(helpers.isNewerVersion('20261227-030000', '20261227-023000'), true);
  assert.equal(helpers.isNewerVersion('20261227-023000', '20261227-030000'), false);
  assert.equal(helpers.isNewerVersion('20261227-023000', '20261227-023000'), false);
  assert.equal(helpers.isNewerVersion('', '20261227-023000'), false);
  assert.equal(helpers.isNewerVersion('dev', '20261227-023000'), true); // non-ts remote = newer (legacy rule)
});

test('r10 pet-helpers: daily-greeting date parsing is strict and DST-safe', () => {
  assert.equal(helpers.getLocalDateKey(new Date(2026, 11, 27)), '2026-12-27');
  assert.equal(helpers.parseLocalDateDayNum('2026-12-27') - helpers.parseLocalDateDayNum('2026-12-24'), 3);
  assert.equal(helpers.parseLocalDateDayNum('2026-02-30'), null);
  assert.equal(helpers.parseLocalDateDayNum('2026-13-01'), null);
  assert.equal(helpers.parseLocalDateDayNum('27/12/2026'), null);
  assert.equal(helpers.parseLocalDateDayNum(null), null);
  assert.equal(helpers.parseSafeNonNegInt('42'), 42);
  assert.equal(helpers.parseSafeNonNegInt(-1), 0);
  assert.equal(helpers.parseSafeNonNegInt('4.5'), 0);
  const today = helpers.parseLocalDateDayNum('2026-12-27');
  assert.equal(helpers.parsePendingGap({ date: '2026-12-27', gapDays: 5 }, today), 5);
  assert.equal(helpers.parsePendingGap({ date: '2026-12-26', gapDays: 5 }, today), 0);
  assert.equal(helpers.parsePendingGap({ date: '2026-12-27', gapDays: 2 }, today), 0);
  assert.equal(helpers.getTimeOfDayBucket(9), 'morning');
  assert.equal(helpers.getTimeOfDayBucket(13), 'noon');
  assert.equal(helpers.getTimeOfDayBucket(16), 'afternoon');
  assert.equal(helpers.getTimeOfDayBucket(20), 'evening');
  assert.equal(helpers.getTimeOfDayBucket(2), 'lateNight');
  assert.equal(helpers.pickRotatingLine(['a', 'b', 'c'], -4), 'b');
  assert.equal(helpers.clampAdjNum('x', 0, 1, 0.5), 0.5);
  assert.equal(helpers.clampAdjNum(2, 0, 1, 0.5), 1);
  assert.equal(helpers.clampSquash(99), helpers.SQUASH_MAX);
  assert.equal(helpers.clampSquash(0), helpers.SQUASH_MIN);
});

test('r10 sprite-maps: rectangular rows, palettes cover every ink char', () => {
  const pairs = [
    ['ACC_SHADES_MAP', 'ACC_SHADES_PAL'], ['ACC_SPROUT_MAP', 'ACC_SPROUT_PAL'],
    ['ACC_CROWN_MAP', 'ACC_CROWN_PAL'], ['ACC_HALO_MAP', 'ACC_HALO_PAL']
  ];
  for (const [mapName, palName] of pairs) {
    const map = maps[mapName];
    const w = map[0].length;
    for (const row of map) {
      assert.equal(row.length, w, mapName + ' rectangular');
      for (const ch of row) {
        if (ch !== '.') assert.ok(maps[palName][ch], mapName + ' palette has ' + ch);
      }
    }
  }
  for (const name of ['OVERLAY_SWEAT_MAP', 'OVERLAY_QMARK_MAP', 'OVERLAY_PAW_MAP']) {
    const w = maps[name][0].length;
    for (const row of maps[name]) assert.equal(row.length, w, name + ' rectangular');
  }
  assert.deepEqual(maps.UNIVERSAL_ACC_IDS, ['halo', 'sprout', 'crown', 'shades']);
});

test('r10 fx-sprites: painters draw exactly the ink cells of their maps', () => {
  let rects = 0;
  const ctx = {
    save() {}, restore() {}, fillRect() { rects += 1; },
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    set fillStyle(v) {}, set globalAlpha(v) {}
  };
  const s = fx.createFxSprites(ctx);
  const ink = (map) => map.join('').split('').filter((c) => c !== '.').length;
  rects = 0; s.drawPixelApple(100, 100);
  assert.equal(rects, ink(fx.PIXEL_APPLE_MAP));
  rects = 0; s.drawPixelHeart(0, 0, 1);
  assert.equal(rects, ink(fx.PIXEL_HEART_MAP));
});

// ---------- structure: wiring + ceilings ----------

test('r10 wiring: index.html load order and app.js module registry', () => {
  const index = read('web/index.html');
  const at = (name) => {
    const i = index.indexOf('engine/' + name);
    assert.ok(i > 0, name + ' in index.html');
    return i;
  };
  assert.ok(at('perf-budget.js') < at('sprite-maps.js'));
  assert.ok(at('sprite-maps.js') < at('sprite-renderer.js'));
  assert.ok(at('pet-helpers.js') < at('pet-engine.js'));
  assert.ok(at('fx-sprites.js') < at('pet-engine.js'));
  const app = read('web/app.js');
  for (const name of ['perfBudget', 'spriteMaps', 'petHelpers', 'fxSprites']) {
    assert.ok(app.includes(name + ':'), 'app.js registers ' + name);
    assert.ok(app.includes('window.PetApp.' + name), 'app.js getter for ' + name);
  }
});

test('r10 wiring: hosts read caps/tiers from perf-budget, values unchanged', () => {
  const pet = read('web/engine/pet-engine.js');
  assert.ok(pet.includes('const MAX_PARTICLES = perfBudget.PARTICLE_CAPS.fx;'));
  assert.ok(pet.includes('return FRAME_MS.nap') || pet.includes('FRAME_MS.nap : FRAME_MS.idle'));
  assert.ok(!/return pet\.state === 'nap' \? 200 : 100/.test(pet), 'no stale frame literals');
  assert.equal(budget.PARTICLE_CAPS.fx, 120);
  assert.equal(budget.CACHE_CAPS, undefined, 'sheet caches deleted with import pipeline');
  assert.equal(budget.MESH_CAPS, undefined, 'mesh caps deleted with pseudo-rig');
});

test('r10 ceilings: god files shrank, new modules stay small, no eval', () => {
  assert.ok(lineCount('web/engine/pet-engine.js') <= 4800, 'pet-engine ceiling');
  assert.ok(lineCount('web/engine/sprite-renderer.js') <= 2250, 'sprite-renderer ceiling');
  for (const rel of ['web/engine/sprite-maps.js',
    'web/engine/pet-helpers.js', 'web/engine/fx-sprites.js', 'web/engine/perf-budget.js']) {
    assert.ok(lineCount(rel) <= 550, rel + ' stays a focused module');
    assert.ok(!/\beval\s*\(|new Function/.test(read(rel)), rel + ' no eval');
  }
});

// ---------- performance budget gates ----------

test('r10 perf: frame tiers keep idle/nap throttling contract', () => {
  const f = budget.FRAME_INTERVAL_MS;
  assert.equal(f.active, 0);
  assert.ok(f.slow < f.calm && f.calm < f.idle && f.idle < f.nap, 'tier ordering');
  assert.ok(f.idle >= 100, 'idle at most 10fps');
  assert.ok(f.nap >= 200, 'nap at most 5fps');
  assert.ok(Object.isFrozen(f) && Object.isFrozen(budget.PARTICLE_CAPS));
  assert.equal(budget.withinTickBudget('directorTick', 0.01), true);
  assert.equal(budget.withinTickBudget('directorTick', 99), false);
  assert.equal(budget.withinTickBudget('nope', 0.01), false);
});


test('r10 perf: behavior tick + DSL evaluate averages within budget', () => {
  const BE = require('../web/engine/behavior-engine.js');
  const BEHAVIORS = require('../web/data/behaviors-base.js');
  const DIALOGUES = require('../web/data/dialogue-pools.js');
  const DSL = require('../web/engine/condition-dsl.js');
  const eng = BE.createBehaviorEngine({ behaviors: BEHAVIORS, dialoguePacks: DIALOGUES.packs, rng: seededRng(42) });
  const snap = {
    petId: 'tuanzi', hour: 10, minute: 30, weekday: 6, focus: false, quiet: false,
    energy: 60, mood: 60, petState: 'idle', edge: 'none', idleMs: 20000,
    awayHours: 0, combo: 0, weather: 'unknown', activePriority: null, event: {}
  };
  const avgBehavior = avgMs(5000, (i) => eng.tick(snap, 1000000 + i * 1000));
  assert.ok(budget.withinTickBudget('behaviorDecide', avgBehavior),
    'behaviorDecide avg ' + avgBehavior.toFixed(4) + 'ms');
  const cond = { all: [
    { any: [{ field: 'time.weekday', op: 'eq', value: 1 }, { field: 'time.hour', op: 'gte', value: 12 }] },
    { not: { field: 'mode.focus', op: 'eq', value: true } },
    { field: 'pet.mood', op: 'between', value: [40, 90] }
  ] };
  const avgDsl = avgMs(20000, () => DSL.evaluate(cond, snap));
  assert.ok(budget.withinTickBudget('dslEvaluate', avgDsl), 'dslEvaluate avg ' + avgDsl.toFixed(4) + 'ms');
});



