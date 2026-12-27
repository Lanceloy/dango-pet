// R4: Western Town progression engine — soft floors, bond caps, mood/energy
// tiers & weight multipliers, todo/pomodoro/water reward loops, clock skew &
// 04:00 logical date rollover, 90-day economy simulation, shop/feed/equip,
// mail/badges, save migration/sanitization, and host wiring checks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const ENGINE_PATH = path.join(root, 'web/engine/town-engine.js');

let TE = null;
let loadError = null;
try {
  TE = require('../web/engine/town-engine.js');
} catch (err) {
  loadError = err;
}

function requireEngine() {
  if (!TE) {
    assert.fail('town-engine.js failed to load: ' + (loadError ? loadError.message : 'missing'));
  }
  return TE;
}

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

function localTime(y, mo, d, h = 10, mi = 0, s = 0) {
  return new Date(y, mo - 1, d, h, mi, s, 0).getTime();
}

function makeClock(startMs) {
  let t = startMs;
  const now = () => t;
  now.set = (ms) => { t = ms; };
  now.advance = (ms) => { t += ms; return t; };
  return now;
}

function createFakeStorage(initial) {
  const map = Object.create(null);
  if (initial && typeof initial === 'object') {
    for (const [k, v] of Object.entries(initial)) {
      map[k] = v;
    }
  }
  let setCalls = 0;
  return {
    get(key, fallback) {
      return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : fallback;
    },
    set(key, val) {
      setCalls += 1;
      map[key] = val;
    },
    raw: map,
    getSetCalls: () => setCalls,
    clone() {
      const copy = Object.create(null);
      for (const k of Object.keys(map)) {
        copy[k] = map[k] === undefined ? undefined : JSON.parse(JSON.stringify(map[k]));
      }
      return createFakeStorage(copy);
    }
  };
}

function makeStore(opts = {}) {
  const eng = requireEngine();
  const storage = opts.storage || createFakeStorage(opts.initialStorage);
  const now = opts.now || makeClock(opts.startMs ?? localTime(2026, 12, 26, 10, 0, 0));
  const rng = opts.rng || seededRng(opts.seed ?? 42);
  let charId = opts.charId || 'cowboy-panda';
  const getCharId = opts.getCharId || (() => charId);
  const store = eng.createTownStore({ storage, now, rng, getCharId });
  return { store, storage, now, setCharId: (id) => { charId = id; } };
}

// Contract field helpers (tolerant of equivalent nesting, strict on values)
const VALID_TAILS = new Set(['neutral', 'happy', 'curious', 'tucked', 'sleepy', 'playful']);
const HOUR_MS = 3600000;
const MIN_MS = 60000;

function readTierStars(v) {
  return typeof v === 'number' ? v : (v && v.stars);
}
function readBondThreshold(entry) {
  if (typeof entry === 'number') return entry;
  return entry.threshold ?? entry.minBond ?? entry.min ?? entry.bond;
}
function readBondLevel(res) {
  return typeof res === 'number' ? res : (res && res.level);
}
function getStars(snap) {
  return snap.wallet.stars;
}
function getFoodCount(snap, id) {
  const foods = snap.inventory && snap.inventory.foods;
  return (foods && Object.prototype.hasOwnProperty.call(foods, id)) ? foods[id] : 0;
}
function getMailList(snap) {
  if (Array.isArray(snap.mail)) return snap.mail;
  if (snap.mail && Array.isArray(snap.mail.items)) return snap.mail.items;
  if (snap.mail && Array.isArray(snap.mail.inbox)) return snap.mail.inbox;
  if (snap.mail && Array.isArray(snap.mail.letters)) return snap.mail.letters;
  return [];
}
function mailStars(m) {
  if (!m) return 0;
  if (typeof m.stars === 'number') return m.stars;
  if (m.reward && typeof m.reward.stars === 'number') return m.reward.stars;
  return 0;
}
function getUnlockedBadgeIds(snap) {
  const src = snap.badges ?? (snap.state && snap.state.badges)
    ?? (snap.inventory && snap.inventory.badges) ?? [];
  if (Array.isArray(src)) {
    return src.map((b) => (typeof b === 'string' ? b : (b && b.id))).filter(Boolean);
  }
  if (src && typeof src === 'object') {
    return Object.keys(src).filter((k) => Boolean(src[k]));
  }
  return [];
}
function getPostcardIds(snap) {
  const src = snap.postcards ?? (snap.mail && snap.mail.postcards)
    ?? (snap.inventory && snap.inventory.postcards)
    ?? (snap.state && snap.state.postcards) ?? [];
  if (Array.isArray(src)) {
    return src.map((p) => (typeof p === 'string' ? p : (p && p.id))).filter(Boolean);
  }
  if (src && typeof src === 'object') {
    return Object.keys(src).filter((k) => Boolean(src[k]));
  }
  return [];
}
function isEquippedId(eq, id) {
  if (!eq || typeof eq !== 'object') return false;
  for (const val of Object.values(eq)) {
    if (val === id) return true;
    if (Array.isArray(val) && val.includes(id)) return true;
    if (val && typeof val === 'object' && isEquippedId(val, id)) return true;
  }
  return false;
}
function isDecorItem(a) {
  const slot = String(a.slot || a.kind || a.category || '').toLowerCase();
  return slot.includes('decor') || slot.includes('desk');
}
function isCommonAccessory(a) {
  const tag = String(a.tier || a.rarity || a.pool || a.group || '').toLowerCase();
  return tag === 'common';
}
function foodBaseMood(f) {
  return f.mood ?? f.moodGain ?? f.moodDelta;
}
function badgeName(b) {
  return b.name || b.title || b.label;
}

// ---------------------------------------------------------------------------
// 1. Contract exports & catalog integrity
// ---------------------------------------------------------------------------
test('r4 contract: exports, catalog counts, totals, tiers, bond levels', () => {
  const eng = requireEngine();
  assert.ok(eng.CONFIG && typeof eng.CONFIG === 'object');
  assert.equal(eng.FOOD_CATALOG.length, 12);
  assert.equal(eng.ACCESSORY_CATALOG.length, 16);
  assert.equal(eng.BADGES.length, 8);
  assert.equal(eng.DAILY_LETTERS.length, 30); // R23: 14 -> 30 letters
  assert.equal(eng.POSTCARDS.length, 12);
  assert.equal(eng.STAMP_LINES.length, 5);
  assert.equal(eng.EMPTY_BOARD_LINES.length, 2);

  // BOUNTY_TIERS
  assert.equal(readTierStars(eng.BOUNTY_TIERS.bronze), 10);
  assert.equal(readTierStars(eng.BOUNTY_TIERS.silver), 30);
  assert.equal(readTierStars(eng.BOUNTY_TIERS.gold), 100);

  // BOND_LEVELS thresholds [0, 60, 260, 700, 1500, 3000]
  assert.equal(eng.BOND_LEVELS.length, 6);
  assert.deepEqual(eng.BOND_LEVELS.map(readBondThreshold), [0, 60, 260, 700, 1500, 3000]);
  assert.equal(readBondLevel(eng.getBondLevel(0)), 0);
  assert.equal(readBondLevel(eng.getBondLevel(59)), 0);
  assert.equal(readBondLevel(eng.getBondLevel(60)), 1);
  assert.equal(readBondLevel(eng.getBondLevel(260)), 2);
  assert.equal(readBondLevel(eng.getBondLevel(700)), 3);
  assert.equal(readBondLevel(eng.getBondLevel(1500)), 4);
  assert.equal(readBondLevel(eng.getBondLevel(3000)), 5);
  assert.equal(readBondLevel(eng.getBondLevel(99999)), 5);

  // Catalog totals and positive integer prices
  const totalAccPrice = eng.ACCESSORY_CATALOG.reduce((sum, a) => sum + a.price, 0);
  assert.equal(totalAccPrice, 12530);
  const commonAcc = eng.ACCESSORY_CATALOG.filter(isCommonAccessory);
  assert.equal(commonAcc.length, 6);
  assert.equal(commonAcc.reduce((sum, a) => sum + a.price, 0), 1970);

  for (const item of [...eng.FOOD_CATALOG, ...eng.ACCESSORY_CATALOG]) {
    assert.ok(Number.isInteger(item.price) && item.price > 0, `invalid price for ${item.id}`);
  }
  assert.equal(new Set(eng.FOOD_CATALOG.map((f) => f.id)).size, 12);
  assert.equal(new Set(eng.ACCESSORY_CATALOG.map((a) => a.id)).size, 16);

  // Required functions
  for (const fn of [
    'getLogicalDate', 'getBondLevel', 'getTiers', 'computeWeightMultipliers',
    'hashTitle', 'migrateTodos', 'sanitizeState', 'sanitizeWallet',
    'sanitizeInventory', 'sanitizeMail', 'createTownStore', 'simulateBaseline'
  ]) {
    assert.equal(typeof eng[fn], 'function', `missing export ${fn}`);
  }
});

