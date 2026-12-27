const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const AD = require(path.join(__dirname, '..', 'web', 'engine', 'action-director.js'));

function advance(director, totalSec, stepSec = 0.02, ctx = {}) {
  let t = 0;
  let pose = director.pose;
  while (t < totalSec - 1e-9) {
    const dt = Math.min(stepSec, totalSec - t);
    pose = director.tick(dt, ctx);
    t += dt;
  }
  return pose;
}

test('batch2 tool events: P2 start/loop/stop segments, continuous beat, reduced-motion, and quiet suppression without replay', () => {
  const events = [
    { name: 'tool.pomodoro.done', reaction: 'pomodoro-done', start: 0.35, loop: 1.6, stop: 0.3 },
    { name: 'tool.water.remind',  reaction: 'water-remind',  start: 0.28, loop: 1.8, stop: 0.3 },
    { name: 'tool.water.done',    reaction: 'water-done',    start: 0.16, loop: 0.95, stop: 0.2 },
    { name: 'tool.todo.done',     reaction: 'todo-done',     start: 0.12, loop: 0.72, stop: 0.18 }
  ];

  for (const ev of events) {
    const dir = AD.createActionDirector();
    const res = dir.emit(ev.name);
    assert.equal(res.accepted, true, `${ev.name} should be accepted`);
    assert.equal(res.sayAllowed, true);
    assert.equal(dir.getSlot('body').priority, AD.PRIORITIES.P2);
    assert.equal(dir.getSlot('body').phase, 'start');
    assert.equal(dir.needsFullFrame(), true);

    // Advance into start
    advance(dir, ev.start * 0.5, 0.02);
    assert.equal(dir.pose.reaction, ev.reaction);
    assert.equal(dir.pose.reactionPhase, 'start');
    if (dir.pose.squashHint) {
      assert.ok(dir.pose.squashHint.y <= 1.25, `${ev.name} squashHint.y must stay <= 1.25`);
    }

    // Advance into loop
    advance(dir, ev.start * 0.6 + 0.04, 0.02);
    assert.equal(dir.getSlot('body').phase, 'loop');
    assert.equal(dir.pose.reactionPhase, 'loop');
    assert.ok(dir.pose.reactionBeat >= 0 && dir.pose.reactionBeat <= 1, 'reactionBeat continuous in [0,1]');

    // Advance into stop
    advance(dir, ev.loop, 0.02);
    assert.equal(dir.getSlot('body').phase, 'stop');
    assert.equal(dir.pose.reactionPhase, 'stop');

    // Same-priority P2 event cannot interrupt stop phase
    const blocked = dir.emit('tool.todo.done');
    assert.equal(blocked.accepted, false);

    // Advance past stop -> idle, pose neutral, needsFullFrame drops once hat spring settles
    advance(dir, ev.stop + 0.8, 0.02);
    assert.equal(dir.getSlot('body').active, false);
    assert.equal(dir.pose.reaction, '');
    assert.equal(dir.needsFullFrame(), false);
  }

  // Quiet / drag / thunderbolt / pause suppress tool events with NO queued replay
  for (const [onEv, offEv] of [
    ['sys.quiet.on', 'sys.quiet.off'],
    ['pet.drag.start', 'pet.drag.end'],
    ['sys.thunderbolt.on', 'sys.thunderbolt.off'],
    ['sys.pause.on', 'sys.pause.off']
  ]) {
    const dir = AD.createActionDirector();
    dir.emit(onEv);
    const suppressed = dir.emit('tool.pomodoro.done');
    assert.equal(suppressed.accepted, false);
    assert.equal(suppressed.suppressed, true);
    assert.equal(suppressed.sayAllowed, false);

    dir.emit(offEv);
    advance(dir, 0.1, 0.02);
    // Must NOT replay the suppressed event!
    assert.equal(dir.pose.reaction, '');
    assert.equal(dir.getSlot('body').active, false);
  }
});

