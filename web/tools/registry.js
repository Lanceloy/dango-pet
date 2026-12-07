window.PetApp = window.PetApp || {};

(function () {
  const plugins = [];

  window.PetApp.tools = {
    register(plugin) {
      if (!plugin || !plugin.id) return;
      plugins.push(plugin);
      plugins.sort((a, b) => (a.order || 99) - (b.order || 99));
    },

    mountAll(api) {
      const tabsEl = document.getElementById('toolbox-tabs');
      const bodiesEl = document.getElementById('toolbox-bodies');
      tabsEl.innerHTML = '';
      bodiesEl.innerHTML = '';

      plugins.forEach((plugin, idx) => {
        const btn = document.createElement('button');
        btn.className = 'tab-btn' + (idx === 0 ? ' active' : '');
        btn.dataset.tab = plugin.id;
        btn.textContent = plugin.tabLabel;

        const body = document.createElement('div');
        body.className = 'tab-body' + (idx === 0 ? ' active' : '');
        body.id = `tab-${plugin.id}`;

        btn.addEventListener('click', () => {
          tabsEl.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
          bodiesEl.querySelectorAll('.tab-body').forEach((t) => t.classList.remove('active'));
          btn.classList.add('active');
          body.classList.add('active');
          if (typeof plugin.onShow === 'function') plugin.onShow();
        });

        tabsEl.appendChild(btn);
        bodiesEl.appendChild(body);
        plugin.mount(body, api);
      });
    }
  };
})();
