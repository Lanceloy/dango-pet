window.PetApp = window.PetApp || {};

(function () {
  const imageCache = new Map();
  const boundsCache = new Map();
  const offCanvas = document.createElement('canvas');
  const offCtx = offCanvas.getContext('2d');
  const tintCanvas = document.createElement('canvas');
  const tintCtx = tintCanvas.getContext('2d');
  const scanCanvas = document.createElement('canvas');
  const scanCtx = scanCanvas.getContext('2d');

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
    if (!imageCache.has(url)) {
      const img = new Image();
      img.src = url;
      imageCache.set(url, img);
    }
    const img = imageCache.get(url);
    if (onLoadCb && !img.complete) {
      img.addEventListener('load', onLoadCb, { once: true });
    }
    return img;
  }

  // Smart one-time color & silhouette scan:
  // 1) Detects skin-tone face clusters so tall hats (e.g., Reborn fedora), horns, hair & patting hands never pull sunglasses up!
  // 2) For non-human sprites (Pikachu, Gengar, cats), skips narrow top ears/antennas to locate the true skull/eye line.
  function getContentBounds(img, sx, sy, fw, fh, cacheKey) {
    if (boundsCache.has(cacheKey)) return boundsCache.get(cacheKey);
    const fallback = {
      minX: 0.14, maxX: 0.86, minY: 0.12, maxY: 0.94,
      headCenterX: 0.5, headWidth: 0.42, headCrownY: 0.15,
      eyeCenterX: 0.5, estEyeY: 0.35, estEyeWidth: 0.25
    };
    if (!img || !img.complete || img.naturalWidth <= 0 || fw <= 0 || fh <= 0) return fallback;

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
        boundsCache.set(cacheKey, fallback);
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
      boundsCache.set(cacheKey, res);
      return res;
    } catch (_) {
      boundsCache.set(cacheKey, fallback);
      return fallback;
    }
  }

  function prepareTintedSource(img, sx, sy, fw, fh, tintColor) {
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
      // 🕶️ Crisp pixel sunglasses centered precisely on (eyeCenterX, eyeCenterY) with smooth continuous scaling
      const map = [
        'oooooooooooooo',
        'owwkko..owwkko',
        'okwkko..okwkko',
        'okkkoo..okkkoo',
        '.oooo....oooo.'
      ];
      const pal = { o: '#141118', k: '#282436', w: '#e8f6ff' };
      const cols = 14;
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

    if (accId === 'sprout') {
      const sway = Math.sin(t * 4.2) * p * 0.7;
      const ox = ax - 4 * p + sway * 0.4;
      const oy = ay - 6.2 * p;
      const map = [
        '.gg..gg.',
        'glggglgg',
        '.gg..gg.',
        '...dd...',
        '...dd...',
        '...dd...'
      ];
      const pal = { g: '#4ea843', l: '#8ce35d', d: '#2f6e2a' };
      for (let r = 0; r < map.length; r++) {
        const rowShift = sway * (1 - r / map.length);
        for (let c = 0; c < map[r].length; c++) {
          const col = pal[map[r][c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(ox + c * p + rowShift, oy + r * p, p + 0.3, p + 0.3);
          }
        }
      }
    } else if (accId === 'crown') {
      const ox = ax - 5.5 * p;
      const oy = ay - 5.8 * p;
      const map = [
        'o...ooo...o',
        'oy..oyo..yo',
        'oyyooyyooyo',
        'oyryoybyryo',
        'oyyyyyyyyyo',
        '.ooooooooo.'
      ];
      const pal = { o: '#3a2318', y: '#ffd447', r: '#e84359', b: '#4fa3f7' };
      for (let r = 0; r < map.length; r++) {
        for (let c = 0; c < map[r].length; c++) {
          const col = pal[map[r][c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(ox + c * p, oy + r * p, p + 0.3, p + 0.3);
          }
        }
      }
    } else if (accId === 'halo') {
      const bob = Math.sin(t * 3.8) * 2.5 * userScale;
      const ox = ax - 6 * p;
      const oy = ay - 7.5 * p + bob;
      const map = [
        '..gggggggg..',
        '.gllggggllg.',
        'gg........gg',
        '.gllggggllg.',
        '..gggggggg..'
      ];
      const pal = { g: '#ffcf40', l: '#fff4a3' };
      ctx.globalAlpha = 0.92;
      for (let r = 0; r < map.length; r++) {
        for (let c = 0; c < map[r].length; c++) {
          const col = pal[map[r][c]];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(ox + c * p, oy + r * p, p + 0.3, p + 0.3);
          }
        }
      }
    }

    ctx.restore();
  }

  // =========================================================
  // Electric Charge / Thunderbolt Aura (works for both spritesheet & 1x1 PNG)
  // =========================================================
  function drawElectricAura(ctx, cx, headTopY, contentW, contentH, userScale, t, isFiring) {
    const p = Math.max(2, Math.round(2.2 * userScale));
    const midY = headTopY + contentH * 0.52;
    const radX = Math.max(24, contentW * 0.58);
    const radY = Math.max(24, contentH * 0.52);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // 1. Soft electric yellow aura halo behind/around character
    const pulse = 0.5 + 0.5 * Math.sin(t * (isFiring ? 34 : 10));
    const haloGrad = ctx.createRadialGradient(cx, midY, radX * 0.25, cx, midY, radX * (isFiring ? 1.45 : 1.15));
    haloGrad.addColorStop(0, isFiring
      ? `rgba(255, 245, 110, ${(0.42 + pulse * 0.2).toFixed(2)})`
      : `rgba(255, 232, 70, ${(0.18 + pulse * 0.1).toFixed(2)})`);
    haloGrad.addColorStop(0.6, isFiring ? 'rgba(255, 210, 30, 0.22)' : 'rgba(255, 210, 30, 0.08)');
    haloGrad.addColorStop(1, 'rgba(255, 210, 30, 0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(cx, midY, radX * (isFiring ? 1.45 : 1.15), 0, Math.PI * 2);
    ctx.fill();

    // 2. Glowing electric cheek sparks
    const cheekY = Math.round(headTopY + contentH * 0.44);
    const cheekOffX = Math.round(contentW * 0.22);
    const cheekR = (isFiring ? 6.5 : 4.2) * userScale * (0.85 + 0.3 * pulse);
    for (const side of [-1, 1]) {
      const chx = cx + side * cheekOffX;
      const cg = ctx.createRadialGradient(chx, cheekY, 1, chx, cheekY, cheekR * 1.9);
      cg.addColorStop(0, isFiring ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 240, 120, 0.85)');
      cg.addColorStop(0.45, 'rgba(255, 95, 65, 0.72)');
      cg.addColorStop(1, 'rgba(255, 220, 40, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(chx, cheekY, cheekR * 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Crackling mini lightning arcs orbiting character
    const arcCount = isFiring ? 5 : 3;
    const stepTick = Math.floor(t * (isFiring ? 24 : 11));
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
      // Panicked pixel sweat drop 💧 + exclamation mark !
      const jitterY = Math.sin(t * 22) * 2.2 * userScale;
      const dx = Math.round(cx - contentW * 0.44);
      const dy = Math.round(headTopY + contentH * 0.14 + jitterY);
      const drop = [
        '..b..',
        '.bwb.',
        'bwwbb',
        'bbbbb',
        '.bbb.'
      ];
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
      const qmap = [
        '.ooo.',
        'o...o',
        '...o.',
        '..o..',
        '.....',
        '..o..'
      ];
      ctx.fillStyle = '#d85a26';
      for (let r = 0; r < qmap.length; r++) {
        for (let c = 0; c < qmap[r].length; c++) {
          if (qmap[r][c] === 'o') ctx.fillRect(qx + c * p, qy + r * p, p, p);
        }
      }
    }

    ctx.restore();
  }

  // Update per-frame procedural physics & autonomous micro-behaviors
  function stepProceduralState(charDef, pet, effectiveState) {
    const dt = clamp(pet.animTime - animState.lastAnimTime, 0, 0.06);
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

    // Drag pendulum spring-damper physics (scruff-hold)
    if (effectiveState === 'drag') {
      const targetAngle = clamp(estVx * 0.0014, -0.52, 0.52) + Math.sin(pet.animTime * 13) * 0.06;
      const stiffness = 90;
      const damping = 7.5;
      animState.dragAngleVel += ((targetAngle - animState.dragAngle) * stiffness - animState.dragAngleVel * damping) * dt;
      animState.dragAngle = clamp(animState.dragAngle + animState.dragAngleVel * dt, -0.7, 0.7);
    } else {
      animState.dragAngle *= Math.pow(0.0005, dt);
      animState.dragAngleVel *= Math.pow(0.001, dt);
    }

    // Braking overshoot spring decay
    if (Math.abs(animState.brakeImpulse) > 0.05 || Math.abs(animState.brakeVel) > 0.05) {
      animState.brakeVel += (-animState.brakeImpulse * 120 - animState.brakeVel * 11) * dt;
      animState.brakeImpulse += animState.brakeVel * dt;
    } else {
      animState.brakeImpulse = 0;
      animState.brakeVel = 0;
    }

    // Idle autonomous micro-behaviors
    if (charDef.isStaticSingle && effectiveState === 'idle') {
      if (animState.microType) {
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

    return { dt, estVx };
  }

  window.PetApp.spriteRenderer = {
    preloadCharacter(charDef) {
      if (charDef && charDef.type === 'spritesheet' && charDef.sheetUrl) {
        getSheetImage(charDef.sheetUrl);
      }
    },

    getDisplaySize(charDef, userScale) {
      const grid = charDef.type === 'spritesheet'
        ? Math.max(charDef.frameWidth || 32, charDef.frameHeight || 32)
        : (charDef.gridSize || 40);
      const baseScale = charDef.baseScale || 4;
      return Math.round(grid * baseScale * (userScale || 1));
    },

    renderThumbnail(targetCanvas, charDef, accessories, accessoryAdjust) {
      if (!targetCanvas || !charDef) return;
      const ctx = targetCanvas.getContext('2d');
      const W = targetCanvas.width;
      const H = targetCanvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;

      if (charDef.type === 'spritesheet') {
        const img = getSheetImage(charDef.sheetUrl, () => {
          this.renderThumbnail(targetCanvas, charDef, accessories, accessoryAdjust);
        });
        if (!img.complete || img.naturalWidth <= 0) return;
        const fw = charDef.frameWidth || 32;
        const fh = charDef.frameHeight || 32;
        const idleRow = (charDef.animations && charDef.animations.idle && charDef.animations.idle.row) || 0;
        const scale = Math.min((W - 4) / fw, (H - 4) / fh);
        const dw = Math.max(1, Math.round(fw * scale));
        const dh = Math.max(1, Math.round(fh * scale));
        const dx = Math.round((W - dw) / 2);
        const dy = Math.round(H - dh - 1);
        ctx.drawImage(img, 0, idleRow * fh, fw, fh, dx, dy, dw, dh);

        // Mini headgear & shades preview on avatar (matches desktop pet alignment 1:1)
        if (accessories) {
          const bounds = getContentBounds(img, 0, idleRow * fh, fw, fh, `${charDef.id}:idle0`);
          const anchors = computeAccessoryAnchors(charDef, bounds, dx, dy, dw, dh, 0, 0);
          const fullDrawW = Math.max(1, fw * (charDef.baseScale || 1));
          const thumbRatio = dw / fullDrawW;
          const facingFlip = charDef.facing === 'left' ? -1 : 1;
          ['halo', 'sprout', 'crown', 'shades'].forEach((id) => {
            if (accessories[id]) {
              drawPixelAccessory(ctx, id, anchors, thumbRatio, 0, accessoryAdjust);
            }
          });
        }
      } else if (typeof charDef.draw === 'function') {
        const grid = charDef.gridSize || 40;
        const tmp = document.createElement('canvas');
        tmp.width = grid;
        tmp.height = grid;
        const tctx = tmp.getContext('2d');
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
        ctx.drawImage(tmp, Math.round((W - dw) / 2), Math.round((H - dh) / 2), dw, dh);
      }
    },

    getTunerLayout(targetCanvas, charDef) {
      if (!targetCanvas || !charDef || charDef.type !== 'spritesheet') return null;
      const img = getSheetImage(charDef.sheetUrl);
      if (!img.complete || img.naturalWidth <= 0) return null;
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
      const bounds = getContentBounds(img, 0, idleRow * fh, fw, fh, `${charDef.id}:idle0`);
      const anchors = computeAccessoryAnchors(charDef, bounds, dx, dy, dw, dh, 0, 0);
      const fullDrawW = Math.max(1, fw * (charDef.baseScale || 1));
      const previewRatio = dw / fullDrawW;
      return { img, fw, fh, idleRow, dx, dy, dw, dh, anchors, previewRatio };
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
      if (!img.complete || img.naturalWidth <= 0) return;

      const layout = this.getTunerLayout(targetCanvas, charDef);
      if (!layout) return;

      ctx.drawImage(img, 0, layout.idleRow * layout.fh, layout.fw, layout.fh, layout.dx, layout.dy, layout.dw, layout.dh);

      if (accessories) {
        ['halo', 'sprout', 'crown', 'shades'].forEach((id) => {
          if (accessories[id]) {
            drawPixelAccessory(ctx, id, layout.anchors, layout.previewRatio, 0, accessoryAdjust);
          }
        });
      }

      // Draw crisp target crosshair showing exact anchor point of active group
      const isShades = activeGroup !== 'headgear';
      const adj = (accessoryAdjust && (isShades ? accessoryAdjust.shades : accessoryAdjust.headgear)) || { dx: 0, dy: 0 };
      const tx = (isShades ? layout.anchors.eyeCenterX : layout.anchors.headAnchorX) + (Number(adj.dx) || 0) * layout.previewRatio;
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
      const dx = Math.round(clamp((mx - baseX) / layout.previewRatio, -90, 90));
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
        ctx.translate(Math.round(pet.x), Math.round(pet.y));
        ctx.scale(pet.dir * pet.squashX, pet.squashY);
        ctx.imageSmoothingEnabled = false;

        const grid = charDef.gridSize || 40;
        if (offCanvas.width !== grid || offCanvas.height !== grid) {
          offCanvas.width = grid;
          offCanvas.height = grid;
        }
        offCtx.clearRect(0, 0, grid, grid);
        charDef.draw(offCtx, pet, options);

        const yOffset = Math.round((charDef.groundOffset || 8) * userScale);
        ctx.drawImage(offCanvas, -displaySize / 2, -displaySize + yOffset, displaySize, displaySize);
        ctx.restore();
        return;
      }

      // 2. Spritesheet & 1x1 Single-PNG characters
      const img = getSheetImage(charDef.sheetUrl);
      if (!img.complete || img.naturalWidth <= 0) return;

      const fw = charDef.frameWidth || 32;
      const fh = charDef.frameHeight || 32;
      const anims = charDef.animations || {};

      let stateKey = pet.state;
      if (stateKey === 'eat' && pet.targetFood && Math.abs(pet.x - pet.targetFood.x) > 36) {
        stateKey = 'walk';
      }

      const anim = anims[stateKey] || anims.idle || { row: 0, frames: 1, fps: 2 };
      const seq = Array.isArray(anim.sequence) ? anim.sequence : null;
      const step = Math.floor(pet.animTime * (anim.fps || 4)) % (seq ? seq.length : (anim.frames || 1));
      const frameIdx = seq ? seq[step] : step;

      const sx = frameIdx * fw;
      const sy = (anim.row || 0) * fh;

      const drawW = Math.round(fw * (charDef.baseScale || 1) * userScale);
      const drawH = Math.round(fh * (charDef.baseScale || 1) * userScale);
      const yOffset = Math.round((charDef.groundOffset || 4) * userScale);
      const facingFlip = charDef.facing === 'left' ? -1 : 1;

      const bounds = getContentBounds(img, sx, sy, fw, fh, `${charDef.id}:${anim.row || 0}:${frameIdx}`);

      // Multi-frame spritesheet (non-1x1): crisp normal rendering + universal headgear + electric aura
      if (!charDef.isStaticSingle) {
        const isFiringBolt = stateKey === 'thunderbolt';
        const isBoltReady = Boolean(options.thunderboltReady);
        const jitterX = isFiringBolt ? Math.sin(pet.animTime * 68) * 3.5 * userScale : 0;
        const jitterY = isFiringBolt ? Math.cos(pet.animTime * 54) * 2.2 * userScale : 0;
        const electricFlash = isFiringBolt && (Math.floor(pet.animTime * 22) % 2 === 0);
        const mfSrc = electricFlash
          ? prepareTintedSource(img, sx, sy, fw, fh, 'rgba(255, 245, 130, 0.45)')
          : img;
        const mfSx = electricFlash ? 0 : sx;
        const mfSy = electricFlash ? 0 : sy;

        const contentW = drawW * (bounds.maxX - bounds.minX);
        const contentH = drawH * (bounds.maxY - bounds.minY);
        const headTopY = -drawH + yOffset + drawH * bounds.minY;
        const centerX = -drawW / 2 + drawW * ((bounds.minX + bounds.maxX) / 2);

        ctx.save();
        ctx.translate(Math.round(pet.x + jitterX), Math.round(pet.y + jitterY));
        ctx.save();
        ctx.scale(pet.dir * facingFlip * pet.squashX, pet.squashY);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(mfSrc, mfSx, mfSy, fw, fh, -drawW / 2, -drawH + yOffset, drawW, drawH);

        const idleRow = (anims.idle && anims.idle.row) || 0;
        const idleBounds = getContentBounds(img, 0, idleRow * fh, fw, fh, `${charDef.id}:idle0`);
        // Keep accessories rock-steady across walk/happy/gesturing frames; follow large vertical shifts (e.g. crouching/sitting)
        const verticalShift = Math.abs(bounds.minY - idleBounds.minY) > 0.07 ? (bounds.minY - idleBounds.minY) * drawH : 0;
        const mfAnchors = computeAccessoryAnchors(charDef, idleBounds, -drawW / 2, -drawH + yOffset, drawW, drawH, 0, verticalShift);
        const hideShades = Boolean(
          charDef.accessoryAnchors &&
          Array.isArray(charDef.accessoryAnchors.hideShadesInStates) &&
          charDef.accessoryAnchors.hideShadesInStates.includes(stateKey)
        );
        ['halo', 'sprout', 'crown', 'shades'].forEach((accId) => {
          if (accessories[accId] && !(accId === 'shades' && hideShades)) {
            drawPixelAccessory(ctx, accId, mfAnchors, userScale, pet.animTime, accessoryAdjust);
          }
        });
        ctx.restore();

        if (isFiringBolt || isBoltReady) {
          drawElectricAura(
            ctx,
            centerX * pet.dir * facingFlip * pet.squashX,
            headTopY * pet.squashY,
            contentW * pet.squashX,
            contentH * pet.squashY,
            userScale,
            pet.animTime,
            isFiringBolt
          );
        }
        ctx.restore();
        return;
      }

      // =====================================================
      // 3. Enhanced 1x1 Single-PNG Alive Engine
      //    (Jelly Slicing + Scruff Drag + Presets + Micro-Behaviors + Overlays)
      // =====================================================
      const { dt, estVx } = stepProceduralState(charDef, pet, stateKey);
      const t = pet.animTime;
      const preset = charDef.motionPreset || 'jelly';

      let extraHopY = 0;
      let extraScaleX = 1;
      let extraScaleY = 1;
      let extraRot = 0;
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
        if (preset === 'float') {
          extraHopY = (-16 + Math.sin(t * 3.4) * 5.5) * userScale;
          topLeanX = 11 * userScale;
          extraRot = 0.08;
          bellyBulge = Math.sin(t * 3.4) * 0.025;
        } else if (preset === 'trot') {
          const hop = Math.abs(Math.sin(t * 14));
          extraHopY = -hop * 8.5 * userScale;
          extraRot = Math.sin(t * 14) * 0.11;
          topLeanX = (7 + Math.cos(t * 14) * 4) * userScale;
          extraScaleY = 0.94 + hop * 0.11;
          extraScaleX = 1.05 - hop * 0.08;
        } else if (preset === 'chill') {
          extraHopY = -Math.abs(Math.sin(t * 4.6)) * 1.6 * userScale;
          extraRot = Math.sin(t * 4.6) * 0.08;
          topLeanX = Math.sin(t * 4.6) * 9 * userScale;
          bellyBulge = 0.02;
        } else {
          // Default: jelly
          const hop = Math.abs(Math.sin(t * 8.5));
          extraHopY = -hop * 10.5 * userScale;
          extraRot = Math.sin(t * 8.5) * 0.065;
          topLeanX = (5 + Math.cos(t * 8.5) * 4.5) * userScale;
          extraScaleY = 0.92 + hop * 0.13;
          extraScaleX = 1.07 - hop * 0.10;
          bellyBulge = (1 - hop) * 0.07;
        }
      } else if (stateKey === 'nap') {
        const breath = Math.sin(t * 2.1);
        extraHopY = (preset === 'float' ? (-5 + breath * 2.2) : 0) * userScale;
        extraScaleY = 0.89 + breath * 0.04;
        extraScaleX = 1.07 - breath * 0.03;
        bellyBulge = 0.08 - breath * 0.04;
        headSquish = 0.14 - breath * 0.05;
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
        // High-energy electric discharge pose: vibrating jelly puff + forward lean
        const pulse = Math.sin(t * 48);
        extraHopY = -Math.abs(Math.sin(t * 18)) * 5 * userScale;
        wobbleX = pulse * 4.5 * userScale;
        topLeanX = 9 * userScale;
        extraScaleY = 0.92 + Math.abs(pulse) * 0.14;
        extraScaleX = 1.09 - Math.abs(pulse) * 0.08;
        bellyBulge = 0.09;
      } else if (stateKey === 'drag') {
        wobbleX = Math.sin(t * 17) * 3.5 * userScale;
        extraScaleY = 1.05 + Math.sin(t * 14) * 0.03;
        extraScaleX = 0.95;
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

        // Autonomous idle micro-behavior overlay
        if (animState.microType) {
          const mp = clamp(animState.microElapsed / animState.microDuration, 0, 1);
          if (animState.microType === 'tilt') {
            const env = mp < 0.25 ? (mp / 0.25) : (mp > 0.75 ? ((1 - mp) / 0.25) : 1);
            screenLeanX += animState.microDir * 14 * userScale * env;
            extraRot += animState.microDir * 0.08 * env;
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

      // Compute final source image (twilight blue during nap, electric gold strobe during thunderbolt)
      const isElectricFlash1x1 = (stateKey === 'thunderbolt') && (Math.floor(t * 22) % 2 === 0);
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
            scaleX: pet.squashX * extraScaleX,
            scaleY: pet.squashY * extraScaleY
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
      const combinedLeanX = topLeanX * facingFlip + screenLeanX * totalFlipX;

      const contentW = drawW * (bounds.maxX - bounds.minX);
      const contentH = drawH * (bounds.maxY - bounds.minY);
      const headTopLocalY = -drawH + yOffset + drawH * bounds.minY;
      const centerLocalX = -drawW / 2 + drawW * ((bounds.minX + bounds.maxX) / 2);

      // Draw Main Character
      ctx.save();
      ctx.imageSmoothingEnabled = false;

      if (Math.abs(animState.dragAngle) > 0.004) {
        // Scruff-hold physics: pivot around character's actual top-of-head!
        const pivotX = Math.round(pet.x);
        const pivotY = Math.round(pet.y + extraHopY + headTopLocalY * pet.squashY * extraScaleY);
        ctx.translate(pivotX, pivotY);
        ctx.rotate(animState.dragAngle);
        ctx.translate(0, -headTopLocalY * pet.squashY * extraScaleY);
      } else {
        ctx.translate(Math.round(pet.x), Math.round(pet.y + extraHopY));
      }

      // 360° Frontflip pivots around character visual center
      if (flipSpinRad > 0.001) {
        const midY = headTopLocalY + contentH * 0.5;
        ctx.translate(0, midY);
        ctx.rotate(flipSpinRad * pet.dir);
        ctx.translate(0, -midY);
      }

      // Apply local horizontal flip, squash/stretch, and gentle rotation
      ctx.save();
      ctx.scale(totalFlipX * pet.squashX * extraScaleX, pet.squashY * extraScaleY);
      if (extraRot) ctx.rotate(extraRot * facingFlip);

      drawSlicedSprite(
        ctx,
        srcImg, srcX, srcY, fw, fh,
        -drawW / 2, -drawH + yOffset, drawW, drawH,
        {
          topLeanX: combinedLeanX,
          wobbleX,
          bellyBulge,
          headSquish,
          bounds
        }
      );

      // Draw Universal Pixel Accessories attached to the deformed head & eyes!
      const headAnchorX = centerLocalX + combinedLeanX;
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
      ['halo', 'sprout', 'crown', 'shades'].forEach((accId) => {
        if (accessories[accId]) {
          drawPixelAccessory(ctx, accId, singleAnchors, userScale, t, accessoryAdjust);
        }
      });
      ctx.restore();

      // Draw State-Specific Pixel Emotion Overlays in crisp un-mirrored screen orientation
      const overlayCenterX = (centerLocalX + combinedLeanX) * totalFlipX * pet.squashX * extraScaleX;
      const overlayHeadTopY = headAnchorY * pet.squashY * extraScaleY;
      drawEmotionOverlay(
        ctx,
        stateKey,
        overlayCenterX,
        overlayHeadTopY,
        contentW * pet.squashX * extraScaleX,
        contentH * pet.squashY * extraScaleY,
        pet.dir * lookFlip,
        userScale,
        t,
        {
          trick: animState.saluteTrick,
          microType: animState.microType,
          microDir: animState.microDir,
          microProgress: animState.microType ? clamp(animState.microElapsed / animState.microDuration, 0, 1) : 0
        }
      );

      if (stateKey === 'thunderbolt' || options.thunderboltReady) {
        drawElectricAura(
          ctx,
          overlayCenterX,
          overlayHeadTopY,
          contentW * pet.squashX * extraScaleX,
          contentH * pet.squashY * extraScaleY,
          userScale,
          t,
          stateKey === 'thunderbolt'
        );
      }

      ctx.restore();
    }
  };
})();
