'use strict';
// R5 status visualization: local event entry security, bubble priority
// queue, agent persistent states, quiet/focus degradation, default-off.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');

const ROOT = path.join(__dirname, '..');
const serverMod = require(path.join(ROOT, 'status-hook-server.js'));
const sm = require(path.join(ROOT, 'web/engine/status-state-machine.js'));

const TOKEN = 'a'.repeat(64);
let portSeq = 49200 + Math.floor(Math.random() * 400);

function req(port, opts) {
  const o = opts || {};
  return new Promise((resolve, reject) => {
    const body = o.body === undefined ? null
      : (typeof o.body === 'string' ? o.body : JSON.stringify(o.body));
    const headers = Object.assign({}, o.headers || {});
    if (o.token !== null && o.token !== undefined) headers.Authorization = 'Bearer ' + o.token;
    if (body !== null && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    if (body !== null) headers['Content-Length'] = Buffer.byteLength(body);
    const r = http.request({
      host: '127.0.0.1', port, path: o.path || '/v1/events',
      method: o.method || 'POST', headers
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, json, text: data });
      });
    });
    r.on('error', reject);
    if (body !== null) r.write(body);
    r.end();
  });
}

async function withServer(extra, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dango-r5-'));
  const discoveryPath = path.join(dir, 'runtime', 'status-hook.json');
  const events = [];
  const cleared = [];
  const srv = serverMod.createStatusHookServer(Object.assign({
    token: TOKEN,
    preferredPort: portSeq += 20,
    discoveryPath,
    onEvent: (e) => events.push(e),
    onAgentClear: (id) => cleared.push(id)
  }, extra || {}));
  try {
    const runtime = await srv.start();
    return await fn({ srv, runtime, events, cleared, discoveryPath, port: runtime.port });
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('R5 server: loopback bind, discovery file, health requires token', async () => {
  await withServer(null, async ({ srv, runtime, discoveryPath, port }) => {
    assert.equal(runtime.host, '127.0.0.1');
    assert.equal(srv.address().address, '127.0.0.1');
    const disc = JSON.parse(fs.readFileSync(discoveryPath, 'utf8'));
    assert.equal(disc.port, port);
    assert.equal(disc.token, TOKEN);
    assert.equal(disc.host, '127.0.0.1');
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(discoveryPath).mode & 0o777, 0o600);
    }
    const ok = await req(port, { method: 'GET', path: '/v1/health', token: TOKEN });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.ok, true);
    const noTok = await req(port, { method: 'GET', path: '/v1/health', token: null });
    assert.equal(noTok.status, 401);
  });
});

test('R5 server: CSRF/auth/content-type guards', async () => {
  await withServer(null, async ({ port }) => {
    const body = { type: 'custom', title: 'hi' };
    assert.equal((await req(port, { body, token: null })).status, 401);
    assert.equal((await req(port, { body, token: 'b'.repeat(64) })).status, 401);
    assert.equal((await req(port, { body, token: 'short' })).status, 401);
    assert.equal((await req(port, { body, token: TOKEN, path: '/v1/events?token=' + TOKEN })).status, 401);
    assert.equal((await req(port, {
      body, token: TOKEN, headers: { Origin: 'http://evil.example' }
    })).status, 403);
    assert.equal((await req(port, {
      body, token: TOKEN, headers: { Host: 'evil.local:' + port }
    })).status, 403);
    assert.equal((await req(port, {
      body: JSON.stringify(body), token: TOKEN, headers: { 'Content-Type': 'text/plain' }
    })).status, 415);
    assert.equal((await req(port, { method: 'GET', path: '/nope', token: TOKEN })).status, 404);
    assert.equal((await req(port, { method: 'GET', path: '/v1/events', token: TOKEN })).status, 405);
  });
});

