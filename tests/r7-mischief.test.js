'use strict';
// R7 mischief mode: opt-in wanted mode, default off, three intensities,
// quiet/focus full suppression, frequency caps, one-key stop, shoo,
// bottom-lane out-and-back acts, fake cursor is only a cartoon prop.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const mischief = require(path.join(ROOT, 'web/engine/mischief-engine.js'));
const dialogue = require(path.join(ROOT, 'web/data/mischief-dialogue.js'));
const LINES = dialogue.lines;
const T0 = 1800000000000;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function env(nowMs, over) {
  return Object.assign({
    nowMs, dateKey: '2026-12-27',
    quiet: false, focus: false, hidden: false,
    panelOpen: false, menuOpen: false, busy: false,
    duoPresent: true, primaryX: 600, primaryDir: 1, duoX: 760,
    primaryVoice: 'tuanzi', secondaryVoice: 'juzi',
    W: 1600, groundY: 900, reducedMotion: false,
    cursorX: 100, cursorY: 100, cursorRecent: false
  }, over || {});
}
function make(persisted, seed, nowMs) {
  return mischief.createMischiefDirector({
    lines: LINES, rng: seeded(seed || 7),
    persisted: persisted || null, nowMs: nowMs || T0
  });
}
function runAct(d, startMs, over, stepMs) {
  const step = stepMs || 100;
  const frames = [];
  let now = startMs;
  for (let i = 0; i < 260; i++) {
    now += step;
    const f = d.tick(step, env(now, over));
    frames.push(f);
    if (!f.active && i > 2) break;
  }
  return { frames, endMs: now };
}

test('catalog: 7 acts, 5 light + 2 rowdy, western set complete', () => {
  assert.equal(mischief.ACTS.length, 7);
  const ids = mischief.ACTS.map((a) => a.id);
  for (const id of ['carry_orange', 'wanted_note', 'hoofprints',
    'tumbleweed_roll', 'saddlebag_rummage', 'hide_hat', 'fake_cursor']) {
    assert.ok(ids.includes(id), id);
  }
  assert.equal(mischief.ACTS.filter((a) => a.minIntensity === 'light').length, 5);
  assert.equal(mischief.ACTS.filter((a) => a.minIntensity === 'rowdy').length, 2);
  for (const a of mischief.ACTS) {
    assert.ok(a.durationMs <= mischief.CONFIG.actHardCapMs, a.id);
    assert.ok(a.label && a.icon && a.desc, a.id);
  }
  assert.deepEqual([...mischief.INTENSITIES], ['off', 'light', 'rowdy']);
});

test('default off: never auto-starts, no confirmation state', () => {
  const d = make();
  const st = d.getState();
  assert.equal(st.intensity, 'off');
  assert.equal(st.confirmed, false);
  for (let i = 0; i < 50; i++) {
    const f = d.tick(60000, env(T0 + i * 60000));
    assert.equal(f.active, false);
    assert.equal(f.suppressedReason, 'off');
  }
  assert.equal(d.getState().totalCount, 0);
});

test('need_confirm gate: non-off requires first-enable confirmation', () => {
  const d = make();
  assert.deepEqual(d.setIntensity('light', T0), { ok: false, reason: 'need_confirm' });
  assert.deepEqual(d.setIntensity('rowdy', T0), { ok: false, reason: 'need_confirm' });
  assert.equal(d.getState().intensity, 'off');
  assert.equal(d.setIntensity('off', T0).ok, true);
  assert.equal(d.confirmAndSetIntensity('light', T0).ok, true);
  assert.equal(d.getState().confirmed, true);
  // After confirming once, switching tiers needs no re-confirm.
  assert.equal(d.setIntensity('rowdy', T0).ok, true);
  assert.equal(d.setIntensity('off', T0).ok, true);
  assert.equal(d.setIntensity('light', T0).ok, true);
  assert.equal(d.setIntensity('bogus', T0).ok, false);
});

