/**
 * pet-pack.js — R8 pet pack format v2 (pure logic, UMD, zero deps).
 *
 * A pack bundles what used to travel separately:
 *   { format: 'dango-pet-pack-v2',
 *     manifest: { packId, name, author, description, version,
 *                 schemaVersion: '1.0', createdAt },
 *     character: { ...custom character payload, sheetDataUrl ... } | null,
 *     dialogues: { schemaVersion: '1.0', scenes: { sceneId: [lines] } } | null,
 *     behaviors: [ behavior, ... ] | null }
 *
 * Legacy imports keep working: 'dango-pet-char-v1' wrappers and bare
 * character objects parse as character-only packs.
 *
 * Security posture (third-party packs are untrusted input):
 * - Hard size caps before parse (pack text, dialogue/behavior subtrees,
 *   share-code length) so a hostile file cannot exhaust memory.
 * - Dialogue/behavior validation is delegated to behavior-validator
 *   validatePack in third_party mode: P0/P1.5 priorities are rejected,
 *   dialogue text rejects angle brackets / javascript: / on*= patterns,
 *   prototype-pollution keys are rejected anywhere in the pack.
 * - Character text fields are cleaned (angle brackets + control chars
 *   stripped) rather than rejected, so a legit line like "<3" survives
 *   as "3" instead of breaking the whole import; rendering is
 *   textContent/canvas everywhere, this is defence in depth.
 * - Anti-spam normalisation: third-party behavior cooldowns are floored
 *   at 15s and daily caps ceilinged, with warnings surfaced to the user
 *   in the install preview. Nothing here executes pack content: no eval,
 *   conditions stay declarative DSL data.
 *
 * Share codes are local-only encoding (no server): 
 *   DANGO1.<base64url(utf8 json)>.<crc32 hex>
 *   DANGO1Z.<base64url(deflate-raw(utf8 json))>.<crc32 hex of json>
 * Compression uses CompressionStream when the host provides it; the
 * plain form always works. Codes suit dialogue/behavior packs; packs
 * carrying a character sheet are usually too large for a paste code and
 * the UI steers those to file export instead.
 */