test('batch2 event cooldown coalescing, speech throttling, and loading start/end lifecycle', () => {
  const dir = AD.createActionDirector();

  // First todo.done accepted with speech allowed
  const r1 = dir.emit('tool.todo.done');
  assert.equal(r1.accepted, true);
  assert.equal(r1.sayAllowed, true);

  // Rapid repeat within cooldown (1.2s) coalesces without re-triggering speech
  advance(dir, 0.3, 0.02);
  const r2 = dir.emit('tool.todo.done');
  assert.equal(r2.accepted, false);
  assert.equal(r2.coalesced, true);
  assert.equal(r2.sayAllowed, false);

  // Advance past reaction cooldown (1.2s) & stop, but still inside speech cooldown (3.2s)
  advance(dir, 1.3, 0.02);
  const r3 = dir.emit('tool.todo.done');
  assert.equal(r3.accepted, true);
  assert.equal(r3.sayAllowed, false); // speech still throttled!

  // Advance past speech cooldown (> 3.2s since r1)
  advance(dir, 2.2, 0.02);
  const r4 = dir.emit('tool.todo.done');
  assert.equal(r4.accepted, true);
  assert.equal(r4.sayAllowed, true);

  // Loading start/end lifecycle: stays in loop until explicit pet.loading.end
  const dir2 = AD.createActionDirector();
  const l1 = dir2.emit('pet.loading.start');
  assert.equal(l1.accepted, true);
  advance(dir2, 2.5, 0.05);
  assert.equal(dir2.pose.reaction, 'loading');
  assert.equal(dir2.getSlot('body').phase, 'loop');

  // Repeat start coalesces cleanly
  const lRepeat = dir2.emit('pet.loading.start');
  assert.equal(lRepeat.accepted, true);
  assert.equal(lRepeat.coalesced, true);

  // End enters stop then clears to idle
  const lEnd = dir2.emit('pet.loading.end');
  assert.equal(lEnd.accepted, true);
  assert.equal(dir2.getSlot('body').phase, 'stop');
  advance(dir2, 0.25, 0.02);
  assert.equal(dir2.pose.reaction, '');
  assert.equal(dir2.getSlot('body').active, false);
});

test('batch2 nap transition: entering -> sleeping (5fps ready) -> poke wake -> waking -> awake', () => {
  const dir = AD.createActionDirector();

  const s = dir.emit('pet.nap.start');
  assert.equal(s.accepted, true);
  assert.equal(s.napPhase, 'entering');
  assert.equal(dir.needsFullFrame(), true);

  // Mid-entering transition
  advance(dir, 0.3, 0.02);
  assert.equal(dir.pose.napPhase, 'entering');
  assert.ok(dir.pose.napProgress >= 0.5);
  assert.equal(dir.pose.hatMode, 'pillow');

  // Settles into sleeping -> needsFullFrame drops to false (5fps throttling preserved)
  advance(dir, 0.4, 0.02);
  assert.equal(dir.pose.napPhase, 'sleeping');
  assert.equal(dir.pose.napProgress, 1);
  assert.equal(dir.pose.hatMode, 'pillow');
  assert.equal(dir.pose.tailMood, 'sleepy');
  assert.equal(dir.needsFullFrame(), false);

  // Poking while sleeping wakes via smooth 'waking' transition (NOT instant awake!)
  const pokeRes = dir.emit('pet.poke');
  assert.equal(pokeRes.accepted, true);
  assert.equal(pokeRes.wokeFromNap, true);
  assert.equal(dir.getDebugState().napPhase, 'waking');
  assert.equal(dir.needsFullFrame(), true);

  advance(dir, 0.15, 0.02);
  assert.equal(dir.pose.napPhase, 'waking');
  assert.equal(dir.pose.hatMode, 'normal');

  // After wakeDur (0.6s) + spring settle -> cleanly awake & needsFullFrame drops back to false
  advance(dir, 0.9, 0.02);
  assert.equal(dir.pose.napPhase, 'awake');
  assert.equal(dir.pose.napProgress, 0);
  assert.equal(dir.needsFullFrame(), false);

  // P0 drag immediately clears nap without sticking
  dir.emit('pet.nap.start');
  advance(dir, 0.6, 0.02);
  assert.equal(dir.pose.napPhase, 'sleeping');
  dir.emit('pet.drag.start');
  assert.equal(dir.getDebugState().napPhase, 'awake');
  dir.emit('pet.drag.end');
  advance(dir, 0.05, 0.02);
  assert.equal(dir.pose.napPhase, 'awake');
});