test('first delay: no ambush after enable or boot', () => {
  const d = make();
  d.confirmAndSetIntensity('light', T0);
  assert.equal(d.getState().nextAtMs, T0 + 4 * 60000);
  assert.equal(d.tick(100, env(T0 + 60000)).active, false);
  const d2 = make();
  d2.confirmAndSetIntensity('rowdy', T0);
  assert.equal(d2.getState().nextAtMs, T0 + 90000);
  // Boot with persisted rowdy: schedule restarts from boot.
  const d3 = make({ intensity: 'rowdy', confirmed: true }, 3, T0);
  assert.equal(d3.getState().nextAtMs, T0 + 90000);
  assert.equal(d3.tick(100, env(T0 + 1000)).active, false);
});

test('light scheduling: starts when due, gap 12-25min after act', () => {
  const d = make(null, 11);
  d.confirmAndSetIntensity('light', T0);
  const due = T0 + 4 * 60000;
  const f = d.tick(100, env(due));
  assert.equal(f.active, true, JSON.stringify(f.suppressedReason));
  assert.ok(f.events.some((e) => e.type === 'act_start'));
  assert.ok(f.bubbles.length >= 1, 'start line spoken');
  const { endMs } = runAct(d, due);
  const st = d.getState();
  assert.equal(st.active, false);
  assert.equal(st.todayCount, 1);
  const gap = st.nextAtMs - endMs;
  assert.ok(gap >= 12 * 60000 - 200 && gap <= 25 * 60000 + 200, `gap ${gap}`);
});

test('frequency caps: hourly and daily hard caps block auto acts', () => {
  const hour = make({
    intensity: 'light', confirmed: true,
    recentStarts: [T0 - 60000, T0 - 120000]
  }, 5, T0);
  const due = T0 + 4 * 60000;
  const f = hour.tick(100, env(due));
  assert.equal(f.active, false);
  assert.equal(f.suppressedReason, 'cap_hour');
  assert.ok(hour.getState().nextAtMs > due, 'retry pushed out, no burst');

  const day = make({
    intensity: 'light', confirmed: true,
    todayCount: 8, todayDateKey: '2026-12-27'
  }, 5, T0);
  const f2 = day.tick(100, env(due));
  assert.equal(f2.active, false);
  assert.equal(f2.suppressedReason, 'cap_day');

  const rowdyDay = make({
    intensity: 'rowdy', confirmed: true,
    todayCount: 24, todayDateKey: '2026-12-27'
  }, 5, T0);
  assert.equal(rowdyDay.tick(100, env(T0 + 90000)).suppressedReason, 'cap_day');
  // Config caps are the contract values.
  assert.equal(mischief.CONFIG.intensities.light.hourlyCap, 2);
  assert.equal(mischief.CONFIG.intensities.light.dailyCap, 8);
  assert.equal(mischief.CONFIG.intensities.rowdy.hourlyCap, 6);
  assert.equal(mischief.CONFIG.intensities.rowdy.dailyCap, 24);
});

test('light auto acts never pick rowdy-only acts; rowdy can', () => {
  const light = make(null, 42);
  light.confirmAndSetIntensity('light', T0);
  let now = T0;
  const seen = new Set();
  for (let cycle = 0; cycle < 24; cycle++) {
    now = Math.max(now + 3600000, light.getState().nextAtMs);
    const dateKey = `2026-12-${27 + cycle}`;
    const f = light.tick(100, env(now, { dateKey }));
    if (!f.active) { cycle--; now += 3600000; continue; }
    seen.add(f.actId);
    assert.notEqual(f.actId, 'hide_hat');
    assert.notEqual(f.actId, 'fake_cursor');
    now = runAct(light, now, { dateKey }).endMs;
  }
  assert.ok(seen.size >= 3, `variety ${[...seen]}`);

  const rowdy = make(null, 99);
  rowdy.confirmAndSetIntensity('rowdy', T0);
  now = T0;
  const seenRowdy = new Set();
  for (let cycle = 0; cycle < 40 && seenRowdy.size < 7; cycle++) {
    now = Math.max(now + 3600000, rowdy.getState().nextAtMs);
    const dateKey = `2027-01-${String(1 + cycle).padStart(2, '0')}`;
    const f = rowdy.tick(100, env(now, { dateKey }));
    if (!f.active) { now += 3600000; continue; }
    seenRowdy.add(f.actId);
    now = runAct(rowdy, now, { dateKey }).endMs;
  }
  assert.ok(seenRowdy.has('hide_hat') || seenRowdy.has('fake_cursor'),
    `rowdy acts reachable: ${[...seenRowdy]}`);
});

