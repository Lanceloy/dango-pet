'use strict';
// R11: landing page (5 sections) + action wall playground + privacy page.
// Gates: zero external requests, 13-action wiring, flood-fill cutout,
// copy fact-gates (pending stated plainly since R58, SmartScreen + Pro
// activation disclosure, no fake numbers / AI-slop phrases).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stage = require('../docs/assets/stage.js');

const PAGES = ['docs/index.html', 'docs/playground.html', 'docs/privacy.html'];
const ASSETS = ['docs/assets/site.css', 'docs/assets/stage.js', 'docs/assets/site.js'];
const allDocs = [...PAGES, ...ASSETS].map(read).join('\n');

test('r11 zero external requests: no remote src/href, no CDN, no fetch/XHR/beacon', () => {
  for (const rel of [...PAGES, ...ASSETS]) {
    const src = read(rel);
    assert.ok(!/(?:src|href)\s*=\s*"https?:\/\//i.test(src), rel + ' remote src/href');
    assert.ok(!/url\(\s*['"]?https?:\/\//i.test(src), rel + ' remote css url');
    assert.ok(!/fonts\.googleapis|fonts\.gstatic|unpkg\.com|jsdelivr|cdnjs/i.test(src), rel + ' CDN reference');
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/.test(src), rel + ' network API');
    assert.ok(!/@import/.test(src), rel + ' css @import');
  }
});

test('r11 no self-use IP references in docs', () => {
  assert.ok(!/lilith|reborn/i.test(allDocs));
});

test('r11 action registry: 13 live actions, 4 groups, unique ids, zh+en labels', () => {
  assert.equal(stage.ACTIONS.length, 13);
  assert.equal(stage.GROUPS.length, 4);
  const ids = stage.ACTIONS.map((a) => a.id);
  assert.equal(new Set(ids).size, 13);
  for (const a of stage.ACTIONS) {
    assert.ok(a.zh && a.en && a.dur > 0, a.id);
    assert.ok(stage.GROUPS.some((g) => g.id === a.group), a.id + ' group');
  }
  // duo group is live (shipped R6), not "planned" placeholders
  assert.equal(stage.ACTIONS.filter((a) => a.group === 'duo').length, 3);
  assert.ok(!/规划中|Coming Soon|预告/.test(allDocs), 'no dead planned buttons');
});

test('r11 every action id has a stage timeline implementation', () => {
  const src = read('docs/assets/stage.js');
  for (const a of stage.ACTIONS) {
    assert.ok(new RegExp('(^|\\s)' + a.id + ':\\s*function').test(src), a.id + ' timeline');
  }
});

test('r11 playground wall is generated from the registry (single source)', () => {
  const site = read('docs/assets/site.js');
  assert.ok(site.includes('DangoStage.ACTIONS'));
  assert.ok(site.includes('DangoStage.GROUPS'));
  assert.ok(read('docs/playground.html').includes('data-action-wall'));
  // keyboard alternatives + speed + duo + night controls wired
  for (const hook of ['data-speed', 'data-duo-toggle', 'data-night-toggle', 'data-pause-toggle']) {
    assert.ok(read('docs/playground.html').includes(hook), hook);
    assert.ok(site.includes(hook), hook + ' handler');
  }
});

test('r11 hero and playground share one live stage implementation', () => {
  assert.ok(read('docs/index.html').includes('data-stage="attract"'));
  assert.ok(read('docs/playground.html').includes('data-stage="playground"'));
  for (const page of ['docs/index.html', 'docs/playground.html']) {
    const src = read(page);
    assert.ok(src.includes('assets/stage.js'), page);
    // real character rendering reused, not a fake video/poster
    assert.ok(src.includes('../web/characters/registry.js'), page);
    assert.ok(src.includes('../web/characters/cowboy-panda.js'), page);
    assert.ok(!/<video/.test(src), page + ' no canned hero video');
  }
  const stageSrc = read('docs/assets/stage.js');
  assert.ok(stageSrc.includes("get('cowboy-panda')"));
  assert.ok(stageSrc.includes('pixel-cat/sheet.png'));
});

test('r11 flood-fill white removal: border-connected white cleared, enclosed kept', () => {
  const w = 6, h = 6;
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  // dark outline ring at 1..4, white fur enclosed at 2..3
  for (let y = 1; y <= 4; y++) for (let x = 1; x <= 4; x++) {
    if (x === 1 || x === 4 || y === 1 || y === 4) {
      const o = (y * w + x) * 4;
      data[o] = 60; data[o + 1] = 40; data[o + 2] = 30;
    }
  }
  const cleared = stage.floodFillWhiteRemoval({ data, width: w, height: h }, 28);
  assert.equal(cleared, w * h - 16); // only outside the ring
  assert.equal(data[(2 * w + 2) * 4 + 3], 255); // enclosed white fur survives
  assert.equal(data[3], 0); // corner cleared
  // tolerance clamps and non-white image clears nothing
  const dark = { data: new Uint8ClampedArray(16).fill(10), width: 2, height: 2 };
  assert.equal(stage.floodFillWhiteRemoval(dark, 9999), 0);
});

test('r11 cutout demo is local-only with tolerance + 5MB guard', () => {
  const site = read('docs/assets/site.js');
  assert.ok(site.includes('floodFillWhiteRemoval'));
  assert.ok(site.includes('data-cutout-tol'));
  assert.ok(site.includes('5 * 1024 * 1024'));
  assert.ok(site.includes('URL.createObjectURL'));
  assert.ok(read('docs/index.html').includes('data-cutout-canvas'));
});

test('r11 landing collapses to 5 sections (canonical ruling, not 9)', () => {
  const html = read('docs/index.html');
  const sections = (html.match(/<section/g) || []).length;
  assert.equal(sections, 4); // play / import / price / faq + hero div = 5 blocks
  for (const id of ['id="play"', 'id="import"', 'id="price"', 'id="faq"']) {
    assert.ok(html.includes(id), id);
  }
  assert.ok(html.includes('hero-grid'));
  // killed slop: no canned pat button, no pricing comparison table, no 1-2-3 strip
  assert.ok(!html.includes('<table'), 'no comparison table');
  assert.ok(!/试着摸一下头/.test(html), 'no canned pat button');
});

test('r11 copy fact gates: pending items stated plainly, no bracket placeholders (R58)', () => {
  const html = read('docs/index.html');
  assert.ok(!/需核实|\[TBD\]|\[待拍板\]/.test(html), 'no placeholder brackets left');
  assert.ok(html.includes('¥18–30'));
  assert.ok(/最终定价待拍板/.test(html) && /尚未开售/.test(html));
  assert.ok(/SHA-256/.test(html) && /随正式安装包一同公布/.test(html));
  assert.ok(/下载尚未开放/.test(html));
  // pricing narrative: buyout, not subscription; free slot = 1 (license.js fact)
  assert.ok(html.includes('不是订阅'));
  assert.ok(html.includes('1 个自定义'));
  const license = read('web/engine/license.js');
  assert.ok(/freeCustomCharLimit:\s*1/.test(license), 'free slot claim matches code');
});

test('r11 honest disclosures: SmartScreen unsigned + Pro activation network', () => {
  const html = read('docs/index.html');
  const privacy = read('docs/privacy.html');
  assert.ok(/SmartScreen/.test(html) && /未.*签名|未做代码签名/.test(html));
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.build.win.signAndEditExecutable, false, 'unsigned claim matches build config');
  assert.ok(/授权服务器/.test(html) && /授权服务器/.test(privacy));
  assert.ok(/热更新/.test(privacy));
  assert.ok(/127\.0\.0\.1/.test(privacy));
  // never claim absolute zero-network for the app
  assert.ok(!/绝不联网|零联网|never connects|zero network/i.test(html + privacy));
  assert.ok(/抓包复核/.test(html) && /抓包复核/.test(privacy));
});

test('r11 anti-slop copy: no banned phrases, no fake social proof', () => {
  const banned = ['赋能', '闭环', '打造', '极致体验', '一站式', '沉浸式', '全方位',
    'seamless', 'elevate', 'delve', 'game-changer', '橘座', '画空饼'];
  for (const word of banned) {
    assert.ok(!allDocs.toLowerCase().includes(word.toLowerCase()), 'banned: ' + word);
  }
  assert.ok(!/已有\s*[\d,]+\s*(人|用户)|五星好评|★{3,}|84,210/.test(allDocs), 'no fake numbers/ratings');
  assert.ok(!/Playful when you pause/.test(allDocs), 'no antithesis headline');
  // canonical names
  assert.ok(allDocs.includes('团子') && allDocs.includes('小橘'));
});

test('r11 design tokens: canonical palette, no purple gradient / glass / pure black', () => {
  const css = read('docs/assets/site.css');
  for (const hex of ['#F7EEDD', '#FCF6EA', '#EFE1C6', '#4A3428', '#34231A',
    '#E08A4C', '#9F5019', '#B5543F', '#3E4A6B', '#1F273D']) {
    assert.ok(css.includes(hex), hex);
  }
  assert.ok(!/#000000|#000\b/.test(css), 'no pure black');
  assert.ok(!/backdrop-filter/.test(css), 'no glassmorphism');
  assert.ok(!/linear-gradient\([^)]*(purple|violet|#7c3aed|#6366f1)/i.test(css));
  assert.ok(!/rgba\(0,0,0/.test(css), 'warm shadows only');
  assert.ok(css.includes('prefers-reduced-motion'));
  assert.ok(css.includes(':focus-visible'));
  // font stacks name self-hosted OFL fonts, no CDN
  assert.ok(css.includes('Fraunces') && css.includes('LXGW WenKai') && css.includes('Nunito'));
});

test('r11 bilingual: every data-zh has a data-en twin', () => {
  for (const rel of PAGES) {
    const src = read(rel);
    const zh = (src.match(/data-zh=/g) || []).length;
    const en = (src.match(/data-en=/g) || []).length;
    assert.equal(zh, en, rel + ' zh/en parity');
    assert.ok(zh >= 8, rel + ' has bilingual copy');
  }
});

test('r11 accessibility basics: lang, viewport, aria on stage + toggles', () => {
  for (const rel of PAGES) {
    const src = read(rel);
    assert.ok(src.includes('lang="zh-CN"'), rel);
    assert.ok(src.includes('name="viewport"'), rel);
    assert.ok(!/user-scalable\s*=\s*no/.test(src), rel + ' zoom allowed');
  }
  assert.ok(read('docs/index.html').includes('role="switch"'));
  assert.ok(read('docs/index.html').includes('aria-live="polite"'));
  assert.ok(read('docs/playground.html').includes('aria-label'));
});
