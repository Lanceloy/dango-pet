/**
 * town-journal.js — R19 town journal: weekly ledger + collection atlas
 * progress (UMD, zero deps, pure logic).
 *
 * The journal is a small local ledger the town store appends to as life
 * happens (focus minutes, patrols, torn bounties, water, head pats,
 * mischief acts, duo skits, letters). It powers two surfaces:
 *   1. 小镇周报 — a storybook weekly report card (share-card painter),
 *      generated locally, never uploaded.
 *   2. 成就图鉴 — collection progress across badges / duo skits /
 *      mischief acts / daily letters / postcards.
 *
 * Honesty rules: the ledger only knows what was recorded since R19 —
 * it never back-fills invented history. Days before the ledger existed
 * simply read as quiet days, and the weekly headline says so gently
 * (no punishment, no shaming, same iron rule as the town economy).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.townJournal = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const ID_RE = /^[a-z0-9_]{1,48}$/;
  const MAX_DAYS_KEPT = 28; // four weeks of daily buckets, then prune
  const MAX_SEEN_IDS = 64;
  const METRICS = Object.freeze([
    'focusMin', 'patrols', 'todos', 'water', 'pets', 'mischief', 'duo', 'letters', 'stars'
  ]);
  const METRIC_SET = Object.create(null);
  METRICS.forEach((m) => { METRIC_SET[m] = true; });
  const METRIC_CAP = 100000;

  function emptyDay() {
    const d = {};
    METRICS.forEach((m) => { d[m] = 0; });
    return d;
  }

  function cleanCount(v) {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(METRIC_CAP, n);
  }

  function sanitizeSeen(raw) {
    const out = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    let kept = 0;
    for (const id of Object.keys(raw)) {
      if (kept >= MAX_SEEN_IDS) break;
      if (!ID_RE.test(id)) continue;
      const n = cleanCount(raw[id]);
      if (n > 0) { out[id] = n; kept++; }
    }
    return out;
  }

  function sanitizeJournal(raw) {
    const journal = { v: 1, days: Object.create(null), seenDuo: Object.create(null), seenMischief: Object.create(null), seenLetters: Object.create(null) };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return journal;
    if (raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days)) {
      const keys = Object.keys(raw.days).filter((k) => DATE_RE.test(k)).sort();
      for (const key of keys.slice(-MAX_DAYS_KEPT)) {
        const src = raw.days[key];
        if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
        const day = emptyDay();
        let any = false;
        METRICS.forEach((m) => { day[m] = cleanCount(src[m]); if (day[m] > 0) any = true; });
        if (any) journal.days[key] = day;
      }
    }
    journal.seenDuo = sanitizeSeen(raw.seenDuo);
    journal.seenMischief = sanitizeSeen(raw.seenMischief);
    journal.seenLetters = sanitizeSeen(raw.seenLetters);
    return journal;
  }

  function pruneDays(journal) {
    const keys = Object.keys(journal.days).sort();
    while (keys.length > MAX_DAYS_KEPT) {
      delete journal.days[keys.shift()];
    }
  }

  /**
   * Record one event into the ledger (mutates + returns journal).
   * kind: a METRICS name; amount defaults to 1; dateKey is the town
   * logical date (04:00 rollover) so the journal agrees with the town.
   * Unknown kinds / bad dates are ignored, never thrown.
   */
  function record(journal, kind, amount, dateKey) {
    if (!journal || typeof journal !== 'object') return journal;
    if (!METRIC_SET[kind] || !DATE_RE.test(String(dateKey || ''))) return journal;
    const add = cleanCount(amount === undefined ? 1 : amount);
    if (add <= 0) return journal;
    if (!journal.days[dateKey]) journal.days[dateKey] = emptyDay();
    journal.days[dateKey][kind] = Math.min(METRIC_CAP, journal.days[dateKey][kind] + add);
    pruneDays(journal);
    return journal;
  }

  /** Mark a collection item seen (duo skit / mischief act / letter). */
  function recordSeen(journal, bucket, id) {
    if (!journal || typeof journal !== 'object') return journal;
    if (bucket !== 'seenDuo' && bucket !== 'seenMischief' && bucket !== 'seenLetters') return journal;
    if (!ID_RE.test(String(id || ''))) return journal;
    if (!journal[bucket] || typeof journal[bucket] !== 'object') journal[bucket] = Object.create(null);
    if (!journal[bucket][id] && Object.keys(journal[bucket]).length >= MAX_SEEN_IDS) return journal;
    journal[bucket][id] = Math.min(METRIC_CAP, (journal[bucket][id] || 0) + 1);
    return journal;
  }

  function parseDateKey(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return Number.isFinite(d.getTime()) ? d : null;
  }

  function toDateKey(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function addDays(key, delta) {
    const d = parseDateKey(key);
    if (!d) return key;
    d.setUTCDate(d.getUTCDate() + delta);
    return toDateKey(d);
  }

  /** Monday (ISO week start) of the week containing dateKey. */
  function weekStartKey(dateKey) {
    const d = parseDateKey(dateKey);
    if (!d) return dateKey;
    const dow = (d.getUTCDay() + 6) % 7; // Mon=0
    d.setUTCDate(d.getUTCDate() - dow);
    return toDateKey(d);
  }

  const WEEKDAY_LABELS = Object.freeze(['一', '二', '三', '四', '五', '六', '日']);

  // R28: weekly headline in three locales — the gazette canvas cannot
  // be reached by the DOM translation layer, so the journal (which
  // owns the thresholds) also owns the wording. Same branch order and
  // thresholds in every language; unknown locale falls back to zh.
  const HEADLINES = Object.freeze({
    zh: Object.freeze([
      '这一周，警长办公室的灯为你亮了很久。',
      '巡逻的脚步很稳，小镇都记在账上了。',
      '不紧不慢，也是把日子过成了巡逻。',
      '通缉板清得勤快，镇口的风都轻了。',
      '本周治安总体良好，偶有橘子作案。',
      '常来小镇坐坐，本身就是好消息。',
      '这一周小镇很安静，灯一直给你留着。',
      '新的一周刚翻页，周报等你来写第一行。'
    ]),
    en: Object.freeze([
      'This week, the sheriff office lamp burned long for you.',
      'Steady patrol steps; the town kept the ledger.',
      'Unhurried days, still a proper patrol.',
      'The wanted board cleared fast; even the gate wind feels lighter.',
      'Order held this week, with occasional orange-cat incidents.',
      'Dropping by town often is good news by itself.',
      'A quiet week in town; the lamps stayed lit for you.',
      'A new week just turned the page; the gazette awaits your first line.'
    ]),
    de: Object.freeze([
      'Diese Woche brannte die Lampe im Sheriffbüro lange für dich.',
      'Ruhige Patrouillenschritte; die Stadt hat alles notiert.',
      'Ohne Eile, und doch eine richtige Patrouille.',
      'Die Steckbrieftafel wurde fleißig geleert; selbst der Wind am Tor ist leichter.',
      'Die Ordnung hielt diese Woche, mit gelegentlichen Orange-Katzen-Vorfällen.',
      'Oft in der Stadt vorbeizuschauen ist schon eine gute Nachricht.',
      'Eine ruhige Woche in der Stadt; die Lampen blieben für dich an.',
      'Eine neue Woche hat gerade umgeblättert; die Zeitung wartet auf deine erste Zeile.'
    ])
  });

  function headlineFor(totals, activeDays, locale) {
    const lines = HEADLINES[locale] || HEADLINES.zh;
    if (totals.focusMin >= 300) return lines[0];
    if (totals.focusMin >= 150) return lines[1];
    if (totals.focusMin >= 50) return lines[2];
    if (totals.todos >= 5) return lines[3];
    if (totals.mischief >= 3) return lines[4];
    if (activeDays >= 3) return lines[5];
    if (activeDays >= 1) return lines[6];
    return lines[7];
  }

  /**
   * Summarize the ISO week (Mon–Sun) containing todayKey. Future days
   * of the current week read as zero and are flagged isFuture so the
   * painter can grey them instead of pretending they already happened.
   */
  function weekSummary(journal, todayKey, locale) {
    const j = sanitizeJournal(journal);
    const today = DATE_RE.test(String(todayKey || '')) ? todayKey : toDateKey(new Date());
    const start = weekStartKey(today);
    const totals = emptyDay();
    const days = [];
    let activeDays = 0;
    let bestDay = null;
    for (let i = 0; i < 7; i++) {
      const key = addDays(start, i);
      const day = j.days[key] || emptyDay();
      const entry = { dateKey: key, weekday: WEEKDAY_LABELS[i], isToday: key === today, isFuture: key > today };
      METRICS.forEach((m) => { entry[m] = day[m]; totals[m] += day[m]; });
      const active = METRICS.some((m) => day[m] > 0);
      if (active && !entry.isFuture) activeDays++;
      if (!entry.isFuture && day.focusMin > 0 &&
          (!bestDay || day.focusMin > bestDay.focusMin)) {
        bestDay = { dateKey: key, weekday: WEEKDAY_LABELS[i], focusMin: day.focusMin };
      }
      days.push(entry);
    }
    const prevStart = addDays(start, -7);
    let prevFocusMin = 0;
    for (let i = 0; i < 7; i++) {
      const d = j.days[addDays(prevStart, i)];
      if (d) prevFocusMin += d.focusMin;
    }
    return {
      weekStart: start,
      weekEnd: addDays(start, 6),
      todayKey: today,
      days,
      totals,
      activeDays,
      bestDay,
      prevFocusMin,
      focusDelta: totals.focusMin - prevFocusMin,
      headline: headlineFor(totals, activeDays, locale)
    };
  }

  function collectionRow(id, label, have, total) {
    const t = Math.max(0, Math.floor(Number(total) || 0));
    const h = Math.min(t, Math.max(0, Math.floor(Number(have) || 0)));
    return { id, label, have: h, total: t, pct: t > 0 ? Math.round((h / t) * 100) : 0, complete: t > 0 && h >= t };
  }

  /**
   * Atlas progress across the five collections. Input is plain counts
   * gathered by the host from existing stores (badges/postcards from
   * the town snapshot, duo/mischief/letters from this journal) so the
   * module stays catalog-agnostic.
   */
  function atlasProgress(input) {
    const src = (input && typeof input === 'object') ? input : {};
    const rows = [
      collectionRow('badges', '徽章', src.badgesHave, src.badgesTotal),
      collectionRow('duo', '双人戏', src.duoHave, src.duoTotal),
      collectionRow('mischief', '通缉剧目', src.mischiefHave, src.mischiefTotal),
      collectionRow('letters', '小镇来信', src.lettersHave, src.lettersTotal),
      collectionRow('postcards', '明信片', src.postcardsHave, src.postcardsTotal)
    ];
    let have = 0;
    let total = 0;
    rows.forEach((r) => { have += r.have; total += r.total; });
    return {
      rows,
      have,
      total,
      pct: total > 0 ? Math.round((have / total) * 100) : 0,
      complete: total > 0 && have >= total
    };
  }

  return {
    METRICS,
    MAX_DAYS_KEPT,
    sanitizeJournal,
    record,
    recordSeen,
    weekStartKey,
    weekSummary,
    headlineFor,
    atlasProgress
  };
});
