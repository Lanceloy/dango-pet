'use strict';
// R49 Cat-Cursor 化 (Lance 2026-12-28): toolbox still too complex,
// "没有人想要这么多操作" — default screen is only the pet, reactions
// come from global input instead of pet operation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const input = require('../web/engine/input-events.js');

test('r49 input: key events carry no identity (privacy contract)', () => {
  const ev = input.sanitize({ type: 'key', keycode: 65, key: 'a', char: 'a', at: 1000 });
  assert.deepEqual(Object.keys(ev).sort(), ['at', 'type']);
  assert.equal(input.sanitize({ type: 'screenshot' }), null);
  assert.equal(input.sanitize(null), null);
});

test('r49 input: rhythm tiers from counts only', () => {
  const r = input.createRhythm({ windowMs: 3000 });
  assert.equal(r.tier(0), 'idle');
  for (let i = 0; i < 6; i++) r.note(i * 400);
  assert.equal(r.tier(2000), 'typing');
  for (let i = 0; i < 12; i++) r.note(2100 + i * 60);
  assert.ok(['fast', 'frantic'].includes(r.tier(2900)));
  assert.equal(r.tier(20000), 'idle'); // forgotten within seconds
});

test('r49 input: reaction vocabulary + quiet suppression', () => {
  assert.equal(input.reactionFor({ type: 'mouse-down', button: 'left' }), 'paw-left');
  assert.equal(input.reactionFor({ type: 'mouse-down', button: 'right' }), 'paw-right');
  assert.equal(input.reactionFor({ type: 'wheel', delta: 1 }), 'wheel-down');
  assert.equal(input.reactionFor({ type: 'key' }, { rhythmTier: 'frantic' }), 'type-frantic');
  assert.equal(input.reactionFor({ type: 'key' }, { quiet: true }), null);
  assert.equal(input.reactionFor({ type: 'key' }, { napping: true }), null);
});

test('r49 input: bus sanitizes and isolates bad listeners', () => {
  const bus = input.createBus();
  const seen = [];
  bus.on(() => { throw new Error('boom'); });
  bus.on((ev) => seen.push(ev.type));
  bus.emit({ type: 'key', keycode: 66, at: 5000 });
  bus.emit({ type: 'nope' });
  assert.deepEqual(seen, ['key']);
});

test('r49 minimal: pill hidden by default, opt-in pref only', () => {
  assert.match(read('web/index.html'), /id="toolbox-pill" class="pill-hidden"/);
  assert.match(read('web/css/style.css'), /#toolbox-pill\.pill-hidden \{ display: none !important; \}/);
  assert.match(read('web/app.js'), /storage\.get\('showToolboxPill', false\)/);
});

test('r57 minimal: onboarding is one sentence', () => {
  const engine = read('web/engine/pet-engine.js');
  const steps = engine.match(/ONBOARDING_STEPS = \[([\s\S]*?)\];/)[1];
  assert.equal((steps.match(/id: '/g) || []).length, 1);
  assert.ok(!steps.includes('工具箱'));
});
