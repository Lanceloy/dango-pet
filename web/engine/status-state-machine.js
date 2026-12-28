/**
 * status-state-machine.js — Pure, zero-dependency status notification & agent state machine (UMD).
 *
 * Design notes:
 * - UMD: exports `module.exports` in CommonJS and `root.PetApp.statusStateMachine` in browsers.
 * - Zero DOM / Electron dependencies. Pure state transitions (input state is never mutated).
 * - Persistent state (agents, badges, trayDotColor) always updates on ingest even when
 *   quietMode or focusMode suppresses bubbles.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.statusStateMachine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var CONFIG = Object.freeze({
    QUEUE_MAX: 12,
    DEFERRED_FOCUS_MAX: 8,
    DEFERRED_FOCUS_EXPIRE_MS: 600000, // R55 F3 10min
    MERGE_WINDOW_MS: 8000,
    MAX_RENEWALS: 3,
    COOLDOWN_MS: 350,
    HOVER_MAX_MS: 30000,
    HOVER_LEAVE_MIN_MS: 1500,
    QUEUE_ENTRY_EXPIRE_MS: 20000,
    PREEMPT_P3_MIN_SHOW_MS: 300,
    PREEMPT_OTHER_MIN_SHOW_MS: 1200,
    FOCUS_RELEASE_DELAY_MS: 5000,
    SNOOZE_DELAY_MS: 600000,
    SNOOZE_MAX_COUNT: 3,

    AGENT_MAX: 8,
    AGENT_TTL_MIN_MS: 2000,
    AGENT_TTL_MAX_MS: 1800000,
    AGENT_THINKING_TTL_DEFAULT_MS: 600000,
    AGENT_WAITING_TTL_DEFAULT_MS: 1800000,
    AGENT_DONE_TTL_MS: 15000,
    AGENT_ERROR_TTL_MS: 60000,
    AGENT_WAITING_SOUND_COOLDOWN_MS: 60000,

    BADGE_MAX: 6,
    BADGE_FOCUS_DONE_MS: 10000,
    BADGE_BUILD_FAIL_MS: 15000,
    BADGE_BUILD_OK_MS: 8000,
    BADGE_WATER_REMIND_MS: 300000,

    COMPACT_TITLE_MAX_LEN: 16,

    DURATION_BASE_MS: 2200,
    DURATION_PER_UNIT_MS: 220,
    DURATION_MIN_MS: 3000,
    DURATION_MAX_MS: 9000,
    DURATION_ACTION_BONUS_MS: 1500,
    DURATION_ACTION_MAX_MS: 10500,
    DURATION_EXPLICIT_MIN_MS: 2000,
    DURATION_EXPLICIT_MAX_MS: 15000,
    DURATION_COMPACT_SCALE: 0.55,
    DURATION_COMPACT_MIN_MS: 2500,
    DURATION_COMPACT_MAX_MS: 4000,

    RECENT_EVENTS_MAX: 100,
    RECENT_EVENTS_PAST_MS: 604800000,
    RECENT_EVENTS_FUTURE_MS: 60000
  });

  var AGENT_STATUS_RANK = Object.freeze({
    waiting: 4,
    error: 3,
    thinking: 2,
    done: 1
  });

  var TRAY_COLOR_BY_STATUS = Object.freeze({
    waiting: '#E08A4C',
    error: '#B5543F',
    thinking: '#3E4A6B',
    done: '#7A9B6D'
  });

  var ACTION_MAP = Object.freeze({
    'focus.start': Object.freeze({ action: 'salute', tailMood: 'calm' }),
    'focus.end': Object.freeze({ action: 'cheer', tailMood: 'happy' }),
    'build.success': Object.freeze({ action: 'cheer', tailMood: 'happy' }),
    'build.fail': Object.freeze({ action: 'scratch', tailMood: 'droop' }),
    'download.done': Object.freeze({ action: 'nod', tailMood: 'happy' }),
    'agent.waiting': Object.freeze({ action: 'tapBoard', tailMood: 'alert' }),
    'agent.done': Object.freeze({ action: 'cheer', tailMood: 'happy' }),
    'agent.error': Object.freeze({ action: 'scratch', tailMood: 'droop' }),
    'agent.thinking': Object.freeze({ action: 'nod', tailMood: 'curious' }),
    'water.remind': Object.freeze({ action: 'nudgeCup', tailMood: 'curious' }),
    'todo.due': Object.freeze({ action: 'tapBoard', tailMood: 'alert' }),
    'todo.done': Object.freeze({ action: 'checkOff', tailMood: 'happy' }),
    'clock.hourly': Object.freeze({ action: 'lookSky', tailMood: 'calm' }),
    'system.wake': Object.freeze({ action: 'stretch', tailMood: 'happy' }),
    'net.offline': Object.freeze({ action: 'lookFar', tailMood: 'curious' }),
    'net.online': Object.freeze({ action: 'waveFlag', tailMood: 'happy' }),
    'custom': Object.freeze({ action: 'nod', tailMood: 'calm' })
  });

  var TITLES = Object.freeze({
    'focus.start': { tuanzi: '专注开始，保持巡航', juzi: '进入专注，先收心啦', neutral: '专注开始' },
    'focus.end': { tuanzi: '专注完成，可以休整', juzi: '这一轮搞定，伸个懒腰', neutral: '专注结束' },
    'build.success': { tuanzi: '构建通过', juzi: '一次过，漂亮', neutral: '构建成功' },
    'build.fail': { tuanzi: '构建受阻，请排查', juzi: '构建卡壳了，去看看', neutral: '构建失败' },
    'download.done': { tuanzi: '下载完毕', juzi: '文件到手啦', neutral: '下载完成' },
    'agent.thinking': { tuanzi: '正在推演任务', juzi: '小脑瓜正在转', neutral: '代理处理中' },
    'agent.done': { tuanzi: '任务已办妥', juzi: '这边交差啦', neutral: '代理已完成' },
    'agent.error': { tuanzi: '任务异常，请查看', juzi: '哎呀出错了，快瞅瞅', neutral: '代理执行出错' },
    'water.remind': { tuanzi: '补水时间到', juzi: '吨吨时间到，喝口水', neutral: '记得喝水' },
    'water.logged': { tuanzi: '已记一杯', juzi: '水润加一', neutral: '已记录喝水' },
    'todo.due': { tuanzi: '待办到点了', juzi: '有件小事到点啦', neutral: '待办到期提醒' },
    'todo.done': { tuanzi: '事项已销账', juzi: '又划掉一项', neutral: '待办已完成' },
    'clock.hourly': { tuanzi: '整点报时', juzi: '整点啦，动动脖子', neutral: '整点提醒' },
    'system.wake': { tuanzi: '系统已唤醒，归队', juzi: '睡醒啦，继续开工', neutral: '系统已恢复' },
    'net.offline': { tuanzi: '网络暂时离线', juzi: '网线好像溜号了', neutral: '网络已断开' },
    'net.online': { tuanzi: '网络已恢复', juzi: '信号回来啦', neutral: '网络已连接' },
    'custom': { tuanzi: '收到新消息', juzi: '有新动静哦', neutral: '状态通知' }
  });

  var hasOwn = Object.prototype.hasOwnProperty;

  function clamp(val, min, max) {
    if (val < min) return min;
    if (val > max) return max;
    return val;
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function deepClone(val) {
    if (val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) {
      var arr = new Array(val.length);
      for (var i = 0; i < val.length; i++) {
        arr[i] = deepClone(val[i]);
      }
      return arr;
    }
    // R55 F1: preserve null-prototype maps (agents) through clones.
    var out = Object.getPrototypeOf(val) === null ? Object.create(null) : {};
    var keys = Object.keys(val);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      // R55 F1: '__proto__' assignment would set the prototype and
      // lose the slot; define it as a plain own property instead.
      if (key === '__proto__') {
        Object.defineProperty(out, key, {
          value: deepClone(val[key]), enumerable: true, writable: true, configurable: true
        });
      } else {
        out[key] = deepClone(val[key]);
      }
    }
    return out;
  }

  function normalizeEnv(env) {
    var src = (env && typeof env === 'object') ? env : {};
    var cid = src.characterId === 'tuanzi' || src.characterId === 'juzi' || src.characterId === 'neutral'
      ? src.characterId
      : 'neutral';
    return {
      quietMode: Boolean(src.quietMode),
      focusMode: Boolean(src.focusMode),
      soundEnabled: Boolean(src.soundEnabled),
      characterId: cid
    };
  }

  function createStatusState() {
    return {
      bubblePhase: 'IDLE',
      activeBubble: null,
      queue: [],
      deferredFocusQueue: [],
      deferredReadyAt: null,
      agents: Object.create(null), // R55 F1
      badges: [],
      trayDotColor: null,
      cooldownUntil: 0
    };
  }

  function computeBubbleDurationMs(title, body, opts) {
    var o = (opts && typeof opts === 'object') ? opts : {};
    var d;
    if (isFiniteNum(o.explicitTtl)) {
      d = clamp(o.explicitTtl, CONFIG.DURATION_EXPLICIT_MIN_MS, CONFIG.DURATION_EXPLICIT_MAX_MS);
    } else {
      var combined = (title != null ? String(title) : '') + ' ' + (body != null ? String(body) : '');
      var cjkMatches = combined.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g);
      var chunkMatches = combined.match(/[A-Za-z0-9_.-]+/g);
      var n = (cjkMatches ? cjkMatches.length : 0) + Math.ceil(1.5 * (chunkMatches ? chunkMatches.length : 0));
      d = clamp(CONFIG.DURATION_BASE_MS + CONFIG.DURATION_PER_UNIT_MS * n, CONFIG.DURATION_MIN_MS, CONFIG.DURATION_MAX_MS);
      if (o.hasActions) {
        d = Math.min(d + CONFIG.DURATION_ACTION_BONUS_MS, CONFIG.DURATION_ACTION_MAX_MS);
      }
    }
    if (o.compact) {
      d = clamp(Math.round(d * CONFIG.DURATION_COMPACT_SCALE), CONFIG.DURATION_COMPACT_MIN_MS, CONFIG.DURATION_COMPACT_MAX_MS);
    }
    return Math.round(d);
  }

  function priorityForEvent(ev) {
    if (!ev || typeof ev !== 'object') return 0;
    var t = ev.type;
    if (t === 'agent.waiting' || t === 'agent.error' || t === 'build.fail') return 3;
    if (t === 'focus.end') return 2;
    if (t === 'custom' && (ev.subtype === 'water.remind' || ev.subtype === 'todo.due')) return 2;
    if (t === 'build.success' || t === 'agent.done' || t === 'download.done' || t === 'focus.start') return 1;
    if (t === 'custom' && (ev.level === 'warn' || ev.level === 'error' || ev.level === 'success')) return 1;
    if (t === 'agent.thinking') return 0;
    return 0;
  }

  function styleForEvent(ev) {
    if (!ev || typeof ev !== 'object') return 'paper';
    if (ev.level === 'success') return 'celebrate';
    if (ev.level === 'warn' || ev.level === 'error' || ev.type === 'agent.waiting') return 'wax_seal';
    return 'paper';
  }

  function defaultTitleFor(ev, characterId) {
    if (ev && typeof ev.title === 'string' && ev.title.trim().length > 0) {
      return ev.title.trim();
    }
    var voice = (characterId === 'tuanzi' || characterId === 'juzi' || characterId === 'neutral')
      ? characterId
      : 'neutral';
    var t = (ev && ev.type) ? ev.type : 'custom';
    if (t === 'agent.waiting') {
      var src = (ev && typeof ev.source === 'string') ? ev.source.trim() : '';
      if (voice === 'tuanzi') return src ? (src + ' 等待确认') : '有任务等待确认';
      if (voice === 'juzi') return src ? (src + ' 在等你点头啦') : '有家伙在等你拍板啦';
      return src ? (src + ' 等待输入') : '代理等待输入';
    }
    var key = (t === 'custom' && ev && ev.subtype && hasOwn.call(TITLES, ev.subtype)) ? ev.subtype : t;
    var entry = hasOwn.call(TITLES, key) ? TITLES[key] : TITLES.custom;
    return entry[voice];
  }

  function truncateTitle(str, maxLen) {
    if (str.length <= maxLen) return str;
    return str.slice(0, maxLen - 1) + '…';
  }

  function resolveDedupeKey(ev) {
    if (ev && typeof ev.dedupeKey === 'string' && ev.dedupeKey.length > 0) {
      return ev.dedupeKey;
    }
    var t = (ev && ev.type) ? String(ev.type) : 'custom';
    var s = (ev && ev.source != null) ? String(ev.source) : '';
    return t + ':' + s;
  }

  function resolveEventPriority(ev) {
    if (ev && isFiniteNum(ev.priority)) {
      return clamp(Math.round(ev.priority), 0, 3);
    }
    return priorityForEvent(ev);
  }

  function resolveActionSpec(ev) {
    if (ev && ev.type === 'custom' && ev.subtype && hasOwn.call(ACTION_MAP, ev.subtype)) {
      return ACTION_MAP[ev.subtype];
    }
    if (ev && ev.type && hasOwn.call(ACTION_MAP, ev.type)) {
      return ACTION_MAP[ev.type];
    }
    return ACTION_MAP.custom;
  }

  function getPrimaryAgent(state) {
    if (!state || !state.agents || typeof state.agents !== 'object') return null;
    var keys = Object.keys(state.agents);
    var best = null;
    var bestRank = -1;
    for (var i = 0; i < keys.length; i++) {
      var slot = state.agents[keys[i]];
      if (!slot) continue;
      var rank = hasOwn.call(AGENT_STATUS_RANK, slot.status) ? AGENT_STATUS_RANK[slot.status] : 0;
      if (!best || rank > bestRank || (rank === bestRank && slot.updatedAt > best.updatedAt)) {
        best = slot;
        bestRank = rank;
      }
    }
    return best;
  }

  function syncTrayDot(next, commands) {
    var primary = getPrimaryAgent(next);
    var newColor = (primary && hasOwn.call(TRAY_COLOR_BY_STATUS, primary.status))
      ? TRAY_COLOR_BY_STATUS[primary.status]
      : null;
    if (newColor !== next.trayDotColor) {
      next.trayDotColor = newColor;
      commands.push({ kind: 'UPDATE_TRAY_DOT', payload: { color: newColor } });
    }
  }

  function removeBadge(badges, id) {
    for (var i = badges.length - 1; i >= 0; i--) {
      if (badges[i] && badges[i].id === id) {
        badges.splice(i, 1);
      }
    }
  }

  function upsertBadge(badges, badge) {
    removeBadge(badges, badge.id);
    if (badges.length >= CONFIG.BADGE_MAX) {
      badges.shift();
    }
    badges.push(badge);
  }

  function evictAgentIfFull(next) {
    var keys = Object.keys(next.agents);
    if (keys.length < CONFIG.AGENT_MAX) return;
    var victimId = null;
    var victimTs = Infinity;
    var i, id, slot;

    // 1. Prefer oldest done/error/idle
    for (i = 0; i < keys.length; i++) {
      id = keys[i];
      slot = next.agents[id];
      if (slot.status === 'done' || slot.status === 'error' || slot.status === 'idle') {
        if (slot.updatedAt < victimTs) {
          victimTs = slot.updatedAt;
          victimId = id;
        }
      }
    }
    // 2. Otherwise oldest thinking
    if (victimId === null) {
      for (i = 0; i < keys.length; i++) {
        id = keys[i];
        slot = next.agents[id];
        if (slot.status === 'thinking' && slot.updatedAt < victimTs) {
          victimTs = slot.updatedAt;
          victimId = id;
        }
      }
    }
    // 3. Fallback: oldest overall so cap is never exceeded
    if (victimId === null) {
      for (i = 0; i < keys.length; i++) {
        id = keys[i];
        slot = next.agents[id];
        if (slot.updatedAt < victimTs) {
          victimTs = slot.updatedAt;
          victimId = id;
        }
      }
    }
    if (victimId !== null) {
      delete next.agents[victimId];
      removeBadge(next.badges, 'agent-waiting:' + victimId);
    }
  }

  function updatePhase(next, now) {
    if (next.activeBubble) {
      next.bubblePhase = 'DWELLING';
    } else if (next.queue.length > 0 || now < next.cooldownUntil) {
      next.bubblePhase = 'COOLDOWN';
    } else {
      next.bubblePhase = 'IDLE';
    }
  }

  function makeShowPayload(bubble, merged) {
    var payloadTitle = bubble.repeatCount >= 2
      ? (bubble.title + ' (×' + bubble.repeatCount + ')')
      : bubble.title;
    return {
      eventId: bubble.eventId,
      title: payloadTitle,
      body: bubble.body,
      style: bubble.style,
      compact: bubble.compact,
      icon: bubble.icon,
      priority: bubble.priority,
      repeatCount: bubble.repeatCount,
      durationMs: bubble.durationMs,
      level: bubble.level,
      type: bubble.type,
      subtype: bubble.subtype,
      source: bubble.source,
      agentId: bubble.agentId,
      snoozable: bubble.snoozable,
      snoozeCount: bubble.snoozeCount,
      merged: Boolean(merged)
    };
  }

  function showBubble(next, ev, now, env, commands, opts) {
    var compact = Boolean(opts && opts.compact);
    var requeued = Boolean(opts && opts.requeued);
    var rawTitle = defaultTitleFor(ev, env.characterId);
    var title = compact ? truncateTitle(rawTitle, CONFIG.COMPACT_TITLE_MAX_LEN) : rawTitle;
    var body = ev.body != null ? String(ev.body) : null;
    var snoozeCount = (ev.action && isFiniteNum(ev.action.snoozeCount)) ? ev.action.snoozeCount : 0;
    var snoozable = Boolean(ev.action && ev.action.snoozable && snoozeCount < CONFIG.SNOOZE_MAX_COUNT);
    var explicitTtl = (ev.type === 'agent.thinking' || ev.type === 'agent.waiting') ? null : ev.ttl;
    var durationMs = computeBubbleDurationMs(title, body, {
      explicitTtl: explicitTtl,
      hasActions: snoozable,
      compact: compact
    });
    var priority = resolveEventPriority(ev);
    var style = styleForEvent(ev);
    var bubble = {
      eventId: ev.id,
      event: deepClone(ev),
      style: style,
      compact: compact,
      title: title,
      body: body,
      icon: ev.icon != null ? ev.icon : null,
      level: ev.level != null ? ev.level : null,
      type: ev.type,
      subtype: ev.subtype != null ? ev.subtype : null,
      source: ev.source != null ? ev.source : null,
      agentId: ev.agentId != null ? ev.agentId : null,
      priority: priority,
      repeatCount: 1,
      renewals: 0,
      startedAt: now,
      lastMergedAt: now,
      remainingMs: durationMs,
      durationMs: durationMs,
      hovered: false,
      hoverStartedAt: null,
      dedupeKey: resolveDedupeKey(ev),
      requeued: requeued,
      snoozable: snoozable,
      snoozeCount: snoozeCount
    };
    next.activeBubble = bubble;
    next.bubblePhase = 'DWELLING';

    commands.push({ kind: 'SHOW_BUBBLE', payload: makeShowPayload(bubble, false) });

    var act = resolveActionSpec(ev);
    commands.push({
      kind: 'TRIGGER_ACTION',
      payload: { action: act.action, tailMood: act.tailMood, type: ev.type }
    });

    if (env.soundEnabled && ev.sound && !env.quietMode && !compact) {
      var allowSound = true;
      if (ev.type === 'agent.waiting') {
        var aid = ev.agentId || 'default';
        var slot = hasOwn.call(next.agents, aid) ? next.agents[aid] : null;
        if (slot && slot.lastSoundAt != null && (now - slot.lastSoundAt) < CONFIG.AGENT_WAITING_SOUND_COOLDOWN_MS) {
          allowSound = false;
        } else if (slot) {
          slot.lastSoundAt = now;
        }
      }
      if (allowSound) {
        commands.push({
          kind: 'PLAY_SOUND',
          payload: {
            sound: ev.sound,
            type: ev.type,
            level: ev.level != null ? ev.level : null,
            agentId: ev.agentId != null ? ev.agentId : null
          }
        });
      }
    }
  }

  function sortQueue(queue) {
    queue.sort(function (a, b) {
      var pa = resolveEventPriority(a.event);
      var pb = resolveEventPriority(b.event);
      if (pb !== pa) return pb - pa;
      if (a.requeued !== b.requeued) return a.requeued ? -1 : 1;
      return a.enqueuedAt - b.enqueuedAt;
    });
  }

  function enqueueWithCap(queue, entry) {
    queue.push(entry);
    sortQueue(queue);
    if (queue.length <= CONFIG.QUEUE_MAX) {
      return false;
    }
    var minP = Infinity;
    var i;
    for (i = 0; i < queue.length; i++) {
      var p = resolveEventPriority(queue[i].event);
      if (p < minP) minP = p;
    }
    var victimIdx = -1;
    var oldestTs = Infinity;
    for (i = 0; i < queue.length; i++) {
      if (resolveEventPriority(queue[i].event) === minP) {
        if (queue[i].enqueuedAt < oldestTs) {
          oldestTs = queue[i].enqueuedAt;
          victimIdx = i;
        }
      }
    }
    var droppedNew = queue[victimIdx] === entry;
    queue.splice(victimIdx, 1);
    return droppedNew;
  }

  function pruneExpiredQueue(queue, now) {
    for (var i = queue.length - 1; i >= 0; i--) {
      if ((now - queue[i].enqueuedAt) > CONFIG.QUEUE_ENTRY_EXPIRE_MS) {
        queue.splice(i, 1);
      }
    }
  }

  function ingestEvent(state, event, now, env) {
    var next = deepClone(state || createStatusState());
    var ev = deepClone(event || {});
    var e = normalizeEnv(env);
    var commands = [];
    var priority = resolveEventPriority(ev);
    ev.priority = priority;

    // 1. Update persistent state (agents, badges, trayDotColor)
    var prevAgentStatus = null;
    if (ev.type === 'agent.thinking' || ev.type === 'agent.waiting' || ev.type === 'agent.done' || ev.type === 'agent.error') {
      var agentId = ev.agentId || 'default';
      var prevSlot = hasOwn.call(next.agents, agentId) ? next.agents[agentId] : null;
      prevAgentStatus = prevSlot ? prevSlot.status : null;
      if (!prevSlot) {
        evictAgentIfFull(next);
      }
      var agentStatus = ev.type.slice(6); // thinking | waiting | done | error
      var expiresAt;
      if (agentStatus === 'thinking') {
        var tTtl = isFiniteNum(ev.ttl) ? clamp(ev.ttl, CONFIG.AGENT_TTL_MIN_MS, CONFIG.AGENT_TTL_MAX_MS) : CONFIG.AGENT_THINKING_TTL_DEFAULT_MS;
        expiresAt = now + tTtl;
      } else if (agentStatus === 'waiting') {
        var wTtl = isFiniteNum(ev.ttl) ? clamp(ev.ttl, CONFIG.AGENT_TTL_MIN_MS, CONFIG.AGENT_TTL_MAX_MS) : CONFIG.AGENT_WAITING_TTL_DEFAULT_MS;
        expiresAt = now + wTtl;
      } else if (agentStatus === 'done') {
        expiresAt = now + CONFIG.AGENT_DONE_TTL_MS;
      } else {
        expiresAt = now + CONFIG.AGENT_ERROR_TTL_MS;
      }

      next.agents[agentId] = {
        agentId: agentId,
        source: ev.source != null ? ev.source : (prevSlot ? prevSlot.source : null),
        status: agentStatus,
        title: defaultTitleFor(ev, e.characterId),
        body: ev.body != null ? String(ev.body) : null,
        updatedAt: now,
        expiresAt: expiresAt,
        lastSoundAt: prevSlot ? prevSlot.lastSoundAt : null
      };

      if (agentStatus === 'waiting') {
        upsertBadge(next.badges, {
          id: 'agent-waiting:' + agentId,
          icon: 'question',
          color: '#E08A4C',
          expiresAt: expiresAt
        });
      } else {
        removeBadge(next.badges, 'agent-waiting:' + agentId);
      }
    } else if (ev.type === 'focus.start') {
      upsertBadge(next.badges, { id: 'focus', icon: 'clock', color: '#3E4A6B', expiresAt: null });
    } else if (ev.type === 'focus.end') {
      removeBadge(next.badges, 'focus');
      upsertBadge(next.badges, { id: 'focus-done', icon: 'star', color: '#7A9B6D', expiresAt: now + CONFIG.BADGE_FOCUS_DONE_MS });
    } else if (ev.type === 'build.fail') {
      upsertBadge(next.badges, { id: 'build-fail', icon: 'wrench', color: '#B5543F', expiresAt: now + CONFIG.BADGE_BUILD_FAIL_MS });
    } else if (ev.type === 'build.success') {
      upsertBadge(next.badges, { id: 'build-ok', icon: 'check', color: '#7A9B6D', expiresAt: now + CONFIG.BADGE_BUILD_OK_MS });
    } else if (ev.type === 'custom') {
      if (ev.subtype === 'net.offline') {
        upsertBadge(next.badges, { id: 'net', icon: 'wifi', color: '#3E4A6B', expiresAt: null });
      } else if (ev.subtype === 'net.online') {
        removeBadge(next.badges, 'net');
      } else if (ev.subtype === 'water.remind') {
        upsertBadge(next.badges, { id: 'water', icon: 'water', color: '#7A9B6D', expiresAt: now + CONFIG.BADGE_WATER_REMIND_MS });
      } else if (ev.subtype === 'water.logged') {
        removeBadge(next.badges, 'water');
      }
    }

    syncTrayDot(next, commands);

    // Silent builtins (host already spoke via director/behavior): badge,
    // agent slot, tray dot and log only — never a second bubble.
    if (ev.silent === true) {
      return { nextState: next, commands: commands, suppressedReason: null };
    }

    // 2. Bubble admission
    if (ev.type === 'agent.thinking') { // hat + dots only, never a bubble
      return { nextState: next, commands: commands, suppressedReason: null };
    }

    if (e.quietMode) {
      return { nextState: next, commands: commands, suppressedReason: 'quiet_mode' };
    }

    var compact = false;
    if (e.focusMode) {
      if (priority === 3) {
        compact = true;
      } else if (priority === 2) {
        var deferKey = resolveDedupeKey(ev);
        next.deferredFocusQueue = next.deferredFocusQueue.filter(function (entry) {
          return resolveDedupeKey(entry.event) !== deferKey;
        });
        if (next.deferredFocusQueue.length >= CONFIG.DEFERRED_FOCUS_MAX) {
          next.deferredFocusQueue.shift();
        }
        next.deferredFocusQueue.push({ event: ev, enqueuedAt: now, requeued: false });
        return { nextState: next, commands: commands, suppressedReason: 'focus_deferred' };
      } else {
        return { nextState: next, commands: commands, suppressedReason: 'focus_dot_only' };
      }
    }

    var dedupeKey = resolveDedupeKey(ev);

    // Merge into active bubble
    if (next.activeBubble && next.activeBubble.dedupeKey === dedupeKey) {
      var lastRef = next.activeBubble.lastMergedAt != null ? next.activeBubble.lastMergedAt : next.activeBubble.startedAt;
      if ((now - next.activeBubble.startedAt) <= CONFIG.MERGE_WINDOW_MS || (now - lastRef) <= CONFIG.MERGE_WINDOW_MS) {
        var active = next.activeBubble;
        var rawTitle = defaultTitleFor(ev, e.characterId);
        var mergedTitle = compact ? truncateTitle(rawTitle, CONFIG.COMPACT_TITLE_MAX_LEN) : rawTitle;
        var mergedBody = ev.body != null ? String(ev.body) : null;
        var snoozeCount = (ev.action && isFiniteNum(ev.action.snoozeCount)) ? ev.action.snoozeCount : 0;
        var snoozable = Boolean(ev.action && ev.action.snoozable && snoozeCount < CONFIG.SNOOZE_MAX_COUNT);
        var explicitTtl = (ev.type === 'agent.thinking' || ev.type === 'agent.waiting') ? null : ev.ttl;
        var newDur = computeBubbleDurationMs(mergedTitle, mergedBody, {
          explicitTtl: explicitTtl,
          hasActions: snoozable,
          compact: compact
        });

        active.repeatCount += 1;
        active.eventId = ev.id;
        active.event = ev;
        active.title = mergedTitle;
        active.body = mergedBody;
        active.style = styleForEvent(ev);
        active.compact = compact;
        if (ev.icon != null) active.icon = ev.icon;
        active.level = ev.level != null ? ev.level : active.level;
        active.type = ev.type;
        active.subtype = ev.subtype != null ? ev.subtype : null;
        active.source = ev.source != null ? ev.source : null;
        active.agentId = ev.agentId != null ? ev.agentId : null;
        active.priority = Math.max(active.priority, priority);
        active.snoozable = snoozable;
        active.snoozeCount = snoozeCount;
        active.lastMergedAt = now;

        if (active.renewals < CONFIG.MAX_RENEWALS) {
          active.durationMs = newDur;
          active.remainingMs = newDur;
          active.renewals += 1;
        }

        commands.push({ kind: 'SHOW_BUBBLE', payload: makeShowPayload(active, true) });
        return { nextState: next, commands: commands, suppressedReason: null };
      }
    }

    // Merge into queued item
    for (var qi = 0; qi < next.queue.length; qi++) {
      var qEntry = next.queue[qi];
      if (resolveDedupeKey(qEntry.event) === dedupeKey && (now - qEntry.enqueuedAt) <= CONFIG.MERGE_WINDOW_MS) {
        ev.priority = Math.max(resolveEventPriority(qEntry.event), priority);
        qEntry.event = ev;
        sortQueue(next.queue);
        return { nextState: next, commands: commands, suppressedReason: null };
      }
    }

    // Direct show or enqueue
    if (!next.activeBubble && now >= next.cooldownUntil) {
      showBubble(next, ev, now, e, commands, { compact: compact, requeued: false });
      return { nextState: next, commands: commands, suppressedReason: null };
    }

    var droppedSelf = enqueueWithCap(next.queue, {
      event: ev,
      enqueuedAt: now,
      requeued: false
    });
    updatePhase(next, now);
    return {
      nextState: next,
      commands: commands,
      suppressedReason: droppedSelf ? 'dropped_overflow' : null
    };
  }

  function tickStatus(state, deltaMs, now, env) {
    var next = deepClone(state || createStatusState());
    var e = normalizeEnv(env);
    var dt = (isFiniteNum(deltaMs) && deltaMs > 0) ? deltaMs : 0;
    var commands = [];

    // 1. Expire agent slots
    var agentIds = Object.keys(next.agents);
    for (var i = 0; i < agentIds.length; i++) {
      var aid = agentIds[i];
      var slot = next.agents[aid];
      if (slot && slot.expiresAt != null && now >= slot.expiresAt) {
        delete next.agents[aid];
        removeBadge(next.badges, 'agent-waiting:' + aid);
      }
    }
    syncTrayDot(next, commands);

    // 2. Expire badges
    for (var bi = next.badges.length - 1; bi >= 0; bi--) {
      var b = next.badges[bi];
      if (b && b.expiresAt != null && now >= b.expiresAt) {
        next.badges.splice(bi, 1);
      }
    }

    // 3. Active bubble countdown & hover auto-unfreeze
    if (next.activeBubble) {
      if (next.activeBubble.hovered) {
        var hStart = next.activeBubble.hoverStartedAt != null ? next.activeBubble.hoverStartedAt : now;
        var hoveredFor = now - hStart;
        if (hoveredFor >= CONFIG.HOVER_MAX_MS) {
          next.activeBubble.hovered = false;
          next.activeBubble.hoverStartedAt = null;
          var unfrozenDt = Math.min(dt, hoveredFor - CONFIG.HOVER_MAX_MS);
          next.activeBubble.remainingMs -= unfrozenDt;
        }
      } else {
        next.activeBubble.remainingMs -= dt;
      }

      if (next.activeBubble.remainingMs <= 0) {
        commands.push({
          kind: 'HIDE_BUBBLE',
          payload: { eventId: next.activeBubble.eventId, reason: 'expired' }
        });
        next.activeBubble = null;
        next.bubblePhase = 'COOLDOWN';
        next.cooldownUntil = now + CONFIG.COOLDOWN_MS;
      }
    }

    // 4. Quiet mode suppresses showing & clears queue
    if (e.quietMode) {
      next.queue = [];
      updatePhase(next, now);
      return { nextState: next, commands: commands };
    }

    // 5. Release deferred focus queue when ready
    if (!e.focusMode && next.deferredReadyAt != null && now >= next.deferredReadyAt) {
      // R55 F3: stale deferred events expire instead of popping
      // hours later when focus finally ends.
      var released = next.deferredFocusQueue.filter(function (entry) {
        return entry && (now - entry.enqueuedAt) <= CONFIG.DEFERRED_FOCUS_EXPIRE_MS;
      });
      next.deferredFocusQueue = [];
      next.deferredReadyAt = null;
      for (var di = 0; di < released.length; di++) {
        enqueueWithCap(next.queue, {
          event: released[di].event,
          enqueuedAt: now,
          requeued: false
        });
      }
    }

    // 6. Drop expired queue entries before preemption / dequeue
    pruneExpiredQueue(next.queue, now);

    // 7. Preemption check
    if (next.activeBubble && !next.activeBubble.hovered && next.queue.length > 0) {
      var head = next.queue[0];
      var headP = resolveEventPriority(head.event);
      var canShowHead = !e.focusMode || headP === 3;
      var minShowMs = headP === 3 ? CONFIG.PREEMPT_P3_MIN_SHOW_MS : CONFIG.PREEMPT_OTHER_MIN_SHOW_MS;
      if (canShowHead && headP > next.activeBubble.priority && (now - next.activeBubble.startedAt) >= minShowMs) {
        next.queue.shift();
        var oldActive = next.activeBubble;
        commands.push({
          kind: 'HIDE_BUBBLE',
          payload: { eventId: oldActive.eventId, reason: 'preempted' }
        });
        next.activeBubble = null;
        if (oldActive.priority === 2 && !oldActive.requeued) {
          enqueueWithCap(next.queue, {
            event: oldActive.event,
            enqueuedAt: now,
            requeued: true
          });
        }
        showBubble(next, head.event, now, e, commands, {
          compact: Boolean(e.focusMode && headP === 3),
          requeued: Boolean(head.requeued)
        });
      }
    }

    // 8. Pop next queued bubble when idle and past cooldown
    if (!next.activeBubble && next.queue.length > 0 && now >= next.cooldownUntil) {
      pruneExpiredQueue(next.queue, now);
      if (next.queue.length > 0) {
        var nextP = resolveEventPriority(next.queue[0].event);
        if (!e.focusMode || nextP === 3) {
          var nextEntry = next.queue.shift();
          showBubble(next, nextEntry.event, now, e, commands, {
            compact: Boolean(e.focusMode && nextP === 3),
            requeued: Boolean(nextEntry.requeued)
          });
        }
      }
    }

    updatePhase(next, now);
    return { nextState: next, commands: commands };
  }

  function handleBubbleInteraction(state, interaction, now, env) {
    var next = deepClone(state || createStatusState());
    var commands = [];
    if (!interaction) {
      return { nextState: next, commands: commands };
    }
    var kind = typeof interaction === 'string'
      ? interaction
      : (interaction.type || interaction.kind);

    if (kind === 'HOVER_ENTER') {
      if (next.activeBubble) {
        next.activeBubble.hovered = true;
        next.activeBubble.hoverStartedAt = now;
      }
    } else if (kind === 'HOVER_LEAVE') {
      if (next.activeBubble) {
        next.activeBubble.hovered = false;
        next.activeBubble.hoverStartedAt = null;
        if (next.activeBubble.remainingMs < CONFIG.HOVER_LEAVE_MIN_MS) {
          next.activeBubble.remainingMs = CONFIG.HOVER_LEAVE_MIN_MS;
        }
      }
    } else if (kind === 'DISMISS') {
      if (next.activeBubble) {
        commands.push({
          kind: 'HIDE_BUBBLE',
          payload: { eventId: next.activeBubble.eventId, reason: 'dismiss' }
        });
        next.activeBubble = null;
        next.cooldownUntil = now + CONFIG.COOLDOWN_MS;
      }
    } else if (kind === 'CLICK_BODY') {
      if (next.activeBubble) {
        var toolId = (next.activeBubble.event && next.activeBubble.event.action && next.activeBubble.event.action.toolId)
          ? next.activeBubble.event.action.toolId
          : 'status-hook';
        commands.push({ kind: 'OPEN_TOOLBOX', payload: { toolId: toolId } });
        commands.push({
          kind: 'HIDE_BUBBLE',
          payload: { eventId: next.activeBubble.eventId, reason: 'click_body' }
        });
        next.activeBubble = null;
        next.cooldownUntil = now + CONFIG.COOLDOWN_MS;
      }
    } else if (kind === 'SNOOZE') {
      if (next.activeBubble && next.activeBubble.snoozable) {
        var snoozedEv = deepClone(next.activeBubble.event);
        snoozedEv.action = snoozedEv.action && typeof snoozedEv.action === 'object' ? snoozedEv.action : {};
        var nextCount = (next.activeBubble.snoozeCount || 0) + 1;
        snoozedEv.action.snoozeCount = nextCount;
        snoozedEv.action.snoozable = nextCount < CONFIG.SNOOZE_MAX_COUNT;
        commands.push({
          kind: 'SCHEDULE_SNOOZE',
          payload: { event: snoozedEv, delayMs: CONFIG.SNOOZE_DELAY_MS }
        });
        commands.push({
          kind: 'HIDE_BUBBLE',
          payload: { eventId: next.activeBubble.eventId, reason: 'snooze' }
        });
        next.activeBubble = null;
        next.cooldownUntil = now + CONFIG.COOLDOWN_MS;
      }
    } else if (kind === 'CLEAR_AGENT') {
      var targetId = (typeof interaction === 'object')
        ? (interaction.agentId || (interaction.payload && interaction.payload.agentId))
        : null;
      if (targetId) {
        if (hasOwn.call(next.agents, targetId)) {
          delete next.agents[targetId];
        }
        removeBadge(next.badges, 'agent-waiting:' + targetId);
        next.queue = next.queue.filter(function (entry) {
          return !entry.event || entry.event.agentId !== targetId;
        });
        next.deferredFocusQueue = next.deferredFocusQueue.filter(function (entry) {
          return !entry.event || entry.event.agentId !== targetId;
        });
        if (next.activeBubble && next.activeBubble.agentId === targetId) {
          commands.push({
            kind: 'HIDE_BUBBLE',
            payload: { eventId: next.activeBubble.eventId, reason: 'clear_agent' }
          });
          next.activeBubble = null;
          next.cooldownUntil = now + CONFIG.COOLDOWN_MS;
        }
        syncTrayDot(next, commands);
      }
    } else if (kind === 'CLEAR_ALL') {
      next.agents = Object.create(null); // R55 F1
      next.badges = [];
      next.queue = [];
      next.deferredFocusQueue = [];
      next.deferredReadyAt = null;
      if (next.activeBubble) {
        commands.push({
          kind: 'HIDE_BUBBLE',
          payload: { eventId: next.activeBubble.eventId, reason: 'clear_all' }
        });
        next.activeBubble = null;
      }
      next.cooldownUntil = 0;
      next.trayDotColor = null;
      commands.push({ kind: 'UPDATE_TRAY_DOT', payload: { color: null } });
    }

    updatePhase(next, now);
    return { nextState: next, commands: commands };
  }

  function onEnvChange(state, prevEnv, nextEnv, now) {
    var next = deepClone(state || createStatusState());
    var prev = normalizeEnv(prevEnv);
    var curr = normalizeEnv(nextEnv);
    var commands = [];

    if (prev.focusMode && !curr.focusMode) {
      next.deferredReadyAt = now + CONFIG.FOCUS_RELEASE_DELAY_MS;
    }

    if (!prev.focusMode && curr.focusMode) {
      // R55 F2: focus starting hides a showing low-priority bubble
      // (P3 stays compact); P2 defers, P0/P1 drop to dot-only.
      if (next.activeBubble && next.activeBubble.priority < 3) {
        commands.push({
          kind: 'HIDE_BUBBLE',
          payload: { eventId: next.activeBubble.eventId, reason: 'focus_mode' }
        });
        if (next.activeBubble.priority === 2 && !next.activeBubble.requeued) {
          next.deferredFocusQueue.push({
            event: next.activeBubble.event, enqueuedAt: now, requeued: true
          });
        }
        next.activeBubble = null;
      }
      next.queue = next.queue.filter(function (entry) {
        return resolveEventPriority(entry.event) === 3;
      });
    }

    if (!prev.quietMode && curr.quietMode) {
      if (next.activeBubble) {
        commands.push({
          kind: 'HIDE_BUBBLE',
          payload: { eventId: next.activeBubble.eventId, reason: 'quiet_mode' }
        });
        next.activeBubble = null;
      }
      next.queue = [];
      next.deferredFocusQueue = [];
      next.deferredReadyAt = null;
    }

    updatePhase(next, now);
    return { nextState: next, commands: commands };
  }

  function defaultStatusConfig() {
    return {
      soundEnabled: false,
      builtins: {
        network: true,
        powerIdle: true
      }
    };
  }

  function sanitizeStatusConfig(raw) {
    var cfg = defaultStatusConfig();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return cfg;
    if (hasOwn.call(raw, 'soundEnabled') && typeof raw.soundEnabled === 'boolean') {
      cfg.soundEnabled = raw.soundEnabled;
    }
    if (hasOwn.call(raw, 'builtins') && raw.builtins && typeof raw.builtins === 'object' && !Array.isArray(raw.builtins)) {
      if (hasOwn.call(raw.builtins, 'network') && typeof raw.builtins.network === 'boolean') {
        cfg.builtins.network = raw.builtins.network;
      }
      if (hasOwn.call(raw.builtins, 'powerIdle') && typeof raw.builtins.powerIdle === 'boolean') {
        cfg.builtins.powerIdle = raw.builtins.powerIdle;
      }
    }
    return cfg;
  }

  function pruneRecentEvents(list, now) {
    if (!Array.isArray(list)) return [];
    var minTs = now - CONFIG.RECENT_EVENTS_PAST_MS;
    var maxTs = now + CONFIG.RECENT_EVENTS_FUTURE_MS;
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || typeof item !== 'object') continue;
      if (!isFiniteNum(item.receivedAt) || item.receivedAt < minTs || item.receivedAt > maxTs) continue;
      out.push({
        id: hasOwn.call(item, 'id') && item.id != null ? String(item.id) : null,
        type: hasOwn.call(item, 'type') && item.type != null ? String(item.type) : null,
        subtype: hasOwn.call(item, 'subtype') && item.subtype != null ? String(item.subtype) : null,
        source: hasOwn.call(item, 'source') && item.source != null ? String(item.source) : null,
        agentId: hasOwn.call(item, 'agentId') && item.agentId != null ? String(item.agentId) : null,
        level: hasOwn.call(item, 'level') && item.level != null ? String(item.level) : null,
        title: hasOwn.call(item, 'title') && item.title != null ? String(item.title) : null,
        body: hasOwn.call(item, 'body') && item.body != null ? String(item.body) : null,
        receivedAt: item.receivedAt,
        suppressedReason: hasOwn.call(item, 'suppressedReason') && item.suppressedReason != null ? String(item.suppressedReason) : null
      });
    }
    out.sort(function (a, b) {
      return a.receivedAt - b.receivedAt;
    });
    if (out.length > CONFIG.RECENT_EVENTS_MAX) {
      out = out.slice(out.length - CONFIG.RECENT_EVENTS_MAX);
    }
    return out;
  }

  function appendRecentEvent(list, event, now) {
    var next = Array.isArray(list) ? list.slice() : [];
    if (event && typeof event === 'object') {
      var copy = deepClone(event);
      if (!isFiniteNum(copy.receivedAt)) {
        copy.receivedAt = now;
      }
      next.push(copy);
    }
    return pruneRecentEvents(next, now);
  }

  function randomId12() {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    for (var i = 0; i < 12; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  function defaultLevelFor(type, subtype) {
    if (type === 'build.success' || type === 'agent.done' || type === 'download.done' || type === 'focus.end') {
      return 'success';
    }
    if (type === 'build.fail' || type === 'agent.error') {
      return 'error';
    }
    if (type === 'agent.waiting') {
      return 'warn';
    }
    if (type === 'custom') {
      if (subtype === 'net.offline') return 'warn';
      if (subtype === 'net.online' || subtype === 'todo.done' || subtype === 'water.logged') return 'success';
    }
    return 'info';
  }

  function defaultToolIdFor(type, subtype) {
    if (typeof subtype === 'string') {
      if (subtype.indexOf('water') === 0) return 'water';
      if (subtype.indexOf('todo') === 0) return 'todo';
    }
    if (typeof type === 'string' && type.indexOf('focus.') === 0) {
      return 'pomodoro';
    }
    return 'status-hook';
  }

  function makeBuiltinEvent(partial, now) {
    var p = (partial && typeof partial === 'object') ? partial : {};
    var type = (hasOwn.call(p, 'type') && p.type != null) ? String(p.type) : 'custom';
    var subtype = (hasOwn.call(p, 'subtype') && p.subtype !== undefined) ? p.subtype : null;
    var level = (hasOwn.call(p, 'level') && p.level !== undefined) ? p.level : defaultLevelFor(type, subtype);
    var action = {
      kind: 'open_tool',
      toolId: defaultToolIdFor(type, subtype),
      snoozable: subtype === 'water.remind' || subtype === 'todo.due',
      snoozeCount: 0
    };
    if (hasOwn.call(p, 'action') && p.action && typeof p.action === 'object') {
      var aKeys = Object.keys(p.action);
      for (var i = 0; i < aKeys.length; i++) {
        var ak = aKeys[i];
        if (ak === '__proto__' || ak === 'constructor' || ak === 'prototype') continue;
        action[ak] = p.action[ak];
      }
    }
    var ev = {
      id: (hasOwn.call(p, 'id') && p.id) ? String(p.id) : ('evt_' + randomId12()),
      origin: (hasOwn.call(p, 'origin') && p.origin !== undefined) ? p.origin : 'builtin',
      type: type,
      subtype: subtype,
      title: (hasOwn.call(p, 'title') && p.title !== undefined) ? p.title : null,
      body: (hasOwn.call(p, 'body') && p.body !== undefined) ? p.body : null,
      level: level,
      priority: 0,
      ttl: (hasOwn.call(p, 'ttl') && p.ttl !== undefined) ? p.ttl : null,
      icon: (hasOwn.call(p, 'icon') && p.icon !== undefined) ? p.icon : null,
      sound: (hasOwn.call(p, 'sound') && p.sound !== undefined) ? p.sound : null,
      source: (hasOwn.call(p, 'source') && p.source !== undefined) ? p.source : 'builtin',
      agentId: (hasOwn.call(p, 'agentId') && p.agentId !== undefined) ? p.agentId : null,
      dedupeKey: (hasOwn.call(p, 'dedupeKey') && p.dedupeKey !== undefined) ? p.dedupeKey : null,
      action: action,
      receivedAt: (hasOwn.call(p, 'receivedAt') && isFiniteNum(p.receivedAt)) ? p.receivedAt : (isFiniteNum(now) ? now : Date.now()),
      suppressedReason: (hasOwn.call(p, 'suppressedReason') && p.suppressedReason !== undefined) ? p.suppressedReason : null,
      silent: p.silent === true
    };
    ev.priority = (hasOwn.call(p, 'priority') && isFiniteNum(p.priority))
      ? clamp(Math.round(p.priority), 0, 3)
      : priorityForEvent(ev);
    return ev;
  }

  return {
    CONFIG: CONFIG,
    createStatusState: createStatusState,
    computeBubbleDurationMs: computeBubbleDurationMs,
    priorityForEvent: priorityForEvent,
    styleForEvent: styleForEvent,
    defaultTitleFor: defaultTitleFor,
    ingestEvent: ingestEvent,
    tickStatus: tickStatus,
    handleBubbleInteraction: handleBubbleInteraction,
    onEnvChange: onEnvChange,
    getPrimaryAgent: getPrimaryAgent,
    sanitizeStatusConfig: sanitizeStatusConfig,
    defaultStatusConfig: defaultStatusConfig,
    pruneRecentEvents: pruneRecentEvents,
    appendRecentEvent: appendRecentEvent,
    makeBuiltinEvent: makeBuiltinEvent
  };
});
