#!/usr/bin/env node
// R25 performance audit — repeatable, zero-dependency, read-only.
//
// Measures what a desktop pet actually costs:
//   1. startup payload: every script index.html loads (bytes + gzip) and
//      V8 parse/compile time for the whole set;
//   2. pure-subsystem tick averages against perf-budget.js ceilings;
//   3. long-run retained heap over 100k mixed ticks (behavior +
//      director), the leak tripwire — run with
//      `node --expose-gc scripts/perf-audit.mjs` for a forced-GC reading,
//      without it the number is an upper bound including uncollected junk;
//   4. the bounded-structure inventory (caps that keep a weeks-long run
//      from growing): particles, caches, health log, log file;
//   5. R84 idle contract: payload ceilings, frame-tier matrix,
//      cursor-poll floors + still-cursor dedup, dirty-rect fraction
//      (all deterministic gates; heap gates only under --expose-gc).
//
// Usage: node scripts/perf-audit.mjs [--json]
// Exit code is non-zero only when a perf-budget ceiling is breached.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const jsonOut = process.argv.includes('--json');
const budget = require(join(ROOT, 'web/engine/perf-budget.js'));
const health = require(join(ROOT, 'web/engine/health-log.js'));

function seededRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}
function avgMs(n, fn) {
  for (let i = 0; i < Math.min(200, n); i++) fn(i);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < n; i++) fn(i);
  return Number(process.hrtime.bigint() - t0) / 1e6 / n;
}
const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
let breached = false;
// Min-of-batches average: filters GC/OS spikes on shared CI (R84).
function minBatchAvgMs(batches, n, fn) {
  let best = Infinity;
  for (let b = 0; b < batches; b++) best = Math.min(best, avgMs(n, fn));
  return best;
}

// ---------------------------------------------------------- startup size
const indexHtml = readFileSync(join(ROOT, 'web/index.html'), 'utf8');
const srcs = [...indexHtml.matchAll(/<script src="([^"?]+)/g)].map((m) => m[1]);
let totalBytes = 0;
let gzipBytes = 0;
const biggest = [];
for (const src of srcs) {
  const buf = readFileSync(join(ROOT, 'web', src));
  totalBytes += buf.length;
  gzipBytes += zlib.gzipSync(buf).length;
  biggest.push({ src, bytes: buf.length });
}
biggest.sort((a, b) => b.bytes - a.bytes);

// Parse/compile the full set; median of 5 (first run pays V8 warmup).
const compileRuns = [];
for (let trial = 0; trial < 5; trial++) {
  const t0 = process.hrtime.bigint();
  for (const src of srcs) {
    new vm.Script(readFileSync(join(ROOT, 'web', src), 'utf8'), { filename: src });
  }
  compileRuns.push(Number(process.hrtime.bigint() - t0) / 1e6);
}
compileRuns.sort((a, b) => a - b);
const compileMedianMs = round(compileRuns[2], 1);

// R84 payload gates: bytes deterministic (hard), compile cap ~6x.
const payloadWithin =
  totalBytes <= budget.PAYLOAD_BUDGET.rawBytes &&
  gzipBytes <= budget.PAYLOAD_BUDGET.gzipBytes &&
  compileMedianMs <= budget.PAYLOAD_BUDGET.compileMedianMs;
if (!payloadWithin) breached = true;

// ------------------------------------------------------------- tick costs
const BE = require(join(ROOT, 'web/engine/behavior-engine.js'));
const BEHAVIORS = require(join(ROOT, 'web/data/behaviors-base.js'));
const DIALOGUES = require(join(ROOT, 'web/data/dialogue-pools.js'));
const DSL = require(join(ROOT, 'web/engine/condition-dsl.js'));
const AD = require(join(ROOT, 'web/engine/action-director.js'));

let nowMs = 1000000;

const eng = BE.createBehaviorEngine({
  behaviors: BEHAVIORS, dialoguePacks: DIALOGUES.packs, rng: seededRng(42)
});
const snap = {
  petId: 'tuanzi', hour: 10, minute: 30, weekday: 6, focus: false, quiet: false,
  energy: 60, mood: 60, petState: 'idle', edge: 'none', idleMs: 20000,
  awayHours: 0, combo: 0, weather: 'unknown', activePriority: null, event: {}
};
const cond = { all: [
  { any: [{ field: 'time.weekday', op: 'eq', value: 1 }, { field: 'time.hour', op: 'gte', value: 12 }] },
  { not: { field: 'mode.focus', op: 'eq', value: true } },
  { field: 'pet.mood', op: 'between', value: [40, 90] }
] };
const director = AD.createActionDirector();

const boneCat = require(join(ROOT, 'web/engine/bone-cat.js')).createBoneCat();
const ticks = {
  behaviorDecide: avgMs(5000, (i) => eng.tick(snap, 1000000 + i * 1000)),
  dslEvaluate: avgMs(20000, () => DSL.evaluate(cond, snap)),
  directorTick: avgMs(5000, () => director.tick(0.033, {})),
  // R84: skeletal-cat idle update at the calm tier cadence.
  boneIdleTick: minBatchAvgMs(5, 5000, () => boneCat.update(1 / 15))
};
const tickReport = {};
for (const [name, avg] of Object.entries(ticks)) {
  const within = budget.withinTickBudget(name, avg);
  if (!within) breached = true;
  tickReport[name] = { avgMs: round(avg), budgetMs: budget.TICK_BUDGET_MS[name], within };
}

