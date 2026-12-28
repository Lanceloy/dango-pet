// Swarm B cut (2026-12-28): paid features, self-use characters and
// the custom-import pipeline deleted with their code. These tests lock
// the post-cut facts: only the red panda + orange cat remain, the paid/
// import modules are gone, and legacy saves carrying pro/license/
// custom/import records still load without crashing or leaking tokens.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

function loadRegistryWithBuiltins() {
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  for (const f of ['web/characters/registry.js',
    'web/characters/cowboy-panda.js', 'web/characters/orange-cat.js']) {
    vm.runInContext(read(f), sandbox, { filename: f });
  }
  return sandbox.window.PetApp.characters;
}

test('cut: exactly two companions, switching only between them', () => {
  const reg = loadRegistryWithBuiltins();
  assert.equal(reg.getAll().map((c) => c.id).sort().join(','),
    'cowboy-panda,pixel-cat');
  assert.equal(reg.getDefault().id, 'cowboy-panda');
  assert.equal(reg.get('pixel-cat').type, 'bone');
});

test('cut: legacy character ids resolve to null (engine falls back, no crash)', () => {
  const reg = loadRegistryWithBuiltins();
  for (const id of ['lilith-succubus', 'reborn', 'custom-1', 'my-oc', '', null, 42]) {
    assert.equal(reg.get(id), null, String(id));
  }
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /cowboy-panda/, 'fallback target present');
});

test('cut: paid / self-use / import modules and assets are deleted', () => {
  for (const rel of [
    'web/engine/license.js', 'web/engine/commerce.js',
    'web/tools/importer.js', 'web/engine/pet-pack.js',
    'web/engine/pack-host.js', 'web/engine/sprite-anchors.js',
    'web/engine/pseudo-rig.js',
    'web/characters/lilith', 'web/characters/reborn'
  ]) {
    assert.ok(!exists(rel), rel + ' deleted');
  }
  const index = read('web/index.html');
  const app = read('web/app.js');
  for (const gone of ['license.js', 'commerce.js', 'importer.js',
    'pet-pack.js', 'pack-host.js', 'sprite-anchors.js', 'pseudo-rig.js',
    'dango-pet-license']) {
    assert.ok(!index.includes(gone), 'index.html free of ' + gone);
    assert.ok(!app.includes(gone), 'app.js free of ' + gone);
  }
});

test('cut: legacy save with pro/license/custom/pack keys backs up safely (R81 purge)', () => {
  const V = require('../web/engine/save-vault.js');
  const legacy = {
    characterId: 'lilith-succubus',
    pro: true,
    license: { token: 'LEGACY-SECRET', deviceId: 'dev-9', isPro: true },
    customCharacters: [{ id: 'custom-1', name: '我的猫' }],
    'petPacks.v1': { packs: [{ id: 'p1' }] },
    showHiddenChars: true,
    quietMode: true
  };
  const backup = V.buildBackup(legacy, { appVersion: '1.2.0' });
  const text = V.serializeBackup(backup);
  assert.ok(!text.includes('LEGACY-SECRET'), 'legacy token never exported');
  assert.ok(!Object.prototype.hasOwnProperty.call(backup.data, 'license'));
  const parsed = V.parseBackup(text);
  assert.equal(parsed.ok, true, 'legacy backup parses');
  const preview = V.previewBackup(parsed.backup);
  assert.equal(preview.characterId, 'lilith-succubus', 'preview keeps legacy id for display');
  for (const k of ['pro', 'customCharacters', 'petPacks.v1', 'showHiddenChars']) {
    assert.ok(!backup.otherKeys.includes(k) && !(k in backup.data),
      k + ' purged as legacy dead key (R81)');
  }
  // Restore planning must not throw and must never touch license.
  const plan = V.planRestore(parsed.backup, { characterId: 'cowboy-panda', license: { token: 'keep' } });
  assert.ok(plan && typeof plan === 'object');
  assert.ok(!('license' in (plan.set || {})));
});

test('cut: no paid copy or fake price in user-facing docs', () => {
  for (const rel of ['README.md', 'docs/index.html', 'docs/privacy.html']) {
    const text = read(rel);
    for (const banned of ['¥18', 'afdian', '爱发电', '试用 Pro']) {
      assert.ok(!text.includes(banned), rel + ' free of ' + banned);
    }
    assert.ok(text.includes('全部免费') || text.includes('无需注册'), rel + ' states free/no-account');
  }
});
