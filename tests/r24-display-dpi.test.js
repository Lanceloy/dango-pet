// R24 multi-monitor deepening + DPI audit: proportional cast remap,
// duo gap preservation, panel/menu/bubble placement, honest DPR up to
// 300% scaling, follow-the-cursor's-display dwell decision, wiring.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const layout = require(path.join(ROOT, 'web/engine/display-layout.js'));

test('effectiveDpr honours 125/150/250/300% scaling, never below 1', () => {
  assert.equal(layout.effectiveDpr(1, 1920, 1080), 1);
  assert.equal(layout.effectiveDpr(1.25, 1536, 864), 1.25);
  assert.equal(layout.effectiveDpr(1.5, 1280, 720), 1.5);
  assert.equal(layout.effectiveDpr(2.5, 1536, 864), 2.5); // was capped at 2 (blurry)
  assert.equal(layout.effectiveDpr(3, 1280, 720), 3);
  assert.equal(layout.effectiveDpr(0.5, 1920, 1080), 1);
  assert.equal(layout.effectiveDpr(NaN, 1920, 1080), 1);
  assert.equal(layout.effectiveDpr(undefined, 1920, 1080), 1);
});

test('effectiveDpr respects the backing-pixel budget on huge viewports', () => {
  // 5120x2880 CSS at DPR 3 would be 132M backing px; budget caps it.
  const dpr = layout.effectiveDpr(3, 5120, 2880);
  assert.ok(5120 * 2880 * dpr * dpr <= layout.CONFIG.maxBackingPixels * 1.02);
  assert.ok(dpr >= 1);
  // A normal 4K-at-200% desktop (1920x1080 CSS, DPR 2) is untouched.
  assert.equal(layout.effectiveDpr(2, 1920, 1080), 2);
});

test('classifyResize separates dpi-only switches from real resizes', () => {
  assert.equal(layout.classifyResize(
    { width: 1920, height: 1040, dpr: 1 }, { width: 1920, height: 1040, dpr: 1.5 }), 'dpi-only');
  assert.equal(layout.classifyResize(
    { width: 2560, height: 1400, dpr: 1 }, { width: 1366, height: 728, dpr: 1 }), 'resize');
  assert.equal(layout.classifyResize(
    { width: 1920, height: 1040, dpr: 1.5 }, { width: 1920, height: 1040, dpr: 1.5 }), 'same');
});

test('remapX: proportional in open floor, edge-anchored at the walls', () => {
  // 72% across a 2560 screen stays ~72% on a 1366 laptop (old clamp
  // slammed it to the right edge at 1296).
  const x = layout.remapX(1843, 2560, 1366, 70);
  assert.ok(Math.abs(x / 1366 - 0.72) < 0.01, `x=${x}`);
  // Climbing the left wall keeps its wall distance.
  assert.equal(layout.remapX(80, 2560, 1366, 70), 80);
  // Sitting at the right edge keeps right-edge distance.
  assert.equal(layout.remapX(2560 - 90, 2560, 1366, 70), 1366 - 90);
  // Narrow viewport: margin adapts instead of inverting the clamp.
  const narrow = layout.remapX(500, 1920, 120, 70);
  assert.ok(narrow >= 0 && narrow <= 120);
});

test('remapGroundY: standing stays standing, airborne scales, top anchored', () => {
  assert.equal(layout.remapGroundY(1400, 1400, 728, 90), 728);
  assert.equal(layout.remapGroundY(1398, 1400, 728, 90), 728);
  // Mid-jump at half height stays at half height, no floor teleport.
  assert.equal(layout.remapGroundY(700, 1400, 728, 90), 364);
  // Hanging from the top keeps top distance.
  assert.equal(layout.remapGroundY(60, 1400, 728, 0), 60);
});

