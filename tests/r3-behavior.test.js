// R3: data-driven behavior system — condition DSL, behavior engine
// (three-level cooldown / recency-penalty pick / dialogue anti-repeat),
// validator (R8 pack reuse), dialogue-pool integrity, host wiring.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const DSL = require('../web/engine/condition-dsl.js');
const BE = require('../web/engine/behavior-engine.js');
const V = require('../web/engine/behavior-validator.js');
const BEHAVIORS = require('../web/data/behaviors-base.js');
const DIALOGUES = require('../web/data/dialogue-pools.js');
const root = path.join(__dirname, '..');

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
function snap(over) {
  return Object.assign({
    petId: 'tuanzi', hour: 10, minute: 30, weekday: 6, focus: false,
    quiet: false, energy: 60, mood: 60, petState: 'idle', edge: 'none',
    idleMs: 20000, awayHours: 0, combo: 0, weather: 'unknown',
    activePriority: null, event: {}
  }, over || {});
}
const T0 = new Date(2026, 11, 26, 10, 30, 0).getTime();
function engine(over) {
  return BE.createBehaviorEngine(Object.assign({
    behaviors: BEHAVIORS, dialoguePacks: DIALOGUES.packs, rng: seededRng(42)
  }, over || {}));
}
function rule(over) {
  return Object.assign({
    id: 'idle.a', trigger: { type: 'idle' }, category: 'idle_motion',
    priority: 'P3', weight: 100, cooldownMs: 1000, actionRef: 'idle:sky',
    interrupt: { interruptibleBy: 'higher_only', onInterrupt: 'abort' }
  }, over || {});
}

test('r3 dsl: operators, period map, nested logic', () => {
  const s = snap({ hour: 15, mood: 70 });
  assert.equal(DSL.evaluate({ field: 'time.hour', op: 'eq', value: 15 }, s), true);
  assert.equal(DSL.evaluate({ field: 'time.hour', op: 'neq', value: 15 }, s), false);
  assert.equal(DSL.evaluate({ field: 'pet.mood', op: 'gt', value: 60 }, s), true);
  assert.equal(DSL.evaluate({ field: 'pet.mood', op: 'gte', value: 70 }, s), true);
  assert.equal(DSL.evaluate({ field: 'pet.mood', op: 'lt', value: 70 }, s), false);
  assert.equal(DSL.evaluate({ field: 'pet.mood', op: 'lte', value: 70 }, s), true);
  assert.equal(DSL.evaluate({ field: 'time.period', op: 'in', value: ['morning', 'afternoon'] }, s), true);
  assert.equal(DSL.evaluate({ field: 'time.period', op: 'not_in', value: ['morning'] }, s), true);
  assert.equal(DSL.evaluate({ field: 'time.hour', op: 'between', value: [15, 15] }, s), true);
  assert.equal(DSL.evaluate({ field: 'time.hour', op: 'between', value: [16, 18] }, s), false);
  assert.equal(DSL.evaluate(null, s), true);
  const nested = { all: [
    { any: [{ field: 'time.weekday', op: 'eq', value: 1 }, { field: 'time.hour', op: 'gte', value: 12 }] },
    { not: { field: 'mode.focus', op: 'eq', value: true } }
  ] };
  assert.equal(DSL.evaluate(nested, s), true);
  assert.equal(DSL.evaluate(nested, snap({ hour: 15, focus: true })), false);
  const periods = new Set();
  for (let h = 0; h < 24; h++) periods.add(DSL.periodForHour(h));
  assert.deepEqual([...periods].sort(),
    ['afternoon', 'dawn', 'dusk', 'late_night', 'morning', 'night']);
  assert.equal(DSL.periodForHour(6), 'dawn');
  assert.equal(DSL.periodForHour(23), 'late_night');
  assert.equal(DSL.periodForHour(5), 'late_night');
  // R4 fields default to neutral 60 before the three-state system lands
  assert.equal(DSL.evaluate({ field: 'pet.energy', op: 'eq', value: 60 }, {}), true);
});