// ---------------------------------------------------------------------------
// 2. Soft floors & energy dynamics
// ---------------------------------------------------------------------------
test('r4 soft floors: mood 75 online 40h -> 25 not below; daytime energy 20h -> 20', () => {
  const { store, now } = makeStore({
    initialStorage: { 'town.state': { mood: 75, energy: 80, bond: 0 } }
  });

  // 20h daytime online: energy reaches soft floor 20 and stays there
  for (let i = 0; i < 20; i++) {
    now.advance(HOUR_MS);
    store.tick({ elapsedMs: HOUR_MS, hour: 12, isNapping: false, patrolling: false, offline: false });
  }
  assert.equal(store.getSnapshot().state.energy, 20, 'daytime 20h hits energy floor 20');

  // Continue another 20h (total 40h online): mood hits soft floor 25, neither drops below floor
  for (let i = 0; i < 20; i++) {
    now.advance(HOUR_MS);
    store.tick({ elapsedMs: HOUR_MS, hour: 12, isNapping: false, patrolling: false, offline: false });
  }
  const after40 = store.getSnapshot().state;
  assert.equal(after40.mood, 25, 'online 40h hits mood floor 25');
  assert.equal(after40.energy, 20, 'energy never drops below floor 20');

  // Extra 10h confirms soft floors hold
  for (let i = 0; i < 10; i++) {
    now.advance(HOUR_MS);
    store.tick({ elapsedMs: HOUR_MS, hour: 12, isNapping: false, patrolling: false, offline: false });
  }
  const after50 = store.getSnapshot().state;
  assert.equal(after50.mood, 25);
  assert.equal(after50.energy, 20);
});

test('r4 energy dynamics: night 2h -12, nap 3h +36 cap 100, offline energy cap 95 & mood floor 25', () => {
  // Night 2h -> -12 energy
  const nightCtx = makeStore({
    initialStorage: { 'town.state': { mood: 75, energy: 80, bond: 0 } }
  });
  for (let i = 0; i < 2; i++) {
    nightCtx.now.advance(HOUR_MS);
    nightCtx.store.tick({ elapsedMs: HOUR_MS, hour: 23, isNapping: false, patrolling: false, offline: false });
  }
  assert.ok(Math.abs(nightCtx.store.getSnapshot().state.energy - 68) < 1e-6, 'night 2h should lose 12 energy');

  // Nap 3h -> +36 energy
  const napCtx = makeStore({
    initialStorage: { 'town.state': { mood: 75, energy: 50, bond: 0 } }
  });
  for (let i = 0; i < 3; i++) {
    napCtx.now.advance(HOUR_MS);
    napCtx.store.tick({ elapsedMs: HOUR_MS, hour: 14, isNapping: true, patrolling: false, offline: false });
  }
  assert.ok(Math.abs(napCtx.store.getSnapshot().state.energy - 86) < 1e-6, 'nap 3h should gain 36 energy');

  // Nap 3h capped at 100
  const napCapCtx = makeStore({
    initialStorage: { 'town.state': { mood: 75, energy: 80, bond: 0 } }
  });
  for (let i = 0; i < 3; i++) {
    napCapCtx.now.advance(HOUR_MS);
    napCapCtx.store.tick({ elapsedMs: HOUR_MS, hour: 14, isNapping: true, patrolling: false, offline: false });
  }
  assert.equal(napCapCtx.store.getSnapshot().state.energy, 100, 'nap energy caps at 100');

  // Offline 120h -> energy caps at 95 (not 100), mood floors at 25
  const offCtx = makeStore({
    initialStorage: { 'town.state': { mood: 75, energy: 30, bond: 0 } }
  });
  offCtx.now.advance(120 * HOUR_MS);
  offCtx.store.tick({ elapsedMs: 120 * HOUR_MS, hour: 12, isNapping: false, patrolling: false, offline: true });
  const offState = offCtx.store.getSnapshot().state;
  assert.equal(offState.energy, 95, 'offline energy recovery caps at 95');
  assert.equal(offState.mood, 25, 'offline mood stops at soft floor 25');
});

// ---------------------------------------------------------------------------
// 3. Bond monotonic + caps
// ---------------------------------------------------------------------------
test('r4 bond: pet_head x10 spaced 61s -> bond +15 only, mood still rises', () => {
  const { store, now } = makeStore({
    initialStorage: { 'town.state': { mood: 30, energy: 80, bond: 0 } }
  });
  let prevBond = 0;
  let moodAt5 = 0;
  for (let i = 0; i < 10; i++) {
    if (i > 0) now.advance(61000);
    store.applyInteraction('pet_head');
    const st = store.getSnapshot().state;
    assert.ok(st.bond >= prevBond, 'bond must be monotonic');
    prevBond = st.bond;
    if (i === 4) moodAt5 = st.mood;
  }
  const finalState = store.getSnapshot().state;
  assert.equal(finalState.bond, 15, 'pet_head bond caps at +15/day');
  assert.ok(finalState.mood > moodAt5, 'mood continues rising even after pet_head bond cap');
});

test('r4 bond: poke_combo never lowers mood/bond; daily bond cap 120', () => {
  const { store, now } = makeStore({
    initialStorage: {
      'town.state': { mood: 75, energy: 80, bond: 20 },
      'town.wallet': { stars: 5000 }
    }
  });

  // poke_combo never punishes mood or bond
  for (let i = 0; i < 6; i++) {
    now.advance(5000);
    store.applyInteraction('poke_combo');
    const st = store.getSnapshot().state;
    assert.ok(st.mood >= 75, 'poke_combo must not lower mood');
    assert.ok(st.bond >= 20, 'poke_combo must not lower bond');
  }

  // Push bond gains from multiple sources within one logical day -> capped at +120
  const startBond = store.getSnapshot().state.bond;
  for (let i = 0; i < 30; i++) {
    now.advance(61000);
    store.applyInteraction('pet_head');
    store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 12 });
    store.settleTodo({
      todo: { id: 'b_' + i, text: '羁绊测试_' + i, done: true, tier: 'bronze', rewardedAt: null },
      activeRemaining: 5,
      completedTodayCount: i + 1
    });
  }
  const gained = store.getSnapshot().state.bond - startBond;
  assert.equal(gained, 120, 'total bond gained in one logical day caps at 120');
});

