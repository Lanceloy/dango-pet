'use strict';
// R78 远景细线屏宽下限 (VISUAL-SYSTEM §3.3 白边公式 + 细线下限):
// the cat border was a fixed 6.5 design units = 1.35px at the
// smallest state (totalScale 0.26, greys out) and 12.1px at the
// largest (2.32, bridges negative space; sticker mode 17.6px).
// Face lines shrank with it: whisker 1.6u = 0.33px, mouth 0.54px
// at minimum scale — the far cat lost its face. Border is now
// specified in screen px (sub-linear, floored, capped) and ink /
// quiet lines carry screen-px floors. Home scale is unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const vs = require('../web/engine/visual-system.js');
const bone = require('../web/engine/bone-cat.js');
const ground25 = require('../web/engine/ground25.js');
const finish = require('../web/engine/storybook-finish.js');

const S_MIN = 0.8 * 0.5 * ground25.scaleAt(0);   // user 50% x far
const S_FAR = 0.8 * 1.0 * ground25.scaleAt(0);   // user 100% x far
const S_HOME = 0.8 * 1.0 * ground25.scaleAt(0.82);
const S_MAX = 0.8 * 2.0 * ground25.scaleAt(1);   // user 200% x near

test('r78 border law: §3.3 formula, floor and cap across the matrix', () => {
  // Spec验算 points (§3.3): home 1.01 -> 4.43, 0.76 -> 3.68,
  // 1.52 -> ~5.76; product extremes hit the floor / cap.
  const at = (t, m) => vs.catBorderPx(t, m || 'storybook');
  assert.ok(Math.abs(at(1.01) - 4.43) < 0.02, `home ${at(1.01)}`);
  assert.ok(Math.abs(at(0.76) - 3.68) < 0.02, `75% home ${at(0.76)}`);
  assert.ok(Math.abs(at(1.52) - 5.76) < 0.03, `150% home ${at(1.52)}`);
  assert.equal(at(0.26), 2.0, 'smallest state floored at 2px (was 1.35)');
  assert.equal(at(2.32), 6.0, 'largest state capped at 6px (was 12.1)');
  // Sticker mode: x1.15, cap 6.5 (was 17.6px at max).
  assert.ok(Math.abs(at(1.01, 'sticker') - at(1.01) * 1.15) < 1e-9);
  assert.equal(at(2.32, 'sticker'), 6.5);
  assert.equal(at(0.26, 'sticker'), 2.3, 'sticker floor 2.0x1.15 keeps mode gap');
  // Monotonic and sub-linear: doubling scale < doubles border.
  let prev = 0;
  for (let t = 0.2; t <= 2.4; t += 0.1) {
    assert.ok(at(t) >= prev, `monotonic at ${t}`);
    prev = at(t);
  }
  assert.ok(at(2) / at(1) < 1.7, 'sub-linear growth');
  // Guards: invalid scale = nominal, never NaN.
  for (const bad of [0, -1, NaN, Infinity, 'x', null, undefined]) {
    assert.equal(vs.catBorderPx(bad), 4.4, `guard ${bad}`);
  }
});

test('r78 catEdgeFor: design width reads back as borderPx on screen', () => {
  for (const total of [0.26, 0.52, 1.01, 2.32]) {
    const e = vs.catEdgeFor('storybook', total);
    assert.equal(e.enabled, true);
    assert.ok(Math.abs(e.width * 0.8 * total - e.borderPx) < 1e-9,
      `width x drawScale = borderPx at ${total}`);
  }
  assert.equal(vs.catEdgeFor('off', 0.26).enabled, false);
  assert.equal(vs.catEdgeFor('off', 0.26).width, 0);
  // Tiny thumbnail: design width capped at 14 so the border
  // cannot swallow the cat; borderPx reports the actual width.
  const tiny = vs.catEdgeFor('storybook', 0.08);
  assert.equal(tiny.width, 14);
  assert.ok(Math.abs(tiny.borderPx - 14 * 0.8 * 0.08) < 1e-9);
  assert.equal(bone.borderWidthAt(0.064, false), 14);
  // Nominal (no scale) keeps the r70 contract.
  assert.equal(vs.catEdgeFor('storybook').width, vs.OUTLINE.catStickerWidth);
  assert.ok(vs.catEdgeFor('sticker').width > vs.catEdgeFor('storybook').width);
  // Renderer feeds the live totalScale, thumbnail included.
  const renderer = read('web/engine/sprite-renderer.js');
  assert.match(renderer, /catEdgeFor\(fin\.currentMode\(\), totalScale\)/);
  assert.match(renderer, /catEdgeOpts\(userScale\)/);
  assert.match(renderer, /catEdgeOpts\(scale \/ 0\.8\)/);
});

