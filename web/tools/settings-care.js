window.PetApp = window.PetApp || {};

/**
 * settings-care.js — R21 host for save-vault.js (not a tab).
 *
 * Mounted by the wardrobe tab in two spots: the settings search box at
 * the top, and the "设置与存档" block (backup/restore + shortcut
 * customization) above the Pro box. Also owns the shortcut dispatcher
 * (R44): enabled bindings are synced to the Electron shell, which
 * registers them as OS-global hotkeys and reports per-action state
 * (registered / conflict / failed) back for the settings rows. The
 * focused-window keydown listener remains as the fallback for the web
 * build, old shells, and combos another app already holds — and is
 * suppressed for actions the shell has registered globally, so one
 * press never fires twice. Zero-disturb default: only toolbox /
 * quiet / sound start enabled.
 */
(function () {
  'use strict';

  function vault() {
    return (window.PetApp && window.PetApp.saveVault) || null;
  }
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function downloadText(fileName, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function flashTarget(node) {
    if (!node) return;
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.classList.remove('settings-flash');
    // Restart the animation even on repeat clicks.
    void node.offsetWidth;
    node.classList.add('settings-flash');
    setTimeout(() => node.classList.remove('settings-flash'), 1600);
  }
  function gotoSetting(entry) {
    const tools = window.PetApp && window.PetApp.tools;
    if (tools && typeof tools.activateTab === 'function') tools.activateTab(entry.tabId);
    if (entry.focusId) {
      const fold = document.getElementById('wardrobe-advanced');
      const target = document.getElementById(entry.focusId);
      if (fold && target && fold.contains(target)) fold.open = true;
      // The tab body may need a frame to become visible before scroll.
      requestAnimationFrame(() => flashTarget(document.getElementById(entry.focusId)));
    }
  }

  // ------------------------------------------------------ settings search
  function mountSearch(container, api) {
    const V = vault();
    if (!V || !container) return;
    container.innerHTML = '';
    const box = el('div', 'settings-search-box');
    const input = el('input', 'settings-search-input');
    input.type = 'search';
    input.placeholder = '搜设置：安静 / 音效 / 备份 / 快捷键…';
    input.setAttribute('aria-label', '搜索设置');
    const results = el('div', 'settings-search-results hidden');
    results.setAttribute('aria-label', '设置搜索结果');
    box.appendChild(input);
    box.appendChild(results);
    container.appendChild(box);

    function render() {
      const q = input.value.trim();
      results.innerHTML = '';
      if (!q) { results.classList.add('hidden'); return; }
      const hits = V.searchSettings(q).slice(0, 8);
      results.classList.remove('hidden');
      if (!hits.length) {
        results.appendChild(el('div', 'settings-search-empty',
          '没找到这个设置，换个词试试，比如「安静」「备份」「音量」。'));
        return;
      }
      hits.forEach((entry) => {
        const btn = el('button', 'settings-search-hit');
        btn.type = 'button';
        const label = el('span', 'settings-search-hit-label', entry.label);
        const blurb = el('span', 'settings-search-hit-blurb', entry.blurb);
        btn.appendChild(label);
        btn.appendChild(blurb);
        btn.addEventListener('click', () => {
          input.value = '';
          render();
          gotoSetting(entry);
        });
        results.appendChild(btn);
      });
    }
    input.addEventListener('input', render);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const hits = V.searchSettings(input.value.trim());
        if (hits.length) {
          e.preventDefault();
          input.value = '';
          render();
          gotoSetting(hits[0]);
        }
      } else if (e.key === 'Escape' && input.value) {
        // First Esc clears the search; the app-level Esc (close panel)
        // only fires on the next press.
        e.stopPropagation();
        input.value = '';
        render();
      }
    });
    searchInputRef = input;
  }

  // ------------------------------------------------------------ shortcuts
  let searchInputRef = null;
  let dispatchInstalled = false;
  let currentApi = null;
  let captureState = null; // { actionId, btn, done }
  // Last per-action state reported by the shell (null = not synced yet
  // or no shell bridge). Rows render from this, never from optimism.
  let shellStatus = null;
  let shellStatusKnown = false;
  let syncSeq = 0;
  let syncSignature = '';
  let activeShortcutRender = null;

  function shellBridge() {
    const dp = window.desktopPet;
    return (dp && dp.isElectron && typeof dp.syncShortcuts === 'function') ? dp : null;
  }
  function isElectronShell() {
    return Boolean(window.desktopPet && window.desktopPet.isElectron);
  }

  function readState(api) {
    const V = vault();
    if (!V) return { bindings: {}, enabled: {} };
    const rawBindings = api && api.storage ? api.storage.get('shortcuts.v1', null) : null;
    const rawEnabled = api && api.storage ? api.storage.get('shortcutsEnabled.v1', null) : null;
    const bindings = V.sanitizeShortcuts(rawBindings);
    return { bindings, enabled: V.sanitizeShortcutEnabled(rawEnabled, bindings) };
  }
  function readBindings(api) { return readState(api).bindings; }
  function writeState(api, state) {
    if (!api || !api.storage) return;
    api.storage.set('shortcuts.v1', state.bindings);
    api.storage.set('shortcutsEnabled.v1', state.enabled);
  }

  function notifyShortcutRender() {
    if (activeShortcutRender) {
      try { activeShortcutRender(); } catch (_) {}
    }
  }

  // Push desired state to the shell and adopt its reported result.
  // Deduped by signature (boot mounts twice); capture suspend/resume
  // changes the signature, so it always goes through. A hung IPC must
  // not mute the keydown fallback forever: after 2.5s the fallback
  // re-arms until a real status arrives.
  function syncShortcuts(api, opts) {
    const V = vault();
    const bridge = shellBridge();
    if (!V || !bridge) {
      shellStatus = null;
      shellStatusKnown = true;
      notifyShortcutRender();
      return Promise.resolve(null);
    }
    const state = readState(api);
    const entries = V.shortcutSyncEntries(state.bindings, state.enabled);
    const captureSuspended = Boolean(opts && opts.captureSuspended);
    const signature = JSON.stringify({ entries, captureSuspended });
    if (signature === syncSignature && shellStatusKnown && !(opts && opts.force)) {
      return Promise.resolve(shellStatus);
    }
    syncSignature = signature;
    const seq = ++syncSeq;
    if (!shellStatusKnown) {
      setTimeout(() => {
        if (seq === syncSeq && !shellStatusKnown) {
          shellStatusKnown = true;
          notifyShortcutRender();
        }
      }, 2500);
    }
    let invoked;
    try {
      invoked = bridge.syncShortcuts({ entries, captureSuspended });
    } catch (_) {
      invoked = Promise.reject(new Error('sync-threw'));
    }
    return Promise.resolve(invoked).then((status) => {
      if (seq !== syncSeq) return shellStatus;
      shellStatus = (status && typeof status === 'object') ? status : null;
      shellStatusKnown = true;
      notifyShortcutRender();
      return shellStatus;
    }).catch(() => {
      if (seq !== syncSeq) return shellStatus;
      shellStatus = { ok: false, error: 'ipc-failed', actions: {} };
      shellStatusKnown = true;
      notifyShortcutRender();
      return shellStatus;
    });
  }

  // One row's honest state. Conflict/failed are shown, never hidden;
  // both still work while the pet window is focused (keydown fallback).
  function statusFor(action, state) {
    if (!state.bindings[action.id]) return { kind: 'unbound', text: '未绑定' };
    if (!state.enabled[action.id]) return { kind: 'disabled', text: '已关' };
    if (!shellBridge()) {
      return isElectronShell()
        ? { kind: 'old-shell', text: '旧版外壳：仅聚焦时可用，更新桌面版后全局生效' }
        : { kind: 'web', text: '网页版：仅本页聚焦时可用' };
    }
    if (!shellStatusKnown) return { kind: 'pending', text: '注册中…' };
    const reported = shellStatus && shellStatus.actions
      ? shellStatus.actions[action.id] : null;
    if (!reported) return { kind: 'error', text: '同步失败：聚焦桌宠时仍可用' };
    switch (reported.state) {
      case 'registered': return { kind: 'registered', text: '全局已注册' };
      case 'conflict':
        return { kind: 'conflict', text: '冲突被占：其他软件已占用这个组合，换一个试试（聚焦桌宠时仍可用）' };
      case 'failed':
        return { kind: 'failed', text: '注册失败：系统拒绝了这个组合，换一个试试（聚焦桌宠时仍可用）' };
      case 'suspended':
        return shellStatus.suspendedReason === 'capture'
          ? { kind: 'suspended', text: '改绑中暂停注册' }
          : { kind: 'suspended', text: '已暂停：桌宠隐藏时注销，显示后自动恢复' };
      case 'disabled': return { kind: 'disabled', text: '已关' };
      case 'unbound': return { kind: 'unbound', text: '未绑定' };
      default: return { kind: 'error', text: '同步失败：聚焦桌宠时仍可用' };
    }
  }

  // After a change + sync, say plainly if the shell could not register
  // it globally instead of letting the success message imply it did.
  function reportSyncResult(msg, action, okText) {
    if (!shellBridge()) { msg.textContent = okText; return; }
    const reported = shellStatus && shellStatus.actions
      ? shellStatus.actions[action.id] : null;
    if (reported && reported.state === 'conflict') {
      msg.textContent = `「${action.label}」的组合被其他软件占用，全局注册失败；换个组合试试，聚焦桌宠时仍可用。`;
    } else if (reported && reported.state === 'failed') {
      msg.textContent = `「${action.label}」全局注册失败，换个组合试试；聚焦桌宠时仍可用。`;
    } else {
      msg.textContent = okText;
    }
  }

  function runAction(actionId, api) {
    if (!api) return;
    switch (actionId) {
      case 'toggle-toolbox':
        if (typeof window.PetApp.toggleToolbox === 'function') window.PetApp.toggleToolbox();
        break;
      case 'quiet': {
        const next = !api.getQuietMode();
        api.setQuietMode(next);
        api.say(next ? '安静勿扰开，我就在这儿陪着。' : '安静勿扰关，活动活动筋骨。', 2200);
        break;
      }
      case 'mute': {
        if (api.audio && typeof api.audio.toggleMute === 'function') {
          api.audio.toggleMute(api.storage);
          const muted = api.audio.isMuted();
          api.say(muted ? '像素音效关。' : '像素音效开。', 1800);
          if (!muted && typeof api.audio.star === 'function') api.audio.star();
        }
        break;
      }
      case 'reset-position':
        if (typeof api.resetPetPosition === 'function') {
          api.resetPetPosition();
          api.say('我回来啦，就在桌面中央。', 2000);
        }
        break;
      case 'help': {
        const panel = document.getElementById('toolbox-panel');
        if (panel && panel.classList.contains('hidden') &&
            typeof window.PetApp.toggleToolbox === 'function') {
          window.PetApp.toggleToolbox();
        }
        const btn = document.getElementById('btn-help');
        if (btn) btn.click();
        break;
      }
      case 'settings-search': {
        const panel = document.getElementById('toolbox-panel');
        if (panel && panel.classList.contains('hidden') &&
            typeof window.PetApp.toggleToolbox === 'function') {
          window.PetApp.toggleToolbox();
        }
        const tools = window.PetApp && window.PetApp.tools;
        if (tools && typeof tools.activateTab === 'function') tools.activateTab('wardrobe');
        const fold = document.getElementById('wardrobe-advanced');
        if (fold) fold.open = true; // R65: search lives in the advanced fold
        requestAnimationFrame(() => { if (searchInputRef) searchInputRef.focus(); });
        break;
      }
      case 'salute':
        if (typeof api.triggerAction === 'function') api.triggerAction('salute');
        break;
      default:
        break;
    }
  }

  function installDispatch(api) {
    currentApi = api;
    if (dispatchInstalled) { syncShortcuts(api); return; }
    dispatchInstalled = true;
    window.addEventListener('keydown', (e) => {
      const V = vault();
      if (!V || !currentApi) return;
      // A rebind capture in progress owns the keyboard.
      if (captureState) return;
      const state = readState(currentApi);
      const actionId = V.matchShortcut(state.bindings, e, state.enabled);
      if (!actionId) return;
      // The shell fires globally-registered actions itself; handling
      // the same press here too would toggle twice and cancel out.
      // While the first sync is still in flight, stay quiet for the
      // same reason (the 2.5s guard in syncShortcuts re-arms us).
      if (shellBridge()) {
        if (!shellStatusKnown) return;
        const reported = shellStatus && shellStatus.actions
          ? shellStatus.actions[actionId] : null;
        if (reported && (reported.state === 'registered' ||
            reported.state === 'suspended')) return;
      }
      e.preventDefault();
      runAction(actionId, currentApi);
    });
    const bridge = shellBridge();
    if (bridge && typeof bridge.onShortcutAction === 'function') {
      bridge.onShortcutAction((actionId) => {
        const V = vault();
        if (!V || !currentApi || captureState) return;
        if (!V.SHORTCUT_ACTIONS.some((a) => a.id === actionId)) return;
        runAction(actionId, currentApi);
      });
    }
    if (bridge && typeof bridge.onShortcutsState === 'function') {
      bridge.onShortcutsState((status) => {
        // Lifecycle pushes (hide/show/responsive) from the shell.
        shellStatus = (status && typeof status === 'object') ? status : shellStatus;
        shellStatusKnown = true;
        notifyShortcutRender();
      });
    }
    syncShortcuts(api);
  }

  function mountShortcuts(box, api) {
    const V = vault();
    const head = el('div', 'section-label');
    head.appendChild(el('span', null, '快捷键自定义（全局）'));
    const resetBtn = el('button', 'icon-btn', '恢复默认');
    resetBtn.type = 'button';
    head.appendChild(resetBtn);
    box.appendChild(head);
    box.appendChild(el('p', 'care-note', shellBridge()
      ? '桌面版全局快捷键：默认只开「工具箱 / 安静 / 音效」三个，其余逐个打开，避免抢其他软件按键；开启后在其他软件里按也会触发桌宠。隐藏桌宠或退出时自动注销。点组合改绑（需 Ctrl 或 Alt，F 键可单独用），Esc 取消。'
      : (isElectronShell()
        ? '当前桌面外壳较旧，还不支持全局快捷键：组合只在桌宠窗口聚焦时生效。更新桌面版后自动全局生效，绑定与开关会保留。点组合改绑（需 Ctrl 或 Alt，F 键可单独用），Esc 取消。'
        : '网页版没有全局快捷键：组合只在本页聚焦时生效，输入框里打字不会触发。桌面版可全局生效。点组合改绑（需 Ctrl 或 Alt，F 键可单独用），Esc 取消。')));
    const list = el('div', 'shortcut-list');
    box.appendChild(list);
    const msg = el('div', 'imp-status');
    msg.setAttribute('role', 'status');
    msg.setAttribute('aria-live', 'polite');
    box.appendChild(msg);

    function render() {
      const state = readState(api);
      list.innerHTML = '';
      V.SHORTCUT_ACTIONS.forEach((action) => {
        const row = el('div', 'shortcut-row');
        const label = el('span', 'shortcut-label', action.label);
        label.title = action.blurb;
        const keyBtn = el('button', 'shortcut-key',
          state.bindings[action.id] || '未绑定');
        keyBtn.type = 'button';
        keyBtn.dataset.action = action.id;
        keyBtn.title = '点击改绑：' + action.blurb;
        keyBtn.setAttribute('aria-label',
          action.label + '，当前 ' + (state.bindings[action.id] || '未绑定') + '，点击改绑');
        const toggleBtn = el('button', 'shortcut-toggle',
          state.enabled[action.id] ? '开' : '关');
        toggleBtn.type = 'button';
        toggleBtn.setAttribute('aria-pressed', String(Boolean(state.enabled[action.id])));
        toggleBtn.setAttribute('aria-label',
          `${action.label}全局快捷键开关，当前${state.enabled[action.id] ? '开' : '关'}`);
        toggleBtn.disabled = !state.bindings[action.id];
        const clearBtn = el('button', 'icon-btn', '清除');
        clearBtn.type = 'button';
        clearBtn.disabled = !state.bindings[action.id];
        const status = statusFor(action, state);
        const statusEl = el('span', 'shortcut-status is-' + status.kind, status.text);
        keyBtn.addEventListener('click', () => startCapture(action, keyBtn));
        toggleBtn.addEventListener('click', () => {
          const cur = readState(api);
          const next = !cur.enabled[action.id];
          const res = V.setShortcutEnabled(cur.enabled, cur.bindings, action.id, next);
          if (!res.ok) {
            msg.textContent = `先给「${action.label}」绑一个组合，再打开它。`;
            return;
          }
          writeState(api, { bindings: cur.bindings, enabled: res.enabled });
          render();
          syncShortcuts(api).then(() => {
            reportSyncResult(msg, action, next
              ? `「${action.label}」全局快捷键已开启。`
              : `「${action.label}」全局快捷键已关闭。`);
            render();
          });
        });
        clearBtn.addEventListener('click', () => {
          const cur = readState(api);
          const res = V.assignShortcut(cur.bindings, action.id, null);
          if (!res.ok) return;
          const off = V.setShortcutEnabled(cur.enabled, res.bindings, action.id, false);
          writeState(api, { bindings: res.bindings, enabled: off.enabled });
          msg.textContent = '已清除「' + action.label + '」的快捷键。';
          render();
          syncShortcuts(api).then(render);
        });
        row.appendChild(label);
        row.appendChild(keyBtn);
        row.appendChild(toggleBtn);
        row.appendChild(clearBtn);
        row.appendChild(statusEl);
        list.appendChild(row);
      });
    }
    activeShortcutRender = render;

    function startCapture(action, btn) {
      if (captureState) {
        // Finishing the old capture re-renders the list, detaching btn;
        // restart on the fresh node for the same action.
        captureState.done();
        const fresh = list.querySelector('[data-action="' + action.id + '"]');
        if (fresh && fresh !== btn) { startCapture(action, fresh); return; }
      }
      btn.textContent = '按下新组合…';
      btn.classList.add('capturing');
      msg.textContent = '正在为「' + action.label + '」改绑：按下带 Ctrl / Alt 的组合，Esc 取消。';
      // Suspend global registration while capturing: the combo being
      // pressed must reach this page, not fire its old action (and on
      // Windows a registered hotkey never reaches the focused window).
      syncShortcuts(api, { captureSuspended: true });
      const onKey = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          msg.textContent = '已取消改绑。';
          done();
          return;
        }
        const binding = V.bindingFromEvent(e);
        if (!binding) {
          // Modifier-only or reserved: keep listening, explain once.
          if (!['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
            msg.textContent = '这个组合不能用：需带 Ctrl 或 Alt（F 键可单独），且不能是 Esc / 方向键 / 音量键等保留键。再按一次试试。';
          }
          return;
        }
        const cur = readState(api);
        const res = V.assignShortcut(cur.bindings, action.id, binding);
        if (!res.ok && res.reason === 'conflict') {
          const other = V.SHORTCUT_ACTIONS.find((a) => a.id === res.conflictWith);
          msg.textContent = binding + ' 已被「' + (other ? other.label : res.conflictWith) +
            '」占用，先给它改绑或清除，再来绑这个。';
          done();
          return;
        }
        if (!res.ok) {
          msg.textContent = '这个组合不能用（' + res.reason + '），换一个试试。';
          done();
          return;
        }
        // Rebinding is intent to use it: turn the row on.
        const on = V.setShortcutEnabled(cur.enabled, res.bindings, action.id, true);
        writeState(api, { bindings: res.bindings, enabled: on.enabled });
        done(() => reportSyncResult(msg, action,
          '「' + action.label + '」已改绑为 ' + binding + '。'));
      };
      const done = (afterSync) => {
        window.removeEventListener('keydown', onKey, true);
        btn.classList.remove('capturing');
        if (captureState && captureState.btn === btn) captureState = null;
        render();
        // Resume registration with whatever state capture left behind
        // (new binding, or the untouched one on cancel/conflict).
        syncShortcuts(api, { force: true }).then(() => {
          if (afterSync) afterSync();
          render();
        });
      };
      captureState = { actionId: action.id, btn, done };
      window.addEventListener('keydown', onKey, true);
    }

    resetBtn.addEventListener('click', () => {
      writeState(api, {
        bindings: V.defaultShortcuts(),
        enabled: V.defaultShortcutEnabled()
      });
      render();
      syncShortcuts(api).then(() => {
        const conflicts = V.SHORTCUT_ACTIONS.filter((a) => {
          const r = shellStatus && shellStatus.actions
            ? shellStatus.actions[a.id] : null;
          return r && (r.state === 'conflict' || r.state === 'failed');
        });
        msg.textContent = conflicts.length
          ? `快捷键已恢复默认，但「${conflicts.map((a) => a.label).join('、')}」被其他软件占用，全局未注册，换个组合试试。`
          : '快捷键已恢复默认。';
        render();
      });
    });
    render();
    // Rows must show real registration state even if this mount is the
    // first thing that asks the shell.
    syncShortcuts(api);
  }

  // ------------------------------------------------------- backup/restore
  const PARSE_ERRORS = {
    empty: '文件是空的，选一个之前导出的备份文件试试。',
    'too-large': '文件太大了（超过 16MB），不像团子的存档备份。',
    'not-json': '这个文件不是 JSON，存档备份应该是导出的 .json 文件。',
    'bad-format': '这不是团子桌宠的存档备份文件。',
    'bad-version': '备份格式版本对不上，可能是更新版本导出的，先升级桌宠再恢复。',
    checksum: '校验没通过：文件可能下载不完整或被改过。为了不弄坏现有存档，已拒绝恢复。',
    'no-data': '备份里没有存档数据。'
  };

  function mountBackup(box, api) {
    const V = vault();
    const head = el('div', 'section-label');
    head.appendChild(el('span', null, '存档备份与恢复'));
    box.appendChild(head);
    box.appendChild(el('p', 'care-note',
      '一键导出全存档（伙伴、工具记录与偏好），文件带校验，恢复前会先预览。备份文件里不放任何凭证。'));
    const row = el('div', 'care-row');
    const exportBtn = el('button', 'px-btn primary', '导出全存档备份');
    exportBtn.type = 'button';
    const importBtn = el('button', 'px-btn', '从备份恢复…');
    importBtn.type = 'button';
    const fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.className = 'hidden';
    fileInput.setAttribute('aria-label', '选择存档备份文件');
    row.appendChild(exportBtn);
    row.appendChild(importBtn);
    row.appendChild(fileInput);
    box.appendChild(row);
    const msg = el('div', 'imp-status');
    msg.setAttribute('role', 'status');
    msg.setAttribute('aria-live', 'polite');
    box.appendChild(msg);
    const previewBox = el('div', 'backup-preview hidden');
    box.appendChild(previewBox);

    function exportBackup() {
      if (!api.storage || typeof api.storage.snapshot !== 'function') {
        msg.textContent = '当前版本还不支持导出备份，更新后再试。';
        return null;
      }
      const backup = V.buildBackup(api.storage.snapshot(), { appVersion: '1.2.0' });
      const text = V.serializeBackup(backup);
      downloadText(V.backupFileName(new Date()), text);
      const preview = V.previewBackup(backup);
      msg.textContent = '已导出 ' + preview.keyCount + ' 项存档（约 ' +
        Math.max(1, Math.round(text.length / 1024)) + ' KB），校验码 ' +
        backup.checksum + '。收好这个文件，换机或重装后从这里恢复。' +
        (text.length > V.MAX_BACKUP_BYTES
          ? '注意：存档超过 16MB（多半是自定义角色图太多），恢复时会被上限拒绝，先删几个大角色再导出。' : '');
      return backup;
    }
    exportBtn.addEventListener('click', exportBackup);
    importBtn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      if (file.size > V.MAX_BACKUP_BYTES) {
        msg.textContent = PARSE_ERRORS['too-large'];
        return;
      }
      file.text().then((text) => {
        const parsed = V.parseBackup(text);
        if (!parsed.ok) {
          previewBox.classList.add('hidden');
          previewBox.innerHTML = '';
          msg.textContent = PARSE_ERRORS[parsed.error] || '备份文件读不了。';
          return;
        }
        showPreview(parsed);
      }).catch(() => {
        msg.textContent = '文件读取失败，换个位置再试试。';
      });
    });

    function showPreview(parsed) {
      const preview = V.previewBackup(parsed.backup);
      const plan = V.planRestore(parsed.backup,
        api.storage && typeof api.storage.snapshot === 'function'
          ? api.storage.snapshot() : {});
      previewBox.innerHTML = '';
      previewBox.classList.remove('hidden');
      previewBox.appendChild(el('div', 'backup-preview-title',
        '备份预览（校验通过）'));
      const lines = [];
      lines.push('导出时间：' + ((preview.createdAt || '未知').replace('T', ' ').slice(0, 16)) +
        ' · 版本 v' + (preview.appVersion || '未知') + ' · 共 ' + preview.keyCount + ' 项');
      const who = [];
      if (preview.petDisplayName) who.push('伙伴名「' + preview.petDisplayName + '」');
      if (preview.openDays != null) who.push('陪伴 ' + preview.openDays + ' 天');
      if (preview.stars != null) who.push('星星 ' + preview.stars);
      if (preview.todos) who.push('待办 ' + preview.todos + ' 条');
      if (who.length) lines.push(who.join(' · '));
      lines.push(preview.groups.map((g) => g.label + ' ' + g.present + '/' + g.total).join(' · '));
      if (preview.otherKeys.length) {
        lines.push('含 ' + preview.otherKeys.length + ' 项其他记录（原样恢复）。');
      }
      if (parsed.droppedKeys.length) {
        lines.push('已忽略 ' + parsed.droppedKeys.length + ' 项不该进备份的记录（如授权凭证）。');
      }
      lines.push('恢复将写入 ' + plan.setCount + ' 项' +
        (plan.removeCount ? '，并清掉当前多出的 ' + plan.removeCount + ' 项旧记录' : '') +
        '，然后自动重启桌宠。当前存档会被覆盖——建议先导出一份当前备份留底。');
      lines.forEach((line) => previewBox.appendChild(el('p', 'care-note', line)));

      const actions = el('div', 'care-row');
      const safetyBtn = el('button', 'px-btn', '先导出当前存档留底');
      safetyBtn.type = 'button';
      safetyBtn.addEventListener('click', exportBackup);
      const confirmBtn = el('button', 'px-btn primary', '确认恢复并重启');
      confirmBtn.type = 'button';
      let armed = false;
      let armTimer = null;
      confirmBtn.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          confirmBtn.textContent = '再点一次，真的恢复';
          armTimer = setTimeout(() => {
            armed = false;
            confirmBtn.textContent = '确认恢复并重启';
          }, 5000);
          return;
        }
        clearTimeout(armTimer);
        // Recompute against the live store: the preview may be minutes
        // old and the pet kept living in between.
        const freshPlan = V.planRestore(parsed.backup,
          api.storage && typeof api.storage.snapshot === 'function'
            ? api.storage.snapshot() : {});
        confirmBtn.disabled = true;
        confirmBtn.textContent = '恢复中…';
        const apply = api.storage && typeof api.storage.applyRestore === 'function'
          ? api.storage.applyRestore(freshPlan)
          : Promise.resolve(false);
        apply.then((ok) => {
          if (!ok) {
            confirmBtn.disabled = false;
            confirmBtn.textContent = '确认恢复并重启';
            armed = false;
            msg.textContent = '恢复写入失败（磁盘不可写或超出存档上限），当前存档未改动。';
            return;
          }
          msg.textContent = '恢复完成，正在重启桌宠…';
          setTimeout(() => {
            if (window.desktopPet && typeof window.desktopPet.reloadApp === 'function') {
              window.desktopPet.reloadApp();
            } else {
              window.location.reload();
            }
          }, 600);
        });
      });
      const cancelBtn = el('button', 'icon-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        previewBox.classList.add('hidden');
        previewBox.innerHTML = '';
        msg.textContent = '已取消恢复，当前存档没动。';
      });
      actions.appendChild(safetyBtn);
      actions.appendChild(confirmBtn);
      actions.appendChild(cancelBtn);
      previewBox.appendChild(actions);
      msg.textContent = '备份校验通过，确认预览无误后再恢复。';
    }
  }

  // R65: what's-new + feedback lived in the deleted help center;
  // the minimal entry now sits with save care (advanced list).
  function mountWhatsNew(box, api) {
    const releaseInfo = window.PetApp && window.PetApp.releaseInfo;
    box.appendChild(el('div', 'care-title', '新版看点与反馈'));
    if (releaseInfo && Array.isArray(releaseInfo.CHANGELOG) && releaseInfo.CHANGELOG[0]) {
      const latest = releaseInfo.CHANGELOG[0];
      const locale = window.PetApp.i18n && window.PetApp.i18n.getCurrentLocale
        ? window.PetApp.i18n.getCurrentLocale() : 'zh';
      box.appendChild(el('p', 'care-note',
        'v' + latest.version + ' · ' + (locale === 'zh' ? latest.titleZh : latest.titleEn)));
      const list = el('ul', 'care-note');
      latest.items.slice(-4).forEach((item) => {
        list.appendChild(el('li', '', locale === 'zh' ? item.zh : item.en));
      });
      box.appendChild(list);
    }
    const area = el('textarea', 'px-input');
    area.rows = 3;
    area.setAttribute('aria-label', '反馈内容');
    area.placeholder = '想说什么写这里，复制后自己发——不会自动发送，也不会自动上传。';
    box.appendChild(area);
    const row = el('div', 'care-row');
    const copyBtn = el('button', 'px-btn', '复制反馈文本');
    copyBtn.type = 'button';
    const msg = el('div', 'imp-status');
    msg.setAttribute('role', 'status');
    copyBtn.addEventListener('click', () => {
      if (!releaseInfo || typeof releaseInfo.buildFeedbackReport !== 'function') return;
      let text = releaseInfo.buildFeedbackReport({ message: area.value });
      const health = window.PetApp && window.PetApp.healthLog;
      if (health && typeof health.formatReport === 'function') {
        // 本地诊断摘要（已脱敏）：启动/帧耗时与最近异常。
        text += '\n\n' + health.formatReport({
          snapshot: health.log && health.log.snapshot ? health.log.snapshot() : undefined,
          startup: health.startup && health.startup.summary ? health.startup.summary() : undefined,
          frames: health.frames && health.frames.summary ? health.frames.summary() : undefined
        });
      }
      const done = () => { msg.textContent = '已复制。' + releaseInfo.FEEDBACK_CONTACT.zh; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => { msg.textContent = text; });
      } else {
        msg.textContent = text;
      }
    });
    row.appendChild(copyBtn);
    box.appendChild(row);
    box.appendChild(msg);
  }

  function mountCare(container, api) {
    const V = vault();
    if (!V || !container) return;
    installDispatch(api);
    container.innerHTML = '';
    const backupBox = el('div', 'care-box');
    backupBox.id = 'save-vault-box';
    mountBackup(backupBox, api);
    container.appendChild(backupBox);
    const shortcutBox = el('div', 'care-box');
    shortcutBox.id = 'shortcut-box';
    mountShortcuts(shortcutBox, api);
    container.appendChild(shortcutBox);
    const newsBox = el('div', 'care-box');
    newsBox.id = 'whats-new-box';
    mountWhatsNew(newsBox, api);
    container.appendChild(newsBox);
  }

  window.PetApp.settingsCare = {
    mountSearch,
    mountCare,
    // Boot install (app.js): register global shortcuts before the
    // wardrobe tab is ever opened. Idempotent.
    install: installDispatch,
    // Exposed for tests / future hosts; dispatch stays single-install.
    _runAction: runAction,
    _readBindings: readBindings,
    _readState: readState,
    _statusFor: statusFor,
    _syncShortcuts: syncShortcuts
  };
})();
