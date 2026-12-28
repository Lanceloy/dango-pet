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
  // R77 turn compression (VISUAL-SYSTEM §6.2, both characters):
  // 140ms total, compression peak x0.78 at 45ms reached by easeInQuad
  // (was: snapped to 0.78 in the flip frame), easeOutBack release,
  // visual facing swaps at the narrowest frame, retrigger on折返
  // continues from the current compression. Mirrors
  // visual-system.turnEnvelope / bone-cat turnEnvelopeAt.
  const turnState = { dir: 1, visualDir: 1, start: -1, from: 0 };
  function turnEnvelope(t) {
    if (!(t > 0) || t >= 0.14) return 0;
    if (t < 0.045) { const u = t / 0.045; return u * u; }
    const p = (t - 0.045) / 0.095, q = p - 1;
    return 1 - (1 + 2.2 * q * q * q + 1.2 * q * q);
  }
  function turnScale(pet, reducedMotion) {
    if (!pet) return { x: 1, y: 1, dir: 1 };
    const dir = pet.dir === -1 ? -1 : 1;
    const now = pet.animTime || 0;
    if (reducedMotion) {
      turnState.dir = dir; turnState.visualDir = dir; turnState.start = -1;
      return { x: 1, y: 1, dir };
    }
    if (dir !== turnState.dir) {
      const cur = turnState.start < 0 ? 0
        : turnState.from + (1 - turnState.from) * turnEnvelope(now - turnState.start);
      turnState.from = Math.max(0, Math.min(1, cur));
      turnState.dir = dir;
      turnState.start = now;
    }
    const t = turnState.start < 0 ? 1 : now - turnState.start;
    if (t >= 0.045) turnState.visualDir = turnState.dir;
    if (t >= 0.14) return { x: 1, y: 1, dir: turnState.visualDir };
    const e = turnState.from + (1 - turnState.from) * turnEnvelope(t);
    return { x: 1 - 0.22 * e, y: 1 - 0.06 * Math.max(0, e), dir: turnState.visualDir };
  }


  // R65 bone cat (橘子, type:'bone'): the instance lives in pet-engine
  // (update/chase/yarn); the renderer only draws. A cached fallback
  // instance covers thumbnails / callers without an engine cat.
  let boneThumbCat = null;
  // R70 unified finish: one mode switch drives both companions.
  // Cat edge comes from visual-system mapping (storybook=ink edge,
  // sticker=white die-cut, off=none); panda handled by storybook-finish.
  // totalScale = userScale x depthScale at draw time; the border
  // law (R78) needs it to hold the screen-px floor/cap. Omitted =
  // nominal scale 1 (visual-system guards invalid values).
  function catEdgeOpts(totalScale) {
    const vs = window.PetApp.visualSystem;
    const fin = window.PetApp.storybookFinish;
    if (!vs || !fin) return {};
    const edge = vs.catEdgeFor(fin.currentMode(), totalScale);
    return { sticker: edge.enabled, stickerWidth: edge.width, stickerColor: edge.color };
  }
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
        cat.draw(ctx, W / 2, H - 3, scale, Object.assign({ shadow: false }, catEdgeOpts(scale / 0.8)));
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
        // R70: thumbnail follows the same unified finish as the stage.
        if (window.PetApp.storybookFinish) {
          window.PetApp.storybookFinish.drawFinishedCanvas(ctx, tmp, tdx, tdy, dw, dh);
        } else {
          ctx.drawImage(tmp, tdx, tdy, dw, dh);
        }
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
          cat.drawMotion(ctx, scale, Object.assign({ shadow: false }, catEdgeOpts(userScale)));
        } else {
          const groundY = pet.y + Math.round((charDef.groundOffset || 4) * userScale);
          // R79: non-chase turns play the same 140ms compression as
          // chase — draw the cat visualFacing/turn scales (engine
          // feeds pet.dir via setFacing), never pet.dir directly.
          // The fallback thumbnail cat has no engine feed, so it
          // keeps the plain pet.dir facing.
          const m = options.boneCat ? cat.motion : null;
          cat.draw(ctx, pet.x, groundY, scale, Object.assign({
            facing: m ? m.visualFacing : pet.dir,
            turnScaleX: m ? m.turnScaleX : 1,
            turnScaleY: m ? m.turnScaleY : 1,
            shadow: false
          }, catEdgeOpts(userScale)));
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
        ctx.scale(ts.dir * qSq(pet.squashX) * qSq(ts.x), qSq(pet.squashY) * qSq(ts.y));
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
