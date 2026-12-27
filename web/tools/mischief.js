window.PetApp = window.PetApp || {};

(function () {
  'use strict';

  // R7 wanted-mode tab: intensity switch (off/light/rowdy, default off),
  // first-enable rules confirmation, one-key stop, act catalog with
  // explicit preview. All copy states the iron rules plainly: the real
  // cursor, user windows and files are never touched.

  const REASON_MAP = Object.assign(Object.create(null), {
    off: '通缉模式关着，不会自动演。',
    quiet: '安静模式开着，恶作剧全停。',
    focus: '正在专注中，恶作剧全停。',
    hidden: '窗口藏起来时不演。',
    panel: '工具箱开着时不自动演（点「演一出」可以）。',
    menu: '菜单开着时不演。',
    busy: '它正忙着（拖拽/打盹/爬墙/双人戏等），稍后再演。',
    narrow: '屏幕太窄（需要至少 640px 宽），桌边施展不开。',
    cursor_lane: '你的光标正在桌边忙活，先不打扰。',
    cap_hour: '这一小时的次数用完啦，歇一会儿。',
    cap_day: '今天的次数用完啦，明天再闹。',
    cooldown: '刚演过，正在歇口气。',
    active: '正在演呢，点它一下就能赶走。',
    need_confirm: '第一次开启要先确认下面的规矩。',
    bad_act: '没找到这一出戏。',
    bad_level: '强度选错啦，再点一次试试。',
    unavailable: '通缉模式暂未就绪（需要新版资源）。',
    error: '操作没成功，再试一次吧。'
  });

  const INTENSITY_META = [
    { id: 'off', label: '关', desc: '完全不演' },
    { id: 'light', label: '轻', desc: '12–25 分钟一出，每天最多 8 出' },
    { id: 'rowdy', label: '闹', desc: '4–9 分钟一出，每天最多 24 出，含藏帽子/假光标' }
  ];

  const RULES = [
    '绝不抢真光标、不动你的窗口和文件；假光标只是系绳的卡通道具。',
    '只在屏幕底部一条带里演，演完自己走回原地，不遮挡输入。',
    '安静模式 / 专注时全停；工具箱、菜单开着时不自动演。',
    '有频率上限；点一下正在闹的它就能赶走；随时一键全关。',
    '帽子最后一定回来，什么都不会丢，也不会扣任何东西。'
  ];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function mapReason(reason, fallback) {
    const key = reason ? String(reason).trim() : '';
    return REASON_MAP[key] || fallback || '暂时演不了，稍后再试吧。';
  }
  function fmtWait(ms) {
    if (!ms || ms <= 0) return '';
    const min = Math.ceil(ms / 60000);
    if (min < 60) return `约 ${min} 分钟后可能演一出`;
    return `约 ${Math.floor(min / 60)} 小时 ${min % 60} 分后可能演一出`;
  }

  window.PetApp.tools.register({
    id: 'mischief',
    tabLabel: '通缉',
    order: 9, // R12: unique tab order (was duplicate/colliding)

    mount(body, api) {
      let unmounted = false;
      let feedbackMsg = '';
      let feedbackIsError = false;
      let feedbackTimer = null;
      let pendingLevel = ''; // intensity awaiting first-enable confirm

      const root = el('div', 'mischief-root');
      body.textContent = '';
      body.appendChild(root);

      const hasApi = () => Boolean(api &&
        typeof api.getMischiefSnapshot === 'function' &&
        typeof api.mischiefSetIntensity === 'function' &&
        typeof api.mischiefStopAll === 'function' &&
        typeof api.mischiefPreview === 'function');

      function showFeedback(text, isError) {
        clearTimeout(feedbackTimer);
        feedbackMsg = text ? String(text) : '';
        feedbackIsError = Boolean(isError);
        const node = root.querySelector('.mischief-feedback');
        if (node) {
          node.textContent = feedbackMsg;
          node.classList.toggle('is-visible', Boolean(feedbackMsg));
          node.classList.toggle('is-error', Boolean(feedbackMsg && feedbackIsError));
        }
        if (feedbackMsg) {
          feedbackTimer = setTimeout(() => {
            feedbackMsg = '';
            const n = root.querySelector('.mischief-feedback');
            if (n) { n.textContent = ''; n.classList.remove('is-visible', 'is-error'); }
          }, 4200);
        }
      }

      function snapshot() {
        if (!hasApi()) return { available: false };
        try { return api.getMischiefSnapshot() || { available: false }; }
        catch (_) { return { available: false }; }
      }

      function setIntensity(level, confirmed) {
        let res = null;
        try { res = api.mischiefSetIntensity(level, confirmed); }
        catch (_) { res = null; }
        if (res && res.ok) {
          pendingLevel = '';
          showFeedback(level === 'off'
            ? '通缉模式已关，小镇恢复太平。'
            : `已切换到「${level === 'light' ? '轻' : '闹'}」，第一出不会马上来。`, false);
        } else if (res && res.reason === 'need_confirm') {
          pendingLevel = level;
        } else {
          showFeedback(mapReason(res && res.reason), true);
        }
        refresh();
      }

      function render() {
        const snap = snapshot();
        root.textContent = '';
        if (!snap.available) {
          const box = el('section', 'mischief-card mischief-fallback');
          box.setAttribute('role', 'status');
          if (window.PetApp.guideUi) {
            box.appendChild(window.PetApp.guideUi.emptyState('mischiefNoEngine'));
          } else {
            box.append(
              el('div', 'mischief-fallback-title', '通缉模式暂未连通'),
              el('div', 'mischief-fallback-text',
                '当前资源版本还没有恶作剧引擎，更新到最新版后这里就能开关啦。')
            );
          }
          root.appendChild(box);
          return;
        }

        // Wanted-poster header
        const header = el('section', 'mischief-poster');
        header.appendChild(el('div', 'mischief-poster-kicker', '★ WANTED ★'));
        header.appendChild(el('div', 'mischief-poster-title', '通 缉 模 式'));
        header.appendChild(el('div', 'mischief-poster-sub',
          '低强度恶作剧，默认关。你不开，它绝不闹。'));
        const stamp = el('div', 'mischief-stamp',
          snap.intensity === 'off' ? '太平' : (snap.intensity === 'light' ? '轻闹' : '闹腾'));
        stamp.setAttribute('aria-hidden', 'true');
        header.appendChild(stamp);
        root.appendChild(header);

        // Intensity segmented control
        const segCard = el('section', 'mischief-card');
        segCard.appendChild(el('div', 'mischief-card-title', '闹腾强度'));
        const seg = el('div', 'mischief-seg');
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', '恶作剧强度');
        for (const meta of INTENSITY_META) {
          const btn = el('button', 'mischief-seg-btn', meta.label);
          btn.type = 'button';
          const selected = snap.intensity === meta.id && !pendingLevel;
          btn.classList.toggle('is-selected', selected);
          btn.setAttribute('aria-pressed', String(selected));
          btn.title = meta.desc;
          btn.addEventListener('click', () => {
            if (meta.id !== 'off' && !snap.confirmed) {
              pendingLevel = meta.id;
              refresh();
              return;
            }
            setIntensity(meta.id, false);
          });
          seg.appendChild(btn);
        }
        segCard.appendChild(seg);
        const currentMeta = INTENSITY_META.find((m) => m.id === snap.intensity);
        segCard.appendChild(el('div', 'mischief-hint',
          pendingLevel
            ? '先确认下面的规矩，再开启。'
            : (currentMeta ? currentMeta.desc : '')));
        root.appendChild(segCard);

        // First-enable confirmation
        if (pendingLevel && !snap.confirmed) {
          const confirm = el('section', 'mischief-card mischief-confirm');
          confirm.appendChild(el('div', 'mischief-card-title',
            `开启「${pendingLevel === 'light' ? '轻' : '闹'}」之前，先说好规矩`));
          const list = el('ul', 'mischief-rules');
          for (const rule of RULES) list.appendChild(el('li', '', rule));
          confirm.appendChild(list);
          const row = el('div', 'mischief-btn-row');
          const yes = el('button', 'px-btn primary mischief-confirm-yes', '规矩清楚，开启');
          yes.type = 'button';
          yes.addEventListener('click', () => setIntensity(pendingLevel, true));
          const no = el('button', 'px-btn mischief-confirm-no', '先不了');
          no.type = 'button';
          no.addEventListener('click', () => { pendingLevel = ''; refresh(); });
          row.append(yes, no);
          confirm.appendChild(row);
          root.appendChild(confirm);
        }

        // Status + one-key stop
        const status = el('section', 'mischief-card');
        status.appendChild(el('div', 'mischief-card-title', '今日战况'));
        const lines = [];
        if (snap.active) {
          lines.push(`正在演「${snap.actLabel || '恶作剧'}」，点它一下就能赶走。`);
        } else if (snap.intensity === 'off') {
          lines.push('关着呢，小镇太平。想看一出可以点下面「演一出」。');
        } else {
          const wait = fmtWait(snap.nextInMs);
          if (wait) lines.push(wait + '。');
          if (snap.suppressedReason && snap.suppressedReason !== 'off') {
            lines.push(mapReason(snap.suppressedReason));
          }
        }
        lines.push(`今天已演 ${snap.todayCount || 0}` +
          (snap.dayCap ? ` / ${snap.dayCap}` : '') +
          ` 出 · 累计 ${snap.totalCount || 0} 出 · 被你赶走 ${snap.shooedCount || 0} 次`);
        for (const line of lines) {
          status.appendChild(el('div', 'mischief-status-line', line));
        }
        const stopBtn = el('button', 'mischief-stop-btn', '一键全停（关掉通缉模式）');
        stopBtn.type = 'button';
        stopBtn.disabled = snap.intensity === 'off' && !snap.active;
        stopBtn.addEventListener('click', () => {
          let res = null;
          try { res = api.mischiefStopAll(); } catch (_) { res = null; }
          pendingLevel = '';
          showFeedback(res && res.ok
            ? '已全停，道具收好，小镇太平。'
            : mapReason(res && res.reason), !(res && res.ok));
          refresh();
        });
        status.appendChild(stopBtn);
        status.appendChild(el('div', 'mischief-hint',
          '右键宠物菜单里也有「停下恶作剧」，不用打开工具箱。'));
        root.appendChild(status);

        // Act catalog with explicit preview
        const catalog = el('section', 'mischief-card');
        catalog.appendChild(el('div', 'mischief-card-title', '通缉剧目'));
        catalog.appendChild(el('div', 'mischief-hint',
          '「演一出」是你点名要看的，不占自动次数；安静/专注时仍然不演。'));
        for (const act of snap.acts || []) {
          const row = el('div', 'mischief-act-row');
          const main = el('div', 'mischief-act-main');
          const title = el('div', 'mischief-act-title');
          if (window.PetApp.iconSet && act.icon) title.appendChild(window.PetApp.iconSet.iconSpan(document, act.icon, 15));
          title.appendChild(document.createTextNode(act.label));
          if (act.minIntensity === 'rowdy') {
            title.appendChild(el('span', 'mischief-act-tag', '闹档'));
          }
          main.appendChild(title);
          main.appendChild(el('div', 'mischief-act-desc', act.desc || ''));
          row.appendChild(main);
          row.appendChild(el('div', 'mischief-act-count',
            act.count ? `×${act.count}` : ''));
          const play = el('button', 'px-btn mischief-play-btn', '演一出');
          play.type = 'button';
          play.disabled = Boolean(snap.active);
          play.addEventListener('click', () => {
            let res = null;
            try { res = api.mischiefPreview(act.id); } catch (_) { res = null; }
            if (res && res.ok) {
              showFeedback(`「${act.label}」开演，看桌边！点它一下能赶走。`, false);
            } else {
              showFeedback(mapReason(res && res.reason), true);
            }
            refresh();
          });
          row.appendChild(play);
          catalog.appendChild(row);
        }
        root.appendChild(catalog);

        const footer = el('footer', 'mischief-footer');
        for (const rule of RULES) {
          footer.appendChild(el('div', 'mischief-footer-line', `· ${rule}`));
        }
        root.appendChild(footer);

        const fb = el('div', 'mischief-feedback', feedbackMsg);
        fb.setAttribute('role', 'status');
        if (feedbackMsg) {
          fb.classList.add('is-visible');
          if (feedbackIsError) fb.classList.add('is-error');
        }
        root.appendChild(fb);
      }

      function refresh() {
        if (unmounted) return;
        render();
      }

      let unsubscribe = null;
      if (api && typeof api.onMischiefChanged === 'function') {
        try {
          const unsub = api.onMischiefChanged(() => refresh());
          if (typeof unsub === 'function') unsubscribe = unsub;
        } catch (_) { unsubscribe = null; }
      }
      // 1s status refresh only while visible, and only when something
      // visible actually changed (full re-render would steal focus and
      // could eat a click landing between mousedown/mouseup).
      let lastSig = '';
      const timerId = setInterval(() => {
        if (unmounted) return;
        const panel = root.closest ? root.closest('#toolbox-panel') : null;
        if (panel && panel.classList.contains('hidden')) return;
        if (!body.classList.contains('active')) return;
        const snap = snapshot();
        const sig = [snap.intensity, snap.active, snap.actId,
          snap.todayCount, snap.suppressedReason,
          Math.ceil((snap.nextInMs || 0) / 60000), pendingLevel].join('|');
        if (sig === lastSig) return;
        lastSig = sig;
        refresh();
      }, 1000);

      this.onShow = () => { refresh(); };
      refresh();

      return () => {
        unmounted = true;
        this.onShow = null;
        clearInterval(timerId);
        clearTimeout(feedbackTimer);
        if (typeof unsubscribe === 'function') {
          try { unsubscribe(); } catch (_) {}
        }
      };
    }
  });
})();
