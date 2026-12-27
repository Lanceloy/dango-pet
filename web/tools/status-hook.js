window.PetApp = window.PetApp || {};

(function () {
  const DEFAULT_PORT = 47821;
  const MAX_RECENT_EVENTS = 20;
  const RUNTIME_POLL_MS = 5000;

  const AGENT_STATUS_MAP = Object.assign(Object.create(null), {
    thinking: { label: '思考中', cls: 'is-thinking' },
    waiting: { label: '等你点头', cls: 'is-waiting' },
    done: { label: '已完成', cls: 'is-done' },
    error: { label: '卡住了', cls: 'is-error' }
  });

  const SUPPRESSED_REASON_MAP = Object.assign(Object.create(null), {
    quiet: '安静模式静默',
    quiet_mode: '安静模式静默',
    quietMode: '安静模式静默',
    'quiet-mode': '安静模式静默',
    quiet_silent: '安静模式静默',
    focus_deferred: '专注延后',
    focusDeferred: '专注延后',
    'focus-deferred': '专注延后',
    focus_defer: '专注延后',
    deferred: '专注延后',
    defer: '专注延后',
    focus_dot_only: '专注只留小点',
    focusDotOnly: '专注只留小点',
    'focus-dot-only': '专注只留小点',
    focus_dot: '专注只留小点',
    dot_only: '专注只留小点',
    focus_low: '专注只留小点',
    focusLow: '专注只留小点',
    dropped_overflow: '队列溢出跳过'
  });

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function getDesktopBridge() {
    const bridge = window.desktopPet;
    return bridge && typeof bridge === 'object' ? bridge : null;
  }

  function hasRuntimeBridge(bridge) {
    return Boolean(bridge && typeof bridge.statusGetRuntime === 'function');
  }

  function parseTs(raw) {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return raw < 1e11 ? raw * 1000 : raw;
    }
    if (typeof raw === 'string' && raw.trim()) {
      const parsed = Date.parse(raw);
      return Number.isFinite(parsed) ? parsed : NaN;
    }
    return NaN;
  }

  function formatDuration(updatedAt, nowMs) {
    const ts = parseTs(updatedAt);
    if (!Number.isFinite(ts)) return '00:00';
    const totalSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
    const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const ss = String(totalSec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function formatTimeHHMM(receivedAt) {
    const ts = parseTs(receivedAt);
    if (!Number.isFinite(ts)) return '--:--';
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function resolveAgentStatus(raw) {
    const key = String(raw || '').trim().toLowerCase().replace(/^agent\./, '');
    if (AGENT_STATUS_MAP[key]) return AGENT_STATUS_MAP[key];
    return { label: raw ? String(raw) : '未知状态', cls: 'is-other' };
  }

  function resolveSuppressedReason(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    if (!str) return '';
    if (SUPPRESSED_REASON_MAP[str]) return SUPPRESSED_REASON_MAP[str];
    const lower = str.toLowerCase();
    if (SUPPRESSED_REASON_MAP[lower]) return SUPPRESSED_REASON_MAP[lower];
    return str;
  }

  function formatError(err, fallback) {
    const fb = fallback !== undefined ? fallback : '操作失败';
    if (!err) return fb;
    const raw = typeof err === 'string'
      ? err.trim()
      : String(err.message || err.error || err.reason || '').trim();
    if (!raw) return fb;
    if (raw === 'start-failed') return '本机端口启动失败（可能被占用或受限）';
    return raw;
  }

  function extractRuntime(res) {
    if (!res || typeof res !== 'object') return { runtime: null, error: '' };
    const rt = res.runtime && typeof res.runtime === 'object' ? res.runtime : res;
    if (res.ok === false) {
      return {
        runtime: rt,
        error: formatError(res.error || res.reason || res.message, '操作未能完成')
      };
    }
    const rawErr = rt.error || rt.lastError || rt.startError || rt.reason;
    return { runtime: rt, error: rawErr ? formatError(rawErr, '') : '' };
  }

  function resolvePort(runtime) {
    const p = runtime && Number(runtime.port);
    return Number.isInteger(p) && p > 0 && p <= 65535 ? p : DEFAULT_PORT;
  }

  function normalizeSnapshot(raw) {
    const snap = raw && typeof raw === 'object' ? raw : {};
    const cfg = snap.config && typeof snap.config === 'object' ? snap.config : {};
    const builtins = cfg.builtins && typeof cfg.builtins === 'object' ? cfg.builtins : {};
    return {
      config: {
        soundEnabled: Boolean(cfg.soundEnabled),
        builtins: Object.assign({}, builtins, {
          network: builtins.network !== undefined ? Boolean(builtins.network) : false,
          powerIdle: builtins.powerIdle !== undefined ? Boolean(builtins.powerIdle) : false
        })
      },
      agents: Array.isArray(snap.agents) ? snap.agents.filter((a) => a && typeof a === 'object') : [],
      recentEvents: Array.isArray(snap.recentEvents) ? snap.recentEvents.filter((e) => e && typeof e === 'object') : [],
      quietMode: Boolean(snap.quietMode),
      focusMode: Boolean(snap.focusMode),
      trayDotColor: snap.trayDotColor || ''
    };
  }

  function isContainerVisible(container) {
    if (!container) return false;
    const panel = typeof container.closest === 'function' ? container.closest('#toolbox-panel') : null;
    if (panel && panel.classList.contains('hidden')) return false;
    return container.offsetParent !== null || container.classList.contains('active');
  }

  window.PetApp.tools.register({
    id: 'status-hook',
    tabLabel: '电报站',
    order: 7, // R12: unique tab order (was duplicate/colliding)

    mount(container, api) {
      let unmounted = false;
      let runtime = null;
      let runtimeError = '';
      let runtimeInFlight = false;
      let lastRuntimeFetchAt = 0;
      let snapshot = normalizeSnapshot(null);
      let showConsentCard = false;
      let busyToggle = false;
      let busyCopyToken = false;
      let busyRotateToken = false;
      let busyCopyCurl = false;
      let busyClearLog = false;
      let busyPrefs = false;
      const busyAgents = new Set();

      const root = el('div', 'status-hook-root');
      container.textContent = '';
      container.appendChild(root);

      // === 1. 隐私明示卡（常驻可见）===
      const privacyCard = el('section', 'status-hook-card status-hook-privacy');
      const privacyHead = el('div', 'status-hook-privacy-head');
      privacyHead.append(
        el('span', 'status-hook-wax-seal', '电报站守则'),
        el('span', 'status-hook-privacy-title', '仅限本机 · 隐私明示')
      );
      const privacyBody = el(
        'p',
        'status-hook-privacy-text',
        '只在本机 127.0.0.1 收推送，不连公网、不上传；不读屏幕、不读窗口标题、不读键盘内容、不读你的文件；开关默认关，随时可关；事件记录只存本机，最多100条/7天，可一键清空。'
      );
      privacyCard.append(privacyHead, privacyBody);
      root.appendChild(privacyCard);

      // === 2. 总开关区 ===
      const switchSection = el('section', 'status-hook-section');
      const switchLabel = el('div', 'section-label');
      const switchModeBadge = el('span', 'status-hook-mode-badge', '');
      switchLabel.append(el('span', '', '本地电报站总开关'), switchModeBadge);
      switchSection.appendChild(switchLabel);

      const switchCard = el('div', 'status-hook-card status-hook-switch-card');
      const statusRow = el('div', 'status-hook-status-row');
      const statusDot = el('span', 'status-hook-dot is-off');
      statusDot.setAttribute('aria-hidden', 'true');
      const statusText = el('span', 'status-hook-status-text', '正在探查本机线路…');
      statusRow.append(statusDot, statusText);

      const bridgeHint = el(
        'div',
        'status-hook-bridge-note',
        '本地电报站需要新版桌面壳（浏览器预览/旧壳不可用），内置状态（专注/网络/唤醒）仍在本机工作。'
      );
      bridgeHint.hidden = true;

      const switchActionRow = el('div', 'status-hook-btn-row');
      const toggleBtn = el('button', 'px-btn primary status-hook-btn', '开启本地电报站');
      toggleBtn.type = 'button';
      switchActionRow.appendChild(toggleBtn);

      const switchFeedback = el('div', 'status-hook-feedback');
      switchFeedback.setAttribute('role', 'status');
      switchFeedback.setAttribute('aria-live', 'polite');

      // 首次开启确认卡
      const consentCard = el('div', 'status-hook-consent');
      consentCard.hidden = true;
      consentCard.appendChild(el('div', 'status-hook-consent-title', '开启本地电报站（仅本机可用）'));
      const consentList = el('ul', 'status-hook-consent-list');
      [
        '只在本机不连公网不上传',
        '只收推送不读屏幕/窗口标题/键盘',
        '只有带本地密钥的脚本能发消息，密钥可随时重置',
        '随时一键关闭或清空记录'
      ].forEach((line) => {
        consentList.appendChild(el('li', 'status-hook-consent-item', line));
      });
      const consentActions = el('div', 'status-hook-btn-row');
      const confirmEnableBtn = el('button', 'px-btn primary status-hook-btn', '确认开启');
      confirmEnableBtn.type = 'button';
      const cancelEnableBtn = el('button', 'px-btn status-hook-btn', '暂不开启');
      cancelEnableBtn.type = 'button';
      consentActions.append(confirmEnableBtn, cancelEnableBtn);
      consentCard.append(consentList, consentActions);

      switchCard.append(statusRow, bridgeHint, switchActionRow, consentCard, switchFeedback);
      switchSection.appendChild(switchCard);
      root.appendChild(switchSection);

      // === 3. 密钥区 ===
      const keySection = el('section', 'status-hook-section');
      keySection.hidden = true;
      const keyLabel = el('div', 'section-label');
      keyLabel.append(el('span', '', '本地暗号与发现文件'), el('span', '', '不明文展示'));
      keySection.appendChild(keyLabel);

      const keyCard = el('div', 'status-hook-card status-hook-key-card');
      const tokenRow = el('div', 'status-hook-kv-row');
      tokenRow.appendChild(el('span', 'status-hook-kv-label', '当前密钥'));
      const tokenMaskedEl = el('code', 'status-hook-code-inline', '—');
      tokenRow.appendChild(tokenMaskedEl);

      const keyBtnRow = el('div', 'status-hook-btn-row');
      const copyTokenBtn = el('button', 'px-btn status-hook-btn', '复制密钥');
      copyTokenBtn.type = 'button';
      const rotateTokenBtn = el('button', 'px-btn status-hook-btn status-hook-btn-warn', '重置密钥');
      rotateTokenBtn.type = 'button';
      keyBtnRow.append(copyTokenBtn, rotateTokenBtn);

      const keyFeedback = el('div', 'status-hook-feedback');
      keyFeedback.setAttribute('role', 'status');
      keyFeedback.setAttribute('aria-live', 'polite');

      const discoveryBlock = el('div', 'status-hook-discovery');
      discoveryBlock.appendChild(el('div', 'status-hook-kv-label', '发现文件路径（可选中复制）'));
      const discoveryPathEl = el('code', 'status-hook-code-path', '—');
      discoveryBlock.appendChild(discoveryPathEl);

      keyCard.append(tokenRow, keyBtnRow, keyFeedback, discoveryBlock);
      keySection.appendChild(keyCard);
      root.appendChild(keySection);

      // === 4. 开发者速览 ===
      const devSection = el('section', 'status-hook-section');
      const devLabel = el('div', 'section-label');
      devLabel.append(el('span', '', '开发者速览'), el('span', '', '本机 HTTP'));
      devSection.appendChild(devLabel);

      const devCard = el('div', 'status-hook-card status-hook-dev-card');
      const endpointEl = el('code', 'status-hook-code-block', `POST http://127.0.0.1:${DEFAULT_PORT}/v1/events`);
      const headersEl = el(
        'div',
        'status-hook-dev-line',
        'Header: Authorization: Bearer <token> · Content-Type: application/json · Body ≤ 4KB'
      );
      const typesEl = el(
        'div',
        'status-hook-dev-line',
        '事件类型：agent.thinking/waiting/done/error · build.success/fail · download.done · focus.start/end · custom'
      );
      const codesEl = el(
        'div',
        'status-hook-dev-line',
        '响应码：202 已收 · 401 缺/错密钥 · 403 非本机拒绝 · 413 超过4KB · 429 限流'
      );

      const devBtnRow = el('div', 'status-hook-btn-row');
      const copyCurlBtn = el('button', 'px-btn status-hook-btn', '复制 curl 示例（含密钥）');
      copyCurlBtn.type = 'button';
      devBtnRow.appendChild(copyCurlBtn);

      const devFeedback = el('div', 'status-hook-feedback');
      devFeedback.setAttribute('role', 'status');
      devFeedback.setAttribute('aria-live', 'polite');

      const devTip = el(
        'div',
        'status-hook-dev-tip',
        '脚本应设 1.5s 超时，宠物未开时静默跳过；完整文档见仓库 STATUS-HOOK.md。'
      );
      devCard.append(endpointEl, headersEl, typesEl, codesEl, devBtnRow, devFeedback, devTip);
      devSection.appendChild(devCard);
      root.appendChild(devSection);

      // === 5. 偏好开关 ===
      const prefSection = el('section', 'status-hook-section');
      const prefLabel = el('div', 'section-label');
      prefLabel.append(el('span', '', '播报偏好'), el('span', '', '本机即时生效'));
      prefSection.appendChild(prefLabel);

      const prefGrid = el('div', 'acc-grid status-hook-pref-grid');
      const soundBtn = el('button', 'acc-toggle status-hook-pref-btn', '');
      soundBtn.type = 'button';
      const networkBtn = el('button', 'acc-toggle status-hook-pref-btn', '');
      networkBtn.type = 'button';
      const powerBtn = el('button', 'acc-toggle status-hook-pref-btn full-span', '');
      powerBtn.type = 'button';
      prefGrid.append(soundBtn, networkBtn, powerBtn);

      const prefFeedback = el('div', 'status-hook-feedback');
      prefFeedback.setAttribute('role', 'status');
      prefFeedback.setAttribute('aria-live', 'polite');

      const prefNote = el(
        'div',
        'status-hook-note',
        '安静模式下气泡与声音全关，只留角标与托盘小点；专注模式下低优先级只留小点，喝水/待办类延后补报。'
      );
      prefSection.append(prefGrid, prefFeedback, prefNote);
      root.appendChild(prefSection);

      // === 6. 当前 Agent 状态列表 ===
      const agentSection = el('section', 'status-hook-section');
      const agentLabel = el('div', 'section-label');
      const agentCountEl = el('span', '', '0 个');
      agentLabel.append(el('span', '', '当前 Agent 状态'), agentCountEl);
      const agentListWrap = el('div', 'status-hook-agent-list');
      const agentFeedback = el('div', 'status-hook-feedback');
      agentFeedback.setAttribute('role', 'status');
      agentFeedback.setAttribute('aria-live', 'polite');
      agentSection.append(agentLabel, agentListWrap, agentFeedback);
      root.appendChild(agentSection);

      // === 7. 最近事件簿 ===
      const logSection = el('section', 'status-hook-section');
      const logLabel = el('div', 'section-label');
      const logCountEl = el('span', '', '0 条');
      logLabel.append(el('span', '', '最近事件簿'), logCountEl);

      const logToolbar = el('div', 'status-hook-log-toolbar');
      const clearLogBtn = el('button', 'px-btn status-hook-btn', '一键清空记录');
      clearLogBtn.type = 'button';
      logToolbar.appendChild(clearLogBtn);

      const logFeedback = el('div', 'status-hook-feedback');
      logFeedback.setAttribute('role', 'status');
      logFeedback.setAttribute('aria-live', 'polite');

      const logListWrap = el('div', 'status-hook-log-list');
      logSection.append(logLabel, logToolbar, logFeedback, logListWrap);
      root.appendChild(logSection);

      function setFeedback(node, text, isError) {
        const msg = text ? String(text) : '';
        node.textContent = msg;
        node.classList.toggle('is-visible', Boolean(msg));
        node.classList.toggle('is-error', Boolean(msg && isError));
      }

      function renderToggleLabel(btn, title, on) {
        btn.textContent = '';
        btn.classList.toggle('on', Boolean(on));
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.append(
          el('span', 'status-hook-pref-name', title),
          el('span', 'status-hook-pref-state', on ? '已开' : '已关')
        );
      }

      function renderRuntimeSection() {
        const bridge = getDesktopBridge();
        const available = hasRuntimeBridge(bridge);
        const canToggle = available && typeof bridge.statusSetHttpEnabled === 'function';
        const canCopyToken = available && typeof bridge.statusCopyToken === 'function';
        const canRotateToken = available && typeof bridge.statusRotateToken === 'function';
        const canCopyCurl = available && typeof bridge.statusCopyCurlExample === 'function';

        const port = resolvePort(runtime);
        const nextEndpoint = `POST http://127.0.0.1:${port}/v1/events`;
        if (endpointEl.textContent !== nextEndpoint) {
          endpointEl.textContent = nextEndpoint;
        }

        if (!available) {
          statusDot.className = 'status-hook-dot is-off';
          statusText.textContent = '未连接新版桌面壳';
          bridgeHint.hidden = false;
          toggleBtn.disabled = true;
          toggleBtn.textContent = '开启本地电报站';
          toggleBtn.classList.add('primary');
          consentCard.hidden = true;
          keySection.hidden = true;
          copyCurlBtn.disabled = true;
          return;
        }

        bridgeHint.hidden = true;
        const isRunning = Boolean(runtime && runtime.running);
        const isEnabled = Boolean(runtime && (runtime.running || runtime.httpEnabled));

        if (isRunning) {
          statusDot.className = 'status-hook-dot is-on';
          statusText.textContent = `运行中 127.0.0.1:${port}`;
        } else if (runtimeError) {
          statusDot.className = 'status-hook-dot is-err';
          statusText.textContent = `开启失败：${runtimeError}`;
        } else {
          statusDot.className = 'status-hook-dot is-off';
          statusText.textContent = '未开启';
        }

        toggleBtn.disabled = !canToggle || busyToggle;
        toggleBtn.textContent = isEnabled ? '关闭本地电报站' : '开启本地电报站';
        toggleBtn.classList.toggle('primary', !isEnabled);

        if (isEnabled || (runtime && runtime.firstEnableConsentAt)) {
          showConsentCard = false;
        }
        consentCard.hidden = !showConsentCard;
        confirmEnableBtn.disabled = !canToggle || busyToggle;
        cancelEnableBtn.disabled = busyToggle;

        const hasKeyInfo = Boolean(
          runtime && (runtime.running || runtime.tokenMasked || runtime.discoveryPath)
        );
        keySection.hidden = !hasKeyInfo;
        if (hasKeyInfo) {
          const maskedText = runtime.tokenMasked ? String(runtime.tokenMasked) : '（等待生成）';
          if (tokenMaskedEl.textContent !== maskedText) {
            tokenMaskedEl.textContent = maskedText;
          }
          const pathText = runtime.discoveryPath ? String(runtime.discoveryPath) : '（尚未写入发现文件）';
          if (discoveryPathEl.textContent !== pathText) {
            discoveryPathEl.textContent = pathText;
          }
          copyTokenBtn.disabled = !canCopyToken || busyCopyToken || !runtime.tokenMasked;
          rotateTokenBtn.disabled = !canRotateToken || busyRotateToken;
        }

        copyCurlBtn.disabled = !canCopyCurl || busyCopyCurl;
      }

      function updateAgentDurations() {
        const now = Date.now();
        const nodes = agentListWrap.querySelectorAll('.status-hook-agent-dur');
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i];
          const raw = node.dataset.updatedAt;
          if (!raw) continue;
          const next = formatDuration(Number(raw) || raw, now);
          if (node.textContent !== next) node.textContent = next;
        }
      }

      function renderSnapshotSection() {
        const modes = [];
        if (snapshot.quietMode) modes.push('安静模式');
        if (snapshot.focusMode) modes.push('专注模式');
        switchModeBadge.textContent = modes.length > 0 ? modes.join(' · ') : '';

        // 偏好开关
        const hasSetConfig = Boolean(api && typeof api.setStatusConfig === 'function');
        renderToggleLabel(soundBtn, '提示音', snapshot.config.soundEnabled);
        renderToggleLabel(networkBtn, '网络断连/恢复', snapshot.config.builtins.network);
        renderToggleLabel(powerBtn, '锁屏/休眠唤醒问候', snapshot.config.builtins.powerIdle);
        soundBtn.disabled = !hasSetConfig || busyPrefs;
        networkBtn.disabled = !hasSetConfig || busyPrefs;
        powerBtn.disabled = !hasSetConfig || busyPrefs;

        // 当前 Agent 列表
        const agents = snapshot.agents;
        agentCountEl.textContent = agents.length > 0 ? `${agents.length} 个` : '空闲';
        agentListWrap.textContent = '';

        if (agents.length === 0) {
          agentListWrap.appendChild(window.PetApp.guideUi ? window.PetApp.guideUi.emptyState('statusAgents') : el('div', 'status-hook-empty', '暂无外部 Agent 在报到'));
        } else {
          const now = Date.now();
          const canClearAgent = Boolean(api && typeof api.clearStatusAgent === 'function');
          const frag = document.createDocumentFragment();
          for (let i = 0; i < agents.length; i++) {
            const ag = agents[i];
            const idStr = String(ag.agentId || `agent-${i + 1}`);
            const srcStr = ag.source ? String(ag.source) : '外部脚本';
            const st = resolveAgentStatus(ag.status);

            const row = el('div', 'status-hook-card status-hook-agent-row');
            const main = el('div', 'status-hook-agent-main');

            const top = el('div', 'status-hook-agent-top');
            const idEl = el('span', 'status-hook-agent-id', idStr);
            idEl.title = idStr;
            const srcEl = el('span', 'status-hook-tag', srcStr);
            top.append(idEl, srcEl);

            const meta = el('div', 'status-hook-agent-meta');
            meta.appendChild(el('span', `status-hook-state-pill ${st.cls}`, st.label));
            const durEl = el('span', 'status-hook-agent-dur', formatDuration(ag.updatedAt, now));
            if (ag.updatedAt !== undefined && ag.updatedAt !== null) {
              durEl.dataset.updatedAt = String(ag.updatedAt);
            }
            meta.appendChild(durEl);

            main.append(top, meta);
            if (ag.title) {
              const titleEl = el('div', 'status-hook-agent-title', String(ag.title));
              titleEl.title = String(ag.title);
              main.appendChild(titleEl);
            }

            const clearBtn = el('button', 'px-btn status-hook-btn status-hook-btn-sm', '清除');
            clearBtn.type = 'button';
            clearBtn.disabled = !canClearAgent || busyAgents.has(idStr);
            clearBtn.addEventListener('click', () => handleClearAgent(idStr));

            row.append(main, clearBtn);
            frag.appendChild(row);
          }
          agentListWrap.appendChild(frag);
        }

        // 最近事件簿（最多 20 条，按时间倒序）
        const indexed = snapshot.recentEvents.map((ev, idx) => ({ ev, idx, ts: parseTs(ev.receivedAt) }));
        indexed.sort((a, b) => {
          const at = Number.isFinite(a.ts) ? a.ts : -1;
          const bt = Number.isFinite(b.ts) ? b.ts : -1;
          if (bt !== at) return bt - at;
          return a.idx - b.idx;
        });
        const events = indexed.slice(0, MAX_RECENT_EVENTS).map((x) => x.ev);

        logCountEl.textContent = `${snapshot.recentEvents.length} 条`;
        const canClearLog = Boolean(api && typeof api.clearStatusLog === 'function');
        clearLogBtn.disabled = !canClearLog || busyClearLog || snapshot.recentEvents.length === 0;

        logListWrap.textContent = '';
        if (events.length === 0) {
          logListWrap.appendChild(window.PetApp.guideUi ? window.PetApp.guideUi.emptyState('statusLog') : el('div', 'status-hook-empty', '电报簿干干净净'));
        } else {
          const frag = document.createDocumentFragment();
          for (let i = 0; i < events.length; i++) {
            const ev = events[i];
            const item = el('div', 'status-hook-log-row');
            const head = el('div', 'status-hook-log-head');
            head.append(
              el('span', 'status-hook-log-time', formatTimeHHMM(ev.receivedAt)),
              el('span', 'status-hook-log-type', String(ev.type || 'custom'))
            );
            const suppressedText = resolveSuppressedReason(ev.suppressedReason);
            if (suppressedText) {
              head.appendChild(el('span', 'status-hook-suppressed', suppressedText));
            }

            const summaryStr = String(ev.title || ev.body || '（无正文）');
            const summaryEl = el('div', 'status-hook-log-summary', summaryStr);
            summaryEl.title = summaryStr;

            item.append(head, summaryEl);
            frag.appendChild(item);
          }
          logListWrap.appendChild(frag);
        }
      }

      function refreshSnapshot() {
        if (unmounted) return;
        try {
          const raw = api && typeof api.getStatusSnapshot === 'function' ? api.getStatusSnapshot() : null;
          snapshot = normalizeSnapshot(raw);
        } catch (err) {
          console.error('[StatusHook] getStatusSnapshot failed:', err);
        }
        renderSnapshotSection();
      }

      async function refreshRuntime() {
        if (unmounted || runtimeInFlight) return;
        const bridge = getDesktopBridge();
        if (!hasRuntimeBridge(bridge)) {
          runtime = null;
          runtimeError = '';
          renderRuntimeSection();
          return;
        }
        runtimeInFlight = true;
        lastRuntimeFetchAt = Date.now();
        try {
          const res = await bridge.statusGetRuntime();
          if (unmounted) return;
          const parsed = extractRuntime(res);
          runtime = parsed.runtime;
          runtimeError = parsed.error;
        } catch (err) {
          if (unmounted) return;
          runtimeError = formatError(err, '无法读取电报站状态');
        } finally {
          runtimeInFlight = false;
          if (!unmounted) renderRuntimeSection();
        }
      }

      async function applyHttpEnabled(enabled) {
        const bridge = getDesktopBridge();
        if (!bridge || typeof bridge.statusSetHttpEnabled !== 'function' || busyToggle) return;
        busyToggle = true;
        setFeedback(switchFeedback, '', false);
        renderRuntimeSection();
        try {
          const res = await bridge.statusSetHttpEnabled(Boolean(enabled));
          if (unmounted) return;
          const parsed = extractRuntime(res);
          if (parsed.runtime) runtime = parsed.runtime;
          runtimeError = parsed.error;
          lastRuntimeFetchAt = Date.now();
          if (parsed.error) {
            setFeedback(switchFeedback, `操作未完成：${parsed.error}`, true);
          } else {
            showConsentCard = false;
            setFeedback(
              switchFeedback,
              enabled ? '电报站已接通本机线路。' : '电报站已关闭。',
              false
            );
          }
        } catch (err) {
          if (unmounted) return;
          const msg = formatError(err, enabled ? '开启失败' : '关闭失败');
          runtimeError = enabled ? msg : runtimeError;
          setFeedback(switchFeedback, `${enabled ? '开启失败' : '关闭失败'}：${msg}`, true);
        } finally {
          busyToggle = false;
          if (!unmounted) renderRuntimeSection();
        }
      }

      async function handleToggleClick() {
        const isEnabled = Boolean(runtime && (runtime.running || runtime.httpEnabled));
        if (isEnabled) {
          showConsentCard = false;
          await applyHttpEnabled(false);
          return;
        }
        if (!runtime || !runtime.firstEnableConsentAt) {
          showConsentCard = true;
          setFeedback(switchFeedback, '', false);
          renderRuntimeSection();
          return;
        }
        await applyHttpEnabled(true);
      }

      async function handleCopyToken() {
        const bridge = getDesktopBridge();
        if (!bridge || typeof bridge.statusCopyToken !== 'function' || busyCopyToken) return;
        busyCopyToken = true;
        setFeedback(keyFeedback, '', false);
        renderRuntimeSection();
        try {
          const res = await bridge.statusCopyToken();
          if (unmounted) return;
          if (res && res.ok) {
            setFeedback(keyFeedback, '密钥已复制到剪贴板。', false);
          } else {
            setFeedback(keyFeedback, `复制失败：${formatError(res, '剪贴板不可用')}`, true);
          }
        } catch (err) {
          if (unmounted) return;
          setFeedback(keyFeedback, `复制失败：${formatError(err, '剪贴板不可用')}`, true);
        } finally {
          busyCopyToken = false;
          if (!unmounted) renderRuntimeSection();
        }
      }

      async function handleRotateToken() {
        const bridge = getDesktopBridge();
        if (!bridge || typeof bridge.statusRotateToken !== 'function' || busyRotateToken) return;
        busyRotateToken = true;
        setFeedback(keyFeedback, '', false);
        renderRuntimeSection();
        try {
          const res = await bridge.statusRotateToken();
          if (unmounted) return;
          const parsed = extractRuntime(res);
          if (parsed.runtime) runtime = parsed.runtime;
          lastRuntimeFetchAt = Date.now();
          if (parsed.error) {
            setFeedback(keyFeedback, `重置失败：${parsed.error}`, true);
          } else {
            setFeedback(keyFeedback, '密钥已重置：旧密钥立即失效，外部脚本需重新读取发现文件。', false);
          }
        } catch (err) {
          if (unmounted) return;
          setFeedback(keyFeedback, `重置失败：${formatError(err, '无法重置密钥')}`, true);
        } finally {
          busyRotateToken = false;
          if (!unmounted) renderRuntimeSection();
        }
      }

      async function handleCopyCurl() {
        const bridge = getDesktopBridge();
        if (!bridge || typeof bridge.statusCopyCurlExample !== 'function' || busyCopyCurl) return;
        busyCopyCurl = true;
        setFeedback(devFeedback, '', false);
        renderRuntimeSection();
        try {
          const res = await bridge.statusCopyCurlExample();
          if (unmounted) return;
          if (res && res.ok) {
            setFeedback(devFeedback, 'curl 示例（含密钥）已复制到剪贴板。', false);
          } else {
            setFeedback(devFeedback, `复制失败：${formatError(res, '剪贴板不可用')}`, true);
          }
        } catch (err) {
          if (unmounted) return;
          setFeedback(devFeedback, `复制失败：${formatError(err, '剪贴板不可用')}`, true);
        } finally {
          busyCopyCurl = false;
          if (!unmounted) renderRuntimeSection();
        }
      }

      async function handlePrefChange(partial) {
        if (!api || typeof api.setStatusConfig !== 'function' || busyPrefs) return;
        busyPrefs = true;
        setFeedback(prefFeedback, '', false);
        renderSnapshotSection();
        try {
          const res = await Promise.resolve(api.setStatusConfig(partial));
          if (unmounted) return;
          if (res && res.ok === false) {
            setFeedback(prefFeedback, `保存失败：${formatError(res, '未能更新设置')}`, true);
          }
        } catch (err) {
          if (unmounted) return;
          setFeedback(prefFeedback, `保存失败：${formatError(err, '未能更新设置')}`, true);
        } finally {
          busyPrefs = false;
          if (!unmounted) refreshSnapshot();
        }
      }

      async function handleClearAgent(agentId) {
        if (!api || typeof api.clearStatusAgent !== 'function' || busyAgents.has(agentId)) return;
        busyAgents.add(agentId);
        setFeedback(agentFeedback, '', false);
        renderSnapshotSection();
        try {
          const res = await Promise.resolve(api.clearStatusAgent(agentId));
          if (unmounted) return;
          if (res && res.ok === false) {
            setFeedback(agentFeedback, `清除失败：${formatError(res, '未能清除该 Agent')}`, true);
          }
        } catch (err) {
          if (unmounted) return;
          setFeedback(agentFeedback, `清除失败：${formatError(err, '未能清除该 Agent')}`, true);
        } finally {
          busyAgents.delete(agentId);
          if (!unmounted) refreshSnapshot();
        }
      }

      async function handleClearLog() {
        if (!api || typeof api.clearStatusLog !== 'function' || busyClearLog) return;
        busyClearLog = true;
        setFeedback(logFeedback, '', false);
        renderSnapshotSection();
        try {
          const res = await Promise.resolve(api.clearStatusLog());
          if (unmounted) return;
          if (res && res.ok === false) {
            setFeedback(logFeedback, `清空失败：${formatError(res, '未能清空事件簿')}`, true);
          } else {
            setFeedback(logFeedback, '电报簿已清空。', false);
          }
        } catch (err) {
          if (unmounted) return;
          setFeedback(logFeedback, `清空失败：${formatError(err, '未能清空事件簿')}`, true);
        } finally {
          busyClearLog = false;
          if (!unmounted) refreshSnapshot();
        }
      }

      toggleBtn.addEventListener('click', handleToggleClick);
      confirmEnableBtn.addEventListener('click', () => applyHttpEnabled(true));
      cancelEnableBtn.addEventListener('click', () => {
        showConsentCard = false;
        renderRuntimeSection();
      });
      copyTokenBtn.addEventListener('click', handleCopyToken);
      rotateTokenBtn.addEventListener('click', handleRotateToken);
      copyCurlBtn.addEventListener('click', handleCopyCurl);
      soundBtn.addEventListener('click', () => {
        handlePrefChange({ soundEnabled: !snapshot.config.soundEnabled });
      });
      networkBtn.addEventListener('click', () => {
        handlePrefChange({
          builtins: Object.assign({}, snapshot.config.builtins, {
            network: !snapshot.config.builtins.network
          })
        });
      });
      powerBtn.addEventListener('click', () => {
        handlePrefChange({
          builtins: Object.assign({}, snapshot.config.builtins, {
            powerIdle: !snapshot.config.builtins.powerIdle
          })
        });
      });
      clearLogBtn.addEventListener('click', handleClearLog);

      let unsubscribeStatus = null;
      if (api && typeof api.onStatusChanged === 'function') {
        try {
          const unsub = api.onStatusChanged(() => refreshSnapshot());
          if (typeof unsub === 'function') unsubscribeStatus = unsub;
        } catch (err) {
          console.error('[StatusHook] onStatusChanged subscribe failed:', err);
        }
      }

      const tickTimer = setInterval(() => {
        if (unmounted || !isContainerVisible(container)) return;
        updateAgentDurations();
        if (Date.now() - lastRuntimeFetchAt >= RUNTIME_POLL_MS) {
          refreshRuntime();
        }
      }, 1000);

      const refreshAll = () => {
        refreshSnapshot();
        refreshRuntime();
      };

      this.onShow = () => {
        refreshSnapshot();
        updateAgentDurations();
        refreshRuntime();
      };

      refreshAll();

      return () => {
        unmounted = true;
        this.onShow = null;
        clearInterval(tickTimer);
        if (typeof unsubscribeStatus === 'function') {
          try { unsubscribeStatus(); } catch (_) {}
        }
      };
    }
  });
})();
