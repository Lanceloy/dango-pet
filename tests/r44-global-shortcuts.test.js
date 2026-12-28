'use strict';
/**
 * R44 global shortcuts: Lance's real-machine report was that the
 * Alt+T/Q/M/D/R/H/F/S bindings did nothing — they were focused-window
 * keydown only, and the transparent pet window is almost never
 * focused. Fix: the shell registers enabled bindings with Electron
 * globalShortcut; zero-disturb default enables only the core three
 * (toolbox / quiet / sound), the rest are per-row opt-in. Conflicts
 * are reported per row, never silent; hide/reload/quit unregister.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const registry = require(path.join(ROOT, 'shortcut-registry.js'));
const V = require(path.join(ROOT, 'web/engine/save-vault.js'));

function mockGlobalShortcut(heldByOthers) {
  const held = new Map(); // accel -> callback (ours)
  const others = new Set(heldByOthers || []);
  const calls = { register: [], unregister: [] };
  return {
    held, calls,
    register(accel, cb) {
      calls.register.push(accel);
      if (others.has(accel) || held.has(accel)) return false;
      held.set(accel, cb);
      return true;
    },
    unregister(accel) { calls.unregister.push(accel); held.delete(accel); },
    isRegistered(accel) { return held.has(accel); }
  };
}
const entries = (overrides) => registry.SHORTCUT_ACTION_IDS.map((id) => ({
  actionId: id,
  binding: (overrides && overrides[id] && overrides[id].binding) || null,
  enabled: Boolean(overrides && overrides[id] && overrides[id].enabled)
}));

test('r44 accelerator conversion: canonical bindings only, reserved refused', () => {
  const to = registry.bindingToAccelerator;
  assert.equal(to('Alt+T'), 'Alt+T');
  assert.equal(to('Alt+Q'), 'Alt+Q');
  assert.equal(to('Ctrl+Shift+K'), 'Control+Shift+K');
  assert.equal(to('Ctrl+Alt+7'), 'Control+Alt+7');
  assert.equal(to('F8'), 'F8');
  assert.equal(to('Alt+F8'), 'Alt+F8');
  // Typing keys, Shift-only, reserved and OS combos never register.
  for (const bad of ['T', 'Shift+T', 'Ctrl+R', 'Ctrl+W', 'Ctrl+T', 'Ctrl+Q',
    'Ctrl+Shift+R', 'Alt+F4', 'Alt+Tab', 'Alt+Escape', 'Alt+ArrowUp',
    'F5', 'F11', 'F12', 'Alt+VolumeUp', 'Meta+T', 'CommandOrControl+T',
    'alt+t', 'Alt+t', 'Shift+Alt+T', 'Alt+Alt+T', 'Alt+', '', 'Alt+TT',
    null, undefined, 42, {}, ['Alt+T']]) {
    assert.equal(to(bad), null, JSON.stringify(bad));
  }
});

test('r44 request sanitizer: whitelist, format, duplicates, whole-request reject', () => {
  const ok = registry.sanitizeShortcutRequest({
    entries: [
      { actionId: 'toggle-toolbox', binding: 'Alt+T', enabled: true },
      { actionId: 'salute', binding: 'Alt+S', enabled: false }
    ],
    captureSuspended: false
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.entries.length, 7, 'missing actions filled disabled');
  assert.deepEqual(ok.entries[0], { actionId: 'toggle-toolbox', binding: 'Alt+T', enabled: true });
  assert.deepEqual(ok.entries[6], { actionId: 'salute', binding: 'Alt+S', enabled: false });

  const bad = [
    null, 'x', {}, { entries: 'x' },
    { entries: [{ actionId: 'rm-rf', binding: 'Alt+T', enabled: true }] },
    { entries: [{ actionId: 'quiet', binding: 'Alt+Q', enabled: 'yes' }] },
    { entries: [{ actionId: 'quiet', binding: null, enabled: true }] },
    { entries: [{ actionId: 'quiet', binding: 'Q', enabled: true }] },
    { entries: [{ actionId: 'quiet', binding: 'Ctrl+R', enabled: true }] },
    { entries: [
      { actionId: 'quiet', binding: 'Alt+Q', enabled: true },
      { actionId: 'mute', binding: 'Alt+Q', enabled: true }] },
    { entries: [
      { actionId: 'quiet', binding: 'Alt+Q', enabled: true },
      { actionId: 'quiet', binding: 'Alt+K', enabled: true }] },
    { entries: [], captureSuspended: 'yes' },
    { entries: Array.from({ length: 9 }, () => (
      { actionId: 'quiet', binding: 'Alt+Q', enabled: true })) }
  ];
  for (const payload of bad) {
    assert.equal(registry.sanitizeShortcutRequest(payload).ok, false,
      JSON.stringify(payload));
  }
});

test('r44 registry: register, conflict is explicit, callback fires action', () => {
  const gs = mockGlobalShortcut(['Alt+Q']); // another app holds Alt+Q
  const fired = [];
  const reg = registry.createShortcutRegistry({
    globalShortcut: gs, onAction: (id) => fired.push(id)
  });
  const status = reg.sync(entries({
    'toggle-toolbox': { binding: 'Alt+T', enabled: true },
    quiet: { binding: 'Alt+Q', enabled: true },
    mute: { binding: 'Alt+M', enabled: true },
    salute: { binding: 'Alt+S', enabled: false }
  }), { active: true });
  assert.equal(status.actions['toggle-toolbox'].state, 'registered');
  assert.equal(status.actions.quiet.state, 'conflict', 'held combo reported, not silent');
  assert.equal(status.actions.mute.state, 'registered');
  assert.equal(status.actions.salute.state, 'disabled');
  assert.equal(status.actions.help.state, 'unbound');
  assert.equal(status.registeredCount, 2);
  assert.deepEqual([...gs.held.keys()].sort(), ['Alt+M', 'Alt+T'],
    'disabled/conflicted combos are not held');
  gs.held.get('Alt+T')();
  assert.deepEqual(fired, ['toggle-toolbox']);
});

test('r44 registry: rebind/clear/disable release old accelerators, stale callback inert', () => {
  const gs = mockGlobalShortcut();
  const fired = [];
  const reg = registry.createShortcutRegistry({
    globalShortcut: gs, onAction: (id) => fired.push(id)
  });
  reg.sync(entries({ 'toggle-toolbox': { binding: 'Alt+T', enabled: true } }), { active: true });
  const stale = gs.held.get('Alt+T');
  // Rebind Alt+T -> Alt+K: old accelerator released before new one held.
  let status = reg.sync(entries({
    'toggle-toolbox': { binding: 'Alt+K', enabled: true }
  }), { active: true });
  assert.equal(status.actions['toggle-toolbox'].state, 'registered');
  assert.deepEqual([...gs.held.keys()], ['Alt+K']);
  stale();
  assert.deepEqual(fired, [], 'stale callback from before rebind must not fire');
  gs.held.get('Alt+K')();
  assert.deepEqual(fired, ['toggle-toolbox']);
  // Clear: nothing held.
  status = reg.sync(entries({}), { active: true });
  assert.equal(status.registeredCount, 0);
  assert.equal(gs.held.size, 0);
});

test('r44 registry: suspend/resume/dispose unregister cleanly, desired remembered', () => {
  const gs = mockGlobalShortcut();
  const reg = registry.createShortcutRegistry({ globalShortcut: gs, onAction() {} });
  const desired = entries({
    'toggle-toolbox': { binding: 'Alt+T', enabled: true },
    quiet: { binding: 'Alt+Q', enabled: true }
  });
  reg.sync(desired, { active: true });
  assert.equal(gs.held.size, 2);
  // Hide: everything released, state says suspended (not registered).
  let status = reg.suspend('hidden');
  assert.equal(gs.held.size, 0);
  assert.equal(status.actions['toggle-toolbox'].state, 'suspended');
  assert.equal(status.suspendedReason, 'hidden');
  // Show: desired set re-registers without the renderer re-sending.
  status = reg.resume();
  assert.equal(gs.held.size, 2);
  assert.equal(status.actions.quiet.state, 'registered');
  // Capture suspend via sync, then resume via sync.
  status = reg.sync(desired, { active: false, reason: 'capture' });
  assert.equal(gs.held.size, 0);
  assert.equal(status.suspendedReason, 'capture');
  status = reg.sync(desired, { active: true });
  assert.equal(gs.held.size, 2);
  // Dispose (quit/closed): nothing left, and resume cannot resurrect.
  status = reg.dispose();
  assert.equal(gs.held.size, 0);
  assert.equal(status.registeredCount, 0);
  status = reg.resume();
  assert.equal(gs.held.size, 0, 'disposed registry holds nothing');
});

test('r44 registry: register throwing or unverifiable is failed, not conflict', () => {
  const throwing = {
    register() { throw new Error('boom'); },
    unregister() {}, isRegistered: () => false
  };
  const reg = registry.createShortcutRegistry({ globalShortcut: throwing, onAction() {} });
  let status = reg.sync(entries({
    'toggle-toolbox': { binding: 'Alt+T', enabled: true }
  }), { active: true });
  assert.equal(status.actions['toggle-toolbox'].state, 'failed');

  const lying = {
    register: () => true, unregister() {}, isRegistered: () => false
  };
  const reg2 = registry.createShortcutRegistry({ globalShortcut: lying, onAction() {} });
  status = reg2.sync(entries({
    'toggle-toolbox': { binding: 'Alt+T', enabled: true }
  }), { active: true });
  assert.equal(status.actions['toggle-toolbox'].state, 'failed');
  assert.equal(status.registeredCount, 0);
});

test('r44 defaults: core three on, four opt-in; legacy storage migrates by intent', () => {
  assert.deepEqual(V.defaultShortcutEnabled(), {
    'toggle-toolbox': true, quiet: true, mute: true,
    'reset-position': false, help: false, 'settings-search': false, salute: false
  });
  const defaults = V.defaultShortcuts();
  // Fresh / untouched legacy bindings: core only.
  assert.deepEqual(V.sanitizeShortcutEnabled(null, defaults),
    V.defaultShortcutEnabled());
  // Legacy user who explicitly rebound salute keeps it; cleared core stays off.
  const legacy = { ...defaults, salute: 'Alt+K', quiet: null };
  const migrated = V.sanitizeShortcutEnabled(null, legacy);
  assert.equal(migrated.salute, true, 'explicit rebind is intent');
  assert.equal(migrated.quiet, false, 'cleared binding cannot be enabled');
  assert.equal(migrated.help, false, 'untouched non-core stays off');
  // Stored map is authoritative; hostile values coerce off; unbound forced off.
  const stored = V.sanitizeShortcutEnabled(
    { salute: true, quiet: 'yes', mute: true, bogus: true },
    { ...defaults, mute: null });
  assert.equal(stored.salute, true);
  assert.equal(stored.quiet, false);
  assert.equal(stored.mute, false);
  assert.ok(!('bogus' in stored));
  // Toggle helper + sync entries shaping.
  assert.equal(V.setShortcutEnabled(null, defaults, 'salute', true).enabled.salute, true);
  assert.equal(V.setShortcutEnabled(null, { ...defaults, salute: null }, 'salute', true).ok, false);
  assert.equal(V.setShortcutEnabled(null, defaults, 'nope', true).ok, false);
  const sync = V.shortcutSyncEntries(defaults, null);
  assert.equal(sync.length, 7);
  assert.deepEqual(sync.filter((e) => e.enabled).map((e) => e.actionId),
    ['toggle-toolbox', 'quiet', 'mute']);
  // The shaped entries pass the shell sanitizer verbatim (contract).
  assert.equal(registry.sanitizeShortcutRequest({ entries: sync }).ok, true);
  // Keydown fallback respects the same switches.
  assert.equal(V.matchShortcut(defaults, { key: 's', altKey: true },
    V.defaultShortcutEnabled()), null, 'disabled salute never matches');
  assert.equal(V.matchShortcut(defaults, { key: 't', altKey: true },
    V.defaultShortcutEnabled()), 'toggle-toolbox');
  // Enabled map rides along in backups.
  assert.ok(V.SAVE_KEYS.includes('shortcutsEnabled.v1'));
});

test('r44 wiring: shell IPC validates sender, lifecycle unregisters, preload bridge', () => {
  const main = read('main.js');
  assert.match(main, /require\('\.\/shortcut-registry\.js'\)/);
  assert.match(main, /ipcMain\.handle\('sync-shortcuts'/);
  assert.match(main, /isTrustedIpcSender\(event\)\) return \{ ok: false, error: 'untrusted-sender' \}/);
  assert.match(main, /sanitizeShortcutRequest\(payload\)/);
  assert.match(main, /suspendPetShortcuts\('hidden'\)/);
  assert.match(main, /suspendPetShortcuts\('navigation'\)/);
  assert.match(main, /suspendPetShortcuts\('renderer-gone'\)/);
  assert.match(main, /suspendPetShortcuts\('unresponsive'\)/);
  assert.match(main, /resumePetShortcuts\(\)/);
  assert.match(main, /petShortcuts\.dispose\(\)/);
  assert.match(main, /globalShortcut\.unregisterAll\(\)/);
  assert.match(main, /globalShortcuts: true/);
  const preload = read('preload.js');
  assert.match(preload, /syncShortcuts:/);
  assert.match(preload, /onShortcutAction:/);
  assert.match(preload, /onShortcutsState:/);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('shortcut-registry.js'),
    'registry ships in the EXE (shell change, repack required)');
  assert.ok(!JSON.stringify(pkg.build.files).includes('reborn'), 'self-use IP deleted, no stale exclusion');
  assert.ok(!JSON.stringify(pkg.build.files).includes('lilith'), 'self-use IP deleted, no stale exclusion');
});

test('r44 wiring: renderer syncs at boot, rows show state, no double-fire', () => {
  const care = read('web/tools/settings-care.js');
  assert.match(care, /shortcut-toggle/);
  assert.match(care, /shortcut-status is-/);
  assert.match(care, /冲突被占/);
  assert.match(care, /全局已注册/);
  assert.match(care, /captureSuspended: true/);
  assert.match(care, /reported\.state === 'registered'/,
    'keydown suppressed for globally-registered actions');
  assert.match(care, /install: installDispatch/);
  const app = read('web/app.js');
  assert.match(app, /settingsCare\.install\(engineApi\)/);
  const css = read('web/css/style.css');
  assert.match(css, /\.shortcut-status\.is-conflict/);
  assert.match(css, /\.shortcut-toggle\[aria-pressed="true"\]/);
});

test('r44 copy: no stale in-app-only claims anywhere user-facing', () => {
  const surfaces = ['web/engine/first-run.js', 'web/engine/release-info.js',
    'web/engine/save-vault.js', 'web/tools/settings-care.js',
    'web/index.html', 'docs/changelog.html',
    'README.md', 'MODULES.md', 'web/data/i18n-en.js', 'web/data/i18n-de.js'];
  for (const f of surfaces) {
    const text = read(f);
    for (const stale of ['不注册全局热键', '应用内快捷键', 'no global hotkeys',
      'keine globalen Hotkeys', 'in-app shortcuts', 'App-Tastenkürzel',
      '全局快捷键默认不注册']) {
      assert.ok(!text.includes(stale), f + ' still says: ' + stale);
    }
  }
  // New truth present: core defaults + web degradation + repack note.
  assert.match(read('web/index.html'), /默认只开 Alt\+T 工具箱、Alt\+Q 安静、Alt\+M 音效/);
  assert.match(read('web/tools/settings-care.js'), /网页版没有全局快捷键/);
  assert.match(read('web/tools/settings-care.js'), /当前桌面外壳较旧/);
  const C = require(path.join(ROOT, 'web/engine/release-info.js'));
  const item = C.CHANGELOG[0].items[C.CHANGELOG[0].items.length - 5]; // R65 appended after
  assert.match(item.zh, /全局快捷键真修复/);
  assert.match(item.zh, /需新版桌面外壳/);
  assert.ok(read('docs/changelog.html').includes(item.zh), 'docs changelog synced');
  assert.ok(read('docs/changelog.html').includes(item.en), 'docs changelog en synced');
});

test('r44 i18n: new status strings and messages translate en+de, no CJK left', () => {
  const i18n = require(path.join(ROOT, 'web/engine/i18n.js'));
  const en = require(path.join(ROOT, 'web/data/i18n-en.js'));
  const de = require(path.join(ROOT, 'web/data/i18n-de.js'));
  const samples = [
    '快捷键自定义（全局）', '全局已注册', '注册中…', '改绑中暂停注册',
    '冲突被占：其他软件已占用这个组合，换一个试试（聚焦桌宠时仍可用）',
    '网页版：仅本页聚焦时可用',
    '旧版外壳：仅聚焦时可用，更新桌面版后全局生效',
    '「开关工具箱」全局快捷键已开启。',
    '「敬礼互动」已改绑为 Alt+K。',
    '「安静勿扰开关」的组合被其他软件占用，全局注册失败；换个组合试试，聚焦桌宠时仍可用。',
    '开关工具箱全局快捷键开关，当前开',
    '快捷键已恢复默认，但「开关工具箱、安静勿扰开关」被其他软件占用，全局未注册，换个组合试试。'
  ];
  for (const s of samples) {
    for (const [name, dict] of [['en', en], ['de', de]]) {
      const out = i18n.translateText(s, dict.DICT, dict.PATTERNS);
      assert.notEqual(out, s, name + ' untranslated: ' + s);
      assert.equal(i18n.hasCjk(out), false, name + ' still CJK: ' + s + ' -> ' + out);
    }
  }
});
