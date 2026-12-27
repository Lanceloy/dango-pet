'use strict';
// R6 duo: companion FSM + duo-skit director, resident-by-default summon,
// same R4 bond unlocks, quiet/focus iron rules, PNG deform, perf tiers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const duo = require(path.join(ROOT, 'web/engine/duo-engine.js'));
const scriptsData = require(path.join(ROOT, 'web/data/duo-scripts.js'));
const dialogueData = require(path.join(ROOT, 'web/data/duo-dialogue.js'));
const town = require(path.join(ROOT, 'web/engine/town-engine.js'));

const SCRIPTS = scriptsData.scripts;
const LINES = dialogueData.lines;

function env(over) {
  return Object.assign({
    nowMs: 1000000, hour: 15, minute: 0, dateKey: '2026-12-27',
    quiet: false, focus: false, bondLevel: 5,
    primaryX: 600, primaryY: 900, primaryDir: 1, primaryState: 'idle',
    primarySpatial: '', primaryVoice: 'tuanzi', secondaryVoice: 'juzi',
    W: 1600, groundY: 900, reducedMotion: false, primaryBusy: false
  }, over || {});
}
function makeDirector(over) {
  const o = over || {};
  return duo.createDuoDirector({
    scripts: SCRIPTS, lines: LINES,
    rng: o.rng || (() => 0.5),
    persisted: o.persisted || null
  });
}
function summonResident(d, e) {
  d.setMode('resident');
  d.setSecondaryId('pixel-cat');
  const res = d.summon(e.nowMs, e);
  assert.equal(res.ok, true, JSON.stringify(res));
  return res;
}
function tickFor(d, ms, e, stepMs) {
  const step = stepMs || 100;
  let frame = null;
  const frames = [];
  for (let t = 0; t < ms; t += step) {
    e.nowMs += step;
    frame = d.tick(step, e);
    frames.push(frame);
  }
  return { frame, frames };
}

test('scripts: 13 skits validate, lines separated, bond ladder', () => {
  assert.equal(SCRIPTS.length, 13); // R23: +3 holiday skits
  const v = duo.validateScripts(SCRIPTS, LINES);
  assert.equal(v.ok, true, (v.errors || []).join('; '));
  const byLevel = {};
  for (const s of SCRIPTS) {
    assert.ok(s.durationMs >= 8000 && s.durationMs <= 20000, s.id);
    byLevel[s.minBondLevel] = (byLevel[s.minBondLevel] || 0) + 1;
    for (const beat of s.beats) {
      for (const who of ['A', 'B']) {
        const a = beat[who];
        if (a && a.say) {
          const pool = LINES.skits[s.id][a.say];
          assert.ok(pool, `${s.id}:${a.say}`);
          assert.ok(pool.tuanzi.length >= 2 && pool.juzi.length >= 2, `${s.id}:${a.say}`);
          assert.ok(pool.neutral.length >= 1, `${s.id}:${a.say} neutral`);
        }
      }
    }
  }
  // R4 bond ladder: 6 free at Lv0, +2 Lv1, nuzzle Lv2, scarf Lv3;
  // R23 holiday skits are Lv0 (festival joy is not bond-gated) -> 9 at Lv0.
  assert.deepEqual(byLevel, { 0: 9, 1: 2, 2: 1, 3: 1 });
  assert.ok(LINES.banter.length >= 8);
  // No paywall language anywhere in duo copy.
  const allText = JSON.stringify(LINES);
  assert.ok(!/Pro|付费|购买|充值/.test(allText));
});

test('summon: first ask, resident default never expires, visit expires', () => {
  const d = makeDirector();
  const e = env();
  let res = d.summon(e.nowMs, e);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'needs_ask');
  summonResident(d, e);
  // 3 hours later still active (resident, no separation-anxiety timer).
  const { frame } = tickFor(d, 3 * 3600 * 1000, e, 60000);
  assert.equal(frame.active, true);
  assert.equal(d.getState().expiresAt, null);

  const d2 = makeDirector();
  const e2 = env();
  d2.setMode('visit'); d2.setSecondaryId('pixel-cat');
  assert.equal(d2.summon(e2.nowMs, e2).ok, true);
  assert.equal(d2.getState().expiresAt, e2.nowMs + 1800000);
  // Expiring warning fires once before timeout dismissal.
  let warned = 0; let dismissed = null;
  for (let t = 0; t < 1900000; t += 30000) {
    e2.nowMs += 30000;
    const f = d2.tick(30000, e2);
    for (const ev of f.events || []) {
      if (ev.type === 'visit_expiring') warned += 1;
      if (ev.type === 'dismissed') dismissed = ev;
    }
  }
  assert.equal(warned, 1);
  assert.ok(dismissed && dismissed.reason === 'timeout');
  assert.equal(d2.getState().active, false);
});

