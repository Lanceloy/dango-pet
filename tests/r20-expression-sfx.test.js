'use strict';
// R20: parametric emotion spectrum (eye/brow/mouth continuous),
// anticipation/follow-through full-coverage audit, procedural pixel
// SFX (default off, volume-key linkage).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const EX = require(path.join(ROOT, 'web/engine/expression.js'));
const AD = require(path.join(ROOT, 'web/engine/action-director.js'));
const audio = require(path.join(ROOT, 'web/engine/audio.js'));
const anchors = require(path.join(ROOT, 'web/engine/sprite-anchors.js'));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const advance = (dir, sec, ctx) => {
  let t = 0;
  while (t < sec - 1e-9) { dir.tick(0.02, ctx || { petState: 'idle' }); t += 0.02; }
};

// ---------- expression spectrum ----------

test('r20 expression: anchors in range, blend is continuous midpoint', () => {
  for (const [name, a] of Object.entries(EX.EMOTIONS)) {
    for (const k of EX.PARAMS) {
      assert.ok(a[k] >= EX.RANGES[k][0] && a[k] <= EX.RANGES[k][1],
        `${name}.${k} in range`);
    }
  }
  const mid = EX.blendInto({}, EX.EMOTIONS.neutral, EX.EMOTIONS.annoyed, 0.5);
  assert.ok(Math.abs(mid.browAngle - 0.5) < 1e-9);
  assert.ok(mid.mouthCurve < 0 && mid.mouthCurve > EX.EMOTIONS.annoyed.mouthCurve);
  const over = EX.blendInto({}, EX.EMOTIONS.neutral, EX.EMOTIONS.excited, 5);
  assert.equal(over.mouthCurve, EX.EMOTIONS.excited.mouthCurve); // clamped, no extrapolate
});

test('r20 expression: resting face continuous in mood and energy', () => {
  let prevCurve = -Infinity;
  for (let mood = 25; mood <= 100; mood += 5) {
    const r = EX.restingExpression(mood, 70, {});
    assert.ok(r.mouthCurve >= prevCurve - 1e-9, 'mouthCurve monotonic in mood');
    assert.ok(Math.abs(r.mouthCurve - prevCurve) < 0.35 || prevCurve === -Infinity,
      'no tier snap between neighbouring moods');
    prevCurve = r.mouthCurve;
  }
  const tired = EX.restingExpression(70, 20, {});
  const fresh = EX.restingExpression(70, 100, {});
  assert.ok(tired.eyeOpen < fresh.eyeOpen - 0.3, 'low energy sinks eyelids');
  assert.equal(EX.restingExpression(NaN, undefined, {}).emotion, 'neutral');
});

test('r20 expression: overlay weight is the action envelope', () => {
  const base = { mood: 60, energy: 70, reaction: 'todo-done' };
  const e0 = EX.resolveExpression({ ...base, reactionEnv: 0 }, {});
  const e5 = EX.resolveExpression({ ...base, reactionEnv: 0.5 }, {});
  const e1 = EX.resolveExpression({ ...base, reactionEnv: 1 }, {});
  assert.ok(e0.eyeArc < e5.eyeArc && e5.eyeArc < e1.eyeArc, 'arc grows with envelope');
  assert.equal(e1.emotion, 'excited');
  // Annoyance blends proportionally, no >=0.5 snap.
  const a4 = EX.resolveExpression({ mood: 60, energy: 70, annoyed: 0.4 }, {});
  const a6 = EX.resolveExpression({ mood: 60, energy: 70, annoyed: 0.6 }, {});
  assert.ok(a4.browAngle > 0.2 && a4.browAngle < a6.browAngle && a6.browAngle < 1);
  // Nap eyelids follow progress continuously.
  const n3 = EX.resolveExpression({ napPhase: 'entering', napProgress: 0.3 }, {});
  const n7 = EX.resolveExpression({ napPhase: 'entering', napProgress: 0.7 }, {});
  assert.ok(n3.eyeOpen > n7.eyeOpen && n7.eyeOpen > 0);
});

