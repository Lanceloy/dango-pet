/**
 * health-log.js — R25 crash recovery + diagnostics pure logic (UMD).
 *
 * Before R25 the pet had no memory of its own failures: a throw inside
 * the rAF loop silently froze the pet forever (scheduleNextFrame never
 * ran), renderer errors went to a console nobody can see in the portable
 * EXE, and the main process had no log file at all — a user report could
 * only say "it stopped moving". This module is the bounded, scrubbed
 * memory those paths now share:
 *
 *  - a ring-buffer log (hard caps on entries / message / stack) with
 *    fingerprint dedupe, so an error storm cannot grow memory or disk;
 *  - scrubText(): tokens, keys, data URLs, long base64/hex blobs and
 *    home-directory paths are redacted before anything is stored, shown
 *    in the feedback report, or written to the main-process log file;
 *  - frame-work statistics as a fixed histogram (no per-frame array),
 *    so long runs cost O(1) memory;
 *  - a startup timeline (capped marks) so "slow to appear" is a number,
 *    not a feeling;
 *  - the auto-reload guard decision (max N reloads per window) shared
 *    by the renderer loop-fatal path and the main-process
 *    render-process-gone / unresponsive recovery, so recovery can never
 *    become a reload loop.
 *
 * In the browser it also installs window error / unhandledrejection
 * listeners (record-only, never preventDefault: swallowing errors would
 * hide bugs from every other handler) and exposes a singleton as
 * PetApp.healthLog. In Node it is require()-able for tests and for
 * main.js, which reuses scrubText + the reload guard.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.healthLog = api;
    api.installBrowserHandlers(root);
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var CAPS = Object.freeze({
    entries: 200,          // ring buffer ceiling
    messageChars: 400,
    stackChars: 1200,
    sourceChars: 32,
    dedupeWindowMs: 60000, // same fingerprint inside this window counts up
    startupMarks: 32,
    reportEntries: 12,     // feedback report shows at most this many
    reportChars: 6000
  });

  var LEVELS = Object.freeze(['info', 'warn', 'error']);

  // ------------------------------------------------------------ scrubbing
  // Anything that could identify the user or carry a credential is cut
  // before storage. Order matters: data URLs and key=value pairs first,
  // then bare long blobs, then home paths.
  function scrubText(input, maxChars) {
    var s = typeof input === 'string' ? input : String(input == null ? '' : input);
    s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ');
    s = s.replace(/data:[a-z0-9/+.-]+;base64,[a-z0-9+/=]+/gi, '[data-url]');
    s = s.replace(/\bauthorization\s*[:=]\s*(?:bearer\s+)?\S+/gi, 'authorization [redacted]');
    s = s.replace(/\bbearer\s+\S+/gi, 'bearer [redacted]');
    s = s.replace(/\b(token|api[-_]?key|access[-_]?key|secret|password|passwd|license[-_]?key|activation[-_]?code)\s*[:=]\s*\S+/gi,
      '$1=[redacted]');
    // Long hex (hashes / tokens) and long base64 blobs.
    s = s.replace(/\b[0-9a-f]{40,}\b/gi, '[hex]');
    s = s.replace(/[A-Za-z0-9+/]{64,}={0,2}/g, '[blob]');
    // Home directories: keep the tail (useful), drop the username.
    s = s.replace(/[A-Za-z]:\\Users\\[^\\\s]+\\/g, '~\\');
    s = s.replace(/\/(?:home|Users)\/[^/\s]+\//g, '~/');
    s = s.replace(/\s+/g, ' ').trim();
    var cap = typeof maxChars === 'number' && maxChars > 0 ? maxChars : CAPS.messageChars;
    if (s.length > cap) s = s.slice(0, cap - 1) + '…';
    return s;
  }

  function cleanLevel(level) {
    return LEVELS.indexOf(level) >= 0 ? level : 'info';
  }
  function cleanSource(source) {
    var s = typeof source === 'string' ? source : 'app';
    s = s.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, CAPS.sourceChars);
    return s || 'app';
  }

  // Fingerprint ignores volatile numbers (ids, timings, addresses) so the
  // same bug at different coordinates dedupes into one counted entry.
  function fingerprint(level, source, message) {
    return level + '|' + source + '|' +
      message.replace(/\d+/g, '#').slice(0, 120);
  }

  // ------------------------------------------------------------ ring log
  function createHealthLog(options) {
    var opts = options || {};
    var nowFn = typeof opts.now === 'function' ? opts.now : function () { return Date.now(); };
    var entries = [];
    var totalRecorded = 0;
    var totalDeduped = 0;

    function record(level, source, message, err) {
      var lv = cleanLevel(level);
      var src = cleanSource(source);
      var msg = scrubText(message, CAPS.messageChars);
      if (!msg && err && err.message) msg = scrubText(err.message, CAPS.messageChars);
      if (!msg) msg = '(no message)';
      var stack = '';
      if (err && typeof err.stack === 'string') {
        stack = scrubText(err.stack, CAPS.stackChars);
      }
      var at = nowFn();
      var fp = fingerprint(lv, src, msg);
      totalRecorded += 1;
      // Dedupe: newest matching entry inside the window absorbs repeats.
      for (var i = entries.length - 1; i >= 0; i--) {
        var e = entries[i];
        if (at - e.lastAt > CAPS.dedupeWindowMs) break;
        if (e.fingerprint === fp) {
          e.count += 1;
          e.lastAt = at;
          totalDeduped += 1;
          // Keep entries ordered by lastAt so the window break above
          // stays valid even when an old entry keeps recurring.
          entries.splice(i, 1);
          entries.push(e);
          return e;
        }
      }
      var entry = {
        at: at, lastAt: at, level: lv, source: src, message: msg,
        stack: stack, count: 1, fingerprint: fp
      };
      entries.push(entry);
      if (entries.length > CAPS.entries) {
        entries.splice(0, entries.length - CAPS.entries);
      }
      return entry;
    }

    function snapshot() {
      return {
        entries: entries.map(function (e) {
          return {
            at: e.at, lastAt: e.lastAt, level: e.level, source: e.source,
            message: e.message, stack: e.stack, count: e.count
          };
        }),
        totalRecorded: totalRecorded,
        totalDeduped: totalDeduped,
        errorCount: entries.reduce(function (n, e) {
          return n + (e.level === 'error' ? e.count : 0);
        }, 0)
      };
    }

    function clear() {
      entries = [];
      totalRecorded = 0;
      totalDeduped = 0;
    }

    return { record: record, snapshot: snapshot, clear: clear };
  }

  // ------------------------------------------------------- frame stats
  // Fixed histogram: memory is constant no matter how long the pet runs.
  var FRAME_BUCKETS_MS = Object.freeze([4, 8, 16.7, 33, 50, 100, 250, Infinity]);
  var LONG_FRAME_MS = 50;

  function createFrameStats() {
    var buckets = FRAME_BUCKETS_MS.map(function () { return 0; });
    var count = 0;
    var sumMs = 0;
    var maxMs = 0;
    var longFrames = 0;

    function record(ms) {
      var v = Number(ms);
      if (!isFinite(v) || v < 0) return;
      count += 1;
      sumMs += v;
      if (v > maxMs) maxMs = v;
      if (v > LONG_FRAME_MS) longFrames += 1;
      for (var i = 0; i < FRAME_BUCKETS_MS.length; i++) {
        if (v <= FRAME_BUCKETS_MS[i]) { buckets[i] += 1; break; }
      }
    }

    function summary() {
      var p95BucketMs = null;
      if (count > 0) {
        var target = count * 0.95;
        var seen = 0;
        for (var i = 0; i < buckets.length; i++) {
          seen += buckets[i];
          if (seen >= target) {
            p95BucketMs = FRAME_BUCKETS_MS[i] === Infinity ? null : FRAME_BUCKETS_MS[i];
            break;
          }
        }
      }
      return {
        frames: count,
        avgMs: count ? Math.round((sumMs / count) * 100) / 100 : 0,
        maxMs: Math.round(maxMs * 100) / 100,
        longFrames: longFrames,
        longFrameMs: LONG_FRAME_MS,
        p95BucketMs: p95BucketMs,
        buckets: buckets.slice()
      };
    }

    function reset() {
      buckets = FRAME_BUCKETS_MS.map(function () { return 0; });
      count = 0; sumMs = 0; maxMs = 0; longFrames = 0;
    }

    return { record: record, summary: summary, reset: reset };
  }

  // ---------------------------------------------------- startup timeline
  function createStartupTimeline() {
    var marks = []; // [{name, atMs}] in call order, capped
    function mark(name, atMs) {
      var n = cleanSource(name);
      var t = Number(atMs);
      if (!isFinite(t) || t < 0) return;
      for (var i = 0; i < marks.length; i++) {
        if (marks[i].name === n) { marks[i].atMs = t; return; }
      }
      if (marks.length >= CAPS.startupMarks) return;
      marks.push({ name: n, atMs: t });
    }
    function summary() {
      if (!marks.length) return { totalMs: 0, marks: [] };
      var sorted = marks.slice().sort(function (a, b) { return a.atMs - b.atMs; });
      return {
        totalMs: Math.round(sorted[sorted.length - 1].atMs - sorted[0].atMs),
        marks: sorted.map(function (m) {
          return { name: m.name, atMs: Math.round(m.atMs) };
        })
      };
    }
    return { mark: mark, summary: summary };
  }

  // ----------------------------------------------------- recovery guard
  // Pure decision shared by renderer + main: given past auto-reload
  // timestamps, may we reload again at `nowMs`? Prevents a crash that
  // reproduces on load from becoming an infinite reload loop burning CPU
  // and disk; after the budget is spent the caller must surface the
  // failure (banner / tray) instead of retrying silently.
  var RECOVERY = Object.freeze({
    maxReloads: 3,
    windowMs: 10 * 60 * 1000,
    baseDelayMs: 1000,
    maxDelayMs: 9000
  });

  function recoveryDecision(history, nowMs, options) {
    var opts = options || {};
    var maxReloads = typeof opts.maxReloads === 'number' ? opts.maxReloads : RECOVERY.maxReloads;
    var windowMs = typeof opts.windowMs === 'number' ? opts.windowMs : RECOVERY.windowMs;
    var now = Number(nowMs) || 0;
    var recent = (Array.isArray(history) ? history : [])
      .filter(function (t) { return isFinite(t) && now - t < windowMs && t <= now; })
      .sort(function (a, b) { return a - b; });
    if (recent.length >= maxReloads) {
      return {
        allowed: false, reloadsInWindow: recent.length,
        delayMs: 0, retryAfterMs: Math.max(0, recent[0] + windowMs - now),
        history: recent
      };
    }
    var delay = Math.min(RECOVERY.maxDelayMs,
      RECOVERY.baseDelayMs * Math.pow(3, recent.length));
    return {
      allowed: true, reloadsInWindow: recent.length,
      delayMs: delay, retryAfterMs: 0, history: recent
    };
  }

  // --------------------------------------------------------- report text
  // Bounded, scrubbed diagnostics block for the copy-and-send feedback
  // report. Includes counts and the newest entries only; stacks are
  // truncated hard. Never includes storage, tokens or file contents —
  // scrubText has already run on every stored field.
  function formatReport(input) {
    var o = input || {};
    var snap = o.snapshot || { entries: [], totalRecorded: 0, totalDeduped: 0, errorCount: 0 };
    var lines = [];
    lines.push('诊断（本地记录，未自动发送）：');
    if (o.startup && o.startup.totalMs) {
      lines.push('启动耗时约 ' + o.startup.totalMs + 'ms（' +
        o.startup.marks.map(function (m) { return m.name + ' ' + m.atMs + 'ms'; }).join(' → ') + '）');
    }
    if (o.frames && o.frames.frames) {
      lines.push('帧耗时（回调+工作）：' + o.frames.frames + ' 帧，均 ' + o.frames.avgMs +
        'ms，峰值 ' + o.frames.maxMs + 'ms，长帧(>' + o.frames.longFrameMs + 'ms) ' +
        o.frames.longFrames + ' 次');
    }
    lines.push('异常记录：' + snap.errorCount + ' 次错误 / ' + snap.totalRecorded +
      ' 条事件（重复合并 ' + snap.totalDeduped + ' 条）');
    var shown = snap.entries.slice(-CAPS.reportEntries);
    shown.forEach(function (e) {
      var when = '';
      try { when = new Date(e.lastAt).toISOString().slice(11, 19); } catch (_) {}
      lines.push('[' + when + ' ' + e.level + ' ' + e.source + ']' +
        (e.count > 1 ? ' ×' + e.count : '') + ' ' + e.message);
    });
    var text = lines.join('\n');
    if (text.length > CAPS.reportChars) text = text.slice(0, CAPS.reportChars - 1) + '…';
    return text;
  }

  // ------------------------------------------------------------ singleton
  var log = createHealthLog();
  var frameStats = createFrameStats();
  var startup = createStartupTimeline();
  var browserHandlersInstalled = false;

  function installBrowserHandlers(root) {
    if (browserHandlersInstalled) return false;
    if (!root || typeof root.addEventListener !== 'function') return false;
    // Node's globalThis has no addEventListener for 'error' in this
    // shape; only a real window gets handlers.
    if (typeof root.document === 'undefined') return false;
    browserHandlersInstalled = true;
    root.addEventListener('error', function (event) {
      var err = event && event.error;
      var msg = (event && event.message) || (err && err.message) || 'window error';
      log.record('error', 'window', msg, err);
      forwardToShell('error', 'window', msg);
    });
    root.addEventListener('unhandledrejection', function (event) {
      var reason = event && event.reason;
      var msg = (reason && reason.message) || String(reason || 'unhandled rejection');
      log.record('error', 'promise', msg, reason);
      forwardToShell('error', 'promise', msg);
    });
    return true;
  }

  // Best-effort bridge to the main-process log file (new shell only;
  // old shells simply lack the method and the entry stays in-memory).
  function forwardToShell(level, source, message) {
    try {
      var shell = typeof window !== 'undefined' && window.desktopPet;
      if (shell && typeof shell.reportHealth === 'function') {
        shell.reportHealth({ level: level, source: source, message: scrubText(message, CAPS.messageChars) });
      }
    } catch (_) {}
  }

  return {
    CAPS: CAPS,
    LEVELS: LEVELS,
    RECOVERY: RECOVERY,
    FRAME_BUCKETS_MS: FRAME_BUCKETS_MS,
    LONG_FRAME_MS: LONG_FRAME_MS,
    scrubText: scrubText,
    createHealthLog: createHealthLog,
    createFrameStats: createFrameStats,
    createStartupTimeline: createStartupTimeline,
    recoveryDecision: recoveryDecision,
    formatReport: formatReport,
    installBrowserHandlers: installBrowserHandlers,
    forwardToShell: forwardToShell,
    log: log,
    frameStats: frameStats,
    startup: startup
  };
});