(function (root, factory) {
  let validator = (root && root.PetApp && root.PetApp.behaviorValidator) || null;
  if (!validator && typeof module === 'object' && module.exports) {
    try { validator = require('./behavior-validator.js'); } catch (_) { validator = null; }
  }
  const api = factory(root, validator);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.petPack = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root, initialValidator) {
  'use strict';

  const FORMAT_V2 = 'dango-pet-pack-v2';
  const FORMAT_V1 = 'dango-pet-char-v1';
  const MAX_PACK_TEXT_BYTES = 4 * 1024 * 1024;
  const MAX_SUBTREE_BYTES = 512 * 1024; // dialogues + behaviors each
  const MAX_SHEET_DATA_URL_LEN = 3 * 1024 * 1024;
  const MAX_SHARE_CODE_CHARS = 200000;
  const SHARE_CODE_SOFT_CHARS = 60000; // above this the UI prefers file export
  const MIN_BEHAVIOR_COOLDOWN_MS = 15000;
  const MAX_BEHAVIOR_DAILY_CAP = 30;
  const MAX_BEHAVIOR_WEIGHT = 200;

  const RE_PACK_ID = /^[a-z0-9][a-z0-9_-]{1,31}$/;
  const RE_VERSION = /^\d+\.\d+\.\d+$/;
  const SHEET_DATA_URL_RE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=\s]+$/i;
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v) &&
      Object.prototype.toString.call(v) === '[object Object]';
  }

  function issue(code, path, message) {
    return { code: String(code), path: String(path || ''), message: String(message) };
  }

  // Strip angle brackets + control chars; used for every free-text field
  // that will be shown in UI/canvas (manifest, character name/lines).
  function cleanText(val, maxLen, fallback) {
    if (typeof val !== 'string') return fallback || '';
    const s = val
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/[<>]/g, '')
      .trim()
      .slice(0, maxLen);
    return s || (fallback || '');
  }

  function cleanTextArray(arr, maxItems, maxLen) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length && out.length < maxItems; i++) {
      const s = cleanText(arr[i], maxLen, '');
      if (s) out.push(s);
    }
    return out;
  }

  function utf8ByteLength(str) {
    // TextEncoder is available in Electron/Chrome/Node 11+; fall back to
    // a conservative estimate (3 bytes/char) when missing.
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    return str.length * 3;
  }

  function jsonByteLength(value) {
    try {
      return utf8ByteLength(JSON.stringify(value) || '');
    } catch (_) {
      return Infinity;
    }
  }

  function slugifyPackId(name, fallbackSeed) {
    const base = String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
    if (RE_PACK_ID.test(base)) return base;
    const seed = String(fallbackSeed || Date.now().toString(36))
      .toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'pack';
    return ('pack-' + seed).slice(0, 32);
  }

  function sanitizeManifest(raw, errors) {
    const m = isPlainObject(raw) ? raw : {};
    const manifest = {
      packId: typeof m.packId === 'string' ? m.packId.trim() : '',
      name: cleanText(m.name, 40, '未命名宠物包'),
      author: cleanText(m.author, 40, ''),
      description: cleanText(m.description, 140, ''),
      version: typeof m.version === 'string' && RE_VERSION.test(m.version.trim())
        ? m.version.trim() : '1.0.0',
      schemaVersion: '1.0',
      createdAt: typeof m.createdAt === 'string' ? m.createdAt.slice(0, 40) : ''
    };
    if (!RE_PACK_ID.test(manifest.packId)) {
      errors.push(issue('INVALID_PACK_ID', 'manifest.packId',
        'packId 须为 2-32 位小写字母/数字/连字符/下划线'));
    }
    if (m.schemaVersion !== undefined && m.schemaVersion !== '1.0') {
      errors.push(issue('INVALID_SCHEMA_VERSION', 'manifest.schemaVersion',
        '不支持的宠物包 schema 版本'));
    }
    return manifest;
  }

  // Structural character check only; pixel-level validation (header dims,
  // MIME match, display-size clamp) stays in characters.sanitizeCustomChar
  // and the host decode/normalize/re-encode pipeline at install time.
  function sanitizeCharacter(raw, errors) {
    if (raw === null || raw === undefined) return null;
    if (!isPlainObject(raw)) {
      errors.push(issue('INVALID_CHARACTER', 'character', 'character 必须是对象'));
      return null;
    }
    const sheet = typeof raw.sheetDataUrl === 'string' ? raw.sheetDataUrl.trim() : '';
    if (!sheet || sheet.length > MAX_SHEET_DATA_URL_LEN || !SHEET_DATA_URL_RE.test(sheet)) {
      errors.push(issue('INVALID_CHARACTER_SHEET', 'character.sheetDataUrl',
        '角色图片仅支持 3MB 以内的 PNG/WebP/JPEG Data URL'));
      return null;
    }
    const out = Object.assign({}, raw);
    out.name = cleanText(raw.name, 30, '自定义伙伴');
    if (raw.shortTitle !== undefined) out.shortTitle = cleanText(raw.shortTitle, 40, '');
    if (raw.greeting !== undefined) out.greeting = cleanText(raw.greeting, 120, '');
    if (raw.pettedLine !== undefined) out.pettedLine = cleanText(raw.pettedLine, 120, '');
    if (raw.chatLines !== undefined) out.chatLines = cleanTextArray(raw.chatLines, 20, 120);
    if (isPlainObject(raw.lines)) {
      const lines = {};
      const g = cleanText(raw.lines.greeting, 120, '');
      if (g) lines.greeting = g;
      const chat = cleanTextArray(raw.lines.chat, 20, 120);
      if (chat.length) lines.chat = chat;
      const focus = cleanTextArray(raw.lines.focus, 10, 120);
      if (focus.length) lines.focus = focus;
      ['petted', 'eat', 'nap', 'wake'].forEach((k) => {
        const v = cleanText(raw.lines[k], 120, '');
        if (v) lines[k] = v;
      });
      out.lines = lines;
    }
    if (Array.isArray(raw.customActions)) {
      out.customActions = raw.customActions.slice(0, 6).map((a) => {
        if (!isPlainObject(a)) return a;
        const copy = Object.assign({}, a);
        copy.label = cleanText(a.label, 40, '');
        copy.line = cleanText(a.line, 120, '');
        return copy;
      });
    }
    // Never let a pack smuggle identity/privilege flags into the registry;
    // sanitizeCustomChar also forces these, belt and braces.
    delete out.isCustom;
    delete out.proOnly;
    delete out.hidden;
    delete out.badge;
    delete out.hasThunderbolt;
    delete out.type;
    delete out.sheetUrl;
    delete out.draw;
    delete out.run;
    return out;
  }

  function normalizeBehaviors(list, warnings) {
    if (!Array.isArray(list)) return list;
    return list.map((b, i) => {
      if (!isPlainObject(b)) return b;
      const copy = Object.assign({}, b);
      if (typeof copy.cooldownMs === 'number' && copy.cooldownMs < MIN_BEHAVIOR_COOLDOWN_MS) {
        warnings.push(issue('COOLDOWN_FLOORED', 'behaviors[' + i + '].cooldownMs',
          '第三方行为冷却下限 15 秒，已自动抬升'));
        copy.cooldownMs = MIN_BEHAVIOR_COOLDOWN_MS;
      }
      if (typeof copy.dailyCap === 'number' && copy.dailyCap > MAX_BEHAVIOR_DAILY_CAP) {
        warnings.push(issue('DAILY_CAP_CEILINGED', 'behaviors[' + i + '].dailyCap',
          '第三方行为每日上限封顶 ' + MAX_BEHAVIOR_DAILY_CAP + ' 次'));
        copy.dailyCap = MAX_BEHAVIOR_DAILY_CAP;
      }
      if (copy.dailyCap === undefined) copy.dailyCap = MAX_BEHAVIOR_DAILY_CAP;
      if (typeof copy.weight === 'number' && copy.weight > MAX_BEHAVIOR_WEIGHT) {
        warnings.push(issue('WEIGHT_CEILINGED', 'behaviors[' + i + '].weight',
          '第三方行为权重封顶 ' + MAX_BEHAVIOR_WEIGHT));
        copy.weight = MAX_BEHAVIOR_WEIGHT;
      }
      // Third-party packs never interrupt focus with speech by default and
      // never claim quiet hours unless explicitly quietSafe in the data.
      if (copy.focusPolicy === undefined) copy.focusPolicy = 'block';
      return copy;
    });
  }

  function getValidator() {
    if (initialValidator && typeof initialValidator.validatePack === 'function') {
      return initialValidator;
    }
    if (root && root.PetApp && root.PetApp.behaviorValidator &&
        typeof root.PetApp.behaviorValidator.validatePack === 'function') {
      return root.PetApp.behaviorValidator;
    }
    return null;
  }

  /**
   * Validate + normalize a parsed pack object.
   * opts: { builtinPools?: string[] } scene names a behavior may reference
   * without defining (host passes the neutral voice scene names; the
   * engine falls back to neutral lines for those pools).
   * Returns { valid, errors, warnings, pack } where pack is the
   * normalized v2 object (only meaningful when valid).
   */
  function validatePackData(raw, opts) {
    const errors = [];
    const warnings = [];
    const options = isPlainObject(opts) ? opts : {};
    try {
      if (!isPlainObject(raw)) {
        return { valid: false, errors: [issue('INVALID_PACK', '', '宠物包必须是 JSON 对象')], warnings, pack: null };
      }
      if (raw.format !== undefined && raw.format !== FORMAT_V2) {
        errors.push(issue('UNSUPPORTED_FORMAT', 'format', '不支持的宠物包格式：' + String(raw.format).slice(0, 40)));
      }
      const manifest = sanitizeManifest(raw.manifest, errors);

      const hasDialogues = raw.dialogues !== undefined && raw.dialogues !== null;
      const hasBehaviors = raw.behaviors !== undefined && raw.behaviors !== null;
      const character = sanitizeCharacter(raw.character, errors);

      if (hasDialogues && jsonByteLength(raw.dialogues) > MAX_SUBTREE_BYTES) {
        errors.push(issue('DIALOGUES_TOO_LARGE', 'dialogues', '台词包超过 512KB 上限'));
      }
      if (hasBehaviors && jsonByteLength(raw.behaviors) > MAX_SUBTREE_BYTES) {
        errors.push(issue('BEHAVIORS_TOO_LARGE', 'behaviors', '行为包超过 512KB 上限'));
      }
      if (!character && !hasDialogues && !hasBehaviors) {
        errors.push(issue('EMPTY_PACK', '', '宠物包里没有任何内容（角色/台词/行为至少一项）'));
      }

      let behaviors = null;
      if (hasBehaviors) {
        const list = Array.isArray(raw.behaviors)
          ? raw.behaviors
          : (isPlainObject(raw.behaviors) && Array.isArray(raw.behaviors.behaviors)
              ? raw.behaviors.behaviors : null);
        if (!list) {
          errors.push(issue('INVALID_BEHAVIORS', 'behaviors', 'behaviors 必须是数组'));
        } else {
          behaviors = normalizeBehaviors(list, warnings);
        }
      }
      const dialogues = hasDialogues ? raw.dialogues : null;

      // Forbidden-key scan over the RAW pack (manifest included) —
      // sanitizeManifest rebuilds the manifest, so the delegated
      // validator never sees raw manifest keys.
      const scanForbidden = (val, path, depth) => {
        if (depth > 12 || val === null || typeof val !== 'object') return;
        Object.keys(val).forEach((k) => {
          if (FORBIDDEN_KEYS.has(k)) {
            errors.push(issue('FORBIDDEN_KEY', path ? path + '.' + k : k, '禁止的键名：' + k));
          }
          scanForbidden(val[k], path ? path + '.' + k : k, depth + 1);
        });
      };
      scanForbidden(raw, '', 0);

      // Delegate dialogue/behavior rules (third_party: no P0/P1.5, XSS
      // text rules, forbidden keys across the whole pack incl. character).
      if (hasDialogues || hasBehaviors) {
        const validator = getValidator();
        if (!validator) {
          errors.push(issue('VALIDATOR_UNAVAILABLE', '', '校验器未加载，拒绝安装带台词/行为的宠物包'));
        } else {
          const res = validator.validatePack({
            manifest: { packId: manifest.packId, schemaVersion: '1.0' },
            character: character || undefined,
            dialogues: dialogues || undefined,
            behaviors: behaviors || undefined
          }, { builtinPools: Array.isArray(options.builtinPools) ? options.builtinPools : [] });
          (res.errors || []).forEach((e) => {
            // manifest errors already reported by sanitizeManifest;
            // forbidden keys already reported by the raw scan above
            if (e.path === 'manifest.packId' || e.path === 'manifest.schemaVersion') return;
            if (e.code === 'FORBIDDEN_KEY') return;
            errors.push(e);
          });
          (res.warnings || []).forEach((w) => warnings.push(w));
        }
      }

      const pack = {
        format: FORMAT_V2,
        manifest,
        character: character || null,
        dialogues: dialogues || null,
        behaviors: behaviors || null
      };
      return { valid: errors.length === 0, errors, warnings, pack };
    } catch (err) {
      errors.push(issue('INTERNAL_ERROR', '', '宠物包校验异常：' + (err && err.message ? err.message : String(err))));
      return { valid: false, errors, warnings, pack: null };
    }
  }

  /**
   * Parse pack file text. Accepts v2, legacy v1 wrapper, and bare
   * character objects. Returns validatePackData result plus `legacy`.
   */
  function parsePackText(text, opts) {
    if (typeof text === 'string' && utf8ByteLength(text) > MAX_PACK_TEXT_BYTES) {
      return { valid: false, errors: [issue('PACK_TOO_LARGE', '', '宠物包文件超过 4MB 上限')], warnings: [], pack: null, legacy: false };
    }
    if (typeof text !== 'string' || !text.trim()) {
      return { valid: false, errors: [issue('EMPTY_TEXT', '', '文件内容为空')], warnings: [], pack: null, legacy: false };
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      return { valid: false, errors: [issue('INVALID_JSON', '', '文件不是有效的 JSON')], warnings: [], pack: null, legacy: false };
    }
    if (!isPlainObject(parsed)) {
      return { valid: false, errors: [issue('INVALID_PACK', '', '宠物包必须是 JSON 对象')], warnings: [], pack: null, legacy: false };
    }
    if (parsed.format === FORMAT_V2) {
      const res = validatePackData(parsed, opts);
      res.legacy = false;
      return res;
    }
    // Legacy: v1 wrapper or bare character object -> character-only pack.
    const rawChar = (parsed.format === FORMAT_V1 || parsed.format === undefined) &&
      isPlainObject(parsed.character) ? parsed.character : parsed;
    if (parsed.format !== undefined && parsed.format !== FORMAT_V1) {
      return { valid: false, errors: [issue('UNSUPPORTED_FORMAT', 'format', '不支持的宠物包格式')], warnings: [], pack: null, legacy: false };
    }
    const name = cleanText(rawChar && rawChar.name, 30, '自定义伙伴');
    const res = validatePackData({
      format: FORMAT_V2,
      manifest: {
        packId: slugifyPackId('', 'legacy' + Math.abs(hashString(name)).toString(36)),
        name: name + '（旧版角色包）',
        author: '',
        description: '由旧版 .dangochar.json 导入',
        version: '1.0.0',
        schemaVersion: '1.0'
      },
      character: rawChar,
      dialogues: null,
      behaviors: null
    }, opts);
    res.legacy = true;
    return res;
  }

  function hashString(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return h;
  }

  // ---- Starter dialogue/behavior generation from simple line lists ----
  // Lets a user author a pack in-tool (or upgrade a legacy character)
  // without hand-writing behavior JSON. Scenes: idle_chatter (autonomous),
  // petted (interaction reply), focus_done / water_done (tool reactions).
  const STARTER_SCENES = Object.freeze([
    { id: 'idle_chatter', label: '日常闲聊', max: 20 },
    { id: 'petted', label: '摸头回应', max: 10 },
    { id: 'focus_done', label: '专注完成', max: 10 },
    { id: 'water_done', label: '喝水完成', max: 10 }
  ]);

  function starterDialogues(sceneLines) {
    const scenes = {};
    STARTER_SCENES.forEach((scene) => {
      const raw = sceneLines && Array.isArray(sceneLines[scene.id]) ? sceneLines[scene.id] : [];
      const lines = [];
      raw.forEach((text, i) => {
        // Dialogue validator: charWidth 2..28, no angle brackets.
        const clean = cleanText(text, 28, '');
        if (clean.length < 2) return;
        if (lines.some((l) => l.text === clean)) return;
        lines.push({
          id: scene.id + '_' + String(lines.length + 1).padStart(2, '0'),
          text: clean,
          dailyCap: 3
        });
      });
      if (lines.length > 0) scenes[scene.id] = lines.slice(0, scene.max);
    });
    if (Object.keys(scenes).length === 0) return null;
    return { schemaVersion: '1.0', scenes };
  }

  function starterBehaviors(dialogues) {
    if (!dialogues || !isPlainObject(dialogues.scenes)) return null;
    const has = (id) => Array.isArray(dialogues.scenes[id]) && dialogues.scenes[id].length > 0;
    const behaviors = [];
    if (has('idle_chatter')) {
      behaviors.push({
        id: 'pack.idle_talk',
        trigger: { type: 'idle' },
        category: 'idle_talk',
        priority: 'P3',
        weight: 60,
        cooldownMs: 240000,
        dailyCap: 12,
        focusPolicy: 'block',
        speechChance: 0.5,
        actionRef: 'none',
        dialoguePool: 'idle_chatter',
        interrupt: { interruptibleBy: 'higher_only', onInterrupt: 'abort' }
      });
    }
    if (has('petted')) {
      behaviors.push({
        id: 'pack.petted_reply',
        trigger: { type: 'interaction', action: 'pet' },
        category: 'direct_interact',
        priority: 'P2',
        weight: 80,
        cooldownMs: 20000,
        dailyCap: 20,
        focusPolicy: 'silent_only',
        speechChance: 0.7,
        actionRef: 'none',
        dialoguePool: 'petted',
        interrupt: { interruptibleBy: 'same_or_higher', onInterrupt: 'abort' }
      });
    }
    if (has('focus_done')) {
      behaviors.push({
        id: 'pack.focus_done',
        trigger: { type: 'event', eventName: 'tool.pomodoro.done' },
        category: 'tool_reaction',
        priority: 'P2',
        weight: 90,
        cooldownMs: 60000,
        dailyCap: 10,
        focusPolicy: 'allow',
        speechChance: 0.9,
        actionRef: 'emote:salute',
        dialoguePool: 'focus_done',
        interrupt: { interruptibleBy: 'same_or_higher', onInterrupt: 'abort' }
      });
    }
    if (has('water_done')) {
      behaviors.push({
        id: 'pack.water_done',
        trigger: { type: 'event', eventName: 'tool.water.done' },
        category: 'tool_reaction',
        priority: 'P3',
        weight: 70,
        cooldownMs: 60000,
        dailyCap: 10,
        focusPolicy: 'block',
        speechChance: 0.8,
        actionRef: 'none',
        dialoguePool: 'water_done',
        interrupt: { interruptibleBy: 'higher_only', onInterrupt: 'abort' }
      });
    }
    return behaviors.length > 0 ? behaviors : null;
  }

  /**
   * Build a v2 pack. character/dialogues/behaviors any subset (at least
   * one). When dialogues are given without behaviors, starter behaviors
   * are generated. Returns the pack object (validate before install).
   */
  function buildPack(input) {
    const src = isPlainObject(input) ? input : {};
    const manifestIn = isPlainObject(src.manifest) ? src.manifest : {};
    const name = cleanText(manifestIn.name, 40, '未命名宠物包');
    const packId = RE_PACK_ID.test(String(manifestIn.packId || ''))
      ? String(manifestIn.packId)
      : slugifyPackId(name, Date.now().toString(36));
    const dialogues = src.dialogues || null;
    let behaviors = src.behaviors || null;
    if (dialogues && !behaviors) behaviors = starterBehaviors(dialogues);
    return {
      format: FORMAT_V2,
      manifest: {
        packId,
        name,
        author: cleanText(manifestIn.author, 40, ''),
        description: cleanText(manifestIn.description, 140, ''),
        version: RE_VERSION.test(String(manifestIn.version || '')) ? String(manifestIn.version) : '1.0.0',
        schemaVersion: '1.0',
        createdAt: manifestIn.createdAt || new Date().toISOString()
      },
      character: src.character || null,
      dialogues,
      behaviors
    };
  }

  function packStats(pack) {
    const p = isPlainObject(pack) ? pack : {};
    let lineCount = 0;
    let sceneCount = 0;
    if (p.dialogues && isPlainObject(p.dialogues.scenes)) {
      Object.keys(p.dialogues.scenes).forEach((k) => {
        sceneCount += 1;
        if (Array.isArray(p.dialogues.scenes[k])) lineCount += p.dialogues.scenes[k].length;
      });
    }
    return {
      hasCharacter: Boolean(p.character),
      characterName: p.character ? cleanText(p.character.name, 30, '') : '',
      sceneCount,
      lineCount,
      behaviorCount: Array.isArray(p.behaviors) ? p.behaviors.length : 0,
      jsonBytes: jsonByteLength(p)
    };
  }

  // ---- Share code (local encoding only, no server) ----
  const CRC_TABLE = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = -1;
    for (let i = 0; i < bytes.length; i++) {
      crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
    }
    return (crc ^ -1) >>> 0;
  }

  function bytesToBase64Url(bytes) {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    const b64 = typeof btoa === 'function'
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(text) {
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    if (typeof atob === 'function') {
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    return new Uint8Array(Buffer.from(padded, 'base64'));
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const stream = new Blob([bytes]).stream()
        .pipeThrough(new CompressionStream('deflate-raw'));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch (_) {
      return null;
    }
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') return null;
    try {
      const stream = new Blob([bytes]).stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch (_) {
      return null;
    }
  }

  /**
   * Encode a pack as a share code. Returns { code, chars, compressed,
   * tooLarge } — tooLarge means the code exceeds the paste-friendly soft
   * cap and file export is the better route (code still returned).
   */
  async function encodeShareCode(pack) {
    const json = JSON.stringify(pack);
    const bytes = new TextEncoder().encode(json);
    const crc = crc32(bytes).toString(16).padStart(8, '0');
    let payload = bytes;
    let prefix = 'DANGO1';
    const deflated = await deflateRaw(bytes);
    if (deflated && deflated.length < bytes.length) {
      payload = deflated;
      prefix = 'DANGO1Z';
    }
    const code = prefix + '.' + bytesToBase64Url(payload) + '.' + crc;
    return {
      code,
      chars: code.length,
      compressed: prefix === 'DANGO1Z',
      tooLarge: code.length > SHARE_CODE_SOFT_CHARS
    };
  }

  /**
   * Decode a share code back to pack text (caller runs parsePackText).
   * Returns { ok, text } or { ok:false, error }.
   */
  async function decodeShareCode(code) {
    const clean = typeof code === 'string' ? code.trim().replace(/\s+/g, '') : '';
    if (!clean) return { ok: false, error: '分享码为空' };
    if (clean.length > MAX_SHARE_CODE_CHARS) {
      return { ok: false, error: '分享码过长（上限 ' + MAX_SHARE_CODE_CHARS + ' 字符），请改用文件导入' };
    }
    const parts = clean.split('.');
    if (parts.length !== 3 || (parts[0] !== 'DANGO1' && parts[0] !== 'DANGO1Z')) {
      return { ok: false, error: '分享码格式不对（应以 DANGO1 开头）' };
    }
    if (!/^[A-Za-z0-9_-]+$/.test(parts[1]) || !/^[0-9a-f]{8}$/.test(parts[2])) {
      return { ok: false, error: '分享码内容损坏' };
    }
    let payload;
    try {
      payload = base64UrlToBytes(parts[1]);
    } catch (_) {
      return { ok: false, error: '分享码解码失败' };
    }
    let bytes = payload;
    if (parts[0] === 'DANGO1Z') {
      bytes = await inflateRaw(payload);
      if (!bytes) return { ok: false, error: '当前环境不支持解压分享码，请改用文件导入' };
    }
    if (bytes.length > MAX_PACK_TEXT_BYTES) {
      return { ok: false, error: '分享码解出的宠物包超过 4MB 上限' };
    }
    const crc = crc32(bytes).toString(16).padStart(8, '0');
    if (crc !== parts[2]) {
      return { ok: false, error: '分享码校验失败（可能复制时缺字）' };
    }
    try {
      return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
    } catch (_) {
      return { ok: false, error: '分享码内容不是有效文本' };
    }
  }

  return {
    FORMAT_V2,
    FORMAT_V1,
    MAX_PACK_TEXT_BYTES,
    MAX_SUBTREE_BYTES,
    MAX_SHARE_CODE_CHARS,
    SHARE_CODE_SOFT_CHARS,
    MIN_BEHAVIOR_COOLDOWN_MS,
    STARTER_SCENES,
    cleanText,
    slugifyPackId,
    validatePackData,
    parsePackText,
    buildPack,
    starterDialogues,
    starterBehaviors,
    packStats,
    encodeShareCode,
    decodeShareCode,
    crc32
  };
});
