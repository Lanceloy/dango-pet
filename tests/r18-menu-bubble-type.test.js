'use strict';
// R18: pet-engine god-file next cut (context menu + speech bubble DOM ->
// menu-bubble.js, verbatim move with live host getters) + 11px type floor
// (every sub-11px font-size raised to the --fs-caption token).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { createMenuBubble } = require('../web/engine/menu-bubble.js');

// ---------- minimal fake DOM ----------
class El {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.attrs = {};
    this._className = '';
    this._text = '';
    this.parent = null;
    this.focused = 0;
    this.offsetWidth = 180;
    this.offsetHeight = 310;
    const self = this;
    this.classList = {
      add(c) { const s = new Set(self._className.split(/\s+/).filter(Boolean)); s.add(c); self._className = [...s].join(' '); },
      remove(c) { const s = new Set(self._className.split(/\s+/).filter(Boolean)); s.delete(c); self._className = [...s].join(' '); },
      contains(c) { return self._className.split(/\s+/).includes(c); },
      toggle(c, force) { if (force) this.add(c); else this.remove(c); }
    };
  }
  get className() { return this._className; }
  set className(v) { this._className = String(v || ''); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this._text = String(v == null ? '' : v); this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  contains(el) { let n = el; while (n) { if (n === this) return true; n = n.parent; } return false; }
  querySelectorAll(sel) {
    const out = [];
    const walk = (el) => { for (const c of el.children) { if (c.attrs.role === 'menuitem') out.push(c); walk(c); } };
    if (sel === '[role="menuitem"]') walk(this);
    return out;
  }
  closest(sel) {
    let n = this;
    while (n) {
      if (sel === '.ctx-item' && n.classList.contains('ctx-item')) return n;
      if (sel === '[role="menuitem"]' && n.attrs.role === 'menuitem') return n;
      if (sel === '.hidden' && n.classList.contains('hidden')) return n;
      n = n.parent;
    }
    return null;
  }
  focus() { this.focused += 1; if (this._doc) this._doc.activeElement = this; }
}

function makeHost(overrides) {
  const calls = [];
  const rec = (name) => (...args) => { calls.push([name, ...args]); };
  const doc = {
    body: new El('body'),
    documentElement: new El('html'),
    activeElement: null,
    createElement(tag) { const el = new El(tag); el._doc = doc; return el; },
    getElementById() { return null; }
  };
  doc.body._doc = doc;
  const bubbleEl = new El('div'); bubbleEl._doc = doc;
  const ctxMenu = new El('div'); ctxMenu._doc = doc; ctxMenu.className = 'hidden';
  const pillBtn = new El('button'); pillBtn._doc = doc;
  const panel = new El('div'); panel._doc = doc; panel.className = 'hidden';
  doc.body.appendChild(ctxMenu); doc.body.appendChild(pillBtn); doc.body.appendChild(panel);
  const host = {
    document: doc,
    window: { PetApp: {}, desktopPet: { quitApp: rec('quitApp') } },
    bubbleEl, ctxMenu, pillBtn, panel,
    isElectron: true,
    W: 1600, H: 900,
    pet: { x: 800, y: 860, state: 'idle' },
    api: { setQuietMode: rec('setQuietMode'), setFollowCursorEnabled: rec('setFollowCursorEnabled') },
    activeChar: { customActions: [{ id: 'wave', label: '<img src=x onerror=alert(1)>' }] },
    quietMode: false,
    followCursorEnabled: false,
    townSnap: { wallet: { stars: 42 }, state: { mood: 70.4, energy: 55.6 }, bondLevel: 2, bondTitle: '老友' },
    duoDirector: { getState: () => ({ active: false }) },
    duoChar: { name: '橘子·搭档' },
    mischiefDirector: { getState: () => ({ intensity: 'light', active: false }) },
    statusBubbleEventId: null,
    getSpriteSize: () => 160,
    getActiveLines: () => ({ wake: '醒啦', nap: '晚安' }),
    spawnFood: rec('spawnFood'),
    triggerAction: rec('triggerAction'),
    startSpatial: rec('startSpatial'),
    startNap: rec('startNap'),
    wakeFromNap: rec('wakeFromNap'),
    duoResolveChar: rec('duoResolveChar'),
    getDuoSnapshot: () => ({ active: false, askedMode: true }),
    duoSummon: rec('duoSummon'),
    duoDismiss: rec('duoDismiss'),
    mischiefStopAll: rec('mischiefStopAll'),
    statusInteraction: rec('statusInteraction'),
    completeOnboardingStep: rec('completeOnboardingStep'),
    generateShareCard: rec('generateShareCard'),
    resetPetPosition: rec('resetPetPosition')
  };
  Object.assign(host, overrides || {});
  return { host, calls, doc, bubbleEl, ctxMenu, pillBtn, panel };
}