// ---------------------------------------------------------------------------
// 4. Tiers & weight multipliers
// ---------------------------------------------------------------------------
test('r4 tiers & weights: sleepy, bright, cozy multipliers and 0.05 floor', () => {
  const eng = requireEngine();
  const sleepyState = { mood: 65, energy: 20, bond: 0 };
  const brightState = { mood: 95, energy: 65, bond: 0 };
  const cozyState = { mood: 30, energy: 65, bond: 0 };

  const tSleepy = eng.getTiers(sleepyState);
  const tBright = eng.getTiers(brightState);
  const tCozy = eng.getTiers(cozyState);
  assert.ok(tSleepy && tBright && tCozy);
  assert.notDeepEqual(tSleepy, tBright);
  assert.notDeepEqual(tBright, tCozy);

  const sleepy = eng.computeWeightMultipliers(sleepyState, { hour: 14, patrolling: false, idleLong: false });
  assert.ok(sleepy.multipliers.yawn >= 2.4, `sleepy yawn ${sleepy.multipliers.yawn} >= 2.4`);
  assert.ok(sleepy.multipliers.nap >= 2.4, `sleepy nap ${sleepy.multipliers.nap} >= 2.4`);
  assert.ok(sleepy.multipliers.wallClimb <= 0.35, `sleepy wallClimb ${sleepy.multipliers.wallClimb} <= 0.35`);
  assert.equal(sleepy.idleTailEmotion, 'sleepy');

  const bright = eng.computeWeightMultipliers(brightState, { hour: 14, patrolling: false, idleLong: false });
  assert.ok(Math.abs(bright.multipliers.tailPlay - 1.6) < 1e-6, `bright tailPlay ${bright.multipliers.tailPlay} === 1.6`);

  const cozy = eng.computeWeightMultipliers(cozyState, { hour: 14, patrolling: false, idleLong: false });
  assert.ok(Math.abs(cozy.multipliers.sitEdge - 1.5) < 1e-6, `cozy sitEdge ${cozy.multipliers.sitEdge} === 1.5`);

  // Every multiplier across extreme combinations is >= 0.05
  for (const mood of [25, 60, 100]) {
    for (const energy of [20, 60, 100]) {
      for (const hour of [2, 12, 22]) {
        for (const patrolling of [false, true]) {
          for (const idleLong of [false, true]) {
            const res = eng.computeWeightMultipliers({ mood, energy, bond: 500 }, { hour, patrolling, idleLong });
            assert.ok(VALID_TAILS.has(res.idleTailEmotion), `invalid tail: ${res.idleTailEmotion}`);
            for (const [k, v] of Object.entries(res.multipliers)) {
              assert.ok(Number.isFinite(v) && v >= 0.05, `${k}=${v} must be >= 0.05`);
            }
          }
        }
      }
    }
  }
});

test('r4 weights: night countStars > day, tail mapping per tier/patrolling, gazeMultiplier grows with bond', () => {
  const eng = requireEngine();
  const base = { mood: 65, energy: 65, bond: 0 };
  const day = eng.computeWeightMultipliers(base, { hour: 12, patrolling: false, idleLong: false });
  const night = eng.computeWeightMultipliers(base, { hour: 22, patrolling: false, idleLong: false });
  assert.ok(night.multipliers.countStars > day.multipliers.countStars, 'night countStars > day');

  // Tail emotion mapping across tiers & patrolling
  const patrol = eng.computeWeightMultipliers(base, { hour: 14, patrolling: true, idleLong: false });
  const bright = eng.computeWeightMultipliers({ mood: 95, energy: 70, bond: 0 }, { hour: 14, patrolling: false, idleLong: false });
  const sleepy = eng.computeWeightMultipliers({ mood: 65, energy: 20, bond: 0 }, { hour: 14, patrolling: false, idleLong: false });
  assert.ok(VALID_TAILS.has(patrol.idleTailEmotion));
  assert.equal(sleepy.idleTailEmotion, 'sleepy');
  assert.ok(bright.idleTailEmotion === 'happy' || bright.idleTailEmotion === 'playful',
    `bright tail expected happy/playful, got ${bright.idleTailEmotion}`);
  assert.notEqual(patrol.idleTailEmotion, 'sleepy');

  // gazeMultiplier grows monotonically with bond level
  const thresholds = [0, 60, 260, 700, 1500, 3000];
  const gazes = thresholds.map((bond) =>
    eng.computeWeightMultipliers({ mood: 65, energy: 65, bond }, { hour: 14, patrolling: false, idleLong: false }).gazeMultiplier
  );
  for (let i = 1; i < gazes.length; i++) {
    assert.ok(gazes[i] >= gazes[i - 1], `gaze[${i}]=${gazes[i]} < gaze[${i - 1}]=${gazes[i - 1]}`);
  }
  assert.ok(gazes[gazes.length - 1] > gazes[0], 'gazeMultiplier at Lv5 must exceed Lv0');
});

// ---------------------------------------------------------------------------
// 5. Todo anti-farm
// ---------------------------------------------------------------------------
test('r4 todo: bronze +10, mutates rewardedAt, uncheck/recheck +0 already_rewarded', () => {
  const { store } = makeStore();
  const startStars = getStars(store.getSnapshot());
  const todo = { id: 'td_1', text: '整理桌面文件', done: true, tier: 'bronze', rewardedAt: null };

  const r1 = store.settleTodo({ todo, activeRemaining: 2, completedTodayCount: 1 });
  assert.equal(r1.granted, 10);
  assert.ok(todo.rewardedAt != null, 'settleTodo must mutate todo.rewardedAt');
  const afterFirst = getStars(store.getSnapshot());
  assert.equal(afterFirst - startStars, 10);

  // Uncheck and recheck same todo
  todo.done = false;
  todo.done = true;
  const r2 = store.settleTodo({ todo, activeRemaining: 2, completedTodayCount: 1 });
  assert.equal(r2.granted, 0);
  assert.equal(r2.reason, 'already_rewarded');
  assert.equal(getStars(store.getSnapshot()), afterFirst, 'balance unchanged on recheck');
});

test('r4 todo: same title x3 silver -> 30, 30, 0 title_cap; daily cap 3 gold -> 100+100+20', () => {
  const eng = requireEngine();
  const h1 = eng.hashTitle('回复客户邮件');
  const h2 = eng.hashTitle('  回复客户邮件  ');
  const h3 = eng.hashTitle('另一个任务');
  assert.equal(typeof h1, 'string');
  assert.ok(h1.length > 0);
  assert.equal(h1, h2, 'hashTitle should normalize whitespace');
  assert.notEqual(h1, h3, 'different titles produce different hashes');

  const ctx1 = makeStore();
  const s1 = ctx1.store.settleTodo({
    todo: { id: 's1', text: '回复客户邮件', done: true, tier: 'silver', rewardedAt: null },
    activeRemaining: 3, completedTodayCount: 1
  });
  const s2 = ctx1.store.settleTodo({
    todo: { id: 's2', text: '回复客户邮件', done: true, tier: 'silver', rewardedAt: null },
    activeRemaining: 2, completedTodayCount: 2
  });
  const s3 = ctx1.store.settleTodo({
    todo: { id: 's3', text: '回复客户邮件', done: true, tier: 'silver', rewardedAt: null },
    activeRemaining: 1, completedTodayCount: 3
  });
  assert.equal(s1.granted, 30);
  assert.equal(s2.granted, 30);
  assert.equal(s3.granted, 0);
  assert.equal(s3.reason, 'title_cap');

  // Daily todo cap: 3 gold different titles -> 100 + 100 + 20 (=220)
  const ctx2 = makeStore();
  const g1 = ctx2.store.settleTodo({
    todo: { id: 'g1', text: '悬赏任务一', done: true, tier: 'gold', rewardedAt: null },
    activeRemaining: 3, completedTodayCount: 1
  });
  const g2 = ctx2.store.settleTodo({
    todo: { id: 'g2', text: '悬赏任务二', done: true, tier: 'gold', rewardedAt: null },
    activeRemaining: 2, completedTodayCount: 2
  });
  const g3 = ctx2.store.settleTodo({
    todo: { id: 'g3', text: '悬赏任务三', done: true, tier: 'gold', rewardedAt: null },
    activeRemaining: 1, completedTodayCount: 3
  });
  const g4 = ctx2.store.settleTodo({
    todo: { id: 'g4', text: '悬赏任务四', done: true, tier: 'gold', rewardedAt: null },
    activeRemaining: 1, completedTodayCount: 4
  });
  assert.equal(g1.granted, 100);
  assert.equal(g2.granted, 100);
  assert.equal(g3.granted, 20);
  assert.equal(g4.granted, 0);
});

