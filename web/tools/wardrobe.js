window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'wardrobe',
  tabLabel: '设置',
  order: 4,

  mount(container, api) {
    container.innerHTML = `
      <div class="section-label"><span>角色</span><span id="char-count"></span></div>
      <div class="char-list" id="char-list"></div>

      <div class="section-label"><span>大小</span><span id="scale-label">100%</span></div>
      <div class="preset-row" id="scale-row">
        <button class="preset-btn" data-scale="0.75">75%</button>
        <button class="preset-btn" data-scale="1">100%</button>
        <button class="preset-btn" data-scale="1.25">125%</button>
        <button class="preset-btn" data-scale="1.5">150%</button>
      </div>

      <div class="acc-grid" style="margin-bottom:8px;">
        <button class="acc-toggle" id="btn-pref-quiet" title="开启后宠物原地安静陪伴，不乱走、不主动弹窗，打字和音量感知暂停">安静勿扰</button>
        <button class="acc-toggle" id="btn-pref-sfx" title="程序化像素音效，默认关；开启后互动/完成/落地有轻量像素声，安静勿扰时仍静音">像素音效: 关</button>
        <button class="acc-toggle" id="btn-pref-follow" title="默认关闭；开启后团子会走到光标附近待着，不遮挡点击位置（光标位置只用于凝视与陪伴，不记录轨迹）">跟随光标: 关</button>
        <button class="acc-toggle" id="btn-pref-lang" title="切换界面语言（中文 / English / Deutsch）">语言: 中文</button>
        <button class="acc-toggle full-span" id="btn-pref-partner" title="默认关闭，桌面陪伴是默认；开启后伙伴陪在光标旁，点击处有爪印标记（不遮挡点击位置），安静在右键菜单、退出在右键和托盘">指针伙伴: 关</button>
      </div>
      <div class="acc-grid" id="partner-channels" style="margin-bottom:8px;">
        <button class="acc-toggle" data-partner-channel="click" title="指针伙伴模式内：点击拍爪，可单独关闭">点击拍爪: 开</button>
        <button class="acc-toggle" data-partner-channel="wheel" title="指针伙伴模式内：滚轮歪头，可单独关闭">滚轮歪头: 开</button>
        <button class="acc-toggle" data-partner-channel="drag" title="指针伙伴模式内：拖拽落地演出，可单独关闭（拖拽本身不受影响）">拖拽演出: 开</button>
        <button class="acc-toggle" data-partner-channel="idle" title="指针伙伴模式内：闲置动作，可单独关闭">闲置动作: 开</button>
      </div>
      <details class="imp-advanced" id="wardrobe-advanced">
        <summary class="imp-advanced-summary">高级</summary>
      <div id="settings-search-mount"></div>
      <div class="section-label" id="pref-section"><span>桌面体验偏好</span></div>
      <div class="acc-grid" style="margin-bottom:8px;">
        <button class="acc-toggle" id="btn-pref-shadow" title="开启或关闭脚底的柔和椭圆形阴影">脚底阴影</button>
        <button class="acc-toggle" id="btn-pref-chime" title="默认关闭；开启后每个整点敲小钟报时，安静勿扰时自动静音不补演">整点报时: 关</button>
        <button class="acc-toggle" id="btn-pref-volkeys" title="默认开启；按系统音量键时团子竖耳回应——只观察不拦截，系统音量照常（随全局输入反应开关）">音量键反应: 开</button>
        <button class="acc-toggle" id="btn-pref-globalinput" title="默认开启；团子数你打字/点击/滚轮的节奏跟着拍爪——永不读你按了哪个键（音量键除外，只为竖耳回应），本地处理，不联网不保存；安静、隐藏或关掉开关时感知停">全局输入反应: 开</button>
        <button class="acc-toggle" id="btn-pref-hook-replay" title="重看首次启动时那句全局输入反应说明（只计数、不读键位、本地处理）">重看输入反应说明</button>
        <button class="acc-toggle" id="btn-pref-autostart" title="默认关；开启后开机自动在桌面等你。托盘右键也能开关；安静在右键宠物，退出在右键和托盘里">开机自启: 关</button>
        <button class="acc-toggle" id="btn-pref-daynight" title="开启后工具箱与气泡随时间切换昼色与夜色；关闭则常驻昼色">昼夜色温: 开</button>
        <button class="acc-toggle" id="btn-pref-finish" title="角色本体绘本化：暖棕描边+水彩纸纹 / 贴纸白边 / 原像素，帽子尾环橘子识别不变">绘本描边: 绘本</button>
        <button class="acc-toggle" id="btn-pref-sfxvol" title="像素音效音量档位；开启音量键反应后系统音量键也会同步调整">音效音量: 70%</button>
        <button class="acc-toggle full-span" id="btn-pref-autoupd" title="后台每30分钟静默检测云端热更新；开启时会在你空闲时自动无感升级，关闭则仅弹条提醒">空闲自动热更: 开</button>
        <button class="acc-toggle" id="btn-pref-announce" title="开启后用 aria-live 播报宠物状态变化，默认关；安静勿扰时只播重要提醒">屏幕阅读器播报: 关</button>
      </div>
      <div id="settings-care-mount"></div>

      <div class="shell-footer">
        <span id="shell-status" style="cursor:default;">浏览器预览模式</span>
        <button class="icon-btn" id="btn-hot-reload" style="display:none;">↻ 检查更新</button>
      </div>
      </details>
    `;

    // R21: settings search (top) + backup/shortcuts block.
    // Optional host: if the module failed to load the wardrobe still works.
    if (window.PetApp.settingsCare) {
      window.PetApp.settingsCare.mountSearch(container.querySelector('#settings-search-mount'), api);
      window.PetApp.settingsCare.mountCare(container.querySelector('#settings-care-mount'), api);
    }


    // R65: toolbox IA is two entries only — 设置 (this first screen)
    // and 高级 (single-column list). The registry tab bar is hidden by
    // CSS; activateTab deep links (Alt+T, guide, shortcuts) still work
    // and the observer below keeps the nav in sync with them.
    const navAbort = typeof AbortController === 'function' ? new AbortController() : null;
    const navOpts = navAbort ? { signal: navAbort.signal } : undefined;
    const NAV_LABELS = {
      zh: { toolbox: '工具箱', advancedList: '高级功能', settings: '设置', advanced: '高级', pomodoro: '专注计时', water: '喝水提醒', todo: '待办', preferences: '偏好设置', search: '搜索设置', care: '存档与快捷键' },
      en: { toolbox: 'Toolbox', advancedList: 'Advanced features', settings: 'Settings', advanced: 'More', pomodoro: 'Focus timer', water: 'Water reminder', todo: 'Todos', preferences: 'Preferences', search: 'Search settings', care: 'Save & shortcuts' },
      de: { toolbox: 'Werkzeugkasten', advancedList: 'Erweiterte Funktionen', settings: 'Einstellungen', advanced: 'Mehr', pomodoro: 'Fokus-Timer', water: 'Wasser-Erinnerung', todo: 'Aufgaben', preferences: 'Vorlieben', search: 'Einstellungen suchen', care: 'Spielstand & Kürzel' }
    };
    const navSettingsBtn = document.getElementById('nav-settings');
    const navAdvancedBtn = document.getElementById('nav-advanced');
    const advListEl = document.getElementById('toolbox-advanced-list');
    const panelEl = document.getElementById('toolbox-panel');
    const advFoldEl = container.querySelector('#wardrobe-advanced');
    const syncNavLabels = () => {
      const loc = window.PetApp.getUiLocale ? window.PetApp.getUiLocale() : 'zh';
      const L = NAV_LABELS[loc] || NAV_LABELS.zh;
      // R81: nav containers are data-i18n-skip (labels are locale-built
      // here), so their aria-labels must follow the same table.
      const navEl = document.getElementById('toolbox-nav');
      if (navEl) navEl.setAttribute('aria-label', L.toolbox);
      if (advListEl) advListEl.setAttribute('aria-label', L.advancedList);
      if (navSettingsBtn) navSettingsBtn.textContent = L.settings;
      if (navAdvancedBtn) navAdvancedBtn.textContent = L.advanced;
      if (advListEl) advListEl.querySelectorAll('.adv-item').forEach((b) => {
        const key = b.dataset.advTab || b.dataset.advWardrobe;
        if (key && L[key]) b.textContent = L[key];
      });
    };
    const setAdvListOpen = (open) => {
      if (advListEl) advListEl.classList.toggle('hidden', !open);
      if (panelEl) panelEl.classList.toggle('adv-list-open', open);
      if (navAdvancedBtn) navAdvancedBtn.setAttribute('aria-expanded', String(open));
      syncNavActive();
    };
    const syncNavActive = () => {
      const tools = window.PetApp.tools;
      const activeId = tools && tools.getActiveTabId ? tools.getActiveTabId() : 'wardrobe';
      const listOpen = advListEl && !advListEl.classList.contains('hidden');
      const onSettings = !listOpen && activeId === 'wardrobe' && !(advFoldEl && advFoldEl.open);
      if (navSettingsBtn) navSettingsBtn.classList.toggle('active', onSettings);
      if (navAdvancedBtn) navAdvancedBtn.classList.toggle('active', !onSettings);
    };
    const goSettings = () => {
      setAdvListOpen(false);
      if (advFoldEl) advFoldEl.open = false;
      const tools = window.PetApp.tools;
      if (tools && tools.activateTab) tools.activateTab('wardrobe');
      container.scrollTop = 0;
      syncNavActive();
    };
    if (navSettingsBtn) navSettingsBtn.addEventListener('click', goSettings, navOpts);
    if (navAdvancedBtn) navAdvancedBtn.addEventListener('click', () => {
      setAdvListOpen(advListEl && advListEl.classList.contains('hidden'));
    }, navOpts);
    if (advListEl) advListEl.querySelectorAll('.adv-item').forEach((b) => {
      b.addEventListener('click', () => {
        setAdvListOpen(false);
        const tools = window.PetApp.tools;
        if (b.dataset.advTab) {
          if (tools && tools.activateTab) tools.activateTab(b.dataset.advTab);
        } else if (b.dataset.advWardrobe) {
          if (tools && tools.activateTab) tools.activateTab('wardrobe');
          if (advFoldEl) advFoldEl.open = true;
          const targetSel = { preferences: '#pref-section', search: '#settings-search-mount', care: '#settings-care-mount' }[b.dataset.advWardrobe];
          const target = targetSel ? container.querySelector(targetSel) : null;
          if (target && target.scrollIntoView) target.scrollIntoView({ block: 'start' });
          if (b.dataset.advWardrobe === 'search') {
            const input = container.querySelector('.settings-search-input');
            if (input) input.focus();
          }
        }
        syncNavActive();
      }, navOpts);
    });
    // Deep links (Alt+F search, guide, menu) switch bodies directly;
    // close the advanced list and re-sync nav when that happens.
    let navObserver = null;
    const bodiesEl = document.getElementById('toolbox-bodies');
    if (bodiesEl && typeof MutationObserver === 'function') {
      navObserver = new MutationObserver(() => {
        if (advListEl && !advListEl.classList.contains('hidden')) setAdvListOpen(false);
        else syncNavActive();
      });
      navObserver.observe(bodiesEl, { attributes: true, subtree: true, attributeFilter: ['class'] });
    }
    if (advFoldEl) advFoldEl.addEventListener('toggle', syncNavActive, navOpts);
    const headerLangBtn = document.getElementById('btn-lang');
    if (headerLangBtn) headerLangBtn.addEventListener('click', () => setTimeout(syncNavLabels, 0), navOpts);
    window.addEventListener('dango-locale-changed', syncNavLabels, navOpts);
    syncNavLabels();
    syncNavActive();

    const charListEl = container.querySelector('#char-list');
    const charCountEl = container.querySelector('#char-count');
    const scaleLabelEl = container.querySelector('#scale-label');
    const scaleBtns = container.querySelectorAll('#scale-row .preset-btn');
    const btnPrefShadow = container.querySelector('#btn-pref-shadow');
    const btnPrefQuiet = container.querySelector('#btn-pref-quiet');
    const btnPrefChime = container.querySelector('#btn-pref-chime');
    const btnPrefVolKeys = container.querySelector('#btn-pref-volkeys');
    const btnPrefGlobalInput = container.querySelector('#btn-pref-globalinput');
    const btnPrefHookReplay = container.querySelector('#btn-pref-hook-replay');
    const btnPrefAutostart = container.querySelector('#btn-pref-autostart');
    const btnPrefFollow = container.querySelector('#btn-pref-follow');
    const btnPrefPartner = container.querySelector('#btn-pref-partner');
    const partnerChannelBtns = Array.from(container.querySelectorAll('[data-partner-channel]'));
    const btnPrefAutoUpd = container.querySelector('#btn-pref-autoupd');
    const btnPrefDayNight = container.querySelector('#btn-pref-daynight');
    const btnPrefFinish = container.querySelector('#btn-pref-finish');
    const btnPrefSfx = container.querySelector('#btn-pref-sfx');
    const btnPrefSfxVol = container.querySelector('#btn-pref-sfxvol');
    const btnPrefLang = container.querySelector('#btn-pref-lang');
    const btnPrefAnnounce = container.querySelector('#btn-pref-announce');
    const shellStatusEl = container.querySelector('#shell-status');
    const hotReloadBtn = container.querySelector('#btn-hot-reload');



    // Bounded LRU thumbnail cache (34x34 offscreen canvases) + incremental card map
    const MAX_THUMB_CACHE = 64;
    const thumbCache = new Map();
    const cardMap = new Map();
    let renderedIdsKey = '';


    function computeThumbKey(ch) {
      // R70: thumbnails follow the unified finish mode; keying on it
      // refreshes card art when the mode changes.
      const fin = window.PetApp.storybookFinish;
      return `${ch.id}|${ch.type}|${fin ? fin.currentMode() : 'storybook'}`;
    }

    function drawAvatarCached(avatar, ch, key) {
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
      const drawn = window.PetApp.spriteRenderer.renderThumbnail(avatar, ch);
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

    const renderScale = () => {
      const curScale = api.getScale();
      scaleLabelEl.textContent = `${Math.round(curScale * 100)}%`;
      scaleBtns.forEach((b) => {
        b.classList.toggle('selected', Math.abs(Number(b.dataset.scale) - curScale) < 0.01);
      });
    };


    const setPrefLabel = (btn, icon, text) => {
      if (!btn) return;
      btn.textContent = '';
      if (window.PetApp.iconSet) btn.appendChild(window.PetApp.iconSet.iconSpan(document, icon, 13));
      btn.appendChild(document.createTextNode(text));
    };
    const renderPrefs = () => {
      const shOn = api.getShadowEnabled();
      const qOn = api.getQuietMode();
      const chimeOn = typeof api.getHourlyChimeEnabled === 'function' ? api.getHourlyChimeEnabled() : false;
      const volOn = typeof api.getVolumeReactEnabled === 'function' ? api.getVolumeReactEnabled() : false;
      const isElectronShell = Boolean(window.desktopPet && window.desktopPet.isElectron);
      const autoOn = typeof api.getAutoUpdate === 'function' ? api.getAutoUpdate() : true;
      btnPrefShadow.classList.toggle('on', shOn);
      setPrefLabel(btnPrefShadow, 'shadow', shOn ? '脚底阴影: 开' : '脚底阴影: 关');
      if (btnPrefLang && window.PetApp.getUiLocale) {
        const loc = window.PetApp.getUiLocale();
        btnPrefLang.textContent = '语言: ' +
          (loc === 'en' ? 'English' : (loc === 'de' ? 'Deutsch' : '中文'));
      }
      btnPrefQuiet.classList.toggle('on', qOn);
      setPrefLabel(btnPrefQuiet, 'quiet', qOn ? '安静勿扰: 开' : '安静勿扰: 关');
      if (btnPrefChime) {
        btnPrefChime.classList.toggle('on', chimeOn);
        setPrefLabel(btnPrefChime, 'bell', chimeOn ? '整点报时: 开' : '整点报时: 关');
      }
      if (btnPrefVolKeys) {
        const volErr = typeof api.getVolumeReactError === 'function' ? api.getVolumeReactError() : '';
        btnPrefVolKeys.disabled = !isElectronShell;
        btnPrefVolKeys.title = volErr || '默认开启；按系统音量键时团子竖耳回应——只观察不拦截，系统音量照常。像素音效已开启时，音量键还会同步调音效档位';
        // R83: the label must not say On while the hook it rides is
        // off/unavailable (title already explained; label now agrees).
        const volHookOff = (typeof api.getGlobalInputEnabled === 'function' && !api.getGlobalInputEnabled())
          || (typeof api.getGlobalInputAvailable === 'function' && api.getGlobalInputAvailable() === false);
        btnPrefVolKeys.classList.toggle('on', isElectronShell && volOn && !volHookOff);
        setPrefLabel(btnPrefVolKeys, 'volume', !isElectronShell
          ? '音量键反应: 仅桌面'
          : (!volOn ? '音量键反应: 关'
            : (volHookOff ? '音量键反应: 暂停' : '音量键反应: 开')));
      }
      if (btnPrefSfx && api.audio && typeof api.audio.getSettings === 'function') {
        const sfx = api.audio.getSettings();
        btnPrefSfx.classList.toggle('on', sfx.enabled);
        setPrefLabel(btnPrefSfx, sfx.enabled ? 'volume' : 'volumeOff',
          sfx.enabled ? '像素音效: 开' : '像素音效: 关（默认）');
        if (btnPrefSfxVol) {
          btnPrefSfxVol.classList.toggle('on', sfx.enabled);
          setPrefLabel(btnPrefSfxVol, 'volume',
            '音效音量: ' + Math.round(sfx.volume * 100) + '%');
        }
      }
      if (btnPrefGlobalInput) {
        const giOn = typeof api.getGlobalInputEnabled === 'function' ? api.getGlobalInputEnabled() : true;
        const giAvail = typeof api.getGlobalInputAvailable === 'function' ? api.getGlobalInputAvailable() : null;
        const giErr = typeof api.getGlobalInputError === 'function' ? api.getGlobalInputError() : '';
        btnPrefGlobalInput.classList.toggle('on', isElectronShell && giOn && giAvail !== false);
        btnPrefGlobalInput.disabled = !isElectronShell;
        const giSuspended = typeof api.getGlobalInputSuspended === 'function'
          ? api.getGlobalInputSuspended() : null;
        btnPrefGlobalInput.title = giErr || '团子数你打字/点击/滚轮的节奏跟着拍爪——永不读你按了哪个键（音量键除外，只为竖耳回应），本地处理，不联网不保存；安静、隐藏或关掉开关时感知停';
        setPrefLabel(btnPrefGlobalInput, 'paw', !isElectronShell
          ? '全局输入反应: 仅桌面'
          : (!giOn ? '全局输入反应: 关'
            : (giAvail === false ? '全局输入反应: 不可用'
              : (giSuspended ? '全局输入反应: 暂停' : '全局输入反应: 开'))));
      }
      if (btnPrefAutostart) {
        // R61: null = old shell / not reported yet; point at the tray
        // instead of showing a state we do not know.
        const alOn = typeof api.getAutoLaunchOn === 'function' ? api.getAutoLaunchOn() : null;
        btnPrefAutostart.classList.toggle('on', alOn === true);
        btnPrefAutostart.disabled = !isElectronShell || alOn === null;
        setPrefLabel(btnPrefAutostart, 'sun', !isElectronShell
          ? '开机自启: 仅桌面'
          : (alOn === null ? '开机自启: 托盘右键可开'
            : (alOn ? '开机自启: 开' : '开机自启: 关')));
      }
      if (btnPrefFollow) {
        const followOn = typeof api.getFollowCursorEnabled === 'function' && api.getFollowCursorEnabled();
        btnPrefFollow.classList.toggle('on', followOn);
        setPrefLabel(btnPrefFollow, 'paw', followOn ? '跟随光标: 开' : '跟随光标: 关');
      }
      if (btnPrefPartner) {
        const partnerOn = typeof api.getPointerPartnerEnabled === 'function' && api.getPointerPartnerEnabled();
        btnPrefPartner.classList.toggle('on', partnerOn);
        setPrefLabel(btnPrefPartner, 'paw', partnerOn ? '指针伙伴: 开' : '指针伙伴: 关');
        const channels = typeof api.getPartnerChannels === 'function' ? api.getPartnerChannels() : {};
        const labels = { click: '点击拍爪', wheel: '滚轮歪头', drag: '拖拽演出', idle: '闲置动作' };
        partnerChannelBtns.forEach((btn) => {
          const ch = btn.dataset.partnerChannel;
          const on = channels[ch] !== false;
          btn.classList.toggle('on', partnerOn && on);
          btn.disabled = !partnerOn;
          setPrefLabel(btn, 'paw', labels[ch] + ': ' + (on ? '开' : '关'));
        });
      }
      if (btnPrefDayNight) {
        const dnOn = typeof api.getDayNightEnabled === 'function' ? api.getDayNightEnabled() : true;
        btnPrefDayNight.classList.toggle('on', dnOn);
        setPrefLabel(btnPrefDayNight, 'sun', dnOn ? '昼夜色温: 开' : '昼夜色温: 关');
      }
      if (btnPrefFinish) {
        const fin = window.PetApp.storybookFinish;
        const mode = fin ? fin.currentMode() : 'storybook';
        btnPrefFinish.classList.toggle('on', mode !== 'off');
        setPrefLabel(btnPrefFinish, 'palette', '绘本描边: ' + (fin ? fin.MODE_LABELS[mode] : '绘本描边'));
      }
      if (btnPrefAnnounce) {
        const annOn = Boolean(window.PetApp.getAnnounceEnabled && window.PetApp.getAnnounceEnabled());
        btnPrefAnnounce.classList.toggle('on', annOn);
        setPrefLabel(btnPrefAnnounce, 'bell', annOn ? '屏幕阅读器播报: 开' : '屏幕阅读器播报: 关');
      }
    if (btnPrefAutoUpd) {
        btnPrefAutoUpd.classList.toggle('on', autoOn);
        setPrefLabel(btnPrefAutoUpd, 'refresh', autoOn
          ? '空闲自动热更: 开（后台静默同步）'
          : '空闲自动热更: 关（仅提示不自动刷新）');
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

      card.append(leftWrap, rightWrap);
      card.addEventListener('click', () => {
        api.setCharacter(ch.id);
        renderWardrobe();
      });

      return { card, avatar, nameSpan, thumbKey: '' };
    }

    const syncCharList = () => {
      const chars = window.PetApp.characters.getAll();
      const activeChar = api.getCharacter();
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
        const selected = Boolean(activeChar && ch.id === activeChar.id);
        entry.card.classList.toggle('selected', selected);
        if (entry.nameSpan.textContent !== ch.name) entry.nameSpan.textContent = ch.name;


        const nextThumbKey = computeThumbKey(ch);
        if (entry.thumbKey !== nextThumbKey) {
          entry.thumbKey = nextThumbKey;
          drawAvatarCached(entry.avatar, ch, nextThumbKey);
        }
      });
    };

    const renderWardrobe = () => {
      syncCharList();
      renderScale();
      renderPrefs();
    };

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
    if (btnPrefPartner) {
      btnPrefPartner.addEventListener('click', () => {
        if (typeof api.setPointerPartnerEnabled !== 'function') return;
        api.setPointerPartnerEnabled(!api.getPointerPartnerEnabled());
        api.audio.pop();
        renderPrefs();
      });
      partnerChannelBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof api.setPartnerChannel !== 'function') return;
          const ch = btn.dataset.partnerChannel;
          const channels = api.getPartnerChannels();
          api.setPartnerChannel(ch, channels[ch] === false);
          api.audio.pop();
          renderPrefs();
        });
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

    if (btnPrefGlobalInput) {
      btnPrefGlobalInput.addEventListener('click', () => {
        if (typeof api.setGlobalInputEnabled !== 'function') return;
        const p = api.setGlobalInputEnabled(!api.getGlobalInputEnabled());
        api.audio.pop();
        renderPrefs();
        if (p && typeof p.then === 'function') p.then(() => renderPrefs());
      });
    }

    if (btnPrefHookReplay) {
      btnPrefHookReplay.addEventListener('click', () => {
        if (typeof api.replayHookDisclosure === 'function') api.replayHookDisclosure();
      });
    }

    if (btnPrefAutostart) {
      btnPrefAutostart.addEventListener('click', () => {
        if (typeof api.setAutoLaunch !== 'function') return;
        const cur = typeof api.getAutoLaunchOn === 'function' ? api.getAutoLaunchOn() : null;
        if (cur === null) return; // old shell: tray path, label says so
        const p = api.setAutoLaunch(!cur);
        api.audio.pop();
        if (p && typeof p.then === 'function') p.then(() => renderPrefs());
      });
    }

    if (btnPrefSfx) {
      btnPrefSfx.addEventListener('click', () => {
        if (!api.audio || typeof api.audio.setEnabled !== 'function') return;
        const next = !api.audio.isEnabled();
        api.audio.setEnabled(next, api.storage);
        if (next) api.audio.star(); // preview only after opt-in
        renderPrefs();
      });
    }
    if (btnPrefSfxVol) {
      btnPrefSfxVol.addEventListener('click', () => {
        if (!api.audio || typeof api.audio.setVolume !== 'function') return;
        const steps = [0.3, 0.5, 0.7, 0.85, 1];
        const cur = api.audio.getVolume();
        const next = steps.find((v) => v > cur + 0.01) || steps[0];
        api.audio.setVolume(next, api.storage);
        // Adjusting volume is intent to hear it: unmute + preview,
        // otherwise the button cycles silently and looks broken.
        if (!api.audio.isEnabled()) api.audio.setEnabled(true, api.storage);
        api.audio.squeak();
        renderPrefs();
      });
    }
    if (btnPrefFinish) {
      btnPrefFinish.addEventListener('click', () => {
        const fin = window.PetApp.storybookFinish;
        if (!fin) return;
        fin.setMode(fin.nextMode(fin.currentMode()));
        api.audio.pop();
        renderPrefs();
      });
    }
    if (btnPrefDayNight) {
      btnPrefDayNight.addEventListener('click', () => {
        if (typeof api.setDayNightEnabled !== 'function') return;
        api.setDayNightEnabled(!api.getDayNightEnabled());
        api.audio.pop();
        renderPrefs();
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

    if (btnPrefLang) {
      btnPrefLang.addEventListener('click', () => {
        if (!window.PetApp.setUiLocale || !window.PetApp.getUiLocale) return;
        const cur = window.PetApp.getUiLocale();
        window.PetApp.setUiLocale(cur === 'zh' ? 'en' : (cur === 'en' ? 'de' : 'zh'));
        syncNavLabels();
        api.audio.pop();
        renderPrefs();
      });
    }
    if (btnPrefAnnounce) {
      btnPrefAnnounce.addEventListener('click', () => {
        if (!window.PetApp.setAnnounceEnabled || !window.PetApp.getAnnounceEnabled) return;
        window.PetApp.setAnnounceEnabled(!window.PetApp.getAnnounceEnabled());
        api.audio.pop();
        renderPrefs();
      });
    }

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
        hotReloadBtn.textContent = '有新版 · 立即更新';
      } else {
        hotReloadBtn.disabled = false;
        hotReloadBtn.classList.remove('update-ready');
        hotReloadBtn.textContent = '↻ 检查更新';
      }
    };

    const refreshShellStatus = () => {
      if (!(window.desktopPet && window.desktopPet.isElectron)) return;
      window.desktopPet.getShellInfo().then((info) => {
        if (!info) return;
        const modeText = info.mode === 'remote' ? '云端热更' : '本地离线';
        shellStatusEl.textContent = `外壳 v${info.shellVersion} · ${modeText}`;
      }).catch(() => {});
    };

    hotReloadBtn.addEventListener('click', async () => {
      const info = typeof api.getUpdateInfo === 'function' ? api.getUpdateInfo() : null;
      if (info && info.available && typeof api.applyUpdate === 'function') {
        api.applyUpdate(false);
        return;
      }
      // Electron: same hot-update path as the tray menu (main-process
      // loadPetUI), so toolbox and tray can never disagree on mode.
      if (window.desktopPet && window.desktopPet.isElectron &&
          typeof window.desktopPet.checkHotUpdate === 'function') {
        hotReloadBtn.disabled = true;
        hotReloadBtn.textContent = '↻ 检测中...';
        try {
          await window.desktopPet.checkHotUpdate();
        } catch (_) {}
        refreshShellStatus();
        renderUpdateBtn();
        return;
      }
      if (typeof api.checkForUpdate === 'function' && info && info.supported) {
        try {
          const res = await api.checkForUpdate(true);
          if (res && res.status === 'latest') {
            hotReloadBtn.textContent = '已是最新';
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

    refreshShellStatus();

    const unsubs = [];
    const collect = (fn) => { if (typeof fn === 'function') unsubs.push(fn); };
    collect(api.onScaleChanged(renderScale));
    collect(api.onPrefChanged(renderPrefs));
    if (api.onUpdateChanged) collect(api.onUpdateChanged(renderUpdateBtn));

    this.onShow = () => { renderWardrobe(); renderUpdateBtn(); refreshShellStatus(); };
    renderWardrobe();
    renderUpdateBtn();

    return () => {
      unsubs.forEach((u) => { try { u(); } catch (_) {} });
      if (navObserver) navObserver.disconnect();
      if (navAbort) navAbort.abort();
      cardMap.clear();
      thumbCache.clear();
    };
  }
});