const itemByAction = (mb, action) =>
  mb.getCtxMenuItems().find((el) => el.dataset.action === action);

// ---------- bubble ----------
test('r18 bubble: say shows, quiet gate, status slot, timer hides', async () => {
  const { host, calls, bubbleEl } = makeHost();
  const mb = createMenuBubble(host);
  mb.say('你好', 5);
  assert.equal(bubbleEl.textContent, '你好');
  assert.ok(bubbleEl.classList.contains('visible'));
  assert.match(bubbleEl.style.transform, /translate3d\(800px, 714px, 0\)/);
  await new Promise((r) => setTimeout(r, 25));
  assert.ok(!bubbleEl.classList.contains('visible'), 'timer hides bubble');

  host.quietMode = true;
  mb.say('安静时不说', 1000);
  assert.ok(!bubbleEl.classList.contains('visible'), 'quiet gate');
  mb.say('强制反馈', 1000, true);
  assert.equal(bubbleEl.textContent, '强制反馈');

  host.quietMode = false;
  host.statusBubbleEventId = 'ev1';
  mb.say('普通闲聊让行', 1000);
  assert.equal(bubbleEl.textContent, '强制反馈', 'status bubble owns slot');
  mb.say('系统反馈抢占', 1000, true);
  assert.equal(bubbleEl.textContent, '系统反馈抢占');
  assert.deepEqual(calls.filter((c) => c[0] === 'statusInteraction'),
    [['statusInteraction', { type: 'DISMISS' }]]);
  mb.clearBubbleTimer();
});

