window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'importer',
  tabLabel: '导入',
  order: 6, // R12: unique tab order (was duplicate/colliding)

  mount(container, api) {
    container.innerHTML = `
      <div class="imp-dropzone" id="imp-dropzone" tabindex="0" role="button" aria-label="点击选择、拖入或 Ctrl+V 粘贴图片导入">
        <div id="imp-drop-text">点击选择、拖入或 Ctrl+V 粘贴图片</div>
        <div class="imp-sub">支持单张照片/贴纸（自动柔体动效）或行列精灵图 · PNG / WebP / JPEG</div>
        <input type="file" id="imp-file" accept="image/png,image/webp,image/jpeg" style="display:none;" />
      </div>

      <div id="imp-editor" style="display:none;">
        <div class="imp-preview-wrap">
          <canvas id="imp-preview-canvas" width="96" height="96"></canvas>
          <div class="imp-preview-side">
            <div class="imp-meta" id="imp-img-info">尺寸: --</div>
            <div class="btn-row" style="margin:6px 0 0;">
              <button class="px-btn" id="imp-btn-bg" title="自动去除图片四周白底">一键去白底</button>
            </div>
          </div>
        </div>


        <div class="imp-field">
          <label class="imp-lbl">角色名字</label>
          <input type="text" id="imp-name" class="px-input" placeholder="例如：我家咪咪" maxlength="20" />
        </div>

        <div class="imp-field">
          <label class="imp-lbl">专属台词（每行一句，点击时随机说）</label>
          <textarea id="imp-lines" class="px-textarea" rows="3" maxlength="1000" placeholder="你好呀搭档！&#10;今天也要元气满满哦~"></textarea>
        </div>

        <details class="imp-advanced" id="imp-advanced">
          <summary class="imp-advanced-summary">高级设置（精灵图才需要）</summary>
          <div class="imp-advanced-body">
            <div class="imp-grid-4">
              <div>
                <label class="imp-lbl">列数(Cols)</label>
                <input type="number" id="imp-cols" class="px-input" min="1" max="24" value="1" />
              </div>
              <div>
                <label class="imp-lbl">行数(Rows)</label>
                <input type="number" id="imp-rows" class="px-input" min="1" max="16" value="1" />
              </div>
              <div>
                <label class="imp-lbl">帧率(FPS)</label>
                <input type="number" id="imp-fps" class="px-input" min="0.5" max="24" step="0.5" value="4" />
              </div>
              <div>
                <label class="imp-lbl">大小(px)</label>
                <input type="number" id="imp-size" class="px-input" min="64" max="260" step="8" value="152" />
              </div>
            </div>

            <div class="imp-field">
              <div class="imp-row-inline">
                <label for="imp-preview-row">预览行</label>
                <select id="imp-preview-row" class="px-select"></select>
              </div>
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
          </div>
        </details>

        <div class="btn-row" style="margin-top:8px;">
          <button class="px-btn primary" id="imp-btn-save">保存并上桌</button>
          <button class="px-btn" id="imp-btn-export" title="导出 .json 角色包发给朋友">导出包</button>
        </div>
      </div>

      <div class="imp-divider"></div>
      <div class="btn-row" style="margin-bottom:4px;">
        <button class="px-btn" id="imp-btn-json-import">导入朋友分享的角色包 (.json)</button>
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
    const advancedEl = container.querySelector('#imp-advanced');
    const colsEl = container.querySelector('#imp-cols');
    const rowsEl = container.querySelector('#imp-rows');
    const fpsEl = container.querySelector('#imp-fps');
    const sizeEl = container.querySelector('#imp-size');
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

    const ALLOWED_IMG_TYPES = new Set(['image/png', 'image/webp', 'image/jpeg']);
    const MAX_IMAGE_FILE_BYTES = 8 * 1024 * 1024; // 8 MB raw image file cap
    const MAX_IMAGE_DIM = 8192;
    const MAX_IMAGE_PIXELS = 25000000;
    const MAX_DATA_URL_LEN = 3 * 1024 * 1024;
    const MAX_JSON_PACK_BYTES = 4 * 1024 * 1024;
    const MAX_CUSTOM_STORAGE_BYTES = 12 * 1024 * 1024;

    let originalImg = null;
    let workingImg = null;
    let workingDataUrl = '';
    let bgRemoved = false;
    let previewAnimId = null;
    let previewStart = performance.now();
    let isSaving = false;
    let hasUnsavedChanges = false;
    let idCounter = 0;
    let loadSeq = 0;
    let loadingActive = false;

    function beginLoading() {
      if (!loadingActive && typeof api.emitEvent === 'function') {
        loadingActive = true;
        api.emitEvent('pet.loading.start');
      }
    }

    function endLoading() {
      if (loadingActive) {
        loadingActive = false;
        if (typeof api.emitEvent === 'function') {
          api.emitEvent('pet.loading.end');
        }
      }
    }

    function clampNum(val, min, max, fallback) {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.min(max, Math.max(min, n));
    }

    function clampInt(val, min, max, fallback) {
      return Math.round(clampNum(val, min, max, fallback));
    }

    function generateUniqueCustomId() {
      for (let attempt = 0; attempt < 16; attempt++) {
        idCounter = (idCounter + 1) & 0xffff;
        let randHex;
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
          const bytes = new Uint8Array(4);
          crypto.getRandomValues(bytes);
          randHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        } else {
          randHex = Math.random().toString(36).slice(2, 10);
        }
        const id = `custom-${Date.now().toString(36)}-${idCounter.toString(36)}-${randHex}`;
        const exists = window.PetApp.characters && typeof window.PetApp.characters.get === 'function'
          ? Boolean(window.PetApp.characters.get(id, true))
          : false;
        if (!exists) return id;
      }
      return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }

    function markDirty() {
      hasUnsavedChanges = true;
      if (!isSaving) {
        btnSave.disabled = false;
        btnSave.textContent = '保存并上桌';
      }
    }

    function setStatus(msg, isError = false) {
      statusEl.textContent = msg;
      statusEl.style.color = isError ? '#d9383a' : '#4d9a55';
    }

    function getClampedParams(writeBack = false) {
      const maxCols = workingImg
        ? Math.min(24, Math.max(1, Math.floor(workingImg.naturalWidth / 8)))
        : 24;
      const maxRows = workingImg
        ? Math.min(16, Math.max(1, Math.floor(workingImg.naturalHeight / 8)))
        : 16;
      const cols = clampInt(colsEl.value, 1, maxCols, 1);
      const rows = clampInt(rowsEl.value, 1, maxRows, 1);
      const fps = clampNum(fpsEl.value, 0.5, 24, 4);
      const targetPx = clampInt(sizeEl.value, 64, 260, 152);
      if (writeBack) {
        colsEl.value = String(cols);
        rowsEl.value = String(rows);
        fpsEl.value = String(fps);
        sizeEl.value = String(targetPx);
      }
      return { cols, rows, fps, targetPx };
    }

    function normalizeImage(img, maxDim = 1280) {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (w <= maxDim && h <= maxDim) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0); // R25 readback canvas
        return c;
      }
      const ratio = Math.min(maxDim / w, maxDim / h);
      const nw = Math.max(1, Math.round(w * ratio));
      const nh = Math.max(1, Math.round(h * ratio));
      const c = document.createElement('canvas');
      c.width = nw;
      c.height = nh;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = true;
      g.drawImage(img, 0, 0, nw, nh);
      return c;
    }

    function encodeNormalizedCanvas(img) {
      let c = normalizeImage(img, 1280);
      let url = c.toDataURL('image/png');
      if (url.length > MAX_DATA_URL_LEN) {
        c = normalizeImage(img, 768);
        url = c.toDataURL('image/png');
      }
      return url;
    }

    // R48: sniff magic bytes + header dimensions BEFORE decode.
    // file.type is extension-derived, so an SVG/GIF/exe renamed to
    // .png passed the type gate, and a decompression bomb (tiny file,
    // 16000x16000 canvas) was only rejected AFTER the browser had
    // already allocated the full bitmap. Header dims let us reject
    // both up front. Returns {type,width,height} or null.
    function sniffImageHeader(bytes) {
      if (!bytes || bytes.length < 16) return null;
      const u32be = (o) => ((bytes[o] << 24) | (bytes[o + 1] << 16) |
        (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
      // PNG: 8-byte magic, IHDR width/height at 16/20
      if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
          bytes[3] === 0x47 && bytes[12] === 0x49 && bytes[13] === 0x48 &&
          bytes[14] === 0x44 && bytes[15] === 0x52) {
        return { type: 'image/png', width: u32be(16), height: u32be(20) };
      }
      // JPEG: SOI, then walk markers to SOF0/1/2 for dimensions
      if (bytes[0] === 0xff && bytes[1] === 0xd8) {
        let o = 2;
        while (o + 9 < bytes.length) {
          if (bytes[o] !== 0xff) return null;
          const marker = bytes[o + 1];
          if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
            return { type: 'image/jpeg',
              height: (bytes[o + 5] << 8) | bytes[o + 6],
              width: (bytes[o + 7] << 8) | bytes[o + 8] };
          }
          if (marker === 0xd9 || marker === 0xda) break;
          const segLen = (bytes[o + 2] << 8) | bytes[o + 3];
          if (segLen < 2) return null;
          o += 2 + segLen;
        }
        return { type: 'image/jpeg', width: 0, height: 0 };
      }
      // WebP: RIFF....WEBP + VP8 / VP8L / VP8X chunk
      if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 &&
          bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 &&
          bytes[10] === 0x42 && bytes[11] === 0x50) {
        const tag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
        const le24 = (o) => bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16);
        if (tag === 'VP8X' && bytes.length >= 30) {
          return { type: 'image/webp', width: le24(24) + 1, height: le24(27) + 1 };
        }
        if (tag === 'VP8L' && bytes.length >= 25) {
          const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
          return { type: 'image/webp',
            width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
        }
        if (tag === 'VP8 ' && bytes.length >= 30) {
          return { type: 'image/webp',
            width: (bytes[26] | (bytes[27] << 8)) & 0x3fff,
            height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
        }
        return { type: 'image/webp', width: 0, height: 0 };
      }
      return null;
    }
    function headerDimsTooBig(sniff) {
      return Boolean(sniff && sniff.width > 0 && sniff.height > 0 &&
        (sniff.width > MAX_IMAGE_DIM || sniff.height > MAX_IMAGE_DIM ||
         sniff.width * sniff.height > MAX_IMAGE_PIXELS));
    }

    function hasHighConfidenceWhiteBg(sourceImg) {
      try {
        const probe = normalizeImage(sourceImg, 96);
        const w = probe.width;
        const h = probe.height;
        if (w < 4 || h < 4) return false;
        const g = probe.getContext('2d');
        if (!g) return false;
        const d = g.getImageData(0, 0, w, h).data;

        const classify = (x, y) => {
          const idx = (y * w + x) * 4;
          const a = d[idx + 3];
          if (a < 20) return -1;
          if (a < 240) return 0;
          const r = d[idx], gr = d[idx + 1], b = d[idx + 2];
          const mx = Math.max(r, gr, b);
          const mn = Math.min(r, gr, b);
          const lum = (r + gr + b) / 3;
          return (mx - mn <= 18 && lum >= 228) ? 1 : 0;
        };

        let cornerWhite = 0;
        const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
        for (let i = 0; i < corners.length; i++) {
          if (classify(corners[i][0], corners[i][1]) === 1) cornerWhite++;
        }
        if (cornerWhite < 3) return false;

        let totalBorder = 0;
        let whiteBorder = 0;
        let transparentBorder = 0;
        const edgeWhite = [0, 0, 0, 0];
        const edgeTotal = [w, w, h, h];

        for (let x = 0; x < w; x++) {
          const top = classify(x, 0);
          if (top === 1) { whiteBorder++; edgeWhite[0]++; }
          else if (top === -1) transparentBorder++;
          totalBorder++;

          const bot = classify(x, h - 1);
          if (bot === 1) { whiteBorder++; edgeWhite[1]++; }
          else if (bot === -1) transparentBorder++;
          totalBorder++;
        }
        for (let y = 1; y < h - 1; y++) {
          const left = classify(0, y);
          if (left === 1) { whiteBorder++; edgeWhite[2]++; }
          else if (left === -1) transparentBorder++;
          totalBorder++;

          const right = classify(w - 1, y);
          if (right === 1) { whiteBorder++; edgeWhite[3]++; }
          else if (right === -1) transparentBorder++;
          totalBorder++;
        }
        if (classify(0, 0) === 1) edgeWhite[2]++;
        if (classify(0, h - 1) === 1) edgeWhite[2]++;
        if (classify(w - 1, 0) === 1) edgeWhite[3]++;
        if (classify(w - 1, h - 1) === 1) edgeWhite[3]++;

        if (totalBorder <= 0) return false;
        if (transparentBorder / totalBorder >= 0.15) return false;
        if (whiteBorder / totalBorder < 0.8) return false;

        let strongEdges = 0;
        for (let i = 0; i < 4; i++) {
          if (edgeTotal[i] > 0 && edgeWhite[i] / edgeTotal[i] >= 0.6) strongEdges++;
        }
        if (strongEdges < 3) return false;

        // Ensure interior contains non-white subject pixels so solid white images are untouched
        for (let gy = 1; gy <= 5; gy++) {
          const sy = Math.min(h - 1, Math.floor((gy * h) / 6));
          for (let gx = 1; gx <= 5; gx++) {
            const sx = Math.min(w - 1, Math.floor((gx * w) / 6));
            if (classify(sx, sy) === 0) return true;
          }
        }
        return false;
      } catch (_) {
        return false;
      }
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

      // Single-ring O(w*h) alpha feathering on light low-saturation halo pixels adjacent to cleared bg
      if (tail > 0) {
        for (let y = 0; y < h; y++) {
          const rowOff = y * w;
          for (let x = 0; x < w; x++) {
            const p = rowOff + x;
            if (visited[p]) continue;
            const idx = p * 4;
            const a = d[idx + 3];
            if (a === 0) continue;

            let bgNeighbors = 0;
            if (x > 0 && visited[p - 1]) bgNeighbors++;
            if (x + 1 < w && visited[p + 1]) bgNeighbors++;
            if (y > 0 && visited[p - w]) bgNeighbors++;
            if (y + 1 < h && visited[p + w]) bgNeighbors++;
            if (bgNeighbors === 0) continue;

            const r = d[idx], gr = d[idx + 1], b = d[idx + 2];
            const mx = Math.max(r, gr, b);
            const mn = Math.min(r, gr, b);
            const chroma = mx - mn;
            if (chroma > 44) continue;
            const lum = (r + gr + b) / 3;
            if (lum < 176) continue;

            const lumScore = Math.min(1, (lum - 176) / 48);
            const neutralScore = 1 - chroma / 44;
            const exposure = bgNeighbors >= 3 ? 0.95 : (bgNeighbors === 2 ? 0.88 : 0.78);
            const keepRatio = 1 - lumScore * neutralScore * exposure;
            d[idx + 3] = Math.max(0, Math.min(a, Math.round(a * keepRatio)));
          }
        }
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
      const { cols, rows } = getClampedParams(false);
      mapSectionEl.style.display = rows > 1 ? 'block' : 'none';
    }

    function rebuildRowSelectors(applySmartDefaults = true) {
      const { rows } = getClampedParams(false);
      const prevPreview = clampInt(previewRowSel.value, 0, rows - 1, 0);
      populateRowOptions(previewRowSel, rows, prevPreview);

      syncSingleVsSheetUI();
      const smart = window.PetApp.characters.getDefaultRowMap(rows);
      Object.keys(mapSelects).forEach((k) => {
        const val = applySmartDefaults ? smart[k] : clampInt(mapSelects[k].value, 0, rows - 1, 0);
        populateRowOptions(mapSelects[k], rows, val);
      });
    }

    function updateMeta() {
      if (!workingImg) return;
      const { cols, rows } = getClampedParams(false);
      const fw = Math.max(1, Math.floor(workingImg.naturalWidth / cols));
      const fh = Math.max(1, Math.floor(workingImg.naturalHeight / rows));
      imgInfoEl.textContent = `原图 ${workingImg.naturalWidth}×${workingImg.naturalHeight} · 单帧 ${fw}×${fh}`;
      syncSingleVsSheetUI();
    }

    function isImporterActive() {
      const panelEl = document.getElementById('toolbox-panel');
      if (panelEl && panelEl.classList.contains('hidden')) return false;
      if (!container.classList.contains('active')) return false;
      return true;
    }

    function isEditableElement(el) {
      if (!el || el.nodeType !== 1) return false;
      const tag = (el.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (el.isContentEditable) return true;
      return typeof el.closest === 'function'
        && Boolean(el.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'));
    }

    function getPastedImageFile(clipboardData) {
      if (!clipboardData) return null;
      if (clipboardData.items) {
        for (let i = 0; i < clipboardData.items.length; i++) {
          const item = clipboardData.items[i];
          if (!item || item.kind !== 'file') continue;
          const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
          if (!file) continue;
          const mime = String(file.type || item.type || '').toLowerCase();
          if (mime.startsWith('image/')) return file;
        }
      }
      if (clipboardData.files) {
        for (let i = 0; i < clipboardData.files.length; i++) {
          const file = clipboardData.files[i];
          if (file && String(file.type || '').toLowerCase().startsWith('image/')) {
            return file;
          }
        }
      }
      return null;
    }

    function isPreviewVisible() {
      if (!workingImg || !workingImg.complete || workingImg.naturalWidth <= 0) return false;
      if (document.visibilityState === 'hidden') return false;
      return isImporterActive();
    }

    function stopPreviewLoop() {
      if (previewAnimId !== null) {
        cancelAnimationFrame(previewAnimId);
        previewAnimId = null;
      }
    }

    function startPreviewLoop() {
      if (previewAnimId !== null) return;
      if (!isPreviewVisible()) return;
      previewStart = performance.now();

      const tick = (now) => {
        if (!isPreviewVisible()) {
          previewAnimId = null;
          return;
        }
        const { cols, rows, fps } = getClampedParams(false);
        const row = clampInt(previewRowSel.value, 0, rows - 1, 0);

        const fw = Math.floor(workingImg.naturalWidth / cols);
        const fh = Math.floor(workingImg.naturalHeight / rows);
        if (fw < 1 || fh < 1) {
          previewAnimId = requestAnimationFrame(tick);
          return;
        }
        const t = (now - previewStart) / 1000;
        const frameIdx = Math.floor(t * fps) % cols;

        pctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
        pctx.imageSmoothingEnabled = false;

        const scale = Math.min(72 / fw, 72 / fh);
        const dw = Math.max(1, Math.round(fw * scale));
        const dh = Math.max(1, Math.round(fh * scale));

        if (cols === 1 && rows === 1) {
          const preset = 'jelly';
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

    function syncPreviewLoop() {
      if (isPreviewVisible()) startPreviewLoop();
      else stopPreviewLoop();
    }

    function loadImageFile(file) {
      if (!file) return;
      if (!ALLOWED_IMG_TYPES.has(String(file.type || '').toLowerCase())) {
        setStatus('仅支持 PNG / WebP / JPEG 图片文件（不支持 SVG/GIF/HEIC）', true);
        return;
      }
      if (file.size > MAX_IMAGE_FILE_BYTES) {
        setStatus('图片文件过大（上限 8MB），请压缩后再导入', true);
        return;
      }
      const seq = ++loadSeq;
      beginLoading();
      // R48: read bytes first, sniff magic + header dims, only then
      // decode. A renamed SVG/GIF/exe or a decompression bomb is
      // rejected before the browser allocates a full bitmap.
      const readBytes = (typeof file.arrayBuffer === 'function')
        ? file.arrayBuffer()
        : new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = reject;
            r.readAsArrayBuffer(file);
          });
      readBytes.then((buf) => {
        if (seq !== loadSeq) return;
        const sniff = sniffImageHeader(new Uint8Array(buf));
        if (!sniff) {
          endLoading();
          setStatus('文件内容不是有效的 PNG/WebP/JPEG（扩展名与内容不符，或文件已损坏）', true);
          return;
        }
        if (headerDimsTooBig(sniff)) {
          endLoading();
          setStatus('图片分辨率过高（单边上限 8192px，总像素上限 2500 万），请缩小后再导入', true);
          return;
        }
        const objectUrl = URL.createObjectURL(
          new Blob([buf], { type: sniff.type }));
        const img = new Image();
        img.onerror = () => {
          if (seq !== loadSeq) return;
          endLoading();
          setStatus('无法解码该图片，请确认是有效的 PNG/WebP/JPEG 文件', true);
        };
        img.onload = () => {
          if (seq !== loadSeq) return;
          if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
            endLoading();
            setStatus('图片尺寸无效', true);
            return;
          }
          if (img.naturalWidth > MAX_IMAGE_DIM || img.naturalHeight > MAX_IMAGE_DIM || img.naturalWidth * img.naturalHeight > MAX_IMAGE_PIXELS) {
            endLoading();
            setStatus('图片分辨率过高（单边上限 8192px，总像素上限 2500 万），请缩小后再导入', true);
            return;
          }
          let nextDataUrl = '';
          try {
            nextDataUrl = encodeNormalizedCanvas(img);
          } catch (_) {
            // R48: tainted-canvas / encode failure used to throw out
            // of onload, leaving the loading state stuck forever.
            endLoading();
            setStatus('图片预处理失败（可能包含不支持的内容），请换一张试试', true);
            return;
          }
          if (nextDataUrl.length > MAX_DATA_URL_LEN) {
            endLoading();
            setStatus('编码后的图片超过 3MB 上限，请使用更小尺寸的图片', true);
            return;
          }
          const normImg = new Image();
          normImg.onerror = () => {
            if (seq !== loadSeq) return;
            endLoading();
            setStatus('图片预处理失败，请重试', true);
          };
          normImg.onload = () => {
            if (seq !== loadSeq) return;
            originalImg = img;
            workingDataUrl = nextDataUrl;
            workingImg = normImg;
            bgRemoved = false;
            btnBg.textContent = '一键去白底';
            editorEl.style.display = 'block';

            const w = normImg.naturalWidth;
            const h = normImg.naturalHeight;
            let isKnownSheet = false;
            if (w === 128 && h === 160) { colsEl.value = 4; rowsEl.value = 5; isKnownSheet = true; }
            else if (w === 960 && h === 960) { colsEl.value = 6; rowsEl.value = 6; isKnownSheet = true; }
            else { colsEl.value = 1; rowsEl.value = 1; }

            if (advancedEl) advancedEl.open = isKnownSheet;

            if (!nameEl.value.trim()) {
              const baseName = String(file.name || '').replace(/\.[^.]+$/, '').slice(0, 16);
              nameEl.value = (baseName && baseName.toLowerCase() !== 'image') ? baseName : '我的伙伴';
            }
            rebuildRowSelectors(true);
            updateMeta();
            markDirty();
            syncPreviewLoop();

            const defaultMsg = '图片已加载：单图可选动效性格预设，精灵图请展开「高级设置」核对行列与朝向！';
            if (!isKnownSheet && hasHighConfidenceWhiteBg(normImg)) {
              let autoUrl = '';
              try {
                autoUrl = removeWhiteBackground(img);
              } catch (_) {
                autoUrl = '';
              }
              if (autoUrl && autoUrl.length <= MAX_DATA_URL_LEN) {
                const autoImg = new Image();
                autoImg.onerror = () => {
                  if (seq !== loadSeq) return;
                  endLoading();
                  setStatus(defaultMsg);
                };
                autoImg.onload = () => {
                  if (seq !== loadSeq) return;
                  endLoading();
                  workingDataUrl = autoUrl;
                  workingImg = autoImg;
                  bgRemoved = true;
                  btnBg.textContent = '↩ 恢复原图';
                  updateMeta();
                  markDirty();
                  syncPreviewLoop();
                  setStatus('图片已加载：已自动去除白底，若效果不理想可点「恢复原图」。');
                };
                autoImg.src = autoUrl;
                return;
              }
            }
            endLoading();
            setStatus(defaultMsg);
          };
          normImg.src = nextDataUrl;
        };
        const prevOnload = img.onload;
        const prevOnerror = img.onerror;
        img.onload = () => { URL.revokeObjectURL(objectUrl); prevOnload(); };
        img.onerror = () => { URL.revokeObjectURL(objectUrl); prevOnerror(); };
        img.src = objectUrl;
      }).catch(() => {
        if (seq !== loadSeq) return;
        endLoading();
        setStatus('读取图片文件失败，请检查文件是否损坏', true);
      });
    }

    // Local-only anchor estimation (in-browser 64x64 alpha scan; never uploads or blocks import)
    function estimateLocalAnchors(img, fw, fh, sy = 0) {
      try {
        const sa = window.PetApp.spriteAnchors;
        if (!sa || typeof sa.estimateAnchorsFromAlpha !== 'function') return undefined;
        if (!img || !img.complete || img.naturalWidth <= 0 || fw <= 0 || fh <= 0) return undefined;
        const safeSy = Math.max(0, Math.min(Math.max(0, img.naturalHeight - fh), Math.floor(sy) || 0));
        const S = 64;
        const c = document.createElement('canvas');
        c.width = S;
        c.height = S;
        const g = c.getContext('2d', { willReadFrequently: true });
        if (!g) return undefined;
        g.clearRect(0, 0, S, S);
        g.drawImage(img, 0, safeSy, fw, fh, 0, 0, S, S);
        const rgba = g.getImageData(0, 0, S, S).data;
        const est = sa.estimateAnchorsFromAlpha(rgba, S, S);
        return typeof sa.sanitizeAnchors === 'function' ? sa.sanitizeAnchors(est) : est;
      } catch (_) {
        return undefined;
      }
    }

    function buildPayload() {
      const { cols, rows, fps, targetPx } = getClampedParams(true);
      const fw = Math.max(8, Math.floor(workingImg.naturalWidth / cols));
      const fh = Math.max(8, Math.floor(workingImg.naturalHeight / rows));
      const name = nameEl.value.trim().slice(0, 20) || '自定义伙伴';
      const lines = linesEl.value
        .split(/\r?\n/)
        .map((s) => s.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 20);

      const rowMap = {
        idle: clampInt(mapSelects.idle.value, 0, rows - 1, 0),
        walk: clampInt(mapSelects.walk.value, 0, rows - 1, 0),
        happy: clampInt(mapSelects.happy.value, 0, rows - 1, 0),
        drag: clampInt(mapSelects.drag.value, 0, rows - 1, 0),
        nap: clampInt(mapSelects.nap.value, 0, rows - 1, 0)
      };

      const payload = {
        id: generateUniqueCustomId(),
        name,
        rows,
        cols,
        fps,
        facing: facingEl.value === 'left' ? 'left' : 'right',
        motionPreset: 'jelly',
        rowMap,
        frameWidth: fw,
        frameHeight: fh,
        baseScale: Number((targetPx / Math.max(fw, fh)).toFixed(3)),
        greeting: lines[0] || `你好呀！我是 ${name}`,
        chatLines: lines.length > 0 ? lines : [`你好呀！我是 ${name}~`, '今天也要开心呀！'],
        sheetDataUrl: workingDataUrl
      };
      const anchors = estimateLocalAnchors(workingImg, fw, fh, rowMap.idle * fh);
      if (anchors) payload.anchors = anchors;
      return payload;
    }

    function persistCustomChar(payload) {
      const checkSanitized = window.PetApp.characters.sanitizeCustomChar
        ? window.PetApp.characters.sanitizeCustomChar(payload)
        : { ok: true, value: payload };
      if (!checkSanitized.ok) {
        setStatus(`角色数据校验失败：${checkSanitized.error}`, true);
        return false;
      }
      const clean = checkSanitized.value;

      const saved = api.storage.get('customCharacters', []);
      const list = Array.isArray(saved) ? saved.slice() : [];

      if (window.PetApp.license) {
        const check = window.PetApp.license.canAddCustomCharacter(list.length);
        if (!check.allowed) {
          setStatus(check.reason, true);
          api.say('升级 Pro 即可解锁无限自定义角色哦！', 3200, true);
          return false;
        }
      }

      const nextList = list.concat([clean]);
      try {
        if (JSON.stringify(nextList).length > MAX_CUSTOM_STORAGE_BYTES) {
          setStatus('自定义角色存储空间已达上限（12MB），请先删除不需要的角色', true);
          return false;
        }
      } catch (_) {
        setStatus('角色数据序列化失败', true);
        return false;
      }

      // Register in memory first; only write to storage if registration succeeds
      try {
        window.PetApp.characters.registerCustom(clean);
      } catch (err) {
        setStatus(`角色注册失败：${err.message || '数据无效'}`, true);
        return false;
      }

      api.storage.set('customCharacters', nextList);
      if (typeof api.storage.flush === 'function') api.storage.flush();
      api.setCharacter(clean.id);
      setStatus(clean.anchors
        ? `已保存「${clean.name}」并切换上桌！（动作锚点已在本地估算）`
        : `已保存「${clean.name}」并切换上桌！`);
      return clean.id;
    }

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        fileInput.click();
      }
    });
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

    rowsEl.addEventListener('input', () => { rebuildRowSelectors(true); updateMeta(); markDirty(); });
    colsEl.addEventListener('input', () => { updateMeta(); markDirty(); });
    [colsEl, rowsEl, fpsEl, sizeEl].forEach((el) => {
      el.addEventListener('change', () => {
        getClampedParams(true);
        rebuildRowSelectors(false);
        updateMeta();
        markDirty();
      });
    });
    [facingEl, nameEl, linesEl].forEach((el) => {
      el.addEventListener('input', markDirty);
      el.addEventListener('change', markDirty);
    });

    Object.values(mapSelects).forEach((sel) => {
      sel.addEventListener('change', () => {
        previewRowSel.value = sel.value;
        markDirty();
      });
    });

    btnBg.addEventListener('click', () => {
      if (!originalImg) return;
      let nextUrl;
      try {
        nextUrl = !bgRemoved
          ? removeWhiteBackground(originalImg)
          : encodeNormalizedCanvas(originalImg);
      } catch (_) {
        setStatus('图片处理失败，请重试', true);
        return;
      }
      if (nextUrl.length > MAX_DATA_URL_LEN) {
        setStatus('处理后的图片超过 3MB 上限', true);
        return;
      }
      const nextBgRemoved = !bgRemoved;
      const nextImg = new Image();
      nextImg.onerror = () => setStatus('更新预览图失败', true);
      nextImg.onload = () => {
        workingDataUrl = nextUrl;
        workingImg = nextImg;
        bgRemoved = nextBgRemoved;
        btnBg.textContent = bgRemoved ? '↩ 恢复原图' : '一键去白底';
        setStatus(bgRemoved ? '已自动去除边缘白底！' : '已恢复原图。');
        updateMeta();
        markDirty();
        syncPreviewLoop();
      };
      nextImg.src = nextUrl;
    });

    btnSave.addEventListener('click', () => {
      if (isSaving) return;
      if (!workingImg || !workingDataUrl) {
        setStatus('请先选择一张图片', true);
        return;
      }
      if (!hasUnsavedChanges) {
        setStatus('当前角色已保存，修改配置或换图后可再次保存');
        return;
      }
      isSaving = true;
      btnSave.disabled = true;
      try {
        const ok = persistCustomChar(buildPayload());
        if (ok) {
          hasUnsavedChanges = false;
          btnSave.textContent = '已保存';
        } else {
          btnSave.disabled = false;
        }
      } finally {
        isSaving = false;
      }
    });

    btnExport.addEventListener('click', () => {
      if (!workingImg || !workingDataUrl) {
        setStatus('请先选择一张图片再导出', true);
        return;
      }
      const lic = window.PetApp.license;
      const hasAccess = lic && (typeof lic.hasProAccess === 'function' ? lic.hasProAccess() : lic.isPro());
      if (lic && !hasAccess) {
        setStatus('导出分享角色包为 Pro 功能（可在「换装」页免费试用 7 天或激活）', true);
        return;
      }
      const payload = buildPayload();
      // R8: export a full pet pack v2 — character + dialogue pack built
      // from the custom lines + starter behaviors, so the friend who
      // imports it gets the pet's personality, not just its picture.
      let pack = { format: 'dango-pet-char-v1', character: payload };
      const petPack = window.PetApp.petPack;
      if (petPack && typeof petPack.buildPack === 'function') {
        const dialogues = petPack.starterDialogues({
          idle_chatter: payload.chatLines || []
        });
        pack = petPack.buildPack({
          manifest: {
            name: payload.name,
            description: '由团子桌宠导出'
          },
          character: payload,
          dialogues
        });
      }
      const blob = new Blob([JSON.stringify(pack)], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${payload.name}.dangochar.json`;
      a.click();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1500);
      setStatus('宠物包已导出（含台词包），发给朋友即可一键导入！');
    });

    btnJsonImport.addEventListener('click', () => jsonFileInput.click());
    jsonFileInput.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      jsonFileInput.value = '';
      if (!f) return;
      if (f.size > MAX_JSON_PACK_BYTES) {
        setStatus('角色包文件过大（上限 4MB）', true);
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => setStatus('读取角色包文件失败', true);
      reader.onload = () => {
        try {
          // R8: parse through pet-pack (v2 + legacy v1 + bare character).
          // A v2 pack's dialogue/behavior part installs alongside the
          // character; validation failures reject the whole pack.
          let packToInstall = null;
          let rawCh = null;
          const petPack = window.PetApp.petPack;
          if (petPack && typeof petPack.parsePackText === 'function') {
            const builtinPools = window.PetApp.dialoguePools &&
              window.PetApp.dialoguePools.packs &&
              window.PetApp.dialoguePools.packs.neutral &&
              window.PetApp.dialoguePools.packs.neutral.scenes
              ? Object.keys(window.PetApp.dialoguePools.packs.neutral.scenes)
              : [];
            const res = petPack.parsePackText(String(reader.result || ''), { builtinPools });
            if (!res.valid) {
              throw new Error((res.errors[0] && res.errors[0].message) || '宠物包校验失败');
            }
            if (!res.pack.character) {
              throw new Error('这个宠物包没有角色图片，请到「邮局」导入台词/行为包');
            }
            rawCh = res.pack.character;
            if (res.pack.dialogues || res.pack.behaviors) packToInstall = res.pack;
          } else {
            const parsed = JSON.parse(reader.result);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              throw new Error('无效格式');
            }
            if (parsed.format !== undefined && parsed.format !== 'dango-pet-char-v1') {
              throw new Error('不支持的角色包版本');
            }
            rawCh = (parsed.character && typeof parsed.character === 'object' && !Array.isArray(parsed.character))
              ? parsed.character
              : parsed;
          }
          const candidate = Object.assign({}, rawCh, {
            id: generateUniqueCustomId()
          });
          // P1-5: character packs go through the same decode + normalize +
          // re-encode pipeline as direct image import. The pack's embedded
          // image is never persisted as-is: it is decoded (rejects corrupt /
          // bomb payloads at real pixel size), capped, and re-encoded, and
          // frame geometry is rescaled to the normalized sheet.
          const rawSheet = typeof candidate.sheetDataUrl === 'string' ? candidate.sheetDataUrl : '';
          if (!rawSheet) throw new Error('角色包缺少图片数据');
          // R48: same pre-decode sniff for pack images (base64 prefix
          // is enough for magic + header dims).
          const b64 = rawSheet.replace(/^data:[^,]*,/, '').slice(0, 4096);
          let packSniff = null;
          try {
            const bin = atob(b64);
            const head = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) head[i] = bin.charCodeAt(i);
            packSniff = sniffImageHeader(head);
          } catch (_) { packSniff = null; }
          if (!packSniff) throw new Error('角色包图片不是有效的 PNG/WebP/JPEG，已拒绝导入');
          if (headerDimsTooBig(packSniff)) {
            throw new Error('角色包图片分辨率过高（单边上限 8192px，总像素上限 2500 万），已拒绝导入');
          }
          beginLoading();
          const packImg = new Image();
          packImg.onerror = () => {
            endLoading();
            setStatus('角色包图片无法解码，已拒绝导入', true);
          };
          packImg.onload = () => {
            try {
              if (packImg.naturalWidth <= 0 || packImg.naturalHeight <= 0 ||
                  packImg.naturalWidth > MAX_IMAGE_DIM || packImg.naturalHeight > MAX_IMAGE_DIM ||
                  packImg.naturalWidth * packImg.naturalHeight > MAX_IMAGE_PIXELS) {
                endLoading();
                setStatus('角色包图片分辨率过高（单边上限 8192px，总像素上限 2500 万），已拒绝导入', true);
                return;
              }
              const normalizedUrl = encodeNormalizedCanvas(packImg);
              if (normalizedUrl.length > MAX_DATA_URL_LEN) {
                endLoading();
                setStatus('角色包图片处理后超过 3MB 上限，已拒绝导入', true);
                return;
              }
              const normImg = new Image();
              normImg.onerror = () => {
                endLoading();
                setStatus('角色包图片预处理失败，已拒绝导入', true);
              };
              normImg.onload = () => {
                endLoading();
                const cols = Math.max(1, Math.min(24, Math.floor(Number(candidate.cols)) || 1));
                const rows = Math.max(1, Math.min(16, Math.floor(Number(candidate.rows)) || 1));
                const fw = Math.max(8, Math.floor(normImg.naturalWidth / cols));
                const fh = Math.max(8, Math.floor(normImg.naturalHeight / rows));
                const prevFw = Math.max(8, Math.floor(Number(candidate.frameWidth)) || fw);
                const prevScale = Number(candidate.baseScale);
                const rescaled = Number.isFinite(prevScale) && prevScale > 0
                  ? prevScale * (prevFw / fw)
                  : Number((160 / Math.max(fw, fh)).toFixed(3));
                const savedId = persistCustomChar(Object.assign({}, candidate, {
                  sheetDataUrl: normalizedUrl,
                  frameWidth: fw,
                  frameHeight: fh,
                  baseScale: Number(rescaled.toFixed(3))
                }));
                if (savedId && packToInstall && typeof api.installPack === 'function') {
                  const installed = api.installPack(packToInstall, savedId);
                  if (installed && installed.ok) {
                    setStatus('宠物包已导入，台词包与行为包已启用！');
                  } else {
                    setStatus('角色已导入，但台词/行为包安装失败（' +
                      ((installed && installed.reason) || '未知') + '），可在邮局重试', true);
                  }
                }
              };
              normImg.src = normalizedUrl;
            } catch (err) {
              endLoading();
              setStatus(`角色包导入失败：${err && err.message ? err.message : '图片处理异常'}`, true);
            }
          };
          packImg.src = rawSheet;
        } catch (err) {
          setStatus(err && err.message && err.message !== 'Unexpected token'
            ? `角色包无效：${err.message}`
            : '角色包文件格式不正确', true);
        }
      };
      reader.readAsText(f);
    });

    // Start/stop preview rAF strictly based on panel + tab + document visibility
    const onVisibilityChange = () => syncPreviewLoop();
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onPaste = (e) => {
      if (!isImporterActive()) return;
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
      const imgFile = getPastedImageFile(e.clipboardData);
      if (!imgFile) return;
      e.preventDefault();
      loadImageFile(imgFile);
    };
    document.addEventListener('paste', onPaste);

    let panelObserver = null;
    const panelEl = document.getElementById('toolbox-panel');
    if (panelEl && typeof MutationObserver === 'function') {
      panelObserver = new MutationObserver(() => syncPreviewLoop());
      panelObserver.observe(panelEl, { attributes: true, attributeFilter: ['class'] });
    }

    this.onShow = () => syncPreviewLoop();
    this.onHide = () => stopPreviewLoop();

    return () => {
      endLoading();
      stopPreviewLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('paste', onPaste);
      if (panelObserver) {
        panelObserver.disconnect();
        panelObserver = null;
      }
    };
  }
});