test('per-act cooldown and recent exclusion shape auto picks', () => {
  // All light acts on cooldown except carry_orange -> must pick it or wait.
  const actLastAt = {};
  for (const a of mischief.ACTS) {
    if (a.id !== 'carry_orange') actLastAt[a.id] = T0;
  }
  const d = make({
    intensity: 'light', confirmed: true, actLastAt,
    recentActIds: ['wanted_note', 'hoofprints']
  }, 8, T0);
  const f = d.tick(100, env(T0 + 4 * 60000));
  assert.equal(f.active, true);
  assert.equal(f.actId, 'carry_orange');
});

test('suppression matrix blocks auto start with named reasons', () => {
  const cases = [
    [{ quiet: true }, 'quiet'],
    [{ focus: true }, 'focus'],
    [{ hidden: true }, 'hidden'],
    [{ panelOpen: true }, 'panel'],
    [{ menuOpen: true }, 'menu'],
    [{ busy: true }, 'busy'],
    [{ W: 500 }, 'narrow'],
    [{ cursorRecent: true, cursorX: 760, cursorY: 890 }, 'cursor_lane']
  ];
  for (const [over, reason] of cases) {
    const d = make(null, 13);
    d.confirmAndSetIntensity('rowdy', T0);
    const f = d.tick(100, env(T0 + 90000, over));
    assert.equal(f.active, false, reason);
    assert.equal(f.suppressedReason, reason);
    assert.equal(d.getState().totalCount, 0, reason);
    // Retry is pushed out, not burst-retried next frame.
    assert.ok(d.getState().nextAtMs > T0 + 90000, reason);
  }
  // Cursor far from lane does not suppress.
  const d = make(null, 13);
  d.confirmAndSetIntensity('rowdy', T0);
  const f = d.tick(100, env(T0 + 90000,
    { cursorRecent: true, cursorX: 100, cursorY: 100 }));
  assert.equal(f.active, true);
});

test('quiet/focus/hidden interrupt a running act at once', () => {
  for (const flag of ['quiet', 'focus', 'hidden']) {
    const d = make(null, 17);
    assert.equal(d.preview('carry_orange', T0, env(T0)).ok, true);
    assert.equal(d.tick(100, env(T0 + 100)).active, true);
    const f = d.tick(100, env(T0 + 200, { [flag]: true }));
    assert.equal(f.active, false, flag);
    assert.ok(f.events.some((e) => e.type === 'act_interrupted'), flag);
    assert.equal(f.props.length, 0, flag);
  }
});

test('preview: bypasses off/caps/panel, never quiet/focus/busy', () => {
  const d = make({
    todayCount: 99, todayDateKey: '2026-12-27',
    recentStarts: [T0, T0, T0]
  }, 19);
  // Off + caps exhausted + panel open (the click is the consent).
  assert.equal(d.preview('fake_cursor', T0, env(T0, { panelOpen: true })).ok, true);
  const f = d.tick(100, env(T0 + 100, { panelOpen: true }));
  assert.equal(f.active, true);
  assert.ok(f.events.some((e) => e.type === 'act_start' && e.preview));
  assert.equal(d.getState().intensity, 'off', 'preview does not enable');
  assert.equal(d.getState().todayCount, 99, 'preview does not eat caps');
  // Second preview while active refused.
  assert.deepEqual(d.preview('carry_orange', T0 + 200, env(T0 + 200)),
    { ok: false, reason: 'active' });
  d.stopAll(T0 + 300);
  for (const over of [{ quiet: true }, { focus: true }, { busy: true },
    { hidden: true }, { W: 400 }]) {
    const res = d.preview('carry_orange', T0 + 400, env(T0 + 400, over));
    assert.equal(res.ok, false, JSON.stringify(over));
  }
  assert.equal(d.preview('constructor', T0, env(T0)).ok, false);
  assert.equal(d.preview('nope', T0, env(T0)).ok, false);
});