test('r4 todo: empty board +15 once when activeRemaining 0 and completedTodayCount >= 3', () => {
  // Fewer than 3 completed today -> no empty board bonus
  const lowCtx = makeStore();
  const b0 = getStars(lowCtx.store.getSnapshot());
  lowCtx.store.settleTodo({
    todo: { id: 'e0', text: '小事一桩', done: true, tier: 'bronze', rewardedAt: null },
    activeRemaining: 0, completedTodayCount: 2
  });
  assert.equal(getStars(lowCtx.store.getSnapshot()) - b0, 10, 'no empty board bonus when completedTodayCount < 3');

  // Reach 3 completed with activeRemaining 0 -> +10 bronze + 15 empty board = +25
  const ctx = makeStore();
  ctx.store.settleTodo({
    todo: { id: 'e1', text: '通缉令一', done: true, tier: 'bronze', rewardedAt: null },
    activeRemaining: 2, completedTodayCount: 1
  });
  ctx.store.settleTodo({
    todo: { id: 'e2', text: '通缉令二', done: true, tier: 'bronze', rewardedAt: null },
    activeRemaining: 1, completedTodayCount: 2
  });
  const beforeClear = getStars(ctx.store.getSnapshot());
  ctx.store.settleTodo({
    todo: { id: 'e3', text: '通缉令三', done: true, tier: 'bronze', rewardedAt: null },
    activeRemaining: 0, completedTodayCount: 3
  });
  const afterClear = getStars(ctx.store.getSnapshot());
  assert.equal(afterClear - beforeClear, 25, 'bronze 10 + empty board bonus 15');

  // Clearing board again same day does NOT award +15 again
  ctx.store.settleTodo({
    todo: { id: 'e4', text: '通缉令四', done: true, tier: 'bronze', rewardedAt: null },
    activeRemaining: 0, completedTodayCount: 4
  });
  assert.equal(getStars(ctx.store.getSnapshot()) - afterClear, 10, 'empty board bonus only once per day');
});

// ---------------------------------------------------------------------------
// 6. Pomodoro
// ---------------------------------------------------------------------------
test('r4 pomodoro: 25min complete -> 35 + shard; abort 9min -> 0 no mood loss; abort 15min -> 15 no bonus', () => {
  const { store } = makeStore({
    initialStorage: { 'town.state': { mood: 75, energy: 80, bond: 0 } }
  });
  const r25 = store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 14 });
  assert.equal(r25.granted, 35);
  assert.ok(r25.shardGranted, '25min completion should grant postcard shard');

  // Abort at 9min -> 0 stars, zero mood loss
  const moodBefore = store.getSnapshot().state.mood;
  const starsBefore = getStars(store.getSnapshot());
  const a9 = store.settlePomodoro({ elapsedMinutes: 9, completed: false, hour: 14 });
  assert.equal(a9.granted, 0);
  assert.ok(store.getSnapshot().state.mood >= moodBefore, 'abort 9min must not reduce mood');
  assert.equal(getStars(store.getSnapshot()), starsBefore);

  // abortPomodoro helper exists and never punishes mood
  assert.equal(typeof store.abortPomodoro, 'function');
  store.abortPomodoro({ elapsedMinutes: 9, hour: 14 });
  assert.ok(store.getSnapshot().state.mood >= moodBefore);

  // Abort at 15min -> 15 stars, no completion bonus, no shard
  const a15 = store.settlePomodoro({ elapsedMinutes: 15, completed: false, hour: 14 });
  assert.equal(a15.granted, 15);
  assert.ok(!a15.shardGranted, 'abort 15min should not grant completion shard');
});

test('r4 pomodoro: daily tier >180min halves (25min -> 17), beyond 300min -> 0', () => {
  const { store } = makeStore();
  // 6 x 30min = 180min today
  for (let i = 0; i < 6; i++) {
    const r = store.settlePomodoro({ elapsedMinutes: 30, completed: true, hour: 14 });
    assert.ok(r.granted > 0);
  }
  // Next 25min after 180min today -> floor(35 * 0.5) = 17
  const half = store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 15 });
  assert.equal(half.granted, 17, '25min after 180min should grant floor(35*0.5)=17');

  // Push past 300min total today (180 + 25 + 4*25 = 305min)
  for (let i = 0; i < 4; i++) {
    store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 16 });
  }
  const beyond = store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 17 });
  assert.equal(beyond.granted, 0, 'beyond 300min today should grant 0 stars');
});

test('r4 pomodoro: 4 completions >=15min unlock postcard & reset shards; 48 completions -> 12 unique postcards', () => {
  const { store, now } = makeStore();
  for (let i = 0; i < 3; i++) {
    const r = store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 10 });
    assert.ok(r.shardGranted);
    assert.ok(!r.postcard, 'no postcard before 4 shards');
  }
  const fourth = store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 11 });
  assert.ok(fourth.postcard, '4th completion >=15min unlocks a postcard');
  const firstCardId = typeof fourth.postcard === 'string' ? fourth.postcard : fourth.postcard.id;

  // Next completion starts fresh shard cycle (no immediate second postcard)
  const fifth = store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 12 });
  assert.ok(!fifth.postcard, 'shards reset after postcard unlock');

  // Run up to 48 total completions across days -> 12 unique postcards
  const unlocked = new Set([firstCardId]);
  for (let i = 5; i < 48; i++) {
    if (i % 8 === 0) {
      now.advance(24 * HOUR_MS);
      store.tick({ elapsedMs: HOUR_MS, hour: 10, isNapping: false, patrolling: false, offline: false });
    }
    const r = store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 10 });
    if (r.postcard) {
      unlocked.add(typeof r.postcard === 'string' ? r.postcard : r.postcard.id);
    }
  }
  assert.equal(unlocked.size, 12, '48 completions unlock all 12 unique postcards');
  assert.equal(new Set(getPostcardIds(store.getSnapshot())).size, 12);
});

// ---------------------------------------------------------------------------
// 7. Water + rest loop
// ---------------------------------------------------------------------------
test('r4 water: manual +5, energy +6, immediate cooldown block, 8/day cap', () => {
  const { store, now } = makeStore({
    startMs: localTime(2026, 12, 26, 6, 0, 0),
    initialStorage: { 'town.state': { mood: 60, energy: 50, bond: 0 } }
  });

  const r1 = store.settleWater({ source: 'manual' });
  assert.equal(r1.granted, 5);
  assert.equal(r1.restBonus || 0, 0);
  assert.ok(!r1.blockedReason);
  assert.equal(store.getSnapshot().state.energy, 56, 'water restores +6 energy');

  // Immediate second call blocked by cooldown
  const rDup = store.settleWater({ source: 'manual' });
  assert.equal(rDup.granted, 0);
  assert.equal(rDup.blockedReason, 'cooldown');

  // Complete remaining 7 rewarded cups today (spaced 61min apart within same logical day)
  for (let i = 1; i < 8; i++) {
    now.advance(61 * MIN_MS);
    const r = store.settleWater({ source: 'manual' });
    assert.equal(r.granted, 5, `cup ${i + 1} should grant 5`);
  }

  // 9th cup same logical day hits daily cap
  now.advance(61 * MIN_MS);
  const r9 = store.settleWater({ source: 'manual' });
  assert.equal(r9.granted, 0);
  assert.ok(r9.blockedReason, '9th water cup blocked by daily cap');
});

test('r4 water: resting + pomodoro_rest first +8 total (5+3), second after cooldown restBonus 0', () => {
  const { store, now } = makeStore({
    startMs: localTime(2026, 12, 26, 8, 0, 0),
    initialStorage: { 'town.state': { mood: 60, energy: 50, bond: 0 } }
  });

  store.setResting(true);
  const before1 = getStars(store.getSnapshot());
  const w1 = store.settleWater({ source: 'pomodoro_rest' });
  const after1 = getStars(store.getSnapshot());
  assert.equal(w1.restBonus, 3);
  assert.equal(after1 - before1, 8, 'first pomodoro_rest water grants +8 total (5+3)');

  // Second water after cooldown without new rest bonus -> restBonus 0, +5 only
  now.advance(61 * MIN_MS);
  const w2 = store.settleWater({ source: 'pomodoro_rest' });
  const after2 = getStars(store.getSnapshot());
  assert.equal(w2.restBonus, 0);
  assert.equal(after2 - after1, 5, 'second water gets base +5 only');
});

