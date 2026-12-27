'use strict';
// R42 emergency fix: Lance real-machine report 2026-12-27 — toolbox
// button/panel/pet right-click all dead, only tray could open the
// panel. Root cause: R32 moved `updateBanner` into hot-update.js but
// pet-engine's isInteractivePoint still referenced the bare name, so
// every mousemove sync threw ReferenceError and the transparent
// window stayed in click-through forever. Defences added: banner
// looked up by id, click-through sync driven by cursor polling
// (forwarded mousemove is unreliable on Windows), heartbeat resend,
// shell->renderer ignore-state notification, app.js banner paths
// routed through the engine cache, storybook-finish CPU cut.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('r42: no bare updateBanner reference in pet-engine (R32 extraction residue)', () => {
  const engine = read('web/engine/pet-engine.js');
  // Strip comments, then the identifier must not appear at all: the
  // banner element is owned by hot-update.js and looked up by id.
  const code = engine.replace(/\/\/[^\n]*/g, '');
  assert.ok(!/\bupdateBanner\b/.test(code),
    'bare updateBanner in pet-engine throws ReferenceError in isInteractivePoint');
  assert.match(engine, /'update-banner'/); // R43: via INTERACTIVE_UI_IDS lookup by id
});

test('r42: click-through sync is driven by cursor polling, not only forwarded mousemove', () => {
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /function isInteractivePoint\(mx, my\)/);
  assert.match(engine, /function syncMouseIgnoreFromPoint\(mx, my\)/);
  const poll = engine.slice(engine.indexOf('onCursorPosition'));
  assert.match(poll.slice(0, 2000), /syncMouseIgnoreFromPoint\(point\.x, point\.y\)/);
});

test('r42: ignore cache cannot silently desync (heartbeat + shell notification)', () => {
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /IGNORE_HEARTBEAT_MS/);
  assert.match(engine, /now - electronIgnoreSentAt > IGNORE_HEARTBEAT_MS/);
  assert.match(engine, /onIgnoreMouseState/);
  const main = read('main.js');
  assert.match(main, /webContents\.send\('ignore-mouse-state', next\)/);
  const preload = read('preload.js');
  assert.match(preload, /onIgnoreMouseState/);
  assert.match(preload, /ipcRenderer\.on\('ignore-mouse-state'/);
});

test('r42: app.js banner paths route through engine ignore cache', () => {
  const app = read('web/app.js');
  assert.match(app, /engineApi\.setIgnoreMouse\(true\)/);
  assert.match(app, /engineApi\.setIgnoreMouse\(false\)/);
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /setIgnoreMouse: \(flag\) => setElectronIgnoreMouse\(flag, true\)/);
});

test('r42: storybook finish per-frame cost cut (stamp rings + wash cache)', () => {
  const finish = read('web/engine/storybook-finish.js');
  assert.match(finish, /radius <= 3\.5 \? 8 : SPEC\.dilationSteps/);
  assert.match(finish, /radius <= 3\.5 \? 1 : 2/);
  assert.match(finish, /function washCanvas\(w, h, longSide\)/);
  assert.match(finish, /washCache/);
});