test('r3 dsl: hostile conditions fail closed, never throw, no pollution', () => {
  const bad = [
    { field: '__proto__', op: 'eq', value: 1 },
    { field: 'constructor.prototype', op: 'eq', value: 1 },
    { field: 'time.hour', op: 'between', value: 'nope' },
    { field: 'time.hour', op: 'in', value: Array.from({ length: 13 }, (_, i) => i) },
    { all: [] },
    { field: 'nope.field', op: 'eq', value: 1 },
    { field: 'time.hour', op: 'regex', value: '.*' },
    'string-node', 42, { wat: 1 }
  ];
  for (const node of bad) {
    assert.equal(DSL.evaluate(node, snap()), false, JSON.stringify(node));
    assert.ok(DSL.validateCondition(node).length > 0, JSON.stringify(node));
  }
  let deep = { field: 'time.hour', op: 'eq', value: 10 };
  for (let i = 0; i < 5; i++) deep = { not: deep };
  assert.equal(DSL.evaluate(deep, snap()), false);
  assert.ok(DSL.validateCondition(deep).some((e) => e.code === 'DEPTH'));
  // type mismatch evaluates false even though the node is well-formed
  assert.equal(DSL.evaluate({ field: 'time.hour', op: 'eq', value: '10' }, snap()), false);
  assert.equal({}.polluted, undefined);
  const src = fs.readFileSync(path.join(root, 'web/engine/condition-dsl.js'), 'utf8');
  assert.ok(!/(^|[^\w.])eval\s*\(|new Function\s*\(/.test(src), 'no eval / Function');
});

test('r3 engine: recency penalty forbids adjacent repeats', () => {
  const a = rule({ id: 'idle.a' });
  const b = rule({ id: 'idle.b', actionRef: 'idle:yawn' });
  assert.equal(BE.effectiveWeight(a, ['idle.a', 'idle.b'], [a, b]), 0);
  assert.ok(BE.effectiveWeight(a, ['idle.b', 'idle.a'], [a, b]) < 100);
  assert.equal(BE.effectiveWeight(a, [], [a, b]), 100);
  const eng = BE.createBehaviorEngine({
    behaviors: [a, b], dialoguePacks: {}, rng: seededRng(7),
    config: { autonomousIntervalMs: 1000 }
  });
  let prev = '';
  for (let i = 0; i < 20; i++) {
    const d = eng.tick(snap(), T0 + i * 30000);
    assert.ok(d, 'tick ' + i);
    assert.notEqual(d.behaviorId, prev, 'adjacent repeat at ' + i);
    prev = d.behaviorId;
  }
});

test('r3 engine: three-level cooldowns (behavior / category / speech)', () => {
  const talk = {
    tuanzi: { petId: 'tuanzi', scenes: { idle_chatter: [
      { id: 'l1', text: '第一句台词。', dailyCap: 5 },
      { id: 'l2', text: '第二句台词。', dailyCap: 5 },
      { id: 'l3', text: '第三句台词。', dailyCap: 5 }
    ] } }
  };
  const a = rule({ id: 'idle.a', cooldownMs: 60000, dialoguePool: 'idle_chatter', speechChance: 1 });
  const b = rule({ id: 'idle.b', cooldownMs: 1000, actionRef: 'idle:yawn', dialoguePool: 'idle_chatter', speechChance: 1 });
  const eng = BE.createBehaviorEngine({
    behaviors: [a, b], dialoguePacks: talk, rng: seededRng(3),
    config: { autonomousIntervalMs: 1000 }
  });
  const d1 = eng.tick(snap(), T0);
  assert.ok(d1 && d1.speech, 'first tick speaks');
  // L2 category cooldown (idle_motion 10s) blocks the sibling at +5s
  assert.equal(eng.tick(snap(), T0 + 5000), null);
  // At +11s a motion may play but L3 idle-speech throttle (45s) mutes it
  const d2 = eng.tick(snap(), T0 + 11000);
  assert.ok(d2, 'motion after category cooldown');
  assert.equal(d2.speech, null, 'speech throttled at 11s');
  // L1: whichever fired first stays on its own cooldown
  const d3 = eng.tick(snap(), T0 + 46000);
  assert.ok(d3 && d3.speech, 'speech back after 45s throttle');
  assert.notEqual(d3.speech.lineId, d1.speech.lineId, 'no line repeat');
});

test('r3 engine: quiet hard gate and focus policy cannot be bypassed', () => {
  const eng = engine();
  assert.equal(eng.dispatchEvent('tool.water.remind', { waterCount: 1 }, snap({ quiet: true }), T0), null);
  const quietPet = eng.dispatchInteraction('pet', {}, snap({ quiet: true }), T0);
  assert.ok(!quietPet || quietPet.speech === null, 'quiet interaction is silent');
  const quietTick = engine().tick(snap({ quiet: true }), T0);
  assert.ok(!quietTick || quietTick.speech === null, 'quiet tick never speaks');
  // Focus: idle motion blocked, focus companion allowed after 15 min
  const fEng = engine();
  const early = fEng.tick(snap({ focus: true, event: { focusElapsedMin: 5 } }), T0);
  assert.equal(early, null, 'nothing interrupts early focus');
  let spoke = null;
  for (let i = 0; i < 6 && !spoke; i++) {
    const d = fEng.tick(snap({ focus: true, event: { focusElapsedMin: 20 } }), T0 + i * 901000);
    if (d && d.speech) spoke = d;
  }
  assert.ok(spoke && spoke.behaviorId === 'idle.focus_companion', 'focus companion line');
  const done = engine().dispatchEvent('tool.pomodoro.done',
    { durationMin: 25 }, snap({ focus: true }), T0);
  assert.ok(done && done.speech, 'pomodoro done speaks in focus');
});

test('r3 engine: defer_once queues P2 behind P1, expires after 8s', () => {
  const eng = engine();
  const blocked = eng.dispatchEvent('tool.pomodoro.done', { durationMin: 25 },
    snap({ activePriority: 'P1' }), T0);
  assert.equal(blocked, null, 'deferred, not played over pickup');
  const flushed = eng.tick(snap(), T0 + 3000);
  assert.ok(flushed && flushed.behaviorId === 'evt.pomodoro.done', 'flushed on tick');
  const eng2 = engine();
  eng2.dispatchEvent('tool.pomodoro.done', { durationMin: 25 },
    snap({ activePriority: 'P1' }), T0);
  const late = eng2.tick(snap(), T0 + 9000);
  assert.ok(!late || late.behaviorId !== 'evt.pomodoro.done', 'expired defer dropped');
});

test('r3 engine: dialogue daily cap exhausts to silence, rollover restores', () => {
  const packs = { tuanzi: { petId: 'tuanzi', scenes: { todo_done: [
    { id: 't1', text: '搞定一件。', dailyCap: 1 },
    { id: 't2', text: '又搞定一件。', dailyCap: 1 }
  ] } } };
  const eng = BE.createBehaviorEngine({
    behaviors: BEHAVIORS, dialoguePacks: packs, rng: seededRng(9)
  });
  const s1 = eng.dispatchEvent('tool.todo.done', { todoDoneToday: 1 }, snap(), T0);
  const s2 = eng.dispatchEvent('tool.todo.done', { todoDoneToday: 2 }, snap(), T0 + 5000);
  const s3 = eng.dispatchEvent('tool.todo.done', { todoDoneToday: 3 }, snap(), T0 + 10000);
  assert.ok(s1.speech && s2.speech && s1.speech.lineId !== s2.speech.lineId);
  assert.ok(s3 && s3.speech === null, 'cap exhausted: action, no repeat line');
  const nextDay = T0 + 24 * 3600000;
  const s4 = eng.dispatchEvent('tool.todo.done', { todoDoneToday: 1 }, snap(), nextDay);
  assert.ok(s4 && s4.speech, 'next local day restores lines');
  const persisted = eng.exportPersistedState(nextDay);
  assert.ok(JSON.stringify(persisted).length < 4096, 'persisted state < 4KB');
});

test('r3 engine: chime dedupe, poke combo segments, voice separation', () => {
  const chime = rule({
    id: 'time.chime', trigger: { type: 'time', minute: 0 },
    category: 'time_chime', priority: 'P2', cooldownMs: 1000
  });
  const eng = BE.createBehaviorEngine({
    behaviors: [chime], dialoguePacks: {}, rng: seededRng(1),
    config: { autonomousIntervalMs: 0 }
  });
  const at = (min, sec) => new Date(2026, 11, 26, 15, min, sec).getTime();
  assert.ok(eng.tick(snap({ hour: 15, minute: 0 }), at(0, 22)), 'sleep-wake still chimes once');
  assert.equal(eng.tick(snap({ hour: 15, minute: 0 }), at(0, 24)), null, 'no double chime');
  const poke1 = engine().dispatchInteraction('poke', { combo: 1 }, snap({ combo: 1 }), T0);
  const poke6 = engine().dispatchInteraction('poke', { combo: 6 }, snap({ combo: 6 }), T0);
  assert.equal(poke1.behaviorId, 'int.poke_light');
  assert.equal(poke6.behaviorId, 'int.poke_combo');
  assert.equal(poke6.tailMood, 'tucked');
  const juzi = engine().dispatchEvent('tool.todo.done', { todoDoneToday: 1 },
    snap({ petId: 'juzi' }), T0);
  assert.ok(juzi.speech.lineId.startsWith('jz_'), 'juzi voice only');
  const neutral = engine().dispatchEvent('tool.todo.done', { todoDoneToday: 1 },
    snap({ petId: 'pack:custom_png' }), T0);
  assert.ok(neutral.speech.lineId.startsWith('nt_'), 'imported PNG gets neutral voice');
});

test('r3 validator: builtin assets clean, hostile pack rejected', () => {
  // R9: builtin pools = core dialogue scenes + seasonal/holiday scenes.
  const SEASON_DIALOGUES = require(path.join(root, 'web/data/season-dialogue.js'));
  const pools = new Set([
    ...Object.keys(DIALOGUES.packs.tuanzi.scenes),
    ...Object.keys(SEASON_DIALOGUES.packs.tuanzi.scenes)
  ]);
  const rb = V.validateBehaviors(BEHAVIORS, {
    mode: 'builtin', knownActions: V.KNOWN_ACTION_REFS, knownPools: pools
  });
  assert.equal(rb.valid, true, JSON.stringify(rb.errors));
  assert.deepEqual(rb.warnings, []);
  for (const voice of ['tuanzi', 'juzi', 'neutral']) {
    const rd = V.validateDialogues(DIALOGUES.packs[voice]);
    assert.equal(rd.valid, true, voice + ' ' + JSON.stringify(rd.errors));
  }
  const hostile = V.validatePack({
    manifest: { packId: 'evil_pack', schemaVersion: '1.0' },
    behaviors: { schemaVersion: '1.0', packId: 'evil_pack', behaviors: [{
      id: 'x.hijack', trigger: { type: 'idle' }, category: 'idle_talk',
      priority: 'P0', weight: 10, cooldownMs: 5000, actionRef: 'idle:sky',
      conditions: { field: '__proto__', op: 'eq', value: 1 },
      interrupt: { interruptibleBy: 'higher_only', onInterrupt: 'abort' }
    }] },
    dialogues: { schemaVersion: '1.0', petId: 'evil_pack', scenes: {
      idle_chatter: [{ id: 'e1', text: '<script>alert(1)</script>', dailyCap: 1 }]
    } }
  }, { knownActions: V.KNOWN_ACTION_REFS, builtinPools: pools });
  assert.equal(hostile.valid, false);
  const codes = hostile.errors.map((e) => e.code);
  assert.ok(codes.includes('PRIVILEGED_PRIORITY'), codes.join(','));
  assert.ok(codes.includes('XSS'), codes.join(','));
  const dup = V.validateDialogues({ schemaVersion: '1.0', petId: 'x', scenes: {
    idle_chatter: [
      { id: 'a1', text: '同一句话。', dailyCap: 1 },
      { id: 'a2', text: '同一句话！', dailyCap: 1 },
      { id: 'a3', text: '你这个懒鬼要扣分了。', dailyCap: 1 }
    ] } });
  assert.ok(dup.errors.some((e) => e.code === 'DUP_LINE'));
  assert.ok(dup.warnings.some((w) => w.code === 'ANTI_PUNISH'));
});

test('r3 engine: pack register/unregister isolation (R8 seam)', () => {
  const eng = engine();
  eng.registerPack({
    packId: 'cactus_fox',
    behaviors: [{ schemaVersion: '1.0', packId: 'cactus_fox', behaviors: [{
      id: 'idle.wiggle', trigger: { type: 'idle' }, category: 'idle_motion',
      priority: 'P3', weight: 1000, cooldownMs: 1000, actionRef: 'idle:tailPlay',
      dialoguePool: 'idle_chatter', speechChance: 1,
      interrupt: { interruptibleBy: 'higher_only', onInterrupt: 'abort' }
    }] }].flatMap((x) => x.behaviors),
    dialogues: { schemaVersion: '1.0', petId: 'cactus_fox', scenes: {
      idle_chatter: [{ id: 'cf1', text: '仙人掌狐狸晃尾巴。', dailyCap: 5 }]
    } }
  });
  const asPack = eng.tick(snap({ petId: 'pack:cactus_fox' }), T0);
  assert.ok(asPack && asPack.behaviorId.startsWith('pack.cactus_fox.'), 'pack behavior fires for pack pet');
  const asTuanzi = engine().tick(snap(), T0);
  assert.ok(asTuanzi && !asTuanzi.behaviorId.startsWith('pack.'), 'builtin unaffected');
  eng.unregisterPack('cactus_fox');
  const after = eng.tick(snap({ petId: 'pack:cactus_fox' }), T0 + 60000);
  assert.ok(!after || !after.behaviorId.startsWith('pack.'), 'unregistered pack gone');
});

test('r3 data: 192-line core pool + town copy merged, scenes complete', () => {
  const core = ['idle_chatter', 'morning_early', 'afternoon', 'dusk',
    'late_night', 'monday', 'friday', 'focus_companion', 'focus_end',
    'react_pet', 'react_poke', 'react_pickup', 'weather_rain', 'reunion_away'];
  for (const voice of ['tuanzi', 'juzi']) {
    const scenes = DIALOGUES.packs[voice].scenes;
    for (const scene of core) {
      assert.ok(scenes[scene] && scenes[scene].length >= 5, voice + '/' + scene);
    }
    // split scenes recombine to the core counts
    assert.ok(scenes.idle_chatter.length + scenes.stare.length >= 6);
    assert.ok(scenes.water_remind.length + scenes.water_done.length >= 6);
    assert.ok(scenes.todo_done.length >= 6);
    const total = Object.values(scenes).reduce((n, a) => n + a.length, 0);
    assert.ok(total >= 96, voice + ' total ' + total);
    const texts = Object.values(scenes).flat().map((l) => l.text);
    assert.equal(new Set(texts).size, texts.length, voice + ' no dup lines');
  }
  const allText = JSON.stringify(DIALOGUES);
  assert.ok(allText.includes('帽子戴好，出发巡逻'), 'town copy focus line merged');
  assert.ok(allText.includes('通缉令撕了'), 'town copy todo line merged');
  assert.ok(allText.includes('椅子都快长出年轮'), 'town copy sedentary line merged');
  assert.ok(DIALOGUES.packs.tuanzi.scenes.sedentary.length >= 3);
  assert.ok(DIALOGUES.packs.neutral.scenes.todo_done.length >= 1, 'neutral fallback pool');
});

test('r3 wiring: events, baseline values, script order, no weather API', () => {
  const pomodoro = fs.readFileSync(path.join(root, 'web/tools/pomodoro.js'), 'utf8');
  assert.ok(pomodoro.includes("emitEvent('tool.pomodoro.start'"), 'pomodoro start emitted');
  assert.ok(pomodoro.includes("emitEvent('tool.pomodoro.pause'"), 'pomodoro pause emitted');
  assert.ok(pomodoro.includes("emitEvent('tool.pomodoro.done'"), 'pomodoro done kept');
  const water = fs.readFileSync(path.join(root, 'web/tools/water.js'), 'utf8');
  assert.ok(water.includes("emitEvent('tool.water.remind'"));
  assert.ok(water.includes("emitEvent('tool.water.done'"));
  const byId = Object.fromEntries(BEHAVIORS.behaviors.map((b) => [b.id, b]));
  // baseline cooldowns from DEFAULT_CONFIG, migration must not retune feel
  assert.equal(byId['evt.pomodoro.done'].cooldownMs, 2500);
  assert.equal(byId['evt.water.remind'].cooldownMs, 3000);
  assert.equal(byId['evt.water.done'].cooldownMs, 1500);
  assert.equal(byId['evt.todo.done'].cooldownMs, 1200);
  assert.equal(BE.CATEGORY_COOLDOWNS_MS.idle_motion, 10000);
  assert.equal(BE.DEFAULT_CONFIG.autonomousIntervalMs, 10000);
  for (const b of BEHAVIORS.behaviors) {
    assert.ok(V.TAIL_MOODS.includes(b.tailMood), b.id + ' tailMood in 6-enum');
    assert.ok(!/pocket_watch|hold_canteen|check_stamp/.test(b.actionRef),
      b.id + ' no un-drawn emote refs');
  }
  const rain = byId['talk.weather_rain'];
  assert.deepEqual(rain.conditions, { field: 'env.weather', op: 'eq', value: 'rain' });
  const host = fs.readFileSync(path.join(root, 'web/engine/pet-engine.js'), 'utf8');
  // R9: weather now resolves from the local season-env derivation/manual
  // pick (still no weather API anywhere in the env layer).
  assert.ok(host.includes('getSeasonEnv()'), 'env wired from season-env');
  assert.ok(!/fetch\(|XMLHttpRequest/.test(
    fs.readFileSync(path.join(root, 'web/engine/season-env.js'), 'utf8')),
    'season-env has no network');
  assert.ok(!/fetch\(|XMLHttpRequest/.test(
    fs.readFileSync(path.join(root, 'web/engine/behavior-engine.js'), 'utf8')));
  const index = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const order = ['condition-dsl.js', 'behavior-validator.js', 'behavior-engine.js',
    'dialogue-pools.js', 'behaviors-base.js', 'pet-engine.js']
    .map((f) => index.indexOf(f));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])),
    'script load order');
});

