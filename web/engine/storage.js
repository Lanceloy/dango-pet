window.PetApp = window.PetApp || {};

(function () {
  const LS_KEY = 'dango_pet_unified_store_v1';
  const LS_CORRUPT_KEY = 'dango_pet_unified_store_v1_corrupt_backup';
  const isElectron = Boolean(window.desktopPet && window.desktopPet.isElectron);

  // R81 legacy purge: exact keys of features deleted with their code.
  // Identical copy of save-vault's LEGACY_DEAD_KEYS (storage loads
  // first and must purge at init without a load-order race; the r81
  // test locks the two lists equal). Unknown keys are never touched.
  const LEGACY_DEAD_KEYS = Object.freeze([
    'accessories', 'accessoryAdjust',
    'town.state', 'town.wallet', 'town.inventory', 'town.mail',
    'town.archive', 'town.journal',
    'duo.state.v1', 'mischief.state', 'mischief.state.v1',
    'seasonEnv.v1', 'statusHook.config',
    'customCharacters', 'petPacks.v1', 'showHiddenChars',
    'pro', 'license',
    'toolbox.pins.v1', 'toolbox.moreOpen.v1'
  ]);
  const LEGACY_DEAD_SET = new Set(LEGACY_DEAD_KEYS);
  function isLegacyDeadKey(key) { return LEGACY_DEAD_SET.has(key); }

  let cache = {};
  let saveTimer = null;
  let initialized = false;
  let initPromise = null;
  let pendingWrites = Object.create(null);
  let hasPendingWrites = false;
  let dirty = false;
  // R48: write generation. An async flush that resolves after a newer
  // set() must not clear dirty — flushSync (beforeunload) would then
  // skip the newer write and lose it on quit.
  let writeGen = 0;
  let lastError = null;
  const errorListeners = [];
  const beforeFlushHooks = []; // R55 B1
  let runningBeforeFlush = false;

  function emitError(message) {
    lastError = message;
    console.error('[Storage]', message);
    errorListeners.slice().forEach((fn) => {
      try { fn(message); } catch (_) {}
    });
  }

  function flushToDisk() {
    if (!initialized) return Promise.resolve(false);
    const gen = writeGen;
    if (isElectron) {
      return Promise.resolve(window.desktopPet.saveStorage(cache))
        .then((ok) => {
          if (ok === false) {
            emitError('存档写入失败（可能超出 16MB 限制或磁盘不可写）。请先在设置里导出存档备份，再重置应用存档。');
            return false;
          }
          if (writeGen === gen) dirty = false;
          lastError = null;
          return true;
        })
        .catch(() => {
          emitError('存档写入失败，本次修改可能未保存');
          return false;
        });
    }
    const serialized = JSON.stringify(cache);
    try {
      localStorage.setItem(LS_KEY, serialized);
      if (writeGen === gen) dirty = false;
      lastError = null;
      return Promise.resolve(true);
    } catch (err) {
      const isQuota = err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
      // R81: some engines check quota against used+new before freeing
      // the old value, so even a shrinking purge write can throw.
      // When the new store is smaller than what is on disk, remove
      // then rewrite once; the in-memory cache stays authoritative
      // and the next flush retries either way.
      if (isQuota) {
        try {
          const existing = localStorage.getItem(LS_KEY);
          if (existing && serialized.length < existing.length) {
            localStorage.removeItem(LS_KEY);
            localStorage.setItem(LS_KEY, serialized);
            if (writeGen === gen) dirty = false;
            lastError = null;
            return Promise.resolve(true);
          }
        } catch (_) {}
      }
      emitError(isQuota
        ? '浏览器本地存储空间已满（约 5MB），本次更改未能保存。请先导出存档备份，再清理本站点的浏览器存储。'
        : '本地存储写入失败，本次更改未能保存');
      return Promise.resolve(false);
    }
  }

  function flushSync() {
    // R55 B1: module persist hooks run BEFORE the write, regardless
    // of beforeunload listener registration order (storage registers
    // first at load; modules used to persist after the flush).
    if (!runningBeforeFlush && beforeFlushHooks.length) {
      runningBeforeFlush = true;
      try { beforeFlushHooks.slice().forEach((fn) => { try { fn(); } catch (_) {} }); }
      finally { runningBeforeFlush = false; }
    }
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!initialized || !dirty) return true;
    if (isElectron) {
      try {
        if (typeof window.desktopPet.saveStorageSync === 'function') {
          const gen = writeGen;
          const ok = window.desktopPet.saveStorageSync(cache);
          if (ok && writeGen === gen) dirty = false;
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

        // R12 audit: loaded data is untrusted (tampered localStorage / hand-
        // edited pet-data.json). Object.assign would honour a "__proto__"
        // key via the setter and shadow cache lookups; strip the same
        // forbidden keys set() rejects, so a poisoned store self-heals
        // instead of failing every future save in the main process.
        for (const k of ['__proto__', 'constructor', 'prototype']) {
          if (Object.prototype.hasOwnProperty.call(loadedData, k)) delete loadedData[k];
        }
        // R81: purge deleted-feature keys once at load so their blobs
        // stop bloating every flush; unknown keys stay untouched.
        let purgedLegacy = false;
        for (const k of LEGACY_DEAD_KEYS) {
          if (Object.prototype.hasOwnProperty.call(loadedData, k)) {
            delete loadedData[k];
            purgedLegacy = true;
          }
          if (Object.prototype.hasOwnProperty.call(pendingWrites, k)) {
            delete pendingWrites[k];
          }
        }
        cache = Object.assign({}, loadedData, pendingWrites);
        pendingWrites = Object.create(null);
        initialized = true;
        if (hasPendingWrites || purgedLegacy) {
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
      // R81: deleted-feature keys never re-enter the store.
      if (isLegacyDeadKey(key)) return;
      cache[key] = value;
      dirty = true;
      writeGen += 1;
      if (!initialized) {
        pendingWrites[key] = value;
        hasPendingWrites = true;
        return;
      }
      scheduleSave();
    },

    // R81: delete one key (migration cleanup). No-op when absent.
    remove(key) {
      if (typeof key !== 'string' || !key) return;
      const inCache = Object.prototype.hasOwnProperty.call(cache, key);
      const inPending = Object.prototype.hasOwnProperty.call(pendingWrites, key);
      if (!inCache && !inPending) return;
      delete cache[key];
      delete pendingWrites[key];
      dirty = true;
      writeGen += 1;
      if (!initialized) {
        hasPendingWrites = true;
        return;
      }
      scheduleSave();
    },

    // R21 save vault: deep-cloned snapshot of the whole store for
    // backup export. JSON round-trip so callers can never mutate the
    // live cache through the returned object.
    snapshot() {
      try {
        return JSON.parse(JSON.stringify(cache));
      } catch (_) {
        return {};
      }
    },

    // R21 save vault: apply a verified restore plan atomically — all
    // sets and removes land in the cache first, then one flush writes
    // the whole store. Forbidden keys are refused here too, so a
    // crafted plan can never poison the cache. Resolves true only
    // when the disk write succeeded; the caller reloads afterwards so
    // every module re-reads its restored state from scratch.
    applyRestore(plan) {
      if (!initialized || !plan || typeof plan !== 'object') {
        return Promise.resolve(false);
      }
      const setMap = plan.set && typeof plan.set === 'object' && !Array.isArray(plan.set)
        ? plan.set : {};
      const removeKeys = (Array.isArray(plan.remove) ? plan.remove : [])
        .concat(Array.isArray(plan.purgeLegacy) ? plan.purgeLegacy : []);
      const forbidden = (k) => typeof k !== 'string' || !k ||
        k === '__proto__' || k === 'constructor' || k === 'prototype';
      for (const key of Object.keys(setMap)) {
        // R81: a crafted plan cannot resurrect deleted-feature keys.
        if (forbidden(key) || isLegacyDeadKey(key)) continue;
        cache[key] = setMap[key];
      }
      for (const key of removeKeys) {
        if (forbidden(key)) continue;
        delete cache[key];
      }
      dirty = true;
      writeGen += 1;
      clearTimeout(saveTimer);
      saveTimer = null;
      return flushToDisk();
    },

    flush() {
      clearTimeout(saveTimer);
      saveTimer = null;
      return flushToDisk();
    },

    flushSync,

    // R55 B1: register a persist callback flushed before every
    // flushSync write (quit/reload/hot-update), in registration order.
    onBeforeFlush(fn) {
      if (typeof fn !== 'function') return () => {};
      beforeFlushHooks.push(fn);
      return () => {
        const idx = beforeFlushHooks.indexOf(fn);
        if (idx >= 0) beforeFlushHooks.splice(idx, 1);
      };
    },

    LEGACY_DEAD_KEYS,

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
