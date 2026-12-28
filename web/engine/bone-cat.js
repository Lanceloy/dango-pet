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
//   6. cat.setCeiling(VISUAL_TOP_UNITS + 8 / drawScale) every frame
//      before update (R76 short-window law, see setCeiling): caps
//      pounce/manual-jump apex so the ears never cross the window
//      top. Null (default) = uncapped, for standalone demos.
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
    { id: 'armL',  parent: 'torso', pivot: [-26, -6] },
    { id: 'foreL', parent: 'armL',  pivot: [0, 30] },
    { id: 'armR',  parent: 'torso', pivot: [26, -6] },
    { id: 'foreR', parent: 'armR',  pivot: [0, 30] },
    { id: 'legL',  parent: 'hips',  pivot: [-16, 10] },
    { id: 'shinL', parent: 'legL',  pivot: [0, 18] },
    { id: 'legR',  parent: 'hips',  pivot: [16, 10] },
    { id: 'shinR', parent: 'legR',  pivot: [0, 18] },
    { id: 'tail1', parent: 'hips',  pivot: [26, 6] },
    { id: 'tail2', parent: 'tail1', pivot: [17, -5] },
    { id: 'tail3', parent: 'tail2', pivot: [15, -8] },
    { id: 'tail4', parent: 'tail3', pivot: [12, -10] }
  ];
  var BONE_BY_ID = {};
  BONES.forEach(function (b) { BONE_BY_ID[b.id] = b; });

  // R71 limb end geometry (design units): segment length past the last
  // joint + foot ellipse. One source for drawCatPass and the pose()
  // ground-contact solver, so what is solved is what is drawn.
  // Front paw centre rests at y=-6 (bottom 0); hind foot bottom ~0.
  // Before R71 the front paws rested on the belly, 32 units above the
  // ground line, and the hind feet penetrated 7 units below it.
  var LIMB = {
    frontSeg: 26, frontLiftShorten: 7, pawRx: 8.8, pawRy: 6.4,
    hindSeg: 11, hindLiftShorten: 5, footRx: 11.5, footRy: 6.0, footDy: 1
  };
  // R71 joint limits (rad): hard clamps in pose() so no state blend,
  // spring overshoot or transition can fold a limb into the sleep
  // tangle Lance reported. Generous enough for every shipped pose.
  var JOINT_LIMITS = {
    hips: [-0.35, 0.35], head: [-0.85, 0.85],
    armL: [-0.65, 2.45], armR: [-2.45, 0.65],
    foreL: [-1.35, 1.35], foreR: [-1.35, 1.35],
    legL: [-0.75, 1.15], legR: [-1.15, 0.75],
    shinL: [-0.85, 1.35], shinR: [-1.35, 0.85],
    tail1: [-3.05, 1.2], tail2: [-1.15, 1.15],
    tail3: [-1.15, 1.15], tail4: [-1.15, 1.15]
  };

  var STATES = ['idle', 'walk', 'tap-left', 'tap-right', 'head-tilt', 'sleep-curl',
    'paw-middle', 'shake-gentle', 'shake-hard', 'typing-stop', 'overload',
    'idle-play', 'idle-lie', 'wake-stretch'];
  // R77 reaction-total parity (VISUAL-SYSTEM §6.2: same-class totals
  // within 20% across characters): tap 0.44 vs panda type-tap 0.52 /
  // paw 0.47; head-tilt 0.85 vs panda wheel 0.74. The tap envelope
  // peak stays early (see targets) — the added time is release.
  // R80: typing tiers get their own totals (TAP_TIERS below); the
  // ONE_SHOT tap entry remains the click/default tap duration.
  var ONE_SHOT = {
    'tap-left': 0.44, 'tap-right': 0.44, 'head-tilt': 0.85,
    'paw-middle': 0.55, 'shake-gentle': 0.95, 'shake-hard': 1.9,
    'typing-stop': 1.4, 'overload': 1.45, 'idle-play': 2.75,
    'wake-stretch': 1.5
    // idle-lie / sleep-curl persist until wake()/react() input
  };
  // R80 typing-tier tap table (duplicated from visual-system
  // RHYTHM.typing.cat; r80 tests lock the two together). Before
  // this, type-fast/frantic collapsed into the 0.44s base tap:
  // totals ran 32%/45% short of the panda tiers (spec <=20%) and
  // the tier read only through continuous compress/ear params.
  // Totals hold a fixed ~0.85x ratio to the panda tiers (Gemini
  // neon-high review R80: +60ms steps would stretch the single
  // release tail 36% on frantic); peak moves earlier per tier;
  // amp is the arm swing (rad) so the tier reads even when
  // continuous params are stale. Click paw / input-tap use
  // TAP_CLICK; pounce-land / yarn-bat / meow keep TAP_DEFAULT
  // (base chase rate, so locomotion callers are not retimed).
  // rate: arm/fore param-chase rate while tapping. A bigger swing
  // at the same chase rate peaks LATER, which inverted the tier
  // peak order (frantic slowest); tiered rate keeps the visible
  // arm peak ordered ~158/150/142ms like the panda 60/60/50.
  var TAP_TIERS = {
    'type-tap':     { dur: 0.44, peak: 0.08,  amp: 1.40, rate: 20 },
    'type-fast':    { dur: 0.49, peak: 0.075, amp: 1.55, rate: 24 },
    'type-frantic': { dur: 0.54, peak: 0.07,  amp: 1.70, rate: 28 }
  };
  var TAP_CLICK = { dur: 0.44, peak: 0.08, amp: 1.55, rate: 24 };
  var TAP_DEFAULT = { dur: 0.44, peak: 0.08, amp: 1.55, rate: 18 };

  // Pose parameters (all numeric, all smoothed). Rotations in radians.
  var PARAM_DEFAULTS = {
    bodyY: 0, bodyRot: 0, squash: 0,        // squash: + wider/shorter
    headRot: 0, headX: 0, headY: 0,
    earL: 0, earR: 0,
    armL: -0.13, armR: 0.13, foreL: 0.10, foreR: -0.10, // R71 rest: front paws planted
    legL: 0.08, legR: -0.08, shinL: 0, shinR: 0,
    legLiftL: 0, legLiftR: 0,               // 0..1 walk lift (shortens leg)
    armLiftL: 0, armLiftR: 0,               // R71 front-paw walk lift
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
    crouchTime: 0.08,         // 预备蹲 coil (R77 §6.2: cat 80ms, was 150)
    crouchSquash: 0.215,      // coil depth -> sy 0.88/sx 1.10 (decoupled
                              // from landSquash so both hit spec)
    landAttackTime: 0.07,     // touchdown -> peak squash (R77, was snap)
    landTime: 0.35,           // visual land envelope: 70ms attack + 280ms
                              // rebound; movement lock ends after attack
    landSquash: 0.22,         // peak land squash (R77 §6.2, was 0.26)
    pounceMin: 58,            // pounce window: target distance at trigger
    pounceMax: 168,
    pounceCooldown: 1.5,
    rollSpeed: 395,           // sustained speed that earns a 翻滚
    rollTime: 0.58,
    rollCooldown: 2.8,
    stretchMax: 0.20,         // air/pounce stretch cap (R77 §6.2)
    stretchRoutineMax: 0.15,  // ground/run stretch cap (routine 0.12-0.15)
    stretchSpeedRef: 640,     // speed at which stretch hits the cap
    skidSpeed: 235,           // reversal above this speed -> 急停滑步
    idleLieAfter: 7,          // target still + arrived this long -> 趴卧
    batCooldown: 0.9,
    batPower: 1               // yarn-ball bat impulse scale
  };

  // R73 reduced-motion factors, derived at use sites — motionParams
  // (user tuning) is never mutated, so toggling the OS preference off
  // restores the exact tuned feel. Ratios follow the house precedent
  // (spatial-play reduced speeds ~0.35-0.45x, panda hop x0.45 height).
  // jumpPower is a velocity multiplier: apex scales with its square,
  // so 0.62 velocity ~= 0.38 height. Brake scales too: full brake at
  // capped speed would dead-stop and whip the secondary bones.
  var REDUCED = {
    speed: 0.32, accel: 0.5, brake: 0.6, lean: 0.4, stretch: 0.4,
    squash: 0.5, jumpPower: 0.62, jumpVx: 0.55,
    batVx: 0.5, batVy: 0.65, bob: 0.3, tailStream: 0.4, earTwitch: 0.4,
    tap: 0.35 // R80: tap amplitude under reduced (was full swing;
    // 0.35 matches the panda reduced squash law, Gemini R80)
  };

  // R76 short-window ceiling law. The panda's jump apex is capped by
  // headroom (ground25.jumpPhysicsAt, R75); the cat had no cap, so a
  // pounce in a short window / at large userScale / near depth put
  // the ears up to ~180px past the window top. VISUAL_TOP_UNITS is
  // the measured peak extent above the feet origin: ear anchor
  // -154..-160 (jump/gaze/roll), plus sticker border (R78 law:
  // <=10.2 design units at the smallest scale, ~5.5 at home) and
  // release stretch, rounded up — NOT the 200-unit box (40 units of empty
  // air would suppress healthy pounces and break visual parity with
  // the panda, whose visible top also stops near the edge).
  // MIN_POUNCE_APEX_UNITS: below ~30% of the full 188-unit apex an
  // auto-pounce reads as a stutter (crouch + land recovery to
  // hop less than a body third) and is slower than running in, so
  // the cat stays on foot; a manual jump still hops, capped.
  var VISUAL_TOP_UNITS = 176;
  var MIN_POUNCE_APEX_UNITS = 56;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function finite(v, fb) { var n = Number(v); return Number.isFinite(n) ? n : fb; }
  // R78 far-detail law (VISUAL-SYSTEM §3.3 + line floor): the sticker
  // border is specified in screen px, sub-linear in totalScale
  // (userScale x depthScale; draw scale s = 0.8 * totalScale), and
  // face lines carry a screen-px floor so they do not dissolve at
  // far depth. Duplicated from visual-system.catBorderPx /
  // lineWidthAt (standalone module); r78 tests lock the two copies
  // numerically together, same pattern as the R77 envelopes.
  var LINE_INK_FLOOR_PX = 1.0;    // closed eye / bandana / yarn
  var LINE_FACE_FLOOR_PX = 0.8;   // mouth / brow / spiral eye
  var LINE_FACE_MAX_BOOST = 1.6;  // keep omega/spiral negative space
  var LINE_QUIET_FLOOR_PX = 0.75; // whiskers / paw outline (alpha<=0.4)
  function catBorderPx(totalScale, wide) {
    var total = Number(totalScale);
    if (!Number.isFinite(total) || total <= 0) total = 1;
    return clamp(4.4 * Math.pow(total, 0.65) * (wide ? 1.15 : 1),
      wide ? 2.3 : 2.0, wide ? 6.5 : 6.0);
  }
  function lineWidthAt(designWidth, drawScale, floorPx, maxBoost) {
    var design = Number(designWidth);
    if (!Number.isFinite(design) || design <= 0) return 0;
    var s = Number(drawScale);
    var floor = Number(floorPx);
    if (!Number.isFinite(s) || s <= 0 ||
        !Number.isFinite(floor) || floor <= 0) return design;
    var boost = Number(maxBoost);
    if (!Number.isFinite(boost) || boost < 1) boost = 2.2;
    return Math.min(design * boost, Math.max(design, floor / s));
  }
  // Sticker width in design units for a draw scale, auto law.
  function borderWidthAt(drawScale, wide) {
    var s = Number(drawScale);
    if (!Number.isFinite(s) || s <= 0) s = 0.8;
    return Math.min(14, catBorderPx(s / 0.8, wide) / s);
  }
  function smoothstep(t) { var x = clamp(t, 0, 1); return x * x * (3 - 2 * x); }
  // One-shot envelope: fast attack, soft release. p in 0..1.
  function envelope(p) {
    if (p <= 0 || p >= 1) return 0;
    return p < 0.35 ? smoothstep(p / 0.35) : 1 - smoothstep((p - 0.35) / 0.65);
  }
  // Envelope with an explicit peak fraction: tap keeps its paw peak
  // at ~120ms while the total stretches to 0.44s for cross-character
  // parity (R77) — lengthening must not slow the strike itself.
  function envelopePeak(p, peakFrac) {
    if (p <= 0 || p >= 1) return 0;
    var f = clamp(finite(peakFrac, 0.35), 0.05, 0.9);
    return p < f ? smoothstep(p / f) : 1 - smoothstep((p - f) / (1 - f));
  }
  // R80 tap envelope in absolute seconds: easeOutQuad attack to
  // peakSec (house attack law — fast contact, zero derivative at
  // the peak), pow-1.5 release to exact rest at durSec. The old
  // smoothstep attack peaked at 119ms and its flat release
  // shoulder let the 18/s param chase push the visible arm peak
  // to ~196ms, 3x later than the panda paw peak (50-60ms) and
  // past the 140ms retrigger lane. Removing the shoulder
  // (Gemini neon-high review R80) lands the arm peak at
  // ~129/121/117ms per tier — inside the lane, tier-ordered —
  // while the chase filter keeps the motion snap-free even
  // though the target slope kinks at the peak.
  function tapEnvelopeAt(t, durSec, peakSec) {
    var tt = Number(t), dur = Number(durSec), peak = Number(peakSec);
    if (!(tt > 0) || !(dur > 0) || tt >= dur) return 0;
    if (!(peak > 0) || peak >= dur) peak = dur * 0.2;
    if (tt < peak) { var q = 1 - tt / peak; return 1 - q * q; }
    return Math.pow(1 - (tt - peak) / (dur - peak), 1.5);
  }
  // R77 landing envelope (VISUAL-SYSTEM §6.2 cat column): easeOutQuad
  // attack reaching peak squash at landAttackTime (70ms), then a
  // zero-derivative damped release (overshoot -28% of peak, second
  // small bounce allowed) windowed to exact rest at +280ms. The cat
  // used to snap to full squash in the touchdown frame. Duplicated
  // from visual-system.landEnvelope (standalone module); r77 tests
  // lock the two formulas numerically together.
  function landEnvelopeAt(t, attackSec) {
    var tt = Number(t);
    if (!(tt > 0)) return 0;
    var a = Number(attackSec) > 0 ? Number(attackSec) : 0.07;
    if (tt < a) { var q = 1 - tt / a; return 1 - q * q; }
    var tau = tt - a, lam = 8.5, om = 21;
    var v = Math.exp(-lam * tau) * (Math.cos(om * tau) + (lam / om) * Math.sin(om * tau));
    if (tau >= 0.28 - 1e-9) return 0;
    if (tau > 0.23) { // last 50ms: raw release still holds ~7%
      var w = Math.max(0, (0.28 - tau) / 0.05);
      v *= w * w * (3 - 2 * w);
    }
    return v;
  }
  // R77 turn compression (both characters 140ms, peak at 45ms):
  // easeInQuad into the flip point, easeOutBack release with ~3%
  // overshoot. Unit peak; caller scales to sx depth. Duplicated
  // from visual-system.turnEnvelope; r77 tests lock them together.
  function turnEnvelopeAt(t) {
    var tt = Number(t);
    if (!(tt > 0) || tt >= 0.14) return 0;
    if (tt < 0.045) { var u = tt / 0.045; return u * u; }
    var p = (tt - 0.045) / 0.095, q = p - 1;
    return 1 - (1 + 2.2 * q * q * q + 1.2 * q * q);
  }
  // R77 gait parity: same screen speed, same step frequency as the
  // panda (gait.js anchors). The cat's own formula ran 6-34% slow,
  // gliding at chase speed. Anchors duplicated (standalone module);
  // r77 tests lock gaitHzAt against gait.js gaitForSpeed.
  var GAIT_ANCHORS = [[0, 0], [35, 1.05], [66, 1.5], [96, 1.85],
    [135, 2.3], [180, 2.75], [230, 3.2], [300, 3.55]];
  function gaitHzAt(speedPx) {
    var sp = clamp(Math.abs(finite(speedPx, 0)), 0, 340);
    var i = 0;
    while (i < GAIT_ANCHORS.length - 2 && sp > GAIT_ANCHORS[i + 1][0]) i++;
    var a = GAIT_ANCHORS[i], b = GAIT_ANCHORS[i + 1];
    var t = smoothstep((sp - a[0]) / Math.max(1, b[0] - a[0]));
    return a[1] + (b[1] - a[1]) * t;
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
    // R80 active tap tier (duration/peak/amplitude), set by tap().
    var tapDur = TAP_DEFAULT.dur, tapPeak = TAP_DEFAULT.peak,
      tapAmp = TAP_DEFAULT.amp, tapRate = TAP_DEFAULT.rate;
    // R80 shared-channel envelope latch: body bob/squash/brow/
    // tail read a max-latched decay of the tap envelope so a
    // 140ms retrigger (envelope reset 0.78 -> 0) does not dip
    // the torso on every keystroke. Alternating channels
    // (arm/head/bodyRot) read the raw envelope.
    var tapSharedE = 0;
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
    // R78: stickerWidth is auto (border law per draw scale) unless
    // the caller explicitly tuned it; the 6.5 default token stays
    // for introspection but no longer pins every scale.
    var stickerWidthCustom = Boolean(opts.motion &&
      opts.motion.stickerWidth !== undefined);
    var motion = {
      x: finite(opts.x, 0), y: finite(opts.y, 0),
      floorY: finite(opts.floorY, finite(opts.y, 0)),
      vx: 0, vy: 0, facing: 1,
      phase: 'ground', phaseT: 0,   // ground|crouch|air|land|roll|skid
      target: null, chase: true, arrived: false,
      lean: 0, rotation: 0, stretch: 0, stretchAngle: 0, squash: 0,
      airBlend: 0, rollBlend: 0, rollDir: 1,
      jumpVx: 0, jumpPower: 1, jumpReqPower: 1, landScale: 1,
      // R77 envelope state: landT counts from touchdown (Infinity =
      // no envelope); the visual rebound outlives the movement lock.
      landT: Infinity, landPeak: 0,
      // Turn compression: turnT from the facing flip, turnFrom is
      // the envelope value at retrigger (continuity on折返), and
      // visualFacing swaps only at the compression peak.
      turnT: Infinity, turnFrom: 0, visualFacing: 1,
      drawScale: 0.8, // engine-fed; gait parity needs screen speed
      stillT: 0, lastTx: null, fastT: 0,
      pounceCd: 0, rollCd: 0, batCd: 0,
      // R76: minimum allowed feet-origin y (design units), or null.
      ceilingY: Number.isFinite(opts.ceilingY) ? opts.ceilingY : null,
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
        turnScaleX: turnScaleX(), turnScaleY: turnScaleY(),
        visualFacing: motion.visualFacing,
        gaitHz: gaitHzAt(Math.abs(motion.vx) * motion.drawScale),
        sticker: Boolean(motionParams.sticker),
        target: t ? { x: t.x, y: t.y, kind: t.kind } : null,
        ceilingY: motion.ceilingY,
        headroom: motion.ceilingY === null ? null
          : motion.floorY - motion.ceilingY,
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
    // R77 turn compression scale: sx dips to 0.80 at 45ms (panda
    // 0.78), sy compensates +0.04 at peak for volume. Reduced
    // motion: no compression, facing swaps instantly.
    function turnScaleX() {
      if (reduced || !(motion.turnT < 0.14)) return 1;
      var e = motion.turnFrom + (1 - motion.turnFrom) * turnEnvelopeAt(motion.turnT);
      return 1 - 0.20 * e;
    }
    function turnScaleY() {
      if (reduced || !(motion.turnT < 0.14)) return 1;
      var e = motion.turnFrom + (1 - motion.turnFrom) * turnEnvelopeAt(motion.turnT);
      return 1 + 0.04 * Math.max(0, e);
    }
    // R79: one turn state machine for chase AND non-chase facing.
    // startTurn retriggers from the current compression (折返
    // continuity for both sx and sy, which derive from the same e);
    // snapTurn is the instant path (reduced / sleep-curl / ballistic
    // air-roll / held-or-airborne pet). Scales derive from turnT on
    // read, so turnT=Infinity is exactly scale 1, never a frozen
    // cached squash. facingSynced: the first external sync is spawn
    // initialisation, not a turn — no spurious envelope on frame 1.
    var facingSynced = false;
    function startTurn() {
      motion.turnFrom = motion.turnT < 0.14
        ? motion.turnFrom + (1 - motion.turnFrom) * turnEnvelopeAt(motion.turnT) : 0;
      motion.turnT = 0;
    }
    function snapTurn() {
      motion.visualFacing = motion.facing;
      motion.turnT = Infinity;
      motion.turnFrom = 0;
    }
    // R76 ceiling math. Capping power (not gravity) keeps the fall
    // weight identical at every headroom and propagates into the
    // crouch re-aim airTime for free; gravity scaling would make
    // low-headroom hops violently heavy as headroom -> 0.
    function headroomUnits() {
      return motion.ceilingY === null ? Infinity
        : motion.floorY - motion.ceilingY;
    }
    function apexUnits(power) {
      var P = motionParams;
      if (!(P.gravity > 0) || !(P.jumpVel > 0)) return 0;
      var vy = P.jumpVel * Math.max(0, finite(power, 1));
      return vy * vy / (2 * P.gravity);
    }
    function effectiveJumpPower(power) {
      var req = Math.max(0, finite(power, 1));
      var head = headroomUnits();
      if (head === Infinity) return req;
      if (!(head > 0)) return 0;
      var P = motionParams;
      if (!(P.gravity > 0) || !(P.jumpVel > 0)) return 0;
      return Math.min(req, Math.sqrt(2 * P.gravity * head) / P.jumpVel);
    }
    // Squash anticipation/landing scale for a capped hop: sqrt of
    // the cap ratio, floored so a zero-headroom manual jump still
    // reads as a small attempt. Uncapped (ratio 1, incl. reduced
    // motion) is exactly the old feel.
    function capSquashScale(effPower, reqPower) {
      var ratio = effPower / Math.max(0.01, finite(reqPower, 1));
      return clamp(Math.sqrt(clamp(ratio, 0, 1)), 0.25, 1);
    }
    // Backstop: resize/depth drift mid-flight can move the ceiling
    // under a committed arc. Clamp to it (never below the floor, so
    // a ceiling under the floor cannot push the cat underground)
    // and kill upward velocity — stretch is smoothed, so the pose
    // settles into descent instead of snapping.
    function clampToCeiling(m) {
      if (m.ceilingY === null) return;
      var ceil = Math.min(m.ceilingY, m.floorY);
      if (m.y < ceil) { m.y = ceil; if (m.vy < 0) m.vy = 0; }
    }
    function startCrouch(jumpVx, power) {
      if (motion.phase !== 'ground' && motion.phase !== 'skid') return false;
      motion.landT = Infinity; // coil owns the squash axis now
      motion.phase = 'crouch'; motion.phaseT = 0;
      motion.jumpVx = jumpVx; motion.jumpPower = power || 1;
      motion.pounceCd = motionParams.pounceCooldown;
      emitMotion('crouch', { x: motion.x });
      return true;
    }
    function startRoll(dir) {
      if (motion.phase !== 'ground' && motion.phase !== 'skid') return false;
      motion.landT = Infinity;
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
      yarnBall.vx = dir * (330 + Math.abs(motion.vx) * 0.45) * motionParams.batPower
        * (reduced ? REDUCED.batVx : 1);
      yarnBall.vy = -560 * motionParams.batPower
        * (reduced ? REDUCED.batVy : 1); // apex ~60 units: a real hop
      motion.batCd = motionParams.batCooldown;
      api.tap(dir > 0 ? 'right' : 'left');
      emitMotion('bat', { x: yarnBall.x, vx: yarnBall.vx });
      return true;
    }
    function updateMotion(dt) {
      var P = motionParams, m = motion;
      var prevFacing = m.facing;
      if (m.landT !== Infinity) m.landT += dt;
      if (m.turnT !== Infinity) m.turnT += dt;
      m.pounceCd = Math.max(0, m.pounceCd - dt);
      m.rollCd = Math.max(0, m.rollCd - dt);
      m.batCd = Math.max(0, m.batCd - dt);
      if (yarnBall && !yarnBall.held) updateYarnBall(yarnBall, dt, m.floorY, m.bounds, { reducedMotion: reduced });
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
        // R76: live-capped power — headroom can shrink during the
        // 80ms coil (depth chase), and the re-aim must use the
        // capped air time or the arc overshoots the target.
        var effPower = effectiveJumpPower(m.jumpPower);
        var capScale = capSquashScale(effPower, m.jumpPower);
        if (target && apexUnits(effPower) >= MIN_POUNCE_APEX_UNITS) {
          // re-aim through the slide so the arc lands on target.
          // Below the pounce apex floor the air time is so short
          // that dx/airT would slam vx into the cap (and dx=0 at
          // zero headroom is NaN): keep the launch vx as chosen.
          var airT = 2 * P.jumpVel * effPower / P.gravity;
          var vxCap = 640 * (reduced ? REDUCED.jumpVx : 1);
          m.jumpVx = clamp((target.x - m.x) / airT, -vxCap, vxCap);
        }
        m.vx = moveToward(m.vx, m.jumpVx * 0.25, P.brake * (reduced ? REDUCED.brake : 1) * dt); // coil, keep a hint of run
        m.x += m.vx * dt;
        // R77: coil depth decoupled from landSquash (both at spec),
        // easeOutQuad attack so the 80ms coil reads at 30fps too.
        var coilP = clamp(m.phaseT / P.crouchTime, 0, 1);
        m.squash = P.crouchSquash * capScale * (reduced ? REDUCED.squash : 1) * (1 - (1 - coilP) * (1 - coilP));
        if (m.phaseT >= P.crouchTime) {
          m.phase = 'air'; m.phaseT = 0;
          m.vx = m.jumpVx;
          m.vy = -P.jumpVel * effPower;
          m.jumpReqPower = m.jumpPower;
          // R77: release stretch ramps over 60ms in the air branch
          // instead of snapping squash +0.215 -> -0.10 in one frame.
          m.releaseFrom = m.squash;
          m.releaseTo = -0.10 * capScale;
          earSpringL.impulse(-2.6 * capScale); earSpringR.impulse(-2.6 * capScale);
          emitMotion('jump', { vx: m.vx, vy: m.vy });
        }
      } else if (m.phase === 'air') {
        m.vy += P.gravity * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        clampToCeiling(m);
        if (m.phaseT < 0.06 && m.releaseFrom !== undefined) {
          var relP = clamp(m.phaseT / 0.06, 0, 1);
          m.squash = m.releaseFrom + (m.releaseTo - m.releaseFrom) * relP * relP;
        } else {
          m.squash += (0 - m.squash) * (1 - Math.exp(-10 * dt));
        }
        if (m.y >= m.floorY && m.vy > 0) {
          // Land squash follows the actual impact vs the requested
          // power: a ceiling-capped hop lands soft, a full pounce
          // (and reduced-motion hop) keeps the old squash exactly.
          m.landScale = capSquashScale(
            P.jumpVel > 0 ? m.vy / P.jumpVel : 0, m.jumpReqPower);
          m.y = m.floorY; m.vy = 0;
          m.phase = 'land'; m.phaseT = 0;
          // R77: visual envelope starts at touchdown; peak squash
          // arrives at landAttackTime, rebound plays to landTime.
          m.landT = 0;
          m.landPeak = P.landSquash * m.landScale * (reduced ? REDUCED.squash : 1);
          // R71: touchdown kills the gait lift — four feet arrive.
          params.legLiftL *= 0.2; params.legLiftR *= 0.2;
          params.armLiftL *= 0.2; params.armLiftR *= 0.2;
          m.vx *= 0.35; // landing kills most run speed, slide the rest
          tailSprings.forEach(function (sp, i) { sp.impulse(1.8 + i * 0.6); });
          emitMotion('land', { x: m.x });
          if (!batYarn() && target && target.kind === 'cursor' && dist < 70) {
            api.tap(m.facing > 0 ? 'right' : 'left'); // pounce lands on cursor: paw it
          }
        }
      } else if (m.phase === 'land') {
        // R77: movement lock covers only the attack (touchdown ->
        // peak + 20ms); the rebound is a visual overlay (below) so
        // chasing/walking resumes while the squash settles. Locking
        // the full 350ms envelope read as +25%僵直 (review R77).
        m.squash = m.landPeak * landEnvelopeAt(m.landT, P.landAttackTime);
        m.vx = moveToward(m.vx, 0, P.brake * (reduced ? REDUCED.brake : 1) * dt);
        m.x += m.vx * dt;
        if (m.phaseT >= P.landAttackTime + 0.02) { m.phase = 'ground'; m.phaseT = 0; }
      } else if (m.phase === 'roll') {
        var rp = clamp(m.phaseT / P.rollTime, 0, 1);
        m.rotation = m.rollDir * Math.PI * 2 * (rp * rp * (3 - 2 * rp));
        m.vx = moveToward(m.vx, m.rollDir * 300, 500 * dt);
        m.x += m.vx * dt;
        // R76: hop arc capped live by headroom (resize mid-roll
        // shrinks it instead of clipping); max(0,...) so a ceiling
        // below the floor never inverts the arc into the ground.
        var rollArc = Math.min(30, Math.max(0, headroomUnits()));
        m.y = m.floorY - Math.sin(rp * Math.PI) * rollArc; // somersault hop arc
        clampToCeiling(m);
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
          var desiredSpeed = P.maxSpeed * (reduced ? REDUCED.speed : 1) * clamp(dist / P.arriveRadius, 0.16, 1);
          desiredVx = dir * desiredSpeed;
          // 到达扑跳: inside the pounce window at run speed, coil and leap
          // so the arc lands on the target (air time from jump physics).
          // R76: only when the ceiling-capped arc is still a real
          // pounce (>= MIN_POUNCE_APEX_UNITS) and can actually reach
          // the target inside the vx cap — otherwise run in on foot
          // and pounce later (or arrive) instead of micro-hopping
          // short. With default tuning the apex floor binds first
          // (reach at 56u apex is 266u > pounceMax 168u); the reach
          // check keeps tuned params honest.
          var pouncePower = effectiveJumpPower(1);
          var pounceAirT = P.gravity > 0
            ? 2 * P.jumpVel * pouncePower / P.gravity : 0;
          if (!reduced && m.phase === 'ground' && m.pounceCd <= 0 &&
              dist >= P.pounceMin && dist <= P.pounceMax &&
              apexUnits(pouncePower) >= MIN_POUNCE_APEX_UNITS &&
              dist <= 640 * pounceAirT &&
              Math.abs(m.vx) > 170 && Math.sign(m.vx) === dir) {
            startCrouch(clamp(dx / pounceAirT, -640, 640), 1);
          }
          // 快速移动翻滚: sustained top speed with road ahead -> one roll.
          if (!reduced && m.phase === 'ground' && Math.abs(m.vx) > P.rollSpeed && dist > 300) {
            m.fastT += dt;
            if (m.fastT > 0.22 && m.rollCd <= 0) startRoll(dir);
          } else m.fastT = 0;
          // 急停滑步: target reversed under a fast cat -> skid, lean back.
          if (!reduced && m.phase === 'ground' && Math.abs(m.vx) > P.skidSpeed &&
              Math.sign(desiredVx) !== Math.sign(m.vx)) {
            m.phase = 'skid'; m.phaseT = 0; m.landT = Infinity;
            emitMotion('skid', { vx: m.vx });
          }
        } else if (target && dist <= P.stopRadius) {
          if (Math.abs(m.vx) < 60 && dist > 8) m.facing = dx > 0 ? 1 : -1;
          if (!m.arrived && Math.abs(m.vx) < 60) {
            m.arrived = true;
            emitMotion('arrive', { x: m.x, kind: target.kind });
          }
          if (m.stillT > (m.idleLieAfter === undefined ? P.idleLieAfter : m.idleLieAfter) &&
              state === 'idle' && Math.abs(m.vx) < 20) {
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
          if (m.landT < P.landTime) {
            m.squash = m.landPeak * landEnvelopeAt(m.landT, P.landAttackTime);
          } else {
            m.landT = Infinity;
            m.squash += (0 - m.squash) * (1 - Math.exp(-12 * dt));
          }
          var rate = (Math.abs(desiredVx) < Math.abs(m.vx) ? P.brake * (reduced ? REDUCED.brake : 1) : P.accel * (reduced ? REDUCED.accel : 1));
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
      var leanCap = reduced ? REDUCED.lean : 1;
      var leanGoal = clamp(m.vx * P.turnLean, -P.leanMax * leanCap, P.leanMax * leanCap);
      if (m.phase === 'skid') leanGoal = clamp(-m.vx * 0.00055, -0.34 * leanCap, 0.34 * leanCap);
      if (m.phase === 'air') leanGoal = clamp(m.vx * 0.00030, -0.22 * leanCap, 0.22 * leanCap);
      if (m.phase === 'roll' || m.phase === 'crouch' || m.phase === 'land') leanGoal = 0;
      m.lean += (leanGoal - m.lean) * (1 - Math.exp(-(m.phase === 'skid' ? 15 : 9) * dt));
      // Velocity-aligned stretch, capped; crouch/land squash owns the
      // axis. R77 §6.2: routine ground stretch caps at 0.15, the full
      // 0.20 is reserved for the air/pounce.
      var speed = Math.hypot(m.vx, m.phase === 'air' ? m.vy : 0);
      var stretchCap = m.phase === 'air' ? P.stretchMax : P.stretchRoutineMax;
      var stretchGoal = (m.phase === 'crouch' || m.phase === 'land' || m.phase === 'roll')
        ? 0 : clamp(speed / P.stretchSpeedRef, 0, 1) * stretchCap
          * (reduced ? REDUCED.stretch : 1);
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
      // R77 turn compression: a ground facing flip starts the 140ms
      // envelope; the visual facing swaps at the 45ms peak. Retrigger
      // continues from the current compression (no snap on折返).
      // Air/roll flips are ballistic, not turns — no compression.
      if (m.facing !== prevFacing && m.phase !== 'air' && m.phase !== 'roll') {
        if (reduced || state === 'sleep-curl') snapTurn();
        else startTurn();
      }
      if (m.turnT >= 0.045) m.visualFacing = m.facing;
      if (m.phase === 'air' || m.phase === 'roll') m.visualFacing = m.facing;
      // R77: tap release yields to locomotion — past the strike, a
      // fast-moving cat resumes the walk cycle instead of gliding
      // through the parity-lengthened release.
      if ((state === 'tap-left' || state === 'tap-right') && stateT > 0.22 &&
          Math.abs(m.vx) > 120 && m.phase === 'ground') {
        setState('walk');
      }
      if (state === 'walk') {
        // R77 gait parity: Hz from the shared anchor table at screen
        // speed (design vx * drawScale), phase integrated (never
        // t*freq, which jumps legs on speed change). Manual walk
        // (no locomotion velocity) steps at the panda stroll rate.
        var speedPx = Math.abs(m.vx) * m.drawScale;
        if (m.manualWalk && speedPx < 66) speedPx = 66;
        gaitPhase += dt * Math.PI * 2 * gaitHzAt(speedPx) * (reduced ? 0.7 : 1);
      }
    }

    function setState(next) {
      if (STATES.indexOf(next) === -1) return false;
      // R79: a curled sleeper must not keep squishing from a
      // pre-sleep turn envelope.
      if (next === 'sleep-curl' && state !== 'sleep-curl') snapTurn();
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
      get reducedMotion() { return reduced; },
      // R79: engine holds full frame rate while a turn envelope is
      // playing (the 33ms slow tier would skip the 45ms peak).
      get turning() { return !reduced && motion.turnT < 0.14; },
      // R84: idle micro-motion bursts that alias at the 66ms calm
      // tier — blink cycle (0.26s = 4 calm samples, closed apex can
      // fall between frames), ear-twitch springs (~3.8Hz vs 7.5Hz
      // calm Nyquist), gaze settle (rate 10/s). The engine promotes
      // these to the 33ms slow tier until settled; breathing
      // (0.42Hz) and tail sway (0.21Hz) stay calm. O(1), no alloc.
      get microMotionActive() {
        return blink.phase >= 0 ||
          Math.abs(earSpringL.x) + Math.abs(earSpringR.x) > 0.02 ||
          Math.abs(earSpringL.v) + Math.abs(earSpringR.v) > 0.1 ||
          Math.abs(gaze.tx - gaze.x) + Math.abs(gaze.ty - gaze.y) > 0.03;
      },
      // R79 non-chase facing feed: the engine owns pet.dir outside
      // chase/yarn and pushes it here every frame; the renderer then
      // draws visualFacing + turn scales, so idle/walk/partner-
      // suppressed turns compress exactly like chase turns instead
      // of mirror-snapping. opts.instant = held/airborne pet
      // (drag/lift/wall-bounce: orientation is hand/ballistics
      // owned, mirroring the air/roll rule). Invalid dir is ignored,
      // never normalised into a flip. O(1), no allocation.
      setFacing: function (dir, opts) {
        if (!Number.isFinite(dir) || dir === 0) return motion.facing;
        var d = dir < 0 ? -1 : 1;
        var instant = Boolean(opts && opts.instant) || reduced ||
          state === 'sleep-curl' || motion.phase === 'air' ||
          motion.phase === 'roll' || !facingSynced;
        facingSynced = true;
        if (d === motion.facing) {
          if (instant) snapTurn();
          return motion.facing;
        }
        motion.facing = d;
        if (instant) snapTurn(); else startTurn();
        return motion.facing;
      },
      // R73: OS preference can toggle mid-session; the engine forwards
      // the media-query change here. Turning it ON mid-air/mid-roll
      // lets the current phase finish (<=0.58s; snapping rotation or
      // cancelling gravity is more jarring than completing), but no
      // new pounce/roll/skid starts and speed caps apply at once via
      // the normal brake. A skid in progress just becomes braking.
      setReducedMotion: function (on) {
        reduced = Boolean(on);
        // R79: toggling reduced on mid-turn flips instantly instead
        // of hiding the compression while the visual facing lags.
        if (reduced) snapTurn();
        if (reduced && motion.phase === 'skid') {
          motion.phase = 'ground'; motion.phaseT = 0; motion.squash = 0;
        }
        return reduced;
      },
      params: params,

      idle: function () { motion.manualWalk = false; return setState('idle'); },
      walk: function () { if (state !== 'sleep-curl') { motion.manualWalk = true; setState('walk'); } },
      sleep: function () { motion.manualWalk = false; setState('sleep-curl'); },
      wake: function () { if (state === 'sleep-curl' || state === 'idle-lie') setState('idle'); },
      // tier: optional typing-tier id (TAP_TIERS); anything else
      // (click paw, pounce land, yarn bat, meow) is TAP_DEFAULT.
      tap: function (side, tier) {
        if (state === 'sleep-curl') return false;
        var s = side === 'left' || side === 'right' ? side
          : (lastTapSide === 'left' ? 'right' : 'left'); // alternate
        var spec = TAP_TIERS[tier] || (tier === 'click' ? TAP_CLICK : TAP_DEFAULT);
        tapDur = spec.dur; tapPeak = spec.peak; tapAmp = spec.amp;
        tapRate = spec.rate;
        lastTapSide = s;
        tapCount++;
        setState(s === 'left' ? 'tap-left' : 'tap-right');
        (s === 'left' ? earSpringL : earSpringR)
          .impulse(2.2 * (reduced ? REDUCED.earTwitch : 1));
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
      setExpression: function (vec) {
        exprVec = (vec && typeof vec === 'object') ? vec : null;
        return exprVec;
      },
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
            return api.tap(null, reactionId); // tiered total/peak/amp
          case 'input-tap':
            return api.tap(null, 'click');  // alternating paws, rhythm = rate
          case 'paw-left': return api.tap('left', 'click');
          case 'paw-right': return api.tap('right', 'click');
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
        if (patch.stickerWidth !== undefined) stickerWidthCustom = true;
        Object.keys(patch).forEach(function (k) {
          if (!(k in motionParams)) return;
          if (k === 'sticker') motionParams.sticker = Boolean(patch[k]);
          else if (k === 'stickerColor') motionParams.stickerColor = String(patch[k]);
          else motionParams[k] = clamp(finite(patch[k], motionParams[k]), 0, 100000);
        });
        motionParams.stretchMax = clamp(motionParams.stretchMax, 0, 0.45);
        motionParams.stretchRoutineMax = clamp(motionParams.stretchRoutineMax, 0, motionParams.stretchMax);
        motionParams.landSquash = clamp(motionParams.landSquash, 0, 0.45);
        motionParams.crouchSquash = clamp(motionParams.crouchSquash, 0, 0.45);
        motionParams.crouchTime = clamp(motionParams.crouchTime, 0.01, 1);
        motionParams.landAttackTime = clamp(motionParams.landAttackTime, 0, 0.5);
        motionParams.landTime = clamp(motionParams.landTime, motionParams.landAttackTime, 2);
        motionParams.stickerWidth = clamp(motionParams.stickerWidth, 0, 24);
        return motionParams;
      },
      setSticker: function (on, width) {
        motionParams.sticker = Boolean(on);
        if (width !== undefined) {
          stickerWidthCustom = true;
          motionParams.stickerWidth = clamp(finite(width, motionParams.stickerWidth), 0, 24);
        }
        return motionParams.sticker;
      },
      get sticker() { return Boolean(motionParams.sticker); },
      // opts.preserveTurn: same-position chase entry keeps an
      // in-flight turn envelope (cancelling it would pop scale and
      // facing, the exact handoff snap R79 removes); the default
      // stays a full reset for teleports/tests.
      setPosition: function (x, y, opts) {
        motion.x = finite(x, motion.x);
        motion.y = finite(y, motion.y);
        motion.floorY = motion.y;
        motion.vx = 0; motion.vy = 0;
        motion.phase = 'ground'; motion.phaseT = 0; motion.rotation = 0;
        motion.landT = Infinity;
        if (!(opts && opts.preserveTurn)) snapTurn();
        motion.squash = 0;
        return motionSnapshot();
      },
      // R68: draw scale changed mid-motion (depth chase): scale the
      // internal design-unit state instead of setPosition, which
      // zeroed velocity and forced the ground phase every frame.
      // ceilingY is not scaled (R76, see setCeiling): the caller
      // re-sets it from the new draw scale before the next update.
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
      // R76 short-window ceiling: minimum allowed feet-origin y in
      // design units, or null for uncapped. The engine recomputes
      // it every frame as VISUAL_TOP_UNITS + 8/drawScale (visible
      // top stops 8px below the window edge, same margin as the
      // panda's headroom law) and calls this after any rescale/
      // remap, before update. It is deliberately NOT transformed
      // by rescale()/remap(): the visual-top term is constant in
      // design units and only the 8px margin term depends on
      // scale, so scaling the combined value would corrupt it
      // (Gemini neon-high review). Non-finite input = uncapped.
      setCeiling: function (y) {
        motion.ceilingY = Number.isFinite(y) ? y : null;
        return motion.ceilingY;
      },
      get ceiling() { return motion.ceilingY; },
      // R77: engine feeds the draw scale every frame (like the
      // ceiling) so gait frequency can read screen speed for
      // cross-character parity. Not transformed by rescale/remap:
      // the caller recomputes it from depth/userScale each frame.
      setDrawScale: function (s) {
        if (Number.isFinite(s) && s > 0) motion.drawScale = s;
        return motion.drawScale;
      },
      // R82: parked-target auto-lie timer. Companion follow keeps
      // the tuned 7s; pointer-partner mode disables it (Infinity)
      // so the unified 45/150/300s idle timeline is the only clock
      // for both characters — a second 150s timer would desync on
      // every station shift. null/undefined restores the tuned
      // value; user-tuned motionParams are never mutated.
      setIdleLieAfter: function (sec) {
        motion.idleLieAfter = sec === null || sec === undefined
          ? motionParams.idleLieAfter
          : (Number.isFinite(sec) && sec > 0 ? sec : Infinity);
        return motion.idleLieAfter;
      },
      get idleLieAfter() {
        return motion.idleLieAfter === undefined
          ? motionParams.idleLieAfter : motion.idleLieAfter;
      },
      // R72: viewport resize / display switch. The engine owns the
      // remap policy (edge-anchored X, ground-relative Y, shared with
      // pet/food/yarn) and passes it as design-unit mappers; the cat
      // applies it to every world-space coordinate it owns. Velocity
      // stays absolute: draw scale did not change, so physics
      // (gravity, max speed) must not either — scaling vx by the
      // width ratio would launch the cat on window maximise. Phase,
      // timers, springs and gaze are local/dimensionless and survive
      // untouched (unlike setPosition, which zeroes the motion).
      // Floor/bounds are recomputed from the new viewport, never run
      // through the mapper (edge anchoring would drift/invert them);
      // bounds only refresh if the cat already had them, so engine
      // behaviour (unbounded, pet-level clamp) is unchanged. The
      // yarn ball is engine-owned and remapped there, exactly once.
      remap: function (mapX, mapY, opts) {
        if (typeof mapX !== 'function' || typeof mapY !== 'function') {
          return motionSnapshot();
        }
        var o = opts || {};
        motion.x = finite(mapX(motion.x), motion.x);
        motion.y = finite(mapY(motion.y), motion.y);
        if (motion.target) {
          motion.target.x = finite(mapX(motion.target.x), motion.target.x);
          motion.target.y = finite(mapY(motion.target.y), motion.target.y);
        }
        if (motion.lastTx !== null && motion.lastTx !== undefined) {
          motion.lastTx = finite(mapX(motion.lastTx), motion.lastTx);
        }
        motion.floorY = Number.isFinite(o.newFloorY)
          ? o.newFloorY : finite(mapY(motion.floorY), motion.floorY);
        if (motion.bounds) {
          var nb = o.newBounds;
          if (nb && Number.isFinite(nb.minX) && Number.isFinite(nb.maxX) &&
              nb.maxX > nb.minX) {
            motion.bounds = { minX: nb.minX, maxX: nb.maxX };
          } else {
            var lo = finite(mapX(motion.bounds.minX), motion.bounds.minX);
            var hi = finite(mapX(motion.bounds.maxX), motion.bounds.maxX);
            motion.bounds = hi > lo ? { minX: lo, maxX: hi } : null;
          }
        }
        if (motion.bounds) {
          if (motion.x < motion.bounds.minX) {
            motion.x = motion.bounds.minX;
            if (motion.vx < 0) motion.vx = 0;
          } else if (motion.x > motion.bounds.maxX) {
            motion.x = motion.bounds.maxX;
            if (motion.vx > 0) motion.vx = 0;
          }
        }
        if (motion.y > motion.floorY) motion.y = motion.floorY;
        return motionSnapshot();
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
        if (dir !== undefined) vx = (dir < 0 ? -1 : 1) * 300 * (reduced ? REDUCED.jumpVx : 1);
        else if (t && Math.abs(t.x - motion.x) > 40) {
          var airTime = 2 * motionParams.jumpVel / motionParams.gravity;
          var cap = 640 * (reduced ? REDUCED.jumpVx : 1);
          vx = clamp((t.x - motion.x) / airTime, -cap, cap);
        } else vx = motion.facing * 260 * (reduced ? REDUCED.jumpVx : 1);
        motion.facing = vx < 0 ? -1 : 1;
        return startCrouch(vx, reduced ? REDUCED.jumpPower : 1);
      },
      roll: function (dir) {
        if (state === 'sleep-curl') return false;
        // R73: a 360 rotation is the vestibular trigger itself, and a
        // silent no-op reads as a broken menu item. Convert to the
        // grounded paw-play one-shot (distinct from Jump, damped in
        // targets() under reduced) so the click still answers.
        if (reduced) return setState('idle-play');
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
        if (o.stickerWidth === undefined && stickerWidthCustom) {
          o.stickerWidth = motionParams.stickerWidth;
        }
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
          stickerWidth: o.stickerWidth !== undefined ? o.stickerWidth
            : (stickerWidthCustom ? motionParams.stickerWidth : undefined),
          stickerColor: o.stickerColor !== undefined ? o.stickerColor : motionParams.stickerColor,
          rotation: m.rotation,
          lean: m.lean,
          pivotY: -88,
          bodySquash: m.squash,
          facing: m.visualFacing,
          turnScaleX: turnScaleX(), turnScaleY: turnScaleY(),
          stretch: m.stretch,
          // stretch axis in facing space (draw flips x after rotating)
          stretchAngle: Math.atan2(m.phase === 'air' ? m.vy : 0, m.vx * m.facing),
          shadow: o.shadow,
          shadowY: m.floorY - m.y,
          shadowScale: clamp(1 - (m.floorY - m.y) / 420, 0.45, 1)
        });
      }
    };
    var meowT = 0;
    // R70: shared expression vector (expression.js anchors) — the cat
    // consumes eyeArc/cheek/browAngle/mouthCurve so shy/surprised/
    // sleepy read the same as on the panda. Null = state-driven face.
    var exprVec = null;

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
        // R71 diagonal gait: left-front moves with right-hind and
        // right-front with left-hind (cat walk), lift peaking mid-swing.
        // The ground-contact solver in pose() plants the stance pair;
        // bob is small because the solver, not the bob, owns contact.
        var bobF = reduced ? REDUCED.bob : 1;
        t.bodyY = -Math.abs(Math.cos(ph)) * 1.7 * bobF;
        t.bodyRot = sw * 0.055 * (reduced ? 0.5 : 1); // weight-shift roll (Gemini review R71)
        t.squash = Math.cos(ph * 2) * 0.018;
        t.legL = 0.08 + sw * 0.34; t.legR = -0.08 - sw * 0.34;
        t.legLiftL = Math.max(0, Math.sin(ph + 0.6));
        t.legLiftR = Math.max(0, Math.sin(ph + Math.PI + 0.6));
        t.shinL = -t.legLiftL * 0.65; t.shinR = t.legLiftR * 0.65;
        t.armL = -0.10 - sw * 0.26; t.armR = 0.10 + sw * 0.26;
        t.armLiftL = t.legLiftR; t.armLiftR = t.legLiftL; // diagonal pairs
        t.foreL = 0.06 - sw * 0.14 + t.armLiftL * 0.55;  // swing paw tucks
        t.foreR = -0.06 + sw * 0.14 - t.armLiftR * 0.55;
        t.headRot = -sw * 0.05;
        t.headY = Math.abs(Math.cos(ph)) * -1.2 * bobF;
        t.tailBase = 0.25 + Math.sin(ph - 0.9) * 0.22; // trails the gait
      } else if (s === 'tap-left' || s === 'tap-right') {
        var e = tapEnvelopeAt(st, tapDur, tapPeak); // R80 tiered envelope
        var left = s === 'tap-left';
        // R80: tier amplitude + reduced damping (live read, so an
        // OS toggle mid-tap eases down through the param chase
        // instead of snapping). Duration/peak never change under
        // reduced — same law as the panda (total unchanged).
        var ampF = (tapAmp / TAP_DEFAULT.amp) * (reduced ? REDUCED.tap : 1);
        var bodyF = reduced ? REDUCED.tap : 1;
        // Paw lifts up-forward and pats down; body leans into it.
        if (left) { t.armL = -0.10 + e * tapAmp * bodyF; t.foreL = 0.06 + e * 0.85 * ampF; }
        else { t.armR = 0.10 - e * tapAmp * bodyF; t.foreR = -0.06 - e * 0.85 * ampF; }
        t.bodyRot = (left ? -1 : 1) * e * 0.06 * ampF;
        // Shared channels read the latched envelope (no 140ms dip).
        t.bodyY = tapSharedE * (2.0 + inputParams.compress * 2.4) * bodyF;
        t.squash = tapSharedE * inputParams.compress * 0.11 * bodyF;
        t.earPress = tapSharedE * inputParams.earPress * bodyF;
        t.headRot = (left ? 1 : -1) * e * 0.10 * ampF;
        t.browUp = tapSharedE * 0.6 * ampF;
        t.tailBase = tapSharedE * 0.3 * ampF;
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
        t.armL = -0.10 + me * 1.35; t.foreL = 0.06 + me * 0.5;
        t.armR = 0.10 - me * 1.35; t.foreR = -0.06 - me * 0.5;
        t.bodyY = me * 3.2; t.squash = me * 0.09;
        t.headY = -me * 3; t.browUp = me; t.eyeOpen = 1 + me * 0.18;
        t.mouthOpen = me * 0.5; t.tailBase = me * 0.4;
      } else if (s === 'shake-gentle') {
        var ge = envelope(st / ONE_SHOT[s]);
        // Eyes closed, whole-body tremble.
        t.eyeOpen = 1 - ge;
        // R73: never frequency-scale a tremble — dropping 42Hz lands
        // in the 3-50Hz photosensitive band. Reduced = held pose.
        t.bodyRot = reduced ? 0.02 * ge : Math.sin(st * 42) * 0.035 * ge;
        t.headRot = reduced ? 0.05 * ge : Math.sin(st * 42 + 0.7) * 0.06 * ge;
        t.squash = ge * 0.05; t.bodyY = ge * 2;
        t.earPress = ge * 0.5; t.tailBase = -ge * 0.3;
      } else if (s === 'shake-hard') {
        var he = envelope(st / ONE_SHOT[s]);
        // Dizzy: slow head roll, spiral eyes (dizzy channel), sway.
        var dizzyF = reduced ? 0.45 : 1; // already <1Hz; cut amplitude only
        t.headRot = Math.sin(st * 5.2) * 0.55 * he * dizzyF;
        t.headX = Math.sin(st * 3.1) * 5 * he * dizzyF;
        t.bodyRot = Math.sin(st * 2.6) * 0.14 * he * dizzyF;
        t.squash = he * 0.1; t.bodyY = he * 4;
        t.dizzy = he; t.earPress = he * 0.8;
        t.eyeOpen = 1 - he * 0.35; t.mouthOpen = he * 0.35;
        t.armL = -0.10 + he * 0.85; t.armR = 0.10 - he * 0.85;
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
        // R73: flail is 3-10Hz oscillation; reduced holds paws up static.
        var flail = reduced ? 0
          : Math.sin(st * Math.PI * 2 * Math.max(3, inputParams.pawSpeedHz));
        t.earPress = oe; t.squash = oe * (0.1 + 0.12 * inputParams.compress);
        t.bodyY = oe * 4.5;
        t.armL = -0.10 + oe * (1.15 + flail * 0.4);
        t.armR = 0.10 - oe * (1.15 - flail * 0.4);
        t.headRot = reduced ? 0.06 * oe : Math.sin(st * 22) * 0.1 * oe;
        t.eyeOpen = 1 - oe * 0.55; t.mouthOpen = oe * 0.7;
        t.browUp = -oe * 0.6; t.tailBase = -oe * 0.8;
      } else if (s === 'idle-play') {
        var pe = envelope(st / ONE_SHOT[s]);
        // Pouncing at the tumbleweed: alternating paw bats + hops.
        var bat = Math.sin(st * Math.PI * 2 * 2.2);
        var playF = reduced ? 0.45 : 1;
        t.armL = -0.10 + pe * Math.max(0, bat) * 1.35 * playF;
        t.armR = 0.10 - pe * Math.max(0, -bat) * 1.35 * playF;
        t.bodyY = -pe * Math.abs(Math.sin(st * Math.PI * 2.2)) * 5 * (reduced ? 0.35 : 1);
        t.headRot = bat * 0.14 * pe; t.headY = pe * 2;
        t.browUp = pe * 0.7; t.tailBase = pe * 0.55;
      } else if (s === 'idle-lie') {
        // 趴卧: sustained lie-down, half-curl, slow blink territory.
        var le = smoothstep(clamp(st / 0.9, 0, 1));
        t.curl = le * 0.45; t.squash = le * 0.15;
        t.bodyY = le * 5; t.headY = le * 11; t.headX = -le * 5;
        t.headRot = le * 0.34;
        t.armL = -0.10 - le * 0.28; t.armR = 0.10 + le * 0.28;
        t.foreL = 0.06 + le * 0.22; t.foreR = -0.06 - le * 0.22;
        t.legL = 0.08 + le * 0.55; t.legR = -0.08 + le * 0.42;
        t.shinL = le * 0.7; t.shinR = le * 0.55;
        t.eyeOpen = 1 - le * 0.72; t.earPress = le * 0.3;
        t.tailBase = -le * 1.1;
      } else if (s === 'wake-stretch') {
        var we = envelope(st / ONE_SHOT[s]);
        // Big upward stretch + yawn, front paws reaching.
        t.squash = -we * 0.13; t.bodyY = -we * 4;
        t.armL = -0.10 + we * 2.15; t.armR = 0.10 - we * 2.15;
        t.foreL = 0.06 + we * 0.4; t.foreR = -0.06 - we * 0.4;
        t.headY = -we * 4; t.headRot = -we * 0.12;
        t.mouthOpen = we * 0.9; t.eyeOpen = 1 - we * 0.6;
        t.browUp = we * 0.4; t.tailBase = we * 0.7;
      } else if (s === 'sleep-curl') {
        // R71 crescent curl, one direction only: body rolls slightly
        // left, both hind legs fold the same way under the hip, front
        // paws stack together on the ground and the head rests on
        // them, tail wraps around the front along the floor. The old
        // pose folded every limb symmetrically outward (frog splay,
        // shin +/-1.15) which read as a tangled ball.
        t.curl = 1;
        t.squash = 0.16;
        t.bodyY = 11;                              // body settles to floor
        t.bodyRot = 0.13;
        t.headRot = 0.40;                          // cheek down toward paws
        t.headX = -10; t.headY = 25;
        t.earL = 0.40; t.earR = 0.16;              // ears folded soft
        t.armL = 0.28; t.armR = 0.55;              // elbows out, paws cross
        t.foreL = -1.26; t.foreR = 0.48;           // stacked under the chin
        t.legL = 0.58; t.legR = 0.46;              // hind legs fold left
        t.shinL = 0.98; t.shinR = 1.02;
        t.tailBase = -2.02;                        // tail wraps across front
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

      // One-shots hand back to locomotion (tap duration is tiered).
      var oneShotDur = (state === 'tap-left' || state === 'tap-right')
        ? tapDur : ONE_SHOT[state];
      if (oneShotDur && stateT >= oneShotDur) setState(resumeState);

      // R80 shared-channel latch decay (see tapSharedE).
      tapSharedE *= Math.exp(-dt / 0.09);
      if (state === 'tap-left' || state === 'tap-right') {
        tapSharedE = Math.max(tapSharedE,
          tapEnvelopeAt(stateT, tapDur, tapPeak));
      }

      // Chase targets: rate differs per param family (head snappier than
      // body mass, curl slow so falling asleep takes ~1.2s to settle).
      var t = targets();
      // R71: while falling asleep or waking, every param morphs at one
      // slow rate. The old split (limbs 18/s, curl 2.2/s) snapped the
      // limbs into the fold a full second before the body settled —
      // the mid-transition tangle. One rate = one coherent curl.
      var curling = state === 'sleep-curl' || params.curl > 0.03;
      Object.keys(params).forEach(function (k) {
        var tapping = state === 'tap-left' || state === 'tap-right';
        var rate = k === 'curl' ? 2.2
          : k.indexOf('Lift') > 0 ? 12
          : (k.indexOf('head') === 0 || k.indexOf('ear') === 0) ? 14
          : (k.indexOf('arm') === 0 || k.indexOf('fore') === 0)
            ? (tapping && !reduced ? tapRate : 18)
          : 10;
        if (curling && k !== 'curl') rate = Math.min(rate, 3.0);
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
        (rng() < 0.5 ? earSpringL : earSpringR).impulse(3.2 * (reduced ? REDUCED.earTwitch : 1));
        earTwitchAt = time + 2.5 + rng() * 6;
      }
      earSpringL.step(0, dt);
      earSpringR.step(0, dt);

      // Overlay: tail spring chain driven by body pose + idle sway.
      var sway = reduced ? 0 : Math.sin(time * 1.3) * 0.06 * (1 - params.curl);
      // R65: tail streams behind velocity and whips through rolls; the
      // spring chain turns both into follow-through lag for free.
      var tailStream = (clamp(-motion.vx * motion.facing * 0.00038, -0.30, 0.30)
        - motion.rollDir * motion.rollBlend * 0.55)
        * (reduced ? REDUCED.tailStream : 1);
      for (var i = 0; i < 4; i++) {
        // R71: curled, each segment keeps curling the same way so the
        // tail arcs around the front instead of whipping straight;
        // springs go near-critically damped so the wrap settles
        // without overshoot tangle.
        tailSprings[i].zeta = 0.42 + params.curl * 0.55;
        var drive = tailRest[i] * (1 - params.curl * 0.35)
          - params.curl * (0.16 + i * 0.15)
          + (i === 0 ? params.tailBase : sway * (i + 1) * 0.5)
          + tailStream * (0.4 + i * 0.28);
        tailSprings[i].step(drive, dt);
      }
      return api.pose();
    }

    // Four foot bottoms in design space (ground line y=0, +y down so
    // bottom 0 = planted, negative = airborne, positive = penetrating).
    // Mirrors drawCatPass geometry via LIMB; exported on every pose so
    // tests/QA assert contact instead of eyeballing screenshots.
    function footBottoms(rotations, rootY, p) {
      var w = evaluateFK(rotations, 0, rootY);
      var seg = function (id, len) {
        var j = w[id], a = j.rot + Math.PI / 2;
        return { x: j.x + Math.cos(a) * len, y: j.y + Math.sin(a) * len, rot: j.rot };
      };
      var bottom = function (cy, rx, ry, rot) {
        return cy + Math.sqrt(Math.pow(rx * Math.sin(rot), 2) +
          Math.pow(ry * Math.cos(rot), 2));
      };
      var out = [];
      ['L', 'R'].forEach(function (side) {
        var lift = side === 'L' ? p.armLiftL : p.armLiftR;
        var paw = seg('fore' + side, LIMB.frontSeg - lift * LIMB.frontLiftShorten);
        out.push({ id: 'front' + side, x: paw.x, lift: lift,
          bottom: bottom(paw.y, LIMB.pawRx, LIMB.pawRy, w['fore' + side].rot) });
      });
      ['L', 'R'].forEach(function (side) {
        var lift = side === 'L' ? p.legLiftL : p.legLiftR;
        var foot = seg('shin' + side, LIMB.hindSeg - lift * LIMB.hindLiftShorten);
        out.push({ id: 'hind' + side, x: foot.x + (side === 'L' ? -2.5 : 2.5), lift: lift,
          bottom: bottom(foot.y + LIMB.footDy, LIMB.footRx, LIMB.footRy,
            w['shin' + side].rot * 0.4) });
      });
      return out;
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
        // R71: rising = tucked, falling = front paws reach down for
        // the landing and hind legs trail, so touchdown is four feet
        // arriving, not a belly flop. reach follows vertical speed.
        var reach = clamp(motion.vy / 620, 0, 1);
        var armT = 0.55 - reach * 0.62;            // 0.55 tuck -> -0.07 reach
        var foreT = 0.42 - reach * 0.40;
        rotations.armL += (armT - rotations.armL) * ab;
        rotations.armR += (-armT - rotations.armR) * ab;
        rotations.foreL += (foreT - rotations.foreL) * ab;
        rotations.foreR += (-foreT - rotations.foreR) * ab;
        rotations.legL += ((0.52 - reach * 0.30) - rotations.legL) * ab;
        rotations.legR += (-(0.52 - reach * 0.30) - rotations.legR) * ab;
        rotations.shinL += ((0.55 - reach * 0.35) - rotations.shinL) * ab;
        rotations.shinR += (-(0.55 - reach * 0.35) - rotations.shinR) * ab;
        rotations.head += (-0.10 - rotations.head) * ab * 0.6;
      }
      // R71 crouch/land brace: squash magnitude splays the legs and
      // folds the shins; the ground solver keeps all four feet
      // planted while the body compresses into the contact.
      var brace = (motion.phase === 'crouch' || motion.phase === 'land')
        ? clamp(motion.squash / 0.20, 0, 1) : 0;
      if (brace > 0.01) {
        rotations.legL += 0.20 * brace; rotations.legR -= 0.20 * brace;
        rotations.shinL += 0.30 * brace; rotations.shinR -= 0.30 * brace;
        rotations.armL -= 0.16 * brace; rotations.armR += 0.16 * brace;
        rotations.foreL += 0.18 * brace; rotations.foreR -= 0.18 * brace;
      }
      if (rb > 0.01) {
        // R71 ball-up tuck: forearms/shins fold too, no starfish roll.
        rotations.armL += (0.80 - rotations.armL) * rb;
        rotations.armR += (-0.80 - rotations.armR) * rb;
        rotations.foreL += (0.95 - rotations.foreL) * rb;
        rotations.foreR += (-0.95 - rotations.foreR) * rb;
        rotations.legL += (0.75 - rotations.legL) * rb;
        rotations.legR += (-0.75 - rotations.legR) * rb;
        rotations.shinL += (0.95 - rotations.shinL) * rb;
        rotations.shinR += (-0.95 - rotations.shinR) * rb;
        rotations.head += (0.45 - rotations.head) * rb;
      }
      // R71 joint limits: no blend or spring can fold a limb past
      // these, in any state or transition.
      Object.keys(JOINT_LIMITS).forEach(function (id) {
        if (rotations[id] !== undefined) {
          rotations[id] = clamp(rotations[id], JOINT_LIMITS[id][0], JOINT_LIMITS[id][1]);
        }
      });
      var rootY = p.bodyY + breath * (1.1 + p.curl * 1.6);
      // R71 ground-contact solver: measure the four foot bottoms with
      // the exact draw geometry and shift the whole cat so the lowest
      // support foot sits on the ground line (y=0). Swing feet (lift
      // high) are excluded; a raised tap paw never reaches the max.
      // Asleep / airborne / rolling the solver stands down — contact
      // there is the curl, the arc, or the roll, not four feet.
      var feet = footBottoms(rotations, rootY, p);
      var contactPhase = motion.phase === 'ground' || motion.phase === 'skid' ||
        motion.phase === 'crouch' || motion.phase === 'land';
      // Strength fades out as the curl takes over (sleep transition
      // releases contact gradually, never pops) and while rolling.
      var strength = contactPhase
        ? (1 - smoothstep((p.curl - 0.35) / 0.4)) * (1 - motion.rollBlend)
        : 0;
      var grounded = strength > 0.02;
      var groundShift = 0;
      if (grounded) {
        var support = feet.filter(function (f) { return f.lift < 0.35; });
        if (support.length) {
          var lowest = Math.max.apply(null, support.map(function (f) { return f.bottom; }));
          groundShift = clamp(-lowest, -6, 9) * strength;
          rootY += groundShift;
          feet = footBottoms(rotations, rootY, p);
        }
      }
      var worldA = evaluateFK(rotations, 0, rootY);
      var headOffA = { x: p.headX + gaze.x * 2.4 * gazeHead, y: p.headY + gaze.y * 1.6 * gazeHead };
      var pawSeg = function (side) {
        var j = worldA['fore' + side], a = j.rot + Math.PI / 2;
        var len = LIMB.frontSeg - (side === 'L' ? p.armLiftL : p.armLiftR) * LIMB.frontLiftShorten;
        return { x: j.x + Math.cos(a) * len, y: j.y + Math.sin(a) * len };
      };
      return {
        state: state, time: time,
        rotations: rotations,
        rootY: rootY,
        feet: feet, grounded: grounded, groundShift: groundShift,
        squash: p.squash + breath * (0.018 + p.curl * 0.03) + motion.squash,
        motion: motionSnapshot(),
        anchors: {
          headTop: { x: worldA.head.x + headOffA.x, y: worldA.head.y + headOffA.y - 38 },
          earL: { x: worldA.earL.x + headOffA.x, y: worldA.earL.y + headOffA.y - 30 },
          earR: { x: worldA.earR.x + headOffA.x, y: worldA.earR.y + headOffA.y - 30 },
          neck: { x: worldA.torso.x, y: worldA.torso.y - 8 },
          chest: { x: worldA.torso.x, y: worldA.torso.y + 6 },
          pawL: pawSeg('L'),
          pawR: pawSeg('R'),
          tailTip: { x: worldA.tail4.x + 14, y: worldA.tail4.y - 12 }
        },
        headOffset: { x: p.headX + gaze.x * 2.4 * gazeHead, y: p.headY + gaze.y * 1.6 * gazeHead },
        gaze: { x: gaze.x, y: gaze.y },
        eyeOpen: eyeOpen,
        mouthOpen: clamp(p.mouthOpen + (meowT > 0 ? envelope(1 - meowT / 0.55) * 0.9 : 0), 0, 1),
        browUp: p.browUp,
        expr: exprVec,
        curl: p.curl,
        legLiftL: p.legLiftL, legLiftR: p.legLiftR,
        armLiftL: p.armLiftL, armLiftR: p.armLiftR,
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
  function drawCatPass(ctx, pose, drawScale) {
    var ds = finite(drawScale, 0.8); // R78 line-floor scale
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
    if (pose.curl < 0.72) drawTail();

    // Hind legs: thigh blob flowing into a wide oval foot (no stick shin).
    ['L', 'R'].forEach(function (side) {
      var leg = world['leg' + side], shin = world['shin' + side];
      var lift = side === 'L' ? pose.legLiftL : pose.legLiftR;
      var foot = segEnd(world, 'shin' + side, LIMB.hindSeg - lift * LIMB.hindLiftShorten);
      ellipse(ctx, leg.x + (side === 'L' ? -4 : 4), leg.y + 6, 15.5, 19,
        leg.rot + (side === 'L' ? 0.25 : -0.25), col(PALETTE.fur));
      ribbon(ctx, [leg, shin, foot], [16, 13, 10.5], col(PALETTE.fur));
      ellipse(ctx, foot.x + (side === 'L' ? -2.5 : 2.5), foot.y + LIMB.footDy,
        LIMB.footRx, LIMB.footRy, shin.rot * 0.4, col(PALETTE.cream));
      ctx.strokeStyle = col('rgba(217,116,38,0.35)');
      ctx.lineWidth = lineWidthAt(1.6, ds, LINE_QUIET_FLOOR_PX);
      ctx.beginPath();
      ctx.ellipse(foot.x + (side === 'L' ? -2.5 : 2.5), foot.y + LIMB.footDy,
        LIMB.footRx, LIMB.footRy, shin.rot * 0.4, 0, Math.PI * 2);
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
      var aLift = side === 'L' ? (pose.armLiftL || 0) : (pose.armLiftR || 0);
      var paw = segEnd(world, 'fore' + side,
        LIMB.frontSeg - aLift * LIMB.frontLiftShorten);
      ribbon(ctx, [arm, fore, paw], [15, 12.5, 10.5], col(PALETTE.fur));
      ellipse(ctx, paw.x, paw.y, LIMB.pawRx, LIMB.pawRy, fore.rot, col(PALETTE.cream));
      ctx.strokeStyle = col('rgba(217,116,38,0.35)');
      ctx.lineWidth = lineWidthAt(1.6, ds, LINE_QUIET_FLOOR_PX);
      ctx.beginPath();
      ctx.ellipse(paw.x, paw.y, LIMB.pawRx, LIMB.pawRy, fore.rot, 0, Math.PI * 2);
      ctx.stroke();
    });

    if (pose.curl >= 0.72) drawTail(); // wrap across the front, over paws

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
    ctx.lineWidth = lineWidthAt(4.5, ds, LINE_INK_FLOOR_PX);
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
        ctx.lineWidth = lineWidthAt(2.4, ds, LINE_FACE_FLOOR_PX, LINE_FACE_MAX_BOOST);
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (var sa = 0; sa <= Math.PI * 4.2; sa += 0.35) {
          var sr = 0.7 + sa * 1.05;
          var sxp = ex + Math.cos(sa) * sr, syp = -3 + Math.sin(sa) * sr * 0.9;
          if (sa === 0) ctx.moveTo(sxp, syp); else ctx.lineTo(sxp, syp);
        }
        ctx.stroke();
      } else if (open < 0.12 || (pose.expr && pose.expr.eyeArc > 0.65)) {
        // Closed: happy arc.
        ctx.strokeStyle = col(PALETTE.ink);
        ctx.lineWidth = lineWidthAt(3.4, ds, LINE_INK_FLOOR_PX);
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
      ctx.lineWidth = lineWidthAt(2.8, ds, LINE_FACE_FLOOR_PX, LINE_FACE_MAX_BOOST);
      ctx.lineCap = 'round';
      var browAng = pose.expr ? clamp(pose.expr.browAngle || 0, -1, 1) : 0;
      var innerDy = browAng * 3.2 * (ex < 0 ? 1 : -1) * (ex < 0 ? -1 : 1);
      ctx.beginPath();
      ctx.moveTo(ex - 6, -15.5 - pose.browUp * 3.5 + (ex < 0 ? innerDy : -innerDy));
      ctx.quadraticCurveTo(ex, -18.5 - pose.browUp * 4.5, ex + 6, -15.5 - pose.browUp * 3.5 + (ex < 0 ? -innerDy : innerDy));
      ctx.stroke();
    });
    // Nose + mouth (omega shape, opens for meow).
    ellipse(ctx, 0, 7.5, 4.8, 3.5, 0, col(PALETTE.nose));
    ctx.strokeStyle = col(PALETTE.ink);
    ctx.lineWidth = lineWidthAt(2.6, ds, LINE_FACE_FLOOR_PX, LINE_FACE_MAX_BOOST);
    ctx.lineCap = 'round';
    if (pose.mouthOpen > 0.15) {
      ellipse(ctx, 0, 14.5, 5.5, 3 + pose.mouthOpen * 5, 0, '#8a3b47');
      ellipse(ctx, 0, 17, 3.6, 2.2, 0, col(PALETTE.pink));
    } else if (pose.expr && pose.expr.mouthCurve < -0.35) {
      ctx.beginPath();
      ctx.arc(0, 19, 5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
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
    ctx.lineWidth = lineWidthAt(1.6, ds, LINE_QUIET_FLOOR_PX);
    [-1, 1].forEach(function (dir) {
      for (var wi = 0; wi < 2; wi++) {
        ctx.beginPath();
        ctx.moveTo(dir * 17, 9 + wi * 5);
        ctx.quadraticCurveTo(dir * 28, 7 + wi * 6, dir * 39, 6 + wi * 7);
        ctx.stroke();
      }
    });
    // Blush: alpha follows the shared cheek channel (shy=strong,
    // neutral=barely there); no vector keeps the shipped look.
    var cheekA = pose.expr ? 0.12 + clamp(pose.expr.cheek || 0, 0, 1) * 0.55 : 0.55;
    ellipse(ctx, -26, 8, 6.5, 4, 0, col('rgba(246,168,184,' + cheekA.toFixed(2) + ')'));
    ellipse(ctx, 26, 8, 6.5, 4, 0, col('rgba(246,168,184,' + cheekA.toFixed(2) + ')'));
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
    // R77 turn compression multiplies (never overwrites) the squash.
    var tsx = clamp(finite(o.turnScaleX, 1), 0.6, 1.1);
    var tsy = clamp(finite(o.turnScaleY, 1), 0.9, 1.1);
    if (tsx !== 1 || tsy !== 1) ctx.scale(tsx, tsy);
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
      // R78: no explicit width = auto border law for this draw
      // scale (screen-px floor/cap); an explicit width is the
      // caller's law (renderer formula / user tuning) verbatim.
      pass = {
        width: o.stickerWidth === undefined
          ? borderWidthAt(s, o.stickerWide)
          : clamp(finite(o.stickerWidth, MOTION_DEFAULTS.stickerWidth), 0, 24),
        color: o.stickerColor || MOTION_DEFAULTS.stickerColor
      };
      drawCatPass(ctx, pose, s);
      pass = null;
    }
    drawCatPass(ctx, pose, s);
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
  function updateYarnBall(ball, dtRaw, floorY, bounds, opts) {
    if (!ball || ball.held) return ball;
    // R73: reduced motion settles the ball fast — higher rolling
    // friction, deader bounces — so it stops moving in peripheral
    // vision instead of rolling on. User throws still work, shorter.
    var rm = Boolean(opts && opts.reducedMotion);
    var dt = clamp(finite(dtRaw, 0), 0, 0.1);
    if (dt <= 0) return ball;
    var floor = finite(floorY, ball.y + ball.r);
    ball.vy += MOTION_DEFAULTS.gravity * 0.92 * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.y > floor - ball.r) {
      ball.y = floor - ball.r;
      ball.vy = Math.abs(ball.vy) > 150 ? -ball.vy * (rm ? 0.32 : 0.48) : 0;
      ball.vx *= Math.exp(-dt / (rm ? 0.30 : 0.55)); // rolling friction
      if (Math.abs(ball.vx) < 4) ball.vx = 0;
    }
    var wall = bounds || ball.bounds;
    if (wall) {
      if (ball.x < wall.minX + ball.r) {
        ball.x = wall.minX + ball.r; ball.vx = Math.abs(ball.vx) * (rm ? 0.4 : 0.6);
      } else if (ball.x > wall.maxX - ball.r) {
        ball.x = wall.maxX - ball.r; ball.vx = -Math.abs(ball.vx) * (rm ? 0.4 : 0.6);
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
      var bw = borderWidthAt(s, false); // R78 same border law
      ellipse(ctx, 0, 0, ball.r + bw, ball.r + bw, 0, '#ffffff');
    }
    ellipse(ctx, 0, 0, ball.r, ball.r, 0, ball.color);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(ball.angle || 0);
    ctx.strokeStyle = ball.colorDark;
    ctx.lineWidth = lineWidthAt(3.2, s, LINE_INK_FLOOR_PX);
    ctx.lineCap = 'round';
    for (var i = -2; i <= 2; i++) { // wound strands
      ctx.beginPath();
      ctx.ellipse(i * 4, 0, ball.r * 0.92, ball.r * (0.34 + Math.abs(i) * 0.16),
        i * 0.55, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = lineWidthAt(2.4, s, LINE_QUIET_FLOOR_PX);
    ctx.beginPath();
    ctx.ellipse(-4, -5, ball.r * 0.8, ball.r * 0.4, 0.7, Math.PI * 1.05, Math.PI * 1.75);
    ctx.stroke();
    ctx.restore();
    // Loose strand trailing on the ground.
    ctx.strokeStyle = ball.colorDark;
    ctx.lineWidth = lineWidthAt(3, s, LINE_INK_FLOOR_PX);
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
    TAP_TIERS: TAP_TIERS, TAP_CLICK: TAP_CLICK, TAP_DEFAULT: TAP_DEFAULT,
    PARAM_DEFAULTS: PARAM_DEFAULTS, PALETTE: PALETTE,
    LIMB: LIMB, JOINT_LIMITS: JOINT_LIMITS,
    MOTION_DEFAULTS: MOTION_DEFAULTS,
    VISUAL_TOP_UNITS: VISUAL_TOP_UNITS,
    MIN_POUNCE_APEX_UNITS: MIN_POUNCE_APEX_UNITS,
    createSpring: createSpring, evaluateFK: evaluateFK,
    createBoneCat: createBoneCat, drawCat: drawCat,
    createYarnBall: createYarnBall, updateYarnBall: updateYarnBall,
    drawYarnBall: drawYarnBall,
    characterDef: characterDef, envelope: envelope,
    envelopePeak: envelopePeak, tapEnvelopeAt: tapEnvelopeAt,
    landEnvelopeAt: landEnvelopeAt,
    catBorderPx: catBorderPx, lineWidthAt: lineWidthAt,
    borderWidthAt: borderWidthAt,
    turnEnvelopeAt: turnEnvelopeAt, gaitHzAt: gaitHzAt
  };
});
