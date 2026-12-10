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

  function buildCustomCharDef(raw) {
    const rows = Math.max(1, Number(raw.rows) || 1);
    const cols = Math.max(1, Number(raw.cols) || 1);
    const fps = Math.max(0.5, Number(raw.fps) || 4);
    const frameW = Number(raw.frameWidth) || 160;
    const frameH = Number(raw.frameHeight) || 160;
    const baseScale = Number(raw.baseScale) || (160 / Math.max(frameW, frameH));

    const clampRow = (v) => Math.min(rows - 1, Math.max(0, Number(v) || 0));
    const defaults = getDefaultRowMap(rows);
    const rm = Object.assign({}, defaults, raw.rowMap || {});

    const defaultAnims = {
      idle:   { row: clampRow(rm.idle),  frames: Math.min(cols, raw.idleFrames || cols), fps: Math.max(1, fps * 0.6) },
      walk:   { row: clampRow(rm.walk),  frames: cols, fps: fps },
      petted: { row: clampRow(rm.happy), frames: cols, fps: Math.max(1.5, fps * 0.7) },
      salute: { row: clampRow(rm.happy), frames: cols, fps: Math.max(1.5, fps * 0.8) },
      eat:    { row: clampRow(rm.happy), frames: cols, fps: Math.max(1.5, fps * 0.8) },
      drag:   { row: clampRow(rm.drag),  frames: cols, fps: Math.max(2, fps) },
      nap:    { row: clampRow(rm.nap),   frames: cols, fps: Math.max(0.8, fps * 0.35) },
      thunderbolt: { row: clampRow(rm.happy), frames: cols, fps: Math.max(4, fps * 1.4) }
    };

    const mergedAnims = Object.assign(defaultAnims, raw.animations || {});

    const chatLines = Array.isArray(raw.chatLines) && raw.chatLines.length > 0
      ? raw.chatLines
      : (raw.lines && Array.isArray(raw.lines.chat) && raw.lines.chat.length > 0
          ? raw.lines.chat
          : [`你好呀！我是 ${raw.name || '自定义伙伴'}~`, '今天也要开心度过哦！']);

    const defaultLines = {
      greeting: raw.greeting || `你好呀！我是 ${raw.name || '自定义伙伴'} ✨`,
      chat: chatLines,
      focus: ['进入专注状态，我安静陪着你~', '加油！保持节奏！'],
      petted: raw.pettedLine || '蹭蹭~ 摸头好舒服！',
      eat: '啊呜~ 真好吃！',
      nap: '有点困啦，小睡一会儿… Zzz',
      wake: '醒来啦！继续陪你~'
    };

    const hasThunderbolt = Boolean(raw.hasThunderbolt) || isElectricMouseName(raw.name);

    const baseActions = Array.isArray(raw.customActions) && raw.customActions.length > 0
      ? raw.customActions.slice()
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

    const customActions = baseActions;

    const validPresets = MOTION_PRESETS.map((p) => p.id);
    const motionPreset = validPresets.includes(raw.motionPreset) ? raw.motionPreset : 'jelly';

    return {
      id: raw.id,
      name: raw.name || '自定义伙伴',
      shortTitle: raw.shortTitle || `✨ ${raw.name || '自定义伙伴'} 的工具箱`,
      badge: raw.badge || '自定义',
      isCustom: true,
      hasThunderbolt,
      hidden: Boolean(raw.hidden),
      type: 'spritesheet',
      sheetUrl: raw.sheetDataUrl,
      frameWidth: frameW,
      frameHeight: frameH,
      baseScale: baseScale,
      groundOffset: raw.groundOffset !== undefined ? Number(raw.groundOffset) : 4,
      facing: raw.facing === 'left' ? 'left' : 'right',
      isStaticSingle: (rows === 1 && cols === 1 && !raw.animations),
      motionPreset: motionPreset,
      animations: mergedAnims,
      accessories: UNIVERSAL_ACCESSORIES.slice(),
      customActions: customActions,
      lines: Object.assign(defaultLines, raw.lines || {}),
      _rawCustom: raw
    };
  }

  window.PetApp.characters = {
    getDefaultRowMap,
    getMotionPresets() { return MOTION_PRESETS.slice(); },

    register(charDef) {
      if (!charDef || !charDef.id) return;
      const idx = list.findIndex((c) => c.id === charDef.id);
      if (idx >= 0) list[idx] = charDef;
      else list.push(charDef);
      byId.set(charDef.id, charDef);
      if (window.PetApp.spriteRenderer) {
        window.PetApp.spriteRenderer.preloadCharacter(charDef);
      }
    },

    registerCustom(rawCustom) {
      const def = buildCustomCharDef(rawCustom);
      this.register(def);
      return def;
    },

    updateCustomMotionPreset(charId, presetId, storage) {
      const def = byId.get(charId);
      if (!def || !def.isCustom) return false;
      def.motionPreset = presetId;
      if (def._rawCustom) def._rawCustom.motionPreset = presetId;
      if (storage) {
        const saved = storage.get('customCharacters', []);
        if (Array.isArray(saved)) {
          const updated = saved.map((c) => (c.id === charId ? Object.assign({}, c, { motionPreset: presetId }) : c));
          storage.set('customCharacters', updated);
          if (typeof storage.flush === 'function') storage.flush();
        }
      }
      return true;
    },

    unregister(id) {
      if (!byId.has(id)) return false;
      byId.delete(id);
      const idx = list.findIndex((c) => c.id === id);
      if (idx >= 0) list.splice(idx, 1);
      return true;
    },

    loadSavedCustoms(storage) {
      const saved = storage.get('customCharacters', []);
      if (!Array.isArray(saved)) return;
      saved.forEach((raw) => {
        if (raw && raw.id && raw.sheetDataUrl) {
          this.registerCustom(raw);
        }
      });
    },

    get(id, includeHidden = true) {
      const found = byId.get(id);
      if (found && (includeHidden || !found.hidden)) return found;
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