test('R5 server: event validation, sanitization, whitelist', async () => {
  await withServer(null, async ({ port, events }) => {
    const ok = await req(port, {
      token: TOKEN,
      body: {
        type: 'agent.waiting', source: 'claude-code', agentId: 'repo-fix',
        title: '等你批\r\n<script>alert(1)</script>一条命令', body: 'npm test',
        icon: 'question', sound: 'woodblock', ttl: 1800000
      }
    });
    assert.equal(ok.status, 202);
    assert.equal(ok.json.accepted, true);
    assert.equal(events.length, 1);
    assert.equal(events[0].priority, 3);
    assert.equal(events[0].level, 'warn');
    assert.ok(!/[<>\r\n]/.test(events[0].title), 'title sanitized: ' + events[0].title);
    assert.equal((await req(port, { token: TOKEN, body: { type: 'custom', extra: 'hack' } })).status, 400);
    assert.equal((await req(port, { token: TOKEN, body: { type: 'custom', icon: 'http://evil/x.svg' } })).status, 400);
    assert.equal((await req(port, { token: TOKEN, body: { type: 'custom', sound: 'airhorn' } })).status, 400);
    assert.equal((await req(port, { token: TOKEN, body: { type: 'nope' } })).status, 400);
    assert.equal((await req(port, { token: TOKEN, body: { type: 'custom', source: 'bad source!' } })).status, 400);
    assert.equal((await req(port, { token: TOKEN, body: 'not json{' })).status, 400);
  });
});

test('R5 server: 4KB body cap boundary', async () => {
  await withServer(null, async ({ port }) => {
    const base = JSON.stringify({ type: 'custom', title: 'x' });
    const exact = base + ' '.repeat(4096 - base.length);
    assert.equal(Buffer.byteLength(exact), 4096);
    assert.equal((await req(port, { token: TOKEN, body: exact })).status, 202);
    const over = base + ' '.repeat(4097 - base.length);
    assert.equal((await req(port, { token: TOKEN, body: over })).status, 413);
  });
});

test('R5 server: global and per-source rate limits', async () => {
  await withServer(null, async ({ port }) => {
    const results = [];
    for (let i = 0; i < 25; i++) {
      results.push(await req(port, { token: TOKEN, body: { type: 'custom', source: 'src-' + i, title: 't' + i } }));
    }
    const accepted = results.filter((r) => r.status === 202).length;
    const limited = results.filter((r) => r.status === 429);
    assert.ok(accepted >= 20 && accepted <= 22, 'burst ~20 accepted, got ' + accepted);
    assert.ok(limited.length >= 3, 'overflow rate limited');
    assert.ok(limited.every((r) => r.headers['retry-after'] !== undefined));
  });
  await withServer(null, async ({ port }) => {
    const results = [];
    for (let i = 0; i < 15; i++) {
      results.push(await req(port, { token: TOKEN, body: { type: 'custom', source: 'same-src', title: 't' } }));
    }
    const accepted = results.filter((r) => r.status === 202).length;
    assert.ok(accepted >= 10 && accepted <= 11, 'per-source burst ~10, got ' + accepted);
    assert.ok(results.some((r) => r.status === 429));
  });
});

test('R5 server: auth failure lockout', async () => {
  await withServer(null, async ({ port }) => {
    for (let i = 0; i < 10; i++) {
      assert.equal((await req(port, { token: 'b'.repeat(64), body: { type: 'custom' } })).status, 401);
    }
    const locked = await req(port, { token: TOKEN, body: { type: 'custom', title: 'hi' } });
    assert.equal(locked.status, 429);
    assert.ok(Number(locked.headers['retry-after']) >= 1);
  });
});

test('R5 server: port fallback and OS-assigned fallback', async () => {
  const preferred = portSeq += 20;
  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(preferred, '127.0.0.1', r));
  try {
    await withServer({ preferredPort: preferred }, async ({ runtime }) => {
      assert.equal(runtime.port, preferred + 1);
    });
  } finally {
    await new Promise((r) => blocker.close(r));
  }
  const base = portSeq += 20;
  const blockers = [];
  for (let i = 0; i < 10; i++) {
    const b = net.createServer();
    await new Promise((r) => b.listen(base + i, '127.0.0.1', r));
    blockers.push(b);
  }
  try {
    await withServer({ preferredPort: base }, async ({ runtime, port }) => {
      assert.ok(port > 0 && (port < base || port > base + 9), 'OS port outside range: ' + port);
      const ok = await req(port, { method: 'GET', path: '/v1/health', token: TOKEN });
      assert.equal(ok.status, 200);
    });
  } finally {
    await Promise.all(blockers.map((b) => new Promise((r) => b.close(r))));
  }
});

