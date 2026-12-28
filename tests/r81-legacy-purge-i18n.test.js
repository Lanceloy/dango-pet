'use strict';
// R81 (3h iteration round 10): legacy dead-key purge + i18n dead
// entries. Deleted-feature save keys (town/duo/mischief/season/
// status-hook/paid/import/packs/accessories/tab-pins) used to sit in
// the unified store forever, bloating every flush and looping through
// backup/restore; en/de dictionaries carried 769 keys of which only
// ~330 were reachable from shipped chrome. This suite locks the new
// policy: exact dead list purged at init/export/import/restore,
// unknown keys kept (import bulk capped), migration-reader key
// exempt, and every dictionary key provably reachable.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const V = require(path.join(ROOT, 'web/engine/save-vault.js'));
const i18n = require(path.join(ROOT, 'web/engine/i18n.js'));
const en = require(path.join(ROOT, 'web/data/i18n-en.js'));
const de = require(path.join(ROOT, 'web/data/i18n-de.js'));

const LEGACY = {
  characterId: 'lilith-succubus', quietMode: true, scale: 1.25,
  accessories: { crown: true }, accessoryAdjust: {},
  'town.state': { bond: 55 }, 'town.wallet': { stars: 432 },
  'town.inventory': {}, 'town.mail': [], 'town.archive': [],
  'town.journal': [], 'duo.state.v1': {}, 'mischief.state': {},
  'mischief.state.v1': {}, 'seasonEnv.v1': {}, 'statusHook.config': {},
  customCharacters: [{ id: 'custom-1', image: 'data:image/png;base64,AAAA' }],
  'petPacks.v1': { packs: [] }, showHiddenChars: true, pro: true,
  license: { token: 'LEGACY-SECRET', deviceId: 'dev-9' },
  'toolbox.pins.v1': [], 'toolbox.moreOpen.v1': true,
  'future.feature.v9': { hello: 'world' }
};

test('r81 dead list: exact, disjoint from catalog, migration key exempt', () => {
  assert.equal(V.LEGACY_DEAD_KEYS.length, 20);
  for (const k of V.LEGACY_DEAD_KEYS) {
    assert.ok(!V.SAVE_KEYS.includes(k), k + ' must not be a live catalog key');
    assert.ok(V.isLegacyDeadKey(k));
    assert.ok(!V.isBackupKey(k), k + ' never a backup key');
  }
  // boneStickerEnabled still has a boot migration reader (pet-engine);
  // purging it at storage init would break that migration.
  assert.ok(!V.isLegacyDeadKey('boneStickerEnabled'));
  assert.ok(V.SAVE_KEYS.includes('boneStickerEnabled'));
  // Unknown keys are not dead: downgrade safety.
  assert.ok(!V.isLegacyDeadKey('future.feature.v9'));
  assert.ok(!V.isLegacyDeadKey('town.future.v2'), 'no prefix matching');
});

test('r81 backup: export excludes dead, import drops+reports, unknown kept', () => {
  const backup = V.buildBackup(LEGACY, { appVersion: '1.2.0' });
  for (const k of V.LEGACY_DEAD_KEYS) assert.ok(!(k in backup.data), k);
  assert.deepEqual(backup.otherKeys, ['future.feature.v9']);
  assert.ok(!V.serializeBackup(backup).includes('LEGACY-SECRET'));
  // A pre-R81 backup file (dead keys inside, checksum over them)
  // still verifies, then dead keys drop with a report.
  const oldData = { quietMode: true, 'town.wallet': { stars: 9 },
    customCharacters: [{ id: 'c' }], license: { token: 'x' },
    'future.feature.v9': { hello: 'world' } };
  const oldFile = JSON.stringify({
    format: 'dango-pet-save', version: 1, appVersion: '1.1.0',
    createdAt: '2026-12-01T00:00:00.000Z', data: oldData,
    checksum: V.crc32(V.canonicalStringify(oldData))
  });
  const parsed = V.parseBackup(oldFile);
  assert.equal(parsed.ok, true, 'legacy backup still verifies');
  assert.deepEqual(parsed.droppedKeys,
    ['customCharacters', 'license', 'town.wallet']);
  assert.deepEqual(parsed.backup.data['future.feature.v9'], { hello: 'world' });
  const preview = V.previewBackup(parsed.backup);
  assert.deepEqual(preview.otherKeys, ['future.feature.v9']);
  // Restore never resurrects dead keys; current dead keys purge
  // separately from the settings rollback count.
  const plan = V.planRestore(parsed.backup,
    { quietMode: false, scale: 1.5, 'town.wallet': { stars: 1 },
      license: { token: 'keep' }, 'newer.feature': 1 });
  assert.ok(!('town.wallet' in plan.set) && !('license' in plan.set));
  assert.deepEqual(plan.purgeLegacy, ['town.wallet', 'license']);
  assert.deepEqual(plan.remove, ['scale']);
  assert.equal(plan.removeCount, 1, 'purge not counted as removed settings');
});

