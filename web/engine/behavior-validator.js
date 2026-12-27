/**
 * behavior-validator.js
 *
 * Pure JS, zero-dependency UMD validator for desktop pet behaviors, dialogue
 * pools, and third-party behavior packs.
 *
 * Design notes:
 * - Exports via CommonJS (`module.exports`) and browser global (`root.PetApp.behaviorValidator`).
 * - Delegates `conditions` validation to `condition-dsl.js` (`require("./condition-dsl.js")`
 *   in Node or `root.PetApp.conditionDsl` in browser) when available; otherwise falls back to
 *   minimal structural checks (plain object, forbidden keys, and nesting depth <= 8).
 * - Never throws on malformed input (including cyclic graphs or throwing getters); returns
 *   structured `{ valid, errors, warnings, stats }` results with `{ code, path, message }` items.
 * - Guards against prototype pollution by walking objects exclusively via `Object.keys` with a
 *   depth cap of 12 and ancestor cycle detection, rejecting `__proto__`, `constructor`, and
 *   `prototype` anywhere in the payload.
 */
(function (root, factory) {
  let dsl = (root && root.PetApp && root.PetApp.conditionDsl) || null;
  if (!dsl && typeof module === 'object' && module.exports) {
    try { dsl = require('./condition-dsl.js'); } catch (_) { dsl = null; }
  }
  const api = factory(root, dsl);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.behaviorValidator = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root, initialDsl) {
  'use strict';

  const TAIL_MOODS = Object.freeze([
    'neutral', 'happy', 'curious', 'tucked', 'sleepy', 'playful'
  ]);

  const CATEGORIES = Object.freeze([
    'idle_motion', 'spatial_play', 'idle_talk', 'time_chime',
    'tool_reaction', 'direct_interact', 'reunion'
  ]);

  const PRIORITIES = Object.freeze(['P0', 'P1', 'P1.5', 'P2', 'P3']);

  const KNOWN_ACTION_REFS = Object.freeze([
    'none',
    'idle:sky', 'idle:scratch', 'idle:yawn', 'idle:tailPlay', 'idle:countStars', 'idle:sitEdge',
    'spatial:sitEdge', 'spatial:climb', 'spatial:hang', 'spatial:tumbleweed',
    'emote:salute', 'emote:dance', 'emote:nod',
    'action:nap_enter', 'action:petted', 'action:poke', 'action:pickup'
  ]);

  const TAIL_MOOD_SET = new Set(TAIL_MOODS);
  const CATEGORY_SET = new Set(CATEGORIES);
  const PRIORITY_SET = new Set(PRIORITIES);
  const PRIVILEGED_PRIORITIES = new Set(['P0', 'P1.5']);
  const TRIGGER_TYPES = new Set(['idle', 'event', 'time', 'interaction']);
  const INTERACTION_ACTIONS = new Set(['pet', 'poke', 'pickup', 'drop', 'stare_long']);
  const FOCUS_POLICIES = new Set(['block', 'silent_only', 'allow']);
  const SPEECH_POLICIES = new Set(['normal', 'force_reply', 'silent']);
  const INTERRUPTIBLE_BY = new Set(['higher_only', 'same_or_higher', 'p0_only']);
  const ON_INTERRUPT = new Set(['abort', 'finish_step', 'defer_once']);
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  const KNOWN_BEHAVIOR_KEYS = new Set([
    'id', 'trigger', 'category', 'priority', 'weight', 'cooldownMs',
    'categoryCooldownMs', 'dailyCap', 'focusPolicy', 'speechChance',
    'speechPolicy', 'tailMood', 'actionRef', 'dialoguePool', 'conditions', 'interrupt',
    'quietSafe', 'durationMs', 'bubbleDurationMs'
  ]);

  const DEFAULT_ANTI_PUNISH_WORDS = Object.freeze([
    '废物', '懒鬼', '扣分', '扣血', '饿死', '惩罚', '没用'
  ]);

  const RE_BEHAVIOR_ID = /^[a-z][a-z0-9_.-]{2,63}$/;
  const RE_EVENT_NAME = /^[a-z][a-z0-9_.-]{2,47}$/;
  const RE_ACTION_REF = /^(none|(idle|action|spatial|emote):[a-zA-Z0-9_]+)$/;
  const RE_DIALOGUE_POOL = /^[a-z][a-z0-9_]{1,31}$/;
  const RE_LINE_ID = /^[a-z0-9][a-z0-9_.-]{2,47}$/;
  const RE_PACK_ID = /^[a-z0-9][a-z0-9_-]{1,31}$/;

  const RE_XSS_TAG = /[<>]/; // dialogue text never needs angle brackets
  const RE_XSS_JS = /javascript:/i;
  const RE_XSS_EVENT = /\bon\w+\s*=/i;
  const RE_STRIP_PUNCT_WS = /[\s\u0021-\u002F\u003A-\u0040\u005B-\u0060\u007B-\u007E\u00A0-\u00BF\u2000-\u206F\u3000-\u303F\uFE10-\uFE1F\uFE30-\uFE6F\uFF00-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]+/g;

  const MAX_WALK_DEPTH = 12;
  const MAX_WALK_NODES = 50000;
  const MAX_FALLBACK_COND_DEPTH = 8;
  const MAX_SCENE_COMPARISONS = 800;

  function issue(code, path, message) {
    return { code: String(code), path: String(path || ''), message: String(message) };
  }

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && Object.prototype.toString.call(v) === '[object Object]';
  }

  function isIntInRange(v, min, max) {
    return Number.isInteger(v) && v >= min && v <= max;
  }

  function toSet(input) {
    if (input instanceof Set) return input;
    if (Array.isArray(input)) return new Set(input);
    return null;
  }

  function prefixPath(prefix, path) {
    if (!path) return prefix;
    if (!prefix) return path;
    return path.charAt(0) === '[' ? (prefix + path) : (prefix + '.' + path);
  }

  function getDslValidate() {
    if (initialDsl && typeof initialDsl.validateCondition === 'function') {
      return initialDsl.validateCondition;
    }
    if (root && root.PetApp && root.PetApp.conditionDsl &&
        typeof root.PetApp.conditionDsl.validateCondition === 'function') {
      return root.PetApp.conditionDsl.validateCondition;
    }
    return null;
  }

  // Safely walks objects/arrays with Object.keys only, capping depth and guarding cycles.
  function scanForbiddenKeys(value, basePath, errors, skipTopKeys) {
    const ancestors = new Set();
    let visited = 0;

    let capReported = false;
    function walk(val, path, depth) {
      if (val === null || typeof val !== 'object') return;
      if (visited >= MAX_WALK_NODES) {
        if (!capReported) {
          capReported = true;
          errors.push(issue('MAX_NODES', path, 'Payload exceeds ' + MAX_WALK_NODES + ' nodes'));
        }
        return;
      }
      visited += 1;

      if (depth > MAX_WALK_DEPTH) {
        errors.push(issue('MAX_DEPTH', path, 'Object nesting exceeds maximum depth of ' + MAX_WALK_DEPTH));
        return;
      }
      if (ancestors.has(val)) {
        errors.push(issue('CIRCULAR_REF', path, 'Circular reference detected'));
        return;
      }

      ancestors.add(val);
      const isArr = Array.isArray(val);
      const keys = Object.getOwnPropertyNames(val);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (depth === 0 && skipTopKeys && skipTopKeys.has(k)) continue;
        const childPath = isArr && /^\d+$/.test(k)
          ? (path + '[' + k + ']')
          : (path ? (path + '.' + k) : k);
        if (FORBIDDEN_KEYS.has(k)) {
          errors.push(issue('FORBIDDEN_KEY', childPath, 'Forbidden key "' + k + '" is not allowed'));
          continue;
        }
        walk(val[k], childPath, depth + 1);
      }
      ancestors.delete(val);
    }

    walk(value, basePath || '', 0);
  }

  // Fallback condition check used only when condition-dsl.js is unavailable.
  // shortcut: validates structure/forbidden keys/depth only; full operator & field checks require condition-dsl.js.
  function fallbackValidateCondition(cond, basePath, errors) {
    if (!isPlainObject(cond)) {
      errors.push(issue('DSL_INVALID_TYPE', basePath, 'Condition must be a plain object'));
      return;
    }
    const ancestors = new Set();
    function walk(val, path, depth) {
      if (val === null || typeof val !== 'object') return;
      if (depth > MAX_FALLBACK_COND_DEPTH) {
        errors.push(issue('DSL_MAX_DEPTH', path, 'Condition nesting exceeds fallback depth cap of ' + MAX_FALLBACK_COND_DEPTH));
        return;
      }
      if (ancestors.has(val)) {
        errors.push(issue('DSL_CIRCULAR_REF', path, 'Circular reference in condition'));
        return;
      }
      ancestors.add(val);
      const keys = Object.keys(val);
      const isArr = Array.isArray(val);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const childPath = isArr && /^\d+$/.test(k) ? (path + '[' + k + ']') : (path + '.' + k);
        if (FORBIDDEN_KEYS.has(k)) {
          errors.push(issue('DSL_FORBIDDEN_KEY', childPath, 'Forbidden key "' + k + '" in condition'));
          continue;
        }
        walk(val[k], childPath, depth + 1);
      }
      ancestors.delete(val);
    }
    walk(cond, basePath, 0);
  }

  function checkConditions(cond, basePath, errors) {
    const dslFn = getDslValidate();
    if (!dslFn) {
      fallbackValidateCondition(cond, basePath, errors);
      return;
    }
    let res;
    try {
      res = dslFn(cond);
    } catch (err) {
      errors.push(issue('DSL_EXCEPTION', basePath, 'Condition validator threw: ' + (err && err.message ? err.message : String(err))));
      return;
    }
    const rawErrors = Array.isArray(res)
      ? res
      : (res && Array.isArray(res.errors) ? res.errors : []);

    if (rawErrors.length > 0) {
      for (let i = 0; i < rawErrors.length; i++) {
        const e = rawErrors[i];
        if (typeof e === 'string') {
          errors.push(issue('DSL_INVALID', basePath, e));
        } else if (e && typeof e === 'object') {
          const rawCode = e.code ? String(e.code) : 'INVALID';
          const code = rawCode.indexOf('DSL_') === 0 ? rawCode : ('DSL_' + rawCode);
          const subPath = e.path ? String(e.path).replace(/^\$\.?/, '') : '';
          errors.push(issue(code, prefixPath(basePath, subPath), e.message || 'Invalid condition'));
        } else {
          errors.push(issue('DSL_INVALID', basePath, 'Invalid condition'));
        }
      }
    } else if (res && (res.valid === false || res.ok === false)) {
      errors.push(issue('DSL_INVALID', basePath, 'Invalid condition'));
    }
  }

  function isFullwidthOrCjk(cp) {
    return (
      (cp >= 0x1100 && cp <= 0x115F) ||
      (cp >= 0x2E80 && cp <= 0x9FFF) ||
      (cp >= 0xAC00 && cp <= 0xD7A3) ||
      (cp >= 0xF900 && cp <= 0xFAFF) ||
      (cp >= 0xFE10 && cp <= 0xFE1F) ||
      (cp >= 0xFE30 && cp <= 0xFE6F) ||
      (cp >= 0xFF00 && cp <= 0xFF60) ||
      (cp >= 0xFFE0 && cp <= 0xFFE6) ||
      (cp >= 0x2600 && cp <= 0x27BF) ||
      (cp >= 0x1F300 && cp <= 0x1FAFF) ||
      (cp >= 0x20000 && cp <= 0x3FFFD)
    );
  }

  function charWidth(text) {
    if (typeof text !== 'string' || text.length === 0) return 0;
    try {
      let halfUnits = 0;
      for (let i = 0; i < text.length; i++) {
        const cp = text.codePointAt(i);
        if (cp > 0xFFFF) i += 1;
        halfUnits += isFullwidthOrCjk(cp) ? 2 : 1;
      }
      return halfUnits / 2;
    } catch (_) {
      return 0;
    }
  }

  function normalizeText(text) {
    return text.toLowerCase().replace(RE_STRIP_PUNCT_WS, '');
  }

  function makeBigrams(norm) {
    const chars = Array.from(norm);
    const set = new Set();
    for (let i = 0; i < chars.length - 1; i++) {
      set.add(chars[i] + chars[i + 1]);
    }
    return set;
  }

  function jaccardSimilarity(a, b) {
    if (a.size === 0 || b.size === 0) return 0;
    const small = a.size <= b.size ? a : b;
    const large = a.size <= b.size ? b : a;
    let inter = 0;
    small.forEach(function (g) {
      if (large.has(g)) inter += 1;
    });
    const union = a.size + b.size - inter;
    return union === 0 ? 0 : (inter / union);
  }

  function validateTrigger(trigger, path, errors) {
    if (!isPlainObject(trigger)) {
      errors.push(issue('INVALID_TRIGGER', path, 'trigger must be a plain object'));
      return;
    }
    if (typeof trigger.type !== 'string' || !TRIGGER_TYPES.has(trigger.type)) {
      errors.push(issue('INVALID_TRIGGER_TYPE', path + '.type', 'trigger.type must be idle, event, time, or interaction'));
      return;
    }
    if (trigger.type === 'event') {
      if (typeof trigger.eventName !== 'string' || !RE_EVENT_NAME.test(trigger.eventName)) {
        errors.push(issue('INVALID_EVENT_NAME', path + '.eventName', 'eventName must match ^[a-z][a-z0-9_.-]{2,47}$'));
      }
    } else if (trigger.type === 'time') {
      if (!isIntInRange(trigger.minute, 0, 59)) {
        errors.push(issue('INVALID_TRIGGER_MINUTE', path + '.minute', 'time trigger minute must be an integer 0..59'));
      }
      if (trigger.hours !== undefined) {
        if (!Array.isArray(trigger.hours) || trigger.hours.length === 0) {
          errors.push(issue('INVALID_TRIGGER_HOURS', path + '.hours', 'time trigger hours must be a non-empty array of integers 0..23'));
        } else {
          for (let i = 0; i < trigger.hours.length; i++) {
            if (!isIntInRange(trigger.hours[i], 0, 23)) {
              errors.push(issue('INVALID_TRIGGER_HOURS', path + '.hours[' + i + ']', 'hour must be an integer 0..23'));
            }
          }
        }
      }
    } else if (trigger.type === 'interaction') {
      if (typeof trigger.action !== 'string' || !INTERACTION_ACTIONS.has(trigger.action)) {
        errors.push(issue('INVALID_INTERACTION_ACTION', path + '.action', 'interaction action must be pet, poke, pickup, drop, or stare_long'));
      }
    }
  }

  function validateBehaviors(data, opts) {
    const errors = [];
    const warnings = [];
    try {
      const options = isPlainObject(opts) ? opts : {};
      const mode = options.mode === 'third_party' ? 'third_party' : 'builtin';
      const knownActions = toSet(options.knownActions);
      const knownPools = toSet(options.knownPools);

      const isBareArray = Array.isArray(data);
      if (!isBareArray && !isPlainObject(data)) {
        errors.push(issue('INVALID_ROOT', '', 'Behaviors input must be an object or array'));
        return { valid: false, errors: errors, warnings: warnings, stats: { behaviorCount: 0 } };
      }

      scanForbiddenKeys(data, '', errors);

      let list;
      let listPath;
      if (isBareArray) {
        list = data;
        listPath = '';
      } else {
        if (data.schemaVersion !== '1.0') {
          errors.push(issue('INVALID_SCHEMA_VERSION', 'schemaVersion', 'schemaVersion must be "1.0"'));
        }
        if (!Array.isArray(data.behaviors)) {
          errors.push(issue('INVALID_BEHAVIORS', 'behaviors', 'behaviors must be an array'));
          return { valid: false, errors: errors, warnings: warnings, stats: { behaviorCount: 0 } };
        }
        list = data.behaviors;
        listPath = 'behaviors';
      }

      const count = list.length;
      if (count < 1 || count > 200) {
        errors.push(issue('INVALID_BEHAVIOR_COUNT', listPath, 'behaviors array must contain 1..200 items (got ' + count + ')'));
      }

      const seenIds = new Set();
      const limit = Math.min(count, 250);

      for (let i = 0; i < limit; i++) {
        const b = list[i];
        const bp = listPath + '[' + i + ']';
        if (!isPlainObject(b)) {
          errors.push(issue('INVALID_BEHAVIOR', bp, 'Behavior entry must be a plain object'));
          continue;
        }

        const keys = Object.keys(b);
        for (let k = 0; k < keys.length; k++) {
          const key = keys[k];
          if (!KNOWN_BEHAVIOR_KEYS.has(key) && !FORBIDDEN_KEYS.has(key)) {
            warnings.push(issue('UNKNOWN_KEY', bp + '.' + key, 'Unknown behavior key "' + key + '"'));
          }
        }

        if (typeof b.id !== 'string' || !RE_BEHAVIOR_ID.test(b.id)) {
          errors.push(issue('INVALID_ID', bp + '.id', 'id must match ^[a-z][a-z0-9_.-]{2,63}$'));
        } else if (seenIds.has(b.id)) {
          errors.push(issue('DUP_ID', bp + '.id', 'Duplicate behavior id "' + b.id + '"'));
        } else {
          seenIds.add(b.id);
        }

        validateTrigger(b.trigger, bp + '.trigger', errors);

        if (typeof b.category !== 'string' || !CATEGORY_SET.has(b.category)) {
          errors.push(issue('INVALID_CATEGORY', bp + '.category', 'category must be one of: ' + CATEGORIES.join(', ')));
        }

        if (typeof b.priority !== 'string' || !PRIORITY_SET.has(b.priority)) {
          errors.push(issue('INVALID_PRIORITY', bp + '.priority', 'priority must be one of: ' + PRIORITIES.join(', ')));
        } else if (mode === 'third_party' && PRIVILEGED_PRIORITIES.has(b.priority)) {
          errors.push(issue('PRIVILEGED_PRIORITY', bp + '.priority', 'Priority "' + b.priority + '" is reserved for builtin behaviors'));
        }

        if (!isIntInRange(b.weight, 0, 1000)) {
          errors.push(issue('INVALID_WEIGHT', bp + '.weight', 'weight must be an integer 0..1000'));
        }

        if (!isIntInRange(b.cooldownMs, 1000, 86400000)) {
          errors.push(issue('INVALID_COOLDOWN', bp + '.cooldownMs', 'cooldownMs must be an integer 1000..86400000'));
        }

        if (b.categoryCooldownMs !== undefined && !isIntInRange(b.categoryCooldownMs, 500, 86400000)) {
          errors.push(issue('INVALID_CATEGORY_COOLDOWN', bp + '.categoryCooldownMs', 'categoryCooldownMs must be an integer 500..86400000'));
        }

        if (b.dailyCap !== undefined && !isIntInRange(b.dailyCap, 1, 200)) {
          errors.push(issue('INVALID_DAILY_CAP', bp + '.dailyCap', 'dailyCap must be an integer 1..200'));
        }

        if (b.focusPolicy !== undefined && (typeof b.focusPolicy !== 'string' || !FOCUS_POLICIES.has(b.focusPolicy))) {
          errors.push(issue('INVALID_FOCUS_POLICY', bp + '.focusPolicy', 'focusPolicy must be block, silent_only, or allow'));
        }

        if (b.speechChance !== undefined && (typeof b.speechChance !== 'number' || !Number.isFinite(b.speechChance) || b.speechChance < 0 || b.speechChance > 1)) {
          errors.push(issue('INVALID_SPEECH_CHANCE', bp + '.speechChance', 'speechChance must be a number in 0..1'));
        }

        if (b.speechPolicy !== undefined && (typeof b.speechPolicy !== 'string' || !SPEECH_POLICIES.has(b.speechPolicy))) {
          errors.push(issue('INVALID_SPEECH_POLICY', bp + '.speechPolicy', 'speechPolicy must be normal, force_reply, or silent'));
        }

        if (b.quietSafe !== undefined && typeof b.quietSafe !== 'boolean') {
          errors.push(issue('INVALID_QUIET_SAFE', bp + '.quietSafe', 'quietSafe must be a boolean'));
        }
        if (b.durationMs !== undefined && !isIntInRange(b.durationMs, 500, 30000)) {
          errors.push(issue('INVALID_DURATION', bp + '.durationMs', 'durationMs must be an integer 500..30000'));
        }
        if (b.bubbleDurationMs !== undefined && !isIntInRange(b.bubbleDurationMs, 1500, 8000)) {
          errors.push(issue('INVALID_BUBBLE_DURATION', bp + '.bubbleDurationMs', 'bubbleDurationMs must be an integer 1500..8000'));
        }
        if (b.tailMood !== undefined && (typeof b.tailMood !== 'string' || !TAIL_MOOD_SET.has(b.tailMood))) {
          errors.push(issue('INVALID_TAIL_MOOD', bp + '.tailMood', 'tailMood must be one of: ' + TAIL_MOODS.join(', ')));
        }

        if (typeof b.actionRef !== 'string' || !RE_ACTION_REF.test(b.actionRef)) {
          errors.push(issue('INVALID_ACTION_REF', bp + '.actionRef', 'actionRef must match ^(none|(idle|action|spatial|emote):[a-zA-Z0-9_]+)$'));
        } else if (knownActions && !knownActions.has(b.actionRef)) {
          const item = issue('UNKNOWN_ACTION', bp + '.actionRef', 'Unknown actionRef "' + b.actionRef + '"');
          if (mode === 'third_party') warnings.push(item);
          else errors.push(item);
        }

        if (b.dialoguePool !== null) {
          if (typeof b.dialoguePool !== 'string' || !RE_DIALOGUE_POOL.test(b.dialoguePool)) {
            errors.push(issue('INVALID_DIALOGUE_POOL', bp + '.dialoguePool', 'dialoguePool must be null or match ^[a-z][a-z0-9_]{1,31}$'));
          } else if (knownPools && !knownPools.has(b.dialoguePool)) {
            errors.push(issue('UNKNOWN_POOL', bp + '.dialoguePool', 'Unknown dialoguePool "' + b.dialoguePool + '"'));
          }
        }

        if (b.conditions !== undefined && b.conditions !== null) {
          checkConditions(b.conditions, bp + '.conditions', errors);
        }

        if (!isPlainObject(b.interrupt)) {
          errors.push(issue('INVALID_INTERRUPT', bp + '.interrupt', 'interrupt is required and must be a plain object'));
        } else {
          if (typeof b.interrupt.interruptibleBy !== 'string' || !INTERRUPTIBLE_BY.has(b.interrupt.interruptibleBy)) {
            errors.push(issue('INVALID_INTERRUPTIBLE_BY', bp + '.interrupt.interruptibleBy', 'interruptibleBy must be higher_only, same_or_higher, or p0_only'));
          }
          if (typeof b.interrupt.onInterrupt !== 'string' || !ON_INTERRUPT.has(b.interrupt.onInterrupt)) {
            errors.push(issue('INVALID_ON_INTERRUPT', bp + '.interrupt.onInterrupt', 'onInterrupt must be abort, finish_step, or defer_once'));
          } else if (b.interrupt.onInterrupt === 'defer_once' && b.priority !== 'P2') {
            errors.push(issue('INVALID_DEFER_ONCE', bp + '.interrupt.onInterrupt', 'onInterrupt "defer_once" is only allowed for priority P2'));
          }
        }
      }

      return {
        valid: errors.length === 0,
        errors: errors,
        warnings: warnings,
        stats: { behaviorCount: count }
      };
    } catch (err) {
      errors.push(issue('INTERNAL_ERROR', '', 'Unexpected error validating behaviors: ' + (err && err.message ? err.message : String(err))));
      return { valid: false, errors: errors, warnings: warnings, stats: { behaviorCount: 0 } };
    }
  }

  function normalizeWordList(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (let i = 0; i < list.length; i++) {
      if (typeof list[i] === 'string' && list[i].length > 0) {
        out.push({ raw: list[i], lower: list[i].toLowerCase() });
      }
    }
    return out;
  }

  function validateDialogues(data, opts) {
    const errors = [];
    const warnings = [];
    try {
      const options = isPlainObject(opts) ? opts : {};
      const forbiddenWords = normalizeWordList(options.forbiddenWords);
      const antiPunishWords = normalizeWordList(
        options.antiPunishWords !== undefined ? options.antiPunishWords : DEFAULT_ANTI_PUNISH_WORDS
      );

      if (!isPlainObject(data)) {
        errors.push(issue('INVALID_ROOT', '', 'Dialogues input must be a plain object'));
        return { valid: false, errors: errors, warnings: warnings, stats: { sceneCount: 0, lineCount: 0 } };
      }

      scanForbiddenKeys(data, '', errors);

      if (data.schemaVersion !== '1.0') {
        errors.push(issue('INVALID_SCHEMA_VERSION', 'schemaVersion', 'schemaVersion must be "1.0"'));
      }
      if (data.petId !== undefined && (typeof data.petId !== 'string' || data.petId.length === 0)) {
        errors.push(issue('INVALID_PET_ID', 'petId', 'petId must be a non-empty string when present'));
      }

      if (!isPlainObject(data.scenes)) {
        errors.push(issue('INVALID_SCENES', 'scenes', 'scenes must be a plain object'));
        return { valid: false, errors: errors, warnings: warnings, stats: { sceneCount: 0, lineCount: 0 } };
      }

      const sceneIds = Object.keys(data.scenes).filter(function (k) { return !FORBIDDEN_KEYS.has(k); });
      const sceneCount = sceneIds.length;
      if (sceneCount < 1 || sceneCount > 40) {
        errors.push(issue('INVALID_SCENE_COUNT', 'scenes', 'scenes must contain 1..40 entries (got ' + sceneCount + ')'));
      }

      const seenLineIds = new Set();
      const seenNormalized = new Map();
      let totalLines = 0;

      for (let s = 0; s < sceneIds.length; s++) {
        const sceneId = sceneIds[s];
        const sp = 'scenes.' + sceneId;
        if (!/^[a-z][a-z0-9_]{1,31}$/.test(sceneId)) {
          errors.push(issue('INVALID_SCENE_ID', sp, 'Scene id must match ^[a-z][a-z0-9_]{1,31}$'));
        }
        const lines = data.scenes[sceneId];
        if (!Array.isArray(lines)) {
          errors.push(issue('INVALID_SCENE', sp, 'Scene "' + sceneId + '" must be an array of lines'));
          continue;
        }
        if (lines.length < 1 || lines.length > 40) {
          errors.push(issue('INVALID_SCENE_LINE_COUNT', sp, 'Scene "' + sceneId + '" must contain 1..40 lines (got ' + lines.length + ')'));
        }
        totalLines += lines.length;

        const sceneEntries = [];
        let comparisons = 0;
        const lineLimit = Math.min(lines.length, 650);

        for (let i = 0; i < lineLimit; i++) {
          const line = lines[i];
          const lp = sp + '[' + i + ']';
          if (!isPlainObject(line)) {
            errors.push(issue('INVALID_LINE', lp, 'Dialogue line must be a plain object'));
            continue;
          }

          if (typeof line.id !== 'string' || !RE_LINE_ID.test(line.id)) {
            errors.push(issue('INVALID_LINE_ID', lp + '.id', 'Line id must match ^[a-z0-9][a-z0-9_.-]{2,47}$'));
          } else if (seenLineIds.has(line.id)) {
            errors.push(issue('DUP_LINE_ID', lp + '.id', 'Duplicate line id "' + line.id + '"'));
          } else {
            seenLineIds.add(line.id);
          }

          if (typeof line.text !== 'string') {
            errors.push(issue('INVALID_TEXT', lp + '.text', 'text must be a string'));
          } else {
            const text = line.text;
            const width = charWidth(text);
            if (width < 2 || width > 28) {
              errors.push(issue('INVALID_TEXT_LENGTH', lp + '.text', 'text charWidth must be 2..28 (got ' + width + ')'));
            } else if (width > 22) {
              warnings.push(issue('LONG_LINE', lp + '.text', 'text charWidth exceeds 22 (' + width + ')'));
            }

            if (RE_XSS_TAG.test(text) || RE_XSS_JS.test(text) || RE_XSS_EVENT.test(text)) {
              errors.push(issue('XSS', lp + '.text', 'text contains disallowed HTML/script pattern'));
            }

            const lower = text.toLowerCase();
            for (let f = 0; f < forbiddenWords.length; f++) {
              if (lower.indexOf(forbiddenWords[f].lower) !== -1) {
                errors.push(issue('FORBIDDEN_WORD', lp + '.text', 'text contains forbidden word "' + forbiddenWords[f].raw + '"'));
                break;
              }
            }
            for (let a = 0; a < antiPunishWords.length; a++) {
              if (lower.indexOf(antiPunishWords[a].lower) !== -1) {
                warnings.push(issue('ANTI_PUNISH', lp + '.text', 'text contains punitive wording "' + antiPunishWords[a].raw + '"'));
                break;
              }
            }

            const norm = normalizeText(text);
            if (norm.length > 0) {
              if (seenNormalized.has(norm)) {
                errors.push(issue('DUP_LINE', lp + '.text', 'Duplicate line text (matches ' + seenNormalized.get(norm) + ')'));
              } else {
                seenNormalized.set(norm, lp);
              }

              const bigrams = makeBigrams(norm);
              if (bigrams.size > 0 && comparisons < MAX_SCENE_COMPARISONS) {
                for (let prev = 0; prev < sceneEntries.length && comparisons < MAX_SCENE_COMPARISONS; prev++) {
                  const other = sceneEntries[prev];
                  if (other.norm === norm) continue;
                  comparisons += 1;
                  const sim = jaccardSimilarity(bigrams, other.bigrams);
                  if (sim >= 0.75) {
                    warnings.push(issue(
                      'NEAR_DUP',
                      lp + '.text',
                      'Near-duplicate line within scene "' + sceneId + '" (2-gram Jaccard ' + sim.toFixed(2) + ' vs ' + other.path + ')'
                    ));
                    break;
                  }
                }
              }
              sceneEntries.push({ norm: norm, bigrams: bigrams, path: lp });
            }
          }

          if (!isIntInRange(line.dailyCap, 1, 20)) {
            errors.push(issue('INVALID_DAILY_CAP', lp + '.dailyCap', 'dailyCap must be an integer 1..20'));
          }

          if (line.weight !== undefined && !isIntInRange(line.weight, 1, 500)) {
            errors.push(issue('INVALID_WEIGHT', lp + '.weight', 'weight must be an integer 1..500'));
          }

          if (line.conditions !== undefined && line.conditions !== null) {
            checkConditions(line.conditions, lp + '.conditions', errors);
          }
        }
      }

      if (totalLines > 600) {
        errors.push(issue('MAX_TOTAL_LINES', 'scenes', 'Total dialogue lines exceed 600 (got ' + totalLines + ')'));
      }

      return {
        valid: errors.length === 0,
        errors: errors,
        warnings: warnings,
        stats: { sceneCount: sceneCount, lineCount: totalLines }
      };
    } catch (err) {
      errors.push(issue('INTERNAL_ERROR', '', 'Unexpected error validating dialogues: ' + (err && err.message ? err.message : String(err))));
      return { valid: false, errors: errors, warnings: warnings, stats: { sceneCount: 0, lineCount: 0 } };
    }
  }

  function validatePack(pack, hostCaps) {
    const errors = [];
    const warnings = [];
    let behaviorCount = 0;
    let sceneCount = 0;
    let lineCount = 0;

    try {
      if (!isPlainObject(pack)) {
        errors.push(issue('INVALID_PACK', '', 'Pack must be a plain object'));
        return {
          valid: false,
          errors: errors,
          warnings: warnings,
          stats: { behaviorCount: 0, sceneCount: 0, lineCount: 0 }
        };
      }

      const caps = isPlainObject(hostCaps) ? hostCaps : {};
      // Skip behaviors/dialogues subtrees here because their validators scan them directly.
      const delegatedKeys = new Set();
      if (pack.behaviors !== undefined && pack.behaviors !== null) delegatedKeys.add('behaviors');
      if (pack.dialogues !== undefined && pack.dialogues !== null) delegatedKeys.add('dialogues');
      scanForbiddenKeys(pack, '', errors, delegatedKeys);

      if (!isPlainObject(pack.manifest)) {
        errors.push(issue('INVALID_MANIFEST', 'manifest', 'manifest is required and must be a plain object'));
      } else {
        if (typeof pack.manifest.packId !== 'string' || !RE_PACK_ID.test(pack.manifest.packId)) {
          errors.push(issue('INVALID_PACK_ID', 'manifest.packId', 'packId must match ^[a-z0-9][a-z0-9_-]{1,31}$'));
        }
        if (pack.manifest.schemaVersion !== '1.0') {
          errors.push(issue('INVALID_SCHEMA_VERSION', 'manifest.schemaVersion', 'manifest.schemaVersion must be "1.0"'));
        }
      }

      const packSceneNames = new Set();
      if (pack.dialogues !== undefined && pack.dialogues !== null) {
        const dRes = validateDialogues(pack.dialogues, {
          forbiddenWords: hostCaps && hostCaps.forbiddenWords,
          antiPunishWords: hostCaps && hostCaps.antiPunishWords
        });
        for (let i = 0; i < dRes.errors.length; i++) {
          const e = dRes.errors[i];
          errors.push(issue(e.code, prefixPath('dialogues', e.path), e.message));
        }
        for (let i = 0; i < dRes.warnings.length; i++) {
          const w = dRes.warnings[i];
          warnings.push(issue(w.code, prefixPath('dialogues', w.path), w.message));
        }
        sceneCount = dRes.stats.sceneCount;
        lineCount = dRes.stats.lineCount;

        if (isPlainObject(pack.dialogues) && isPlainObject(pack.dialogues.scenes)) {
          const sceneKeys = Object.keys(pack.dialogues.scenes);
          for (let i = 0; i < sceneKeys.length; i++) {
            if (!FORBIDDEN_KEYS.has(sceneKeys[i])) packSceneNames.add(sceneKeys[i]);
          }
        }
      }

      const allKnownPools = new Set();
      const builtinPools = toSet(caps.builtinPools);
      if (builtinPools) {
        builtinPools.forEach(function (p) { allKnownPools.add(p); });
      }
      packSceneNames.forEach(function (s) { allKnownPools.add(s); });

      const referencedPools = new Set();
      if (pack.behaviors !== undefined && pack.behaviors !== null) {
        const bRes = validateBehaviors(pack.behaviors, {
          mode: 'third_party',
          knownActions: caps.knownActions,
          knownPools: allKnownPools
        });
        for (let i = 0; i < bRes.errors.length; i++) {
          const e = bRes.errors[i];
          errors.push(issue(e.code, prefixPath('behaviors', e.path), e.message));
        }
        for (let i = 0; i < bRes.warnings.length; i++) {
          const w = bRes.warnings[i];
          warnings.push(issue(w.code, prefixPath('behaviors', w.path), w.message));
        }
        behaviorCount = bRes.stats.behaviorCount;

        const behaviorList = Array.isArray(pack.behaviors)
          ? pack.behaviors
          : (isPlainObject(pack.behaviors) && Array.isArray(pack.behaviors.behaviors) ? pack.behaviors.behaviors : []);
        for (let i = 0; i < behaviorList.length; i++) {
          const b = behaviorList[i];
          if (isPlainObject(b) && typeof b.dialoguePool === 'string' && b.dialoguePool.length > 0) {
            referencedPools.add(b.dialoguePool);
          }
        }
      }

      packSceneNames.forEach(function (sceneId) {
        if (!referencedPools.has(sceneId)) {
          warnings.push(issue(
            'ORPHAN_POOL',
            'dialogues.scenes.' + sceneId,
            'Dialogue scene "' + sceneId + '" is defined but never referenced by any behavior'
          ));
        }
      });

      return {
        valid: errors.length === 0,
        errors: errors,
        warnings: warnings,
        stats: { behaviorCount: behaviorCount, sceneCount: sceneCount, lineCount: lineCount }
      };
    } catch (err) {
      errors.push(issue('INTERNAL_ERROR', '', 'Unexpected error validating pack: ' + (err && err.message ? err.message : String(err))));
      return {
        valid: false,
        errors: errors,
        warnings: warnings,
        stats: { behaviorCount: behaviorCount, sceneCount: sceneCount, lineCount: lineCount }
      };
    }
  }

  return {
    validateBehaviors: validateBehaviors,
    validateDialogues: validateDialogues,
    validatePack: validatePack,
    charWidth: charWidth,
    TAIL_MOODS: TAIL_MOODS,
    CATEGORIES: CATEGORIES,
    PRIORITIES: PRIORITIES,
    KNOWN_ACTION_REFS: KNOWN_ACTION_REFS
  };
});
