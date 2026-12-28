window.PetApp = window.PetApp || {};

/**
 * guide-ui.js — R15 first-experience host (not a tab).
 * Renders the 入镇仪式 ceremony card, the searchable help center, and
 * the shared empty-state component. All catalogs/state rules live in
 * web/engine/first-run.js; this file is DOM wiring only. User-entered
 * text (the pet's name) only ever reaches the DOM via textContent.
 */
(function () {
  'use strict';

  let api = null;
  let hooks = {};
  let ceremonyEl = null;
  let helpEl = null;
  let helpListEl = null;
  let helpSearchEl = null;
  let helpExtraEl = null;

  function FR() {
    return (window.PetApp && window.PetApp.firstRun) || null;
  }
  function storage() {
    return api && api.storage ? api.storage : null;
  }
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  // ------------------------------------------------------------ state
  function loadState() {
    const fr = FR();
    const store = storage();
    if (!fr) return null;
    return fr.sanitizeCeremony(store ? store.get('firstRun.v1', null) : null);
  }
  function saveState(state) {
    const store = storage();
    if (store) store.set('firstRun.v1', state);
    return state;
  }

  function applyDisplayName() {
    const store = storage();
    const title = document.getElementById('panel-title');
    if (!store || !title) return;
    const fr = FR();
    const check = fr ? fr.validatePetName(store.get('petDisplayName', '')) : { ok: false };
    if (!check.ok) return;
    const char = api && typeof api.getCharacter === 'function' ? api.getCharacter() : null;
    const partner = fr.PARTNERS.find((p) => char && p.id === char.id);
    title.textContent = `${check.name}的工具箱`;
  }

  function openTab(tabId) {
    if (typeof hooks.openToolbox === 'function') hooks.openToolbox();
    if (window.PetApp.tools && typeof window.PetApp.tools.activateTab === 'function') {
      window.PetApp.tools.activateTab(tabId);
    }
  }

  // ------------------------------------------------------- empty state
  function emptyState(key, opts) {
    const fr = FR();
    const spec = (fr && fr.EMPTY_STATES[key]) || {
      icon: 'town', title: '这里还空着', hint: '稍后再来看看。', actionLabel: null, tabId: null
    };
    const box = el('div', 'empty-state');
    const iconBox = el('div', 'empty-state-icon');
    if (window.PetApp.iconSet) iconBox.appendChild(window.PetApp.iconSet.iconSpan(document, spec.icon, 30));
    box.appendChild(iconBox);
    box.appendChild(el('div', 'empty-state-title', spec.title));
    box.appendChild(el('div', 'empty-state-hint', spec.hint));
    const onAction = opts && typeof opts.onAction === 'function' ? opts.onAction : null;
    const label = (opts && opts.actionLabel) || spec.actionLabel;
    if (label && (onAction || spec.tabId)) {
      const btn = el('button', 'px-btn empty-state-action', label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (onAction) onAction();
        else openTab(spec.tabId);
      });
      box.appendChild(btn);
    }
    return box;
  }

  // ---------------------------------------------------------- ceremony
  function isCeremonyOpen() {
    return Boolean(ceremonyEl && !ceremonyEl.classList.contains('hidden'));
  }

  function closeCeremony() {
    if (ceremonyEl) ceremonyEl.classList.add('hidden');
  }

  function skipCeremony() {
    const state = loadState();
    if (state && !state.completedAt) {
      state.skipped = true;
      saveState(state);
    }
    closeCeremony();
    if (api && typeof api.say === 'function') {
      api.say('入镇仪式先放一放，想重走时点工具箱右上角「?」', 4200, true);
    }
  }

  function finishCeremony(state) {
    const fr = FR();
    state.step = 'done';
    state.completedAt = Date.now();
    state.skipped = false;
    saveState(state);
    // The ceremony already introduced the toolbox; don't let the bubble
    // onboarding re-teach it. Greet/drag/menu hints still teach by doing.
    const store = storage();
    if (store) {
      const done = store.get('onboardingDoneSteps', null);
      const list = Array.isArray(done) ? done.slice() : [];
      if (!list.includes('toolbox')) {
        list.push('toolbox');
        store.set('onboardingDoneSteps', list);
      }
    }
    renderCeremony(state);
    if (api && typeof api.say === 'function') {
      const name = state.name || '搭档';
      api.say(`入镇成功！以后就叫我「${name}」，桌面就是咱的小镇`, 5600, true);
    }
    void fr;
  }

  function stepDots(state) {
    const fr = FR();
    const wrap = el('div', 'ceremony-dots');
    wrap.setAttribute('aria-hidden', 'true');
    const idx = fr.CEREMONY_STEPS.indexOf(state.step);
    fr.CEREMONY_STEPS.forEach((step, i) => {
      const dot = el('span', 'ceremony-dot' + (i <= idx ? ' on' : ''));
      wrap.appendChild(dot);
    });
    return wrap;
  }

  function ceremonyShell(state, titleText) {
    ceremonyEl.innerHTML = '';
    const head = el('div', 'ceremony-head');
    head.appendChild(el('span', 'ceremony-title', titleText));
    const closeBtn = el('button', 'icon-btn', '×');
    closeBtn.type = 'button';
    closeBtn.title = '稍后再说（帮助中心可重看）';
    closeBtn.setAttribute('aria-label', '稍后再说，关闭入镇仪式');
    closeBtn.addEventListener('click', skipCeremony);
    head.appendChild(closeBtn);
    ceremonyEl.appendChild(head);
    ceremonyEl.appendChild(stepDots(state));
    const body = el('div', 'ceremony-body');
    ceremonyEl.appendChild(body);
    return body;
  }

  function navRow(buttons) {
    const row = el('div', 'ceremony-nav');
    buttons.forEach((b) => row.appendChild(b));
    return row;
  }
  function navBtn(label, primary, onClick) {
    const btn = el('button', 'px-btn' + (primary ? ' primary' : ''), label);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    return btn;
  }

  function renderCeremony(state) {
    const fr = FR();
    if (!fr || !ceremonyEl) return;
    ceremonyEl.classList.remove('hidden');

    if (state.step === 'welcome') {
      const body = ceremonyShell(state, '西部小镇 · 入镇仪式');
      body.appendChild(el('p', 'ceremony-text',
        '欢迎来到桌面小镇！它会在这里陪你工作、攒星星、撕通缉令。花一分钟办个入镇手续：起名、选搭档、认领三件小事。'));
      body.appendChild(el('p', 'ceremony-text ceremony-muted',
        '核心玩法就一句：摸头投喂培养感情，专注和待办攒星星，去小镇买吃的和装扮。没有惩罚，断签不扣分。'));
      body.appendChild(navRow([
        navBtn('稍后再说', false, skipCeremony),
        navBtn('开始入镇 →', true, () => {
          state.step = 'name';
          saveState(state);
          renderCeremony(state);
        })
      ]));
      return;
    }

    if (state.step === 'name') {
      const body = ceremonyShell(state, '给它起个名字');
      body.appendChild(el('p', 'ceremony-text', '以后工具箱和问候都用这个名字叫它，1–8 个字，随时能在帮助中心重走仪式改名。'));
      const row = el('div', 'ceremony-name-row');
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'px-input ceremony-name-input';
      input.maxLength = 16;
      input.placeholder = '比如：团子';
      input.value = state.name || '';
      input.setAttribute('aria-label', '宠物的名字');
      let diceSeed = Date.now() % 997;
      const dice = navBtn('随机', false, () => {
        diceSeed += 7;
        input.value = fr.suggestName(diceSeed);
        input.focus();
      });
      row.appendChild(input);
      row.appendChild(dice);
      body.appendChild(row);
      const err = el('p', 'ceremony-error hidden');
      err.setAttribute('role', 'alert');
      body.appendChild(err);
      const confirm = () => {
        const check = fr.validatePetName(input.value);
        if (!check.ok) {
          err.textContent = check.reason === 'too-long'
            ? '名字太长啦，控制在 8 个字以内。'
            : '先写个名字吧，或者点 随机一个。';
          err.classList.remove('hidden');
          input.focus();
          return;
        }
        state.name = check.name;
        state.step = 'partner';
        saveState(state);
        const store = storage();
        if (store) store.set('petDisplayName', check.name);
        applyDisplayName();
        renderCeremony(state);
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); confirm(); }
      });
      body.appendChild(navRow([
        navBtn('← 上一步', false, () => { state.step = 'welcome'; saveState(state); renderCeremony(state); }),
        navBtn('就叫这个 →', true, confirm)
      ]));
      setTimeout(() => input.focus(), 30);
      return;
    }

    if (state.step === 'partner') {
      const body = ceremonyShell(state, '选一位搭档');
      body.appendChild(el('p', 'ceremony-text',
        `「${state.name || '它'}」由谁来当？另一位会记在搭档驿站，摇铃就能召唤同屏。以后在换装里随时能换。`));
      const cards = el('div', 'ceremony-partners');
      let chosen = state.partnerId || 'cowboy-panda';
      const cardBtns = [];
      fr.PARTNERS.forEach((partner) => {
        const card = el('button', 'ceremony-partner' + (partner.id === chosen ? ' selected' : ''));
        card.type = 'button';
        card.setAttribute('aria-pressed', String(partner.id === chosen));
        const pIcon = el('span', 'ceremony-partner-icon');
        if (window.PetApp.iconSet) pIcon.appendChild(window.PetApp.iconSet.iconSpan(document, partner.icon, 34));
        card.appendChild(pIcon);
        card.appendChild(el('span', 'ceremony-partner-name', `${partner.name} · ${partner.title}`));
        card.appendChild(el('span', 'ceremony-partner-blurb', partner.blurb));
        card.addEventListener('click', () => {
          chosen = partner.id;
          cardBtns.forEach((c, i) => {
            const on = fr.PARTNERS[i].id === chosen;
            c.classList.toggle('selected', on);
            c.setAttribute('aria-pressed', String(on));
          });
        });
        cardBtns.push(card);
        cards.appendChild(card);
      });
      body.appendChild(cards);
      body.appendChild(navRow([
        navBtn('← 上一步', false, () => { state.step = 'name'; saveState(state); renderCeremony(state); }),
        navBtn('就选它 →', true, () => {
          state.partnerId = chosen;
          state.step = 'tasks';
          saveState(state);
          if (api && typeof api.setCharacter === 'function') api.setCharacter(chosen);
          const other = fr.PARTNERS.find((p) => p.id !== chosen);
          if (other && api && typeof api.duoSetSecondary === 'function') {
            try { api.duoSetSecondary(other.id); } catch (_) { /* duo optional */ }
          }
          applyDisplayName();
          renderCeremony(state);
        })
      ]));
      return;
    }

    if (state.step === 'tasks') {
      const body = ceremonyShell(state, '三件小事清单');
      const progress = fr.taskProgress(state);
      body.appendChild(el('p', 'ceremony-text',
        `入镇头三件事，做完 ${progress.done}/${progress.total}。不用现在全做完，清单会留在帮助中心，边玩边勾。`));
      const list = el('div', 'ceremony-tasks');
      fr.STARTER_TASKS.forEach((task) => {
        const done = state.tasksDone.includes(task.id);
        const row = el('div', 'ceremony-task' + (done ? ' done' : ''));
        const check = el('button', 'ceremony-task-check', done ? '✓' : '');
        check.type = 'button';
        check.setAttribute('aria-pressed', String(done));
        check.setAttribute('aria-label', `${done ? '取消完成' : '标记完成'}：${task.title}`);
        check.addEventListener('click', () => {
          if (done) {
            state.tasksDone = state.tasksDone.filter((id) => id !== task.id);
          } else {
            state = fr.completeStarterTask(state, task.id);
          }
          saveState(state);
          renderCeremony(state);
        });
        row.appendChild(check);
        const text = el('div', 'ceremony-task-text');
        text.appendChild(el('div', 'ceremony-task-title', task.title));
        text.appendChild(el('div', 'ceremony-task-hint', task.hint));
        row.appendChild(text);
        if (task.tabId) {
          const go = navBtn('去看看', false, () => openTab(task.tabId));
          go.classList.add('ceremony-task-go');
          row.appendChild(go);
        }
        list.appendChild(row);
      });
      body.appendChild(list);
      body.appendChild(navRow([
        navBtn('先逛逛，清单留着', false, () => finishCeremony(state)),
        navBtn(progress.allDone ? '全部完成，盖章入镇' : '盖章入镇 →', true,
          () => finishCeremony(state))
      ]));
      return;
    }

    // done
    const body = ceremonyShell(state, '入镇成功');
    const stamp = el('div', 'ceremony-stamp', '入镇\n成功');
    body.appendChild(stamp);
    const partner = fr.PARTNERS.find((p) => p.id === state.partnerId);
    body.appendChild(el('p', 'ceremony-text',
      `「${state.name || '搭档'}」${partner ? `（${partner.title}）` : ''}正式在桌面小镇安家。摸摸头、右键投喂、去小镇撕第一张通缉令——剩下的边玩边学，帮助中心「?」随时在。`));
    const progress = fr.taskProgress(state);
    if (!progress.allDone) {
      body.appendChild(el('p', 'ceremony-text ceremony-muted',
        `三件小事还差 ${progress.total - progress.done} 件，清单在帮助中心顶部，慢慢来。`));
    }
    body.appendChild(navRow([
      navBtn('开始陪伴', true, closeCeremony)
    ]));
  }

  function startCeremony(opts) {
    const fr = FR();
    if (!fr || !ceremonyEl) return false;
    let state = loadState();
    if (opts && opts.replay) {
      state = fr.sanitizeCeremony({
        step: 'welcome',
        name: state.name,
        partnerId: state.partnerId,
        tasksDone: state.tasksDone,
        startedAt: Date.now()
      });
    } else if (!state.startedAt) {
      state.startedAt = Date.now();
    }
    saveState(state);
    renderCeremony(state);
    return true;
  }

  function maybeAutoStart() {
    // R57: ceremony never auto-pops. First run is one bubble
    // sentence (pet-engine onboarding); the ceremony stays
    // replayable from help (?), naming/partner keep defaults.
    return false;
    const fr = FR();
    const store = storage();
    if (!fr || !store) return false;
    const show = fr.shouldShowCeremony({
      ceremony: store.get('firstRun.v1', null),
      hasSeenOnboarding: Boolean(store.get('hasSeenOnboarding', false)),
      onboardingDoneSteps: store.get('onboardingDoneSteps', null),
      openDays: api && typeof api.getOpenDays === 'function' ? api.getOpenDays() : 0
    });
    if (!show) return false;
    // Let the pet land and greet first; the card is non-modal and the
    // pet stays visible/clickable beside it.
    setTimeout(() => {
      if (document.hidden) return;
      startCeremony();
    }, 900);
    return true;
  }

  // -------------------------------------------------------- help center
  function renderHelpList(query) {
    const fr = FR();
    if (!fr || !helpListEl) return;
    helpListEl.innerHTML = '';
    const state = loadState();
    const progress = fr.taskProgress(state);
    if (!progress.allDone && (state.completedAt || state.startedAt)) {
      const card = el('div', 'help-tasks-card');
      card.appendChild(el('div', 'help-tasks-title',
        `三件小事 ${progress.done}/${progress.total}`));
      fr.STARTER_TASKS.forEach((task) => {
        const done = state.tasksDone.includes(task.id);
        const row = el('div', 'help-task-row' + (done ? ' done' : ''));
        row.appendChild(el('span', 'help-task-mark', done ? '✓' : '○'));
        row.appendChild(el('span', 'help-task-name', task.title));
        if (!done && task.tabId) {
          const go = navBtn('去看看', false, () => {
            helpEl.classList.add('hidden');
            openTab(task.tabId);
          });
          go.classList.add('help-task-go');
          row.appendChild(go);
        }
        card.appendChild(row);
      });
      helpListEl.appendChild(card);
    }

    const sections = fr.searchHelp(query || '');
    if (!sections.length) {
      helpListEl.appendChild(emptyState('helpSearch'));
      return;
    }
    sections.forEach((section) => {
      helpListEl.appendChild(el('div', 'help-section-title', section.title));
      section.items.forEach((item) => {
        const row = el('div', 'help-item');
        const text = el('div', 'help-item-text');
        text.appendChild(el('div', 'help-item-title', item.title));
        text.appendChild(el('div', 'help-item-body', item.body));
        row.appendChild(text);
        if (item.tabId && fr.TAB_META[item.tabId]) {
          const go = navBtn('去看看', false, () => {
            helpEl.classList.add('hidden');
            openTab(item.tabId);
          });
          go.classList.add('help-item-go');
          go.title = fr.TAB_META[item.tabId].label;
          row.appendChild(go);
        }
        helpListEl.appendChild(row);
      });
    });
  }

  function buildHelp() {
    if (!helpEl || helpEl.dataset.built) return;
    helpEl.dataset.built = '1';
    helpEl.innerHTML = '';
    const head = el('div', 'help-head');
    head.appendChild(el('span', 'help-title', '帮助中心 · 小镇指南'));
    helpEl.appendChild(head);
    helpSearchEl = document.createElement('input');
    helpSearchEl.type = 'search';
    helpSearchEl.className = 'px-input help-search';
    helpSearchEl.placeholder = '搜玩法：星星 / 恶作剧 / 找不到…';
    helpSearchEl.setAttribute('aria-label', '搜索帮助中心');
    helpSearchEl.addEventListener('input', () => renderHelpList(helpSearchEl.value));
    helpSearchEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && helpSearchEl.value) {
        e.preventDefault();
        e.stopPropagation();
        helpSearchEl.value = '';
        renderHelpList('');
      }
    });
    helpEl.appendChild(helpSearchEl);
    helpListEl = el('div', 'help-sections');
    helpEl.appendChild(helpListEl);
    helpExtraEl = el('div', 'help-extra hidden');
    helpEl.appendChild(helpExtraEl);
    const foot = el('div', 'help-foot');
    const replay = navBtn('重看入镇仪式', false, () => {
      helpEl.classList.add('hidden');
      if (typeof hooks.closeToolbox === 'function') hooks.closeToolbox();
      startCeremony({ replay: true });
    });
    const whatsNew = navBtn('新版看点', false, () =>toggleHelpExtra('changelog'));
    const feedback = navBtn('反馈', false, () =>toggleHelpExtra('feedback'));
    const close = navBtn('我知道啦', true, () => helpEl.classList.add('hidden'));
    foot.appendChild(replay);
    foot.appendChild(whatsNew);
    foot.appendChild(feedback);
    foot.appendChild(close);
    helpEl.appendChild(foot);
    renderHelpList('');
  }

  // R16: what's-new + feedback panels inside the help center. Content
  // comes from commerce.js; feedback is generated locally and copied by
  // the user — the app never transmits it, and the report builder
  // whitelists fields so no key/token/device id can ride along.
  function toggleHelpExtra(kind) {
    if (!helpExtraEl) return;
    const commerce = window.PetApp.commerce || null;
    if (helpExtraEl.dataset.kind === kind && !helpExtraEl.classList.contains('hidden')) {
      helpExtraEl.classList.add('hidden');
      helpExtraEl.dataset.kind = '';
      return;
    }
    helpExtraEl.dataset.kind = kind;
    helpExtraEl.innerHTML = '';
    helpExtraEl.classList.remove('hidden');
    if (kind === 'changelog') {
      const entries = commerce ? commerce.CHANGELOG : [];
      helpExtraEl.appendChild(el('div', 'help-extra-title', '新版看点 · 更新日志'));
      if (!entries.length) {
        helpExtraEl.appendChild(el('p', 'help-feedback-note', '更新日志还没到镇，更新到最新版后这里会列出每一版的新东西。'));
        return;
      }
      // R27: changelog entries carry en copy; render it in English mode
      // instead of leaving the whole list Chinese.
      const enMode = window.PetApp.getUiLocale &&
        window.PetApp.getUiLocale() === 'en';
      entries.forEach((entry) => {
        helpExtraEl.appendChild(el('div', 'help-section-title',
          `v${entry.version} · ${entry.date} · ${enMode ? entry.titleEn : entry.titleZh}`));
        entry.items.forEach((item) => {
          helpExtraEl.appendChild(el('div', 'help-changelog-item',
            `· ${enMode ? item.en : item.zh}`));
        });
      });
      return;
    }
    // feedback
    helpExtraEl.appendChild(el('div', 'help-extra-title', '反馈'));
    helpExtraEl.appendChild(el('p', 'help-feedback-note',
      commerce ? (window.PetApp.getUiLocale && window.PetApp.getUiLocale() === 'en' ? commerce.FEEDBACK_CONTACT.en : commerce.FEEDBACK_CONTACT.zh) : '反馈联系方式待公布 [需核实]'));
    const input = document.createElement('textarea');
    input.className = 'px-input help-feedback-input';
    input.placeholder = '发生了什么？你期望什么？怎么复现？（比如：点摸头没反应，重启后恢复）';
    input.setAttribute('aria-label', '反馈内容');
    helpExtraEl.appendChild(input);
    const note = el('p', 'help-feedback-note',
      '点「复制反馈文本」会带上版本号、版本类型（免费/试用/Pro）与本地诊断摘要（启动耗时、帧耗时、最近异常，已脱敏），不含激活码、设备标识或你的存档。应用不会自动发送，由你粘贴到反馈渠道。');
    helpExtraEl.appendChild(note);
    const row = el('div', 'help-extra-row');
    const copyBtn = navBtn('复制反馈文本', true, async () => {
      const lic = window.PetApp.license;
      const st = lic && typeof lic.getState === 'function' ? lic.getState() : null;
      const plan = st && st.isPro ? 'pro'
        : st && st.trial && st.trial.status === 'active' ? 'trial' : 'free';
      const meta = document.querySelector('meta[name="app-version"]');
      const health = window.PetApp.healthLog;
      const diagnostics = health ? health.formatReport({
        snapshot: health.log.snapshot(),
        startup: health.startup.summary(),
        frames: health.frameStats.summary()
      }) : '';
      const report = (commerce
        ? commerce.buildFeedbackReport({
            version: commerce.APP_VERSION,
            build: meta ? meta.getAttribute('content') : '',
            shell: window.desktopPet && window.desktopPet.isElectron ? 'Windows 桌面版' : '浏览器预览',
            plan,
            message: input.value
          })
        : input.value) + (diagnostics ? '\n' + diagnostics : '');
      try {
        await navigator.clipboard.writeText(report);
        note.textContent = '已复制。反馈渠道公布后粘贴发送即可，谢谢你帮小镇变好。';
      } catch (_) {
        input.value = report;
        input.select();
        note.textContent = '自动复制失败，已把完整反馈文本放回输入框，手动复制即可。';
      }
    });
    row.appendChild(copyBtn);
    helpExtraEl.appendChild(row);
    setTimeout(() => input.focus(), 30);
  }

  function toggleHelp() {
    if (!helpEl) return;
    buildHelp();
    const opening = helpEl.classList.contains('hidden');
    helpEl.classList.toggle('hidden');
    if (opening) {
      renderHelpList(helpSearchEl ? helpSearchEl.value : '');
    }
  }

  // -------------------------------------------------------------- mount
  function mount(engineApi, mountHooks) {
    api = engineApi || null;
    hooks = mountHooks || {};
    ceremonyEl = document.getElementById('ceremony-overlay');
    helpEl = document.getElementById('help-overlay');
    const btnHelp = document.getElementById('btn-help');
    if (btnHelp) btnHelp.addEventListener('click', toggleHelp);
    applyDisplayName();
    if (api && typeof api.onCharacterChanged === 'function') {
      // Engine rewrites the panel title after notifying listeners;
      // re-apply the custom name on the next tick.
      api.onCharacterChanged(() => setTimeout(applyDisplayName, 0));
    }
    maybeAutoStart();
  }

  window.PetApp.guideUi = {
    mount,
    emptyState,
    startCeremony,
    isCeremonyOpen,
    closeCeremony,
    skipCeremony,
    toggleHelp,
    toggleHelpExtra,
    applyDisplayName
  };
})();