test('batch2 idle variant pool: >=5 variants, time-of-day weights, anti-repeat, pacing & P1 interrupt', () => {
  assert.ok(AD.IDLE_VARIANTS.length >= 5);
  for (const req of ['sky', 'scratch', 'yawn', 'tailPlay', 'countStars']) {
    assert.ok(AD.IDLE_VARIANTS.includes(req), `missing idle variant ${req}`);
  }

  // Time-of-day weights: countStars is 0 during daytime, high at night
  for (const dayH of [8, 12, 15, 19]) {
    assert.equal(AD.getIdleVariantWeight('countStars', dayH), 0);
  }
  for (const nightH of [22, 0, 2, 4]) {
    assert.ok(AD.getIdleVariantWeight('countStars', nightH) > 2.5);
  }
  // Yawn has higher weight early morning & late night than midday
  assert.ok(AD.getIdleVariantWeight('yawn', 6) > AD.getIdleVariantWeight('yawn', 14));
  assert.ok(AD.getIdleVariantWeight('yawn', 23) > AD.getIdleVariantWeight('yawn', 14));

  // Daytime selection NEVER picks countStars across full rng sweep
  for (let i = 0; i < 100; i++) {
    const v = AD.pickIdleVariant({ hour: 13, lastVariant: '', rng: () => i / 100 });
    assert.notEqual(v, 'countStars');
  }

  // Nighttime selection DOES pick countStars for high rng bucket
  const nightSeen = new Set();
  for (let i = 0; i < 100; i++) {
    nightSeen.add(AD.pickIdleVariant({ hour: 23, lastVariant: '', rng: () => i / 100 }));
  }
  assert.ok(nightSeen.has('countStars'));

  // Anti-repeat: never picks lastVariant back-to-back across rng sweep
  for (const prev of AD.IDLE_VARIANTS) {
    for (let i = 0; i < 20; i++) {
      const picked = AD.pickIdleVariant({ hour: 23, lastVariant: prev, rng: () => i / 20 });
      assert.notEqual(picked, prev, `repeated ${prev} back-to-back`);
    }
  }

  // Pacing: requires minIdleSec and enforces cooldown; P1 cleanly interrupts
  const dir = AD.createActionDirector();
  assert.equal(dir.tryTriggerIdleVariant({ idleSec: 2.0, hour: 14, rng: () => 0.1 }).accepted, false);

  const v1 = dir.tryTriggerIdleVariant({ idleSec: 6.0, hour: 23, rng: () => 0.9 });
  assert.equal(v1.accepted, true);
  assert.equal(dir.getSlot('body').priority, AD.PRIORITIES.P3);
  advance(dir, 0.35, 0.02);
  assert.equal(dir.pose.idleVariant, v1.variant);

  // Cooldown prevents immediate re-trigger after finishing or interrupting
  const poke = dir.emit('pet.poke');
  assert.equal(poke.accepted, true);
  assert.equal(dir.getSlot('body').id, 'tap-body');
  advance(dir, 0.4, 0.02);
  assert.equal(dir.pose.idleVariant, ''); // cleanly cleared on P1 interrupt!
  assert.equal(dir.tryTriggerIdleVariant({ idleSec: 10.0, hour: 23, rng: () => 0.2 }).accepted, false); // still in cooldown

  // After cooldown elapses (10s), triggers a different variant (anti-repeat)
  advance(dir, 10.2, 0.1);
  const v2 = dir.tryTriggerIdleVariant({ idleSec: 12.0, hour: 23, rng: () => 0.9 });
  assert.equal(v2.accepted, true);
  assert.notEqual(v2.variant, v1.variant);
});