test('summon: narrow screen refused, compact stage scales', () => {
  const d = makeDirector();
  d.setMode('resident');
  const res = d.summon(1000, env({ W: 580 }));
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'screen_too_narrow');
  const compact = duo.stageBounds(800);
  assert.equal(compact.compact, true);
  assert.equal(compact.minDist, 72);
  assert.ok(Math.abs(compact.travelScale - 0.65) < 0.001);
  const std = duo.stageBounds(1600);
  assert.equal(std.compact, false);
  assert.equal(std.minDist, 86);
});

test('physics: separation, contact window, parabolic arc', () => {
  const bounds = duo.stageBounds(1600);
  const r = duo.solveSeparation(600, 620, bounds, { allowContact: false, primaryMoving: false });
  assert.ok(Math.abs(r.secondaryX - 600) >= 86, JSON.stringify(r));
  const c = duo.solveSeparation(600, 660, bounds, { allowContact: true, primaryMoving: false });
  assert.equal(c.secondaryX, 660); // 60px allowed in contact beat
  const arc = duo.evalParabolicArc(0, 900, 200, 900, 76, 0.5);
  assert.equal(arc.x, 100);
  assert.equal(arc.y, 900 - 76);
  assert.equal(duo.evalParabolicArc(0, 900, 200, 900, 76, 1).y, 900);
});

test('follow: hysteresis, entering, separation kept while following', () => {
  const d = makeDirector();
  const e = env({ primaryX: 900 });
  summonResident(d, e);
  // Enter + settle near primary.
  let { frame } = tickFor(d, 8000, e, 100);
  assert.equal(frame.active, true);
  assert.ok(frame.secondary.visible);
  const dist = Math.abs(frame.secondary.x - e.primaryX);
  assert.ok(dist >= 80 && dist <= 180, `dist=${dist}`);
  // Primary teleports far: companion follows, never overlaps.
  e.primaryX = 300;
  const run = tickFor(d, 12000, e, 100);
  for (const f of run.frames) {
    if (f.secondary.visible && f.phase !== 'entering') {
      assert.ok(Math.abs(f.secondary.x - 300) >= 70, `overlap ${f.secondary.x}`);
    }
  }
  assert.ok(Math.abs(run.frame.secondary.x - 300) <= 180);
});

test('skit play: hat heist beats, props cleaned on interrupt, no penalty', () => {
  const d = makeDirector();
  const e = env();
  summonResident(d, e);
  tickFor(d, 4000, e, 100);
  const res = d.playSkit('skit_hat_heist', e.nowMs, e, { manual: true });
  assert.equal(res.ok, true, JSON.stringify(res));
  const { frames } = tickFor(d, 3200, e, 100);
  const sawProp = frames.some((f) => (f.props || []).some((p) => p.id === 'sheriff_hat'));
  assert.ok(sawProp, 'hat prop appears');
  const sawBubble = frames.some((f) => (f.bubbles || []).length > 0);
  assert.ok(sawBubble, 'duo bubbles speak');
  const intr = d.interrupt(1, e.nowMs);
  assert.equal(intr.ok, true);
  assert.ok(intr.progress > 0 && intr.progress < 1);
  e.nowMs += 100;
  const after = d.tick(100, e);
  assert.equal((after.props || []).length, 0, 'props cleaned');
  assert.equal(after.skit, null);
  const endEv = (after.events || []).find((ev) => ev.type === 'skit_end') ||
    frames.flatMap((f) => f.events || []).find((ev) => ev.type === 'skit_end');
  assert.ok(endEv && endEv.completed === false);
});

