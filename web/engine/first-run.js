/**
 * first-run.js — R15 first experience + information architecture (UMD).
 *
 * Pure logic, zero DOM, zero network:
 *  - 入镇仪式 (town-arrival ceremony) state machine: welcome -> name ->
 *    partner -> three starter tasks -> done. Since R57 it is never
 *    auto-shown; it stays replayable from the help center.
 *  - R61 first-60-seconds sequencing (planFirst60): pet first, first
 *    input reaction, one-sentence hook disclosure, then the optional
 *    naming/partner invite. Zero required fields throughout.
 *  - 10-tab information architecture: three groups, search aliases,
 *    pinning (max 3) and frecency ordering for the toolbox tab bar.
 *  - Help-center catalog (grouped, searchable, deep-links to tabs) and
 *    the shared empty-state copy registry, so every empty list in town
 *    speaks with one voice and always offers a next step.
 *
 * The DOM host is web/tools/guide-ui.js; tab-bar rendering lives in
 * web/tools/registry.js. Both read their facts from here so tests can
 * lock the catalogs without a browser.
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
  function cleanText(v, max) {
    if (typeof v !== 'string') return '';
    return v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max || 64);
  }

  // ---------------------------------------------------------------- tabs
  // Three groups, ten tabs, each exactly once. Order inside a group is
  // the default visual order; pins/frecency only reorder within the bar,
  // never invent or drop a tab.
  var TAB_GROUPS = Object.freeze([
    Object.freeze({ id: 'daily', label: '日常', tabs: Object.freeze(['pomodoro', 'water', 'todo']) }),
    Object.freeze({ id: 'play', label: '陪伴', tabs: Object.freeze(['wardrobe', 'town', 'duo-station', 'mischief']) }),
    Object.freeze({ id: 'more', label: '进阶', tabs: Object.freeze(['importer', 'status-hook', 'post-office']) })
  ]);

  var TAB_META = Object.freeze({
    pomodoro: Object.freeze({ label: '专注', group: 'daily', blurb: '巡逻番茄钟，专注攒星星', keywords: '番茄 巡逻 计时 专注 pomodoro focus timer' }),
    water: Object.freeze({ label: '喝水', group: 'daily', blurb: '喝水提醒，酒馆续杯', keywords: '喝水 提醒 酒馆 water drink' }),
    todo: Object.freeze({ label: '待办', group: 'daily', blurb: '通缉板待办，清板有奖', keywords: '待办 任务 清单 通缉板 todo task list' }),
    wardrobe: Object.freeze({ label: '换装', group: 'play', blurb: '换角色、饰品与桌面偏好', keywords: '换装 角色 饰品 衣柜 皮肤 设置 偏好 备份 恢复 存档 快捷键 wardrobe skin backup shortcut' }),
    town: Object.freeze({ label: '小镇', group: 'play', blurb: '星星商店、背包、来信、徽章', keywords: '小镇 商店 星星 背包 来信 徽章 图鉴 成就 收集 食物 买 town shop atlas' }),
    'duo-station': Object.freeze({ label: '搭档', group: 'play', blurb: '召唤第二只，双人戏点播', keywords: '搭档 双宠 第二只 驿站 召唤 duo partner' }),
    mischief: Object.freeze({ label: '通缉', group: 'play', blurb: '低强度恶作剧，默认关', keywords: '通缉 恶作剧 捣乱 叼橘子 mischief prank' }),
    importer: Object.freeze({ label: '导入', group: 'more', blurb: '自己的图片/精灵图上桌', keywords: '导入 图片 精灵图 自定义 上传 import png' }),
    'status-hook': Object.freeze({ label: '电报站', group: 'more', blurb: '本地状态入口，Agent 报信', keywords: '电报 状态 agent 脚本 通知 构建 status hook' }),
    'post-office': Object.freeze({ label: '邮局', group: 'more', blurb: '明信片、GIF、宠物包分享', keywords: '邮局 明信片 周报 gif 宠物包 分享 台词包 post share weekly' })
  });
  var TAB_IDS = Object.freeze(TAB_GROUPS.reduce(function (acc, g) {
    return acc.concat(g.tabs);
  }, []));

  function normalizeQuery(q) {
    return cleanText(typeof q === 'string' ? q : '', 40).toLowerCase();
  }

  // Ranked tab search: label hit > keyword hit > blurb hit; ties keep
  // group order. Empty query returns every tab in group order.
  function searchTabs(query) {
    var q = normalizeQuery(query);
    if (!q) return TAB_IDS.slice();
    var scored = [];
    TAB_IDS.forEach(function (id, idx) {
      var meta = TAB_META[id];
      var label = meta.label.toLowerCase();
      var score = -1;
      if (label.indexOf(q) >= 0) score = 3;
      else if (meta.keywords.toLowerCase().indexOf(q) >= 0) score = 2;
      else if (meta.blurb.toLowerCase().indexOf(q) >= 0) score = 1;
      if (score >= 0) scored.push({ id: id, score: score, idx: idx });
    });
    scored.sort(function (a, b) { return b.score - a.score || a.idx - b.idx; });
    return scored.map(function (s) { return s.id; });
  }

  var MAX_PINS = 3;
  function sanitizePins(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    raw.forEach(function (id) {
      if (typeof id === 'string' && hasOwn(TAB_META, id) &&
          out.indexOf(id) < 0 && out.length < MAX_PINS) out.push(id);
    });
    return out;
  }
  function togglePin(rawPins, id) {
    var pins = sanitizePins(rawPins);
    if (!hasOwn(TAB_META, id)) return { pins: pins, ok: false, reason: 'unknown' };
    var at = pins.indexOf(id);
    if (at >= 0) {
      pins.splice(at, 1);
      return { pins: pins, ok: true, pinned: false };
    }
    if (pins.length >= MAX_PINS) return { pins: pins, ok: false, reason: 'full' };
    pins.push(id);
    return { pins: pins, ok: true, pinned: true };
  }

  // Usage: { tabId: { count, lastAt } }. Counts cap so one heavy week
  // cannot pin a tab to the front forever; recency half-life is 7 days.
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
  var HALF_LIFE_MS = 7 * 24 * 3600 * 1000;
  function frecencyScore(rec, nowMs) {
    if (!rec) return 0;
    var age = Math.max(0, (nowMs || Date.now()) - (rec.lastAt || 0));
    return rec.count * Math.pow(0.5, age / HALF_LIFE_MS);
  }
  // Bar order: pinned first (pin order), then the rest by group order.
  // Frecency only breaks ties inside the search-empty suggestion list,
  // so the bar itself never reshuffles under the user's cursor.
  function barOrder(rawPins) {
    var pins = sanitizePins(rawPins);
    return pins.concat(TAB_IDS.filter(function (id) { return pins.indexOf(id) < 0; }));
  }
  function frequentTabs(rawUsage, rawPins, nowMs, limit) {
    var usage = sanitizeUsage(rawUsage);
    var pins = sanitizePins(rawPins);
    return TAB_IDS
      .filter(function (id) { return pins.indexOf(id) < 0 && usage[id]; })
      .map(function (id) { return { id: id, score: frecencyScore(usage[id], nowMs) }; })
      .filter(function (s) { return s.score > 0.01; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, Math.max(0, Math.min(limit || 3, 5)))
      .map(function (s) { return s.id; });
  }

  // ------------------------------------------------------------ ceremony
  var CEREMONY_STEPS = Object.freeze(['welcome', 'name', 'partner', 'tasks', 'done']);
  var PARTNERS = Object.freeze([
    Object.freeze({ id: 'cowboy-panda', name: '团子', title: '牛仔小熊猫', blurb: '西部小镇的巡逻员，帽子不离头，星星不离手。', icon: 'cowboy' }),
    Object.freeze({ id: 'pixel-cat', name: '橘子', title: '小橘猫', blurb: '酒馆常客，爱晒太阳，抢食时跑得比风滚草快。', icon: 'cat' })
  ]);
  var NAME_POOL = Object.freeze([
    '团子', '橘子', '小镇长', '牛仔', '沙漠星', '马灯', '风滚草', '赏金猎人',
    '仙人掌', '落日', '驿站长', '小马蹄', '酒馆猫', '巡逻员', '星星罐', '西部月'
  ]);
  var STARTER_TASKS = Object.freeze([
    Object.freeze({ id: 'pat', title: '摸摸头打招呼', hint: '在它头顶来回搓搓，或点它一下', tabId: null }),
    Object.freeze({ id: 'wanted', title: '撕一张通缉令', hint: '去「小镇」撕榜，专注或待办都能攒星星', tabId: 'town' }),
    Object.freeze({ id: 'feed', title: '喂一口吃的', hint: '右键宠物投喂，或在小镇杂货铺买零食', tabId: 'town' })
  ]);

  function validatePetName(raw) {
    if (typeof raw !== 'string') return { ok: false, reason: 'empty', name: '' };
    var name = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().replace(/\s+/g, ' ');
    var chars = Array.from(name);
    if (chars.length === 0) return { ok: false, reason: 'empty', name: '' };
    if (chars.length > 8) return { ok: false, reason: 'too-long', name: chars.slice(0, 8).join('') };
    return { ok: true, reason: '', name: name };
  }
  function suggestName(seed) {
    var n = Math.floor(Number(seed));
    if (!Number.isFinite(n)) n = 0;
    return NAME_POOL[Math.abs(n) % NAME_POOL.length];
  }

  function sanitizeCeremony(raw) {
    var out = {
      v: 1, step: 'welcome', name: '', partnerId: '',
      tasksDone: [], skipped: false, completedAt: 0, startedAt: 0
    };
    if (!isPlainObject(raw)) return out;
    if (CEREMONY_STEPS.indexOf(raw.step) >= 0) out.step = raw.step;
    var nameCheck = validatePetName(typeof raw.name === 'string' ? raw.name : '');
    out.name = nameCheck.ok ? nameCheck.name : '';
    if (PARTNERS.some(function (p) { return p.id === raw.partnerId; })) {
      out.partnerId = raw.partnerId;
    }
    if (Array.isArray(raw.tasksDone)) {
      STARTER_TASKS.forEach(function (t) {
        if (raw.tasksDone.indexOf(t.id) >= 0) out.tasksDone.push(t.id);
      });
    }
    out.skipped = raw.skipped === true;
    var completedAt = Number(raw.completedAt);
    out.completedAt = Number.isFinite(completedAt) && completedAt > 0 ? completedAt : 0;
    var startedAt = Number(raw.startedAt);
    out.startedAt = Number.isFinite(startedAt) && startedAt > 0 ? startedAt : 0;
    if (out.completedAt > 0) out.step = 'done';
    return out;
  }

  // Auto-show only for genuinely new arrivals. Anyone who finished (or
  // partly did) the old bubble onboarding, or has opened the app on a
  // previous day, is a resident — the ceremony waits in the help center
  // instead of ambushing them after an update.
  function shouldShowCeremony(input) {
    var o = isPlainObject(input) ? input : {};
    var state = sanitizeCeremony(o.ceremony);
    if (state.completedAt > 0 || state.skipped) return false;
    if (state.startedAt > 0) return true; // resume an interrupted arrival
    if (o.hasSeenOnboarding) return false;
    if (Array.isArray(o.onboardingDoneSteps) && o.onboardingDoneSteps.length > 0) return false;
    var openDays = Math.floor(Number(o.openDays));
    if (Number.isFinite(openDays) && openDays > 1) return false;
    return true;
  }

  function taskProgress(rawState) {
    var state = sanitizeCeremony(rawState);
    return {
      done: state.tasksDone.length,
      total: STARTER_TASKS.length,
      allDone: state.tasksDone.length >= STARTER_TASKS.length
    };
  }
  function completeStarterTask(rawState, taskId) {
    var state = sanitizeCeremony(rawState);
    if (!STARTER_TASKS.some(function (t) { return t.id === taskId; })) return state;
    if (state.tasksDone.indexOf(taskId) < 0) state.tasksDone.push(taskId);
    return state;
  }

  // ------------------------------------------------- first 60 seconds
  // R61: order inverted (roadmap G3). The pet appears first and reacts
  // to the first input; only then does the hook disclosure arrive as
  // one dismissible bubble, and naming/partner is a deferred optional
  // invite. Zero required fields at every step: nothing blocks, every
  // bubble can be ignored forever. The ceremony card (5 steps) stays
  // replay-only from help (?) since R57 and is never auto-popped.
  var FIRST60_TIMING = Object.freeze({
    disclosureAfterReactionMs: 1200, // let the first reaction play first
    disclosureFallbackMs: 90000, // no input at all: still disclose, once
    inviteAfterDisclosureMs: 25000, // no bubble barrage in minute one
    autostartInviteDelayMs: 8000 // day-2 return, after the greeting
  });
  var FIRST60_COPY = Object.freeze({
    // zh hookDisclosure must stay verbatim with the pet-engine bubble
    // (and the privacy page quote, R58; volume-key clause added by the
    // parallel input-vocabulary round, docs sync is theirs).
    hookDisclosure: Object.freeze({
      zh: '我会数你打字的节奏跟着拍爪——永不读你按了哪个键（音量键除外，只为竖耳回应，不拦系统音量），本地处理。设置里可关。',
      en: 'I tap along to your typing rhythm — I never read which key you pressed (volume keys excepted, only to perk up, never blocking system volume), all local. Turn it off in Settings.'
    }),
    hookFailure: Object.freeze({
      zh: '全局输入反应没能启动（可能被安全软件拦下了）——不碍事，我照常陪你，点我、右键都好使，状态在设置里能看。',
      en: 'Global input reactions could not start (security software may have blocked them) — no matter, I am still here; clicking and right-clicking me works as usual, status is in Settings.'
    }),
    invite: Object.freeze({
      zh: '想给我起个名字、选位搭档？工具箱右上角「?」里随时能办；不办也一样，我照常陪你。',
      en: 'Want to name me and pick a partner? Any time via the ? in the toolbox corner; skip it and I will keep you company just the same.'
    }),
    autostartInvite: Object.freeze({
      zh: '想让我开机就在桌面等你？设置里「开机自启」或托盘右键都能开；安静在右键我身上，退出在右键和托盘里。',
      en: 'Want me waiting on your desktop at startup? Turn on Start at login in Settings or the tray menu; Quiet is on my right-click menu, Quit is there and in the tray.'
    }),
    trayHint: Object.freeze({
      zh: '安静：右键我；退出：右键我或托盘右键「退出桌宠」；找不到我时，托盘右键能重置位置。',
      en: 'Quiet: right-click me. Quit: right-click me or the tray icon. Lost me? The tray menu can reset my position.'
    })
  });
  function first60Copy(key, locale) {
    var entry = FIRST60_COPY[key];
    if (!entry) return '';
    return locale === 'en' ? entry.en : entry.zh;
  }

  // Pure sequencing decision. Host (pet-engine) owns timers/bubbles and
  // persists the *Shown flags only after a bubble actually shows.
  // input: { petVisible, reactedToInput, fallbackDue, hookEnabled,
  //   hookAvailable (true/false/null=unknown), hookDisclosed,
  //   hookFailureDisclosed, ceremonySettled, inviteShown, quietOrHidden }
  function planFirst60(input) {
    var o = isPlainObject(input) ? input : {};
    function plan(action) {
      return {
        action: action,
        requiredFields: 0,
        blocking: false,
        defer: Boolean(o.quietOrHidden) && action.indexOf('disclose') === 0 ||
          Boolean(o.quietOrHidden) && action === 'invite-name-partner'
      };
    }
    if (!o.petVisible) return plan('show-pet');
    var hookOn = o.hookEnabled !== false;
    if (hookOn && o.hookAvailable === false && !o.hookFailureDisclosed) {
      // Dead hook must not wait for a reaction that can never come:
      // disclose the degradation right after the pet appears.
      return plan('disclose-hook-failure');
    }
    var hookSettled = !hookOn || o.hookDisclosed || o.hookFailureDisclosed;
    if (!hookSettled) {
      if (o.reactedToInput || o.fallbackDue) return plan('disclose-hook');
      return plan('wait-first-input');
    }
    if (!o.inviteShown && !o.ceremonySettled) return plan('invite-name-partner');
    return plan('done');
  }

  // Autostart is never asked on first launch and never defaults on.
  // One bubble on a later open day, only when the shell positively
  // reports it off; unknown state stays silent (settings/tray cover it).
  function planAutostartInvite(input) {
    var o = isPlainObject(input) ? input : {};
    var openDays = Math.floor(Number(o.openDays));
    return Boolean(o.isElectron) && o.autoLaunchOn === false &&
      !o.inviteShown && Number.isFinite(openDays) && openDays >= 2;
  }

  // ---------------------------------------------------------- help center
  // Every entry: title + one-or-two-line body + optional tab deep link.
  // Search matches title/body/keywords. Keep bodies factual — they are
  // the manual, not marketing.
  var HELP_SECTIONS = Object.freeze([
    Object.freeze({ id: 'start', title: '入镇三分钟', items: Object.freeze([
      Object.freeze({ title: '核心玩法一句话', body: '它住在你的桌面上陪你：摸头、投喂、专注攒星星，去小镇买食物饰品，亲密度越高解锁越多双人戏。没有惩罚，断签不扣分。', keywords: '核心 玩法 新手 入门 三分钟' }),
      Object.freeze({ title: '重看入镇仪式', body: '起名、选搭档、三件小事清单，在帮助中心底部随时重走一遍，不影响已有存档。', keywords: '入镇 仪式 起名 改名 搭档 新手引导' }),
      Object.freeze({ title: '三件小事', body: '摸摸头打招呼、撕一张通缉令、喂一口吃的——做完这三件，小镇的日常就都摸清了。', tabId: 'town', keywords: '三件小事 清单 任务 新手' })
    ]) }),
    Object.freeze({ id: 'play', title: '和它玩', items: Object.freeze([
      Object.freeze({ title: '单击 / 摸头 / 抛起', body: '单击打招呼；头顶来回搓是摸头，冒小爱心；左键拖拽松手抛起，看它 Q 弹落地。', keywords: '摸头 点击 拖拽 抛 互动' }),
      Object.freeze({ title: '右键菜单', body: '投喂零食、专属动作、安静勿扰、摇铃叫搭档、召唤风滚草，都在右键宠物里。', keywords: '右键 菜单 投喂 安静 勿扰' }),
      Object.freeze({ title: '空间玩法', body: '它会自己爬墙、挂顶、坐边晃腿，路过留爪印；右键还能召唤风滚草追逐。', keywords: '爬墙 挂顶 坐边 爪印 风滚草 空间' }),
      Object.freeze({ title: '双宠搭档', body: '右键「摇铃叫搭档」或「搭档」召唤第二只常驻（免费）：追逐、贴贴、抢食、偷帽子，亲密度解锁更多双人戏。', tabId: 'duo-station', keywords: '双宠 搭档 橘子 第二只 双人戏' }),
      Object.freeze({ title: '通缉模式（恶作剧）', body: '默认关，三档可选：叼橘子、叼通缉令、马蹄印、藏帽子。绝不抢真光标/动你的窗口，安静与专注时全停，点它一下赶走，右键一键全关。', tabId: 'mischief', keywords: '通缉 恶作剧 捣乱 关闭 赶走' }),
      Object.freeze({ title: '季节与夜间', body: '春花瓣/夏萤火/秋落叶/冬雪、节日小道具、夜间马灯随本地日期自动换；衣柜「桌面体验偏好」可关、可手动指定（本地推导，不联网）。', tabId: 'wardrobe', keywords: '季节 天气 节日 夜间 马灯 雪' })
    ]) }),
    Object.freeze({ id: 'town', title: '小镇养成', items: Object.freeze([
      Object.freeze({ title: '星星怎么攒', body: '巡逻专注盖章、撕通缉令做待办、酒馆喝水都能攒星星；去「小镇」买食物、饰品、桌面摆件，读来信、集徽章。', tabId: 'town', keywords: '星星 攒 买 商店 货币' }),
      Object.freeze({ title: '专注巡逻', body: '「专注」开一轮巡逻番茄钟，结束盖章领星星；专注时宠物安静陪跑不打扰。', tabId: 'pomodoro', keywords: '专注 番茄 巡逻 盖章' }),
      Object.freeze({ title: '待办通缉板', body: '「待办」把事情钉上通缉板，做完撕榜结算；清板还有额外奖励，逾期不涨价。', tabId: 'todo', keywords: '待办 通缉板 撕榜 清板' }),
      Object.freeze({ title: '酒馆喝水', body: '「酒馆喝水」按节奏提醒续杯，喝满一轮也有星星。', tabId: 'water', keywords: '喝水 提醒 酒馆' }),
      Object.freeze({ title: '亲密度', body: '陪伴、喂食、双人戏都会涨亲密度，只涨不跌；等级解锁摆件位与双人戏。', tabId: 'town', keywords: '亲密度 bond 等级 解锁' }),
      Object.freeze({ title: '小镇周报与成就图鉴', body: '「小镇」底部成就图鉴一页看全徽章/双人戏/通缉剧目/来信/明信片收集进度（未遇见不剧透）；「邮局」可把本周专注、撕榜与陪伴绘成绘本风小镇周报分享图，免费、本地合成零上传。', tabId: 'town', keywords: '周报 图鉴 成就 收集 分享图 weekly atlas' })
    ]) }),
    Object.freeze({ id: 'tools', title: '工具箱', items: Object.freeze([
      Object.freeze({ title: '找页签：搜索与置顶', body: '工具箱顶部可以搜页签（试试「星星」「喝水」）；右键页签或点图钉可置顶常用页签，最多 3 个，置顶的排在最前面。', keywords: '搜索 页签 置顶 常用 找不到' }),
      Object.freeze({ title: '换装与偏好', body: '「换装」换角色、戴饰品，也能调季节环境、安静模式等桌面偏好。', tabId: 'wardrobe', keywords: '换装 饰品 设置 偏好 安静' }),
      Object.freeze({ title: '导入自己的图', body: '「导入」点击、拖入或 Ctrl+V 粘贴图片/精灵图上桌，自动去底与锚点标定；单张图有伪骨骼网格变形，头、眼、耳、尾、四肢各自会动，步态随速度分级。', tabId: 'importer', keywords: '导入 图片 精灵图 粘贴 自定义' }),
      Object.freeze({ title: '搜设置', body: '「换装」顶部有设置搜索框，搜「安静」「音效」「备份」就能直达对应开关并闪烁定位，不用翻页签。', tabId: 'wardrobe', keywords: '搜设置 设置搜索 找不到开关 定位' }),
      Object.freeze({ title: '存档备份与恢复', body: '「换装」底部一键导出全存档（伙伴/小镇/工具/自定义角色/宠物包/偏好），文件带校验；恢复前先预览、二段确认，恢复后自动重启。Pro 激活与试用不随备份迁移，备份文件里不放任何凭证。', tabId: 'wardrobe', keywords: '备份 恢复 存档 导出 导入 迁移 换机 重装 backup' }),
      Object.freeze({ title: '自定义快捷键', body: '「换装」底部可改绑 8 个快捷键（Alt+T 开关工具箱、Alt+Q 安静、Alt+M 音效默认开启且全局生效；Alt+D 召唤搭档、Alt+R 召回、Alt+H 帮助、Alt+F 搜设置、Alt+S 敬礼默认关，逐个打开）。每行显示注册状态，被其他软件占用会明示冲突；隐藏桌宠或退出时自动注销。网页版仅本页聚焦时可用。', tabId: 'wardrobe', keywords: '快捷键 热键 改绑 alt 键盘 shortcut' }),
      Object.freeze({ title: '像素音效（默认关）', body: '18 声程序化像素音效默认关，不会突然出声；工具箱右上角喇叭或「换装」里开启，可调音量。开启音量键反应后，系统音量键同步调音效音量、静音键开关音效；番茄闹钟也受此开关控制。', tabId: 'wardrobe', keywords: '音效 声音 静音 音量 sfx 闹钟' }),
      Object.freeze({ title: '绘本描边与表情', body: '「换装」偏好里可切角色画风：绘本描边（默认，暖棕墨线+水彩洗）/贴纸白边/原像素。它的眼形、眉毛、嘴形会随心情、精力和动作连续变化，导入的图片也有伪骨骼变形（头眼耳尾四肢各自会动）。', tabId: 'wardrobe', keywords: '绘本描边 贴纸白边 原像素 画风 表情 伪骨骼 finish' }),
      Object.freeze({ title: '键盘操作', body: '页签可用 ←/→/Home/End 移动；Esc 先关帮助、再关工具箱；搜索框里回车打开第一个匹配页签；全局快捷键可在换装页改绑与逐个开关。', keywords: '键盘 快捷键 esc 方向键 无障碍' }),
      Object.freeze({ title: '英文/德语界面与屏幕阅读器播报', tabId: 'wardrobe', keywords: '语言 英文 english 德语 deutsch german 无障碍 屏幕阅读器 播报 aria language accessibility', body: '工具箱右上角语言按钮或换装偏好循环切换中文 / English / Deutsch。英文为全界面加全内容：台词、双人戏、恶作剧、来信、明信片与商店目录都有英文；德语为核心界面（页签/菜单/日常工具/偏好标签）加全内容台词（190 句核心池、双人戏、恶作剧、季节/节日、喂食反应与 30 封来信），商店目录、12 张明信片收藏、小镇与邮局页签、帮助中心七章长文与快捷玩法指南也已全部德语，明信片/通缉令/小镇周报绘字中英德三语同步、邮局预设下拉切语言实时刷新。屏幕阅读器播报默认关，在换装偏好开启后，心情/精力/亲密度/休息与任务等待/出错会通过 aria-live 播报（中/英/德三语），安静勿扰时只播重要提醒。' })
    ]) }),
    Object.freeze({ id: 'share', title: '分享与进阶', items: Object.freeze([
      Object.freeze({ title: '团子邮局', body: '寄明信片（三种尺寸+通缉令版式，免费）、小镇周报分享图（免费）、寄动图 GIF（本地合成）、写台词包、导入朋友的宠物包/分享码；导出宠物包为 Pro。', tabId: 'post-office', keywords: '邮局 明信片 gif 分享 宠物包 台词包' }),
      Object.freeze({ title: '电报站', body: '本地状态入口（默认关）：让你的脚本/AI 助手推「构建完成/等你审批」，宠物戴帽举牌报信，不抢焦点，只绑 127.0.0.1。', tabId: 'status-hook', keywords: '电报 agent 状态 构建 审批 通知' }),
      Object.freeze({ title: '系统托盘与多显示器', body: '托盘右键可切换置顶、缩放、开机自启、检查热更新与打开日志文件夹（诊断日志在本机脱敏限量保存，反馈时可附上；宠物卡住时先看托盘重载）；「显示器」子菜单可选宠物住哪块屏，也可开「跟随光标所在屏」（默认关，光标在另一块屏停留约1秒它才跟过去，安静勿扰时不跳，手动选屏会关掉跟随；此项需新版外壳）。切屏时主宠与搭档按相对位置一起过去，工具箱面板也保持相对位置；250%/300% 系统缩放下不再发糊。', keywords: '托盘 置顶 缩放 开机自启 更新 日志 卡住 崩溃 恢复 显示器 多屏 双屏 跟随光标 dpi 缩放发糊' })
    ]) }),
    Object.freeze({ id: 'pro', title: 'Pro 与试用', items: Object.freeze([
      Object.freeze({ title: '免费版和 Pro 有什么区别', body: '陪伴层永不收费：双宠、小镇、工具、四季、明信片与 GIF 都在免费版。Pro 只解锁不限量自定义导入与导出宠物包/分享码。价格预计 ¥18–30 一次性买断，最终定价待拍板、开售前公示。', tabId: 'wardrobe', keywords: 'pro 免费 价格 买断 区别 收费' }),
      Object.freeze({ title: '免费试用 Pro 7 天', body: '在「换装」底部 Pro 价值页点试用即可，不用注册、不用绑卡、不联网。试用结束不锁陪伴，已导入的角色和已导出的宠物包都还是你的，只是新的不限量导入与导出暂停。', tabId: 'wardrobe', keywords: '试用 trial 7天 免费体验 pro' }),
      Object.freeze({ title: '激活与解绑', body: '激活码粘贴带空格也没关系，在 Pro 价值页输入回车即可；激活只联网校验激活码与设备标识，离线有 14 天宽限。解绑需点两次确认，解绑后陪伴与已导入角色不受影响。', tabId: 'wardrobe', keywords: '激活 激活码 解绑 设备 授权 license' }),
      Object.freeze({ title: '新版看点与反馈', body: '帮助中心底部有「新版看点」（更新日志）和「反馈」：反馈文本在本机生成、由你复制发送，应用不会自动上传，里面不含激活码。', keywords: '更新日志 新版 whats new 反馈 feedback 意见 bug' })
    ]) }),
    Object.freeze({ id: 'privacy', title: '隐私与排障', items: Object.freeze([
      Object.freeze({ title: '数据在哪', body: '存档、台词包、明信片都在本机合成与保存；电报站默认关、只听 127.0.0.1；联网只有热更新检查与 Pro 激活两处。', keywords: '隐私 数据 联网 本地 安全' }),
      Object.freeze({ title: '它太吵 / 太闹', body: '右键开安静勿扰，或在通缉页签关掉恶作剧；专注时它自动安静。工具箱右上角喇叭可静音。', tabId: 'mischief', keywords: '吵 闹 安静 静音 关闭 打扰' }),
      Object.freeze({ title: '找不到宠物了', body: '托盘右键可重置位置；它也可能在墙边挂着或桌边坐着，稍等它自己回来。', keywords: '找不到 消失 位置 重置 托盘' })
    ]) })
  ]);

  function searchHelp(query) {
    var q = normalizeQuery(query);
    if (!q) return HELP_SECTIONS;
    var out = [];
    HELP_SECTIONS.forEach(function (section) {
      var items = section.items.filter(function (item) {
        return (item.title + ' ' + item.body + ' ' + (item.keywords || ''))
          .toLowerCase().indexOf(q) >= 0;
      });
      if (items.length) out.push({ id: section.id, title: section.title, items: items });
    });
    return out;
  }

  // --------------------------------------------------------- empty states
  // One voice for every empty list: what is empty, why it is fine, and
  // the next step (actionLabel + tabId deep link where one exists).
  var EMPTY_STATES = Object.freeze({
    todo: Object.freeze({ icon: 'pin', title: '通缉板空空如也', hint: '没有待办，轻松惬意。在上方钉一张新的，它陪你一起撕。', actionLabel: null, tabId: null }),
    townMail: Object.freeze({ icon: 'mailbox', title: '邮筒里空荡荡的', hint: '晚风会替你捎来下一封小镇来信，多陪它几天就来啦。', actionLabel: null, tabId: null }),
    townFood: Object.freeze({ icon: 'orange', title: '食物货架还在整理', hint: '杂货铺刚开张，稍后再来逛；先右键投喂它一口零食吧。', actionLabel: null, tabId: null }),
    townAcc: Object.freeze({ icon: 'hat', title: '工坊橱窗布置中', hint: '饰品还没上架，去换装页签看看现有的装扮。', actionLabel: '去换装看看', tabId: 'wardrobe' }),
    townBadge: Object.freeze({ icon: 'medal', title: '纪念墙等第一枚徽章', hint: '撕榜、专注、喝水都能集徽章，从三件小事开始。', actionLabel: '去撕通缉令', tabId: 'todo' }),
    duoCandidates: Object.freeze({ icon: 'bell', title: '暂无可选副宠', hint: '去换装页签看看可用角色，或导入一张自己的图当搭档。', actionLabel: '去换装看看', tabId: 'wardrobe' }),
    duoSkits: Object.freeze({ icon: 'theater', title: '戏台正在布置', hint: '先召唤搭档同屏，双人戏目录马上就来。', actionLabel: null, tabId: null }),
    statusAgents: Object.freeze({ icon: 'radio', title: '暂无外部 Agent 在报到', hint: '开启本地入口后，你的脚本/AI 助手就能让它举牌报信。', actionLabel: null, tabId: null }),
    statusLog: Object.freeze({ icon: 'book', title: '电报簿干干净净', hint: '还没有收到过电报，第一封到达时会出现在这里。', actionLabel: null, tabId: null }),
    postPacks: Object.freeze({ icon: 'package', title: '还没有安装宠物包', hint: '给当前伙伴写几句台词，或导入朋友分享的包/分享码。', actionLabel: null, tabId: null }),
    mischiefNoEngine: Object.freeze({ icon: 'cactus', title: '恶作剧引擎还没到镇', hint: '当前资源版本还没有恶作剧引擎，更新到最新版后这里就能开关啦。', actionLabel: null, tabId: null }),
    tabSearch: Object.freeze({ icon: 'search', title: '没找到这个页签', hint: '换个词试试，比如「星星」「喝水」「分享」；清空搜索看全部 10 个页签。', actionLabel: null, tabId: null }),
    helpSearch: Object.freeze({ icon: 'book', title: '指南里没写到这个', hint: '换个关键词试试，或清空搜索浏览全部章节。', actionLabel: null, tabId: null })
  });

  return {
    TAB_GROUPS: TAB_GROUPS,
    TAB_META: TAB_META,
    TAB_IDS: TAB_IDS,
    MAX_PINS: MAX_PINS,
    searchTabs: searchTabs,
    sanitizePins: sanitizePins,
    togglePin: togglePin,
    sanitizeUsage: sanitizeUsage,
    recordTabUse: recordTabUse,
    frecencyScore: frecencyScore,
    barOrder: barOrder,
    frequentTabs: frequentTabs,
    CEREMONY_STEPS: CEREMONY_STEPS,
    PARTNERS: PARTNERS,
    NAME_POOL: NAME_POOL,
    STARTER_TASKS: STARTER_TASKS,
    validatePetName: validatePetName,
    suggestName: suggestName,
    sanitizeCeremony: sanitizeCeremony,
    shouldShowCeremony: shouldShowCeremony,
    taskProgress: taskProgress,
    completeStarterTask: completeStarterTask,
    FIRST60_TIMING: FIRST60_TIMING,
    FIRST60_COPY: FIRST60_COPY,
    first60Copy: first60Copy,
    planFirst60: planFirst60,
    planAutostartInvite: planAutostartInvite,
    HELP_SECTIONS: HELP_SECTIONS,
    searchHelp: searchHelp,
    EMPTY_STATES: EMPTY_STATES
  };
});