test('one-key stop: clears act, props, prints, sets off', () => {
  const d = make(null, 23);
  d.confirmAndSetIntensity('rowdy', T0);
  assert.equal(d.preview('hoofprints', T0, env(T0)).ok, true);
  let f = null;
  for (let i = 1; i <= 30; i++) f = d.tick(100, env(T0 + i * 100));
  assert.equal(f.active, true);
  assert.ok(f.prints.length > 0, 'prints on the ground');
  const res = d.stopAll(T0 + 3100);
  assert.equal(res.ok, true);
  assert.equal(res.stopped, true);
  assert.equal(d.getState().intensity, 'off');
  f = d.tick(100, env(T0 + 3200));
  assert.equal(f.active, false);
  assert.equal(f.props.length, 0);
  assert.equal(f.prints.length, 0, 'prints cleared immediately');
  // Confirmed stays, so re-enable is one tap but still first-delayed.
  assert.equal(d.getState().confirmed, true);
  assert.equal(d.setIntensity('light', T0 + 4000).ok, true);
  assert.equal(d.getState().nextAtMs, T0 + 4000 + 4 * 60000);
});

test('shoo: ends act, speaks, pushes next auto act out', () => {
  const d = make(null, 29);
  d.confirmAndSetIntensity('light', T0);
  assert.equal(d.preview('wanted_note', T0, env(T0)).ok, true);
  d.tick(100, env(T0 + 100));
  const res = d.shoo(T0 + 2000);
  assert.equal(res.ok, true);
  assert.ok(res.speech && res.speech.text, 'shoo line');
  assert.equal(d.getState().active, false);
  assert.equal(d.getState().shooedCount, 1);
  assert.ok(d.getState().nextAtMs >= T0 + 2000 + 12 * 60000,
    'next act pushed by at least min gap');
  assert.equal(d.shoo(T0 + 3000).ok, false, 'nothing to shoo');
});

test('every act: lane-bound, out-and-back, actor returns home', () => {
  for (const act of mischief.ACTS) {
    for (const duoPresent of [true, false]) {
      const d = make(null, 31);
      const over = { duoPresent };
      assert.equal(d.preview(act.id, T0, env(T0, over)).ok, true, act.id);
      const startX = duoPresent ? 760 : 600;
      const { frames } = runAct(d, T0, over);
      const activeFrames = frames.filter((f) => f.actor);
      assert.ok(activeFrames.length > 40, `${act.id} duo=${duoPresent}`);
      for (const f of activeFrames) {
        assert.equal(f.actor.y, 900, `${act.id} actor y is lane`);
        assert.ok(f.actor.x >= 40 && f.actor.x <= 1560, `${act.id} actor x`);
        for (const prop of f.props) {
          assert.ok(prop.x >= 20 && prop.x <= 1580,
            `${act.id} prop ${prop.id} x ${prop.x}`);
          assert.ok(prop.y <= 930 && prop.y >= 640,
            `${act.id} prop ${prop.id} y ${prop.y}`);
          assert.ok(prop.alpha >= 0 && prop.alpha <= 1);
        }
        if (!duoPresent) assert.equal(f.partner, null, `${act.id} solo`);
      }
      const last = activeFrames[activeFrames.length - 1];
      assert.ok(Math.abs(last.actor.x - startX) <= 40,
        `${act.id} duo=${duoPresent} returns home: ${last.actor.x} vs ${startX}`);
      assert.ok(frames.some((f) => f.events.some((e) => e.type === 'act_end')),
        `${act.id} ends cleanly`);
    }
  }
});