test('r78 line floor: ink 1px, quiet 0.75px, boost capped, home untouched', () => {
  const lw = bone.lineWidthAt;
  // Smallest state: face micro-lines floor at 0.8px with a 1.6x
  // boost cap (mouth 0.54 -> 0.80px; 1.0px would collapse the
  // omega negative space and the line hierarchy — Gemini review).
  assert.ok(Math.abs(lw(2.6, S_MIN, 0.8, 1.6) * S_MIN - 0.8) < 1e-9, 'mouth');
  assert.equal(lw(2.4, S_MIN, 0.8, 1.6), 2.4 * 1.6, 'spiral boost cap');
  assert.ok(lw(2.4, S_MIN, 0.8, 1.6) * S_MIN < 0.8, 'spiral stays under floor');
  assert.ok(Math.abs(lw(3.4, S_MIN, 1.0) * S_MIN - 1.0) < 1e-9, 'closed eye ink');
  // Whisker: 2.2x boost cap binds just under the quiet floor
  // (0.73px, was 0.33px) — readable, not a blob.
  const whiskerPx = lw(1.6, S_MIN, 0.75) * S_MIN;
  assert.ok(whiskerPx > 0.7 && whiskerPx <= 0.75, `whisker ${whiskerPx}`);
  assert.equal(lw(1.6, S_MIN, 0.75), 1.6 * 2.2, 'boost cap');
  // Far at user 100%: whisker lifted to the quiet floor.
  assert.ok(Math.abs(lw(1.6, S_FAR, 0.75) * S_FAR - 0.75) < 1e-9);
  // Home and near: every authored line already clears its floor,
  // so the shipped look is byte-identical.
  for (const [design, floor] of [[1.6, 0.75], [2.4, 0.8], [2.6, 0.8],
      [2.8, 0.8], [3.4, 1], [4.5, 1]]) {
    assert.equal(lw(design, S_HOME, floor), design, `home ${design}`);
    assert.equal(lw(design, S_MAX, floor), design, `near ${design}`);
  }
  // Guards.
  assert.equal(lw(2.6, 0, 1), 2.6);
  assert.equal(lw(2.6, NaN, 1), 2.6);
  assert.equal(lw(0, S_MIN, 1), 0);
  assert.equal(lw(-1, S_MIN, 1), 0);
});

test('r78 duplicated formulas locked: bone-cat copy == visual-system', () => {
  for (let t = 0.1; t <= 3; t += 0.07) {
    assert.ok(Math.abs(bone.catBorderPx(t, false) -
      vs.catBorderPx(t, 'storybook')) < 1e-12, `border ${t}`);
    assert.ok(Math.abs(bone.catBorderPx(t, true) -
      vs.catBorderPx(t, 'sticker')) < 1e-12, `border wide ${t}`);
  }
  for (const s of [0.1, S_MIN, S_FAR, S_HOME, S_MAX, 3]) {
    for (const d of [1.6, 2.6, 4.5]) {
      assert.equal(bone.lineWidthAt(d, s, 1), vs.lineWidthAt(d, s, 1));
      assert.equal(bone.lineWidthAt(d, s, 0.75), vs.lineWidthAt(d, s, 0.75));
    }
    // Auto border width at draw scale s reads as catBorderPx.
    assert.ok(Math.abs(bone.borderWidthAt(s, false) * s -
      Math.min(14 * s, vs.catBorderPx(s / 0.8, 'storybook'))) < 1e-9,
      `auto width ${s}`);
  }
  assert.equal(vs.LINE.inkFloorPx, 1.0);
  assert.equal(vs.LINE.faceFloorPx, 0.8);
  assert.equal(vs.LINE.faceMaxBoost, 1.6);
  assert.equal(vs.LINE.quietFloorPx, 0.75);
});

// Recording fake ctx: captures every lineWidth assignment and
// ellipse radius the draw actually emits.
function fakeCtx() {
  const rec = { lineWidths: [], ellipses: [] };
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k === 'ellipse') {
        return (x, y, rx, ry) => { rec.ellipses.push({ rx, ry }); };
      }
      return () => {};
    },
    set(_, k, v) {
      if (k === 'lineWidth') rec.lineWidths.push(v);
      return true;
    }
  });
  return { ctx, rec };
}

