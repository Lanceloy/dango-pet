/**
 * first-run.js — R65 minimal first experience (UMD, pure logic).
 * The town/ceremony/duo/mischief/post-office/telegraph layer was cut
 * with its code; what remains is what live code actually reads:
 *  - TAB_META for the four surviving tools (registry tab titles),
 *  - toolbox usage bookkeeping (registry),
 *  - R61 first-60-seconds hook disclosure timing/copy + autostart
 *    invite planning (pet-engine). Zero required fields, ever.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.firstRun = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  var TAB_META = Object.freeze({
    pomodoro: Object.freeze({ label: '专注', blurb: '专注计时' }),
    water: Object.freeze({ label: '喝水', blurb: '喝水提醒' }),
    todo: Object.freeze({ label: '待办', blurb: '待办清单' }),
    wardrobe: Object.freeze({ label: '设置', blurb: '换角色、大小与偏好' })
  });
  var TAB_IDS = Object.freeze(Object.keys(TAB_META));

  // Usage: { tabId: { count, lastAt } }; unknown/deleted tab ids in old
  // saves are dropped, counts cap so one heavy week cannot dominate.
  function sanitizeUsage(raw) {
    var out = {};
    if (!isPlainObject(raw)) return out;
    TAB_IDS.forEach(function (id) {
      var rec = raw[id];
      if (!isPlainObject(rec)) return;
      var count = Math.floor(Number(rec.count));
      var lastAt = Number(rec.lastAt);
      if (!Number.isFinite(count) || count <= 0) return;
      out[id] = {
        count: Math.min(count, 999),
        lastAt: Number.isFinite(lastAt) && lastAt > 0 ? lastAt : 0
      };
    });
    return out;
  }
  function recordTabUse(rawUsage, id, nowMs) {
    var usage = sanitizeUsage(rawUsage);
    if (!hasOwn(TAB_META, id)) return usage;
    var rec = usage[id] || { count: 0, lastAt: 0 };
    rec.count = Math.min(rec.count + 1, 999);
    rec.lastAt = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
    usage[id] = rec;
    return usage;
  }

  var FIRST60_TIMING = Object.freeze({
    disclosureAfterReactionMs: 1200,
    disclosureFallbackMs: 90000,
    autostartInviteDelayMs: 8000
  });
  var FIRST60_COPY = Object.freeze({
    // R83 disclosure vs code reconciliation (Morty draft + audit):
    // three senses named — cursor, typing/click/wheel rhythm, volume
    // keys — in two variants. The after-reaction variant anchors to
    // the movement the user just saw (disclosure fires ~1.2s after
    // the first reaction); the fallback variant (90s, no input yet,
    // also the Settings replay text) makes no such claim. Quiet-mode
    // wording claims only what the shell now enforces: the native
    // hook stops (cursor polling continues for click-through).
    hookDisclosure: Object.freeze({
      zh: '我会看你的光标、数你打字点击滚轮的节奏、留意音量键的动静，只为陪你反应——永不读你按了哪个键（音量键只观察不拦截，系统音量照常），不记录、不上传，本地处理。设置里可关；安静或藏起来时，打字和音量感知会停。',
      en: 'I watch your cursor, count the rhythm of your typing, clicking and scrolling, and notice volume keys — only to react along with you. I never read which key you pressed (volume keys are observed, never blocked), record nothing, upload nothing, all local. Turn it off in Settings; in quiet mode or hidden, typing and volume sensing stops.'
    }),
    hookDisclosureReacted: Object.freeze({
      zh: '你刚才看到它动，就是这个原因——我会看你的光标、数你打字点击滚轮的节奏、留意音量键的动静，只为陪你反应。永不读你按了哪个键（音量键只观察不拦截，系统音量照常），不记录、不上传，本地处理。设置里可关；安静或藏起来时，打字和音量感知会停。',
      en: 'That movement you just saw is why — I watch your cursor, count the rhythm of your typing, clicking and scrolling, and notice volume keys, only to react along with you. I never read which key you pressed (volume keys are observed, never blocked), record nothing, upload nothing, all local. Turn it off in Settings; in quiet mode or hidden, typing and volume sensing stops.'
    }),
    hookFailure: Object.freeze({
      zh: '全局输入反应没能启动（可能被安全软件拦下了）——不碍事，我照常陪你，点我、右键都好使，状态在设置里能看。',
      en: 'Global input reactions could not start (security software may have blocked them) — no matter, I am still here; clicking and right-clicking me works as usual, status is in Settings.'
    }),
    autostartInvite: Object.freeze({
      zh: '想让我开机就在桌面等你？设置里「开机自启」或托盘右键都能开；安静在右键我身上，退出在右键和托盘里。',
      en: 'Want me waiting on your desktop at startup? Turn on Start at login in Settings or the tray menu; Quiet is on my right-click menu, Quit is there and in the tray.'
    })
  });
  function first60Copy(key, locale) {
    var entry = FIRST60_COPY[key];
    if (!entry) return '';
    return locale === 'en' ? entry.en : entry.zh;
  }

  // Autostart is never asked on first launch and never defaults on.
  function planAutostartInvite(input) {
    var o = isPlainObject(input) ? input : {};
    var openDays = Math.floor(Number(o.openDays));
    return Boolean(o.isElectron) && o.autoLaunchOn === false &&
      !o.inviteShown && Number.isFinite(openDays) && openDays >= 2;
  }

  return {
    TAB_META: TAB_META,
    TAB_IDS: TAB_IDS,
    sanitizeUsage: sanitizeUsage,
    recordTabUse: recordTabUse,
    FIRST60_TIMING: FIRST60_TIMING,
    FIRST60_COPY: FIRST60_COPY,
    first60Copy: first60Copy,
    planAutostartInvite: planAutostartInvite
  };
});
