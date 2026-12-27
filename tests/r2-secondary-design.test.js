// R2: secondary-motion spring chains, continuous-parameter audit, and the
// storybook-western-town design system (tokens + contrast floor).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SM = require('../web/engine/secondary-motion.js');
const AD = require('../web/engine/action-director.js');
const root = path.join(__dirname, '..');

function advance(dir, sec, dt, ctx) {
  const step = dt || 1 / 60;
  for (let t = 0; t < sec; t += step) dir.tick(step, ctx || { petState: 'idle' });
}

test('r2 spring chain: tip lags root, settles to rest, clamps hold', () => {
  const chain = SM.createChain([18, 14, 10.5], 0.45, 2.4);
  // Step target: root must move first, tip last (follow-through delay).
  chain.step(1 / 60, 1.5, 0, {});
  assert.ok(chain.segs[0].x > chain.segs[1].x, 'root leads mid');
  assert.ok(chain.segs[1].x >= chain.segs[2].x, 'mid leads tip');
  assert.ok(chain.segs[2].x < 0.2, `tip barely moved on frame 1, got ${chain.segs[2].x}`);
  // Settle at target, then back to exact rest.
  for (let i = 0; i < 180; i++) chain.step(1 / 60, 1.5, 0, {});
  assert.ok(Math.abs(chain.segs[2].x - 1.5) < 0.02, 'tip reaches target');
  for (let i = 0; i < 240; i++) chain.step(1 / 60, 0, 0, {});
  assert.equal(chain.segs[0].x, 0);
  assert.equal(chain.segs[2].x, 0);
  assert.ok(chain.isSettled());
  // Violent target never exceeds clamp.
  const wild = SM.createChain([18, 14, 10.5], 0.45, 2.4);
  for (let i = 0; i < 120; i++) {
    wild.step(1 / 60, i % 2 ? 50 : -50, 50, {});
    for (const seg of wild.segs) {
      assert.ok(Math.abs(seg.x) <= 2.4 && Math.abs(seg.y) <= 2.4, 'clamp holds');
      assert.ok(Number.isFinite(seg.x) && Number.isFinite(seg.y), 'no NaN');
    }
  }
  // dt spike (tab hitch) stays bounded.
  const spike = SM.createChain([26], 0.42, 1.1);
  spike.step(0.25, 1, 1, {});
  assert.ok(Math.abs(spike.segs[0].x) <= 1.1);
});

test('r2 secondary motion: impulse pops hat, ears lag, reduced/lazy dampen', () => {
  const run = (opts) => {
    const m = SM.createSecondaryMotion();
    m.impulse(1, Boolean(opts && opts.reducedMotion), Boolean(opts && opts.lazy));
    let minHat = 0;
    let maxEar = 0;
    for (let i = 0; i < 60; i++) {
      const o = m.step(Object.assign({
        dt: 1 / 60, vx: 0, vy: 0, state: 'idle', timeSec: i / 60,
        tailRootY: 0
      }, opts || {}));
      minHat = Math.min(minHat, o.hatY);
      maxEar = Math.max(maxEar, Math.abs(o.earYL));
    }
    return { m, minHat, maxEar };
  };
  const normal = run({});
  assert.ok(normal.minHat < -0.8, `hat pops up, got ${normal.minHat}`);
  assert.ok(normal.maxEar > 0.1, 'ears bounce after impulse');
  const reduced = run({ reducedMotion: true });
  assert.ok(Math.abs(reduced.minHat) < Math.abs(normal.minHat) * 0.6,
    'reduced-motion hat pop strongly dampened');
  const lazy = run({ lazy: true });
  assert.ok(Math.abs(lazy.minHat) < Math.abs(normal.minHat),
    'lazy (orange cat) profile is smaller/slower');
  // Settles: impulse energy decays to ~0 within ~1.5s.
  const m = SM.createSecondaryMotion();
  m.impulse(1, false);
  assert.ok(m.impulseEnergy() > 1);
  for (let i = 0; i < 120; i++) {
    m.step({ dt: 1 / 60, vx: 0, vy: 0, state: 'idle', timeSec: i / 60 });
  }
  assert.ok(m.impulseEnergy() < 0.05, `energy settled, got ${m.impulseEnergy()}`);
});

