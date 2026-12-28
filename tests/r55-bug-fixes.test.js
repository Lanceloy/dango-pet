'use strict';
// R55 bug fixes (R51 audit P1 x4 + P2 high-value): pointer self-heal,
// storage flush order, todo archive resurrection, license race,
// status __proto__/focus/deferred, hook disclosure, hot-update
// quiet reload, pomodoro endAt bound + claimable focus expiry.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const { createHotUpdate } = require('../web/engine/hot-update.js');

test('r55 A1 pointer: buttons===0 move and outside-sustained clear the press', () => {
  const e = read('web/engine/pet-engine.js');
  assert.match(e, /electronPointerDown && e\.buttons === 0/);
  assert.match(e, /electronPointerOutsideSince/);
  assert.match(e, /> 800\) \{\s*\n\s*clearElectronPointerDown\(\)/);
});

test('r55 B1 storage: onBeforeFlush hooks run before the flushSync write', async () => {
  const store = new Map();
  const listeners = {};
  const window = { addEventListener: (n, fn) => { listeners[n] = fn; } };
  const sandbox = {
    window, console, setTimeout, clearTimeout,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v)
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/engine/storage.js'), sandbox);
  const storage = window.PetApp.storage;
  await storage.init();
  storage.set('a', 1);
  // Module persist registered AFTER storage's own beforeunload
  // listener (the old losing order) must still land in the write.
  storage.onBeforeFlush(() => storage.set('b', 2));
  listeners.beforeunload();
  const saved = JSON.parse(store.get('dango_pet_unified_store_v1'));
  assert.equal(saved.a, 1);
  assert.equal(saved.b, 2);
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /storage\.onBeforeFlush\(persistBehaviorState\)/);
});

test('r55 E5 todo: archive version bump + dedupe + save reload guard', () => {
  const todo = read('web/tools/todo.js');
  assert.match(todo, /seenIds\.has\(id\)/);
  assert.match(todo, /seenArchiveVersion/);
  assert.match(todo, /v !== seenArchiveVersion/);
});

test('r55 D2 disclosure: marked only after showing, quiet defers', () => {
  const e = read('web/engine/pet-engine.js');
  const fn = e.slice(e.indexOf('function maybeGlobalInputDisclosure'));
  const body = fn.slice(0, 1600); // R83 two-variant copy + availability gate
  assert.ok(body.indexOf("say(first60Text(") < body.indexOf("storage.set('globalInputDisclosed', true)"),
    'disclosed flag written after say, not before');
  assert.match(body, /quietMode \|\| document\.hidden/);
});

function fakeHotHost(over) {
  const el = () => ({
    classList: { contains: () => true, toggle() {}, add() {} },
    querySelector: () => el(), addEventListener() {}, style: {}
  });
  return Object.assign({
    document: {
      querySelector: () => ({ content: 'v1' }),
      getElementById: () => el(),
      createElement: () => el(),
      body: { appendChild() {} },
      addEventListener() {}, removeEventListener() {}
    },
    window: { location: { protocol: 'https:', reload() {} } },
    sessionStorage: { getItem: () => null, setItem() {} },
    storage: { flushSync() {} },
    panel: el(), ctxMenu: el(),
    isElectron: false, fetch: null,
    say() {}, emitListeners() {},
    compareShellVersions: () => 0, isNewerVersion: () => true,
    thunderboltMode: false, autoHotUpdate: true, focusMode: false,
    pet: { isDragging: false }, foods: [], director: null, wakeLoopNow() {},
    quietMode: false, petState: 'idle', typingRecently: false
  }, over || {});
}

test('r55 I1 hot-update: quiet/nap/performance/typing block auto-reload', () => {
  for (const over of [{ quietMode: true }, { petState: 'nap' },
    { typingRecently: true }]) {
    const hu = createHotUpdate(fakeHotHost(over));
    hu.updateState.available = true;
    hu.updateState.remoteVersion = 'v2';
    assert.equal(hu.isSafeForAutoReload(), false, JSON.stringify(over));
  }
  const ok = createHotUpdate(fakeHotHost());
  ok.updateState.available = true;
  ok.updateState.remoteVersion = 'v2';
  assert.equal(ok.isSafeForAutoReload(), true);
  const src = read('web/engine/hot-update.js');
  assert.doesNotMatch(src, /正在无感升级…`, 1800, true/);
});

test('r55 E1/E2 pomodoro: endAt upper bound + claimable focus expiry', () => {
  const p = read('web/tools/pomodoro.js');
  assert.match(p, /leftMs <= state\.totalSec \* 1000 \+ ENDAT_TOLERANCE_MS/);
  assert.match(p, /REST_MAX_SEC \* 1000 \+ ENDAT_TOLERANCE_MS/);
  assert.match(p, /CLAIMABLE_FOCUS_MS = 30 \* 60 \* 1000/);
  assert.match(p, /claimableFocusAlive/);
  assert.match(p, /claimableSince/);
});