test('remapCast: duo keeps its signed gap to the primary across screens', () => {
  const cast = {
    pet: { x: 1843, y: 1400 }, petOldX: 1843,
    duo: { x: 1843 - 220, y: 1400 },
    foods: [{ x: 1280, y: 1400 }]
  };
  layout.remapCast(cast, { width: 2560 }, { width: 1366 }, 1400, 728);
  assert.ok(Math.abs((cast.duo.x - cast.pet.x) - (-220)) < 1, 'gap preserved');
  assert.equal(cast.pet.y, 728);
  assert.equal(cast.duo.y, 728); // standing, not teleported mid-air
  assert.ok(Math.abs(cast.foods[0].x - 683) < 2, 'food keeps floor spot');
});

test('remapCast: duo flips side instead of landing on the primary', () => {
  // Pet near the right wall, duo 220px to its right on the wide screen;
  // on the narrow screen that gap clamps onto the pet, so it flips left.
  const cast = {
    pet: { x: 2300, y: 1400 }, petOldX: 2300,
    duo: { x: 2520, y: 1400 }, foods: []
  };
  layout.remapCast(cast, { width: 2560 }, { width: 900 }, 1400, 728);
  assert.ok(Math.abs(cast.duo.x - cast.pet.x) >= layout.CONFIG.duoMinGapPx,
    `duo=${cast.duo.x} pet=${cast.pet.x}`);
  assert.ok(cast.duo.x < cast.pet.x, 'flipped to the roomier side');
});

test('remapCast: airborne duo keeps height ratio (no ground teleport)', () => {
  const cast = {
    pet: { x: 960, y: 1040 }, petOldX: 960,
    duo: { x: 760, y: 520 }, foods: []
  };
  layout.remapCast(cast, { width: 1920 }, { width: 1366 }, 1040, 728);
  assert.equal(cast.duo.y, 364);
});

test('panel: proportional remap + clamp, oversize panel pins to margin', () => {
  const pos = layout.remapPanel(
    { x: 2000, y: 700, width: 332, height: 600 },
    { width: 2560, height: 1400 }, { width: 1366, height: 728 }, 8);
  assert.ok(pos.x + 332 <= 1366 - 8 + 1 && pos.y >= 8);
  assert.ok(pos.x > 900, 'kept its right-side relative spot');
  const pinned = layout.clampPanel(
    { x: 500, y: 500, width: 400, height: 900 }, { width: 360, height: 640 }, 8);
  assert.deepEqual(pinned, { x: 8, y: 8 });
});

test('menu flips across the cursor near edges, clamps when neither fits', () => {
  const vp = { width: 1366, height: 728 };
  assert.deepEqual(layout.menuPosition(100, 100, 200, 320, vp), { x: 100, y: 100 });
  const flipped = layout.menuPosition(1300, 700, 200, 320, vp);
  assert.deepEqual(flipped, { x: 1100, y: 380 });
  const tiny = layout.menuPosition(150, 150, 200, 320, { width: 220, height: 360 });
  assert.ok(tiny.x >= 0 && tiny.x + 200 <= 220 && tiny.y >= 0 && tiny.y + 320 <= 360);
});

test('bubble anchor stays on-screen on narrow viewports', () => {
  const a = layout.bubbleAnchor(200, 400, 160, { width: 220, height: 480 }, 125);
  assert.ok(a.x >= 0 && a.x <= 220, `x=${a.x}`);
  const normal = layout.bubbleAnchor(960, 1040, 160, { width: 1920, height: 1040 }, 125);
  assert.deepEqual(normal, { x: 960, y: 894 });
  const duo = layout.bubbleAnchor(100, 728, 140, { width: 1366, height: 728 }, 110,
    { lift: 10, minY: 64 });
  assert.equal(duo.x, 110);
  assert.equal(duo.y, 598);
});