test('skit complete: cooldown, recent queue, completed count, LRU lines', () => {
  const d = makeDirector();
  const e = env();
  summonResident(d, e);
  tickFor(d, 4000, e, 100);
  assert.equal(d.playSkit('skit_biscuit_tug', e.nowMs, e, { manual: true }).ok, true);
  const bubbles = [];
  let endEv = null;
  for (let t = 0; t < 16000; t += 100) {
    e.nowMs += 100;
    const f = d.tick(100, e);
    for (const b of f.bubbles || []) bubbles.push(b.text);
    for (const ev of f.events || []) if (ev.type === 'skit_end') endEv = ev;
  }
  assert.ok(endEv && endEv.completed === true && endEv.progress >= 0.99);
  assert.ok(bubbles.length >= 3);
  const st = d.getState();
  assert.equal(st.completedCounts.skit_biscuit_tug, 1);
  assert.ok(st.recent.includes('skit_biscuit_tug'));
  // Manual replay inside 60s manual cooldown is refused.
  const again = d.playSkit('skit_biscuit_tug', e.nowMs, e, { manual: true });
  assert.equal(again.ok, false);
});

test('bond gates: locked skits refuse, catalog reflects ladder', () => {
  const d = makeDirector();
  const e = env({ bondLevel: 0 });
  summonResident(d, e);
  tickFor(d, 4000, e, 100);
  assert.equal(d.playSkit('skit_head_nuzzle', e.nowMs, e, { manual: true }).reason, 'locked');
  assert.equal(d.playSkit('skit_tie_scarf', e.nowMs, e, { manual: true }).reason, 'locked');
  assert.equal(d.playSkit('skit_hat_heist', e.nowMs, e, { manual: true }).ok, true);
  const cat0 = d.getCatalog(0, e.nowMs);
  assert.equal(cat0.filter((c) => c.unlocked).length, 9); // R23 holiday skits Lv0
  assert.equal(d.getCatalog(3, e.nowMs).filter((c) => c.unlocked).length, 13);
});

test('quiet/focus iron rules: no autonomous, quiet kills skit silently', () => {
  const d = makeDirector({ rng: () => 0 }); // dice always succeed
  const e = env({ quiet: true });
  summonResident(d, e);
  const { frames } = tickFor(d, 200000, e, 1000);
  assert.ok(frames.every((f) => !f.skit), 'no skit in quiet');
  assert.ok(frames.every((f) => (f.bubbles || []).length === 0), 'no bubbles in quiet');
  // Start a skit, then quiet on -> immediate silent end, props gone.
  e.quiet = false;
  assert.equal(d.playSkit('skit_hat_heist', e.nowMs, e, { manual: true }).ok, true);
  tickFor(d, 2000, e, 100);
  e.quiet = true;
  e.nowMs += 100;
  const f = d.tick(100, e);
  assert.equal(f.skit, null);
  assert.equal((f.props || []).length, 0);
  assert.equal((f.bubbles || []).length, 0);
  // Focus blocks manual + autonomous.
  const d2 = makeDirector({ rng: () => 0 });
  const e2 = env({ focus: true });
  summonResident(d2, e2);
  assert.equal(d2.playSkit('skit_hat_heist', e2.nowMs, e2, { manual: true }).ok, false);
  const run2 = tickFor(d2, 200000, e2, 1000);
  assert.ok(run2.frames.every((fr) => !fr.skit));
});

test('event skits bypass global cooldown; sunset daily cap + window', () => {
  const d = makeDirector();
  const e = env({ hour: 18, minute: 10 });
  summonResident(d, e);
  tickFor(d, 4000, e, 100);
  assert.equal(d.playSkit('skit_sunset_watch', e.nowMs, e, { manual: true }).ok, true);
  d.interrupt(0, e.nowMs);
  // Same day again: daily cap blocks even manual.
  e.nowMs += 1000;
  d.tick(100, e);
  const again = d.playSkit('skit_sunset_watch', e.nowMs, e, { manual: true });
  assert.equal(again.ok, false);
  // Outside window refused.
  const d2 = makeDirector();
  const e2 = env({ hour: 12, minute: 0 });
  summonResident(d2, e2);
  tickFor(d2, 4000, e2, 100);
  assert.equal(d2.playSkit('skit_sunset_watch', e2.nowMs, e2, { manual: true }).ok, false);
  // Pomodoro event right after a skit end still fires (no 180s block).
  assert.equal(d2.playSkit('skit_biscuit_tug', e2.nowMs, e2, { manual: true }).ok, true);
  tickFor(d2, 14000, e2, 100);
  const ev = d2.notifyEvent('tool:pomodoro_complete', e2.nowMs, e2);
  assert.equal(ev.ok, true, JSON.stringify(ev));
  e2.nowMs += 100;
  assert.equal(d2.tick(100, e2).skit.id, 'skit_focus_highfive');
});

