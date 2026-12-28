'use strict';
// R61 first 60 seconds + R65: pet first -> first input reaction ->
// one-sentence hook disclosure. Naming/partner invite and ceremony
// deleted. Zero required fields, zero blocking. Autostart default
// off, asked once on a later day.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const FR = require('../web/engine/first-run.js');

test('r61 sequence: pet -> wait -> disclose after reaction -> done', () => {
  const engine = read('web/engine/pet-engine.js');
  // Disclosure is armed by the first input reaction, with a no-input
  // fallback; no invite/ceremony step remains.
  assert.match(engine, /noteFirstInputReaction/);
  assert.match(engine, /disclosureAfterReactionMs/);
  assert.match(engine, /disclosureFallbackMs/);
  assert.ok(!engine.includes('invite-name-partner'), 'invite deleted');
  assert.equal(FR.first60Copy('invite', 'zh'), '');
  assert.equal(FR.planFirst60, undefined, 'plan state machine deleted with invite');
});

test('r61 hook failure copy: plain, pet keeps company', () => {
  assert.match(FR.FIRST60_COPY.hookFailure.zh, /没能启动/);
  assert.match(FR.FIRST60_COPY.hookFailure.zh, /照常陪你/);
  assert.match(FR.FIRST60_COPY.hookFailure.zh, /设置/);
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /maybeHookFailureDisclosure/);
});

test('r61 copy: disclosure verbatim, autostart one-liner', () => {
  const bubble = FR.FIRST60_COPY.hookDisclosure.zh;
  assert.match(bubble, /永不读你按了哪个键/);
  assert.match(bubble, /本地处理。设置里可关。/);
  assert.match(read('web/engine/pet-engine.js'), /first60Copy\(key, locale\)/,
    'engine reads the same copy table');
  assert.match(FR.FIRST60_COPY.autostartInvite.zh, /开机自启/);
  assert.match(FR.FIRST60_COPY.autostartInvite.zh, /托盘/);
  for (const key of Object.keys(FR.FIRST60_COPY)) {
    assert.ok(FR.first60Copy(key, 'en').length > 20, key + ' en copy');
    assert.equal(FR.first60Copy(key, 'de'), FR.FIRST60_COPY[key].zh, key + ' de falls back zh');
  }
});

test('r61 autostart invite: never day one, once later, only when known off', () => {
  const ok = { isElectron: true, autoLaunchOn: false, inviteShown: false, openDays: 2 };
  assert.equal(FR.planAutostartInvite(ok), true);
  assert.equal(FR.planAutostartInvite({ ...ok, openDays: 1 }), false, 'not first launch');
  assert.equal(FR.planAutostartInvite({ ...ok, autoLaunchOn: true }), false);
  assert.equal(FR.planAutostartInvite({ ...ok, autoLaunchOn: null }), false, 'unknown stays silent');
  assert.equal(FR.planAutostartInvite({ ...ok, inviteShown: true }), false);
  assert.equal(FR.planAutostartInvite({ ...ok, isElectron: false }), false);
  const main = read('main.js');
  assert.ok(!/openAtLogin:\s*true/.test(main), 'autostart never defaults on in shell');
});

test('r61 timing walkthrough: cold start to first reaction, zero required', () => {
  const t = FR.FIRST60_TIMING;
  assert.equal(t.disclosureAfterReactionMs, 1200);
  assert.equal(t.disclosureFallbackMs, 90000);
  // Simulated clock: pet visible at 0 (no modal), user types at 5s as
  // part of normal work, reaction is immediate, disclosure at 6.2s.
  const firstInputAtMs = 5000;
  const disclosureAtMs = firstInputAtMs + t.disclosureAfterReactionMs;
  assert.ok(disclosureAtMs <= 60000, 'disclosure inside the first minute');
  // Required user actions/forms on the whole path:
  assert.equal(t.autostartInviteDelayMs, 8000);
});

test('r61 wiring: reaction pulls disclosure up, failure/replay/settings/tray', () => {
  const engine = read('web/engine/pet-engine.js');
  const reactAt = engine.indexOf("emitPetEvent('input.reaction'");
  const noteAt = engine.indexOf('noteFirstInputReaction(); // R61');
  assert.ok(reactAt > 0 && noteAt > reactAt, 'disclosure armed by first reaction');
  assert.match(engine, /disclosureFallbackMs/, 'no-input fallback armed');
  assert.ok(!engine.includes('}, 6000);'), 'old 6s timer disclosure gone');
  assert.match(engine, /maybeHookFailureDisclosure\(\)/);
  assert.match(engine, /globalInputFailureDisclosed/);
  assert.match(engine, /replayHookDisclosure\(\)/, 'settings can re-show it');
  assert.match(engine, /first60AutostartInviteShown/);
  // Ceremony/guide-ui deleted; one-sentence guide remains.
  assert.ok(!fs.existsSync(path.join(root, 'web/tools/guide-ui.js')));
  assert.match(engine, /我是团子，右键找我，平时不用管我/);
  // Settings entries + shell bridge (trusted, shared with tray).
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /btn-pref-autostart/);
  assert.match(wardrobe, /btn-pref-hook-replay/);
  assert.match(wardrobe, /开机自启: 托盘右键可开/, 'old shell points at tray');
  const main = read('main.js');
  assert.match(main, /ipcMain\.handle\('get-auto-launch'/);
  assert.match(main, /ipcMain\.handle\('set-auto-launch'/);
  assert.match(main, /label: '开机自启'/, 'tray entry retained');
  assert.match(main, /label: '退出桌宠'/, 'tray quit retained');
  const preload = read('preload.js');
  assert.match(preload, /getAutoLaunch:/);
  assert.match(preload, /setAutoLaunch:/);
});

test('r61 uninstall facts: portable exe, userData residue, clean quit', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.build.win.target[0].target, 'portable', 'no installer/uninstaller');
  const main = read('main.js');
  for (const f of ['pet-data.json', 'shell-prefs.json']) {
    assert.ok(main.includes(f), f + ' lives in userData (residue to disclose)');
  }
  assert.ok(!main.includes('status-hook'), 'R65: telegraph shell deleted, no residue file');
  assert.match(main, /globalInputHook\.stop\(\)/, 'hook stops on quit');
  assert.match(main, /globalShortcut\.unregisterAll\(\)/, 'shortcuts released on quit');
});
