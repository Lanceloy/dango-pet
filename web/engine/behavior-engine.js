/**
 * behavior-engine.js — Pure, zero-dependency pet behavior & dialogue decision engine (UMD).
 *
 * Design notes:
 * - UMD: exports `module.exports` in CommonJS and `root.PetApp.behaviorEngine` in browsers.
 * - Condition DSL: uses `root.PetApp.conditionDsl` in browsers or `require("./condition-dsl.js")`
 *   in Node. If the DSL module is missing, condition evaluation fails closed: `null`/`undefined`
 *   conditions evaluate to `true`; any non-null condition evaluates to `false`.
 * - Quiet hard gate: when `snapshot.quiet === true`, speech is always `null` (no config bypass,
 *   including `speechPolicy: "force_reply"`). `idle`, `time`, and `event` triggers require
 *   `quietSafe === true`; `interaction` triggers are allowed silently.
 * - Focus policy defaults when `behavior.focusPolicy` is omitted:
 *     - `idle` / `time`: `"block"`
 *     - `event`: `"allow"`
 *     - `interaction`: `"silent_only"`
 * - Recency weighting (`effectiveWeight` / `pickWeighted`): `recentIds` is ordered most-recent-first
 *   (index 0 = position k=1). Only autonomous triggers (`idle` and `time`) are recorded in the
 *   8-slot `recentBehaviors` ring.
 * - Three-level cooldowns: L1 per-behavior `cooldownMs`, L2 per-category (`behavior.categoryCooldownMs`
 *   or `CATEGORY_COOLDOWNS_MS[category]`), L3 global autonomous interval (10s / 60s quiet) and global
 *   speech throttles (idle/time 45s, event/tool 3.2s, interaction 2.5s). Cooldowns and counts are
 *   recorded only when a decision (or speech) is actually emitted.
 * - Determinism: all randomness flows through injected `options.rng` and all clocks through `nowMs`
 *   (`Date.now()` is only a fallback when `nowMs` is omitted). No timers/intervals inside the engine.
 */
