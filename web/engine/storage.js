window.PetApp = window.PetApp || {};

(function () {
  const LS_KEY = 'dango_pet_unified_store_v1';
  const isElectron = Boolean(window.desktopPet && window.desktopPet.isElectron);

  let cache = {};
  let saveTimer = null;

  function flushToDisk() {
    if (isElectron) {
      window.desktopPet.saveStorage(cache).catch(() => {});
    } else {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(cache));
      } catch (_) {}
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushToDisk, 120);
  }

  window.PetApp.storage = {
    async init() {
      if (isElectron) {
        try {
          const loaded = await window.desktopPet.loadStorage();
          cache = (loaded && typeof loaded === 'object') ? loaded : {};
        } catch (_) {
          cache = {};
        }
      } else {
        try {
          const raw = localStorage.getItem(LS_KEY);
          cache = raw ? JSON.parse(raw) : {};
        } catch (_) {
          cache = {};
        }
      }
      return cache;
    },

    get(key, defaultValue) {
      return Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : defaultValue;
    },

    set(key, value) {
      cache[key] = value;
      scheduleSave();
    },

    flush() {
      clearTimeout(saveTimer);
      flushToDisk();
    }
  };
})();
