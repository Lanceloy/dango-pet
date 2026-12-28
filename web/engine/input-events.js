/**
 * input-events.js — R49 Cat-Cursor 化 + R59 输入词表补全 (roadmap G1/R55).
 *
 * Lance direction: the pet reacts to what the user is already doing
 * (typing, clicking, scrolling, shaking the mouse, going idle) instead
 * of asking the user to operate the pet. This module owns the whole
 * reaction vocabulary as pure logic: sanitizing, typing rhythm, mouse
 * shake detection, burst/overload detection, the anti-spam budget,
 * continuous reaction parameters, the idle timeline and the scene
 * suppression matrix. The action director only arbitrates priorities
 * (P0-P3) and plays what this module decided.
 *
 * Privacy contract (hard rules, tested):
 * - Key events carry NO key identity: only a timestamp + count. There is
 *   deliberately no field for which key was pressed, so nothing here can
 *   become a keylogger even by accident.
 * - Mouse events carry button only; cursor samples are consumed by the
 *   shake detector in-memory and never stored or persisted.
 * - Everything is in-memory, local, and forgotten within seconds
 *   (idle timeline keeps only the last-input timestamp).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.inputEvents = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var TYPES = ['key', 'mouse-down', 'mouse-up', 'wheel', 'volume', 'cursor'];

  // ---- R59 reaction vocabulary ---------------------------------------
  // Every id here must have an implementation (or an explicit degrade)
  // in BOTH characters: pixel red panda via director pose fields,
  // skeletal orange cat via bone-cat react(). See
  // goals/dango-pet/hidden_files/r59-input-vocab-matrix.md.
  var REACTIONS = [
    'type-tap', 'type-fast', 'type-frantic', 'typing-stop',
    'paw-left', 'paw-right', 'paw-middle',
    'wheel-up', 'wheel-down', 'volume-meow',
    'shake-gentle', 'shake-hard', 'overload',
    'idle-play', 'idle-lie', 'idle-sleep', 'wake-stretch'
  ];

  // Reaction -> suppression category (matrix columns).
  var CATEGORY = {
    'type-tap': 'typing', 'type-fast': 'typing', 'type-frantic': 'typing',
    'typing-stop': 'typing-stop',
    'paw-left': 'click', 'paw-right': 'click', 'paw-middle': 'click',
    'wheel-up': 'wheel', 'wheel-down': 'wheel',
    'volume-meow': 'volume',
    'shake-gentle': 'shake', 'shake-hard': 'shake',
    'overload': 'overload',
    'idle-play': 'idle', 'idle-lie': 'idle', 'idle-sleep': 'idle',
    'wake-stretch': 'wake'
  };

  // ---- Scene suppression matrix (R59, default policy) ----------------
  // true = suppressed in that scene. Scenes: quiet （安静）, focus （专注）,
  // dragging （拖拽/拎起， P0), napping （手动小盹）, menuOpen （右键菜单打开）,
  // fullscreen （全屏/演示）. Rationale:
  // - quiet / dragging / menuOpen / fullscreen: total silence. The user
  //   explicitly asked for quiet, is holding the pet, is using the menu,
  //   or is presenting — no ambient reaction may compete.
  // - focus: work-coupled reactions stay (typing along, click paw,
  //   typing-stop look-up — reacting while the user works is the point);
  //   theatrical/ambient ones go (shake, wheel dizzy, volume, overload
  //   show, idle play). Continuous typing params still track rhythm.
  // - napping (manual nap): nothing wakes the pet, not even shake or
  //   overload. Auto idle-sleep is a different state: any input wakes it
  //   with wake-stretch (handled by the vocab engine, ctx.idleSleeping).
  // - wake-stretch is only ever produced from auto idle stages, so it is
  //   suppressed everywhere except the plain awake scene.
  // RESIDUAL: fullscreen has no reliable producer yet — neither the
  // renderer nor the Electron shell currently detects another app's
  // fullscreen/presentation state, so ctx.fullscreen is honoured when
  // provided but nothing sets it today. Not faked; see matrix doc.
  var SUPPRESSION = {
    quiet:      { typing: 1, 'typing-stop': 1, click: 1, wheel: 1, volume: 1, shake: 1, overload: 1, idle: 1, wake: 1 },
    focus:      { typing: 0, 'typing-stop': 0, click: 0, wheel: 1, volume: 1, shake: 1, overload: 1, idle: 1, wake: 1 },
    dragging:   { typing: 1, 'typing-stop': 1, click: 1, wheel: 1, volume: 1, shake: 1, overload: 1, idle: 1, wake: 1 },
    napping:    { typing: 1, 'typing-stop': 1, click: 1, wheel: 1, volume: 1, shake: 1, overload: 1, idle: 1, wake: 1 },
    menuOpen:   { typing: 1, 'typing-stop': 1, click: 1, wheel: 1, volume: 1, shake: 1, overload: 1, idle: 1, wake: 1 },
    panelOpen:  { typing: 1, 'typing-stop': 1, click: 1, wheel: 1, volume: 1, shake: 1, overload: 1, idle: 1, wake: 1 },
    fullscreen: { typing: 1, 'typing-stop': 1, click: 1, wheel: 1, volume: 1, shake: 1, overload: 1, idle: 1, wake: 1 }
  };
  var SCENES = Object.keys(SUPPRESSION);

  function suppressionReason(reaction, ctx) {
    if (!reaction || !ctx) return null;
    var cat = CATEGORY[reaction];
    if (!cat) return 'unknown-reaction';
    for (var i = 0; i < SCENES.length; i++) {
      var scene = SCENES[i];
      if (ctx[scene] && SUPPRESSION[scene][cat]) return scene;
    }
    return null;
  }

  // Sanitize anything arriving from a native hook / IPC into the minimal
  // shape. Unknown types and identity-bearing fields are dropped.
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (TYPES.indexOf(raw.type) === -1) return null;
    var ev = { type: raw.type, at: Number(raw.at) || Date.now() };
    if (raw.type === 'mouse-down' || raw.type === 'mouse-up') {
      ev.button = ['left', 'right', 'middle'].indexOf(raw.button) !== -1 ? raw.button : 'left';
      if (Number.isFinite(raw.x)) ev.x = raw.x;
      if (Number.isFinite(raw.y)) ev.y = raw.y;
    }
    if (raw.type === 'wheel') {
      ev.delta = Math.max(-1, Math.min(1, Math.sign(Number(raw.delta) || 0)));
      if (!ev.delta) return null;
    }
    if (raw.type === 'volume') {
      ev.direction = raw.direction === 'down' ? 'down' : 'up';
    }
    if (raw.type === 'cursor') {
      if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return null;
      ev.x = raw.x; ev.y = raw.y;
    }
    // 'key' intentionally keeps nothing else. No keycode, no char.
    return ev;
  }

  function nowOf(now) {
    return (now !== null && now !== undefined && Number.isFinite(Number(now)))
      ? Number(now) : Date.now();
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  // Typing-rhythm tracker: counts keystrokes in a sliding window to pick
  // a reaction tier (idle / typing / fast / frantic). Counts only.
  function createRhythm(opts) {
    var windowMs = (opts && opts.windowMs) || 3000;
    var stamps = [];
    function prune(now) {
      // R74 clock-skew guard: stamps from a pre-skew clock sit in the
      // future and would inflate the rate until the clock catches up.
      if (stamps.length && stamps[stamps.length - 1] > now) {
        stamps = stamps.filter(function (s) { return s <= now; });
      }
      while (stamps.length && now - stamps[0] > windowMs) stamps.shift();
    }
    return {
      note: function (now) {
        now = nowOf(now);
        stamps.push(now);
        prune(now);
        return this.tier(now);
      },
      rate: function (now) { // keys per second over the window
        now = nowOf(now);
        prune(now);
        return stamps.length / (windowMs / 1000);
      },
      count: function (now) {
        prune(nowOf(now));
        return stamps.length;
      },
      tier: function (now) {
        var r = this.rate(now);
        if (r <= 0.2) return 'idle';
        if (r < 2.5) return 'typing';
        if (r < 5) return 'fast';
        return 'frantic';
      },
      reset: function () { stamps = []; }
    };
  }

  // ---- Mouse shake detector -------------------------------------------
  // "Shake" is shaking the MOUSE itself (Cat Cursor parity), not shaking
  // the pet: fast cursor segments whose direction keeps reversing.
  // Gentle: >=3 reversals in 600ms at moderate speed (eyes-closed
  // tremble). Hard: >=5 reversals with high peak speed (dizzy).
  // A straight fast sweep (dodge territory) has no reversals and never
  // fires. Samples are consumed and forgotten; nothing is stored beyond
  // the 600ms reversal window.
  var SHAKE = {
    windowMs: 600,
    minSegmentPx: 6,
    minSpeedPxS: 650,       // segment must be brisk to count
    gentleReversals: 3,
    hardReversals: 5,
    hardPeakPxS: 2100,
    reversalDot: -0.45      // direction must genuinely flip
  };
  function createShakeDetector(opts) {
    var cfg = Object.assign({}, SHAKE, opts || {});
    var last = null;        // {x,y,at}
    var prevUnit = null;    // {x,y}
    var reversals = [];     // timestamps
    var peak = 0;           // peak segment speed inside window
    var peakAt = 0;
    var gentleFired = false; // gentle fires once per shake episode; the
    // reversal count is kept so a continuing shake can escalate to hard.
    function reset() {
      last = null; prevUnit = null; reversals = []; peak = 0; gentleFired = false;
    }
    return {
      reset: reset,
      note: function (x, y, at) {
        at = nowOf(at);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        if (!last) { last = { x: x, y: y, at: at }; return null; }
        var dt = at - last.at;
        var dx = x - last.x, dy = y - last.y;
        var len = Math.hypot(dx, dy);
        if (dt < 0) { reset(); last = { x: x, y: y, at: at }; return null; } // R74 clock skew
        if (dt < 4) return null;                 // coalesce sub-frame noise
        if (dt > 250) { reset(); last = { x: x, y: y, at: at }; return null; }
        last = { x: x, y: y, at: at };
        if (len < cfg.minSegmentPx) return null;
        var speed = (len / dt) * 1000;
        if (speed < cfg.minSpeedPxS) { prevUnit = null; return null; }
        if (speed > peak || at - peakAt > cfg.windowMs) { peak = speed; peakAt = at; }
        var unit = { x: dx / len, y: dy / len };
        var fired = null;
        while (reversals.length && at - reversals[0] > cfg.windowMs) reversals.shift();
        if (!reversals.length) gentleFired = false;
        if (prevUnit && (prevUnit.x * unit.x + prevUnit.y * unit.y) <= cfg.reversalDot) {
          reversals.push(at);
          if (reversals.length >= cfg.hardReversals && peak >= cfg.hardPeakPxS) {
            fired = 'shake-hard';
            reversals = []; peak = 0; gentleFired = false;
          } else if (reversals.length >= cfg.gentleReversals && !gentleFired) {
            fired = 'shake-gentle';
            gentleFired = true; // keep counting toward hard escalation
          }
        }
        prevUnit = unit;
        return fired;
      }
    };
  }

  // ---- Anti-spam budget ------------------------------------------------
  // Per-reaction cooldowns + a global rolling cap. Excess input is
  // coalesced: continuous params still update, but no new action starts.
  // This is what keeps a default-on global hook from becoming an
  // all-day twitch (roadmap G1).
  var COOLDOWN_MS = {
    'type-tap': 140, 'type-fast': 140, 'type-frantic': 140,
    'typing-stop': 6000,
    'paw-left': 180, 'paw-right': 180, 'paw-middle': 260,
    'wheel-up': 220, 'wheel-down': 220, 'volume-meow': 850,
    'shake-gentle': 1600, 'shake-hard': 4500, 'overload': 9000,
    'idle-play': 30000, 'idle-lie': 30000, 'idle-sleep': 30000,
    'wake-stretch': 3000
  };
  // Typing tiers share one cooldown lane: switching tier is a parameter
  // change, not a new action.
  function cooldownLane(reaction) {
    return CATEGORY[reaction] === 'typing' ? 'typing' : reaction;
  }
  function createBudget(opts) {
    var o = opts || {};
    var windowMs = o.windowMs || 2000;
    var maxPerWindow = o.maxPerWindow || 10;
    var cooldowns = Object.assign({}, COOLDOWN_MS, o.cooldowns || {});
    var lastAccepted = {};   // lane -> at
    var acceptedStamps = [];
    return {
      // Returns {accepted} or {accepted:false, reason:'cooldown'|'budget'}.
      tryAccept: function (reaction, at) {
        at = nowOf(at);
        var lane = cooldownLane(reaction);
        var cd = cooldowns[reaction] || 200;
        // R74 clock-skew guard: a future last-accepted would otherwise
        // read as a negative elapsed and block the lane for the skew.
        if (lastAccepted[lane] !== undefined && at < lastAccepted[lane]) {
          delete lastAccepted[lane];
        }
        if (lastAccepted[lane] !== undefined && at - lastAccepted[lane] < cd) {
          return { accepted: false, reason: 'cooldown' };
        }
        if (acceptedStamps.length && acceptedStamps[acceptedStamps.length - 1] > at) {
          acceptedStamps = acceptedStamps.filter(function (s) { return s <= at; });
        }
        while (acceptedStamps.length && at - acceptedStamps[0] > windowMs) acceptedStamps.shift();
        if (acceptedStamps.length >= maxPerWindow) {
          return { accepted: false, reason: 'budget' };
        }
        lastAccepted[lane] = at;
        acceptedStamps.push(at);
        return { accepted: true };
      },
      reset: function () { lastAccepted = {}; acceptedStamps = []; }
    };
  }

  // Base vocabulary mapping (stateless). Middle click gets its own
  // reaction (R59; previously folded into paw-left).
  function reactionFor(ev, ctx) {
    if (!ev) return null;
    ctx = ctx || {};
    var reaction = null;
    switch (ev.type) {
      case 'key':
        if (ctx.rhythmTier === 'frantic') reaction = 'type-frantic';
        else if (ctx.rhythmTier === 'fast') reaction = 'type-fast';
        else reaction = 'type-tap';
        break;
      case 'mouse-down':
        reaction = ev.button === 'right' ? 'paw-right'
          : (ev.button === 'middle' ? 'paw-middle' : 'paw-left');
        break;
      case 'wheel':
        reaction = ev.delta > 0 ? 'wheel-down' : 'wheel-up';
        break;
      case 'volume':
        reaction = 'volume-meow';
        break;
      default:
        return null;
    }
    if (suppressionReason(reaction, ctx)) return null;
    return reaction;
  }

  // ---- Vocab engine -----------------------------------------------------
  // Stateful layer over reactionFor: typing sessions + typing-stop,
  // burst/overload, continuous params, idle timeline, wake-on-input.
  //
  // decide(ev, ctx) -> null | {
  //   reaction, accepted, coalesced, suppressed, reason,
  //   params: {intensity, pawSpeedHz, compress, earPress},
  //   rhythmTier, idleStage
  // }
  // poll(now, ctx) -> same shape | null   (typing-stop / idle stages)
  // noteCursor(x, y, at, ctx) -> same | null (shake / wake / activity)
  //
  // ctx: {quiet, focus, dragging, napping, menuOpen, fullscreen}
  // napping = manual nap (never wakes). Auto idle-sleep is tracked
  // internally; any real input during it yields wake-stretch instead of
  // the input's own reaction (one gesture, one response).
  var IDLE_DEFAULTS = {
    playAfterMs: 45000,    // short idle: plays with tumbleweed
    lieAfterMs: 150000,    // medium idle: lies down （趴卧）
    sleepAfterMs: 300000   // long idle: sleeps + Zz
  };
  // R74 hidden/suspend freeze: poll() is called every ~250ms while the
  // window is visible and never while hidden (loop cancelled, input
  // discarded), so a poll gap far beyond the nominal cadence means the
  // pet was not on screen (tray hide / lock / OS sleep / background
  // tab / long jank). That span must not count as idle: every other
  // idle consumer accumulates frame dt and already freezes while
  // hidden; the wall-clock timeline was the outlier that jumped
  // straight to idle-sleep on return. 5s is 20x the poll cadence and
  // 25x the 5fps nap frame, so visible jank never trips it, and a
  // sub-5s hide counting as idle is negligible. No visibilitychange
  // wiring needed: hidden stops both poll and decide together, and
  // poll-gap also covers OS sleep where no visibility event fires.
  // Deliberately NOT recording activity while hidden (privacy: a
  // hidden pet must not process global input; the click/keypress that
  // hid it already reset the timeline, so the marginal gain is nil).
  var SUSPEND_GAP_MS = 5000;
  var RESUME_GRACE_MS = 1200; // no idle stage fires in the first
  // moments after reappearing, even if one was due (suppressed) pre-hide.
  function createVocabEngine(opts) {
    var o = opts || {};
    var idleCfg = Object.assign({}, IDLE_DEFAULTS, o.idle || {});
    var typingStopMs = o.typingStopMs || 1400;   // silence after a session
    // R74 freshness ceiling: typing-stop is a look-up gesture tied to
    // the session that just ended. Silence beyond this (short hide
    // under the suspend threshold, long menu suppression) expires the
    // session instead of firing a stale look-up on return. Normal
    // visible polls fire at 1400-1650ms, well inside the ceiling.
    var typingStopMaxSilenceMs = o.typingStopMaxSilenceMs || (typingStopMs + 1600);
    var suspendGapMs = o.suspendGapMs || SUSPEND_GAP_MS;
    var resumeGraceMs = o.resumeGraceMs !== undefined ? o.resumeGraceMs : RESUME_GRACE_MS;
    var typingSessionMinKeys = o.typingSessionMinKeys || 6;
    var rhythm = createRhythm({ windowMs: 3000 });
    var shake = createShakeDetector(o.shake);
    var budget = createBudget(o.budget);

    var lastInputAt = nowOf(o.startAt);
    var lastPollAt = lastInputAt; // R74 suspend-gap detection
    var resumeGraceUntil = -Infinity; // -Infinity sentinel: 0 breaks after clock skew to negative time
    var idleStage = 'active'; // active|play|lie|sleep
    var typing = { sessionKeys: 0, lastKeyAt: -Infinity, stopFired: true, franticSince: 0 };
    var clickStamps = [], wheelStamps = [];
    var overloadUntil = -Infinity; // ditto: at < overloadUntil must be false pre-overload at any clock
    // Continuous params, smoothed toward targets on every event/poll.
    var params = { intensity: 0, pawSpeedHz: 2, compress: 0, earPress: 0 };
    var paramsAt = lastInputAt;

    function pruneStamps(arr, at, windowMs) {
      // R74 clock-skew guard: drop future stamps (pre-skew clock).
      for (var i = arr.length - 1; i >= 0; i--) {
        if (arr[i] > at) arr.splice(i, 1);
      }
      while (arr.length && at - arr[0] > windowMs) arr.shift();
      return arr.length;
    }
    // Rhythm -> continuous targets. Paw speed / body compression / ear
    // press all ride the input rate instead of snapping per tier.
    function paramTargets(keyRate, clickRate, wheelRate) {
      var intensity = clamp(Math.max(keyRate / 7, clickRate / 5, wheelRate / 8), 0, 1);
      return {
        intensity: intensity,
        pawSpeedHz: 2 + intensity * 7,          // 2..9 Hz
        compress: intensity * 0.85,
        earPress: clamp((intensity - 0.45) / 0.55, 0, 1)
      };
    }
    function stepParams(at, targets) {
      var dt = clamp((at - paramsAt) / 1000, 0, 1);
      paramsAt = at;
      var a = 1 - Math.exp(-dt / 0.18);         // ~180ms time constant
      ['intensity', 'pawSpeedHz', 'compress', 'earPress'].forEach(function (k) {
        params[k] += (targets[k] - params[k]) * a;
      });
      return {
        intensity: params.intensity, pawSpeedHz: params.pawSpeedHz,
        compress: params.compress, earPress: params.earPress
      };
    }
    function currentParams(at) {
      // Decay toward rest when input stops (poll path).
      var keyRate = rhythm.rate(at);
      return stepParams(at, paramTargets(keyRate,
        pruneStamps(clickStamps, at, 2000) / 2,
        pruneStamps(wheelStamps, at, 2000) / 2));
    }
    function result(reaction, at, extra) {
      var r = {
        reaction: reaction, accepted: false, coalesced: false,
        suppressed: false, reason: null,
        params: currentParams(at), idleStage: idleStage
      };
      if (extra) Object.assign(r, extra);
      return r;
    }
    function gate(reaction, at, ctx) {
      var reason = suppressionReason(reaction, ctx);
      if (reason) return result(reaction, at, { suppressed: true, reason: reason });
      var b = budget.tryAccept(reaction, at);
      if (!b.accepted) return result(reaction, at, { coalesced: true, reason: b.reason });
      return result(reaction, at, { accepted: true });
    }
    // Any real input resets the idle timeline. Returns a wake result if
    // the pet was in an auto idle stage that needs a stretch, else null.
    function noteActivity(at, ctx) {
      lastInputAt = at;
      if (idleStage === 'lie' || idleStage === 'sleep') {
        var from = idleStage;
        var r = gate('wake-stretch', at, ctx);
        r.fromIdleStage = from;
        // R68: a suppressed/coalesced wake must not consume the stage,
        // or auto idle-sleep can never wake again (stage already
        // 'active', later input only fires type-tap at a sleeping pet).
        if (r.accepted) idleStage = 'active';
        return r;
      }
      idleStage = 'active';
      return null;
    }

    function decide(rawEv, ctx) {
      var ev = sanitize(rawEv);
      if (!ev) return null;
      ctx = ctx || {};
      var at = ev.at;
      if (ev.type === 'cursor') return noteCursor(ev.x, ev.y, at, ctx);
      if (ev.type === 'mouse-up') { return noteActivity(at, ctx); }

      // Track rates first: params/coalescing must reflect reality even
      // when the reaction itself is suppressed or budgeted out.
      var tier = null;
      if (ev.type === 'key') {
        tier = rhythm.note(at);
        if (at - typing.lastKeyAt > typingStopMs) {
          typing.sessionKeys = 0; typing.stopFired = false;
        }
        typing.sessionKeys++;
        typing.lastKeyAt = at;
        if (tier === 'frantic') {
          if (!typing.franticSince) typing.franticSince = at;
        } else typing.franticSince = 0;
      } else if (ev.type === 'mouse-down') {
        clickStamps.push(at);
      } else if (ev.type === 'wheel') {
        wheelStamps.push(at);
      }

      var wake = noteActivity(at, ctx);
      if (wake) { wake.rhythmTier = tier; return wake; }

      // Burst / overload: sustained frantic typing, click bursts and
      // wheel spam escalate to one "受不了啦" reaction, then normal
      // reactions are held off briefly so it can read.
      var clickBurst = pruneStamps(clickStamps, at, 2000) >= 8;
      var wheelBurst = pruneStamps(wheelStamps, at, 2000) >= 9;
      var franticSustained = typing.franticSince && at - typing.franticSince >= 4000;
      if (clickBurst || wheelBurst || franticSustained) {
        var over = gate('overload', at, ctx);
        if (over.accepted || over.suppressed) {
          if (over.accepted) overloadUntil = at + 1200;
          clickStamps = []; wheelStamps = []; typing.franticSince = at;
          over.rhythmTier = tier;
          return over;
        }
        // Overload on cooldown: fall through to the normal reaction —
        // continuous params already show the strain; never wedge the
        // vocabulary shut behind a coalesced overload.
        clickStamps = []; wheelStamps = []; typing.franticSince = at;
      }
      if (at < overloadUntil) {
        return result(reactionFor(ev, { rhythmTier: tier }), at,
          { coalesced: true, reason: 'overload-hold', rhythmTier: tier });
      }

      var reaction = reactionFor(ev, { rhythmTier: tier });
      if (!reaction) return null;
      var r = gate(reaction, at, ctx);
      r.rhythmTier = tier;
      return r;
    }

    function noteCursor(x, y, at, ctx) {
      at = nowOf(at);
      ctx = ctx || {};
      var fired = shake.note(x, y, at);
      // Cursor movement is activity for the idle timeline, but only a
      // shake (or waking from idle sleep) produces a reaction. While
      // dragging, cursor samples are the drag itself: no shake, and the
      // timeline still counts as activity.
      var wake = noteActivity(at, ctx);
      if (wake) return wake;
      if (!fired) return null;
      if (ctx.dragging) return result(fired, at, { suppressed: true, reason: 'dragging' });
      return gate(fired, at, ctx);
    }

    function expireTypingSession() {
      typing.stopFired = true;
      typing.sessionKeys = 0;
      typing.franticSince = 0;
    }

    function poll(now, ctx) {
      var at = nowOf(now);
      ctx = ctx || {};
      // R74 suspend/skew handling (see SUSPEND_GAP_MS). Contract:
      // poll is called regularly while visible; a long gap means the
      // pet was off screen, so freeze the idle clock at its pre-gap
      // elapsed instead of counting the absence. Rate stamps, budget
      // cooldowns and the overload hold are NOT shifted: they expire
      // naturally, and returning to a still-overloaded pet is wrong.
      if (at < lastPollAt) {
        // Clock jumped backwards (NTP/DST/manual): rebase every
        // wall-clock deadline by the skew, preserving elapsed time,
        // or idle would read negative until the clock catches up.
        var skew = lastPollAt - at;
        lastInputAt -= skew;
        if (Number.isFinite(typing.lastKeyAt)) typing.lastKeyAt -= skew;
        if (typing.franticSince) typing.franticSince -= skew;
        if (Number.isFinite(overloadUntil)) overloadUntil -= skew;
        if (Number.isFinite(resumeGraceUntil)) resumeGraceUntil -= skew;
        paramsAt -= skew;
      } else if (at - lastPollAt > suspendGapMs) {
        var gap = at - lastPollAt;
        // Preserve pre-suspend idle elapsed; cap so lastInputAt never
        // lands in the future if activity was recorded mid-gap.
        lastInputAt += Math.min(gap, Math.max(0, at - lastInputAt));
        expireTypingSession(); // no stale look-up on return
        resumeGraceUntil = at + resumeGraceMs;
      }
      lastPollAt = at;
      // Typing-stop: a real session (>=6 keys) followed by silence ->
      // look up at the user, once per session, only while fresh.
      if (!typing.stopFired && typing.sessionKeys >= typingSessionMinKeys &&
          Number.isFinite(typing.lastKeyAt) && at - typing.lastKeyAt >= typingStopMs) {
        if (at - typing.lastKeyAt > typingStopMaxSilenceMs) {
          expireTypingSession(); // stale: fall through to idle timeline
        } else {
          var stopRes = gate('typing-stop', at, ctx);
          if (!stopRes.suppressed && !stopRes.coalesced) expireTypingSession();
          return stopRes;
        }
      }
      // R74 resume grace: a stage that was due-but-suppressed before
      // the hide must not fire the instant the pet reappears.
      if (at < resumeGraceUntil) return null;
      // Idle timeline from the unified last-input timestamp. Stages
      // fire once per idle episode; suppression pauses progression
      // (stage is not consumed while suppressed, except quiet/menu
      // where we simply wait — the pet must not fall asleep behind a
      // menu and then "wake" theatrically).
      var idleMs = Math.max(0, at - lastInputAt);
      var next = idleMs >= idleCfg.sleepAfterMs ? 'sleep'
        : idleMs >= idleCfg.lieAfterMs ? 'lie'
        : idleMs >= idleCfg.playAfterMs ? 'play' : 'active';
      var order = { active: 0, play: 1, lie: 2, sleep: 3 };
      if (order[next] > order[idleStage]) {
        var reaction = next === 'sleep' ? 'idle-sleep'
          : next === 'lie' ? 'idle-lie' : 'idle-play';
        var r = gate(reaction, at, ctx);
        if (r.suppressed || r.coalesced) return r; // retry next poll, stage kept
        idleStage = next;
        r.idleStage = idleStage;
        return r;
      }
      return null;
    }

    return {
      decide: decide,
      poll: poll,
      noteCursor: noteCursor,
      rhythm: rhythm,
      params: function (at) { return currentParams(nowOf(at)); },
      get lastInputAt() { return lastInputAt; },
      get idleStage() { return idleStage; },
      reset: function (at) {
        lastInputAt = nowOf(at);
        lastPollAt = lastInputAt;
        resumeGraceUntil = -Infinity;
        idleStage = 'active';
        typing = { sessionKeys: 0, lastKeyAt: -Infinity, stopFired: true, franticSince: 0 };
        clickStamps = []; wheelStamps = []; overloadUntil = -Infinity;
        rhythm.reset(); shake.reset(); budget.reset();
      }
    };
  }

  function createBus() {
    var subs = [];
    var rhythm = createRhythm();
    return {
      rhythm: rhythm,
      on: function (fn) {
        if (typeof fn === 'function') subs.push(fn);
        return function () { subs = subs.filter(function (f) { return f !== fn; }); };
      },
      emit: function (raw) {
        var ev = sanitize(raw);
        if (!ev) return null;
        if (ev.type === 'key') ev.rhythmTier = rhythm.note(ev.at);
        subs.slice().forEach(function (fn) {
          try { fn(ev); } catch (_) { /* one bad listener never breaks input */ }
        });
        return ev;
      }
    };
  }

  return {
    TYPES: TYPES, REACTIONS: REACTIONS, CATEGORY: CATEGORY,
    SUPPRESSION: SUPPRESSION, SCENES: SCENES,
    COOLDOWN_MS: COOLDOWN_MS, IDLE_DEFAULTS: IDLE_DEFAULTS, SHAKE: SHAKE,
    SUSPEND_GAP_MS: SUSPEND_GAP_MS, RESUME_GRACE_MS: RESUME_GRACE_MS,
    sanitize: sanitize, createRhythm: createRhythm,
    createShakeDetector: createShakeDetector, createBudget: createBudget,
    createVocabEngine: createVocabEngine,
    suppressionReason: suppressionReason,
    reactionFor: reactionFor, createBus: createBus
  };
});
