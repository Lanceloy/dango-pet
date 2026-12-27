'use strict';
// R25: performance audit + crash recovery + diagnostics log.
// Pain points found by audit (not invented):
//  - one throwing frame killed the rAF chain forever (scheduleNextFrame
//    never ran) and froze the pet with no trace;
//  - render-process-gone / unresponsive restored the mouse but never
//    reloaded — a transparent ghost window with no pet;
//  - no log file and no renderer error handlers: the portable EXE's
//    console is invisible, so failures left nothing to report;
//  - GIF preview object URLs were never revoked (~0.8MB retained per
//    generation), corrupt-store backups accumulated unbounded;
//  - module cache-bust retry was serial (4s timeout stackable per
//    module) and the optional-character probe blocked storage init.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const health = require('../web/engine/health-log.js');

// ---------------------------------------------------------- scrubbing
test('r25 scrub: tokens, keys, data URLs, blobs and home paths redacted', () => {
  const dirty = 'fail token=abc123secret api_key: xyz789 ' +
    'Authorization: Bearer deadbeefcafe ' +
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAA ' +
    'hash ' + 'a'.repeat(64) + ' blob ' + 'Ab1+/'.repeat(20) +
    ' at C:\\Users\\lance\\AppData\\pet\\main.js and /home/lance/pet/web/app.js';
  const clean = health.scrubText(dirty, 2000);
  for (const leak of ['abc123secret', 'xyz789', 'deadbeefcafe', 'iVBORw0KGgo',
    'a'.repeat(64), 'lance']) {
    assert.ok(!clean.includes(leak), 'leaked: ' + leak);
  }
  assert.ok(clean.includes('[redacted]') || clean.includes('[data-url]'));
  assert.ok(clean.includes('main.js'), 'tail of path kept for diagnosis');
});

test('r25 scrub: control chars stripped, length capped, non-strings safe', () => {
  assert.equal(health.scrubText('a\u0000b\u001fc'), 'a b c');
  assert.ok(health.scrubText('x'.repeat(5000)).length <= health.CAPS.messageChars);
  assert.equal(health.scrubText(null), '');
  assert.equal(health.scrubText(undefined), '');
});

// ------------------------------------------------------------ ring log
test('r25 log: ring buffer hard-capped, oldest evicted', () => {
  let now = 1000000;
  const log = health.createHealthLog({ now: () => now });
  for (let i = 0; i < 500; i++) {
    now += 61000; // outside dedupe window, distinct messages
    log.record('error', 'test', 'failure number ' + i + ' variant ' + (i % 7));
  }
  const snap = log.snapshot();
  assert.ok(snap.entries.length <= health.CAPS.entries);
  assert.equal(snap.totalRecorded, 500);
});

test('r25 log: same fingerprint dedupes into a counted entry', () => {
  let now = 1000000;
  const log = health.createHealthLog({ now: () => now });
  for (let i = 0; i < 50; i++) {
    now += 1000;
    log.record('error', 'loop', 'boom at x=' + i + ' y=' + (i * 3));
  }
  const snap = log.snapshot();
  assert.equal(snap.entries.length, 1, 'volatile numbers must not split entries');
  assert.equal(snap.entries[0].count, 50);
  assert.equal(snap.errorCount, 50);
  assert.equal(snap.totalDeduped, 49);
  // Interleaved recurrence: A, B, A again — A must still dedupe even
  // though B sits newer in the ring (lastAt ordering regression).
  const log2 = health.createHealthLog({ now: () => now });
  log2.record('error', 'a', 'alpha 1');
  now += 30000; log2.record('error', 'b', 'beta 1');
  now += 30000; log2.record('error', 'a', 'alpha 2');
  now += 30000; log2.record('error', 'a', 'alpha 3');
  const snap2 = log2.snapshot();
  assert.equal(snap2.entries.length, 2);
  assert.equal(snap2.entries.find((e) => e.source === 'a').count, 3);
  // After the dedupe window a fresh entry starts.
  now += health.CAPS.dedupeWindowMs + 1;
  log.record('error', 'loop', 'boom at x=1 y=2');
  assert.equal(log.snapshot().entries.length, 2);
});