test('batch2 appendage physics: hat pop spring on brake/land & tail emotion state machine + chain lag', () => {
  // 1. Hat pop spring: negative upward pop, capped, reduced-motion dampened, settles to 0
  const dir = AD.createActionDirector();
  const imp = dir.emit('pet.hat.impulse', { strength: 1.0, reducedMotion: false });
  assert.equal(imp.accepted, true);
  assert.equal(dir.needsFullFrame(), true);

  let minPop = 0;
  for (let i = 0; i < 30; i++) {
    dir.tick(0.016, { reducedMotion: false });
    assert.ok(Number.isFinite(dir.pose.hatPopY) && dir.pose.hatPopY <= 1, 'hatPopY continuous');
    if (dir.pose.hatPopY < minPop) minPop = dir.pose.hatPopY;
  }
  assert.ok(minPop <= -1 && minPop >= -dir.config.hatPopMaxPx, `unexpected minPop ${minPop}`);

  advance(dir, 1.0, 0.02);
  assert.equal(dir.pose.hatPopY, 0);
  assert.equal(dir.needsFullFrame(), false);

  // Reduced-motion caps hatPopY tighter
  const dirRm = AD.createActionDirector();
  dirRm.emit('pet.hat.impulse', { strength: 1.0, reducedMotion: true });
  let minPopRm = 0;
  for (let i = 0; i < 30; i++) {
    dirRm.tick(0.016, { reducedMotion: true });
    if (dirRm.pose.hatPopY < minPopRm) minPopRm = dirRm.pose.hatPopY;
  }
  assert.ok(minPopRm >= -dirRm.config.hatPopMaxPxReduced);

  // 2. Tail emotion state machine deterministic priority
  assert.equal(AD.resolveTailMood({ lifted: true, reaction: 'pomodoro-done' }), 'tucked');
  assert.equal(AD.resolveTailMood({ annoyed: 0.5, petState: 'petted' }), 'tucked');
  assert.equal(AD.resolveTailMood({ dragging: true }), 'tucked');
  assert.equal(AD.resolveTailMood({ reaction: 'pomodoro-done' }), 'happy');
  assert.equal(AD.resolveTailMood({ petState: 'petted' }), 'happy');
  assert.equal(AD.resolveTailMood({ petState: 'eat' }), 'happy');
  assert.equal(AD.resolveTailMood({ idleVariant: 'tailPlay' }), 'playful');
  assert.equal(AD.resolveTailMood({ gazeActive: true }), 'curious');
  assert.equal(AD.resolveTailMood({ idleVariant: 'sky' }), 'curious');
  assert.equal(AD.resolveTailMood({ reaction: 'loading' }), 'curious');
  assert.equal(AD.resolveTailMood({ napPhase: 'sleeping' }), 'sleepy');
  assert.equal(AD.resolveTailMood({}), 'neutral');

  // Reduced-motion dampens tail parameters
  const happyNorm = AD.getTailMoodParams('happy', false);
  const happyRm = AD.getTailMoodParams('happy', true);
  assert.ok(happyRm.amp < happyNorm.amp && happyRm.freq < happyNorm.freq);

  const curiousNorm = AD.getTailMoodParams('curious', false);
  assert.ok(curiousNorm.tipHookY < 0);

  const tuckedNorm = AD.getTailMoodParams('tucked', false);
  assert.ok(tuckedNorm.droopY > 0 && tuckedNorm.tuckX > 0);

  // 3. Chain lag: stepTailChain propagates root displacement to mid then tip with lag
  const chain = { y0: 0, v0: 0, y1: 0, v1: 0, y2: 0, v2: 0 };
  AD.stepTailChain(chain, 2.5, 0, 0.02, 0);
  assert.ok(chain.y0 > chain.y1 && chain.y1 >= chain.y2, 'chain must lag root -> mid -> tip');

  // Integration check in director: gaze triggers curious hook, lift triggers tucked
  const dirTail = AD.createActionDirector();
  dirTail.emit('cursor.near', { dx: 120, dy: -40 });
  advance(dirTail, 0.25, 0.02);
  assert.equal(dirTail.pose.tailMood, 'curious');
  assert.ok(dirTail.pose.tailTipHook < 0);

  dirTail.emit('pet.longpress.start');
  advance(dirTail, 0.25, 0.02);
  assert.equal(dirTail.pose.tailMood, 'tucked');
  assert.ok(dirTail.pose.tailTuck > 0);
});