test('r81 import caps unknown bulk, largest first, reported', () => {
  const data = { quietMode: true,
    'future.small': { a: 1 },
    'future.blob': 'x'.repeat(600 * 1024),
    'future.medium': 'y'.repeat(100 * 1024) };
  const file = JSON.stringify({
    format: 'dango-pet-save', version: 1, appVersion: '9.9.9',
    createdAt: '2027-01-01T00:00:00.000Z', data,
    checksum: V.crc32(V.canonicalStringify(data))
  });
  const parsed = V.parseBackup(file);
  assert.equal(parsed.ok, true);
  assert.ok(!('future.blob' in parsed.backup.data), 'largest unknown dropped');
  assert.ok(parsed.droppedKeys.includes('future.blob'));
  assert.deepEqual(parsed.backup.data['future.small'], { a: 1 });
  assert.equal(parsed.backup.data['future.medium'].length, 100 * 1024);
});

test('r81 legacy backup over store cap parses after dead strip', () => {
  const data = { quietMode: true,
    customCharacters: [{ image: 'A'.repeat(17 * 1024 * 1024) }] };
  const file = JSON.stringify({
    format: 'dango-pet-save', version: 1, appVersion: '1.1.0',
    createdAt: '2026-12-01T00:00:00.000Z', data,
    checksum: V.crc32(V.canonicalStringify(data))
  });
  assert.ok(file.length > V.MAX_BACKUP_BYTES, 'over the 16MB store cap');
  const parsed = V.parseBackup(file);
  assert.equal(parsed.ok, true, 'dead bulk stripped, live prefs recoverable');
  assert.equal(parsed.backup.data.quietMode, true);
  assert.deepEqual(parsed.droppedKeys, ['customCharacters']);
});

function loadStorage(seed, opts) {
  const store = new Map();
  if (seed !== undefined) {
    store.set('dango_pet_unified_store_v1',
      typeof seed === 'string' ? seed : JSON.stringify(seed));
  }
  const quotaCap = opts && opts.quotaCap;
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      // Engine quirk: quota checked against used+new before freeing old.
      if (quotaCap && (store.get(k) || '').length + v.length > quotaCap) {
        const err = new Error('quota'); err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(k, v);
    },
    removeItem: (k) => store.delete(k)
  };
  const sandbox = {
    window: { addEventListener() {} },
    localStorage, console, setTimeout, clearTimeout
  };
  sandbox.window.PetApp = {};
  vm.createContext(sandbox);
  vm.runInContext(read('web/engine/storage.js'), sandbox,
    { filename: 'storage.js' });
  return { storage: sandbox.window.PetApp.storage, store };
}

