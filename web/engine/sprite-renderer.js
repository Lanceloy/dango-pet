window.PetApp = window.PetApp || {};

(function () {
  // R10: cache caps come from perf-budget.js (loaded before this script).
  const MAX_IMAGE_CACHE = window.PetApp.perfBudget.CACHE_CAPS.image;
  const MAX_BOUNDS_CACHE = window.PetApp.perfBudget.CACHE_CAPS.bounds;
  const imageCache = new Map();
  const boundsCache = new Map();
  const offCanvas = document.createElement('canvas');
  const offCtx = offCanvas.getContext('2d');
  const tintCanvas = document.createElement('canvas');
  const tintCtx = tintCanvas.getContext('2d');
  let lastTintImg = null;
  let lastTintKey = '';
  // ANIM 2026-12-26: turn anticipation (compress+settle 140ms, easeOutBack)
  const turnState = { dir: 1, start: -1 };
  function turnScale(pet, reducedMotion) {
    if (reducedMotion || !pet) return { x: 1, y: 1 };
    const dir = pet.dir === -1 ? -1 : 1;
    const now = pet.animTime || 0;
    if (dir !== turnState.dir) { turnState.dir = dir; turnState.start = now; }
    const p = turnState.start < 0 ? 1 : Math.min(1, (now - turnState.start) / 0.14);
    if (p >= 1) return { x: 1, y: 1 };
    const e = 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2); // easeOutBack-ish
    return { x: 0.78 + 0.22 * Math.min(1, e), y: 0.94 + 0.06 * Math.min(1, e) }; // y never >1: stretch cap safe
  }
  const scanCanvas = document.createElement('canvas');
  const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true }); // R25 getImageData readback canvas

  // Hoisted pixel art maps & palettes (avoids per-frame allocation)
  // R10: pixel maps/palettes live in sprite-maps.js (loaded before this
  // script in index.html; app.js ensureModules retries a missing module).
  const spriteMaps = window.PetApp.spriteMaps;
  const ACC_SHADES_MAP = spriteMaps.ACC_SHADES_MAP;
  const ACC_SHADES_PAL = spriteMaps.ACC_SHADES_PAL;
  const ACC_SPROUT_MAP = spriteMaps.ACC_SPROUT_MAP;
  const ACC_SPROUT_PAL = spriteMaps.ACC_SPROUT_PAL;
  const ACC_CROWN_MAP = spriteMaps.ACC_CROWN_MAP;
  const ACC_CROWN_PAL = spriteMaps.ACC_CROWN_PAL;
  const ACC_HALO_MAP = spriteMaps.ACC_HALO_MAP;
  const ACC_HALO_PAL = spriteMaps.ACC_HALO_PAL;
  const OVERLAY_SWEAT_MAP = spriteMaps.OVERLAY_SWEAT_MAP;
  const OVERLAY_QMARK_MAP = spriteMaps.OVERLAY_QMARK_MAP;
  const OVERLAY_PAW_MAP = spriteMaps.OVERLAY_PAW_MAP;
  const UNIVERSAL_ACC_IDS = spriteMaps.UNIVERSAL_ACC_IDS;

  // Pre-allocated hot-path scratch objects (zero per-frame allocation)
  const scratchAnchors = {
    headTopX: 0.5, headTopY: 0.14,
    feetX: 0.5, feetY: 0.94,
    comX: 0.5, comY: 0.54,
    eyeX: 0.5, eyeY: 0.34,
    facing: null
  };
  const scratchPoseOpts = {
    userScale: 1,
    reducedMotion: false,
    isMultiFrame: false,
    ampScale: 1,
    animTime: 0,
    stateKey: 'idle',
    petDir: 1
  };
  const scratchPoseDeform = {
    hopY: 0,
    screenLeanX: 0,
    topLeanX: 0,
    wobbleX: 0,
    rot: 0,
    scaleX: 1,
    scaleY: 1,
    bellyBulge: 0,
    headSquish: 0,
    reactionOverlay: '',
    idleOverlay: '',
    napOverlay: '',
    showSweat: 0,
    pawTap: 0,
    pawSide: 0,
    starePerk: 0,
    beat: 0,
    patDir: 0,
    suppressMicro: false,
    isLifted: false
  };
  const scratchOverlayAnchors = {
    headX: 0, headY: 0,
    feetX: 0, feetY: 0,
    eyeX: 0, eyeY: 0,
    contentW: 0, contentH: 0
  };
  const scratchSliceDeform = {
    topLeanX: 0,
    wobbleX: 0,
    bellyBulge: 0,
    headSquish: 0,
    bounds: null
  };
  const scratchEmotionExtra = {
    trick: '',
    microType: null,
    microDir: 1,
    microProgress: 0,
    napEntering: false
  };
  const scratchStepOut = { dt: 0, estVx: 0 }; const scratchRigOut = { headLeanPx: 0, eyeLeanPx: 0 }; const scratchGaitCycle = {}; // R14

  function resolveAnchorsSafe(charDef, bounds, out) {
    const sa = window.PetApp.spriteAnchors;
    if (sa && typeof sa.resolveAnchors === 'function') {
      return sa.resolveAnchors(charDef, bounds, out);
    }
    const midX = bounds ? (bounds.minX + bounds.maxX) * 0.5 : 0.5;
    const midY = bounds ? (bounds.minY + bounds.maxY) * 0.5 : 0.54;
    out.headTopX = bounds && Number.isFinite(bounds.headCenterX) ? bounds.headCenterX : midX;
    out.headTopY = bounds && Number.isFinite(bounds.headCrownY) ? bounds.headCrownY : (bounds ? bounds.minY : 0.14);
    out.feetX = midX;
    out.feetY = bounds ? bounds.maxY : 0.94;
    out.comX = midX;
    out.comY = midY;
    out.eyeX = bounds && Number.isFinite(bounds.eyeCenterX) ? bounds.eyeCenterX : out.headTopX;
    out.eyeY = bounds && Number.isFinite(bounds.estEyeY) ? bounds.estEyeY : 0.34;
    out.facing = null;
    return out;
  }

  function computePoseDeformSafe(pose, opts, out) {
    const sa = window.PetApp.spriteAnchors;
    if (sa && typeof sa.computePoseDeform === 'function') {
      return sa.computePoseDeform(pose, opts, out);
    }
    out.hopY = 0; out.screenLeanX = 0; out.topLeanX = 0; out.wobbleX = 0;
    out.rot = 0; out.scaleX = 1; out.scaleY = 1; out.bellyBulge = 0; out.headSquish = 0;
    out.reactionOverlay = ''; out.idleOverlay = ''; out.napOverlay = '';
    out.showSweat = 0; out.pawTap = 0; out.pawSide = 0; out.starePerk = 0;
    out.beat = 0; out.patDir = 0; out.suppressMicro = false; out.isLifted = false;
    return out;
  }

  function clampStretchYSafe(baseY, extraY, reducedMotion) {
    const sa = window.PetApp.spriteAnchors;
    if (sa && typeof sa.clampCombinedStretchY === 'function') {
      return sa.clampCombinedStretchY(baseY, extraY, reducedMotion);
    }
    const b = (Number.isFinite(baseY) && baseY > 0) ? baseY : 1;
    const e = (Number.isFinite(extraY) && extraY > 0) ? extraY : 1;
    return clamp(b * e, 0.68, reducedMotion ? 1.15 : 1.25);
  }

  function clampScaleXSafe(baseX, extraX) {
    const sa = window.PetApp.spriteAnchors;
    if (sa && typeof sa.clampCombinedScaleX === 'function') {
      return sa.clampCombinedScaleX(baseX, extraX);
    }
    const b = (Number.isFinite(baseX) && baseX > 0) ? baseX : 1;
    const e = (Number.isFinite(extraX) && extraX > 0) ? extraX : 1;
    return clamp(b * e, 0.72, 1.32);
  }

  // Cached radial sprites for electric aura (replaces 3 per-frame createRadialGradient calls)
  function makeRadialSprite(size, stops) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const gctx = c.getContext('2d');
    const r = size / 2;
    const grad = gctx.createRadialGradient(r, r, r * 0.08, r, r, r);
    for (let i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i][0], stops[i][1]);
    }
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, size, size);
    return c;
  }

  let electricHaloSprite = null;
  let electricCheekSprite = null;
  function getElectricHaloSprite() {
    if (!electricHaloSprite) {
      electricHaloSprite = makeRadialSprite(96, [
        [0, 'rgba(255, 245, 110, 0.95)'],
        [0.6, 'rgba(255, 210, 30, 0.38)'],
        [1, 'rgba(255, 210, 30, 0)']
      ]);
    }
    return electricHaloSprite;
  }
  function getElectricCheekSprite() {
    if (!electricCheekSprite) {
      electricCheekSprite = makeRadialSprite(48, [
        [0, 'rgba(255, 255, 255, 0.95)'],
        [0.45, 'rgba(255, 95, 65, 0.72)'],
        [1, 'rgba(255, 220, 40, 0)']
      ]);
    }
    return electricCheekSprite;
  }

  function lruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
  }

  function lruSet(map, key, val, maxSize) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxSize) {
      const oldestKey = map.keys().next().value;
      map.delete(oldestKey);
    }
  }

  function hashStr(str) {
    const s = String(str || '');
    let h = 2166136261;
    const step = s.length > 2048 ? Math.floor(s.length / 512) : 1;
    for (let i = 0; i < s.length; i += step) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `${s.length.toString(36)}_${(h >>> 0).toString(36)}`;
  }

  function makeBoundsKey(charDef, img, suffix) {
    const fw = charDef.frameWidth || 32;
    const fh = charDef.frameHeight || 32;
    return `${charDef.id}|${img.naturalWidth}x${img.naturalHeight}|${fw}x${fh}|${hashStr(charDef.sheetUrl)}|${suffix}`;
  }

  function drawBrokenSpritePlaceholder(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 244, 224, 0.9)';
    ctx.strokeStyle = '#d9383a';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x + 1, y + 1, Math.max(2, w - 2), Math.max(2, h - 2));
    ctx.setLineDash([]);
    ctx.fillStyle = '#d9383a';
    ctx.font = `bold ${Math.max(12, Math.round(Math.min(w, h) * 0.42))}px "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', x + w / 2, y + h / 2);
    ctx.restore();
  }

  // Persistent per-frame procedural animation state (soft physics, micro-behaviors, trails)
  const animState = {
    lastAnimTime: 0,
    lastCharId: '',
    lastState: 'idle',
    lastX: null,
    stateElapsed: 0,
    // Drag scruff-hold pendulum physics
    dragAngle: 0,
    dragAngleVel: 0,
    // Trot braking overshoot
    brakeImpulse: 0,
    brakeVel: 0,
    // Idle autonomous micro-behaviors
    microType: null,
    microElapsed: 0,
    microDuration: 1.0,
    microDir: 1,
    nextMicroIn: 3.5,
    // Randomized salute tricks
    saluteTrick: 'tripleHop',
    lastSaluteTrick: '',
    // Ghost afterimage trail (for float preset)
    trail: [],
    trailTick: 0
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function getSheetImage(url, onLoadCb) {
    if (!url || typeof url !== 'string') return null;
    let img = lruGet(imageCache, url);
    if (!img) {
      img = new Image();
      img._loadFailed = false;
      img.addEventListener('error', () => {
        img._loadFailed = true;
        console.warn('[SpriteRenderer] Failed to load sheet image:', url.slice(0, 80));
      });
      img.addEventListener('load', () => {
        img._loadFailed = false;
      });
      img.src = url;
      lruSet(imageCache, url, img, MAX_IMAGE_CACHE);
    }
    if (onLoadCb && !img.complete && !img._loadFailed) {
      img.addEventListener('load', onLoadCb, { once: true });
      img.addEventListener('error', onLoadCb, { once: true });
    }
    return img;
  }

  // Smart one-time color & silhouette scan:
  // 1) Detects skin-tone face clusters so tall hats (e.g., Reborn fedora), horns, hair & patting hands never pull sunglasses up!
  // 2) For non-human sprites (Pikachu, Gengar, cats), skips narrow top ears/antennas to locate the true skull/eye line.
  function getContentBounds(img, sx, sy, fw, fh, cacheKey) {
    const cached = lruGet(boundsCache, cacheKey);
    if (cached) return cached;
    const fallback = {
      minX: 0.14, maxX: 0.86, minY: 0.12, maxY: 0.94,
      headCenterX: 0.5, headWidth: 0.42, headCrownY: 0.15,
      eyeCenterX: 0.5, estEyeY: 0.35, estEyeWidth: 0.25
    };
    if (!img || !img.complete || img._loadFailed || img.naturalWidth <= 0 || fw <= 0 || fh <= 0) return fallback;

    try {
      const S = 64;
      if (scanCanvas.width !== S || scanCanvas.height !== S) {
        scanCanvas.width = S;
        scanCanvas.height = S;
      }
      scanCtx.clearRect(0, 0, S, S);
      scanCtx.drawImage(img, sx, sy, fw, fh, 0, 0, S, S);
      const data = scanCtx.getImageData(0, 0, S, S).data;
      const mask = new Uint8Array(S * S);

      let minX = S, maxX = -1, minY = S, maxY = -1;
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          if (data[(y * S + x) * 4 + 3] > 28) {
            mask[y * S + x] = 1;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX || maxY < minY) {
        lruSet(boundsCache, cacheKey, fallback, MAX_BOUNDS_CACHE);
        return fallback;
      }

      const bodyW = Math.max(1, maxX - minX + 1);
      const bodyH = Math.max(1, maxY - minY + 1);

      // Step A: Scan upper body band for core head center & width (ignoring protruding wings/arms)
      const yStart = Math.max(0, Math.floor(minY + bodyH * 0.18));
      const yEnd = Math.min(S - 1, Math.ceil(minY + bodyH * 0.48));
      const centers = [];
      const widths = [];

      for (let y = yStart; y <= yEnd; y++) {
        let bestLen = 0;
        let bestCenter = 0;
        let runStart = -1;
        for (let x = 0; x <= S; x++) {
          const solid = (x < S) && mask[y * S + x] === 1;
          if (solid && runStart === -1) {
            runStart = x;
          } else if (!solid && runStart !== -1) {
            const len = x - runStart;
            if (len > bestLen) {
              bestLen = len;
              bestCenter = (runStart + x - 1) * 0.5;
            }
            runStart = -1;
          }
        }
        if (bestLen >= 4) {
          centers.push(bestCenter);
          widths.push(bestLen);
        }
      }

      let headCenterPx = (minX + maxX) * 0.5;
      let headWidthPx = bodyW * 0.58;
      if (centers.length > 0) {
        centers.sort((a, b) => a - b);
        widths.sort((a, b) => a - b);
        headCenterPx = centers[Math.floor(centers.length * 0.5)];
        const rawW = widths[Math.floor(widths.length * 0.65)];
        headWidthPx = clamp(rawW, bodyW * 0.28, bodyW * 0.78);
      }

      // Find actual top crown Y along central strip (skips tall side ears/horns)
      const cxInt = Math.round(headCenterPx);
      let crownY = minY;
      let foundCrown = false;
      for (let y = minY; y <= maxY && !foundCrown; y++) {
        for (let x = Math.max(0, cxInt - 2); x <= Math.min(S - 1, cxInt + 2); x++) {
          if (mask[y * S + x]) {
            crownY = y;
            foundCrown = true;
            break;
          }
        }
      }

      // Step B: Skin-tone Face Cluster Detection (completely bypasses tall hats, crowns, helmets, dark hair!)
      const xLoFace = Math.max(0, Math.floor(minX + bodyW * 0.14));
      const xHiFace = Math.min(S - 1, Math.ceil(maxX - bodyW * 0.14));
      const yHiFace = Math.min(S - 1, Math.ceil(minY + bodyH * 0.72));
      const skinRows = [];

      for (let y = minY; y <= yHiFace; y++) {
        const rxs = [];
        for (let x = xLoFace; x <= xHiFace; x++) {
          const idx = (y * S + x) * 4;
          const a = data[idx + 3];
          if (a <= 120) continue;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          if (r > 246 && g > 246 && b > 246) continue;
          if (r >= 180 && g >= 120 && b >= 80 && r > g + 3 && g >= b - 12 && (r - b) >= 12 && (r - b) <= 110) {
            rxs.push(x);
          }
        }
        if (rxs.length >= 3) {
          skinRows.push({ y, rxs });
        }
      }

      // Group skin rows into contiguous vertical clusters (allow <= 2px vertical gap for bangs/eyes)
      const clusters = [];
      for (let i = 0; i < skinRows.length; i++) {
        const row = skinRows[i];
        if (clusters.length === 0 || row.y - clusters[clusters.length - 1][clusters[clusters.length - 1].length - 1].y > 3) {
          clusters.push([row]);
        } else {
          clusters[clusters.length - 1].push(row);
        }
      }

      // Score clusters: prefer dense face cluster in 14%..62% height (handles both normal heads & tall hats like Reborn!)
      let bestCluster = null;
      let bestScore = -1;
      for (let i = 0; i < clusters.length; i++) {
        const cl = clusters[i];
        let totalPx = 0;
        for (let j = 0; j < cl.length; j++) totalPx += cl[j].rxs.length;
        const hSpan = cl[cl.length - 1].y - cl[0].y + 1;
        if (totalPx < 12 || hSpan < 3) continue;
        const midFrac = ((cl[0].y + cl[cl.length - 1].y) * 0.5 - minY) / bodyH;
        const posWeight = midFrac < 0.14 ? 0.25 : (midFrac <= 0.62 ? 1.0 : 0.45);
        const score = totalPx * posWeight;
        if (score > bestScore) {
          bestScore = score;
          bestCluster = cl;
        }
      }

      let eyeCenterPx = headCenterPx;
      let estEyePx = crownY + (maxY - crownY) * 0.27;
      let estEyeWidthPx = clamp(headWidthPx * 0.62, bodyW * 0.22, bodyW * 0.56);

      if (bestCluster) {
        const allFxs = [];
        const spans = [];
        for (let j = 0; j < bestCluster.length; j++) {
          const rxs = bestCluster[j].rxs;
          for (let k = 0; k < rxs.length; k++) allFxs.push(rxs[k]);
          spans.push(rxs[rxs.length - 1] - rxs[0] + 1);
        }
        allFxs.sort((a, b) => a - b);
        spans.sort((a, b) => a - b);
        const fMinY = bestCluster[0].y;
        const fMaxY = bestCluster[bestCluster.length - 1].y;
        eyeCenterPx = allFxs[Math.floor(allFxs.length * 0.5)];
        const fWidth = spans[Math.floor(spans.length * 0.85)];
        estEyePx = fMinY + (fMaxY - fMinY) * 0.40;
        estEyeWidthPx = clamp(fWidth * 0.92, bodyW * 0.22, bodyW * 0.58);
      } else {
        // Non-human character fallback (Pikachu, Gengar, cats): skip narrow protruding ears/horns/antennas
        let skullY = crownY;
        const skullScanEnd = Math.min(S - 1, Math.floor(minY + bodyH * 0.55));
        for (let y = crownY; y <= skullScanEnd; y++) {
          let rowSolid = 0;
          for (let x = minX; x <= maxX; x++) {
            if (mask[y * S + x]) rowSolid++;
          }
          if (rowSolid >= headWidthPx * 0.55) {
            skullY = y;
            break;
          }
        }
        estEyePx = skullY + (maxY - skullY) * 0.30;
      }

      const res = {
        minX: minX / S,
        maxX: (maxX + 1) / S,
        minY: minY / S,
        maxY: (maxY + 1) / S,
        headCenterX: headCenterPx / S,
        headWidth: headWidthPx / S,
        headCrownY: crownY / S,
        eyeCenterX: eyeCenterPx / S,
        estEyeY: estEyePx / S,
        estEyeWidth: estEyeWidthPx / S
      };
      lruSet(boundsCache, cacheKey, res, MAX_BOUNDS_CACHE);
      return res;
    } catch (_) {
      // Do not permanently cache transient getImageData failures
      return fallback;
    }
  }

  function prepareTintedSource(img, sx, sy, fw, fh, tintColor) {
    const key = `${sx},${sy},${fw},${fh},${tintColor}`;
    if (lastTintImg === img && lastTintKey === key && tintCanvas.width === fw && tintCanvas.height === fh) {
      return tintCanvas;
    }
    if (tintCanvas.width !== fw || tintCanvas.height !== fh) {
      tintCanvas.width = fw;
      tintCanvas.height = fh;
    }
    tintCtx.clearRect(0, 0, fw, fh);
    tintCtx.globalCompositeOperation = 'source-over';
    tintCtx.imageSmoothingEnabled = false;
    tintCtx.drawImage(img, sx, sy, fw, fh, 0, 0, fw, fh);
    tintCtx.globalCompositeOperation = 'source-atop';
    tintCtx.fillStyle = tintColor;
    tintCtx.fillRect(0, 0, fw, fh);
    tintCtx.globalCompositeOperation = 'source-over';
    lastTintImg = img;
    lastTintKey = key;
    return tintCanvas;
  }

  // Horizontal-slice soft-body jelly renderer (feet anchored, smooth quadratic bend & belly bulge)
  function drawSlicedSprite(ctx, src, sx, sy, fw, fh, destX, destY, drawW, drawH, deform) {
    const SLICES = 18;
    const topLeanX = deform.topLeanX || 0;
    const wobbleX = deform.wobbleX || 0;
    const bellyBulge = deform.bellyBulge || 0;
    const headSquish = deform.headSquish || 0; // positive compresses top downward like mochi
    const minY = deform.bounds ? deform.bounds.minY : 0;
    const maxY = deform.bounds ? deform.bounds.maxY : 1;
    const spanY = Math.max(0.15, maxY - minY);

    const srcSliceH = fh / SLICES;
    const dstSliceH = drawH / SLICES;

    for (let i = 0; i < SLICES; i++) {
      const yNormTop = i / SLICES;
      const yNormMid = (i + 0.5) / SLICES;
      // u = 0 at character's actual feet, u = 1 at character's actual head top
      const u = clamp((maxY - yNormMid) / spanY, 0, 1);

      const shiftX = topLeanX * (u * u) + wobbleX * Math.sin(u * Math.PI);
      const widthScale = 1 + bellyBulge * Math.sin(u * Math.PI) + headSquish * 0.14 * u;
      const sliceW = drawW * widthScale;
      const sliceX = destX + (drawW - sliceW) / 2 + shiftX;

      // Top compresses downward slightly more than base when headSquish > 0
      const yCompressOffset = headSquish * drawH * 0.16 * (u * u);
      const sliceY = destY + yNormTop * drawH + yCompressOffset;
      const sliceH = dstSliceH * (1 - headSquish * 0.14 * u) + 0.85;

      ctx.drawImage(
        src,
        sx, sy + i * srcSliceH, fw, srcSliceH,
        sliceX, sliceY, sliceW, sliceH
      );
    }
  }

  // =========================================================
  // Universal Pixel Headgear & Precision Eye-Aligned Shades
  // =========================================================
  function computeAccessoryAnchors(charDef, bounds, destX, destY, drawW, drawH, extraLeanX, extraSquishY) {
    const custom = (charDef && charDef.accessoryAnchors) || null;
    const headCxNorm = (custom && custom.headTop && custom.headTop.x !== undefined)
      ? custom.headTop.x
      : (bounds.headCenterX !== undefined ? bounds.headCenterX : (bounds.minX + bounds.maxX) * 0.5);
    const headTopNorm = (custom && custom.headTop && custom.headTop.y !== undefined)
      ? custom.headTop.y
      : (bounds.headCrownY !== undefined ? bounds.headCrownY : bounds.minY);

    const eyeCxNorm = (custom && custom.eyes && custom.eyes.x !== undefined)
      ? custom.eyes.x
      : (bounds.eyeCenterX !== undefined ? bounds.eyeCenterX : headCxNorm);
    const eyeYNorm = (custom && custom.eyes && custom.eyes.y !== undefined)
      ? custom.eyes.y
      : (bounds.estEyeY !== undefined ? bounds.estEyeY : (headTopNorm + (bounds.maxY - headTopNorm) * 0.27));
    const eyeWidthNorm = (custom && custom.eyes && custom.eyes.width !== undefined)
      ? custom.eyes.width
      : (bounds.estEyeWidth !== undefined
          ? clamp(bounds.estEyeWidth, 0.14, 0.46)
          : clamp((bounds.headWidth !== undefined ? bounds.headWidth : (bounds.maxX - bounds.minX) * 0.5) * 0.62, 0.14, 0.44));

    return {
      headAnchorX: destX + drawW * headCxNorm + (extraLeanX || 0),
      headAnchorY: destY + drawH * headTopNorm + (extraSquishY || 0),
      eyeCenterX: destX + drawW * eyeCxNorm + (extraLeanX || 0) * 0.72,
      eyeCenterY: destY + drawH * eyeYNorm + (extraSquishY || 0) * 0.72,
      eyeTargetW: drawW * eyeWidthNorm
    };
  }

  // Note: adjDx & adjDy are stored in source-sprite coordinates at userScale=1.0.
  // Because drawCharacter already applies ctx.scale(pet.dir * facingFlip, 1) around the sprite,
  // unflipped preview canvas, avatar thumbnail, and both left/right desktop directions stay 100% aligned!
  function drawPixelAccessory(ctx, accId, anchors, userScale, t, adjustMap) {
    const isShades = accId === 'shades';
    const adjGroup = (adjustMap && (isShades ? adjustMap.shades : adjustMap.headgear)) || null;
    const adjDx = adjGroup ? (Number(adjGroup.dx) || 0) * userScale : 0;
    const adjDy = adjGroup ? (Number(adjGroup.dy) || 0) * userScale : 0;
    const adjScale = adjGroup ? clamp(Number(adjGroup.scale) || 1, 0.35, 2.2) : 1;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (isShades) {
      //  Crisp pixel sunglasses centered precisely on (eyeCenterX, eyeCenterY) with smooth continuous scaling
      const map = ACC_SHADES_MAP;
      const pal = ACC_SHADES_PAL;
      const cols = map[0].length; // R47: density-independent (28-col map, same footprint)
      const rows = map.length;
      const pxUnit = Math.max(userScale < 0.5 ? 0.65 : 1.15, (anchors.eyeTargetW * adjScale) / cols);

      ctx.translate(anchors.eyeCenterX + adjDx, anchors.eyeCenterY + adjDy);
      ctx.scale(pxUnit, pxUnit);
      const startX = -cols / 2;
      const startY = -rows / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const col = pal[map[r][c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(startX + c, startY + r, 1.04, 1.04);
          }
        }
      }
      ctx.restore();
      return;
    }

    const baseP = userScale < 0.6 ? 1 : Math.max(1.8, 2.5 * userScale);
    const p = baseP * adjScale;
    const ax = anchors.headAnchorX + adjDx;
    const ay = anchors.headAnchorY + adjDy;
    // R47: 2x maps; unit shrinks so footprint (legacy p units: sprout
    // 8, crown 11, halo 12) and anchors stay pre-R47 identical.
    const drawMap = (map, pal, legacyCols, ox, oy, sway) => {
      const unit = p * legacyCols / map[0].length;
      const cell = unit + Math.min(0.3, unit * 0.12);
      for (let r = 0; r < map.length; r++) {
        const rowShift = sway ? sway * (1 - r / map.length) : 0;
        for (let c = 0; c < map[r].length; c++) {
          const col = pal[map[r][c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(ox + c * unit + rowShift, oy + r * unit, cell, cell);
          }
        }
      }
    };

    if (accId === 'sprout') {
      const sway = Math.sin(t * 4.2) * p * 0.7;
      drawMap(ACC_SPROUT_MAP, ACC_SPROUT_PAL, 8,
        ax - 4 * p + sway * 0.4, ay - 6.2 * p, sway);
    } else if (accId === 'crown') {
      drawMap(ACC_CROWN_MAP, ACC_CROWN_PAL, 11,
        ax - 5.5 * p, ay - 5.8 * p, 0);
    } else if (accId === 'halo') {
      const bob = Math.sin(t * 3.8) * 2.5 * userScale;
      ctx.globalAlpha = 0.92;
      drawMap(ACC_HALO_MAP, ACC_HALO_PAL, 12,
        ax - 6 * p, ay - 7.5 * p + bob, 0);
    }

    ctx.restore();
  }

  // R47: universal accessories for procedural characters + thumbnails.
  function drawUniversalAccessories(ctx, charDef, accessories, adjust, dx, dy, w, h, scale, t) {
    if (!accessories || !UNIVERSAL_ACC_IDS.some((id) => accessories[id])) return;
    const anchors = computeAccessoryAnchors(charDef,
      { minX: 0.14, maxX: 0.86, minY: 0.12, maxY: 0.94 }, dx, dy, w, h, 0, 0);
    for (const id of UNIVERSAL_ACC_IDS) {
      if (accessories[id]) drawPixelAccessory(ctx, id, anchors, scale, t, adjust);
    }
  }

  // =========================================================
  // Electric Charge / Thunderbolt Aura (works for both spritesheet & 1x1 PNG)
  // =========================================================
  function drawElectricAura(ctx, cx, headTopY, contentW, contentH, userScale, t, isFiring, reducedMotion = false) {
    const p = Math.max(2, Math.round(2.2 * userScale));
    const midY = headTopY + contentH * 0.52;
    const radX = Math.max(24, contentW * 0.58);
    const radY = Math.max(24, contentH * 0.52);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // 1. Soft electric yellow aura halo behind/around character (cached radial sprite)
    const pulse = reducedMotion ? 0.5 : (0.5 + 0.5 * Math.sin(t * (isFiring ? 34 : 10)));
    const haloR = radX * (isFiring ? 1.45 : 1.15);
    const haloAlpha = isFiring
      ? (reducedMotion ? 0.36 : 0.44 + pulse * 0.22)
      : (0.2 + pulse * 0.12);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = haloAlpha;
    ctx.drawImage(getElectricHaloSprite(), cx - haloR, midY - haloR, haloR * 2, haloR * 2);

    // 2. Glowing electric cheek sparks (cached radial sprite)
    const cheekY = Math.round(headTopY + contentH * 0.44);
    const cheekOffX = Math.round(contentW * 0.22);
    const cheekR = (isFiring ? 6.5 : 4.2) * userScale * (0.85 + 0.3 * pulse) * 1.9;
    const cheekSprite = getElectricCheekSprite();
    ctx.globalAlpha = isFiring ? 1.0 : 0.85;
    ctx.drawImage(cheekSprite, cx - cheekOffX - cheekR, cheekY - cheekR, cheekR * 2, cheekR * 2);
    ctx.drawImage(cheekSprite, cx + cheekOffX - cheekR, cheekY - cheekR, cheekR * 2, cheekR * 2);
    ctx.restore();

    // 3. Crackling mini lightning arcs orbiting character (reduced frequency under reduced-motion)
    const arcCount = reducedMotion ? 2 : (isFiring ? 5 : 3);
    const stepTick = Math.floor(t * (reducedMotion ? 2 : (isFiring ? 24 : 11)));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < arcCount; i++) {
      const seed = (stepTick * 17 + i * 53) % 360;
      const a0 = (seed * Math.PI) / 180;
      const a1 = a0 + (isFiring ? 0.95 : 0.7);
      const r0 = radX * (0.82 + ((seed % 7) * 0.05));
      const x0 = cx + Math.cos(a0) * r0;
      const y0 = midY + Math.sin(a0) * radY * 0.92;
      const x2 = cx + Math.cos(a1) * r0;
      const y2 = midY + Math.sin(a1) * radY * 0.92;
      const jitter = (isFiring ? 13 : 7) * userScale;
      const xm = (x0 + x2) * 0.5 + (((seed % 11) - 5) / 5) * jitter;
      const ym = (y0 + y2) * 0.5 + ((((seed * 3) % 11) - 5) / 5) * jitter;

      ctx.strokeStyle = isFiring ? 'rgba(255, 230, 50, 0.95)' : 'rgba(255, 225, 60, 0.85)';
      ctx.lineWidth = Math.max(2, (isFiring ? 3.4 : 2.2) * userScale);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(xm, ym);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, (isFiring ? 1.5 : 1.0) * userScale);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(xm, ym);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Tiny pixel spark dot at tip
      ctx.fillStyle = '#fff9c4';
      ctx.fillRect(Math.round(x2 - p * 0.5), Math.round(y2 - p * 0.5), p, p);
    }

    ctx.restore();
  }

  // =========================================================
  // State-Specific Pixel Emotion Overlays (for 1x1 single PNGs)
  // =========================================================
  function drawEmotionOverlay(ctx, stateKey, cx, headTopY, contentW, contentH, dir, userScale, t, extra) {
    const p = Math.max(2, Math.round(2.4 * userScale));
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (stateKey === 'nap') {
      if (extra && extra.napEntering) {
        ctx.restore();
        return;
      }
      // Pulsating translucent pixel snot bubble near face side
      const breath = (Math.sin(t * 2.1 - 0.6) + 1) * 0.5; // 0..1
      const r = (4 + breath * 6.5) * userScale;
      const bx = cx + dir * contentW * 0.24;
      const by = headTopY + contentH * 0.52;

      ctx.fillStyle = 'rgba(185, 232, 255, 0.52)';
      ctx.strokeStyle = 'rgba(110, 175, 225, 0.85)';
      ctx.lineWidth = Math.max(1.5, 1.8 * userScale);
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pixel specular shine dot inside bubble
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillRect(Math.round(bx - r * 0.42), Math.round(by - r * 0.42), p, p);
    } else if (stateKey === 'petted' || (stateKey === 'salute' && extra && extra.trick === 'shyWiggle')) {
      // Soft pink pixel blush (///) on cheeks + twinkling mini stars
      const blushY = Math.round(headTopY + contentH * 0.43);
      const offsetX = Math.round(contentW * 0.22);
      const pulse = 0.68 + 0.26 * Math.sin(t * 8);
      ctx.fillStyle = `rgba(255, 118, 152, ${pulse.toFixed(2)})`;
      for (const side of [-1, 1]) {
        const bx = Math.round(cx + side * offsetX - p * 1.5);
        for (let k = 0; k < 3; k++) {
          ctx.fillRect(bx + k * (p + 1), blushY + p, p, p);
          ctx.fillRect(bx + k * (p + 1) + 1, blushY, p, p);
        }
      }

      // Twinkling pixel stars near head corners
      const starAlpha = 0.55 + 0.45 * Math.sin(t * 10);
      ctx.fillStyle = `rgba(255, 218, 72, ${starAlpha.toFixed(2)})`;
      const s1x = Math.round(cx - contentW * 0.42);
      const s1y = Math.round(headTopY + 4 * userScale + Math.sin(t * 6) * 3);
      ctx.fillRect(s1x + p, s1y, p, p * 3);
      ctx.fillRect(s1x, s1y + p, p * 3, p);

      const s2x = Math.round(cx + contentW * 0.36);
      const s2y = Math.round(headTopY - 2 * userScale + Math.cos(t * 6) * 3);
      ctx.fillRect(s2x + p, s2y, p, p * 3);
      ctx.fillRect(s2x, s2y + p, p * 3, p);

      if (stateKey === 'salute' && extra && extra.trick === 'shyWiggle') {
        // Cute floating pixel music note ♪
        const ny = Math.round(headTopY - 12 * userScale - Math.abs(Math.sin(t * 6)) * 6 * userScale);
        const nx = Math.round(cx + contentW * 0.32);
        ctx.fillStyle = '#d85a26';
        ctx.fillRect(nx + p, ny, p, p * 4);
        ctx.fillRect(nx + p * 2, ny, p * 2, p);
        ctx.fillRect(nx, ny + p * 3, p * 2, p * 2);
      }
    } else if (stateKey === 'drag') {
      // Panicked pixel sweat drop  + exclamation mark !
      const jitterY = Math.sin(t * 22) * 2.2 * userScale;
      const dx = Math.round(cx - contentW * 0.44);
      const dy = Math.round(headTopY + contentH * 0.14 + jitterY);
      const drop = OVERLAY_SWEAT_MAP;
      for (let r = 0; r < drop.length; r++) {
        for (let c = 0; c < drop[r].length; c++) {
          if (drop[r][c] === 'b') {
            ctx.fillStyle = '#53b7ff';
            ctx.fillRect(dx + c * p, dy + r * p, p, p);
          } else if (drop[r][c] === 'w') {
            ctx.fillStyle = '#e8f8ff';
            ctx.fillRect(dx + c * p, dy + r * p, p, p);
          }
        }
      }

      // Red exclamation mark ! on opposite side
      const ex = Math.round(cx + contentW * 0.4);
      const ey = Math.round(headTopY + contentH * 0.04 - jitterY);
      ctx.fillStyle = '#3a2318';
      ctx.fillRect(ex - 1, ey - 1, p + 2, p * 3 + 2);
      ctx.fillRect(ex - 1, ey + p * 4 - 1, p + 2, p + 2);
      ctx.fillStyle = '#ff4d4f';
      ctx.fillRect(ex, ey, p, p * 3);
      ctx.fillRect(ex, ey + p * 4, p, p);
    } else if (stateKey === 'eat') {
      // Little pixel munch sparkles near mouth edge
      const chew = Math.sin(t * 18);
      if (chew > 0) {
        const mx = Math.round(cx + dir * contentW * 0.34);
        const my = Math.round(headTopY + contentH * 0.48);
        ctx.fillStyle = '#ff9f43';
        ctx.fillRect(mx, my, p, p);
        ctx.fillRect(mx + dir * p * 2, my - p, p, p);
        ctx.fillRect(mx + dir * p * 2, my + p, p, p);
      }
    } else if (stateKey === 'idle' && extra && extra.microType === 'tilt' && extra.microProgress > 0.15 && extra.microProgress < 0.85) {
      // Tiny curious pixel question mark ?
      const qx = Math.round(cx + extra.microDir * contentW * 0.36);
      const qy = Math.round(headTopY - 12 * userScale);
      const qmap = OVERLAY_QMARK_MAP;
      ctx.fillStyle = '#d85a26';
      for (let r = 0; r < qmap.length; r++) {
        for (let c = 0; c < qmap[r].length; c++) {
          if (qmap[r][c] === 'o') ctx.fillRect(qx + c * p, qy + r * p, p, p);
        }
      }
    }

    ctx.restore();
  }

  // =========================================================
  // Shared Pose Pixel FX Overlays (single-image & multi-frame)
  // Uses resolved anchors: headTop (loading/bell/Zz/stars), eye (cup/sound/yawn), feet (dust/paw)
  // =========================================================
  function drawSweatDrop(ctx, x, y, p) {
    const drop = OVERLAY_SWEAT_MAP;
    for (let r = 0; r < drop.length; r++) {
      for (let c = 0; c < drop[r].length; c++) {
        const ch = drop[r][c];
        if (ch === 'b') {
          ctx.fillStyle = '#53b7ff';
          ctx.fillRect(x + c * p, y + r * p, p, p);
        } else if (ch === 'w') {
          ctx.fillStyle = '#e8f8ff';
          ctx.fillRect(x + c * p, y + r * p, p, p);
        }
      }
    }
  }

  function drawPixelPawStamp(ctx, x, y, p, accent) {
    const map = OVERLAY_PAW_MAP;
    for (let r = 0; r < map.length; r++) {
      for (let c = 0; c < map[r].length; c++) {
        if (map[r][c] === 'o') {
          ctx.fillStyle = '#3a2318';
          ctx.fillRect(x + c * p - 1, y + r * p - 1, p + 2, p + 2);
        }
      }
    }
    ctx.fillStyle = accent || '#ff9fb2';
    for (let r = 0; r < map.length; r++) {
      for (let c = 0; c < map[r].length; c++) {
        if (map[r][c] === 'o') {
          ctx.fillRect(x + c * p, y + r * p, p, p);
        }
      }
    }
  }

  function drawPoseOverlay(ctx, pd, ov, dir, userScale, t, reducedMotion) {
    if (
      !pd.reactionOverlay &&
      !pd.idleOverlay &&
      !pd.napOverlay &&
      pd.showSweat < 0.3 && !(pd.exprCheek > 0.25) &&
      pd.pawTap <= 0 &&
      pd.starePerk <= 0
    ) {
      return;
    }

    const p = Math.max(2, Math.round(2.2 * userScale));
    const headX = ov.headX;
    const headY = ov.headY;
    const feetX = ov.feetX;
    const feetY = ov.feetY;
    const eyeX = ov.eyeX;
    const eyeY = ov.eyeY;
    const cw = Math.max(24, ov.contentW);
    const ch = Math.max(24, ov.contentH);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (pd.exprCheek > 0.25) { ctx.globalAlpha = Math.min(0.8, pd.exprCheek); ctx.fillStyle = '#ff9fb2'; ctx.fillRect(Math.round(eyeX - cw * 0.30), Math.round(eyeY + ch * 0.07), p * 2, p); ctx.fillRect(Math.round(eyeX + cw * 0.30 - p * 2), Math.round(eyeY + ch * 0.07), p * 2, p); ctx.globalAlpha = 1; } // R20 cheek blush
    if (pd.showSweat >= 0.3) { ctx.globalAlpha = Math.min(1, (pd.showSweat - 0.3) / 0.7 + 0.25); // sweat fades in
      const jitterY = (pd.showSweat >= 1 && !reducedMotion) ? Math.round(Math.sin(t * 20) * p * 0.8) : 0;
      const sx = Math.round(headX + dir * cw * 0.36);
      const sy = Math.round(headY + ch * 0.06 + jitterY);
      drawSweatDrop(ctx, sx, sy, p); ctx.globalAlpha = 1;
    }

    // 2. Poke/tap rhythmic pixel paw & impact ticks at feet/side
    if (pd.pawTap > 0) {
      const side = pd.pawSide !== 0 ? pd.pawSide : dir;
      const px = Math.round(feetX + side * cw * 0.42 - p * 2.5);
      const py = Math.round(feetY - p * 4 + (pd.pawTap >= 0.5 ? p : 0));
      drawPixelPawStamp(ctx, px, py, p, '#ff9fb2');
      if (pd.pawTap >= 0.5) {
        ctx.fillStyle = '#ffd447';
        ctx.fillRect(px + (side > 0 ? p * 6 : -p * 2), py + p, p, p);
        ctx.fillRect(px + (side > 0 ? p * 5 : -p), py - p, p, p);
      }
    }

    // 3. Stare curious perk glint above headTop
    if (pd.starePerk > 0) { ctx.globalAlpha = Math.max(0.25, Math.min(1, pd.starePerk));
      const kx = Math.round(headX + dir * cw * 0.24);
      const ky = Math.round(headY - p * 4);
      ctx.fillStyle = '#3a2318';
      ctx.fillRect(kx - 1, ky - 1, p + 2, p * 2 + 2);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(kx, ky, p, p * 2);
      ctx.fillRect(kx + dir * p, ky + p, p, p); ctx.globalAlpha = 1;
    }

    // 4. Reaction FX overlays
    const rId = pd.reactionOverlay;
    if (rId === 'loading') {
      const lx = Math.round(headX - p * 2);
      const ly = Math.round(headY - p * 7);
      if (reducedMotion) {
        const qmap = OVERLAY_QMARK_MAP;
        ctx.fillStyle = '#3a2318';
        for (let r = 0; r < qmap.length; r++) {
          for (let c = 0; c < qmap[r].length; c++) {
            if (qmap[r][c] === 'o') ctx.fillRect(lx + c * p, ly + r * p, p, p);
          }
        }
      } else {
        const step = Math.floor(t * 6) % 4;
        ctx.fillStyle = '#3a2318';
        ctx.fillRect(lx + p - 1, ly - 1, p * 2 + 2, p + 2);
        ctx.fillRect(lx + p * 3 - 1, ly + p - 1, p + 2, p * 2 + 2);
        ctx.fillRect(lx + p - 1, ly + p * 3 - 1, p * 2 + 2, p + 2);
        ctx.fillRect(lx - 1, ly + p - 1, p + 2, p * 2 + 2);
        ctx.fillStyle = step === 0 ? '#ffd447' : '#fff8ee';
        ctx.fillRect(lx + p, ly, p * 2, p);
        ctx.fillStyle = step === 1 ? '#ffd447' : '#fff8ee';
        ctx.fillRect(lx + p * 3, ly + p, p, p * 2);
        ctx.fillStyle = step === 2 ? '#ffd447' : '#fff8ee';
        ctx.fillRect(lx + p, ly + p * 3, p * 2, p);
        ctx.fillStyle = step === 3 ? '#ffd447' : '#fff8ee';
        ctx.fillRect(lx, ly + p, p, p * 2);
      }
    } else if (rId === 'water-remind') {
      const bob = -pd.beat * p;
      const cxCup = Math.round(eyeX + dir * cw * 0.44 - p * 3);
      const cyCup = Math.round(eyeY - p + bob);
      ctx.fillStyle = '#3a2318';
      ctx.fillRect(cxCup, cyCup, p * 6, p * 6);
      ctx.fillRect(cxCup + p * 6, cyCup + p, p, p * 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cxCup + p, cyCup + p, p * 4, p * 4);
      ctx.fillStyle = '#53b7ff';
      ctx.fillRect(cxCup + p, cyCup + p * 2, p * 4, p * 3);
      ctx.fillStyle = '#b8ecff';
      ctx.fillRect(cxCup + p, cyCup + p * 2, p * 2, p);
    } else if (rId === 'water-done') {
      const dx = Math.round(eyeX + dir * cw * 0.36);
      const dy = Math.round(eyeY - p * 2);
      ctx.fillStyle = '#53b7ff';
      ctx.fillRect(dx, dy, p, p * 2);
      ctx.fillRect(dx + dir * p * 2, dy - p, p, p);
      ctx.fillStyle = '#e8f8ff';
      ctx.fillRect(dx, dy, p, p);
    } else if (rId === 'hourly-chime') {
      const swing = reducedMotion ? 0 : (pd.beat - 0.5) * 2 * p;
      const bx = Math.round(headX + dir * cw * 0.28 + swing - p * 3);
      const by = Math.round(headY - p * 7);
      ctx.fillStyle = '#3a2318';
      ctx.fillRect(bx + p, by, p * 4, p);
      ctx.fillRect(bx, by + p, p * 6, p * 4);
      ctx.fillRect(bx + p * 2, by + p * 5, p * 2, p);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(bx + p, by + p, p * 4, p * 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx + p, by + p, p, p);
      if (pd.beat > 0.35 && !reducedMotion) {
        ctx.fillStyle = '#ffd447';
        ctx.fillRect(bx + p * 7, by + p, p, p * 2);
        ctx.fillRect(bx - p * 2, by + p, p, p * 2);
      }
    } else if (rId === 'volume-change') {
      const vx = Math.round(eyeX + dir * cw * 0.42);
      const vy = Math.round(eyeY - p * 2);
      ctx.fillStyle = '#3a2318';
      ctx.fillRect(vx - 1, vy + p - 1, p + 2, p * 2 + 2);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(vx, vy + p, p, p * 2);
      if (!reducedMotion) {
        const vx2 = vx + dir * p * 2;
        ctx.fillStyle = '#3a2318';
        ctx.fillRect(vx2 - 1, vy - 1, p + 2, p * 4 + 2);
        ctx.fillStyle = '#ff9f43';
        ctx.fillRect(vx2, vy, p, p * 4);
      }
    } else if (rId === 'paw-pat') {
      const patDir = pd.patDir !== 0 ? pd.patDir : dir;
      const px = Math.round(feetX + patDir * cw * 0.46 - p * 2.5);
      const py = eyeY + ch * 0.14 + pd.beat * p;
      drawPixelPawStamp(ctx, px, py, p, '#ffbe76');
    } else if (rId === 'todo-done') {
      const tx = Math.round(headX + dir * cw * 0.24);
      const ty = headY - p * 6 - pd.beat * p;
      ctx.fillStyle = '#3a2318';
      ctx.fillRect(tx - 1, ty + p * 2 - 1, p * 2 + 2, p + 2);
      ctx.fillRect(tx + p - 1, ty + p * 3 - 1, p + 2, p + 2);
      ctx.fillRect(tx + p * 2 - 1, ty + p - 1, p + 2, p * 2 + 2);
      ctx.fillRect(tx + p * 3 - 1, ty - 1, p + 2, p + 2);
      ctx.fillStyle = '#58c964';
      ctx.fillRect(tx, ty + p * 2, p, p);
      ctx.fillRect(tx + p, ty + p * 3, p, p);
      ctx.fillRect(tx + p * 2, ty + p, p, p * 2);
      ctx.fillRect(tx + p * 3, ty, p, p);
    } else if (rId === 'pomodoro-done') {
      const pulse = -pd.beat * p;
      const s1x = Math.round(headX - cw * 0.36);
      const s1y = Math.round(headY - p * 4 + pulse);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(s1x + p, s1y, p, p * 3);
      ctx.fillRect(s1x, s1y + p, p * 3, p);
      const s2x = Math.round(headX + cw * 0.30);
      const s2y = Math.round(headY - p * 5 - pulse);
      ctx.fillStyle = '#ff6b6b';
      ctx.fillRect(s2x + p, s2y, p, p * 3);
      ctx.fillRect(s2x, s2y + p, p * 3, p);
    } else if (rId === 'dodge') {
      // Crisp pixel dust puff near feet anchor
      const dx = Math.round(feetX - dir * cw * 0.30);
      const dy = Math.round(feetY - p * 2);
      ctx.fillStyle = 'rgba(255, 248, 238, 0.85)';
      ctx.fillRect(dx, dy, p * 2, p);
      ctx.fillRect(dx - dir * p * 2, dy - p, p, p);
      ctx.fillStyle = '#d4c3b0';
      ctx.fillRect(dx + dir * p, dy + p, p, p);
    }

    // 5. Idle variant FX overlays
    const iId = pd.idleOverlay;
    if (iId === 'sky') {
      const drift = reducedMotion ? 0 : Math.sin(t * 2.2) * p;
      const cx = Math.round(headX - dir * cw * 0.16 + drift);
      const cy = Math.round(headY - p * 6);
      ctx.fillStyle = 'rgba(232, 246, 255, 0.88)';
      ctx.fillRect(cx + p, cy, p * 3, p);
      ctx.fillRect(cx, cy + p, p * 5, p);
    } else if (iId === 'scratch') {
      const shift = reducedMotion ? 0 : pd.beat * p;
      const sx = Math.round(headX + dir * cw * 0.38);
      const sy = Math.round(eyeY - p + shift);
      ctx.fillStyle = '#d85a26';
      ctx.fillRect(sx, sy, p, p);
      ctx.fillRect(sx + dir * p, sy + p, p, p);
      ctx.fillRect(sx, sy + p * 3, p, p);
      ctx.fillRect(sx + dir * p, sy + p * 4, p, p);
    } else if (iId === 'yawn') {
      const yx = Math.round(eyeX + dir * cw * 0.30);
      const yy = Math.round(eyeY + p);
      const r = (3.5 + pd.beat * 3) * userScale;
      ctx.fillStyle = 'rgba(205, 238, 255, 0.65)';
      ctx.strokeStyle = 'rgba(110, 175, 225, 0.88)';
      ctx.lineWidth = Math.max(1.2, 1.5 * userScale);
      ctx.beginPath();
      ctx.arc(yx, yy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(yx - r * 0.35), Math.round(yy - r * 0.35), p, p);
    } else if (iId === 'tailPlay') {
      const tx = Math.round(feetX - dir * cw * 0.42);
      const ty = feetY - ch * 0.24 - pd.beat * p;
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(tx, ty, p, p);
      ctx.fillRect(tx - dir * p, ty - p, p, p);
      ctx.fillRect(tx, ty - p * 2, p, p);
    } else if (iId === 'countStars') {
      const blink = pd.beat >= 0.5;
      const s1x = Math.round(headX - cw * 0.26);
      const s1y = Math.round(headY - p * 7);
      ctx.fillStyle = blink ? '#fff4a3' : '#ffd447';
      ctx.fillRect(s1x + p, s1y, p, p * 3);
      ctx.fillRect(s1x, s1y + p, p * 3, p);
      const s2x = Math.round(headX + cw * 0.28);
      const s2y = Math.round(headY - p * 5);
      ctx.fillStyle = blink ? '#ffd447' : '#fff4a3';
      ctx.fillRect(s2x, s2y, p, p);
      ctx.fillRect(s2x + p, s2y - p, p, p);
    }

    // 6. Nap entering mini pixel 'z' above headTop
    if (pd.napOverlay === 'entering') {
      const zx = Math.round(headX + dir * cw * 0.26);
      const zy = Math.round(headY - p * 5);
      ctx.fillStyle = '#5a463a';
      ctx.fillRect(zx, zy, p * 3, p);
      ctx.fillRect(zx + p, zy + p, p, p);
      ctx.fillRect(zx, zy + p * 2, p * 3, p);
    }

    ctx.restore();
  }

  // Update per-frame procedural physics & autonomous micro-behaviors
  function stepProceduralState(charDef, pet, effectiveState, suppressMicro, isLifted) {
    const dt = clamp(pet.animTime - animState.lastAnimTime, 0, 0.25);
    const physDt = Math.min(dt, 0.05);
    animState.lastAnimTime = pet.animTime;

    if (animState.lastCharId !== charDef.id) {
      animState.lastCharId = charDef.id;
      animState.trail = [];
      animState.microType = null;
      animState.nextMicroIn = 3.2;
      animState.dragAngle = 0;
      animState.dragAngleVel = 0;
      animState.brakeImpulse = 0;
      animState.brakeVel = 0;
    }

    // Track state transitions
    if (animState.lastState !== effectiveState) {
      // Braking inertia when stopping from walk/trot
      if (animState.lastState === 'walk' && effectiveState === 'idle') {
        const preset = charDef.motionPreset || 'jelly';
        if (preset === 'trot' || preset === 'jelly') {
          animState.brakeImpulse = (preset === 'trot' ? 14 : 7) * pet.dir;
          animState.brakeVel = 0;
        }
      }
      // Randomize fun trick each time salute triggers
      if (effectiveState === 'salute') {
        const tricks = ['flip', 'tripleHop', 'shyWiggle'].filter((x) => x !== animState.lastSaluteTrick);
        animState.saluteTrick = tricks[Math.floor(Math.random() * tricks.length)];
        animState.lastSaluteTrick = animState.saluteTrick;
      }
      if (effectiveState !== 'idle') {
        animState.microType = null;
      }
      animState.lastState = effectiveState;
      animState.stateElapsed = 0;
    } else {
      animState.stateElapsed += dt;
    }

    // Smooth horizontal velocity estimate
    const dx = animState.lastX === null ? 0 : (pet.x - animState.lastX);
    animState.lastX = pet.x;
    const estVx = dt > 0.0005 ? (dx / dt) : (pet.vx || 0);

    // Drag / lifted pendulum spring-damper physics (scruff-hold)
    if (effectiveState === 'drag' || isLifted) {
      const targetAngle = clamp(estVx * 0.0014, -0.52, 0.52) + Math.sin(pet.animTime * 13) * 0.06;
      const stiffness = 90;
      const damping = 7.5;
      animState.dragAngleVel += ((targetAngle - animState.dragAngle) * stiffness - animState.dragAngleVel * damping) * physDt;
      animState.dragAngle = clamp(animState.dragAngle + animState.dragAngleVel * physDt, -0.7, 0.7);
    } else {
      animState.dragAngle *= Math.pow(0.0005, physDt);
      animState.dragAngleVel *= Math.pow(0.001, physDt);
    }

    // Braking overshoot spring decay
    if (Math.abs(animState.brakeImpulse) > 0.05 || Math.abs(animState.brakeVel) > 0.05) {
      animState.brakeVel += (-animState.brakeImpulse * 120 - animState.brakeVel * 11) * physDt;
      animState.brakeImpulse += animState.brakeVel * physDt;
    } else {
      animState.brakeImpulse = 0;
      animState.brakeVel = 0;
    }

    // Idle autonomous micro-behaviors (suppressed whenever action director is active)
    if (charDef.isStaticSingle && effectiveState === 'idle') {
      if (suppressMicro) {
        animState.microType = null;
        if (animState.nextMicroIn < 2.5) animState.nextMicroIn = 2.5;
      } else if (animState.microType) {
        animState.microElapsed += dt;
        if (animState.microElapsed >= animState.microDuration) {
          animState.microType = null;
          animState.nextMicroIn = 4.0 + Math.random() * 4.2;
        }
      } else {
        animState.nextMicroIn -= dt;
        if (animState.nextMicroIn <= 0) {
          const pool = ['tilt', 'lookAround', 'stretch', 'shake'];
          const pick = pool[Math.floor(Math.random() * pool.length)];
          animState.microType = pick;
          animState.microElapsed = 0;
          animState.microDir = Math.random() < 0.5 ? -1 : 1;
          animState.microDuration = pick === 'shake' ? 0.55 : (pick === 'stretch' ? 1.25 : 1.15);
        }
      }
    }

    scratchStepOut.dt = dt;
    scratchStepOut.estVx = estVx;
    return scratchStepOut;
  }

  window.PetApp.spriteRenderer = {
    preloadCharacter(charDef) {
      if (charDef && charDef.type === 'spritesheet' && charDef.sheetUrl) {
        getSheetImage(charDef.sheetUrl);
      }
    },

    evictCharacter(charDef) {
      if (!charDef) return;
      if (charDef.sheetUrl) {
        const cachedImg = imageCache.get(charDef.sheetUrl);
        if (cachedImg && cachedImg === lastTintImg) {
          lastTintImg = null;
          lastTintKey = '';
        }
        imageCache.delete(charDef.sheetUrl);
      }
      const prefix = `${charDef.id}|`;
      for (const k of Array.from(boundsCache.keys())) {
        if (k.startsWith(prefix)) boundsCache.delete(k);
      }
      if (window.PetApp.pseudoRig) window.PetApp.pseudoRig.evictRig(charDef.id); // R14
    },

    getDisplaySize(charDef, userScale) {
      const grid = charDef.type === 'spritesheet'
        ? Math.max(charDef.frameWidth || 32, charDef.frameHeight || 32)
        : (charDef.gridSize || 40);
      const baseScale = charDef.baseScale || 4;
      return Math.round(grid * baseScale * (userScale || 1));
    },

    getHitBounds(charDef, pet, userScale) {
      const scale = userScale || 1;
      if (!charDef || charDef.type !== 'spritesheet') {
        const sz = this.getDisplaySize(charDef || { gridSize: 40, baseScale: 4 }, scale);
        const yOffset = Math.round(((charDef && charDef.groundOffset) || 8) * scale);
        const top = pet.y - sz + yOffset + sz * 0.1;
        const bottom = pet.y + 4;
        const halfW = sz * 0.36;
        return {
          left: pet.x - halfW,
          right: pet.x + halfW,
          top,
          bottom,
          headBottom: top + (bottom - top) * 0.48
        };
      }

      const fw = charDef.frameWidth || 32;
      const fh = charDef.frameHeight || 32;
      const drawW = Math.round(fw * (charDef.baseScale || 1) * scale);
      const drawH = Math.round(fh * (charDef.baseScale || 1) * scale);
      const yOffset = Math.round((charDef.groundOffset || 4) * scale);
      const floatOffsetY = (charDef.isStaticSingle && charDef.motionPreset === 'float') ? -14 * scale : 0;
      const img = getSheetImage(charDef.sheetUrl);
      const anims = charDef.animations || {};
      const idleRow = (anims.idle && anims.idle.row) || 0;

      let bounds = { minX: 0.14, maxX: 0.86, minY: 0.12, maxY: 0.94 };
      if (img && img.complete && !img._loadFailed && img.naturalWidth > 0) {
        bounds = getContentBounds(img, 0, idleRow * fh, fw, fh, makeBoundsKey(charDef, img, 'idle0'));
      }

      const facingFlip = charDef.facing === 'left' ? -1 : 1;
      const flipX = (pet.dir || 1) * facingFlip;
      const localMinX = -drawW / 2 + drawW * bounds.minX;
      const localMaxX = -drawW / 2 + drawW * bounds.maxX;
      const sx1 = pet.x + localMinX * flipX;
      const sx2 = pet.x + localMaxX * flipX;
      const left = Math.min(sx1, sx2);
      const right = Math.max(sx1, sx2);
      const top = pet.y + floatOffsetY - drawH + yOffset + drawH * bounds.minY;
      const bottom = pet.y + floatOffsetY - drawH + yOffset + drawH * bounds.maxY;
      const h = Math.max(16, bottom - top);
      return {
        left,
        right,
        top,
        bottom,
        headBottom: top + h * 0.46
      };
    },

    renderThumbnail(targetCanvas, charDef, accessories, accessoryAdjust) {
      if (!targetCanvas || !charDef) return false;
      const ctx = targetCanvas.getContext('2d');
      const W = targetCanvas.width;
      const H = targetCanvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;

      if (charDef.type === 'spritesheet') {
        const img = getSheetImage(charDef.sheetUrl, () => {
          this.renderThumbnail(targetCanvas, charDef, accessories, accessoryAdjust);
        });
        if (!img) {
          drawBrokenSpritePlaceholder(ctx, 2, 2, W - 4, H - 4);
          return true;
        }
        if (img._loadFailed) {
          drawBrokenSpritePlaceholder(ctx, 2, 2, W - 4, H - 4);
          return true;
        }
        if (!img.complete || img.naturalWidth <= 0) return false;
        const fw = charDef.frameWidth || 32;
        const fh = charDef.frameHeight || 32;
        const idleRow = (charDef.animations && charDef.animations.idle && charDef.animations.idle.row) || 0;
        const scale = Math.min((W - 4) / fw, (H - 4) / fh);
        const dw = Math.max(1, Math.round(fw * scale));
        const dh = Math.max(1, Math.round(fh * scale));
        const dx = Math.round((W - dw) / 2);
        const dy = Math.round(H - dh - 1);
        const facingFlip = charDef.facing === 'left' ? -1 : 1;

        ctx.save();
        ctx.translate(dx + dw / 2, dy);
        ctx.scale(facingFlip, 1);
        ctx.drawImage(img, 0, idleRow * fh, fw, fh, -dw / 2, 0, dw, dh);

        // Mini headgear & shades preview on avatar (matches desktop pet alignment 1:1)
        if (accessories) {
          const bounds = getContentBounds(img, 0, idleRow * fh, fw, fh, makeBoundsKey(charDef, img, 'idle0'));
          const anchors = computeAccessoryAnchors(charDef, bounds, -dw / 2, 0, dw, dh, 0, 0);
          const fullDrawW = Math.max(1, fw * (charDef.baseScale || 1));
          const thumbRatio = dw / fullDrawW;
          ['halo', 'sprout', 'crown', 'shades'].forEach((id) => {
            if (accessories[id]) {
              drawPixelAccessory(ctx, id, anchors, thumbRatio, 0, accessoryAdjust);
            }
          });
        }
        ctx.restore();
        return true;
      } else if (typeof charDef.draw === 'function') {
        const grid = charDef.gridSize || 40;
        const tmp = document.createElement('canvas');
        tmp.width = grid * 4;
        tmp.height = grid * 4;
        const tctx = tmp.getContext('2d');
        tctx.setTransform(4, 0, 0, 4, 0, 0);
        charDef.draw(tctx, {
          animTime: 0,
          state: 'idle',
          isBlinking: false,
          hatLagY: 0,
          targetFood: null
        }, { accessories: accessories || {}, isFocus: false });
        const scale = Math.min((W - 2) / grid, (H - 2) / grid);
        const dw = Math.round(grid * scale);
        const dh = Math.round(grid * scale);
        const tdx = Math.round((W - dw) / 2);
        const tdy = Math.round((H - dh) / 2);
        ctx.drawImage(tmp, tdx, tdy, dw, dh);
        drawUniversalAccessories(ctx, charDef, accessories, accessoryAdjust,
          tdx, tdy, dw, dh, dw / Math.max(1, grid * (charDef.baseScale || 1)), 0);
        return true;
      }
      return false;
    },

    getTunerLayout(targetCanvas, charDef) {
      if (!targetCanvas || !charDef || charDef.type !== 'spritesheet') return null;
      const img = getSheetImage(charDef.sheetUrl);
      if (!img || !img.complete || img._loadFailed || img.naturalWidth <= 0) return null;
      const W = targetCanvas.width;
      const H = targetCanvas.height;
      const fw = charDef.frameWidth || 32;
      const fh = charDef.frameHeight || 32;
      const idleRow = (charDef.animations && charDef.animations.idle && charDef.animations.idle.row) || 0;
      const pad = 10;
      const scale = Math.min((W - pad * 2) / fw, (H - pad * 2) / fh);
      const dw = Math.max(1, Math.round(fw * scale));
      const dh = Math.max(1, Math.round(fh * scale));
      const dx = Math.round((W - dw) / 2);
      const dy = Math.round(H - dh - 4);
      const centerX = dx + dw / 2;
      const facingFlip = charDef.facing === 'left' ? -1 : 1;
      const bounds = getContentBounds(img, 0, idleRow * fh, fw, fh, makeBoundsKey(charDef, img, 'idle0'));
      // Anchors in sprite-local space (x centered at 0, y at dy) so scale(facingFlip, 1) keeps sprite & accessories 1:1
      const anchors = computeAccessoryAnchors(charDef, bounds, -dw / 2, dy, dw, dh, 0, 0);
      const fullDrawW = Math.max(1, fw * (charDef.baseScale || 1));
      const previewRatio = dw / fullDrawW;
      return { img, fw, fh, idleRow, dx, dy, dw, dh, centerX, facingFlip, anchors, previewRatio };
    },

    renderTunerPreview(targetCanvas, charDef, accessories, accessoryAdjust, activeGroup) {
      if (!targetCanvas || !charDef || charDef.type !== 'spritesheet') return;
      const ctx = targetCanvas.getContext('2d');
      const W = targetCanvas.width;
      const H = targetCanvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;

      const img = getSheetImage(charDef.sheetUrl, () => {
        this.renderTunerPreview(targetCanvas, charDef, accessories, accessoryAdjust, activeGroup);
      });
      if (!img || img._loadFailed) {
        drawBrokenSpritePlaceholder(ctx, 10, 10, W - 20, H - 20);
        return;
      }
      if (!img.complete || img.naturalWidth <= 0) return;

      const layout = this.getTunerLayout(targetCanvas, charDef);
      if (!layout) return;

      ctx.save();
      ctx.translate(layout.centerX, 0);
      ctx.scale(layout.facingFlip, 1);
      ctx.drawImage(img, 0, layout.idleRow * layout.fh, layout.fw, layout.fh, -layout.dw / 2, layout.dy, layout.dw, layout.dh);

      if (accessories) {
        ['halo', 'sprout', 'crown', 'shades'].forEach((id) => {
          if (accessories[id]) {
            drawPixelAccessory(ctx, id, layout.anchors, layout.previewRatio, 0, accessoryAdjust);
          }
        });
      }
      ctx.restore();

      // Draw crisp target crosshair showing exact anchor point of active group in canvas coordinates
      const isShades = activeGroup !== 'headgear';
      const adj = (accessoryAdjust && (isShades ? accessoryAdjust.shades : accessoryAdjust.headgear)) || { dx: 0, dy: 0 };
      const localTx = (isShades ? layout.anchors.eyeCenterX : layout.anchors.headAnchorX) + (Number(adj.dx) || 0) * layout.previewRatio;
      const tx = layout.centerX + localTx * layout.facingFlip;
      const ty = (isShades ? layout.anchors.eyeCenterY : layout.anchors.headAnchorY) + (Number(adj.dy) || 0) * layout.previewRatio;

      ctx.save();
      ctx.strokeStyle = 'rgba(216, 90, 38, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(tx - 10, ty); ctx.lineTo(tx + 10, ty);
      ctx.moveTo(tx, ty - 10); ctx.lineTo(tx, ty + 10);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff8ee';
      ctx.strokeStyle = '#d85a26';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },

    canvasPointToAdjust(targetCanvas, charDef, activeGroup, mx, my) {
      const layout = this.getTunerLayout(targetCanvas, charDef);
      if (!layout || layout.previewRatio <= 0) return null;
      const isShades = activeGroup !== 'headgear';
      const baseX = isShades ? layout.anchors.eyeCenterX : layout.anchors.headAnchorX;
      const baseY = isShades ? layout.anchors.eyeCenterY : layout.anchors.headAnchorY;
      const localMx = (mx - layout.centerX) * layout.facingFlip;
      const dx = Math.round(clamp((localMx - baseX) / layout.previewRatio, -90, 90));
      const dy = Math.round(clamp((my - baseY) / layout.previewRatio, -90, 90));
      return { dx, dy };
    },

    drawCharacter(ctx, charDef, pet, options) {
      const userScale = options.userScale || 1;
      const accessories = options.accessories || {};
      const accessoryAdjust = options.accessoryAdjust || null;
      const displaySize = this.getDisplaySize(charDef, userScale);

      // 1. Procedural code-drawn characters (e.g., cowboy-panda)
      if (charDef.type !== 'spritesheet') {
        ctx.save();
        // R51 integer translation: fractional offsets resample unevenly.
        const swayPx = pet.pose ? (Number(pet.pose.bodySwayX) || 0) * (displaySize / (charDef.gridSize || 40)) : 0;
        ctx.translate(Math.round(pet.x + swayPx), Math.round(pet.y));
        // R1 spatial rotation, pivoting at sprite centre before dir flip.
        const spatialRot = Number(pet.renderRot) || 0;
        if (Math.abs(spatialRot) > 0.001) {
          ctx.translate(0, -displaySize / 2);
          ctx.rotate(spatialRot);
          ctx.translate(0, displaySize / 2);
        }
        const ts = turnScale(pet, options.reducedMotion);
        // R51 squash deadzone: near-1 residue snaps to 1 (idle blits 1:1).
        const qSq = (v) => (Math.abs(v - 1) < 0.012 ? 1 : v);
        ctx.scale(pet.dir * qSq(pet.squashX) * qSq(ts.x), qSq(pet.squashY) * qSq(ts.y));
        ctx.imageSmoothingEnabled = false;

        const grid = charDef.gridSize || 40;
        // R51 offscreen == displaySize (was fixed 160); pixelUnit snaps edges.
        const SS = displaySize / grid;
        if (offCanvas.width !== displaySize || offCanvas.height !== displaySize) {
          offCanvas.width = displaySize;
          offCanvas.height = displaySize;
        }
        offCtx.setTransform(SS, 0, 0, SS, 0, 0);
        offCtx.clearRect(0, 0, grid, grid);
        charDef.draw(offCtx, pet, Object.assign({}, options, { pixelUnit: SS }));
        offCtx.setTransform(1, 0, 0, 1, 0, 0);

        const yOffset = Math.round((charDef.groundOffset || 8) * userScale);
        (window.PetApp.storybookFinish ? window.PetApp.storybookFinish.drawFinishedCanvas(ctx, offCanvas, -displaySize / 2, -displaySize + yOffset, displaySize, displaySize) : ctx.drawImage(offCanvas, -displaySize / 2, -displaySize + yOffset, displaySize, displaySize));
        // R47: universal accessories on procedural characters too.
        drawUniversalAccessories(ctx, charDef, accessories, accessoryAdjust,
          -displaySize / 2, -displaySize + yOffset, displaySize, displaySize,
          userScale, pet.animTime || 0);
        ctx.restore();
        return;
      }

      // 2. Spritesheet & 1x1 Single-PNG characters
      const reducedMotion = Boolean(options.reducedMotion);
      const img = getSheetImage(charDef.sheetUrl);
      if (!img || img._loadFailed) {
        const ph = Math.max(40, Math.round(displaySize * 0.6));
        drawBrokenSpritePlaceholder(ctx, Math.round(pet.x - ph / 2), Math.round(pet.y - ph), ph, ph);
        return;
      }
      if (!img.complete || img.naturalWidth <= 0) return;

      const fw = charDef.frameWidth || 32;
      const fh = charDef.frameHeight || 32;
      const anims = charDef.animations || {};

      let stateKey = pet.state;
      if (stateKey === 'eat' && pet.targetFood && Math.abs(pet.x - pet.targetFood.x) > 36) {
        stateKey = 'walk';
      }
      // R1 spatial play: map trick phases onto existing animation rows so
      // spritesheet + imported characters climb/hang/sit/chase with no new
      // assets (walk legs climb, drag row dangles, nap row dozes).
      if (pet.spatialKind) {
        const sp = pet.spatialPhase;
        if (sp === 'climbUp' || sp === 'climbTop' || sp === 'slideDown' ||
            sp === 'toEdge' || sp === 'chase') {
          stateKey = 'walk';
        } else if (sp === 'hang' || sp === 'slip' || sp === 'pounce') {
          stateKey = 'drag';
        } else if (sp === 'sit') {
          stateKey = pet.spatialLazySleep ? 'nap' : 'idle';
        } else if (sp === 'hug') {
          stateKey = 'petted';
        } else if (sp === 'perch' || sp === 'brake') {
          stateKey = 'idle';
        }
      }

      const anim = anims[stateKey] || anims.idle || { row: 0, frames: 1, fps: 2 };
      const poseIdleVariant = (pet && pet.pose && typeof pet.pose.idleVariant === 'string') ? pet.pose.idleVariant : '';
      const isPixelCatLazy = Boolean(charDef.id === 'pixel-cat' && stateKey === 'idle' && poseIdleVariant);
      // Lazy pixel-cat variant: gently lounge into nap row on yawn/tailPlay without altering sheet assets
      const effectiveAnim = (isPixelCatLazy && (poseIdleVariant === 'yawn' || poseIdleVariant === 'tailPlay') && anims.nap)
        ? anims.nap
        : anim;
      const effectiveFps = isPixelCatLazy ? Math.max(0.8, (effectiveAnim.fps || 2.2) * 0.65) : (effectiveAnim.fps || 4);
      const seq = Array.isArray(effectiveAnim.sequence) ? effectiveAnim.sequence : null;
      // R14: walk frames advance with integrated gait phase.
      const gaitPose = pet.pose || null;
      const frameCount = seq ? seq.length : (effectiveAnim.frames || 1);
      const gaitStep = window.PetApp.pseudoRig ? window.PetApp.pseudoRig.gaitFrameStep(gaitPose, stateKey, frameCount) : -1;
      const useGaitFrames = gaitStep >= 0;
      const step = useGaitFrames ? gaitStep : Math.floor(pet.animTime * effectiveFps) % frameCount;
      const frameIdx = seq ? seq[step] : step;

      const effectiveRow = effectiveAnim.row || 0;
      const sx = frameIdx * fw;
      const sy = effectiveRow * fh;

      const drawW = Math.round(fw * (charDef.baseScale || 1) * userScale);
      const drawH = Math.round(fh * (charDef.baseScale || 1) * userScale);
      const yOffset = Math.round((charDef.groundOffset || 4) * userScale);
      const facingFlip = charDef.facing === 'left' ? -1 : 1;

      const bounds = getContentBounds(img, sx, sy, fw, fh, makeBoundsKey(charDef, img, `${effectiveRow}:${frameIdx}`));
      const resolvedAnchors = resolveAnchorsSafe(charDef, bounds, scratchAnchors);

      // Multi-frame spritesheet (non-1x1): crisp rendering + pose equivalence + universal headgear + electric aura
      if (!charDef.isStaticSingle) {
        scratchPoseOpts.userScale = userScale;
        scratchPoseOpts.reducedMotion = reducedMotion;
        scratchPoseOpts.isMultiFrame = true;
        scratchPoseOpts.ampScale = isPixelCatLazy ? 0.65 : 0.85;
        scratchPoseOpts.animTime = pet.animTime;
        scratchPoseOpts.stateKey = stateKey;
        scratchPoseOpts.petDir = pet.dir === -1 ? -1 : 1;
        const pd = computePoseDeformSafe(pet.pose, scratchPoseOpts, scratchPoseDeform);

        const isFiringBolt = stateKey === 'thunderbolt';
        const isBoltReady = Boolean(options.thunderboltReady);
        const jitterX = (isFiringBolt && !reducedMotion) ? Math.sin(pet.animTime * 68) * 3.5 * userScale : 0;
        const jitterY = (isFiringBolt && !reducedMotion) ? Math.cos(pet.animTime * 54) * 2.2 * userScale : 0;
        const electricFlash = isFiringBolt && !reducedMotion && (Math.floor(pet.animTime * 22) % 2 === 0);
        const mfSrc = electricFlash
          ? prepareTintedSource(img, sx, sy, fw, fh, 'rgba(255, 245, 130, 0.45)')
          : img;
        const mfSx = electricFlash ? 0 : sx;
        const mfSy = electricFlash ? 0 : sy;

        const mfFlipX = pet.dir * facingFlip;
        const mfScaleX = clampScaleXSafe(pet.squashX, pd.scaleX);
        const mfScaleY = clampStretchYSafe(pet.squashY, pd.scaleY, reducedMotion);
        const mfDir = pet.dir === -1 ? -1 : 1;
        // R2: fractional shifts + lazy spring sway/breath from pose, so the
        // orange cat shares the follow-through system (whole-body version).
        const secSwayX = pet.pose ? (Number(pet.pose.bodySwayX) || 0) * (drawW / fw) : 0;
        const secBreathY = (pet.pose && stateKey === 'idle')
          ? -(Number(pet.pose.breath) || 0) * 1.4 * userScale : 0;
        const mfShiftX = jitterX + pd.screenLeanX + pd.topLeanX * mfDir + pd.wobbleX + secSwayX;
        const walkBob = (stateKey === 'walk' && !reducedMotion) ? (useGaitFrames
          ? -Math.abs(Math.sin(gaitPose.gaitPhase * Math.PI * 2)) * Math.max(0, Number(gaitPose.gaitBob) || 0) * 2.4 * userScale
          : -Math.abs(Math.sin(pet.animTime * 9.5 * Math.PI * 0.5)) * 3 * userScale) : 0; // R14 graded
        const mfShiftY = jitterY + pd.hopY + walkBob + secBreathY;

        const contentW = drawW * (bounds.maxX - bounds.minX);
        const contentH = drawH * (bounds.maxY - bounds.minY);
        const headTopY = -drawH + yOffset + drawH * resolvedAnchors.headTopY;
        const headTopX = -drawW / 2 + drawW * resolvedAnchors.headTopX;
        const feetX = -drawW / 2 + drawW * resolvedAnchors.feetX;
        const feetY = -drawH + yOffset + drawH * resolvedAnchors.feetY;
        const comX = -drawW / 2 + drawW * resolvedAnchors.comX;
        const eyeX = -drawW / 2 + drawW * resolvedAnchors.eyeX;
        const eyeY = -drawH + yOffset + drawH * resolvedAnchors.eyeY;
        const centerX = -drawW / 2 + drawW * ((bounds.minX + bounds.maxX) / 2);

        ctx.save();
        ctx.translate(pet.x + mfShiftX, pet.y + mfShiftY);
        const mfSpatialRot = Number(pet.renderRot) || 0;
        if (Math.abs(mfSpatialRot) > 0.001) {
          ctx.translate(0, -drawH / 2);
          ctx.rotate(mfSpatialRot);
          ctx.translate(0, drawH / 2);
        }
        ctx.save();
        const ts2 = turnScale(pet, reducedMotion);
        ctx.scale(mfFlipX * mfScaleX * ts2.x, mfScaleY * ts2.y);
        if (Math.abs(pd.rot) > 0.002) {
          ctx.translate(comX, feetY);
          ctx.rotate(pd.rot * mfFlipX);
          ctx.translate(-comX, -feetY);
        }
        ctx.imageSmoothingEnabled = false;
        (window.PetApp.storybookFinish && !electricFlash ? window.PetApp.storybookFinish.drawFinishedFrame(ctx, mfSrc, mfSx, mfSy, fw, fh, -drawW / 2, -drawH + yOffset, drawW, drawH, (charDef.id || 'sheet') + ':' + effectiveRow + ':' + frameIdx) : ctx.drawImage(mfSrc, mfSx, mfSy, fw, fh, -drawW / 2, -drawH + yOffset, drawW, drawH));

        const idleRow = (anims.idle && anims.idle.row) || 0;
        const idleBounds = getContentBounds(img, 0, idleRow * fh, fw, fh, makeBoundsKey(charDef, img, 'idle0'));
        // Keep accessories rock-steady across walk/happy/gesturing frames; follow large vertical shifts (e.g. crouching/sitting)
        const verticalShift = Math.abs(bounds.minY - idleBounds.minY) > 0.07 ? (bounds.minY - idleBounds.minY) * drawH : 0;
        const mfAnchors = computeAccessoryAnchors(charDef, idleBounds, -drawW / 2, -drawH + yOffset, drawW, drawH, 0, verticalShift);
        const hideShades = Boolean(
          charDef.accessoryAnchors &&
          Array.isArray(charDef.accessoryAnchors.hideShadesInStates) &&
          charDef.accessoryAnchors.hideShadesInStates.includes(stateKey)
        );
        for (let i = 0; i < UNIVERSAL_ACC_IDS.length; i++) {
          const accId = UNIVERSAL_ACC_IDS[i];
          if (accessories[accId] && !(accId === 'shades' && hideShades)) {
            drawPixelAccessory(ctx, accId, mfAnchors, userScale, pet.animTime, accessoryAdjust);
          }
        }
        ctx.restore();

        scratchOverlayAnchors.headX = headTopX * mfFlipX * mfScaleX;
        scratchOverlayAnchors.headY = headTopY * mfScaleY;
        scratchOverlayAnchors.feetX = feetX * mfFlipX * mfScaleX;
        scratchOverlayAnchors.feetY = feetY * mfScaleY;
        scratchOverlayAnchors.eyeX = eyeX * mfFlipX * mfScaleX;
        scratchOverlayAnchors.eyeY = eyeY * mfScaleY;
        scratchOverlayAnchors.contentW = contentW * mfScaleX;
        scratchOverlayAnchors.contentH = contentH * mfScaleY;
        drawPoseOverlay(ctx, pd, scratchOverlayAnchors, pet.dir === -1 ? -1 : 1, userScale, pet.animTime, reducedMotion);

        if (isFiringBolt || isBoltReady) {
          drawElectricAura(
            ctx,
            centerX * mfFlipX * mfScaleX,
            headTopY * mfScaleY,
            contentW * mfScaleX,
            contentH * mfScaleY,
            userScale,
            pet.animTime,
            isFiringBolt,
            reducedMotion
          );
        }
        ctx.restore();
        return;
      }

      // =====================================================
      // 3. Enhanced 1x1 Single-PNG Alive Engine
      //    (Jelly Slicing + Scruff Drag + Presets + Action Director Pose Reuse + Overlays)
      // =====================================================
      scratchPoseOpts.userScale = userScale;
      scratchPoseOpts.reducedMotion = reducedMotion;
      scratchPoseOpts.isMultiFrame = false;
      scratchPoseOpts.ampScale = 1;
      scratchPoseOpts.animTime = pet.animTime;
      scratchPoseOpts.stateKey = stateKey;
      scratchPoseOpts.petDir = pet.dir === -1 ? -1 : 1;
      const pd = computePoseDeformSafe(pet.pose, scratchPoseOpts, scratchPoseDeform);

      const stepRes = stepProceduralState(charDef, pet, stateKey, pd.suppressMicro, pd.isLifted);
      const dt = stepRes.dt;
      const estVx = stepRes.estVx;
      const t = pet.animTime;
      const preset = charDef.motionPreset || 'jelly';

      let extraHopY = 0;
      let extraScaleX = 1;
      let extraScaleY = 1;
      let localRot = 0;      // local facing-relative rotation
      let screenRot = 0;     // screen-space rotation (+ leans top right)
      let topLeanX = 0;      // in local flipped space (+ leans toward facing direction)
      let screenLeanX = 0;   // in world screen space (+ leans right)
      let wobbleX = 0;
      let bellyBulge = 0;
      let headSquish = 0;
      let lookFlip = 1;
      let flipSpinRad = 0;

      // Apply braking overshoot in screen space
      screenLeanX += animState.brakeImpulse * userScale;

      if (stateKey === 'walk') {
        // R14: hop/rock follows integrated gait phase; amp grades by tier.
        const gc = window.PetApp.pseudoRig ? window.PetApp.pseudoRig.gaitCycle(pet.pose, drawW, scratchGaitCycle) : { has: false, angle: null, ampScale: 1, leanPx: 0 };
        if (preset === 'float') {
          extraHopY = (-16 + Math.sin(t * 3.4) * 5.5) * userScale;
          topLeanX = 11 * userScale;
          localRot = 0.08;
          bellyBulge = Math.sin(t * 3.4) * 0.025;
        } else if (preset === 'trot') {
          const cyc = gc.has ? gc.angle : t * 14;
          const hop = Math.abs(Math.sin(cyc));
          extraHopY = -hop * 8.5 * gc.ampScale * userScale;
          localRot = Math.sin(cyc) * 0.11 * gc.ampScale;
          topLeanX = (7 + Math.cos(cyc) * 4) * userScale + gc.leanPx;
          extraScaleY = 0.94 + hop * 0.11;
          extraScaleX = 1.05 - hop * 0.08;
        } else if (preset === 'chill') {
          extraHopY = -Math.abs(Math.sin(t * 4.6)) * 1.6 * userScale;
          localRot = Math.sin(t * 4.6) * 0.08;
          topLeanX = Math.sin(t * 4.6) * 9 * userScale;
          bellyBulge = 0.02;
        } else {
          // Default: jelly
          const cyc = gc.has ? gc.angle : t * 8.5;
          const hop = Math.abs(Math.sin(cyc));
          extraHopY = -hop * 10.5 * gc.ampScale * userScale;
          localRot = Math.sin(cyc) * 0.065 * gc.ampScale;
          topLeanX = (5 + Math.cos(cyc) * 4.5) * userScale + gc.leanPx;
          extraScaleY = 0.92 + hop * 0.13;
          extraScaleX = 1.07 - hop * 0.10;
          bellyBulge = (1 - hop) * 0.07;
        }
      } else if (stateKey === 'nap') {
        const breath = Math.sin(t * 2.1);
        const napP = (pet.pose && pet.pose.napPhase === 'entering' && Number.isFinite(pet.pose.napProgress))
          ? clamp(pet.pose.napProgress, 0, 1)
          : 1;
        extraHopY = (preset === 'float' ? (-5 + breath * 2.2) : 0) * userScale * napP;
        extraScaleY = 1 - (0.11 - breath * 0.04) * napP;
        extraScaleX = 1 + (0.07 - breath * 0.03) * napP;
        bellyBulge = (0.08 - breath * 0.04) * napP;
        headSquish = (0.14 - breath * 0.05) * napP;
      } else if (stateKey === 'petted') {
        const pWave = Math.sin(t * 9);
        extraHopY = (preset === 'float' ? (-10 + pWave * 3) : 0) * userScale;
        headSquish = 0.22 + Math.abs(pWave) * 0.08;
        bellyBulge = 0.11;
        topLeanX = pWave * 8.5 * userScale;
        extraScaleY = 0.93 + Math.abs(pWave) * 0.04;
      } else if (stateKey === 'eat') {
        const chew = Math.sin(t * 15);
        extraHopY = (preset === 'float' ? (-8 + chew * 2) : -Math.max(0, chew) * 3 * userScale);
        topLeanX = (10 + chew * 6) * userScale;
        extraScaleY = 0.94 - chew * 0.05;
        bellyBulge = 0.06 + Math.max(0, -chew) * 0.05;
      } else if (stateKey === 'salute') {
        const p = clamp(animState.stateElapsed / 1.05, 0, 1);
        const trick = animState.saluteTrick;
        if (trick === 'flip') {
          const arc = Math.sin(p * Math.PI);
          extraHopY = -(arc * 36 + (preset === 'float' ? 12 : 0)) * userScale;
          flipSpinRad = easeInOut(p) * Math.PI * 2;
          extraScaleY = 1 + arc * 0.08;
        } else if (trick === 'tripleHop') {
          const h3 = Math.abs(Math.sin(p * Math.PI * 3));
          extraHopY = -(h3 * 18 + (preset === 'float' ? 12 : 0)) * userScale;
          extraScaleY = 0.9 + h3 * 0.18;
          extraScaleX = 1.09 - h3 * 0.13;
          topLeanX = Math.sin(p * Math.PI * 6) * 5 * userScale;
        } else {
          // shyWiggle
          const w = Math.sin(p * Math.PI * 6) * Math.sin(p * Math.PI);
          extraHopY = (preset === 'float' ? -14 : 0) * userScale;
          topLeanX = w * 14 * userScale;
          headSquish = 0.1 * Math.sin(p * Math.PI);
          bellyBulge = 0.05;
        }
      } else if (stateKey === 'thunderbolt') {
        // High-energy electric discharge pose: calm charge under reduced-motion, vibrating puff otherwise
        if (reducedMotion) {
          topLeanX = 6 * userScale;
          extraScaleY = 0.96;
          extraScaleX = 1.04;
        } else {
          const pulse = Math.sin(t * 48);
          extraHopY = -Math.abs(Math.sin(t * 18)) * 5 * userScale;
          wobbleX = pulse * 4.5 * userScale;
          topLeanX = 9 * userScale;
          extraScaleY = 0.92 + Math.abs(pulse) * 0.14;
          extraScaleX = 1.09 - Math.abs(pulse) * 0.08;
          bellyBulge = 0.09;
        }
      } else if (stateKey === 'drag') {
        const isLiftedPose = pd.isLifted;
        wobbleX = Math.sin(t * 17) * (isLiftedPose ? 2.2 : 3.5) * userScale;
        if (!isLiftedPose) {
          extraScaleY = 1.05 + Math.sin(t * 14) * 0.03;
          extraScaleX = 0.95;
        }
      } else {
        // Idle + gentle preset breathing + autonomous micro-behaviors
        if (preset === 'float') {
          extraHopY = (-14 + Math.sin(t * 2.6) * 6) * userScale;
          topLeanX = Math.sin(t * 1.9) * 3.5 * userScale;
          extraScaleY = 1 + Math.sin(t * 2.6) * 0.025;
        } else if (preset === 'chill') {
          topLeanX = Math.sin(t * 1.6) * 6 * userScale;
          extraScaleY = 1 + Math.sin(t * 2.2) * 0.022;
          bellyBulge = Math.sin(t * 2.2) * 0.02;
        } else {
          topLeanX = Math.sin(t * 2.2) * 3.2 * userScale;
          extraScaleY = 1 + Math.sin(t * 3.1) * 0.03;
          extraScaleX = 1 - Math.sin(t * 3.1) * 0.02;
          bellyBulge = Math.sin(t * 3.1) * 0.03;
        }

        // Autonomous idle micro-behavior overlay (skipped whenever director pose is active)
        if (!pd.suppressMicro && animState.microType) {
          const mp = clamp(animState.microElapsed / animState.microDuration, 0, 1);
          if (animState.microType === 'tilt') {
            const env = mp < 0.25 ? (mp / 0.25) : (mp > 0.75 ? ((1 - mp) / 0.25) : 1);
            screenLeanX += animState.microDir * 14 * userScale * env;
            screenRot += animState.microDir * 0.08 * env;
          } else if (animState.microType === 'lookAround') {
            if (mp > 0.18 && mp < 0.72) lookFlip = -1;
            if ((mp > 0.15 && mp < 0.25) || (mp > 0.69 && mp < 0.79)) {
              extraScaleY *= 0.93;
              extraScaleX *= 1.07;
            }
          } else if (animState.microType === 'stretch') {
            const env = Math.sin(mp * Math.PI);
            extraScaleY *= (1 + 0.16 * env);
            extraScaleX *= (1 - 0.10 * env);
            bellyBulge -= 0.05 * env;
          } else if (animState.microType === 'shake') {
            const damp = 1 - mp;
            wobbleX += Math.sin(mp * Math.PI * 10) * 7.5 * userScale * damp;
            screenLeanX += Math.sin(mp * Math.PI * 10) * 5 * userScale * damp;
          }
        }
      }

      // Layer Batch 1-3 Action Director pose deformations onto single-image motion
      extraHopY += pd.hopY;
      screenLeanX += pd.screenLeanX;
      topLeanX += pd.topLeanX;
      wobbleX += pd.wobbleX;
      screenRot += pd.rot;
      extraScaleX *= pd.scaleX;
      extraScaleY *= pd.scaleY;
      bellyBulge = clamp(bellyBulge + pd.bellyBulge, -0.08, 0.16);
      headSquish = clamp(headSquish + pd.headSquish, 0, 0.34);

      // Final combined scales strictly enforce vertical stretch cap (<= 1.25x, reduced <= 1.15x)
      const finalScaleX = clampScaleXSafe(pet.squashX, extraScaleX);
      const finalScaleY = clampStretchYSafe(pet.squashY, extraScaleY, reducedMotion);

      // Compute final source image (twilight blue during nap, electric gold strobe during thunderbolt unless reduced-motion)
      const isElectricFlash1x1 = (stateKey === 'thunderbolt') && !reducedMotion && (Math.floor(t * 22) % 2 === 0);
      let srcImg = img;
      let srcX = sx;
      let srcY = sy;
      if (stateKey === 'nap') {
        srcImg = prepareTintedSource(img, sx, sy, fw, fh, 'rgba(46, 78, 158, 0.25)');
        srcX = 0; srcY = 0;
      } else if (isElectricFlash1x1) {
        srcImg = prepareTintedSource(img, sx, sy, fw, fh, 'rgba(255, 245, 130, 0.45)');
        srcX = 0; srcY = 0;
      }

      // Record & render translucent ghost afterimages for 'float' preset when moving
      if (preset === 'float') {
        animState.trailTick += dt;
        const isMoving = stateKey === 'walk' || stateKey === 'drag' || Math.abs(estVx) > 20;
        if (isMoving && animState.trailTick >= 0.045) {
          animState.trailTick = 0;
          animState.trail.unshift({
            x: pet.x,
            y: pet.y + extraHopY,
            flipX: pet.dir * facingFlip * lookFlip,
            scaleX: finalScaleX,
            scaleY: finalScaleY
          });
          if (animState.trail.length > 4) animState.trail.pop();
        } else if (!isMoving && animState.trail.length > 0 && animState.trailTick >= 0.05) {
          animState.trailTick = 0;
          animState.trail.pop();
        }

        const alphas = [0.22, 0.14, 0.08, 0.04];
        for (let i = animState.trail.length - 1; i >= 0; i--) {
          const tr = animState.trail[i];
          ctx.save();
          ctx.globalAlpha = alphas[i] || 0.05;
          ctx.translate(Math.round(tr.x), Math.round(tr.y));
          ctx.scale(tr.flipX * tr.scaleX, tr.scaleY);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(srcImg, srcX, srcY, fw, fh, -drawW / 2, -drawH + yOffset, drawW, drawH);
          ctx.restore();
        }
      }

      // Combine screen-space lean into local flipped coordinates
      const totalFlipX = pet.dir * facingFlip * lookFlip;
      let combinedLeanX = topLeanX * facingFlip + screenLeanX * totalFlipX; // R14 fractional
      const qWobbleX = wobbleX;

      const contentW = drawW * (bounds.maxX - bounds.minX);
      const contentH = drawH * (bounds.maxY - bounds.minY);
      const headTopLocalX = -drawW / 2 + drawW * resolvedAnchors.headTopX;
      const headTopLocalY = -drawH + yOffset + drawH * resolvedAnchors.headTopY;
      const feetLocalX = -drawW / 2 + drawW * resolvedAnchors.feetX;
      const feetLocalY = -drawH + yOffset + drawH * resolvedAnchors.feetY;
      const comLocalX = -drawW / 2 + drawW * resolvedAnchors.comX;
      const comLocalY = -drawH + yOffset + drawH * resolvedAnchors.comY;
      const eyeLocalX = -drawW / 2 + drawW * resolvedAnchors.eyeX;
      const eyeLocalY = -drawH + yOffset + drawH * resolvedAnchors.eyeY;
      const centerLocalX = -drawW / 2 + drawW * ((bounds.minX + bounds.maxX) / 2);

      // Draw Main Character
      ctx.save();
      ctx.imageSmoothingEnabled = false;

      if (Math.abs(animState.dragAngle) > 0.004) {
        // Scruff-hold physics: pivot around resolved headTop anchor
        const pivotOffX = headTopLocalX * totalFlipX * finalScaleX;
        const pivotOffY = headTopLocalY * finalScaleY;
        ctx.translate(Math.round(pet.x + pivotOffX), Math.round(pet.y + extraHopY + pivotOffY));
        ctx.rotate(animState.dragAngle);
        ctx.translate(-pivotOffX, -pivotOffY);
      } else {
        ctx.translate(Math.round(pet.x), Math.round(pet.y + extraHopY));
      }

      // 360° Frontflip pivots around centerOfMass anchor
      if (flipSpinRad > 0.001) {
        const scaledComY = comLocalY * finalScaleY;
        ctx.translate(0, scaledComY);
        ctx.rotate(flipSpinRad * pet.dir);
        ctx.translate(0, -scaledComY);
      }

      // R1 spatial rotation in screen space (wall lean / hang / hug roll)
      const singleSpatialRot = Number(pet.renderRot) || 0;
      if (Math.abs(singleSpatialRot) > 0.001) {
        const scaledComY2 = comLocalY * finalScaleY;
        ctx.translate(0, scaledComY2);
        ctx.rotate(singleSpatialRot);
        ctx.translate(0, -scaledComY2);
      }

      // Apply local horizontal flip, capped squash/stretch, and anchor-aware lean rotation
      ctx.save();
      ctx.scale(totalFlipX * finalScaleX, finalScaleY);
      const combinedRot = localRot * facingFlip + screenRot * totalFlipX;
      if (Math.abs(combinedRot) > 0.001) {
        ctx.translate(comLocalX, feetLocalY);
        ctx.rotate(combinedRot);
        ctx.translate(-comLocalX, -feetLocalY);
      }

      // R14 pseudo-skeletal mesh; slices fallback. On success
      // combinedLeanX becomes warped-head lean (accessories stay glued).
      let eyeLeanX = combinedLeanX * 0.72;
      const pr = window.PetApp.pseudoRig;
      const drewMesh = Boolean(pr && pr.drawRigged && pr.drawRigged(ctx, srcImg, srcX, srcY, fw, fh,
        -drawW / 2, -drawH + yOffset, drawW, drawH, charDef.id, bounds, resolvedAnchors, pet.pose,
        t, stateKey, reducedMotion, totalFlipX, combinedLeanX, qWobbleX, bellyBulge, headSquish, scratchRigOut));
      if (drewMesh) {
        combinedLeanX = scratchRigOut.headLeanPx;
        eyeLeanX = scratchRigOut.eyeLeanPx;
      }
      const needsSlice = !drewMesh && (Math.abs(combinedLeanX) >= 0.2 || Math.abs(qWobbleX) >= 0.2 ||
        Math.abs(bellyBulge) >= 0.005 || Math.abs(headSquish) >= 0.005);
      if (!drewMesh && needsSlice) {
        scratchSliceDeform.topLeanX = combinedLeanX;
        scratchSliceDeform.wobbleX = qWobbleX;
        scratchSliceDeform.bellyBulge = bellyBulge;
        scratchSliceDeform.headSquish = headSquish;
        scratchSliceDeform.bounds = bounds;
        drawSlicedSprite(
          ctx,
          srcImg, srcX, srcY, fw, fh,
          -drawW / 2, -drawH + yOffset, drawW, drawH,
          scratchSliceDeform
        );
      } else if (!drewMesh) {
        ctx.drawImage(srcImg, srcX, srcY, fw, fh, -drawW / 2, -drawH + yOffset, drawW, drawH);
      }

      // Draw Universal Pixel Accessories attached to the deformed head & eyes!
      const headAnchorY = headTopLocalY + headSquish * drawH * 0.16;
      const singleAnchors = computeAccessoryAnchors(
        charDef,
        bounds,
        -drawW / 2,
        -drawH + yOffset,
        drawW,
        drawH,
        combinedLeanX,
        headSquish * drawH * 0.16
      );
      for (let i = 0; i < UNIVERSAL_ACC_IDS.length; i++) {
        const accId = UNIVERSAL_ACC_IDS[i];
        if (accessories[accId]) {
          drawPixelAccessory(ctx, accId, singleAnchors, userScale, t, accessoryAdjust);
        }
      }
      ctx.restore();

      // Draw State-Specific & Pose Pixel Overlays in crisp un-mirrored screen orientation
      const overlayCenterX = (centerLocalX + combinedLeanX) * totalFlipX * finalScaleX;
      const overlayHeadTopY = headAnchorY * finalScaleY;
      scratchEmotionExtra.trick = animState.saluteTrick;
      scratchEmotionExtra.microType = pd.suppressMicro ? null : animState.microType;
      scratchEmotionExtra.microDir = animState.microDir;
      scratchEmotionExtra.microProgress = (!pd.suppressMicro && animState.microType)
        ? clamp(animState.microElapsed / animState.microDuration, 0, 1)
        : 0;
      scratchEmotionExtra.napEntering = pd.napOverlay === 'entering';
      drawEmotionOverlay(
        ctx,
        stateKey,
        overlayCenterX,
        overlayHeadTopY,
        contentW * finalScaleX,
        contentH * finalScaleY,
        pet.dir * lookFlip,
        userScale,
        t,
        scratchEmotionExtra
      );

      scratchOverlayAnchors.headX = (headTopLocalX + combinedLeanX) * totalFlipX * finalScaleX;
      scratchOverlayAnchors.headY = overlayHeadTopY;
      scratchOverlayAnchors.feetX = feetLocalX * totalFlipX * finalScaleX;
      scratchOverlayAnchors.feetY = feetLocalY * finalScaleY;
      scratchOverlayAnchors.eyeX = (eyeLocalX + eyeLeanX) * totalFlipX * finalScaleX;
      scratchOverlayAnchors.eyeY = (eyeLocalY + headSquish * drawH * 0.12) * finalScaleY;
      scratchOverlayAnchors.contentW = contentW * finalScaleX;
      scratchOverlayAnchors.contentH = contentH * finalScaleY;
      drawPoseOverlay(ctx, pd, scratchOverlayAnchors, pet.dir * lookFlip, userScale, t, reducedMotion);

      if (stateKey === 'thunderbolt' || options.thunderboltReady) {
        drawElectricAura(
          ctx,
          overlayCenterX,
          overlayHeadTopY,
          contentW * finalScaleX,
          contentH * finalScaleY,
          userScale,
          t,
          stateKey === 'thunderbolt',
          reducedMotion
        );
      }

      ctx.restore();
    }
  };
})();
