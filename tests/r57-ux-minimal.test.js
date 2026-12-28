'use strict';
// R57 UX minimal round 2 (R52 audit): right-click 4 items, ceremony
// never auto-pops + one-sentence guide, tab meta-UI cut, settings
// first screen <=6 rows, ambient bubble budget <=1/10min.
// Functions/data are deep-hidden, not deleted.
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
    window: {}, quietMode: false, statusBubbleEventId: null,
    statusInteraction() {}, getSpriteSize: () => 160,
    pet: { x: 800, y: 800, state: 'idle' }, W: 1600, H: 900,
    activeChar: { customActions: [{ id: 'wave', label: '挥手' }] },
    duoDirector: { getState: () => ({ active: false }) },
    duoResolveChar() {}, duoChar: null,
    followCursorEnabled: false,
    mischiefDirector: { getState: () => ({ intensity: 'off', active: false }) },
    isElectron: true
  }, over || {});
  return { host, bubbleEl, ctxMenu, panel };
}

test('r57 menu: exactly feed/quiet/settings/quit (+mischief stop when active)', () => {
  const { host } = makeHost();
  const mb = createMenuBubble(host);
  mb.buildContextMenu();
  assert.deepEqual(mb.getCtxMenuItems().map((el) => el.dataset.action),
    ['feed-apple', 'quiet', 'toolbox', 'quit']);
  host.mischiefDirector = { getState: () => ({ intensity: 'light', active: true }) };
  mb.buildContextMenu();
  assert.deepEqual(mb.getCtxMenuItems().map((el) => el.dataset.action),
    ['feed-apple', 'quiet', 'mischief-stop', 'toolbox', 'quit']);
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

test('r57 ceremony: never auto-pops, replay retained, guide is one sentence', () => {
  const guide = read('web/tools/guide-ui.js');
  const fn = guide.slice(guide.indexOf('function maybeAutoStart'));
  assert.match(fn.slice(0, 300), /return false;/);
  assert.match(guide, /startCeremony/); // help replay path intact
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /我是团子，右键找我，平时不用管我/);
  assert.ok(!engine.includes('新手引导 ${done.size}'), 'no guide counter');
  assert.ok(!engine.includes('新手引导完成'), 'no congrats bubble');
});

test('r57 tabs: search/pin/chips/more gone, all tabs flat, data retained', () => {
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
  // Rows: role / accessories / size / quiet+sound+follow+language
  // (R60 one-click tier promoted follow; toggles wrap to 2 rows,
  // total still <=6) / fold.
  for (const id of ['char-list', 'acc-grid', 'scale-row', 'btn-pref-quiet', 'btn-pref-sfx', 'btn-pref-follow', 'btn-pref-lang']) {
    assert.ok(first.includes(id), id + ' on first screen');
  }
  for (const id of ['bond-section', 'skill-section',
    'btn-pref-globalinput', 'settings-search-mount', 'license-box']) {
    assert.ok(!first.includes(id), id + ' deep-hidden');
    assert.ok(w.includes(id), id + ' retained, not deleted');
  }
});