test('r78 drawn cat: far face lines floored, home lines authored', () => {
  const cat = bone.createBoneCat({ rng: () => 0.5 });
  cat.update(0.016);
  const drawAt = (s) => {
    const { ctx, rec } = fakeCtx();
    cat.draw(ctx, 200, 200, s, { shadow: false, sticker: false });
    return rec.lineWidths.map((w) => w * s); // screen px
  };
  const far = drawAt(S_MIN);
  assert.ok(far.length >= 6, `face lines drawn (${far.length})`);
  // No ink line below ~1px, no quiet line below ~0.7px on screen.
  for (const px of far) assert.ok(px >= 0.7, `far line ${px.toFixed(2)}px`);
  assert.ok(far.some((px) => Math.abs(px - 1.0) < 0.01), 'ink floor hit');
  assert.ok(far.some((px) => Math.abs(px - 0.8) < 0.01), 'face floor hit');
  // Widest far line is a soft forehead stripe (6u authored, no floor).
  assert.ok(Math.abs(Math.max(...far) - 6 * S_MIN) < 0.01, 'stripe authored');
  const home = drawAt(S_HOME);
  // Home: authored widths verbatim (mouth 2.6u, whisker 1.6u).
  assert.ok(home.some((px) => Math.abs(px - 2.6 * S_HOME) < 1e-9), 'mouth home');
  assert.ok(home.some((px) => Math.abs(px - 1.6 * S_HOME) < 1e-9), 'whisker home');
});

test('r78 drawn sticker: auto width follows law, custom width verbatim', () => {
  const cat = bone.createBoneCat({ rng: () => 0.5 });
  cat.update(0.016);
  // Sticker pass strokes silhouettes at lineWidth = 2 x width;
  // the widest recorded lineWidth is that stroke.
  const borderPxDrawn = (s, opts) => {
    const { ctx, rec } = fakeCtx();
    cat.draw(ctx, 200, 200, s, Object.assign({ shadow: false }, opts));
    return Math.max(...rec.lineWidths) / 2 * s;
  };
  assert.ok(Math.abs(borderPxDrawn(S_MIN) - 2.0) < 0.01, 'far floor 2px');
  assert.ok(Math.abs(borderPxDrawn(S_HOME) - 4.43) < 0.02, 'home 4.43px');
  assert.ok(Math.abs(borderPxDrawn(S_MAX) - 6.0) < 0.01, 'near cap 6px');
  // Explicit width (renderer formula / user tuning) is verbatim.
  assert.ok(Math.abs(borderPxDrawn(S_HOME, { stickerWidth: 10 }) -
    10 * S_HOME) < 0.01, 'explicit width respected');
  const tuned = bone.createBoneCat({ rng: () => 0.5 });
  tuned.update(0.016);
  tuned.setSticker(true, 12);
  const { ctx, rec } = fakeCtx();
  tuned.draw(ctx, 200, 200, S_HOME, { shadow: false });
  assert.ok(Math.abs(Math.max(...rec.lineWidths) / 2 * S_HOME -
    12 * S_HOME) < 0.01, 'setSticker custom width respected');
  // Yarn ball border follows the same law (ellipse r + border).
  const ball = bone.createYarnBall(0, 0, { r: 26 });
  const y = fakeCtx();
  bone.drawYarnBall(y.ctx, ball, S_MIN, { shadow: false });
  const outer = Math.max(...y.rec.ellipses.map((e) => e.rx));
  assert.ok(Math.abs((outer - 26) * S_MIN - 2.0) < 0.01,
    `yarn far border ${(outer - 26) * S_MIN}px`);
});

test('r78 panda ink: 1px floor at far sprite sizes', () => {
  assert.equal(finish.inkRadiusAt(42), 1, 'smallest sprite floored');
  assert.equal(finish.inkRadiusAt(83), 1.328, 'far sprite proportional');
  assert.ok(Math.abs(finish.inkRadiusAt(162) - 2.592) < 1e-9, 'home');
  assert.equal(finish.inkRadiusAt(0), 1);
  assert.equal(finish.inkRadiusAt(NaN), 1);
  assert.match(read('web/engine/storybook-finish.js'),
    /var inkR = inkRadiusAt\(longSide\);/);
});