test('batch2 cowboy-panda defensive draw: all reactions, idle variants, nap pillow, tail chain & wardrobe combos', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'web', 'characters', 'cowboy-panda.js'), 'utf8');
  let registered = null;
  const sandbox = {
    window: { PetApp: { characters: { register(def) { registered = def; } } } },
    Math, Object, Boolean, Number
  };
  vm.runInNewContext(code, sandbox);
  assert.ok(registered && typeof registered.draw === 'function');

  const fakeCtx = {
    fillStyle: '',
    fillRect(x, y, w, h) {
      assert.ok(Number.isInteger(x * 4) && Number.isInteger(y * 4), `rect off quarter-grid (${x},${y})`);
      assert.ok(x >= -4 && y >= -4 && x <= 44 && y <= 44, `rect out of sprite bounds (${x},${y})`);
      assert.ok(Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0);
    }
  };

  const wardrobeCombos = [
    {},
    { sunglasses: true },
    { santaHat: true, blueScarf: true },
    { sunglasses: true, santaHat: true }
  ];

  const poseCases = [
    null, // missing pose fallback
    { reaction: 'pomodoro-done', reactionPhase: 'start', reactionBeat: 0.5, tailSeg0Y: -1, tailSeg1Y: 0, tailSeg2Y: 1, tailTipHook: -1, tailTuck: 0 },
    { reaction: 'pomodoro-done', reactionPhase: 'loop', reactionBeat: 1, hatPopY: -2, tailSeg0Y: -2, tailSeg1Y: -1, tailSeg2Y: 0, tailTipHook: -1, tailTuck: 0 },
    { reaction: 'water-remind', reactionPhase: 'loop', reactionBeat: 1, tailSeg0Y: 0, tailSeg1Y: 0, tailSeg2Y: -1, tailTipHook: -2, tailTuck: 0 },
    { reaction: 'water-done', reactionPhase: 'loop', reactionBeat: 0.5 },
    { reaction: 'todo-done', reactionPhase: 'loop', reactionBeat: 1 },
    { reaction: 'loading', reactionPhase: 'loop', reactionBeat: 0.5, headTilt: 1 },
    { idleVariant: 'sky', idlePhase: 'loop', idleBeat: 0.5, gazeY: -1, tailSeg0Y: 0, tailSeg1Y: 0, tailSeg2Y: -1, tailTipHook: -2, tailTuck: 0 },
    { idleVariant: 'scratch', idlePhase: 'loop', idleBeat: 1 },
    { idleVariant: 'yawn', idlePhase: 'loop', idleBeat: 1 },
    { idleVariant: 'tailPlay', idlePhase: 'loop', idleBeat: 1, gazeX: -1, gazeY: 0.5 },
    { idleVariant: 'countStars', idlePhase: 'loop', idleBeat: 0.5, gazeX: 0.5, gazeY: -1 },
    { napPhase: 'entering', napProgress: 0.5, hatMode: 'pillow', tailSeg0Y: 1, tailSeg1Y: 2, tailSeg2Y: 2, tailTuck: 1 },
    { napPhase: 'sleeping', napProgress: 1, hatMode: 'pillow', tailSeg0Y: 2, tailSeg1Y: 2, tailSeg2Y: 2, tailTuck: 1 },
    { napPhase: 'waking', napProgress: 0.5, hatMode: 'normal', hatPopY: -1, hatOffsetX: 1 }
  ];

  for (const acc of wardrobeCombos) {
    for (const pose of poseCases) {
      for (const reducedMotion of [false, true]) {
        registered.draw(fakeCtx, {
          animTime: 1.25,
          state: (pose && (pose.napPhase === 'sleeping' || pose.napPhase === 'entering')) ? 'nap' : 'idle',
          dir: -1,
          isBlinking: false,
          hatLagY: 0,
          targetFood: null,
          pose
        }, { accessories: acc, isFocus: false, reducedMotion });
      }
    }
  }
});

