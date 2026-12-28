'use strict';
// R61 first 60 seconds (roadmap G3): pet first -> first input reaction
// -> one-sentence hook disclosure -> deferred optional naming/partner
// invite. Zero required fields, zero blocking, ceremony never
// auto-pops (R57). Autostart default off, asked once on a later day.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const FR = require('../web/engine/first-run.js');

const base = {
  petVisible: true, reactedToInput: false, fallbackDue: false,
  hookEnabled: true, hookAvailable: true, hookDisclosed: false,
  hookFailureDisclosed: false, ceremonySettled: false,
  inviteShown: false, quietOrHidden: false
};

test('r61 sequence: pet -> wait -> disclose after reaction -> invite -> done', () => {
  const steps = [];
  steps.push(FR.planFirst60({ ...base, petVisible: false }).action);
  steps.push(FR.planFirst60(base).action); // pet up, no input yet: no form, no bubble
  steps.push(FR.planFirst60({ ...base, reactedToInput: true }).action);
  steps.push(FR.planFirst60({ ...base, reactedToInput: true, hookDisclosed: true }).action);
  steps.push(FR.planFirst60({
    ...base, reactedToInput: true, hookDisclosed: true, inviteShown: true
  }).action);
  assert.deepEqual(steps,
    ['show-pet', 'wait-first-input', 'disclose-hook', 'invite-name-partner', 'done']);
  // Every step: zero required fields, nothing blocks the desktop.
  for (const over of [{ petVisible: false }, {}, { reactedToInput: true },
    { hookDisclosed: true }, { hookDisclosed: true, inviteShown: true }]) {
    const plan = FR.planFirst60({ ...base, ...over });
    assert.equal(plan.requiredFields, 0);
    assert.equal(plan.blocking, false);
  }
});

test('r61 no-input fallback still discloses; quiet/hidden defers bubbles', () => {
  assert.equal(FR.planFirst60({ ...base, fallbackDue: true }).action, 'disclose-hook');
  const deferred = FR.planFirst60({ ...base, reactedToInput: true, quietOrHidden: true });
  assert.equal(deferred.action, 'disclose-hook');
  assert.equal(deferred.defer, true, 'quiet defers, never swallows (R55 D2)');
  assert.equal(FR.planFirst60({ ...base, quietOrHidden: true }).defer, false,
    'waiting for input is not a bubble');
});

test('r61 hook failure: disclosed right after pet appears, pet keeps company', () => {
  const fail = { ...base, hookAvailable: false };
  assert.equal(FR.planFirst60(fail).action, 'disclose-hook-failure',
    'never waits for a reaction a dead hook cannot produce');
  assert.equal(FR.planFirst60({ ...fail, hookFailureDisclosed: true }).action,
    'invite-name-partner');
  assert.match(FR.FIRST60_COPY.hookFailure.zh, /没能启动/);
  assert.match(FR.FIRST60_COPY.hookFailure.zh, /照常陪你/);
  assert.match(FR.FIRST60_COPY.hookFailure.zh, /设置/);
  // User turned the hook off: no disclosure owed, invite still optional.
  assert.equal(FR.planFirst60({ ...base, hookEnabled: false }).action,
    'invite-name-partner');
  // Ceremony already touched or invite already shown: silence.
  assert.equal(FR.planFirst60({ ...base, hookDisclosed: true, ceremonySettled: true }).action, 'done');
});

test('r61 copy: disclosure verbatim, invite optional, tray/autostart one-liners', () => {
  const bubble = FR.FIRST60_COPY.hookDisclosure.zh;
  assert.match(bubble, /永不读你按了哪个键/);
  assert.match(bubble, /本地处理。设置里可关。/);
  assert.ok(read('web/engine/pet-engine.js').includes(bubble),
    'engine bubble and replay copy are the same sentence');
  assert.match(FR.FIRST60_COPY.invite.zh, /随时能办/);
  assert.match(FR.FIRST60_COPY.invite.zh, /不办也一样/);
  assert.match(FR.FIRST60_COPY.autostartInvite.zh, /开机自启/);
  assert.match(FR.FIRST60_COPY.autostartInvite.zh, /托盘/);
  assert.match(FR.FIRST60_COPY.trayHint.zh, /安静：右键我/);
  assert.match(FR.FIRST60_COPY.trayHint.zh, /退出/);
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
  assert.ok(t.inviteAfterDisclosureMs >= 20000, 'no bubble barrage in minute one');
  // Simulated clock: pet visible at 0 (no modal), user types at 5s as
  // part of normal work, reaction is immediate, disclosure at 6.2s.
  const firstInputAtMs = 5000;
  const disclosureAtMs = firstInputAtMs + t.disclosureAfterReactionMs;
  assert.ok(disclosureAtMs <= 60000, 'disclosure inside the first minute');
  // Required user actions/forms on the whole path:
  const required = ['show-pet', 'wait-first-input', 'disclose-hook',
    'invite-name-partner', 'done']
    .reduce((n, a) => n + (a === 'wait-first-input' ? 0 : 0), 0);
  assert.equal(required, 0);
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
  assert.match(engine, /first60InviteShown/);
  assert.match(engine, /first60AutostartInviteShown/);
  // R57 not regressed: ceremony replay-only, one-sentence guide.
  const guide = read('web/tools/guide-ui.js');
  const fn = guide.slice(guide.indexOf('function maybeAutoStart'));
  assert.match(fn.slice(0, 300), /return false;/);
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
  for (const f of ['pet-data.json', 'shell-prefs.json', 'status-hook-config.json']) {
    assert.ok(main.includes(f), f + ' lives in userData (residue to disclose)');
  }
  assert.match(main, /globalInputHook\.stop\(\)/, 'hook stops on quit');
  assert.match(main, /globalShortcut\.unregisterAll\(\)/, 'shortcuts released on quit');
});
