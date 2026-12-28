'use strict';
// R32: pet-engine god-file third cut — cloud hot-update poller + banner
// -> hot-update.js, verbatim move with live host getters (R18 pattern).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const { createHotUpdate } = require('../web/engine/hot-update.js');
const helpers = require('../web/engine/pet-helpers.js');

function fakeEl() {
  const classes = new Set(['hidden']);
  const el = {
    id: '', className: '', innerHTML: '', textContent: '',
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, force) => { if (force) classes.add(c); else classes.delete(c); }
    },
    _kids: {},
    querySelector(sel) {
      if (!el._kids[sel]) el._kids[sel] = fakeEl();
      return el._kids[sel];
    },
    _listeners: {},
    addEventListener(type, fn) { el._listeners[type] = fn; },
    click() { if (el._listeners.click) el._listeners.click({ stopPropagation() {} }); }
  };
  return el;
}

function makeHost(overrides) {
  const store = new Map();
  const host = {
    isElectron: false,
    window: {
      location: { protocol: 'https:', reload() { host.reloaded = (host.reloaded || 0) + 1; } },
      desktopPet: null
    },
    document: {
      visibilityState: 'visible',
      querySelector: () => ({ content: '20261227-101500' }),
      getElementById: () => null,
      createElement: () => fakeEl(),
      body: { appendChild() {} },
      _listeners: {},
      addEventListener(type, fn) { this._listeners[type] = fn; },
      removeEventListener(type) { delete this._listeners[type]; }
    },
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v))
    },
    storage: { flush() { host.flushed = (host.flushed || 0) + 1; } },
    panel: fakeEl(), ctxMenu: fakeEl(),
    say() { host.said = (host.said || []).concat([[...arguments]]); },
    emitListeners(list, snap) { list.slice().forEach((fn) => fn(snap)); },
    compareShellVersions: helpers.compareShellVersions,
    isNewerVersion: helpers.isNewerVersion,
    thunderboltMode: false, autoHotUpdate: true, focusMode: false,
    pet: { isDragging: false }, foods: [], director: null,
    wakeLoopNow() {},
    fetch: async () => ({ ok: true, text: async () => JSON.stringify({
      version: '20261227-120000', note: 'new', minShellVersion: '1.0.1' }) })
  };
  return Object.assign(host, overrides || {});
}

test('r32 local mode: unsupported, manual electron reloads shell', async () => {
  const host = makeHost();
  host.window.location.protocol = 'file:';
  const hu = createHotUpdate(host);
  assert.equal(hu.updateState.supported, false);
  assert.equal(hu.updateState.loadedVersion, '20261227-101500');
  const res = await hu.checkForUpdate(false);
  assert.equal(res.status, 'offline-local');
  let shellReloads = 0;
  host.isElectron = true;
  host.window.desktopPet = { reloadApp() { shellReloads += 1; } };
  await hu.checkForUpdate(true);
  assert.equal(shellReloads, 1);
  hu.startAutoUpdatePoller(); // no-op locally
  hu.stopAutoUpdatePoller();
});

test('r32 remote newer: banner, say, dismiss, listener snapshot', async () => {
  const host = makeHost();
  host.autoHotUpdate = false; // banner path, no auto reload
  const hu = createHotUpdate(host);
  const snaps = [];
  hu.updateListeners.push((s) => snaps.push(s));
  const res = await hu.checkForUpdate(false);
  assert.equal(res.status, 'available');
  assert.equal(hu.updateState.available, true);
  assert.equal(hu.updateState.remoteVersion, '20261227-120000');
  assert.ok(host.said.length >= 1, 'announced');
  assert.ok(snaps.length >= 2, 'checking + settled snapshots');
  assert.equal(snaps[snaps.length - 1].checking, false);
  // Same version again: not newly found, no second announcement.
  const saidBefore = host.said.length;
  await hu.checkForUpdate(false);
  assert.equal(host.said.length, saidBefore);
});