(function (root, factory) {
  var dsl = null;
  if (root && root.PetApp && root.PetApp.conditionDsl) {
    dsl = root.PetApp.conditionDsl;
  } else if (typeof require === "function") {
    try {
      dsl = require("./condition-dsl.js");
    } catch (e) {}
  }
  var api = factory(dsl);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.behaviorEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (DSL) {
  "use strict";

  var DEFAULT_CONFIG = Object.freeze({
    autonomousIntervalMs: 10000,
    quietAutonomousIntervalMs: 60000,
    idleSpeechThrottleMs: 45000,
    toolSpeechThrottleMs: 3200,
    interactionSpeechThrottleMs: 2500,
    recentBehaviorsSize: 8,
    recentLinesSize: 12,
    deferExpiryMs: 8000
  });

  var CATEGORY_COOLDOWNS_MS = Object.freeze({
    idle_motion: 10000,
    spatial_play: 45000,
    idle_talk: 90000,
    time_chime: 3300000,
    tool_reaction: 1000,
    direct_interact: 800,
    reunion: 43200000
  });

  var RECENCY_FACTORS = [0, 0.25, 0.5, 0.75];

  function isFullWidthCodePoint(cp) {
    return (
      (cp >= 0x1100 && cp <= 0x115f) ||
      (cp >= 0x2e80 && cp <= 0x303e) ||
      (cp >= 0x3040 && cp <= 0x33ff) ||
      (cp >= 0x3400 && cp <= 0x4dbf) ||
      (cp >= 0x4e00 && cp <= 0x9fff) ||
      (cp >= 0xa000 && cp <= 0xa4cf) ||
      (cp >= 0xac00 && cp <= 0xd7af) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe10 && cp <= 0xfe19) ||
      (cp >= 0xfe30 && cp <= 0xfe6f) ||
      (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x2600 && cp <= 0x27bf) ||
      (cp >= 0x1f300 && cp <= 0x1faff) ||
      (cp >= 0x20000 && cp <= 0x3ffff)
    );
  }

  function charWidth(text) {
    if (text == null) return 0;
    var str = String(text);
    var width = 0;
    for (var i = 0; i < str.length; i++) {
      var cp = str.codePointAt(i);
      if (cp > 0xffff) i++; // skip trailing surrogate
      width += isFullWidthCodePoint(cp) ? 1 : 0.5;
    }
    return width;
  }

  function bubbleDurationFor(text) {
    var ms = Math.round(2200 + charWidth(text) * 180);
    if (ms < 2600) return 2600;
    if (ms > 6500) return 6500;
    return ms;
  }

  function recentEntryId(entry) {
    return typeof entry === "string" ? entry : entry && entry.id;
  }

  function effectiveWeight(behavior, recentIds, candidates, lastCategory) {
    if (!behavior) return 0;
    var base = typeof behavior.weight === "number" ? behavior.weight : 0;
    if (base <= 0) return 0;

    var recent = Array.isArray(recentIds) ? recentIds.slice(0, 8) : [];
    var cands = Array.isArray(candidates) ? candidates : [];

    var firstIdx = -1;
    var freq = 0;
    for (var i = 0; i < recent.length; i++) {
      if (recentEntryId(recent[i]) === behavior.id) {
        if (firstIdx === -1) firstIdx = i;
        freq++;
      }
    }

    var recencyFactor = 1;
    if (firstIdx === 0) {
      recencyFactor = cands.length >= 2 ? 0 : 1;
    } else if (firstIdx >= 1 && firstIdx < RECENCY_FACTORS.length) {
      recencyFactor = RECENCY_FACTORS[firstIdx];
    }

    var freqFactor = freq >= 2 ? Math.pow(0.5, freq - 1) : 1;

    var mostRecentCat = typeof lastCategory === "string" ? lastCategory : null;
    if (mostRecentCat === null && recent.length > 0) {
      var top = recent[0];
      if (top && typeof top === "object" && top.category) {
        mostRecentCat = top.category;
      } else {
        var topId = recentEntryId(top);
        for (var j = 0; j < cands.length; j++) {
          if (cands[j] && cands[j].id === topId && cands[j].category) {
            mostRecentCat = cands[j].category;
            break;
          }
        }
      }
    }

    var categoryFactor = 1;
    if (mostRecentCat && behavior.category && mostRecentCat === behavior.category) {
      for (var k = 0; k < cands.length; k++) {
        var c = cands[k];
        if (c && c.category !== behavior.category && (typeof c.weight === "number" ? c.weight > 0 : true)) {
          categoryFactor = 0.4;
          break;
        }
      }
    }

    return base * recencyFactor * freqFactor * categoryFactor;
  }

  function pickByWeights(items, weights, rng) {
    var total = 0;
    var lastPositive = -1;
    for (var i = 0; i < weights.length; i++) {
      if (weights[i] > 0) {
        total += weights[i];
        lastPositive = i;
      }
    }
    if (total <= 0 || lastPositive === -1) return null;

    var r = (typeof rng === "function" ? rng() : Math.random()) * total;
    var acc = 0;
    for (var j = 0; j < weights.length; j++) {
      if (weights[j] <= 0) continue;
      acc += weights[j];
      if (r < acc) return items[j];
    }
    return items[lastPositive];
  }

  function pickWeighted(candidates, recentIds, rng, lastCategory) {
    if (!Array.isArray(candidates) || candidates.length === 0) return null;

    var eligible = [];
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (c && typeof c.weight === "number" && c.weight > 0) {
        eligible.push(c);
      }
    }
    if (eligible.length === 0) return null;

    var weights = new Array(eligible.length);
    var total = 0;
    for (var j = 0; j < eligible.length; j++) {
      var w = effectiveWeight(eligible[j], recentIds, eligible, lastCategory);
      weights[j] = w;
      total += w;
    }

    if (total <= 0) {
      for (var k = 0; k < eligible.length; k++) {
        weights[k] = eligible[k].weight;
      }
    }

    return pickByWeights(eligible, weights, rng);
  }

  function dateKeyFor(nowMs) {
    var d = new Date(nowMs);
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }

  function evalCondition(dsl, cond, ctx) {
    if (cond === null || cond === undefined) return true;
    if (!dsl) return false; // fail closed when condition DSL is unavailable
    try {
      if (typeof dsl.evaluate === "function") return !!dsl.evaluate(cond, ctx);
      if (typeof dsl.evalCondition === "function") return !!dsl.evalCondition(cond, ctx);
      if (typeof dsl.eval === "function") return !!dsl.eval(cond, ctx);
      if (typeof dsl.matches === "function") return !!dsl.matches(cond, ctx);
      if (typeof dsl.test === "function") return !!dsl.test(cond, ctx);
      if (typeof dsl === "function") return !!dsl(cond, ctx);
    } catch (e) {
      return false;
    }
    return false;
  }

  function buildDslContext(snapshot) {
    var s = snapshot || {};
    var ctx = Object.assign({}, s);
    // Expose both flat snapshot fields and nested namespaces (`pet.id`, `time.hour`, etc.)
    // so the engine works with either flat-alias or dot-path condition DSL implementations.
    if (!ctx.pet) {
      ctx.pet = {
        id: s.petId,
        state: s.petState,
        energy: s.energy,
        mood: s.mood,
        edge: s.edge,
        idleMs: s.idleMs,
        awayHours: s.awayHours,
        combo: s.combo
      };
    } else if (ctx.pet.id == null && s.petId != null) {
      ctx.pet = Object.assign({ id: s.petId }, ctx.pet);
    }
    if (!ctx.time) {
      ctx.time = {
        hour: s.hour,
        minute: s.minute,
        weekday: s.weekday,
        period: s.period
      };
    }
    return ctx;
  }

  function resolveFocusPolicy(behavior) {
    var p = behavior && behavior.focusPolicy;
    if (p === "block" || p === "silent_only" || p === "allow") return p;
    var type = behavior && behavior.trigger && behavior.trigger.type;
    if (type === "event") return "allow";
    if (type === "interaction") return "silent_only";
    return "block";
  }

  function resolvePriority(behavior) {
    if (behavior && (behavior.priority === "P1" || behavior.priority === "P2" || behavior.priority === "P3")) {
      return behavior.priority;
    }
    var type = behavior && behavior.trigger && behavior.trigger.type;
    if (type === "interaction") return "P1";
    if (type === "event") return "P2";
    return "P3";
  }

  function isPriorityAllowed(candidatePriority, activePriority) {
    if (!activePriority || activePriority === "P3") return true;
    if (activePriority === "P0") return false;
    if (candidatePriority === "P1") return true;
    if (candidatePriority === "P2") return activePriority !== "P1" && activePriority !== "P1.5";
    // P3 blocked while activePriority is P0/P1/P1.5/P2
    return false;
  }

  function isDeferrable(behavior, activePriority) {
    if (activePriority !== "P0" && activePriority !== "P1" && activePriority !== "P1.5") return false;
    if (resolvePriority(behavior) !== "P2") return false;
    return !!(behavior.interrupt && behavior.interrupt.onInterrupt === "defer_once");
  }

  function normalizeBehaviors(input) {
    if (Array.isArray(input)) return input.slice();
    if (input && Array.isArray(input.behaviors)) return input.behaviors.slice();
    return [];
  }

  function nullMap() { return Object.create(null); }
  function sanitizeCounts(raw) {
    var out = nullMap();
    if (!raw || typeof raw !== "object") return out;
    var keys = Object.keys(raw);
    for (var i = 0; i < keys.length; i++) {
      var v = raw[keys[i]];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[keys[i]] = Math.floor(v);
      }
    }
    return out;
  }
  function cloneDialoguePacks(packs) {
    var out = nullMap();
    if (!packs || typeof packs !== "object") return out;
    var keys = Object.keys(packs);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (packs[k] && typeof packs[k] === "object") {
        out[k] = Object.assign({}, packs[k], {
          scenes: packs[k].scenes ? Object.assign({}, packs[k].scenes) : {}
        });
      }
    }
    return out;
  }

  function copyPlainObject(obj) {
    return obj && typeof obj === "object" && !Array.isArray(obj) ? Object.assign({}, obj) : obj;
  }

  function createBehaviorEngine(options) {
    var opts = options || {};
    var config = Object.assign({}, DEFAULT_CONFIG, opts.config);
    var rng = typeof opts.rng === "function" ? opts.rng : Math.random;
    var dsl = opts.dsl || DSL;

    var baseBehaviors = normalizeBehaviors(opts.behaviors);
    var registeredPacks = nullMap(); // packId -> behavior[]
    var dialoguePacks = cloneDialoguePacks(opts.dialoguePacks);

    var persisted = opts.persistedState && typeof opts.persistedState === "object" ? opts.persistedState : null;
    var state = {
      dateKey: persisted && typeof persisted.dateKey === "string" ? persisted.dateKey : null,
      dailyBehaviorCounts: sanitizeCounts(persisted && persisted.dailyBehaviorCounts),
      dailyLineCounts: sanitizeCounts(persisted && persisted.dailyLineCounts),
      lastChimeHourKey: persisted && typeof persisted.lastChimeHourKey === "string" ? persisted.lastChimeHourKey : null,
      lastActiveMs: persisted && typeof persisted.lastActiveMs === "number" ? persisted.lastActiveMs : null
    };

    var lastBehaviorMs = nullMap();
    var lastCategoryMs = nullMap();
    var lastNowMs = null; // monotonic clamp vs wall-clock backward jumps
    var allBehaviorsCache = null;
    var lastAutonomousMs = null;
    var lastSpeechMs = null;
    var recentBehaviors = []; // [{ id, category }], newest first, max recentBehaviorsSize
    var recentLines = []; // [lineId], newest first, max recentLinesSize
    var deferred = null; // { behaviorId, eventName, payload, expiresAt }
    var dirty = false;

    function resolveNow(nowMs) {
      var now = (typeof nowMs === "number" && Number.isFinite(nowMs)) ? nowMs : Date.now();
      if (lastNowMs != null && now < lastNowMs) return lastNowMs;
      lastNowMs = now;
      return now;
    }

    function ensureDate(nowMs) {
      var today = dateKeyFor(nowMs);
      if (state.dateKey !== today) {
        var hadCounts =
          state.dateKey !== null &&
          (Object.keys(state.dailyBehaviorCounts).length > 0 ||
            Object.keys(state.dailyLineCounts).length > 0 ||
            state.lastChimeHourKey !== null);
        state.dateKey = today;
        state.dailyBehaviorCounts = nullMap();
        state.dailyLineCounts = nullMap();
        state.lastChimeHourKey = null;
        if (hadCounts) dirty = true;
      }
    }

    function getAllBehaviors() {
      if (allBehaviorsCache) return allBehaviorsCache;
      var packIds = Object.keys(registeredPacks);
      if (packIds.length === 0) { allBehaviorsCache = baseBehaviors; return baseBehaviors; }
      var all = baseBehaviors.slice();
      for (var i = 0; i < packIds.length; i++) {
        var list = registeredPacks[packIds[i]];
        for (var j = 0; j < list.length; j++) {
          all.push(list[j]);
        }
      }
      allBehaviorsCache = all;
      return all;
    }

    function categoryCooldownFor(behavior) {
      if (typeof behavior.categoryCooldownMs === "number") return behavior.categoryCooldownMs;
      if (behavior.category && CATEGORY_COOLDOWNS_MS[behavior.category] != null) {
        return CATEGORY_COOLDOWNS_MS[behavior.category];
      }
      return 0;
    }

    function passesBehaviorGates(behavior, snapshot, dslCtx, nowMs) {
      if (!behavior || !behavior.id) return false;
      if (behavior._packId && snapshot.petId !== "pack:" + behavior._packId) return false;
      if (typeof behavior.weight === "number" && behavior.weight <= 0) return false;

      var type = behavior.trigger && behavior.trigger.type;

      // Quiet hard gate: idle/time/event require quietSafe; interaction allowed silently
      if (snapshot.quiet === true && type !== "interaction" && behavior.quietSafe !== true) {
        return false;
      }

      // Focus gate
      if (snapshot.focus === true && resolveFocusPolicy(behavior) === "block") {
        return false;
      }

      // Daily cap
      if (typeof behavior.dailyCap === "number") {
        if (behavior.dailyCap <= 0) return false;
        if ((state.dailyBehaviorCounts[behavior.id] || 0) >= behavior.dailyCap) return false;
      }

      // L1 behavior cooldown
      var l1 = typeof behavior.cooldownMs === "number" ? behavior.cooldownMs : 0;
      if (l1 > 0 && lastBehaviorMs[behavior.id] != null && nowMs - lastBehaviorMs[behavior.id] < l1) {
        return false;
      }

      // L2 category cooldown
      var cat = behavior.category;
      var l2 = categoryCooldownFor(behavior);
      if (cat && l2 > 0 && lastCategoryMs[cat] != null && nowMs - lastCategoryMs[cat] < l2) {
        return false;
      }

      // Condition DSL
      if (!evalCondition(dsl, behavior.conditions, dslCtx)) {
        return false;
      }

      return true;
    }

    function speechThrottleFor(triggerType) {
      if (triggerType === "event") return config.toolSpeechThrottleMs;
      if (triggerType === "interaction") return config.interactionSpeechThrottleMs;
      return config.idleSpeechThrottleMs;
    }

    function resolveDialoguePool(voiceId, sceneId) {
      if (!sceneId) return null;
      var pack = voiceId && dialoguePacks[voiceId];
      var lines = pack && pack.scenes && pack.scenes[sceneId];
      if (Array.isArray(lines) && lines.length > 0) return lines;

      var neutral = dialoguePacks.neutral;
      var fallback = neutral && neutral.scenes && neutral.scenes[sceneId];
      if (Array.isArray(fallback) && fallback.length > 0) return fallback;
      return null;
    }

    function pickSpeech(behavior, snapshot, dslCtx, nowMs) {
      if (!behavior.dialoguePool) return null;
      if (snapshot.quiet === true) return null; // quiet hard gate, never bypassed
      if (snapshot.focus === true && resolveFocusPolicy(behavior) === "silent_only") return null;
      if (behavior.speechPolicy === "silent") return null;

      var triggerType = behavior.trigger && behavior.trigger.type;
      var forceReply = behavior.speechPolicy === "force_reply";
      var bypassThrottle = forceReply && triggerType !== "idle";
      if (!bypassThrottle) {
        var throttleMs = speechThrottleFor(triggerType);
        if (lastSpeechMs != null && nowMs - lastSpeechMs < throttleMs) {
          return null;
        }
      }

      var pool = resolveDialoguePool(snapshot.petId, behavior.dialoguePool);
      if (!pool) return null;

      var chance = typeof behavior.speechChance === "number" ? behavior.speechChance : 1;
      if (chance <= 0) return null;
      if (chance < 1 && rng() >= chance) return null;

      var eligible = [];
      for (var i = 0; i < pool.length; i++) {
        var line = pool[i];
        if (!line || line.id == null || typeof line.text !== "string") continue;
        var w = typeof line.weight === "number" ? line.weight : 100;
        if (w <= 0) continue;
        if (typeof line.dailyCap === "number") {
          if (line.dailyCap <= 0) continue;
          if ((state.dailyLineCounts[line.id] || 0) >= line.dailyCap) continue;
        }
        if (!evalCondition(dsl, line.conditions, dslCtx)) continue;
        eligible.push(line);
      }
      if (eligible.length === 0) return null;

      var candidates = [];
      for (var j = 0; j < eligible.length; j++) {
        if (recentLines.indexOf(eligible[j].id) === -1) {
          candidates.push(eligible[j]);
        }
      }
      if (candidates.length === 0) {
        // Relax to exclude only the single most recent line
        var lastLineId = recentLines.length > 0 ? recentLines[0] : null;
        for (var k = 0; k < eligible.length; k++) {
          if (lastLineId === null || eligible[k].id !== lastLineId) {
            candidates.push(eligible[k]);
          }
        }
      }
      if (candidates.length === 0) {
        // Single eligible line: repeating it beats permanent silence
        // (dailyCap already filtered eligible, so caps still hold).
        candidates = eligible.slice();
      }

      var weights = new Array(candidates.length);
      for (var m = 0; m < candidates.length; m++) {
        weights[m] = typeof candidates[m].weight === "number" ? candidates[m].weight : 100;
      }
      var picked = pickByWeights(candidates, weights, rng);
      if (!picked) return null;

      lastSpeechMs = nowMs;
      recentLines.unshift(picked.id);
      if (recentLines.length > config.recentLinesSize) {
        recentLines.length = config.recentLinesSize;
      }
      state.dailyLineCounts[picked.id] = (state.dailyLineCounts[picked.id] || 0) + 1;
      dirty = true;

      return {
        lineId: picked.id,
        text: picked.text,
        durationMs: (typeof behavior.bubbleDurationMs === "number" &&
            Number.isFinite(behavior.bubbleDurationMs) && behavior.bubbleDurationMs > 0)
          ? behavior.bubbleDurationMs
          : bubbleDurationFor(picked.text),
        forceShow: forceReply
      };
    }

    function emitDecision(behavior, snapshot, dslCtx, nowMs, optsEmit) {
      var triggerType = behavior.trigger && behavior.trigger.type;
      var speech = pickSpeech(behavior, snapshot, dslCtx, nowMs);

      lastBehaviorMs[behavior.id] = nowMs;
      if (behavior.category) {
        lastCategoryMs[behavior.category] = nowMs;
      }
      state.dailyBehaviorCounts[behavior.id] = (state.dailyBehaviorCounts[behavior.id] || 0) + 1;
      dirty = true;

      if (triggerType === "idle" || triggerType === "time") {
        lastAutonomousMs = nowMs;
        recentBehaviors.unshift({ id: behavior.id, category: behavior.category || null });
        if (recentBehaviors.length > config.recentBehaviorsSize) {
          recentBehaviors.length = config.recentBehaviorsSize;
        }
      }

      if (optsEmit && optsEmit.chimeHourKey) {
        state.lastChimeHourKey = optsEmit.chimeHourKey;
        dirty = true;
      }

      return {
        behaviorId: behavior.id,
        priority: resolvePriority(behavior),
        actionRef: behavior.actionRef != null ? behavior.actionRef : null,
        durationMs: behavior.durationMs != null ? behavior.durationMs : null,
        tailMood: behavior.tailMood != null ? behavior.tailMood : null,
        category: behavior.category != null ? behavior.category : null,
        speech: speech,
        interrupt: behavior.interrupt ? Object.assign({}, behavior.interrupt) : null
      };
    }

    function normalizeCandidateWeight(behavior) {
      if (typeof behavior.weight === "number") return behavior;
      return Object.assign({}, behavior, { weight: 1 });
    }

    function pickCandidate(list, useRecency, weightMultipliers) {
      var normalized = new Array(list.length);
      for (var i = 0; i < list.length; i++) {
        var cand = normalizeCandidateWeight(list[i]);
        // R4: host three-state weight injection. Multipliers keyed by
        // behavior id first, then by actionRef variant (idle:sky -> sky).
        // Missing/invalid entries mean 1; never zeroes a behavior out.
        if (weightMultipliers && typeof weightMultipliers === "object") {
          var m = weightMultipliers[cand.id];
          if (typeof m !== "number" && typeof cand.actionRef === "string" &&
              cand.actionRef.indexOf("idle:") === 0) {
            m = weightMultipliers[cand.actionRef.slice(5)];
          }
          if (typeof m === "number" && isFinite(m) && m > 0 && m !== 1) {
            cand = Object.assign({}, cand, { weight: cand.weight * Math.max(0.05, m) });
          }
        }
        normalized[i] = cand;
      }
      if (!useRecency) {
        return pickWeighted(normalized, [], rng, null);
      }
      var ids = recentBehaviors.map(function (r) { return r.id; });
      var lastCat = recentBehaviors.length > 0 ? recentBehaviors[0].category : null;
      return pickWeighted(normalized, ids, rng, lastCat);
    }

    function runEventDispatch(eventName, payload, snapshot, nowMs, allowDefer, recordActive, onlyBehaviorId) {
      var now = resolveNow(nowMs);
      ensureDate(now);

      if (recordActive && state.lastActiveMs !== now) {
        state.lastActiveMs = now;
        dirty = true;
      }

      var baseSnap = snapshot || {};
      var mergedEvent = Object.assign({ name: eventName }, baseSnap.event, payload || {});
      var mergedSnap = Object.assign({}, baseSnap, { event: mergedEvent });
      var dslCtx = buildDslContext(mergedSnap);

      var all = getAllBehaviors();
      var allowed = [];
      var deferrable = [];
      for (var i = 0; i < all.length; i++) {
        var b = all[i];
        if (!b || !b.trigger || b.trigger.type !== "event" || b.trigger.eventName !== eventName) {
          continue;
        }
        if (onlyBehaviorId && b.id !== onlyBehaviorId) continue;
        if (!passesBehaviorGates(b, mergedSnap, dslCtx, now)) continue;
        if (isPriorityAllowed(resolvePriority(b), mergedSnap.activePriority)) {
          allowed.push(b);
        } else if (allowDefer && isDeferrable(b, mergedSnap.activePriority)) {
          deferrable.push(b);
        }
      }

      if (allowed.length > 0) {
        var chosen = pickCandidate(allowed, false);
        return chosen ? emitDecision(chosen, mergedSnap, dslCtx, now) : null;
      }

      if (allowDefer && deferrable.length > 0) {
        var toDefer = pickCandidate(deferrable, false);
        if (toDefer) {
          deferred = {
            behaviorId: toDefer.id,
            eventName: eventName,
            payload: copyPlainObject(payload),
            expiresAt: now + config.deferExpiryMs
          };
        }
      }
      return null;
    }

    function dispatchEvent(eventName, payload, snapshot, nowMs) {
      return runEventDispatch(eventName, payload, snapshot, nowMs, true, true);
    }

    function dispatchInteraction(action, meta, snapshot, nowMs) {
      var now = resolveNow(nowMs);
      ensureDate(now);

      if (state.lastActiveMs !== now) {
        state.lastActiveMs = now;
        dirty = true;
      }

      var baseSnap = snapshot || {};
      var mergedSnap = Object.assign({}, baseSnap);
      if (meta && meta.combo != null) {
        mergedSnap.combo = meta.combo;
      }
      mergedSnap.event = Object.assign({ action: action }, baseSnap.event, meta || {});
      var dslCtx = buildDslContext(mergedSnap);

      var all = getAllBehaviors();
      var allowed = [];
      for (var i = 0; i < all.length; i++) {
        var b = all[i];
        if (!b || !b.trigger || b.trigger.type !== "interaction" || b.trigger.action !== action) {
          continue;
        }
        if (!isPriorityAllowed(resolvePriority(b), mergedSnap.activePriority)) continue;
        if (!passesBehaviorGates(b, mergedSnap, dslCtx, now)) continue;
        allowed.push(b);
      }

      if (allowed.length === 0) return null;
      var chosen = pickCandidate(allowed, false);
      return chosen ? emitDecision(chosen, mergedSnap, dslCtx, now) : null;
    }

    function tick(snapshot, nowMs) {
      var now = resolveNow(nowMs);
      ensureDate(now);
      // App running = user present: lastActive drives the reunion
      // away-hours check, so tick refreshes it (throttled dirty flag).
      if (!state.lastActiveMs || now - state.lastActiveMs >= 60000) {
        state.lastActiveMs = now;
        dirty = true;
      }

      var snap = snapshot || {};
      var activePriority = snap.activePriority;

      // 1. Flush deferred event if ready and unexpired
      if (deferred) {
        if (now >= deferred.expiresAt) {
          deferred = null;
        } else if (activePriority !== "P0" && activePriority !== "P1" && activePriority !== "P1.5") {
          var slot = deferred;
          deferred = null;
          var flushed = runEventDispatch(slot.eventName, slot.payload, snap, now, false, false, slot.behaviorId);
          if (flushed) return flushed;
        }
      }

      var dslCtx = buildDslContext(snap);
      var all = getAllBehaviors();

      // 2. Time triggers (checked before idle so chimes are not starved)
      if (typeof snap.minute === "number" && typeof snap.hour === "number") {
        var hourKey = state.dateKey + "-" + snap.hour + "-" + snap.minute;
        if (state.lastChimeHourKey !== hourKey) {
          var timeMatches = [];
          for (var i = 0; i < all.length; i++) {
            var tb = all[i];
            if (!tb || !tb.trigger || tb.trigger.type !== "time") continue;
            if (tb.trigger.minute !== snap.minute) continue;
            if (
              Array.isArray(tb.trigger.hours) &&
              tb.trigger.hours.length > 0 &&
              tb.trigger.hours.indexOf(snap.hour) === -1
            ) {
              continue;
            }
            if (!isPriorityAllowed(resolvePriority(tb), activePriority)) continue;
            if (!passesBehaviorGates(tb, snap, dslCtx, now)) continue;
            timeMatches.push(tb);
          }
          if (timeMatches.length > 0) {
            var chosenTime = pickCandidate(timeMatches, true, snap.weightMultipliers);
            if (chosenTime) {
              return emitDecision(chosenTime, snap, dslCtx, now, { chimeHourKey: hourKey });
            }
          }
        }
      }

      // 3. Idle triggers (gated by L3 autonomous interval)
      var autoInterval = snap.quiet === true ? config.quietAutonomousIntervalMs : config.autonomousIntervalMs;
      if (lastAutonomousMs != null && now - lastAutonomousMs < autoInterval) {
        return null;
      }

      var idleMatches = [];
      for (var j = 0; j < all.length; j++) {
        var ib = all[j];
        if (!ib || !ib.trigger || ib.trigger.type !== "idle") continue;
        if (!isPriorityAllowed(resolvePriority(ib), activePriority)) continue;
        if (!passesBehaviorGates(ib, snap, dslCtx, now)) continue;
        idleMatches.push(ib);
      }

      if (idleMatches.length === 0) return null;
      var chosenIdle = pickCandidate(idleMatches, true, snap.weightMultipliers);
      return chosenIdle ? emitDecision(chosenIdle, snap, dslCtx, now) : null;
    }

    // R26 i18n: swap the builtin dialogue packs wholesale (zh <-> en
    // subset) without losing installed pack:* voices or daily state.
    function setDialoguePacks(packs) {
      if (!packs || typeof packs !== 'object') return false;
      var next = cloneDialoguePacks(packs);
      Object.keys(dialoguePacks).forEach(function (voice) {
        if (voice.indexOf('pack:') === 0) next[voice] = dialoguePacks[voice];
      });
      dialoguePacks = next;
      return true;
    }
    function registerPack(pack) {
      var packId = pack && (typeof pack.packId === "string" && pack.packId
        ? pack.packId
        : (pack.manifest && typeof pack.manifest.packId === "string" ? pack.manifest.packId : ""));
      if (!packId || !/^[a-z0-9][a-z0-9_-]{1,31}$/.test(packId)) {
        throw new Error("registerPack requires a valid packId");
      }
      if (registeredPacks[packId]) {
        unregisterPack(packId);
      }

      var prefix = "pack." + packId + ".";
      var voiceKey = "pack:" + packId;

      var rawBehaviors = normalizeBehaviors(pack.behaviors);
      var scopedBehaviors = [];
      for (var i = 0; i < rawBehaviors.length; i++) {
        var b = rawBehaviors[i];
        if (!b || !b.id) continue;
        var clone = Object.assign({}, b);
        clone.id = prefix + b.id; // always prefix: no collision with builtin ids
        clone._packId = packId; // gate checks petId; condition AST untouched
        scopedBehaviors.push(clone);
      }
      registeredPacks[packId] = scopedBehaviors;
      allBehaviorsCache = null;

      var scenes = nullMap();
      if (pack.dialogues && typeof pack.dialogues === "object") {
        var rawScenes = pack.dialogues.scenes && typeof pack.dialogues.scenes === "object"
          ? pack.dialogues.scenes : pack.dialogues;
        var sceneKeys = Object.keys(rawScenes);
        for (var si = 0; si < sceneKeys.length; si++) {
          var rawLines = rawScenes[sceneKeys[si]];
          if (!Array.isArray(rawLines)) continue;
          // Namespace line ids so daily caps / recency never leak across packs
          scenes[sceneKeys[si]] = rawLines.map(function (line) {
            if (!line || line.id == null) return line;
            return Object.assign({}, line, { id: "pack:" + packId + ":" + line.id });
          });
        }
      }
      dialoguePacks[voiceKey] = { petId: voiceKey, scenes: scenes };
    }

    function unregisterPack(packId) {
      if (typeof packId !== "string" || !packId) return;
      delete registeredPacks[packId];
      delete dialoguePacks["pack:" + packId];
      allBehaviorsCache = null;
      var scrubPrefix = "pack." + packId + ".";
      recentBehaviors = recentBehaviors.filter(function (r) {
        return r.id.indexOf(scrubPrefix) !== 0;
      });
      Object.keys(lastBehaviorMs).forEach(function (id) {
        if (id.indexOf(scrubPrefix) === 0) delete lastBehaviorMs[id];
      });
      var prefix = "pack." + packId + ".";
      if (deferred && deferred.behaviorId && deferred.behaviorId.indexOf(prefix) === 0) {
        deferred = null;
      }
    }

    function exportPersistedState(nowMs) {
      if (typeof nowMs === "number" && Number.isFinite(nowMs)) ensureDate(resolveNow(nowMs));
      return {
        dateKey: state.dateKey,
        dailyBehaviorCounts: Object.assign({}, state.dailyBehaviorCounts),
        dailyLineCounts: Object.assign({}, state.dailyLineCounts),
        lastChimeHourKey: state.lastChimeHourKey,
        lastActiveMs: state.lastActiveMs
      };
    }

    function isDirty() {
      return dirty;
    }

    function markClean() {
      dirty = false;
    }

    function getDebugState() {
      return {
        behaviorCount: getAllBehaviors().length,
        registeredPacks: Object.keys(registeredPacks),
        dateKey: state.dateKey,
        dailyBehaviorCounts: Object.assign({}, state.dailyBehaviorCounts),
        dailyLineCounts: Object.assign({}, state.dailyLineCounts),
        lastChimeHourKey: state.lastChimeHourKey,
        lastActiveMs: state.lastActiveMs,
        lastAutonomousMs: lastAutonomousMs,
        lastSpeechMs: lastSpeechMs,
        lastBehaviorMs: Object.assign({}, lastBehaviorMs),
        lastCategoryMs: Object.assign({}, lastCategoryMs),
        recentBehaviors: recentBehaviors.map(function (r) { return r.id; }),
        recentLines: recentLines.slice(),
        deferred: deferred ? Object.assign({}, deferred) : null,
        dirty: dirty,
        dslAvailable: !!dsl
      };
    }

    return {
      tick: tick,
      dispatchEvent: dispatchEvent,
      dispatchInteraction: dispatchInteraction,
      registerPack: registerPack,
      setDialoguePacks: setDialoguePacks,
      unregisterPack: unregisterPack,
      exportPersistedState: exportPersistedState,
      isDirty: isDirty,
      markClean: markClean,
      getDebugState: getDebugState
    };
  }

  return {
    createBehaviorEngine: createBehaviorEngine,
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    CATEGORY_COOLDOWNS_MS: CATEGORY_COOLDOWNS_MS,
    effectiveWeight: effectiveWeight,
    pickWeighted: pickWeighted,
    bubbleDurationFor: bubbleDurationFor,
    charWidth: charWidth
  };
});
