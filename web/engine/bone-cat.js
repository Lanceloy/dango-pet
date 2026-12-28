// bone-cat.js — R51 route B: skeletal orange cat (橘子), code-vector parts.
//
// Why hand-rolled instead of Rive/Spine (full table: docs/bone-cat-r51.md):
// one character, ~20 bones, reactions driven by R49 input-events. A vendor
// runtime would add 222-648KB brotli (Rive WASM) or a $379 editor licence
// that the runtime is legally tied to (Spine), plus an editor round-trip for
// every tweak. This file is ~zero-dependency, hot-updates like every other
// web/engine module, and reuses the house motion language (damped springs,
// cosine loops) from secondary-motion.js. The character is our own orange
// cat with a western-town bandana + star badge; only the *technique*
// (layered parts + joints + state machine + secondary springs) follows the
// skeletal route — no third-party character art or IP.
//
// Architecture (pure core, DOM-free; only draw() touches a canvas ctx):
//   BONES        static hierarchy: parent + pivot offset in parent space.
//   pose params  one flat numeric dict; each state writes *targets* per
//                frame, params chase targets through critically-damped-ish
//                smoothing, so every transition crossfades for free.
//   overlays     breathing / blink / gaze / ear-twitch / tail-spring chain
//                are added on top of the state pose, never inside it.
//   state machine idle | walk | tap-left | tap-right | head-tilt |
//                sleep-curl + R59 vocab states (paw-middle, shake-gentle,
//                shake-hard, typing-stop, overload, idle-play, idle-lie,
//                wake-stretch). One-shots return to the previous
//                locomotion state; sleep-curl/idle-lie persist until wake.
//   input map    R59 reaction ids -> states (same vocabulary as the
//                pixel panda; see r59-input-vocab-matrix.md). react(id,
//                params) also takes continuous intensity/pawSpeedHz/
//                compress/earPress from the vocab engine.
//
// Design space: 200x200 units, origin at ground centre, +y down. The cat is
// front-facing (sitting/standing); limbs point +y at rest, tail chains +x.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.boneCat = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // ---- Skeleton definition ---------------------------------------------
  // pivot = joint position in parent space at rest. Order matters: parents
  // must appear before children (FK walks the list once).
  var BONES = [
    { id: 'root',  parent: null,    pivot: [0, 0] },
    { id: 'hips',  parent: 'root',  pivot: [0, -46] },
    { id: 'torso', parent: 'hips',  pivot: [0, -10] },
    { id: 'head',  parent: 'torso', pivot: [0, -40] },
    { id: 'earL',  parent: 'head',  pivot: [-25, -27] },
    { id: 'earR',  parent: 'head',  pivot: [25, -27] },
    { id: 'eyeL',  parent: 'head',  pivot: [-14, -3] },
    { id: 'eyeR',  parent: 'head',  pivot: [14, -3] },
    { id: 'mouth', parent: 'head',  pivot: [0, 11] },
    { id: 'armL',  parent: 'torso', pivot: [-27, -20] },
    { id: 'foreL', parent: 'armL',  pivot: [0, 22] },
    { id: 'armR',  parent: 'torso', pivot: [27, -20] },
    { id: 'foreR', parent: 'armR',  pivot: [0, 22] },
    { id: 'legL',  parent: 'hips',  pivot: [-16, 10] },
    { id: 'shinL', parent: 'legL',  pivot: [0, 20] },
    { id: 'legR',  parent: 'hips',  pivot: [16, 10] },
    { id: 'shinR', parent: 'legR',  pivot: [0, 20] },
    { id: 'tail1', parent: 'hips',  pivot: [26, 6] },
    { id: 'tail2', parent: 'tail1', pivot: [17, -5] },
    { id: 'tail3', parent: 'tail2', pivot: [15, -8] },
    { id: 'tail4', parent: 'tail3', pivot: [12, -10] }
  ];
  var BONE_BY_ID = {};
  BONES.forEach(function (b) { BONE_BY_ID[b.id] = b; });

  var STATES = ['idle', 'walk', 'tap-left', 'tap-right', 'head-tilt', 'sleep-curl',
    'paw-middle', 'shake-gentle', 'shake-hard', 'typing-stop', 'overload',
    'idle-play', 'idle-lie', 'wake-stretch'];
  var ONE_SHOT = {
    'tap-left': 0.30, 'tap-right': 0.30, 'head-tilt': 0.95,
    'paw-middle': 0.55, 'shake-gentle': 0.95, 'shake-hard': 1.9,
    'typing-stop': 1.4, 'overload': 1.45, 'idle-play': 2.75,
    'wake-stretch': 1.5
    // idle-lie / sleep-curl persist until wake()/react() input
  };

  // Pose parameters (all numeric, all smoothed). Rotations in radians.
  var PARAM_DEFAULTS = {
    bodyY: 0, bodyRot: 0, squash: 0,        // squash: + wider/shorter
    headRot: 0, headX: 0, headY: 0,
    earL: 0, earR: 0,
    armL: 0.12, armR: -0.12, foreL: 0.08, foreR: -0.08,
    legL: 0.10, legR: -0.10, shinL: 0, shinR: 0,
    legLiftL: 0, legLiftR: 0,               // 0..1 walk lift (shortens leg)
    tailBase: 0, curl: 0,                   // curl 0..1 sleep blend
    eyeOpen: 1, mouthOpen: 0, browUp: 0,
    earPress: 0, dizzy: 0                   // R59 continuous channels
  };

  var PALETTE = {
    fur: '#f59a3c', furDark: '#d97c22', furLight: '#ffb35c',
    cream: '#fff3e0', pink: '#f6a8b8', nose: '#e56b7f',
    ink: '#3a2a1c', bandana: '#2e8b8b', bandanaDark: '#22706f',
    badge: '#f7c948'
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function finite(v, fb) { var n = Number(v); return Number.isFinite(n) ? n : fb; }
  function smoothstep(t) { var x = clamp(t, 0, 1); return x * x * (3 - 2 * x); }
  // One-shot envelope: fast attack, soft release. p in 0..1.
  function envelope(p) {
    if (p <= 0 || p >= 1) return 0;
    return p < 0.35 ? smoothstep(p / 0.35) : 1 - smoothstep((p - 0.35) / 0.65);
  }

  // ---- Damped spring (semi-implicit Euler, substepped) ------------------
  // Same material as secondary-motion: omega rad/s, zeta damping ratio.
  function createSpring(omega, zeta, value) {
    return {
      x: value || 0, v: 0, omega: omega, zeta: zeta,
      step: function (target, dt) {
        var steps = Math.max(1, Math.ceil(dt / (1 / 240)));
        var h = dt / steps;
        for (var i = 0; i < steps; i++) {
          var a = this.omega * this.omega * (target - this.x)
                - 2 * this.zeta * this.omega * this.v;
          this.v += a * h;
          this.x += this.v * h;
        }
        // Snap to exact rest so idle frames cost nothing downstream.
        if (Math.abs(target - this.x) < 1e-4 && Math.abs(this.v) < 1e-3) {
          this.x = target; this.v = 0;
        }
        return this.x;
      },
      impulse: function (dv) { this.v += dv; }
    };
  }

  // ---- Forward kinematics ------------------------------------------------
  // pose: { boneId: rotationRad } plus root offset. Returns world transforms
  // { boneId: {x, y, rot} } in design units.
  function evaluateFK(rotations, rootX, rootY) {
    var world = {};
    for (var i = 0; i < BONES.length; i++) {
      var b = BONES[i];
      var rot = finite(rotations && rotations[b.id], 0);
      if (!b.parent) {
        world[b.id] = { x: rootX || 0, y: rootY || 0, rot: rot };
      } else {
        var p = world[b.parent];
        var cos = Math.cos(p.rot), sin = Math.sin(p.rot);
        world[b.id] = {
          x: p.x + b.pivot[0] * cos - b.pivot[1] * sin,
          y: p.y + b.pivot[0] * sin + b.pivot[1] * cos,
          rot: p.rot + rot
        };
      }
    }
    return world;
  }

  // ---- The cat ------------------------------------------------------------
  function createBoneCat(opts) {
    opts = opts || {};
    var rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    var reduced = Boolean(opts.reducedMotion);

    var state = 'idle';
    var resumeState = 'idle';      // locomotion state one-shots return to
    var stateT = 0;                // seconds in current state
    var time = 0;
    var tiltDir = 1;
    var lastTapSide = 'right';     // so first typing tap is the left paw
    var tapCount = 0;
    // R59 continuous input params (vocab engine), smoothed in update().
    var inputParams = { intensity: 0, pawSpeedHz: 2, compress: 0, earPress: 0 };
    var inputParamsTarget = { intensity: 0, pawSpeedHz: 2, compress: 0, earPress: 0 };

    var params = {};
    Object.keys(PARAM_DEFAULTS).forEach(function (k) { params[k] = PARAM_DEFAULTS[k]; });

    // Overlay state
    var gaze = { x: 0, y: 0, tx: 0, ty: 0 };
    var blink = { phase: -1, nextAt: 1.6 + rng() * 2.4 }; // phase<0 = open
    var earSpringL = createSpring(26, 0.42, 0);
    var earSpringR = createSpring(26 * 0.82, 0.42, 0); // right ear lazier
    var earTwitchAt = 3 + rng() * 5;
    // Tail chain: each segment springs toward its rest curl + sway drive,
    // lower omega per segment => the lag wave is the follow-through.
    var tailSprings = [16, 12, 9, 7].map(function (w) { return createSpring(w, 0.42, 0); });
    var tailRest = [-0.15, -0.30, -0.42, -0.50]; // upward curl at rest

    function setState(next) {
      if (STATES.indexOf(next) === -1) return false;
      if (next === 'idle' || next === 'walk') resumeState = next;
      state = next;
      stateT = 0;
      return true;
    }

    // Public state API -----------------------------------------------------
    var api = {
      get state() { return state; },
      get time() { return time; },
      get tapCount() { return tapCount; },
      params: params,

      idle: function () { return setState('idle'); },
      walk: function () { if (state !== 'sleep-curl') setState('walk'); },
      sleep: function () { setState('sleep-curl'); },
      wake: function () { if (state === 'sleep-curl' || state === 'idle-lie') setState('idle'); },
      tap: function (side) {
        if (state === 'sleep-curl') return false;
        var s = side === 'left' || side === 'right' ? side
          : (lastTapSide === 'left' ? 'right' : 'left'); // alternate
        lastTapSide = s;
        tapCount++;
        setState(s === 'left' ? 'tap-left' : 'tap-right');
        (s === 'left' ? earSpringL : earSpringR).impulse(2.2);
        return true;
      },
      headTilt: function (dir) {
        if (state === 'sleep-curl') return false;
        tiltDir = dir < 0 ? -1 : 1;
        setState('head-tilt');
        earSpringL.impulse(1.4); earSpringR.impulse(-1.1);
        return true;
      },
      meow: function () { meowT = 0.55; },
      setGaze: function (nx, ny) {
        gaze.tx = clamp(finite(nx, 0), -1, 1);
        gaze.ty = clamp(finite(ny, 0), -1, 1);
      },
      // R59 input-events reaction vocabulary -> bone states. Same ids
      // as the pixel panda director reactions; params carry the
      // continuous rhythm channels (intensity/pawSpeedHz/compress/
      // earPress). Returns false while sleep-curled (manual nap never
      // wakes from input) except wake-stretch from auto idle stages.
      react: function (reactionId, params) {
        if (params && typeof params === 'object') {
          inputParamsTarget.intensity = clamp(finite(params.intensity, 0), 0, 1);
          inputParamsTarget.pawSpeedHz = clamp(finite(params.pawSpeedHz, 2), 1.5, 10);
          inputParamsTarget.compress = clamp(finite(params.compress, 0), 0, 1);
          inputParamsTarget.earPress = clamp(finite(params.earPress, 0), 0, 1);
        }
        if (reactionId === 'wake-stretch') {
          resumeState = 'idle';
          earSpringL.impulse(2.4); earSpringR.impulse(2.0);
          return setState('wake-stretch');
        }
        if (state === 'sleep-curl') return false;
        switch (reactionId) {
          case 'type-tap': case 'type-fast': case 'type-frantic':
          case 'input-tap':
            return api.tap();               // alternating paws, rhythm = rate
          case 'paw-left': return api.tap('left');
          case 'paw-right': return api.tap('right');
          case 'paw-middle':
            tapCount++;
            earSpringL.impulse(2.6); earSpringR.impulse(2.6);
            return setState('paw-middle');
          case 'wheel-down': return api.headTilt(1);
          case 'wheel-up': return api.headTilt(-1);
          case 'volume-meow': api.meow(); return true;
          case 'shake-gentle': return setState('shake-gentle');
          case 'shake-hard':
            earSpringL.impulse(-3.4); earSpringR.impulse(3.0);
            return setState('shake-hard');
          case 'typing-stop': return setState('typing-stop');
          case 'overload': return setState('overload');
          case 'idle-play': return setState('idle-play');
          case 'idle-lie': return setState('idle-lie');
          case 'idle-sleep': return setState('sleep-curl');
          default: return false;
        }
      },
      update: update,
      pose: pose,
      draw: function (ctx, x, y, scale) { drawCat(ctx, api.pose(), x, y, scale); }
    };
    var meowT = 0;

    // State target poses ----------------------------------------------------
    function targets() {
      var t = {};
      Object.keys(PARAM_DEFAULTS).forEach(function (k) { t[k] = PARAM_DEFAULTS[k]; });
      var s = state, st = stateT;
      if (s === 'idle') {
        t.headRot = Math.sin(time * 0.5) * 0.03;
        t.tailBase = Math.sin(time * 0.9) * 0.10;
      } else if (s === 'walk') {
        var ph = time * Math.PI * 2 * 1.7;         // 1.7 Hz gait
        var sw = Math.sin(ph);
        t.bodyY = -Math.abs(Math.cos(ph)) * 3.2;   // bob twice per cycle
        t.bodyRot = sw * 0.045;
        t.squash = Math.cos(ph * 2) * 0.02;
        t.legL = 0.10 + sw * 0.42; t.legR = -0.10 - sw * 0.42;
        t.legLiftL = Math.max(0, Math.sin(ph + 0.6));
        t.legLiftR = Math.max(0, Math.sin(ph + Math.PI + 0.6));
        t.shinL = -t.legLiftL * 0.7; t.shinR = t.legLiftR * 0.7;
        t.armL = 0.12 - sw * 0.38; t.armR = -0.12 + sw * 0.38; // counter-swing
        t.foreL = 0.08 - sw * 0.2; t.foreR = -0.08 + sw * 0.2;
        t.headRot = -sw * 0.05;
        t.headY = Math.abs(Math.cos(ph)) * -1.2;
        t.tailBase = 0.25 + Math.sin(ph - 0.9) * 0.22; // trails the gait
      } else if (s === 'tap-left' || s === 'tap-right') {
        var e = envelope(st / ONE_SHOT[s]);
        var left = s === 'tap-left';
        // Paw lifts up-forward and pats down; body leans into it.
        if (left) { t.armL = 0.12 + e * 1.55; t.foreL = 0.08 + e * 0.55; }
        else { t.armR = -0.12 - e * 1.55; t.foreR = -0.08 - e * 0.55; }
        t.bodyRot = (left ? -1 : 1) * e * 0.06;
        t.bodyY = e * (2.0 + inputParams.compress * 2.4);
        t.squash = e * inputParams.compress * 0.11;
        t.earPress = e * inputParams.earPress;
        t.headRot = (left ? 1 : -1) * e * 0.10;
        t.browUp = e * 0.6;
        t.tailBase = e * 0.3;
      } else if (s === 'head-tilt') {
        var te = envelope(st / ONE_SHOT[s]);
        t.headRot = tiltDir * te * 0.42;           // the big curious tilt
        t.headX = tiltDir * te * 3;
        t.earL = te * (tiltDir > 0 ? 0.35 : -0.1);
        t.earR = te * (tiltDir > 0 ? -0.1 : 0.35);
        t.browUp = te;
        t.eyeOpen = 1 + te * 0.15;
        t.mouthOpen = te * 0.25;
      } else if (s === 'paw-middle') {
        var me = envelope(st / ONE_SHOT[s]);
        // Both paws press down together + surprised look-up.
        t.armL = 0.12 + me * 1.35; t.foreL = 0.08 + me * 0.5;
        t.armR = -0.12 - me * 1.35; t.foreR = -0.08 - me * 0.5;
        t.bodyY = me * 3.2; t.squash = me * 0.09;
        t.headY = -me * 3; t.browUp = me; t.eyeOpen = 1 + me * 0.18;
        t.mouthOpen = me * 0.5; t.tailBase = me * 0.4;
      } else if (s === 'shake-gentle') {
        var ge = envelope(st / ONE_SHOT[s]);
        // Eyes closed, whole-body tremble.
        t.eyeOpen = 1 - ge;
        t.bodyRot = Math.sin(st * 42) * 0.035 * ge;
        t.headRot = Math.sin(st * 42 + 0.7) * 0.06 * ge;
        t.squash = ge * 0.05; t.bodyY = ge * 2;
        t.earPress = ge * 0.5; t.tailBase = -ge * 0.3;
      } else if (s === 'shake-hard') {
        var he = envelope(st / ONE_SHOT[s]);
        // Dizzy: slow head roll, spiral eyes (dizzy channel), sway.
        t.headRot = Math.sin(st * 5.2) * 0.55 * he;
        t.headX = Math.sin(st * 3.1) * 5 * he;
        t.bodyRot = Math.sin(st * 2.6) * 0.14 * he;
        t.squash = he * 0.1; t.bodyY = he * 4;
        t.dizzy = he; t.earPress = he * 0.8;
        t.eyeOpen = 1 - he * 0.35; t.mouthOpen = he * 0.35;
        t.armL = 0.12 + he * 0.5; t.armR = -0.12 - he * 0.5;
        t.tailBase = -he * 0.6;
      } else if (s === 'typing-stop') {
        var te2 = envelope(st / ONE_SHOT[s]);
        // Look up at the user.
        t.headY = -te2 * 5; t.headRot = te2 * 0.16;
        t.bodyY = -te2 * 2.5; t.squash = -te2 * 0.05;
        t.browUp = te2; t.eyeOpen = 1 + te2 * 0.12;
        t.earL = -te2 * 0.25; t.earR = te2 * 0.25;
        t.tailBase = te2 * 0.35;
      } else if (s === 'overload') {
        var oe = envelope(st / ONE_SHOT[s]);
        // "受不了啦": ears pressed flat, compressed, paws flailing.
        var flail = Math.sin(st * Math.PI * 2 * Math.max(3, inputParams.pawSpeedHz));
        t.earPress = oe; t.squash = oe * (0.1 + 0.12 * inputParams.compress);
        t.bodyY = oe * 4.5;
        t.armL = 0.12 + oe * (0.9 + flail * 0.45);
        t.armR = -0.12 - oe * (0.9 - flail * 0.45);
        t.headRot = Math.sin(st * 22) * 0.1 * oe;
        t.eyeOpen = 1 - oe * 0.55; t.mouthOpen = oe * 0.7;
        t.browUp = -oe * 0.6; t.tailBase = -oe * 0.8;
      } else if (s === 'idle-play') {
        var pe = envelope(st / ONE_SHOT[s]);
        // Pouncing at the tumbleweed: alternating paw bats + hops.
        var bat = Math.sin(st * Math.PI * 2 * 2.2);
        t.armL = 0.12 + pe * Math.max(0, bat) * 1.3;
        t.armR = -0.12 - pe * Math.max(0, -bat) * 1.3;
        t.bodyY = -pe * Math.abs(Math.sin(st * Math.PI * 2.2)) * 5;
        t.headRot = bat * 0.14 * pe; t.headY = pe * 2;
        t.browUp = pe * 0.7; t.tailBase = pe * 0.55;
      } else if (s === 'idle-lie') {
        // 趴卧: sustained lie-down, half-curl, slow blink territory.
        var le = smoothstep(clamp(st / 0.9, 0, 1));
        t.curl = le * 0.45; t.squash = le * 0.15;
        t.bodyY = le * 5; t.headY = le * 11; t.headX = -le * 5;
        t.headRot = le * 0.34;
        t.armL = 0.12 + le * 0.65; t.armR = -0.12 - le * 0.3;
        t.legL = 0.10 + le * 0.7; t.legR = -0.10 - le * 0.7;
        t.eyeOpen = 1 - le * 0.72; t.earPress = le * 0.3;
        t.tailBase = -le * 1.1;
      } else if (s === 'wake-stretch') {
        var we = envelope(st / ONE_SHOT[s]);
        // Big upward stretch + yawn, front paws reaching.
        t.squash = -we * 0.13; t.bodyY = -we * 4;
        t.armL = 0.12 + we * 1.9; t.armR = -0.12 - we * 1.9;
        t.foreL = 0.08 + we * 0.3; t.foreR = -0.08 - we * 0.3;
        t.headY = -we * 4; t.headRot = -we * 0.12;
        t.mouthOpen = we * 0.9; t.eyeOpen = 1 - we * 0.6;
        t.browUp = we * 0.4; t.tailBase = we * 0.7;
      } else if (s === 'sleep-curl') {
        t.curl = 1;
        t.squash = 0.19;
        t.bodyY = 7;
        t.bodyRot = 0.10;
        t.headRot = 0.72;                          // head rests sideways
        t.headX = -11; t.headY = 25;
        t.earL = 0.5; t.earR = 0.25;               // ears folded soft
        t.armL = 0.85; t.armR = -0.35;             // paws tucked
        t.foreL = 0.9; t.foreR = -0.7;
        t.legL = 0.95; t.legR = -0.95;             // hind legs folded out
        t.shinL = 1.15; t.shinR = -1.15;
        t.tailBase = -2.70;                        // tail wraps across front
        t.eyeOpen = 0;
      }
      return t;
    }

    function update(dtRaw) {
      var dt = clamp(finite(dtRaw, 0), 0, 0.1);
      if (dt <= 0) return api.pose();
      time += dt;
      stateT += dt;
      if (meowT > 0) meowT = Math.max(0, meowT - dt);
      // R59 continuous params chase targets; targets decay to rest so
      // compression/ear-press never stick after input stops.
      var decay = Math.exp(-dt / 0.7);
      inputParamsTarget.intensity *= decay;
      inputParamsTarget.compress *= decay;
      inputParamsTarget.earPress *= decay;
      inputParamsTarget.pawSpeedHz += (2 - inputParamsTarget.pawSpeedHz) * (1 - decay);
      var pa = 1 - Math.exp(-dt / 0.16);
      ['intensity', 'pawSpeedHz', 'compress', 'earPress'].forEach(function (k) {
        inputParams[k] += (inputParamsTarget[k] - inputParams[k]) * pa;
      });

      // One-shots hand back to locomotion.
      if (ONE_SHOT[state] && stateT >= ONE_SHOT[state]) setState(resumeState);

      // Chase targets: rate differs per param family (head snappier than
      // body mass, curl slow so falling asleep takes ~1.2s to settle).
      var t = targets();
      Object.keys(params).forEach(function (k) {
        var rate = k === 'curl' ? 2.2
          : (k.indexOf('head') === 0 || k.indexOf('ear') === 0) ? 14
          : (k.indexOf('arm') === 0 || k.indexOf('fore') === 0) ? 18
          : 10;
        var a = 1 - Math.exp(-rate * dt);
        params[k] += (t[k] - params[k]) * a;
      });

      // Overlay: gaze smoothing (pupils lead, head follows in pose()).
      var ga = 1 - Math.exp(-10 * dt);
      gaze.x += (gaze.tx - gaze.x) * ga;
      gaze.y += (gaze.ty - gaze.y) * ga;

      // Overlay: blink scheduler (close 0.09 / hold 0.04 / open 0.13).
      if (state !== 'sleep-curl') {
        if (blink.phase < 0 && time >= blink.nextAt) blink.phase = 0;
        if (blink.phase >= 0) {
          blink.phase += dt;
          if (blink.phase >= 0.26) {
            blink.phase = -1;
            blink.nextAt = time + 1.8 + rng() * 3.2;
          }
        }
      }

      // Overlay: ear springs + occasional autonomous twitch.
      if (time >= earTwitchAt) {
        (rng() < 0.5 ? earSpringL : earSpringR).impulse(3.2);
        earTwitchAt = time + 2.5 + rng() * 6;
      }
      earSpringL.step(0, dt);
      earSpringR.step(0, dt);

      // Overlay: tail spring chain driven by body pose + idle sway.
      var sway = reduced ? 0 : Math.sin(time * 1.3) * 0.06 * (1 - params.curl);
      for (var i = 0; i < 4; i++) {
        var drive = tailRest[i] * (1 - params.curl * 0.55)
          + (i === 0 ? params.tailBase : sway * (i + 1) * 0.5);
        tailSprings[i].step(drive, dt);
      }
      return api.pose();
    }

    // Fully evaluated pose: params + overlays -> bone rotations + face.
    function pose() {
      var p = params;
      var amp = reduced ? 0.3 : 1;
      // Breathing: chest-led, slower/deeper asleep.
      var breathHz = 0.42 - p.curl * 0.16;
      var breath = Math.sin(time * Math.PI * 2 * breathHz) * amp;
      var blinkAmt = 0;
      if (blink.phase >= 0) {
        blinkAmt = blink.phase < 0.09 ? blink.phase / 0.09
          : blink.phase < 0.13 ? 1
          : 1 - (blink.phase - 0.13) / 0.13;
      }
      var eyeOpen = clamp(p.eyeOpen, 0, 1.2) * (1 - blinkAmt);
      if (p.curl > 0.5) eyeOpen = Math.min(eyeOpen, 1 - p.curl);

      var gazeHead = (1 - p.curl) * amp;
      var rotations = {
        root: 0,
        hips: p.bodyRot,
        torso: breath * 0.012,
        head: p.headRot + gaze.x * 0.14 * gazeHead,
        earL: p.earL + earSpringL.x * 0.16 * amp - breath * 0.01 - p.earPress * 0.85,
        earR: p.earR + earSpringR.x * 0.16 * amp + breath * 0.01 + p.earPress * 0.85,
        eyeL: 0, eyeR: 0, mouth: 0,
        armL: p.armL, foreL: p.foreL, armR: p.armR, foreR: p.foreR,
        legL: p.legL, shinL: p.shinL, legR: p.legR, shinR: p.shinR,
        tail1: tailSprings[0].x, tail2: tailSprings[1].x,
        tail3: tailSprings[2].x, tail4: tailSprings[3].x
      };
      return {
        state: state, time: time,
        rotations: rotations,
        rootY: p.bodyY + breath * (1.1 + p.curl * 1.6),
        squash: p.squash + breath * (0.018 + p.curl * 0.03),
        headOffset: { x: p.headX + gaze.x * 2.4 * gazeHead, y: p.headY + gaze.y * 1.6 * gazeHead },
        gaze: { x: gaze.x, y: gaze.y },
        eyeOpen: eyeOpen,
        mouthOpen: clamp(p.mouthOpen + (meowT > 0 ? envelope(1 - meowT / 0.55) * 0.9 : 0), 0, 1),
        browUp: p.browUp,
        curl: p.curl,
        legLiftL: p.legLiftL, legLiftR: p.legLiftR,
        breath: breath,
        earPress: clamp(p.earPress, 0, 1),
        dizzy: clamp(p.dizzy, 0, 1),
        inputIntensity: inputParams.intensity,
        inputPawSpeedHz: inputParams.pawSpeedHz,
        inputCompress: inputParams.compress
      };
    }

    return api;
  }

  // ---- Drawing (code-vector parts, painter order back -> front) ----------
  function capsule(ctx, x1, y1, x2, y2, w, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function ellipse(ctx, x, y, rx, ry, rot, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function limb(ctx, joint, end, w, color, pawColor) {
    capsule(ctx, joint.x, joint.y, end.x, end.y, w, color);
    ellipse(ctx, end.x, end.y, w * 0.62, w * 0.5, end.rot, pawColor);
  }
  // End point of a limb segment: pivot of child already gives joint pos;
  // the paw sits one segment further along the child's rotation.
  function segEnd(world, boneId, len, axis) {
    var j = world[boneId];
    // Limb local axis is +y (down at rest); tail axis points up-right.
    var a = j.rot + (axis === undefined ? Math.PI / 2 : axis);
    return { x: j.x + Math.cos(a) * len, y: j.y + Math.sin(a) * len, rot: j.rot };
  }

  function drawCat(ctx, pose, cx, groundY, scale) {
    var s = finite(scale, 1);
    ctx.save();
    ctx.translate(cx, groundY);
    ctx.scale(s, s);

    // Ground shadow (squash/curl widen it).
    ellipse(ctx, 0, 2, 52 + pose.curl * 14, 9, 0, 'rgba(58,42,28,0.18)');

    var world = evaluateFK(pose.rotations, 0, pose.rootY);
    // Head offset (curl rest / gaze lead) shifts the whole head subtree.
    ['head', 'earL', 'earR', 'eyeL', 'eyeR', 'mouth'].forEach(function (id) {
      world[id].x += pose.headOffset.x;
      world[id].y += pose.headOffset.y;
    });
    var sq = pose.squash;
    var hips = world.hips, torso = world.torso, head = world.head;

    // Tail: 4 spring segments, ringed, cream tip. Behind the body normally;
    // drawn in front once curled so the sleep wrap reads across the belly.
    function drawTail() {
      var chain = [world.tail1, world.tail2, world.tail3, world.tail4,
        segEnd(world, 'tail4', 14, -0.7)];
      for (var i = 0; i < 4; i++) {
        capsule(ctx, chain[i].x, chain[i].y, chain[i + 1].x, chain[i + 1].y,
          15 - i * 2.2, i === 3 ? PALETTE.cream : (i % 2 ? PALETTE.furDark : PALETTE.fur));
      }
    }
    if (pose.curl < 0.5) drawTail();

    // Hind legs + feet.
    limb(ctx, world.legL, world.shinL, 19, PALETTE.fur, PALETTE.fur);
    limb(ctx, world.shinL, segEnd(world, 'shinL', 16 - pose.legLiftL * 5), 15, PALETTE.fur, PALETTE.cream);
    limb(ctx, world.legR, world.shinR, 19, PALETTE.fur, PALETTE.fur);
    limb(ctx, world.shinR, segEnd(world, 'shinR', 16 - pose.legLiftR * 5), 15, PALETTE.fur, PALETTE.cream);

    // Body: pear ellipse + cream belly + tabby stripes.
    ctx.save();
    ctx.translate(hips.x, hips.y - 14);
    ctx.rotate(hips.rot);
    ctx.scale(1 + sq, 1 - sq * 0.7);
    ellipse(ctx, 0, 0, 40, 42, 0, PALETTE.fur);
    ellipse(ctx, 0, 14, 25, 27, 0, PALETTE.cream);
    ctx.strokeStyle = PALETTE.furDark;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    [-30, -34, 30, 34].forEach(function (x, idx) {
      ctx.beginPath();
      ctx.moveTo(x, -18 + (idx % 2) * 14);
      ctx.lineTo(x * 0.82, -10 + (idx % 2) * 14);
      ctx.stroke();
    });
    ctx.restore();

    // Bandana (western-town element): knot + triangle at the neck.
    ctx.save();
    ctx.translate(torso.x, torso.y - 13);
    ctx.rotate(torso.rot + pose.rotations.head * 0.35);
    ctx.fillStyle = PALETTE.bandana;
    ctx.beginPath();
    ctx.moveTo(-27, -5); ctx.lineTo(27, -5); ctx.lineTo(0, 27);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PALETTE.bandanaDark;
    ctx.beginPath();
    ctx.moveTo(-27, -5); ctx.lineTo(27, -5); ctx.lineTo(20, 3); ctx.lineTo(-20, 3);
    ctx.closePath(); ctx.fill();
    ellipse(ctx, 0, 2, 5, 4.5, 0, PALETTE.bandanaDark);
    ctx.restore();

    if (pose.curl >= 0.5) drawTail();

    // Front arms (in front of belly so taps read clearly).
    limb(ctx, world.armL, world.foreL, 16, PALETTE.fur, PALETTE.fur);
    limb(ctx, world.foreL, segEnd(world, 'foreL', 17), 13, PALETTE.furLight, PALETTE.cream);
    limb(ctx, world.armR, world.foreR, 16, PALETTE.fur, PALETTE.fur);
    limb(ctx, world.foreR, segEnd(world, 'foreR', 17), 13, PALETTE.furLight, PALETTE.cream);

    // Ears (behind head disc, tips above).
    ['earL', 'earR'].forEach(function (id) {
      var e = world[id];
      var dir = id === 'earL' ? -1 : 1;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.rot);
      ctx.fillStyle = PALETTE.fur;
      ctx.beginPath();
      ctx.moveTo(dir * -13, 8);
      ctx.quadraticCurveTo(dir * -6, -26, dir * 4, -30);
      ctx.quadraticCurveTo(dir * 13, -14, dir * 13, 8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = PALETTE.pink;
      ctx.beginPath();
      ctx.moveTo(dir * -6, 2);
      ctx.quadraticCurveTo(dir * -2, -16, dir * 4, -19);
      ctx.quadraticCurveTo(dir * 8, -8, dir * 7, 2);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    });

    // Head disc + cheek fluff + forehead stripes.
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(head.rot);
    ellipse(ctx, 0, 0, 38, 34, 0, PALETTE.fur);
    ellipse(ctx, -30, 12, 13, 10, 0.5, PALETTE.fur);
    ellipse(ctx, 30, 12, 13, 10, -0.5, PALETTE.fur);
    ellipse(ctx, 0, 13, 21, 15, 0, PALETTE.cream); // muzzle
    ctx.strokeStyle = PALETTE.furDark;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    [-12, 0, 12].forEach(function (x) {
      ctx.beginPath();
      ctx.moveTo(x, -32);
      ctx.lineTo(x * 0.8, -22);
      ctx.stroke();
    });
    // Star badge on the bandana side of the cheek fluff? Keep on chest:
    ctx.restore();

    // Face in head space (eyes/mouth joints already FK-placed; draw local).
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(head.rot);
    var gx = pose.gaze.x * 4.2, gy = pose.gaze.y * 3.0;
    [-14, 14].forEach(function (ex) {
      var open = clamp(pose.eyeOpen, 0, 1.15);
      if (pose.dizzy > 0.45) {
        // Dizzy spiral eye (shake-hard / wheel overload read).
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (var sa = 0; sa <= Math.PI * 4.2; sa += 0.35) {
          var sr = 0.7 + sa * 1.05;
          var sxp = ex + Math.cos(sa) * sr, syp = -3 + Math.sin(sa) * sr * 0.9;
          if (sa === 0) ctx.moveTo(sxp, syp); else ctx.lineTo(sxp, syp);
        }
        ctx.stroke();
      } else
      if (open < 0.12) {
        // Closed: happy arc.
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, -2, 6.5, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      } else {
        ellipse(ctx, ex, -3, 6.8, 8.2 * open, 0, '#ffffff');
        ellipse(ctx, ex + gx, -3 + gy, 4.6, 6.4 * open, 0, PALETTE.ink);
        ellipse(ctx, ex + gx + 1.8, -6 + gy, 1.7, 1.7, 0, '#ffffff');
      }
      // Brow lifts with curiosity.
      ctx.strokeStyle = PALETTE.furDark;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 6, -15 - pose.browUp * 3.5);
      ctx.quadraticCurveTo(ex, -18 - pose.browUp * 4.5, ex + 6, -15 - pose.browUp * 3.5);
      ctx.stroke();
    });
    // Nose + mouth (omega shape, opens for meow).
    ellipse(ctx, 0, 7, 4.6, 3.4, 0, PALETTE.nose);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    if (pose.mouthOpen > 0.15) {
      ellipse(ctx, 0, 14, 5.5, 3 + pose.mouthOpen * 5, 0, '#8a3b47');
      ellipse(ctx, 0, 16.5, 3.6, 2.2, 0, PALETTE.pink);
    } else {
      ctx.beginPath();
      ctx.arc(-4.4, 10.5, 4.4, Math.PI * 0.1, Math.PI * 0.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(4.4, 10.5, 4.4, Math.PI * 0.05, Math.PI * 0.9);
      ctx.stroke();
    }
    // Whiskers.
    ctx.strokeStyle = 'rgba(58,42,28,0.55)';
    ctx.lineWidth = 1.8;
    [-1, 1].forEach(function (dir) {
      for (var wi = 0; wi < 3; wi++) {
        ctx.beginPath();
        ctx.moveTo(dir * 16, 8 + wi * 4);
        ctx.lineTo(dir * 38, 4 + wi * 6);
        ctx.stroke();
      }
    });
    // Blush.
    ellipse(ctx, -25, 8, 6.5, 4, 0, 'rgba(246,168,184,0.65)');
    ellipse(ctx, 25, 8, 6.5, 4, 0, 'rgba(246,168,184,0.65)');
    ctx.restore();

    // Sheriff star badge pinned on the bandana knot.
    ctx.save();
    ctx.translate(torso.x, torso.y - 9);
    ctx.rotate(pose.breath * 0.05);
    ctx.fillStyle = PALETTE.badge;
    ctx.beginPath();
    for (var si = 0; si < 10; si++) {
      var r = si % 2 ? 3.4 : 7.5;
      var a = -Math.PI / 2 + si * Math.PI / 5;
      var px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (si === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  // Character-system def for the future renderer branch. NOT registered by
  // default: registry.js preloads sprite sheets and pet-engine draws sprites,
  // so a type:'bone' def needs a renderer branch first (see docs). The demo
  // page (web/demo-bone-cat.html) is the current entry point; pixel-cat is
  // untouched.
  function characterDef() {
    return {
      id: 'bone-cat',
      name: '小橘猫 · 橘子（骨骼版）',
      shortTitle: '橘子随身工具箱',
      badge: '骨骼原型',
      type: 'bone',
      hidden: true, // parallel opt-in path, never the default
      frameWidth: 200, frameHeight: 200, baseScale: 0.72, groundOffset: 4,
      animations: {
        idle: { state: 'idle' }, walk: { state: 'walk' },
        petted: { state: 'head-tilt' }, nap: { state: 'sleep-curl' },
        meow: { state: 'idle', meow: true }
      }
    };
  }

  return {
    BONES: BONES, BONE_BY_ID: BONE_BY_ID, STATES: STATES, ONE_SHOT: ONE_SHOT,
    PARAM_DEFAULTS: PARAM_DEFAULTS, PALETTE: PALETTE,
    createSpring: createSpring, evaluateFK: evaluateFK,
    createBoneCat: createBoneCat, drawCat: drawCat,
    characterDef: characterDef, envelope: envelope
  };
});