// ---------------------------------------------------------------------------
// 8. Clock skew guard & offline mail
// ---------------------------------------------------------------------------
test('r4 clock: -360000 triggers clockSkewGuard (no mail); -120000 false; +72h offline -> stars 18 & 1 daily mail', () => {
  const eng = requireEngine();
  const baseStorage = createFakeStorage();
  // Start 1 min after 04:00 rollover so rewinding 6 min crosses into prior logical date
  const t0 = localTime(2026, 12, 26, 4, 1, 0);
  const clock1 = makeClock(t0);
  const s1 = eng.createTownStore({
    storage: baseStorage, now: clock1, rng: seededRng(1), getCharId: () => 'cowboy-panda'
  });
  s1.startup();
  s1.flush();

  // Case A: backward 6 min (-360000ms) -> clockSkewGuard true, no mail generated
  const skewStorage = baseStorage.clone();
  const sSkew = eng.createTownStore({
    storage: skewStorage, now: makeClock(t0 - 360000), rng: seededRng(2), getCharId: () => 'cowboy-panda'
  });
  const rSkew = sSkew.startup();
  assert.equal(rSkew.clockSkewGuard, true);
  assert.equal((rSkew.generated || []).length, 0, 'no mail generated under clockSkewGuard');

  // Case B: backward 2 min (-120000ms) -> clockSkewGuard false
  const okStorage = baseStorage.clone();
  const sOk = eng.createTownStore({
    storage: okStorage, now: makeClock(t0 - 120000), rng: seededRng(3), getCharId: () => 'cowboy-panda'
  });
  const rOk = sOk.startup();
  assert.equal(rOk.clockSkewGuard, false);

  // Case C: forward 72h offline -> mail with stars 18 and exactly one daily mail
  const tDay1 = localTime(2026, 12, 26, 12, 0, 0);
  const offStorage = createFakeStorage();
  const cOff = makeClock(tDay1);
  const sInit = eng.createTownStore({
    storage: offStorage, now: cOff, rng: seededRng(4), getCharId: () => 'cowboy-panda'
  });
  sInit.startup();
  sInit.flush();
  const beforeIds = new Set(getMailList(sInit.getSnapshot()).map((m) => m.id));

  cOff.advance(72 * HOUR_MS);
  const sBack = eng.createTownStore({
    storage: offStorage, now: cOff, rng: seededRng(5), getCharId: () => 'cowboy-panda'
  });
  const rBack = sBack.startup();
  assert.equal(rBack.clockSkewGuard, false);
  assert.ok(rBack.offlineHours >= 71.9 && rBack.offlineHours <= 72.1, `offlineHours=${rBack.offlineHours}`);

  const newMails = getMailList(sBack.getSnapshot()).filter((m) => !beforeIds.has(m.id));
  const offlineMail = newMails.find((m) => mailStars(m) === 18);
  assert.ok(offlineMail, 'expected offline mail with 18 stars');
  const claimOff = sBack.claimMail(offlineMail.id);
  assert.equal(claimOff.ok, true);
  assert.equal(claimOff.stars, 18);

  const dailyMails = newMails.filter((m) => mailStars(m) === 20 || m.type === 'daily');
  assert.equal(dailyMails.length, 1, '72h offline must generate exactly one daily mail');
});

// ---------------------------------------------------------------------------
// 9. Logical date 03:59 vs 04:00 & rollover
// ---------------------------------------------------------------------------
test('r4 logical date: 03:59 vs 04:00 rollover resets daily todo cap and title hash', () => {
  const eng = requireEngine();
  assert.equal(eng.getLogicalDate(localTime(2026, 12, 26, 3, 59, 59)), '2026-12-25');
  assert.equal(eng.getLogicalDate(localTime(2026, 12, 26, 4, 0, 0)), '2026-12-26');
  assert.equal(eng.getLogicalDate(localTime(2026, 12, 26, 0, 0, 0)), '2026-12-25');
  assert.equal(eng.getLogicalDate(localTime(2026, 12, 26, 23, 59, 59)), '2026-12-26');

  // Start 5 minutes before 04:00 rollover
  const { store, now } = makeStore({ startMs: localTime(2026, 12, 26, 3, 55, 0) });

  // Hit title_cap on '每日巡检' (30, 30, 0) and exhaust daily todo cap (220)
  store.settleTodo({ todo: { id: 'r1', text: '每日巡检', done: true, tier: 'silver', rewardedAt: null }, activeRemaining: 5, completedTodayCount: 1 });
  store.settleTodo({ todo: { id: 'r2', text: '每日巡检', done: true, tier: 'silver', rewardedAt: null }, activeRemaining: 4, completedTodayCount: 2 });
  const cappedTitle = store.settleTodo({ todo: { id: 'r3', text: '每日巡检', done: true, tier: 'silver', rewardedAt: null }, activeRemaining: 3, completedTodayCount: 3 });
  assert.equal(cappedTitle.granted, 0);
  assert.equal(cappedTitle.reason, 'title_cap');

  store.settleTodo({ todo: { id: 'r4', text: '大单甲', done: true, tier: 'gold', rewardedAt: null }, activeRemaining: 2, completedTodayCount: 4 });
  store.settleTodo({ todo: { id: 'r5', text: '大单乙', done: true, tier: 'gold', rewardedAt: null }, activeRemaining: 1, completedTodayCount: 5 });
  const cappedDay = store.settleTodo({ todo: { id: 'r6', text: '大单丙', done: true, tier: 'bronze', rewardedAt: null }, activeRemaining: 1, completedTodayCount: 6 });
  assert.equal(cappedDay.granted, 0, 'daily todo cap reached before 04:00');

  // Cross 04:00 rollover
  now.advance(10 * MIN_MS); // 04:05
  const tickRes = store.tick({ elapsedMs: 10 * MIN_MS, hour: 4, isNapping: false, patrolling: false, offline: false });
  assert.equal(tickRes.rolledOver, true);

  // Same title & daily cap both available again
  const nextTitle = store.settleTodo({ todo: { id: 'r7', text: '每日巡检', done: true, tier: 'silver', rewardedAt: null }, activeRemaining: 2, completedTodayCount: 1 });
  assert.equal(nextTitle.granted, 30, 'title hash resets after 04:00 rollover');
  const nextGold = store.settleTodo({ todo: { id: 'r8', text: '次日大单', done: true, tier: 'gold', rewardedAt: null }, activeRemaining: 1, completedTodayCount: 2 });
  assert.equal(nextGold.granted, 100, 'daily todo cap resets after 04:00 rollover');
});

// ---------------------------------------------------------------------------
// 10. Economy simulation & anti-gacha source guard
// ---------------------------------------------------------------------------
test('r4 economy: simulateBaseline(90) pacing bounds, bond Lv5 <= day 60, no care_box/gacha', () => {
  const eng = requireEngine();
  const sim = eng.simulateBaseline(90);
  assert.ok(Array.isArray(sim.rows) && sim.rows.length === 90);
  assert.equal(sim.summary.totalCatalogPrice, 12530);
  assert.ok(sim.summary.firstItemDay >= 1 && sim.summary.firstItemDay <= 2,
    `firstItemDay=${sim.summary.firstItemDay} expected <=2`);
  assert.ok(sim.summary.commonDay >= 10 && sim.summary.commonDay <= 16,
    `commonDay=${sim.summary.commonDay} expected 10..16`);
  assert.ok(sim.summary.graduationDay >= 70 && sim.summary.graduationDay <= 90,
    `graduationDay=${sim.summary.graduationDay} expected 70..90`);

  const day60 = sim.rows[59];
  assert.ok(day60, 'row for day 60 exists');
  const day60BondLv = typeof day60.bondLevel === 'number'
    ? day60.bondLevel
    : readBondLevel(eng.getBondLevel(day60.bond));
  assert.ok(day60BondLv >= 5, `bond level at day 60 is ${day60BondLv}, expected >=5`);

  const src = fs.readFileSync(ENGINE_PATH, 'utf8');
  assert.ok(!/care_box|gacha/i.test(src), 'town-engine.js must not contain care_box or gacha');
});