test('r3 engine: tick performance budget with full builtin data', () => {
  const eng = engine({ rng: Math.random });
  const start = process.hrtime.bigint();
  for (let i = 0; i < 1000; i++) eng.tick(snap(), T0 + i * 11000);
  const meanMs = Number(process.hrtime.bigint() - start) / 1e6 / 1000;
  assert.ok(meanMs < 0.5, 'mean tick ' + meanMs.toFixed(3) + 'ms < 0.5ms');
});

test('r3 audit regressions: xss angle brackets, proto maps, pack manifest id', () => {
  const xss = V.validateDialogues({ schemaVersion: '1.0', petId: 'x', scenes: {
    idle_chatter: [{ id: 'x1', text: '<iframe src=//evil.co>', dailyCap: 1 }] } });
  assert.equal(xss.valid, false);
  assert.ok(xss.errors.some((e) => e.code === 'XSS'));
  // persisted counts with proto keys cannot pollute or fake caps
  const eng = BE.createBehaviorEngine({
    behaviors: BEHAVIORS, dialoguePacks: DIALOGUES.packs, rng: seededRng(5),
    persistedState: JSON.parse('{"dateKey":"2026-12-26","dailyBehaviorCounts":{"__proto__":{"x":99},"evt.todo.done":"bad"},"dailyLineCounts":{}}')
  });
  const d = eng.dispatchEvent('tool.todo.done', { todoDoneToday: 1 }, snap(), T0);
  assert.ok(d && d.speech, 'sanitized counts do not block');
  assert.equal({}.x, undefined);
  // validatePack-shaped pack registers directly (manifest.packId)
  const eng2 = BE.createBehaviorEngine({ behaviors: [], dialoguePacks: {}, rng: seededRng(11) });
  eng2.registerPack({
    manifest: { packId: 'cat_pack', schemaVersion: '1.0' },
    behaviors: { schemaVersion: '1.0', packId: 'cat_pack', behaviors: [{
      id: 'idle.wiggle', trigger: { type: 'idle' }, category: 'idle_motion',
      priority: 'P3', weight: 1000, cooldownMs: 1000, actionRef: 'idle:tailPlay',
      dialoguePool: 'idle_chatter', speechChance: 1,
      conditions: { all: [{ any: [{ not: { field: 'time.hour', op: 'eq', value: 3 } }] }] },
      interrupt: { interruptibleBy: 'higher_only', onInterrupt: 'abort' }
    }] },
    dialogues: { schemaVersion: '1.0', petId: 'cat_pack', scenes: {
      idle_chatter: [{ id: 'only1', text: '只有一句台词。', dailyCap: 5 }] } }
  });
  const p1 = eng2.tick(snap({ petId: 'pack:cat_pack' }), T0);
  assert.ok(p1 && p1.speech && p1.speech.text.includes('只有一句'));
  // single-line pool repeats instead of permanent silence
  const p2 = eng2.tick(snap({ petId: 'pack:cat_pack' }), T0 + 60000);
  assert.ok(p2 && p2.speech, 'single line speaks again');
  assert.throws(() => eng2.registerPack({ packId: '__proto__', behaviors: [] }));
});

test('r3 audit regressions: P1.5 blocks P2, NaN clock, export no wipe', () => {
  const eng = engine();
  const blocked = eng.dispatchEvent('tool.pomodoro.done', { durationMin: 25 },
    snap({ activePriority: 'P1.5' }), T0);
  assert.equal(blocked, null, 'P2 defers behind dodge reflex');
  const flushed = eng.tick(snap(), T0 + 3000);
  assert.ok(flushed && flushed.behaviorId === 'evt.pomodoro.done');
  const eng2 = engine();
  eng2.dispatchEvent('tool.todo.done', { todoDoneToday: 1 }, snap(), T0);
  const before = eng2.exportPersistedState().dailyBehaviorCounts['evt.todo.done'];
  assert.equal(before, 1, 'export without nowMs does not rollover-wipe');
  const nanTick = engine().tick(snap(), NaN);
  assert.ok(nanTick === null || typeof nanTick.behaviorId === 'string',
    'NaN nowMs falls back to wall clock');
});
