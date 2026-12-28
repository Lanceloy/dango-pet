'use strict';
/**
 * R21 product care: full-save backup/restore with checksum, settings
 * search, shortcut customization (R44: global in the desktop shell).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const V = require(path.join(ROOT, 'web/engine/save-vault.js'));

function sampleSnapshot() {
  return {
    characterId: 'pixel-cat',
    petDisplayName: '小镇长',
    scale: 1.25,
    quietMode: true,
    'town.wallet': { stars: 432, lifetimeEarned: 900 },
    'town.state': { bond: 55 },
    todos: [{ id: 'a', text: '撕榜' }, { id: 'b', text: '喝水' }],
    customCharacters: [{ id: 'custom-1', name: '我的猫' }],
    'petPacks.v1': { packs: [{ id: 'p1' }] },
    dailyGreetingOpenDays: 21,
    'shortcuts.v1': { quiet: 'Alt+K' },
    license: { token: 'SECRET-TOKEN', deviceId: 'dev-1', isPro: true },
    'future.feature.v9': { hello: 'world' }
  };
}

test('r21 backup: build excludes license, keeps unknown future keys, checksum verifies', () => {
  const backup = V.buildBackup(sampleSnapshot(), { appVersion: '1.2.0', createdAt: '2026-12-27T05:15:00.000Z' });
  assert.equal(backup.format, 'dango-pet-save');
  assert.equal(backup.version, 1);
  assert.ok(!Object.prototype.hasOwnProperty.call(backup.data,'license'), 'credentials never enter the backup file');
  assert.deepEqual(backup.data['future.feature.v9'], { hello: 'world' });
  assert.deepEqual(backup.otherKeys, ['future.feature.v9'], 'R81: legacy dead keys purged, unknown future kept');
  for (const k of ['customCharacters', 'petPacks.v1', 'town.state', 'town.wallet']) {
    assert.ok(!(k in backup.data), k + ' excluded from backup (R81)');
  }
  assert.match(backup.checksum, /^[0-9a-f]{8}$/);
  const text = V.serializeBackup(backup);
  assert.ok(!text.includes('SECRET-TOKEN'));
  const parsed = V.parseBackup(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.backup.data.petDisplayName, '小镇长');
  assert.ok(!('town.wallet' in parsed.backup.data), 'dead keys stay out after round-trip');
});

test('r21 backup: checksum is order-independent and tamper-evident', () => {
  const a = V.crc32(V.canonicalStringify({ b: 1, a: { d: 2, c: 3 } }));
  const b = V.crc32(V.canonicalStringify({ a: { c: 3, d: 2 }, b: 1 }));
  assert.equal(a, b);
  const backup = V.buildBackup(sampleSnapshot(), {});
  const text = V.serializeBackup(backup).replace('"scale": 1.25', '"scale": 9.99');
  assert.deepEqual(V.parseBackup(text), { ok: false, error: 'checksum' });
  // Truncated file and wrong shapes get plain error codes, never a throw.
  assert.equal(V.parseBackup(text.slice(0, 40)).error, 'not-json');
  assert.equal(V.parseBackup('').error, 'empty');
  assert.equal(V.parseBackup('{"format":"other"}').error, 'bad-format');
  const v2 = JSON.parse(V.serializeBackup(backup));
  v2.version = 2;
  assert.equal(V.parseBackup(JSON.stringify(v2)).error, 'bad-version');
  assert.equal(V.parseBackup('x'.repeat(V.MAX_BACKUP_FILE_BYTES + 1)).error, 'too-large'); // R81: file cap 64MB, store cap stays 16MB
});

test('r21 backup: crafted file cannot smuggle license or prototype keys', () => {
  const data = JSON.parse('{"license":{"token":"x"},"__proto__":{"polluted":true},' +
    '"quietMode":true,"town.state":{"__proto__":{"polluted":true},"bond":1}}');
  const crafted = {
    format: 'dango-pet-save', version: 1, appVersion: '9.9.9',
    createdAt: '2026-01-01T00:00:00.000Z', data,
    checksum: V.crc32(V.canonicalStringify(data))
  };
  const parsed = V.parseBackup(JSON.stringify(crafted));
  assert.equal(parsed.ok, true);
  assert.ok(!Object.prototype.hasOwnProperty.call(parsed.backup.data,'license'));
  assert.ok(!Object.prototype.hasOwnProperty.call(parsed.backup.data,'__proto__'));
  assert.deepEqual(parsed.droppedKeys.sort(), ['__proto__', 'license', 'town.state']);
  assert.equal({}.polluted, undefined);
  assert.ok(!('town.state' in parsed.backup.data), 'R81: dead key dropped on import');
});

test('r21 backup: preview counts only, peeks defensively', () => {
  const backup = V.buildBackup(sampleSnapshot(), { createdAt: '2026-12-27T05:15:00.000Z' });
  const preview = V.previewBackup(backup);
  assert.equal(preview.petDisplayName, '小镇长');
  assert.equal(preview.stars, null, 'town wallet is an unknown key after R65');
  assert.equal(preview.openDays, 21);
  assert.equal(preview.customCharacters, undefined, 'import preview counts deleted');
  assert.equal(preview.todos, 2);
  assert.equal(preview.petPacks, undefined, 'pack preview counts deleted');
  assert.deepEqual(preview.otherKeys, ['future.feature.v9'], 'R81: preview other = unknown only');
  assert.ok(!preview.groups.some((g) => g.id === 'town'), 'town group deleted');
  // Hostile shapes do not throw and do not leak raw contents.
  const junk = V.previewBackup({ data: { 'town.wallet': 'nope', todos: 42, petDisplayName: 7 } });
  assert.equal(junk.stars, null);
  assert.equal(junk.todos, 0);
  assert.equal(junk.petDisplayName, '');
});

test('r21 restore plan: catalog exact, unknown current preserved, license untouched', () => {
  const backup = V.buildBackup({ quietMode: true, 'future.x': 1 }, {});
  const current = {
    quietMode: false, scale: 1.5, license: { token: 'keep-me' },
    'newer.feature': { keep: true }
  };
  const plan = V.planRestore(backup, current);
  assert.equal(plan.set.quietMode, true);
  assert.equal(plan.set['future.x'], 1);
  assert.deepEqual(plan.remove, ['scale'], 'catalog key absent from backup is rolled back');
  assert.ok(!('license' in plan.set) && !plan.remove.includes('license'));
  assert.deepEqual(plan.purgeLegacy, ['license'], 'R81: dead current keys purge separately, not counted as removed settings');
  assert.ok(!plan.remove.includes('newer.feature'), 'unknown current keys survive an older backup');
});

test('r21 save catalog covers every storage key literal in the source', () => {
  const known = new Set([...V.SAVE_KEYS, ...V.EXCLUDED_KEYS]);
  const found = new Set();
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        if (name !== 'lilith' && name !== 'reborn') walk(full);
      } else if (name.endsWith('.js')) {
        const src = fs.readFileSync(full, 'utf8');
        for (const m of src.matchAll(/(?:storage|store|storageRef)\.(?:get|set)\('([A-Za-z0-9_.]+)'/g)) {
          found.add(m[1]);
        }
        for (const m of src.matchAll(/(?:PACK_STORE_KEY|STORAGE_KEY) = '([A-Za-z0-9_.]+)'/g)) {
          found.add(m[1]);
        }
      }
    }
  };
  walk(path.join(ROOT, 'web'));
  // Daily key block is an object literal, not get/set literals.
  const pet = read('web/engine/pet-engine.js');
  const dailyBlock = pet.match(/const DAILY_KEYS = \{([\s\S]*?)\};/)[1];
  for (const m of dailyBlock.matchAll(/'([A-Za-z]+)'/g)) found.add(m[1]);
  found.add('sfx.v1'); // audio.js reads through a get() wrapper
  found.add('muted');
  const unlisted = [...found].filter((k) => !known.has(k));
  assert.deepEqual(unlisted, [], 'every persisted key must be in the backup catalog or excluded');
  // No duplicate catalog keys, groups partition the catalog.
  assert.equal(new Set(V.SAVE_KEYS).size, V.SAVE_KEYS.length);
  assert.ok(V.SAVE_KEYS.length >= 35); // 40 before paid/import keys cut
});

test('r21 settings search: ranked, alias-aware, deep-links valid', () => {
  assert.equal(V.searchSettings('安静')[0].id, 'quiet');
  assert.equal(V.searchSettings('备份')[0].id, 'backup');
  assert.equal(V.searchSettings('快捷键')[0].id, 'shortcuts');
  assert.equal(V.searchSettings('backup')[0].id, 'backup');
  assert.equal(V.searchSettings('音量')[0].label.includes('音量'), true);
  assert.equal(V.searchSettings('不存在的设置xyz').length, 0);
  assert.equal(V.searchSettings('').length, V.SETTINGS.length);
  const tabIds = new Set(['pomodoro', 'water', 'todo', 'wardrobe']);
  const wardrobe = read('web/tools/wardrobe.js');
  const care = read('web/tools/settings-care.js');
  for (const s of V.SETTINGS) {
    assert.ok(tabIds.has(s.tabId), s.id + ' tab');
    if (s.focusId) {
      assert.ok(wardrobe.includes('id="' + s.focusId + '"') ||
        care.includes("'" + s.focusId + "'") || care.includes('id = \'' + s.focusId + '\''),
        s.id + ' focus target exists: ' + s.focusId);
    }
  }
});

test('r21 shortcuts: defaults are Alt combos, unique and valid', () => {
  const defaults = V.defaultShortcuts();
  assert.equal(Object.keys(defaults).length, 7);
  assert.equal(defaults['toggle-toolbox'], 'Alt+T');
  const values = Object.values(defaults);
  assert.equal(new Set(values).size, values.length);
  for (const v of values) assert.equal(V.validateBinding(v).ok, true, v);
});

test('r21 shortcuts: validation rejects typing keys, reserved keys and OS combos', () => {
  assert.equal(V.validateBinding('T').reason, 'needs-modifier');
  assert.equal(V.validateBinding('Shift+T').reason, 'needs-modifier');
  assert.equal(V.validateBinding('Alt+Escape').reason, 'reserved');
  assert.equal(V.validateBinding('Alt+ArrowUp').reason, 'reserved');
  assert.equal(V.validateBinding('Ctrl+R').reason, 'reserved');
  assert.equal(V.validateBinding('Alt+F4').reason, 'reserved');
  assert.equal(V.validateBinding('Alt+AudioVolumeUp').reason, 'reserved');
  assert.equal(V.validateBinding('F8').ok, true);
  assert.equal(V.validateBinding('Ctrl+Shift+K').ok, true);
  assert.equal(V.bindingFromEvent({ key: 't', altKey: true }), 'Alt+T');
  assert.equal(V.bindingFromEvent({ key: 'T', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+T');
  assert.equal(V.bindingFromEvent({ key: 't', metaKey: true }), '', 'Win/Cmd combos belong to the OS');
  assert.equal(V.bindingFromEvent({ key: 'Alt', altKey: true }), '');
  assert.equal(V.bindingFromEvent({ key: 'a' }), '');
});

test('r21 shortcuts: assign, conflict, clear, sanitize hostile storage', () => {
  const start = V.defaultShortcuts();
  const moved = V.assignShortcut(start, 'quiet', 'Alt+K');
  assert.equal(moved.ok, true);
  assert.equal(moved.bindings.quiet, 'Alt+K');
  assert.equal(start.quiet, 'Alt+Q', 'assign does not mutate the input');
  const clash = V.assignShortcut(moved.bindings, 'mute', 'Alt+K');
  assert.equal(clash.ok, false);
  assert.equal(clash.reason, 'conflict');
  assert.equal(clash.conflictWith, 'quiet');
  const cleared = V.assignShortcut(moved.bindings, 'quiet', null);
  assert.equal(cleared.bindings.quiet, null);
  // Stored null stays unbound; garbage falls back to defaults; a stored
  // duplicate loses to the earlier catalog action.
  const healed = V.sanitizeShortcuts({ quiet: null, mute: 'garbage', duo: 'Alt+T', bogus: 'Alt+Z' });
  assert.equal(healed.quiet, null);
  assert.equal(healed.mute, 'Alt+M');
  assert.ok(!('duo' in healed), 'duo shortcut deleted');
  assert.ok(!('bogus' in healed));
  assert.deepEqual(V.sanitizeShortcuts('nope'), V.defaultShortcuts());
  assert.deepEqual(V.sanitizeShortcuts(null), V.defaultShortcuts());
});

test('r21 shortcuts: matcher guards typing, IME, repeat and editable targets', () => {
  const bindings = V.defaultShortcuts();
  assert.equal(V.matchShortcut(bindings, { key: 't', altKey: true }), 'toggle-toolbox');
  assert.equal(V.matchShortcut(bindings, { key: 't', altKey: true, repeat: true }), null);
  assert.equal(V.matchShortcut(bindings, { key: 't', altKey: true, isComposing: true }), null);
  assert.equal(V.matchShortcut(bindings, {
    key: 't', altKey: true, target: { tagName: 'INPUT' }
  }), null);
  assert.equal(V.matchShortcut(bindings, {
    key: 't', altKey: true, target: { tagName: 'DIV', isContentEditable: true }
  }), null);
  assert.equal(V.matchShortcut(bindings, { key: 'x', altKey: true }), null);
  assert.equal(V.matchShortcut({ quiet: null }, { key: 'q', altKey: true }), null);
});

test('r21 wiring: modules registered, loaded in order, wardrobe mounts both spots', () => {
  const index = read('web/index.html');
  const app = read('web/app.js');
  const wardrobe = read('web/tools/wardrobe.js');
  assert.ok(index.indexOf('engine/save-vault.js') > index.indexOf('engine/first-run.js'));
  assert.ok(!index.includes('guide-ui.js'), 'help center deleted');
  assert.ok(index.indexOf('tools/settings-care.js') < index.indexOf('engine/pet-engine.js'));
  assert.match(app, /saveVault: 'engine\/save-vault\.js'/);
  assert.match(app, /settingsCare: 'tools\/settings-care\.js'/);
  assert.match(wardrobe, /settings-search-mount/);
  assert.match(wardrobe, /settings-care-mount/);
  assert.match(wardrobe, /settingsCare\.mountSearch/);
  assert.match(wardrobe, /settingsCare\.mountCare/);
});

test('r21 wiring: global sync via shell bridge, restore is two-step with safety export', () => {
  const care = read('web/tools/settings-care.js');
  // R44: registration itself lives in the shell (shortcut-registry.js);
  // the web layer only syncs desired state and keeps a keydown fallback.
  assert.ok(!care.includes('globalShortcut'), 'renderer never registers directly');
  assert.match(care, /syncShortcuts/);
  assert.match(care, /matchShortcut\(state\.bindings, e, state\.enabled\)/);
  assert.match(care, /先导出当前存档留底/);
  assert.match(care, /再点一次，真的恢复/);
  assert.match(care, /applyRestore\(freshPlan\)/);
  assert.match(care, /reloadApp/);
  // Backup copy states the credential exclusion plainly.
  assert.match(care, /备份文件里不放任何凭证/);
  assert.match(care, /默认只开「工具箱 \/ 安静 \/ 音效」/);
});

test('r21 storage: snapshot is a clone, applyRestore refuses forbidden keys', () => {
  const storage = read('web/engine/storage.js');
  assert.match(storage, /snapshot\(\)/);
  assert.match(storage, /applyRestore\(plan\)/);
  assert.match(storage, /JSON\.parse\(JSON\.stringify\(cache\)\)/);
  assert.match(storage, /k === '__proto__'/);
});

test('r21 changelog and settings search surface the new features', () => {
  assert.equal(V.searchSettings('备份')[0].tabId, 'wardrobe');
  assert.equal(V.searchSettings('快捷键')[0].tabId, 'wardrobe');
  const C = require(path.join(ROOT, 'web/engine/release-info.js'));
  const item = C.CHANGELOG[0].items.find((i) => i.zh.includes('全存档备份'));
  assert.ok(item, 'in-app changelog entry');
  assert.ok(read('docs/changelog.html').includes(item.zh), 'docs changelog agrees');
  assert.match(read('web/index.html'), /存档与快捷键/);
});

test('r21 css: care surfaces use theme tokens and the 11px floor', () => {
  const css = read('web/css/style.css');
  const block = css.slice(css.indexOf('R21 settings search'));
  assert.ok(block.length > 500);
  assert.match(block, /var\(--surface-recessed\)/);
  assert.match(block, /var\(--ink-primary\)/);
  assert.match(block, /prefers-reduced-motion/);
  for (const m of block.matchAll(/font-size:\s*([0-9.]+)px/g)) {
    assert.ok(Number(m[1]) >= 11, 'font-size floor: ' + m[0]);
  }
  // God-file ceilings held: pet-engine untouched by this round.
  const pet = read('web/engine/pet-engine.js');
  assert.ok(pet.split('\n').length - 1 <= 7100, 'pet-engine ceiling held');
});