test('r32 safe-auto-reload guards: focus/panel/food/dismiss/loop', async () => {
  const host = makeHost();
  const hu = createHotUpdate(host);
  hu.updateState.available = true;
  hu.updateState.remoteVersion = 'v2';
  assert.equal(hu.isSafeForAutoReload(), true);
  host.focusMode = true;
  assert.equal(hu.isSafeForAutoReload(), false);
  host.focusMode = false;
  host.panel.classList.remove('hidden');
  assert.equal(hu.isSafeForAutoReload(), false);
  host.panel.classList.add('hidden');
  host.foods.push({});
  assert.equal(hu.isSafeForAutoReload(), false);
  host.foods.length = 0;
  hu.updateState.dismissed = true;
  assert.equal(hu.isSafeForAutoReload(), false);
  hu.updateState.dismissed = false;
  host.sessionStorage.setItem('dango_last_auto_reload_ver', 'v2');
  assert.equal(hu.isSafeForAutoReload(), false, 'reload-loop guard');
});

test('r32 fetch cap and shell-too-old guard', async () => {
  const host = makeHost();
  host.fetch = async () => ({ ok: true, text: async () => 'x'.repeat(256 * 1024 + 1) });
  const hu = createHotUpdate(host);
  assert.equal(await hu.fetchRemoteVersion(), null, 'oversize manifest refused');
  const host2 = makeHost({ isElectron: true });
  host2.window.desktopPet = { getShellInfo: async () => ({ shellVersion: '1.0.0' }) };
  host2.fetch = async () => ({ ok: true, text: async () => JSON.stringify({
    version: '20261227-120000', note: '', minShellVersion: '1.1.0' }) });
  const hu2 = createHotUpdate(host2);
  const res = await hu2.checkForUpdate(true);
  assert.equal(res.status, 'shell-too-old');
  assert.equal(hu2.updateState.available, false);
  assert.equal(hu2.updateState.shellTooOld, true);
});

test('r32 applyUpdate flushes, marks session, reloads', async () => {
  const host = makeHost();
  const hu = createHotUpdate(host);
  hu.updateState.remoteVersion = 'v9';
  hu.applyUpdate(false);
  assert.equal(host.flushed, 1);
  assert.equal(host.sessionStorage.getItem('dango_last_auto_reload_ver'), 'v9');
  await new Promise((r) => setTimeout(r, 320));
  assert.equal(host.reloaded, 1);
});

test('r32 poller start/stop idempotent, visibility listener cleaned', () => {
  const host = makeHost();
  const hu = createHotUpdate(host);
  hu.startAutoUpdatePoller();
  hu.startAutoUpdatePoller();
  assert.ok(host.document._listeners.visibilitychange, 'listener bound once');
  hu.stopAutoUpdatePoller();
  assert.equal(host.document._listeners.visibilitychange, undefined);
  hu.stopAutoUpdatePoller();
});

test('r32 wiring: load order, registry, aliases, new ceiling 7120', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/hot-update.js') > 0);
  assert.ok(index.indexOf('engine/hot-update.js') < index.indexOf('engine/pet-engine.js'),
    'hot-update loads before pet-engine');
  const app = read('web/app.js');
  assert.match(app, /hotUpdate: 'engine\/hot-update\.js'/);
  assert.match(app, /hotUpdate: \(\) => window\.PetApp && window\.PetApp\.hotUpdate/);
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /window\.PetApp\.hotUpdate\.createHotUpdate\(/);
  for (const alias of ['updateState', 'updateListeners', 'refreshUpdateBanner',
    'applyUpdate', 'checkForUpdate', 'startAutoUpdatePoller', 'stopAutoUpdatePoller']) {
    assert.match(engine, new RegExp('const ' + alias + ' = hotUpdate\\.' + alias + ';'), alias);
  }
  assert.ok(engine.split('\n').length - 1 <= 7120, 'pet-engine ceiling 7120 after R60/R61 parallel wiring');
  const mod = read('web/engine/hot-update.js');
  // R85: +shell-probe support resolution (verified-bundle serving
  // moved the page off-origin); ceiling raised 340 -> 380 for that
  // block only, module stays single-purpose.
  assert.ok(mod.split('\n').length - 1 <= 380, 'hot-update stays focused');
  assert.match(mod, /256 \* 1024/, 'manifest cap moved with code');
  assert.match(mod, /30 \* 60 \* 1000/, 'poll interval moved with code');
  assert.doesNotMatch(engine, /UPDATE_POLL_INTERVAL_MS/, 'no duplicate poller in engine');
  const modules = read('MODULES.md');
  assert.match(modules, /hot-update\.js/);
  assert.match(modules, /pet-engine\.js/);
});
