'use strict';
// R23 content expansion: +245 dual-voice scene lines (anti-repeat),
// town letters 14 -> 30, three holiday duo skits gated to festival days.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const base = require(path.join(ROOT, 'web/data/dialogue-pools.js'));
const expansion = require(path.join(ROOT, 'web/data/dialogue-expansion.js'));
const season = require(path.join(ROOT, 'web/data/season-dialogue.js'));
const catalog = require(path.join(ROOT, 'web/engine/town-catalog.js'));
const duo = require(path.join(ROOT, 'web/engine/duo-engine.js'));
const scripts = require(path.join(ROOT, 'web/data/duo-scripts.js')).scripts;
const lines = require(path.join(ROOT, 'web/data/duo-dialogue.js')).lines;
const seasonEnv = require(path.join(ROOT, 'web/engine/season-env.js'));

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function allLines(packs) {
  const out = [];
  for (const [voice, pack] of Object.entries(packs)) {
    for (const [scene, ls] of Object.entries(pack.scenes)) {
      for (const l of ls) out.push({ voice, scene, ...l });
    }
  }
  return out;
}

test('r23 expansion: 245 lines, 19 scenes x 2 voices x 6 + thin-scene top-up, neutral untouched', () => {
  assert.deepEqual(Object.keys(expansion.packs).sort(), ['juzi', 'tuanzi']);
  const ls = allLines(expansion.packs);
  assert.equal(ls.length, 245);
  for (const voice of ['tuanzi', 'juzi']) {
    const scenes = expansion.packs[voice].scenes;
    assert.equal(Object.keys(scenes).length, 19, voice);
    // Every expansion scene exists in the base pool (no orphan scenes the
    // behavior table can never trigger).
    for (const scene of Object.keys(scenes)) {
      assert.ok(base.packs[voice].scenes[scene], `${voice}:${scene} orphan`);
      assert.ok(scenes[scene].length >= 6, `${voice}:${scene}`);
    }
  }
});

test('r23 expansion: unique ids/texts vs base+season, short, no emoji/guilt', () => {
  const seenText = new Set(allLines(base.packs).concat(allLines(season.packs)).map((l) => l.text));
  const seenId = new Set(allLines(base.packs).concat(allLines(season.packs)).map((l) => l.id));
  for (const l of allLines(expansion.packs)) {
    assert.ok(!seenText.has(l.text), `duplicate text: ${l.text}`);
    assert.ok(!seenId.has(l.id), `duplicate id: ${l.id}`);
    seenText.add(l.text); seenId.add(l.id);
    assert.ok([...l.text].length <= 26, l.text);
    assert.ok(!EMOJI.test(l.text), l.text);
    assert.ok(!/失望|惩罚|扣分|活该|不许/.test(l.text), l.text);
    assert.ok(l.dailyCap >= 1 && l.dailyCap <= 3, l.id);
  }
});

test('r23 merged depth: every core scene holds 11+ lines per voice', () => {
  for (const voice of ['tuanzi', 'juzi']) {
    for (const scene of Object.keys(expansion.packs[voice].scenes)) {
      const merged = base.packs[voice].scenes[scene].length +
        expansion.packs[voice].scenes[scene].length;
      assert.ok(merged >= 11, `${voice}:${scene} only ${merged}`);
    }
  }
});

test('r23 letters: 30 unique, sane length, no emoji', () => {
  assert.equal(catalog.DAILY_LETTERS.length, 30);
  assert.equal(new Set(catalog.DAILY_LETTERS).size, 30);
  for (const letter of catalog.DAILY_LETTERS) {
    const n = [...letter].length;
    assert.ok(n >= 25 && n <= 90, `letter length ${n}`);
    assert.ok(!EMOJI.test(letter), letter);
  }
  // Rotation reaches the new letters before wrapping (day 15..30 are new).
  const picked = new Set();
  for (let day = 1; day <= 30; day++) picked.add(catalog.DAILY_LETTERS[(day - 1) % 30]);
  assert.equal(picked.size, 30);
});

const HOLIDAY_SKITS = {
  skit_holiday_lantern: ['spring_festival_eve', 'spring_festival'],
  skit_holiday_mooncake: ['mid_autumn'],
  skit_holiday_gift: ['christmas_eve', 'christmas']
};

test('r23 holiday skits: validate, festival ids real, Lv0, lines complete', () => {
  assert.equal(scripts.length, 13);
  const v = duo.validateScripts(scripts, lines);
  assert.equal(v.ok, true, (v.errors || []).join('; '));
  for (const [id, holidays] of Object.entries(HOLIDAY_SKITS)) {
    const s = scripts.find((x) => x.id === id);
    assert.ok(s, id);
    assert.deepEqual(s.trigger.holidays, holidays, id);
    assert.equal(s.minBondLevel, 0, id);
    assert.equal(s.trigger.maxPerDay, 2, id);
    for (const h of holidays) assert.ok(seasonEnv.HOLIDAYS[h], `unknown festival ${h}`);
    for (const beat of s.beats) {
      for (const who of ['A', 'B']) {
        const a = beat[who];
        if (a && a.say) {
          const pool = lines.skits[id][a.say];
          assert.ok(pool && pool.tuanzi.length >= 2 && pool.juzi.length >= 2 &&
            pool.neutral.length >= 2, `${id}:${a.say}`);
          for (const voice of ['tuanzi', 'juzi', 'neutral']) {
            for (const t of pool[voice]) {
              assert.ok([...t].length <= 28 && !EMOJI.test(t), t);
            }
          }
        }
      }
    }
  }
  // Core skits carry no holiday gate.
  for (const s of scripts) {
    if (!HOLIDAY_SKITS[s.id]) assert.equal(s.trigger.holidays, undefined, s.id);
  }
});