test('fake cursor: cartoon prop only, lane-bound, string-dragged', () => {
  const d = make(null, 37);
  d.preview('fake_cursor', T0, env(T0));
  const { frames } = runAct(d, T0);
  const props = frames.flatMap((f) => f.props).filter((p) => p.id === 'fake_cursor');
  assert.ok(props.length > 40);
  for (const p of props) {
    assert.equal(p.fake, true);
    assert.ok(p.y >= 900 - 120, `fake cursor stays in lane: ${p.y}`);
  }
});

test('hide_hat: hat always comes back to the partner', () => {
  const d = make(null, 41);
  d.preview('hide_hat', T0, env(T0));
  const { frames } = runAct(d, T0);
  assert.ok(frames.some((f) => f.partner), 'partner searches');
  assert.ok(frames.some((f) => f.props.some((p) => p.id === 'cactus')));
  const late = frames.filter((f) => f.progress > 0.9 && f.actor);
  assert.ok(late.length > 0);
  const hat = late[late.length - 1].props.find((p) => p.id === 'sheriff_hat');
  assert.ok(hat, 'hat prop present at end');
  assert.ok(Math.abs(hat.x - 600) <= 60, `hat back near partner: ${hat.x}`);
});

test('prints: capped pool, fade out after the act', () => {
  const d = make(null, 43);
  d.preview('hoofprints', T0, env(T0));
  const { frames, endMs } = runAct(d, T0);
  for (const f of frames) assert.ok(f.prints.length <= 24);
  assert.ok(frames.some((f) => f.prints.some((p) => p.kind === 'hoof')));
  let f = null;
  for (let i = 1; i <= 80; i++) f = d.tick(100, env(endMs + i * 100));
  assert.equal(f.prints.length, 0, 'prints fully faded');
});

test('duo actor is the culprit, partner reacts; solo is primary', () => {
  const duo = make(null, 47);
  duo.preview('carry_orange', T0, env(T0));
  const f1 = duo.tick(100, env(T0 + 100));
  assert.equal(f1.actorRole, 'secondary');
  assert.ok(f1.bubbles[0].voice === 'juzi', 'culprit voice');
  const { frames } = runAct(duo, T0 + 100);
  assert.ok(frames.some((f) => f.bubbles.some((b) => b.speaker === 'partner')),
    'partner line near the end');

  const solo = make(null, 47);
  solo.preview('carry_orange', T0, env(T0, { duoPresent: false }));
  const f2 = solo.tick(100, env(T0 + 100, { duoPresent: false }));
  assert.equal(f2.actorRole, 'primary');
  assert.ok(f2.bubbles[0].voice === 'tuanzi');
});

test('downgrade rowdy->light interrupts rowdy-only act', () => {
  const d = make(null, 53);
  d.confirmAndSetIntensity('rowdy', T0);
  d.preview('hide_hat', T0, env(T0));
  assert.equal(d.tick(100, env(T0 + 100)).active, true);
  assert.equal(d.setIntensity('light', T0 + 200).ok, true);
  assert.equal(d.getState().active, false);
  assert.equal(d.tick(100, env(T0 + 300)).active, false);
});

test('dialogue: complete pools, notes, no guilt-length lines', () => {
  const v = mischief.validateDialogue(LINES);
  assert.deepEqual(v, { ok: true, errors: [] });
  assert.ok(LINES.notes.length >= 12);
  const bad = JSON.parse(JSON.stringify(LINES));
  bad.acts.carry_orange.start.juzi = ['只有一句'];
  assert.equal(mischief.validateDialogue(bad).ok, false);
});