test('r2 secondary motion: walk sway/breath continuous, scarf trails velocity', () => {
  const m = SM.createSecondaryMotion();
  let prevSway = null;
  let maxDelta = 0;
  let scarfTipX = 0;
  for (let i = 0; i < 240; i++) {
    const o = m.step({
      dt: 1 / 60, vx: 120, vy: 0, dir: 1, state: 'walk', timeSec: i / 60
    });
    if (prevSway !== null) maxDelta = Math.max(maxDelta, Math.abs(o.bodySwayX - prevSway));
    prevSway = o.bodySwayX;
    scarfTipX = o.scarfX[2];
    assert.ok(o.breath >= 0 && o.breath <= 1);
  }
  assert.ok(maxDelta < 0.1, `sway per-frame delta small, got ${maxDelta}`);
  assert.ok(scarfTipX < -0.15, `scarf trails behind travel, got ${scarfTipX}`);
  // Idle breathing rises and falls smoothly (no binary toggle).
  const idle = SM.createSecondaryMotion();
  const breaths = [];
  for (let i = 0; i < 180; i++) {
    breaths.push(idle.step({ dt: 1 / 60, vx: 0, vy: 0, state: 'idle', timeSec: i / 60 }).breath);
  }
  assert.ok(Math.max(...breaths) > 0.9 && Math.min(...breaths) < 0.1);
  assert.ok(breaths.some((b) => b > 0.2 && b < 0.8), 'breath takes intermediate values');
});

test('r2 continuity audit: pose params never jump binary/integer steps', () => {
  // Tool reaction beat + ear/mouth ramps: sample every frame, bound deltas.
  const dir = AD.createActionDirector();
  dir.emit('sys.volume.change', { kind: 'up' });
  let prev = { beat: 0, ear: 0, mouth: 0 };
  let sawIntermediate = false;
  for (let i = 0; i < 90; i++) {
    dir.tick(1 / 60, { petState: 'idle' });
    const p = dir.pose;
    assert.ok(Math.abs(p.reactionBeat - prev.beat) <= 0.35,
      `reactionBeat jump ${prev.beat} -> ${p.reactionBeat}`);
    assert.ok(Math.abs(p.earPerk - prev.ear) <= 0.35, 'earPerk jump');
    assert.ok(Math.abs(p.mouthOpen - prev.mouth) <= 0.35, 'mouthOpen jump');
    if (p.earPerk > 0.05 && p.earPerk < 0.95) sawIntermediate = true;
    prev = { beat: p.reactionBeat, ear: p.earPerk, mouth: p.mouthOpen };
  }
  assert.ok(sawIntermediate, 'earPerk passes through intermediate values');

  // Gaze + head tilt slew continuously toward target.
  const g = AD.createActionDirector();
  g.emit('cursor.near', { dx: 300, dy: 120, speed: 0 });
  let prevTilt = 0;
  let tiltIntermediate = false;
  for (let i = 0; i < 60; i++) {
    g.tick(1 / 60, { petState: 'idle' });
    assert.ok(Math.abs(g.pose.headTilt - prevTilt) <= 0.3, 'headTilt jump');
    if (Math.abs(g.pose.headTilt) > 0.1 && Math.abs(g.pose.headTilt) < 1.8) tiltIntermediate = true;
    prevTilt = g.pose.headTilt;
  }
  assert.ok(tiltIntermediate, 'headTilt proportional, not 0/2 steps');

  // Dodge arc is one continuous hop (no 0.5/1 steps).
  const d = AD.createActionDirector();
  const res = d.emit('cursor.dodge', {
    cursorX: 380, cursorY: 500, cursorVx: 1200, cursorVy: 0,
    petX: 500, petY: 500, windowWidth: 1200
  });
  assert.equal(res.accepted, true);
  let prevArc = 0;
  let peak = 0;
  let arcIntermediate = false;
  for (let i = 0; i < 60; i++) {
    d.tick(1 / 60, { petState: 'idle' });
    assert.ok(Math.abs(d.pose.dodgeArc - prevArc) <= 0.4,
      `dodgeArc jump ${prevArc} -> ${d.pose.dodgeArc}`);
    if (d.pose.dodgeArc > 0.05 && d.pose.dodgeArc < 0.95) arcIntermediate = true;
    peak = Math.max(peak, d.pose.dodgeArc);
    prevArc = d.pose.dodgeArc;
  }
  assert.ok(peak > 0.8 && arcIntermediate, 'dodge arc peaks through intermediates');

  // Nap progress eases; hat/tail/scarf pose fields are finite + continuous.
  const n = AD.createActionDirector();
  n.emit('pet.nap.start');
  let prevNap = 0;
  for (let i = 0; i < 90; i++) {
    n.tick(1 / 60, { petState: 'nap' });
    assert.ok(Math.abs(n.pose.napProgress - prevNap) <= 0.2, 'napProgress jump');
    prevNap = n.pose.napProgress;
    for (const k of ['earLagYL', 'earLagYR', 'hatLagX', 'hatLagY', 'hatRot',
      'scarf0X', 'scarf1Y', 'scarf2X', 'tailSeg0X', 'tailSeg1Y', 'tailSeg2Y',
      'bodySwayX', 'bodyBobY', 'breath']) {
      assert.ok(Number.isFinite(n.pose[k]), `pose.${k} finite`);
    }
  }
  assert.equal(n.pose.napProgress, 1);
});

