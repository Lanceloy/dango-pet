window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'wardrobe',
  tabLabel: '换装',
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

      <div id="acc-section">
        <div class="section-label"><span>当前角色配件</span></div>
        <div class="acc-grid" id="acc-grid"></div>

        <div id="acc-tune-box" class="acc-tune-box" style="display:none;">
          <div class="acc-tune-head">
            <div class="acc-tune-tabs">
              <button class="acc-tune-tab selected" id="tune-tab-shades" data-group="shades">墨镜对齐</button>
              <button class="acc-tune-tab" id="tune-tab-headgear" data-group="headgear">头饰对齐</button>
            </div>
            <button class="icon-btn" id="btn-tune-reset" title="恢复智能自动对齐">↺ 复位</button>
          </div>
          <div class="acc-tune-stage-wrap">
            <canvas id="acc-tune-canvas" class="acc-tune-canvas" width="108" height="108" title="直接点击或拖动到眼睛/帽顶位置即可精准对齐"></canvas>
            <div class="acc-tune-sliders">
              <div class="acc-tune-tip" id="acc-tune-tip">直接点击或拖动左图到眼睛位置</div>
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


      <div class="section-label"><span>宠物缩放大小</span><span id="scale-label">100%</span></div>
      <div class="preset-row" id="scale-row">
        <button class="preset-btn" data-scale="0.75">75%</button>
        <button class="preset-btn" data-scale="1">100%</button>
        <button class="preset-btn" data-scale="1.25">125%</button>
        <button class="preset-btn" data-scale="1.5">150%</button>
      </div>

      <div class="acc-grid" style="margin-bottom:8px;">
        <button class="acc-toggle" id="btn-pref-quiet" title="开启后宠物原地安静陪伴，不乱走、不主动弹窗">安静勿扰</button>
        <button class="acc-toggle" id="btn-pref-sfx" title="程序化像素音效，默认关；开启后互动/完成/落地有轻量像素声，安静勿扰时仍静音">像素音效: 关</button>
        <button class="acc-toggle" id="btn-pref-follow" title="默认关闭；开启后团子会走到光标附近待着，不遮挡点击位置">跟随光标: 关</button>
        <button class="acc-toggle" id="btn-pref-lang" title="切换界面语言（中文 / English / Deutsch），英文含台词与内容，德语含核心界面、商店/明信片/帮助中心、换装/设置/导入页与全内容台词">语言: 中文</button>
      </div>
      <details class="imp-advanced" id="wardrobe-advanced">
        <summary class="imp-advanced-summary">高级（偏好 / 契约 / 技能 / 存档 / Pro）</summary>
      <div id="settings-search-mount"></div>
      <div id="bond-section" class="bond-box" style="display:none;">
        <div class="bond-head">
          <span id="bond-title">心动契约 · Lv.1</span>
          <span id="bond-value">15 / 100</span>
        </div>
        <div class="bond-bar-track">
          <div class="bond-bar-fill" id="bond-bar-fill" style="width:15%;"></div>
        </div>
        <div class="bond-hint" id="bond-hint">单击 / 连点3次 / 摸头 / 投喂 / 右键互动可提升心动值</div>
      </div>

      <div id="skill-section" class="skill-box" style="display:none;">
        <div class="skill-head">
          <span>专属技能 · 十万伏特</span>
          <span id="skill-state-tag">待命</span>
        </div>
        <button class="px-btn thunder-btn" id="btn-thunderbolt-toggle" style="width:100%;">开启十万伏特（点哪电哪）</button>
        <div class="skill-hint">开启后左键点击或按住拖动屏幕任意位置放电，右键或按 ESC 退出</div>
      </div>

      <div class="section-label"><span>桌面体验偏好</span></div>
      <div class="acc-grid" style="margin-bottom:8px;">
        <button class="acc-toggle" id="btn-pref-shadow" title="开启或关闭脚底的柔和椭圆形阴影">脚底阴影</button>
        <button class="acc-toggle" id="btn-pref-chime" title="默认关闭；开启后每个整点敲小钟报时，安静勿扰时自动静音不补演">整点报时: 关</button>
        <button class="acc-toggle" id="btn-pref-volkeys" title="默认开启；按系统音量键时团子竖耳回应——只观察不拦截，系统音量照常（随全局输入反应开关）">音量键反应: 开</button>
        <button class="acc-toggle" id="btn-pref-globalinput" title="默认开启；团子数你打字/点击/滚轮的节奏跟着拍爪——永不读你按了哪个键（音量键除外，只为竖耳回应），本地处理，不联网不保存">全局输入反应: 开</button>
        <button class="acc-toggle" id="btn-pref-hook-replay" title="重看首次启动时那句全局输入反应说明（只计数、不读键位、本地处理）">重看输入反应说明</button>
        <button class="acc-toggle" id="btn-pref-autostart" title="默认关；开启后开机自动在桌面等你。托盘右键也能开关；安静在右键宠物，退出在右键和托盘里">开机自启: 关</button>
        <button class="acc-toggle" id="btn-pref-daynight" title="开启后工具箱与气泡随时间切换奶油纸昼色与夜巡蓝灯火色；关闭则常驻昼色">昼夜色温: 开</button>
        <button class="acc-toggle" id="btn-pref-season" title="四季环境粒子（春花瓣/夏萤火/秋落叶/冬雪）、节日小道具与夜间马灯；安静勿扰与减少动态效果时自动抑制">季节环境: 开</button>
        <button class="acc-toggle" id="btn-pref-weather" title="小镇天气：自动=按季节与日期本地推导（非实时天气、不联网），也可手动指定晴/多云/雨/雪">小镇天气: 自动</button>
        <button class="acc-toggle" id="btn-pref-seasonpick" title="季节：自动=按本地日期，也可手动锁定春/夏/秋/冬看对应环境">季节: 自动</button>
        <button class="acc-toggle" id="btn-pref-finish" title="角色本体绘本化：暖棕描边+水彩纸纹 / 贴纸白边 / 原像素，帽子尾环橘子识别不变">绘本描边: 绘本</button>
        <button class="acc-toggle" id="btn-pref-sfxvol" title="像素音效音量档位；开启音量键反应后系统音量键也会同步调整">音效音量: 70%</button>
        <button class="acc-toggle full-span" id="btn-pref-autoupd" title="后台每30分钟静默检测云端热更新；开启时会在你空闲时自动无感升级，关闭则仅弹条提醒">空闲自动热更: 开</button>
        <button class="acc-toggle" id="btn-pref-announce" title="开启后用 aria-live 播报宠物状态变化（心情/精力/亲密度/休息/任务提醒），默认关；安静勿扰时只播重要提醒">屏幕阅读器播报: 关</button>
      </div>
      <div id="cursor-diagnostics" style="font-size:11px;opacity:.75;margin:2px 0 8px;cursor:pointer;" title="点击刷新光标轮询自检">光标自检：点击刷新</div>

      <div id="settings-care-mount"></div>

      <div class="license-box" id="license-box">
        <div class="license-head">
          <span id="lic-badge">免费版</span>
          <button class="icon-btn" id="btn-toggle-lic">Pro 价值页</button>
        </div>
        <div class="license-form hidden" id="lic-form">
          <p class="lic-promise" id="lic-promise"></p>
          <div class="lic-compare">
            <div class="lic-col">
              <div class="lic-col-title">免费版</div>
              <ul class="lic-list" id="lic-free-list"></ul>
            </div>
            <div class="lic-col pro">
              <div class="lic-col-title">Pro</div>
              <ul class="lic-list" id="lic-pro-list"></ul>
            </div>
          </div>
          <div class="lic-price" id="lic-price"></div>
          <div class="lic-trial-row">
            <button class="px-btn" id="btn-lic-trial" type="button">免费试用 Pro 7 天</button>
            <span class="lic-trial-status" id="lic-trial-status" role="status"></span>
          </div>
          <div class="todo-input-row" style="margin:6px 0 4px;">
            <input type="text" class="px-input" id="lic-input" placeholder="粘贴 Pro 激活码（带空格也没关系）" autocomplete="off" spellcheck="false" aria-label="Pro 激活码" />
            <button class="px-btn primary" style="flex:0 0 auto;" id="btn-lic-activate">激活</button>
          </div>
          <div class="lic-device-row">
            <span>本机设备标识 <code id="lic-device">—</code></span>
            <button class="icon-btn" id="btn-lic-copy-device" type="button" title="复制设备标识，联系支持时用">复制</button>
          </div>
          <p class="lic-note">激活只联网校验激活码与设备标识；之后离线有 14 天宽限期，联网时自动复验。解绑后这台设备回到免费版，陪伴与已导入角色都不受影响。</p>
          <div class="imp-status" id="lic-msg" role="status" aria-live="polite"></div>
        </div>
      </div>

      <div class="shell-footer">
        <span id="shell-status" style="cursor:default;">浏览器预览模式</span>
        <button class="icon-btn" id="btn-hot-reload" style="display:none;">↻ 检查更新</button>
      </div>
      </details>
    `;

    // R21: settings search (top) + backup/shortcuts block (above Pro).
    // Optional host: if the module failed to load the wardrobe still works.
    if (window.PetApp.settingsCare) {
      window.PetApp.settingsCare.mountSearch(container.querySelector('#settings-search-mount'), api);
      window.PetApp.settingsCare.mountCare(container.querySelector('#settings-care-mount'), api);
    }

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
    const cursorDiagEl = container.querySelector('#cursor-diagnostics');
    const btnPrefAutoUpd = container.querySelector('#btn-pref-autoupd');
    const btnPrefDayNight = container.querySelector('#btn-pref-daynight');
    const btnPrefSeason = container.querySelector('#btn-pref-season');
    const btnPrefWeather = container.querySelector('#btn-pref-weather');
    const btnPrefSeasonPick = container.querySelector('#btn-pref-seasonpick');
    const btnPrefFinish = container.querySelector('#btn-pref-finish');
    const btnPrefSfx = container.querySelector('#btn-pref-sfx');
    const btnPrefSfxVol = container.querySelector('#btn-pref-sfxvol');
    const btnPrefLang = container.querySelector('#btn-pref-lang');
    const btnPrefAnnounce = container.querySelector('#btn-pref-announce');
    const shellStatusEl = container.querySelector('#shell-status');
    const hotReloadBtn = container.querySelector('#btn-hot-reload');

    const licBadge = container.querySelector('#lic-badge');
    const btnToggleLic = container.querySelector('#btn-toggle-lic');
    const licForm = container.querySelector('#lic-form');
    const licInput = container.querySelector('#lic-input');
    const btnLicActivate = container.querySelector('#btn-lic-activate');
    const licMsg = container.querySelector('#lic-msg');
    const licPromise = container.querySelector('#lic-promise');
    const licFreeList = container.querySelector('#lic-free-list');
    const licProList = container.querySelector('#lic-pro-list');
    const licPrice = container.querySelector('#lic-price');
    const btnLicTrial = container.querySelector('#btn-lic-trial');
    const licTrialStatus = container.querySelector('#lic-trial-status');
    const licDevice = container.querySelector('#lic-device');
    const btnLicCopyDevice = container.querySelector('#btn-lic-copy-device');
    let licDeactivateArmed = false;
    let licDeactivateTimer = null;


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
      clearTimeout(licDeactivateTimer);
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
      bondTitleEl.textContent = `心动契约 · ${info.title}`;
      bondValueEl.textContent = `${info.value} / ${info.max}`;
      const pct = info.max > 0 ? (info.value / info.max) * 100 : 0;
      bondBarFillEl.style.width = `${Math.max(4, Math.min(100, pct))}%`;
      if (info.level >= 3) {
        bondHintEl.textContent = '契约已达最高阶：解锁专属偏爱台词与高频魅惑互动！';
      } else {
        const need = Math.max(1, info.next - info.value);
        bondHintEl.textContent = `再提升 ${need} 点解锁下一阶段（连点3次有隐藏施法彩蛋）`;
      }
    };

    const renderThunderbolt = () => {
      const activeChar = api.getCharacter();
      if (activeChar && activeChar.hasThunderbolt && typeof api.getThunderboltMode === 'function') {
        const tbOn = api.getThunderboltMode();
        skillSectionEl.style.display = 'block';
        skillStateTagEl.textContent = tbOn ? '瞄准中' : '待命';
        btnThunderboltToggle.classList.toggle('active', tbOn);
        btnThunderboltToggle.textContent = tbOn
          ? '× 退出十万伏特瞄准模式'
          : '开启十万伏特（点哪电哪）';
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
      const commerce = window.PetApp.commerce || null;
      const trial = st.trial || { status: 'available', daysLeft: 0 };
      if (st.isPro) {
        licBadge.textContent = `Pro (${st.keyMask || '已激活'})`;
        btnToggleLic.textContent = licDeactivateArmed ? '再点一次确认解绑' : '解绑这台设备';
      } else if (trial.status === 'active') {
        licBadge.textContent = `Pro 试用中 · 还剩 ${trial.daysLeft} 天`;
        btnToggleLic.textContent = 'Pro 价值页';
      } else {
        licBadge.textContent = `免费版 (可导入 ${st.freeCustomCharLimit} 个)`;
        btnToggleLic.textContent = 'Pro 价值页';
      }
      // Value page content comes from commerce.js, the same catalog the
      // landing page mirrors — one fact source, no drifting promises.
      if (commerce && licFreeList && !licFreeList.dataset.built) {
        licFreeList.dataset.built = '1';
        licPromise.textContent = commerce.COMPANION_PROMISE.zh;
        commerce.FREE_FEATURES.forEach((f) => {
          const li = document.createElement('li');
          li.textContent = f.zh;
          licFreeList.appendChild(li);
        });
        commerce.PRO_FEATURES.forEach((f) => {
          const li = document.createElement('li');
          li.textContent = f.zh;
          licProList.appendChild(li);
        });
        licPrice.textContent = `${commerce.PRICING.rangeZh} · ${commerce.PRICING.pendingZh} · ${commerce.PRICING.purchaseZh}`;
      }
      if (licTrialStatus) {
        licTrialStatus.textContent = commerce
          ? commerce.trialStatusText(trial, 'zh')
          : '';
      }
      if (btnLicTrial) {
        const canTrial = !st.isPro && trial.status === 'available';
        btnLicTrial.disabled = !canTrial;
        btnLicTrial.textContent = st.isPro
          ? '已是 Pro'
          : trial.status === 'active'
            ? `试用中 · 还剩 ${trial.daysLeft} 天`
            : trial.status === 'expired'
              ? '试用已结束'
              : `免费试用 Pro ${commerce ? commerce.TRIAL_DAYS : 7} 天`;
      }
      if (licDevice) licDevice.textContent = st.deviceId || '—';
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
        btnPrefVolKeys.classList.toggle('on', isElectronShell && volOn);
        btnPrefVolKeys.disabled = !isElectronShell;
        btnPrefVolKeys.title = volErr || '默认开启；按系统音量键时团子竖耳回应——只观察不拦截，系统音量照常。像素音效已开启时，音量键还会同步调音效档位';
        setPrefLabel(btnPrefVolKeys, 'volume', !isElectronShell
          ? '音量键反应: 仅桌面'
          : (volOn ? '音量键反应: 开' : '音量键反应: 关'));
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
        btnPrefGlobalInput.title = giErr || '团子数你打字/点击/滚轮的节奏跟着拍爪——永不读你按了哪个键（音量键除外，只为竖耳回应），本地处理，不联网不保存';
        setPrefLabel(btnPrefGlobalInput, 'paw', !isElectronShell
          ? '全局输入反应: 仅桌面'
          : (!giOn ? '全局输入反应: 关'
            : (giAvail === false ? '全局输入反应: 不可用' : '全局输入反应: 开')));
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
      if (btnPrefDayNight) {
        const dnOn = typeof api.getDayNightEnabled === 'function' ? api.getDayNightEnabled() : true;
        btnPrefDayNight.classList.toggle('on', dnOn);
        setPrefLabel(btnPrefDayNight, 'sun', dnOn ? '昼夜色温: 开' : '昼夜色温: 关');
      }
      if (btnPrefSeason || btnPrefWeather || btnPrefSeasonPick) {
        const sp = typeof api.getSeasonEnvPrefs === 'function' ? api.getSeasonEnvPrefs() : null;
        const env = typeof api.getSeasonEnv === 'function' ? api.getSeasonEnv() : null;
        const SEASON_LABEL = { auto: '自动', spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
        const WEATHER_LABEL = { auto: '自动', clear: '晴', cloud: '多云', rain: '雨', snow: '雪' };
        if (btnPrefSeason) {
          const on = !sp || sp.enabled !== false;
          btnPrefSeason.classList.toggle('on', on);
          setPrefLabel(btnPrefSeason, 'leaf', on ? '季节环境: 开' : '季节环境: 关');
          if (env) {
            btnPrefSeason.title = '今日小镇：' + SEASON_LABEL[env.season] + '季 · ' +
              WEATHER_LABEL[env.weather] + (env.weatherManual ? '（手动）' : '（本地推导，非实时）') +
              (env.holiday ? ' · ' + env.holiday.name : '') +
              '；安静勿扰与减少动态效果时自动抑制';
          }
        }
        if (btnPrefWeather) {
          const w = sp ? sp.weather : 'auto';
          btnPrefWeather.classList.toggle('on', w !== 'auto');
          setPrefLabel(btnPrefWeather, 'weather', '小镇天气: ' + (WEATHER_LABEL[w] || '自动'));
        }
        if (btnPrefSeasonPick) {
          const sn = sp ? sp.season : 'auto';
          btnPrefSeasonPick.classList.toggle('on', sn !== 'auto');
          setPrefLabel(btnPrefSeasonPick, 'calendar', '季节: ' + (SEASON_LABEL[sn] || '自动'));
        }
      }
      if (btnPrefFinish) {
      const syncFinish = () => {
        const fin = window.PetApp.storybookFinish;
        const mode = fin ? fin.currentMode() : 'storybook';
        btnPrefFinish.classList.toggle('on', mode !== 'off');
        setPrefLabel(btnPrefFinish, 'palette', '绘本描边: ' + (fin ? fin.MODE_LABELS[mode] : '绘本描边'));
      };
      btnPrefFinish.addEventListener('click', () => {
        const fin = window.PetApp.storybookFinish;
        if (!fin) return;
        fin.setMode(fin.nextMode(fin.currentMode()));
        api.audio.pop();
        syncFinish();
      });
      syncFinish();
    }
    if (btnPrefAutoUpd) {
        btnPrefAutoUpd.classList.toggle('on', autoOn);
        setPrefLabel(btnPrefAutoUpd, 'refresh', autoOn
          ? '空闲自动热更: 开（后台静默同步）'
          : '空闲自动热更: 关（仅提示不自动刷新）');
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
          licMsg.textContent = `激活 Pro 即可永久解锁「${ch.name}」与无限角色导入！`;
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
          entry.badge.textContent = 'Pro 专属';
        } else if (ch.proOnly) {
          entry.badge.textContent = ' ' + (ch.badge || 'Pro');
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
          ? '直接点击或拖动左图到眼睛位置'
          : '直接点击或拖动左图到头顶/帽顶';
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
        if (api.audio.isEnabled()) api.audio.squeak();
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

    if (btnPrefSeason) {
      btnPrefSeason.addEventListener('click', () => {
        if (typeof api.setSeasonEnvPrefs !== 'function') return;
        api.setSeasonEnvPrefs({ enabled: !(api.getSeasonEnvPrefs().enabled !== false) });
        api.audio.pop();
        renderPrefs();
      });
    }
    if (btnPrefWeather) {
      btnPrefWeather.addEventListener('click', () => {
        if (typeof api.setSeasonEnvPrefs !== 'function') return;
        const order = ['auto', 'clear', 'cloud', 'rain', 'snow'];
        const cur = api.getSeasonEnvPrefs().weather;
        api.setSeasonEnvPrefs({ weather: order[(order.indexOf(cur) + 1) % order.length] });
        api.audio.pop();
        renderPrefs();
      });
    }
    if (btnPrefSeasonPick) {
      btnPrefSeasonPick.addEventListener('click', () => {
        if (typeof api.setSeasonEnvPrefs !== 'function') return;
        const order = ['auto', 'spring', 'summer', 'autumn', 'winter'];
        const cur = api.getSeasonEnvPrefs().season;
        api.setSeasonEnvPrefs({ season: order[(order.indexOf(cur) + 1) % order.length] });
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
        api.say(nextVal ? '已显示隐藏的个人角色' : '已重新隐藏个人角色', 2200, true);
        syncCharList();
      }
    });

    btnToggleLic.addEventListener('click', () => {
      if (!window.PetApp.license) return;
      if (window.PetApp.license.isPro()) {
        // Two-step:解绑 is destructive-ish (needs the key again to undo),
        // so the first click only arms it for a few seconds.
        if (!licDeactivateArmed) {
          licDeactivateArmed = true;
          licForm.classList.remove('hidden');
          licMsg.textContent = '解绑后这台设备回到免费版（陪伴与已导入角色不受影响）。再点一次「确认解绑」执行，几秒后自动取消。';
          licMsg.style.color = '';
          clearTimeout(licDeactivateTimer);
          licDeactivateTimer = setTimeout(() => {
            licDeactivateArmed = false;
            renderLicense();
          }, 5000);
          renderLicense();
          return;
        }
        clearTimeout(licDeactivateTimer);
        licDeactivateArmed = false;
        window.PetApp.license.deactivate();
        licMsg.textContent = '已解绑，回到免费版。激活码可以绑到另一台设备。';
        licMsg.style.color = '';
        renderWardrobe();
        return;
      }
      licForm.classList.toggle('hidden');
      renderLicense();
      if (!licForm.classList.contains('hidden')) licInput.focus();
    });

    if (btnLicTrial) {
      btnLicTrial.addEventListener('click', () => {
        if (!window.PetApp.license || typeof window.PetApp.license.startTrial !== 'function') return;
        const res = window.PetApp.license.startTrial();
        licMsg.textContent = res.message;
        licMsg.style.color = res.ok ? '#4d9a55' : '#d9383a';
        if (res.ok) {
          api.audio.happy();
          api.spawnParticles('star', 4);
          api.say('Pro 试用开启！7 天内随便多导入几只、导出宠物包分享', 3600, true);
        }
        renderWardrobe();
      });
    }

    if (btnLicCopyDevice) {
      btnLicCopyDevice.addEventListener('click', async () => {
        const id = licDevice ? licDevice.textContent : '';
        if (!id || id === '—') return;
        try {
          await navigator.clipboard.writeText(id);
          licMsg.textContent = '设备标识已复制，联系支持时发过去即可（它不是激活码，不用保密）。';
          licMsg.style.color = '';
        } catch (_) {
          licMsg.textContent = `复制失败，手动抄一下：${id}`;
          licMsg.style.color = '';
        }
      });
    }

    licInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        btnLicActivate.click();
      }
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
          api.say('Pro 已解锁！不限量导入与宠物包导出全部开放~', 3400, true);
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
    if (api.onAffectionChanged) collect(api.onAffectionChanged(renderBond));
    if (api.onThunderboltChanged) collect(api.onThunderboltChanged(renderThunderbolt));
    if (api.onUpdateChanged) collect(api.onUpdateChanged(renderUpdateBtn));
    if (window.PetApp.license) {
      collect(window.PetApp.license.onChange(() => {
        renderLicense();
        syncCharList();
      }));
    }

    this.onShow = () => { renderWardrobe(); renderUpdateBtn(); refreshShellStatus(); };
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