test('r20 expression: step is staggered, no overshoot, settles for frame gate', () => {
  const cur = EX.neutralOut({});
  const target = { ...EX.EMOTIONS.excited, emotion: 'excited' };
  EX.stepExpression(cur, target, 0.05, false);
  const eyeProgress = cur.eyeWide / target.eyeWide;
  const cheekProgress = cur.cheek / target.cheek;
  assert.ok(eyeProgress > cheekProgress, 'eyes move before cheeks');
  for (let i = 0; i < 200; i++) EX.stepExpression(cur, target, 0.02, false);
  for (const k of EX.PARAMS) assert.equal(cur[k], target[k], k + ' exact settle');
  const cur2 = EX.neutralOut({});
  let settled = false;
  for (let i = 0; i < 60 && !settled; i++) {
    settled = EX.stepExpression(cur2, { ...EX.EMOTIONS.sleepy, emotion: 'sleepy' }, 0.02, false);
  }
  assert.ok(settled, 'sleepy settle releases full-frame within 1.2s');
});

test('r20 director: reaction grows expression, stop phase melts it back', () => {
  const dir = AD.createActionDirector();
  advance(dir, 0.3, { petState: 'idle', mood: 60, energy: 70 });
  const restArc = dir.pose.expression.eyeArc;
  dir.emit('tool.todo.done', {});
  advance(dir, 0.06, { petState: 'idle', mood: 60, energy: 70 }); // start phase
  assert.equal(dir.pose.reactionPhase, 'start');
  assert.ok(dir.pose.reactionEnv > 0 && dir.pose.reactionEnv < 1);
  advance(dir, 0.5, { petState: 'idle', mood: 60, energy: 70 }); // loop
  assert.equal(dir.pose.expression.emotion, 'excited');
  assert.ok(dir.pose.expression.eyeArc > restArc + 0.2);
  assert.ok(dir.pose.mouthOpen > 0.1, 'cheer mouth channel driven');
  advance(dir, 1.2, { petState: 'idle', mood: 60, energy: 70 }); // stop + settle
  assert.equal(dir.pose.reaction, '');
  assert.ok(Math.abs(dir.pose.expression.eyeArc - restArc) < 0.05,
    'expression returns to resting face, no stuck mask');
});

test('r20 director: yawn mouth and nap eyelids are envelope-continuous', () => {
  const dir = AD.createActionDirector();
  const r = dir.emit('pet.idle.variant', { variant: 'yawn', hour: 23 });
  assert.equal(r.accepted, true);
  advance(dir, 0.1);
  const early = dir.pose.mouthOpen;
  advance(dir, 0.5);
  assert.ok(dir.pose.mouthOpen > early, 'yawn mouth grows, not snaps at loop');
  const dir2 = AD.createActionDirector();
  dir2.emit('pet.nap.start');
  advance(dir2, 0.2, { petState: 'nap' });
  const mid = dir2.pose.expression.eyeOpen;
  advance(dir2, 0.6, { petState: 'nap' });
  assert.ok(mid > dir2.pose.expression.eyeOpen);
  assert.ok(dir2.pose.expression.eyeOpen < 0.15, 'sleeping eyelids shut');
  assert.equal(dir2.needsFullFrame(), false, 'nap 5fps gate preserved');
});

// ---------- anticipation / follow-through audit ----------

test('r20 audit: every director action has anticipation and follow-through', () => {
  const rows = AD.auditActionTiming();
  assert.ok(rows.length >= 60, 'audit enumerates all layer defs: ' + rows.length);
  for (const r of rows) {
    assert.ok(r.anticipation, `${r.group}/${r.name}/${r.layer} startDur>0`);
    assert.ok(r.followThrough, `${r.group}/${r.name}/${r.layer} stopDur>0`);
  }
  const groups = new Set(rows.map((r) => r.group));
  for (const g of ['reaction', 'idle', 'reflex', 'gaze', 'spatial', 'tap', 'lift']) {
    assert.ok(groups.has(g), 'audit covers ' + g);
  }
  // Every reaction/idle variant has a face in the spectrum.
  for (const name of Object.keys(EX.REACTION_EMOTION)) {
    assert.ok(EX.emotionAnchor(EX.REACTION_EMOTION[name]), name);
  }
  assert.deepEqual(Object.keys(EX.IDLE_EMOTION).sort(), [...AD.IDLE_VARIANTS].sort());
});