// ------------------------------------------------- long-run retained heap
for (let i = 0; i < 2000; i++) { nowMs += 33; director.tick(0.033, {}); }
if (global.gc) { global.gc(); global.gc(); }
const heapBefore = process.memoryUsage().heapUsed;
const LONG_TICKS = 100000;
for (let i = 0; i < LONG_TICKS; i++) {
  nowMs += 33;
  director.tick(0.033, {});
  if (i % 10 === 0) eng.tick(snap, nowMs);
}
if (global.gc) { global.gc(); global.gc(); }
const heapGrowthBytes = process.memoryUsage().heapUsed - heapBefore;
// Budget is stated per 10k ticks; scale linearly for the 100k run.
// R84: without forced GC the reading is uncollected garbage (V8
// nursery alone can hold several MB), so the gate only binds when
// global.gc exists; otherwise it is reported as an upper bound.
const heapBudgetBytes = budget.MEMORY_BUDGET.heapGrowthBytesPer10kTicks * (LONG_TICKS / 10000);
const heapWithin = heapGrowthBytes <= heapBudgetBytes;
if (!heapWithin && global.gc) breached = true;

// ------------------------------------------------- R84 idle contract
// Deterministic gates: frame-tier matrix, cursor-poll floors +
// still-cursor dedup, dirty-rect area fraction. No timing involved.
const decide = budget.decideFrameIntervalMs;
const ceil = budget.IDLE_FRAME_CEILING_MS;
const frameMatrix = {
  boneIdle: decide({ boneChar: true, state: 'idle' }),
  boneMicro: decide({ boneChar: true, state: 'idle', boneMicro: true }),
  pandaIdle: decide({ state: 'idle' }),
  nap: decide({ boneChar: true, state: 'nap' }),
  walk: decide({ boneChar: true, state: 'walk' }),
  active: decide({ boneChar: true, state: 'idle', dragging: true })
};
const frameWithin =
  frameMatrix.boneIdle <= ceil.boneIdle &&
  frameMatrix.boneMicro <= ceil.walk &&
  frameMatrix.pandaIdle <= ceil.pandaIdle &&
  frameMatrix.nap <= ceil.nap &&
  frameMatrix.walk <= ceil.walk &&
  frameMatrix.active === 0;
if (!frameWithin) breached = true;

const cursorFollow = require(join(ROOT, 'web/engine/cursor-follow.js'));
const pollWithin = Object.entries(budget.CURSOR_POLL_FLOOR_MS)
  .every(([k, floor]) => cursorFollow.CONFIG[k] >= floor);
const stillDedup = cursorFollow.shouldSendCursor(
  { x: 100, y: 100, inside: true }, { x: 100, y: 100, inside: true }) === false;
if (!pollWithin || !stillDedup) breached = true;

const dirtyFraction = budget.dirtyRectFraction(160, 1920, 1080);
const dirtyWithin = dirtyFraction <= budget.DIRTY_RECT_FRACTION_CAP;
if (!dirtyWithin) breached = true;

// ------------------------------------------------------- bounded inventory
const caps = {
  frameIntervalMs: budget.FRAME_INTERVAL_MS,
  particleCaps: budget.PARTICLE_CAPS,
  healthLog: health.CAPS,
  recovery: health.RECOVERY
};

const report = {
  startup: {
    scripts: srcs.length,
    totalBytes,
    gzipBytes,
    compileMedianMs,
    biggest: biggest.slice(0, 5)
  },
  payloadWithin,
  idleContract: {
    frameMatrix, frameWithin,
    pollWithin, stillDedup,
    dirtyFraction: round(dirtyFraction, 4), dirtyWithin
  },
  ticks: tickReport,
  longRun: {
    ticks: LONG_TICKS,
    heapGrowthMB: round(heapGrowthBytes / 1048576, 2),
    heapBudgetMB: round(heapBudgetBytes / 1048576, 2),
    forcedGc: Boolean(global.gc),
    within: heapWithin
  },
  caps,
  ok: !breached
};

if (jsonOut) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`startup: ${report.startup.scripts} scripts, ` +
    `${(totalBytes / 1024).toFixed(0)}KB raw / ${(gzipBytes / 1024).toFixed(0)}KB gzip, ` +
    `V8 parse median ${compileMedianMs}ms`);
  for (const b of report.startup.biggest) {
    console.log(`  ${(b.bytes / 1024).toFixed(0)}KB  ${b.src}`);
  }
  for (const [name, t] of Object.entries(tickReport)) {
    console.log(`tick ${name}: avg ${t.avgMs}ms / budget ${t.budgetMs}ms ${t.within ? 'OK' : 'BREACH'}`);
  }
  console.log(`long-run ${LONG_TICKS} mixed ticks: heap growth ` +
    `${report.longRun.heapGrowthMB}MB / budget ${report.longRun.heapBudgetMB}MB ` +
    `(${report.longRun.forcedGc ? 'forced GC' : 'no --expose-gc, upper bound'}) ` +
    `${heapWithin ? 'OK' : 'BREACH'}`);
  console.log(`idle contract: bone idle ${frameMatrix.boneIdle}ms, panda idle ${frameMatrix.pandaIdle}ms, ` +
    `nap ${frameMatrix.nap}ms, walk ${frameMatrix.walk}ms ${frameWithin ? 'OK' : 'BREACH'}; ` +
    `cursor poll floors ${pollWithin && stillDedup ? 'OK' : 'BREACH'}; ` +
    `dirty rect ${(dirtyFraction * 100).toFixed(1)}% of 1080p ${dirtyWithin ? 'OK' : 'BREACH'}; ` +
    `payload ${payloadWithin ? 'OK' : 'BREACH'}`);
  console.log(`caps: fx particles ${caps.particleCaps.fx}, health entries ${caps.healthLog.entries}, ` +
    `auto-reload ${caps.recovery.maxReloads}/${caps.recovery.windowMs / 60000}min`);
  console.log(report.ok ? 'perf-audit: OK' : 'perf-audit: BUDGET BREACH');
}
process.exit(report.ok ? 0 : 1);
