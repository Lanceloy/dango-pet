window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'wardrobe',
  tabLabel: '🎨 换装',
  order: 4,

  mount(container, api) {
    container.innerHTML = `
      <div class="section-label"><span>切换桌宠角色</span><span id="char-count"></span></div>
      <div id="wardrobe-undo-bar" class="wardrobe-undo-bar hidden">
        <span id="wardrobe-undo-text">已删除角色</span>
        <span style="display:flex;gap:4px;">
          <button class="icon-btn" id="btn-wardrobe-undo">↩ 撤销</button>
          <button class="icon-btn" id="btn-wardrobe-undo-close">×</button>
        </span>
      </div>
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

        <div id="acc-tune-box" class="acc-tune-box" style="display:none;">
          <div class="acc-tune-head">
            <div class="acc-tune-tabs">
              <button class="acc-tune-tab selected" id="tune-tab-shades" data-group="shades">🕶️ 墨镜对齐</button>
              <button class="acc-tune-tab" id="tune-tab-headgear" data-group="headgear">👑 头饰对齐</button>
            </div>
            <button class="icon-btn" id="btn-tune-reset" title="恢复智能自动对齐">↺ 复位</button>
          </div>
          <div class="acc-tune-stage-wrap">
            <canvas id="acc-tune-canvas" class="acc-tune-canvas" width="108" height="108" title="直接点击或拖动到眼睛/帽顶位置即可精准对齐"></canvas>
            <div class="acc-tune-sliders">
              <div class="acc-tune-tip" id="acc-tune-tip">👆 直接点击或拖动左图到眼睛位置</div>
              <div class="acc-tune-row">
                <span class="acc-tune-lbl">左右</span>
                <input type="range" id="tune-dx" class="acc-slider" min="-90" max="90" step="1" value="0" />
                <span class="acc-tune-val" id="tune-dx-val">0</span>
              </div>
              <div class="acc-tune-row">
                <span class="acc-tune-lbl">上下</span>
                <input type="range" id="tune-dy" class="acc-slider" min="-90" max="90" step="1" value="0" />
                <span class="acc-tune-val" id="tune-dy-val">0</span>
              </div>
              <div class="acc-tune-row">
                <span class="acc-tune-lbl">大小</span>
                <input type="range" id="tune-scale" class="acc-slider" min="40" max="200" step="2" value="100" />
                <span class="acc-tune-val" id="tune-scale-val">100%</span>
              </div>
            </div>
          </div>
        </div>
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
        <button class="acc-toggle" id="btn-pref-chime" title="默认关闭；开启后每个整点敲小钟报时，安静勿扰时自动静音不补演">🔔 整点报时: 关</button>
        <button class="acc-toggle" id="btn-pref-follow" title="默认关闭；开启后团子会走到光标附近待着，不遮挡点击位置">🐾 跟随光标: 关</button>
        <button class="acc-toggle" id="btn-pref-volkeys" title="默认关闭；开启后按系统音量键时宠物竖耳叫一声（Windows 下可能拦截系统音量键，请实机确认）">🔊 音量键反应: 关</button>
        <button class="acc-toggle full-span" id="btn-pref-autoupd" title="后台每30分钟静默检测云端热更新；开启时会在你空闲时自动无感升级，关闭则仅弹条提醒">🔄 空闲自动热更: 开</button>
      </div>
      <div id="cursor-diagnostics" style="font-size:11px;opacity:.75;margin:2px 0 8px;cursor:pointer;" title="点击刷新光标轮询自检">光标自检：点击刷新</div>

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
    const undoBarEl = container.querySelector('#wardrobe-undo-bar');
    const undoTextEl = container.querySelector('#wardrobe-undo-text');
    const btnUndo = container.querySelector('#btn-wardrobe-undo');
    const btnUndoClose = container.querySelector('#btn-wardrobe-undo-close');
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
    const accTuneBoxEl = container.querySelector('#acc-tune-box');
    const tuneTabShades = container.querySelector('#tune-tab-shades');
    const tuneTabHeadgear = container.querySelector('#tune-tab-headgear');
    const btnTuneReset = container.querySelector('#btn-tune-reset');
    const tuneCanvasEl = container.querySelector('#acc-tune-canvas');
    const tuneTipEl = container.querySelector('#acc-tune-tip');
    const tuneDxEl = container.querySelector('#tune-dx');
    const tuneDyEl = container.querySelector('#tune-dy');
    const tuneScaleEl = container.querySelector('#tune-scale');
    const tuneDxValEl = container.querySelector('#tune-dx-val');
    const tuneDyValEl = container.querySelector('#tune-dy-val');
    const tuneScaleValEl = container.querySelector('#tune-scale-val');
    let activeTuneGroup = 'shades';
    const motionSectionEl = container.querySelector('#motion-section');
    const motionLabelEl = container.querySelector('#motion-label');
    const motionBtns = container.querySelectorAll('#motion-row .preset-btn');
    const scaleLabelEl = container.querySelector('#scale-label');
    const scaleBtns = container.querySelectorAll('#scale-row .preset-btn');
    const btnPrefShadow = container.querySelector('#btn-pref-shadow');
    const btnPrefQuiet = container.querySelector('#btn-pref-quiet');
    const btnPrefChime = container.querySelector('#btn-pref-chime');
    const btnPrefVolKeys = container.querySelector('#btn-pref-volkeys');
    const btnPrefFollow = container.querySelector('#btn-pref-follow');
    const cursorDiagEl = container.querySelector('#cursor-diagnostics');
    const btnPrefAutoUpd = container.querySelector('#btn-pref-autoupd');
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

    // Bounded LRU thumbnail cache (34x34 offscreen canvases) + incremental card map
    const MAX_THUMB_CACHE = 64;
    const thumbCache = new Map();
    const cardMap = new Map();
    let renderedIdsKey = '';

    let secretClicks = 0;
    let secretTimer = null;
    let confirmDeleteId = null;
    let confirmDeleteTimer = null;
    let pendingUndo = null;
    let undoTimer = null;

    function shortHash(str) {
      const s = String(str || '');
      let h = 2166136261;
      const step = s.length > 1024 ? Math.floor(s.length / 256) : 1;
      for (let i = 0; i < s.length; i += step) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return `${s.length.toString(36)}_${(h >>> 0).toString(36)}`;
    }

    function computeThumbKey(ch, acc, adj) {
      const sheetSig = ch.type === 'spritesheet' ? `${shortHash(ch.sheetUrl)}:${ch.facing || 'right'}` : ch.type;
      return `${ch.id}|${sheetSig}|${JSON.stringify(acc || {})}|${JSON.stringify(adj || null)}`;
    }

    function drawAvatarCached(avatar, ch, acc, adj, key) {
      const cached = thumbCache.get(key);
      if (cached) {
        thumbCache.delete(key);
        thumbCache.set(key, cached);
        const ctx = avatar.getContext('2d');
        ctx.clearRect(0, 0, avatar.width, avatar.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(cached, 0, 0);
        return;
      }
      if (!window.PetApp.spriteRenderer || !window.PetApp.spriteRenderer.renderThumbnail) return;
      const drawn = window.PetApp.spriteRenderer.renderThumbnail(avatar, ch, acc, adj);
      if (drawn) {
        const off = document.createElement('canvas');
        off.width = avatar.width;
        off.height = avatar.height;
        off.getContext('2d').drawImage(avatar, 0, 0);
        thumbCache.set(key, off);
        while (thumbCache.size > MAX_THUMB_CACHE) {
          thumbCache.delete(thumbCache.keys().next().value);
        }
      }
    }

    function evictThumbCacheFor(charId) {
      const prefix = `${charId}|`;
      for (const k of Array.from(thumbCache.keys())) {
        if (k.startsWith(prefix)) thumbCache.delete(k);
      }
    }

    function hideUndoBar() {
      clearTimeout(undoTimer);
      undoTimer = null;
      pendingUndo = null;
      undoBarEl.classList.add('hidden');
    }

    function clearDeleteConfirm() {
      clearTimeout(confirmDeleteTimer);
      confirmDeleteTimer = null;
      if (confirmDeleteId && cardMap.has(confirmDeleteId)) {
        const entry = cardMap.get(confirmDeleteId);
        if (entry.delBtn) {
          entry.delBtn.classList.remove('confirming');
          entry.delBtn.textContent = '×';
        }
      }
      confirmDeleteId = null;
    }

    const deleteCustomCharacter = (charId) => {
      clearDeleteConfirm();
      const saved = api.storage.get('customCharacters', []);
      const list = Array.isArray(saved) ? saved : [];
      const idx = list.findIndex((c) => c && c.id === charId);
      const rawCustom = idx >= 0 ? Object.assign({}, list[idx]) : null;
      const filtered = list.filter((c) => c && c.id !== charId);

      const wasActive = api.getCharacter() && api.getCharacter().id === charId;
      const charDef = window.PetApp.characters.get(charId, true);
      const charName = (rawCustom && rawCustom.name) || (charDef && charDef.name) || '自定义角色';

      api.storage.set('customCharacters', filtered);
      const orphanSnap = typeof api.purgeCharacterData === 'function' ? api.purgeCharacterData(charId) : null;
      window.PetApp.characters.unregister(charId);
      evictThumbCacheFor(charId);

      if (wasActive) {
        api.setCharacter('cowboy-panda');
      }

      if (rawCustom) {
        clearTimeout(undoTimer);
        pendingUndo = { rawCustom, index: idx, orphanSnap, wasActive, charId, charName };
        undoTextEl.textContent = `已删除「${charName}」`;
        undoBarEl.classList.remove('hidden');
        undoTimer = setTimeout(hideUndoBar, 7000);
      }

      renderWardrobe();
    };

    const undoDeleteCharacter = () => {
      if (!pendingUndo) return;
      const snap = pendingUndo;
      hideUndoBar();
      try {
        window.PetApp.characters.registerCustom(snap.rawCustom);
        const saved = api.storage.get('customCharacters', []);
        const list = Array.isArray(saved) ? saved.slice() : [];
        const insertAt = Math.max(0, Math.min(list.length, snap.index));
        list.splice(insertAt, 0, snap.rawCustom);
        api.storage.set('customCharacters', list);
        if (snap.orphanSnap && typeof api.restoreCharacterData === 'function') {
          api.restoreCharacterData(snap.charId, snap.orphanSnap);
        }
        if (snap.wasActive) {
          api.setCharacter(snap.charId);
        }
        api.audio.pop();
        api.say(`↩ 已恢复「${snap.charName}」！`, 2200, true);
      } catch (err) {
        console.warn('[Wardrobe] Undo delete failed:', err);
      }
      renderWardrobe();
    };

    btnUndo.addEventListener('click', undoDeleteCharacter);
    btnUndoClose.addEventListener('click', hideUndoBar);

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
      const pct = info.max > 0 ? (info.value / info.max) * 100 : 0;
      bondBarFillEl.style.width = `${Math.max(4, Math.min(100, pct))}%`;
      if (info.level >= 3) {
        bondHintEl.textContent = '✨ 契约已达最高阶：解锁专属偏爱台词与高频魅惑互动！';
      } else {
        const need = Math.max(1, info.next - info.value);
        bondHintEl.textContent = `再提升 ${need} 点解锁下一阶段（连点3次有隐藏施法彩蛋✨）`;
      }
    };

    const renderThunderbolt = () => {
      const activeChar = api.getCharacter();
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
    };

    const renderScale = () => {
      const curScale = api.getScale();
      scaleLabelEl.textContent = `${Math.round(curScale * 100)}%`;
      scaleBtns.forEach((b) => {
        b.classList.toggle('selected', Math.abs(Number(b.dataset.scale) - curScale) < 0.01);
      });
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
      const chimeOn = typeof api.getHourlyChimeEnabled === 'function' ? api.getHourlyChimeEnabled() : false;
      const volOn = typeof api.getVolumeReactEnabled === 'function' ? api.getVolumeReactEnabled() : false;
      const isElectronShell = Boolean(window.desktopPet && window.desktopPet.isElectron);
      const autoOn = typeof api.getAutoUpdate === 'function' ? api.getAutoUpdate() : true;
      btnPrefShadow.classList.toggle('on', shOn);
      btnPrefShadow.textContent = shOn ? '🌫️ 脚底阴影: 开' : '🌫️ 脚底阴影: 关';
      btnPrefQuiet.classList.toggle('on', qOn);
      btnPrefQuiet.textContent = qOn ? '🤫 安静勿扰: 开' : '🤫 安静勿扰: 关';
      if (btnPrefChime) {
        btnPrefChime.classList.toggle('on', chimeOn);
        btnPrefChime.textContent = chimeOn ? '🔔 整点报时: 开' : '🔔 整点报时: 关';
      }
      if (btnPrefVolKeys) {
        const volErr = typeof api.getVolumeReactError === 'function' ? api.getVolumeReactError() : '';
        btnPrefVolKeys.classList.toggle('on', isElectronShell && volOn);
        btnPrefVolKeys.disabled = !isElectronShell;
        btnPrefVolKeys.title = volErr || '开启后按系统音量键时团子会竖耳回应';
        btnPrefVolKeys.textContent = !isElectronShell
          ? '🔊 音量键反应: 仅桌面'
          : (volOn ? '🔊 音量键反应: 开' : (volErr ? '🔊 音量键反应: 关（注册失败）' : '🔊 音量键反应: 关'));
      }
      if (btnPrefFollow) {
        const followOn = typeof api.getFollowCursorEnabled === 'function' && api.getFollowCursorEnabled();
        btnPrefFollow.classList.toggle('on', followOn);
        btnPrefFollow.textContent = followOn ? '🐾 跟随光标: 开' : '🐾 跟随光标: 关';
      }
      if (btnPrefAutoUpd) {
        btnPrefAutoUpd.classList.toggle('on', autoOn);
        btnPrefAutoUpd.textContent = autoOn
          ? '🔄 空闲自动热更: 开（后台静默同步）'
          : '🔄 空闲自动热更: 关（仅提示不自动刷新）';
      }
    };

    const renderMotionSection = () => {
      const activeChar = api.getCharacter();
      if (activeChar && activeChar.isCustom && activeChar.isStaticSingle) {
        motionSectionEl.style.display = 'block';
        const curPreset = activeChar.motionPreset || 'jelly';
        motionLabelEl.textContent = PRESET_NAMES[curPreset] || curPreset;
        motionBtns.forEach((b) => {
          b.classList.toggle('selected', b.dataset.preset === curPreset);
        });
      } else {
        motionSectionEl.style.display = 'none';
      }
    };

    const renderAccessories = () => {
      const activeChar = api.getCharacter();
      const accList = (activeChar && activeChar.accessories) || [];
      if (accList.length === 0) {
        accSectionEl.style.display = 'none';
        return;
      }
      accSectionEl.style.display = 'block';
      const accState = api.getAccessories();
      accGridEl.innerHTML = '';
      accList.forEach((item) => {
        const isOn = Boolean(accState[item.id]);
        const btn = document.createElement('button');
        btn.className = 'acc-toggle' + (isOn ? ' on' : '');
        btn.textContent = item.label;
        btn.addEventListener('click', () => {
          const turningOn = !isOn;
          api.toggleAccessory(item.id);
          if (turningOn) {
            if (item.id === 'shades') activeTuneGroup = 'shades';
            else if (['crown', 'halo', 'sprout'].includes(item.id)) activeTuneGroup = 'headgear';
          }
          renderAccessories();
          refreshActiveAvatarThumb();
        });
        accGridEl.appendChild(btn);
      });

      const supportsTune = activeChar.type === 'spritesheet' && typeof api.getAccessoryAdjust === 'function';
      const shadesOn = Boolean(accState.shades);
      const headgearOn = Boolean(accState.crown || accState.halo || accState.sprout);
      if (supportsTune && (shadesOn || headgearOn)) {
        if (activeTuneGroup === 'shades' && !shadesOn) activeTuneGroup = 'headgear';
        if (activeTuneGroup === 'headgear' && !headgearOn) activeTuneGroup = 'shades';
        accTuneBoxEl.style.display = 'block';
        tuneTabShades.style.display = shadesOn ? 'inline-block' : 'none';
        tuneTabHeadgear.style.display = headgearOn ? 'inline-block' : 'none';
        tuneTabShades.classList.toggle('selected', activeTuneGroup === 'shades');
        tuneTabHeadgear.classList.toggle('selected', activeTuneGroup === 'headgear');
        syncTuneSliders();
      } else {
        accTuneBoxEl.style.display = 'none';
      }
    };

    function createCharCardEntry(ch) {
      const card = document.createElement('div');
      card.className = 'char-card';

      const leftWrap = document.createElement('div');
      leftWrap.className = 'char-left';

      const avatar = document.createElement('canvas');
      avatar.width = 34;
      avatar.height = 34;
      avatar.className = 'char-avatar';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'char-name';
      nameSpan.textContent = ch.name;
      leftWrap.append(avatar, nameSpan);

      const rightWrap = document.createElement('span');
      rightWrap.className = 'char-right';

      const badge = document.createElement('span');
      badge.className = 'char-badge';
      rightWrap.appendChild(badge);

      let delBtn = null;
      if (ch.isCustom) {
        delBtn = document.createElement('button');
        delBtn.className = 'todo-del';
        delBtn.title = '删除该自定义角色';
        delBtn.textContent = '×';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (confirmDeleteId === ch.id) {
            deleteCustomCharacter(ch.id);
          } else {
            clearDeleteConfirm();
            confirmDeleteId = ch.id;
            delBtn.classList.add('confirming');
            delBtn.textContent = '确认?';
            confirmDeleteTimer = setTimeout(clearDeleteConfirm, 3500);
          }
        });
        rightWrap.appendChild(delBtn);
      }

      card.append(leftWrap, rightWrap);
      card.addEventListener('click', () => {
        const locked = typeof api.isCharacterLocked === 'function' ? api.isCharacterLocked(ch) : false;
        if (locked) {
          api.setCharacter(ch.id); // triggers teaser speech
          licForm.classList.remove('hidden');
          licMsg.textContent = `🔒 激活 Pro 即可永久解锁「${ch.name}」与无限角色导入！`;
          licMsg.style.color = '#b54218';
          licInput.focus();
          return;
        }
        clearDeleteConfirm();
        api.setCharacter(ch.id);
        renderWardrobe();
      });

      return { card, avatar, nameSpan, badge, delBtn, thumbKey: '' };
    }

    const syncCharList = () => {
      const showHidden = Boolean(api.storage.get('showHiddenChars', false));
      const chars = window.PetApp.characters.getAll(showHidden);
      const activeChar = api.getCharacter();
      const accMap = api.storage.get('accessories', {});
      charCountEl.textContent = `${chars.length} 位伙伴`;

      const nextIdsKey = chars.map((c) => c.id).join('\n');
      if (nextIdsKey !== renderedIdsKey) {
        renderedIdsKey = nextIdsKey;
        const aliveIds = new Set(chars.map((c) => c.id));
        for (const id of Array.from(cardMap.keys())) {
          if (!aliveIds.has(id)) cardMap.delete(id);
        }
        const frag = document.createDocumentFragment();
        chars.forEach((ch) => {
          let entry = cardMap.get(ch.id);
          if (!entry) {
            entry = createCharCardEntry(ch);
            cardMap.set(ch.id, entry);
          }
          frag.appendChild(entry.card);
        });
        charListEl.textContent = '';
        charListEl.appendChild(frag);
      }

      // Incremental attribute & thumbnail updates
      chars.forEach((ch) => {
        const entry = cardMap.get(ch.id);
        if (!entry) return;
        const locked = typeof api.isCharacterLocked === 'function' ? api.isCharacterLocked(ch) : false;
        const selected = Boolean(activeChar && ch.id === activeChar.id);
        entry.card.classList.toggle('selected', selected);
        entry.card.classList.toggle('locked', locked);
        if (entry.nameSpan.textContent !== ch.name) entry.nameSpan.textContent = ch.name;

        entry.badge.className = 'char-badge' + (locked ? ' locked' : (ch.proOnly ? ' pro' : ''));
        if (locked) {
          entry.badge.textContent = '🔒 Pro 专属';
        } else if (ch.proOnly) {
          entry.badge.textContent = '👑 ' + (ch.badge || 'Pro');
        } else {
          entry.badge.textContent = ch.hidden ? '个人隐藏' : (ch.badge || ch.type);
        }

        const charAcc = (accMap && accMap[ch.id]) || {};
        const charAdj = typeof api.getAccessoryAdjust === 'function' ? api.getAccessoryAdjust(ch.id) : null;
        const nextThumbKey = computeThumbKey(ch, charAcc, charAdj);
        if (entry.thumbKey !== nextThumbKey) {
          entry.thumbKey = nextThumbKey;
          drawAvatarCached(entry.avatar, ch, charAcc, charAdj, nextThumbKey);
        }
      });
    };

    const renderWardrobe = () => {
      syncCharList();
      renderBond();
      renderThunderbolt();
      renderAccessories();
      renderMotionSection();
      renderScale();
      renderPrefs();
      renderLicense();
    };

    function renderTuneCanvasPreview() {
      if (!tuneCanvasEl || !window.PetApp.spriteRenderer || !window.PetApp.spriteRenderer.renderTunerPreview) return;
      const activeChar = api.getCharacter();
      if (!activeChar) return;
      const adj = typeof api.getAccessoryAdjust === 'function' ? api.getAccessoryAdjust(activeChar.id) : null;
      window.PetApp.spriteRenderer.renderTunerPreview(
        tuneCanvasEl,
        activeChar,
        api.getAccessories(),
        adj,
        activeTuneGroup
      );
    }

    function syncTuneSliders() {
      if (typeof api.getAccessoryAdjust !== 'function') return;
      const activeChar = api.getCharacter();
      if (!activeChar) return;
      const facingFlip = activeChar.facing === 'left' ? -1 : 1;
      const adj = api.getAccessoryAdjust(activeChar.id);
      const g = adj[activeTuneGroup] || { dx: 0, dy: 0, scale: 1 };
      const uiDx = Math.round((Number(g.dx) || 0) * facingFlip);
      const uiDy = Math.round(Number(g.dy) || 0);
      const uiScale = Math.round((g.scale || 1) * 100);
      tuneDxEl.value = String(uiDx);
      tuneDyEl.value = String(uiDy);
      tuneScaleEl.value = String(uiScale);
      tuneDxValEl.textContent = `${uiDx > 0 ? '+' : ''}${uiDx}`;
      tuneDyValEl.textContent = `${uiDy > 0 ? '+' : ''}${uiDy}`;
      tuneScaleValEl.textContent = `${uiScale}%`;
      if (tuneTipEl) {
        tuneTipEl.textContent = activeTuneGroup === 'shades'
          ? '👆 直接点击或拖动左图到眼睛位置'
          : '👆 直接点击或拖动左图到头顶/帽顶';
      }
      renderTuneCanvasPreview();
    }

    function refreshActiveAvatarThumb() {
      const activeChar = api.getCharacter();
      if (!activeChar) return;
      const entry = cardMap.get(activeChar.id);
      if (!entry) return;
      const acc = api.getAccessories();
      const adj = typeof api.getAccessoryAdjust === 'function' ? api.getAccessoryAdjust(activeChar.id) : null;
      const key = computeThumbKey(activeChar, acc, adj);
      entry.thumbKey = key;
      drawAvatarCached(entry.avatar, activeChar, acc, adj, key);
      renderTuneCanvasPreview();
    }

    // Throttled live tuning: rAF coalesces canvas redraws; storage writes throttled to 100ms + flushed on release
    let tuneRafId = null;
    let tunePersistTimer = null;
    let pendingTunePatch = null;

    function flushTunePersist() {
      clearTimeout(tunePersistTimer);
      tunePersistTimer = null;
      if (!pendingTunePatch || typeof api.setAccessoryAdjust !== 'function') return;
      const { group, patch } = pendingTunePatch;
      pendingTunePatch = null;
      api.setAccessoryAdjust(group, patch, { persist: true });
      refreshActiveAvatarThumb();
    }

    function scheduleTuneUpdate(group, patch) {
      if (typeof api.setAccessoryAdjust !== 'function') return;
      // Apply immediately to in-memory engine state (no disk write yet) for smooth live feedback
      api.setAccessoryAdjust(group, patch, { persist: false });
      pendingTunePatch = { group, patch };

      if (tuneRafId === null) {
        tuneRafId = requestAnimationFrame(() => {
          tuneRafId = null;
          renderTuneCanvasPreview();
        });
      }
      if (!tunePersistTimer) {
        tunePersistTimer = setTimeout(flushTunePersist, 100);
      }
    }

    function handleTuneInput() {
      const activeChar = api.getCharacter();
      if (!activeChar) return;
      const facingFlip = activeChar.facing === 'left' ? -1 : 1;
      const uiDx = Number(tuneDxEl.value) || 0;
      const dy = Number(tuneDyEl.value) || 0;
      const scalePct = Number(tuneScaleEl.value) || 100;
      tuneDxValEl.textContent = `${uiDx > 0 ? '+' : ''}${uiDx}`;
      tuneDyValEl.textContent = `${dy > 0 ? '+' : ''}${dy}`;
      tuneScaleValEl.textContent = `${scalePct}%`;
      scheduleTuneUpdate(activeTuneGroup, {
        dx: uiDx * facingFlip,
        dy,
        scale: Number((scalePct / 100).toFixed(2))
      });
    }

    // Direct click-or-drag alignment on the 108x108 character preview canvas
    let isDraggingTuneCanvas = false;
    function applyTuneCanvasPointer(e) {
      if (!tuneCanvasEl || !window.PetApp.spriteRenderer || !window.PetApp.spriteRenderer.canvasPointToAdjust) return;
      const activeChar = api.getCharacter();
      if (!activeChar) return;
      const rect = tuneCanvasEl.getBoundingClientRect();
      const mx = (e.clientX - rect.left) * (tuneCanvasEl.width / Math.max(1, rect.width));
      const my = (e.clientY - rect.top) * (tuneCanvasEl.height / Math.max(1, rect.height));
      const res = window.PetApp.spriteRenderer.canvasPointToAdjust(tuneCanvasEl, activeChar, activeTuneGroup, mx, my);
      if (!res) return;
      const facingFlip = activeChar.facing === 'left' ? -1 : 1;
      const uiDx = Math.round(res.dx * facingFlip);
      tuneDxEl.value = String(uiDx);
      tuneDyEl.value = String(res.dy);
      tuneDxValEl.textContent = `${uiDx > 0 ? '+' : ''}${uiDx}`;
      tuneDyValEl.textContent = `${res.dy > 0 ? '+' : ''}${res.dy}`;
      scheduleTuneUpdate(activeTuneGroup, { dx: res.dx, dy: res.dy });
    }

    const onWindowMouseMove = (e) => {
      if (!isDraggingTuneCanvas) return;
      applyTuneCanvasPointer(e);
    };
    const onWindowMouseUp = () => {
      if (!isDraggingTuneCanvas) return;
      isDraggingTuneCanvas = false;
      flushTunePersist();
    };

    if (tuneCanvasEl) {
      tuneCanvasEl.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        isDraggingTuneCanvas = true;
        applyTuneCanvasPointer(e);
      });
      window.addEventListener('mousemove', onWindowMouseMove);
      window.addEventListener('mouseup', onWindowMouseUp);
    }

    [tuneTabShades, tuneTabHeadgear].forEach((tab) => {
      tab.addEventListener('click', () => {
        flushTunePersist();
        activeTuneGroup = tab.dataset.group;
        tuneTabShades.classList.toggle('selected', activeTuneGroup === 'shades');
        tuneTabHeadgear.classList.toggle('selected', activeTuneGroup === 'headgear');
        syncTuneSliders();
      });
    });

    [tuneDxEl, tuneDyEl, tuneScaleEl].forEach((slider) => {
      slider.addEventListener('input', handleTuneInput);
      slider.addEventListener('change', flushTunePersist);
    });

    btnTuneReset.addEventListener('click', () => {
      if (typeof api.resetAccessoryAdjust !== 'function') return;
      clearTimeout(tunePersistTimer);
      tunePersistTimer = null;
      pendingTunePatch = null;
      api.resetAccessoryAdjust(activeTuneGroup);
      syncTuneSliders();
      refreshActiveAvatarThumb();
    });

    motionBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const activeChar = api.getCharacter();
        const presetId = btn.dataset.preset;
        if (!activeChar || !activeChar.isCustom) return;
        window.PetApp.characters.updateCustomMotionPreset(activeChar.id, presetId, api.storage);
        api.audio.pop();
        api.spawnParticles('star', 3);
        api.say(`✨ 动效性格已切换为：${PRESET_NAMES[presetId] || presetId}`, 2200, true);
        renderMotionSection();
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

    if (btnPrefChime) {
      btnPrefChime.addEventListener('click', () => {
        if (typeof api.setHourlyChimeEnabled !== 'function') return;
        api.setHourlyChimeEnabled(!api.getHourlyChimeEnabled());
        api.audio.pop();
        renderPrefs();
      });
    }

    if (btnPrefFollow) {
      btnPrefFollow.addEventListener('click', () => {
        if (typeof api.setFollowCursorEnabled !== 'function') return;
        api.setFollowCursorEnabled(!api.getFollowCursorEnabled());
        api.audio.pop();
        renderPrefs();
      });
    }
    if (cursorDiagEl) {
      cursorDiagEl.addEventListener('click', async () => {
        if (typeof api.getCursorDiagnostics !== 'function') return;
        cursorDiagEl.textContent = '光标自检：读取中…';
        const d = await api.getCursorDiagnostics();
        const sh = d && d.shell; const r = d && d.renderer;
        cursorDiagEl.textContent = sh
          ? `光标自检：轮询${sh.running ? '运行中' : '未运行'} ${sh.pollDelayMs}ms · 坐标 ${r.pointerX},${r.pointerY}${r.inside ? '' : '(窗外)'} · 注视 ${r.gazeX},${r.gazeY} · 跟随${r.followEnabled ? '开' : '关'}`
          : `光标自检：网页模式 · 坐标 ${r ? r.pointerX : '-'},${r ? r.pointerY : '-'} · 跟随${r && r.followEnabled ? '开' : '关'}`;
      });
    }
    if (btnPrefVolKeys) {
      btnPrefVolKeys.addEventListener('click', () => {
        if (typeof api.setVolumeReactEnabled !== 'function') return;
        // P1-13: setVolumeReactEnabled resolves after shell confirmation;
        // re-render then so a rolled-back switch shows OFF + reason.
        const p = api.setVolumeReactEnabled(!api.getVolumeReactEnabled());
        api.audio.pop();
        renderPrefs();
        if (p && typeof p.then === 'function') p.then(() => renderPrefs());
      });
    }

    if (btnPrefAutoUpd) {
      btnPrefAutoUpd.addEventListener('click', () => {
        if (typeof api.setAutoUpdate !== 'function') return;
        const next = !api.getAutoUpdate();
        api.setAutoUpdate(next);
        api.audio.pop();
        renderPrefs();
      });
    }

    btnThunderboltToggle.addEventListener('click', () => {
      if (typeof api.toggleThunderboltMode !== 'function') return;
      const willEnable = !api.getThunderboltMode();
      api.toggleThunderboltMode();
      if (willEnable) {
        const panelEl = document.getElementById('toolbox-panel');
        if (panelEl) panelEl.classList.add('hidden');
      }
      renderThunderbolt();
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
        syncCharList();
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
      try {
        const res = await window.PetApp.license.activate(licInput.value);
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
      } catch (_) {
        licMsg.textContent = '验证失败，请稍后重试';
        licMsg.style.color = '#d9383a';
      } finally {
        btnLicActivate.disabled = false;
        btnLicActivate.textContent = '激活';
      }
    });

    scaleBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        api.setScale(Number(btn.dataset.scale));
        renderScale();
      });
    });

    const renderUpdateBtn = () => {
      const info = typeof api.getUpdateInfo === 'function' ? api.getUpdateInfo() : null;
      const isElectron = Boolean(window.desktopPet && window.desktopPet.isElectron);
      if (!isElectron && !(info && info.supported)) {
        hotReloadBtn.style.display = 'none';
        return;
      }
      hotReloadBtn.style.display = 'inline-block';
      if (info && info.checking) {
        hotReloadBtn.disabled = true;
        hotReloadBtn.classList.remove('update-ready');
        hotReloadBtn.textContent = '↻ 检测中...';
      } else if (info && info.available) {
        hotReloadBtn.disabled = false;
        hotReloadBtn.classList.add('update-ready');
        hotReloadBtn.textContent = '✨ 有新版 · 立即更新';
      } else {
        hotReloadBtn.disabled = false;
        hotReloadBtn.classList.remove('update-ready');
        hotReloadBtn.textContent = '↻ 检查更新';
      }
    };

    hotReloadBtn.addEventListener('click', async () => {
      const info = typeof api.getUpdateInfo === 'function' ? api.getUpdateInfo() : null;
      if (info && info.available && typeof api.applyUpdate === 'function') {
        api.applyUpdate(false);
        return;
      }
      if (typeof api.checkForUpdate === 'function' && info && info.supported) {
        try {
          const res = await api.checkForUpdate(true);
          if (res && res.status === 'latest') {
            hotReloadBtn.textContent = '✅ 已是最新';
            setTimeout(renderUpdateBtn, 2000);
          }
        } catch (_) {
          renderUpdateBtn();
        }
        return;
      }
      if (window.desktopPet && window.desktopPet.reloadApp) {
        window.desktopPet.reloadApp();
      }
    });

    if (window.desktopPet && window.desktopPet.isElectron) {
      window.desktopPet.getShellInfo().then((info) => {
        if (!info) return;
        const modeText = info.mode === 'remote' ? '☁️ 云端热更' : '💾 本地离线';
        shellStatusEl.textContent = `外壳 v${info.shellVersion} · ${modeText}`;
      }).catch(() => {});
    }

    const unsubs = [];
    const collect = (fn) => { if (typeof fn === 'function') unsubs.push(fn); };
    collect(api.onScaleChanged(renderScale));
    collect(api.onPrefChanged(renderPrefs));
    if (api.onAffectionChanged) collect(api.onAffectionChanged(renderBond));
    if (api.onThunderboltChanged) collect(api.onThunderboltChanged(renderThunderbolt));
    if (api.onUpdateChanged) collect(api.onUpdateChanged(renderUpdateBtn));
    if (window.PetApp.license) {
      collect(window.PetApp.license.onChange(() => {
        renderLicense();
        syncCharList();
      }));
    }

    this.onShow = () => { renderWardrobe(); renderUpdateBtn(); };
    renderWardrobe();
    renderUpdateBtn();

    return () => {
      flushTunePersist();
      if (tuneRafId !== null) {
        cancelAnimationFrame(tuneRafId);
        tuneRafId = null;
      }
      clearTimeout(secretTimer);
      clearTimeout(confirmDeleteTimer);
      clearTimeout(undoTimer);
      clearTimeout(tunePersistTimer);
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      unsubs.forEach((u) => { try { u(); } catch (_) {} });
      cardMap.clear();
      thumbCache.clear();
    };
  }
});