test('batch2 tool hooks & particle cap 120: todo uncheck does not emit; pomodoro/water preserve notify', () => {
  // 1. Verify todo.js emits tool.todo.done ONLY on check, never on uncheck
  const todoCode = fs.readFileSync(path.join(__dirname, '..', 'web', 'tools', 'todo.js'), 'utf8');
  let todoDef = null;
  const todoSandbox = {
    window: { PetApp: { tools: { register(def) { todoDef = def; } } } },
    document: {
      createDocumentFragment() {
        return { children: [], appendChild(c) { this.children.push(c); } };
      },
      createElement(tag) {
        const el = {
          tagName: tag.toUpperCase(),
          className: '',
          style: {},
          dataset: {},
          textContent: '',
          checked: false,
          children: [],
          listeners: {},
          classList: { toggle() {} },
          append(...args) { this.children.push(...args); },
          appendChild(c) { this.children.push(c); },
          addEventListener(ev, fn) { this.listeners[ev] = fn; },
          click() { if (this.listeners.click) this.listeners.click(); }
        };
        return el;
      }
    },
    Date, Array, Set, Boolean, String, Number
  };
  vm.runInNewContext(todoCode, todoSandbox);
  assert.ok(todoDef && typeof todoDef.mount === 'function');

  const emitted = [];
  const fakeList = { textContent: '', children: [], appendChild(frag) { this.children = frag.children || [frag]; } };
  const fakeContainer = {
    innerHTML: '',
    querySelector(sel) {
      if (sel === '#todo-input') return { value: '', addEventListener() {} };
      if (sel === '#btn-todo-add') return { addEventListener() {} };
      if (sel === '#todo-list') return fakeList;
      return null;
    }
  };
  const fakeApi = {
    storage: {
      get() { return [{ id: 't1', text: '写测试', done: false }]; },
      set() {}
    },
    audio: { happy() {}, pop() {} },
    say() {},
    spawnParticles() {},
    emitEvent(name, payload) { emitted.push({ name, payload }); }
  };
  todoDef.mount(fakeContainer, fakeApi);

  const li = fakeList.children[0];
  const cb = li.children[0];
  // Check -> emits tool.todo.done
  cb.checked = true;
  cb.listeners.change();
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].name, 'tool.todo.done');

  // Uncheck -> MUST NOT emit
  cb.checked = false;
  cb.listeners.change();
  assert.equal(emitted.length, 1);

  // 2. Verify pomodoro.js & water.js preserve api.notify alongside emitEvent
  const pomoSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'tools', 'pomodoro.js'), 'utf8');
  assert.ok(pomoSrc.includes("api.emitEvent('tool.pomodoro.done'"));
  assert.ok(pomoSrc.includes("api.notify('专注时间到！'"));

  const waterSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'tools', 'water.js'), 'utf8');
  assert.ok(waterSrc.includes("api.emitEvent('tool.water.remind'"));
  assert.ok(waterSrc.includes("api.emitEvent('tool.water.done'"));
  assert.ok(waterSrc.includes("api.notify('该喝水啦'"));

  // 3. Verify pet-engine enforces MAX_PARTICLES = 120 across all new particle types
  const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'engine', 'pet-engine.js'), 'utf8');
  // R10: cap value moved to perf-budget.js (single source, still 120).
  assert.ok(engineSrc.includes('const MAX_PARTICLES = perfBudget.PARTICLE_CAPS.fx;'));
  assert.equal(require('../web/engine/perf-budget.js').PARTICLE_CAPS.fx, 120);
  assert.ok(engineSrc.includes('const overflow = particles.length + addCount - MAX_PARTICLES;'));
});

