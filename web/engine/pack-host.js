/**
 * pack-host.js — R41 split from pet-engine.js: R8 pet-pack host wiring
 * (install/enable/uninstall/snapshot/boot registration) as a UMD factory.
 *
 * Verbatim move of the pet-engine segment; the only textual change is
 * free variables becoming host.<name> (storage/behaviorEngine/
 * emitListeners are stable consts declared before the segment;
 * activeChar is a live getter because the host reassigns it on character
 * switch). Boot registration runs synchronously inside the factory,
 * exactly where the segment sat, so startup timing is unchanged.
 * packVoiceByCharId is reassigned on rebuild, so it is exposed through a
 * getter; packListeners is a stable array identity. Node tests drive the
 * factory with fake storage/behaviorEngine.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.packHost = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function createPackHost(host) {
    // === R8 pet packs (dialogue/behavior packs, post-office tab) ===
    // Installed packs persist under petPacks.v1 as
    // { packId: { manifest, characterId, dialogues, behaviors, enabled,
    // installedAt } }; the character itself lives in customCharacters.
    // Enabled packs register into the R3 behavior engine via its
    // registerPack seam; the active character's voice becomes
    // "pack:<packId>" so pack behaviors/dialogues gate to that pet only.
    // One enabled pack per character (enabling one disables siblings).
    const PACK_STORE_KEY = 'petPacks.v1';
    const PACK_MAX_COUNT = 12;
    const PACK_MAX_TOTAL_BYTES = 2 * 1024 * 1024;
    const packListeners = [];
    let packStore = (() => {
      const raw = host.storage.get(PACK_STORE_KEY, null);
      return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    })();
    let packVoiceByCharId = Object.create(null);

    function packStoreBytes(store) {
      try { return JSON.stringify(store).length; } catch (_) { return Infinity; }
    }
    function rebuildPackVoices() {
      packVoiceByCharId = Object.create(null);
      Object.keys(packStore).forEach((packId) => {
        const rec = packStore[packId];
        if (rec && rec.enabled && typeof rec.characterId === 'string' && rec.characterId) {
          packVoiceByCharId[rec.characterId] = packId;
        }
      });
    }
    function registerPackRecord(rec) {
      if (!host.behaviorEngine || !rec || !rec.manifest) return false;
      try {
        host.behaviorEngine.registerPack({
          packId: rec.manifest.packId,
          behaviors: Array.isArray(rec.behaviors) ? rec.behaviors : [],
          dialogues: rec.dialogues || null
        });
        return true;
      } catch (err) {
        console.warn('[PetPack] registerPack failed:', err);
        return false;
      }
    }
    function unregisterPackRecord(packId) {
      if (!host.behaviorEngine) return;
      try { host.behaviorEngine.unregisterPack(packId); } catch (_) {}
    }
    function persistPackStore() {
      host.storage.set(PACK_STORE_KEY, packStore);
      if (typeof host.storage.flush === 'function') host.storage.flush();
    }
    function emitPackChanged() {
      rebuildPackVoices();
      host.emitListeners(packListeners, getPackSnapshot());
    }
    function getPackSnapshot() {
      const packs = Object.keys(packStore).map((packId) => {
        const rec = packStore[packId] || {};
        let lineCount = 0;
        let sceneCount = 0;
        if (rec.dialogues && rec.dialogues.scenes && typeof rec.dialogues.scenes === 'object') {
          Object.keys(rec.dialogues.scenes).forEach((k) => {
            sceneCount += 1;
            if (Array.isArray(rec.dialogues.scenes[k])) lineCount += rec.dialogues.scenes[k].length;
          });
        }
        return {
          packId,
          manifest: rec.manifest || { packId, name: packId },
          characterId: rec.characterId || null,
          enabled: Boolean(rec.enabled),
          installedAt: rec.installedAt || 0,
          sceneCount,
          lineCount,
          behaviorCount: Array.isArray(rec.behaviors) ? rec.behaviors.length : 0,
          hasDialogues: Boolean(rec.dialogues),
          hasBehaviors: Array.isArray(rec.behaviors) && rec.behaviors.length > 0
        };
      });
      packs.sort((a, b) => (b.installedAt || 0) - (a.installedAt || 0));
      return {
        available: Boolean(host.behaviorEngine),
        packs,
        activePackId: (host.activeChar && packVoiceByCharId[host.activeChar.id]) || null
      };
    }
    // Install a validated pack (pet-pack.js validatePackData output).
    // characterId may be null for a dialogue/behavior-only pack that the
    // user attaches later; install enables it for that character.
    function installPack(pack, characterId) {
      if (!host.behaviorEngine) return { ok: false, reason: 'unavailable' };
      if (!pack || !pack.manifest || typeof pack.manifest.packId !== 'string') {
        return { ok: false, reason: 'invalid' };
      }
      const packId = pack.manifest.packId;
      const isNew = !packStore[packId];
      if (isNew && Object.keys(packStore).length >= PACK_MAX_COUNT) {
        return { ok: false, reason: 'pack_limit' };
      }
      const rec = {
        manifest: pack.manifest,
        characterId: typeof characterId === 'string' && characterId ? characterId : null,
        dialogues: pack.dialogues || null,
        behaviors: Array.isArray(pack.behaviors) ? pack.behaviors : null,
        enabled: true,
        installedAt: Date.now()
      };
      const nextStore = Object.assign({}, packStore);
      // One enabled pack per character: disable siblings for this char.
      if (rec.characterId) {
        Object.keys(nextStore).forEach((id) => {
          if (id !== packId && nextStore[id] && nextStore[id].characterId === rec.characterId) {
            nextStore[id] = Object.assign({}, nextStore[id], { enabled: false });
            unregisterPackRecord(id);
          }
        });
      }
      nextStore[packId] = rec;
      if (packStoreBytes(nextStore) > PACK_MAX_TOTAL_BYTES) {
        return { ok: false, reason: 'storage_limit' };
      }
      packStore = nextStore;
      persistPackStore();
      if (!registerPackRecord(rec)) {
        packStore[packId] = Object.assign({}, rec, { enabled: false });
        persistPackStore();
        emitPackChanged();
        return { ok: false, reason: 'register_failed' };
      }
      emitPackChanged();
      return { ok: true, packId };
    }
    function setPackEnabled(packId, enabled) {
      const rec = packStore[packId];
      if (!rec) return { ok: false, reason: 'not_found' };
      const want = Boolean(enabled);
      if (want && rec.characterId) {
        Object.keys(packStore).forEach((id) => {
          if (id !== packId && packStore[id] &&
              packStore[id].characterId === rec.characterId && packStore[id].enabled) {
            packStore[id] = Object.assign({}, packStore[id], { enabled: false });
            unregisterPackRecord(id);
          }
        });
      }
      packStore[packId] = Object.assign({}, rec, { enabled: want });
      persistPackStore();
      if (want) registerPackRecord(packStore[packId]);
      else unregisterPackRecord(packId);
      emitPackChanged();
      return { ok: true, packId, enabled: want };
    }
    function uninstallPack(packId) {
      if (!packStore[packId]) return { ok: false, reason: 'not_found' };
      unregisterPackRecord(packId);
      const nextStore = Object.assign({}, packStore);
      delete nextStore[packId];
      packStore = nextStore;
      persistPackStore();
      emitPackChanged();
      return { ok: true, packId };
    }
    function getPackRecord(packId) {
      const rec = packStore[packId];
      return rec ? JSON.parse(JSON.stringify(rec)) : null;
    }
    // Boot: register enabled packs. A corrupt record must never block
    // startup — it stays listed (disabled view) but unregistered.
    Object.keys(packStore).forEach((packId) => {
      const rec = packStore[packId];
      if (rec && rec.enabled && !registerPackRecord(rec)) {
        packStore[packId] = Object.assign({}, rec, { enabled: false });
      }
    });
    rebuildPackVoices();


    return {
      packListeners,
      get packVoiceByCharId() { return packVoiceByCharId; },
      getPackSnapshot,
      installPack,
      setPackEnabled,
      uninstallPack,
      getPackRecord
    };
  }

  return { createPackHost };
});
