#!/usr/bin/env node
// R25 performance audit — repeatable, zero-dependency, read-only.
//
// Measures what a desktop pet actually costs:
//   1. startup payload: every script index.html loads (bytes + gzip) and
//      V8 parse/compile time for the whole set;
//   2. pure-subsystem tick averages against perf-budget.js ceilings;
//   3. long-run retained heap over 100k mixed ticks (duo + behavior +
//      season + director), the leak tripwire — run with
//      `node --expose-gc scripts/perf-audit.mjs` for a forced-GC reading,
//      without it the number is an upper bound including uncollected junk;
//   4. the bounded-structure inventory (caps that keep a weeks-long run
//      from growing): particles, caches, journal, health log, log file.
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

// ------------------------------------------------------------- tick costs
const duo = require(join(ROOT, 'web/engine/duo-engine.js'));
const duoScripts = require(join(ROOT, 'web/data/duo-scripts.js'));
const duoLines = require(join(ROOT, 'web/data/duo-dialogue.js'));
const BE = require(join(ROOT, 'web/engine/behavior-engine.js'));
const BEHAVIORS = require(join(ROOT, 'web/data/behaviors-base.js'));
const DIALOGUES = require(join(ROOT, 'web/data/dialogue-pools.js'));
const DSL = require(join(ROOT, 'web/engine/condition-dsl.js'));
const AD = require(join(ROOT, 'web/engine/action-director.js'));
const season = require(join(ROOT, 'web/engine/season-env.js'));
const town = require(join(ROOT, 'web/engine/town-engine.js'));

const d = duo.createDuoDirector({
  scripts: duoScripts.scripts, lines: duoLines.lines, rng: seededRng(7), persisted: null
});
const env = {
  nowMs: 1000000, hour: 15, minute: 0, dateKey: '2026-12-27', quiet: false, focus: false,
  bondLevel: 5, primaryX: 600, primaryY: 900, primaryDir: 1, primaryState: 'idle',
  primarySpatial: '', primaryVoice: 'tuanzi', secondaryVoice: 'juzi',
  W: 1600, groundY: 900, reducedMotion: false, primaryBusy: false
};
d.setMode('resident'); d.setSecondaryId('pixel-cat'); d.summon(env.nowMs, env);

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
const field = season.createAmbientField({ rng: seededRng(5) });
const plan = { layers: [{ kind: 'snow', count: 36 }, { kind: 'star', count: 20 }], total: 56, cap: 36, suppressed: false };
const box = { cx: 600, groundY: 900, halfW: 260, top: 580 };
const townMap = Object.create(null);
let townNow = new Date(2026, 11, 27, 12, 0).getTime();
const townStore = town.createTownStore({
  storage: { get: (k, dv) => (k in townMap ? townMap[k] : dv), set: (k, v) => { townMap[k] = v; } },
  now: () => townNow, rng: seededRng(3), getCharId: () => 'cowboy-panda'
});

const ticks = {
  duoTick: avgMs(5000, () => { env.nowMs += 33; d.tick(33, env); }),
  behaviorDecide: avgMs(5000, (i) => eng.tick(snap, 1000000 + i * 1000)),
  dslEvaluate: avgMs(20000, () => DSL.evaluate(cond, snap)),
  directorTick: avgMs(5000, () => director.tick(0.033, {})),
  seasonStep: avgMs(5000, () => field.tick(0.066, plan, box)),
  townStoreOp: avgMs(2000, () => { townNow += 60000; townStore.getSnapshot(); })
};
const tickReport = {};
let breached = false;
for (const [name, avg] of Object.entries(ticks)) {
  const within = budget.withinTickBudget(name, avg);
  if (!within) breached = true;
  tickReport[name] = { avgMs: round(avg), budgetMs: budget.TICK_BUDGET_MS[name], within };
}

// ------------------------------------------------- long-run retained heap
for (let i = 0; i < 2000; i++) { env.nowMs += 33; d.tick(33, env); }
if (global.gc) global.gc();
const heapBefore = process.memoryUsage().heapUsed;
const LONG_TICKS = 100000;
for (let i = 0; i < LONG_TICKS; i++) {
  env.nowMs += 33;
  d.tick(33, env);
  director.tick(0.033, {});
  if (i % 10 === 0) eng.tick(snap, env.nowMs);
  if (i % 10 === 0) field.tick(0.066, plan, box);
}
if (global.gc) global.gc();
const heapGrowthBytes = process.memoryUsage().heapUsed - heapBefore;
// Budget is stated per 10k ticks; scale linearly for the 100k run.
const heapBudgetBytes = budget.MEMORY_BUDGET.heapGrowthBytesPer10kTicks * (LONG_TICKS / 10000);
const heapWithin = heapGrowthBytes <= heapBudgetBytes;
if (!heapWithin) breached = true;

// ------------------------------------------------------- bounded inventory
const caps = {
  frameIntervalMs: budget.FRAME_INTERVAL_MS,
  particleCaps: budget.PARTICLE_CAPS,
  cacheCaps: budget.CACHE_CAPS,
  meshCaps: budget.MESH_CAPS,
  healthLog: health.CAPS,
  recovery: health.RECOVERY,
  ambientParticlesNow: field.particles().length
};

const report = {
  startup: {
    scripts: srcs.length,
    totalBytes,
    gzipBytes,
    compileMedianMs,
    biggest: biggest.slice(0, 5)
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
  console.log(`caps: fx particles ${caps.particleCaps.fx}, ambient ${caps.particleCaps.ambient} ` +
    `(now ${caps.ambientParticlesNow}), image cache ${caps.cacheCaps.image}, ` +
    `bounds cache ${caps.cacheCaps.bounds}, health entries ${caps.healthLog.entries}, ` +
    `auto-reload ${caps.recovery.maxReloads}/${caps.recovery.windowMs / 60000}min`);
  console.log(report.ok ? 'perf-audit: OK' : 'perf-audit: BUDGET BREACH');
}
process.exit(report.ok ? 0 : 1);
