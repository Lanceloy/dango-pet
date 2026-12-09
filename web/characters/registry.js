window.PetApp = window.PetApp || {};

(function () {
  const list = [];
  const byId = new Map();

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
      nap:    { row: clampRow(rm.nap),   frames: cols, fps: Math.max(0.8, fps * 0.35) }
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

    const customActions = Array.isArray(raw.customActions) && raw.customActions.length > 0
      ? raw.customActions
      : [
          {
            id: 'salute',
            label: '✨ 开心打招呼',
            duration: 1.4,
            particle: 'heart',
            sfx: 'happy',
            line: (raw.lines && raw.lines.greeting) || raw.greeting || chatLines[0]
          }
        ];

    return {
      id: raw.id,
      name: raw.name || '自定义伙伴',
      shortTitle: raw.shortTitle || `✨ ${raw.name || '自定义伙伴'} 的工具箱`,
      badge: raw.badge || '自定义',
      isCustom: true,
      hidden: Boolean(raw.hidden),
      type: 'spritesheet',
      sheetUrl: raw.sheetDataUrl,
      frameWidth: frameW,
      frameHeight: frameH,
      baseScale: baseScale,
      groundOffset: raw.groundOffset !== undefined ? Number(raw.groundOffset) : 4,
      facing: raw.facing === 'left' ? 'left' : 'right',
      isStaticSingle: (rows === 1 && cols === 1 && !raw.animations),
      animations: mergedAnims,
      accessories: [],
      customActions: customActions,
      lines: Object.assign(defaultLines, raw.lines || {}),
      _rawCustom: raw
    };
  }

  window.PetApp.characters = {
    getDefaultRowMap,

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
