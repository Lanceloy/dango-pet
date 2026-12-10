window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'importer',
  tabLabel: '➕ 导入',
  order: 5,

  mount(container, api) {
    container.innerHTML = `
      <div class="imp-dropzone" id="imp-dropzone">
        <div id="imp-drop-text">📁 点击选择或拖入 PNG 图片 / 精灵图</div>
        <div class="imp-sub">支持单张贴纸（1×1 自动柔体动效）或行列网格精灵图</div>
        <input type="file" id="imp-file" accept="image/png,image/webp,image/jpeg" style="display:none;" />
      </div>

      <div id="imp-editor" style="display:none;">
        <div class="imp-preview-wrap">
          <canvas id="imp-preview-canvas" width="96" height="96"></canvas>
          <div class="imp-preview-side">
            <div class="imp-meta" id="imp-img-info">尺寸: --</div>
            <div class="imp-row-inline">
              <label>预览行</label>
              <select id="imp-preview-row" class="px-select"></select>
            </div>
            <div class="btn-row" style="margin:6px 0 0;">
              <button class="px-btn" id="imp-btn-bg" title="自动去除图片四周白底">✨ 一键去白底</button>
            </div>
          </div>
        </div>

        <div class="imp-grid-4">
          <div>
            <label class="imp-lbl">列数(Cols)</label>
            <input type="number" id="imp-cols" class="px-input" min="1" max="16" value="1" />
          </div>
          <div>
            <label class="imp-lbl">行数(Rows)</label>
            <input type="number" id="imp-rows" class="px-input" min="1" max="12" value="1" />
          </div>
          <div>
            <label class="imp-lbl">帧率(FPS)</label>
            <input type="number" id="imp-fps" class="px-input" min="1" max="20" step="0.5" value="4" />
          </div>
          <div>
            <label class="imp-lbl">大小(px)</label>
            <input type="number" id="imp-size" class="px-input" min="64" max="260" step="8" value="152" />
          </div>
        </div>

        <div class="imp-field" id="imp-preset-section">
          <label class="imp-lbl">单图动效性格预设（左侧实时预览效果）</label>
          <select id="imp-motion-preset" class="px-select" style="width:100%;">
            <option value="jelly">🍮 Q弹果冻（软体摇摆 + 弹跳）</option>
            <option value="float">👻 幽灵悬浮（离地漂浮 + 滑行残影）</option>
            <option value="trot">🐾 元气小跑（高频小碎步 + 刹车惯性）</option>
            <option value="chill">🌿 佛系摇摆（不倒翁慢晃，不跳跃）</option>
          </select>
        </div>

        <div class="imp-field">
          <label class="imp-lbl">素材行走默认朝向（倒着走就切换这里）</label>
          <select id="imp-facing" class="px-select" style="width:100%;">
            <option value="right">→ 原图面向右侧（如里包恩 / 像素猫）</option>
            <option value="left">← 原图面向左侧（如伊布 / 皮卡丘）</option>
          </select>
        </div>

        <div class="imp-field" id="imp-map-section">
          <label class="imp-lbl">各状态对应行号（按图片实际行自由绑定）</label>
          <div class="imp-map-grid">
            <div class="imp-map-item"><span>待机</span><select id="imp-map-idle" class="px-select"></select></div>
            <div class="imp-map-item"><span>走路</span><select id="imp-map-walk" class="px-select"></select></div>
            <div class="imp-map-item"><span>开心</span><select id="imp-map-happy" class="px-select"></select></div>
            <div class="imp-map-item"><span>拖拽</span><select id="imp-map-drag" class="px-select"></select></div>
            <div class="imp-map-item"><span>睡觉</span><select id="imp-map-nap" class="px-select"></select></div>
          </div>
        </div>

        <div class="imp-field">
          <label class="imp-lbl">角色名字</label>
          <input type="text" id="imp-name" class="px-input" placeholder="例如：我家咪咪" maxlength="20" />
        </div>

        <div class="imp-field">
          <label class="imp-lbl">专属台词（每行一句，点击时随机说）</label>
          <textarea id="imp-lines" class="px-textarea" rows="3" placeholder="你好呀搭档！&#10;今天也要元气满满哦~"></textarea>
        </div>

        <div class="btn-row" style="margin-top:8px;">
          <button class="px-btn primary" id="imp-btn-save">✅ 保存并上桌</button>
          <button class="px-btn" id="imp-btn-export" title="导出 .json 角色包发给朋友">📦 导出包</button>
        </div>
      </div>

      <div class="imp-divider"></div>
      <div class="btn-row" style="margin-bottom:4px;">
        <button class="px-btn" id="imp-btn-json-import">📥 导入朋友分享的角色包 (.json)</button>
        <input type="file" id="imp-json-file" accept=".json,application/json" style="display:none;" />
      </div>
      <div class="imp-status" id="imp-status"></div>
    `;

    const dropzone = container.querySelector('#imp-dropzone');
    const fileInput = container.querySelector('#imp-file');
    const editorEl = container.querySelector('#imp-editor');
    const previewCanvas = container.querySelector('#imp-preview-canvas');
    const pctx = previewCanvas.getContext('2d');
    const imgInfoEl = container.querySelector('#imp-img-info');
    const previewRowSel = container.querySelector('#imp-preview-row');
    const btnBg = container.querySelector('#imp-btn-bg');
    const colsEl = container.querySelector('#imp-cols');
    const rowsEl = container.querySelector('#imp-rows');
    const fpsEl = container.querySelector('#imp-fps');
    const sizeEl = container.querySelector('#imp-size');
    const presetSectionEl = container.querySelector('#imp-preset-section');
    const motionPresetEl = container.querySelector('#imp-motion-preset');
    const facingEl = container.querySelector('#imp-facing');
    const mapSectionEl = container.querySelector('#imp-map-section');
    const mapSelects = {
      idle: container.querySelector('#imp-map-idle'),
      walk: container.querySelector('#imp-map-walk'),
      happy: container.querySelector('#imp-map-happy'),
      drag: container.querySelector('#imp-map-drag'),
      nap: container.querySelector('#imp-map-nap')
    };
    const nameEl = container.querySelector('#imp-name');
    const linesEl = container.querySelector('#imp-lines');
    const btnSave = container.querySelector('#imp-btn-save');
    const btnExport = container.querySelector('#imp-btn-export');
    const btnJsonImport = container.querySelector('#imp-btn-json-import');
    const jsonFileInput = container.querySelector('#imp-json-file');
    const statusEl = container.querySelector('#imp-status');

    let originalImg = null;
    let workingImg = null;
    let workingDataUrl = '';
    let bgRemoved = false;
    let previewAnimId = null;
    let previewStart = performance.now();

    function setStatus(msg, isError = false) {
      statusEl.textContent = msg;
      statusEl.style.color = isError ? '#d9383a' : '#4d9a55';
    }

    function normalizeImage(img) {
      const MAX_DIM = 1280;
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      if (w <= MAX_DIM && h <= MAX_DIM) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0);
        return c;
      }
      const ratio = Math.min(MAX_DIM / w, MAX_DIM / h);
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

    function removeWhiteBackground(sourceImg) {
      const c = normalizeImage(sourceImg);
      const w = c.width;
      const h = c.height;
      const g = c.getContext('2d');
      const imgData = g.getImageData(0, 0, w, h);
      const d = imgData.data;
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0, tail = 0;

      const isLightNeutral = (idx) => {
        const a = d[idx + 3];
        if (a < 20) return true;
        const r = d[idx], gr = d[idx + 1], b = d[idx + 2];
        const mx = Math.max(r, gr, b);
        const mn = Math.min(r, gr, b);
        const lum = (r + gr + b) / 3;
        return (mx - mn <= 26) && (lum >= 224);
      };

      const pushIfBg = (x, y) => {
        const p = y * w + x;
        if (visited[p]) return;
        if (isLightNeutral(p * 4)) {
          visited[p] = 1;
          queue[tail++] = p;
        }
      };

      for (let x = 0; x < w; x++) { pushIfBg(x, 0); pushIfBg(x, h - 1); }
      for (let y = 0; y < h; y++) { pushIfBg(0, y); pushIfBg(w - 1, y); }

      while (head < tail) {
        const p = queue[head++];
        d[p * 4 + 3] = 0;
        const x = p % w;
        const y = (p - x) / w;
        if (x > 0) pushIfBg(x - 1, y);
        if (x + 1 < w) pushIfBg(x + 1, y);
        if (y > 0) pushIfBg(x, y - 1);
        if (y + 1 < h) pushIfBg(x, y + 1);
      }

      g.putImageData(imgData, 0, 0);
      return c.toDataURL('image/png');
    }

    function populateRowOptions(selectEl, rows, selectedVal) {
      selectEl.innerHTML = '';
      for (let r = 0; r < rows; r++) {
        const opt = document.createElement('option');
        opt.value = String(r);
        opt.textContent = `第 ${r} 行`;
        selectEl.appendChild(opt);
      }
      selectEl.value = String(Math.min(Math.max(0, selectedVal), rows - 1));
    }

    function syncSingleVsSheetUI() {
      const cols = Math.max(1, Number(colsEl.value) || 1);
      const rows = Math.max(1, Number(rowsEl.value) || 1);
      const isSingle = (cols === 1 && rows === 1);
      presetSectionEl.style.display = isSingle ? 'block' : 'none';
      mapSectionEl.style.display = rows > 1 ? 'block' : 'none';
    }

    function rebuildRowSelectors(applySmartDefaults = true) {
      const rows = Math.max(1, Number(rowsEl.value) || 1);
      const prevPreview = Number(previewRowSel.value) || 0;
      populateRowOptions(previewRowSel, rows, prevPreview);

      syncSingleVsSheetUI();
      const smart = window.PetApp.characters.getDefaultRowMap(rows);
      Object.keys(mapSelects).forEach((k) => {
        const val = applySmartDefaults ? smart[k] : (Number(mapSelects[k].value) || 0);
        populateRowOptions(mapSelects[k], rows, val);
      });
    }

    function updateMeta() {
      if (!workingImg) return;
      const cols = Math.max(1, Number(colsEl.value) || 1);
      const rows = Math.max(1, Number(rowsEl.value) || 1);
      const fw = Math.floor(workingImg.naturalWidth / cols);
      const fh = Math.floor(workingImg.naturalHeight / rows);
      imgInfoEl.textContent = `原图 ${workingImg.naturalWidth}×${workingImg.naturalHeight} · 单帧 ${fw}×${fh}`;
      syncSingleVsSheetUI();
    }

    function startPreviewLoop() {
      if (previewAnimId) cancelAnimationFrame(previewAnimId);
      const tick = (now) => {
        if (!workingImg || !workingImg.complete) {
          previewAnimId = requestAnimationFrame(tick);
          return;
        }
        const cols = Math.max(1, Number(colsEl.value) || 1);
        const rows = Math.max(1, Number(rowsEl.value) || 1);
        const fps = Math.max(0.5, Number(fpsEl.value) || 4);
        const row = Math.min(rows - 1, Math.max(0, Number(previewRowSel.value) || 0));

        const fw = Math.floor(workingImg.naturalWidth / cols);
        const fh = Math.floor(workingImg.naturalHeight / rows);
        const t = (now - previewStart) / 1000;
        const frameIdx = Math.floor(t * fps) % cols;

        pctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
        pctx.imageSmoothingEnabled = false;

        const scale = Math.min(72 / fw, 72 / fh);
        const dw = Math.round(fw * scale);
        const dh = Math.round(fh * scale);

        if (cols === 1 && rows === 1) {
          // Live animated motion-preset preview for 1x1 images
          const preset = motionPresetEl.value || 'jelly';
          let hopY = 0, rot = 0, sx = 1, sy = 1, lean = 0;
          if (preset === 'float') {
            hopY = -9 + Math.sin(t * 3.4) * 4.5;
            lean = 4;
          } else if (preset === 'trot') {
            const h = Math.abs(Math.sin(t * 12));
            hopY = -h * 7;
            rot = Math.sin(t * 12) * 0.11;
            sy = 0.94 + h * 0.1;
            sx = 1.06 - h * 0.08;
          } else if (preset === 'chill') {
            rot = Math.sin(t * 3.8) * 0.09;
            lean = Math.sin(t * 3.8) * 5;
          } else {
            const h = Math.abs(Math.sin(t * 7.5));
            hopY = -h * 8.5;
            sy = 0.91 + h * 0.14;
            sx = 1.08 - h * 0.10;
            lean = Math.cos(t * 7.5) * 4;
          }

          pctx.save();
          pctx.translate(previewCanvas.width / 2, previewCanvas.height - 6 + hopY);
          pctx.rotate(rot);
          pctx.scale(sx, sy);
          const SLICES = 10;
          for (let i = 0; i < SLICES; i++) {
            const u = 1 - (i + 0.5) / SLICES;
            const shX = lean * u * u;
            pctx.drawImage(
              workingImg,
              0, i * (fh / SLICES), fw, fh / SLICES,
              -dw / 2 + shX, -dh + i * (dh / SLICES), dw, (dh / SLICES) + 0.8
            );
          }
          pctx.restore();
        } else {
          const dx = Math.round((previewCanvas.width - dw) / 2);
          const dy = Math.round(previewCanvas.height - dh - 4);
          pctx.drawImage(workingImg, frameIdx * fw, row * fh, fw, fh, dx, dy, dw, dh);
        }

        previewAnimId = requestAnimationFrame(tick);
      };
      previewAnimId = requestAnimationFrame(tick);
    }

    function loadImageFile(file) {
      if (!file || !file.type.startsWith('image/')) {
        setStatus('请选择 PNG / WebP / JPG 图片文件', true);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          originalImg = img;
          const normCanvas = normalizeImage(img);
          workingDataUrl = normCanvas.toDataURL('image/png');
          const normImg = new Image();
          normImg.onload = () => {
            workingImg = normImg;
            bgRemoved = false;
            btnBg.textContent = '✨ 一键去白底';
            editorEl.style.display = 'block';

            const w = normImg.naturalWidth;
            const h = normImg.naturalHeight;
            if (w === 128 && h === 160) { colsEl.value = 4; rowsEl.value = 5; }
            else if (w === 960 && h === 960) { colsEl.value = 6; rowsEl.value = 6; }
            else { colsEl.value = 1; rowsEl.value = 1; }

            if (!nameEl.value.trim()) {
              nameEl.value = file.name.replace(/\.[^.]+$/, '').slice(0, 16) || '我的伙伴';
            }
            rebuildRowSelectors(true);
            updateMeta();
            startPreviewLoop();
            setStatus('图片已加载：单图可选动效性格预设，网格图可核对行列与朝向！');
          };
          normImg.src = workingDataUrl;
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    }

    function buildPayload() {
      const cols = Math.max(1, Number(colsEl.value) || 1);
      const rows = Math.max(1, Number(rowsEl.value) || 1);
      const fps = Math.max(0.5, Number(fpsEl.value) || 4);
      const targetPx = Math.max(64, Math.min(260, Number(sizeEl.value) || 152));
      const fw = Math.floor(workingImg.naturalWidth / cols);
      const fh = Math.floor(workingImg.naturalHeight / rows);
      const name = nameEl.value.trim() || '自定义伙伴';
      const lines = linesEl.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

      const rowMap = {
        idle: Number(mapSelects.idle.value) || 0,
        walk: Number(mapSelects.walk.value) || 0,
        happy: Number(mapSelects.happy.value) || 0,
        drag: Number(mapSelects.drag.value) || 0,
        nap: Number(mapSelects.nap.value) || 0
      };

      return {
        id: 'custom-' + Date.now().toString(36),
        name,
        rows,
        cols,
        fps,
        facing: facingEl.value === 'left' ? 'left' : 'right',
        motionPreset: motionPresetEl.value || 'jelly',
        rowMap,
        frameWidth: fw,
        frameHeight: fh,
        baseScale: Number((targetPx / Math.max(fw, fh)).toFixed(3)),
        greeting: lines[0] || `你好呀！我是 ${name} ✨`,
        chatLines: lines.length > 0 ? lines : [`你好呀！我是 ${name}~`, '今天也要开心呀！'],
        sheetDataUrl: workingDataUrl
      };
    }

    function persistCustomChar(payload) {
      const saved = api.storage.get('customCharacters', []);
      const list = Array.isArray(saved) ? saved.slice() : [];

      if (window.PetApp.license) {
        const check = window.PetApp.license.canAddCustomCharacter(list.length);
        if (!check.allowed) {
          setStatus(check.reason, true);
          api.say('👑 升级 Pro 即可解锁无限自定义角色哦！', 3200, true);
          return false;
        }
      }

      list.push(payload);
      api.storage.set('customCharacters', list);
      if (typeof api.storage.flush === 'function') api.storage.flush();

      window.PetApp.characters.registerCustom(payload);
      api.setCharacter(payload.id);
      setStatus(`🎉 已保存「${payload.name}」并切换上桌！`);
      return true;
    }

    dropzone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) loadImageFile(e.target.files[0]);
      fileInput.value = '';
    });

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) loadImageFile(e.dataTransfer.files[0]);
    });

    rowsEl.addEventListener('input', () => { rebuildRowSelectors(true); updateMeta(); });
    colsEl.addEventListener('input', updateMeta);

    Object.values(mapSelects).forEach((sel) => {
      sel.addEventListener('change', () => {
        previewRowSel.value = sel.value;
      });
    });

    btnBg.addEventListener('click', () => {
      if (!originalImg) return;
      if (!bgRemoved) {
        workingDataUrl = removeWhiteBackground(originalImg);
        bgRemoved = true;
        btnBg.textContent = '↩ 恢复原图';
        setStatus('已自动去除边缘白底！');
      } else {
        workingDataUrl = normalizeImage(originalImg).toDataURL('image/png');
        bgRemoved = false;
        btnBg.textContent = '✨ 一键去白底';
        setStatus('已恢复原图。');
      }
      const nextImg = new Image();
      nextImg.onload = () => { workingImg = nextImg; updateMeta(); };
      nextImg.src = workingDataUrl;
    });

    btnSave.addEventListener('click', () => {
      if (!workingImg || !workingDataUrl) {
        setStatus('请先选择一张图片', true);
        return;
      }
      persistCustomChar(buildPayload());
    });

    btnExport.addEventListener('click', () => {
      if (!workingImg || !workingDataUrl) {
        setStatus('请先选择一张图片再导出', true);
        return;
      }
      if (window.PetApp.license && !window.PetApp.license.isPro()) {
        setStatus('👑 导出分享角色包为 Pro 功能（可在「换装」页激活）', true);
        return;
      }
      const payload = buildPayload();
      const blob = new Blob([JSON.stringify({ format: 'dango-pet-char-v1', character: payload })], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${payload.name}.dangochar.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus('📦 角色包已导出，发给朋友即可一键导入！');
    });

    btnJsonImport.addEventListener('click', () => jsonFileInput.click());
    jsonFileInput.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      jsonFileInput.value = '';
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          const ch = parsed.character || parsed;
          if (!ch || !ch.sheetDataUrl) throw new Error('无效格式');
          ch.id = 'custom-' + Date.now().toString(36);
          persistCustomChar(ch);
        } catch (_) {
          setStatus('角色包文件格式不正确', true);
        }
      };
      reader.readAsText(f);
    });
  }
});