test('r2 blink/breath envelopes are continuous', () => {
  const total = SM.blinkTotalDur();
  assert.ok(total > 0.15 && total < 0.35);
  let prev = 0;
  let peak = 0;
  for (let t = 0; t <= total; t += 1 / 240) {
    const c = SM.blinkEnvelope(t);
    assert.ok(Math.abs(c - prev) <= 0.08, `blink jump at ${t}`);
    peak = Math.max(peak, c);
    prev = c;
  }
  assert.equal(peak, 1);
  assert.equal(SM.blinkEnvelope(0), 0);
  assert.equal(SM.blinkEnvelope(total + 0.1), 0);
  // Easing family endpoints + monotonic start envelope.
  assert.equal(SM.envelope('start', 0), 0);
  assert.equal(SM.envelope('start', 1), 1);
  assert.equal(SM.envelope('stop', 1), 1);
  assert.equal(SM.envelope('stop', 0), 0);
  assert.equal(SM.envelope('start', 0.5), 0.5);
  assert.ok(SM.envelope('start', 0.1) < 0.05, 'smoothstep soft entry, no first-frame jump');
});

// WCAG relative luminance / contrast ratio.
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('r2 design system: town tokens exist, night theme, contrast floor', () => {
  const css = fs.readFileSync(path.join(root, 'web/css/style.css'), 'utf8');
  for (const token of ['--town-cream: #F7EEDD', '--town-sunset: #E08A4C',
    '--town-cactus: #7A9B6D', '--town-tavern: #B5543F', '--town-night: #3E4A6B',
    '--town-brown: #4A3428', '--surface-paper', '--surface-raised',
    '--ink-primary', '--border-strong', '--wood-mid', '--font-display',
    '--radius-lg', '--press-depth', '--ease-tactile']) {
    assert.ok(css.includes(token), `missing design token ${token}`);
  }
  assert.ok(css.includes('html[data-theme="night"]'), 'night lantern theme exists');
  // Components consume tokens (panel/bubble/menu/buttons), not raw palette.
  const r2css = css.slice(css.indexOf('R2 DESIGN SYSTEM'));
  for (const sel of ['#toolbox-panel', '#speech-bubble', '#context-menu',
    '#toolbox-pill', '.px-btn.primary', '.ctx-item']) {
    const idx = r2css.indexOf(sel);
    assert.ok(idx >= 0 && r2css.slice(idx, idx + 700).includes('var(--'),
      `${sel} uses design tokens`);
  }
  // Text contrast floor 4.5:1 for every text-bearing pair, day + night.
  const pairs = [
    ['#4A3428', '#F7EEDD'], // day body on paper
    ['#4A3428', '#FCF6EA'], // day body on raised
    ['#6E5241', '#F7EEDD'], // day muted
    ['#9B3F2C', '#F7EEDD'], // day danger text
    ['#2B1D15', '#E08A4C'], // ink on sunset primary
    ['#2B1D15', '#7A9B6D'], // ink on cactus green
    ['#F7EEDD', '#3E4A6B'], // cream on night blue
    ['#F7EEDD', '#252C3F'], // night body on panel
    ['#F7EEDD', '#313A54'], // night body on raised
    ['#C8BDA9', '#252C3F'], // night muted
    ['#E38A76', '#252C3F']  // night danger
  ];
  for (const [fg, bg] of pairs) {
    assert.ok(contrast(fg, bg) >= 4.5,
      `contrast ${fg} on ${bg} = ${contrast(fg, bg).toFixed(2)} < 4.5`);
  }
});

test('r2 wiring: script order, day/night toggle, continuous blink in engine', () => {
  const html = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const smIdx = html.indexOf('engine/secondary-motion.js');
  const adIdx = html.indexOf('engine/action-director.js');
  assert.ok(smIdx >= 0 && adIdx > smIdx, 'secondary-motion loads before director');
  const engine = fs.readFileSync(path.join(root, 'web/engine/pet-engine.js'), 'utf8');
  assert.ok(engine.includes("storage.get('dayNightEnabled', true)"), 'day/night default on');
  assert.ok(engine.includes('blinkEnvelope'), 'engine uses continuous blink');
  assert.ok(engine.includes('directorTickCtx.lazy'), 'lazy profile wired for orange cat');
  const wardrobe = fs.readFileSync(path.join(root, 'web/tools/wardrobe.js'), 'utf8');
  assert.ok(wardrobe.includes('btn-pref-daynight'), 'day/night toggle in wardrobe');
  const app = fs.readFileSync(path.join(root, 'web/app.js'), 'utf8');
  assert.ok(app.includes('secondaryMotion'), 'bootstrap verifies secondary module');
});