// ---------------------------------------------------------------------------
// 11. Shop, equip, subscribe/flush
// ---------------------------------------------------------------------------
test('r4 shop & equip: buy food/insufficient, accessory owned, wearable replace, decor Lv0 decor_full', () => {
  const eng = requireEngine();
  const food = eng.FOOD_CATALOG[0];

  // Insufficient funds
  const poor = makeStore();
  const fail = poor.store.buyItem('food', food.id);
  assert.equal(fail.ok, false);
  assert.equal(fail.reason, 'insufficient');
  assert.equal(getStars(poor.store.getSnapshot()), 0);

  // Rich store at Lv0 bond (0)
  const { store, storage } = makeStore({
    initialStorage: {
      'town.state': { mood: 75, energy: 80, bond: 0 },
      'town.wallet': { stars: 20000 }
    }
  });
  let subCalls = 0;
  const unsub = store.subscribe(() => { subCalls += 1; });

  // Buy food deducts price
  const bFood = store.buyItem('food', food.id);
  assert.equal(bFood.ok, true);
  assert.equal(getStars(store.getSnapshot()), 20000 - food.price);
  assert.equal(getFoodCount(store.getSnapshot(), food.id), 1);
  assert.ok(subCalls >= 1, 'subscribe notified on buy');
  unsub();
  const callsAfterUnsub = subCalls;

  // Buy accessory twice -> owned
  const acc0 = eng.ACCESSORY_CATALOG[0];
  const bAcc1 = store.buyItem('accessory', acc0.id);
  assert.equal(bAcc1.ok, true);
  const starsAfterAcc1 = getStars(store.getSnapshot());
  const bAcc2 = store.buyItem('accessory', acc0.id);
  assert.equal(bAcc2.ok, false);
  assert.equal(bAcc2.reason, 'owned');
  assert.equal(getStars(store.getSnapshot()), starsAfterAcc1);
  assert.equal(subCalls, callsAfterUnsub, 'unsubscribed listener not called');

  // Equip wearable replaces same slot
  const bySlot = new Map();
  for (const a of eng.ACCESSORY_CATALOG) {
    if (isDecorItem(a)) continue;
    const slot = a.slot;
    if (!slot) continue;
    if (!bySlot.has(slot)) bySlot.set(slot, []);
    bySlot.get(slot).push(a);
  }
  const sameSlotPair = [...bySlot.values()].find((arr) => arr.length >= 2);
  assert.ok(sameSlotPair, 'catalog has at least two wearables sharing a slot');
  const [w1, w2] = sameSlotPair;
  store.buyItem('accessory', w1.id);
  store.buyItem('accessory', w2.id);
  assert.equal(store.equipItem(w1.id).ok, true);
  assert.ok(isEquippedId(store.getEquipped(), w1.id));
  assert.equal(store.equipItem(w2.id).ok, true);
  assert.ok(isEquippedId(store.getEquipped(), w2.id), 'new wearable equipped');
  assert.ok(!isEquippedId(store.getEquipped(), w1.id), 'previous wearable in same slot replaced');

  // Desk decor slots by bond level (Lv0 max 1, second returns reason decor_full)
  const decors = eng.ACCESSORY_CATALOG.filter(isDecorItem);
  assert.ok(decors.length >= 2, 'catalog has at least 2 desk decor items');
  store.buyItem('accessory', decors[0].id);
  store.buyItem('accessory', decors[1].id);
  assert.equal(store.equipItem(decors[0].id).ok, true);
  const d2 = store.equipItem(decors[1].id);
  assert.equal(d2.ok, false);
  assert.equal(d2.reason, 'decor_full');

  // Higher bond level unlocks additional desk decor slots
  const highBond = makeStore({
    initialStorage: {
      'town.state': { mood: 75, energy: 80, bond: 3000 },
      'town.wallet': { stars: 20000 }
    }
  });
  highBond.store.buyItem('accessory', decors[0].id);
  highBond.store.buyItem('accessory', decors[1].id);
  assert.equal(highBond.store.equipItem(decors[0].id).ok, true);
  assert.equal(highBond.store.equipItem(decors[1].id).ok, true, 'higher bond unlocks extra decor slot');

  // flush writes to storage
  store.flush();
  assert.ok(storage.getSetCalls() > 0);
});

// ---------------------------------------------------------------------------
// 12. Feed lifecycle & preference (pixel-cat biscuit love, custom char like)
// ---------------------------------------------------------------------------
test('r4 feed: reserve consumes, refund restores, full_cooldown 30m, pixel-cat biscuit love vs custom like', () => {
  const eng = requireEngine();
  const biscuit = eng.FOOD_CATALOG.find((f) =>
    /biscuit|cookie/i.test(String(f.id || '')) || /饼干/.test(String(f.name || ''))
  );
  assert.ok(biscuit, 'biscuit exists in FOOD_CATALOG');
  const baseMood = foodBaseMood(biscuit);
  assert.ok(typeof baseMood === 'number' && baseMood > 0);

  const { store, now } = makeStore({
    charId: 'pixel-cat',
    initialStorage: {
      'town.state': { mood: 40, energy: 70, bond: 0 },
      'town.wallet': { stars: 5000 }
    }
  });
  store.buyItem('food', biscuit.id);
  store.buyItem('food', biscuit.id);
  assert.equal(getFoodCount(store.getSnapshot(), biscuit.id), 2);

  // Reserve consumes 1, refund restores it
  const r1 = store.reserveFeed(biscuit.id);
  assert.equal(r1.ok, true);
  assert.equal(getFoodCount(store.getSnapshot(), biscuit.id), 1);
  store.refundFeed(biscuit.id);
  assert.equal(getFoodCount(store.getSnapshot(), biscuit.id), 2, 'refundFeed restores food count');

  // Reserve and complete with pixel-cat -> love preference: bond +8, mood +ceil(baseMood * 1.25)
  assert.equal(store.reserveFeed(biscuit.id).ok, true);
  const beforeFeed = store.getSnapshot().state;
  store.completeFeed(biscuit.id);
  const afterFeed = store.getSnapshot().state;
  assert.equal(afterFeed.bond - beforeFeed.bond, 8, 'love preference grants bond +8');
  // love 1.25 stacks with pixel-cat feedMoodBonus 1.2 (spec char scale)
  assert.equal(afterFeed.mood - beforeFeed.mood, Math.ceil(baseMood * 1.25 * 1.2),
    'love preference grants ceil(mood * 1.25 * feedMoodBonus)');

  // Within 30min -> full_cooldown, does NOT consume inventory
  now.advance(10 * MIN_MS);
  const beforeCoolCount = getFoodCount(store.getSnapshot(), biscuit.id);
  const cool = store.reserveFeed(biscuit.id);
  assert.equal(cool.ok, false);
  assert.equal(cool.reason, 'full_cooldown');
  assert.equal(getFoodCount(store.getSnapshot(), biscuit.id), beforeCoolCount,
    'full_cooldown must not consume food');

  // After 30min cooldown expires, reserve succeeds
  now.advance(25 * MIN_MS);
  assert.equal(store.reserveFeed(biscuit.id).ok, true);

  // Custom character treated as 'like'
  const customCtx = makeStore({
    charId: 'custom_user_pet',
    initialStorage: {
      'town.state': { mood: 40, energy: 70, bond: 0 },
      'town.wallet': { stars: 5000 }
    }
  });
  customCtx.store.buyItem('food', biscuit.id);
  assert.equal(customCtx.store.reserveFeed(biscuit.id).ok, true);
  const cBefore = customCtx.store.getSnapshot().state;
  customCtx.store.completeFeed(biscuit.id);
  const cAfter = customCtx.store.getSnapshot().state;
  assert.equal(cAfter.mood - cBefore.mood, Math.ceil(baseMood * 1.10), 'custom char treated as like (1.10x mood)');
  assert.ok(cAfter.bond - cBefore.bond > 0 && cAfter.bond - cBefore.bond < 8,
    'custom char treated as like (standard positive bond < love 8)');
  assert.equal(typeof customCtx.store.completeBasicFeed, 'function');
});

