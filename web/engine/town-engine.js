/**
 * town-engine.js — Pure, zero-dependency R4 light-nurturing + star-bounty economy core (UMD).
 *
 * Design notes:
 * - UMD: exports `module.exports` in CommonJS and `root.PetApp.townEngine` in browsers.
 * - Zero DOM / Electron dependencies. All clocks flow through injected `deps.now` and
 *   randomness through `deps.rng`.
 * - Soft-floor nurturing: mood (25..100, init 75), energy (20..100, init 85), bond (0..5000,
 *   monotonic — never decreases). Zero punishment or shaming mechanics.
 * - Logical day rolls over at local 04:00. Clock-skew guard protects against backward jumps
 *   exceeding 5 minutes (`lastKnownMs` is a high-water mark that only increases).
 * - Todo settlement separates star reward (`rewardedAt`, irreversible once stars > 0 granted)
 *   from state/bond reward (`stateRewardedAt`, irreversible once applied):
 *     - `already_rewarded` / `title_cap`: no stars, no state gains, `rewardedAt` unchanged
 *       for `title_cap` so the item can be rewarded on a later logical day.
 *     - `daily_cap` already full (0 stars remaining): `rewardedAt` is NOT set (can claim
 *       stars tomorrow), while `stateRewardedAt` is set once so state/bond gains apply once
 *       and cannot be farmed by toggling.
 *     - Partial truncation by `daily_cap` (granted > 0): sets both `rewardedAt` and
 *       `stateRewardedAt`.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.townEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var CONFIG = Object.freeze({
    ROLLOVER_HOUR: 4,

    MOOD_INIT: 75,
    MOOD_FLOOR: 25,
    MOOD_CAP: 100,
    MOOD_ONLINE_DECAY_PER_HOUR: 1.5,
    MOOD_OFFLINE_DECAY_PER_HOUR: 0.5,

    ENERGY_INIT: 85,
    ENERGY_FLOOR: 20,
    ENERGY_CAP: 100,
    ENERGY_DAY_DRAIN_PER_HOUR: 4,
    ENERGY_NIGHT_DRAIN_PER_HOUR: 6,
    ENERGY_NAP_REGEN_PER_HOUR: 12,
    ENERGY_OFFLINE_REGEN_PER_HOUR: 8,
    ENERGY_OFFLINE_CAP: 95,

    BOND_MIN: 0,
    BOND_CAP: 5000,
    BOND_DAILY_CAP: 120,
    INTERACT_BOND_DAILY_CAP: 15,
    FEED_BOND_DAILY_CAP: 24,
    DUO_BOND_DAILY_CAP: 24,

    PET_COOLDOWN_MS: 60 * 1000,
    POKE_COOLDOWN_MS: 30 * 1000,
    FEED_COOLDOWN_MS: 30 * 60 * 1000,
    WATER_COOLDOWN_MS: 15 * 60 * 1000,

    TODO_DAILY_STAR_CAP: 220,
    TODO_TITLE_DAILY_CAP: 2,
    TODO_MAX_ITEMS: 200,
    TODO_MAX_TEXT_LEN: 60,
    EMPTY_BOARD_BONUS: 15,
    EMPTY_BOARD_MIN_DONE: 3,

    POMO_MIN_MINUTES: 10,
    POMO_BONUS_MIN_MINUTES: 15,
    POMO_BONUS_STARS: 10,
    POMO_FULL_RATE_MINUTES: 180,
    POMO_HALF_RATE_MINUTES: 300,
    POMO_BOND_SESSION_CAP: 16,
    SHARDS_PER_POSTCARD: 4,

    WATER_DAILY_CAP: 8,
    WATER_STARS: 5,
    WATER_REST_BONUS: 3,

    DAILY_LETTER_STARS: 20,
    WEEKLY_PARCEL_STARS: 50,
    WEEKLY_PARCEL_INTERVAL_DAYS: 7,
    OFFLINE_MIN_HOURS: 2,
    OFFLINE_MAX_HOURS: 12,
    OFFLINE_STARS_PER_2H: 3,
    MAIL_INBOX_CAP: 30,

    CLOCK_SKEW_TOLERANCE_MS: 300000,
    MAX_TICK_ELAPSED_MS: 7 * 24 * 60 * 60 * 1000,
    FOOD_STACK_CAP: 99,
    PATROL_DAYS_CAP: 60,

    STORAGE_KEYS: Object.freeze({
      state: 'town.state',
      wallet: 'town.wallet',
      inventory: 'town.inventory',
      mail: 'town.mail',
      journal: 'town.journal'
    }),

    CHAR_SCALES: Object.freeze({
      'cowboy-panda': Object.freeze({ moodGain: 1, energyDrain: 1, feedMoodBonus: 1 }),
      'pixel-cat': Object.freeze({ moodGain: 1.05, energyDrain: 1.15, feedMoodBonus: 1.2 }),
      default: Object.freeze({ moodGain: 1, energyDrain: 1, feedMoodBonus: 1 })
    })
  });

  // R10: catalog data lives in town-catalog.js (pure data; the exact same
  // frozen references are re-exported below). Browser: loaded before this
  // script (index.html). Node tests: sibling require.
  var catalog = null;
  if (typeof window !== 'undefined' && window.PetApp && window.PetApp.townCatalog) {
    catalog = window.PetApp.townCatalog;
  } else if (typeof module !== 'undefined' && typeof require === 'function') {
    catalog = require('./town-catalog.js');
  }
  if (!catalog) throw new Error('town-catalog.js must load before town-engine.js');
  // R19 journal ledger; optional so a stale hot-update cache degrades
  // to no journal instead of breaking the town (Node: sibling require).
  var journalApi = (typeof window !== 'undefined' && window.PetApp && window.PetApp.townJournal) || null;
  if (!journalApi && typeof module !== 'undefined' && typeof require === 'function') {
    try { journalApi = require('./town-journal.js'); } catch (e) { journalApi = null; }
  }
  var BOND_LEVELS = catalog.BOND_LEVELS;
  var BOUNTY_TIERS = catalog.BOUNTY_TIERS;
  var FOOD_CATALOG = catalog.FOOD_CATALOG;
  var ACCESSORY_CATALOG = catalog.ACCESSORY_CATALOG;
  var BADGES = catalog.BADGES;
  var DAILY_LETTERS = catalog.DAILY_LETTERS;
  var POSTCARDS = catalog.POSTCARDS;
  var THANKS_POSTCARD = catalog.THANKS_POSTCARD;
  var STAMP_LINES = catalog.STAMP_LINES;
  var EMPTY_BOARD_LINES = catalog.EMPTY_BOARD_LINES;
  var OFFLINE_REPORT_BODIES = catalog.OFFLINE_REPORT_BODIES;
  var WEEKLY_PARCEL_BODY = catalog.WEEKLY_PARCEL_BODY;
  var FOOD_BY_ID = catalog.FOOD_BY_ID;
  var ACCESSORY_BY_ID = catalog.ACCESSORY_BY_ID;
  var BADGE_BY_ID = catalog.BADGE_BY_ID;
  var POSTCARD_BY_ID = catalog.POSTCARD_BY_ID;
  var WEARABLE_SLOTS = catalog.WEARABLE_SLOTS;
  var DATE_RE = catalog.DATE_RE;
  var VALID_MAIL_TYPES = catalog.VALID_MAIL_TYPES;

  // ---------- Pure Helpers ----------

  function isSafeKey(k) {
    return typeof k === 'string' && k.length > 0 && k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && k !== 'toString' && k !== 'valueOf' && k !== 'hasOwnProperty';
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function clamp(val, min, max) {
    if (typeof val !== 'number' || !Number.isFinite(val)) return min;
    if (val < min) return min;
    if (val > max) return max;
    return val;
  }

  function round4(val) {
    return Math.round(val * 10000) / 10000;
  }

  function deepClone(val) {
    if (val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) {
      var arr = new Array(val.length);
      for (var i = 0; i < val.length; i++) arr[i] = deepClone(val[i]);
      return arr;
    }
    var out = {};
    var keys = Object.keys(val);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      if (!isSafeKey(k)) continue;
      out[k] = deepClone(val[k]);
    }
    return out;
  }

  function getCharScale(charId) {
    if (charId === 'cowboy-panda') return CONFIG.CHAR_SCALES['cowboy-panda'];
    if (charId === 'pixel-cat') return CONFIG.CHAR_SCALES['pixel-cat'];
    return CONFIG.CHAR_SCALES.default;
  }

  function getFoodPreference(foodId, charId) {
    var food = (typeof foodId === 'string' && FOOD_BY_ID[foodId]) ? FOOD_BY_ID[foodId] : null;
    if (!food) return 'neutral';
    if (charId === 'cowboy-panda') return food.prefCowboy;
    if (charId === 'pixel-cat') return food.prefCat;
    return 'like';
  }

  function getLogicalDate(date) {
    var d;
    if (date instanceof Date) {
      d = new Date(date.getTime());
    } else if (typeof date === 'number' && Number.isFinite(date)) {
      d = new Date(date);
    } else if (typeof date === 'string' && date) {
      d = new Date(date);
    } else {
      d = new Date();
    }
    if (isNaN(d.getTime())) d = new Date();
    if (d.getHours() < CONFIG.ROLLOVER_HOUR) {
      d.setDate(d.getDate() - 1);
    }
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function getBondLevel(bond) {
    var b = typeof bond === 'number' && Number.isFinite(bond) ? bond : 0;
    for (var i = BOND_LEVELS.length - 1; i >= 0; i--) {
      if (b >= BOND_LEVELS[i].threshold) return i;
    }
    return 0;
  }

  function getDecorSlots(level) {
    var lv = clamp(Math.floor(level || 0), 0, BOND_LEVELS.length - 1);
    return BOND_LEVELS[lv].decorSlots;
  }

  function getTiers(state) {
    var mood = state && typeof state.mood === 'number' && Number.isFinite(state.mood)
      ? state.mood : CONFIG.MOOD_INIT;
    var energy = state && typeof state.energy === 'number' && Number.isFinite(state.energy)
      ? state.energy : CONFIG.ENERGY_INIT;

    var moodTier = mood < 50 ? 'cozy' : (mood >= 80 ? 'bright' : 'steady');
    var energyTier = energy < 40 ? 'sleepy' : (energy >= 75 ? 'peppy' : 'normal');
    return { moodTier: moodTier, energyTier: energyTier };
  }

  function computeWeightMultipliers(state, opts) {
    var o = opts || {};
    var tiers = getTiers(state);
    var bond = state && typeof state.bond === 'number' && Number.isFinite(state.bond) ? state.bond : 0;
    var level = getBondLevel(bond);

    var m = {
      sky: 1,
      scratch: 1,
      yawn: 1,
      tailPlay: 1,
      countStars: 1,
      sitEdge: 1,
      wallClimb: 1,
      ceilingHang: 1,
      tumbleweed: 1,
      nap: 1
    };

    if (tiers.moodTier === 'cozy') {
      m.tailPlay *= 0.6;
      m.wallClimb *= 0.6;
      m.ceilingHang *= 0.6;
      m.tumbleweed *= 0.6;
      m.sitEdge *= 1.5;
      m.sky *= 1.5;
      m.countStars *= 1.5;
    } else if (tiers.moodTier === 'bright') {
      m.tailPlay *= 1.6;
      m.wallClimb *= 1.6;
      m.ceilingHang *= 1.6;
      m.tumbleweed *= 1.5;
      m.sitEdge *= 0.8;
    }

    if (tiers.energyTier === 'sleepy') {
      m.yawn *= 2.4;
      m.nap *= 2.5;
      m.wallClimb *= 0.35;
      m.ceilingHang *= 0.35;
      m.tumbleweed *= 0.35;
    } else if (tiers.energyTier === 'peppy') {
      m.wallClimb *= 1.4;
      m.ceilingHang *= 1.4;
      m.tailPlay *= 1.4;
      m.yawn *= 0.4;
      m.nap *= 0.4;
    }

    var bondFactor = round4(1 + 0.08 * level);
    m.sitEdge *= bondFactor;
    var gazeMultiplier = bondFactor;

    if (typeof o.hour === 'number' && Number.isFinite(o.hour)) {
      var h = ((Math.floor(o.hour) % 24) + 24) % 24;
      if (h >= 20 || h <= 5) {
        m.countStars *= 2;
        m.sky *= 0.5;
      } else {
        m.countStars *= 0.1;
        m.sky *= 1.3;
      }
    }

    if (o.idleLong) {
      m.sitEdge *= 1.3;
      m.countStars *= 1.3;
    }

    var baseKeys = Object.keys(m);
    for (var i = 0; i < baseKeys.length; i++) {
      var k = baseKeys[i];
      m[k] = round4(Math.max(0.05, m[k]));
    }

    // Mirror behavior-engine idle IDs
    m['idle.sky'] = m.sky;
    m['idle.scratch'] = m.scratch;
    m['idle.yawn'] = m.yawn;
    m['idle.tail_play'] = m.tailPlay;
    m['idle.count_stars'] = m.countStars;
    m['idle.sit_edge'] = m.sitEdge;

    var idleTailEmotion;
    if (tiers.energyTier === 'sleepy') {
      idleTailEmotion = 'sleepy';
    } else if (o.patrolling) {
      idleTailEmotion = 'curious';
    } else if (tiers.moodTier === 'bright') {
      idleTailEmotion = level >= 3 ? 'happy' : 'playful';
    } else if (tiers.moodTier === 'steady') {
      idleTailEmotion = 'neutral';
    } else {
      idleTailEmotion = 'curious';
    }

    return {
      multipliers: m,
      idleTailEmotion: idleTailEmotion,
      gazeMultiplier: gazeMultiplier
    };
  }

  function hashTitle(title) {
    var normalized = String(title == null ? '' : title)
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');

    // Standard 32-bit FNV-1a over UTF-8 octets
    var hash = 0x811c9dc5;
    for (var i = 0; i < normalized.length; i++) {
      var cp = normalized.codePointAt(i);
      if (cp > 0xffff) i++;
      if (cp < 0x80) {
        hash ^= cp;
        hash = Math.imul(hash, 0x01000193);
      } else if (cp < 0x800) {
        hash ^= 0xc0 | (cp >> 6);
        hash = Math.imul(hash, 0x01000193);
        hash ^= 0x80 | (cp & 0x3f);
        hash = Math.imul(hash, 0x01000193);
      } else if (cp < 0x10000) {
        hash ^= 0xe0 | (cp >> 12);
        hash = Math.imul(hash, 0x01000193);
        hash ^= 0x80 | ((cp >> 6) & 0x3f);
        hash = Math.imul(hash, 0x01000193);
        hash ^= 0x80 | (cp & 0x3f);
        hash = Math.imul(hash, 0x01000193);
      } else {
        hash ^= 0xf0 | (cp >> 18);
        hash = Math.imul(hash, 0x01000193);
        hash ^= 0x80 | ((cp >> 12) & 0x3f);
        hash = Math.imul(hash, 0x01000193);
        hash ^= 0x80 | ((cp >> 6) & 0x3f);
        hash = Math.imul(hash, 0x01000193);
        hash ^= 0x80 | (cp & 0x3f);
        hash = Math.imul(hash, 0x01000193);
      }
    }
    var hex = (hash >>> 0).toString(16);
    while (hex.length < 8) hex = '0' + hex;
    return hex;
  }

  function migrateTodos(raw) {
    if (!Array.isArray(raw)) {
      return { items: [], changed: raw !== undefined };
    }
    var seenIds = Object.create(null);
    var items = [];
    var changed = false;
    var genSeq = 0;

    for (var i = 0; i < raw.length; i++) {
      if (items.length >= CONFIG.TODO_MAX_ITEMS) {
        changed = true;
        break;
      }
      var entry = raw[i];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        changed = true;
        continue;
      }
      if (typeof entry.text !== 'string') {
        changed = true;
        continue;
      }
      var cleanText = entry.text
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .trim()
        .slice(0, CONFIG.TODO_MAX_TEXT_LEN);
      if (!cleanText) {
        changed = true;
        continue;
      }

      var id = (typeof entry.id === 'string' && entry.id.trim()) ? entry.id.trim().slice(0, 48) : '';
      if (!id || seenIds[id]) {
        do {
          genSeq++;
          id = 'td_mig_' + genSeq + '_' + hashTitle(cleanText + ':' + i);
        } while (seenIds[id]);
        changed = true;
      }
      seenIds[id] = true;

      var done = Boolean(entry.done);
      var tier = (entry.tier === 'bronze' || entry.tier === 'silver' || entry.tier === 'gold')
        ? entry.tier : 'bronze';
      var dueDate = (typeof entry.dueDate === 'string' && DATE_RE.test(entry.dueDate))
        ? entry.dueDate : null;
      var rewardedAt = (typeof entry.rewardedAt === 'number' && Number.isFinite(entry.rewardedAt) && entry.rewardedAt > 0)
        ? entry.rewardedAt : null;
      var stateRewardedAt = (typeof entry.stateRewardedAt === 'number' && Number.isFinite(entry.stateRewardedAt) && entry.stateRewardedAt > 0)
        ? entry.stateRewardedAt : null;
      var completedAt = (typeof entry.completedAt === 'number' && Number.isFinite(entry.completedAt) && entry.completedAt > 0)
        ? entry.completedAt : null;

      if (
        cleanText !== entry.text ||
        done !== entry.done ||
        tier !== entry.tier ||
        dueDate !== entry.dueDate ||
        rewardedAt !== entry.rewardedAt ||
        stateRewardedAt !== entry.stateRewardedAt ||
        completedAt !== entry.completedAt ||
        !hasOwn(entry, 'tier') ||
        !hasOwn(entry, 'dueDate') ||
        !hasOwn(entry, 'rewardedAt') ||
        !hasOwn(entry, 'stateRewardedAt') ||
        !hasOwn(entry, 'completedAt')
      ) {
        changed = true;
      }

      items.push({
        id: id,
        text: cleanText,
        done: done,
        tier: tier,
        dueDate: dueDate,
        rewardedAt: rewardedAt,
        stateRewardedAt: stateRewardedAt,
        completedAt: completedAt
      });
    }

    return { items: items, changed: changed };
  }

  // ---------- Sanitizers ----------

  function defaultState(nowMs) {
    var now = (typeof nowMs === 'number' && Number.isFinite(nowMs)) ? nowMs : Date.now();
    return {
      mood: CONFIG.MOOD_INIT,
      energy: CONFIG.ENERGY_INIT,
      bond: 0,
      logicalDate: getLogicalDate(now),
      lastActiveMs: now,
      lastKnownMs: now,
      resting: false,
      restBonusClaimed: false,
      lastPetAtMs: null,
      lastPokeAtMs: null,
      lastFeedAtMs: null,
      lastWaterAtMs: null,
      daily: {
        bondEarned: 0,
        interactBond: 0,
        feedBond: 0,
        duoBond: 0,
        waterRewarded: 0
      },
      stats: {
        patrols: 0,
        todosTorn: 0,
        waterTotal: 0,
        petHeads: 0,
        emptyBoards: 0,
        nightPatrols: 0,
        patrolDays: []
      },
      badges: []
    };
  }

  function sanitizeState(raw, nowMs) {
    var now = (typeof nowMs === 'number' && Number.isFinite(nowMs)) ? nowMs : Date.now();
    var def = defaultState(now);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;

    var mood = (typeof raw.mood === 'number' && Number.isFinite(raw.mood))
      ? round4(clamp(raw.mood, CONFIG.MOOD_FLOOR, CONFIG.MOOD_CAP)) : def.mood;
    var energy = (typeof raw.energy === 'number' && Number.isFinite(raw.energy))
      ? round4(clamp(raw.energy, CONFIG.ENERGY_FLOOR, CONFIG.ENERGY_CAP)) : def.energy;
    var bond = (typeof raw.bond === 'number' && Number.isFinite(raw.bond))
      ? Math.floor(clamp(raw.bond, CONFIG.BOND_MIN, CONFIG.BOND_CAP)) : 0;

    var logicalDate = (typeof raw.logicalDate === 'string' && DATE_RE.test(raw.logicalDate))
      ? raw.logicalDate : def.logicalDate;
    var lastActiveMs = (typeof raw.lastActiveMs === 'number' && Number.isFinite(raw.lastActiveMs) && raw.lastActiveMs > 0)
      ? raw.lastActiveMs : now;
    // Preserve high-water mark so clock skew guard still detects backward jumps after reload
    var lastKnownMs = (typeof raw.lastKnownMs === 'number' && Number.isFinite(raw.lastKnownMs) && raw.lastKnownMs > 0)
      ? raw.lastKnownMs : lastActiveMs;

    var rawDaily = (raw.daily && typeof raw.daily === 'object' && !Array.isArray(raw.daily)) ? raw.daily : {};
    var daily = {
      bondEarned: Math.floor(clamp(rawDaily.bondEarned || 0, 0, CONFIG.BOND_DAILY_CAP)),
      interactBond: Math.floor(clamp(rawDaily.interactBond || 0, 0, CONFIG.INTERACT_BOND_DAILY_CAP)),
      feedBond: Math.floor(clamp(rawDaily.feedBond || 0, 0, CONFIG.FEED_BOND_DAILY_CAP)),
      duoBond: Math.floor(clamp(rawDaily.duoBond || 0, 0, CONFIG.DUO_BOND_DAILY_CAP)),
      waterRewarded: Math.floor(clamp(rawDaily.waterRewarded || 0, 0, CONFIG.WATER_DAILY_CAP))
    };

    var rawStats = (raw.stats && typeof raw.stats === 'object' && !Array.isArray(raw.stats)) ? raw.stats : {};
    var patrolDays = [];
    var seenDays = Object.create(null);
    if (Array.isArray(rawStats.patrolDays)) {
      for (var i = 0; i < rawStats.patrolDays.length; i++) {
        var dStr = rawStats.patrolDays[i];
        if (typeof dStr === 'string' && DATE_RE.test(dStr) && !seenDays[dStr]) {
          seenDays[dStr] = true;
          patrolDays.push(dStr);
        }
      }
      if (patrolDays.length > CONFIG.PATROL_DAYS_CAP) {
        patrolDays = patrolDays.slice(patrolDays.length - CONFIG.PATROL_DAYS_CAP);
      }
    }

    var stats = {
      patrols: Math.floor(clamp(rawStats.patrols || 0, 0, 1e9)),
      todosTorn: Math.floor(clamp(rawStats.todosTorn || 0, 0, 1e9)),
      waterTotal: Math.floor(clamp(rawStats.waterTotal || 0, 0, 1e9)),
      petHeads: Math.floor(clamp(rawStats.petHeads || 0, 0, 1e9)),
      emptyBoards: Math.floor(clamp(rawStats.emptyBoards || 0, 0, 1e9)),
      nightPatrols: Math.floor(clamp(rawStats.nightPatrols || 0, 0, 1e9)),
      patrolDays: patrolDays
    };

    var badges = [];
    var seenBadges = Object.create(null);
    if (Array.isArray(raw.badges)) {
      for (var j = 0; j < raw.badges.length; j++) {
        var bid = raw.badges[j];
        if (typeof bid === 'string' && BADGE_BY_ID[bid] && !seenBadges[bid]) {
          seenBadges[bid] = true;
          badges.push(bid);
        }
      }
    }

    function validTsOrNull(v) {
      return (typeof v === 'number' && Number.isFinite(v) && v > 0) ? v : null;
    }

    return {
      mood: mood,
      energy: energy,
      bond: bond,
      logicalDate: logicalDate,
      lastActiveMs: lastActiveMs,
      lastKnownMs: lastKnownMs,
      resting: Boolean(raw.resting),
      restBonusClaimed: Boolean(raw.restBonusClaimed),
      lastPetAtMs: validTsOrNull(raw.lastPetAtMs),
      lastPokeAtMs: validTsOrNull(raw.lastPokeAtMs),
      lastFeedAtMs: validTsOrNull(raw.lastFeedAtMs),
      lastWaterAtMs: validTsOrNull(raw.lastWaterAtMs),
      daily: daily,
      stats: stats,
      badges: badges
    };
  }

  function defaultWallet() {
    return {
      stars: 0,
      lifetimeEarned: 0,
      lifetimeSpent: 0,
      daily: {
        todoStars: 0,
        pomoMinutes: 0,
        titleCounts: {},
        emptyBoardClaimed: false,
        waterRewarded: 0
      }
    };
  }

  function sanitizeWallet(raw) {
    var def = defaultWallet();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;

    var stars = (typeof raw.stars === 'number' && Number.isFinite(raw.stars) && raw.stars > 0)
      ? Math.floor(raw.stars) : 0;
    var lifetimeEarned = (typeof raw.lifetimeEarned === 'number' && Number.isFinite(raw.lifetimeEarned) && raw.lifetimeEarned > 0)
      ? Math.floor(raw.lifetimeEarned) : 0;
    var lifetimeSpent = (typeof raw.lifetimeSpent === 'number' && Number.isFinite(raw.lifetimeSpent) && raw.lifetimeSpent > 0)
      ? Math.floor(raw.lifetimeSpent) : 0;

    var rawDaily = (raw.daily && typeof raw.daily === 'object' && !Array.isArray(raw.daily)) ? raw.daily : {};
    var titleCounts = {};
    if (rawDaily.titleCounts && typeof rawDaily.titleCounts === 'object' && !Array.isArray(rawDaily.titleCounts)) {
      var tcKeys = Object.keys(rawDaily.titleCounts);
      var count = 0;
      for (var i = 0; i < tcKeys.length && count < 500; i++) {
        var k = tcKeys[i];
        if (!isSafeKey(k)) continue;
        var v = rawDaily.titleCounts[k];
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          titleCounts[k] = Math.floor(clamp(v, 0, 100));
          count++;
        }
      }
    }

    return {
      stars: stars,
      lifetimeEarned: lifetimeEarned,
      lifetimeSpent: lifetimeSpent,
      daily: {
        todoStars: Math.floor(clamp(rawDaily.todoStars || 0, 0, CONFIG.TODO_DAILY_STAR_CAP)),
        pomoMinutes: (typeof rawDaily.pomoMinutes === 'number' && Number.isFinite(rawDaily.pomoMinutes) && rawDaily.pomoMinutes > 0)
          ? round4(Math.min(rawDaily.pomoMinutes, 1440)) : 0,
        titleCounts: titleCounts,
        emptyBoardClaimed: Boolean(rawDaily.emptyBoardClaimed),
        waterRewarded: Math.floor(clamp(rawDaily.waterRewarded || 0, 0, CONFIG.WATER_DAILY_CAP))
      }
    };
  }

  function defaultInventory() {
    return {
      foods: {},
      owned: [],
      accessories: [],
      equippedByChar: {},
      deskDecors: [],
      letterShards: 0,
      postcards: []
    };
  }

  function sanitizeInventory(raw) {
    var def = defaultInventory();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;

    var foods = {};
    if (raw.foods && typeof raw.foods === 'object' && !Array.isArray(raw.foods)) {
      var fKeys = Object.keys(raw.foods);
      for (var i = 0; i < fKeys.length; i++) {
        var fid = fKeys[i];
        if (!isSafeKey(fid) || !FOOD_BY_ID[fid]) continue;
        var cnt = raw.foods[fid];
        if (typeof cnt === 'number' && Number.isFinite(cnt) && cnt >= 1) {
          foods[fid] = Math.floor(clamp(cnt, 1, CONFIG.FOOD_STACK_CAP));
        }
      }
    }

    var accessories = [];
    var ownedAcc = Object.create(null);
    var rawAccList = [];
    if (Array.isArray(raw.owned)) rawAccList = rawAccList.concat(raw.owned);
    if (Array.isArray(raw.accessories)) rawAccList = rawAccList.concat(raw.accessories);
    for (var j = 0; j < rawAccList.length; j++) {
      var aid = rawAccList[j];
      if (typeof aid === 'string' && ACCESSORY_BY_ID[aid] && !ownedAcc[aid]) {
        ownedAcc[aid] = true;
        accessories.push(aid);
      }
    }

    var equippedByChar = {};
    if (raw.equippedByChar && typeof raw.equippedByChar === 'object' && !Array.isArray(raw.equippedByChar)) {
      var cKeys = Object.keys(raw.equippedByChar);
      for (var ci = 0; ci < cKeys.length; ci++) {
        var cid = cKeys[ci];
        if (!isSafeKey(cid)) continue;
        var rawSlots = raw.equippedByChar[cid];
        if (!rawSlots || typeof rawSlots !== 'object' || Array.isArray(rawSlots)) continue;
        var cleanSlots = { hat: null, scarf: null, badge: null, prop: null };
        for (var si = 0; si < WEARABLE_SLOTS.length; si++) {
          var slot = WEARABLE_SLOTS[si];
          var equippedId = rawSlots[slot];
          if (
            typeof equippedId === 'string' &&
            ownedAcc[equippedId] &&
            ACCESSORY_BY_ID[equippedId] &&
            ACCESSORY_BY_ID[equippedId].slot === slot
          ) {
            cleanSlots[slot] = equippedId;
          }
        }
        equippedByChar[cid] = cleanSlots;
      }
    }

    var deskDecors = [];
    var seenDecor = Object.create(null);
    if (Array.isArray(raw.deskDecors)) {
      for (var di = 0; di < raw.deskDecors.length && deskDecors.length < 3; di++) {
        var did = raw.deskDecors[di];
        if (
          typeof did === 'string' &&
          ownedAcc[did] &&
          ACCESSORY_BY_ID[did] &&
          ACCESSORY_BY_ID[did].slot === 'desk_decor' &&
          !seenDecor[did]
        ) {
          seenDecor[did] = true;
          deskDecors.push(did);
        }
      }
    }

    var letterShards = (typeof raw.letterShards === 'number' && Number.isFinite(raw.letterShards))
      ? Math.floor(clamp(raw.letterShards, 0, CONFIG.SHARDS_PER_POSTCARD - 1)) : 0;

    var postcards = [];
    var seenCards = Object.create(null);
    if (Array.isArray(raw.postcards)) {
      for (var pi2 = 0; pi2 < raw.postcards.length; pi2++) {
        var cardId = raw.postcards[pi2];
        if (
          typeof cardId === 'string' &&
          (POSTCARD_BY_ID[cardId] || cardId === THANKS_POSTCARD.id) &&
          !seenCards[cardId]
        ) {
          seenCards[cardId] = true;
          postcards.push(cardId);
        }
      }
    }

    return {
      foods: foods,
      owned: accessories.slice(),
      accessories: accessories,
      equippedByChar: equippedByChar,
      deskDecors: deskDecors,
      letterShards: letterShards,
      postcards: postcards
    };
  }

  function pruneInbox(inbox) {
    while (inbox.length > CONFIG.MAIL_INBOX_CAP) {
      var oldestClaimedIdx = -1;
      for (var i = 0; i < inbox.length; i++) {
        if (inbox[i].claimedAt != null) {
          if (oldestClaimedIdx === -1 || inbox[i].createdAt < inbox[oldestClaimedIdx].createdAt) {
            oldestClaimedIdx = i;
          }
        }
      }
      if (oldestClaimedIdx !== -1) {
        inbox.splice(oldestClaimedIdx, 1);
      } else {
        // All unclaimed: drop oldest entry
        var oldestIdx = 0;
        for (var j = 1; j < inbox.length; j++) {
          if (inbox[j].createdAt < inbox[oldestIdx].createdAt) oldestIdx = j;
        }
        inbox.splice(oldestIdx, 1);
      }
    }
  }

  function defaultMail() {
    return {
      inbox: [],
      cumulativeLoginDays: 0,
      lastDailyMailDate: null,
      lastOfflineReportDate: null
    };
  }

  function sanitizeMail(raw) {
    var def = defaultMail();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;

    var cumulativeLoginDays = (typeof raw.cumulativeLoginDays === 'number' && Number.isFinite(raw.cumulativeLoginDays) && raw.cumulativeLoginDays > 0)
      ? Math.floor(raw.cumulativeLoginDays) : 0;
    var lastDailyMailDate = (typeof raw.lastDailyMailDate === 'string' && DATE_RE.test(raw.lastDailyMailDate))
      ? raw.lastDailyMailDate : null;
    var lastOfflineReportDate = (typeof raw.lastOfflineReportDate === 'string' && DATE_RE.test(raw.lastOfflineReportDate))
      ? raw.lastOfflineReportDate : null;

    var inbox = [];
    var seenIds = Object.create(null);
    if (Array.isArray(raw.inbox)) {
      for (var i = 0; i < raw.inbox.length; i++) {
        var entry = raw.inbox[i];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        if (typeof entry.id !== 'string' || !entry.id || seenIds[entry.id]) continue;
        if (!hasOwn(VALID_MAIL_TYPES, entry.type)) continue;
        if (typeof entry.title !== 'string' || typeof entry.body !== 'string') continue;
        var stars = (typeof entry.stars === 'number' && Number.isFinite(entry.stars) && entry.stars > 0)
          ? Math.floor(entry.stars) : 0;
        var createdAt = (typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt) && entry.createdAt > 0)
          ? entry.createdAt : 1;
        var claimedAt = (typeof entry.claimedAt === 'number' && Number.isFinite(entry.claimedAt) && entry.claimedAt > 0)
          ? entry.claimedAt : null;
        var logicalDate = (typeof entry.logicalDate === 'string' && DATE_RE.test(entry.logicalDate))
          ? entry.logicalDate : null;

        seenIds[entry.id] = true;
        inbox.push({
          id: entry.id,
          type: entry.type,
          title: entry.title,
          body: entry.body,
          stars: stars,
          createdAt: createdAt,
          logicalDate: logicalDate,
          claimedAt: claimedAt
        });
      }
    }

    pruneInbox(inbox);

    return {
      inbox: inbox,
      cumulativeLoginDays: cumulativeLoginDays,
      lastDailyMailDate: lastDailyMailDate,
      lastOfflineReportDate: lastOfflineReportDate
    };
  }

  // ---------- Store ----------

  function createMemoryStorage() {
    var map = Object.create(null);
    return {
      get: function (k, d) { return hasOwn(map, k) ? map[k] : d; },
      set: function (k, v) { if (isSafeKey(k)) map[k] = v; }
    };
  }

  function createTownStore(deps) {
    var d = deps || {};
    var storage = (d.storage && typeof d.storage.get === 'function' && typeof d.storage.set === 'function')
      ? d.storage : createMemoryStorage();
    var nowFn = typeof d.now === 'function' ? d.now : function () { return Date.now(); };
    var rngFn = typeof d.rng === 'function' ? d.rng : Math.random;
    var getCharIdFn = typeof d.getCharId === 'function' ? d.getCharId : function () { return 'cowboy-panda'; };

    var KEYS = CONFIG.STORAGE_KEYS;
    var listeners = [];
    var mailSeq = 0;

    function safeLoad(key) {
      try {
        return storage.get(key);
      } catch (e) {
        return undefined;
      }
    }

    var bootNow = nowFn();
    var state = sanitizeState(safeLoad(KEYS.state), bootNow);
    var wallet = sanitizeWallet(safeLoad(KEYS.wallet));
    var inventory = sanitizeInventory(safeLoad(KEYS.inventory));
    var mail = sanitizeMail(safeLoad(KEYS.mail)); var foodLineOverride = null; // R27 locale food lines
    var journal = journalApi ? journalApi.sanitizeJournal(safeLoad(KEYS.journal)) : null;
    // R19 audit: seed seen letters from the real cumulative-login counter.
    if (journal && journalApi && !Object.keys(journal.seenLetters).length && mail.cumulativeLoginDays > 0) {
      for (var sli = 0; sli < Math.min(mail.cumulativeLoginDays, DAILY_LETTERS.length); sli++) {
        journalApi.recordSeen(journal, 'seenLetters', 'letter_' + sli);
      }
    }
    var clockSkewGuard = bootNow < state.lastKnownMs - CONFIG.CLOCK_SKEW_TOLERANCE_MS;

    // Keep waterRewarded synced on load
    if (wallet.daily.waterRewarded > state.daily.waterRewarded) {
      state.daily.waterRewarded = wallet.daily.waterRewarded;
    } else {
      wallet.daily.waterRewarded = state.daily.waterRewarded;
    }

    function currentCharId() {
      try {
        var cid = getCharIdFn();
        return typeof cid === 'string' && cid ? cid : 'cowboy-panda';
      } catch (e) {
        return 'cowboy-panda';
      }
    }

    function pickFrom(arr) {
      if (!arr || arr.length === 0) return '';
      var r = rngFn();
      var idx = Math.floor(clamp(r, 0, 0.9999999) * arr.length);
      return arr[idx];
    }

    var rolloverSavePending = false;
    function saveKeys(flags) {
      // A rollover resets wallet.daily in memory; it must reach disk with
      // state.logicalDate or yesterday's caps lock out the whole new day.
      if (rolloverSavePending) {
        flags = Object.assign({}, flags, { state: true, wallet: true });
        rolloverSavePending = false;
      }
      if (!flags || flags.state) storage.set(KEYS.state, deepClone(state));
      if (!flags || flags.wallet) storage.set(KEYS.wallet, deepClone(wallet));
      if (!flags || flags.inventory) storage.set(KEYS.inventory, deepClone(inventory));
      if (!flags || flags.mail) storage.set(KEYS.mail, deepClone(mail));
      if (journal && (!flags || flags.journal)) storage.set(KEYS.journal, deepClone(journal));
    }

    // R19 journal helpers (logical-date bucket; never throw).
    function journalRecord(kind, amount) {
      if (journal && journalApi) { try { journalApi.record(journal, kind, amount, state.logicalDate); } catch (e) {} }
    }
    function journalSeen(bucket, id) {
      if (journal && journalApi) { try { journalApi.recordSeen(journal, bucket, id); } catch (e) {} }
    }
    // External events the town does not own (duo skits, mischief acts).
    function recordJournal(kind, id) {
      if (kind !== 'duo' && kind !== 'mischief') return { ok: false, reason: 'unknown_kind' };
      journalRecord(kind, 1);
      journalSeen(kind === 'duo' ? 'seenDuo' : 'seenMischief', id);
      saveKeys({ journal: true }); notify();
      return { ok: true };
    }

    function getSnapshot() {
      var bondLevel = getBondLevel(state.bond);
      var unclaimedCount = 0;
      for (var i = 0; i < mail.inbox.length; i++) {
        if (mail.inbox[i].claimedAt == null) unclaimedCount++;
      }
      var snapState = deepClone(state);
      snapState.clockSkewGuard = clockSkewGuard;
      snapState.shards = inventory.letterShards;
      snapState.postcards = inventory.postcards.slice();
      return {
        state: snapState,
        wallet: deepClone(wallet),
        inventory: deepClone(inventory),
        mail: deepClone(mail),
        journal: journal ? deepClone(journal) : null,
        bondLevel: bondLevel,
        bondTitle: BOND_LEVELS[bondLevel].title,
        tiers: getTiers(state),
        unclaimedMail: unclaimedCount,
        clockSkewGuard: clockSkewGuard,
        decorSlots: getDecorSlots(bondLevel)
      };
    }

    function notify() {
      if (listeners.length === 0) return;
      var snap = getSnapshot();
      var list = listeners.slice();
      for (var i = 0; i < list.length; i++) {
        try {
          list[i](snap);
        } catch (e) {}
      }
    }

    function subscribe(fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function () {
        var idx = listeners.indexOf(fn);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    }

    function updateClockGuard(now) {
      if (now < state.lastKnownMs - CONFIG.CLOCK_SKEW_TOLERANCE_MS) {
        clockSkewGuard = true;
        return true;
      }
      clockSkewGuard = false;
      if (now > state.lastKnownMs) {
        state.lastKnownMs = now;
      }
      return false;
    }

    function checkRollover(now) {
      if (clockSkewGuard) return { rolledOver: false, prevDate: null };
      var today = getLogicalDate(now);
      if (!state.logicalDate) {
        state.logicalDate = today;
        return { rolledOver: false, prevDate: null };
      }
      if (today > state.logicalDate) {
        rolloverSavePending = true;
        var prevDate = state.logicalDate;
        state.logicalDate = today;
        state.daily = {
          bondEarned: 0,
          interactBond: 0,
          feedBond: 0,
          duoBond: 0,
          waterRewarded: 0
        };
        wallet.daily = {
          todoStars: 0,
          pomoMinutes: 0,
          titleCounts: {},
          emptyBoardClaimed: false,
          waterRewarded: 0
        };
        return { rolledOver: true, prevDate: prevDate };
      }
      return { rolledOver: false, prevDate: null };
    }

    function addStars(amount) {
      var n = Math.floor(amount || 0);
      if (n <= 0) return 0;
      wallet.stars += n;
      wallet.lifetimeEarned += n;
      return n;
    }

    function applyMoodDelta(rawDelta) {
      if (!rawDelta) return 0;
      var prev = state.mood;
      var next = round4(clamp(prev + rawDelta, CONFIG.MOOD_FLOOR, CONFIG.MOOD_CAP));
      // Mood only drops from decay, never below floor, and positive gains never decrease mood
      if (rawDelta > 0 && next < prev) next = prev;
      state.mood = next;
      return round4(next - prev);
    }

    function applyEnergyDelta(rawDelta) {
      if (!rawDelta) return 0;
      var prev = state.energy;
      var next = round4(clamp(prev + rawDelta, CONFIG.ENERGY_FLOOR, CONFIG.ENERGY_CAP));
      state.energy = next;
      return round4(next - prev);
    }

    function applyBondGain(amount, source) {
      var req = Math.floor(amount || 0);
      if (req <= 0) return { gained: 0, leveledUpTo: null };

      var globalRem = Math.max(0, CONFIG.BOND_DAILY_CAP - state.daily.bondEarned);
      var lifeRem = Math.max(0, CONFIG.BOND_CAP - state.bond);
      var cap = Math.min(req, globalRem, lifeRem);

      if (source === 'interact') {
        cap = Math.min(cap, Math.max(0, CONFIG.INTERACT_BOND_DAILY_CAP - state.daily.interactBond));
      } else if (source === 'feed') {
        cap = Math.min(cap, Math.max(0, CONFIG.FEED_BOND_DAILY_CAP - state.daily.feedBond));
      } else if (source === 'duo') {
        cap = Math.min(cap, Math.max(0, CONFIG.DUO_BOND_DAILY_CAP - (state.daily.duoBond || 0)));
      }

      if (cap <= 0) return { gained: 0, leveledUpTo: null };

      var prevLevel = getBondLevel(state.bond);
      state.bond += cap;
      state.daily.bondEarned += cap;
      if (source === 'interact') state.daily.interactBond += cap;
      else if (source === 'feed') state.daily.feedBond += cap;
      else if (source === 'duo') state.daily.duoBond = (state.daily.duoBond || 0) + cap;

      var nextLevel = getBondLevel(state.bond);
      return {
        gained: cap,
        leveledUpTo: nextLevel > prevLevel ? nextLevel : null
      };
    }

    function checkBadges() {
      var newlyUnlocked = [];
      function maybeUnlock(id, cond) {
        if (!cond) return;
        if (state.badges.indexOf(id) !== -1) return;
        state.badges.push(id);
        if (BADGE_BY_ID[id]) newlyUnlocked.push(BADGE_BY_ID[id]);
      }

      maybeUnlock('first_patrol', state.stats.patrols >= 1);
      maybeUnlock('first_tear', state.stats.todosTorn >= 1);
      maybeUnlock('well_regular', state.stats.waterTotal >= 20);
      maybeUnlock('night_patrol', state.stats.nightPatrols >= 1);
      maybeUnlock('hundred_bounty', wallet.lifetimeEarned >= 100);
      maybeUnlock('cat_friend', state.stats.petHeads >= 50);
      maybeUnlock('town_guardian', state.stats.patrolDays.length >= 7);
      maybeUnlock('gold_sheriff', state.stats.emptyBoards >= 1);

      return newlyUnlocked;
    }

    function applyDecayRegen(opts, now) {
      var o = opts || {};
      var elapsedMs = (typeof o.elapsedMs === 'number' && Number.isFinite(o.elapsedMs))
        ? clamp(o.elapsedMs, 0, CONFIG.MAX_TICK_ELAPSED_MS)
        : clamp(now - (state.lastActiveMs || now), 0, CONFIG.MAX_TICK_ELAPSED_MS);

      var hours = elapsedMs / 3600000;
      if (hours <= 0) return { mood: 0, energy: 0 };

      var prevMood = state.mood;
      var prevEnergy = state.energy;
      var scale = getCharScale(currentCharId());

      var moodDecayRate = o.offline ? CONFIG.MOOD_OFFLINE_DECAY_PER_HOUR : CONFIG.MOOD_ONLINE_DECAY_PER_HOUR;
      if (state.mood > CONFIG.MOOD_FLOOR) {
        state.mood = round4(Math.max(CONFIG.MOOD_FLOOR, state.mood - moodDecayRate * hours));
      }

      if (o.offline) {
        if (state.energy < CONFIG.ENERGY_OFFLINE_CAP) {
          state.energy = round4(Math.min(CONFIG.ENERGY_OFFLINE_CAP, state.energy + CONFIG.ENERGY_OFFLINE_REGEN_PER_HOUR * hours));
        }
      } else if (o.isNapping) {
        state.energy = round4(Math.min(CONFIG.ENERGY_CAP, state.energy + CONFIG.ENERGY_NAP_REGEN_PER_HOUR * hours));
      } else {
        var hour = (typeof o.hour === 'number' && Number.isFinite(o.hour))
          ? ((Math.floor(o.hour) % 24) + 24) % 24
          : new Date(now).getHours();
        var isDay = hour >= 7 && hour <= 22;
        var drainRate = (isDay ? CONFIG.ENERGY_DAY_DRAIN_PER_HOUR : CONFIG.ENERGY_NIGHT_DRAIN_PER_HOUR) * scale.energyDrain;
        if (state.energy > CONFIG.ENERGY_FLOOR) {
          state.energy = round4(Math.max(CONFIG.ENERGY_FLOOR, state.energy - drainRate * hours));
        }
      }

      return {
        mood: round4(state.mood - prevMood),
        energy: round4(state.energy - prevEnergy)
      };
    }

    function makeMailId(prefix, today) {
      mailSeq++;
      return prefix + '_' + today + '_' + mailSeq;
    }

    // ---------- Public Store Actions ----------

    function startup() {
      var now = nowFn();
      if (updateClockGuard(now)) {
        return {
          rolledOver: false,
          prevDate: null,
          clockSkewGuard: true,
          offlineHours: 0,
          generated: [],
          generatedMail: [],
          offlineDelta: { mood: 0, energy: 0 }
        };
      }

      var roll = checkRollover(now);
      var today = state.logicalDate;
      var generatedMail = [];

      var awayMs = (state.lastActiveMs != null && now > state.lastActiveMs)
        ? (now - state.lastActiveMs) : 0;
      var offlineDelta = { mood: 0, energy: 0 };
      if (awayMs > 0) {
        offlineDelta = applyDecayRegen({ elapsedMs: awayMs, offline: true }, now);
      }

      // Offline report mail (>= 2h away, max once per logical day, capped 12h / 18 stars)
      var awayHours = awayMs / 3600000;
      if (awayHours >= CONFIG.OFFLINE_MIN_HOURS && mail.lastOfflineReportDate !== today) {
        var cappedHours = Math.min(CONFIG.OFFLINE_MAX_HOURS, awayHours);
        var offlineStars = Math.floor(cappedHours / 2) * CONFIG.OFFLINE_STARS_PER_2H;
        var tierKey = cappedHours < 4 ? 'short' : (cappedHours < 8 ? 'medium' : 'long');
        var offlineItem = {
          id: makeMailId('offline', today),
          type: 'offline_report',
          title: '离线巡逻报告',
          body: pickFrom(OFFLINE_REPORT_BODIES[tierKey]),
          stars: offlineStars,
          createdAt: now,
          logicalDate: today,
          claimedAt: null
        };
        mail.inbox.push(offlineItem);
        mail.lastOfflineReportDate = today;
        generatedMail.push(deepClone(offlineItem));
      }

      // Daily letter (+ weekly parcel every 7th cumulative login day)
      if (mail.lastDailyMailDate !== today) {
        mail.cumulativeLoginDays += 1;
        var dayNum = mail.cumulativeLoginDays;
        var letterBody = DAILY_LETTERS[(dayNum - 1) % DAILY_LETTERS.length];
        var dailyItem = {
          id: makeMailId('daily', today),
          type: 'daily_letter',
          title: '小镇来信 · 第' + dayNum + '天',
          body: letterBody,
          stars: CONFIG.DAILY_LETTER_STARS,
          createdAt: now,
          logicalDate: today,
          claimedAt: null
        };
        mail.inbox.push(dailyItem);
        mail.lastDailyMailDate = today;
        journalRecord('letters', 1);
        journalSeen('seenLetters', 'letter_' + ((dayNum - 1) % DAILY_LETTERS.length));
        generatedMail.push(deepClone(dailyItem));

        if (dayNum % CONFIG.WEEKLY_PARCEL_INTERVAL_DAYS === 0) {
          var parcelItem = {
            id: makeMailId('parcel', today),
            type: 'parcel',
            title: '驿站补给包裹 · 第' + dayNum + '天',
            body: WEEKLY_PARCEL_BODY,
            stars: CONFIG.WEEKLY_PARCEL_STARS,
            createdAt: now,
            logicalDate: today,
            claimedAt: null
          };
          mail.inbox.push(parcelItem);
          generatedMail.push(deepClone(parcelItem));
        }
      }

      if (generatedMail.length > 0) {
        pruneInbox(mail.inbox);
      }

      state.lastActiveMs = now;
      saveKeys({ state: true, wallet: roll.rolledOver, mail: generatedMail.length > 0, journal: generatedMail.length > 0 });
      notify();

      return {
        rolledOver: roll.rolledOver,
        prevDate: roll.prevDate,
        clockSkewGuard: false,
        offlineHours: round4(awayHours),
        generated: generatedMail,
        generatedMail: generatedMail,
        offlineDelta: offlineDelta
      };
    }

    function tick(opts) {
      var o = opts || {};
      var now = nowFn();
      var skewed = updateClockGuard(now);
      var roll = skewed ? { rolledOver: false, prevDate: null } : checkRollover(now);
      var delta = applyDecayRegen(o, now);

      if (!skewed && now > state.lastActiveMs) {
        state.lastActiveMs = now;
      }

      saveKeys({ state: true, wallet: roll.rolledOver });
      notify();

      return {
        rolledOver: roll.rolledOver,
        prevDate: roll.prevDate,
        clockSkewGuard: clockSkewGuard,
        delta: delta
      };
    }

    function applyInteraction(type, payload) {
      var now = nowFn();
      var skewed = updateClockGuard(now);
      var roll = skewed ? { rolledOver: false } : checkRollover(now);
      var charId = (payload && typeof payload.charId === 'string' && payload.charId)
        ? payload.charId : currentCharId();
      var scale = getCharScale(charId);

      if (type === 'pet_head') {
        if (state.lastPetAtMs != null && now - state.lastPetAtMs < CONFIG.PET_COOLDOWN_MS) {
          return {
            delta: { mood: 0, energy: 0, bond: 0 },
            leveledUpTo: null,
            newBadges: [],
            blockedReason: 'cooldown'
          };
        }
        state.lastPetAtMs = now;
        state.stats.petHeads += 1;
        journalRecord('pets', 1);
        var petMood = applyMoodDelta(4 * scale.moodGain);
        var petBond = applyBondGain(3, 'interact');
        var petBadges = checkBadges();
        if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
        saveKeys({ state: true, wallet: roll.rolledOver, journal: true });
        notify();
        return {
          delta: { mood: petMood, energy: 0, bond: petBond.gained },
          leveledUpTo: petBond.leveledUpTo,
          newBadges: petBadges,
          blockedReason: null
        };
      }

      if (type === 'poke') {
        if (state.lastPokeAtMs != null && now - state.lastPokeAtMs < CONFIG.POKE_COOLDOWN_MS) {
          return {
            delta: { mood: 0, energy: 0, bond: 0 },
            leveledUpTo: null,
            newBadges: [],
            blockedReason: 'cooldown'
          };
        }
        state.lastPokeAtMs = now;
        var pokeMood = applyMoodDelta(2 * scale.moodGain);
        var pokeEnergy = applyEnergyDelta(-1 * scale.energyDrain);
        var pokeBond = applyBondGain(1, 'interact');
        var pokeBadges = checkBadges();
        if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
        saveKeys({ state: true, wallet: roll.rolledOver });
        notify();
        return {
          delta: { mood: pokeMood, energy: pokeEnergy, bond: pokeBond.gained },
          leveledUpTo: pokeBond.leveledUpTo,
          newBadges: pokeBadges,
          blockedReason: null
        };
      }

      if (type === 'poke_combo') {
        var comboEnergy = applyEnergyDelta(-2 * scale.energyDrain);
        if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
        saveKeys({ state: true, wallet: roll.rolledOver });
        notify();
        return {
          delta: { mood: 0, energy: comboEnergy, bond: 0 },
          leveledUpTo: null,
          newBadges: [],
          blockedReason: null
        };
      }

      // R6 duo skits share the SAME R4 bond (no second intimacy currency).
      // Complete skit +4, interrupted past 40% +2, earlier +0; never negative.
      if (type === 'duo_skit') {
        var progress = (payload && typeof payload.progress === 'number' && Number.isFinite(payload.progress))
          ? Math.max(0, Math.min(1, payload.progress)) : 0;
        var duoAmt = progress >= 0.85 ? 4 : (progress >= 0.4 ? 2 : 0);
        var duoMood = duoAmt > 0 ? applyMoodDelta(2 * scale.moodGain) : 0;
        var duoBond = applyBondGain(duoAmt, 'duo');
        if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
        saveKeys({ state: true, wallet: roll.rolledOver });
        notify();
        return {
          delta: { mood: duoMood, energy: 0, bond: duoBond.gained },
          leveledUpTo: duoBond.leveledUpTo,
          newBadges: [],
          blockedReason: duoAmt === 0 ? 'too_short' : null
        };
      }

      return {
        delta: { mood: 0, energy: 0, bond: 0 },
        leveledUpTo: null,
        newBadges: [],
        blockedReason: 'unknown'
      };
    }

    function settleTodo(payload) {
      var p = payload || {};
      var todo = p.todo;
      if (!todo || typeof todo !== 'object') {
        return {
          granted: 0,
          emptyBoardBonus: 0,
          totalGranted: 0,
          truncated: false,
          reason: 'invalid_todo',
          blockedReason: 'invalid_todo',
          delta: { mood: 0, energy: 0, bond: 0 },
          leveledUpTo: null,
          newBadges: [],
          stampLine: '',
          emptyBoardLine: null,
          todo: null
        };
      }

      var now = nowFn();
      var skewed = updateClockGuard(now);
      if (!skewed) checkRollover(now);

      var tierDef = (typeof todo.tier === 'string' && hasOwn(BOUNTY_TIERS, todo.tier)) ? BOUNTY_TIERS[todo.tier] : BOUNTY_TIERS.bronze;
      var titleHash = hashTitle(todo.text || '');
      var scale = getCharScale(currentCharId());

      var granted = 0;
      var truncated = false;
      var blockedReason = null;
      var delta = { mood: 0, energy: 0, bond: 0 };
      var leveledUpTo = null;

      if (todo.rewardedAt != null) {
        blockedReason = 'already_rewarded';
      } else if ((wallet.daily.titleCounts[titleHash] || 0) >= CONFIG.TODO_TITLE_DAILY_CAP) {
        // Title cap: no stars, no state gains, leave rewardedAt null so it can be claimed tomorrow
        blockedReason = 'title_cap';
      } else {
        var remaining = Math.max(0, CONFIG.TODO_DAILY_STAR_CAP - wallet.daily.todoStars);
        if (remaining === 0) {
          // Daily cap full: leave rewardedAt null (can claim tomorrow), grant state once via stateRewardedAt
          blockedReason = 'daily_cap';
          if (todo.stateRewardedAt == null) {
            todo.stateRewardedAt = now;
            delta.mood = applyMoodDelta(tierDef.mood * scale.moodGain);
            delta.energy = applyEnergyDelta(tierDef.energy * scale.energyDrain);
            var capBond = applyBondGain(tierDef.bond, 'todo');
            delta.bond = capBond.gained;
            leveledUpTo = capBond.leveledUpTo;
            state.stats.todosTorn += 1;
            journalRecord('todos', 1);
          }
        } else {
          granted = Math.min(tierDef.stars, remaining);
          truncated = granted < tierDef.stars;
          todo.rewardedAt = now;
          addStars(granted);
          wallet.daily.todoStars += granted;
          wallet.daily.titleCounts[titleHash] = (wallet.daily.titleCounts[titleHash] || 0) + 1;

          if (todo.stateRewardedAt == null) {
            todo.stateRewardedAt = now;
            delta.mood = applyMoodDelta(tierDef.mood * scale.moodGain);
            delta.energy = applyEnergyDelta(tierDef.energy * scale.energyDrain);
            var bondRes = applyBondGain(tierDef.bond, 'todo');
            delta.bond = bondRes.gained;
            leveledUpTo = bondRes.leveledUpTo;
            state.stats.todosTorn += 1;
            journalRecord('todos', 1);
          }
        }
      }

      if (todo.completedAt == null) {
        todo.completedAt = now;
      }

      var emptyBoardBonus = 0;
      var emptyBoardLine = null;
      if (
        p.activeRemaining === 0 &&
        typeof p.completedTodayCount === 'number' &&
        p.completedTodayCount >= CONFIG.EMPTY_BOARD_MIN_DONE &&
        !wallet.daily.emptyBoardClaimed
      ) {
        wallet.daily.emptyBoardClaimed = true;
        emptyBoardBonus = CONFIG.EMPTY_BOARD_BONUS;
        addStars(emptyBoardBonus);
        state.stats.emptyBoards += 1;
        emptyBoardLine = pickFrom(EMPTY_BOARD_LINES);
      }

      journalRecord('stars', granted + emptyBoardBonus);
      var newBadges = checkBadges();
      if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
      saveKeys({ state: true, wallet: true, journal: true });
      notify();

      return {
        granted: granted,
        emptyBoardBonus: emptyBoardBonus,
        totalGranted: granted + emptyBoardBonus,
        truncated: truncated,
        reason: blockedReason,
        blockedReason: blockedReason,
        delta: delta,
        leveledUpTo: leveledUpTo,
        newBadges: newBadges,
        stampLine: pickFrom(STAMP_LINES),
        emptyBoardLine: emptyBoardLine,
        todo: todo
      };
    }

    function computePomoTierGrant(sessionMinutes, rawStars) {
      var used = wallet.daily.pomoMinutes;
      var mins = sessionMinutes;
      if (mins <= 0 || rawStars <= 0) return 0;

      var tier1 = Math.max(0, Math.min(used + mins, CONFIG.POMO_FULL_RATE_MINUTES) - used);
      var tier2 = Math.max(0, Math.min(used + mins, CONFIG.POMO_HALF_RATE_MINUTES) - Math.max(used, CONFIG.POMO_FULL_RATE_MINUTES));
      var weightedMinutes = tier1 + tier2 * 0.5;
      var factor = weightedMinutes / mins;
      return Math.floor(rawStars * factor);
    }

    function abortPomodoro(payload) {
      var p = payload || {};
      var elapsedMinutes = (typeof p.elapsedMinutes === 'number' && Number.isFinite(p.elapsedMinutes))
        ? Math.max(0, p.elapsedMinutes) : 0;

      if (elapsedMinutes < CONFIG.POMO_MIN_MINUTES) {
        return {
          granted: 0,
          delta: { mood: 0, energy: 0, bond: 0 },
          leveledUpTo: null,
          newBadges: [],
          shardGranted: false,
          shardAdded: false,
          letterShards: inventory.letterShards,
          postcard: null,
          unlockedPostcard: null,
          blockedReason: 'too_short'
        };
      }

      var now = nowFn();
      var skewed = updateClockGuard(now);
      if (!skewed) checkRollover(now);

      var baseStars = Math.floor(elapsedMinutes);
      var granted = computePomoTierGrant(elapsedMinutes, baseStars);
      wallet.daily.pomoMinutes = round4(wallet.daily.pomoMinutes + elapsedMinutes);
      addStars(granted);
      journalRecord('focusMin', Math.floor(elapsedMinutes)); journalRecord('stars', granted);

      var bondRes = applyBondGain(2, 'pomodoro');
      var newBadges = checkBadges();
      if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
      saveKeys({ state: true, wallet: true, journal: true });
      notify();

      return {
        granted: granted,
        delta: { mood: 0, energy: 0, bond: bondRes.gained },
        leveledUpTo: bondRes.leveledUpTo,
        newBadges: newBadges,
        shardGranted: false,
        shardAdded: false,
        letterShards: inventory.letterShards,
        postcard: null,
        unlockedPostcard: null,
        blockedReason: null
      };
    }

    function settlePomodoro(payload) {
      var p = payload || {};
      if (p.completed === false) {
        return abortPomodoro(p);
      }

      var elapsedMinutes = (typeof p.elapsedMinutes === 'number' && Number.isFinite(p.elapsedMinutes))
        ? Math.max(0, p.elapsedMinutes) : 0;

      if (elapsedMinutes < CONFIG.POMO_MIN_MINUTES) {
        return {
          granted: 0,
          delta: { mood: 0, energy: 0, bond: 0 },
          leveledUpTo: null,
          newBadges: [],
          shardGranted: false,
          shardAdded: false,
          letterShards: inventory.letterShards,
          postcard: null,
          unlockedPostcard: null,
          blockedReason: 'too_short'
        };
      }

      var now = nowFn();
      var skewed = updateClockGuard(now);
      if (!skewed) checkRollover(now);

      var bonus = elapsedMinutes >= CONFIG.POMO_BONUS_MIN_MINUTES ? CONFIG.POMO_BONUS_STARS : 0;
      var rawStars = Math.floor(elapsedMinutes) + bonus;
      var granted = computePomoTierGrant(elapsedMinutes, rawStars);
      wallet.daily.pomoMinutes = round4(wallet.daily.pomoMinutes + elapsedMinutes);
      addStars(granted);

      var scale = getCharScale(currentCharId());
      var ratio = Math.min(2, elapsedMinutes / 25);
      var baseMood = Math.max(4, Math.round(8 * ratio));
      var baseEnergy = Math.max(3, Math.round(6 * ratio));
      var baseBond = Math.min(CONFIG.POMO_BOND_SESSION_CAP, Math.max(1, Math.round(8 * ratio)));

      var moodDelta = applyMoodDelta(baseMood * scale.moodGain);
      var energyDelta = applyEnergyDelta(-baseEnergy * scale.energyDrain);
      var bondRes = applyBondGain(baseBond, 'pomodoro');

      // Shards & postcards
      var shardAdded = false;
      var unlockedPostcard = null;
      if (elapsedMinutes >= CONFIG.POMO_BONUS_MIN_MINUTES) {
        shardAdded = true;
        inventory.letterShards += 1;
        if (inventory.letterShards >= CONFIG.SHARDS_PER_POSTCARD) {
          inventory.letterShards -= CONFIG.SHARDS_PER_POSTCARD;
          var nextCard = null;
          for (var i = 0; i < POSTCARDS.length; i++) {
            if (inventory.postcards.indexOf(POSTCARDS[i].id) === -1) {
              nextCard = POSTCARDS[i];
              break;
            }
          }
          if (nextCard) {
            inventory.postcards.push(nextCard.id);
            unlockedPostcard = nextCard;
          } else {
            if (inventory.postcards.indexOf(THANKS_POSTCARD.id) === -1) {
              inventory.postcards.push(THANKS_POSTCARD.id);
            }
            unlockedPostcard = THANKS_POSTCARD;
          }
        }
      }

      // Stats
      state.stats.patrols += 1;
      journalRecord('focusMin', Math.floor(elapsedMinutes));
      journalRecord('patrols', 1); journalRecord('stars', granted);
      var today = state.logicalDate || getLogicalDate(now);
      if (state.stats.patrolDays.indexOf(today) === -1) {
        state.stats.patrolDays.push(today);
        if (state.stats.patrolDays.length > CONFIG.PATROL_DAYS_CAP) {
          state.stats.patrolDays = state.stats.patrolDays.slice(state.stats.patrolDays.length - CONFIG.PATROL_DAYS_CAP);
        }
      }

      var hour = (typeof p.hour === 'number' && Number.isFinite(p.hour))
        ? ((Math.floor(p.hour) % 24) + 24) % 24
        : new Date(now).getHours();
      if (hour >= 23 || hour < 5) {
        state.stats.nightPatrols += 1;
      }

      var newBadges = checkBadges();
      if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
      saveKeys({ state: true, wallet: true, inventory: shardAdded, journal: true });
      notify();

      return {
        granted: granted,
        delta: { mood: moodDelta, energy: energyDelta, bond: bondRes.gained },
        leveledUpTo: bondRes.leveledUpTo,
        newBadges: newBadges,
        shardGranted: shardAdded,
        shardAdded: shardAdded,
        letterShards: inventory.letterShards,
        postcard: unlockedPostcard,
        unlockedPostcard: unlockedPostcard,
        blockedReason: null
      };
    }

    function setResting(isResting) {
      var next = Boolean(isResting);
      state.resting = next;
      if (next) {
        state.restBonusClaimed = false;
      }
      saveKeys({ state: true });
      notify();
      return { resting: state.resting, restBonusClaimed: state.restBonusClaimed };
    }

    function settleWater(payload) {
      var p = payload || {};
      var source = p.source === 'pomodoro_rest' ? 'pomodoro_rest' : 'manual';
      var now = nowFn();
      var skewed = updateClockGuard(now);
      if (!skewed) checkRollover(now);

      if (state.lastWaterAtMs != null && now - state.lastWaterAtMs < CONFIG.WATER_COOLDOWN_MS) {
        if (rolloverSavePending) saveKeys({ state: true });
        return {
          granted: 0,
          restBonus: 0,
          blockedReason: 'cooldown',
          delta: { mood: 0, energy: 0, bond: 0 },
          leveledUpTo: null,
          newBadges: []
        };
      }

      if (state.daily.waterRewarded >= CONFIG.WATER_DAILY_CAP) {
        if (rolloverSavePending) saveKeys({ state: true });
        return {
          granted: 0,
          restBonus: 0,
          blockedReason: 'daily_cap',
          delta: { mood: 0, energy: 0, bond: 0 },
          leveledUpTo: null,
          newBadges: []
        };
      }

      state.lastWaterAtMs = now;
      state.daily.waterRewarded += 1;
      wallet.daily.waterRewarded = state.daily.waterRewarded;
      state.stats.waterTotal += 1;
      journalRecord('water', 1);

      var restBonus = 0;
      if (source === 'pomodoro_rest' && state.resting && !state.restBonusClaimed) {
        restBonus = CONFIG.WATER_REST_BONUS;
        state.restBonusClaimed = true;
      }

      var granted = CONFIG.WATER_STARS + restBonus;
      addStars(granted);
      journalRecord('stars', granted);

      var scale = getCharScale(currentCharId());
      var moodDelta = applyMoodDelta(3 * scale.moodGain);
      var energyDelta = applyEnergyDelta(6);
      var bondRes = applyBondGain(2, 'water');
      var newBadges = checkBadges();

      if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
      saveKeys({ state: true, wallet: true, journal: true });
      notify();

      return {
        granted: granted,
        restBonus: restBonus,
        blockedReason: null,
        delta: { mood: moodDelta, energy: energyDelta, bond: bondRes.gained },
        leveledUpTo: bondRes.leveledUpTo,
        newBadges: newBadges
      };
    }

    function claimMail(mailId) {
      var item = null;
      for (var i = 0; i < mail.inbox.length; i++) {
        if (mail.inbox[i].id === mailId) {
          item = mail.inbox[i];
          break;
        }
      }
      if (!item) {
        return {
          ok: false,
          reason: 'not_found',
          stars: 0,
          delta: { mood: 0, energy: 0, bond: 0 },
          leveledUpTo: null,
          newBadges: []
        };
      }
      if (item.claimedAt != null) {
        return {
          ok: false,
          reason: 'already_claimed',
          stars: 0,
          delta: { mood: 0, energy: 0, bond: 0 },
          leveledUpTo: null,
          newBadges: []
        };
      }

      var now = nowFn();
      var skewed = updateClockGuard(now);
      if (!skewed) checkRollover(now);

      item.claimedAt = now;
      var grantedStars = addStars(item.stars);

      var scale = getCharScale(currentCharId());
      var moodDelta = 0;
      var energyDelta = 0;
      var bondDelta = 0;
      var leveledUpTo = null;

      if (item.type === 'daily_letter') {
        moodDelta = applyMoodDelta(6 * scale.moodGain);
        energyDelta = applyEnergyDelta(5);
        var bondRes = applyBondGain(6, 'mail');
        bondDelta = bondRes.gained;
        leveledUpTo = bondRes.leveledUpTo;
      } else {
        moodDelta = applyMoodDelta(3 * scale.moodGain);
      }

      var newBadges = checkBadges();
      if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
      saveKeys({ state: true, wallet: true, mail: true });
      notify();

      return {
        ok: true,
        reason: null,
        stars: grantedStars,
        delta: { mood: moodDelta, energy: energyDelta, bond: bondDelta },
        leveledUpTo: leveledUpTo,
        newBadges: newBadges,
        mail: deepClone(item)
      };
    }

    function buyItem(kind, id) {
      if (kind === 'food') {
        var food = (typeof id === 'string' && FOOD_BY_ID[id]) ? FOOD_BY_ID[id] : null;
        if (!food) return { ok: false, reason: 'unknown', stars: wallet.stars };
        var curCount = inventory.foods[id] || 0;
        if (curCount >= CONFIG.FOOD_STACK_CAP) {
          return { ok: false, reason: 'owned', stars: wallet.stars };
        }
        if (wallet.stars < food.price) {
          return { ok: false, reason: 'insufficient', stars: wallet.stars };
        }
        wallet.stars -= food.price;
        wallet.lifetimeSpent += food.price;
        inventory.foods[id] = curCount + 1;
        saveKeys({ wallet: true, inventory: true });
        notify();
        return { ok: true, reason: null, stars: wallet.stars };
      }

      if (kind === 'accessory') {
        var acc = (typeof id === 'string' && ACCESSORY_BY_ID[id]) ? ACCESSORY_BY_ID[id] : null;
        if (!acc) return { ok: false, reason: 'unknown', stars: wallet.stars };
        if (inventory.accessories.indexOf(id) !== -1) {
          return { ok: false, reason: 'owned', stars: wallet.stars };
        }
        if (wallet.stars < acc.price) {
          return { ok: false, reason: 'insufficient', stars: wallet.stars };
        }
        wallet.stars -= acc.price;
        wallet.lifetimeSpent += acc.price;
        inventory.accessories.push(id);
        inventory.owned.push(id);
        saveKeys({ wallet: true, inventory: true });
        notify();
        return { ok: true, reason: null, stars: wallet.stars };
      }

      return { ok: false, reason: 'unknown', stars: wallet.stars };
    }

    function equipItem(itemId, charIdArg) {
      var acc = (typeof itemId === 'string' && ACCESSORY_BY_ID[itemId]) ? ACCESSORY_BY_ID[itemId] : null;
      if (!acc || inventory.accessories.indexOf(itemId) === -1) {
        return { ok: false, equipped: false, reason: 'not_owned' };
      }

      if (acc.slot === 'desk_decor') {
        var idx = inventory.deskDecors.indexOf(itemId);
        if (idx !== -1) {
          inventory.deskDecors.splice(idx, 1);
          saveKeys({ inventory: true });
          notify();
          return { ok: true, equipped: false, reason: null };
        }
        var maxSlots = getDecorSlots(getBondLevel(state.bond));
        if (inventory.deskDecors.length >= maxSlots) {
          return { ok: false, equipped: false, reason: 'decor_full' };
        }
        inventory.deskDecors.push(itemId);
        saveKeys({ inventory: true });
        notify();
        return { ok: true, equipped: true, reason: null };
      }

      var cid = (typeof charIdArg === 'string' && isSafeKey(charIdArg)) ? charIdArg : currentCharId();
      if (!isSafeKey(cid)) cid = 'cowboy-panda';
      if (!hasOwn(inventory.equippedByChar, cid) || !inventory.equippedByChar[cid]) {
        inventory.equippedByChar[cid] = { hat: null, scarf: null, badge: null, prop: null };
      }
      var slots = inventory.equippedByChar[cid];
      if (slots[acc.slot] === itemId) {
        slots[acc.slot] = null;
        saveKeys({ inventory: true });
        notify();
        return { ok: true, equipped: false, reason: null };
      }
      slots[acc.slot] = itemId;
      saveKeys({ inventory: true });
      notify();
      return { ok: true, equipped: true, reason: null };
    }

    function getEquipped(charIdArg) {
      var cid = (typeof charIdArg === 'string' && isSafeKey(charIdArg)) ? charIdArg : currentCharId();
      var slots = (isSafeKey(cid) && hasOwn(inventory.equippedByChar, cid) && inventory.equippedByChar[cid]) ? inventory.equippedByChar[cid] : {};
      return {
        hat: slots.hat || null,
        scarf: slots.scarf || null,
        badge: slots.badge || null,
        prop: slots.prop || null,
        deskDecors: inventory.deskDecors.slice()
      };
    }

    function reserveFeed(foodId) {
      var food = (typeof foodId === 'string' && FOOD_BY_ID[foodId]) ? FOOD_BY_ID[foodId] : null;
      if (!food) return { ok: false, reason: 'unknown' };

      var ownedCount = inventory.foods[foodId] || 0;
      if (ownedCount <= 0) return { ok: false, reason: 'not_owned' };

      var now = nowFn();
      if (state.lastFeedAtMs != null && now - state.lastFeedAtMs < CONFIG.FEED_COOLDOWN_MS) {
        return { ok: false, reason: 'full_cooldown' };
      }

      if (ownedCount === 1) {
        delete inventory.foods[foodId];
      } else {
        inventory.foods[foodId] = ownedCount - 1;
      }
      saveKeys({ inventory: true });
      notify();
      return { ok: true, reason: null };
    }

    function refundFeed(foodId) {
      var food = (typeof foodId === 'string' && FOOD_BY_ID[foodId]) ? FOOD_BY_ID[foodId] : null;
      if (!food) return { ok: false, reason: 'unknown' };
      inventory.foods[foodId] = Math.min(CONFIG.FOOD_STACK_CAP, (inventory.foods[foodId] || 0) + 1);
      saveKeys({ inventory: true });
      notify();
      return { ok: true, count: inventory.foods[foodId] };
    }

    function completeFeed(foodId, charIdArg) {
      var food = (typeof foodId === 'string' && FOOD_BY_ID[foodId]) ? FOOD_BY_ID[foodId] : null;
      if (!food) {
        return {
          delta: { mood: 0, energy: 0, bond: 0 },
          line: '',
          leveledUpTo: null,
          newBadges: []
        };
      }

      var now = nowFn();
      var skewed = updateClockGuard(now);
      if (!skewed) checkRollover(now);

      // Satiety cooldown enforced at completion too: queued foods eaten
      // back-to-back refund instead of stacking gains.
      if (state.lastFeedAtMs != null && now - state.lastFeedAtMs < CONFIG.FEED_COOLDOWN_MS) {
        inventory.foods[foodId] = Math.min(CONFIG.FOOD_STACK_CAP, (inventory.foods[foodId] || 0) + 1);
        saveKeys({ state: true, inventory: true });
        notify();
        return {
          delta: { mood: 0, energy: 0, bond: 0 },
          line: (foodLineOverride && foodLineOverride.full) || '肚子圆了，这份先收回马鞍袋~',
          preference: null,
          applied: false,
          reason: 'full_cooldown',
          leveledUpTo: null,
          newBadges: []
        };
      }

      var cid = (typeof charIdArg === 'string' && charIdArg) ? charIdArg : currentCharId();
      var scale = getCharScale(cid);

      var pref;
      var line;
      var foodLineEn = foodLineOverride && foodLineOverride.byId && foodLineOverride.byId[food.id];
      if (cid === 'cowboy-panda') {
        pref = food.prefCowboy;
        line = (foodLineEn && foodLineEn.cowboy) || food.lineCowboy;
      } else if (cid === 'pixel-cat') {
        pref = food.prefCat;
        line = (foodLineEn && foodLineEn.cat) || food.lineCat;
      } else {
        pref = 'like';
        line = (foodLineOverride && foodLineOverride.generic) || '吃得很满足！';
      }

      var prefMoodMult = pref === 'love' ? 1.25 : (pref === 'like' ? 1.1 : 1.0);
      var prefBond = pref === 'love' ? 8 : (pref === 'like' ? 6 : 5);

      var moodGain = Math.ceil(food.mood * prefMoodMult * scale.feedMoodBonus);
      var energyGain = food.energy;
      const cocoaHour = new Date(now).getHours();
      if (food.id === 'food_cocoa_mug' && (cocoaHour >= 21 || cocoaHour < 4)) {
        energyGain += 5;
      }

      var moodDelta = applyMoodDelta(moodGain);
      var energyDelta = applyEnergyDelta(energyGain);
      var bondRes = applyBondGain(prefBond, 'feed');
      state.lastFeedAtMs = now;

      var newBadges = checkBadges();
      if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
      saveKeys({ state: true, wallet: false });
      notify();

      return {
        delta: { mood: moodDelta, energy: energyDelta, bond: bondRes.gained },
        line: line,
        preference: pref,
        leveledUpTo: bondRes.leveledUpTo,
        newBadges: newBadges
      };
    }

    function completeBasicFeed(kind, charIdArg) {
      var now = nowFn();
      var skewed = updateClockGuard(now);
      if (!skewed) checkRollover(now);

      if (state.lastFeedAtMs != null && now - state.lastFeedAtMs < CONFIG.FEED_COOLDOWN_MS) {
        if (rolloverSavePending) saveKeys({ state: true });
        return {
          applied: false,
          reason: 'full_cooldown',
          delta: { mood: 0, energy: 0, bond: 0 },
          leveledUpTo: null,
          newBadges: []
        };
      }

      var cid = (typeof charIdArg === 'string' && charIdArg) ? charIdArg : currentCharId();
      var scale = getCharScale(cid);
      var moodGain = Math.ceil(4 * scale.feedMoodBonus);
      var moodDelta = applyMoodDelta(moodGain);
      var energyDelta = applyEnergyDelta(3);
      var bondRes = applyBondGain(3, 'feed');
      state.lastFeedAtMs = now;

      var newBadges = checkBadges();
      if (!skewed && now > state.lastActiveMs) state.lastActiveMs = now;
      saveKeys({ state: true });
      notify();

      return {
        applied: true,
        kind: kind === 'bamboo' ? 'bamboo' : 'apple',
        reason: null,
        delta: { mood: moodDelta, energy: energyDelta, bond: bondRes.gained },
        leveledUpTo: bondRes.leveledUpTo,
        newBadges: newBadges
      };
    }

    function flush() {
      var now = nowFn();
      if (!updateClockGuard(now)) {
        state.lastActiveMs = now;
      }
      saveKeys();
      return getSnapshot();
    }

    return {
      getSnapshot: getSnapshot,
      subscribe: subscribe,
      flush: flush,
      startup: startup,
      tick: tick,
      applyInteraction: applyInteraction,
      recordJournal: recordJournal,
      settleTodo: settleTodo,
      settlePomodoro: settlePomodoro,
      abortPomodoro: abortPomodoro,
      settleWater: settleWater,
      setResting: setResting,
      claimMail: claimMail,
      buyItem: buyItem,
      equipItem: equipItem,
      getEquipped: getEquipped,
      reserveFeed: reserveFeed,
      refundFeed: refundFeed,
      completeFeed: completeFeed, setFoodLines: function (next) { foodLineOverride = (next && typeof next === 'object') ? next : null; return Boolean(foodLineOverride); },
      completeBasicFeed: completeBasicFeed,
      migrateTodos: migrateTodos,
      computeWeightMultipliers: function (opts) {
        return computeWeightMultipliers(state, opts);
      }
    };
  }

  // ---------- Economy Baseline Simulator ----------

  function simulateBaseline(days) {
    var totalDays = (typeof days === 'number' && Number.isFinite(days) && days > 0)
      ? Math.floor(days) : 90;

    var totalCatalogPrice = 0;
    var commonTotal = 0;
    var minItemPrice = Infinity;
    for (var i = 0; i < ACCESSORY_CATALOG.length; i++) {
      var item = ACCESSORY_CATALOG[i];
      totalCatalogPrice += item.price;
      if (item.rarity === 'common') commonTotal += item.price;
      if (item.price < minItemPrice) minItemPrice = item.price;
    }

    var rows = [];
    var netCumulative = 0;
    var bond = 0;
    var graduationDay = null;
    var commonDay = null;
    var firstItemDay = null;

    var dailyBondGain = Math.min(CONFIG.BOND_DAILY_CAP, 16 + 12 + 8 + 6 + 10 + 7);

    for (var day = 1; day <= totalDays; day++) {
      var patrol = 70; // 2 x 25min
      var todos = 50; // 2 bronze (20) + 1 silver (30)
      var water = 20; // 4 x 5
      var dailyMail = 20;
      var offline = day >= 2 ? 18 : 0;
      var parcel = day % 7 === 0 ? 50 : 0;
      var mod7 = day % 7;
      var emptyBoard = (mod7 === 2 || mod7 === 4 || mod7 === 6) ? 15 : 0;
      var restLink = 3; // +3 on 1 of 2 patrols daily

      var income = patrol + todos + water + dailyMail + offline + parcel + emptyBoard + restLink;
      var spend = day === 1 ? 16 : 30;
      netCumulative += (income - spend);
      bond = Math.min(CONFIG.BOND_CAP, bond + dailyBondGain);
      var bondLevel = getBondLevel(bond);

      if (firstItemDay === null && netCumulative >= minItemPrice) firstItemDay = day;
      if (commonDay === null && netCumulative >= commonTotal) commonDay = day;
      if (graduationDay === null && netCumulative >= totalCatalogPrice) graduationDay = day;

      rows.push({
        day: day,
        income: income,
        spend: spend,
        netCumulative: netCumulative,
        bond: bond,
        bondLevel: bondLevel
      });
    }

    return {
      rows: rows,
      summary: {
        totalCatalogPrice: totalCatalogPrice,
        graduationDay: graduationDay,
        commonTotal: commonTotal,
        commonDay: commonDay,
        firstItemDay: firstItemDay
      }
    };
  }

  return {
    CONFIG: CONFIG,
    FOOD_CATALOG: FOOD_CATALOG,
    ACCESSORY_CATALOG: ACCESSORY_CATALOG,
    BADGES: BADGES,
    DAILY_LETTERS: DAILY_LETTERS,
    POSTCARDS: POSTCARDS,
    STAMP_LINES: STAMP_LINES,
    EMPTY_BOARD_LINES: EMPTY_BOARD_LINES,
    BOUNTY_TIERS: BOUNTY_TIERS,
    BOND_LEVELS: BOND_LEVELS,
    getLogicalDate: getLogicalDate,
    getFoodPreference: getFoodPreference,
    getBondLevel: getBondLevel,
    getTiers: getTiers,
    computeWeightMultipliers: computeWeightMultipliers,
    hashTitle: hashTitle,
    migrateTodos: migrateTodos,
    sanitizeState: sanitizeState,
    sanitizeWallet: sanitizeWallet,
    sanitizeInventory: sanitizeInventory,
    sanitizeMail: sanitizeMail,
    createTownStore: createTownStore,
    simulateBaseline: simulateBaseline
  };
});
