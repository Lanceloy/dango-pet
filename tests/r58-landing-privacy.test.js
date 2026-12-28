'use strict';
// R58: landing / privacy round (roadmap G4).
// - privacy.html global-hook section: counts only, never key identity,
//   local, default ON disclosed, one-tap off — copy cross-checked
//   against the actual hook/engine/settings code, in zh/en/de.
// - Action Wall upgraded to a live input demo (type/click/wheel/shake/
//   idle-nap react in-page), zero external requests, count-only code.
// - Download / price / SHA placeholders cleared into explicit pending
//   statements; nothing fake (no invented URL, price or hash).
// - Trilingual parity on index / playground / privacy.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stage = require('../docs/assets/stage.js');

const PAGES = ['docs/index.html', 'docs/playground.html', 'docs/privacy.html', 'docs/changelog.html'];
const ASSETS = ['docs/assets/site.css', 'docs/assets/stage.js', 'docs/assets/site.js'];

function attrs(html, name) {
  return [...html.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map((m) => m[1]);
}

test('r58 trilingual parity: index/playground/privacy zh=en=de, no CJK in German', () => {
  for (const rel of PAGES.slice(0, 3)) {
    const page = read(rel);
    const zh = attrs(page, 'data-zh'); const en = attrs(page, 'data-en'); const de = attrs(page, 'data-de');
    assert.ok(zh.length >= 15, `${rel} strings harvested (${zh.length})`);
    assert.equal(en.length, zh.length, `${rel} en parity`);
    assert.equal(de.length, zh.length, `${rel} de parity (complete, not subset)`);
    for (const v of de) {
      assert.ok(v.trim().length > 0, `${rel} empty German string`);
      assert.ok(!/[\u4e00-\u9fff]/.test(v), `${rel} CJK left in German: ${v.slice(0, 40)}`);
    }
    // Numbers survive translation per string (no fact drift).
    const nums = (s) => (s.match(/\d+(?:[./]\d+)?/g) || []).join(',');
    en.forEach((e, i) => assert.equal(nums(de[i]), nums(e),
      `${rel} numbers drift at string ${i}: ${e.slice(0, 40)}`));
  }
});

test('r58 privacy hook section: facts present in all three languages', () => {
  const page = read('docs/privacy.html');
  assert.ok(page.includes('id="hook"'), 'dedicated hook section');
  const zh = attrs(page, 'data-zh').join('\n');
  const en = attrs(page, 'data-en').join('\n');
  const de = attrs(page, 'data-de').join('\n');
  // counts only / never key identity / local / default on / disclosed / off
  for (const a of ['只计数', '不记键位', '默认开启', '首次启动', '气泡明示', '一键可关',
    '零感知', '不记录、不保存、不联网', '3 秒', 'global-input-hook.js',
    'tests/r50-global-input.test.js']) assert.ok(zh.includes(a), `zh anchor ${a}`);
  for (const a of ['counts only', 'never which key', 'on by default', 'first-run bubble',
    'nothing is sensed', '3-second', 'cannot become a keylogger']) {
    assert.ok(en.toLowerCase().includes(a.toLowerCase()), `en anchor ${a}`);
  }
  for (const a of ['nur die Anzahl', 'nie welche Taste', 'standardmäßig an',
    'Sprechblase', 'kein Keylogger', '3-Sekunden']) {
    assert.ok(de.includes(a), `de anchor ${a}`);
  }
  // disclosure bubble quoted verbatim from the first-run copy table
  const firstRun = read('web/engine/first-run.js');
  const bubble = '我会看你的光标、数你打字点击滚轮的节奏、留意音量键的动静，只为陪你反应——永不读你按了哪个键（音量键只观察不拦截，系统音量照常），不记录、不上传，本地处理。设置里可关；安静或藏起来时，打字和音量感知会停。';
  assert.ok(firstRun.includes(bubble), 'first-run disclosure string exists');
  assert.ok(page.includes(bubble), 'privacy quotes the real bubble');
});

test('r58 privacy copy matches code: default ON, sanitize shape, stop on off', () => {
  const hook = read('global-input-hook.js');
  assert.match(hook, /return \{ type: 'key', at \}/, 'key reduced to timestamp');
  // R60: the only keycode read is the volume-key whitelist lookup.
  const hookCode = hook.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(hookCode.match(/raw\.keycode/g), ['raw.keycode'],
    'exactly one keycode read: the volume whitelist');
  assert.match(hook, /VOLUME_KEYCODES\[raw\.keycode\]/);
  assert.match(hook, /hook\.on\('keydown'/);
  assert.ok(!/hook\.on\('mousemove'/.test(hook), 'hook takes no coordinates');
  const main = read('main.js');
  assert.match(main, /let globalInputDesired = true/, 'shell default ON');
  assert.match(main, /else globalInputHook\.stop\(\)/, 'off stops the hook (zero listening)');
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /storage\.get\('globalInputEnabled', true\) !== false/,
    'renderer preference default ON');
  assert.match(engine, /globalInputDisclosed/, 'first-run disclosure once');
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /btn-pref-globalinput/, 'settings toggle exists');
  assert.match(wardrobe, /全局输入反应/, 'toggle labelled as privacy page says');
  const bus = read('web/engine/input-events.js');
  assert.match(bus, /windowMs.*3000|3000/, '3s rhythm window as stated');
});

test('r58 live demo reactor: typing tiers, stop, paw sides, wheel dizzy', () => {
  const r = stage.createInputReactor({ now0: 0 });
  assert.deepEqual(r.note('key', { key: 'a', keycode: 65 }, 100),
    { id: 'type', tier: 'tap', woke: false }, 'key identity ignored, counted only');
  let last;
  for (let i = 0; i < 16; i++) last = r.note('key', {}, 200 + i * 100);
  assert.equal(last.tier, 'frantic', 'fast typing reaches frantic tier');
  assert.deepEqual(r.tick(200 + 15 * 100 + 1300), { id: 'typing-stop' },
    'pausing after typing looks up');
  assert.equal(r.note('click', { button: 0 }, 5000).side, 'left');
  assert.equal(r.note('click', { button: 2 }, 5100).side, 'right');
  assert.equal(r.note('click', { button: 1 }, 5200).side, 'middle');
  assert.equal(r.note('wheel', { delta: 120 }, 6000).id, 'wheel');
  r.note('wheel', { delta: 120 }, 6100); r.note('wheel', { delta: -120 }, 6200);
  assert.equal(r.note('wheel', { delta: 120 }, 6300).id, 'wheel-dizzy',
    'rapid scrolling makes it dizzy');
  assert.equal(r.note('wheel', { delta: 0 }, 6400), null, 'zero wheel ignored');
});

test('r58 live demo reactor: shake levels, idle nap, wake on any input', () => {
  const r = stage.createInputReactor({ now0: 0, idleNapMs: 20000 });
  assert.equal(r.note('move', { x: 100 }, 0), null);
  r.note('move', { x: 220 }, 100);
  r.note('move', { x: 100 }, 200);
  const gentle = r.note('move', { x: 220 }, 300);
  r.note('move', { x: 100 }, 400);
  const hard = r.note('move', { x: 220 }, 500);
  assert.ok(!gentle || gentle.level === 'gentle');
  assert.equal(hard && hard.id, 'shake');
  assert.equal(hard.level, 'hard', 'rapid reversals = hard shake');
  const r2 = stage.createInputReactor({ now0: 0, idleNapMs: 20000 });
  assert.equal(r2.tick(19999), null, 'no nap before idle window');
  assert.deepEqual(r2.tick(20001), { id: 'nap' }, 'idle rest state');
  assert.equal(r2.state().napping, true);
  const woke = r2.note('key', {}, 21000);
  assert.equal(woke.woke, true, 'any input wakes');
  assert.equal(r2.state().napping, false);
});

test('r58 demo wiring: page listeners count-only, chips on both pages', () => {
  const site = read('docs/assets/site.js');
  assert.ok(!/\.key\b/.test(site.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')),
    'site.js never reads which key was pressed');
  for (const ev of ["addEventListener('keydown'", "addEventListener('pointerdown'",
    "addEventListener('wheel'", "addEventListener('pointermove'"]) {
    assert.ok(site.includes(ev), ev);
  }
  assert.match(site, /passive: true/, 'wheel/move passive, page scroll untouched');
  assert.ok(site.includes("reactInput('key')") && site.includes("reactInput('click'") &&
    site.includes("reactInput('wheel'") && site.includes("reactInput('move'"));
  for (const rel of ['docs/index.html', 'docs/playground.html']) {
    const page = read(rel);
    for (const chip of ['type', 'click', 'wheel', 'shake', 'rest']) {
      assert.ok(page.includes(`data-react-chip="${chip}"`), `${rel} chip ${chip}`);
    }
    assert.match(page, /只计数不读键位/, `${rel} states count-only rule`);
  }
  const stageSrc = read('docs/assets/stage.js');
  assert.ok(stageSrc.includes('createInputReactor'));
  assert.ok(stageSrc.includes('reactInput'));
  // mobile degradation stated, not hidden
  assert.match(read('docs/playground.html'), /手机上没有键盘和滚轮/);
});

test('r58 zero external requests on all docs pages and assets', () => {
  for (const rel of [...PAGES, ...ASSETS]) {
    const src = read(rel);
    assert.ok(!/(?:src|href)\s*=\s*"https?:\/\//i.test(src), rel + ' remote src/href');
    assert.ok(!/url\(\s*['"]?https?:\/\//i.test(src), rel + ' remote css url');
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/.test(src), rel + ' network API');
    assert.ok(!/@import/.test(src), rel + ' css @import');
  }
});

test('r58 pending stated plainly: no fake download, price or SHA anywhere', () => {
  const all = PAGES.map(read).join('\n') + read('docs/assets/site.js');
  assert.ok(!/需核实|\[TBD\]|\[待拍板\]|发版时填入/.test(all), 'placeholder brackets cleared');
  assert.ok(!/\b[0-9a-f]{64}\b/i.test(all), 'no invented SHA-256 hash');
  const site = read('docs/assets/site.js');
  assert.match(site, /var DOWNLOAD_URL = ''/, 'no invented download URL');
  for (const rel of PAGES.slice(0, 3)) {
    const page = read(rel);
    assert.match(page, /下载尚未开放|即将开放/, `${rel} download pending stated`);
    assert.ok(!/下载 Windows 免费版|Download for Windows/.test(
      attrs(page, 'data-zh').join(' ') + attrs(page, 'data-en').join(' ')),
      `${rel} button does not promise a download that does not exist`);
  }
  const index = read('docs/index.html');
  assert.match(index, /全部免费/, 'everything-free stated');
  assert.ok(!index.includes('¥18'), 'no fake price anywhere');
  assert.match(index, /防仿冒/, 'anti-counterfeit note');
  assert.match(index, /任何自称「团子桌宠」的安装包都不是官方的/, 'counterfeit warning concrete');
  assert.match(read('docs/privacy.html'), /还没定的事（明示 pending）/);
  // Windows claim matches build config (x64 portable target)
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.build.win.target[0].arch[0], 'x64');
  assert.match(index, /Windows 10 \/ 11（64 位）/);
});

test('r58 action wall registry trilingual (groups + 13 moves)', () => {
  assert.equal(stage.ACTIONS.length, 13);
  for (const a of stage.ACTIONS) assert.ok(a.zh && a.en && a.de, a.id + ' trilingual');
  for (const g of stage.GROUPS) assert.ok(g.zh && g.en && g.de, g.id + ' trilingual');
  const site = read('docs/assets/site.js');
  assert.ok(site.includes("zh.setAttribute('data-de', a.de)"), 'wall buttons carry German');
});