test('midnight window wraps past midnight', () => {
  for (const [hour, ok] of [[23, true], [2, true], [12, false]]) {
    const d = makeDirector();
    const e = env({ hour, minute: 30 });
    summonResident(d, e);
    tickFor(d, 4000, e, 100);
    assert.equal(d.playSkit('skit_midnight_nap', e.nowMs, e, { manual: true }).ok, ok, `hour=${hour}`);
  }
});

test('banter: Lv3 duo interjections, below Lv3 silent', () => {
  const d = makeDirector({ rng: () => 0 });
  const e = env({ bondLevel: 3 });
  summonResident(d, e);
  let banterEv = 0; const speakers = [];
  for (let t = 0; t < 400000 && banterEv === 0; t += 1000) {
    e.nowMs += 1000;
    const f = d.tick(1000, e);
    for (const ev of f.events || []) if (ev.type === 'banter') banterEv += 1;
    for (const b of f.bubbles || []) speakers.push(b.speaker);
  }
  assert.ok(banterEv >= 1, 'banter fires at Lv3');
  assert.ok(speakers.includes('primary') && speakers.includes('secondary'),
    `both speak: ${speakers.join(',')}`);
  const d2 = makeDirector({ rng: () => 0 });
  const e2 = env({ bondLevel: 2 });
  summonResident(d2, e2);
  const run = tickFor(d2, 400000, e2, 1000);
  assert.ok(run.frames.every((f) => !(f.events || []).some((ev) => ev.type === 'banter')));
});

test('companion lite: nap sync, look-up on climb, poke cooldown', () => {
  const d = makeDirector();
  const e = env({ primaryState: 'nap' });
  summonResident(d, e);
  const { frame } = tickFor(d, 20000, e, 200);
  assert.equal(frame.phase, 'nap_sync');
  assert.equal(frame.secondary.state, 'nap');
  e.primaryState = 'idle'; e.primarySpatial = 'climb';
  const run2 = tickFor(d, 6000, e, 200);
  assert.equal(run2.frame.phase, 'look_up');
  assert.equal(run2.frame.secondary.y, e.groundY);
  e.primarySpatial = '';
  const p1 = d.pokeSecondary(e.nowMs, e);
  assert.equal(p1.ok, true);
  const p2 = d.pokeSecondary(e.nowMs + 100, e);
  assert.equal(p2.ok, false, 'poke cooldown');
});

test('png deform: 8 poses, mirror anchors, clamp', () => {
  for (const pose of ['idle', 'walk', 'run', 'hop', 'nuzzle', 'nap', 'eat', 'shock']) {
    const d = duo.computePngDeform({ pose, elapsedMs: 300, dir: 1, reducedMotion: false });
    assert.ok(d.scaleX >= 0.8 && d.scaleX <= 1.2, pose);
    assert.ok(d.scaleY >= 0.8 && d.scaleY <= 1.2, pose);
  }
  const right = duo.computePngDeform({ pose: 'idle', elapsedMs: 0, dir: 1 });
  const left = duo.computePngDeform({ pose: 'idle', elapsedMs: 0, dir: -1 });
  assert.ok(Math.abs(right.anchors.mouth[0] + left.anchors.mouth[0] - 1) < 0.001);
});

test('dual bubble overlap resolves to zero intersection', () => {
  const res = duo.resolveDualBubbleOverlap(
    { x: 500, y: 300, w: 180, h: 52 }, { x: 510, y: 305, w: 180, h: 52 },
    { x: 0, y: 0, width: 1600, height: 900 });
  const a = { x: res.a.x, y: res.a.y, w: 180, h: 52 };
  const b = { x: res.b.x, y: res.b.y, w: 180, h: 52 };
  const overlapX = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const overlapY = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  assert.equal(overlapX * overlapY, 0);
});