test('follow-display: dwell, cooldown, quiet and disabled all gate the jump', () => {
  let s = { candidateId: null, candidateSince: 0, lastSwitchAt: 0 };
  const step = (input) => {
    const d = layout.nextFollowDisplay(s, input);
    s = d.state;
    return d.switchTo;
  };
  const base = { enabled: true, quiet: false, cursorDisplayId: 2, currentDisplayId: 1 };
  assert.equal(step({ ...base, now: 10000 }), null, 'first sighting only arms');
  assert.equal(step({ ...base, now: 10500 }), null, 'sweeping past does not drag');
  assert.equal(step({ ...base, now: 11200 }), 2, 'resting 1.2s follows');
  // Immediately resting on display 1 again: cooldown blocks ping-pong.
  const back = { enabled: true, quiet: false, cursorDisplayId: 1, currentDisplayId: 2 };
  assert.equal(step({ ...back, now: 11500 }), null);
  assert.equal(step({ ...back, now: 12800 }), null, 'dwell met but cooldown holds');
  assert.equal(step({ ...back, now: 14300 }), 1, 'cooldown over, follows back');
  // Quiet mode and disabled never jump; same display is a no-op.
  assert.equal(step({ ...base, quiet: true, now: 30000 }), null);
  assert.equal(step({ ...base, enabled: false, now: 30000 }), null);
  assert.equal(step({ ...base, cursorDisplayId: 1, now: 30000 }), null);
  // Candidate resets when the cursor leaves before the dwell.
  assert.equal(step({ ...base, now: 40000 }), null);
  assert.equal(step({ ...base, cursorDisplayId: 1, now: 40500 }), null);
  assert.equal(step({ ...base, now: 41000 }), null, 'dwell restarts from zero');
});

test('wiring: load order, registry, renderer + main use the shared module', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/display-layout.js') > index.indexOf('engine/perf-budget.js'));
  assert.ok(index.indexOf('engine/display-layout.js') < index.indexOf('engine/pet-engine.js'));
  const app = read('web/app.js');
  assert.ok(app.includes("displayLayout: 'engine/display-layout.js'"));
  assert.ok(app.includes('remapPanel('), 'panel proportional remap wired');
  const engine = read('web/engine/pet-engine.js');
  assert.ok(engine.includes('displayLayout.effectiveDpr('));
  assert.ok(engine.includes('displayLayout.remapCast('));
  assert.ok(!engine.includes('Math.min(2, Math.max(1, window.devicePixelRatio'),
    'old DPR cap of 2 is gone');
  assert.ok(engine.split('\n').length - 1 <= 7100, 'pet-engine ceiling held');
  const menu = read('web/engine/menu-bubble.js');
  assert.ok(menu.includes('layout.menuPosition(') && menu.includes('layout.bubbleAnchor('));
  const main = read('main.js');
  assert.ok(main.includes("require('./web/engine/display-layout.js')"));
  assert.ok(main.includes('跟随光标所在屏'), 'tray follow toggle');
  assert.ok(main.includes('followCursorDisplay: parsed.followCursorDisplay === true'),
    'follow defaults off for old prefs files');
  assert.ok(main.includes('maybeFollowCursorDisplay(screenPoint)'),
    'decision rides the existing cursor poll, no new timer');
  assert.ok(main.includes('followCursorDisplay = false;\n  followDisplayId = null;'),
    'manual display choice disables follow');
});

test('docs: changelog dual-entry, README and help describe follow honestly', () => {
  const commerce = require(path.join(ROOT, 'web/engine/commerce.js'));
  const item = commerce.CHANGELOG[0].items.find((i) => i.zh.includes('多显示器与缩放'));
  assert.ok(item, 'changelog entry exists');
  assert.ok(item.zh.includes('默认关') && item.zh.includes('需新版外壳'));
  assert.ok(read('docs/changelog.html').includes(item.zh), 'docs changelog mirrors zh');
  assert.ok(read('docs/changelog.html').includes(item.en), 'docs changelog mirrors en');
  assert.ok(read('README.md').includes('跟随光标所在屏'));
  const firstRun = require(path.join(ROOT, 'web/engine/first-run.js'));
  const hits = JSON.stringify(firstRun.searchHelp('多屏'));
  assert.ok(hits.includes('跟随光标所在屏'), 'help searchable by 多屏');
});
