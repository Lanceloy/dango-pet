'use strict';
// R60 default tier table (roadmap G2): default = finished product.
// on: hook reactions / volume reaction / gaze / dodge / idle grading
// one-click: sound / follow / quiet (off, one obvious toggle)
// deep: town / telegraph / post office / atlas / mischief (off)
// Volume reaction default-ON rides the observe-only hook and must
// never swallow system volume keys (RegisterHotKey path retired).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const defaults = require('../web/engine/default-prefs.js');
const { sanitizeHookEvent, VOLUME_KEYCODES } = require('../global-input-hook.js');

function freshGet(store) {
  return (k, d) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : d);
}

test('r60 fresh save: tier defaults exactly (on/one-click/deep)', () => {
  const p = defaults.resolvePrefs(freshGet({}));
  // default ON — zero-operation reactions
  assert.equal(p.globalInputEnabled, true);
  assert.equal(p.volumeReactEnabled, true, 'volume reaction default ON via hook');
  assert.equal(p.showShadow, true);
  assert.equal(p.dayNightEnabled, true);
  assert.equal(p.autoHotUpdate, true);
  // one-click — default OFF
  assert.equal(p.quietMode, false);
  assert.equal(p.followCursorEnabled, false);
  assert.equal(p.hourlyChimeEnabled, false);
  assert.equal(p.showToolboxPill, false, 'default entry is right-click only');
  // table completeness: every roadmap item has a tier
  const tierOf = (k) => defaults.BY_KEY[k] && defaults.BY_KEY[k].tier;
  for (const k of ['globalInputEnabled', 'volumeReactEnabled', 'gaze', 'dodge', 'idleGrading']) {
    assert.equal(tierOf(k), 'on', k);
  }
  for (const k of ['sfx.v1.enabled', 'followCursorEnabled', 'quietMode']) {
    assert.equal(tierOf(k), 'one-click', k);
  }
  for (const k of ['town', 'statusHook.httpEnabled', 'post-office', 'atlas', 'mischief.intensity']) {
    assert.equal(tierOf(k), 'deep', k);
  }
});

test('r60 migration: stored settings always win, nothing rewritten', () => {
  // Old save with explicit choices (incl. volume explicitly off under
  // the old swallow-risk opt-in) keeps every one of them.
  const old = {
    globalInputEnabled: false, volumeReactEnabled: false,
    quietMode: true, followCursorEnabled: true, hourlyChimeEnabled: true,
    showShadow: false, dayNightEnabled: false, autoHotUpdate: false,
    showToolboxPill: true
  };
  assert.deepEqual(defaults.resolvePrefs(freshGet(old)), old);
  // Old save that never touched the flipped default: absent key
  // takes the new tier default (that is the point of the flip),
  // while its other explicit settings survive untouched.
  const untouched = { quietMode: true, scale: 1.25 };
  const p = defaults.resolvePrefs(freshGet(untouched));
  assert.equal(p.volumeReactEnabled, true);
  assert.equal(p.quietMode, true);
  // Historical coerce semantics preserved for junk values.
  assert.equal(defaults.resolvePrefs(freshGet({ globalInputEnabled: 0 })).globalInputEnabled, true,
    'default-on prefs: only explicit false is off');
  assert.equal(defaults.resolvePrefs(freshGet({ quietMode: 1 })).quietMode, true);
});

test('r60 owners: sound/mischief/telegraph defaults match the table', () => {
  // audio resolveSettings is internal; lock its documented default.
  const audioSrc = read('web/engine/audio.js');
  assert.match(audioSrc, /return \{ enabled: false, volume: DEFAULT_VOLUME \}; \/\/ R20 default off/);
  const mischief = require('../web/engine/mischief-engine.js');
  const st = mischief.createMischiefDirector
    ? mischief.createMischiefDirector({}).getState()
    : null;
  if (st) assert.equal(st.intensity, 'off', 'mischief default off maintained');
  else assert.match(read('web/engine/mischief-engine.js'), /intensity: 'off'/);
  assert.match(read('main.js'), /httpEnabled: false/, 'telegraph HTTP default off');
});

test('r60 volume path: hook observes volume keys, identifies nothing else', () => {
  assert.deepEqual({ ...VOLUME_KEYCODES },
    { 57376: 'mute', 57390: 'down', 57392: 'up' },
    'libuiohook VC_VOLUME_MUTE/DOWN/UP');
  assert.deepEqual(sanitizeHookEvent('keydown', { keycode: 0xE030 }, 7),
    { type: 'volume', at: 7, kind: 'up' });
  assert.deepEqual(sanitizeHookEvent('keydown', { keycode: 0xE02E }, 8),
    { type: 'volume', at: 8, kind: 'down' });
  assert.deepEqual(sanitizeHookEvent('keydown', { keycode: 0xE020 }, 9),
    { type: 'volume', at: 9, kind: 'mute' });
  // Every other key stays timestamp-only, modifiers dropped.
  assert.deepEqual(sanitizeHookEvent('keydown', { keycode: 30, altKey: true }, 10),
    { type: 'key', at: 10 });
  assert.deepEqual(sanitizeHookEvent('keydown', {}, 11), { type: 'key', at: 11 });
});

test('r60 volume path: no RegisterHotKey swallow anywhere in shell/preload/engine', () => {
  for (const f of ['main.js', 'preload.js', 'web/engine/pet-engine.js']) {
    const src = read(f);
    assert.ok(!src.includes('set-volume-keys-enabled'), f);
    assert.ok(!src.includes('setVolumeKeysEnabled'), f);
    assert.ok(!/globalShortcut\.register\(['"](VolumeUp|VolumeDown|VolumeMute)/.test(src), f);
    assert.ok(!src.includes("accel: 'VolumeUp'"), f);
  }
  // preload re-sanitizes volume to kind only
  assert.match(read('preload.js'), /ev\.type === 'volume'.*kind: \['up', 'down', 'mute'\]/s);
  // engine: reaction gated by pref + quiet/nap, SFX linkage only
  // when sound already on (volume-up must not enable sound)
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /raw\.type === 'volume'/);
  assert.match(engine, /audio\.getSettings\(\)\.enabled/);
  assert.match(engine, /if \(quietMode \|\| pet\.state === 'nap'\) return;/);
  assert.match(engine, /defaultPrefs\.resolvePrefs/);
});

test('r60 entry: right-click 4 items, toolbox is one deep link to settings', () => {
  const menu = read('web/engine/menu-bubble.js');
  assert.match(menu, /activateTab\('wardrobe'\)/);
  assert.match(menu, /toggleToolbox\('wardrobe'\)/);
  const app = read('web/app.js');
  assert.match(app, /const toggleToolbox = \(tabId\)/);
  assert.match(app, /onToggleToolbox\(\(\) => toggleToolbox\('wardrobe'\)\)/);
  // follow promoted to settings first screen (one-click tier),
  // still default off; volume toggle shows default-on copy
  const w = read('web/tools/wardrobe.js');
  const first = w.slice(0, w.indexOf('id="wardrobe-advanced"'));
  for (const id of ['btn-pref-quiet', 'btn-pref-sfx', 'btn-pref-follow']) {
    assert.ok(first.includes(id), id + ' one-click on first screen');
  }
  assert.match(w, /音量键反应: 开/);
  assert.ok(!w.includes('注册失败'), 'no registration failure state any more');
  // index loads the tier table before the engine
  const idx = read('web/index.html');
  assert.ok(idx.indexOf('engine/default-prefs.js') > 0);
  assert.ok(idx.indexOf('engine/default-prefs.js') < idx.indexOf('engine/pet-engine.js'));
});
