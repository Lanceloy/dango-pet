'use strict';
// R56 performance (R53 audit H1/H4/H5): cursor wake gating, frame
// tiers, i18n incremental sweep. Quantified on this machine with a
// 2551-node fake DOM: one-node mutation 1.358ms -> 0.011ms;
// far-cursor wakes 62.5/s -> 0 unless gaze/follow/interaction.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const i18n = require('../web/engine/i18n.js');

test('r56 H1 wake gating: poll wakes only for follow/drag/aim/gesture', () => {
  const e = read('web/engine/pet-engine.js');
  const poll = e.slice(e.indexOf('onCursorPosition((payload)'));
  const body = poll.slice(0, 2600);
  assert.match(body, /R56 H1/);
  assert.match(body, /if \(followCursorEnabled \|\| pet\.isDragging \|\| pet\.isLifted \|\|/);
  // Click-through sync stays ungated (R42).
  assert.match(body, /syncMouseIgnoreFromPoint\(point\.x, point\.y\)/);
  // Gaze wake still lives in handleCursorSample.
  assert.match(e, /wakeR = director\.config\.gazeRadius \+ 24/);
});

test('r56 H4 frame tiers: idle 100ms, slow motion 33ms, fast FX 60fps', () => {
  const e = read('web/engine/pet-engine.js');
  const fn = e.slice(e.indexOf('function getTargetFrameIntervalMs'));
  const body = fn.slice(0, 4200);
  // R84: decision moved to pure perfBudget.decideFrameIntervalMs;
  // engine snapshots the same signals (blink/walk/drag/...).
  assert.match(body, /blink01: pet\.blink01,/);
  assert.match(body, /slowParticles: hasSlowParticles,/);
  assert.match(body, /state: pet\.state/);
  assert.match(body, /perfBudget\.decideFrameIntervalMs\(\{/);
  // Fast paths unchanged.
  assert.match(body, /dragging: pet\.isDragging,/);
  assert.ok(!body.includes('lightningBolts'), 'thunderbolt fast path deleted');
  const decide = require('../web/engine/perf-budget.js').decideFrameIntervalMs;
  assert.equal(decide({ state: 'walk' }), 33);
  assert.equal(decide({ state: 'idle', blink01: 0.5 }), 33);
  assert.equal(decide({ state: 'idle', dragging: true }), 0);
  const budget = require('../web/engine/perf-budget.js');
  assert.equal(budget.FRAME_INTERVAL_MS.idle, 100);
  assert.equal(budget.FRAME_INTERVAL_MS.slow, 33);
  assert.equal(budget.FRAME_INTERVAL_MS.calm, 66);
});

function fakeDom() {
  const textNode = (v) => ({ nodeType: 3, nodeValue: v, parentElement: null });
  const el = (tag, kids) => {
    const e = { nodeType: 1, tagName: tag, childNodes: kids || [], parentElement: null,
      hasAttribute: () => false, getAttribute: () => null, setAttribute() {},
      contains(n) { return this.childNodes.some((k) => k === n || (k.contains && k.contains(n))); } };
    e.childNodes.forEach((k) => { k.parentElement = e; });
    return e;
  };
  const a = textNode('专注巡逻');
  const b = textNode('专注巡逻');
  const rootEl = el('DIV', [el('DIV', [a]), el('DIV', [b])]);
  const doc = { body: el('BODY', [rootEl]), documentElement: {}, title: '',
    querySelector: (s) => (s === '#toolbox-panel' ? rootEl : null),
    getElementById: () => null };
  rootEl.parentElement = doc.body;
  return { doc, a, b, rootEl };
}

test('r56 H5 i18n incremental: sweepNodes translates only the mutated node', () => {
  const { doc, a, b } = fakeDom();
  const tr = i18n.createDomTranslator(doc, { en: { dict: { '专注巡逻': 'Focus patrol' }, patterns: [] } });
  tr.setLocale('en');
  assert.equal(a.nodeValue, 'Focus patrol');
  a.nodeValue = '专注巡逻';
  b.nodeValue = '专注巡逻';
  tr.sweepNodes([a]);
  assert.equal(a.nodeValue, 'Focus patrol', 'mutated node translated');
  assert.equal(b.nodeValue, '专注巡逻', 'untouched subtree not walked');
  // Full sweep still covers everything (locale switch path).
  tr.sweep();
  assert.equal(b.nodeValue, 'Focus patrol');
  const src = read('web/engine/i18n.js');
  assert.match(src, /new MutationObserver\(function \(records\)/);
  assert.match(src, /rec\.addedNodes/);
});
