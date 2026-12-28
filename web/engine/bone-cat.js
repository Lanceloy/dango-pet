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
//
// R65 motion system (Lance 2026-12-28, Cat Cursor playground bar: sticker
// outline + streamlined cat + chase-the-cursor locomotion + stretch):
// self-contained in this file. The cat gains a ground-anchor position and
// a phase machine (ground chase / crouch / air / land / roll / skid) with
// arrive steering, turn lean, velocity-aligned squash & stretch (capped),
// pounce-on-arrive, fast-run rolls and skid stops. A white sticker outline
// (silhouette pass, default on) keeps the cat readable on any wallpaper.
// Yarn-ball chase/bat is an engine interface (setYarnBall) the desktop
// integration can drive later. All physics feel lives in MOTION_DEFAULTS
// and is tunable per cat via opts.motion / setMotionParams().
//
// pet-engine integration checklist (integration phase, NOT done here):
//   1. load web/engine/bone-cat.js; const cat = PetApp.boneCat.createBoneCat()
//   2. cat.setPosition(x, floorY) in design units (window px / draw scale);
//      cat.setFloor(floorY) when the work-area bottom changes;
//      cat.setBounds(minX, maxX) keeps cat + yarn ball in the work area.
//   3. cursor: cat.setTarget(cursorX / scale, floorY, {kind:'cursor'}) on
//      global-input cursor move; cat.setChaseEnabled(pref) for the toggle.
//      Still cursor -> arrive -> idle -> idle-lie after idleLieAfter sec.
//   4. per frame: cat.update(dt); clear; cat.drawMotion(ctx, scale)
//      (position/lean/roll/stretch/sticker applied inside). Yarn ball:
//      cat.setYarnBall(ball) + boneCat.drawYarnBall(ctx, ball, scale);
//      drag sets ball.held + ball.x/y, release sets ball.vx/vy (throw).
//   5. cat.onMotionEvent(fn) for sfx ('crouch','jump','land','roll',
//      'skid','bat','arrive'); cat.setSticker(pref) for the outline toggle.
//   6. typing/vocab reactions keep flowing through cat.react() as before;
//      sleep-curl suppresses chasing until wake.
//   Runnable reference: web/demo-sticker-cat.html (deterministic QA
//   scenes + count-only typing; demo-bone-cat.html is the playground).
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
    armL: -0.30, armR: 0.30, foreL: -0.16, foreR: 0.16, // R65 rest: paws on belly
    legL: 0.10, legR: -0.10, shinL: 0, shinR: 0,
    legLiftL: 0, legLiftR: 0,               // 0..1 walk lift (shortens leg)
    tailBase: 0, curl: 0,                   // curl 0..1 sleep blend
    eyeOpen: 1, mouthOpen: 0, browUp: 0,
    earPress: 0, dizzy: 0                   // R59 continuous channels
  };

  // R65: cleaned palette — one warm orange family + cream, teal bandana
  // as the single accent. Stripes are alpha furDark, never a second hue.
  var PALETTE = {
    fur: '#f59d45', furDark: '#d97426', furLight: '#ffb877',
    cream: '#fff4e2', pink: '#f7b1c0', nose: '#e56b7f',
    ink: '#43301f', bandana: '#2f8f8a', bandanaDark: '#24706c',
    badge: '#f7c948'
  };

  // R65 motion feel — every physics number in one place (design units,
  // seconds). Tunable per cat: createBoneCat({motion:{...}}) or
  // cat.setMotionParams({...}); cat.motionParams is the live object.
  var MOTION_DEFAULTS = {
    sticker: true,            // white sticker outline, default on
    stickerWidth: 6.5,        // outline expansion, design units
    stickerColor: '#ffffff',
    maxSpeed: 540,            // chase top speed (~2.7 body lengths/s)
    accel: 2400,              // ground acceleration
    brake: 3400,              // arrive / stop deceleration
    arriveRadius: 175,        // inside this, desired speed eases down
    stopRadius: 30,           // inside this, arrived -> idle
    turnLean: 0.00042,        // rad of body lean per unit/s of vx
    leanMax: 0.30,
    gravity: 2600,
    jumpVel: 990,             // pounce take-off vy (apex ~188 units)
    crouchTime: 0.15,         // 预备蹲 before launch
    landTime: 0.28,           // 落地压扁回弹 duration
    landSquash: 0.26,         // peak land squash (also crouch depth x0.8)
    pounceMin: 58,            // pounce window: target distance at trigger
    pounceMax: 168,
    pounceCooldown: 1.5,
    rollSpeed: 395,           // sustained speed that earns a 翻滚
    rollTime: 0.58,
    rollCooldown: 2.8,
    stretchMax: 0.20,         // squash&stretch cap (restrained, not jelly)
    stretchSpeedRef: 640,     // speed at which stretch hits the cap
    skidSpeed: 235,           // reversal above this speed -> 急停滑步
    idleLieAfter: 7,          // target still + arrived this long -> 趴卧
    batCooldown: 0.9,
    batPower: 1               // yarn-ball bat impulse scale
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
    var gaitPhase = 0; // walk cycle phase; rate follows ground speed (R65)

    // ---- R65 motion controller -------------------------------------------
    var motionParams = {};
    Object.keys(MOTION_DEFAULTS).forEach(function (k) { motionParams[k] = MOTION_DEFAULTS[k]; });
    if (opts.motion && typeof opts.motion === 'object') {
      Object.keys(opts.motion).forEach(function (k) {
        if (k in motionParams) motionParams[k] = opts.motion[k];
      });
    }
    if (opts.sticker !== undefined) motionParams.sticker = Boolean(opts.sticker);
    var motion = {
      x: finite(opts.x, 0), y: finite(opts.y, 0),
      floorY: finite(opts.floorY, finite(opts.y, 0)),
      vx: 0, vy: 0, facing: 1,
      phase: 'ground', phaseT: 0,   // ground|crouch|air|land|roll|skid
      target: null, chase: true, arrived: false,
      lean: 0, rotation: 0, stretch: 0, stretchAngle: 0, squash: 0,
      airBlend: 0, rollBlend: 0, rollDir: 1,
      jumpVx: 0, jumpPower: 1, stillT: 0, lastTx: null, fastT: 0,
      pounceCd: 0, rollCd: 0, batCd: 0,
      bounds: (opts.bounds && Number.isFinite(opts.bounds.minX) &&
               Number.isFinite(opts.bounds.maxX))
        ? { minX: opts.bounds.minX, maxX: opts.bounds.maxX } : null
    };
    var yarnBall = null;
    var motionHandlers = [];
    function emitMotion(name, data) {
      motionHandlers.slice().forEach(function (fn) {
        try { fn(name, data || {}); } catch (e) { /* listener faults never break the cat */ }
      });
    }
    function motionSnapshot() {
      var t = effectiveTarget();
      return {
        x: motion.x, y: motion.y, floorY: motion.floorY,
        vx: motion.vx, vy: motion.vy,
        speed: Math.hypot(motion.vx, motion.vy),
        facing: motion.facing, phase: motion.phase, phaseT: motion.phaseT,
        lean: motion.lean, rotation: motion.rotation,
        stretch: motion.stretch, stretchAngle: motion.stretchAngle,
        squash: motion.squash, chase: motion.chase, arrived: motion.arrived,
        sticker: Boolean(motionParams.sticker),
        target: t ? { x: t.x, y: t.y, kind: t.kind } : null,
        height: Math.max(0, motion.floorY - motion.y)
      };
    }
    function effectiveTarget() {
      if (!motion.chase) return null;
      if (yarnBall) return { x: yarnBall.x, y: motion.floorY, kind: 'yarn' };
      return motion.target;
    }
    function moveToward(v, goal, maxDelta) {
      return v < goal ? Math.min(goal, v + maxDelta) : Math.max(goal, v - maxDelta);
    }
    function startCrouch(jumpVx, power) {
      if (motion.phase !== 'ground' && motion.phase !== 'skid') return false;
      motion.phase = 'crouch'; motion.phaseT = 0;
      motion.jumpVx = jumpVx; motion.jumpPower = power || 1;
      motion.pounceCd = motionParams.pounceCooldown;
      emitMotion('crouch', { x: motion.x });
      return true;
    }
    function startRoll(dir) {
      if (motion.phase !== 'ground' && motion.phase !== 'skid') return false;
      motion.phase = 'roll'; motion.phaseT = 0;
      motion.rollDir = dir < 0 ? -1 : 1;
      motion.facing = motion.rollDir;
      if (Math.abs(motion.vx) < 380) motion.vx = motion.rollDir * 420;
      motion.rollCd = motionParams.rollCooldown;
      motion.fastT = 0;
      tailSprings.forEach(function (sp, i) { sp.impulse(-motion.rollDir * (2.2 + i * 0.7)); });
      earSpringL.impulse(2.4); earSpringR.impulse(2.4);
      emitMotion('roll', { dir: motion.rollDir });
      return true;
    }
    function batYarn() {
      if (state === 'sleep-curl') return false;
      if (!yarnBall || yarnBall.held || motion.batCd > 0) return false;
      var dx = yarnBall.x - motion.x;
      if (Math.abs(dx) > 86) return false;
      var dir = dx >= 0 ? 1 : -1;
      motion.facing = dir;
      yarnBall.vx = dir * (330 + Math.abs(motion.vx) * 0.45) * motionParams.batPower;
      yarnBall.vy = -560 * motionParams.batPower; // apex ~60 units: a real hop
      motion.batCd = motionParams.batCooldown;
      api.tap(dir > 0 ? 'right' : 'left');
      emitMotion('bat', { x: yarnBall.x, vx: yarnBall.vx });
      return true;
    }
    function updateMotion(dt) {
      var P = motionParams, m = motion;
      m.pounceCd = Math.max(0, m.pounceCd - dt);
      m.rollCd = Math.max(0, m.rollCd - dt);
      m.batCd = Math.max(0, m.batCd - dt);
      if (yarnBall && !yarnBall.held) updateYarnBall(yarnBall, dt, m.floorY, m.bounds);
      var target = (state === 'sleep-curl') ? null : effectiveTarget();
      var dx = target ? target.x - m.x : 0;
      var dist = Math.abs(dx);
      // Target stillness drives arrive -> idle -> 趴卧 (zero disturbance:
      // a still cursor never re-wakes the cat; only movement does).
      if (target) {
        if (m.lastTx === null || Math.abs(target.x - m.lastTx) > 6) {
          m.stillT = 0;
          if (state === 'idle-lie') setState('idle');
        } else m.stillT += dt;
        m.lastTx = target.x;
      } else { m.stillT = 0; m.lastTx = null; }

      m.phaseT += dt;
      if (m.phase === 'crouch') {
        if (target) { // re-aim through the slide so the arc lands on target
          var airT = 2 * P.jumpVel * m.jumpPower / P.gravity;
          m.jumpVx = clamp((target.x - m.x) / airT, -640, 640);
        }
        m.vx = moveToward(m.vx, m.jumpVx * 0.25, P.brake * dt); // coil, keep a hint of run
        m.x += m.vx * dt;
        m.squash = P.landSquash * 0.82 * smoothstep(m.phaseT / P.crouchTime);
        if (m.phaseT >= P.crouchTime) {
          m.phase = 'air'; m.phaseT = 0;
          m.vx = m.jumpVx;
          m.vy = -P.jumpVel * m.jumpPower;
          m.squash = -0.10; // release stretch
          earSpringL.impulse(-2.6); earSpringR.impulse(-2.6);
          emitMotion('jump', { vx: m.vx, vy: m.vy });
        }
      } else if (m.phase === 'air') {
        m.vy += P.gravity * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.squash += (0 - m.squash) * (1 - Math.exp(-10 * dt));
        if (m.y >= m.floorY && m.vy > 0) {
          m.y = m.floorY; m.vy = 0;
          m.phase = 'land'; m.phaseT = 0;
          m.vx *= 0.35; // landing kills most run speed, slide the rest
          tailSprings.forEach(function (sp, i) { sp.impulse(1.8 + i * 0.6); });
          emitMotion('land', { x: m.x });
          if (!batYarn() && target && target.kind === 'cursor' && dist < 70) {
            api.tap(m.facing > 0 ? 'right' : 'left'); // pounce lands on cursor: paw it
          }
        }
      } else if (m.phase === 'land') {
        // 压扁 then rebound past neutral, decaying — spring, not a pose hold.
        var lp = m.phaseT;
        m.squash = P.landSquash * Math.exp(-lp * 8.5) * Math.cos(lp * 21);
        m.vx = moveToward(m.vx, 0, P.brake * dt);
        m.x += m.vx * dt;
        if (lp >= P.landTime) { m.phase = 'ground'; m.phaseT = 0; m.squash = 0; }
      } else if (m.phase === 'roll') {
        var rp = clamp(m.phaseT / P.rollTime, 0, 1);
        m.rotation = m.rollDir * Math.PI * 2 * (rp * rp * (3 - 2 * rp));
        m.vx = moveToward(m.vx, m.rollDir * 300, 500 * dt);
        m.x += m.vx * dt;
        m.y = m.floorY - Math.sin(rp * Math.PI) * 30; // somersault hop arc
        m.squash = 0.07 * Math.sin(rp * Math.PI);
        if (rp >= 1) {
          m.phase = 'ground'; m.phaseT = 0; m.rotation = 0; m.squash = 0; m.y = m.floorY;
          emitMotion('roll-end', { x: m.x });
        }
      } else {
        // ground / skid steering (arrive behaviour)
        var desiredVx = 0;
        var wantMove = target && dist > P.stopRadius;
        if (wantMove) {
          if (state === 'idle-lie') setState('idle');
          m.arrived = false;
          var dir = dx > 0 ? 1 : -1;
          if (Math.abs(m.vx) < 30) m.facing = dir;
          var desiredSpeed = P.maxSpeed * clamp(dist / P.arriveRadius, 0.16, 1);
          desiredVx = dir * desiredSpeed;
          // 到达扑跳: inside the pounce window at run speed, coil and leap
          // so the arc lands on the target (air time from jump physics).
          if (m.phase === 'ground' && m.pounceCd <= 0 &&
              dist >= P.pounceMin && dist <= P.pounceMax &&
              Math.abs(m.vx) > 170 && Math.sign(m.vx) === dir) {
            var airTime = 2 * P.jumpVel / P.gravity;
            startCrouch(clamp(dx / airTime, -640, 640), 1);
          }
          // 快速移动翻滚: sustained top speed with road ahead -> one roll.
          if (m.phase === 'ground' && Math.abs(m.vx) > P.rollSpeed && dist > 300) {
            m.fastT += dt;
            if (m.fastT > 0.22 && m.rollCd <= 0) startRoll(dir);
          } else m.fastT = 0;
          // 急停滑步: target reversed under a fast cat -> skid, lean back.
          if (m.phase === 'ground' && Math.abs(m.vx) > P.skidSpeed &&
              Math.sign(desiredVx) !== Math.sign(m.vx)) {
            m.phase = 'skid'; m.phaseT = 0;
            emitMotion('skid', { vx: m.vx });
          }
        } else if (target && dist <= P.stopRadius) {
          if (Math.abs(m.vx) < 60 && dist > 8) m.facing = dx > 0 ? 1 : -1;
          if (!m.arrived && Math.abs(m.vx) < 60) {
            m.arrived = true;
            emitMotion('arrive', { x: m.x, kind: target.kind });
          }
          if (m.stillT > P.idleLieAfter && state === 'idle' && Math.abs(m.vx) < 20) {
            setState('idle-lie'); // cursor parked: 趴卧, zero disturbance
          }
        }
        if (m.phase === 'skid') {
          m.squash = 0.10;
          desiredVx = wantMove ? desiredVx : 0;
          // Sliding friction, not a wall: the slide itself is the show.
          m.vx = moveToward(m.vx, desiredVx, 1450 * dt);
          if (Math.abs(m.vx) < 70 || m.phaseT > 0.7) {
            m.phase = 'ground'; m.phaseT = 0; m.squash = 0;
          }
        } else if (m.phase === 'ground') {
          m.squash += (0 - m.squash) * (1 - Math.exp(-12 * dt));
          var rate = Math.abs(desiredVx) < Math.abs(m.vx) ? P.brake : P.accel;
          m.vx = moveToward(m.vx, desiredVx, rate * dt);
        }
        if (m.phase === 'ground' || m.phase === 'skid') {
          m.x += m.vx * dt;
          m.y = m.floorY;
          if (m.vx > 28) m.facing = 1; else if (m.vx < -28) m.facing = -1;
          // Ground bat: ran into the yarn ball ->拍球, it flies, chase resumes.
          if (yarnBall && !yarnBall.held && Math.abs(yarnBall.x - m.x) < 58 &&
              Math.abs(yarnBall.vx) < 260) batYarn();
        }
      }

      if (m.bounds) {
        if (m.x < m.bounds.minX) { m.x = m.bounds.minX; if (m.vx < 0) m.vx = 0; }
        if (m.x > m.bounds.maxX) { m.x = m.bounds.maxX; if (m.vx > 0) m.vx = 0; }
      }
      // Lean into velocity (turns read as banking); skid leans back hard.
      var leanGoal = clamp(m.vx * P.turnLean, -P.leanMax, P.leanMax);
      if (m.phase === 'skid') leanGoal = clamp(-m.vx * 0.00055, -0.34, 0.34);
      if (m.phase === 'air') leanGoal = clamp(m.vx * 0.00030, -0.22, 0.22);
      if (m.phase === 'roll' || m.phase === 'crouch' || m.phase === 'land') leanGoal = 0;
      m.lean += (leanGoal - m.lean) * (1 - Math.exp(-(m.phase === 'skid' ? 15 : 9) * dt));
      // Velocity-aligned stretch, capped; crouch/land squash owns the axis.
      var speed = Math.hypot(m.vx, m.phase === 'air' ? m.vy : 0);
      var stretchGoal = (m.phase === 'crouch' || m.phase === 'land' || m.phase === 'roll')
        ? 0 : clamp(speed / P.stretchSpeedRef, 0, 1) * P.stretchMax;
      m.stretch += (stretchGoal - m.stretch) * (1 - Math.exp(-11 * dt));
      m.stretch = clamp(m.stretch, 0, P.stretchMax);
      m.stretchAngle = m.phase === 'air' ? Math.atan2(m.vy, m.vx) : 0;
      m.airBlend += ((m.phase === 'air' ? 1 : 0) - m.airBlend) * (1 - Math.exp(-10 * dt));
      m.rollBlend += ((m.phase === 'roll' ? 1 : 0) - m.rollBlend) * (1 - Math.exp(-12 * dt));
      // Locomotion state follows ground speed (one-shots/sleep untouched).
      if ((m.phase === 'ground' || m.phase === 'skid') && state !== 'sleep-curl') {
        if (Math.abs(m.vx) > 48 && (state === 'idle' || state === 'idle-lie')) setState('walk');
        else if (Math.abs(m.vx) <= 48 && state === 'walk' && !m.manualWalk) setState('idle');
      }
      if (state === 'walk') {
        gaitPhase += dt * Math.PI * 2 * (1.45 + clamp(Math.abs(m.vx), 0, 600) / 520);
      }
    }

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

      idle: function () { motion.manualWalk = false; return setState('idle'); },
      walk: function () { if (state !== 'sleep-curl') { motion.manualWalk = true; setState('walk'); } },
      sleep: function () { motion.manualWalk = false; setState('sleep-curl'); },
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
      // ---- R65 motion API -------------------------------------------------
      get motion() { return motionSnapshot(); },
      motionParams: motionParams,
      setMotionParams: function (patch) {
        if (!patch || typeof patch !== 'object') return motionParams;
        Object.keys(patch).forEach(function (k) {
          if (!(k in motionParams)) return;
          if (k === 'sticker') motionParams.sticker = Boolean(patch[k]);
          else if (k === 'stickerColor') motionParams.stickerColor = String(patch[k]);
          else motionParams[k] = clamp(finite(patch[k], motionParams[k]), 0, 100000);
        });
        motionParams.stretchMax = clamp(motionParams.stretchMax, 0, 0.45);
        motionParams.stickerWidth = clamp(motionParams.stickerWidth, 0, 24);
        return motionParams;
      },
      setSticker: function (on, width) {
        motionParams.sticker = Boolean(on);
        if (width !== undefined) {
          motionParams.stickerWidth = clamp(finite(width, motionParams.stickerWidth), 0, 24);
        }
        return motionParams.sticker;
      },
      get sticker() { return Boolean(motionParams.sticker); },
      setPosition: function (x, y) {
        motion.x = finite(x, motion.x);
        motion.y = finite(y, motion.y);
        motion.floorY = motion.y;
        motion.vx = 0; motion.vy = 0;
        motion.phase = 'ground'; motion.phaseT = 0; motion.rotation = 0;
        return motionSnapshot();
      },
      // R68: draw scale changed mid-motion (depth chase): scale the
      // internal design-unit state instead of setPosition, which
      // zeroed velocity and forced the ground phase every frame.
      rescale: function (factor) {
        var k = finite(factor, 1);
        if (!(k > 0) || Math.abs(k - 1) < 1e-6) return motionSnapshot();
        motion.x *= k; motion.y *= k;
        motion.vx *= k; motion.vy *= k;
        motion.floorY *= k;
        if (motion.target) { motion.target.x *= k; motion.target.y *= k; }
        if (motion.lastTx !== null && motion.lastTx !== undefined) motion.lastTx *= k;
        return motionSnapshot();
      },
      setFloor: function (y) {
        motion.floorY = finite(y, motion.floorY);
        if (motion.phase !== 'air') motion.y = motion.floorY;
      },
      // Chase target in design units. kind: 'cursor' | 'point' (yarn goes
      // through setYarnBall). Re-issuing the same point = parked cursor.
      setTarget: function (x, y, opts) {
        motion.manualWalk = false;
        motion.target = {
          x: finite(x, motion.x), y: finite(y, motion.floorY),
          kind: (opts && opts.kind) || 'point'
        };
        // Only a *moved* target wakes a lying cat; a parked cursor
        // re-issued every frame (global hook) must leave it lying.
        if (state === 'idle-lie' &&
            (motion.lastTx === null || Math.abs(motion.target.x - motion.lastTx) > 6)) {
          setState('idle');
        }
        return motion.target;
      },
      clearTarget: function () { motion.target = null; motion.arrived = false; },
      // Playground/work-area bounds in design units (null = unbounded).
      setBounds: function (minX, maxX) {
        motion.bounds = (Number.isFinite(minX) && Number.isFinite(maxX) && maxX > minX)
          ? { minX: minX, maxX: maxX } : null;
        return motion.bounds;
      },
      get bounds() { return motion.bounds; },
      setChaseEnabled: function (on) {
        motion.chase = Boolean(on);
        if (!motion.chase) motion.arrived = false;
        return motion.chase;
      },
      get chaseEnabled() { return motion.chase; },
      // Manual 跳: pounce toward the target if any, else a facing hop.
      jump: function (dir) {
        if (state === 'sleep-curl') return false;
        var t = effectiveTarget();
        var vx;
        if (dir !== undefined) vx = (dir < 0 ? -1 : 1) * 300;
        else if (t && Math.abs(t.x - motion.x) > 40) {
          var airTime = 2 * motionParams.jumpVel / motionParams.gravity;
          vx = clamp((t.x - motion.x) / airTime, -640, 640);
        } else vx = motion.facing * 260;
        motion.facing = vx < 0 ? -1 : 1;
        return startCrouch(vx, 1);
      },
      roll: function (dir) {
        if (state === 'sleep-curl') return false;
        return startRoll(dir !== undefined ? dir : motion.facing);
      },
      // 拍爪: bats the yarn ball when it is in reach, else a paw tap.
      bat: function () {
        if (batYarn()) return true;
        return api.tap(motion.facing > 0 ? 'right' : 'left');
      },
      setYarnBall: function (ball) {
        yarnBall = ball || null;
        if (yarnBall && state === 'idle-lie' &&
            Math.abs(yarnBall.x - motion.x) > 80) setState('idle');
        return yarnBall;
      },
      clearYarnBall: function () { yarnBall = null; },
      get yarnBall() { return yarnBall; },
      onMotionEvent: function (fn) {
        if (typeof fn === 'function') motionHandlers.push(fn);
        return function () {
          var i = motionHandlers.indexOf(fn);
          if (i >= 0) motionHandlers.splice(i, 1);
        };
      },
      // Posed-cat anchor points (design space, ground-centre origin):
      // headTop/earL/earR/neck/chest/pawL/pawR/tailTip for gaze and
      // future held-item work; facing applied by caller.
      anchors: function () { return api.pose().anchors; },
      update: update,
      pose: pose,
      draw: function (ctx, x, y, scale, opts) {
        var o = opts || {};
        if (o.sticker === undefined) o.sticker = motionParams.sticker;
        if (o.stickerWidth === undefined) o.stickerWidth = motionParams.stickerWidth;
        if (o.stickerColor === undefined) o.stickerColor = motionParams.stickerColor;
        drawCat(ctx, api.pose(), x, y, scale, o);
      },
      // Draw at the motion position with lean/roll/stretch/sticker applied.
      drawMotion: function (ctx, scale, opts) {
        var o = opts || {};
        var m = motion;
        var s = finite(scale, 1);
        // Motion coordinates are design units; drawCat takes canvas px.
        drawCat(ctx, api.pose(), m.x * s, m.y * s, s, {
          sticker: o.sticker !== undefined ? o.sticker : motionParams.sticker,
          stickerWidth: motionParams.stickerWidth,
          stickerColor: motionParams.stickerColor,
          rotation: m.rotation,
          lean: m.lean,
          pivotY: -88,
          bodySquash: m.squash,
          facing: m.facing,
          stretch: m.stretch,
          // stretch axis in facing space (draw flips x after rotating)
          stretchAngle: Math.atan2(m.phase === 'air' ? m.vy : 0, m.vx * m.facing),
          shadowY: m.floorY - m.y,
          shadowScale: clamp(1 - (m.floorY - m.y) / 420, 0.45, 1)
        });
      }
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
        var ph = gaitPhase;                        // gait rate follows speed
        var sw = Math.sin(ph);
        t.bodyY = -Math.abs(Math.cos(ph)) * 3.2;   // bob twice per cycle
        t.bodyRot = sw * 0.045;
        t.squash = Math.cos(ph * 2) * 0.02;
        t.legL = 0.10 + sw * 0.42; t.legR = -0.10 - sw * 0.42;
        t.legLiftL = Math.max(0, Math.sin(ph + 0.6));
        t.legLiftR = Math.max(0, Math.sin(ph + Math.PI + 0.6));
        t.shinL = -t.legLiftL * 0.7; t.shinR = t.legLiftR * 0.7;
        t.armL = -0.30 - sw * 0.38; t.armR = 0.30 + sw * 0.38; // counter-swing
        t.foreL = -0.16 - sw * 0.2; t.foreR = 0.16 + sw * 0.2;
        t.headRot = -sw * 0.05;
        t.headY = Math.abs(Math.cos(ph)) * -1.2;
        t.tailBase = 0.25 + Math.sin(ph - 0.9) * 0.22; // trails the gait
      } else if (s === 'tap-left' || s === 'tap-right') {
        var e = envelope(st / ONE_SHOT[s]);
        var left = s === 'tap-left';
        // Paw lifts up-forward and pats down; body leans into it.
        if (left) { t.armL = -0.30 + e * 1.95; t.foreL = -0.16 + e * 0.75; }
        else { t.armR = 0.30 - e * 1.95; t.foreR = 0.16 - e * 0.75; }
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
        t.armL = -0.30 + me * 1.75; t.foreL = -0.16 + me * 0.7;
        t.armR = 0.30 - me * 1.75; t.foreR = 0.16 - me * 0.7;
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
        t.armL = -0.30 + he * 0.9; t.armR = 0.30 - he * 0.9;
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
        t.armL = -0.30 + oe * (1.3 + flail * 0.45);
        t.armR = 0.30 - oe * (1.3 - flail * 0.45);
        t.headRot = Math.sin(st * 22) * 0.1 * oe;
        t.eyeOpen = 1 - oe * 0.55; t.mouthOpen = oe * 0.7;
        t.browUp = -oe * 0.6; t.tailBase = -oe * 0.8;
      } else if (s === 'idle-play') {
        var pe = envelope(st / ONE_SHOT[s]);
        // Pouncing at the tumbleweed: alternating paw bats + hops.
        var bat = Math.sin(st * Math.PI * 2 * 2.2);
        t.armL = -0.30 + pe * Math.max(0, bat) * 1.7;
        t.armR = 0.30 - pe * Math.max(0, -bat) * 1.7;
        t.bodyY = -pe * Math.abs(Math.sin(st * Math.PI * 2.2)) * 5;
        t.headRot = bat * 0.14 * pe; t.headY = pe * 2;
        t.browUp = pe * 0.7; t.tailBase = pe * 0.55;
      } else if (s === 'idle-lie') {
        // 趴卧: sustained lie-down, half-curl, slow blink territory.
        var le = smoothstep(clamp(st / 0.9, 0, 1));
        t.curl = le * 0.45; t.squash = le * 0.15;
        t.bodyY = le * 5; t.headY = le * 11; t.headX = -le * 5;
        t.headRot = le * 0.34;
        t.armL = -0.30 + le * 1.0; t.armR = 0.30 - le * 0.55;
        t.legL = 0.10 + le * 0.7; t.legR = -0.10 - le * 0.7;
        t.eyeOpen = 1 - le * 0.72; t.earPress = le * 0.3;
        t.tailBase = -le * 1.1;
      } else if (s === 'wake-stretch') {
        var we = envelope(st / ONE_SHOT[s]);
        // Big upward stretch + yawn, front paws reaching.
        t.squash = -we * 0.13; t.bodyY = -we * 4;
        t.armL = -0.30 + we * 2.3; t.armR = 0.30 - we * 2.3;
        t.foreL = -0.16 + we * 0.45; t.foreR = 0.16 - we * 0.45;
        t.headY = -we * 4; t.headRot = -we * 0.12;
        t.mouthOpen = we * 0.9; t.eyeOpen = 1 - we * 0.6;
        t.browUp = we * 0.4; t.tailBase = we * 0.7;
      } else if (s === 'sleep-curl') {
        t.curl = 1;
        t.squash = 0.19;
        t.bodyY = 7;
        t.bodyRot = 0.10;
        t.headRot = 0.46;                          // head rests sideways (R65: softer)
        t.headX = -13; t.headY = 23;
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
      updateMotion(dt); // R65: physics first, pose targets react same frame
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
      // R65: tail streams behind velocity and whips through rolls; the
      // spring chain turns both into follow-through lag for free.
      var tailStream = clamp(-motion.vx * motion.facing * 0.00038, -0.30, 0.30)
        - motion.rollDir * motion.rollBlend * 0.55;
      for (var i = 0; i < 4; i++) {
        var drive = tailRest[i] * (1 - params.curl * 0.55)
          + (i === 0 ? params.tailBase : sway * (i + 1) * 0.5)
          + tailStream * (0.4 + i * 0.28);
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
      // R65 phase pose blends: air = paws reach, legs trail; roll = tuck;
      // crouch = brace low. Blends are smoothed in updateMotion.
      var ab = motion.airBlend, rb = motion.rollBlend;
      if (ab > 0.01) {
        rotations.armL += (0.62 - rotations.armL) * ab;
        rotations.armR += (-0.62 - rotations.armR) * ab;
        rotations.foreL += (0.30 - rotations.foreL) * ab;
        rotations.foreR += (-0.30 - rotations.foreR) * ab;
        rotations.legL += (0.58 - rotations.legL) * ab;
        rotations.legR += (-0.58 - rotations.legR) * ab;
        rotations.shinL += (0.55 - rotations.shinL) * ab;
        rotations.shinR += (-0.55 - rotations.shinR) * ab;
        rotations.head += (-0.10 - rotations.head) * ab * 0.6;
      }
      if (rb > 0.01) {
        rotations.armL += (1.05 - rotations.armL) * rb;
        rotations.armR += (-1.05 - rotations.armR) * rb;
        rotations.legL += (0.95 - rotations.legL) * rb;
        rotations.legR += (-0.95 - rotations.legR) * rb;
        rotations.head += (0.38 - rotations.head) * rb;
      }
      var worldA = evaluateFK(rotations, 0, p.bodyY);
      var headOffA = { x: p.headX + gaze.x * 2.4 * gazeHead, y: p.headY + gaze.y * 1.6 * gazeHead };
      return {
        state: state, time: time,
        rotations: rotations,
        rootY: p.bodyY + breath * (1.1 + p.curl * 1.6),
        squash: p.squash + breath * (0.018 + p.curl * 0.03) + motion.squash,
        motion: motionSnapshot(),
        anchors: {
          headTop: { x: worldA.head.x + headOffA.x, y: worldA.head.y + headOffA.y - 38 },
          earL: { x: worldA.earL.x + headOffA.x, y: worldA.earL.y + headOffA.y - 30 },
          earR: { x: worldA.earR.x + headOffA.x, y: worldA.earR.y + headOffA.y - 30 },
          neck: { x: worldA.torso.x, y: worldA.torso.y - 8 },
          chest: { x: worldA.torso.x, y: worldA.torso.y + 6 },
          pawL: { x: worldA.foreL.x, y: worldA.foreL.y + 14 },
          pawR: { x: worldA.foreR.x, y: worldA.foreR.y + 14 },
          tailTip: { x: worldA.tail4.x + 14, y: worldA.tail4.y - 12 }
        },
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
  // R65 redraw (Lance 2026-12-28: 「既不流线也不好看，疙疙瘩瘩，甚至尾巴
  // 都不全」): one bezier silhouette per big shape (head / pear body / ears),
  // limbs and tail as tapered ribbons along their bone chains (width eases
  // base->tip, round caps, single fur colour + cream tip — no ringed
  // segments, no capsule joints, no cheek-fluff bumps), few large soft
  // stripes instead of stick marks, slim curved bandana instead of the
  // sharp triangle. Skeleton, states and params are untouched.
  // R65 sticker pass: when `pass` is set, the same silhouette shapes are
  // drawn expanded in flat white underneath the real cat — a uniform
  // sticker outline on any wallpaper. Internal detail (face, belly,
  // stripes, badge) is skipped in the pass; big shapes stroke their own
  // path with lineWidth 2*width, ribbons/ellipses grow by width.
  var pass = null; // {width, color} during the sticker silhouette pass
  function col(c) { return pass ? pass.color : c; }
  function ellipse(ctx, x, y, rx, ry, rot, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx + (pass ? pass.width : 0), ry + (pass ? pass.width : 0),
      rot || 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fill current path; in sticker pass also stroke it expanded.
  function fillShape(ctx) {
    ctx.fill();
    if (pass) {
      ctx.strokeStyle = pass.color;
      ctx.lineWidth = pass.width * 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
  // Catmull-Rom through pts -> dense polyline (for ribbons).
  function spline(pts, per) {
    var out = [pts[0]];
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1],
          p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (var j = 1; j <= per; j++) {
        var t = j / per, t2 = t * t, t3 = t2 * t;
        out.push({
          x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
        });
      }
    }
    return out;
  }
  // Tapered ribbon along a bone chain: widths[] at each control point,
  // eased along the spline, emitted as ONE filled polygon (offset points
  // either side of the spine + round end caps) — a single smooth
  // limb/tail with no joints, no lumps and ~10x fewer canvas ops than
  // per-segment stroking (R65 perf pass; sticker layer doubles draws).
  function ribbon(ctx, pts, widths, color, from, to) {
    if (pass && from) return null; // tip/band overlays: silhouette already drawn
    var dense = spline(pts, 4);
    var n = dense.length - 1;
    var i0 = Math.floor((from || 0) * n), i1 = Math.ceil((to === undefined ? 1 : to) * n);
    var grow = pass ? pass.width : 0;
    var left = [], right = [];
    for (var i = i0; i <= i1; i++) {
      var a = dense[Math.max(0, i - 1)], b = dense[Math.min(n, i + 1)];
      var tx = b.x - a.x, ty = b.y - a.y;
      var len = Math.hypot(tx, ty) || 1;
      var t = i / n * (widths.length - 1);
      var k = Math.min(widths.length - 2, Math.floor(t));
      var half = (widths[k] + (widths[k + 1] - widths[k]) * (t - k)) / 2 + grow;
      var nx = -ty / len * half, ny = tx / len * half;
      left.push({ x: dense[i].x + nx, y: dense[i].y + ny });
      right.push({ x: dense[i].x - nx, y: dense[i].y - ny });
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (var j = 1; j < left.length; j++) ctx.lineTo(left[j].x, left[j].y);
    for (var r = right.length - 1; r >= 0; r--) ctx.lineTo(right[r].x, right[r].y);
    ctx.closePath();
    ctx.fill();
    // Round caps (start cap usually buried in the body, tip cap matters).
    var capR = function (idx) {
      var t2 = idx / n * (widths.length - 1);
      var k2 = Math.min(widths.length - 2, Math.floor(t2));
      return (widths[k2] + (widths[k2 + 1] - widths[k2]) * (t2 - k2)) / 2 + grow;
    };
    // ellipse() re-adds the sticker growth, so hand it the un-grown radius.
    ellipse(ctx, dense[i0].x, dense[i0].y, capR(i0) - grow, capR(i0) - grow, 0, color);
    ellipse(ctx, dense[i1].x, dense[i1].y, capR(i1) - grow, capR(i1) - grow, 0, color);
    return dense;
  }
  // End point of a limb segment: pivot of child already gives joint pos;
  // the paw sits one segment further along the child's rotation.
  function segEnd(world, boneId, len, axis) {
    var j = world[boneId];
    // Limb local axis is +y (down at rest); tail axis points up-right.
    var a = j.rot + (axis === undefined ? Math.PI / 2 : axis);
    return { x: j.x + Math.cos(a) * len, y: j.y + Math.sin(a) * len, rot: j.rot };
  }
  // One soft stripe: thick round-cap arc, large and few (no碎纹).
  function stripe(ctx, x1, y1, cx, cy, x2, y2, w) {
    if (pass) return; // internal marking, not silhouette
    ctx.strokeStyle = 'rgba(217,116,38,0.55)';
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();
  }

  // One pass of the cat in design space (origin ground centre, caller has
  // applied translate/rotate/scale/stretch). pass!=null = sticker layer.
  function drawCatPass(ctx, pose) {
    ctx.save();

    var world = evaluateFK(pose.rotations, 0, pose.rootY);
    // Head offset (curl rest / gaze lead) shifts the whole head subtree.
    ['head', 'earL', 'earR', 'eyeL', 'eyeR', 'mouth'].forEach(function (id) {
      world[id].x += pose.headOffset.x;
      world[id].y += pose.headOffset.y;
    });
    var sq = pose.squash;
    var hips = world.hips, torso = world.torso, head = world.head;

    // Tail: complete tapered ribbon (thick base -> round cream tip),
    // spring chain underneath. Behind the body normally; in front once
    // curled so the sleep wrap reads across the belly.
    function drawTail() {
      var tip = segEnd(world, 'tail4', 21, -0.7);
      var pts = [
        { x: hips.x + 12, y: hips.y + 2 }, // root buried in the hip
        world.tail1, world.tail2, world.tail3, world.tail4, tip
      ];
      var widths = [21, 19.5, 17, 14.5, 11.5, 8.5];
      ribbon(ctx, pts, widths, col(PALETTE.fur));
      ribbon(ctx, pts, widths, col(PALETTE.cream), 0.80, 1); // cream tip
      // One soft band near the tip, same ribbon trick, low contrast.
      ribbon(ctx, pts, widths, col('rgba(217,116,38,0.45)'), 0.62, 0.70);
    }
    if (pose.curl < 0.5) drawTail();

    // Hind legs: thigh blob flowing into a wide oval foot (no stick shin).
    ['L', 'R'].forEach(function (side) {
      var leg = world['leg' + side], shin = world['shin' + side];
      var lift = side === 'L' ? pose.legLiftL : pose.legLiftR;
      var foot = segEnd(world, 'shin' + side, 15 - lift * 5);
      ellipse(ctx, leg.x + (side === 'L' ? -4 : 4), leg.y + 6, 15.5, 19,
        leg.rot + (side === 'L' ? 0.25 : -0.25), col(PALETTE.fur));
      ribbon(ctx, [leg, shin, foot], [17, 14, 11], col(PALETTE.fur));
      ellipse(ctx, foot.x + (side === 'L' ? -2.5 : 2.5), foot.y + 1, 11.5, 6.2,
        shin.rot * 0.4, col(PALETTE.cream));
      ctx.strokeStyle = col('rgba(217,116,38,0.35)');
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(foot.x + (side === 'L' ? -2.5 : 2.5), foot.y + 1, 11.5, 6.2,
        shin.rot * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Body: one pear silhouette (narrow shoulders, wide hips) + cream
    // belly + two large soft side stripes per side.
    ctx.save();
    ctx.translate(hips.x, hips.y - 12);
    ctx.rotate(hips.rot);
    ctx.scale(1 + sq, 1 - sq * 0.7);
    ctx.fillStyle = col(PALETTE.fur);
    ctx.beginPath();
    ctx.moveTo(0, -39);
    ctx.bezierCurveTo(21, -39, 33, -28, 37.5, -10);
    ctx.bezierCurveTo(43.5, 9, 38, 30, 21, 38);
    ctx.bezierCurveTo(9, 43, -9, 43, -21, 38);
    ctx.bezierCurveTo(-38, 30, -43.5, 9, -37.5, -10);
    ctx.bezierCurveTo(-33, -28, -21, -39, 0, -39);
    ctx.closePath(); fillShape(ctx);
    if (!pass) ellipse(ctx, 0, 15, 23, 25, 0, PALETTE.cream);
    stripe(ctx, -35, -14, -29, -8, -34, 0, 5.5);
    stripe(ctx, -36, 6, -30, 11, -33, 19, 5.5);
    stripe(ctx, 35, -14, 29, -8, 34, 0, 5.5);
    stripe(ctx, 36, 6, 30, 11, 33, 19, 5.5);
    // Soft chin shadow so the head sits on the body, not in it.
    if (!pass) ellipse(ctx, 0, -35, 22, 6.5, 0, 'rgba(217,116,38,0.18)');
    ctx.restore();

    // Front arms: tapered ribbons shoulder->elbow->paw, cream mittens.
    // In front of the belly so taps read clearly.
    ['L', 'R'].forEach(function (side) {
      var arm = world['arm' + side], fore = world['fore' + side];
      var paw = segEnd(world, 'fore' + side, 16);
      ribbon(ctx, [arm, fore, paw], [17.5, 14.5, 11.5], col(PALETTE.fur));
      ellipse(ctx, paw.x, paw.y, 8.6, 7, fore.rot, col(PALETTE.cream));
      ctx.strokeStyle = col('rgba(217,116,38,0.35)');
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(paw.x, paw.y, 8.6, 7, fore.rot, 0, Math.PI * 2);
      ctx.stroke();
    });

    if (pose.curl >= 0.5) drawTail(); // wrap across the front, over paws

    // Bandana: slim curved collar + small point, tucked under the chin
    // (head drawn after overlaps its top edge). Western-town identity
    // without the old sharp triangle swallowing the chest.
    ctx.save();
    ctx.translate(torso.x, torso.y - 7);
    ctx.rotate(torso.rot + pose.rotations.head * 0.3);
    ctx.fillStyle = col(PALETTE.bandana);
    ctx.beginPath();
    ctx.moveTo(-34, -7);
    ctx.quadraticCurveTo(0, 8, 34, -7);
    ctx.quadraticCurveTo(28, 8, 11, 12);
    ctx.quadraticCurveTo(3, 14, 0, 28);
    ctx.quadraticCurveTo(-3, 14, -11, 12);
    ctx.quadraticCurveTo(-28, 8, -34, -7);
    ctx.closePath(); fillShape(ctx);
    ctx.strokeStyle = col(PALETTE.bandanaDark);
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-32, -6);
    ctx.quadraticCurveTo(0, 8, 32, -6);
    ctx.stroke();
    ctx.restore();

    // Ears: big smooth rounded triangles behind the head silhouette.
    ['earL', 'earR'].forEach(function (id) {
      var e = world[id];
      var dir = id === 'earL' ? -1 : 1;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.rot);
      ctx.fillStyle = col(PALETTE.fur);
      ctx.beginPath();
      ctx.moveTo(dir * -15, 11);
      ctx.bezierCurveTo(dir * -17, -6, dir * -11, -25, dir * 1, -34);
      ctx.bezierCurveTo(dir * 11, -26, dir * 16, -6, dir * 15, 11);
      ctx.quadraticCurveTo(0, 16, dir * -15, 11);
      ctx.closePath(); fillShape(ctx);
      if (!pass) {
      ctx.fillStyle = col(PALETTE.pink);
      ctx.beginPath();
      ctx.moveTo(dir * -8, 6);
      ctx.bezierCurveTo(dir * -9, -5, dir * -5, -17, dir * 1, -22);
      ctx.bezierCurveTo(dir * 7, -16, dir * 9, -4, dir * 8, 6);
      ctx.quadraticCurveTo(0, 9, dir * -8, 6);
      ctx.closePath(); fillShape(ctx);
      }
      ctx.restore();
    });

    // Head: one round-cheek bezier silhouette (no fluff bumps), cream
    // muzzle, three large soft forehead stripes.
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(head.rot);
    ctx.fillStyle = col(PALETTE.fur);
    ctx.beginPath();
    ctx.moveTo(0, -37);
    ctx.bezierCurveTo(26, -37, 41, -27, 43, -9);
    ctx.bezierCurveTo(44.5, 7, 36, 23, 21, 31.5);
    ctx.bezierCurveTo(10, 37.5, -10, 37.5, -21, 31.5);
    ctx.bezierCurveTo(-36, 23, -44.5, 7, -43, -9);
    ctx.bezierCurveTo(-41, -27, -26, -37, 0, -37);
    ctx.closePath(); fillShape(ctx);
    if (!pass) ellipse(ctx, 0, 15, 20.5, 13.5, 0, PALETTE.cream); // muzzle
    stripe(ctx, -13, -33, -12, -28, -10.5, -24, 6);
    stripe(ctx, 0, -35, 0, -30, 0, -25, 6);
    stripe(ctx, 13, -33, 12, -28, 10.5, -24, 6);
    ctx.restore();

    // Face in head space (internal detail, skipped in sticker pass).
    if (!pass) {
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(head.rot);
    var gx = pose.gaze.x * 4.2, gy = pose.gaze.y * 3.0;
    [-14.5, 14.5].forEach(function (ex) {
      var open = clamp(pose.eyeOpen, 0, 1.15);
      if (pose.dizzy > 0.45) {
        // Dizzy spiral eye (shake-hard / wheel overload read).
        ctx.strokeStyle = col(PALETTE.ink);
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (var sa = 0; sa <= Math.PI * 4.2; sa += 0.35) {
          var sr = 0.7 + sa * 1.05;
          var sxp = ex + Math.cos(sa) * sr, syp = -3 + Math.sin(sa) * sr * 0.9;
          if (sa === 0) ctx.moveTo(sxp, syp); else ctx.lineTo(sxp, syp);
        }
        ctx.stroke();
      } else if (open < 0.12) {
        // Closed: happy arc.
        ctx.strokeStyle = col(PALETTE.ink);
        ctx.lineWidth = 3.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, -2, 7, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      } else {
        ellipse(ctx, ex, -3, 7.4, 9 * open, 0, '#ffffff');
        ellipse(ctx, ex + gx, -3 + gy, 5, 7 * open, 0, col(PALETTE.ink));
        ellipse(ctx, ex + gx + 2, -6.5 + gy, 1.9, 1.9, 0, '#ffffff');
      }
      // Brow lifts with curiosity (kept faint so the face stays clean).
      ctx.strokeStyle = col('rgba(217,116,38,0.75)');
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 6, -15.5 - pose.browUp * 3.5);
      ctx.quadraticCurveTo(ex, -18.5 - pose.browUp * 4.5, ex + 6, -15.5 - pose.browUp * 3.5);
      ctx.stroke();
    });
    // Nose + mouth (omega shape, opens for meow).
    ellipse(ctx, 0, 7.5, 4.8, 3.5, 0, col(PALETTE.nose));
    ctx.strokeStyle = col(PALETTE.ink);
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    if (pose.mouthOpen > 0.15) {
      ellipse(ctx, 0, 14.5, 5.5, 3 + pose.mouthOpen * 5, 0, '#8a3b47');
      ellipse(ctx, 0, 17, 3.6, 2.2, 0, col(PALETTE.pink));
    } else {
      ctx.beginPath();
      ctx.arc(-4.4, 11, 4.4, Math.PI * 0.1, Math.PI * 0.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(4.4, 11, 4.4, Math.PI * 0.05, Math.PI * 0.9);
      ctx.stroke();
    }
    // Whiskers: two per side, thin and quiet.
    ctx.strokeStyle = col('rgba(67,48,31,0.4)');
    ctx.lineWidth = 1.6;
    [-1, 1].forEach(function (dir) {
      for (var wi = 0; wi < 2; wi++) {
        ctx.beginPath();
        ctx.moveTo(dir * 17, 9 + wi * 5);
        ctx.quadraticCurveTo(dir * 28, 7 + wi * 6, dir * 39, 6 + wi * 7);
        ctx.stroke();
      }
    });
    // Blush.
    ellipse(ctx, -26, 8, 6.5, 4, 0, col('rgba(246,168,184,0.55)'));
    ellipse(ctx, 26, 8, 6.5, 4, 0, col('rgba(246,168,184,0.55)'));
    ctx.restore();

    // Sheriff star badge pinned on the bandana point.
    ctx.save();
    ctx.translate(torso.x, torso.y + 4);
    ctx.rotate(pose.breath * 0.05);
    ctx.fillStyle = col(PALETTE.badge);
    ctx.beginPath();
    for (var si = 0; si < 10; si++) {
      var r = si % 2 ? 3.2 : 7;
      var a = -Math.PI / 2 + si * Math.PI / 5;
      var px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (si === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    } // end !pass face/badge

    ctx.restore();
  }

  // Public draw: position + optional motion transform + sticker outline.
  // opts: {sticker (default true), stickerWidth, stickerColor, rotation,
  // facing (1|-1), stretch (0..stretchMax), stretchAngle (facing space),
  // shadowY (floor offset when airborne), shadowScale, shadow:false}
  function drawCat(ctx, pose, cx, groundY, scale, opts) {
    var o = opts || {};
    var s = finite(scale, 1);
    var sticker = o.sticker !== undefined ? Boolean(o.sticker)
      : (pose.motion ? pose.motion.sticker : MOTION_DEFAULTS.sticker);
    ctx.save();
    ctx.translate(cx, groundY);
    if (o.shadow !== false) {
      // Ground shadow stays on the floor, unrotated, shrinks with height.
      var shScale = finite(o.shadowScale, 1);
      ctx.save();
      ctx.scale(s, s);
      ellipse(ctx, 0, finite(o.shadowY, 0) + 3,
        (54 + pose.curl * 16) * shScale, 9 * shScale, 0, 'rgba(58,42,28,0.16)');
      ctx.restore();
    }
    ctx.rotate(finite(o.lean, 0)); // bank/skid lean pivots at the feet
    var pivotY = finite(o.pivotY, 0) * s;
    if (o.rotation) {
      ctx.translate(0, pivotY);
      ctx.rotate(finite(o.rotation, 0)); // roll pivots at body centre
      ctx.translate(0, -pivotY);
    }
    ctx.scale((o.facing < 0 ? -1 : 1) * s, s);
    var bs = clamp(finite(o.bodySquash, 0), -0.3, 0.4);
    if (bs) ctx.scale(1 + bs * 0.45, 1 - bs * 0.55); // crouch/land: whole cat
    var stretch = clamp(finite(o.stretch, 0), 0, 0.45);
    if (stretch > 0.002) {
      // Velocity-aligned squash & stretch: elongate along travel,
      // narrow across it (volume-ish), capped by motionParams upstream.
      var a = finite(o.stretchAngle, 0);
      ctx.rotate(a);
      ctx.scale(1 + stretch, 1 - stretch * 0.62);
      ctx.rotate(-a);
    }
    if (sticker) {
      pass = {
        width: clamp(finite(o.stickerWidth, MOTION_DEFAULTS.stickerWidth), 0, 24),
        color: o.stickerColor || MOTION_DEFAULTS.stickerColor
      };
      drawCatPass(ctx, pose);
      pass = null;
    }
    drawCatPass(ctx, pose);
    ctx.restore();
  }

  // ---- Yarn ball (毛线球) --------------------------------------------------
  // Plain object the caller owns/draggs; engine chases + bats it, physics
  // here so demo and desktop share one behaviour. Coordinates design units.
  function createYarnBall(x, y, opts) {
    opts = opts || {};
    return {
      x: finite(x, 0), y: finite(y, 0), vx: 0, vy: 0,
      r: clamp(finite(opts.r, 26), 8, 80),
      angle: 0, held: false,
      color: opts.color || '#e2543e', colorDark: opts.colorDark || '#b93a28',
      bounds: opts.bounds || null // {minX, maxX} optional wall bounce
    };
  }
  function updateYarnBall(ball, dtRaw, floorY, bounds) {
    if (!ball || ball.held) return ball;
    var dt = clamp(finite(dtRaw, 0), 0, 0.1);
    if (dt <= 0) return ball;
    var floor = finite(floorY, ball.y + ball.r);
    ball.vy += MOTION_DEFAULTS.gravity * 0.92 * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.y > floor - ball.r) {
      ball.y = floor - ball.r;
      ball.vy = Math.abs(ball.vy) > 150 ? -ball.vy * 0.48 : 0;
      ball.vx *= Math.exp(-dt / 0.55); // rolling friction
      if (Math.abs(ball.vx) < 4) ball.vx = 0;
    }
    var wall = bounds || ball.bounds;
    if (wall) {
      if (ball.x < wall.minX + ball.r) {
        ball.x = wall.minX + ball.r; ball.vx = Math.abs(ball.vx) * 0.6;
      } else if (ball.x > wall.maxX - ball.r) {
        ball.x = wall.maxX - ball.r; ball.vx = -Math.abs(ball.vx) * 0.6;
      }
    }
    ball.angle += (ball.vx / ball.r) * dt;
    return ball;
  }
  function drawYarnBall(ctx, ball, scale, opts) {
    var o = opts || {};
    var s = finite(scale, 1);
    ctx.save();
    ctx.translate(ball.x * s, ball.y * s);
    ctx.scale(s, s);
    if (o.shadow !== false) {
      ellipse(ctx, 0, ball.r + 2, ball.r * 0.95, 6, 0, 'rgba(58,42,28,0.16)');
    }
    if (o.sticker !== false) { // same sticker language as the cat
      ellipse(ctx, 0, 0, ball.r + 5.5, ball.r + 5.5, 0, '#ffffff');
    }
    ellipse(ctx, 0, 0, ball.r, ball.r, 0, ball.color);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(ball.angle || 0);
    ctx.strokeStyle = ball.colorDark;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    for (var i = -2; i <= 2; i++) { // wound strands
      ctx.beginPath();
      ctx.ellipse(i * 4, 0, ball.r * 0.92, ball.r * (0.34 + Math.abs(i) * 0.16),
        i * 0.55, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(-4, -5, ball.r * 0.8, ball.r * 0.4, 0.7, Math.PI * 1.05, Math.PI * 1.75);
    ctx.stroke();
    ctx.restore();
    // Loose strand trailing on the ground.
    ctx.strokeStyle = ball.colorDark;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ball.r * 0.7, ball.r * 0.72);
    ctx.quadraticCurveTo(ball.r * 1.7, ball.r * 1.05, ball.r * 2.5, ball.r * 0.86);
    ctx.stroke();
    ctx.restore();
  }

  // Character-system def (R65 integration): the bone cat IS 橘子 now,
  // registered by web/characters/orange-cat.js under the legacy id
  // 'pixel-cat' (saves migrate for free; the pixel sheet is deleted).
  // sprite-renderer has a type:'bone' branch and pet-engine drives
  // update/chase/yarn; web/demo-bone-cat.html stays as the playground
  // action wall.
  function characterDef() {
    return {
      id: 'pixel-cat',
      name: '小橘猫 · 橘子',
      shortTitle: '橘子随身工具箱',
      badge: '骨骼',
      type: 'bone',
      frameWidth: 200, frameHeight: 200, baseScale: 0.72, groundOffset: 4,
      // R65: bone cat carries the full 橘子 duty set on its own (states,
      // R59 vocab via react(), posed anchors, motion system) so the
      // integration phase can retire the pixel cat under the same id.
      motion: { chase: true, pounce: true, roll: true, yarnBall: true, sticker: true },
      anchors: ['headTop', 'earL', 'earR', 'neck', 'chest', 'pawL', 'pawR', 'tailTip'],
      animations: {
        idle: { state: 'idle' }, walk: { state: 'walk' },
        petted: { state: 'head-tilt' }, nap: { state: 'sleep-curl' },
        meow: { state: 'idle', meow: true },
        jump: { motion: 'jump' }, roll: { motion: 'roll' }, bat: { motion: 'bat' }
      }
    };
  }

  return {
    BONES: BONES, BONE_BY_ID: BONE_BY_ID, STATES: STATES, ONE_SHOT: ONE_SHOT,
    PARAM_DEFAULTS: PARAM_DEFAULTS, PALETTE: PALETTE,
    MOTION_DEFAULTS: MOTION_DEFAULTS,
    createSpring: createSpring, evaluateFK: evaluateFK,
    createBoneCat: createBoneCat, drawCat: drawCat,
    createYarnBall: createYarnBall, updateYarnBall: updateYarnBall,
    drawYarnBall: drawYarnBall,
    characterDef: characterDef, envelope: envelope
  };
});
