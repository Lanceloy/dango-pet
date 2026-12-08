window.PetApp = window.PetApp || {};

(function () {
  const imageCache = new Map();
  const offCanvas = document.createElement('canvas');
  const offCtx = offCanvas.getContext('2d');

  function getSheetImage(url) {
    if (!imageCache.has(url)) {
      const img = new Image();
      img.src = url;
      imageCache.set(url, img);
    }
    return imageCache.get(url);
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

    drawCharacter(ctx, charDef, pet, options) {
      const userScale = options.userScale || 1;
      const displaySize = this.getDisplaySize(charDef, userScale);

      ctx.save();

      // Add lively procedural micro-motion for 1x1 static custom images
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