test('r25 log: level/source whitelisted, stack scrubbed and capped', () => {
  const log = health.createHealthLog({ now: () => 1 });
  const err = new Error('kaput token=supersecretvalue');
  err.stack = 'Error: kaput\n at C:\\Users\\someone\\pet\\x.js:1:1 ' + 'y'.repeat(5000);
  const entry = log.record('bogus-level', 'weird source!!', '', err);
  assert.equal(entry.level, 'info');
  assert.ok(!/[^a-zA-Z0-9._-]/.test(entry.source));
  assert.ok(!entry.message.includes('supersecretvalue'));
  assert.ok(entry.stack.length <= health.CAPS.stackChars);
  assert.ok(!entry.stack.includes('someone'));
});

// ---------------------------------------------------------- frame stats
test('r25 frames: histogram stats are O(1) and arithmetic is right', () => {
  const stats = health.createFrameStats();
  for (let i = 0; i < 100; i++) stats.record(10);
  stats.record(80); // one long frame
  stats.record(-5); stats.record(NaN); stats.record('x');
  const s = stats.summary();
  assert.equal(s.frames, 101);
  assert.equal(s.longFrames, 1);
  assert.equal(s.maxMs, 80);
  assert.ok(Math.abs(s.avgMs - (1000 + 80) / 101) < 0.01);
  assert.equal(s.buckets.reduce((a, b) => a + b, 0), 101);
  assert.ok(s.p95BucketMs !== null && s.p95BucketMs <= 16.7);
  stats.reset();
  assert.equal(stats.summary().frames, 0);
});

test('r25 frames: 100k records retain no per-frame array', () => {
  const stats = health.createFrameStats();
  for (let i = 0; i < 100000; i++) stats.record(i % 40);
  const s = stats.summary();
  assert.equal(s.frames, 100000);
  assert.equal(s.buckets.length, health.FRAME_BUCKETS_MS.length);
});

// ------------------------------------------------------ startup timeline
test('r25 startup: marks capped, deduped by name, total from navigation', () => {
  const tl = health.createStartupTimeline();
  tl.mark('navigation', 0);
  tl.mark('bootstrap', 620);
  tl.mark('storage', 700);
  tl.mark('bootstrap', 615); // re-mark updates, does not duplicate
  tl.mark('started', 1016);
  const s = tl.summary();
  assert.equal(s.totalMs, 1016);
  assert.equal(s.marks.length, 4);
  assert.equal(s.marks[1].name, 'bootstrap');
  for (let i = 0; i < 100; i++) tl.mark('m' + i, i);
  assert.ok(tl.summary().marks.length <= health.CAPS.startupMarks);
});

// ------------------------------------------------------- recovery guard
test('r25 recovery: backoff delays, budget spent stops reload loop', () => {
  const t0 = 10000000;
  let history = [];
  const delays = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const d = health.recoveryDecision(history, t0 + attempt * 5000);
    assert.equal(d.allowed, true, 'attempt ' + attempt);
    delays.push(d.delayMs);
    history = [...d.history, t0 + attempt * 5000];
  }
  assert.deepEqual(delays, [1000, 3000, 9000]);
  const spent = health.recoveryDecision(history, t0 + 20000);
  assert.equal(spent.allowed, false);
  assert.ok(spent.retryAfterMs > 0);
  // After the window slides past, recovery is allowed again.
  const later = health.recoveryDecision(history, t0 + health.RECOVERY.windowMs + 20000);
  assert.equal(later.allowed, true);
  // Garbage history never crashes the decision.
  assert.equal(health.recoveryDecision(null, t0).allowed, true);
  assert.equal(health.recoveryDecision(['x', NaN, -1], t0).allowed, true);
});

// ------------------------------------------------------------ report
test('r25 report: bounded, newest entries only, counts present', () => {
  let now = 1000000;
  const log = health.createHealthLog({ now: () => now });
  for (let i = 0; i < 40; i++) { now += 61000; log.record('error', 's' + i, 'err ' + i); }
  const text = health.formatReport({
    snapshot: log.snapshot(),
    startup: { totalMs: 1016, marks: [{ name: 'navigation', atMs: 0 }, { name: 'started', atMs: 1016 }] },
    frames: { frames: 5000, avgMs: 1.2, maxMs: 80, longFrames: 3, longFrameMs: 50 }
  });
  assert.ok(text.length <= health.CAPS.reportChars);
  assert.ok(text.includes('1016ms'));
  assert.ok(text.includes('长帧'));
  assert.ok(!text.includes('err 0\n'), 'oldest entries trimmed from report');
});

