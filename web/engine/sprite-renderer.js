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
        ? (charDef.frameWidth || 32)
        : (charDef.gridSize || 40);
      const baseScale = charDef.baseScale || 4;
      return Math.round(grid * baseScale * (userScale || 1));
    },

    drawCharacter(ctx, charDef, pet, options) {
      const userScale = options.userScale || 1;
      const displaySize = this.getDisplaySize(charDef, userScale);

      ctx.save();
      ctx.translate(Math.round(pet.x), Math.round(pet.y));
      ctx.scale(pet.dir * pet.squashX, pet.squashY);
      ctx.imageSmoothingEnabled = false;

      if (charDef.type === 'spritesheet') {
        const img = getSheetImage(charDef.sheetUrl);
        if (img.complete && img.naturalWidth > 0) {
          const fw = charDef.frameWidth || 32;
          const fh = charDef.frameHeight || 32;
          const anims = charDef.animations || {};

          // Resolve visual state to animation key
          let stateKey = pet.state;
          if (stateKey === 'eat' && pet.targetFood && Math.abs(pet.x - pet.targetFood.x) > 36) {
            stateKey = 'walk';
          }
          const anim = anims[stateKey] || anims.idle || { row: 0, frames: 1, fps: 2 };
          const frameIdx = Math.floor(pet.animTime * (anim.fps || 4)) % (anim.frames || 1);

          const sx = frameIdx * fw;
          const sy = (anim.row || 0) * fh;
          const yOffset = Math.round((charDef.groundOffset || 4) * userScale);

          ctx.drawImage(
            img,
            sx, sy, fw, fh,
            -displaySize / 2, -displaySize + yOffset, displaySize, displaySize
          );

          // Optional focus-mode mini badge on sprite-sheet characters
          if (options.isFocus && pet.state !== 'nap') {
            ctx.fillStyle = '#374c63';
            const gx = -Math.round(displaySize * 0.17);
            const gy = -Math.round(displaySize * 0.56);
            const ps = Math.max(2, Math.round(3 * userScale));
            ctx.fillRect(gx, gy, ps * 4, ps);
            ctx.fillRect(gx, gy + ps * 2, ps * 4, ps);
            ctx.fillRect(gx + ps * 4, gy + ps, ps * 2, ps);
            ctx.fillRect(gx + ps * 6, gy, ps * 4, ps);
            ctx.fillRect(gx + ps * 6, gy + ps * 2, ps * 4, ps);
          }
        }
      } else {
        // Procedural pixel-art grid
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
