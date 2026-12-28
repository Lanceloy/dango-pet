/**
 * hot-update.js — R32 split from pet-engine.js: cloud hot-update silent
 * auto-poller + banner (UMD).
 *
 * Verbatim move of the update state/banner, version fetch (256KB cap),
 * shell-too-old guard, safe-auto-reload checks and the 30-minute poller.
 * The only textual change is host free variables becoming host.<name>:
 * pet-engine passes live getters (pet/foods/director are declared later
 * in the closure; getters evaluate lazily exactly as closure reads did),
 * and aliases keep pet-engine call sites unchanged. Node tests drive
 * the factory with a fake DOM/window/fetch/sessionStorage.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.hotUpdate = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function createHotUpdate(host) {
    // === Cloud Hot-Update Silent Auto-Poller & Banner ===
    const IS_REMOTE_HTTP = host.window.location && /^https?:$/i.test(host.window.location.protocol);
    // R85: in the desktop shell the remote bundle is served from
    // hash-verified in-memory bytes (dango-bundle://), not the HTTPS
    // origin, so location.protocol is no longer https and a relative
    // version.json fetch would hit the bundle store. The shell
    // probes the manifest instead (getRemoteVersionInfo IPC). Older
    // shells lack the bridge and keep the https relative-fetch path;
    // the plain web build is unchanged.
    let shellSupportPromise = null;
    let shellManifestProbe = false;
    function resolveShellSupport() {
      if (IS_REMOTE_HTTP) return Promise.resolve(true);
      if (!host.isElectron || !host.window.desktopPet
          || typeof host.window.desktopPet.getShellInfo !== 'function'
          || typeof host.window.desktopPet.getRemoteVersionInfo !== 'function') {
        return Promise.resolve(false);
      }
      if (!shellSupportPromise) {
        shellSupportPromise = host.window.desktopPet.getShellInfo()
          .then((info) => {
            if (info && info.hasRemote) {
              shellManifestProbe = true;
              if (!updateState.supported) {
                updateState.supported = true;
                emitUpdateChange();
              }
              return true;
            }
            return false;
          })
          .catch(() => false);
      }
      return shellSupportPromise;
    }
    const UPDATE_POLL_INTERVAL_MS = 30 * 60 * 1000; // 每 30 分钟后台静默检测一次
    const UPDATE_IDLE_CHECK_MS = 8000;
    const UPDATE_FETCH_TIMEOUT_MS = 8000;
    const metaVersionEl = host.document.querySelector('meta[name="app-version"]');
    const initialLoadedVersion = (metaVersionEl && typeof metaVersionEl.content === 'string' && metaVersionEl.content.trim())
      ? metaVersionEl.content.trim()
      : null;
    const updateListeners = [];
    const updateState = {
      supported: IS_REMOTE_HTTP,
      loadedVersion: initialLoadedVersion,
      remoteVersion: null,
      note: '',
      available: false,
      checking: false,
      dismissed: false,
      lastCheckedAt: 0,
      minShellVersion: null,
      shellTooOld: false
    };

    // P1-10: semver-ish compare for shell versions ("1.1.0" vs "1.0.1").
    let updateBanner = host.document.getElementById('update-banner');
    if (!updateBanner) {
      updateBanner = host.document.createElement('div');
      updateBanner.id = 'update-banner';
      updateBanner.className = 'hidden';
      updateBanner.innerHTML = `
        <span class="upd-text" id="upd-text">发现云端新版本！</span>
        <button class="px-btn primary upd-btn-now" id="btn-upd-now">↻ 立即更新</button>
        <button class="icon-btn upd-btn-later" id="btn-upd-later" title="稍后更新">稍后</button>
      `;
      host.document.body.appendChild(updateBanner);
    }
    const updTextEl = updateBanner.querySelector('#upd-text');
    const btnUpdNow = updateBanner.querySelector('#btn-upd-now');
    const btnUpdLater = updateBanner.querySelector('#btn-upd-later');

    function emitUpdateChange() {
      const snap = Object.assign({}, updateState);
      host.emitListeners(updateListeners, snap);
    }

    function refreshUpdateBanner() {
      const showBanner = updateState.available && !updateState.dismissed;
      updateBanner.classList.toggle('hidden', !showBanner);
      if (showBanner && updTextEl) {
        const shortNote = updateState.note ? `：${updateState.note.slice(0, 22)}` : '';
        updTextEl.textContent = `发现新版本${shortNote}`;
      }
    }

    function applyUpdate(isAuto = false) {
      try {
        if (updateState.remoteVersion) {
          host.sessionStorage.setItem('dango_last_auto_reload_ver', String(updateState.remoteVersion));
        }
      } catch (_) {}
      // R48: flush() is async IPC; reloading 250ms later could beat
      // the write and drop the newest state. Prefer the sync flush.
      if (typeof host.storage.flushSync === 'function') {
        try { host.storage.flushSync(); } catch (_) {}
      } else if (typeof host.storage.flush === 'function') {
        try { host.storage.flush(); } catch (_) {}
      }
      updateBanner.classList.add('hidden');
      const delay = isAuto ? 1400 : 250;
      if (isAuto && !host.quietMode) {
        const noteTip = updateState.note ? `（${updateState.note}）` : '';
        host.say(`检测到云端新版本${noteTip}，正在无感升级…`, 1800, false);
      }
      setTimeout(() => {
        if (host.isElectron && host.window.desktopPet && typeof host.window.desktopPet.reloadApp === 'function') {
          host.window.desktopPet.reloadApp();
        } else {
          host.window.location.reload();
        }
      }, delay);
    }

    function isSafeForAutoReload() {
      if (!updateState.available || !host.autoHotUpdate || updateState.dismissed) return false;
      if (host.focusMode || host.pet.isDragging) return false;
      // R55 I1: never auto-reload over quiet/nap/typing.
      if (host.quietMode) return false;
      if (host.petState === 'nap') return false;
      if (host.typingRecently) return false;
      if (host.foods.length > 0) return false;
      if (host.panel && !host.panel.classList.contains('hidden')) return false;
      if (host.ctxMenu && !host.ctxMenu.classList.contains('hidden')) return false;
      // Guard against infinite reload loop if CDN briefly returns cached bundle
      try {
        if (host.sessionStorage.getItem('dango_last_auto_reload_ver') === String(updateState.remoteVersion)) {
          return false;
        }
      } catch (_) {}
      return true;
    }

    async function fetchRemoteVersion() {
      if (!IS_REMOTE_HTTP) {
        // R85 shell probe (see resolveShellSupport). Returns the same
        // shape as the relative fetch below; null when unsupported or
        // the shell could not reach/parse the manifest.
        if (!(await resolveShellSupport()) || !shellManifestProbe) return null;
        const info = await host.window.desktopPet.getRemoteVersionInfo();
        if (!info || !info.version) return null;
        return {
          version: String(info.version).trim(),
          note: String(info.note || '').trim(),
          updatedAt: '',
          minShellVersion: (typeof info.minShellVersion === 'string' && info.minShellVersion.trim())
            ? info.minShellVersion.trim()
            : null
        };
      }
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), UPDATE_FETCH_TIMEOUT_MS) : null;
      try {
        const res = await host.fetch(`version.json?t=${Date.now()}`, {
          cache: 'no-store',
          signal: controller ? controller.signal : undefined
        });
        if (!res.ok) return null;
        // R12 audit P2: cap the manifest body before parsing (real
        // version.json is ~6KB; anything huge is a broken/hostile origin).
        const rawText = await res.text();
        if (rawText.length > 256 * 1024) return null;
        const data = JSON.parse(rawText);
        if (!data || !data.version) return null;
        return {
          version: String(data.version).trim(),
          note: String(data.note || '').trim(),
          updatedAt: String(data.updatedAt || ''),
          minShellVersion: (typeof data.minShellVersion === 'string' && data.minShellVersion.trim())
            ? data.minShellVersion.trim()
            : null
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    async function checkForUpdate(manual = false) {
      if (!IS_REMOTE_HTTP && !(await resolveShellSupport())) {
        if (manual && host.isElectron && host.window.desktopPet && typeof host.window.desktopPet.reloadApp === 'function') {
          host.window.desktopPet.reloadApp();
        }
        return { ok: false, status: 'offline-local', message: '本地预览模式无需云端检测' };
      }
      if (updateState.checking) return { ok: false, status: 'busy', message: '正在检测中...' };

      updateState.checking = true;
      emitUpdateChange();
      if (manual && host.director) {
        host.director.emit('host.pet.loading.start');
        host.wakeLoopNow();
      }
      try {
        const info = await fetchRemoteVersion();
        updateState.lastCheckedAt = Date.now();
        if (!info) {
          return { ok: false, status: 'unavailable', message: '暂未获取到云端版本信息' };
        }
        if (!updateState.loadedVersion) {
          updateState.loadedVersion = info.version;
          return { ok: true, status: 'latest', version: info.version, message: '当前已是最新版本' };
        }
        updateState.minShellVersion = info.minShellVersion || null;
        // P1-10: remote web bundle may require a newer desktop shell than the
        // running EXE. Never hot-reload into it; tell the user to download the
        // new EXE instead (shell itself also enforces this at load time).
        if (info.minShellVersion && host.isElectron && host.window.desktopPet &&
            typeof host.window.desktopPet.getShellInfo === 'function') {
          try {
            const shellInfo = await host.window.desktopPet.getShellInfo();
            const shellVer = shellInfo && shellInfo.shellVersion;
            if (shellVer && host.compareShellVersions(shellVer, info.minShellVersion) < 0) {
              updateState.shellTooOld = true;
              updateState.available = false;
              if (manual) {
                host.say(`云端新版本需要桌面壳 v${info.minShellVersion} 或更高（当前 v${shellVer}），请到发布页下载新版 EXE`, 5200, true);
              }
              return { ok: false, status: 'shell-too-old', version: info.version, minShellVersion: info.minShellVersion, message: '桌面壳版本过旧，需下载新版 EXE' };
            }
          } catch (_) {}
        }
        updateState.shellTooOld = false;
        if (host.isNewerVersion(info.version, updateState.loadedVersion)) {
          const isNewlyFound = updateState.remoteVersion !== info.version;
          updateState.remoteVersion = info.version;
          updateState.note = info.note;
          updateState.available = true;
          if (isNewlyFound || manual) updateState.dismissed = false;
          refreshUpdateBanner();

          if (manual) {
            host.say(`发现新版本（${info.note || info.version}），正在刷新升级…`, 2200, true);
            applyUpdate(false);
            return { ok: true, status: 'updating', version: info.version, message: '发现新版本，正在升级...' };
          }

          if (isSafeForAutoReload()) {
            applyUpdate(true);
          } else if (isNewlyFound && !host.quietMode) { // R55 I1 quiet defers silently
            const noteTip = info.note ? `（${info.note}）` : '';
            host.say(`发现云端新版本${noteTip}！点击顶部「立即更新」即可秒升级~`, 4500, true);
          }
          return { ok: true, status: 'available', version: info.version, note: info.note, message: '发现新版本！' };
        }

        if (manual) {
          host.say('当前已经是最新云端版本啦！', 2200, true);
        }
        return { ok: true, status: 'latest', version: info.version, message: '当前已是最新版本' };
      } catch (_) {
        if (manual) {
          host.say('暂时连不上更新服务器，请稍后再试~', 2400, true);
        }
        return { ok: false, status: 'error', message: '网络暂时不可用' };
      } finally {
        updateState.checking = false;
        if (manual && host.director) {
          host.director.emit('host.pet.loading.end');
          host.wakeLoopNow();
        }
        emitUpdateChange();
      }
    }

    let pollerStarted = false;
    let pollerInitTimer = null;
    let pollerMainInterval = null;
    let pollerIdleInterval = null;
    const onVisibilityUpdateCheck = () => {
      if (host.document.visibilityState === 'visible' && Date.now() - updateState.lastCheckedAt > 10 * 60 * 1000) {
        checkForUpdate(false);
      }
    };

    function startAutoUpdatePoller() {
      if (pollerStarted) return;
      if (!IS_REMOTE_HTTP) {
        // R85: desktop shell serving verified bytes off-origin —
        // start polling once the shell confirms a remote channel.
        pollerStarted = true;
        resolveShellSupport().then((ok) => {
          if (!pollerStarted) return; // stopped while resolving
          if (!ok) { pollerStarted = false; return; }
          beginPolling();
        });
        return;
      }
      pollerStarted = true;
      beginPolling();
    }

    function beginPolling() {
      pollerInitTimer = setTimeout(() => { checkForUpdate(false); }, 4000);
      pollerMainInterval = setInterval(() => { checkForUpdate(false); }, UPDATE_POLL_INTERVAL_MS);
      pollerIdleInterval = setInterval(() => {
        if (updateState.available && isSafeForAutoReload()) {
          applyUpdate(true);
        }
      }, UPDATE_IDLE_CHECK_MS);
      host.document.addEventListener('visibilitychange', onVisibilityUpdateCheck);
    }

    function stopAutoUpdatePoller() {
      if (!pollerStarted) return;
      pollerStarted = false;
      clearTimeout(pollerInitTimer);
      clearInterval(pollerMainInterval);
      clearInterval(pollerIdleInterval);
      pollerInitTimer = null;
      pollerMainInterval = null;
      pollerIdleInterval = null;
      host.document.removeEventListener('visibilitychange', onVisibilityUpdateCheck);
    }

    if (btnUpdNow) {
      btnUpdNow.addEventListener('click', (e) => {
        e.stopPropagation();
        applyUpdate(false);
      });
    }
    if (btnUpdLater) {
      btnUpdLater.addEventListener('click', (e) => {
        e.stopPropagation();
        updateState.dismissed = true;
        refreshUpdateBanner();
      });
    }

    return {
      updateState: updateState,
      updateListeners: updateListeners,
      emitUpdateChange: emitUpdateChange,
      refreshUpdateBanner: refreshUpdateBanner,
      applyUpdate: applyUpdate,
      isSafeForAutoReload: isSafeForAutoReload,
      fetchRemoteVersion: fetchRemoteVersion,
      checkForUpdate: checkForUpdate,
      startAutoUpdatePoller: startAutoUpdatePoller,
      stopAutoUpdatePoller: stopAutoUpdatePoller
    };
  }

  return { createHotUpdate: createHotUpdate };
});
