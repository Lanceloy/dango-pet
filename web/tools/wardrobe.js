window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'wardrobe',
  tabLabel: '🎨 换装',
  order: 4,

  mount(container, api) {
    container.innerHTML = `
      <div class="section-label"><span>切换桌宠角色</span><span id="char-count"></span></div>
      <div class="char-list" id="char-list"></div>

      <div id="acc-section">
        <div class="section-label"><span>当前角色配件</span></div>
        <div class="acc-grid" id="acc-grid"></div>
      </div>

      <div class="section-label"><span>宠物缩放大小</span><span id="scale-label">100%</span></div>
      <div class="preset-row" id="scale-row">
        <button class="preset-btn" data-scale="0.75">75%</button>
        <button class="preset-btn" data-scale="1">100%</button>
        <button class="preset-btn" data-scale="1.25">125%</button>
        <button class="preset-btn" data-scale="1.5">150%</button>
      </div>

      <div class="shell-footer">
        <span id="shell-status">浏览器预览模式</span>
        <button class="icon-btn" id="btn-hot-reload" style="display:none;">↻ 检查更新</button>
      </div>
    `;

    const charListEl = container.querySelector('#char-list');
    const charCountEl = container.querySelector('#char-count');
    const accSectionEl = container.querySelector('#acc-section');
    const accGridEl = container.querySelector('#acc-grid');
    const scaleLabelEl = container.querySelector('#scale-label');
    const scaleBtns = container.querySelectorAll('#scale-row .preset-btn');
    const shellStatusEl = container.querySelector('#shell-status');
    const hotReloadBtn = container.querySelector('#btn-hot-reload');

    const renderWardrobe = () => {
      const chars = window.PetApp.characters.getAll();
      const activeChar = api.getCharacter();
      charCountEl.textContent = `${chars.length} 位伙伴`;

      charListEl.innerHTML = '';
      chars.forEach((ch) => {
        const card = document.createElement('div');
        card.className = 'char-card' + (ch.id === activeChar.id ? ' selected' : '');
        card.innerHTML = `<span>${ch.name}</span><span class="char-badge">${ch.badge || ch.type}</span>`;
        card.addEventListener('click', () => {
          api.setCharacter(ch.id);
          renderWardrobe();
        });
        charListEl.appendChild(card);
      });

      const accList = activeChar.accessories || [];
      if (accList.length === 0) {
        accSectionEl.style.display = 'none';
      } else {
        accSectionEl.style.display = 'block';
        const accState = api.getAccessories();
        accGridEl.innerHTML = '';
        accList.forEach((item) => {
          const isOn = Boolean(accState[item.id]);
          const btn = document.createElement('button');
          btn.className = 'acc-toggle' + (isOn ? ' on' : '');
          btn.textContent = item.label;
          btn.addEventListener('click', () => {
            api.toggleAccessory(item.id);
            renderWardrobe();
          });
          accGridEl.appendChild(btn);
        });
      }

      const curScale = api.getScale();
      scaleLabelEl.textContent = `${Math.round(curScale * 100)}%`;
      scaleBtns.forEach((b) => {
        b.classList.toggle('selected', Math.abs(Number(b.dataset.scale) - curScale) < 0.01);
      });
    };

    scaleBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        api.setScale(Number(btn.dataset.scale));
        renderWardrobe();
      });
    });

    if (window.desktopPet && window.desktopPet.isElectron) {
      hotReloadBtn.style.display = 'inline-block';
      hotReloadBtn.addEventListener('click', () => window.desktopPet.reloadApp());
      window.desktopPet.getShellInfo().then((info) => {
        const modeText = info.mode === 'remote' ? '☁️ 云端热更' : '💾 本地离线';
        shellStatusEl.textContent = `外壳 v${info.shellVersion} · ${modeText}`;
      }).catch(() => {});
    }

    this.onShow = renderWardrobe;
    api.onScaleChanged(renderWardrobe);
    renderWardrobe();
  }
});
