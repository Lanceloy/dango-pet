window.PetApp = window.PetApp || {};

(function () {
  const list = [];
  const byId = new Map();

  window.PetApp.characters = {
    register(charDef) {
      if (!charDef || !charDef.id) return;
      if (!byId.has(charDef.id)) list.push(charDef);
      byId.set(charDef.id, charDef);
      if (window.PetApp.spriteRenderer) {
        window.PetApp.spriteRenderer.preloadCharacter(charDef);
      }
    },
    get(id) {
      return byId.get(id) || list[0] || null;
    },
    getAll() {
      return list.slice();
    }
  };
})();