// ---------------------------------------------------------------------------
// 13. Mail & Badges
// ---------------------------------------------------------------------------
test('r4 mail & badges: daily +20 once, cumulative 7th day +50, 8 Morty badges & unlocks', () => {
  const eng = requireEngine();
  const expectedNames = [
    '初入小镇', '撕榜新手', '水井常客', '夜巡人',
    '百金猎手', '橘子挚友', '小镇守护者', '金徽章警长'
  ];
  assert.equal(eng.BADGES.length, 8);
  assert.deepEqual(
    eng.BADGES.map(badgeName).slice().sort(),
    expectedNames.slice().sort()
  );

  // Daily mail once per day +20, cumulative 7th day parcel +50
  const storage = createFakeStorage();
  const clock = makeClock(localTime(2026, 12, 1, 10, 0, 0));
  const s1 = eng.createTownStore({
    storage, now: clock, rng: seededRng(11), getCharId: () => 'cowboy-panda'
  });
  const start1 = s1.startup();
  assert.ok((start1.generated || []).length >= 1, 'first startup generates daily mail');
  const start1Again = s1.startup();
  assert.equal((start1Again.generated || []).length, 0, 'second startup same day generates none');

  const day1Mail = getMailList(s1.getSnapshot()).find((m) => mailStars(m) === 20);
  assert.ok(day1Mail, 'daily mail worth 20 stars');
  const c1 = s1.claimMail(day1Mail.id);
  assert.equal(c1.ok, true);
  assert.equal(c1.stars, 20);
  s1.flush();

  // Days 2..7 (cumulative 7th day yields +50 parcel)
  let parcel50 = null;
  for (let day = 2; day <= 7; day++) {
    clock.advance(24 * HOUR_MS);
    const sDay = eng.createTownStore({
      storage, now: clock, rng: seededRng(10 + day), getCharId: () => 'cowboy-panda'
    });
    const before = new Set(getMailList(sDay.getSnapshot()).map((m) => m.id));
    sDay.startup();
    const added = getMailList(sDay.getSnapshot()).filter((m) => !before.has(m.id));
    const found50 = added.find((m) => mailStars(m) === 50);
    if (day < 7) {
      assert.equal(found50, undefined, `no 7th-day parcel on day ${day}`);
    } else {
      parcel50 = found50;
      assert.ok(parcel50, 'cumulative 7th day generates +50 parcel');
      const claim50 = sDay.claimMail(parcel50.id);
      assert.equal(claim50.ok, true);
      assert.equal(claim50.stars, 50);
    }
    sDay.flush();
  }

  // Badge unlocks: first_tear, first_patrol, hundred_bounty, gold_sheriff
  const bCtx = makeStore();
  const rTear = bCtx.store.settleTodo({
    todo: { id: 'bt1', text: '第一张悬赏', done: true, tier: 'gold', rewardedAt: null },
    activeRemaining: 2, completedTodayCount: 1
  });
  assert.ok(Array.isArray(rTear.newBadges));
  bCtx.store.settleTodo({
    todo: { id: 'bt2', text: '第二张悬赏', done: true, tier: 'bronze', rewardedAt: null },
    activeRemaining: 1, completedTodayCount: 2
  });
  bCtx.store.settleTodo({
    todo: { id: 'bt3', text: '第三张悬赏', done: true, tier: 'bronze', rewardedAt: null },
    activeRemaining: 0, completedTodayCount: 3
  });
  bCtx.store.settlePomodoro({ elapsedMinutes: 25, completed: true, hour: 14 });

  const unlocked = new Set(getUnlockedBadgeIds(bCtx.store.getSnapshot()));
  for (const id of ['first_tear', 'first_patrol', 'hundred_bounty', 'gold_sheriff']) {
    assert.ok(unlocked.has(id), `expected badge ${id} in snapshot`);
  }
});

// ---------------------------------------------------------------------------
// 14. Save compat, corruption recovery & prototype pollution guard
// ---------------------------------------------------------------------------
test('r4 compat & corruption: migrateTodos, corrupt wallet preserves state, unknown acc dropped, __proto__ safe', () => {
  const eng = requireEngine();

  // migrateTodos on legacy shape [{ id, text, done }]
  const migResult = eng.migrateTodos([
    { id: 'old1', text: '买咖啡豆', done: false },
    { id: 'old2', text: '寄明信片', done: true },
    { id: 'keep1', text: '已有分级', done: false, tier: 'gold', rewardedAt: 123456 }
  ]);
  const migrated = Array.isArray(migResult) ? migResult : migResult.items;
  assert.equal(migrated[0].tier, 'bronze');
  assert.equal(migrated[0].rewardedAt, null);
  assert.equal(migrated[1].tier, 'bronze');
  assert.equal(migrated[1].rewardedAt, null);
  assert.equal(migrated[2].tier, 'gold');
  assert.equal(migrated[2].rewardedAt, 123456);

  // Corrupt town.wallet sanitized to >=0 while healthy town.state bond preserved
  const validAcc = eng.ACCESSORY_CATALOG[0].id;
  const validFood = eng.FOOD_CATALOG[0].id;
  const emptyInv = eng.sanitizeInventory({});
  const accKey = Array.isArray(emptyInv.owned) ? 'owned'
    : (Array.isArray(emptyInv.ownedAccessories) ? 'ownedAccessories' : 'accessories');
  const hostileInv = JSON.parse(
    `{"foods":{"__proto__":{"polluted":true},"${validFood}":2},"${accKey}":["unknown_ghost_acc","${validAcc}"],"equipped":{"hat":"unknown_ghost_acc"}}`
  );

  const sanitizedInv = eng.sanitizeInventory(hostileInv);
  assert.equal(({}).polluted, undefined, 'sanitizeInventory must not pollute Object.prototype');
  assert.ok(!Object.prototype.hasOwnProperty.call(sanitizedInv.foods || {}, '__proto__'));

  const sanitizedWallet = eng.sanitizeWallet({ stars: -50, lifetimeStars: 'bad' });
  assert.ok(Number.isFinite(sanitizedWallet.stars) && sanitizedWallet.stars >= 0);
  const sanitizedState = eng.sanitizeState({ mood: 999, energy: -50, bond: 420 });
  assert.equal(sanitizedState.bond, 420);
  assert.ok(eng.sanitizeMail(null) && typeof eng.sanitizeMail(null) === 'object');

  const { store } = makeStore({
    initialStorage: {
      'town.state': { mood: 78, energy: 72, bond: 420 },
      'town.wallet': { stars: -50, lifetimeStars: 'corrupt', dailyTodoStars: -10, junk: [1, 2, 3] },
      'town.inventory': hostileInv
    }
  });
  const snap = store.getSnapshot();
  assert.ok(Number.isFinite(snap.wallet.stars) && snap.wallet.stars >= 0, 'corrupt negative stars sanitized >= 0');
  assert.equal(snap.state.bond, 420, 'healthy town.state bond preserved');
  assert.equal(getFoodCount(snap, validFood), 2);
  assert.equal(({}).polluted, undefined, 'store load must not pollute Object.prototype');

  const ownedStr = JSON.stringify(snap.inventory);
  assert.ok(!ownedStr.includes('unknown_ghost_acc'), 'unknown accessory id dropped from inventory');
  assert.ok(ownedStr.includes(validAcc), 'valid accessory id retained');
});

