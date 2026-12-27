window.PetApp = window.PetApp || {};

(function () {
  'use strict';

  // R8 post office tab: pet packs (export/import/share code), share
  // cards (3 sizes x postcard/wanted) and local GIF export. Everything
  // is synthesized on this machine — no upload anywhere. Pro boundary:
  // exporting a pack / share code is Pro (existing selling point);
  // installing packs, authoring lines for your own pet, share cards
  // and GIFs are free.

  const MAX_PACK_FILE_BYTES = 4 * 1024 * 1024;
  const MAX_DATA_URL_LEN = 3 * 1024 * 1024;
  const MAX_IMAGE_DIM = 8192;
  const MAX_IMAGE_PIXELS = 25000000;
  const MAX_CUSTOM_STORAGE_BYTES = 12 * 1024 * 1024;
  const GIF_WIDTH = 480;
  const GIF_HEIGHT = 300;
  const GIF_FPS = 15;
  const GIF_SECONDS = 3;

  const GIF_ACTIONS = [
    { id: 'salute', label: '敬礼打招呼', state: 'salute' },
    { id: 'walk', label: '散步巡逻', state: 'walk' },
    { id: 'petted', label: '摸头开心', state: 'petted' },
    { id: 'nap', label: '打盹小睡', state: 'nap' }
  ];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function builtinPools() {
    const pools = window.PetApp.dialoguePools;
    if (pools && pools.packs && pools.packs.neutral && pools.packs.neutral.scenes) {
      return Object.keys(pools.packs.neutral.scenes);
    }
    return [];
  }

  // Identity-layer gate: paid Pro or an active trial. Companionship
  // features (postcards, GIF, importing) never consult this.
  function isPro() {
    const lic = window.PetApp.license;
    if (!lic) return false;
    return typeof lic.hasProAccess === 'function' ? lic.hasProAccess() : lic.isPro();
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    if (a.parentNode) a.parentNode.removeChild(a);
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1500);
  }

  function safeFileBase(name, fallback) {
    const clean = String(name || '').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 30);
    return clean || fallback;
  }

  window.PetApp.tools.register({
    id: 'post-office',
    tabLabel: '邮局',
    order: 10, // R12: unique tab order (was duplicate/colliding)

    mount(body, api) {
      let unmounted = false;
      let feedbackTimer = null;
      let pendingPack = null; // validated pack awaiting install confirm
      let gifBusy = false;
      let gifCancel = false;
      let gifPreviewUrl = null; // R25 revoked on next generation
      let cardState = {
        size: 'xhs',
        style: 'postcard',
        theme: 'day',
        caption: '',
        reason: '',
        stamp: '',
        bounty: 25
      };
      const shareCard = window.PetApp.shareCard;
      const petPack = window.PetApp.petPack;
      // R28: canvas text follows the UI locale (the DOM translation
      // layer cannot reach canvas glyphs). Read live at render time so
      // save/copy always match the current language; onShow refreshes
      // the previews after a language switch.
      const uiLocale = () => (typeof window.PetApp.getUiLocale === 'function'
        ? window.PetApp.getUiLocale() : 'zh');
      const cardPresets = () => (shareCard && typeof shareCard.presetsFor === 'function'
        ? shareCard.presetsFor(uiLocale())
        : { captions: shareCard.CAPTION_PRESETS, reasons: shareCard.WANTED_REASONS,
            stamps: shareCard.WANTED_STAMPS });
      if (shareCard) {
        const presets = cardPresets();
        cardState.caption = presets.captions[0];
        cardState.reason = presets.reasons[1];
        cardState.stamp = presets.stamps[0];
      }

      const root = el('div', 'post-root');
      body.textContent = '';
      body.appendChild(root);

      const hasPackApi = () => Boolean(api &&
        typeof api.getPackSnapshot === 'function' &&
        typeof api.installPack === 'function');

      function showFeedback(text, isError) {
        clearTimeout(feedbackTimer);
        const node = root.querySelector('.post-feedback');
        if (!node) return;
        node.textContent = text || '';
        node.classList.toggle('is-visible', Boolean(text));
        node.classList.toggle('is-error', Boolean(text && isError));
        if (text) {
          feedbackTimer = setTimeout(() => {
            node.textContent = '';
            node.classList.remove('is-visible', 'is-error');
          }, 5200);
        }
      }

      // ---------- pet drawing for cards / GIF ----------
      function drawPetAt(ctx, charDef, cx, groundY, targetH, state, animTime, dir, squashY) {
        const renderer = window.PetApp.spriteRenderer;
        if (!renderer || !charDef) return;
        const baseSize = Math.max(16, renderer.getDisplaySize(charDef, 1));
        const userScale = Math.min(10, Math.max(0.2, targetH / baseSize));
        const sy = squashY || 1;
        const petLike = {
          x: cx,
          y: groundY,
          dir: dir || 1,
          squashX: 1 + (1 - sy) * 0.7,
          squashY: sy,
          animTime: animTime || 0,
          state: state || 'idle',
          pose: null,
          isBlinking: false,
          blink01: 0,
          hatLagY: 0,
          targetFood: null,
          spatialKind: null,
          renderRot: 0
        };
        renderer.drawCharacter(ctx, charDef, petLike, {
          userScale,
          isFocus: false,
          accessories: typeof api.getAccessories === 'function' ? api.getAccessories() : {},
          accessoryAdjust: typeof api.getAccessoryAdjust === 'function'
            ? api.getAccessoryAdjust(charDef.id) : null,
          thunderboltReady: false,
          reducedMotion: false
        });
      }

      function activeChar() {
        return typeof api.getCharacter === 'function' ? api.getCharacter() : null;
      }

      function dateKey() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      }

      // ---------- share card ----------
      function renderCardCanvas() {
        if (!shareCard) return null;
        const charDef = activeChar();
        if (!charDef) return null;
        const size = shareCard.SIZES[cardState.size];
        const canvas = document.createElement('canvas');
        canvas.width = size.width;
        canvas.height = size.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        shareCard.drawShareCard(ctx, {
          size: cardState.size,
          style: cardState.style,
          theme: cardState.theme,
          locale: uiLocale(),
          petName: charDef.name,
          caption: cardState.caption,
          reason: cardState.reason,
          bountyMinutes: cardState.bounty,
          stampText: cardState.stamp,
          dateKey: dateKey(),
          openDays: typeof api.getOpenDays === 'function' ? api.getOpenDays() : 0
        }, (c, cx, groundY, targetH) => {
          drawPetAt(c, charDef, cx, groundY, targetH, 'salute', 0.6, 1, 1);
        });
        return canvas;
      }

      function refreshCardPreview() {
        const preview = root.querySelector('.post-card-preview');
        if (!preview) return;
        const canvas = renderCardCanvas();
        if (!canvas) {
          preview.textContent = '分享卡暂不可用（资源未加载）';
          return;
        }
        preview.textContent = '';
        canvas.className = 'post-card-canvas';
        preview.appendChild(canvas);
      }

      async function saveCard(copyOnly) {
        const canvas = renderCardCanvas();
        if (!canvas) {
          showFeedback('分享卡生成失败，请稍后重试', true);
          return;
        }
        try {
          const blob = await new Promise((resolve, reject) => {
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob null'))), 'image/png');
          });
          if (copyOnly && navigator.clipboard &&
              typeof navigator.clipboard.write === 'function' &&
              typeof window.ClipboardItem === 'function') {
            try {
              await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
              showFeedback('明信片已复制，去粘贴分享吧');
              return;
            } catch (_) { /* fall through to download */ }
          }
          const name = 'dango-' + (cardState.style === 'wanted' ? 'wanted' : 'postcard') +
            '-' + cardState.size + '-' + dateKey() + '.png';
          downloadBlob(blob, name);
          showFeedback('明信片已保存（' + name + '）');
        } catch (_) {
          showFeedback('分享卡生成失败：当前图片受安全限制无法导出', true);
        }
      }

      // ---------- R19 weekly report ----------
      function renderWeeklyCanvas() {
        const journalApi = window.PetApp.townJournal;
        if (!shareCard || typeof shareCard.drawWeeklyReport !== 'function' || !journalApi) return null;
        const charDef = activeChar();
        if (!charDef) return null;
        let snap = null;
        try { snap = api.town && api.town.getSnapshot(); } catch (_) { snap = null; }
        const summary = journalApi.weekSummary(snap && snap.journal, dateKey(), uiLocale());
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1440;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        shareCard.drawWeeklyReport(ctx, {
          theme: cardState.theme,
          locale: uiLocale(),
          petName: charDef.name,
          headline: summary.headline,
          weekStart: summary.weekStart,
          weekEnd: summary.weekEnd,
          totals: summary.totals,
          days: summary.days,
          activeDays: summary.activeDays,
          focusDelta: summary.focusDelta,
          openDays: typeof api.getOpenDays === 'function' ? api.getOpenDays() : 0
        }, (c, cx, groundY, targetH) => {
          drawPetAt(c, charDef, cx, groundY, targetH, 'salute', 0.6, 1, 1);
        });
        return canvas;
      }

      function refreshWeeklyPreview() {
        const preview = root.querySelector('.post-weekly-preview');
        if (!preview) return;
        const canvas = renderWeeklyCanvas();
        if (!canvas) {
          preview.textContent = '周报暂不可用（资源未加载）';
          return;
        }
        preview.textContent = '';
        canvas.className = 'post-card-canvas';
        preview.appendChild(canvas);
      }

      async function saveWeekly(copyOnly) {
        const canvas = renderWeeklyCanvas();
        if (!canvas) {
          showFeedback('周报生成失败，请稍后重试', true);
          return;
        }
        try {
          const blob = await new Promise((resolve, reject) => {
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob null'))), 'image/png');
          });
          if (copyOnly && navigator.clipboard &&
              typeof navigator.clipboard.write === 'function' &&
              typeof window.ClipboardItem === 'function') {
            try {
              await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
              showFeedback('小镇周报已复制，去粘贴分享吧');
              return;
            } catch (_) { /* fall through to download */ }
          }
          const name = 'dango-weekly-' + dateKey() + '.png';
          downloadBlob(blob, name);
          showFeedback('小镇周报已保存（' + name + '）');
        } catch (_) {
          showFeedback('周报生成失败：当前图片受安全限制无法导出', true);
        }
      }

      // ---------- GIF ----------
      async function generateGif(actionId) {
        if (gifBusy) return;
        const gifEncoder = window.PetApp.gifEncoder;
        const charDef = activeChar();
        if (!gifEncoder || !shareCard || !charDef) {
          showFeedback('动图功能暂不可用（资源未加载）', true);
          return;
        }
        const action = GIF_ACTIONS.find((a) => a.id === actionId) || GIF_ACTIONS[0];
        gifBusy = true;
        gifCancel = false;
        const progressEl = root.querySelector('.post-gif-progress');
        const previewEl = root.querySelector('.post-gif-preview');
        try {
          const frameCount = GIF_FPS * GIF_SECONDS;
          const frames = [];
          const canvas = document.createElement('canvas');
          canvas.width = GIF_WIDTH;
          canvas.height = GIF_HEIGHT;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          for (let i = 0; i < frameCount; i++) {
            if (gifCancel) throw new Error('cancelled');
            const t = i / GIF_FPS;
            const stage = shareCard.paintStage(ctx, 0, 0, GIF_WIDTH, GIF_HEIGHT, cardState.theme);
            let cx = GIF_WIDTH / 2;
            let dir = 1;
            let squashY = 1;
            if (action.id === 'walk') {
              const phase = (t % 3) / 3; // out and back
              const tri = phase < 0.5 ? phase * 2 : 2 - phase * 2;
              cx = GIF_WIDTH * (0.22 + 0.56 * tri);
              dir = phase < 0.5 ? 1 : -1;
            } else if (action.id === 'salute' || action.id === 'petted') {
              squashY = 1 + Math.sin(t * Math.PI * 2) * 0.045;
            }
            drawPetAt(ctx, charDef, cx, stage.groundY, GIF_HEIGHT * 0.62,
              action.state, t, dir, squashY);
            if (action.id === 'petted') {
              ctx.save();
              ctx.fillStyle = '#B5543F';
              for (let hIdx = 0; hIdx < 3; hIdx++) {
                const hx = cx + Math.sin(t * 3 + hIdx * 2.1) * 46;
                const hy = stage.groundY - GIF_HEIGHT * 0.62 - 14 -
                  ((t * 34 + hIdx * 26) % 52);
                ctx.beginPath();
                ctx.arc(hx - 5, hy, 6, 0, Math.PI * 2);
                ctx.arc(hx + 5, hy, 6, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(hx - 10, hy + 3);
                ctx.lineTo(hx + 10, hy + 3);
                ctx.lineTo(hx, hy + 16);
                ctx.closePath();
                ctx.fill();
              }
              ctx.restore();
            }
            frames.push(ctx.getImageData(0, 0, GIF_WIDTH, GIF_HEIGHT).data);
            if (progressEl) progressEl.textContent = '合成帧 ' + (i + 1) + ' / ' + frameCount + '…';
            if (i % 6 === 5) await new Promise((r) => setTimeout(r, 0));
          }
          const bytes = await gifEncoder.encodeGifChunked({
            width: GIF_WIDTH,
            height: GIF_HEIGHT,
            frames,
            delayCs: Math.round(100 / GIF_FPS),
            loop: 0
          }, (done, total) => {
            if (progressEl) progressEl.textContent = '编码动图 ' + done + ' / ' + total + '…';
            return !gifCancel;
          });
          const blob = new Blob([bytes], { type: 'image/gif' });
          if (gifPreviewUrl) { try { URL.revokeObjectURL(gifPreviewUrl); } catch (_) {} }
          const url = URL.createObjectURL(blob);
          gifPreviewUrl = url;
          if (previewEl) {
            previewEl.textContent = '';
            const img = el('img', 'post-gif-img');
            img.src = url;
            img.alt = '生成的宠物动图预览';
            previewEl.appendChild(img);
            const saveBtn = el('button', 'px-btn primary', '保存动图');
            saveBtn.type = 'button';
            saveBtn.addEventListener('click', () => {
              downloadBlob(blob, 'dango-' + action.id + '-' + dateKey() + '.gif');
              showFeedback('动图已保存（' + Math.round(bytes.length / 1024) + 'KB）');
            });
            previewEl.appendChild(saveBtn);
          }
          if (progressEl) {
            progressEl.textContent = '动图合成完成 · 480px · 15fps · ' +
              Math.round(bytes.length / 1024) + ' KB（本地合成，零上传）';
          }
        } catch (err) {
          if (progressEl) progressEl.textContent = '';
          if (err && err.message === 'cancelled') showFeedback('已取消动图合成');
          else showFeedback('动图合成失败，请稍后重试', true);
        } finally {
          gifBusy = false;
          refreshGifButtons();
        }
      }

      function refreshGifButtons() {
        root.querySelectorAll('.post-gif-action').forEach((btn) => {
          btn.disabled = gifBusy;
        });
        const cancelBtn = root.querySelector('.post-gif-cancel');
        if (cancelBtn) cancelBtn.style.display = gifBusy ? '' : 'none';
      }

      // ---------- pack character persist (mirrors importer pipeline) ----------
      function normalizeImage(img, maxDim) {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const ratio = Math.min(1, maxDim / w, maxDim / h);
        const nw = Math.max(1, Math.round(w * ratio));
        const nh = Math.max(1, Math.round(h * ratio));
        const c = document.createElement('canvas');
        c.width = nw;
        c.height = nh;
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = true;
        g.drawImage(img, 0, 0, nw, nh);
        return c;
      }

      function generateCustomId() {
        const rand = Math.random().toString(36).slice(2, 10);
        return 'custom-' + Date.now().toString(36) + '-' + rand;
      }

      // Decode + normalize + re-encode the pack's sheet (never persist
      // the embedded image as-is), then register + store the character.
      // Resolves { ok, characterId } or { ok:false, error }.
      function persistPackCharacter(rawChar) {
        return new Promise((resolve) => {
          const rawSheet = rawChar && typeof rawChar.sheetDataUrl === 'string'
            ? rawChar.sheetDataUrl : '';
          if (!rawSheet) {
            resolve({ ok: false, error: '宠物包缺少角色图片' });
            return;
          }
          const img = new Image();
          img.onerror = () => resolve({ ok: false, error: '宠物包图片无法解码，已拒绝导入' });
          img.onload = () => {
            try {
              if (img.naturalWidth <= 0 || img.naturalHeight <= 0 ||
                  img.naturalWidth > MAX_IMAGE_DIM || img.naturalHeight > MAX_IMAGE_DIM ||
                  img.naturalWidth * img.naturalHeight > MAX_IMAGE_PIXELS) {
                resolve({ ok: false, error: '角色图片分辨率过高，已拒绝导入' });
                return;
              }
              let normalizedUrl = normalizeImage(img, 1280).toDataURL('image/png');
              if (normalizedUrl.length > MAX_DATA_URL_LEN) {
                normalizedUrl = normalizeImage(img, 768).toDataURL('image/png');
              }
              if (normalizedUrl.length > MAX_DATA_URL_LEN) {
                resolve({ ok: false, error: '角色图片处理后超过 3MB 上限' });
                return;
              }
              const normImg = new Image();
              normImg.onerror = () => resolve({ ok: false, error: '角色图片预处理失败' });
              normImg.onload = () => {
                const cols = Math.max(1, Math.min(24, Math.floor(Number(rawChar.cols)) || 1));
                const rows = Math.max(1, Math.min(16, Math.floor(Number(rawChar.rows)) || 1));
                const fw = Math.max(8, Math.floor(normImg.naturalWidth / cols));
                const fh = Math.max(8, Math.floor(normImg.naturalHeight / rows));
                const prevFw = Math.max(8, Math.floor(Number(rawChar.frameWidth)) || fw);
                const prevScale = Number(rawChar.baseScale);
                const rescaled = Number.isFinite(prevScale) && prevScale > 0
                  ? prevScale * (prevFw / fw)
                  : Number((160 / Math.max(fw, fh)).toFixed(3));
                const candidate = Object.assign({}, rawChar, {
                  id: generateCustomId(),
                  sheetDataUrl: normalizedUrl,
                  frameWidth: fw,
                  frameHeight: fh,
                  baseScale: Number(rescaled.toFixed(3))
                });
                const check = window.PetApp.characters.sanitizeCustomChar(candidate);
                if (!check.ok) {
                  resolve({ ok: false, error: '角色数据校验失败：' + check.error });
                  return;
                }
                const clean = check.value;
                const saved = api.storage.get('customCharacters', []);
                const list = Array.isArray(saved) ? saved.slice() : [];
                if (window.PetApp.license) {
                  const gate = window.PetApp.license.canAddCustomCharacter(list.length);
                  if (!gate.allowed) {
                    resolve({ ok: false, error: gate.reason });
                    return;
                  }
                }
                const nextList = list.concat([clean]);
                if (JSON.stringify(nextList).length > MAX_CUSTOM_STORAGE_BYTES) {
                  resolve({ ok: false, error: '自定义角色存储已达上限（12MB）' });
                  return;
                }
                try {
                  window.PetApp.characters.registerCustom(clean);
                } catch (err) {
                  resolve({ ok: false, error: '角色注册失败：' + (err.message || '数据无效') });
                  return;
                }
                api.storage.set('customCharacters', nextList);
                if (typeof api.storage.flush === 'function') api.storage.flush();
                resolve({ ok: true, characterId: clean.id, name: clean.name });
              };
              normImg.src = normalizedUrl;
            } catch (_) {
              resolve({ ok: false, error: '角色图片处理异常' });
            }
          };
          img.src = rawSheet;
        });
      }

      async function installPendingPack() {
        if (!pendingPack) return;
        const pack = pendingPack;
        pendingPack = null;
        renderPendingPack();
        let characterId = null;
        if (pack.character) {
          const res = await persistPackCharacter(pack.character);
          if (!res.ok) {
            showFeedback(res.error, true);
            return;
          }
          characterId = res.characterId;
        } else {
          const charDef = activeChar();
          characterId = charDef ? charDef.id : null;
        }
        if (pack.dialogues || pack.behaviors) {
          const installed = api.installPack(pack, characterId);
          if (!installed.ok) {
            showFeedback('宠物包安装失败（' + installed.reason + '），角色已保存', true);
            if (characterId) api.setCharacter(characterId);
            return;
          }
        }
        if (characterId) api.setCharacter(characterId);
        showFeedback(' 「' + pack.manifest.name + '」已安装并启用');
        api.say('新包裹到啦，我学会新台词了！', 3000, true);
        renderPackList();
        refreshAuthoring();
      }

      function previewPack(res) {
        if (!res.valid) {
          showFeedback('宠物包无效：' + ((res.errors[0] && res.errors[0].message) || '校验失败'), true);
          return;
        }
        pendingPack = res.pack;
        renderPendingPack(res.warnings || []);
      }

      function renderPendingPack(warnings) {
        const box = root.querySelector('.post-pending');
        if (!box) return;
        box.textContent = '';
        if (!pendingPack) {
          box.style.display = 'none';
          return;
        }
        box.style.display = '';
        const stats = petPack.packStats(pendingPack);
        const m = pendingPack.manifest;
        box.appendChild(el('div', 'post-card-title', '待安装：' + m.name));
        const meta = [
          m.author ? '作者 ' + m.author : '',
          '版本 ' + m.version,
          stats.hasCharacter ? '含角色「' + stats.characterName + '」' : '无角色图（装到当前伙伴身上）',
          stats.lineCount ? '台词 ' + stats.lineCount + ' 句 / ' + stats.sceneCount + ' 个场景' : '',
          stats.behaviorCount ? '行为 ' + stats.behaviorCount + ' 条' : ''
        ].filter(Boolean).join(' · ');
        box.appendChild(el('div', 'post-hint', meta));
        if (m.description) box.appendChild(el('div', 'post-hint', m.description));
        box.appendChild(el('div', 'post-hint',
          '安全说明：第三方行为不能抢最高优先级（P0/P1.5 已拦截），冷却与每日次数有上限；台词只会以气泡展示，不执行任何代码。'));
        (warnings || []).slice(0, 3).forEach((w) => {
          box.appendChild(el('div', 'post-hint post-warn', ' ' + w.message));
        });
        const row = el('div', 'btn-row');
        const confirmBtn = el('button', 'px-btn primary', '确认安装');
        confirmBtn.type = 'button';
        confirmBtn.addEventListener('click', installPendingPack);
        const cancelBtn = el('button', 'px-btn', '先不装');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          pendingPack = null;
          renderPendingPack();
        });
        row.appendChild(confirmBtn);
        row.appendChild(cancelBtn);
        box.appendChild(row);
      }

      // ---------- export helpers (Pro) ----------
      function requirePro(actionLabel) {
        if (isPro()) return true;
        showFeedback(' ' + actionLabel + '为 Pro 功能（可在「换装」页免费试用 7 天或激活）', true);
        return false;
      }

      function exportPackFile(pack) {
        const blob = new Blob([JSON.stringify(pack)], { type: 'application/json' });
        downloadBlob(blob, safeFileBase(pack.manifest.name, 'dango-pack') + '.dangochar.json');
        showFeedback('宠物包已导出，发给朋友在邮局导入即可');
      }

      async function copyShareCode(pack) {
        try {
          const res = await petPack.encodeShareCode(pack);
          if (res.tooLarge) {
            showFeedback('这个包带图片，分享码太长（' + res.chars + ' 字符），请改用导出文件', true);
            return;
          }
          const codeEl = root.querySelector('.post-code-out');
          if (codeEl) {
            codeEl.value = res.code;
            codeEl.style.display = '';
            codeEl.select();
            if (typeof codeEl.scrollIntoView === 'function') {
              codeEl.scrollIntoView({ block: 'nearest' });
            }
          }
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(res.code);
            showFeedback('分享码已复制（' + res.chars + '字符，本地编码无服务器）');
          } else {
            showFeedback('分享码已生成，手动复制下方文本');
          }
        } catch (_) {
          showFeedback('分享码生成失败，请改用导出文件', true);
        }
      }

      function packFromRecord(packId) {
        const rec = typeof api.getPackRecord === 'function' ? api.getPackRecord(packId) : null;
        if (!rec) return null;
        let character = null;
        if (rec.characterId) {
          const saved = api.storage.get('customCharacters', []);
          const found = Array.isArray(saved)
            ? saved.find((c) => c && c.id === rec.characterId) : null;
          if (found) character = found;
        }
        return petPack.buildPack({
          manifest: rec.manifest,
          character,
          dialogues: rec.dialogues,
          behaviors: rec.behaviors
        });
      }

      // ---------- installed pack list ----------
      function renderPackList() {
        const box = root.querySelector('.post-pack-list');
        if (!box) return;
        box.textContent = '';
        if (!hasPackApi()) {
          box.appendChild(el('div', 'post-hint', '宠物包暂不可用（需要新版资源）'));
          return;
        }
        const snap = api.getPackSnapshot();
        if (!snap.packs.length) {
          box.appendChild(window.PetApp.guideUi
            ? window.PetApp.guideUi.emptyState('postPacks')
            : el('div', 'post-hint', '还没有安装宠物包。给当前伙伴写几句台词，或导入朋友分享的包。'));
          return;
        }
        snap.packs.forEach((pack) => {
          const item = el('div', 'post-pack-item');
          const head = el('div', 'post-pack-head');
          head.appendChild(el('span', 'post-pack-name', pack.manifest.name));
          head.appendChild(el('span', 'post-pack-badge' + (pack.enabled ? ' is-on' : ''),
            pack.enabled ? '启用中' : '已停用'));
          item.appendChild(head);
          const charDef = pack.characterId && window.PetApp.characters
            ? window.PetApp.characters.get(pack.characterId, true) : null;
          item.appendChild(el('div', 'post-hint', [
            charDef ? '绑定「' + charDef.name + '」' : (pack.characterId ? '绑定角色已删除' : '未绑定角色'),
            pack.lineCount ? '台词 ' + pack.lineCount + ' 句' : '',
            pack.behaviorCount ? '行为 ' + pack.behaviorCount + ' 条' : ''
          ].filter(Boolean).join(' · ')));
          const row = el('div', 'btn-row post-pack-actions');
          const toggleBtn = el('button', 'px-btn', pack.enabled ? '停用' : '启用');
          toggleBtn.type = 'button';
          toggleBtn.addEventListener('click', () => {
            const res = api.setPackEnabled(pack.packId, !pack.enabled);
            if (res.ok) {
              showFeedback(pack.enabled ? '已停用「' + pack.manifest.name + '」'
                : '已启用「' + pack.manifest.name + '」');
              renderPackList();
            }
          });
          const exportBtn = el('button', 'px-btn', '导出');
          exportBtn.type = 'button';
          exportBtn.addEventListener('click', () => {
            if (!requirePro('导出宠物包')) return;
            const full = packFromRecord(pack.packId);
            if (full) exportPackFile(full);
          });
          const codeBtn = el('button', 'px-btn', '分享码');
          codeBtn.type = 'button';
          codeBtn.addEventListener('click', () => {
            if (!requirePro('生成分享码')) return;
            const full = packFromRecord(pack.packId);
            if (full) copyShareCode(full);
          });
          const removeBtn = el('button', 'px-btn', '卸载');
          removeBtn.type = 'button';
          removeBtn.addEventListener('click', () => {
            if (removeBtn.dataset.confirm !== '1') {
              removeBtn.dataset.confirm = '1';
              removeBtn.textContent = '确认卸载？';
              setTimeout(() => {
                removeBtn.dataset.confirm = '';
                removeBtn.textContent = '卸载';
              }, 3000);
              return;
            }
            const res = api.uninstallPack(pack.packId);
            if (res.ok) {
              showFeedback('已卸载「' + pack.manifest.name + '」（角色本身保留，在换装页删除）');
              renderPackList();
              refreshAuthoring();
            }
          });
          row.appendChild(toggleBtn);
          row.appendChild(exportBtn);
          row.appendChild(codeBtn);
          row.appendChild(removeBtn);
          item.appendChild(row);
          box.appendChild(item);
        });
      }

      // ---------- authoring ----------
      function currentPackForActiveChar() {
        if (!hasPackApi()) return null;
        const charDef = activeChar();
        if (!charDef) return null;
        const snap = api.getPackSnapshot();
        const found = snap.packs.find((p) => p.characterId === charDef.id && p.enabled) ||
          snap.packs.find((p) => p.characterId === charDef.id);
        return found || null;
      }

      function refreshAuthoring() {
        const titleEl = root.querySelector('.post-author-title');
        const charDef = activeChar();
        if (titleEl) {
          titleEl.textContent = '给「' + (charDef ? charDef.name : '当前伙伴') + '」写台词包';
        }
        const existing = currentPackForActiveChar();
        const nameEl = root.querySelector('.post-pack-name-input');
        if (nameEl && existing && !nameEl.value) nameEl.value = existing.manifest.name;
        if (existing && typeof api.getPackRecord === 'function') {
          const rec = api.getPackRecord(existing.packId);
          if (rec && rec.dialogues && rec.dialogues.scenes) {
            petPack.STARTER_SCENES.forEach((scene) => {
              const area = root.querySelector('.post-scene-' + scene.id);
              const lines = rec.dialogues.scenes[scene.id];
              if (area && Array.isArray(lines) && !area.value) {
                area.value = lines.map((l) => l.text).join('\n');
              }
            });
          }
        }
      }

      function collectAuthoredPack() {
        const charDef = activeChar();
        const sceneLines = {};
        petPack.STARTER_SCENES.forEach((scene) => {
          const area = root.querySelector('.post-scene-' + scene.id);
          sceneLines[scene.id] = area
            ? area.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
            : [];
        });
        const dialogues = petPack.starterDialogues(sceneLines);
        if (!dialogues) return null;
        const nameEl = root.querySelector('.post-pack-name-input');
        const authorEl = root.querySelector('.post-pack-author-input');
        const existing = currentPackForActiveChar();
        return petPack.buildPack({
          manifest: {
            packId: existing ? existing.packId : undefined,
            name: (nameEl && nameEl.value.trim()) ||
              ((charDef ? charDef.name : '伙伴') + '的台词包'),
            author: authorEl ? authorEl.value.trim() : '',
            description: '在团子邮局手写的台词包'
          },
          character: null,
          dialogues
        });
      }

      // ---------- build UI ----------
      function segmented(options, current, onPick, className) {
        const wrap = el('div', 'post-seg ' + (className || ''));
        options.forEach((opt) => {
          const btn = el('button', 'post-seg-btn' + (opt.id === current ? ' active' : ''), opt.label);
          btn.type = 'button';
          btn.dataset.value = opt.id;
          btn.addEventListener('click', () => {
            wrap.querySelectorAll('.post-seg-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            onPick(opt.id);
          });
          wrap.appendChild(btn);
        });
        return wrap;
      }

      function build() {
        root.textContent = '';

        const poster = el('div', 'post-poster');
        poster.appendChild(el('div', 'post-poster-kicker', 'DANGO POST OFFICE'));
        poster.appendChild(el('div', 'post-poster-title', '团子邮局'));
        poster.appendChild(el('div', 'post-poster-sub', '寄明信片、寄动图、寄宠物包 — 全部本地合成，零上传'));
        root.appendChild(poster);

        const feedback = el('div', 'post-feedback');
        feedback.setAttribute('aria-live', 'polite');
        root.appendChild(feedback);

        // --- share card card ---
        const cardBox = el('div', 'post-card');
        cardBox.appendChild(el('div', 'post-card-title', '寄一张明信片（免费）'));
        if (shareCard) {
          cardBox.appendChild(segmented(
            Object.values(shareCard.SIZES).map((s) => ({ id: s.id, label: s.label })),
            cardState.size,
            (id) => { cardState.size = id; refreshCardPreview(); }
          ));
          cardBox.appendChild(segmented(
            [{ id: 'postcard', label: '小镇明信片' }, { id: 'wanted', label: '西部通缉令' }],
            cardState.style,
            (id) => {
              cardState.style = id;
              const wantedBox = root.querySelector('.post-wanted-fields');
              if (wantedBox) wantedBox.style.display = id === 'wanted' ? '' : 'none';
              refreshCardPreview();
            }
          ));
          cardBox.appendChild(segmented(
            [{ id: 'day', label: '晴日' }, { id: 'night', label: '夜巡' }],
            cardState.theme,
            (id) => { cardState.theme = id; refreshCardPreview(); refreshWeeklyPreview(); }
          ));
          const captionRow = el('div', 'post-field-row');
          const captionSel = el('select', 'px-select post-caption-preset');
          cardPresets().captions.forEach((preset) => {
            const opt = el('option', '', preset);
            opt.value = preset;
            captionSel.appendChild(opt);
          });
          captionSel.addEventListener('change', () => {
            cardState.caption = captionSel.value;
            const input = root.querySelector('.post-caption-input');
            if (input) input.value = captionSel.value;
            refreshCardPreview();
          });
          const captionInput = el('input', 'px-input post-caption-input');
          captionInput.type = 'text';
          captionInput.maxLength = uiLocale() === 'zh' ? 36 : 72;
          captionInput.value = cardState.caption;
          captionInput.placeholder = '配文（最多 36 字）';
          let captionTimer = null;
          captionInput.addEventListener('input', () => {
            cardState.caption = captionInput.value;
            clearTimeout(captionTimer);
            captionTimer = setTimeout(refreshCardPreview, 180);
          });
          captionRow.appendChild(captionSel);
          captionRow.appendChild(captionInput);
          cardBox.appendChild(captionRow);

          const wantedBox = el('div', 'post-wanted-fields');
          wantedBox.style.display = cardState.style === 'wanted' ? '' : 'none';
          const reasonRow = el('div', 'post-field-row');
          const reasonSel = el('select', 'px-select post-reason-preset');
          cardPresets().reasons.forEach((reason) => {
            const opt = el('option', '', reason);
            opt.value = reason;
            reasonSel.appendChild(opt);
          });
          reasonSel.value = cardState.reason;
          reasonSel.addEventListener('change', () => {
            cardState.reason = reasonSel.value;
            refreshCardPreview();
          });
          const stampSel = el('select', 'px-select post-stamp-preset');
          cardPresets().stamps.forEach((stampText) => {
            const opt = el('option', '', '印章：' + stampText);
            opt.value = stampText;
            stampSel.appendChild(opt);
          });
          stampSel.addEventListener('change', () => {
            cardState.stamp = stampSel.value;
            refreshCardPreview();
          });
          reasonRow.appendChild(reasonSel);
          reasonRow.appendChild(stampSel);
          wantedBox.appendChild(reasonRow);
          const bountyRow = el('div', 'post-field-row post-bounty-row');
          const bountyLabel = el('label', 'post-bounty-label', '赏金：专注 25 分钟');
          const bountyRange = el('input', 'post-bounty-range');
          bountyRange.type = 'range';
          bountyRange.min = '5';
          bountyRange.max = '240';
          bountyRange.step = '5';
          bountyRange.value = String(cardState.bounty);
          bountyRange.addEventListener('input', () => {
            cardState.bounty = shareCard.clampBounty(bountyRange.value);
            bountyLabel.textContent = '赏金：专注 ' + cardState.bounty + ' 分钟';
            refreshCardPreview();
          });
          bountyRow.appendChild(bountyLabel);
          bountyRow.appendChild(bountyRange);
          wantedBox.appendChild(bountyRow);
          cardBox.appendChild(wantedBox);

          const preview = el('div', 'post-card-preview');
          cardBox.appendChild(preview);
          const cardBtns = el('div', 'btn-row');
          const saveBtn = el('button', 'px-btn primary', '保存 PNG');
          saveBtn.type = 'button';
          saveBtn.addEventListener('click', () => saveCard(false));
          const copyBtn = el('button', 'px-btn', '复制图片');
          copyBtn.type = 'button';
          copyBtn.addEventListener('click', () => saveCard(true));
          cardBtns.appendChild(saveBtn);
          cardBtns.appendChild(copyBtn);
          cardBox.appendChild(cardBtns);
          cardBox.appendChild(el('div', 'post-hint',
            '明信片在本机合成，图片与文字不会上传到任何服务器。'));
        } else {
          cardBox.appendChild(el('div', 'post-hint', '分享卡暂不可用（资源未加载）'));
        }
        root.appendChild(cardBox);

        // --- R19 weekly report card ---
        const weeklyBox = el('div', 'post-card');
        weeklyBox.appendChild(el('div', 'post-card-title', '小镇周报（免费）'));
        weeklyBox.appendChild(el('div', 'post-hint',
          '本周专注、撕榜、喝水与陪伴，绘成一张绘本风周报。数据只存在本机账本里，本地合成，零上传。'));
        const weeklyPreview = el('div', 'post-card-preview post-weekly-preview');
        weeklyBox.appendChild(weeklyPreview);
        const weeklyBtns = el('div', 'btn-row');
        const weeklySave = el('button', 'px-btn primary', '保存周报 PNG');
        weeklySave.type = 'button';
        weeklySave.addEventListener('click', () => saveWeekly(false));
        const weeklyCopy = el('button', 'px-btn', '复制周报');
        weeklyCopy.type = 'button';
        weeklyCopy.addEventListener('click', () => saveWeekly(true));
        weeklyBtns.appendChild(weeklySave);
        weeklyBtns.appendChild(weeklyCopy);
        weeklyBox.appendChild(weeklyBtns);
        root.appendChild(weeklyBox);

        // --- GIF card ---
        const gifBox = el('div', 'post-card');
        gifBox.appendChild(el('div', 'post-card-title', '寄一张动图（免费）'));
        const gifRow = el('div', 'btn-row');
        GIF_ACTIONS.forEach((action) => {
          const btn = el('button', 'px-btn post-gif-action', action.label);
          btn.type = 'button';
          btn.addEventListener('click', () => generateGif(action.id));
          gifRow.appendChild(btn);
        });
        const cancelBtn = el('button', 'px-btn post-gif-cancel', '取消');
        cancelBtn.type = 'button';
        cancelBtn.style.display = 'none';
        cancelBtn.addEventListener('click', () => { gifCancel = true; });
        gifRow.appendChild(cancelBtn);
        gifBox.appendChild(gifRow);
        gifBox.appendChild(el('div', 'post-hint post-gif-progress',
          '480px · 15fps · 3 秒，本地逐帧合成。'));
        gifBox.appendChild(el('div', 'post-gif-preview'));
        root.appendChild(gifBox);

        // --- pack authoring card ---
        const authorBox = el('div', 'post-card');
        authorBox.appendChild(el('div', 'post-card-title post-author-title', '写台词包'));
        if (petPack) {
          petPack.STARTER_SCENES.forEach((scene) => {
            const field = el('div', 'post-field');
            field.appendChild(el('label', 'post-lbl',
              scene.label + '（每行一句，最多 ' + scene.max + ' 句，每句 28 字内）'));
            const area = el('textarea', 'px-textarea post-scene-' + scene.id);
            area.rows = 3;
            area.maxLength = 1200;
            area.placeholder = scene.id === 'idle_chatter'
              ? '镇口的风又把帽子吹歪了。\n今天也要守好桌边。'
              : '每行一句…';
            field.appendChild(area);
            authorBox.appendChild(field);
          });
          const nameRow = el('div', 'post-field-row');
          const nameInput = el('input', 'px-input post-pack-name-input');
          nameInput.type = 'text';
          nameInput.maxLength = 40;
          nameInput.placeholder = '宠物包名字';
          const authorInput = el('input', 'px-input post-pack-author-input');
          authorInput.type = 'text';
          authorInput.maxLength = 40;
          authorInput.placeholder = '作者（可选）';
          nameRow.appendChild(nameInput);
          nameRow.appendChild(authorInput);
          authorBox.appendChild(nameRow);
          const authorBtns = el('div', 'btn-row');
          const savePackBtn = el('button', 'px-btn primary', '保存并启用');
          savePackBtn.type = 'button';
          savePackBtn.addEventListener('click', () => {
            const pack = collectAuthoredPack();
            if (!pack) {
              showFeedback('先写至少一句台词吧', true);
              return;
            }
            const res = petPack.validatePackData(pack, { builtinPools: builtinPools() });
            if (!res.valid) {
              showFeedback('台词包无效：' + ((res.errors[0] && res.errors[0].message) || ''), true);
              return;
            }
            const charDef = activeChar();
            const installed = api.installPack(res.pack, charDef ? charDef.id : null);
            if (installed.ok) {
              showFeedback('台词包已启用，它会开始说你的台词');
              renderPackList();
            } else {
              showFeedback('保存失败（' + installed.reason + '）', true);
            }
          });
          const exportCharBtn = el('button', 'px-btn', '导出当前伙伴宠物包');
          exportCharBtn.type = 'button';
          exportCharBtn.title = '含角色图+台词包+行为包，Pro 功能';
          exportCharBtn.addEventListener('click', () => {
            if (!requirePro('导出宠物包')) return;
            const charDef = activeChar();
            if (!charDef || !charDef.isCustom || !charDef._rawCustom) {
              showFeedback('当前是内置角色，没有角色图可导出；可导出下方台词包分享码', true);
              return;
            }
            const existing = currentPackForActiveChar();
            const rec = existing && typeof api.getPackRecord === 'function'
              ? api.getPackRecord(existing.packId) : null;
            const dialogues = rec && rec.dialogues
              ? rec.dialogues
              : petPack.starterDialogues({ idle_chatter: charDef._rawCustom.chatLines || [] });
            const pack = petPack.buildPack({
              manifest: {
                packId: existing ? existing.packId : undefined,
                name: charDef.name,
                description: '由团子邮局导出'
              },
              character: charDef._rawCustom,
              dialogues,
              behaviors: rec ? rec.behaviors : null
            });
            exportPackFile(pack);
          });
          authorBtns.appendChild(savePackBtn);
          authorBtns.appendChild(exportCharBtn);
          authorBox.appendChild(authorBtns);
          authorBox.appendChild(el('div', 'post-hint',
            '自己写台词、安装朋友的包都免费；导出宠物包/分享码是 Pro 功能。启用后当前伙伴优先说包里的台词，没写的场景用通用台词兜底。'));
        } else {
          authorBox.appendChild(el('div', 'post-hint', '宠物包暂不可用（资源未加载）'));
        }
        root.appendChild(authorBox);

        // --- receive card ---
        const recvBox = el('div', 'post-card');
        recvBox.appendChild(el('div', 'post-card-title', '收包裹（导入宠物包）'));
        const recvBtns = el('div', 'btn-row');
        const fileBtn = el('button', 'px-btn', '导入 .dangochar.json 文件');
        fileBtn.type = 'button';
        const fileInput = el('input', '');
        fileInput.type = 'file';
        fileInput.accept = '.json,application/json';
        fileInput.style.display = 'none';
        fileBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => {
          const f = fileInput.files && fileInput.files[0];
          fileInput.value = '';
          if (!f) return;
          if (f.size > MAX_PACK_FILE_BYTES) {
            showFeedback('宠物包文件过大（上限 4MB）', true);
            return;
          }
          const reader = new FileReader();
          reader.onerror = () => showFeedback('读取宠物包文件失败', true);
          reader.onload = () => {
            if (!petPack) return;
            previewPack(petPack.parsePackText(String(reader.result || ''),
              { builtinPools: builtinPools() }));
          };
          reader.readAsText(f);
        });
        recvBtns.appendChild(fileBtn);
        recvBtns.appendChild(fileInput);
        recvBox.appendChild(recvBtns);
        const codeIn = el('textarea', 'px-textarea post-code-in');
        codeIn.rows = 3;
        codeIn.placeholder = '或粘贴朋友给的分享码（DANGO1.…）';
        recvBox.appendChild(codeIn);
        const codeBtns = el('div', 'btn-row');
        const decodeBtn = el('button', 'px-btn', '解析分享码');
        decodeBtn.type = 'button';
        decodeBtn.addEventListener('click', async () => {
          if (!petPack) return;
          const decoded = await petPack.decodeShareCode(codeIn.value);
          if (!decoded.ok) {
            showFeedback(decoded.error, true);
            return;
          }
          previewPack(petPack.parsePackText(decoded.text, { builtinPools: builtinPools() }));
        });
        codeBtns.appendChild(decodeBtn);
        recvBox.appendChild(codeBtns);
        const pending = el('div', 'post-pending');
        pending.style.display = 'none';
        recvBox.appendChild(pending);
        const codeOut = el('textarea', 'px-textarea post-code-out');
        codeOut.rows = 3;
        codeOut.readOnly = true;
        codeOut.style.display = 'none';
        codeOut.placeholder = '生成的分享码会出现在这里';
        recvBox.appendChild(codeOut);
        root.appendChild(recvBox);

        // --- installed list ---
        const listBox = el('div', 'post-card');
        listBox.appendChild(el('div', 'post-card-title', '已安装的宠物包'));
        listBox.appendChild(el('div', 'post-pack-list'));
        root.appendChild(listBox);

        refreshCardPreview();
        refreshWeeklyPreview();
        renderPackList();
        refreshAuthoring();
      }

      // R29: preset dropdowns follow the UI language in place. Options
      // are rebuilt for the new locale; a caption/reason/stamp that was
      // a preset in ANY locale maps by index to the same preset in the
      // new language, while user-typed text is preserved verbatim.
      function refreshPresetOptions() {
        if (!shareCard || typeof shareCard.presetsFor !== 'function') return;
        const presets = cardPresets();
        const all = ['zh', 'en', 'de'].map((l) => shareCard.presetsFor(l));
        const mapPreset = (value, key) => {
          for (const pack of all) {
            const idx = pack[key].indexOf(value);
            if (idx >= 0) return presets[key][idx];
          }
          return value;
        };
        cardState.caption = mapPreset(cardState.caption, 'captions');
        cardState.reason = mapPreset(cardState.reason, 'reasons');
        cardState.stamp = mapPreset(cardState.stamp, 'stamps');
        const fill = (sel, values, current, label) => {
          if (!sel) return;
          sel.textContent = '';
          values.forEach((value) => {
            const opt = el('option', '', label ? label(value) : value);
            opt.value = value;
            sel.appendChild(opt);
          });
          sel.value = values.includes(current) ? current : values[0];
        };
        fill(root.querySelector('.post-caption-preset'), presets.captions, cardState.caption);
        fill(root.querySelector('.post-reason-preset'), presets.reasons, cardState.reason);
        fill(root.querySelector('.post-stamp-preset'), presets.stamps, cardState.stamp,
          (stampText) => '印章：' + stampText);
        const input = root.querySelector('.post-caption-input');
        if (input) {
          input.maxLength = uiLocale() === 'zh' ? 36 : 72;
          input.value = cardState.caption;
        }
        refreshCardPreview();
      }

      build();

      const unsubs = [];
      const onLocaleChanged = () => { if (!unmounted) refreshPresetOptions(); };
      window.addEventListener('dango-locale-changed', onLocaleChanged);
      unsubs.push(() => window.removeEventListener('dango-locale-changed', onLocaleChanged));
      if (typeof api.onCharacterChanged === 'function') {
        unsubs.push(api.onCharacterChanged(() => {
          if (unmounted) return;
          refreshCardPreview();
          refreshWeeklyPreview();
          refreshAuthoring();
          renderPackList();
        }));
      }
      if (typeof api.onPackChanged === 'function') {
        unsubs.push(api.onPackChanged(() => {
          if (unmounted) return;
          renderPackList();
        }));
      }

      this.onShow = () => {
        refreshPresetOptions();
        refreshCardPreview();
        refreshWeeklyPreview();
        renderPackList();
        refreshAuthoring();
      };
      this.onHide = () => {};

      return () => {
        unmounted = true;
        gifCancel = true;
        clearTimeout(feedbackTimer);
        unsubs.forEach((fn) => { try { fn(); } catch (_) {} });
      };
    }
  });
})();
