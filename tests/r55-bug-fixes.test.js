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
const sm = require('../web/engine/status-state-machine.js');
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
  assert.match(engine, /storage\.onBeforeFlush\(duoPersist\)/);
  assert.match(engine, /storage\.onBeforeFlush\(mischiefPersist\)/);
  assert.match(engine, /storage\.onBeforeFlush\(townBeforeFlush\)/);
});

test('r55 E5 todo: archive version bump + dedupe + save reload guard', () => {
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /todos\.archiveVersion/);
  assert.match(engine, /seenIds\.has\(t\.id\)/);
  const todo = read('web/tools/todo.js');
  assert.match(todo, /seenArchiveVersion/);
  assert.match(todo, /v !== seenArchiveVersion/);
});

test('r55 I2 license: single-flight + generation/token snapshot guard', () => {
  const lic = read('web/engine/license.js');
  assert.match(lic, /verifyInFlight/);
  assert.match(lic, /const stale = \(\) => genAtStart !== licenseGen \|\| state\.token !== tokenAtStart/);
  assert.match(lic, /if \(stale\(\)\) return;/);
  assert.match(lic, /initGen !== licenseGen/);
});

test('r55 F1 status: __proto__ agentId keeps its slot, badge and tray dot', () => {
  const now = 1000000;
  const r = sm.ingestEvent(sm.createStatusState(),
    { id: 'e1', type: 'agent.waiting', agentId: '__proto__', title: 'wait' },
    now, { quietMode: false, focusMode: false });
  assert.deepEqual(Object.keys(r.nextState.agents), ['__proto__']);
  assert.equal(r.nextState.agents['__proto__'].status, 'waiting');
  assert.ok(r.nextState.badges.some((b) => b.id === 'agent-waiting:__proto__'));
  assert.ok(r.nextState.trayDotColor);
  // Survives a deepClone round-trip (tick) too.
  const r2 = sm.tickStatus(r.nextState, 100, now + 100, {});
  assert.deepEqual(Object.keys(r2.nextState.agents), ['__proto__']);
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /v !== '__proto__' && v !== 'constructor'/);
});

test('r55 F2 focus on: showing low bubble hides, P2 defers, P3 stays', () => {
  const now = 2000000;
  let r = sm.ingestEvent(sm.createStatusState(),
    { id: 'e2', type: 'focus.end', title: 'done' }, now, {});
  assert.ok(r.nextState.activeBubble, 'P2 bubble showing');
  const on = sm.onEnvChange(r.nextState, { focusMode: false }, { focusMode: true }, now + 1000);
  assert.equal(on.nextState.activeBubble, null);
  assert.ok(on.commands.some((c) => c.kind === 'HIDE_BUBBLE' && c.payload.reason === 'focus_mode'));
  assert.equal(on.nextState.deferredFocusQueue.length, 1);
});

test('r55 F3 deferred: stale focus queue expires instead of popping hours later', () => {
  const now = 3000000;
  let r = sm.ingestEvent(sm.createStatusState(),
    { id: 'e3', type: 'focus.end', title: 'done' }, now, { focusMode: true });
  assert.equal(r.nextState.deferredFocusQueue.length, 1);
  const off = sm.onEnvChange(r.nextState, { focusMode: true }, { focusMode: false }, now + 1000);
  const late = now + 8 * 3600 * 1000;
  const tick = sm.tickStatus(off.nextState, 100, late, { focusMode: false });
  assert.equal(tick.nextState.activeBubble, null);
  assert.equal(tick.nextState.queue.length, 0);
  // Fresh deferred still releases.
  const off2 = sm.onEnvChange(r.nextState, { focusMode: true }, { focusMode: false }, now + 1000);
  const tick2 = sm.tickStatus(off2.nextState, 100, now + 1000 + sm.CONFIG.FOCUS_RELEASE_DELAY_MS + 1, { focusMode: false });
  assert.ok(tick2.nextState.activeBubble || tick2.nextState.queue.length > 0);
});

test('r55 D2 disclosure: marked only after showing, quiet defers', () => {
  const e = read('web/engine/pet-engine.js');
  const fn = e.slice(e.indexOf('function maybeGlobalInputDisclosure'));
  const body = fn.slice(0, 900);
  assert.ok(body.indexOf("say('我会数你打字") < body.indexOf("storage.set('globalInputDisclosed', true)"),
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
    quietMode: false, petState: 'idle', duoActive: false,
    mischiefActive: false, typingRecently: false
  }, over || {});
}

test('r55 I1 hot-update: quiet/nap/performance/typing block auto-reload', () => {
  for (const over of [{ quietMode: true }, { petState: 'nap' },
    { duoActive: true }, { mischiefActive: true }, { typingRecently: true }]) {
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
