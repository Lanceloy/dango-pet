window.PetApp = window.PetApp || {};

(function () {
  const MAX_MAIL_DISPLAY = 10;
  const SHARDS_PER_POSTCARD = 4;

  const RARITY_GROUPS = [
    { key: 'common', label: '常驻小物' },
    { key: 'rare', label: '工坊精选' },
    { key: 'epic', label: '镇长典藏' }
  ];

  const RARITY_ALIAS = {
    common: 'common',
    regular: 'common',
    basic: 'common',
    normal: 'common',
    '常驻小物': 'common',
    fine: 'rare',
    rare: 'rare',
    uncommon: 'rare',
    craft: 'rare',
    workshop: 'rare',
    featured: 'rare',
    '工坊精选': 'rare',
    heirloom: 'epic',
    epic: 'epic',
    legendary: 'epic',
    mayor: 'epic',
    collector: 'epic',
    special: 'epic',
    '镇长典藏': 'epic'
  };

  const SLOT_LABELS = {
    head: '头饰',
    hat: '头饰',
    headgear: '头饰',
    face: '面饰',
    eye: '面饰',
    eyes: '面饰',
    glasses: '面饰',
    neck: '颈饰',
    scarf: '颈饰',
    collar: '颈饰',
    back: '背饰',
    cape: '背饰',
    wing: '背饰',
    hand: '手持',
    held: '手持',
    prop: '手持',
    body: '配饰',
    outfit: '配饰',
    desk: '桌面摆件',
    decor: '桌面摆件',
    deskDecor: '桌面摆件',
    furniture: '桌面摆件',
    desk_decor: '桌面摆件',
    badge: '徽章'
  };

  const WEAR_HEAD_SLOTS = new Set(['head', 'hat', 'headgear', 'face', 'eye', 'eyes', 'glasses']);
  const DESK_SLOTS = new Set(['desk', 'decor', 'deskDecor', 'desk_decor', 'furniture']);

  const MOOD_TIER_MAP = {
    low: { label: '安静想念', level: 'low' },
    quiet: { label: '安静想念', level: 'low' },
    missing: { label: '安静想念', level: 'low' },
    lonely: { label: '安静想念', level: 'low' },
    cozy: { label: '安静想念', level: 'low' },
    '安静想念': { label: '安静想念', level: 'low' },
    mid: { label: '平静值守', level: 'mid' },
    calm: { label: '平静值守', level: 'mid' },
    normal: { label: '平静值守', level: 'mid' },
    steady: { label: '平静值守', level: 'mid' },
    '平静值守': { label: '平静值守', level: 'mid' },
    high: { label: '雀跃巡逻', level: 'high' },
    happy: { label: '雀跃巡逻', level: 'high' },
    joyful: { label: '雀跃巡逻', level: 'high' },
    cheerful: { label: '雀跃巡逻', level: 'high' },
    bright: { label: '雀跃巡逻', level: 'high' },
    '雀跃巡逻': { label: '雀跃巡逻', level: 'high' }
  };

  const ENERGY_TIER_MAP = {
    low: { label: '犯困', level: 'low' },
    sleepy: { label: '犯困', level: 'low' },
    tired: { label: '犯困', level: 'low' },
    drowsy: { label: '犯困', level: 'low' },
    '犯困': { label: '犯困', level: 'low' },
    mid: { label: '正常', level: 'mid' },
    normal: { label: '正常', level: 'mid' },
    steady: { label: '正常', level: 'mid' },
    '正常': { label: '正常', level: 'mid' },
    high: { label: '充沛', level: 'high' },
    full: { label: '充沛', level: 'high' },
    energetic: { label: '充沛', level: 'high' },
    peppy: { label: '充沛', level: 'high' },
    '充沛': { label: '充沛', level: 'high' }
  };

  const REASON_COPY = {
    insufficient_stars: '星星还差一点，慢慢攒就好。',
    not_enough_stars: '星星还差一点，慢慢攒就好。',
    already_owned: '这件小物已经在背包里啦。',
    already_claimed: '这封信已经领过星星啦。',
    insufficient: '星星还差一点，慢慢攒就好。',
    owned: '这件小物已经在背包里啦。',
    full_cooldown: '肚子圆了，食物先留在马鞍袋里。',
    decor_full: '桌面摆件位满啦，亲密度提升后能多摆一件。',
    not_owned: '背包里还没有这件，先去杂货铺看看。',
    unknown: '小镇杂货铺里没找到这件。',
    not_owned: '背包里还没有这份零食，先买一份吧。',
    no_stock: '背包里还没有这份零食，先买一份吧。',
    queue_full: '桌宠嘴里还嚼着呢，稍等一小会儿再投喂吧。',
    busy: '桌宠正忙着巡逻，稍等一小会儿再试吧。',
    decor_slots_full: '桌面摆件位已经摆满啦，先收起一件或等亲密度提升吧。',
    slots_full: '桌面摆件位已经摆满啦，先收起一件或等亲密度提升吧。'
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function toList(catalog) {
    if (!catalog) return [];
    if (Array.isArray(catalog)) {
      return catalog.filter((item) => item && typeof item === 'object');
    }
    if (typeof catalog === 'object') {
      return Object.keys(catalog)
        .map((key) => {
          const val = catalog[key];
          if (!val || typeof val !== 'object') return null;
          return val.id ? val : Object.assign({ id: key }, val);
        })
        .filter(Boolean);
    }
    return [];
  }

  function hasInCollection(col, id) {
    if (!col || !id) return false;
    if (Array.isArray(col)) {
      return col.some((entry) => {
        if (typeof entry === 'string') return entry === id;
        return entry && typeof entry === 'object' && entry.id === id;
      });
    }
    if (col instanceof Set) return col.has(id);
    if (typeof col === 'object') return Boolean(col[id]);
    return false;
  }

  function countCollection(col) {
    if (!col) return 0;
    if (Array.isArray(col)) return col.length;
    if (col instanceof Set) return col.size;
    if (typeof col === 'object') {
      return Object.keys(col).filter((k) => Boolean(col[k])).length;
    }
    return 0;
  }

  function clampPct(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(100, num));
  }

  function safeInt(n, fallback) {
    const num = Number(n);
    if (!Number.isFinite(num)) return fallback || 0;
    return Math.round(num);
  }

  function resolveTier(rawTier, numericVal, map, fallbackLabels) {
    if (typeof rawTier === 'string' && rawTier.trim()) {
      const key = rawTier.trim();
      if (map[key]) return map[key];
      const lower = key.toLowerCase();
      if (map[lower]) return map[lower];
      return { label: key, level: 'mid' };
    }
    if (rawTier && typeof rawTier === 'object') {
      const candidate = rawTier.label || rawTier.name || rawTier.id || rawTier.tier;
      if (typeof candidate === 'string' && candidate.trim()) {
        return resolveTier(candidate, numericVal, map, fallbackLabels);
      }
    }
    if (numericVal < 35) return { label: fallbackLabels[0], level: 'low' };
    if (numericVal < 75) return { label: fallbackLabels[1], level: 'mid' };
    return { label: fallbackLabels[2], level: 'high' };
  }

  function getLevelThreshold(entry) {
    if (!entry || typeof entry !== 'object') return 0;
    const raw = entry.min ?? entry.threshold ?? entry.minBond ?? entry.bond ?? entry.points ?? entry.required ?? 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  function computeBondProgress(bondValue, bondLevel, bondTitle, bondLevelsRaw) {
    const bond = Math.max(0, safeInt(bondValue, 0));
    const levels = toList(bondLevelsRaw).slice().sort((a, b) => getLevelThreshold(a) - getLevelThreshold(b));
    let curIdx = -1;
    for (let i = 0; i < levels.length; i++) {
      const lv = levels[i];
      if (bondLevel !== undefined && lv.level !== undefined && Number(lv.level) === Number(bondLevel)) {
        curIdx = i;
        break;
      }
      if (getLevelThreshold(lv) <= bond) curIdx = i;
    }

    const curEntry = curIdx >= 0 ? levels[curIdx] : null;
    const nextEntry = curIdx >= 0 && curIdx + 1 < levels.length
      ? levels[curIdx + 1]
      : (curIdx === -1 && levels.length > 0 ? levels[0] : null);

    const resolvedLevel = bondLevel !== undefined && bondLevel !== null
      ? bondLevel
      : (curEntry && curEntry.level !== undefined ? curEntry.level : 1);
    const resolvedTitle = (typeof bondTitle === 'string' && bondTitle.trim())
      ? bondTitle.trim()
      : ((curEntry && (curEntry.title || curEntry.name)) || '初遇搭档');

    if (levels.length === 0) {
      return {
        level: resolvedLevel,
        title: resolvedTitle,
        pct: clampPct(bond),
        progressText: `${bond}`,
        isMax: false
      };
    }

    if (!nextEntry) {
      return {
        level: resolvedLevel,
        title: resolvedTitle,
        pct: 100,
        progressText: '已满阶',
        isMax: true
      };
    }

    const curMin = curEntry ? getLevelThreshold(curEntry) : 0;
    const nextMin = getLevelThreshold(nextEntry);
    const span = nextMin - curMin;
    const pct = span > 0
      ? clampPct(((bond - curMin) / span) * 100)
      : clampPct((bond / Math.max(1, nextMin)) * 100);

    return {
      level: resolvedLevel,
      title: resolvedTitle,
      pct,
      progressText: `${bond} / ${nextMin}`,
      isMax: false
    };
  }

  function normalizePrefValue(val) {
    if (val === 'favorite' || val === 'fav' || val === 'love' || val === '最爱' || val === 2) {
      return { kind: 'fav', label: '最爱' };
    }
    if (val === 'like' || val === 'liked' || val === '喜欢' || val === 1) {
      return { kind: 'like', label: '喜欢' };
    }
    return { kind: 'none', label: '—' };
  }

  function getFoodPreference(food, charId, engine) {
    if (!food || !charId) return { kind: 'none', label: '—' };
    if (engine && typeof engine.getFoodPreference === 'function') {
      try {
        const res = engine.getFoodPreference(food.id, charId);
        if (res) return normalizePrefValue(res);
      } catch (_) {}
    }
    const prefMap = food.prefs || food.preferences || food.charPrefs;
    if (prefMap && typeof prefMap === 'object' && !Array.isArray(prefMap) && prefMap[charId] !== undefined) {
      return normalizePrefValue(prefMap[charId]);
    }
    if (hasInCollection(food.favoriteBy || food.favorites || food.favChars, charId) || food.favorite === charId) {
      return { kind: 'fav', label: '最爱' };
    }
    if (hasInCollection(food.likedBy || food.likes || food.likeChars, charId) || food.like === charId) {
      return { kind: 'like', label: '喜欢' };
    }
    const charTable = engine && (engine.CHAR_PREFS || engine.FOOD_PREFS || engine.PREFERENCES);
    if (charTable && typeof charTable === 'object' && charTable[charId]) {
      const entry = charTable[charId];
      if (typeof entry === 'object') {
        if (entry[food.id] !== undefined) return normalizePrefValue(entry[food.id]);
        if (hasInCollection(entry.favorite || entry.favorites, food.id)) return { kind: 'fav', label: '最爱' };
        if (hasInCollection(entry.like || entry.likes, food.id)) return { kind: 'like', label: '喜欢' };
      }
    }
    return { kind: 'none', label: '—' };
  }

  function isDeskDecorItem(item) {
    if (!item || typeof item !== 'object') return false;
    if (item.isDeskDecor || item.isDecor) return true;
    const slot = String(item.slot || item.kind || item.type || item.category || '');
    return DESK_SLOTS.has(slot);
  }

  function getSlotLabel(item) {
    if (!item || typeof item !== 'object') return '配饰';
    if (typeof item.slotLabel === 'string' && item.slotLabel.trim()) return item.slotLabel.trim();
    const slot = String(item.slot || item.kind || '');
    if (SLOT_LABELS[slot]) return SLOT_LABELS[slot];
    return isDeskDecorItem(item) ? '桌面摆件' : '配饰';
  }

  function isAccessoryEquipped(item, charId, inventory) {
    if (!item || !inventory) return false;
    if (isDeskDecorItem(item)) {
      return hasInCollection(inventory.deskDecors, item.id);
    }
    const byChar = inventory.equippedByChar;
    if (!byChar || typeof byChar !== 'object' || !charId) return false;
    const charEquipped = byChar[charId];
    if (!charEquipped) return false;
    if (Array.isArray(charEquipped) || charEquipped instanceof Set) {
      return hasInCollection(charEquipped, item.id);
    }
    if (typeof charEquipped === 'object') {
      if (charEquipped[item.id] === true) return true;
      return Object.keys(charEquipped).some((k) => charEquipped[k] === item.id);
    }
    return false;
  }

  function getEquipButtonLabel(item, equipped) {
    if (isDeskDecorItem(item)) return equipped ? '收起' : '摆上';
    if (equipped) return '卸下';
    const slot = String((item && item.slot) || '');
    return WEAR_HEAD_SLOTS.has(slot) ? '戴上' : '穿上';
  }

  function sanitizeCssColor(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) return trimmed;
    if (/^(rgb|hsl)a?\([\d\s.,%/-]+\)$/i.test(trimmed)) return trimmed;
    return '';
  }

  function formatReason(reason) {
    if (!reason) return '';
    const key = String(reason).trim();
    if (REASON_COPY[key]) return REASON_COPY[key];
    return key;
  }

  function normalizeDecorSlots(decorSlots, deskDecors) {
    const usedFromInv = countCollection(deskDecors);
    if (typeof decorSlots === 'number' && Number.isFinite(decorSlots)) {
      return { used: usedFromInv, max: Math.max(0, Math.floor(decorSlots)) };
    }
    if (decorSlots && typeof decorSlots === 'object') {
      const maxVal = Number(decorSlots.max ?? decorSlots.total ?? decorSlots.limit ?? decorSlots.capacity ?? 0);
      const usedVal = Number(decorSlots.used ?? decorSlots.current ?? usedFromInv);
      return {
        used: Number.isFinite(usedVal) ? Math.max(0, Math.floor(usedVal)) : usedFromInv,
        max: Number.isFinite(maxVal) ? Math.max(0, Math.floor(maxVal)) : 0
      };
    }
    return { used: usedFromInv, max: 0 };
  }

  function resolveOwnedPostcards(rawOwned, postcardCatalog) {
    const catalogList = toList(postcardCatalog);
    const byId = new Map();
    for (let i = 0; i < catalogList.length; i++) {
      const pc = catalogList[i];
      if (pc.id) byId.set(pc.id, pc);
    }

    const ids = [];
    if (Array.isArray(rawOwned)) {
      for (let i = 0; i < rawOwned.length; i++) {
        const entry = rawOwned[i];
        if (typeof entry === 'string') ids.push(entry);
        else if (entry && typeof entry === 'object') {
          if (entry.title || entry.name) {
            ids.push({ id: entry.id || `pc_${i}`, title: entry.title || entry.name });
          } else if (entry.id) {
            ids.push(entry.id);
          }
        }
      }
    } else if (rawOwned && typeof rawOwned === 'object') {
      Object.keys(rawOwned).forEach((k) => {
        if (rawOwned[k]) ids.push(k);
      });
    }

    return ids.map((entry) => {
      if (entry && typeof entry === 'object') return entry.title;
      const meta = byId.get(entry);
      return (meta && (meta.title || meta.name)) || String(entry);
    });
  }

  function renderFallback(container, message) {
    container.textContent = '';
    const box = el('div', 'town-fallback', message);
    box.setAttribute('role', 'status');
    container.appendChild(box);
  }

  window.PetApp.tools.register({
    id: 'town',
    tabLabel: '小镇',
    order: 5,

    mount(container, api) {
      if (!api || !api.town || typeof api.town.getSnapshot !== 'function') {
        renderFallback(container, '小镇引擎未加载');
        return () => {};
      }

      let unmounted = false;
      let feedbackMsg = '';
      let feedbackTimer = null;

      const isQuiet = () => Boolean(typeof api.getQuietMode === 'function' && api.getQuietMode());

      const safeSay = (text, ms) => {
        if (!text || isQuiet()) return;
        if (typeof api.say === 'function') {
          api.say(String(text), ms || 2800);
        }
      };

      const safeAudio = (method) => {
        if (isQuiet()) return;
        if (api.audio && typeof api.audio[method] === 'function') {
          try { api.audio[method](); } catch (_) {}
        }
      };

      const root = el('div', 'town-root');
      container.textContent = '';
      container.appendChild(root);

      const showFeedback = (text) => {
        clearTimeout(feedbackTimer);
        feedbackMsg = text ? String(text) : '';
        const node = root.querySelector('.town-feedback');
        if (node) {
          node.textContent = feedbackMsg;
          node.classList.toggle('is-visible', Boolean(feedbackMsg));
        }
        if (feedbackMsg) {
          feedbackTimer = setTimeout(() => {
            feedbackMsg = '';
            const cur = root.querySelector('.town-feedback');
            if (cur) {
              cur.textContent = '';
              cur.classList.remove('is-visible');
            }
          }, 3200);
        }
      };

      const renderBar = (labelText, valueText, pct, fillModClass) => {
        const row = el('div', 'town-bar-row');
        const head = el('div', 'town-bar-head');
        head.append(
          el('span', 'town-bar-label', labelText),
          el('span', 'town-bar-val', valueText)
        );
        const track = el('div', 'town-bar-track');
        track.setAttribute('role', 'progressbar');
        track.setAttribute('aria-label', labelText);
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        track.setAttribute('aria-valuenow', String(Math.round(clampPct(pct))));

        const fill = el('div', `town-bar-fill ${fillModClass || ''}`.trim());
        fill.style.width = `${clampPct(pct)}%`;
        track.appendChild(fill);
        row.append(head, track);
        return row;
      };

      const render = () => {
        if (unmounted) return;
        let snap = null;
        try {
          snap = api.town.getSnapshot();
        } catch (err) {
          console.error('[Town] getSnapshot failed:', err);
        }
        if (!snap || typeof snap !== 'object') {
          renderFallback(container, '小镇引擎未加载');
          return;
        }
        if (!root.parentNode) {
          container.textContent = '';
          container.appendChild(root);
        }

        const prevScroll = container.scrollTop;
        const engine = (window.PetApp && window.PetApp.townEngine) || {};
        const state = (snap.state && typeof snap.state === 'object') ? snap.state : {};
        const wallet = (snap.wallet && typeof snap.wallet === 'object') ? snap.wallet : {};
        const inventory = (snap.inventory && typeof snap.inventory === 'object') ? snap.inventory : {};
        const mail = (snap.mail && typeof snap.mail === 'object') ? snap.mail : {};
        const tiers = (snap.tiers && typeof snap.tiers === 'object') ? snap.tiers : {};
        const activeChar = typeof api.getCharacter === 'function' ? api.getCharacter() : null;
        const currentCharId = (activeChar && activeChar.id) || '';

        const stars = Math.max(0, safeInt(wallet.stars, 0));
        const moodVal = clampPct(safeInt(state.mood, 0));
        const energyVal = clampPct(safeInt(state.energy, 0));
        const moodTier = resolveTier(tiers.mood ?? tiers.moodTier, moodVal, MOOD_TIER_MAP, ['安静想念', '平静值守', '雀跃巡逻']);
        const energyTier = resolveTier(tiers.energy ?? tiers.energyTier, energyVal, ENERGY_TIER_MAP, ['犯困', '正常', '充沛']);
        const bondInfo = computeBondProgress(state.bond, snap.bondLevel, snap.bondTitle, engine.BOND_LEVELS);

        const frag = document.createDocumentFragment();

        // === 1. 状态头 ===
        const headerCard = el('section', 'town-card town-header-card');
        const heroRow = el('div', 'town-hero-row');

        const walletBox = el('div', 'town-wallet');
        const starGlyph = el('span', 'town-star-icon', '★');
        starGlyph.setAttribute('aria-hidden', 'true');
        const starNum = el('span', 'town-star-num', String(stars));
        const starUnit = el('span', 'town-star-unit', '星星');
        walletBox.append(starGlyph, starNum, starUnit);

        const bondPill = el('span', 'town-bond-pill', `Lv.${bondInfo.level} ${bondInfo.title}`);
        heroRow.append(walletBox, bondPill);

        const barsWrap = el('div', 'town-bars');
        barsWrap.append(
          renderBar('心情', `${Math.round(moodVal)} · ${moodTier.label}`, moodVal, `town-bar-mood is-${moodTier.level}`),
          renderBar('精力', `${Math.round(energyVal)} · ${energyTier.label}`, energyVal, `town-bar-energy is-${energyTier.level}`),
          renderBar('亲密度', bondInfo.progressText, bondInfo.pct, 'town-bar-bond')
        );

        const noteEl = el('div', 'town-note', '状态只影响它的小动作和台词，不锁任何功能');
        headerCard.append(heroRow, barsWrap, noteEl);

        if (state.clockSkewGuard) {
          headerCard.appendChild(el('div', 'town-clock-note', '镇口钟楼正在校准时间'));
        }

        const feedbackEl = el('div', 'town-feedback' + (feedbackMsg ? ' is-visible' : ''), feedbackMsg);
        feedbackEl.setAttribute('role', 'status');
        feedbackEl.setAttribute('aria-live', 'polite');
        headerCard.appendChild(feedbackEl);

        frag.appendChild(headerCard);

        // === 2. 小镇邮箱 ===
        const mailSection = el('section', 'town-section');
        const inboxRaw = Array.isArray(mail.inbox) ? mail.inbox.filter((m) => m && typeof m === 'object') : [];
        const unclaimedItems = [];
        const claimedItems = [];
        for (let i = 0; i < inboxRaw.length; i++) {
          const item = inboxRaw[i];
          if (item.claimed || item.claimedAt) claimedItems.push(item);
          else unclaimedItems.push(item);
        }
        const sortedMail = unclaimedItems.concat(claimedItems).slice(0, MAX_MAIL_DISPLAY);
        const unclaimedCount = typeof snap.unclaimedMail === 'number'
          ? Math.max(0, Math.floor(snap.unclaimedMail))
          : unclaimedItems.length;

        const mailLabel = el('div', 'section-label');
        mailLabel.append(
          el('span', '', '小镇邮箱'),
          el('span', unclaimedCount > 0 ? 'town-count-accent' : '', unclaimedCount > 0 ? `未领 ${unclaimedCount} 封` : '已查收')
        );
        mailSection.appendChild(mailLabel);

        // Postcards & shards progress row
        const shardsRaw = typeof state.shards === 'object' && state.shards !== null
          ? (state.shards.count ?? state.shards.current ?? 0)
          : state.shards;
        const shardsCount = Math.max(0, safeInt(shardsRaw, 0));
        const ownedPostcards = resolveOwnedPostcards(state.postcards, engine.POSTCARDS);

        const postcardBox = el('div', 'town-card town-postcards-card');
        const pcHead = el('div', 'town-postcards-head');
        pcHead.append(
          el('span', 'town-postcards-title', '远方明信片'),
          el('span', 'town-shards-pill', `来信碎片 ${shardsCount}/${SHARDS_PER_POSTCARD}`)
        );
        postcardBox.appendChild(pcHead);

        const pcRow = el('div', 'town-postcard-list');
        if (ownedPostcards.length === 0) {
          pcRow.appendChild(el('span', 'town-muted-line', '攒满 4 枚碎片就会收到一张来自小镇远方的明信片。'));
        } else {
          for (let i = 0; i < ownedPostcards.length; i++) {
            pcRow.appendChild(el('span', 'town-postcard-chip', ownedPostcards[i]));
          }
        }
        postcardBox.appendChild(pcRow);
        mailSection.appendChild(postcardBox);

        // Mail list
        if (sortedMail.length === 0) {
          mailSection.appendChild(window.PetApp.guideUi ? window.PetApp.guideUi.emptyState('townMail') : el('div', 'town-empty', '邮筒里空荡荡的，晚风会替你捎来下一封小镇来信。'));
        } else {
          const mailList = el('div', 'town-mail-list');
          for (let i = 0; i < sortedMail.length; i++) {
            const m = sortedMail[i];
            const isClaimed = Boolean(m.claimed || m.claimedAt);
            const mailStars = Math.max(0, safeInt(m.stars ?? (m.reward && m.reward.stars) ?? m.rewardStars ?? 0, 0));
            const titleText = String(m.title || m.subject || '小镇来信');
            const bodyText = String(m.body || m.text || m.content || '');

            const row = el('div', 'town-card town-mail-item' + (isClaimed ? ' is-claimed' : ''));
            const top = el('div', 'town-mail-top');
            top.appendChild(el('span', 'town-mail-title', titleText));
            if (mailStars > 0) {
              top.appendChild(el('span', 'town-mail-stars', `+${mailStars}★`));
            }
            row.appendChild(top);

            if (bodyText) {
              row.appendChild(el('div', 'town-mail-body', bodyText));
            }

            const foot = el('div', 'town-mail-foot');
            if (isClaimed) {
              foot.appendChild(el('span', 'town-claimed-tag', '已领取'));
            } else {
              const claimBtn = el('button', 'px-btn primary town-btn-xs', '领取');
              claimBtn.type = 'button';
              claimBtn.disabled = typeof api.town.claimMail !== 'function';
              claimBtn.addEventListener('click', () => {
                if (typeof api.town.claimMail !== 'function') return;
                let res = null;
                try {
                  res = api.town.claimMail(m.id);
                } catch (err) {
                  console.error('[Town] claimMail failed:', err);
                }
                if (res && res.ok) {
                  safeAudio('happy');
                  if (typeof api.townAnnounce === 'function') api.townAnnounce(res);
                  const got = safeInt(res.stars, mailStars);
                  if (got > 0) showFeedback(`收下了 ${got}★ 星星，邮筒轻了一点。`);
                  if (typeof res.line === 'string' && res.line.trim()) {
                    safeSay(res.line.trim(), 2600);
                  }
                } else if (res && res.reason) {
                  showFeedback(formatReason(res.reason));
                }
                render();
              });
              foot.appendChild(claimBtn);
            }
            row.appendChild(foot);
            mailList.appendChild(row);
          }
          mailSection.appendChild(mailList);
        }
        frag.appendChild(mailSection);

        // === 3. 杂货铺·食物 ===
        const foodSection = el('section', 'town-section');
        const foodCatalog = toList(engine.FOOD_CATALOG);
        const foodInv = (inventory.foods && typeof inventory.foods === 'object') ? inventory.foods : {};

        const foodLabel = el('div', 'section-label');
        foodLabel.append(
          el('span', '', '杂货铺·食物'),
          el('span', '', `${foodCatalog.length} 种风味`)
        );
        foodSection.appendChild(foodLabel);

        if (foodCatalog.length === 0) {
          foodSection.appendChild(window.PetApp.guideUi ? window.PetApp.guideUi.emptyState('townFood') : el('div', 'town-empty', '杂货铺刚开张，食物货架还在整理中。'));
        } else {
          const foodGrid = el('div', 'town-shop-grid');
          for (let i = 0; i < foodCatalog.length; i++) {
            const food = foodCatalog[i];
            const price = Math.max(0, safeInt(food.price ?? food.cost ?? food.stars ?? 0, 0));
            const moodGain = safeInt(food.mood ?? food.moodDelta ?? (food.effects && food.effects.mood) ?? 0, 0);
            const energyGain = safeInt(food.energy ?? food.energyDelta ?? (food.effects && food.effects.energy) ?? 0, 0);
            const ownedCount = Math.max(0, safeInt(foodInv[food.id], 0));
            const pref = getFoodPreference(food, currentCharId, engine);
            const displayName = (food.icon ? `${food.icon} ` : '') + String(food.name || food.label || food.id);

            const card = el('div', 'town-card town-shop-card');
            const head = el('div', 'town-item-head');
            const nameEl = el('span', 'town-item-name', displayName);
            nameEl.title = displayName;
            const prefEl = el('span', `town-pref-badge is-${pref.kind}`, pref.label);
            head.append(nameEl, prefEl);

            const stats = el('div', 'town-item-meta');
            stats.append(
              el('span', 'town-price', `★${price}`),
              el('span', 'town-owned-count', `存 ${ownedCount}`)
            );

            const effectParts = [];
            if (moodGain !== 0) effectParts.push(`心情${moodGain > 0 ? '+' : ''}${moodGain}`);
            if (energyGain !== 0) effectParts.push(`精力${energyGain > 0 ? '+' : ''}${energyGain}`);
            const effectEl = el('div', 'town-item-effect', effectParts.length > 0 ? effectParts.join(' · ') : '温润小点');

            const actions = el('div', 'town-card-actions');

            const buyBtn = el('button', 'px-btn town-btn-xs', '购买');
            buyBtn.type = 'button';
            const canBuyFood = typeof api.town.buyItem === 'function' && stars >= price;
            buyBtn.disabled = !canBuyFood;
            if (typeof api.town.buyItem !== 'function') {
              buyBtn.title = '商店暂时打烊中';
            } else if (stars < price) {
              buyBtn.title = `星星还差 ${price - stars}★，做会儿事慢慢攒`;
            }
            buyBtn.addEventListener('click', () => {
              if (typeof api.town.buyItem !== 'function') return;
              let res = null;
              try {
                res = api.town.buyItem('food', food.id);
              } catch (err) {
                console.error('[Town] buyItem(food) failed:', err);
              }
              if (res && res.ok) {
                safeAudio('pop');
                showFeedback(`买下了一份${food.name || food.label || '零食'}。`);
              } else if (res && res.reason) {
                showFeedback(formatReason(res.reason));
              }
              render();
            });

            const feedBtn = el('button', 'px-btn green town-btn-xs', '投喂');
            feedBtn.type = 'button';
            const canFeed = typeof api.feedTownFood === 'function' && ownedCount > 0;
            feedBtn.disabled = !canFeed;
            if (typeof api.feedTownFood !== 'function') {
              feedBtn.title = '暂时无法投喂';
            } else if (ownedCount <= 0) {
              feedBtn.title = '背包里还没有这份零食，先买一份吧';
            }
            feedBtn.addEventListener('click', () => {
              if (typeof api.feedTownFood !== 'function') return;
              let res = null;
              try {
                res = api.feedTownFood(food.id);
              } catch (err) {
                console.error('[Town] feedTownFood failed:', err);
              }
              if (res && res.ok) {
                safeAudio('pop');
                if (typeof res.line === 'string' && res.line.trim()) {
                  safeSay(res.line.trim(), 2800);
                }
              } else if (res && res.reason) {
                showFeedback(formatReason(res.reason));
              }
              render();
            });

            actions.append(buyBtn, feedBtn);
            card.append(head, stats, effectEl, actions);
            foodGrid.appendChild(card);
          }
          foodSection.appendChild(foodGrid);
        }
        frag.appendChild(foodSection);

        // === 4. 杂货铺·饰品 ===
        const accSection = el('section', 'town-section');
        const accCatalog = toList(engine.ACCESSORY_CATALOG);
        const slotInfo = normalizeDecorSlots(snap.decorSlots, inventory.deskDecors);

        const accLabel = el('div', 'section-label');
        accLabel.append(
          el('span', '', '杂货铺·饰品'),
          el('span', '', `${accCatalog.length} 件小物`)
        );
        accSection.appendChild(accLabel);

        const accNotes = el('div', 'town-acc-notes');
        accNotes.append(
          el('div', 'town-decor-note', `桌面摆件位 ${slotInfo.used}/${slotInfo.max}（亲密度提升增加）`),
          el('div', 'town-wardrobe-note', '原有配件在「换装」页，免费穿戴，不重复收费。')
        );
        accSection.appendChild(accNotes);

        if (accCatalog.length === 0) {
          accSection.appendChild(window.PetApp.guideUi ? window.PetApp.guideUi.emptyState('townAcc') : el('div', 'town-empty', '工坊橱窗还在布置中，稍后再来逛逛吧。'));
        } else {
          const buckets = { common: [], rare: [], epic: [] };
          for (let i = 0; i < accCatalog.length; i++) {
            const item = accCatalog[i];
            const rawRarity = String(item.rarity || item.tier || 'common').trim();
            const key = RARITY_ALIAS[rawRarity] || RARITY_ALIAS[rawRarity.toLowerCase()] || 'common';
            buckets[key].push(item);
          }

          for (let g = 0; g < RARITY_GROUPS.length; g++) {
            const grp = RARITY_GROUPS[g];
            const list = buckets[grp.key];
            if (!list || list.length === 0) continue;

            const grpHead = el('div', 'town-group-label');
            grpHead.append(
              el('span', `town-rarity-tag is-${grp.key}`, grp.label),
              el('span', 'town-group-count', `${list.length} 件`)
            );
            accSection.appendChild(grpHead);

            const accGrid = el('div', 'town-shop-grid');
            for (let i = 0; i < list.length; i++) {
              const item = list[i];
              const price = Math.max(0, safeInt(item.price ?? item.cost ?? item.stars ?? 0, 0));
              const isOwned = hasInCollection(inventory.owned, item.id);
              const isEquipped = isOwned && isAccessoryEquipped(item, currentCharId, inventory);
              const itemName = String(item.name || item.label || item.id);
              const slotLabel = getSlotLabel(item);
              const safeColor = sanitizeCssColor(item.color || item.swatch || item.tint || item.accent);

              const card = el('div', 'town-card town-shop-card' + (isEquipped ? ' is-equipped' : ''));
              const head = el('div', 'town-item-head');
              const nameWrap = el('span', 'town-item-name-wrap');
              const dot = el('span', 'town-color-dot');
              dot.setAttribute('aria-hidden', 'true');
              if (safeColor) dot.style.backgroundColor = safeColor;
              const nameSpan = el('span', 'town-item-name', itemName);
              nameSpan.title = itemName;
              nameWrap.append(dot, nameSpan);
              head.appendChild(nameWrap);

              const meta = el('div', 'town-item-meta');
              meta.appendChild(el('span', 'town-slot-tag', slotLabel));
              if (isOwned) {
                meta.appendChild(el('span', 'town-owned-tag', '已拥有'));
              } else {
                meta.appendChild(el('span', 'town-price', `★${price}`));
              }

              const actions = el('div', 'town-card-actions');
              if (!isOwned) {
                const buyBtn = el('button', 'px-btn town-btn-xs', '购买');
                buyBtn.type = 'button';
                const canBuyAcc = typeof api.town.buyItem === 'function' && stars >= price;
                buyBtn.disabled = !canBuyAcc;
                if (typeof api.town.buyItem !== 'function') {
                  buyBtn.title = '商店暂时打烊中';
                } else if (stars < price) {
                  buyBtn.title = `星星还差 ${price - stars}★，慢慢攒就好`;
                }
                buyBtn.addEventListener('click', () => {
                  if (typeof api.town.buyItem !== 'function') return;
                  let res = null;
                  try {
                    res = api.town.buyItem('accessory', item.id);
                  } catch (err) {
                    console.error('[Town] buyItem(accessory) failed:', err);
                  }
                  if (res && res.ok) {
                    safeAudio('happy');
                    showFeedback(`把「${itemName}」带回小镇啦。`);
                  } else if (res && res.reason) {
                    showFeedback(formatReason(res.reason));
                  }
                  render();
                });
                actions.appendChild(buyBtn);
              } else {
                const equipLabel = getEquipButtonLabel(item, isEquipped);
                const eqBtn = el(
                  'button',
                  'px-btn town-btn-xs' + (isEquipped ? ' town-btn-equipped' : ' primary'),
                  equipLabel
                );
                eqBtn.type = 'button';
                eqBtn.disabled = typeof api.toggleAccessory !== 'function';
                if (isDeskDecorItem(item) && !isEquipped && slotInfo.max > 0 && slotInfo.used >= slotInfo.max) {
                  eqBtn.title = `桌面摆件位已满（${slotInfo.used}/${slotInfo.max}），先收起一件或提升亲密度`;
                }
                eqBtn.addEventListener('click', () => {
                  if (typeof api.toggleAccessory !== 'function') return;
                  let res = null;
                  try {
                    res = api.toggleAccessory(item.id);
                  } catch (err) {
                    console.error('[Town] toggleAccessory failed:', err);
                  }
                  if (res && res.ok === false && res.reason) {
                    showFeedback(formatReason(res.reason));
                  } else {
                    safeAudio('pop');
                  }
                  render();
                });
                actions.appendChild(eqBtn);
              }

              card.append(head, meta, actions);
              accGrid.appendChild(card);
            }
            accSection.appendChild(accGrid);
          }
        }
        frag.appendChild(accSection);

        // === 5. 徽章墙 ===
        const badgeSection = el('section', 'town-section');
        const badgeCatalog = toList(engine.BADGES);
        let unlockedCount = 0;
        for (let i = 0; i < badgeCatalog.length; i++) {
          if (hasInCollection(state.badges, badgeCatalog[i].id)) unlockedCount++;
        }

        const badgeLabel = el('div', 'section-label');
        badgeLabel.append(
          el('span', '', '徽章墙'),
          el('span', '', `${unlockedCount}/${badgeCatalog.length}`)
        );
        badgeSection.appendChild(badgeLabel);

        if (badgeCatalog.length === 0) {
          badgeSection.appendChild(window.PetApp.guideUi ? window.PetApp.guideUi.emptyState('townBadge') : el('div', 'town-empty', '镇务纪念墙正等着你的第一枚徽章。'));
        } else {
          const badgeGrid = el('div', 'town-badge-grid');
          for (let i = 0; i < badgeCatalog.length; i++) {
            const b = badgeCatalog[i];
            const unlocked = hasInCollection(state.badges, b.id);
            const card = el('div', 'town-card town-badge-card' + (unlocked ? ' is-unlocked' : ' is-locked'));

            const head = el('div', 'town-badge-head');
            const iconEl = el('span', 'town-badge-icon');
            if (window.PetApp.iconSet) iconEl.appendChild(window.PetApp.iconSet.iconSpan(document, unlocked ? 'medal' : 'lock', 18));
            iconEl.setAttribute('aria-hidden', 'true');
            const nameEl = el('span', 'town-badge-name', String(b.name || b.title || b.id));
            head.append(iconEl, nameEl);

            const descEl = el('div', 'town-badge-desc', String(b.desc || b.description || ''));
            card.append(head, descEl);
            badgeGrid.appendChild(card);
          }
          badgeSection.appendChild(badgeGrid);
        }

        const statsObj = (state.stats && typeof state.stats === 'object') ? state.stats : {};
        const patrols = Math.max(0, safeInt(statsObj.pomodoros ?? statsObj.patrols ?? statsObj.pomoCount ?? statsObj.pomodoro ?? 0, 0));
        const todosDone = Math.max(0, safeInt(statsObj.todosTorn ?? statsObj.todos ?? statsObj.bounties ?? statsObj.todoDone ?? statsObj.todo ?? 0, 0));
        const waterCups = Math.max(0, safeInt(statsObj.waterTotal ?? statsObj.waterCups ?? statsObj.water ?? statsObj.drinks ?? statsObj.cups ?? 0, 0));
        const petsCount = Math.max(0, safeInt(statsObj.petHeads ?? statsObj.pets ?? statsObj.pats ?? statsObj.petCount ?? statsObj.headPats ?? statsObj.pet ?? 0, 0));

        const statsLine = el(
          'div',
          'town-stats-line',
          `巡逻${patrols}次·撕榜${todosDone}张·喝水${waterCups}杯·摸头${petsCount}次`
        );
        badgeSection.appendChild(statsLine);
        frag.appendChild(badgeSection);

        // === 6. 成就图鉴 (R19): badges / duo skits / mischief acts /
        // letters / postcards collection progress. Counts come from the
        // town journal (seen since R19) + existing snapshot collections;
        // nothing is back-filled or invented.
        const journalApi = window.PetApp.townJournal;
        const journal = (snap.journal && typeof snap.journal === 'object') ? snap.journal : {};
        const seenDuo = (journal.seenDuo && typeof journal.seenDuo === 'object') ? journal.seenDuo : {};
        const seenMischief = (journal.seenMischief && typeof journal.seenMischief === 'object') ? journal.seenMischief : {};
        const seenLetters = (journal.seenLetters && typeof journal.seenLetters === 'object') ? journal.seenLetters : {};
        const duoScripts = (window.PetApp.duoScripts && Array.isArray(window.PetApp.duoScripts.scripts))
          ? window.PetApp.duoScripts.scripts : [];
        const mischiefActs = (window.PetApp.mischiefEngine && Array.isArray(window.PetApp.mischiefEngine.ACTS))
          ? window.PetApp.mischiefEngine.ACTS : [];
        const letterTotal = Array.isArray(engine.DAILY_LETTERS) ? engine.DAILY_LETTERS.length : 0;
        const postcardCatalog = toList(engine.POSTCARDS);
        const atlasPostcards = resolveOwnedPostcards(state.postcards, postcardCatalog);
        const countSeen = (seen, catalog) => catalog.reduce(
          (n, item) => n + (item && seen[item.id] > 0 ? 1 : 0), 0);
        const lettersHave = Object.keys(seenLetters).filter((k) => seenLetters[k] > 0).length;
        // Mischief acts played before R19 already have real counts in the
        // director state; atlas reads max(journal, director) per act.
        const mischiefCounts = {};
        try {
          const msnap = typeof api.getMischiefSnapshot === 'function' ? api.getMischiefSnapshot() : null;
          (msnap && Array.isArray(msnap.acts) ? msnap.acts : []).forEach((act) => {
            if (act && act.id) mischiefCounts[act.id] = Math.max(0, safeInt(act.count, 0));
          });
        } catch (_) {}
        const mischiefSeenCount = (id) => Math.max(seenMischief[id] || 0, mischiefCounts[id] || 0);

        const atlasSection = el('section', 'town-section town-atlas');
        const atlasLabel = el('div', 'section-label');
        atlasLabel.append(el('span', '', '成就图鉴'));
        atlasSection.appendChild(atlasLabel);
        const atlasCard = el('div', 'town-card town-atlas-card');

        if (journalApi && typeof journalApi.atlasProgress === 'function') {
          const progress = journalApi.atlasProgress({
            badgesHave: unlockedCount, badgesTotal: badgeCatalog.length,
            duoHave: countSeen(seenDuo, duoScripts), duoTotal: duoScripts.length,
            mischiefHave: mischiefActs.reduce((n, act) => n + (mischiefSeenCount(act.id) > 0 ? 1 : 0), 0), mischiefTotal: mischiefActs.length,
            lettersHave, lettersTotal: letterTotal,
            postcardsHave: atlasPostcards.length, postcardsTotal: postcardCatalog.length
          });
          atlasLabel.appendChild(el('span', '', `${progress.have}/${progress.total} · ${progress.pct}%`));
          atlasCard.appendChild(renderBar('小镇收藏总进度',
            progress.complete ? '图鉴集齐，警长向你敬礼' : `${progress.have}/${progress.total}`,
            progress.pct, 'town-bar-bond'));
          progress.rows.forEach((row) => {
            atlasCard.appendChild(renderBar(row.label, `${row.have}/${row.total}`, row.pct, 'town-atlas-fill'));
          });
        }

        const chipGroup = (title, items) => {
          if (!items.length) return;
          const group = el('div', 'town-atlas-group');
          group.appendChild(el('div', 'town-atlas-group-title', title));
          const chips = el('div', 'town-atlas-chips');
          items.forEach((item) => {
            const chip = el('span',
              'town-atlas-chip' + (item.seen ? ' is-seen' : ' is-unseen'),
              item.seen ? item.label : '？？？');
            chip.title = item.seen
              ? `${item.label}${item.count > 1 ? ` · 已看 ${item.count} 次` : ''}`
              : '还没遇见，慢慢来';
            chips.appendChild(chip);
          });
          group.appendChild(chips);
          atlasCard.appendChild(group);
        };
        chipGroup('双人戏目录', duoScripts.map((sc) => ({
          label: String(sc.title || sc.id), seen: seenDuo[sc.id] > 0, count: seenDuo[sc.id] || 0
        })));
        chipGroup('通缉剧目', mischiefActs.map((act) => ({
          label: String(act.label || act.id), seen: mischiefSeenCount(act.id) > 0, count: mischiefSeenCount(act.id)
        })));
        chipGroup('小镇来信', Array.from({ length: letterTotal }, (_, i) => ({
          label: `第${i + 1}封`, seen: seenLetters[`letter_${i}`] > 0, count: seenLetters[`letter_${i}`] || 0
        })));
        atlasCard.appendChild(el('div', 'town-atlas-note',
          '图鉴从现在开始记账：看过的戏、收到的信都会点亮，不催进度，集齐是惊喜不是任务。周报在「邮局」页签生成。'));
        atlasSection.appendChild(atlasCard);
        frag.appendChild(atlasSection);

        root.textContent = '';
        root.appendChild(frag);
        container.scrollTop = prevScroll;
      };

      const unsubs = [];
      if (typeof api.town.subscribe === 'function') {
        try {
          const u = api.town.subscribe(() => render());
          if (typeof u === 'function') unsubs.push(u);
        } catch (err) {
          console.error('[Town] subscribe failed:', err);
        }
      }
      if (typeof api.onCharacterChanged === 'function') {
        try {
          const u = api.onCharacterChanged(() => render());
          if (typeof u === 'function') unsubs.push(u);
        } catch (_) {}
      }

      this.onShow = () => render();
      render();

      return () => {
        unmounted = true;
        clearTimeout(feedbackTimer);
        feedbackTimer = null;
        for (let i = 0; i < unsubs.length; i++) {
          try { unsubs[i](); } catch (_) {}
        }
      };
    }
  });
})();
