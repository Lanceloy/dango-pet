'use strict';
// R57 UX minimal round 2 + R65: right-click 4 items, one-sentence
// guide, tab bar hidden, settings first screen <=6 decisions,
// ambient bubble budget <=1/10min. Game layer deleted, not hidden.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const { createMenuBubble } = require('../web/engine/menu-bubble.js');

function fakeEl() {
  const el = {
    children: [], dataset: {}, style: {}, className: '',
    _text: '',
    get textContent() { return this._text; },
    set textContent(v) { this._text = v; if (v === '') this.children = []; },
    classList: {
      _s: new Set(['hidden']),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); }, toggle() {}
    },
    setAttribute() {}, appendChild(c) { this.children.push(c); return c; },
    querySelectorAll() { return this.children.filter((c) => c.dataset.action || c.dataset.custom); },
    contains() { return false; }, focus() {}
  };
  return el;
}
function makeHost(over) {
  const bubbleEl = fakeEl(); bubbleEl.classList._s.clear();
  const ctxMenu = fakeEl();
  const panel = fakeEl();
  const host = Object.assign({
    bubbleEl, ctxMenu, panel, pillBtn: fakeEl(),
    document: { createElement: () => fakeEl(), body: fakeEl() },
    window: {}, quietMode: false, getSpriteSize: () => 160,
    pet: { x: 800, y: 800, state: 'idle' }, W: 1600, H: 900,
    activeChar: { customActions: [{ id: 'wave', label: '挥手' }] },
    followCursorEnabled: false,
    isElectron: true
  }, over || {});
  return { host, bubbleEl, ctxMenu, panel };
}

test('r57 menu: exactly feed/quiet/settings/quit', () => {
  const { host } = makeHost();
  const mb = createMenuBubble(host);
  mb.buildContextMenu();
  assert.deepEqual(mb.getCtxMenuItems().map((el) => el.dataset.action),
    ['feed-apple', 'quiet', 'toolbox', 'quit']);
});

test('r57 bubble budget: ambient <=1/10min, forceShow and panel-open bypass', () => {
  const { host, bubbleEl, panel } = makeHost();
  const mb = createMenuBubble(host);
  mb.say('第一句', 1000);
  assert.equal(bubbleEl.textContent, '第一句');
  mb.say('第二句', 1000);
  assert.equal(bubbleEl.textContent, '第一句', 'ambient budget holds');
  mb.say('用户反馈', 1000, true);
  assert.equal(bubbleEl.textContent, '用户反馈', 'forceShow bypasses');
  panel.classList.remove('hidden');
  mb.say('工具箱里的话', 1000);
  assert.equal(bubbleEl.textContent, '工具箱里的话', 'panel open bypasses');
  mb.clearBubbleTimer();
  assert.match(read('web/engine/menu-bubble.js'), /AMBIENT_BUBBLE_BUDGET_MS = 10 \* 60 \* 1000/);
});

test('r57 guide is one sentence, ceremony deleted', () => {
  assert.ok(!fs.existsSync(path.join(root, 'web/tools/guide-ui.js')), 'guide-ui deleted');
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /我是团子，右键找我，平时不用管我/);
  assert.ok(!engine.includes('新手引导 ${done.size}'), 'no guide counter');
  assert.ok(!engine.includes('新手引导完成'), 'no congrats bubble');
});

test('r57 tabs: search/pin/chips/more gone, deep links retained', () => {
  const reg = read('web/tools/registry.js');
  for (const gone of ['tab-search-input', 'tab-pin-btn', 'tab-frequent-chip', 'tab-more-btn', 'CORE_TAB_IDS']) {
    assert.ok(!reg.includes(gone), gone + ' cut');
  }
  assert.match(reg, /tabEntries\.forEach\(\(entry\) => \{\s*\n\s*entry\.btn\.classList\.remove\('hidden'\)/);
  assert.match(reg, /activateTab\(id\)/);
});

test('r57 settings first screen: <=6 rows before the advanced fold', () => {
  const w = read('web/tools/wardrobe.js');
  const adv = w.indexOf('id="wardrobe-advanced"');
  assert.ok(adv > 0, 'advanced fold exists');
  const first = w.slice(0, adv);
  // R65: character / size / quiet+sound+follow+language = 6 decisions.
  // Accessories moved into the advanced fold.
  for (const id of ['char-list', 'scale-row', 'btn-pref-quiet', 'btn-pref-sfx', 'btn-pref-follow', 'btn-pref-lang']) {
    assert.ok(first.includes(id), id + ' on first screen');
  }
  assert.ok(!first.includes('id="acc-grid"'), 'accessory wall not on first screen');
  for (const id of ['id="acc-grid"',
    'btn-pref-globalinput', 'settings-search-mount']) {
    assert.ok(!first.includes(id), id + ' in advanced fold');
    assert.ok(w.includes(id), id + ' retained, not deleted');
  }
  assert.ok(!w.includes('skill-section'), 'thunderbolt skill section deleted');
  assert.ok(!w.includes('license-box'), 'Pro license box deleted');
  assert.ok(!w.includes('bond-section'), 'bond display deleted');
});
