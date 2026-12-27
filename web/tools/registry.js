window.PetApp = window.PetApp || {};

(function () {
  const plugins = [];
  const byId = new Set();
  let mountedCleanups = [];
  let activePlugin = null;
  // R15 IA state, rebuilt on every mountAll.
  let tabEntries = []; // { plugin, btn, body }
  let activateEntry = null;
  let searchInputEl = null;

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
      let pins = FR && storage ? FR.sanitizePins(storage.get('toolbox.pins.v1', [])) : [];
      // R43 toolbox simplification (Lance: 十页签三行太复杂): only the
      // five core tabs show by default; duo/mischief/importer/
      // status-hook/post-office live behind a 更多 toggle. Pinned tabs
      // and search matches always show; activating a folded tab
      // (deep link / frequent chip / search) auto-expands.
      const CORE_TAB_IDS = ['pomodoro', 'water', 'todo', 'wardrobe', 'town'];
      let moreOpen = Boolean(storage && storage.get('toolbox.moreOpen.v1', false));
      let usage = FR && storage ? FR.sanitizeUsage(storage.get('toolbox.usage.v1', {})) : {};

      // ---- R15 search row (above the tab bar) ----
      let searchRow = document.getElementById('tab-search-row');
      if (!searchRow) {
        searchRow = document.createElement('div');
        searchRow.id = 'tab-search-row';
        tabsEl.parentNode.insertBefore(searchRow, tabsEl);
      }
      searchRow.innerHTML = '';
      searchRow.className = 'tab-search-row';
      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.className = 'tab-search-input';
      searchInput.placeholder = '搜页签：星星 / 喝水 / 分享…';
      searchInput.setAttribute('aria-label', '搜索工具箱页签');
      searchInputEl = searchInput;
      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'tab-pin-btn';
      setIconLabel(pinBtn, 'pin', '置顶当前', 13);
      pinBtn.title = '把当前页签置顶到最前面（最多 3 个，右键页签也可置顶/取消）';
      const frequentRow = document.createElement('div');
      frequentRow.className = 'tab-frequent-row';
      frequentRow.setAttribute('aria-label', '常用页签');
      searchRow.appendChild(searchInput);
      searchRow.appendChild(pinBtn);
      searchRow.appendChild(frequentRow);

      const noResult = document.createElement('div');
      noResult.className = 'tab-search-empty hidden';
      noResult.setAttribute('role', 'status');
      tabsEl.parentNode.insertBefore(noResult, bodiesEl);

      const entriesById = new Map();
      tabEntries = [];

      const syncPinBtn = () => {
        const id = activePlugin ? activePlugin.id : null;
        const pinned = id ? pins.includes(id) : false;
        setIconLabel(pinBtn, 'pin', pinned ? '已置顶' : '置顶当前', 13);
        pinBtn.setAttribute('aria-pressed', String(pinned));
      };

      const renderFrequent = () => {
        frequentRow.innerHTML = '';
        if (!FR) return;
        const frequent = FR.frequentTabs(usage, pins, Date.now(), 3);
        if (!frequent.length) {
          frequentRow.classList.add('hidden');
          return;
        }
        frequentRow.classList.remove('hidden');
        const cap = document.createElement('span');
        cap.className = 'tab-frequent-cap';
        cap.textContent = '常用';
        frequentRow.appendChild(cap);
        frequent.forEach((id) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'tab-frequent-chip';
          setIconLabel(chip, window.PetApp.iconSet && window.PetApp.iconSet.TAB_ICONS[id], FR.TAB_META[id].label, 12);
          chip.title = FR.TAB_META[id].blurb;
          chip.addEventListener('click', () => {
            const entry = entriesById.get(id);
            if (entry) activateEntry(entry, false);
          });
          frequentRow.appendChild(chip);
        });
      };

      // Bar layout (R43): pinned first, then core tabs, then a 更多
      // toggle; folded tabs appear in a second row only when expanded.
      // Search results render flat (every match visible regardless of
      // fold state). No group captions — they were three extra labels
      // a first-time user had to decode before finding 专注.
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'tab-more-btn';
      moreBtn.id = 'tab-more-btn';
      const syncMoreBtn = () => {
        setIconLabel(moreBtn, 'plus', moreOpen ? '收起' : '更多', 12);
        moreBtn.setAttribute('aria-expanded', String(moreOpen));
        moreBtn.title = moreOpen
          ? '收起搭档 / 通缉 / 导入 / 电报站 / 邮局'
          : '展开搭档 / 通缉 / 导入 / 电报站 / 邮局';
      };
      moreBtn.addEventListener('click', () => {
        moreOpen = !moreOpen;
        if (storage) storage.set('toolbox.moreOpen.v1', moreOpen);
        syncMoreBtn();
        applySearch();
      });

      const layoutBar = (visibleIds) => {
        tabsEl.innerHTML = '';
        const visible = visibleIds ? new Set(visibleIds) : null;
        const appendEntry = (entry) => {
          entry.btn.classList.toggle('hidden', Boolean(visible && !visible.has(entry.plugin.id)));
          tabsEl.appendChild(entry.btn);
        };
        if (!FR) {
          tabEntries.forEach(appendEntry);
          return;
        }
        if (visible) {
          // Search: flat matches, fold state ignored.
          tabEntries
            .filter((e) => visible.has(e.plugin.id))
            .sort((a, b) => visibleIds.indexOf(a.plugin.id) - visibleIds.indexOf(b.plugin.id))
            .forEach(appendEntry);
          return;
        }
        const shown = new Set();
        const appendOnce = (entry) => {
          if (!entry || shown.has(entry.plugin.id)) return;
          shown.add(entry.plugin.id);
          entry.btn.classList.remove('hidden');
          tabsEl.appendChild(entry.btn);
        };
        pins.map((id) => entriesById.get(id)).forEach(appendOnce);
        CORE_TAB_IDS.map((id) => entriesById.get(id)).forEach(appendOnce);
        syncMoreBtn();
        tabsEl.appendChild(moreBtn);
        if (moreOpen) {
          const brk = document.createElement('span');
          brk.className = 'tab-row-break';
          brk.setAttribute('aria-hidden', 'true');
          tabsEl.appendChild(brk);
          FR.TAB_IDS
            .filter((id) => CORE_TAB_IDS.indexOf(id) < 0)
            .map((id) => entriesById.get(id))
            .forEach(appendOnce);
        }
        // Folded (not appended) tabs must not keep stale visible state
        // for keyboard navigation filtering.
        tabEntries.forEach((entry) => {
          if (!shown.has(entry.plugin.id)) entry.btn.classList.add('hidden');
        });
        // Plugins outside the IA catalog (future tools) still appear.
        tabEntries.forEach((entry) => {
          if (!FR.TAB_META[entry.plugin.id]) appendOnce(entry);
        });
      };

      const applySearch = () => {
        const q = searchInput.value.trim();
        if (!FR || !q) {
          noResult.classList.add('hidden');
          layoutBar(null);
          return;
        }
        const matches = FR.searchTabs(q);
        layoutBar(matches);
        if (matches.length === 0) {
          const empty = FR.EMPTY_STATES.tabSearch;
          noResult.textContent = `${empty.icon} ${empty.title} — ${empty.hint}`;
          noResult.classList.remove('hidden');
        } else {
          noResult.classList.add('hidden');
        }
      };

      const togglePinFor = (id) => {
        if (!FR) return;
        const res = FR.togglePin(pins, id);
        if (!res.ok) {
          if (res.reason === 'full' && api && typeof api.say === 'function') {
            api.say('置顶最多 3 个，先取消一个再置顶新的吧', 3200, true);
          }
          return;
        }
        pins = res.pins;
        if (storage) storage.set('toolbox.pins.v1', pins);
        tabEntries.forEach((entry) => {
          entry.btn.classList.toggle('pinned', pins.includes(entry.plugin.id));
        });
        applySearch();
        syncPinBtn();
        renderFrequent();
      };

      activateEntry = (entry, focusBtn) => {
        const plugin = entry.plugin;
        if (!moreOpen && CORE_TAB_IDS.indexOf(plugin.id) < 0 &&
            pins.indexOf(plugin.id) < 0 && FR && FR.TAB_META[plugin.id]) {
          moreOpen = true;
          if (storage) storage.set('toolbox.moreOpen.v1', true);
          applySearch();
        }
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
          renderFrequent();
        }
        syncPinBtn();
        if (typeof plugin.onShow === 'function') {
          safeCall(() => plugin.onShow(), `${plugin.id}.onShow`);
        }
      };

      plugins.forEach((plugin, idx) => {
        const btn = document.createElement('button');
        btn.className = 'tab-btn' + (idx === 0 ? ' active' : '') +
          (pins.includes(plugin.id) ? ' pinned' : '');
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
        btn.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          togglePinFor(plugin.id);
        });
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

      layoutBar(null);
      renderFrequent();
      syncPinBtn();

      searchInput.addEventListener('input', applySearch);
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const q = searchInput.value.trim();
          const matches = FR && q ? FR.searchTabs(q) : [];
          const entry = matches.length ? entriesById.get(matches[0]) : null;
          if (entry) {
            activateEntry(entry, false);
            searchInput.value = '';
            applySearch();
          }
        } else if (e.key === 'Escape') {
          // Clear the filter first; the panel-level Escape handler in
          // app.js must not also close the toolbox on the same press.
          if (searchInput.value) {
            e.preventDefault();
            e.stopPropagation();
            searchInput.value = '';
            applySearch();
          }
        }
      });
      pinBtn.addEventListener('click', () => {
        if (activePlugin) togglePinFor(activePlugin.id);
      });

      if (activePlugin && typeof activePlugin.onShow === 'function') {
        safeCall(() => activePlugin.onShow(), `${activePlugin.id}.onShow`);
      }
    }
  };
})();
