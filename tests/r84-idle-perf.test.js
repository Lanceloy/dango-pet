'use strict';
// R84 idle CPU / isInteractivePoint forced layout (D audit residual).
// Quantified before: skeletal cat pinned the 33ms slow tier in ANY
// non-nap state (30fps fullscreen-overlay damage while resting,
// breathing 0.42Hz); calm 66ms tier defined but unused; cursor poll
// drove isInteractivePoint up to 62.5Hz with per-call array +
// 5x getElementById + rect per visible node (forced sync layout when
// panel/say/theme had dirtied it); perf-audit gated only 3 ticks +
// a 160MB heap budget, payload/frame tiers/poll/dirty area ungated;
// shell heartbeat re-issued setIgnoreMouseEvents every 1.5s.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const budget = require('../web/engine/perf-budget.js');
const decide = budget.decideFrameIntervalMs;
const F = budget.FRAME_INTERVAL_MS;

test('r84 frame matrix: resting states meet idle ceilings', () => {
  const ceil = budget.IDLE_FRAME_CEILING_MS;
  assert.equal(decide({ boneChar: true, state: 'idle' }), F.calm, 'bone pure idle drops to calm');
  assert.ok(decide({ boneChar: true, state: 'idle' }) <= ceil.boneIdle);
  assert.equal(decide({ state: 'idle' }), F.idle, 'panda idle unchanged');
  assert.ok(decide({ state: 'idle' }) <= ceil.pandaIdle);
  assert.equal(decide({ boneChar: true, state: 'nap' }), F.nap);
  assert.equal(decide({ state: 'nap' }), F.nap);
  assert.equal(decide({ boneChar: true, state: 'walk' }), F.slow, 'bone walk stays slow');
  assert.equal(decide({ state: 'walk' }), F.slow);
  assert.equal(decide({}), F.idle, 'empty snapshot = panda idle');
  assert.equal(decide(), F.idle);
});

test('r84 frame matrix: micro-motion and slow signals promote to slow', () => {
  // Blink/ear/gaze bursts alias at calm (Gemini R84 review).
  assert.equal(decide({ boneChar: true, state: 'idle', boneMicro: true }), F.slow);
  assert.equal(decide({ boneChar: true, state: 'idle', blink01: 0.5 }), F.slow);
  assert.equal(decide({ boneChar: true, state: 'idle', squashY: 0.99 }), F.slow);
  assert.equal(decide({ boneChar: true, state: 'idle', slowParticles: true }), F.slow);
  // Settled values do not promote.
  assert.equal(decide({ boneChar: true, state: 'idle', blink01: 0.02, squashX: 1, squashY: 1 }), F.calm);
});

test('r84 frame matrix: active signals still force full rate', () => {
  const full = [
    { boneMotion: true }, { boneTurning: true }, { dragging: true },
    { dodge: true }, { fastParticles: true }, { food: true },
    { airborne: true }, { bounce: 1 }, { vy: -50 }, { vx: 30 },
    { squashVX: 0.1 }, { squashVY: -0.1 }, { directorFull: true },
    { spatialActive: true }, { state: 'pat' }, { state: 'lifted' }
  ];
  for (const s of full) {
    assert.equal(decide({ boneChar: true, state: 'idle', ...s }), 0, JSON.stringify(s));
  }
  // Sub-threshold physics does not pin full rate.
  assert.equal(decide({ boneChar: true, state: 'idle', vy: 1, vx: 2, squashVX: 0.049 }), F.calm);
});

test('r84 bone microMotionActive: gaze settle promotes, settled rests', () => {
  const bone = require('../web/engine/bone-cat.js');
  const cat = bone.createBoneCat();
  cat.update(1 / 15);
  assert.equal(cat.microMotionActive, false, 'fresh settled cat rests at calm');
  cat.setGaze(1, 0);
  assert.equal(cat.microMotionActive, true, 'gaze far from target promotes');
  for (let i = 0; i < 12; i++) cat.update(1 / 30); // 0.4s, before first blink (>=1.6s)
  assert.equal(cat.microMotionActive, false, 'gaze settled back to calm');
  const src = read('web/engine/bone-cat.js');
  assert.match(src, /get microMotionActive\(\) \{[^}]*blink\.phase >= 0/);
  assert.match(src, /earSpringL\.x/);
  assert.match(src, /gaze\.tx - gaze\.x/);
});

