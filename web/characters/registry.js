window.PetApp = window.PetApp || {};

// Character registry: exactly two built-in companions (red panda +
// orange cat). Custom/imported characters and self-use IP characters
// were cut with their code (2026-12-28); an old save naming one of
// them simply resolves to null here and the engine falls back to the
// red panda, so legacy saves load without crashing.
(function () {
  const list = [];
  const byId = new Map();

  window.PetApp.characters = {
    register(charDef) {
      if (!charDef || !charDef.id) return false;
      if (byId.has(charDef.id)) {
        console.warn('[Characters] Refused duplicate character id:', charDef.id);
        return false;
      }
      list.push(charDef);
      byId.set(charDef.id, charDef);
      return true;
    },

    get(id) {
      if (typeof id !== 'string' || !id) return null;
      return byId.get(id) || null;
    },

    getDefault() {
      return list[0] || null;
    },

    getAll() {
      return list.slice();
    }
  };
})();