// ------------------------------------------------------------- wiring
test('r25 wiring: health-log loads first, registry covers it', () => {
  const index = read('web/index.html');
  const healthAt = index.indexOf('engine/health-log.js');
  assert.ok(healthAt > 0);
  assert.ok(healthAt < index.indexOf('engine/storage.js'), 'error handlers before other modules');
  assert.ok(healthAt < index.indexOf('engine/pet-engine.js'));
  const app = read('web/app.js');
  assert.ok(app.includes("healthLog: 'engine/health-log.js'"));
  assert.ok(app.includes('window.PetApp.healthLog'));
});

test('r25 wiring: loop survives a throwing frame, fatal after 5', () => {
  const engine = read('web/engine/pet-engine.js');
  const loopAt = engine.indexOf('function loop(now)');
  const loopSrc = engine.slice(loopAt, loopAt + 1400);
  assert.ok(loopSrc.includes('catch (err)'), 'loop catches frame errors');
  assert.ok(loopSrc.includes('loopFailures >= 5'));
  assert.ok(loopSrc.includes('dango-loop-fatal'));
  assert.ok(loopSrc.indexOf('scheduleNextFrame()') > loopSrc.indexOf('catch (err)'),
    'chain rescheduled after catch');
  assert.ok(engine.split('\n').length - 1 <= 7100, 'pet-engine ceiling held');
  const app = read('web/app.js');
  assert.ok(app.includes("addEventListener('dango-loop-fatal'"));
  assert.ok(app.includes('showReload: true'));
});

test('r25 wiring: main recovery, log file, IPC validation, tray entry', () => {
  const main = read('main.js');
  assert.ok(main.includes("require('./web/engine/health-log.js')"));
  assert.ok(main.includes('LOG_MAX_BYTES = 512 * 1024'), 'log rotation cap');
  assert.ok(main.includes("reason !== 'clean-exit'"), 'clean exit is not a crash');
  assert.ok(main.includes('scheduleRecovery'));
  assert.ok(main.includes('unresponsive-15s'), 'sustained hang only');
  assert.ok(main.includes("process.on('uncaughtException'"));
  assert.ok(main.includes("ipcMain.on('report-health'"));
  assert.ok(main.includes('healthReportTimestamps'), 'IPC rate limit');
  assert.ok(main.includes('打开日志文件夹'));
  assert.ok(main.includes('loadPetUI(true)'), 'recovery bypasses load interval');
  const preload = read('preload.js');
  assert.ok(preload.includes('reportHealth'));
  assert.ok(preload.includes("ipcRenderer.send('report-health'"));
});

test('r25 wiring: corrupt backups capped at 3 generations', () => {
  const main = read('main.js');
  assert.ok(main.includes("'.corrupt.'"));
  assert.ok(main.includes('copies.length - 3'));
});

test('r25 wiring: startup no longer serializes probe/retry', () => {
  const app = read('web/app.js');
  assert.ok(app.includes('script.async = false'), 'parallel fetch, ordered execution');
  assert.ok(app.includes('Promise.all(missing'), 'cache-bust retry parallel');
  assert.ok(app.includes('const optionalCharacterReady = loadOptionalCharacter();'));
  assert.ok(app.indexOf('await storage.init();') <
    app.indexOf('await optionalCharacterReady;'),
    'storage init overlaps the optional-character probe');
  assert.ok(app.includes("health.startup.mark('started'"));
});

test('r25 wiring: leak fixes — GIF preview URL, download revoke, readback', () => {
  const post = read('web/tools/post-office.js');
  assert.ok(post.includes('gifPreviewUrl'));
  assert.ok(post.includes('URL.revokeObjectURL(gifPreviewUrl)'));
  const importer = read('web/tools/importer.js');
  assert.ok(importer.includes('setTimeout(() => { try { URL.revokeObjectURL(url); }'),
    'pack download revoke delayed');
  const sprite = read('web/engine/sprite-renderer.js');
  assert.ok(sprite.includes("scanCanvas.getContext('2d', { willReadFrequently: true })"));
  assert.ok(importer.includes('willReadFrequently: true'));
});

test('r25 wiring: feedback report carries scrubbed diagnostics', () => {
  const guide = read('web/tools/guide-ui.js');
  assert.ok(guide.includes('health.formatReport'));
  assert.ok(guide.includes('本地诊断摘要'));
});

test('r25 perf-audit script exists and package exposes it', () => {
  const audit = read('scripts/perf-audit.mjs');
  assert.ok(audit.includes('LONG_TICKS = 100000'));
  assert.ok(audit.includes('withinTickBudget'));
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts.perf, 'node --expose-gc scripts/perf-audit.mjs');
});