function fakeNode(rect, hidden) {
  return {
    isConnected: true,
    rect,
    reads: 0,
    classList: { contains: (c) => c === 'hidden' && Boolean(hidden) },
    getBoundingClientRect() { this.reads += 1; return this.rect; }
  };
}
function fakeObserverClass(store) {
  return class {
    constructor(cb) { this.cb = cb; this.observed = []; store.push(this); }
    observe(node, opts) { this.observed.push({ node, opts }); }
    disconnect() { this.observed = []; }
    fire() { this.cb([]); }
  };
}

test('r84 rect cache: reads once, hits after, pad and hidden honoured', () => {
  const mos = []; const ros = [];
  const pill = fakeNode({ left: 1800, right: 1900, top: 16, bottom: 48, width: 100, height: 32 });
  const panel = fakeNode({ left: 1500, right: 1832, top: 62, bottom: 600, width: 332, height: 538 }, true);
  const cache = budget.createInteractiveRectCache({
    resolveNodes: () => [pill, panel, null],
    rootNode: fakeNode({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
    MutationObserverImpl: fakeObserverClass(mos),
    ResizeObserverImpl: fakeObserverClass(ros),
    pad: 4
  });
  assert.equal(cache.caching, true);
  assert.equal(cache.test(1850, 30), true, 'inside pill');
  assert.equal(pill.reads, 1);
  assert.equal(panel.reads, 0, 'hidden node never read');
  for (let i = 0; i < 60; i++) cache.test(100 + i, 500);
  assert.equal(pill.reads, 1, '60 cursor moves, still one rect read');
  assert.ok(cache.stats.cacheHits >= 60);
  assert.equal(cache.test(1797, 30), true, 'within 4px pad');
  assert.equal(cache.test(1795, 30), false, 'outside pad');
  // Observers wired: attributes only, no subtree (panel churn tax).
  assert.equal(mos.length, 1);
  assert.ok(mos[0].observed.every((o) => o.opts && o.opts.attributes === true && !o.opts.subtree));
  assert.equal(ros[0].observed.length, 2, 'RO on both nodes');
});

test('r84 rect cache: every invalidation path forces a fresh read', () => {
  const mos = []; const ros = [];
  const pill = fakeNode({ left: 1800, right: 1900, top: 16, bottom: 48, width: 100, height: 32 });
  const cache = budget.createInteractiveRectCache({
    resolveNodes: () => [pill],
    MutationObserverImpl: fakeObserverClass(mos),
    ResizeObserverImpl: fakeObserverClass(ros)
  });
  cache.test(0, 0);
  assert.equal(pill.reads, 1);
  mos[0].fire(); // class/style mutation (menu shown, theme, ...)
  cache.test(0, 0);
  assert.equal(pill.reads, 2, 'mutation invalidates');
  ros[0].fire(); // size change (label text, font swap, reflow)
  cache.test(0, 0);
  assert.equal(pill.reads, 3, 'resize-observer invalidates');
  cache.invalidate(); // host: window resize / fonts
  cache.test(0, 0);
  assert.equal(pill.reads, 4, 'explicit invalidate');
  // Moved node: stale rect must not classify after invalidation.
  pill.rect = { left: 100, right: 200, top: 16, bottom: 48, width: 100, height: 32 };
  cache.invalidate();
  assert.equal(cache.test(1850, 30), false, 'old position no longer interactive');
  assert.equal(cache.test(150, 30), true, 'new position interactive');
});

test('r84 rect cache: disconnected node re-resolves; no observers = live reads', () => {
  const mos = [];
  let current = fakeNode({ left: 0, right: 50, top: 0, bottom: 50, width: 50, height: 50 });
  const cache = budget.createInteractiveRectCache({
    resolveNodes: () => [current],
    MutationObserverImpl: fakeObserverClass(mos),
    ResizeObserverImpl: null
  });
  assert.equal(cache.test(25, 25), true);
  current.isConnected = false;
  current = fakeNode({ left: 500, right: 550, top: 0, bottom: 50, width: 50, height: 50 });
  assert.equal(cache.test(25, 25), false, 'replaced node, old rect dropped');
  assert.equal(cache.test(525, 25), true);

  const live = fakeNode({ left: 0, right: 50, top: 0, bottom: 50, width: 50, height: 50 });
  const noCache = budget.createInteractiveRectCache({ resolveNodes: () => [live] });
  assert.equal(noCache.caching, false);
  noCache.test(25, 25); noCache.test(25, 25);
  assert.equal(live.reads, 2, 'fallback reads live every call (old behaviour)');
  // Zero-size rect never interactive.
  const zero = fakeNode({ left: 10, right: 10, top: 10, bottom: 10, width: 0, height: 0 });
  const zc = budget.createInteractiveRectCache({
    resolveNodes: () => [zero],
    MutationObserverImpl: fakeObserverClass([])
  });
  assert.equal(zc.test(10, 10), false);
});

test('r84 budgets: poll floors, dirty fraction, payload, slack', () => {
  const cursorFollow = require('../web/engine/cursor-follow.js');
  for (const [k, floor] of Object.entries(budget.CURSOR_POLL_FLOOR_MS)) {
    assert.ok(cursorFollow.CONFIG[k] >= floor, `${k} ${cursorFollow.CONFIG[k]} >= floor ${floor}`);
  }
  assert.equal(cursorFollow.shouldSendCursor(
    { x: 5, y: 5, inside: true }, { x: 5, y: 5, inside: true }), false, 'still cursor sends nothing');
  const frac = budget.dirtyRectFraction(160, 1920, 1080);
  assert.ok(Math.abs(frac - 0.139) < 0.005, `dirty fraction ${frac}`);
  assert.ok(frac <= budget.DIRTY_RECT_FRACTION_CAP);
  assert.equal(budget.dirtyRectFraction(0, 1920, 1080), 1, 'invalid input fails closed');
  assert.ok(budget.PAYLOAD_BUDGET.gzipBytes >= 374 * 1024, 'cap above measured 374KB');
  assert.ok(budget.PAYLOAD_BUDGET.compileMedianMs >= 40, 'compile cap keeps CI headroom');
  assert.ok(budget.FRAME_SCHEDULER_SLACK_MS > 0 && budget.FRAME_SCHEDULER_SLACK_MS < F.slow);
  assert.equal(budget.TICK_BUDGET_MS.boneIdleTick, 0.2);
  assert.equal(budget.MEMORY_BUDGET.heapGrowthBytesPer10kTicks, 4 * 1024 * 1024);
});

test('r84 wiring: engine, shell and audit use the budget contract', () => {
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /perfBudget\.decideFrameIntervalMs\(\{/);
  assert.match(engine, /boneMicro: Boolean\(bone && bone\.microMotionActive\)/);
  assert.match(engine, /intervalMs - perfBudget\.FRAME_SCHEDULER_SLACK_MS/);
  assert.match(engine, /perfBudget\.createInteractiveRectCache\(\{/);
  assert.match(engine, /window\.addEventListener\('resize', \(\) => interactiveRectCache\.invalidate\(\)\)/);
  assert.match(engine, /loadingdone/);
  assert.match(engine, /const span = perfBudget\.DIRTY_SPAN;/);
  // Hot path no longer allocates / re-queries per cursor move.
  const fn = engine.slice(engine.indexOf('function isInteractivePoint'));
  assert.ok(!fn.slice(0, 600).includes('getElementById'), 'no per-call getElementById');
  assert.ok(!fn.slice(0, 600).includes('getBoundingClientRect'), 'no per-call rect read');

  const main = read('main.js');
  assert.match(main, /if \(!changed && next\) return;/);
  assert.match(main, /if \(changed\) win\.setIgnoreMouseEvents\(false\);/);

  const audit = read('scripts/perf-audit.mjs');
  assert.match(audit, /PAYLOAD_BUDGET/);
  assert.match(audit, /decideFrameIntervalMs/);
  assert.match(audit, /CURSOR_POLL_FLOOR_MS/);
  assert.match(audit, /dirtyRectFraction\(160, 1920, 1080\)/);
  assert.match(audit, /boneIdleTick/);
  assert.match(audit, /if \(!heapWithin && global\.gc\) breached = true;/);
});
