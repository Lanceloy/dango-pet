window.PetApp = window.PetApp || {};

// Sprite renderer for the two built-in companions only: the procedural
// red panda (code-drawn pixel grid) and the skeletal orange cat.
// The spritesheet / imported-PNG rendering pipeline (sheet loading,
// content-bounds scan, tinting, slice + pseudo-rig mesh deformation,
// emotion/pose overlays, accessory tuner) was cut with the custom
// import pipeline and self-use characters (2026-12-28).
(function () {
  const offCanvas = document.createElement('canvas');
  const offCtx = offCanvas.getContext('2d');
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

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }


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

  // R65 bone cat (橘子, type:'bone'): the instance lives in pet-engine
  // (update/chase/yarn); the renderer only draws. A cached fallback
  // instance covers thumbnails / callers without an engine cat.
  let boneThumbCat = null;
  function fallbackBoneCat() {
    if (!boneThumbCat && window.PetApp.boneCat) {
      boneThumbCat = window.PetApp.boneCat.createBoneCat();
      boneThumbCat.update(0.016);
    }
    return boneThumbCat;
  }
  // Accessories ride the posed cat: cat.anchors() is design-space
  // (ground-centre origin), converted to screen px here. Facing flips x.
  function drawBoneAccessories(ctx, cat, cx, groundY, scale, facing, accessories, adjust, userScale, t) {
    if (!accessories || !UNIVERSAL_ACC_IDS.some((id) => accessories[id])) return;
    const a = cat.anchors();
    const anchors = {
      headAnchorX: cx + facing * a.headTop.x * scale,
      headAnchorY: groundY + a.headTop.y * scale,
      eyeCenterX: cx + facing * a.headTop.x * scale,
      eyeCenterY: groundY + (a.headTop.y + 35) * scale,
      eyeTargetW: 58 * scale
    };
    for (const id of UNIVERSAL_ACC_IDS) {
      if (accessories[id]) drawPixelAccessory(ctx, id, anchors, userScale * 1.5, t, adjust);
    }
  }

  // =========================================================

  window.PetApp.spriteRenderer = {
    getDisplaySize(charDef, userScale) {
      const grid = charDef.gridSize || 40;
      const baseScale = charDef.baseScale || 4;
      return Math.round(grid * baseScale * (userScale || 1));
    },

    getHitBounds(charDef, pet, userScale) {
      const scale = userScale || 1;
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
    },

    renderThumbnail(targetCanvas, charDef, accessories, accessoryAdjust) {
      if (!targetCanvas || !charDef) return false;
      const ctx = targetCanvas.getContext('2d');
      const W = targetCanvas.width;
      const H = targetCanvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;

      if (charDef.type === 'bone') {
        const cat = fallbackBoneCat();
        if (!cat) return false;
        const scale = Math.min(W, H) / 210;
        ctx.imageSmoothingEnabled = true;
        cat.draw(ctx, W / 2, H - 3, scale, { shadow: false });
        drawBoneAccessories(ctx, cat, W / 2, H - 3, scale, 1,
          accessories, accessoryAdjust, scale / 0.72, 0);
        return true;
      }
      if (typeof charDef.draw === 'function') {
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

    drawCharacter(ctx, charDef, pet, options) {
      const userScale = options.userScale || 1;
      const accessories = options.accessories || {};
      const accessoryAdjust = options.accessoryAdjust || null;
      const displaySize = this.getDisplaySize(charDef, userScale);

      // 0. R65 bone cat (橘子): vector skeleton + sticker outline.
      // options.boneCat is pet-engine's live instance; options.boneMotion
      // means the motion system owns position (chase/yarn) and drawMotion
      // applies lean/roll/stretch. Otherwise draw at pet.x/pet.y.
      if (charDef.type === 'bone') {
        const cat = options.boneCat || fallbackBoneCat();
        if (!cat) return;
        const scale = (charDef.baseScale || 0.72) * userScale;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        if (options.boneMotion) {
          cat.drawMotion(ctx, scale, { shadow: false });
          const m = cat.motion;
          drawBoneAccessories(ctx, cat, m.x * scale, m.y * scale, scale,
            m.facing, accessories, accessoryAdjust, userScale, pet.animTime || 0);
        } else {
          const groundY = pet.y + Math.round((charDef.groundOffset || 4) * userScale);
          cat.draw(ctx, pet.x, groundY, scale, { facing: pet.dir, shadow: false });
          drawBoneAccessories(ctx, cat, pet.x, groundY, scale,
            pet.dir === -1 ? -1 : 1, accessories, accessoryAdjust, userScale, pet.animTime || 0);
        }
        ctx.restore();
        return;
      }

      // Procedural code-drawn character (cowboy-panda)
      if (typeof charDef.draw === 'function') {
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
    }
  };
})();
