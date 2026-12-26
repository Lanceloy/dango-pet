window.PetApp = window.PetApp || {};

(function () {
  const list = [];
  const byId = new Map();

  const UNIVERSAL_ACCESSORIES = [
    { id: 'sprout', label: '🌱 小嫩芽', default: false },
    { id: 'crown',  label: '👑 小皇冠', default: false },
    { id: 'halo',   label: '😇 天使环', default: false },
    { id: 'shades', label: '🕶️ 像素墨镜', default: false }
  ];

  const MOTION_PRESETS = [
    { id: 'jelly', label: '🍮 果冻', desc: 'Q弹果冻（软体摇摆 + 弹跳）' },
    { id: 'float', label: '👻 悬浮', desc: '幽灵悬浮（离地漂浮 + 滑行残影）' },
    { id: 'trot',  label: '🐾 小跑', desc: '元气小跑（高频碎步 + 刹车惯性）' },
    { id: 'chill', label: '🌿 佛系', desc: '佛系摇摆（不倒翁慢晃，不跳跃）' }
  ];

  function isElectricMouseName(name) {
    return /皮卡丘|pikachu|比卡超|pika|雷丘|raichu/i.test(String(name || ''));
  }

  function getDefaultRowMap(rows) {
    const r = Math.max(1, Number(rows) || 1);
    if (r === 1) return { idle: 0, walk: 0, happy: 0, drag: 0, nap: 0 };
    if (r === 2) return { idle: 0, walk: 1, happy: 0, drag: 0, nap: 0 };
    if (r === 3) return { idle: 0, walk: 1, happy: 2, drag: 2, nap: 0 };
    if (r === 4) return { idle: 0, walk: 1, happy: 2, drag: 2, nap: 3 };
    return { idle: 0, walk: 1, happy: 2, drag: 3, nap: 4 };
  }

  const MAX_SHEET_DATA_URL_LEN = 3 * 1024 * 1024; // 3 MB per custom character
  // P1-5: same dimension caps as the image-import pipeline. A character pack
  // must not smuggle a decompression bomb past the regex+length check: the
  // image header is parsed (no full decode) and oversized sheets rejected
  // before anything is persisted or drawn, including on saved-char reload.
  const MAX_SHEET_DIM = 8192;
  const MAX_SHEET_PIXELS = 25000000;
  // On-screen sprite size cap: frameWidth/Height * baseScale (x userScale<=2
  // in the engine) must stay a pet, not a desktop-blocking billboard.
  const MAX_SPRITE_DISPLAY_PX = 400;

  // Parse PNG/JPEG/WebP dimensions from the base64 header bytes only.
  // Returns {width, height, format} or null when unparseable.
  function parseSheetDimensions(dataUrl) {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return null;
    const b64 = dataUrl.slice(comma + 1).replace(/\s+/g, '');
    // Header bytes live in the first ~64KB of base64 for all three formats
    // (JPEG SOF can sit behind large APP segments; cap the scan there).
    // Manual decode: no atob dependency (older webviews / test sandboxes).
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const head = b64.slice(0, 98304).replace(/=+$/, '');
    let bin = '';
    let acc = 0;
    let accBits = 0;
    for (let i = 0; i < head.length; i++) {
      const v = B64.indexOf(head[i]);
      if (v < 0) return null;
      acc = (acc << 6) | v;
      accBits += 6;
      if (accBits >= 8) {
        accBits -= 8;
        bin += String.fromCharCode((acc >> accBits) & 0xff);
      }
    }
    if (bin.length < 24) return null;
    const byte = (i) => (i < bin.length ? bin.charCodeAt(i) & 0xff : 0);
    const u32be = (i) => ((byte(i) << 24) | (byte(i + 1) << 16) | (byte(i + 2) << 8) | byte(i + 3)) >>> 0;
    const u16be = (i) => (byte(i) << 8) | byte(i + 1);
    const u16le = (i) => byte(i) | (byte(i + 1) << 8);
    const u24le = (i) => byte(i) | (byte(i + 1) << 8) | (byte(i + 2) << 16);

    // PNG: 8-byte signature, IHDR width/height at bytes 16..24
    if (bin.length >= 24 && byte(0) === 0x89 && byte(1) === 0x50 && byte(2) === 0x4e && byte(3) === 0x47) {
      return { width: u32be(16), height: u32be(20), format: 'png' };
    }
    // JPEG: walk markers to SOF0/1/2 (0xC0..0xC2 except DHT/JPG/DAC)
    if (bin.length >= 4 && byte(0) === 0xff && byte(1) === 0xd8) {
      let i = 2;
      while (i + 9 < bin.length) {
        if (byte(i) !== 0xff) return null;
        let marker = byte(i + 1);
        while (marker === 0xff) { i += 1; marker = byte(i + 1); }
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return { width: u16be(i + 7), height: u16be(i + 5), format: 'jpeg' };
        }
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          i += 2;
          continue;
        }
        const segLen = u16be(i + 2);
        if (segLen < 2) return null;
        i += 2 + segLen;
      }
      return null;
    }
    // WebP: RIFF/WEBP + VP8X (canvas size) / VP8L (14-bit dims) / VP8 (frame)
    if (bin.length >= 30 &&
        bin.slice(0, 4) === 'RIFF' && bin.slice(8, 12) === 'WEBP') {
      const chunk = bin.slice(12, 16);
      if (chunk === 'VP8X') {
        return { width: u24le(24) + 1, height: u24le(27) + 1, format: 'webp' };
      }
      if (chunk === 'VP8L' && byte(20) === 0x2f) {
        const bits = byte(21) | (byte(22) << 8) | (byte(23) << 16) | (byte(24) << 24);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, format: 'webp' };
      }
      if (chunk === 'VP8 ' && byte(23) === 0x9d && byte(24) === 0x01 && byte(25) === 0x2a) {
        return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff, format: 'webp' };
      }
      return null;
    }
    return null;
  }
  const SHEET_DATA_URL_RE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=\s]+$/i;
  const CUSTOM_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
  const ACTION_ID_RE = /^[a-z0-9_-]{1,32}$/;
  const ALLOWED_PARTICLES = new Set(['heart', 'star', 'crimsonHeart', 'bat', 'arcane', 'electricSpark', 'dust', 'zzz']);
  const ALLOWED_SFX = new Set(['pop', 'happy', 'eat', 'land']);
  const ALLOWED_ANIM_KEYS = new Set(['idle', 'walk', 'petted', 'salute', 'eat', 'drag', 'nap', 'thunderbolt']);
  const VALID_PRESETS = new Set(MOTION_PRESETS.map((p) => p.id));

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function clampNum(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function clampInt(val, min, max, fallback) {
    return Math.round(clampNum(val, min, max, fallback));
  }

  function cleanStr(val, maxLen, fallback = '') {
    if (typeof val !== 'string') return fallback;
    const s = val.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
    return s || fallback;
  }

  function cleanStrArray(arr, maxItems, maxLen) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length && out.length < maxItems; i++) {
      const s = cleanStr(arr[i], maxLen, '');
      if (s) out.push(s);
    }
    return out;
  }

  function sanitizeCustomChar(raw) {
    if (!isPlainObject(raw)) {
      return { ok: false, error: '角色数据必须是有效对象' };
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || !CUSTOM_ID_RE.test(id)) {
      return { ok: false, error: '角色 ID 格式无效' };
    }
    const existing = byId.get(id);
    if (existing && !existing.isCustom) {
      return { ok: false, error: '角色 ID 与内置角色冲突' };
    }

    const sheetDataUrl = typeof raw.sheetDataUrl === 'string' ? raw.sheetDataUrl.trim() : '';
    if (!sheetDataUrl || sheetDataUrl.length > MAX_SHEET_DATA_URL_LEN || !SHEET_DATA_URL_RE.test(sheetDataUrl)) {
      return { ok: false, error: '图片仅支持 3MB 以内的 PNG/WebP/JPEG Data URL' };
    }
    // P1-5: header dimension validation (decompression-bomb guard). The
    // declared MIME must also match the actual header format.
    const sheetDims = parseSheetDimensions(sheetDataUrl);
    if (!sheetDims || sheetDims.width <= 0 || sheetDims.height <= 0) {
      return { ok: false, error: '图片数据损坏或格式与声明不符，无法校验尺寸' };
    }
    const declaredMime = (/^data:image\/(png|webp|jpeg);/i.exec(sheetDataUrl) || [])[1];
    if (!declaredMime || declaredMime.toLowerCase() !== sheetDims.format) {
      return { ok: false, error: '图片实际格式与声明的 MIME 类型不符' };
    }
    if (sheetDims.width > MAX_SHEET_DIM || sheetDims.height > MAX_SHEET_DIM ||
        sheetDims.width * sheetDims.height > MAX_SHEET_PIXELS) {
      return { ok: false, error: '图片分辨率过高（单边上限 8192px，总像素上限 2500 万）' };
    }

    const rows = clampInt(raw.rows, 1, 16, 1);
    const cols = clampInt(raw.cols, 1, 24, 1);
    const fps = clampNum(raw.fps, 0.5, 24, 4);
    const frameWidth = clampInt(raw.frameWidth, 8, 1280, 160);
    const frameHeight = clampInt(raw.frameHeight, 8, 1280, 160);
    const defaultScale = Number((160 / Math.max(frameWidth, frameHeight)).toFixed(3));
    // P1-5: clamp the displayed-size product, not just each factor alone
    // (1280px frame x baseScale 8 x userScale 2 was a 20480px sprite).
    const maxBaseScale = MAX_SPRITE_DISPLAY_PX / Math.max(frameWidth, frameHeight);
    const baseScale = Math.min(clampNum(raw.baseScale, 0.1, 8, defaultScale), maxBaseScale);
    const groundOffset = clampNum(raw.groundOffset, -64, 64, 4);
    const idleFrames = raw.idleFrames !== undefined ? clampInt(raw.idleFrames, 1, cols, cols) : undefined;

    const name = cleanStr(raw.name, 30, '自定义伙伴');
    const shortTitle = cleanStr(raw.shortTitle, 40, `✨ ${name} 的工具箱`);
    const facing = raw.facing === 'left' ? 'left' : 'right';
    const motionPreset = VALID_PRESETS.has(raw.motionPreset) ? raw.motionPreset : 'jelly';

    const defaultRowMap = getDefaultRowMap(rows);
    const rawRowMap = isPlainObject(raw.rowMap) ? raw.rowMap : {};
    const rowMap = {
      idle: clampInt(rawRowMap.idle, 0, rows - 1, defaultRowMap.idle),
      walk: clampInt(rawRowMap.walk, 0, rows - 1, defaultRowMap.walk),
      happy: clampInt(rawRowMap.happy, 0, rows - 1, defaultRowMap.happy),
      drag: clampInt(rawRowMap.drag, 0, rows - 1, defaultRowMap.drag),
      nap: clampInt(rawRowMap.nap, 0, rows - 1, defaultRowMap.nap)
    };

    const greeting = cleanStr(raw.greeting, 120, '');
    const pettedLine = cleanStr(raw.pettedLine, 120, '');
    const chatLines = cleanStrArray(raw.chatLines, 20, 120);

    let lines;
    if (isPlainObject(raw.lines)) {
      const cleanLines = {};
      const g = cleanStr(raw.lines.greeting, 120, '');
      if (g) cleanLines.greeting = g;
      const c = cleanStrArray(raw.lines.chat, 20, 120);
      if (c.length > 0) cleanLines.chat = c;
      const f = cleanStrArray(raw.lines.focus, 10, 120);
      if (f.length > 0) cleanLines.focus = f;
      const p = cleanStr(raw.lines.petted, 120, '');
      if (p) cleanLines.petted = p;
      const e = cleanStr(raw.lines.eat, 120, '');
      if (e) cleanLines.eat = e;
      const n = cleanStr(raw.lines.nap, 120, '');
      if (n) cleanLines.nap = n;
      const w = cleanStr(raw.lines.wake, 120, '');
      if (w) cleanLines.wake = w;
      if (Object.keys(cleanLines).length > 0) lines = cleanLines;
    }

    let customActions;
    const actionIds = new Set();
    if (Array.isArray(raw.customActions)) {
      const cleaned = [];
      for (let i = 0; i < raw.customActions.length && cleaned.length < 6; i++) {
        const a = raw.customActions[i];
        if (!isPlainObject(a)) continue;
        const aid = typeof a.id === 'string' ? a.id.trim() : '';
        if (!aid || aid === 'thunderbolt-mode' || !ACTION_ID_RE.test(aid) || actionIds.has(aid)) continue;
        const label = cleanStr(a.label, 40, '');
        if (!label) continue;
        actionIds.add(aid);
        cleaned.push({
          id: aid,
          label,
          duration: clampNum(a.duration, 0.2, 10, 1.25),
          particle: ALLOWED_PARTICLES.has(a.particle) ? a.particle : 'star',
          sfx: ALLOWED_SFX.has(a.sfx) ? a.sfx : 'happy',
          line: cleanStr(a.line, 120, '')
        });
      }
      if (cleaned.length > 0) customActions = cleaned;
    }

    let animations;
    if (isPlainObject(raw.animations)) {
      const cleanedAnims = {};
      for (const k of Object.keys(raw.animations)) {
        if (!ALLOWED_ANIM_KEYS.has(k) && !actionIds.has(k)) continue;
        const a = raw.animations[k];
        if (!isPlainObject(a)) continue;
        const entry = {
          row: clampInt(a.row, 0, rows - 1, 0),
          frames: clampInt(a.frames, 1, cols, cols),
          fps: clampNum(a.fps, 0.5, 24, fps)
        };
        if (Array.isArray(a.sequence) && a.sequence.length > 0) {
          const seq = [];
          for (let i = 0; i < a.sequence.length && seq.length < 24; i++) {
            const idx = Number(a.sequence[i]);
            if (Number.isFinite(idx)) seq.push(clampInt(idx, 0, cols - 1, 0));
          }
          if (seq.length > 0) entry.sequence = seq;
        }
        cleanedAnims[k] = entry;
      }
      if (Object.keys(cleanedAnims).length > 0) animations = cleanedAnims;
    }

    let anchors;
    if (
      raw.anchors !== undefined &&
      window.PetApp.spriteAnchors &&
      typeof window.PetApp.spriteAnchors.sanitizeAnchors === 'function'
    ) {
      anchors = window.PetApp.spriteAnchors.sanitizeAnchors(raw.anchors);
    }

    const sanitized = {
      id,
      name,
      shortTitle,
      rows,
      cols,
      fps,
      facing,
      motionPreset,
      rowMap,
      frameWidth,
      frameHeight,
      baseScale,
      groundOffset,
      sheetDataUrl
    };
    if (idleFrames !== undefined) sanitized.idleFrames = idleFrames;
    if (greeting) sanitized.greeting = greeting;
    if (pettedLine) sanitized.pettedLine = pettedLine;
    if (chatLines.length > 0) sanitized.chatLines = chatLines;
    if (lines) sanitized.lines = lines;
    if (customActions) sanitized.customActions = customActions;
    if (animations) sanitized.animations = animations;
    if (anchors) sanitized.anchors = anchors;

    return { ok: true, value: sanitized };
  }

  function buildCustomCharDef(rawInput) {
    const check = sanitizeCustomChar(rawInput);
    if (!check.ok) {
      throw new Error(check.error || '无效的自定义角色数据');
    }
    const raw = check.value;
    const rows = raw.rows;
    const cols = raw.cols;
    const fps = raw.fps;
    const frameW = raw.frameWidth;
    const frameH = raw.frameHeight;
    const baseScale = raw.baseScale;
    const rm = raw.rowMap;

    const defaultAnims = {
      idle:   { row: rm.idle,  frames: Math.min(cols, raw.idleFrames || cols), fps: Math.max(1, fps * 0.6) },
      walk:   { row: rm.walk,  frames: cols, fps: fps },
      petted: { row: rm.happy, frames: cols, fps: Math.max(1.5, fps * 0.7) },
      salute: { row: rm.happy, frames: cols, fps: Math.max(1.5, fps * 0.8) },
      eat:    { row: rm.happy, frames: cols, fps: Math.max(1.5, fps * 0.8) },
      drag:   { row: rm.drag,  frames: cols, fps: Math.max(2, fps) },
      nap:    { row: rm.nap,   frames: cols, fps: Math.max(0.8, fps * 0.35) },
      thunderbolt: { row: rm.happy, frames: cols, fps: Math.max(4, fps * 1.4) }
    };

    const mergedAnims = Object.assign(defaultAnims, raw.animations || {});

    const chatLines = Array.isArray(raw.chatLines) && raw.chatLines.length > 0
      ? raw.chatLines
      : (raw.lines && Array.isArray(raw.lines.chat) && raw.lines.chat.length > 0
          ? raw.lines.chat
          : [`你好呀！我是 ${raw.name}~`, '今天也要开心度过哦！']);

    const defaultLines = {
      greeting: raw.greeting || `你好呀！我是 ${raw.name} ✨`,
      chat: chatLines,
      focus: ['进入专注状态，我安静陪着你~', '加油！保持节奏！'],
      petted: raw.pettedLine || '蹭蹭~ 摸头好舒服！',
      eat: '啊呜~ 真好吃！',
      nap: '有点困啦，小睡一会儿… Zzz',
      wake: '醒来啦！继续陪你~'
    };

    // Strip untrusted hasThunderbolt flag; preserve personal-use Pikachu name detection
    const hasThunderbolt = isElectricMouseName(raw.name);

    const baseActions = Array.isArray(raw.customActions) && raw.customActions.length > 0
      ? raw.customActions.map((a) => Object.assign({}, a))
      : [
          {
            id: 'salute',
            label: '✨ 表演小才艺',
            duration: 1.25,
            particle: 'heart',
            sfx: 'happy',
            line: (raw.lines && raw.lines.greeting) || raw.greeting || chatLines[0]
          }
        ];

    if (hasThunderbolt && !baseActions.some((a) => a.id === 'thunderbolt-mode')) {
      baseActions.unshift({
        id: 'thunderbolt-mode',
        label: '⚡ 十万伏特（点哪电哪）',
        run(api) {
          if (typeof api.toggleThunderboltMode === 'function') {
            api.toggleThunderboltMode();
          }
        }
      });
    }

    return {
      id: raw.id,
      name: raw.name,
      shortTitle: raw.shortTitle,
      // Always fixed for imported/custom characters (cannot spoof Pro badge or hidden flag)
      badge: '自定义',
      isCustom: true,
      hasThunderbolt,
      hidden: false,
      proOnly: false,
      type: 'spritesheet',
      sheetUrl: raw.sheetDataUrl,
      frameWidth: frameW,
      frameHeight: frameH,
      baseScale: baseScale,
      groundOffset: raw.groundOffset,
      facing: raw.facing,
      isStaticSingle: (rows === 1 && cols === 1 && !raw.animations),
      motionPreset: raw.motionPreset,
      anchors: raw.anchors,
      animations: mergedAnims,
      accessories: UNIVERSAL_ACCESSORIES.slice(),
      customActions: baseActions,
      lines: Object.assign(defaultLines, raw.lines || {}),
      _rawCustom: raw
    };
  }

  window.PetApp.characters = {
    getDefaultRowMap,
    getMotionPresets() { return MOTION_PRESETS.slice(); },
    sanitizeCustomChar,
    parseSheetDimensions,

    register(charDef) {
      if (!charDef || !charDef.id) return false;
      const existing = byId.get(charDef.id);
      if (existing) {
        console.warn('[Characters] Refused duplicate character id:', charDef.id);
        return false;
      }
      list.push(charDef);
      byId.set(charDef.id, charDef);
      // Lazy-load custom character sheets on demand instead of decoding all at startup
      if (!charDef.isCustom && window.PetApp.spriteRenderer) {
        window.PetApp.spriteRenderer.preloadCharacter(charDef);
      }
      return true;
    },

    registerCustom(rawCustom) {
      const def = buildCustomCharDef(rawCustom);
      if (!this.register(def)) {
        throw new Error(`角色 ID 冲突：${def.id}`);
      }
      return def;
    },

    updateCustomMotionPreset(charId, presetId, storage) {
      const def = byId.get(charId);
      if (!def || !def.isCustom) return false;
      if (!VALID_PRESETS.has(presetId)) return false;
      def.motionPreset = presetId;
      if (def._rawCustom) def._rawCustom.motionPreset = presetId;
      if (storage) {
        const saved = storage.get('customCharacters', []);
        if (Array.isArray(saved)) {
          const updated = saved.map((c) => (c && c.id === charId ? Object.assign({}, c, { motionPreset: presetId }) : c));
          storage.set('customCharacters', updated);
          if (typeof storage.flush === 'function') storage.flush();
        }
      }
      return true;
    },

    unregister(id) {
      const existing = byId.get(id);
      if (!existing || !existing.isCustom) return false;
      byId.delete(id);
      const idx = list.findIndex((c) => c.id === id);
      if (idx >= 0) list.splice(idx, 1);
      if (window.PetApp.spriteRenderer && typeof window.PetApp.spriteRenderer.evictCharacter === 'function') {
        window.PetApp.spriteRenderer.evictCharacter(existing);
      }
      return true;
    },

    loadSavedCustoms(storage) {
      const saved = storage.get('customCharacters', []);
      if (!Array.isArray(saved)) return;
      saved.forEach((raw, idx) => {
        try {
          const check = sanitizeCustomChar(raw);
          if (!check.ok) {
            console.warn(`[Characters] Skipped invalid custom character #${idx}:`, check.error);
            return;
          }
          this.registerCustom(check.value);
        } catch (err) {
          console.warn(`[Characters] Failed to load custom character #${idx}:`, err);
        }
      });
    },

    get(id, includeHidden = true) {
      if (typeof id !== 'string' || !id) return null;
      const found = byId.get(id);
      if (found && (includeHidden || !found.hidden)) return found;
      return null;
    },

    getDefault() {
      const firstVisible = list.find((c) => !c.hidden);
      return firstVisible || list[0] || null;
    },

    getAll(includeHidden = false) {
      return includeHidden ? list.slice() : list.filter((c) => !c.hidden);
    },

    getCustomCount() {
      return list.filter((c) => c.isCustom).length;
    }
  };
})();
