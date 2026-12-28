// expression.js — R20 parametric emotion spectrum (UMD, pure logic).
//
// Before R20 the face was a set of discrete renderer branches: happy
// reactions swapped the whole eye shape in one frame, annoyed eyes
// snapped at annoyed>=0.5, nap eyes snapped at napProgress>=0.5, and
// most reactions/idle variants had no face at all. This module replaces
// the branch table with a continuous parameter vector:
//
//   eyeOpen    0 shut .. 1 normal open (blink multiplies on top)
//   eyeArc     0 oval eye .. 1 happy closed arc (^^)
//   eyeWide    0 .. 1 startled widening
//   browRaise  -1 lowered .. 1 raised
//   browAngle  -1 inner ends up (shy/sad) .. 1 inner ends down (annoyed)
//   mouthCurve -1 frown .. 1 smile
//   mouthOpen  0 .. 1
//   mouthWidth 0 narrow .. 1 wide (0.5 neutral)
//   cheek      0 .. 1 blush strength
//   valence/arousal: spectrum coordinates, carried for renderers/debug
//
// Named emotions are anchor points in that space. A resting face is
// derived continuously from town mood/energy; reactions, idle
// variants, pet states and reflexes blend over it with their action
// envelope as the weight, so anticipation (start phase) literally
// grows the expression and follow-through (stop phase) lets it melt
// back instead of snapping. stepExpression then rate-limits every
// parameter with its own time constant (eyes fast, brows slower), so
// even a preemption cannot move the face in one frame.
//
// Honest ceiling: this parametrises the flagship procedural face.
// Sprite/imported characters keep their authored pixels; they consume
// the same vector only through overlay intensity (sprite-anchors).
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.expression = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const PARAMS = ['eyeOpen', 'eyeArc', 'eyeWide', 'browRaise', 'browAngle',
    'mouthCurve', 'mouthOpen', 'mouthWidth', 'cheek', 'valence', 'arousal'];
  const RANGES = {
    eyeOpen: [0, 1], eyeArc: [0, 1], eyeWide: [0, 1],
    browRaise: [-1, 1], browAngle: [-1, 1], mouthCurve: [-1, 1],
    mouthOpen: [0, 1], mouthWidth: [0, 1], cheek: [0, 1],
    valence: [-1, 1], arousal: [0, 1]
  };
  // Per-parameter smoothing time constants (seconds). Eyes react
  // first, brows lag a beat behind, the mouth settles last — the
  // stagger is what reads as a face rather than a mask swap.
  const TAU = {
    eyeOpen: 0.045, eyeArc: 0.07, eyeWide: 0.04, browRaise: 0.09,
    browAngle: 0.09, mouthCurve: 0.08, mouthOpen: 0.05,
    mouthWidth: 0.08, cheek: 0.14, valence: 0.12, arousal: 0.12
  };

  function anchor(eyeOpen, eyeArc, eyeWide, browRaise, browAngle,
    mouthCurve, mouthOpen, mouthWidth, cheek, valence, arousal) {
    return Object.freeze({ eyeOpen, eyeArc, eyeWide, browRaise, browAngle,
      mouthCurve, mouthOpen, mouthWidth, cheek, valence, arousal });
  }

  const EMOTIONS = Object.freeze({
    neutral:   anchor(1,    0,    0,    0,     0,     0.08,  0,    0.5,  0,    0,     0.3),
    content:   anchor(0.82, 0.45, 0,    0.1,   -0.1,  0.55,  0,    0.62, 0.35, 0.55,  0.3),
    happy:     anchor(0.7,  1,    0,    0.35,  -0.15, 0.9,   0.25, 0.8,  0.7,  0.9,   0.65),
    excited:   anchor(1,    0.55, 0.35, 0.6,   -0.1,  1,     0.65, 0.9,  0.8,  1,     1),
    curious:   anchor(1,    0,    0.25, 0.55,  -0.25, 0.25,  0.18, 0.45, 0.1,  0.3,   0.6),
    surprised: anchor(1,    0,    1,    0.9,   -0.3,  -0.1,  0.75, 0.35, 0.45, -0.1,  1),
    focused:   anchor(0.78, 0,    0,    -0.35, 0.45,  0.05,  0,    0.42, 0,    0.15,  0.55),
    shy:       anchor(0.72, 0.5,  0,    0.3,   -0.65, 0.45,  0.08, 0.45, 1,    0.5,   0.45),
    annoyed:   anchor(0.45, 0,    0,    -0.7,  1,     -0.7,  0.05, 0.6,  0.15, -0.85, 0.7),
    grumpy:    anchor(0.6,  0,    0,    -0.45, 0.6,   -0.45, 0,    0.5,  0,    -0.55, 0.4),
    sleepy:    anchor(0.16, 0.25, 0,    -0.1,  -0.2,  0.15,  0.3,  0.45, 0.2,  0.1,   0.05),
    yawning:   anchor(0.08, 0.4,  0,    0.15,  -0.35, -0.05, 1,    0.55, 0.25, 0,     0.15),
    eating:    anchor(0.75, 0.65, 0,    0.2,   -0.1,  0.6,   0.55, 0.7,  0.6,  0.8,   0.55),
    proud:     anchor(0.85, 0.35, 0,    0.25,  0.3,   0.7,   0.1,  0.7,  0.4,  0.85,  0.6)
  });

  // Reaction / idle / state -> emotion anchor. Every director
  // reaction and idle variant has a face now (R20 audit: before,
  // only loading/volume/paw-pat touched the face slot).
  const REACTION_EMOTION = Object.freeze({
    'pomodoro-done': 'excited', 'water-remind': 'curious',
    'water-done': 'happy', 'todo-done': 'excited', loading: 'focused',
    'hourly-chime': 'happy', 'volume-change': 'surprised',
    'paw-pat': 'curious', dodge: 'surprised',
    // R59 input vocabulary: every reaction has a face (pixel panda
    // reads this spectrum; bone cat mirrors it in its own states).
    'input-tap': 'content', 'type-tap': 'content', 'type-fast': 'focused',
    'type-frantic': 'focused', 'typing-stop': 'curious',
    'paw-left': 'content', 'paw-right': 'content', 'paw-middle': 'surprised',
    'wheel-up': 'curious', 'wheel-down': 'curious',
    'volume-meow': 'surprised', 'shake-gentle': 'content',
    'shake-hard': 'annoyed', overload: 'grumpy',
    'idle-play': 'playful', 'idle-lie': 'sleepy', 'idle-sleep': 'sleepy',
    'wake-stretch': 'yawning'
  });
  const IDLE_EMOTION = Object.freeze({
    sky: 'curious', scratch: 'content', yawn: 'yawning',
    tailPlay: 'playful', countStars: 'curious', sitEdge: 'content'
  });
  const STATE_EMOTION = Object.freeze({
    petted: 'shy', salute: 'proud', dance: 'excited', eat: 'eating',
    walk: 'content', drag: 'surprised', thunderbolt: 'focused'
  });
  // 'playful' is happy at lower arousal; derived, not a second anchor.
  function emotionAnchor(name) {
    if (name === 'playful') return EMOTIONS.happy;
    return EMOTIONS[name] || EMOTIONS.neutral;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function finite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function neutralOut(out) {
    const o = out || {};
    for (let i = 0; i < PARAMS.length; i++) o[PARAMS[i]] = EMOTIONS.neutral[PARAMS[i]];
    o.emotion = 'neutral';
    return o;
  }
  function clampParams(o) {
    for (let i = 0; i < PARAMS.length; i++) {
      const k = PARAMS[i];
      o[k] = clamp(finite(o[k], EMOTIONS.neutral[k]), RANGES[k][0], RANGES[k][1]);
    }
    return o;
  }
  // out = a + (b - a) * t, parameter by parameter. t is clamped so a
  // hostile envelope can never extrapolate the face past an anchor.
  function blendInto(out, a, b, t) {
    const w = clamp(finite(t, 0), 0, 1);
    for (let i = 0; i < PARAMS.length; i++) {
      const k = PARAMS[i];
      out[k] = a[k] + (b[k] - a[k]) * w;
    }
    return out;
  }

  // Resting face from the town three-state: mood (25..100 soft floor)
  // drives valence, energy (20..100) drives arousal/eye openness.
  // Continuous in both — a mood of 79 and 81 differ by a hair, not by
  // a tier swap. Missing signals fall back to a calm neutral.
  function restingExpression(mood, energy, out) {
    const o = out || {};
    const m = clamp(finite(mood, 60), 0, 100);
    const e = clamp(finite(energy, 60), 0, 100);
    const valence = clamp((m - 55) / 45, -1, 1);
    const arousal = clamp((e - 20) / 80, 0, 1);
    // Valence axis: grumpy -> neutral -> content -> happy.
    if (valence < 0) blendInto(o, EMOTIONS.neutral, EMOTIONS.grumpy, -valence);
    else if (valence < 0.55) blendInto(o, EMOTIONS.neutral, EMOTIONS.content, valence / 0.55);
    else blendInto(o, EMOTIONS.content, EMOTIONS.happy, (valence - 0.55) / 0.45);
    // Energy axis: low energy pulls eyelids and arousal down toward
    // sleepy without touching the valence read of the mouth/brows.
    const tired = clamp((0.35 - arousal) / 0.35, 0, 1);
    if (tired > 0) {
      o.eyeOpen += (EMOTIONS.sleepy.eyeOpen - o.eyeOpen) * tired * 0.8;
      o.eyeArc += (EMOTIONS.sleepy.eyeArc - o.eyeArc) * tired * 0.5;
      o.mouthOpen += (0.22 - o.mouthOpen) * tired * 0.5;
    }
    o.valence = valence;
    o.arousal = arousal;
    o.emotion = valence >= 0.55 ? 'happy' : valence >= 0.18 ? 'content'
      : valence <= -0.35 ? 'grumpy' : (tired > 0.6 ? 'sleepy' : 'neutral');
    return clampParams(o);
  }

  const scratch = {};
  // Resolve the target expression for one tick. Overlay order is
  // weakest first; each overlay's weight is its action envelope, so
  // start/stop phases are expression anticipation/follow-through.
  function resolveExpression(signals, out) {
    const s = signals || {};
    const o = restingExpression(s.mood, s.energy, out || {});
    const overlay = (name, weight) => {
      const w = clamp(finite(weight, 0), 0, 1);
      if (!name || w <= 0.001) return;
      blendInto(scratch, o, emotionAnchor(name), w);
      for (let i = 0; i < PARAMS.length; i++) o[PARAMS[i]] = scratch[PARAMS[i]];
      if (w >= 0.5) o.emotion = name;
    };

    if (s.focus) overlay('focused', 0.65);
    if (s.idleVariant) overlay(IDLE_EMOTION[s.idleVariant], finite(s.idleEnv, 1));
    if (s.petState && STATE_EMOTION[s.petState]) {
      // Walking is background colour, not a mask: keep it faint so
      // gaze/resting face still reads while strolling.
      overlay(STATE_EMOTION[s.petState], s.petState === 'walk' ? 0.35 : 0.9);
    }
    if (s.starePhase === 'tilt' || s.starePhase === 'approach') overlay('curious', 0.8);
    if (s.reaction) overlay(REACTION_EMOTION[s.reaction], finite(s.reactionEnv, 1));
    // Annoyance is already a continuous level: blend proportionally
    // instead of the old >=0.5 eye swap. Full annoyed still wins over
    // a happy reaction, matching the old renderer priority.
    const annoyed = clamp(finite(s.annoyed, 0), 0, 1);
    if (annoyed > 0) overlay('annoyed', Math.min(1, annoyed * 1.15));
    const lifted = clamp(finite(s.lifted, 0), 0, 1);
    if (lifted > 0) overlay('surprised', lifted);
    if (s.dragging) overlay('surprised', 0.85);
    // Nap: eyelids follow napProgress continuously (entering sinks,
    // waking reopens); sleeping is fully shut with a soft mouth.
    const napP = clamp(finite(s.napProgress, 0), 0, 1);
    if (s.napPhase === 'entering' || s.napPhase === 'sleeping' || napP > 0) {
      overlay('sleepy', s.napPhase === 'sleeping' ? 1 : napP);
      o.eyeOpen = Math.min(o.eyeOpen, 1 - napP * 0.92);
    }
    // Mouth-open channel (volume/yawn/gulp) rides on top of whatever
    // emotion won, never below the emotion's own mouth.
    const mouth = clamp(finite(s.mouthOpen, 0), 0, 1);
    if (mouth > o.mouthOpen) o.mouthOpen = mouth;
    return clampParams(o);
  }

  // Advance current toward target with per-parameter time constants.
  // Exponential approach: no overshoot, settled values exact. Returns
  // true when every parameter is within epsilon of the target.
  function stepExpression(current, target, dt, reducedMotion) {
    const step = clamp(finite(dt, 0), 0, 0.25);
    let settled = true;
    for (let i = 0; i < PARAMS.length; i++) {
      const k = PARAMS[i];
      const tau = TAU[k] * (reducedMotion ? 1.8 : 1);
      const diff = target[k] - current[k];
      if (Math.abs(diff) < 0.002) { current[k] = target[k]; continue; }
      // Frame-rate settled: sub-0.01 parameter drift is invisible at
      // pixel scale, so it must not hold the pet at 60fps (nap 5fps
      // and idle 10fps throttling depend on this dropping).
      if (Math.abs(diff) >= 0.01 && k !== 'valence' && k !== 'arousal') settled = false;
      current[k] += diff * (1 - Math.exp(-step / tau));
      if (Math.abs(target[k] - current[k]) < 0.002) current[k] = target[k];
    }
    current.emotion = target.emotion || current.emotion || 'neutral';
    return settled;
  }

  return {
    PARAMS, RANGES, TAU, EMOTIONS, REACTION_EMOTION, IDLE_EMOTION,
    STATE_EMOTION, emotionAnchor, neutralOut, clampParams, blendInto,
    restingExpression, resolveExpression, stepExpression
  };
});
