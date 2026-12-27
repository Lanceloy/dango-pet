/**
 * a11y-announcer.js — R26 screen-reader pet-state announcements (UMD).
 *
 * The speech bubble already carries aria-live="polite", so dialogue is
 * announced. What a screen-reader user could NOT hear: the pet's
 * state — mood/energy drifting, bond level-ups, resting, spatial play,
 * and telegraph-station agent status (waiting for approval / error /
 * done). This module is the pure decision layer; the host (app.js)
 * polls existing engine snapshots every few seconds and writes the
 * returned message into visually-hidden live regions.
 *
 * Opt-in, default OFF (wardrobe pref 屏幕阅读器播报 / Screen-reader
 * announcements, persisted under a11y.announce.v1). Rules that keep it
 * from becoming a chatterbox:
 *   - only transitions announce, never steady state;
 *   - mood/energy announce on tier crossings only (low/ok/high),
 *     not every point of drift;
 *   - polite messages are throttled (min gap) and de-duplicated;
 *   - quiet mode suppresses polite announcements; assertive is
 *     reserved for agent waiting/error, which are exactly the events
 *     the telegraph station exists to surface;
 *   - the first snapshot after enabling is a baseline, not a burst.
 *
 * Messages are trilingual templates (zh/en/de); host passes UI locale.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.a11yAnnouncer = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var STORAGE_KEY = 'a11y.announce.v1';
  var POLITE_MIN_GAP_MS = 20000;
  var ASSERTIVE_MIN_GAP_MS = 5000;

  var MESSAGES = Object.freeze({
    moodLow: Object.freeze({ zh: '宠物心情有点低落，可以摸摸它或喂点吃的。', en: 'Your pet is feeling low. A pat or a snack might help.', de: 'Dein Haustier ist niedergeschlagen. Streicheln oder ein Snack hilft.' }),
    moodHigh: Object.freeze({ zh: '宠物心情很好，干劲满满。', en: 'Your pet is in a great mood.', de: 'Dein Haustier ist bester Stimmung.' }),
    energyLow: Object.freeze({ zh: '宠物精力不足，可能会打盹休息。', en: 'Your pet is low on energy and may nap soon.', de: 'Dein Haustier hat wenig Energie und macht vielleicht ein Nickerchen.' }),
    energyHigh: Object.freeze({ zh: '宠物精力充沛。', en: 'Your pet is full of energy.', de: 'Dein Haustier ist voller Energie.' }),
    bondUp: Object.freeze({ zh: '亲密度升级到 Lv.{level}，解锁了新的双人戏。', en: 'Bond level up: Lv.{level}. New duo scenes unlocked.', de: 'Bindungsstufe aufgestiegen: Lv.{level}. Neue Duo-Szenen freigeschaltet.' }),
    restingStart: Object.freeze({ zh: '宠物开始休息了。', en: 'Your pet is resting now.', de: 'Dein Haustier ruht sich jetzt aus.' }),
    restingEnd: Object.freeze({ zh: '宠物休息好了，醒过来了。', en: 'Your pet finished resting and woke up.', de: 'Dein Haustier ist ausgeruht und wach.' }),
    spatialStart: Object.freeze({ zh: '宠物开始空间玩法：{kind}。', en: 'Your pet started spatial play: {kind}.', de: 'Dein Haustier begann ein Raumspiel: {kind}.' }),
    quietOn: Object.freeze({ zh: '安静勿扰已开启，状态播报暂停（重要提醒除外）。', en: 'Quiet mode on. State announcements paused, except urgent ones.', de: 'Ruhemodus an. Statusansagen pausiert, außer dringende.' }),
    quietOff: Object.freeze({ zh: '安静勿扰已关闭，状态播报恢复。', en: 'Quiet mode off. State announcements resumed.', de: 'Ruhemodus aus. Statusansagen laufen wieder.' }),
    agentWaiting: Object.freeze({ zh: '有任务在等你审批：{label}。', en: 'A task is waiting for your approval: {label}.', de: 'Eine Aufgabe wartet auf deine Freigabe: {label}.' }),
    agentError: Object.freeze({ zh: '有任务出错了：{label}。', en: 'A task hit an error: {label}.', de: 'Eine Aufgabe ist fehlgeschlagen: {label}.' }),
    agentDone: Object.freeze({ zh: '任务完成了：{label}。', en: 'Task finished: {label}.', de: 'Aufgabe erledigt: {label}.' }),
    enabled: Object.freeze({ zh: '屏幕阅读器状态播报已开启。', en: 'Screen-reader state announcements on.', de: 'Screenreader-Statusansagen eingeschaltet.' })
  });

  var SPATIAL_KIND = Object.freeze({
    climb: Object.freeze({ zh: '爬墙', en: 'wall climbing', de: 'Wandklettern' }),
    hang: Object.freeze({ zh: '挂在顶部', en: 'hanging from the top edge', de: 'Oben hängen' }),
    sit: Object.freeze({ zh: '坐边晃腿', en: 'sitting on the edge, swinging its legs', de: 'Am Rand sitzen, Beine baumeln' }),
    weed: Object.freeze({ zh: '追风滚草', en: 'chasing a tumbleweed', de: 'Steppenläufer jagen' }),
    paw: Object.freeze({ zh: '踩爪印', en: 'leaving paw prints', de: 'Pfotenabdrücke hinterlassen' })
  });

  function tier(value) {
    var n = Number(value);
    if (!Number.isFinite(n)) return 'ok';
    if (n < 35) return 'low';
    if (n >= 75) return 'high';
    return 'ok';
  }
  function fill(template, vars) {
    return template.replace(/\{(\w+)\}/g, function (m, k) {
      return vars && vars[k] !== undefined ? String(vars[k]) : m;
    });
  }
  function message(key, locale, vars) {
    var entry = MESSAGES[key];
    if (!entry) return '';
    return fill(entry[locale] || entry.zh, vars);
  }
  function spatialKindLabel(kind, locale) {
    var entry = SPATIAL_KIND[kind];
    if (!entry) return kind || '';
    return entry[locale] || entry.zh;
  }

  // Snapshot shape (host-built from engine APIs):
  // { mood, energy, bondLevel, resting, quiet, spatialKind,
  //   agentStatus: 'idle|thinking|waiting|error|done', agentLabel }
  function normalizeSnapshot(raw) {
    var o = raw && typeof raw === 'object' ? raw : {};
    return {
      moodTier: tier(o.mood),
      energyTier: tier(o.energy),
      bondLevel: Math.max(0, Math.floor(Number(o.bondLevel) || 0)),
      resting: Boolean(o.resting),
      quiet: Boolean(o.quiet),
      spatialKind: typeof o.spatialKind === 'string' ? o.spatialKind : '',
      agentStatus: ['thinking', 'waiting', 'error', 'done'].indexOf(o.agentStatus) >= 0
        ? o.agentStatus : 'idle',
      agentLabel: typeof o.agentLabel === 'string' ? o.agentLabel.slice(0, 60) : ''
    };
  }

  function createAnnouncer(opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    var locale = (o.locale === 'en' || o.locale === 'de') ? o.locale : 'zh';
    var enabled = Boolean(o.enabled);
    var prev = null;
    var lastPoliteAt = -Infinity;
    var lastAssertiveAt = -Infinity;
    var lastText = '';

    function emit(list, key, priority, now, vars) {
      var text = message(key, locale, vars);
      if (!text || text === lastText) return;
      if (priority === 'assertive') {
        if (now - lastAssertiveAt < ASSERTIVE_MIN_GAP_MS) return;
        lastAssertiveAt = now;
      } else {
        if (now - lastPoliteAt < POLITE_MIN_GAP_MS) return;
        lastPoliteAt = now;
      }
      lastText = text;
      list.push({ text: text, priority: priority, key: key });
    }

    return {
      setEnabled: function (flag, nowMs) {
        var next = Boolean(flag);
        var was = enabled;
        enabled = next;
        prev = null; // re-baseline on toggle, no burst
        if (next && !was) {
          var out = [];
          emit(out, 'enabled', 'polite', Number(nowMs) || 0);
          return out;
        }
        return [];
      },
      isEnabled: function () { return enabled; },
      setLocale: function (next) {
        locale = (next === 'en' || next === 'de') ? next : 'zh';
        lastText = '';
      },
      getLocale: function () { return locale; },
      // Returns [{text, priority, key}] — at most one assertive and
      // one polite per call, assertive first.
      observe: function (rawSnapshot, nowMs) {
        if (!enabled) return [];
        var now = Number(nowMs) || 0;
        var snap = normalizeSnapshot(rawSnapshot);
        if (!prev) { prev = snap; return []; }
        var out = [];
        var p = prev;
        prev = snap;

        // Assertive: agent waiting/error transitions (quiet-proof).
        if (snap.agentStatus !== p.agentStatus) {
          if (snap.agentStatus === 'waiting') {
            emit(out, 'agentWaiting', 'assertive', now,
              { label: snap.agentLabel || (locale === 'en' ? 'agent task' : (locale === 'de' ? 'Agentenaufgabe' : 'Agent 任务')) });
          } else if (snap.agentStatus === 'error') {
            emit(out, 'agentError', 'assertive', now,
              { label: snap.agentLabel || (locale === 'en' ? 'agent task' : (locale === 'de' ? 'Agentenaufgabe' : 'Agent 任务')) });
          }
        }
        if (snap.quiet !== p.quiet) {
          // Quiet toggle itself is user-initiated; announce once even
          // though quiet suppresses everything else polite.
          var savedGap = lastPoliteAt;
          lastPoliteAt = -Infinity;
          emit(out, snap.quiet ? 'quietOn' : 'quietOff', 'polite', now);
          if (!out.length) lastPoliteAt = savedGap;
          return out;
        }
        if (snap.quiet) return out;

        if (snap.agentStatus === 'done' && p.agentStatus !== 'done' &&
            p.agentStatus !== 'idle') {
          emit(out, 'agentDone', 'polite', now,
            { label: snap.agentLabel || (locale === 'en' ? 'agent task' : (locale === 'de' ? 'Agentenaufgabe' : 'Agent 任务')) });
        } else if (snap.bondLevel > p.bondLevel) {
          emit(out, 'bondUp', 'polite', now, { level: snap.bondLevel });
        } else if (snap.resting !== p.resting) {
          emit(out, snap.resting ? 'restingStart' : 'restingEnd', 'polite', now);
        } else if (snap.spatialKind && snap.spatialKind !== p.spatialKind) {
          emit(out, 'spatialStart', 'polite', now,
            { kind: spatialKindLabel(snap.spatialKind, locale) });
        } else if (snap.moodTier !== p.moodTier && snap.moodTier !== 'ok') {
          emit(out, snap.moodTier === 'low' ? 'moodLow' : 'moodHigh', 'polite', now);
        } else if (snap.energyTier !== p.energyTier && snap.energyTier !== 'ok') {
          emit(out, snap.energyTier === 'low' ? 'energyLow' : 'energyHigh', 'polite', now);
        }
        return out;
      }
    };
  }

  // Canvas aria-label summary (not live; read on demand by SR users
  // who focus/land on the pet). Bilingual, honest about what it is.
  function canvasLabel(locale, name, snap) {
    var s = normalizeSnapshot(snap || {});
    var petName = typeof name === 'string' && name ? name.slice(0, 24) : '';
    if (locale === 'de') {
      var moodDe = { low: 'niedergeschlagen', ok: 'ruhig', high: 'bester Stimmung' }[s.moodTier];
      var energyDe = { low: 'wenig Energie', ok: 'stabile Energie', high: 'voller Energie' }[s.energyTier];
      return 'Pixel-Desktophaustier' + (petName ? ' ' + petName : '') +
        ', ' + moodDe + ', ' + energyDe +
        (s.resting ? ', ruht sich aus' : '') +
        (s.quiet ? ', Ruhemodus an' : '') +
        '. Rechtsklick für das Aktionsmenü.';
    }
    if (locale === 'en') {
      var moodEn = { low: 'feeling low', ok: 'calm', high: 'in a great mood' }[s.moodTier];
      var energyEn = { low: 'low energy', ok: 'steady energy', high: 'full of energy' }[s.energyTier];
      return 'Pixel desktop pet' + (petName ? ' ' + petName : '') +
        ', ' + moodEn + ', ' + energyEn +
        (s.resting ? ', resting' : '') +
        (s.quiet ? ', quiet mode on' : '') +
        '. Right-click for the action menu.';
    }
    var moodZh = { low: '心情低落', ok: '心情平稳', high: '心情很好' }[s.moodTier];
    var energyZh = { low: '精力不足', ok: '精力平稳', high: '精力充沛' }[s.energyTier];
    return '像素桌宠' + (petName ? '「' + petName + '」' : '') +
      '，' + moodZh + '，' + energyZh +
      (s.resting ? '，正在休息' : '') +
      (s.quiet ? '，安静勿扰开启中' : '') +
      '。右键打开操作菜单。';
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    POLITE_MIN_GAP_MS: POLITE_MIN_GAP_MS,
    ASSERTIVE_MIN_GAP_MS: ASSERTIVE_MIN_GAP_MS,
    MESSAGES: MESSAGES,
    tier: tier,
    message: message,
    spatialKindLabel: spatialKindLabel,
    normalizeSnapshot: normalizeSnapshot,
    createAnnouncer: createAnnouncer,
    canvasLabel: canvasLabel
  };
});