test('r81 storage: init purge, set refusal, remove, restore guard', async () => {
  const { storage, store } = loadStorage(LEGACY);
  assert.deepEqual([...storage.LEGACY_DEAD_KEYS], [...V.LEGACY_DEAD_KEYS],
    'storage/vault dead lists locked equal');
  storage.set('town.wallet', { stars: 1 }); // pre-init dead write
  await storage.init();
  const snap = storage.snapshot();
  for (const k of V.LEGACY_DEAD_KEYS) assert.ok(!(k in snap), k + ' purged');
  assert.equal(snap.quietMode, true, 'live keys untouched');
  assert.equal(JSON.stringify(snap['future.feature.v9']),
    '{"hello":"world"}', 'unknown keys untouched');
  await storage.flush();
  const onDisk = JSON.parse(store.get('dango_pet_unified_store_v1'));
  assert.ok(!('customCharacters' in onDisk), 'purge persisted');
  storage.set('customCharacters', [{ id: 'x' }]);
  assert.equal(storage.get('customCharacters', null), null,
    'dead keys never re-enter');
  storage.set('boneStickerEnabled', false);
  assert.equal(storage.get('boneStickerEnabled'), false,
    'migration key still writable');
  storage.remove('boneStickerEnabled');
  assert.equal(storage.get('boneStickerEnabled', null), null);
  const ok = await storage.applyRestore({
    set: { quietMode: false, 'town.wallet': { stars: 5 } },
    remove: [], purgeLegacy: ['pro']
  });
  assert.equal(ok, true);
  assert.equal(storage.get('quietMode'), false);
  assert.equal(storage.get('town.wallet', null), null,
    'crafted plan cannot resurrect dead keys');
});

test('r81 storage: shrinking purge survives quota-check quirk', async () => {
  const big = { quietMode: true,
    customCharacters: [{ image: 'A'.repeat(200 * 1024) }] };
  const seed = JSON.stringify(big);
  // Cap fits old alone and new alone, but not old+new together.
  const { storage, store } = loadStorage(seed,
    { quotaCap: seed.length + 1024 });
  await storage.init();
  const ok = await storage.flush();
  assert.equal(ok, true, 'remove+rewrite fallback lands the purge');
  const onDisk = JSON.parse(store.get('dango_pet_unified_store_v1'));
  assert.deepEqual(Object.keys(onDisk), ['quietMode']);
});

test('r81 dead-end copy gone, migration wiring present', () => {
  for (const f of ['web/engine/storage.js', 'web/tools/settings-care.js']) {
    assert.ok(!read(f).includes('自定义角色'),
      f + ' no longer points at deleted import UI');
  }
  const engine = read('web/engine/pet-engine.js');
  const mig = engine.slice(engine.indexOf('boneStickerAbsent'),
    engine.indexOf('boneStickerAbsent') + 700);
  assert.ok(mig.includes("setMode('off')"), 'migration still runs');
  assert.ok(mig.indexOf("setMode('off')") <
    mig.indexOf("storage.remove('boneStickerEnabled')"),
    'legacy toggle deleted only after migration persists');
  assert.ok(engine.includes("storage.set('characterId', activeChar.id)"),
    'legacy character id normalized to fallback');
});

// Composed at runtime, never verbatim in source. Each entry names its
// generator; the corpus test below fails if a new dead key creeps in
// or a composed key loses its generator comment here.
const COMPOSED = [
  '点击拍爪: 关', '滚轮歪头: 关', '拖拽演出: 关', '闲置动作: 关',
  // wardrobe.js partner channels: labels[ch] + ': ' + (on ? '开' : '关')
  '绘本描边: 绘本描边', '绘本描边: 贴纸白边', '绘本描边: 原像素',
  // wardrobe.js: '绘本描边: ' + storybookFinish.MODE_LABELS[mode]
  '语言: English', '语言: Deutsch',
  // wardrobe.js: '语言: ' + localeName
  '点击改绑：像素音效开 / 关', '点击改绑：原地安静陪伴与恢复活泼之间切换',
  '点击改绑：打开 / 收起工具箱面板', '点击改绑：找不到它时一键召回',
  '点击改绑：玩法指南与设置入口', '点击改绑：让它敬个礼打招呼',
  '点击改绑：跳到高级里的设置搜索框'
  // settings-care.js: '点击改绑：' + action.blurb (save-vault catalog)
];