test('perf tracker tiers escalate and recover', () => {
  const tr = duo.createPerfTracker();
  let tier = 0;
  for (let i = 0; i < 20; i++) tier = tr.sample(18, 7, i * 100);
  assert.ok(tier >= 2, `tier=${tier}`);
  const tr2 = duo.createPerfTracker();
  let t3 = 0;
  for (let i = 0; i <= 110; i++) t3 = tr2.sample(20, 9.5, i * 100);
  assert.equal(t3, 3);
  let back = t3;
  for (let i = 0; i <= 300; i++) back = tr2.sample(3, 1, 20000 + i * 100);
  assert.ok(back < 3, `recovered tier=${back}`);
});

test('state sanitize: prototype keys, junk, persistence roundtrip', () => {
  const dirty = JSON.parse('{"__proto__":{"x":1},"mode":"resident","askedMode":true,' +
    '"secondaryId":"pixel-cat","recent":["a","b","c","d",5],' +
    '"cooldowns":{"skit_hat_heist":"soon","ok":123},"expiresAt":-5}');
  const clean = duo.sanitizeDuoState(dirty);
  assert.equal(clean.mode, 'resident');
  assert.ok(clean.recent.length <= 3);
  assert.ok(!('skit_hat_heist' in clean.cooldowns) || Number.isFinite(clean.cooldowns.skit_hat_heist));
  assert.equal({}.x, undefined);
  const d = makeDirector({ persisted: clean });
  assert.equal(d.getState().mode, 'resident');
  assert.equal(d.getState().askedMode, true);
});

test('town bond: duo_skit shares R4 bond, caps, never negative', () => {
  const mem = {};
  const storage = {
    get: (k, fb) => (k in mem ? mem[k] : fb),
    set: (k, v) => { mem[k] = v; }
  };
  let now = Date.now();
  const store = town.createTownStore({ storage, now: () => now, rng: () => 0.5, getCharId: () => 'cowboy-panda' });
  const before = store.getSnapshot().state.bond;
  let r = store.applyInteraction('duo_skit', { progress: 1 });
  assert.equal(r.delta.bond, 4);
  r = store.applyInteraction('duo_skit', { progress: 0.5 });
  assert.equal(r.delta.bond, 2);
  r = store.applyInteraction('duo_skit', { progress: 0.2 });
  assert.equal(r.delta.bond, 0);
  for (let i = 0; i < 20; i++) store.applyInteraction('duo_skit', { progress: 1 });
  const snap = store.getSnapshot();
  assert.ok(snap.state.daily.duoBond <= town.CONFIG.DUO_BOND_DAILY_CAP);
  assert.ok(snap.state.bond > before);
  assert.equal(snap.bondLevel, town.getBondLevel(snap.state.bond));
});

test('wiring: modules, station tab, menu, free + no shortcut, IP excluded', () => {
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const index = read('web/index.html');
  for (const src of ['data/duo-scripts.js', 'data/duo-dialogue.js',
    'engine/duo-engine.js', 'tools/duo-station.js', 'id="duo-bubble"']) {
    assert.ok(index.includes(src), src);
  }
  const app = read('web/app.js');
  assert.ok(app.includes("'duo-station'"));
  assert.ok(app.includes('duoEngine'));
  // R18: menu action strings moved to menu-bubble.js (verbatim split).
  const engine = read('web/engine/pet-engine.js') + read('web/engine/menu-bubble.js');
  for (const needle of ['stepDuo(dt)', 'hitTestCompanion', 'duo-toggle',
    "duoNotify('tool:feed')", "duoNotify('tool:pomodoro_complete')",
    "applyInteraction('duo_skit'", 'getDuoSnapshot', 'duoSummon']) {
    assert.ok(engine.includes(needle), needle);
  }
  // No global shortcut registration for duo (default off by design).
  assert.ok(!/Alt\+Shift\+D|globalShortcut/.test(engine.split('R6 duo')[1] || ''));
  const station = read('web/tools/duo-station.js');
  assert.ok(station.includes("id: 'duo-station'") || station.includes('id:"duo-station"') ||
    station.includes("id: \"duo-station\""));
  assert.ok(!/isPro|license/.test(station), 'duo never Pro-gated');
  const pkg = JSON.parse(read('package.json'));
  const files = pkg.build.files.join(' ');
  assert.ok(files.includes('!web/characters/lilith/**'));
  assert.ok(files.includes('!web/characters/reborn/**'));
});

