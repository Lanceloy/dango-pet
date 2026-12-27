// R17: storybook character finish + warm-brown SVG icon set + zero
// emoji residue in UI chrome + type hierarchy / micro-interactions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const icons = require('../web/engine/icon-set.js');
const finish = require('../web/engine/storybook-finish.js');
const firstRun = require('../web/engine/first-run.js');
const mischief = require('../web/engine/mischief-engine.js');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'lilith' || name === 'reborn' || name === 'node_modules') continue;
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|html|css)$/.test(name)) out.push(p);
  }
  return out;
}

test('r17 icons: frozen warm-brown set, svg output inert to hostile names', () => {
  assert.ok(icons.iconNames.length >= 60, 'icon family is complete');
  for (const name of icons.iconNames) {
    const svg = icons.iconSvg(name, 16);
    assert.match(svg, /^<svg class="dango-icon" width="16" height="16" viewBox="0 0 24 24"/, name);
    assert.match(svg, /stroke="currentColor"/, name);
    assert.doesNotMatch(svg, /<script|on\w+=|href=/, name);
  }
  // Unknown / hostile names fall back to sparkle, never interpolate.
  const hostile = icons.iconSvg('"><script>alert(1)</script>', 16);
  assert.doesNotMatch(hostile, /script|alert/);
  assert.equal(icons.hasIcon('bell'), true);
  assert.equal(icons.hasIcon('nope'), false);
  // Size is clamped.
  assert.match(icons.iconSvg('bell', 9999), /width="64"/);
  assert.match(icons.iconSvg('bell', 1), /width="10"/);
});

test('r17 icons: every tab, empty state, mischief act and partner has an icon', () => {
  for (const id of firstRun.TAB_IDS) {
    assert.ok(icons.hasIcon(icons.TAB_ICONS[id]), 'tab icon ' + id);
    assert.doesNotMatch(firstRun.TAB_META[id].label, /[\u{1F000}-\u{1FAFF}]/u, 'tab label emoji-free ' + id);
  }
  for (const [key, spec] of Object.entries(firstRun.EMPTY_STATES)) {
    assert.ok(icons.hasIcon(spec.icon), 'empty state icon ' + key);
  }
  const acts = mischief.ACTS || mischief.MISCHIEF_ACTS || [];
  assert.ok(acts.length >= 7, 'mischief catalog present');
  for (const act of acts) assert.ok(icons.hasIcon(act.icon), 'act icon ' + act.id);
  for (const partner of firstRun.PARTNERS) {
    assert.ok(icons.hasIcon(partner.icon), 'partner icon ' + partner.id);
    assert.equal(partner.emoji, undefined, 'partner emoji field retired');
  }
});

test('r17 zero emoji: web + docs chrome carries no pictographs', () => {
  // Typographic symbols that are part of the product language stay:
  // star currency, check/cross, music note, clock face, geometric marks.
  const keep = new Set([...'★✦✓✕♪◷○◇▲↩→←·—–…']);
  const pictograph = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\uFE0F]/gu;
  const offenders = [];
  for (const base of ['web', 'docs']) {
    for (const file of walk(path.join(root, base), [])) {
      const text = fs.readFileSync(file, 'utf8');
      for (const ch of text.match(pictograph) || []) {
        if (!keep.has(ch)) offenders.push(path.relative(root, file) + ' U+' + ch.codePointAt(0).toString(16));
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('r17 finish: modes cycle, hostile values normalize to storybook', () => {
  assert.deepEqual([...finish.MODES], ['storybook', 'sticker', 'off']);
  assert.equal(finish.nextMode('storybook'), 'sticker');
  assert.equal(finish.nextMode('sticker'), 'off');
  assert.equal(finish.nextMode('off'), 'storybook');
  assert.equal(finish.normalizeMode('garbage'), 'storybook');
  assert.equal(finish.normalizeMode(null), 'storybook');
  for (const mode of finish.MODES) assert.ok(finish.MODE_LABELS[mode].length >= 3);
  // Recipe stays subtle: ink is translucent warm brown, wash is faint,
  // so hat / tail rings / orange identity shapes survive the finish.
  assert.match(finish.SPEC.inkColor, /rgba\(74, 44, 26, 0\.\d+\)/);
  assert.ok(finish.SPEC.inkRadiusRatio < 0.03);
  assert.ok(finish.SPEC.stickerRadiusRatio > finish.SPEC.inkRadiusRatio);
});

test('r17 finish: dilation ring and deterministic grain', () => {
  const offs = finish.dilationOffsets(3, 12);
  assert.equal(offs.length, 12);
  for (const o of offs) assert.ok(Math.abs(Math.hypot(o.x, o.y) - 3) < 1e-9);
  assert.deepEqual(finish.dilationOffsets(0, 12), []);
  const a = finish.grainPoints(100, 80, 50, 42);
  const b = finish.grainPoints(100, 80, 50, 42);
  assert.deepEqual(a, b, 'same seed, same paper');
  assert.notDeepEqual(a, finish.grainPoints(100, 80, 50, 43));
  for (const p of a) {
    assert.ok(p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 80);
    assert.ok(p.a > 0 && p.a <= 1);
  }
});

test('r17 wiring: renderer hosts, wardrobe toggle, module registry', () => {
  const renderer = read('web/engine/sprite-renderer.js');
  assert.match(renderer, /storybookFinish\.drawFinishedCanvas\(ctx, offCanvas/);
  assert.match(renderer, /storybookFinish\.drawFinishedFrame\(ctx, mfSrc/);
  assert.match(renderer, /!electricFlash/, 'thunderbolt flash bypasses finish');
  assert.ok(renderer.split('\n').length - 1 <= 2150, 'sprite-renderer ceiling held');
  const engine = read('web/engine/pet-engine.js');
  assert.ok(engine.split('\n').length - 1 <= 7300, 'pet-engine ceiling held');
  assert.match(engine, /iconSet\.iconSpan\(document, glyph, 14\)/, 'status bubble svg icon');
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /btn-pref-finish/);
  assert.match(wardrobe, /fin\.setMode\(fin\.nextMode/);
  const app = read('web/app.js');
  assert.match(app, /iconSet: 'engine\/icon-set\.js'/);
  assert.match(app, /storybookFinish: 'engine\/storybook-finish\.js'/);
  assert.match(app, /iconSvg\(muted \? 'volumeOff' : 'volume'/);
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/icon-set.js') < index.indexOf('engine/sprite-renderer.js'),
    'icon set loads before renderer');
  assert.ok(index.indexOf('engine/storybook-finish.js') < index.indexOf('engine/sprite-renderer.js'),
    'finish loads before renderer');
  const registry = read('web/tools/registry.js');
  assert.match(registry, /TAB_ICONS\[plugin\.id\]/, 'tab bar renders svg icons');
});

test('r17 css: icon ink token, type scale, micro-interactions, reduced motion', () => {
  const css = read('web/css/style.css');
  assert.match(css, /--icon-ink: #7A4A2B/);
  assert.match(css, /html\[data-theme="night"\] \{ --icon-ink:/);
  assert.match(css, /--fs-caption: 11px/);
  assert.match(css, /--fs-display: 15px/);
  assert.match(css, /\.tab-btn\.active::after \{ transform: scaleX\(1\)/);
  assert.match(css, /\.px-btn:active:not\(:disabled\) \{ transform: scale\(0\.97\)/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /animation: none/);
  assert.match(reduced, /transition: none/);
});