test('r20 audit: generic crouch-in/settle-out fills uncovered squash phases', () => {
  // water-remind authored squash was loop-only before R20.
  const dir = AD.createActionDirector();
  dir.emit('tool.water.remind', {});
  advance(dir, 0.14); // mid-start
  assert.equal(dir.pose.reactionPhase, 'start');
  assert.ok(dir.pose.squashHint && dir.pose.squashHint.y < 1, 'anticipation crouch');
  advance(dir, 2.2); // into stop
  if (dir.pose.reactionPhase === 'stop') {
    assert.ok(dir.pose.squashHint, 'follow-through settle squash present');
  }
  advance(dir, 0.6);
  assert.equal(dir.pose.reaction, '');
  // Idle sky had no body squash before R20.
  const dir2 = AD.createActionDirector();
  dir2.emit('pet.idle.variant', { variant: 'sky', hour: 12 });
  advance(dir2, 0.12);
  assert.ok(dir2.pose.squashHint && dir2.pose.squashHint.y < 1, 'idle anticipation');
  // Tap stop decays instead of dropping squash.
  const dir3 = AD.createActionDirector();
  dir3.emit('pet.poke');
  advance(dir3, 0.22); // loop end / stop start
  advance(dir3, 0.04);
  if (dir3.getSlot('body').phase === 'stop') {
    assert.ok(dir3.pose.squashHint, 'tap follow-through squash');
  }
});

test('r20 audit: host/duo/mischief/spatial enter-exit phases exist in source', () => {
  const pet = read('web/engine/pet-engine.js');
  assert.match(pet, /R20 anticipation: crouch impulse/);
  assert.match(pet, /stepSquashSpring/);
  const duo = read('web/engine/duo-engine.js');
  for (const ph of ['entering', 'leaving', 'skit']) assert.ok(duo.includes(ph), ph);
  const mischief = read('web/engine/mischief-engine.js');
  assert.match(mischief, /'out'.*'beat'.*'return'/s);
  const spatial = read('web/engine/spatial-play.js');
  for (const ph of ['toEdge', 'climbUp', 'hang', 'slideDown']) {
    assert.ok(spatial.includes(ph), ph);
  }
});

// ---------- cowboy parametric face ----------

test('r20 cowboy: expression vector drives brow/mouth/eyes continuously', () => {
  const code = read('web/characters/cowboy-panda.js');
  let registered = null;
  vm.runInNewContext(code, {
    window: { PetApp: { characters: { register(d) { registered = d; } } } },
    Math, Object, Boolean, Number
  });
  const drawWith = (expression) => {
    const calls = [];
    const ctx = {
      fillStyle: '', globalAlpha: 1,
      fillRect(x, y, w, h) { calls.push({ x, y, w, h, a: this.globalAlpha, c: this.fillStyle }); }
    };
    registered.draw(ctx, {
      animTime: 0, state: 'idle', dir: 1, hatLagY: 0, targetFood: null, blink01: 0,
      pose: { gazeX: 0, gazeY: 0, headTilt: 0, annoyed: 0, lifted: 0, expression }
    }, { accessories: {}, isFocus: false });
    return calls;
  };
  const neutral = drawWith({ ...EX.EMOTIONS.neutral });
  const annoyed = drawWith({ ...EX.EMOTIONS.annoyed });
  const happy = drawWith({ ...EX.EMOTIONS.happy });
  const sig = (calls) => JSON.stringify(calls.map((c) => [c.x, c.y, c.w, c.h, c.a]));
  assert.notEqual(sig(neutral), sig(annoyed), 'annoyed face differs parametrically');
  assert.notEqual(sig(neutral), sig(happy), 'happy face differs parametrically');
  assert.ok(happy.some((c) => c.a > 0.03 && c.a < 0.97),
    'arc/cheek crossfade uses intermediate alpha');
  // Half-annoyed sits between neutral and full annoyed in brow height.
  const half = EX.resolveExpression({ mood: 60, energy: 70, annoyed: 0.5 }, {});
  assert.ok(half.browAngle > 0.3 && half.browAngle < 0.8);
  assert.ok(drawWith(half).length > 40);
});

test('r20 sprite: expression read-through for imported/pixel-cat pets', () => {
  const d = anchors.computePoseDeform({
    expression: { cheek: 0.8, valence: 0.9, eyeOpen: 0.7, browAngle: -0.1 },
    starePhase: 'tilt', earPerk: 0.4
  }, { stateKey: 'idle' }, {});
  assert.equal(d.exprCheek, 0.8);
  assert.equal(d.starePerk, 0.4, 'stare perk continuous, not snapped to 1');
  const renderer = read('web/engine/sprite-renderer.js');
  assert.match(renderer, /exprCheek/);
  assert.ok(renderer.split('\n').length - 1 <= 2150, 'renderer ceiling held');
});

