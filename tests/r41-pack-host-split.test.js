'use strict';
// R41: god-file fourth cut — R8 pet-pack host wiring (177 lines) verbatim
// into web/engine/pack-host.js. Node drives the factory with fakes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const { createPackHost } = require('../web/engine/pack-host.js');

function makeHost(overrides) {
  const store = new Map();
  const registered = [];
  const host = {
    storage: {
      get: (k, d) => (store.has(k) ? store.get(k) : d),
      set: (k, v) => store.set(k, v),
      flush() {},
    },
    behaviorEngine: {
      registerPack: (p) => registered.push(p.packId),
      unregisterPack: (id) => registered.splice(registered.indexOf(id), 1),
    },
    emitListeners: (list, snap) => list.forEach((fn) => fn(snap)),
    activeChar: { id: 'cowboy-panda' },
    ...(overrides || {}),
  };
  return { host, store, registered };
}
const pack = (id) => ({
  manifest: { packId: id, name: id },
  dialogues: { scenes: { greet: ['hi', 'yo'] } },
  behaviors: [{ id: 'b1' }],
});

test('R41 pack host: install/enable/uninstall/snapshot with sibling rule', () => {
  const { host, registered } = makeHost();
  const api = createPackHost(host);
  assert.deepEqual(api.installPack(pack('p1'), 'cowboy-panda'), { ok: true, packId: 'p1' });
  assert.equal(api.packVoiceByCharId['cowboy-panda'], 'p1');
  assert.deepEqual(registered, ['p1']);
  // One enabled pack per character: installing p2 disables p1.
  assert.equal(api.installPack(pack('p2'), 'cowboy-panda').ok, true);
  const snap = api.getPackSnapshot();
  assert.equal(snap.activePackId, 'p2');
  assert.equal(snap.packs.find((p) => p.packId === 'p1').enabled, false);
  assert.equal(snap.packs.find((p) => p.packId === 'p2').lineCount, 2);
  assert.equal(api.setPackEnabled('p1', true).ok, true);
  assert.equal(api.getPackSnapshot().activePackId, 'p1');
  assert.equal(api.uninstallPack('p1').ok, true);
  assert.equal(api.getPackRecord('p1'), null);
  assert.equal(api.uninstallPack('p1').reason, 'not_found');
  assert.equal(api.installPack(null).reason, 'invalid');
});

test('R41 pack host: boot registration, corrupt record, unavailable engine', () => {
  const { host, store, registered } = makeHost();
  store.set('petPacks.v1', {
    good: { manifest: { packId: 'good' }, characterId: 'pixel-cat', enabled: true, installedAt: 1 },
    bad: { characterId: 'x', enabled: true, installedAt: 2 },
  });
  const api = createPackHost(host);
  assert.deepEqual(registered, ['good'], 'enabled packs register at boot');
  assert.equal(api.getPackSnapshot().packs.find((p) => p.packId === 'bad').enabled, false,
    'corrupt record disabled, startup unblocked');
  const noEngine = createPackHost({ ...host, behaviorEngine: null });
  assert.equal(noEngine.installPack(pack('p9')).reason, 'unavailable');
  assert.equal(noEngine.getPackSnapshot().available, false);
});

test('R41 pack host: packVoiceByCharId getter stays live across rebuilds', () => {
  const { host } = makeHost();
  const api = createPackHost(host);
  const before = api.packVoiceByCharId;
  api.installPack(pack('p1'), 'cowboy-panda');
  assert.notEqual(api.packVoiceByCharId, before, 'rebuild reassigns; getter must not cache');
  assert.equal(api.packVoiceByCharId['cowboy-panda'], 'p1');
  const listeners = api.packListeners;
  let seen = null;
  listeners.push((snap) => { seen = snap; });
  api.setPackEnabled('p1', false);
  assert.ok(seen && seen.packs.length === 1, 'stable listener array receives snapshots');
});

test('R41 wiring: load order, retry registry, aliases, new ceiling', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/pack-host.js') < index.indexOf('engine/pet-engine.js'),
    'pack-host loads before pet-engine');
  assert.match(read('web/app.js'), /packHost: 'engine\/pack-host\.js'/, 'retry registry covers pack-host');
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /createPackHost\(\{/, 'host factory wired');
  assert.match(engine, /get activeChar\(\) \{ return activeChar; \}/, 'activeChar live getter');
  assert.match(engine, /packHost\.packVoiceByCharId\[activeChar\.id\]/, 'voice reads via getter');
  assert.ok(!/function installPack\(/.test(engine), 'segment moved out');
  const lines = engine.split('\n').length - 1;
  assert.ok(lines <= 7120, `pet-engine ceiling 7120 after R60/R61 (now ${lines})`);
  assert.match(read('MODULES.md'), /pack-host\.js/, 'MODULES registers pack-host');
});
