window.PetApp = window.PetApp || {};

(function () {
  const plugins = [];
  const byId = new Set();
  let mountedCleanups = [];
  let activePlugin = null;
  // R15 IA state, rebuilt on every mountAll.
  let tabEntries = []; // { plugin, btn, body }
  let activateEntry = null;

  function safeCall(fn, label) {
    if (typeof fn !== 'function') return;
    try {
      fn();
    } catch (err) {
      console.error(`[Tools] Error in ${label}:`, err);
    }
  }

  // R17: warm-brown SVG icon + text label (emoji retired from chrome).
  function setIconLabel(el, iconName, text, size) {
    el.textContent = '';
    const icons = window.PetApp && window.PetApp.iconSet;
    if (icons && iconName) el.appendChild(icons.iconSpan(document, iconName, size || 14));
    el.appendChild(document.createTextNode(text));
  }

  function firstRun() {
    return (window.PetApp && window.PetApp.firstRun) || null;
  }

  window.PetApp.tools = {
    // P1-12: bootstrap verifies the full expected tool set actually loaded.
    getRegisteredIds() {
      return plugins.map((p) => p.id);
    },

    register(plugin) {
      if (!plugin || typeof plugin.id !== 'string' || !plugin.id.trim()) return false;
      if (byId.has(plugin.id)) {
        console.warn('[Tools] Refused duplicate plugin id:', plugin.id);
        return false;
      }
      byId.add(plugin.id);
      plugins.push(plugin);
      plugins.sort((a, b) => (a.order || 99) - (b.order || 99));
      return true;
    },

    // R15: deep-link entry for the help center / ceremony / empty states.
    activateTab(id) {
      const entry = tabEntries.find((e) => e.plugin.id === id);
      if (!entry || !activateEntry) return false;
      activateEntry(entry, false);
      return true;
    },

    getActiveTabId() {
      return activePlugin ? activePlugin.id : null;
    },

    unmountAll() {
      if (activePlugin && typeof activePlugin.onHide === 'function') {
        safeCall(() => activePlugin.onHide(), `${activePlugin.id}.onHide`);
      }
      activePlugin = null;
      tabEntries = [];
      activateEntry = null;
      const cleanups = mountedCleanups.slice();
      mountedCleanups = [];
      for (const fn of cleanups) {
        safeCall(fn, 'cleanup');
      }
      for (const plugin of plugins) {
        if (typeof plugin.unmount === 'function') {
          safeCall(() => plugin.unmount(), `${plugin.id}.unmount`);
        }
      }
    },

    mountAll(api) {
      this.unmountAll();

      const tabsEl = document.getElementById('toolbox-tabs');
      const bodiesEl = document.getElementById('toolbox-bodies');
      if (!tabsEl || !bodiesEl) return;
      tabsEl.innerHTML = '';
      bodiesEl.innerHTML = '';
      // R12 audit P1 (a11y): tabs were plain buttons — no tablist/tab/
      // tabpanel semantics, no aria-selected, no arrow-key navigation.
      tabsEl.setAttribute('role', 'tablist');
      tabsEl.setAttribute('aria-label', '工具箱页签');

      const FR = firstRun();
      const storage = api && api.storage;
      // R57 UX 再砍: no tab search / pins / frequent chips / 更多
      // fold — meta-UI managing the UI. All tabs sit flat in order;
      // pin/usage data in storage is left untouched (not deleted),
      // deep links (activateTab) work exactly as before.
      let usage = FR && storage ? FR.sanitizeUsage(storage.get('toolbox.usage.v1', {})) : {};

      const entriesById = new Map();
      tabEntries = [];

      const layoutBar = () => {
        tabsEl.innerHTML = '';
        tabEntries.forEach((entry) => {
          entry.btn.classList.remove('hidden');
          tabsEl.appendChild(entry.btn);
        });
      };

      activateEntry = (entry, focusBtn) => {
        const plugin = entry.plugin;
        if (activePlugin && activePlugin !== plugin && typeof activePlugin.onHide === 'function') {
          safeCall(() => activePlugin.onHide(), `${activePlugin.id}.onHide`);
        }
        tabEntries.forEach((e) => {
          const isActive = e === entry;
          e.btn.classList.toggle('active', isActive);
          e.btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
          if (isActive) e.btn.tabIndex = 0; else e.btn.tabIndex = -1;
          e.body.classList.toggle('active', isActive);
        });
        activePlugin = plugin;
        if (focusBtn) entry.btn.focus();
        if (FR && storage) {
          usage = FR.recordTabUse(usage, plugin.id, Date.now());
          storage.set('toolbox.usage.v1', usage);
        }
        if (typeof plugin.onShow === 'function') {
          safeCall(() => plugin.onShow(), `${plugin.id}.onShow`);
        }
      };

      plugins.forEach((plugin, idx) => {
        const btn = document.createElement('button');
        btn.className = 'tab-btn' + (idx === 0 ? ' active' : '');
        btn.dataset.tab = plugin.id;
        setIconLabel(btn, window.PetApp.iconSet && window.PetApp.iconSet.TAB_ICONS[plugin.id], plugin.tabLabel || plugin.id, 14);
        if (FR && FR.TAB_META[plugin.id]) btn.title = FR.TAB_META[plugin.id].blurb;
        btn.id = `tabbtn-${plugin.id}`;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
        btn.setAttribute('aria-controls', `tab-${plugin.id}`);
        btn.tabIndex = idx === 0 ? 0 : -1;

        const body = document.createElement('div');
        body.className = 'tab-body' + (idx === 0 ? ' active' : '');
        body.id = `tab-${plugin.id}`;
        body.setAttribute('role', 'tabpanel');
        body.setAttribute('aria-labelledby', btn.id);

        const entry = { plugin, btn, body };
        entriesById.set(plugin.id, entry);
        tabEntries.push(entry);
        if (idx === 0) activePlugin = plugin;

        btn.addEventListener('click', () => activateEntry(entry, false));
        btn.addEventListener('keydown', (e) => {
          const visible = tabEntries.filter((en) => !en.btn.classList.contains('hidden'));
          const cur = visible.indexOf(entry);
          let next = null;
          if (e.key === 'ArrowRight') next = (cur + 1) % visible.length;
          else if (e.key === 'ArrowLeft') next = (cur - 1 + visible.length) % visible.length;
          else if (e.key === 'Home') next = 0;
          else if (e.key === 'End') next = visible.length - 1;
          if (next === null || !visible[next]) return;
          e.preventDefault();
          activateEntry(visible[next], true);
        });

        bodiesEl.appendChild(body);

        try {
          const cleanup = typeof plugin.mount === 'function' ? plugin.mount(body, api) : null;
          if (typeof cleanup === 'function') {
            mountedCleanups.push(cleanup);
          }
        } catch (err) {
          console.error(`[Tools] Failed to mount plugin "${plugin.id}":`, err);
          body.textContent = '';
          const errBox = document.createElement('div');
          errBox.className = 'imp-status';
          errBox.style.color = '#d9383a';
          errBox.textContent = `该工具加载失败（${plugin.id}），不影响其他功能使用。`;
          body.appendChild(errBox);
        }
      });

      layoutBar();

      if (activePlugin && typeof activePlugin.onShow === 'function') {
        safeCall(() => activePlugin.onShow(), `${activePlugin.id}.onShow`);
      }
    }
  };
})();
