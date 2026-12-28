'use strict';
// R50 global input hook (Lance 2026-12-28 approved: introduce the
// hook, ON by default). Privacy contract: key identity never leaves
// global-input-hook.js; load failure degrades hookless with a reason.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const { createGlobalInputHook, sanitizeHookEvent } = require('../global-input-hook.js');

function fakeHook() {
  const listeners = {};
  return {
    started: 0,
    stopped: 0,
    on(ev, fn) { listeners[ev] = fn; },
    start() { this.started++; },
    stop() { this.stopped++; },
    fire(ev, raw) { if (listeners[ev]) listeners[ev](raw); },
    bound: () => Object.keys(listeners).sort()
  };
}

test('r50 sanitize: keycode/modifiers never forwarded', () => {
  const ev = sanitizeHookEvent('keydown', { keycode: 30, altKey: true, ctrlKey: true }, 1234);
  assert.deepEqual(ev, { type: 'key', at: 1234 });
  assert.deepEqual(sanitizeHookEvent('mousedown', { button: 2, x: 9, y: 9 }, 5),
    { type: 'mouse-down', at: 5, button: 'right' });
  assert.deepEqual(sanitizeHookEvent('wheel', { rotation: -3, x: 1, y: 2 }, 6),
    { type: 'wheel', at: 6, delta: -1 });
  assert.equal(sanitizeHookEvent('wheel', { rotation: 0 }, 6), null);
  assert.equal(sanitizeHookEvent('mousemove', { x: 1, y: 2 }, 6), null);
});

test('r50 hook: start forwards sanitized events, stop halts', () => {
  const fake = fakeHook();
  const seen = [];
  let now = 1000;
  const hook = createGlobalInputHook({
    loadHook: () => fake,
    onEvent: (ev) => seen.push(ev),
    now: () => now
  });
  const st = hook.start();
  assert.equal(st.available, true);
  assert.equal(st.running, true);
  assert.deepEqual(fake.bound(), ['keydown', 'mousedown', 'wheel']); // no mousemove
  fake.fire('keydown', { keycode: 30, shiftKey: true });
  fake.fire('mousedown', { button: 1, x: 100, y: 200 });
  assert.deepEqual(seen, [
    { type: 'key', at: 1000 },
    { type: 'mouse-down', at: 1000, button: 'left' }
  ]);
  hook.stop();
  assert.equal(fake.stopped, 1);
  fake.fire('keydown', { keycode: 31 });
  assert.equal(seen.length, 2); // halted
});

test('r50 hook: wheel throttled to 80ms', () => {
  const fake = fakeHook();
  const seen = [];
  let now = 0;
  const hook = createGlobalInputHook({
    loadHook: () => fake,
    onEvent: (ev) => seen.push(ev),
    now: () => now
  });
  hook.start();
  fake.fire('wheel', { rotation: 1 });
  now = 40; fake.fire('wheel', { rotation: 1 });
  now = 90; fake.fire('wheel', { rotation: -1 });
  assert.deepEqual(seen.map((e) => e.delta), [1, -1]);
});

test('r50 hook: native load failure degrades with reason, never throws', () => {
  const hook = createGlobalInputHook({
    loadHook: () => { throw new Error('libXtst.so.6 missing'); },
    onEvent: () => { throw new Error('must not fire'); }
  });
  const st = hook.start();
  assert.equal(st.available, false);
  assert.equal(st.running, false);
  assert.match(st.error, /libXtst/);
  assert.equal(hook.stop().running, false);
});

test('r50 wiring: default ON, disclosure, suppression, settings row', () => {
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /storage\.get\('globalInputEnabled', true\) !== false/);
  assert.match(engine, /globalInputDisclosed/);
  assert.match(read('web/engine/first-run.js'), /永不读你按了哪个键/); // R83 copy lives in first-run table
  assert.match(engine, /napping: pet\.state === 'nap'/);
  assert.match(engine, /quiet: quietMode/);
  const main = read('main.js');
  assert.match(main, /let globalInputDesired = true/);
  assert.match(main, /set-global-input-enabled/);
  assert.match(main, /globalInput: true/);
  assert.match(main, /globalInputHook\.stop\(\)/);
  const preload = read('preload.js');
  assert.match(preload, /onGlobalInput/);
  assert.ok(!/ev\.keycode|raw\.keycode/.test(preload));
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /btn-pref-globalinput/);
  assert.match(wardrobe, /全局输入反应: 不可用/);
});

test('r50 director: input.reaction never wakes nap, quiet suppresses', () => {
  const director = read('web/engine/action-director.js');
  assert.match(director, /case 'input\.reaction':/);
  assert.match(director, /internal\.napPhase !== 'awake'/);
  assert.match(director, /'input-tap': makeReactionDefs/);
  // Focus mode must not suppress typing reaction (working is the point).
  assert.ok(!/FOCUS_SUPPRESSED_REACTIONS = new Set\(\[[^\]]*'input-tap'/.test(director));
});

test('r50 packaging: asarUnpack native, module in files, privacy disclosed', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('global-input-hook.js'));
  assert.ok(pkg.build.files.includes('node_modules/uiohook-napi/**'));
  assert.deepEqual(pkg.build.asarUnpack, ['node_modules/uiohook-napi/prebuilds/**/*.node']);
  assert.equal(pkg.dependencies['uiohook-napi'], '^1.5.5');
  assert.match(read('docs/privacy.html'), /全局输入反应默认开启/);
  assert.match(read('docs/privacy.html'), /永不读取你按了哪个键/);
});
