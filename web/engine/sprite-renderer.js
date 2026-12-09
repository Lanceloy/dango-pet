window.PetApp = window.PetApp || {};

(function () {
  const imageCache = new Map();
  const offCanvas = document.createElement('canvas');
  const offCtx = offCanvas.getContext('2d');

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

    renderThumbnail(targetCanvas, charDef, accessories) {
      if (!targetCanvas || !charDef) return;
      const ctx = targetCanvas.getContext('2d');
      const W = targetCanvas.width;
      const H = targetCanvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;

      if (charDef.type === 'spritesheet') {
        const img = getSheetImage(charDef.sheetUrl, () => {
          this.renderThumbnail(targetCanvas, charDef, accessories);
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

    drawCharacter(ctx, charDef, pet, options) {
      const userScale = options.userScale || 1;
      const displaySize = this.getDisplaySize(charDef, userScale);

      ctx.save();

      let extraHopY = 0;
      let extraScaleY = 1;
      let extraRot = 0;
      if (charDef.isStaticSingle) {
        const t = pet.animTime;
        if (pet.state === 'walk' || (pet.state === 'eat' && pet.targetFood && Math.abs(pet.x - pet.targetFood.x) > 36)) {
          extraHopY = -Math.abs(Math.sin(t * 9)) * 9 * userScale;
          extraRot = Math.sin(t * 9) * 0.08;
        } else if (pet.state === 'nap') {
          extraScaleY = 0.88 + Math.sin(t * 2.2) * 0.03;
        } else if (pet.state === 'petted' || pet.state === 'salute') {
          extraHopY = -Math.abs(Math.sin(t * 11)) * 12 * userScale;
        } else if (pet.state === 'drag') {
          extraRot = Math.sin(t * 15) * 0.14;
        } else {
          extraScaleY = 1 + Math.sin(t * 3.2) * 0.025;
        }
      }

      ctx.translate(Math.round(pet.x), Math.round(pet.y + extraHopY));
      if (extraRot) ctx.rotate(extraRot);
      const facingFlip = charDef.facing === 'left' ? -1 : 1;
      ctx.scale(pet.dir * facingFlip * pet.squashX, pet.squashY * extraScaleY);
      ctx.imageSmoothingEnabled = false;

      if (charDef.type === 'spritesheet') {
        const img = getSheetImage(charDef.sheetUrl);
        if (img.complete && img.naturalWidth > 0) {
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

          ctx.drawImage(
            img,
            sx, sy, fw, fh,
            -drawW / 2, -drawH + yOffset, drawW, drawH
          );
        }
      } else {
        const grid = charDef.gridSize || 40;
        if (offCanvas.width !== grid || offCanvas.height !== grid) {
          offCanvas.width = grid;
          offCanvas.height = grid;
        }
        offCtx.clearRect(0, 0, grid, grid);
        charDef.draw(offCtx, pet, options);

        const yOffset = Math.round((charDef.groundOffset || 8) * userScale);
        ctx.drawImage(offCanvas, -displaySize / 2, -displaySize + yOffset, displaySize, displaySize);
      }

      ctx.restore();
    }
  };
})();
