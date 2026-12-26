window.PetApp = window.PetApp || {};

(function () {
  const plugins = [];
  const byId = new Set();
  let mountedCleanups = [];
  let activePlugin = null;

  function safeCall(fn, label) {
    if (typeof fn !== 'function') return;
    try {
      fn();
    } catch (err) {
      console.error(`[Tools] Error in ${label}:`, err);
    }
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

    unmountAll() {
      if (activePlugin && typeof activePlugin.onHide === 'function') {
        safeCall(() => activePlugin.onHide(), `${activePlugin.id}.onHide`);
      }
      activePlugin = null;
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

      plugins.forEach((plugin, idx) => {
        const btn = document.createElement('button');
        btn.className = 'tab-btn' + (idx === 0 ? ' active' : '');
        btn.dataset.tab = plugin.id;
        btn.textContent = plugin.tabLabel || plugin.id;

        const body = document.createElement('div');
        body.className = 'tab-body' + (idx === 0 ? ' active' : '');
        body.id = `tab-${plugin.id}`;

        btn.addEventListener('click', () => {
          if (activePlugin && activePlugin !== plugin && typeof activePlugin.onHide === 'function') {
            safeCall(() => activePlugin.onHide(), `${activePlugin.id}.onHide`);
          }
          tabsEl.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
          bodiesEl.querySelectorAll('.tab-body').forEach((t) => t.classList.remove('active'));
          btn.classList.add('active');
          body.classList.add('active');
          activePlugin = plugin;
          if (typeof plugin.onShow === 'function') {
            safeCall(() => plugin.onShow(), `${plugin.id}.onShow`);
          }
        });

        tabsEl.appendChild(btn);
        bodiesEl.appendChild(body);

        if (idx === 0) activePlugin = plugin;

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

      if (activePlugin && typeof activePlugin.onShow === 'function') {
        safeCall(() => activePlugin.onShow(), `${activePlugin.id}.onShow`);
      }
    }
  };
})();