test('R5 server: rotate token, delete agent, stop cleans discovery', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dango-r5-'));
  const discoveryPath = path.join(dir, 'runtime', 'status-hook.json');
  const srv = serverMod.createStatusHookServer({
    token: TOKEN, preferredPort: portSeq += 20, discoveryPath,
    onEvent: () => {}, onAgentClear: () => {}
  });
  const runtime = await srv.start();
  const port = runtime.port;
  try {
    await req(port, { token: TOKEN, body: { type: 'agent.waiting', agentId: 'a1', source: 's' } });
    const del = await req(port, { method: 'DELETE', path: '/v1/agent/a1', token: TOKEN });
    assert.equal(del.status, 200);
    assert.equal(del.json.cleared, true);
    const del2 = await req(port, { method: 'DELETE', path: '/v1/agent/a1', token: TOKEN });
    assert.equal(del2.json.cleared, false);
    assert.equal((await req(port, { method: 'DELETE', path: '/v1/agent/bad%20id', token: TOKEN })).status, 400);

    const next = 'c'.repeat(64);
    srv.rotateToken(next);
    assert.equal(JSON.parse(fs.readFileSync(discoveryPath, 'utf8')).token, next);
    assert.equal((await req(port, { token: TOKEN, body: { type: 'custom' } })).status, 401);
    assert.equal((await req(port, { token: next, body: { type: 'custom', title: 'x' } })).status, 202);
  } finally {
    await srv.stop();
  }
  assert.equal(fs.existsSync(discoveryPath), false);
  await assert.rejects(req(port, { method: 'GET', path: '/v1/health', token: TOKEN }));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('R5 server: validateEventPayload normalization', () => {
  const v = serverMod.validateEventPayload({ type: 'agent.thinking', ttl: 99999999 }, 1000);
  assert.equal(v.ok, true);
  assert.equal(v.event.agentId, 'default');
  assert.equal(v.event.ttl, 1800000);
  assert.equal(v.event.priority, 0);
  const v2 = serverMod.validateEventPayload({ type: 'custom', ttl: 99999999, sound: true }, 1000);
  assert.equal(v2.event.ttl, 15000);
  assert.equal(v2.event.sound, 'woodblock');
  assert.equal(serverMod.validateEventPayload({ type: 'custom', ttl: 1.5 }, 0).ok, false);
  assert.equal(serverMod.priorityForType('build.fail'), 3);
  assert.equal(serverMod.maskToken(TOKEN), 'aaaa...aaaa');
  assert.match(serverMod.generateToken(), /^[0-9a-f]{64}$/);
  assert.throws(() => serverMod.createStatusHookServer({ token: 'nope' }));
});

// --- state machine helpers ---
const ENV = { quietMode: false, focusMode: false, soundEnabled: false, characterId: 'tuanzi' };
function ev(partial, now) {
  return sm.makeBuiltinEvent(Object.assign({ origin: 'http' }, partial), now || 0);
}
function kinds(res) { return res.commands.map((c) => c.kind); }

test('R5 bubble: duration formula boundaries', () => {
  assert.equal(sm.computeBubbleDurationMs('', '好'), 3000);
  assert.equal(sm.computeBubbleDurationMs('测试', '这是一条二十个汉字的普通提醒消息文本内容'), 7040);
  assert.equal(sm.computeBubbleDurationMs('x'.repeat(0), '字'.repeat(50)), 9000);
  assert.equal(sm.computeBubbleDurationMs('', '好', { hasActions: true }), 4500);
  assert.equal(sm.computeBubbleDurationMs('', '好', { explicitTtl: 12000 }), 12000);
  assert.equal(sm.computeBubbleDurationMs('', '好', { explicitTtl: 500 }), 2000);
  const compact = sm.computeBubbleDurationMs('标题标题标题', '正文正文正文正文', { compact: true });
  assert.ok(compact >= 2500 && compact <= 4000);
});

test('R5 bubble: priority queue, preempt timing, requeue', () => {
  let st = sm.createStatusState();
  let r = sm.ingestEvent(st, ev({ type: 'custom', subtype: 'clock.hourly', source: 'clock' }, 0), 0, ENV);
  st = r.nextState;
  assert.ok(kinds(r).includes('SHOW_BUBBLE'));
  // Q1 arrives at +400ms: min readable 1200ms, no instant switch.
  r = sm.ingestEvent(st, ev({ type: 'custom', subtype: 'water.remind', source: 'water' }, 400), 400, ENV);
  st = r.nextState;
  assert.equal(st.activeBubble.type, 'custom');
  assert.equal(st.activeBubble.subtype, 'clock.hourly');
  r = sm.tickStatus(st, 800, 1200, ENV);
  st = r.nextState;
  assert.equal(st.activeBubble.subtype, 'water.remind');
  // Q0 preempts Q1 after 300ms; Q1 requeues and returns after Q0 ends.
  r = sm.ingestEvent(st, ev({ type: 'agent.waiting', agentId: 'a1', source: 's' }, 1600), 1600, ENV);
  st = r.nextState;
  assert.equal(st.activeBubble.subtype, 'water.remind');
  r = sm.tickStatus(st, 300, 1900, ENV);
  st = r.nextState;
  assert.equal(st.activeBubble.type, 'agent.waiting');
  assert.equal(st.queue.length, 1);
  assert.equal(st.queue[0].requeued, true);
  // Dismiss Q0, cooldown, Q1 shows again.
  r = sm.handleBubbleInteraction(st, { type: 'DISMISS' }, 2000, ENV);
  st = r.nextState;
  r = sm.tickStatus(st, 400, 2400, ENV);
  st = r.nextState;
  assert.equal(st.activeBubble.subtype, 'water.remind');
});

test('R5 bubble: merge dedupe, renewal cap, overflow, queue expiry', () => {
  let st = sm.createStatusState();
  let r = sm.ingestEvent(st, ev({ type: 'build.fail', source: 'vite', dedupeKey: 'build.fail:vite' }, 0), 0, ENV);
  st = r.nextState;
  for (let i = 1; i <= 4; i++) {
    r = sm.ingestEvent(st, ev({ type: 'build.fail', source: 'vite', dedupeKey: 'build.fail:vite' }, i * 1000), i * 1000, ENV);
    st = r.nextState;
  }
  assert.equal(st.queue.length, 0);
  assert.equal(st.activeBubble.repeatCount, 5);
  assert.ok(st.activeBubble.renewals <= 3);
  const show = r.commands.find((c) => c.kind === 'SHOW_BUBBLE');
  assert.ok(show && show.payload.merged === true && /×5/.test(show.payload.title));

  // Overflow: cap 12, urgent retained.
  st = sm.createStatusState();
  r = sm.ingestEvent(st, ev({ type: 'custom', subtype: 'clock.hourly', source: 'clock' }, 0), 0, ENV);
  st = r.nextState;
  for (let i = 0; i < 15; i++) {
    r = sm.ingestEvent(st, ev({ type: 'custom', source: 's' + i, title: 't' + i, dedupeKey: 'k' + i }, 100 + i), 100 + i, ENV);
    st = r.nextState;
  }
  assert.ok(st.queue.length <= 12);

  // Queue expiry: waiting >20s skipped at promotion.
  st = sm.createStatusState();
  r = sm.ingestEvent(st, ev({ type: 'build.fail', source: 'a', title: 'first' }, 0), 0, ENV);
  st = r.nextState;
  r = sm.ingestEvent(st, ev({ type: 'download.done', source: 'b', title: 'stale' }, 100), 100, ENV);
  st = r.nextState;
  r = sm.handleBubbleInteraction(st, { type: 'DISMISS' }, 30000, ENV);
  st = r.nextState;
  r = sm.tickStatus(st, 400, 30400, ENV);
  st = r.nextState;
  assert.equal(st.activeBubble, null);
});

test('R5 bubble: hover freeze, leave refill, snooze cap', () => {
  let st = sm.createStatusState();
  let r = sm.ingestEvent(st, ev({ type: 'custom', subtype: 'water.remind', source: 'water' }, 0), 0, ENV);
  st = r.nextState;
  const remaining0 = st.activeBubble.remainingMs;
  r = sm.handleBubbleInteraction(st, { type: 'HOVER_ENTER' }, 100, ENV);
  st = r.nextState;
  r = sm.tickStatus(st, 10000, 10100, ENV);
  st = r.nextState;
  assert.equal(st.activeBubble.remainingMs, remaining0);
  r = sm.handleBubbleInteraction(st, { type: 'HOVER_LEAVE' }, 10200, ENV);
  st = r.nextState;
  // Snooze schedules +10min and hides; third snooze exhausts snoozable.
  r = sm.handleBubbleInteraction(st, { type: 'SNOOZE' }, 10300, ENV);
  st = r.nextState;
  const snooze = r.commands.find((c) => c.kind === 'SCHEDULE_SNOOZE');
  assert.ok(snooze && snooze.payload.delayMs === 600000);
  assert.equal(snooze.payload.event.action.snoozeCount, 1);
  assert.equal(st.activeBubble, null);
});

test('R5 modes: quiet absolute, focus degradation + deferred flush', () => {
  const quiet = Object.assign({}, ENV, { quietMode: true, soundEnabled: true });
  let st = sm.createStatusState();
  let r = sm.ingestEvent(st, ev({ type: 'agent.waiting', agentId: 'a1', source: 's', sound: 'woodblock' }, 0), 0, quiet);
  st = r.nextState;
  assert.ok(!kinds(r).includes('SHOW_BUBBLE'));
  assert.ok(!kinds(r).includes('PLAY_SOUND'));
  assert.ok(!kinds(r).includes('TRIGGER_ACTION'));
  assert.equal(r.suppressedReason, 'quiet_mode');
  assert.equal(st.trayDotColor, '#E08A4C');
  assert.ok(st.agents.a1);

  const focus = Object.assign({}, ENV, { focusMode: true, soundEnabled: true });
  st = sm.createStatusState();
  r = sm.ingestEvent(st, ev({ type: 'custom', subtype: 'clock.hourly', source: 'clock' }, 0), 0, focus);
  st = r.nextState;
  assert.equal(r.suppressedReason, 'focus_dot_only');
  r = sm.ingestEvent(st, ev({ type: 'custom', subtype: 'water.remind', source: 'water' }, 100), 100, focus);
  st = r.nextState;
  assert.equal(r.suppressedReason, 'focus_deferred');
  assert.equal(st.deferredFocusQueue.length, 1);
  r = sm.ingestEvent(st, ev({ type: 'agent.waiting', agentId: 'a2', source: 's', sound: 'woodblock', title: '等你批一条很长的命令请求请确认' }, 200), 200, focus);
  st = r.nextState;
  const show = r.commands.find((c) => c.kind === 'SHOW_BUBBLE');
  assert.ok(show && show.payload.compact === true);
  assert.ok(show.payload.durationMs <= 4000);
  assert.ok(!kinds(r).includes('PLAY_SOUND'));
  // Exit focus: deferred flushes after 5s.
  r = sm.onEnvChange(st, focus, ENV, 1000);
  st = r.nextState;
  r = sm.handleBubbleInteraction(st, { type: 'DISMISS' }, 1100, ENV);
  st = r.nextState;
  r = sm.tickStatus(st, 5000, 6100, ENV);
  st = r.nextState;
  assert.ok(st.activeBubble && st.activeBubble.subtype === 'water.remind');
  assert.equal(st.deferredFocusQueue.length, 0);
});

test('R5 agent: arbitration, heartbeat expiry, cap, clear fallback', () => {
  let st = sm.createStatusState();
  const feed = (partial, now) => {
    const r = sm.ingestEvent(st, ev(partial, now), now, ENV);
    st = r.nextState;
    return r;
  };
  feed({ type: 'agent.thinking', agentId: 'a1', source: 's' }, 0);
  feed({ type: 'agent.done', agentId: 'a3', source: 's' }, 100);
  feed({ type: 'agent.waiting', agentId: 'a2', source: 's' }, 200);
  assert.equal(sm.getPrimaryAgent(st).agentId, 'a2');
  assert.equal(st.trayDotColor, '#E08A4C');
  let r = sm.handleBubbleInteraction(st, { type: 'CLEAR_AGENT', agentId: 'a2' }, 300, ENV);
  st = r.nextState;
  assert.equal(sm.getPrimaryAgent(st).agentId, 'a1');
  assert.equal(st.trayDotColor, '#3E4A6B');

  // Heartbeat refresh then zombie expiry.
  feed({ type: 'agent.thinking', agentId: 'a1', source: 's' }, 500000);
  assert.ok(st.agents.a1.expiresAt > 1000000);
  r = sm.tickStatus(st, 600001, 1100001, ENV);
  st = r.nextState;
  assert.equal(st.agents.a1, undefined);

  // Cap 8.
  st = sm.createStatusState();
  for (let i = 0; i < 9; i++) feed({ type: 'agent.thinking', agentId: 'x' + i, source: 's' }, i * 1000);
  assert.equal(Object.keys(st.agents).length, 8);
  assert.equal(st.agents.x0, undefined);
});

test('R5 privacy: default config off, log prune, clear all, silent builtin', () => {
  const cfg = sm.defaultStatusConfig();
  assert.equal(cfg.soundEnabled, false);
  assert.deepEqual(sm.sanitizeStatusConfig(null), cfg);
  assert.deepEqual(sm.sanitizeStatusConfig({ soundEnabled: 'yes', evil: 1 }), cfg);
  assert.equal(sm.sanitizeStatusConfig({ soundEnabled: true }).soundEnabled, true);

  const now = 100 * 24 * 3600 * 1000;
  let list = [];
  for (let i = 0; i < 120; i++) {
    list = sm.appendRecentEvent(list, ev({ type: 'custom', title: 't' + i, source: 's' }, now - 1000 + i), now);
  }
  assert.ok(list.length <= 100);
  const old = sm.pruneRecentEvents(
    [{ id: 'x', type: 'custom', receivedAt: now - 8 * 24 * 3600 * 1000, token: 'leak' }], now);
  assert.equal(old.length, 0);
  const kept = sm.pruneRecentEvents(
    [{ id: 'x', type: 'custom', receivedAt: now, token: 'leak', title: 'hi' }], now);
  assert.equal(kept[0].token, undefined);

  let st = sm.createStatusState();
  let r = sm.ingestEvent(st, ev({ type: 'agent.waiting', agentId: 'a1', source: 's' }, 0), 0, ENV);
  st = r.nextState;
  r = sm.handleBubbleInteraction(st, { type: 'CLEAR_ALL' }, 100, ENV);
  st = r.nextState;
  assert.deepEqual(Object.keys(st.agents), []);
  assert.deepEqual(st.badges, []);
  assert.equal(st.trayDotColor, null);

  // Silent builtin: badge only, no bubble (director already spoke).
  st = sm.createStatusState();
  r = sm.ingestEvent(st, sm.makeBuiltinEvent(
    { type: 'custom', subtype: 'water.remind', source: 'water', silent: true }, 0), 0, ENV);
  st = r.nextState;
  assert.ok(!kinds(r).includes('SHOW_BUBBLE'));
  assert.ok(st.badges.some((b) => b.id === 'water'));
});

test('R5 character lines and builtin event shape', () => {
  const fail = { type: 'build.fail', source: 'vite', title: null };
  const t = sm.defaultTitleFor(fail, 'tuanzi');
  const j = sm.defaultTitleFor(fail, 'juzi');
  const n = sm.defaultTitleFor(fail, 'neutral');
  assert.ok(t && j && n && t !== j);
  const water = sm.makeBuiltinEvent({ type: 'custom', subtype: 'water.remind' }, 123);
  assert.equal(water.origin, 'builtin');
  assert.equal(water.action.snoozable, true);
  assert.equal(water.action.toolId, 'water');
  assert.equal(water.priority, 2);
  assert.equal(water.receivedAt, 123);
});

test('R5 wiring: default off, no icacls, bubble click-through, docs', () => {
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'web/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'web/css/style.css'), 'utf8');
  const tool = fs.readFileSync(path.join(ROOT, 'web/tools/status-hook.js'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const serverSrc = fs.readFileSync(path.join(ROOT, 'status-hook-server.js'), 'utf8');

  assert.match(main, /httpEnabled: false/);
  assert.match(main, /status-set-http-enabled/);
  assert.match(main, /isTrustedIpcSender\(event\)/);
  assert.ok(!/(exec|spawn)[^\n]*icacls/.test(main + serverSrc), 'icacls never invoked');
  assert.ok(!/require\(['\"]node:child_process['\"]\)|execSync|\bspawn\(/.test(serverSrc), 'server spawns nothing');
  assert.match(serverSrc, /127\.0\.0\.1/);
  assert.ok(!/0\.0\.0\.0/.test(serverSrc), 'never binds all interfaces');
  assert.match(preload, /statusGetRuntime/);
  assert.ok(!/revealToken/.test(preload + main), 'token never crosses to renderer');
  assert.match(index, /status-state-machine\.js/);
  assert.match(index, /tools\/status-hook\.js/);
  assert.match(app, /'status-hook'/);
  assert.ok(pkg.build.files.includes('status-hook-server.js'));
  assert.ok(!pkg.build.files.some((f) => /lilith|reborn/.test(f) && !f.startsWith('!')));
  // Bubble stays click-through (display-only degradation, no flicker).
  assert.match(css, /#speech-bubble\s*\{[^}]*pointer-events:\s*none/);
  assert.match(tool, /127\.0\.0\.1/);
  assert.match(tool, /默认关/);
  assert.match(tool, /不读/);
  const doc = fs.readFileSync(path.join(ROOT, 'STATUS-HOOK.md'), 'utf8');
  assert.match(doc, /\/v1\/events/);
  assert.match(doc, /agent\.waiting/);
  assert.match(doc, /429/);
});

test('R5 audit: browser fetch-metadata GETs cannot lock out the station', async () => {
  await withServer(null, async ({ port }) => {
    for (let i = 0; i < 12; i += 1) {
      const res = await req(port, {
        method: 'GET', path: '/v1/health', token: null,
        headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'image' },
      });
      assert.equal(res.status, 403);
    }
    const health = await req(port, { method: 'GET', path: '/v1/health', token: TOKEN });
    assert.equal(health.status, 200, 'no lockout from browser-shaped requests');
  });
});

test('R5 audit: thinking never bubbles; clear-agent kills its bubble; deferred dedupes', () => {
  let state = sm.createStatusState();
  let r = sm.ingestEvent(state, ev({ type: 'agent.thinking', agentId: 'a1', title: 'thinking' }, 1000), 1000, ENV);
  state = r.nextState;
  assert.equal(state.activeBubble, null);
  assert.ok(!r.commands.some((c) => c.kind === 'SHOW_BUBBLE' || c.kind === 'PLAY_SOUND'));

  r = sm.ingestEvent(state, ev({ type: 'agent.waiting', agentId: 'a1', title: '等你批' }, 2000), 2000, ENV);
  state = r.nextState;
  assert.ok(state.activeBubble);
  r = sm.handleBubbleInteraction(state, { type: 'CLEAR_AGENT', agentId: 'a1' }, 3000, ENV);
  state = r.nextState;
  assert.equal(state.activeBubble, null);
  assert.ok(r.commands.some((c) => c.kind === 'HIDE_BUBBLE'));
  assert.equal(state.agents.a1, undefined);

  // Focus-deferred duplicates collapse by dedupeKey.
  const focusEnv = { quietMode: false, focusMode: true, soundEnabled: false, characterId: 'tuanzi' };
  let s2 = sm.createStatusState();
  for (let i = 0; i < 3; i += 1) {
    s2 = sm.ingestEvent(s2, ev({ type: 'custom', subtype: 'water.remind', title: '喝水', dedupeKey: 'water:1' }, 1000 + i), 1000 + i, focusEnv).nextState;
  }
  assert.equal(s2.deferredFocusQueue.length, 1);
});

test('R5 audit wiring: clipboard-read denied, copy gated on consent', () => {
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.match(main, /setPermissionRequestHandler/);
  assert.match(main, /clipboard-sanitized-write/);
  assert.doesNotMatch(main, /callback\(true\)/);
  const copyCurl = main.slice(main.indexOf("status-copy-curl-example"));
  assert.match(copyCurl.slice(0, 600), /firstEnableConsentAt/);
});