function env(over) {
  return Object.assign({
    nowMs: 1000000, hour: 15, minute: 0, dateKey: '2026-12-27',
    quiet: false, focus: false, bondLevel: 5, holiday: null,
    primaryX: 600, primaryY: 900, primaryDir: 1, primaryState: 'idle',
    primarySpatial: '', primaryVoice: 'tuanzi', secondaryVoice: 'juzi',
    W: 1600, groundY: 900, reducedMotion: false, primaryBusy: false
  }, over || {});
}
function makeDirector() {
  const d = duo.createDuoDirector({ scripts, lines, rng: () => 0.5, persisted: null });
  d.setMode('resident');
  d.setSecondaryId('pixel-cat');
  const e = env();
  assert.equal(d.summon(e.nowMs, e).ok, true);
  for (let t = 0; t < 4000; t += 100) { e.nowMs += 100; d.tick(100, e); }
  return { d, e };
}

test('r23 holiday gate: auto refused off-day, allowed on-day, manual preview bypasses', () => {
  // Off-day autonomous play is refused with a named reason.
  let { d, e } = makeDirector();
  assert.equal(d.playSkit('skit_holiday_mooncake', e.nowMs, env({ nowMs: e.nowMs, holiday: null }),
    { manual: false }).reason, 'holiday');
  assert.equal(d.playSkit('skit_holiday_mooncake', e.nowMs, env({ nowMs: e.nowMs, holiday: 'christmas' }),
    { manual: false }).reason, 'holiday');
  // Manual catalog preview works any day.
  assert.equal(d.playSkit('skit_holiday_mooncake', e.nowMs, env({ nowMs: e.nowMs }),
    { manual: true }).ok, true);

  // On the festival day autonomous play is allowed.
  ({ d, e } = makeDirector());
  const res = d.playSkit('skit_holiday_mooncake', e.nowMs,
    env({ nowMs: e.nowMs, holiday: 'mid_autumn' }), { manual: false });
  assert.equal(res.ok, true, JSON.stringify(res));
  // Catalog exposes the festival list for the station UI hint.
  const cat = d.getCatalog(0, e.nowMs);
  assert.deepEqual(cat.find((c) => c.id === 'skit_holiday_gift').holidays,
    ['christmas_eve', 'christmas']);
  assert.equal(cat.find((c) => c.id === 'skit_hat_heist').holidays, null);
});

test('r23 holiday gate: validator rejects malformed holidays', () => {
  const bad = JSON.parse(JSON.stringify(scripts));
  bad.find((s) => s.id === 'skit_holiday_gift').trigger.holidays = ['Christmas!'];
  const v = duo.validateScripts(bad, lines);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((x) => /holidays/.test(x)), v.errors.join('; '));
});

test('r23 wiring: load order, retry registry, concat merge, duoEnv holiday', () => {
  const index = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  const order = ['data/dialogue-pools.js', 'data/season-dialogue.js',
    'data/dialogue-expansion.js', 'engine/pet-engine.js'];
  const pos = order.map((f) => index.indexOf(f));
  assert.ok(pos.every((p) => p >= 0), 'script tags present');
  assert.deepEqual(pos, [...pos].sort((a, b) => a - b), 'load order');
  const app = fs.readFileSync(path.join(ROOT, 'web/app.js'), 'utf8');
  assert.ok(app.includes("dialogueExpansion: 'data/dialogue-expansion.js'"));
  assert.ok(app.includes('PetApp.dialogueExpansion'));
  const pet = fs.readFileSync(path.join(ROOT, 'web/engine/pet-engine.js'), 'utf8');
  assert.ok(pet.includes('window.PetApp.dialogueExpansion'), 'host reads expansion');
  assert.ok(/concat\(src\[scene\]\)/.test(pet), 'merge concatenates, not overwrites');
  assert.ok(/holiday: \(\(\) => \{ const e = getSeasonEnv\(\)/.test(pet), 'duoEnv carries holiday');
  assert.ok(pet.split('\n').length - 1 <= 7100, 'pet-engine ceiling');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('13 出双人戏') && readme.includes('30 封'), 'README counts');
  const modules = fs.readFileSync(path.join(ROOT, 'MODULES.md'), 'utf8');
  assert.ok(modules.includes('dialogue-expansion.js'), 'MODULES registered');
});