// ---------- pixel SFX ----------

test('r20 sfx: default off, legacy muted migrates, sfx.v1 wins', () => {
  assert.deepEqual(audio.resolveSettings(null, null), { enabled: false, volume: 0.7 });
  assert.equal(audio.resolveSettings(null, false).enabled, true);
  assert.equal(audio.resolveSettings(null, true).enabled, false);
  assert.deepEqual(audio.resolveSettings({ enabled: true, volume: 9 }, true),
    { enabled: true, volume: 1 });
  assert.equal(audio.isMuted(), true, 'module starts silent before init opt-in');
  assert.equal(audio.pop(), false, 'no sound while disabled');
});

test('r20 sfx: catalog is procedural, short, gain-capped', () => {
  const ids = Object.keys(audio.SFX_CATALOG);
  assert.ok(ids.length >= 18);
  for (const id of ['pop', 'happy', 'eat', 'land', 'alarm', 'meow', 'chime',
    'pat', 'dodge', 'stamp', 'star', 'yawn', 'salute', 'page', 'error']) {
    assert.ok(ids.includes(id), id);
    assert.equal(typeof audio[id], 'function', id + ' callable');
  }
  for (const [id, def] of Object.entries(audio.SFX_CATALOG)) {
    let end = 0;
    for (const n of def.notes) {
      end = Math.max(end, n[1] + n[2]);
      assert.ok(n[0] >= 80 && n[0] <= 4000, id + ' freq sane');
      assert.ok(n[4] <= 0.06, id + ' gain capped');
      assert.ok(['square', 'triangle'].includes(n[3]), id + ' pixel wave');
    }
    for (const n of def.noise || []) end = Math.max(end, n[0] + n[1]);
    assert.ok(end <= 0.7, id + ' under 0.7s: ' + end);
    assert.ok(def.minGapMs >= 40, id + ' rate limited');
  }
});

test('r20 sfx: volume-key linkage steps, toggles, persists', () => {
  assert.deepEqual(audio.applyVolumeKey({ enabled: false, volume: 0.7 }, 'up'),
    { enabled: true, volume: 0.7 });
  assert.deepEqual(audio.applyVolumeKey({ enabled: true, volume: 0.7 }, 'up'),
    { enabled: true, volume: 0.8 });
  assert.deepEqual(audio.applyVolumeKey({ enabled: true, volume: 0.1 }, 'down'),
    { enabled: false, volume: 0.7 });
  assert.deepEqual(audio.applyVolumeKey({ enabled: true, volume: 0.5 }, 'mute'),
    { enabled: false, volume: 0.5 });
  assert.deepEqual(audio.applyVolumeKey({ enabled: false, volume: 0.5 }, 'down'),
    { enabled: false, volume: 0.5 });
  const store = { m: {}, get(k, d) { return k in this.m ? this.m[k] : d; },
    set(k, v) { this.m[k] = v; } };
  audio.init(store);
  assert.equal(audio.isEnabled(), false, 'fresh storage defaults off');
  audio.handleVolumeKey('up', store);
  assert.equal(audio.isEnabled(), true);
  assert.equal(store.m['sfx.v1'].enabled, true);
  assert.equal(store.m.muted, false, 'legacy key kept in sync');
  audio.handleVolumeKey('mute', store);
  assert.equal(audio.isEnabled(), false);
  audio.setEnabled(false, store); // leave module silent for other tests
});

test('r20 wiring: load order, registry, wardrobe toggle, host linkage', () => {
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/expression.js') <
    index.indexOf('engine/action-director.js'), 'expression before director');
  assert.match(index, /像素音效.*默认关/);
  const app = read('web/app.js');
  assert.match(app, /expression: 'engine\/expression\.js'/);
  assert.match(app, /PetApp\.expression/);
  const pet = read('web/engine/pet-engine.js');
  assert.match(pet, /audio\.handleVolumeKey\(kind, storage\)/);
  assert.match(pet, /directorTickCtx\.mood = townSnap/);
  assert.ok(pet.split('\n').length - 1 <= 7100, 'pet-engine ceiling held');
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /btn-pref-sfx/);
  assert.match(wardrobe, /像素音效: 关（默认）/);
  assert.match(wardrobe, /btn-pref-sfxvol/);
  const director = read('web/engine/action-director.js');
  assert.match(director, /auditActionTiming/);
  assert.match(director, /stepExpressionPose/);
});
