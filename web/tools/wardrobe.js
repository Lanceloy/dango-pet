window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'wardrobe',
  tabLabel: '🎨 换装',
  order: 4,

  mount(container, api) {
    container.innerHTML = `
      <div class="section-label"><span>切换桌宠角色</span><span id="char-count"></span></div>
      <div class="char-list" id="char-list"></div>

      <div id="bond-section" class="bond-box" style="display:none;">
        <div class="bond-head">
          <span id="bond-title">💞 心动契约 · Lv.1</span>
          <span id="bond-value">15 / 100</span>
        </div>
        <div class="bond-bar-track">
          <div class="bond-bar-fill" id="bond-bar-fill" style="width:15%;"></div>
        </div>
        <div class="bond-hint" id="bond-hint">单击 / 连点3次 / 摸头 / 投喂 / 右键互动可提升心动值</div>
      </div>

      <div id="skill-section" class="skill-box" style="display:none;">
        <div class="skill-head">
          <span>⚡ 专属技能 · 十万伏特</span>
          <span id="skill-state-tag">待命</span>
        </div>
        <button class="px-btn thunder-btn" id="btn-thunderbolt-toggle" style="width:100%;">⚡ 开启十万伏特（点哪电哪）</button>
        <div class="skill-hint">开启后左键点击或按住拖动屏幕任意位置放电，右键或按 ESC 退出</div>
      </div>

      <div id="acc-section">
        <div class="section-label"><span>当前角色配件</span></div>
        <div class="acc-grid" id="acc-grid"></div>
      </div>

      <div id="motion-section" style="display:none;">
        <div class="section-label"><span>单图动效性格</span><span id="motion-label">🍮 果冻</span></div>
        <div class="preset-row" id="motion-row">
          <button class="preset-btn" data-preset="jelly" title="Q弹果冻（软体摇摆 + 弹跳）">🍮 果冻</button>
          <button class="preset-btn" data-preset="float" title="幽灵悬浮（离地漂浮 + 滑行残影）">👻 悬浮</button>
          <button class="preset-btn" data-preset="trot" title="元气小跑（高频小碎步 + 刹车惯性）">🐾 小跑</button>
          <button class="preset-btn" data-preset="chill" title="佛系摇摆（不倒翁慢晃，不跳跃）">🌿 佛系</button>
        </div>
      </div>

      <div class="section-label"><span>宠物缩放大小</span><span id="scale-label">100%</span></div>
      <div class="preset-row" id="scale-row">
        <button class="preset-btn" data-scale="0.75">75%</button>
        <button class="preset-btn" data-scale="1">100%</button>
        <button class="preset-btn" data-scale="1.25">125%</button>
        <button class="preset-btn" data-scale="1.5">150%</button>
      </div>

      <div class="section-label"><span>桌面体验偏好</span></div>
      <div class="acc-grid" style="margin-bottom:8px;">
        <button class="acc-toggle" id="btn-pref-shadow" title="开启或关闭脚底的柔和椭圆形阴影">🌫️ 脚底阴影</button>
        <button class="acc-toggle" id="btn-pref-quiet" title="开启后宠物原地安静陪伴，不乱走、不主动弹窗">🤫 安静勿扰</button>
      </div>

      <div class="license-box" id="license-box">
        <div class="license-head">
          <span id="lic-badge">🆓 免费版</span>
          <button class="icon-btn" id="btn-toggle-lic">🔑 激活 Pro</button>
        </div>
        <div class="license-form hidden" id="lic-form">
          <div class="todo-input-row" style="margin:6px 0 4px;">
            <input type="text" class="px-input" id="lic-input" placeholder="输入 Pro 激活码..." />
            <button class="px-btn primary" style="flex:0 0 auto;" id="btn-lic-activate">激活</button>
          </div>
          <div class="imp-status" id="lic-msg"></div>
        </div>
      </div>

      <div class="shell-footer">
        <span id="shell-status" style="cursor:default;">浏览器预览模式</span>
        <button class="icon-btn" id="btn-hot-reload" style="display:none;">↻ 检查更新</button>
      </div>
    `;

    const charListEl = container.querySelector('#char-list');
    const charCountEl = container.querySelector('#char-count');
    const bondSectionEl = container.querySelector('#bond-section');
    const bondTitleEl = container.querySelector('#bond-title');
    const bondValueEl = container.querySelector('#bond-value');
    const bondBarFillEl = container.querySelector('#bond-bar-fill');
    const bondHintEl = container.querySelector('#bond-hint');
    const skillSectionEl = container.querySelector('#skill-section');
    const skillStateTagEl = container.querySelector('#skill-state-tag');
    const btnThunderboltToggle = container.querySelector('#btn-thunderbolt-toggle');
    const accSectionEl = container.querySelector('#acc-section');
    const accGridEl = container.querySelector('#acc-grid');
    const motionSectionEl = container.querySelector('#motion-section');
    const motionLabelEl = container.querySelector('#motion-label');
    const motionBtns = container.querySelectorAll('#motion-row .preset-btn');
    const scaleLabelEl = container.querySelector('#scale-label');
    const scaleBtns = container.querySelectorAll('#scale-row .preset-btn');
    const btnPrefShadow = container.querySelector('#btn-pref-shadow');
    const btnPrefQuiet = container.querySelector('#btn-pref-quiet');
    const shellStatusEl = container.querySelector('#shell-status');
    const hotReloadBtn = container.querySelector('#btn-hot-reload');

    const licBadge = container.querySelector('#lic-badge');
    const btnToggleLic = container.querySelector('#btn-toggle-lic');
    const licForm = container.querySelector('#lic-form');
    const licInput = container.querySelector('#lic-input');
    const btnLicActivate = container.querySelector('#btn-lic-activate');
    const licMsg = container.querySelector('#lic-msg');

    const PRESET_NAMES = {
      jelly: '🍮 Q弹果冻',
      float: '👻 幽灵悬浮',
      trot:  '🐾 元气小跑',
      chill: '🌿 佛系摇摆'
    };

    let secretClicks = 0;
    let secretTimer = null;

    const deleteCustomCharacter = (charId) => {
      const saved = api.storage.get('customCharacters', []);
      const filtered = Array.isArray(saved) ? saved.filter((c) => c.id !== charId) : [];
      api.storage.set('customCharacters', filtered);
      window.PetApp.characters.unregister(charId);
      if (api.getCharacter().id === charId) {
        api.setCharacter('cowboy-panda');
      }
      renderWardrobe();
    };

    const renderBond = () => {
      const activeChar = api.getCharacter();
      if (!activeChar || typeof activeChar.getAffection !== 'function') {
        bondSectionEl.style.display = 'none';
        return;
      }
      const info = activeChar.getAffection(api.storage);
      bondSectionEl.style.display = 'block';
      bondTitleEl.textContent = `💞 心动契约 · ${info.title}`;
      bondValueEl.textContent = `${info.value} / ${info.max}`;
      bondBarFillEl.style.width = `${Math.max(4, Math.min(100, info.value))}%`;
      if (info.level >= 3) {
        bondHintEl.textContent = '✨ 契约已达最高阶：解锁专属偏爱台词与高频魅惑互动！';
      } else {
        const need = Math.max(1, info.next - info.value);
        bondHintEl.textContent = `再提升 ${need} 点解锁下一阶段（连点3次有隐藏施法彩蛋✨）`;
      }
    };

    const renderLicense = () => {
      if (!window.PetApp.license) return;
      const st = window.PetApp.license.getState();
      if (st.isPro) {
        licBadge.textContent = `👑 Pro (${st.keyMask})`;
        btnToggleLic.textContent = '解绑';
        licForm.classList.add('hidden');
      } else {
        licBadge.textContent = `🆓 免费版 (可导 ${st.freeCustomCharLimit} 个)`;
        btnToggleLic.textContent = '🔑 激活 Pro';
      }
    };

    const renderPrefs = () => {
      const shOn = api.getShadowEnabled();
      const qOn = api.getQuietMode();
      btnPrefShadow.classList.toggle('on', shOn);
      btnPrefShadow.textContent = shOn ? '🌫️ 脚底阴影: 开' : '🌫️ 脚底阴影: 关';
      btnPrefQuiet.classList.toggle('on', qOn);
      btnPrefQuiet.textContent = qOn ? '🤫 安静勿扰: 开' : '🤫 安静勿扰: 关';
    };

    const renderWardrobe = () => {
      const showHidden = Boolean(api.storage.get('showHiddenChars', false));
      const chars = window.PetApp.characters.getAll(showHidden);
      const activeChar = api.getCharacter();
      charCountEl.textContent = `${chars.length} 位伙伴`;

      charListEl.innerHTML = '';
      chars.forEach((ch) => {
        const locked = typeof api.isCharacterLocked === 'function' ? api.isCharacterLocked(ch) : false;
        const card = document.createElement('div');
        card.className = 'char-card'
          + (ch.id === activeChar.id ? ' selected' : '')
          + (locked ? ' locked' : '');

        const leftWrap = document.createElement('div');
        leftWrap.className = 'char-left';

        const avatar = document.createElement('canvas');
        avatar.width = 34;
        avatar.height = 34;
        avatar.className = 'char-avatar';
        if (window.PetApp.spriteRenderer && window.PetApp.spriteRenderer.renderThumbnail) {
          const accMap = api.storage.get('accessories', {});
          window.PetApp.spriteRenderer.renderThumbnail(avatar, ch, accMap[ch.id] || {});
        }

        const nameSpan = document.createElement('span');
        nameSpan.className = 'char-name';
        nameSpan.textContent = ch.name;
        leftWrap.append(avatar, nameSpan);

        const rightWrap = document.createElement('span');
        rightWrap.className = 'char-right';

        const badge = document.createElement('span');
        badge.className = 'char-badge' + (locked ? ' locked' : (ch.proOnly ? ' pro' : ''));
        if (locked) {
          badge.textContent = '🔒 Pro 专属';
        } else if (ch.proOnly) {
          badge.textContent = '👑 ' + (ch.badge || 'Pro');
        } else {
          badge.textContent = ch.hidden ? '个人隐藏' : (ch.badge || ch.type);
        }
        rightWrap.appendChild(badge);

        if (ch.isCustom) {
          const delBtn = document.createElement('button');
          delBtn.className = 'todo-del';
          delBtn.title = '删除该自定义角色';
          delBtn.textContent = '×';
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteCustomCharacter(ch.id);
          });
          rightWrap.appendChild(delBtn);
        }

        card.append(leftWrap, rightWrap);
        card.addEventListener('click', () => {
          if (locked) {
            api.setCharacter(ch.id); // triggers teaser speech
            licForm.classList.remove('hidden');
            licMsg.textContent = `🔒 激活 Pro 即可永久解锁「${ch.name}」与无限角色导入！`;
            licMsg.style.color = '#b54218';
            licInput.focus();
            return;
          }
          api.setCharacter(ch.id);
          renderWardrobe();
        });
        charListEl.appendChild(card);
      });

      renderBond();

      if (activeChar && activeChar.hasThunderbolt && typeof api.getThunderboltMode === 'function') {
        const tbOn = api.getThunderboltMode();
        skillSectionEl.style.display = 'block';
        skillStateTagEl.textContent = tbOn ? '⚡ 瞄准中' : '待命';
        btnThunderboltToggle.classList.toggle('active', tbOn);
        btnThunderboltToggle.textContent = tbOn
          ? '✖ 退出十万伏特瞄准模式'
          : '⚡ 开启十万伏特（点哪电哪）';
      } else {
        skillSectionEl.style.display = 'none';
      }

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

      if (activeChar.isCustom && activeChar.isStaticSingle) {
        motionSectionEl.style.display = 'block';
        const curPreset = activeChar.motionPreset || 'jelly';
        motionLabelEl.textContent = PRESET_NAMES[curPreset] || curPreset;
        motionBtns.forEach((b) => {
          b.classList.toggle('selected', b.dataset.preset === curPreset);
        });
      } else {
        motionSectionEl.style.display = 'none';
      }

      const curScale = api.getScale();
      scaleLabelEl.textContent = `${Math.round(curScale * 100)}%`;
      scaleBtns.forEach((b) => {
        b.classList.toggle('selected', Math.abs(Number(b.dataset.scale) - curScale) < 0.01);
      });

      renderPrefs();
      renderLicense();
    };

    motionBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const activeChar = api.getCharacter();
        const presetId = btn.dataset.preset;
        if (!activeChar || !activeChar.isCustom) return;
        window.PetApp.characters.updateCustomMotionPreset(activeChar.id, presetId, api.storage);
        api.audio.pop();
        api.spawnParticles('star', 3);
        api.say(`✨ 动效性格已切换为：${PRESET_NAMES[presetId] || presetId}`, 2200, true);
        renderWardrobe();
      });
    });

    btnPrefShadow.addEventListener('click', () => {
      api.setShadowEnabled(!api.getShadowEnabled());
      renderPrefs();
    });

    btnPrefQuiet.addEventListener('click', () => {
      api.setQuietMode(!api.getQuietMode());
      renderPrefs();
    });

    btnThunderboltToggle.addEventListener('click', () => {
      if (typeof api.toggleThunderboltMode !== 'function') return;
      const willEnable = !api.getThunderboltMode();
      api.toggleThunderboltMode();
      if (willEnable) {
        // Collapse panel automatically so user has full screen to zap anywhere!
        const panelEl = document.getElementById('toolbox-panel');
        if (panelEl) panelEl.classList.add('hidden');
      }
      renderWardrobe();
    });

    shellStatusEl.addEventListener('click', () => {
      secretClicks++;
      clearTimeout(secretTimer);
      secretTimer = setTimeout(() => { secretClicks = 0; }, 1600);
      if (secretClicks >= 5) {
        secretClicks = 0;
        const nextVal = !Boolean(api.storage.get('showHiddenChars', false));
        api.storage.set('showHiddenChars', nextVal);
        api.say(nextVal ? '🔓 已显示隐藏的个人角色' : '🔒 已重新隐藏个人角色', 2200, true);
        renderWardrobe();
      }
    });

    btnToggleLic.addEventListener('click', () => {
      if (!window.PetApp.license) return;
      if (window.PetApp.license.isPro()) {
        window.PetApp.license.deactivate();
        licMsg.textContent = '';
        renderWardrobe();
        return;
      }
      licForm.classList.toggle('hidden');
      if (!licForm.classList.contains('hidden')) licInput.focus();
    });

    btnLicActivate.addEventListener('click', async () => {
      if (!window.PetApp.license) return;
      btnLicActivate.disabled = true;
      btnLicActivate.textContent = '验证中...';
      const res = await window.PetApp.license.activate(licInput.value);
      btnLicActivate.disabled = false;
      btnLicActivate.textContent = '激活';
      licMsg.textContent = res.message;
      licMsg.style.color = res.ok ? '#4d9a55' : '#d9383a';
      if (res.ok) {
        licInput.value = '';
        api.audio.happy();
        api.spawnParticles('crimsonHeart', 6);
        api.spawnParticles('star', 4);
        api.say('👑 Pro 授权已解锁！绯夜魅魔莉莉丝与无限导入已全部开放~', 3400, true);
        renderWardrobe();
      }
    });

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
    api.onPrefChanged(renderPrefs);
    if (api.onAffectionChanged) api.onAffectionChanged(renderBond);
    if (api.onThunderboltChanged) api.onThunderboltChanged(renderWardrobe);
    if (window.PetApp.license) window.PetApp.license.onChange(renderWardrobe);
    renderWardrobe();
  }
});