test('sanitize: garbage, prototype keys, unconfirmed non-off', () => {
  assert.equal(mischief.sanitizePersisted(null).intensity, 'off');
  assert.equal(mischief.sanitizePersisted('junk').confirmed, false);
  const s = mischief.sanitizePersisted({
    intensity: 'rowdy', confirmed: false,
    counts: { carry_orange: 5, constructor: 99, nope: 3 },
    todayCount: -4, recentStarts: [1, 'x', NaN, 2],
    recentActIds: ['hide_hat', '__proto__', 'fake_cursor']
  });
  assert.equal(s.intensity, 'off', 'unconfirmed rowdy cannot persist');
  assert.deepEqual(s.counts, { carry_orange: 5 });
  assert.equal(s.todayCount, 0);
  assert.deepEqual(s.recentStarts, [1, 2]);
  assert.deepEqual(s.recentActIds, ['hide_hat', 'fake_cursor']);
  assert.equal({}.polluted, undefined);
});

test('persistence round-trip and date rollover resets today', () => {
  const d = make(null, 59);
  d.confirmAndSetIntensity('light', T0);
  d.preview('hoofprints', T0, env(T0));
  runAct(d, T0);
  const saved = d.exportPersisted();
  const d2 = make(saved, 59, T0 + 1000);
  assert.equal(d2.getState().intensity, 'light');
  assert.equal(d2.getState().confirmed, true);
  assert.equal(d2.getState().counts.hoofprints, 1);

  const d3 = make({
    intensity: 'light', confirmed: true,
    todayCount: 8, todayDateKey: '2026-12-27'
  }, 59, T0);
  d3.tick(100, env(T0 + 100, { dateKey: '2026-12-28' }));
  assert.equal(d3.getState().todayCount, 0, 'new day, fresh cap');
});

test('reduced motion: slower act, still completes and returns', () => {
  const d = make(null, 61);
  d.preview('tumbleweed_roll', T0, env(T0, { reducedMotion: true }));
  const { frames, endMs } = runAct(d, T0, { reducedMotion: true });
  assert.ok(endMs - T0 > 9000, 'duration stretched');
  assert.ok(frames.some((f) => f.events.some((e) => e.type === 'act_end')));
});

test('wiring: scripts, module registry, host API, menu stop, free', () => {
  const index = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert.ok(index.includes('data/mischief-dialogue.js'));
  assert.ok(index.includes('engine/mischief-engine.js'));
  assert.ok(index.includes('tools/mischief.js'));
  assert.ok(index.indexOf('engine/mischief-engine.js') <
    index.indexOf('engine/pet-engine.js'), 'engine loads before host');
  const app = fs.readFileSync(path.join(ROOT, 'web/app.js'), 'utf8');
  assert.ok(app.includes('mischiefEngine'));
  assert.ok(app.includes("'mischief'"), 'expected tool registered');
  // R18: menu action strings moved to menu-bubble.js (verbatim split).
  const host = fs.readFileSync(path.join(ROOT, 'web/engine/pet-engine.js'), 'utf8') +
    fs.readFileSync(path.join(ROOT, 'web/engine/menu-bubble.js'), 'utf8');
  for (const needle of ['getMischiefSnapshot', 'mischiefSetIntensity',
    'mischiefStopAll', 'mischiefPreview', 'onMischiefChanged',
    'mischief-stop', 'mischiefShoo', 'mischief.state.v1']) {
    assert.ok(host.includes(needle), needle);
  }
  const tool = fs.readFileSync(path.join(ROOT, 'web/tools/mischief.js'), 'utf8');
  assert.ok(tool.includes("id: 'mischief'"));
  assert.ok(tool.includes('一键全停'));
  assert.ok(!tool.includes('innerHTML'), 'tool renders via textContent');
  const css = fs.readFileSync(path.join(ROOT, 'web/css/style.css'), 'utf8');
  assert.ok(css.includes('.mischief-poster'));
  assert.ok(css.includes('.mischief-stop-btn'));
  // Free for everyone: no Pro gate anywhere in the mischief surface.
  for (const rel of ['web/engine/mischief-engine.js',
    'web/data/mischief-dialogue.js', 'web/tools/mischief.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!/isPro|proOnly|requirePro/.test(src), rel);
  }
});
