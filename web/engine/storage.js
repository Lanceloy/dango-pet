window.PetApp = window.PetApp || {};

(function () {
  const LS_KEY = 'dango_pet_unified_store_v1';
  const LS_CORRUPT_KEY = 'dango_pet_unified_store_v1_corrupt_backup';
  const isElectron = Boolean(window.desktopPet && window.desktopPet.isElectron);

  let cache = {};
  let saveTimer = null;
  let initialized = false;
  let initPromise = null;
  let pendingWrites = Object.create(null);
  let hasPendingWrites = false;
  let dirty = false;
  let lastError = null;
  const errorListeners = [];

  function emitError(message) {
    lastError = message;
    console.error('[Storage]', message);
    errorListeners.slice().forEach((fn) => {
      try { fn(message); } catch (_) {}
    });
  }

  function flushToDisk() {
    if (!initialized) return Promise.resolve(false);
    if (isElectron) {
      return Promise.resolve(window.desktopPet.saveStorage(cache))
        .then((ok) => {
          if (ok === false) {
            emitError('存档写入失败（可能超出 16MB 限制或磁盘不可写），请清理多余自定义角色');
            return false;
          }
          dirty = false;
          lastError = null;
          return true;
        })
        .catch(() => {
          emitError('存档写入失败，本次修改可能未保存');
          return false;
        });
    }
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(cache));
      dirty = false;
      lastError = null;
      return Promise.resolve(true);
    } catch (err) {
      const isQuota = err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
      emitError(isQuota
        ? '浏览器本地存储空间已满（约 5MB），本次更改未能保存，请删除部分自定义角色'
        : '本地存储写入失败，本次更改未能保存');
      return Promise.resolve(false);
    }
  }

  function flushSync() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!initialized || !dirty) return true;
    if (isElectron) {
      try {
        if (typeof window.desktopPet.saveStorageSync === 'function') {
          const ok = window.desktopPet.saveStorageSync(cache);
          if (ok) dirty = false;
          return Boolean(ok);
        }
        window.desktopPet.saveStorage(cache).catch(() => {});
        return true;
      } catch (_) {
        return false;
      }
    }
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(cache));
      dirty = false;
      return true;
    } catch (_) {
      return false;
    }
  }

  function scheduleSave() {
    if (!initialized) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushToDisk();
    }, 120);
  }

  function backupBrowserCorrupt(raw) {
    if (typeof raw !== 'string' || !raw) return;
    try {
      localStorage.setItem(LS_CORRUPT_KEY, raw);
    } catch (_) {}
  }

  // Flush pending debounced writes when window closes/reloads/quits
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('beforeunload', flushSync);
    window.addEventListener('pagehide', flushSync);
  }

  window.PetApp.storage = {
    async init() {
      if (initialized) return cache;
      if (initPromise) return initPromise;

      initPromise = (async () => {
        let loadedData = {};
        if (isElectron) {
          try {
            const loaded = await window.desktopPet.loadStorage();
            if (loaded && typeof loaded === 'object' && !Array.isArray(loaded)) {
              loadedData = loaded;
            }
          } catch (_) {
            emitError('读取桌面存档失败，已使用空配置启动');
            loadedData = {};
          }
        } else {
          try {
            const raw = localStorage.getItem(LS_KEY);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                loadedData = parsed;
              } else {
                backupBrowserCorrupt(raw);
                emitError('检测到损坏的浏览器存档，已备份原数据并重置');
              }
            }
          } catch (_) {
            try { backupBrowserCorrupt(localStorage.getItem(LS_KEY)); } catch (_) {}
            emitError('检测到损坏的浏览器存档，已备份原数据并重置');
            loadedData = {};
          }
        }

        cache = Object.assign({}, loadedData, pendingWrites);
        pendingWrites = Object.create(null);
        initialized = true;
        if (hasPendingWrites) {
          hasPendingWrites = false;
          dirty = true;
          scheduleSave();
        }
        return cache;
      })();

      return initPromise;
    },

    isInitialized() {
      return initialized;
    },

    get(key, defaultValue) {
      return Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : defaultValue;
    },

    set(key, value) {
      if (typeof key !== 'string' || !key || key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return;
      }
      cache[key] = value;
      dirty = true;
      if (!initialized) {
        pendingWrites[key] = value;
        hasPendingWrites = true;
        return;
      }
      scheduleSave();
    },

    flush() {
      clearTimeout(saveTimer);
      saveTimer = null;
      return flushToDisk();
    },

    flushSync,

    getLastError() {
      return lastError;
    },

    onError(fn) {
      if (typeof fn !== 'function') return () => {};
      errorListeners.push(fn);
      return () => {
        const idx = errorListeners.indexOf(fn);
        if (idx >= 0) errorListeners.splice(idx, 1);
      };
    }
  };
})();
