/**
 * pet-helpers.js — R10 split from pet-engine.js: pure, closure-free helpers
 * (UMD, zero dependencies, Node-testable).
 *
 * Verbatim move: version compare for the hot-update poller, accessory-adjust
 * clamping, squash clamp, and daily-greeting date parsing. pet-engine
 * aliases these exact functions; behaviour is unchanged.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.petHelpers = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var VERSION_TS_RE = /^\d{8}-\d{6}$/;
  var DAILY_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var SQUASH_MIN = 0.68;
  var SQUASH_MAX = 1.38;

  function compareShellVersions(a, b) {
    const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d !== 0) return d;
    }
    return 0;
  }

  function isNewerVersion(remoteVer, loadedVer) {
    if (!remoteVer || !loadedVer) return false;
    if (remoteVer === loadedVer) return false;
    if (VERSION_TS_RE.test(remoteVer) && VERSION_TS_RE.test(loadedVer)) {
      return remoteVer > loadedVer;
    }
    return true;
  }

  function clampAdjNum(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function clampSquash(v) {
    return Math.max(SQUASH_MIN, Math.min(SQUASH_MAX, v));
  }

  function getLocalDateKey(date) {
    const d = date instanceof Date ? date : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseLocalDateDayNum(val) {
    if (typeof val !== 'string') return null;
    const m = DAILY_DATE_RE.exec(val.trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const utcMs = Date.UTC(y, mo - 1, d);
    const check = new Date(utcMs);
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
      return null;
    }
    return Math.floor(utcMs / 86400000);
  }

  function parseSafeNonNegInt(val) {
    if (typeof val === 'number') {
      return Number.isSafeInteger(val) && val >= 0 ? val : 0;
    }
    if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
      const n = Number(val.trim());
      return Number.isSafeInteger(n) && n >= 0 ? n : 0;
    }
    return 0;
  }

  function parsePendingGap(raw, todayNum) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 0;
    const dateNum = parseLocalDateDayNum(raw.date);
    if (dateNum === null || dateNum !== todayNum) return 0;
    return (typeof raw.gapDays === 'number' && Number.isSafeInteger(raw.gapDays) && raw.gapDays >= 3)
      ? raw.gapDays
      : 0;
  }

  function getTimeOfDayBucket(hour) {
    if (hour >= 5 && hour < 11) return 'morning';
    if (hour >= 11 && hour < 14) return 'noon';
    if (hour >= 14 && hour < 18) return 'afternoon';
    if (hour >= 18 && hour < 22) return 'evening';
    return 'lateNight';
  }

  function pickRotatingLine(pool, seed) {
    return pool[Math.abs(seed) % pool.length];
  }

  return {
    VERSION_TS_RE: VERSION_TS_RE,
    DAILY_DATE_RE: DAILY_DATE_RE,
    SQUASH_MIN: SQUASH_MIN,
    SQUASH_MAX: SQUASH_MAX,
    compareShellVersions: compareShellVersions,
    isNewerVersion: isNewerVersion,
    clampAdjNum: clampAdjNum,
    clampSquash: clampSquash,
    getLocalDateKey: getLocalDateKey,
    parseLocalDateDayNum: parseLocalDateDayNum,
    parseSafeNonNegInt: parseSafeNonNegInt,
    parsePendingGap: parsePendingGap,
    getTimeOfDayBucket: getTimeOfDayBucket,
    pickRotatingLine: pickRotatingLine
  };
});