test('r18 bubble: position clamps to stage and dedupes unchanged frames', () => {
  const { host, bubbleEl } = makeHost();
  const mb = createMenuBubble(host);
  mb.say('边缘', 1000, true);
  host.pet.x = 10; host.pet.y = 100;
  mb.updateBubblePosition(true);
  assert.match(bubbleEl.style.transform, /translate3d\(125px, 70px, 0\)/);
  const before = bubbleEl.style.transform;
  bubbleEl.style.transform = 'sentinel';
  mb.updateBubblePosition(false); // same coords: cache hit, no DOM write
  assert.equal(bubbleEl.style.transform, 'sentinel');
  mb.resetBubblePositionCache();
  mb.updateBubblePosition(false);
  assert.equal(bubbleEl.style.transform, before);
  host.pet.x = 99999;
  mb.updateBubblePosition(true);
  assert.match(bubbleEl.style.transform, /translate3d\(1475px,/);
  mb.clearBubbleTimer();
});

// ---------- menu build ----------
test('r18 menu: build lists feed/custom/duo/spatial/state/town/quit in order', () => {
  const { host, ctxMenu } = makeHost();
  const mb = createMenuBubble(host);
  mb.buildContextMenu();
  const items = mb.getCtxMenuItems();
  const actions = items.map((el) => el.dataset.action || ('custom:' + el.dataset.custom));
  assert.deepEqual(actions, [
    'feed-apple', 'feed-bamboo', 'custom:wave', 'duo-toggle',
    'spatial-climb', 'spatial-sit', 'spatial-weed', 'nap', 'quiet',
    'follow-cursor', 'mischief-stop', 'town-status', 'toolbox',
    'share-card', 'reset', 'quit'
  ]);
  const labels = items.map((el) => el.textContent);
  assert.match(labels[3], /摇铃叫搭档来串门/);
  assert.match(labels[8], /安静勿扰：关/);
  assert.match(labels[11], /小镇 ★42 · 心情70 精力56 亲密Lv\.2/);
  // Hostile custom label stays inert text (textContent only, no children).
  const wave = items[2];
  assert.equal(wave.children.length, 1);
  assert.equal(wave.children[0].children.length, 0);
  assert.equal(wave.textContent, '<img src=x onerror=alert(1)>');
  // Separators are aria-hidden, items are menuitems with roving tabindex.
  const seps = ctxMenu.children.filter((el) => el.className === 'ctx-sep');
  assert.equal(seps.length, 2);
  for (const el of items) {
    assert.equal(el.attrs.role, 'menuitem');
    assert.equal(el.attrs.tabindex, '-1');
  }
  // Live host reads: flipping state changes the next build (getter parity).
  host.quietMode = true;
  host.pet.state = 'nap';
  host.mischiefDirector = { getState: () => ({ intensity: 'off', active: false }) };
  mb.buildContextMenu();
  const labels2 = mb.getCtxMenuItems().map((el) => el.textContent);
  assert.ok(labels2.some((l) => l === '安静勿扰：开'));
  assert.ok(labels2.some((l) => l === '叫醒伙伴'));
  assert.ok(!itemByAction(mb, 'mischief-stop'), 'stop item only when mischief on');
});

test('r18 menu: non-electron build has no quit item', () => {
  const { host } = makeHost({ isElectron: false, duoDirector: null, townSnap: null });
  const mb = createMenuBubble(host);
  mb.buildContextMenu();
  assert.ok(!itemByAction(mb, 'quit'));
  assert.ok(!itemByAction(mb, 'duo-toggle'));
  assert.ok(!itemByAction(mb, 'town-status'));
});

// ---------- menu activation ----------
test('r18 menu: activate dispatches feed/spatial/quiet/nap/custom/quit', () => {
  const { host, calls, ctxMenu } = makeHost();
  const mb = createMenuBubble(host);
  mb.buildContextMenu();
  ctxMenu.classList.remove('hidden');
  mb.activateCtxMenuItem(itemByAction(mb, 'feed-apple'));
  assert.ok(ctxMenu.classList.contains('hidden'), 'activation hides menu');
  assert.deepEqual(calls.at(-1), ['spawnFood', 'apple', 950, 720]); // x=800 not > W/2, food lands +150
  mb.buildContextMenu();
  mb.activateCtxMenuItem(itemByAction(mb, 'spatial-climb'));
  assert.deepEqual(calls.at(-1), ['startSpatial', 'climb', true]);
  mb.buildContextMenu();
  mb.activateCtxMenuItem(itemByAction(mb, 'quiet'));
  assert.deepEqual(calls.at(-1), ['setQuietMode', true]);
  mb.buildContextMenu();
  mb.activateCtxMenuItem(itemByAction(mb, 'nap'));
  assert.deepEqual(calls.at(-1), ['startNap', 180, '晚安', true]);
  mb.buildContextMenu();
  const wave = mb.getCtxMenuItems().find((el) => el.dataset.custom === 'wave');
  mb.activateCtxMenuItem(wave);
  assert.deepEqual(calls.at(-1), ['triggerAction', 'wave', 1.4, 'star', undefined, 'happy']);
  mb.buildContextMenu();
  mb.activateCtxMenuItem(itemByAction(mb, 'mischief-stop'));
  assert.ok(calls.some((c) => c[0] === 'mischiefStopAll'));
  mb.buildContextMenu();
  mb.activateCtxMenuItem(itemByAction(mb, 'quit'));
  assert.deepEqual(calls.at(-1), ['quitApp']);
  mb.activateCtxMenuItem(null); // guard: no throw
});

// ---------- show + keyboard ----------
test('r18 menu: show clamps on-screen, focuses first item, records prev focus', () => {
  const { host, calls, doc, ctxMenu, pillBtn } = makeHost();
  const mb = createMenuBubble(host);
  doc.activeElement = pillBtn;
  mb.showContextMenu(99999, 99999);
  assert.ok(!ctxMenu.classList.contains('hidden'));
  assert.equal(ctxMenu.style.left, (1600 - 180 - 4) + 'px');
  assert.equal(ctxMenu.style.top, (900 - 310 - 4) + 'px');
  assert.equal(mb.getCtxMenuItems()[0].focused, 1);
  assert.deepEqual(calls.at(-1), ['completeOnboardingStep', 'menu', 4000]);
  // Escape restores focus to the element that had it before opening.
  const first = mb.getCtxMenuItems()[0];
  mb.handleCtxMenuKeydown({ key: 'Escape', target: first, preventDefault() {}, stopPropagation() {} });
  assert.ok(ctxMenu.classList.contains('hidden'));
  assert.equal(pillBtn.focused, 1);
});

test('r18 menu: keyboard arrows/home/end/enter/tab navigation', () => {
  const { host, calls, doc, ctxMenu, pillBtn } = makeHost();
  const mb = createMenuBubble(host);
  doc.activeElement = pillBtn;
  mb.showContextMenu(100, 100);
  const items = mb.getCtxMenuItems();
  const key = (k, target) => mb.handleCtxMenuKeydown(
    { key: k, target: target || doc.activeElement, preventDefault() {}, stopPropagation() {} });
  key('ArrowDown', items[0]);
  assert.equal(items[1].focused, 1);
  key('ArrowUp', items[1]);
  assert.equal(items[0].focused, 2);
  key('End', items[0]);
  assert.equal(items.at(-1).focused, 1);
  key('Home', items.at(-1));
  assert.equal(items[0].focused, 3);
  // Enter on feed-apple activates and restores focus to pill.
  const pillBefore = pillBtn.focused;
  key('Enter', items[0]);
  assert.ok(calls.some((c) => c[0] === 'spawnFood'));
  assert.ok(ctxMenu.classList.contains('hidden'));
  assert.equal(pillBtn.focused, pillBefore + 1);
  // Tab moves focus to pill then hides.
  mb.showContextMenu(100, 100);
  key('Tab', mb.getCtxMenuItems()[0]);
  assert.ok(ctxMenu.classList.contains('hidden'));
  // Hidden menu ignores keys.
  key('ArrowDown', items[0]);
});

// ---------- wiring / structure ----------
test('r18 wiring: load order, registry, aliases, ceilings, no eval/innerHTML', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/menu-bubble.js') > 0);
  assert.ok(index.indexOf('engine/menu-bubble.js') < index.indexOf('engine/pet-engine.js'),
    'menu-bubble loads before pet-engine');
  const app = read('web/app.js');
  assert.match(app, /menuBubble: 'engine\/menu-bubble\.js'/);
  assert.match(app, /menuBubble: \(\) => window\.PetApp && window\.PetApp\.menuBubble/);
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /window\.PetApp\.menuBubble\.createMenuBubble\(/);
  for (const alias of ['say', 'updateBubblePosition', 'hideCtxMenu',
    'activateCtxMenuItem', 'showContextMenu', 'handleCtxMenuKeydown']) {
    assert.match(engine, new RegExp('const ' + alias + ' = menuBubble\\.' + alias + ';'), alias);
  }
  for (const gone of ['function buildContextMenu(', 'function activateCtxMenuItem(',
    'function getCtxMenuItems(', 'ctxMenuPrevFocus', 'bubbleTimeout', 'lastBubbleX']) {
    assert.ok(!engine.includes(gone), 'moved out of host: ' + gone);
  }
  assert.ok(engine.split('\n').length - 1 <= 7100, 'pet-engine new ceiling 7100');
  const mod = read('web/engine/menu-bubble.js');
  assert.ok(mod.split('\n').length - 1 <= 400, 'menu-bubble stays focused');
  assert.ok(!/\beval\s*\(|new Function|innerHTML/.test(mod), 'no eval/innerHTML in module');
});

// ---------- type floor ----------
test('r18 type: no font-size below 11px anywhere in style.css', () => {
  const css = read('web/css/style.css');
  const sizes = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => parseFloat(m[1]));
  assert.ok(sizes.length > 50, 'font-size declarations present');
  assert.ok(Math.min(...sizes) >= 11, 'smallest font-size is ' + Math.min(...sizes));
  const captionUses = (css.match(/font-size: var\(--fs-caption, 11px\)/g) || []).length;
  assert.ok(captionUses >= 39, 'raised sites use caption token: ' + captionUses);
  assert.match(css, /--fs-caption: 11px/, 'caption token stays 11px');
});

test('r18 type: layout guards for raised fixed-width labels survive', () => {
  const css = read('web/css/style.css');
  // 2-char tune labels fit the 26px basis at 11px; values are <=4 mono chars in 34px.
  assert.match(css, /\.acc-tune-lbl \{\n  flex: 0 0 26px;/);
  assert.match(css, /\.acc-tune-val \{\n  flex: 0 0 34px;/);
  // Long town effect lines ellipsis instead of overflowing the card.
  assert.match(css, /\.town-item-effect \{[^}]*white-space: nowrap;[^}]*text-overflow: ellipsis;/);
  // Wax-seal title clamps to two lines inside its 50px cap.
  assert.match(css, /\.duo-wax-title \{[^}]*max-width: 50px;[^}]*-webkit-line-clamp: 2;/);
  // Role tag is a fixed 16px disc: single glyph still fits at 11px.
  assert.match(css, /\.duo-role-tag \{[^}]*width: 16px;[^}]*height: 16px;/);
  // Panel width unchanged: raised captions wrap inside the same toolbox.
  assert.match(css, /#toolbox-panel \{[^}]*width: 332px;/);
});