// ---------------------------------------------------------------------------
// 15. Wiring source checks
// ---------------------------------------------------------------------------
test('r4 wiring: index.html, app.js, pet-engine.js, todo/pomodoro/water source checks', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  assert.ok(indexHtml.includes('engine/town-engine.js'), 'index.html includes engine/town-engine.js');
  assert.ok(indexHtml.includes('tools/town.js'), 'index.html includes tools/town.js');

  const appJs = fs.readFileSync(path.join(root, 'web/app.js'), 'utf8');
  assert.ok(appJs.includes('townEngine'), 'app.js mentions townEngine');
  assert.ok(/['"]town['"]/.test(appJs), "app.js mentions 'town' tool id");

  const petEngine = fs.readFileSync(path.join(root, 'web/engine/pet-engine.js'), 'utf8');
  assert.ok(/town\.state|townEngine|townStore|getTown/i.test(petEngine),
    'pet-engine.js contains town.state or api town wiring');
  assert.ok(!petEngine.includes('energy: 60'),
    'pet-engine.js must not contain neutral placeholder energy: 60');

  const todoJs = fs.readFileSync(path.join(root, 'web/tools/todo.js'), 'utf8');
  assert.ok(todoJs.includes('settleTodo'), 'todo.js contains settleTodo');

  const pomodoroJs = fs.readFileSync(path.join(root, 'web/tools/pomodoro.js'), 'utf8');
  assert.ok(pomodoroJs.includes('盖章'), 'pomodoro.js contains 盖章');

  const waterJs = fs.readFileSync(path.join(root, 'web/tools/water.js'), 'utf8');
  assert.ok(waterJs.includes('settleWater'), 'water.js contains settleWater');
});

// ---------------------------------------------------------------------------
// 16. PM audit regressions: weight injection + late-night cocoa
// ---------------------------------------------------------------------------
test('r4 pm: behavior-engine honors snapshot weightMultipliers; director idle multipliers', () => {
  const BE = require('../web/engine/behavior-engine.js');
  const behaviors = [
    { id: 'idle.sky', trigger: { type: 'idle' }, category: 'idle_motion', actionRef: 'idle:sky', weight: 100, cooldownMs: 0 },
    { id: 'idle.yawn', trigger: { type: 'idle' }, category: 'idle_motion', actionRef: 'idle:yawn', weight: 100, cooldownMs: 0 }
  ];
  const snap = { petId: 'tuanzi', hour: 23, minute: 30, weekday: 3, focus: false, quiet: false, energy: 25, mood: 40, petState: 'idle', edge: 'bottom', idleMs: 60000, awayHours: 0, combo: 0, weather: 'unknown', activePriority: null, event: {} };
  let yawnCount = 0;
  for (let i = 0; i < 40; i++) {
    const eng = BE.createBehaviorEngine({ behaviors, dialoguePacks: {}, rng: seededRng(1000 + i) });
    const d = eng.tick(Object.assign({}, snap, { weightMultipliers: { yawn: 50, sky: 0.05 } }), localTime(2026, 12, 27, 23, 30) + i * 60000);
    if (d && d.behaviorId === 'idle.yawn') yawnCount++;
  }
  assert.ok(yawnCount >= 38, `sleepy multiplier steers idle pick to yawn (${yawnCount}/40)`);
  const AD = require('../web/engine/action-director.js');
  const pick = AD.pickIdleVariant({ hour: 12, lastVariant: '', rng: () => 0.999, weightMultipliers: { sitEdge: 100 } });
  assert.equal(pick, 'sitEdge', 'director fallback honors town multipliers');
  assert.equal(AD.resolveTailMood({ townTailEmotion: 'playful' }), 'playful');
  assert.equal(AD.resolveTailMood({ townTailEmotion: 'playful', reaction: 'todo-done' }), 'happy',
    'explicit reaction still wins over resting tail');
});

test('r4 pm: cocoa late-night energy bonus covers 00:00-03:59', () => {
  const eng = requireEngine();
  const mk = (hour) => {
    const storage = { data: { 'town.wallet': { stars: 500 }, 'town.state': { mood: 50, energy: 50, bond: 0 } },
      get(k, d) { return k in this.data ? this.data[k] : d; }, set(k, v) { this.data[k] = v; } };
    const store = eng.createTownStore({ storage, now: () => localTime(2026, 12, 27, hour, 30), rng: seededRng(7), getCharId: () => 'cowboy-panda' });
    store.buyItem('food', 'food_cocoa_mug');
    assert.equal(store.reserveFeed('food_cocoa_mug').ok, true);
    return store.completeFeed('food_cocoa_mug', 'cowboy-panda');
  };
  const night = mk(1); const noon = mk(12);
  assert.equal(night.delta.energy - noon.delta.energy, 5, 'cocoa +5 energy after 21:00 incl. small hours');
});

test('r4 audit P0: rollover persists wallet caps; prototype tiers safe; feed queue cannot farm', () => {
  const eng = requireEngine();
  // Rollover via completeFeed must persist reset wallet.daily with state date
  const storage = { data: {}, get(k, d) { return k in this.data ? JSON.parse(JSON.stringify(this.data[k])) : d; },
    set(k, v) { this.data[k] = JSON.parse(JSON.stringify(v)); } };
  let nowMs = localTime(2026, 12, 27, 3, 30);
  const mk = () => eng.createTownStore({ storage, now: () => nowMs, rng: seededRng(3), getCharId: () => 'cowboy-panda' });
  let store = mk();
  store.startup();
  // cap out todo stars on logical 2026-12-26
  for (const t of ['a', 'b']) store.settleTodo({ todo: { id: t, text: t, tier: 'gold', done: true, rewardedAt: null, stateRewardedAt: null }, activeRemaining: 1, completedTodayCount: 1 });
  store.settleTodo({ todo: { id: 'c', text: 'c', tier: 'gold', done: true, rewardedAt: null, stateRewardedAt: null }, activeRemaining: 1, completedTodayCount: 2 });
  assert.equal(store.getSnapshot().wallet.daily.todoStars, 220);
  store.buyItem('food', 'food_saloon_biscuit');
  nowMs = localTime(2026, 12, 27, 4, 30); // logical day rolls
  assert.equal(store.reserveFeed('food_saloon_biscuit').ok, true);
  store.completeFeed('food_saloon_biscuit', 'cowboy-panda');
  store = mk(); // reload: caps must be reset, not stuck at 220
  assert.equal(store.getSnapshot().wallet.daily.todoStars, 0, 'rollover wallet persisted');
  // Prototype-chain tier cannot NaN the wallet
  const r = store.settleTodo({ todo: { id: 'x', text: 'x', tier: 'toString', done: true, rewardedAt: null, stateRewardedAt: null }, activeRemaining: 1, completedTodayCount: 1 });
  assert.equal(r.granted, 10, 'unknown tier falls back to bronze');
  assert.ok(Number.isFinite(store.getSnapshot().wallet.daily.todoStars));
  const eq = store.equipItem('acc_straw_hat', 'toString');
  assert.equal(typeof Object.prototype.toString, 'function');
  assert.equal({}.hat, undefined, 'no prototype pollution via equip charId');
  // Feed queue farm: second completeFeed inside cooldown refunds, no gains
  const s2storage = { data: { 'town.wallet': { stars: 500 } }, get(k, d) { return k in this.data ? this.data[k] : d; }, set(k, v) { this.data[k] = v; } };
  const s2 = eng.createTownStore({ storage: s2storage, now: () => localTime(2026, 12, 27, 12, 0), rng: seededRng(5), getCharId: () => 'cowboy-panda' });
  s2.buyItem('food', 'food_bamboo_jerky'); s2.buyItem('food', 'food_bamboo_jerky');
  assert.equal(s2.reserveFeed('food_bamboo_jerky').ok, true);
  assert.equal(s2.reserveFeed('food_bamboo_jerky').ok, true);
  const f1 = s2.completeFeed('food_bamboo_jerky', 'cowboy-panda');
  const bondAfter1 = s2.getSnapshot().state.bond;
  const f2 = s2.completeFeed('food_bamboo_jerky', 'cowboy-panda');
  assert.ok(f1.delta.bond > 0);
  assert.equal(f2.applied, false);
  assert.equal(s2.getSnapshot().state.bond, bondAfter1, 'queued second food grants nothing');
  assert.equal(s2.getSnapshot().inventory.foods.food_bamboo_jerky, 1, 'second food refunded');
});
