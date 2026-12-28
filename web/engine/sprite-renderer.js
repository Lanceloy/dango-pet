window.PetApp = window.PetApp || {};

// Sprite renderer for the two built-in companions only: the procedural
// red panda (code-drawn pixel grid) and the skeletal orange cat.
// The spritesheet / imported-PNG rendering pipeline (sheet loading,
// content-bounds scan, tinting, slice + pseudo-rig mesh deformation,
// emotion/pose overlays) was cut with the custom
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

    renderThumbnail(targetCanvas, charDef) {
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
        }, { isFocus: false });
        const scale = Math.min((W - 2) / grid, (H - 2) / grid);
        const dw = Math.round(grid * scale);
        const dh = Math.round(grid * scale);
        const tdx = Math.round((W - dw) / 2);
        const tdy = Math.round((H - dh) / 2);
        ctx.drawImage(tmp, tdx, tdy, dw, dh);
        return true;
      }
      return false;
    },

    drawCharacter(ctx, charDef, pet, options) {
      const userScale = options.userScale || 1;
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
        } else {
          const groundY = pet.y + Math.round((charDef.groundOffset || 4) * userScale);
          cat.draw(ctx, pet.x, groundY, scale, { facing: pet.dir, shadow: false });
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
        ctx.restore();
        return;
      }
    }
  };
})();