test('audit regressions: proto keys, focus gate, leaving, mode expiry', () => {
  const e = env();
  const d = makeDirector();
  summonResident(d, e);
  tickFor(d, 4000, e);
  // Prototype-chain ids must not lock the FSM in a phantom skit.
  for (const bad of ['constructor', '__proto__', 'prototype', 'toString']) {
    assert.equal(d.playSkit(bad, e.nowMs, e, { manual: true }).ok, false, bad);
  }
  assert.equal(d.tick(100, e).skit, null);
  // Focus: feed event blocked, only pomodoro highfive may start.
  const fe = env({ focus: true });
  assert.equal(d.notifyEvent('tool:feed', e.nowMs, fe).ok, false);
  assert.equal(d.notifyEvent('tool:pomodoro_complete', e.nowMs, fe).ok, true);
  tickFor(d, 1000, fe);
  d.interrupt(0, e.nowMs);
  // Focus starting mid-skit interrupts non-highfive skits.
  assert.equal(d.playSkit('skit_hat_heist', e.nowMs, e, { manual: true }).ok, true);
  tickFor(d, 500, e);
  const ff = d.tick(100, env({ focus: true, nowMs: e.nowMs }));
  assert.equal(ff.skit, null);
  // Dismiss is idempotent while leaving; re-summon mid-leave re-enters.
  assert.equal(d.dismiss(e.nowMs, 'user').ok, true);
  assert.equal(d.dismiss(e.nowMs, 'user').reason, 'already_leaving');
  tickFor(d, 300, e);
  assert.equal(d.summon(e.nowMs, e).ok, true);
  const rf = tickFor(d, 4000, e).frame;
  assert.equal(rf.active, true);
  assert.notEqual(rf.phase, 'leaving');
  // setMode('visit', now) always sets a real expiry (even pre-tick).
  const d2 = makeDirector();
  const e2 = env();
  summonResident(d2, e2);
  d2.setMode('visit', e2.nowMs);
  assert.equal(d2.getState().expiresAt, e2.nowMs + 30 * 60 * 1000);
  // Expired persisted visit restores to off, no flash-appear.
  const d3 = makeDirector({ persisted: {
    version: 1, secondaryId: 'pixel-cat', mode: 'visit', askedMode: true,
    active: true, expiresAt: Date.now() - 3600000, cooldowns: {}, recent: [],
    lineUsage: {}, completedCounts: {}, lastSunsetDate: null
  } });
  assert.equal(d3.getState().active, false);
});

test('audit regressions: prop switch, primary hop y, catalog count', () => {
  const e = env();
  const d = makeDirector();
  summonResident(d, e);
  tickFor(d, 4000, e);
  assert.equal(d.playSkit('skit_biscuit_tug', e.nowMs, e, { manual: true }).ok, true);
  let sawHalf = false;
  for (let t = 0; t < 14000; t += 100) {
    e.nowMs += 100;
    const f = d.tick(100, e);
    const ids = (f.props || []).map((p) => p.id);
    assert.ok(!(ids.includes('star_biscuit') && ids.includes('biscuit_half')),
      'whole + half biscuit must not coexist');
    if (ids.includes('biscuit_half')) sawHalf = true;
  }
  assert.equal(sawHalf, true);
  const cat = d.getCatalog(5, e.nowMs);
  const tug = cat.find((c) => c.id === 'skit_biscuit_tug');
  assert.equal(tug.completed, 1);
  // Highfive: primary patch carries hop y above ground.
  assert.equal(d.playSkit('skit_focus_highfive', e.nowMs + 999999, e, { manual: true }).ok, true);
  let minY = 900;
  for (let t = 0; t < 9500; t += 50) {
    e.nowMs += 50;
    const f = d.tick(50, e);
    if (f.primaryPatch && Number.isFinite(f.primaryPatch.y)) {
      minY = Math.min(minY, f.primaryPatch.y);
    }
  }
  assert.ok(minY < 890, `primary must hop, minY=${minY}`);
});