test('batch2 audit regressions: quietMode mid-nap settle, lift clears P2 fx, non-idle clears P3 variant, canTryIdleVariant guard', () => {
  // 1. Quiet mode turned on mid-entering settles nap to sleeping; manual nap/wake in quiet mode never freezes
  const dir1 = AD.createActionDirector();
  dir1.emit('pet.nap.start');
  advance(dir1, 0.2, 0.02);
  assert.equal(dir1.pose.napPhase, 'entering');
  dir1.emit('sys.quiet.on');
  assert.equal(dir1.getDebugState().napPhase, 'sleeping');
  assert.equal(dir1.pose.napPhase, 'sleeping');
  assert.equal(dir1.needsFullFrame(), false);

  dir1.emit('pet.nap.wake');
  assert.equal(dir1.getDebugState().napPhase, 'awake');
  dir1.emit('pet.nap.start');
  assert.equal(dir1.getDebugState().napPhase, 'sleeping');

  // 2. Lift clears P2 fx layer cleanly so no dangling fx slot keeps needsFullFrame pinned
  const dir2 = AD.createActionDirector();
  dir2.emit('tool.pomodoro.done');
  assert.equal(dir2.getSlot('fx').active, true);
  dir2.emit('pet.longpress.start');
  assert.equal(dir2.getSlot('fx').active, false);

  // 3. Switching petState away from 'idle' (e.g. eat/walk/petted) clears active P3 idle variant cleanly
  const dir3 = AD.createActionDirector();
  assert.equal(dir3.canTryIdleVariant(6.0), true);
  const v = dir3.tryTriggerIdleVariant({ idleSec: 6.0, hour: 14, rng: () => 0.1 });
  assert.equal(v.accepted, true);
  assert.equal(dir3.canTryIdleVariant(6.0), false); // blocked by cooldown & active slot
  advance(dir3, 0.2, 0.02, { petState: 'idle' });
  assert.equal(dir3.pose.idleVariant, v.variant);

  dir3.tick(0.02, { petState: 'eat' });
  assert.equal(dir3.pose.idleVariant, '');
  assert.equal(dir3.getSlot('body').active, false);
});


test('batch2 PM audit regressions: tool event wakes via waking transition, loading suppressed while sleeping, nap start stops loading', () => {
  // 1. Tool event while sleeping: reaction accepted AND nap goes through
  //    'waking' (not instantly cleared), then settles to awake.
  const dir1 = AD.createActionDirector();
  dir1.emit('pet.nap.start');
  advance(dir1, 0.7, 0.02);
  assert.equal(dir1.pose.napPhase, 'sleeping');
  const res = dir1.emit('tool.water.remind');
  assert.equal(res.accepted, true);
  assert.equal(dir1.getDebugState().napPhase, 'waking');
  advance(dir1, 0.2, 0.02);
  assert.equal(dir1.pose.napPhase, 'waking');
  assert.equal(dir1.pose.reaction, 'water-remind');
  advance(dir1, 0.6, 0.02);
  assert.equal(dir1.pose.napPhase, 'awake');

  // 2. Loading start while sleeping is suppressed; matching end no-ops.
  const dir2 = AD.createActionDirector();
  dir2.emit('pet.nap.start');
  advance(dir2, 0.7, 0.02);
  assert.equal(dir2.pose.napPhase, 'sleeping');
  const load = dir2.emit('pet.loading.start');
  assert.equal(load.accepted, false);
  assert.equal(load.suppressed, true);
  assert.equal(dir2.pose.reaction, '');
  dir2.emit('pet.loading.end');
  assert.equal(dir2.pose.reaction, '');

  // 3. Going to sleep stops an active loading spinner.
  const dir3 = AD.createActionDirector();
  assert.equal(dir3.emit('pet.loading.start').accepted, true);
  advance(dir3, 0.3, 0.02);
  assert.equal(dir3.pose.reaction, 'loading');
  dir3.emit('pet.nap.start');
  advance(dir3, 1.2, 0.02);
  assert.equal(dir3.pose.napPhase, 'sleeping');
  assert.equal(dir3.pose.reaction, '');
  assert.equal(dir3.getSlot('body').active, false);
});