function chromeCorpus() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(path.join(ROOT, 'web'));
  return out
    .filter((f) => /\.(js|html|css)$/.test(f)
      && !f.includes('data/i18n-') && !f.includes('data/dialogue-')
      && !f.includes('data/behaviors-')
      && !f.endsWith('engine/release-info.js')
      && !/demo-.*\.html$/.test(f))
    .map((f) => fs.readFileSync(f, 'utf8')).join('\n');
}

test('r81 i18n: every key reachable, en/de identical, counts locked', () => {
  assert.equal(Object.keys(en.DICT).length, 346);
  assert.equal(Object.keys(de.DICT).length, 346);
  assert.equal(en.PATTERNS.length, 26);
  assert.equal(de.PATTERNS.length, 26);
  assert.deepEqual(Object.keys(en.DICT).sort(), Object.keys(de.DICT).sort());
  assert.deepEqual(en.PATTERNS.map((p) => String(p.re)).sort(),
    de.PATTERNS.map((p) => String(p.re)).sort());
  const corpus = chromeCorpus();
  for (const k of Object.keys(en.DICT)) {
    assert.ok(corpus.includes(k) || COMPOSED.includes(k),
      'dead dictionary key crept back: ' + k);
  }
  for (const k of COMPOSED) {
    assert.ok(k in en.DICT && k in de.DICT, 'composed key kept: ' + k);
    for (const pack of [en, de]) {
      const out = i18n.translateText(k, pack.DICT, pack.PATTERNS);
      assert.ok(!/[\u3400-\u9fff]/.test(out), k + ' -> ' + out);
    }
  }
  // Shortcut-label DICT lookups inside pattern rules still resolve.
  for (const label of ['开关工具箱', '安静勿扰开关', '音效开关',
    '宠物回桌面中央', '打开帮助', '搜索设置', '敬礼互动']) {
    assert.ok(label in en.DICT && label in de.DICT, 'shortcut label: ' + label);
  }
});

test('r81 i18n: every kept pattern has a live fixture in en+de', () => {
  const fixtures = [
    '外壳 v1.2.0 · 云端热更', '安静勿扰：开', '安静勿扰：关',
    '2 位伙伴', '3 / 8 杯', '音效音量: 70%', '语言: English',
    '屏幕阅读器播报: 开', '屏幕阅读器播报: 关',
    '脚底阴影: 开', '脚底阴影: 关', // generic :开/:关 safety nets
    '开关工具箱，当前 Alt+T，点击改绑',
    '「开关工具箱」全局快捷键已开启。', '「开关工具箱」全局快捷键已关闭。',
    '已清除「开关工具箱」的快捷键。', '「开关工具箱」已改绑为 Alt+K。',
    '「开关工具箱」的组合被其他软件占用，全局注册失败；换个组合试试，聚焦桌宠时仍可用。',
    '「开关工具箱」全局注册失败，换个组合试试；聚焦桌宠时仍可用。',
    '先给「开关工具箱」绑一个组合，再打开它。',
    '正在为「开关工具箱」改绑：按下带 Ctrl / Alt 的组合，Esc 取消。',
    'Alt+T 已被「开关工具箱」占用，先给它改绑或清除，再来绑这个。',
    '快捷键已恢复默认，但「开关工具箱」被其他软件占用，全局未注册，换个组合试试。',
    '开关工具箱全局快捷键开关，当前开',
    '已忽略 2 项已删除功能或不该进备份的旧记录。'
  ];
  for (const pack of [en, de]) {
    const hit = new Set();
    for (const s of fixtures) {
      const out = i18n.translateText(s, pack.DICT, pack.PATTERNS);
      assert.ok(!/[\u3400-\u9fff]/.test(out.replace('中文', '')),
        s + ' -> ' + out);
      pack.PATTERNS.forEach((p, i) => { if (p.re.test(s)) hit.add(i); });
    }
    assert.equal(hit.size, pack.PATTERNS.length,
      'every kept pattern exercised by a fixture');
  }
});
