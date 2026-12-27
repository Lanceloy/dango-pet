window.PetApp = window.PetApp || {};

(function () {
  const REASON_MAP = Object.assign(Object.create(null), {
    locked: '亲密度还差一点，多陪陪它们就能演这出双人戏啦。',
    focus: '正在专注巡逻中，等番茄计时结束再点播双人戏吧。',
    quiet: '安静模式下双宠静默，退出安静模式后再点播吧。',
    cooldown: '刚演完还在歇口气，等冷却结束再来点播。',
    not_active: '搭档还在镇上待命，先摇铃召唤它们同屏吧。',
    dual_custom_unsupported: '首版暂不支持两只导入 PNG 同时同屏，请先换一只内置角色。',
    both_custom: '首版暂不支持两只导入 PNG 同时同屏，请先换一只内置角色。',
    custom_pair_unsupported: '首版暂不支持两只导入 PNG 同时同屏，请先换一只内置角色。',
    same_character: '主宠和副宠不能是同一只哦。',
    same_pet: '主宠和副宠不能是同一只哦。',
    busy: '它们正忙着互动呢，稍等一小会儿再试吧。',
    same_as_primary: '主宠和副宠不能是同一只哦。',
    dual_png_unsupported: '首版暂不支持两只导入图同时同屏，请先换一只内置角色。',
    time_window: '这出戏有固定时段，到点了它们会自己演给你看。',
    max_per_day: '这出戏今天已经演过啦，明天再来。',
    held: '搭档正被你拎着呢，先放它下来吧。',
    primary_busy: '主宠正忙着呢，稍等它歇口气。',
    screen_too_narrow: '当前屏幕太窄，搭档挤不进来（需要至少 640px 宽）。',
    not_found: '没找到这位搭档。',
    invalid_mode: '陪伴方式选错啦，再点一次试试。',
    needs_ask: '先选一下常驻还是串门吧。',
    unavailable: '双宠搭档功能暂未就绪。'
  });

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function isContainerVisible(container) {
    if (!container) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    const panel = typeof container.closest === 'function' ? container.closest('#toolbox-panel') : null;
    if (panel && panel.classList.contains('hidden')) return false;
    return container.offsetParent !== null || container.classList.contains('active');
  }

  function parseEpochMs(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n < 1e11 ? n * 1000 : n;
  }

  function safeInt(raw, fallback) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.floor(n);
  }

  function mapReason(reason, fallback) {
    const fb = fallback || '暂时无法完成这个操作，请稍后再试。';
    if (!reason) return fb;
    const key = String(reason).trim();
    if (!key) return fb;
    if (REASON_MAP[key]) return REASON_MAP[key];
    const lower = key.toLowerCase();
    if (REASON_MAP[lower]) return REASON_MAP[lower];
    return `${fb}（${key}）`;
  }

  function normalizeSnapshot(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const bondLevel = Math.max(0, safeInt(raw.bondLevel, 0)); // R4 bond is Lv0-based
    const catalogRaw = Array.isArray(raw.catalog) ? raw.catalog : [];
    const catalog = [];
    for (let i = 0; i < catalogRaw.length; i++) {
      const item = catalogRaw[i];
      if (!item || typeof item !== 'object') continue;
      const minBondLevel = Math.max(0, safeInt(item.minBondLevel, 0));
      const unlocked = item.unlocked !== undefined ? Boolean(item.unlocked) : bondLevel >= minBondLevel;
      const cooldownLeftMs = Math.max(0, safeInt(item.cooldownLeftMs, 0));
      let completedCount = 0;
      if (typeof item.completed === 'number' && Number.isFinite(item.completed)) {
        completedCount = Math.max(0, Math.floor(item.completed));
      } else if (item.completed === true) {
        completedCount = 1;
      }
      catalog.push({
        id: String(item.id || `skit-${i + 1}`),
        title: String(item.title || item.id || '双人小戏'),
        minBondLevel,
        unlocked,
        cooldownLeftMs,
        completedCount
      });
    }

    const candidatesRaw = Array.isArray(raw.candidates) ? raw.candidates : [];
    const candidates = [];
    for (let i = 0; i < candidatesRaw.length; i++) {
      const c = candidatesRaw[i];
      if (!c || typeof c !== 'object' || !c.id) continue;
      candidates.push({
        id: String(c.id),
        name: String(c.name || c.id),
        isCustom: Boolean(c.isCustom)
      });
    }

    return {
      available: raw.available !== false,
      active: Boolean(raw.active),
      phase: typeof raw.phase === 'string' ? raw.phase : '',
      mode: raw.mode === 'visit' ? 'visit' : (raw.mode === 'resident' ? 'resident' : ''),
      askedMode: Boolean(raw.askedMode),
      secondaryId: raw.secondaryId ? String(raw.secondaryId) : '',
      secondaryName: raw.secondaryName ? String(raw.secondaryName) : '未选搭档',
      primaryName: raw.primaryName ? String(raw.primaryName) : '主宠',
      primaryIsCustom: Boolean(raw.primaryIsCustom),
      bondLevel,
      bondTitle: raw.bondTitle ? String(raw.bondTitle) : '初遇搭档',
      expiresAt: parseEpochMs(raw.expiresAt),
      catalog,
      candidates
    };
  }

  function formatStatusText(snap, nowMs) {
    if (snap.phase === 'leaving') return '正在返回小镇';
    if (!snap.active) return '在镇上待命';
    if (snap.mode === 'visit') {
      if (snap.expiresAt > 0) {
        const leftMs = Math.max(0, snap.expiresAt - nowMs);
        if (leftMs <= 0) return '串门即将结束';
        const totalSec = Math.ceil(leftMs / 1000);
        if (totalSec < 60) return `串门中 · 剩 ${totalSec} 秒`;
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        return secs > 0 ? `串门中 · 剩 ${mins} 分 ${secs} 秒` : `串门中 · 剩 ${mins} 分钟`;
      }
      return '串门中';
    }
    if (snap.phase === 'entering') return '常驻同屏 · 赶来中';
    return '常驻同屏';
  }

  function getStatusTone(snap) {
    if (!snap.active) return 'is-standby';
    return snap.mode === 'visit' ? 'is-visit' : 'is-resident';
  }

  function runApiCall(fn, onDone) {
    try {
      const res = fn();
      if (res && typeof res.then === 'function') {
        res.then(
          (val) => onDone(val || null, null),
          (err) => onDone(null, err)
        );
      } else {
        onDone(res || null, null);
      }
    } catch (err) {
      onDone(null, err);
    }
  }

  window.PetApp.tools.register({
    id: 'duo-station',
    tabLabel: '搭档',
    order: 8, // R12: unique tab order (was duplicate/colliding)

    mount(body, api) {
      let unmounted = false;
      let lastSnap = null;
      let snapshotAt = 0;
      let expiredRefreshSent = false;
      let feedbackMsg = '';
      let feedbackIsError = false;
      let feedbackTimer = null;

      const root = el('div', 'duo-root');
      body.textContent = '';
      body.appendChild(root);

      const safeSay = (text, ms, force) => {
        if (!text || !api || typeof api.say !== 'function') return;
        try {
          api.say(String(text), ms || 2800, Boolean(force));
        } catch (_) {}
      };

      const applyFeedbackToDom = () => {
        const node = root.querySelector('.duo-feedback');
        if (!node) return;
        node.textContent = feedbackMsg;
        node.classList.toggle('is-visible', Boolean(feedbackMsg));
        node.classList.toggle('is-error', Boolean(feedbackMsg && feedbackIsError));
      };

      const showFeedback = (text, isError) => {
        clearTimeout(feedbackTimer);
        feedbackMsg = text ? String(text) : '';
        feedbackIsError = Boolean(isError);
        applyFeedbackToDom();
        if (feedbackMsg) {
          feedbackTimer = setTimeout(() => {
            feedbackMsg = '';
            feedbackIsError = false;
            applyFeedbackToDom();
          }, 3600);
        }
      };

      const hasGetSnapshot = () => Boolean(api && typeof api.getDuoSnapshot === 'function');
      const hasSummon = () => Boolean(api && typeof api.duoSummon === 'function');
      const hasDismiss = () => Boolean(api && typeof api.duoDismiss === 'function');
      const hasSwap = () => Boolean(api && typeof api.duoSwap === 'function');
      const hasSetSecondary = () => Boolean(api && typeof api.duoSetSecondary === 'function');
      const hasPlaySkit = () => Boolean(api && typeof api.duoPlaySkit === 'function');

      const renderDegraded = (message) => {
        root.textContent = '';
        const box = el('section', 'duo-card duo-fallback');
        box.setAttribute('role', 'status');
        box.append(
          el('div', 'duo-fallback-title', '搭档驿站暂未连通'),
          el('div', 'duo-fallback-text', message)
        );
        root.appendChild(box);
        root.appendChild(buildFooter());
      };

      const buildFooter = () => {
        const footer = el('footer', 'duo-footer');
        footer.append(
          el('div', 'duo-footer-line', '安静模式下双宠静默；专注时只在番茄结束击掌。'),
          el('div', 'duo-footer-line', '召唤快捷键默认关（避免与 IDE 冲突），可在换装页逐个打开；也可走右键菜单/驿站。')
        );
        return footer;
      };

      const handleSummon = (mode) => {
        if (!hasSummon()) {
          showFeedback('召唤接口暂未就绪，请稍后再试。', true);
          return;
        }
        runApiCall(() => api.duoSummon(mode), (res, err) => {
          if (unmounted) return;
          if (err) {
            showFeedback('摇铃召唤未能完成，请稍后再试。', true);
          } else if (res && res.ok === false) {
            const msg = mapReason(res.reason, '暂时无法召唤搭档');
            showFeedback(msg, true);
            safeSay(msg, 2800, true);
          } else if (mode === 'resident') {
            showFeedback('已切换为常驻同屏（免费），随时可改。', false);
          } else if (mode === 'visit') {
            showFeedback('已切换为串门 30 分钟模式，随时可改。', false);
          } else {
            showFeedback('已摇铃呼唤搭档前来同屏。', false);
          }
          refresh();
        });
      };

      const handleDismiss = () => {
        if (!hasDismiss()) {
          showFeedback('送回接口暂未就绪。', true);
          return;
        }
        runApiCall(() => api.duoDismiss(), (res, err) => {
          if (unmounted) return;
          if (err || (res && res.ok === false)) {
            showFeedback(mapReason(res && res.reason, '暂时未能送回小镇'), true);
          } else {
            showFeedback('搭档回镇上歇着啦，随时可以再摇铃。', false);
          }
          refresh();
        });
      };

      const handleSwap = () => {
        if (!hasSwap()) {
          showFeedback('交换主副位接口暂未就绪。', true);
          return;
        }
        runApiCall(() => api.duoSwap(), (res, err) => {
          if (unmounted) return;
          if (err || (res && res.ok === false)) {
            const msg = mapReason(res && res.reason, '暂时无法交换主副位');
            showFeedback(msg, true);
            safeSay(msg, 2600, true);
          } else {
            showFeedback('主副宠已经互换站位。', false);
          }
          refresh();
        });
      };

      const handleSetSecondary = (candidate) => {
        if (!hasSetSecondary()) {
          showFeedback('副宠切换接口暂未就绪。', true);
          return;
        }
        runApiCall(() => api.duoSetSecondary(candidate.id), (res, err) => {
          if (unmounted) return;
          if (err || (res && res.ok === false)) {
            const msg = mapReason(res && res.reason, '暂时无法切换副宠');
            showFeedback(msg, true);
            safeSay(msg, 2600, true);
          } else {
            showFeedback(`已将「${candidate.name}」设为搭档副宠。`, false);
          }
          refresh();
        });
      };

      const handlePlaySkit = (skit) => {
        if (!hasPlaySkit()) {
          const msg = '双人戏点播接口暂未就绪。';
          showFeedback(msg, true);
          safeSay(msg, 2800, true);
          return;
        }
        runApiCall(() => api.duoPlaySkit(skit.id), (res, err) => {
          if (unmounted) return;
          if (err) {
            const msg = '点播双人戏未能完成，请稍后再试。';
            showFeedback(msg, true);
            safeSay(msg, 2800, true);
          } else if (res && res.ok === false) {
            const msg = mapReason(res.reason, '现在还不能演这出双人戏');
            showFeedback(msg, true);
            safeSay(msg, 2800, true);
          } else {
            showFeedback(`开演啦：「${skit.title}」`, false);
          }
          refresh();
        });
      };

      const render = (snap) => {
        if (unmounted) return;
        const prevBodyScroll = body.scrollTop;
        const prevSkitList = root.querySelector('.duo-skit-list');
        const prevSkitScroll = prevSkitList ? prevSkitList.scrollTop : 0;

        if (!snap || !snap.available) {
          renderDegraded(
            !hasGetSnapshot()
              ? '当前桌面壳尚未接入双宠搭档接口，已自动降级保护，不影响其他工具正常使用。'
              : '双宠搭档功能暂未就绪，等小镇搭档引擎加载后再来摇铃召唤吧。'
          );
          return;
        }

        const now = snapshotAt || Date.now();
        const frag = document.createDocumentFragment();

        // === 1. 头卡：双宠名字 + 火漆印章亲密度 + 状态行 ===
        const heroCard = el('section', 'duo-card duo-hero-card');
        const heroTop = el('div', 'duo-hero-top');
        const heroMain = el('div', 'duo-hero-main');

        heroMain.appendChild(el('div', 'duo-eyebrow', '搭档驿站 · 全部免费'));

        const pairRow = el('div', 'duo-pair-row');
        const priChip = el('span', 'duo-pet-chip is-primary');
        priChip.append(
          el('span', 'duo-role-tag', '主'),
          el('span', 'duo-pet-name', snap.primaryName)
        );
        priChip.title = `主宠：${snap.primaryName}`;

        const pairJoin = el('span', 'duo-pair-join', '×');
        pairJoin.setAttribute('aria-hidden', 'true');

        const secChip = el('span', 'duo-pet-chip is-secondary');
        secChip.append(
          el('span', 'duo-role-tag', '副'),
          el('span', 'duo-pet-name', snap.secondaryName)
        );
        secChip.title = `副宠：${snap.secondaryName}`;
        pairRow.append(priChip, pairJoin, secChip);

        const statusRow = el('div', 'duo-status-row');
        const statusDot = el('span', `duo-status-dot ${getStatusTone(snap)}`);
        statusDot.setAttribute('aria-hidden', 'true');
        const statusText = el('span', 'duo-status-text', formatStatusText(snap, now));
        statusRow.append(statusDot, statusText);

        heroMain.append(pairRow, statusRow);

        const seal = el('div', 'duo-wax-seal');
        seal.title = `亲密度 Lv.${snap.bondLevel} · ${snap.bondTitle}`;
        seal.setAttribute('aria-label', `亲密度 Lv.${snap.bondLevel} ${snap.bondTitle}`);
        seal.append(
          el('span', 'duo-wax-lv', `Lv.${snap.bondLevel}`),
          el('span', 'duo-wax-title', snap.bondTitle)
        );

        heroTop.append(heroMain, seal);
        heroCard.appendChild(heroTop);

        const feedbackEl = el(
          'div',
          'duo-feedback' + (feedbackMsg ? ' is-visible' : '') + (feedbackIsError ? ' is-error' : ''),
          feedbackMsg
        );
        feedbackEl.setAttribute('role', 'status');
        feedbackEl.setAttribute('aria-live', 'polite');
        heroCard.appendChild(feedbackEl);

        frag.appendChild(heroCard);

        // === 2. 首次召唤询问 OR 主摇铃/送回按钮 ===
        if (!snap.askedMode && !snap.active) {
          const firstCard = el('section', 'duo-card duo-first-card');
          firstCard.append(
            el('div', 'duo-first-title', '首次摇铃 · 选择陪伴方式'),
            el('div', 'duo-first-desc', '双宠同屏与全部双人戏永久免费，选完随时可改。')
          );
          const choiceGrid = el('div', 'duo-choice-grid');

          const residentBtn = el('button', 'px-btn primary duo-choice-btn');
          residentBtn.type = 'button';
          residentBtn.disabled = !hasSummon();
          residentBtn.append(
            el('span', 'duo-choice-main', '常驻陪伴（推荐）'),
            el('span', 'duo-choice-sub', '一直留在桌面陪你')
          );
          residentBtn.addEventListener('click', () => handleSummon('resident'));

          const visitBtn = el('button', 'px-btn duo-choice-btn');
          visitBtn.type = 'button';
          visitBtn.disabled = !hasSummon();
          visitBtn.append(
            el('span', 'duo-choice-main', '串门 30 分钟'),
            el('span', 'duo-choice-sub', '坐一会儿再回镇上')
          );
          visitBtn.addEventListener('click', () => handleSummon('visit'));

          choiceGrid.append(residentBtn, visitBtn);
          firstCard.appendChild(choiceGrid);
          frag.appendChild(firstCard);
        } else {
          const actionRow = el('div', 'duo-main-actions');
          if (snap.active) {
            const dismissBtn = el('button', 'px-btn duo-main-btn', '送回小镇');
            dismissBtn.type = 'button';
            dismissBtn.disabled = !hasDismiss();
            dismissBtn.addEventListener('click', handleDismiss);
            actionRow.appendChild(dismissBtn);
          } else {
            const summonBtn = el('button', 'px-btn primary duo-main-btn', '摇铃召唤搭档');
            summonBtn.type = 'button';
            summonBtn.disabled = !hasSummon();
            summonBtn.addEventListener('click', () => handleSummon(undefined));
            actionRow.appendChild(summonBtn);
          }
          frag.appendChild(actionRow);
        }

        // === 3. 模式开关：常驻同屏 开/关（免费）===
        const modeCard = el('section', 'duo-card duo-mode-card');
        const modeInfo = el('div', 'duo-mode-info');
        const modeTitleRow = el('div', 'duo-mode-title-row');
        modeTitleRow.append(
          el('span', 'duo-mode-title', '常驻同屏'),
          el('span', 'duo-free-badge', '免费')
        );
        modeInfo.append(
          modeTitleRow,
          el('div', 'duo-mode-sub', '双宠同屏与全部双人戏免费，随时切换常驻或串门。')
        );

        const isResident = snap.mode === 'resident';
        const modeToggleBtn = el(
          'button',
          'px-btn duo-mode-toggle' + (isResident ? ' green is-on' : ''),
          isResident ? '已开启' : '已关闭'
        );
        modeToggleBtn.type = 'button';
        modeToggleBtn.setAttribute('role', 'switch');
        modeToggleBtn.setAttribute('aria-checked', isResident ? 'true' : 'false');
        modeToggleBtn.setAttribute('aria-label', '常驻同屏开关（免费）');
        modeToggleBtn.disabled = !(api && (typeof api.duoSetMode === 'function' || hasSummon()));
        modeToggleBtn.addEventListener('click', () => {
          const nextMode = isResident ? 'visit' : 'resident';
          if (api && typeof api.duoSetMode === 'function') {
            runApiCall(() => api.duoSetMode(nextMode), (res, err) => {
              if (unmounted) return;
              if (err || (res && res.ok === false)) {
                showFeedback(mapReason(res && res.reason, '暂时无法切换陪伴方式'), true);
              } else {
                showFeedback(nextMode === 'resident'
                  ? '已设为常驻陪伴（免费），摇铃后会一直同屏。'
                  : '已设为串门 30 分钟，摇铃后坐一会儿再回镇上。', false);
              }
              refresh();
            });
          } else {
            handleSummon(nextMode);
          }
        });

        modeCard.append(modeInfo, modeToggleBtn);
        frag.appendChild(modeCard);

        // === 4. 副宠选择器 + 交换主副位 ===
        const candSection = el('section', 'duo-section');
        const candLabel = el('div', 'section-label');
        candLabel.append(
          el('span', '', '副宠搭档'),
          el('span', '', `${snap.candidates.length} 位可选`)
        );
        candSection.appendChild(candLabel);

        const candCard = el('div', 'duo-card duo-cand-card');
        if (snap.candidates.length === 0) {
          candCard.appendChild(window.PetApp.guideUi ? window.PetApp.guideUi.emptyState('duoCandidates') : el('div', 'duo-empty', '暂无可选副宠，可在「换装」查看可用角色。'));
        } else {
          const candGrid = el('div', 'duo-cand-grid');
          let hasBlockedCustom = false;
          for (let i = 0; i < snap.candidates.length; i++) {
            const cand = snap.candidates[i];
            const isSelected = Boolean(snap.secondaryId && cand.id === snap.secondaryId);
            const blockedByDualCustom = snap.primaryIsCustom && cand.isCustom;
            if (blockedByDualCustom) hasBlockedCustom = true;

            const btn = el(
              'button',
              'px-btn duo-cand-btn' +
                (isSelected ? ' is-selected' : '') +
                (blockedByDualCustom ? ' is-blocked' : '')
            );
            btn.type = 'button';
            btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
            btn.disabled = blockedByDualCustom || !hasSetSecondary();

            const nameSpan = el('span', 'duo-cand-name', cand.name);
            nameSpan.title = cand.name;
            btn.appendChild(nameSpan);

            if (blockedByDualCustom) {
              btn.appendChild(el('span', 'duo-cand-tag is-warn', '双PNG暂不支持'));
              btn.title = '首版暂不支持两只导入 PNG 同时同屏，请先切换内置角色为主宠';
            } else if (isSelected) {
              btn.appendChild(el('span', 'duo-cand-tag is-active', '当前'));
            } else if (cand.isCustom) {
              btn.appendChild(el('span', 'duo-cand-tag', '导入PNG'));
            }

            btn.addEventListener('click', () => {
              if (blockedByDualCustom || isSelected) return;
              handleSetSecondary(cand);
            });
            candGrid.appendChild(btn);
          }
          candCard.appendChild(candGrid);

          if (hasBlockedCustom) {
            candCard.appendChild(
              el('div', 'duo-cand-hint', '当前主宠为导入 PNG，首版暂不支持双 PNG 同屏。')
            );
          }
        }

        const swapBtn = el('button', 'px-btn duo-swap-btn', '⇄ 交换主副位');
        swapBtn.type = 'button';
        swapBtn.disabled = !hasSwap();
        swapBtn.addEventListener('click', handleSwap);
        candCard.appendChild(swapBtn);

        candSection.appendChild(candCard);
        frag.appendChild(candSection);

        // === 5. 双人戏目录 ===
        const skitSection = el('section', 'duo-section');
        let unlockedCount = 0;
        for (let i = 0; i < snap.catalog.length; i++) {
          if (snap.catalog[i].unlocked) unlockedCount++;
        }
        const skitLabel = el('div', 'section-label');
        skitLabel.append(
          el('span', '', '双人戏目录'),
          el('span', '', `全部免费 · ${unlockedCount}/${snap.catalog.length}`)
        );
        skitSection.appendChild(skitLabel);

        if (snap.catalog.length === 0) {
          skitSection.appendChild(window.PetApp.guideUi ? window.PetApp.guideUi.emptyState('duoSkits') : el('div', 'duo-empty', '戏台正在布置中，稍后就能点播双人戏。'));
        } else {
          const skitList = el('div', 'duo-skit-list');
          for (let i = 0; i < snap.catalog.length; i++) {
            const skit = snap.catalog[i];
            const levelGap = Math.max(1, skit.minBondLevel - snap.bondLevel);
            const onCooldown = skit.unlocked && skit.cooldownLeftMs > 0;
            const cooldownSec = onCooldown ? Math.ceil(skit.cooldownLeftMs / 1000) : 0;

            const row = el(
              'div',
              'duo-skit-row' +
                (!skit.unlocked ? ' is-locked' : '') +
                (onCooldown ? ' is-cooldown' : '')
            );

            const info = el('div', 'duo-skit-info');
            const titleEl = el('div', 'duo-skit-title', skit.title);
            titleEl.title = skit.title;

            let metaText = '';
            if (!skit.unlocked) {
              metaText = `Lv.${skit.minBondLevel} 亲密度 · 还差 ${levelGap} 级`;
            } else if (skit.completedCount > 0) {
              metaText = `已演 ${skit.completedCount} 次`;
            } else {
              metaText = `Lv.${skit.minBondLevel} 亲密度`;
            }
            info.append(titleEl, el('div', 'duo-skit-meta', metaText));

            const playBtn = el(
              'button',
              'px-btn duo-skit-btn' + (skit.unlocked && !onCooldown ? ' green' : '')
            );
            playBtn.type = 'button';

            if (!skit.unlocked) {
              playBtn.disabled = true;
              playBtn.textContent = `差 ${levelGap} 级`;
              playBtn.title = `需要 Lv.${skit.minBondLevel} 亲密度，还差 ${levelGap} 级`;
            } else if (onCooldown) {
              playBtn.disabled = true;
              playBtn.textContent = `冷却 ${cooldownSec}s`;
              playBtn.dataset.cooldownUntil = String(now + skit.cooldownLeftMs);
            } else {
              playBtn.disabled = !hasPlaySkit();
              playBtn.textContent = '点播';
              playBtn.addEventListener('click', () => handlePlaySkit(skit));
            }

            row.append(info, playBtn);
            skitList.appendChild(row);
          }
          skitSection.appendChild(skitList);
        }
        frag.appendChild(skitSection);

        // === 6. 页脚小字 ===
        frag.appendChild(buildFooter());

        root.textContent = '';
        root.appendChild(frag);
        body.scrollTop = prevBodyScroll;
        const nextSkitList = root.querySelector('.duo-skit-list');
        if (nextSkitList) nextSkitList.scrollTop = prevSkitScroll;
      };

      const refresh = () => {
        if (unmounted) return;
        let snap = null;
        if (hasGetSnapshot()) {
          try {
            snap = normalizeSnapshot(api.getDuoSnapshot());
          } catch (err) {
            console.error('[DuoStation] getDuoSnapshot failed:', err);
          }
        }
        lastSnap = snap;
        snapshotAt = Date.now();
        expiredRefreshSent = false;
        render(snap);
      };

      const tickTimers = () => {
        if (unmounted || !lastSnap || !lastSnap.available || !isContainerVisible(body)) return;
        const now = Date.now();
        let needsRefresh = false;

        if (lastSnap.active && lastSnap.mode === 'visit' && lastSnap.expiresAt > 0) {
          const statusNode = root.querySelector('.duo-status-text');
          if (statusNode) {
            const nextText = formatStatusText(lastSnap, now);
            if (statusNode.textContent !== nextText) statusNode.textContent = nextText;
          }
          if (lastSnap.expiresAt <= now && !expiredRefreshSent) {
            expiredRefreshSent = true;
            needsRefresh = true;
          }
        }

        const cdBtns = root.querySelectorAll('.duo-skit-btn[data-cooldown-until]');
        for (let i = 0; i < cdBtns.length; i++) {
          const btn = cdBtns[i];
          const until = Number(btn.dataset.cooldownUntil);
          if (!Number.isFinite(until)) continue;
          const leftMs = until - now;
          if (leftMs > 0) {
            const nextLabel = `冷却 ${Math.ceil(leftMs / 1000)}s`;
            if (btn.textContent !== nextLabel) btn.textContent = nextLabel;
          } else {
            needsRefresh = true;
          }
        }

        if (needsRefresh) refresh();
      };

      let unsubscribeDuo = null;
      if (api && typeof api.onDuoChanged === 'function') {
        try {
          const unsub = api.onDuoChanged(() => refresh());
          if (typeof unsub === 'function') unsubscribeDuo = unsub;
        } catch (err) {
          console.error('[DuoStation] onDuoChanged subscribe failed:', err);
        }
      }

      const timerId = setInterval(tickTimers, 1000);

      this.onShow = () => {
        refresh();
      };

      refresh();

      return () => {
        unmounted = true;
        this.onShow = null;
        clearInterval(timerId);
        clearTimeout(feedbackTimer);
        feedbackTimer = null;
        if (typeof unsubscribeDuo === 'function') {
          try { unsubscribeDuo(); } catch (_) {}
        }
      };
    }
  });
})();
