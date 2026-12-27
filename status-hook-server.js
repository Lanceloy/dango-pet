'use strict';

/**
 * Local status-hook HTTP ingress server (zero-dependency CommonJS).
 *
 * Security boundaries:
 * - Loopback only: binds exclusively to 127.0.0.1 and requires an exact
 *   `Host: 127.0.0.1:<port>` header; any request with an `Origin` header is rejected.
 * - Host-controlled lifecycle: requiring this module never starts a server; the host
 *   decides whether and when to call `start()`.
 * - No outbound network calls, no `electron` dependency, no `child_process` / `icacls`.
 * - Tokens are compared in constant time (`crypto.timingSafeEqual`) and are never logged.
 */

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CONFIG = Object.freeze({
  VERSION: '1',
  HOST: '127.0.0.1',
  DEFAULT_PORT: 47821,
  PORT_SCAN_COUNT: 10,
  MAX_CONNECTIONS: 16,
  HEADERS_TIMEOUT_MS: 2000,
  REQUEST_TIMEOUT_MS: 3000,
  KEEP_ALIVE_TIMEOUT_MS: 5000,
  MAX_BODY_BYTES: 4096,
  AUTH_MAX_FAILURES: 10,
  AUTH_LOCKOUT_MS: 30000,
  GLOBAL_RATE_PER_SEC: 10,
  GLOBAL_RATE_BURST: 20,
  SOURCE_RATE_PER_SEC: 5,
  SOURCE_RATE_BURST: 10,
  MAX_TRACKED_AGENTS: 64,
  MAX_SOURCE_BUCKETS: 256,
  MIN_TTL_MS: 2000,
  MAX_TTL_MS: 15000,
  MAX_AGENT_HOLD_TTL_MS: 1800000,
  MAX_TITLE_LEN: 60,
  MAX_BODY_LEN: 200,
  MAX_DEDUPE_KEY_LEN: 64,
  DISCOVERY_FILE_MODE: 0o600,
});

const TOKEN_RE = /^[0-9a-f]{64}$/;
const IDENTIFIER_RE = /^[a-zA-Z0-9._-]{1,32}$/;
const EVENT_ID_CHARS = '0123456789abcdefghijklmnopqrstuvwxyz';

const ALLOWED_FIELDS = new Set([
  'type',
  'title',
  'body',
  'level',
  'ttl',
  'icon',
  'sound',
  'source',
  'agentId',
  'dedupeKey',
]);

const EVENT_TYPES = new Set([
  'focus.start',
  'focus.end',
  'build.success',
  'build.fail',
  'download.done',
  'agent.thinking',
  'agent.waiting',
  'agent.done',
  'agent.error',
  'custom',
]);

const EVENT_LEVELS = new Set(['info', 'success', 'warn', 'error']);

const ALLOWED_ICONS = new Set([
  'star',
  'badge',
  'hat',
  'bell',
  'coffee',
  'water',
  'wrench',
  'hammer',
  'check',
  'cross',
  'question',
  'bolt',
  'wifi',
  'clock',
  'cookie',
  'scroll',
]);

const ALLOWED_SOUNDS = new Set(['chime', 'woodblock', 'spur']);

const DEFAULT_LEVEL_BY_TYPE = Object.freeze({
  'build.success': 'success',
  'agent.done': 'success',
  'focus.end': 'success',
  'download.done': 'success',
  'build.fail': 'error',
  'agent.error': 'error',
  'agent.waiting': 'warn',
  'focus.start': 'info',
  'agent.thinking': 'info',
  custom: 'info',
});

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function maskToken(token) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

function generateEventId() {
  // Rejection sampling (252 = 36 * 7) avoids modulo bias for 36-char alphabet.
  let out = 'evt_';
  while (out.length < 16) {
    const buf = crypto.randomBytes(16);
    for (let i = 0; i < buf.length && out.length < 16; i += 1) {
      if (buf[i] < 252) {
        out += EVENT_ID_CHARS[buf[i] % 36];
      }
    }
  }
  return out;
}

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function sanitizeText(value, maxLen) {
  let s = value.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
  while (/<[^>]*>/.test(s)) {
    s = s.replace(/<[^>]*>/g, '');
  }
  s = s.replace(/[<>]/g, '').trim();
  if (s.length > maxLen) {
    s = s.slice(0, maxLen);
  }
  return s.length > 0 ? s : null;
}

function sanitizeDedupeKey(value, maxLen) {
  let s = value.replace(/[\u0000-\u001F\u007F-\u009F<>]/g, '').trim();
  if (s.length > maxLen) {
    s = s.slice(0, maxLen);
  }
  return s.length > 0 ? s : null;
}

function priorityForType(type, level) {
  switch (type) {
    case 'agent.waiting':
    case 'agent.error':
    case 'build.fail':
      return 3;
    case 'focus.end':
      return 2;
    case 'build.success':
    case 'agent.done':
    case 'download.done':
    case 'focus.start':
      return 1;
    case 'agent.thinking':
      return 0;
    case 'custom':
      return level === 'warn' || level === 'error' || level === 'success' ? 1 : 0;
    default:
      return 0;
  }
}

function validateEventPayload(payload, nowMs) {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Payload must be a plain object' };
  }
  if (Object.getOwnPropertySymbols(payload).length > 0) {
    return { ok: false, error: 'Unknown field in payload' };
  }
  for (const key of Object.getOwnPropertyNames(payload)) {
    if (!ALLOWED_FIELDS.has(key)) {
      return { ok: false, error: `Unknown field: ${key}` };
    }
  }

  const { type } = payload;
  if (typeof type !== 'string' || !EVENT_TYPES.has(type)) {
    return { ok: false, error: 'Invalid or missing event type' };
  }

  let title = null;
  if (payload.title !== undefined) {
    if (typeof payload.title !== 'string') {
      return { ok: false, error: 'title must be a string' };
    }
    title = sanitizeText(payload.title, CONFIG.MAX_TITLE_LEN);
  }

  let body = null;
  if (payload.body !== undefined) {
    if (typeof payload.body !== 'string') {
      return { ok: false, error: 'body must be a string' };
    }
    body = sanitizeText(payload.body, CONFIG.MAX_BODY_LEN);
  }

  let level = DEFAULT_LEVEL_BY_TYPE[type] || 'info';
  if (payload.level !== undefined) {
    if (typeof payload.level !== 'string' || !EVENT_LEVELS.has(payload.level)) {
      return { ok: false, error: 'Invalid level' };
    }
    level = payload.level;
  }

  let ttl = null;
  if (payload.ttl !== undefined) {
    if (typeof payload.ttl !== 'number' || !Number.isInteger(payload.ttl)) {
      return { ok: false, error: 'ttl must be an integer' };
    }
    const maxTtl =
      type === 'agent.thinking' || type === 'agent.waiting'
        ? CONFIG.MAX_AGENT_HOLD_TTL_MS
        : CONFIG.MAX_TTL_MS;
    ttl = Math.min(maxTtl, Math.max(CONFIG.MIN_TTL_MS, payload.ttl));
  }

  let icon = null;
  if (payload.icon !== undefined) {
    if (typeof payload.icon !== 'string' || !ALLOWED_ICONS.has(payload.icon)) {
      return { ok: false, error: 'Invalid icon' };
    }
    icon = payload.icon;
  }

  let sound = null;
  if (payload.sound !== undefined && payload.sound !== false) {
    if (payload.sound === true) {
      sound = 'woodblock';
    } else if (typeof payload.sound === 'string' && ALLOWED_SOUNDS.has(payload.sound)) {
      sound = payload.sound;
    } else {
      return { ok: false, error: 'Invalid sound' };
    }
  }

  let source = 'external';
  if (payload.source !== undefined) {
    if (typeof payload.source !== 'string' || !IDENTIFIER_RE.test(payload.source)) {
      return { ok: false, error: 'Invalid source' };
    }
    source = payload.source;
  }

  let agentId = type.startsWith('agent.') ? 'default' : null;
  if (payload.agentId !== undefined) {
    if (typeof payload.agentId !== 'string' || !IDENTIFIER_RE.test(payload.agentId)) {
      return { ok: false, error: 'Invalid agentId' };
    }
    agentId = payload.agentId;
  }

  let dedupeKey = null;
  if (payload.dedupeKey !== undefined) {
    if (typeof payload.dedupeKey !== 'string') {
      return { ok: false, error: 'dedupeKey must be a string' };
    }
    dedupeKey = sanitizeDedupeKey(payload.dedupeKey, CONFIG.MAX_DEDUPE_KEY_LEN);
  }

  const receivedAt =
    typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const priority = priorityForType(type, level);

  return {
    ok: true,
    event: {
      id: generateEventId(),
      origin: 'http',
      type,
      subtype: null,
      title,
      body,
      level,
      priority,
      ttl,
      icon,
      sound,
      source,
      agentId,
      dedupeKey,
      action: {
        kind: 'open_tool',
        toolId: type.startsWith('focus.') ? 'pomodoro' : 'status-hook',
        snoozable: false,
        snoozeCount: 0,
      },
      receivedAt,
      suppressedReason: null,
    },
  };
}

function createTokenBucket(ratePerSec, burst, nowMs) {
  return { ratePerSec, burst, tokens: burst, lastRefill: nowMs };
}

function consumeBucket(bucket, nowMs) {
  const elapsedMs = Math.max(0, nowMs - bucket.lastRefill);
  if (elapsedMs > 0) {
    bucket.tokens = Math.min(
      bucket.burst,
      bucket.tokens + (elapsedMs * bucket.ratePerSec) / 1000
    );
    bucket.lastRefill = nowMs;
  }
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

function extractPresentedToken(headers) {
  const auth = headers.authorization;
  if (auth !== undefined) {
    if (typeof auth !== 'string') return null;
    const match = /^Bearer (.+)$/i.exec(auth);
    return match ? match[1] : null;
  }
  const xToken = headers['x-pet-token'];
  return typeof xToken === 'string' ? xToken : null;
}

function tokensEqual(presented, expectedBuf) {
  if (typeof presented !== 'string') return false;
  const presentedBuf = Buffer.from(presented, 'utf8');
  if (presentedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(presentedBuf, expectedBuf);
}

function invokeSafe(fn, arg) {
  if (typeof fn !== 'function') return;
  try {
    const result = fn(arg);
    if (result && typeof result.catch === 'function') {
      result.catch(() => {});
    }
  } catch (_) {
    // Host callback errors must never break the HTTP response path.
  }
}

function createStatusHookServer(opts) {
  if (!opts || typeof opts !== 'object') {
    throw new Error('Options object with a valid token is required');
  }
  if (typeof opts.token !== 'string' || !TOKEN_RE.test(opts.token)) {
    throw new Error('Invalid token: expected 64 lowercase hex characters');
  }

  const preferredPort =
    opts.preferredPort === undefined ? CONFIG.DEFAULT_PORT : opts.preferredPort;
  const discoveryPath =
    typeof opts.discoveryPath === 'string' && opts.discoveryPath.length > 0
      ? opts.discoveryPath
      : null;
  const onEvent = opts.onEvent;
  const onAgentClear = opts.onAgentClear;
  const now = typeof opts.now === 'function' ? opts.now : Date.now;

  let currentToken = opts.token;
  let currentTokenBuf = Buffer.from(currentToken, 'utf8');
  let server = null;
  let running = false;
  let actualPort = null;
  let startedAt = null;
  let startPromise = null;

  const envFlags = { quietMode: false, focusMode: false };
  const stats = { accepted: 0, rejected: 0, rateLimited: 0 };

  let authFailures = 0;
  let lockedUntil = 0;

  let globalBucket = createTokenBucket(
    CONFIG.GLOBAL_RATE_PER_SEC,
    CONFIG.GLOBAL_RATE_BURST,
    now()
  );
  const sourceBuckets = new Map();
  const seenAgents = new Map(); // agentId -> expiresAt (ms)

  function getRuntime() {
    return {
      running,
      host: CONFIG.HOST,
      port: running ? actualPort : null,
      tokenMasked: maskToken(currentToken),
      discoveryPath,
      stats: {
        accepted: stats.accepted,
        rejected: stats.rejected,
        rateLimited: stats.rateLimited,
      },
    };
  }

  function writeDiscoveryFile() {
    if (!discoveryPath || !running || actualPort === null) return;
    const dir = path.dirname(discoveryPath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmpPath = `${discoveryPath}.tmp`;
    const body = JSON.stringify(
      {
        version: CONFIG.VERSION,
        host: CONFIG.HOST,
        port: actualPort,
        token: currentToken,
        pid: process.pid,
        startedAt,
      },
      null,
      2
    );
    fs.writeFileSync(tmpPath, body, { mode: CONFIG.DISCOVERY_FILE_MODE });
    try {
      fs.chmodSync(tmpPath, CONFIG.DISCOVERY_FILE_MODE);
    } catch (_) {
      // Non-POSIX filesystems may ignore chmod.
    }
    fs.renameSync(tmpPath, discoveryPath);
  }

  function removeDiscoveryFile() {
    if (!discoveryPath) return;
    for (const target of [discoveryPath, `${discoveryPath}.tmp`]) {
      try { fs.unlinkSync(target); } catch (_) {}
    }
  }

  function sendJson(res, status, payload, extraHeaders) {
    if (status === 202) {
      stats.accepted += 1;
    } else if (status === 429) {
      stats.rateLimited += 1;
    } else if (status >= 400 && status < 500) {
      stats.rejected += 1;
    }

    if (res.writableEnded || res.destroyed) return;
    const body = JSON.stringify(payload);
    if (status >= 400 && !(extraHeaders && extraHeaders.Connection)) {
      extraHeaders = Object.assign({}, extraHeaders, { Connection: 'close' });
    }
    const headers = Object.assign(
      {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
      extraHeaders
    );
    res.writeHead(status, headers);
    res.end(body);
  }

  function destroyAfterResponse(req, res) {
    if (res.writableEnded) {
      try { req.destroy(); } catch (_) {}
    } else {
      res.once('finish', () => { try { req.destroy(); } catch (_) {} });
    }
  }

  function recordAuthFailure(nowMs) {
    authFailures += 1;
    if (authFailures >= CONFIG.AUTH_MAX_FAILURES) {
      lockedUntil = nowMs + CONFIG.AUTH_LOCKOUT_MS;
      authFailures = 0;
    }
  }

  function computeSuppressedReason(priority) {
    if (envFlags.quietMode) return 'quiet_mode';
    if (envFlags.focusMode && priority === 2) return 'focus_deferred';
    if (envFlags.focusMode && priority < 2) return 'focus_dot_only';
    return null;
  }

  function consumeSourceBucket(source, nowMs) {
    let bucket = sourceBuckets.get(source);
    if (!bucket) {
      if (sourceBuckets.size >= CONFIG.MAX_SOURCE_BUCKETS) {
        const oldestKey = sourceBuckets.keys().next().value;
        sourceBuckets.delete(oldestKey);
      }
      bucket = createTokenBucket(
        CONFIG.SOURCE_RATE_PER_SEC,
        CONFIG.SOURCE_RATE_BURST,
        nowMs
      );
      sourceBuckets.set(source, bucket);
    }
    return consumeBucket(bucket, nowMs);
  }

  function trackAgent(agentId, ttlMs) {
    const nowMs = now();
    for (const [id, expiresAt] of seenAgents) {
      if (expiresAt <= nowMs) seenAgents.delete(id);
    }
    seenAgents.delete(agentId);
    // R12 audit: referenced non-existent CONFIG keys (undefined) -> NaN expiry,
    // agents never expired and DELETE always reported cleared:false whenever
    // the event carried an explicit ttl. Agent holds may run to the 30min
    // hold cap (thinking/waiting), matching validateEventPayload.
    const ttl = typeof ttlMs === 'number' && Number.isFinite(ttlMs)
      ? Math.min(Math.max(ttlMs, CONFIG.MIN_TTL_MS), CONFIG.MAX_AGENT_HOLD_TTL_MS)
      : 10 * 60 * 1000;
    seenAgents.set(agentId, nowMs + ttl);
    while (seenAgents.size > CONFIG.MAX_TRACKED_AGENTS) {
      const oldest = seenAgents.keys().next().value;
      seenAgents.delete(oldest);
    }
  }

  function handlePostEvents(req, res) {
    const contentType = req.headers['content-type'];
    if (
      typeof contentType !== 'string' ||
      !contentType.trim().toLowerCase().startsWith('application/json')
    ) {
      sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json' });
      destroyAfterResponse(req, res);
      return;
    }

    const chunks = [];
    let totalBytes = 0;
    let finished = false;

    const declaredLength = req.headers['content-length'];
    if (declaredLength !== undefined) {
      const len = Number(declaredLength);
      if (Number.isFinite(len) && len > CONFIG.MAX_BODY_BYTES) {
        abortTooLarge(req, res);
        return;
      }
    }

    function abortTooLarge(request, response) {
      if (finished) return;
      finished = true;
      stats.rejected += 1;
      request.pause();
      if (!response.writableEnded && !response.destroyed) {
        const body = JSON.stringify({ ok: false, error: 'Payload too large' });
        response.writeHead(413, {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          Connection: 'close',
        });
        response.end(body, () => {
          request.destroy();
        });
      } else {
        request.destroy();
      }
    }

    req.on('data', (chunk) => {
      if (finished) return;
      totalBytes += chunk.length;
      if (totalBytes > CONFIG.MAX_BODY_BYTES) {
        abortTooLarge(req, res);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (finished) return;
      finished = true;

      let parsed;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch (_) {
        sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
        return;
      }

      const eventNowMs = now();
      const validated = validateEventPayload(parsed, eventNowMs);
      if (!validated.ok) {
        sendJson(res, 400, { ok: false, error: validated.error });
        return;
      }

      const { event } = validated;
      if (!consumeSourceBucket(event.source, eventNowMs)) {
        sendJson(
          res,
          429,
          { ok: false, error: 'Source rate limit exceeded' },
          { 'Retry-After': '1' }
        );
        return;
      }

      if (event.type.startsWith('agent.') && event.agentId) {
        trackAgent(event.agentId, event.ttl);
      }

      event.suppressedReason = computeSuppressedReason(event.priority);
      invokeSafe(onEvent, event);

      sendJson(res, 202, {
        ok: true,
        id: event.id,
        accepted: true,
        suppressedReason: event.suppressedReason,
      });
    });

    req.on('error', () => {
      finished = true;
    });

    req.on('aborted', () => {
      finished = true;
    });
  }

  function handleRequest(req, res) {
    const expectedHost = `${CONFIG.HOST}:${actualPort}`;
    const nowMs = now();

    // 1. Hard browser/rebinding boundary: reject Origin and non-loopback Host (never counts as auth failure).
    if (
      req.headers.origin !== undefined ||
      req.headers.referer !== undefined ||
      req.headers['sec-fetch-site'] !== undefined ||
      req.headers['sec-fetch-mode'] !== undefined ||
      req.headers['sec-fetch-dest'] !== undefined ||
      req.headers['sec-fetch-user'] !== undefined ||
      req.headers.host !== expectedHost
    ) {
      sendJson(res, 403, { ok: false, error: 'Forbidden' });
      destroyAfterResponse(req, res);
      return;
    }

    // 2. Auth lockout window: reject all requests without extending lockout.
    if (lockedUntil > nowMs) {
      const retryAfter = Math.max(1, Math.ceil((lockedUntil - nowMs) / 1000));
      sendJson(
        res,
        429,
        { ok: false, error: 'Too many authentication failures' },
        { 'Retry-After': String(retryAfter) }
      );
      destroyAfterResponse(req, res);
      return;
    }
    if (lockedUntil > 0 && nowMs >= lockedUntil) {
      lockedUntil = 0;
      authFailures = 0;
    }

    // 3. Parse URL and reject query-string tokens even if header token is valid.
    const rawUrl = typeof req.url === 'string' ? req.url : '/';
    if (!rawUrl.startsWith('/')) {
      sendJson(res, 400, { ok: false, error: 'Invalid request target' });
      destroyAfterResponse(req, res);
      return;
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl, `http://${expectedHost}`);
    } catch (_) {
      sendJson(res, 400, { ok: false, error: 'Malformed URL' });
      destroyAfterResponse(req, res);
      return;
    }

    let hasQueryToken = false;
    for (const key of parsedUrl.searchParams.keys()) {
      if (key.toLowerCase() === 'token') {
        hasQueryToken = true;
        break;
      }
    }
    if (hasQueryToken) {
      recordAuthFailure(nowMs);
      sendJson(res, 401, { ok: false, error: 'Token must not be passed in URL query' });
      destroyAfterResponse(req, res);
      return;
    }

    // 4. Constant-time token authentication.
    const presented = extractPresentedToken(req.headers);
    if (!tokensEqual(presented, currentTokenBuf)) {
      recordAuthFailure(nowMs);
      sendJson(res, 401, { ok: false, error: 'Unauthorized' });
      destroyAfterResponse(req, res);
      return;
    }
    authFailures = 0;

    // Global rate limit covers every authenticated route (health/delete
    // included), not just event posts.
    if (!consumeBucket(globalBucket, nowMs)) {
      sendJson(res, 429, { ok: false, error: 'Rate limit exceeded' }, { 'Retry-After': '1' });
      destroyAfterResponse(req, res);
      return;
    }

    // 5. Routing & method validation.
    const { pathname } = parsedUrl;
    const method = (req.method || '').toUpperCase();

    if (pathname === '/v1/health') {
      if (method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed' }, { Allow: 'GET' });
        destroyAfterResponse(req, res);
        return;
      }
      sendJson(res, 200, {
        ok: true,
        version: CONFIG.VERSION,
        quietMode: envFlags.quietMode,
        focusMode: envFlags.focusMode,
      });
      return;
    }

    if (pathname === '/v1/events') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed' }, { Allow: 'POST' });
        destroyAfterResponse(req, res);
        return;
      }
      handlePostEvents(req, res);
      return;
    }

    if (pathname.startsWith('/v1/agent/')) {
      const rawAgentSegment = pathname.slice('/v1/agent/'.length);
      if (!rawAgentSegment.includes('/')) {
        if (method !== 'DELETE') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, { Allow: 'DELETE' });
          destroyAfterResponse(req, res);
          return;
        }
        let agentId;
        try {
          agentId = decodeURIComponent(rawAgentSegment);
        } catch (_) {
          sendJson(res, 400, { ok: false, error: 'Invalid agentId' });
          return;
        }
        if (!IDENTIFIER_RE.test(agentId)) {
          sendJson(res, 400, { ok: false, error: 'Invalid agentId' });
          return;
        }
        const seenExpiry = seenAgents.get(agentId);
        const cleared = seenExpiry !== undefined && seenExpiry > now();
        seenAgents.delete(agentId);
        invokeSafe(onAgentClear, agentId);
        sendJson(res, 200, { ok: true, cleared });
        return;
      }
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
    destroyAfterResponse(req, res);
  }

  function tryListenOnPort(port) {
    return new Promise((resolve, reject) => {
      const srv = http.createServer(handleRequest);
      srv.maxConnections = CONFIG.MAX_CONNECTIONS;
      srv.headersTimeout = CONFIG.HEADERS_TIMEOUT_MS;
      srv.requestTimeout = CONFIG.REQUEST_TIMEOUT_MS;
      srv.keepAliveTimeout = CONFIG.KEEP_ALIVE_TIMEOUT_MS;

      const onError = (err) => {
        srv.removeListener('listening', onListening);
        if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
          resolve(null);
          return;
        }
        reject(err);
      };

      const onListening = () => {
        srv.removeListener('error', onError);
        // Permanent runtime error handler: a late server 'error' must
        // never crash the host process; fail closed and clean discovery.
        srv.on('error', (err) => {
          console.warn('[StatusHook] Server error:', err && err.message);
          if (server === srv) {
            running = false;
            actualPort = null;
            server = null;
            removeDiscoveryFile();
          }
        });
        srv.on('clientError', (_err, socket) => {
          try { socket.destroy(); } catch (_) {}
        });
        resolve(srv);
      };

      srv.once('error', onError);
      srv.once('listening', onListening);
      srv.listen(port, CONFIG.HOST);
    });
  }

  function buildPortCandidates() {
    if (preferredPort === 0) return [0];
    const ports = [];
    for (let i = 0; i < CONFIG.PORT_SCAN_COUNT; i += 1) {
      const candidate = preferredPort + i;
      if (candidate >= 1 && candidate <= 65535) {
        ports.push(candidate);
      }
    }
    ports.push(0);
    return ports;
  }

  async function startOnce() {
    if (running) return getRuntime();
    if (startPromise) return startPromise;

    startPromise = (async () => {
      try {
        let boundServer = null;
        for (const port of buildPortCandidates()) {
          boundServer = await tryListenOnPort(port);
          if (boundServer) break;
        }
        if (!boundServer) {
          throw new Error('Failed to bind status hook server on loopback');
        }

        const addr = boundServer.address();
        server = boundServer;
        actualPort = addr && typeof addr === 'object' ? addr.port : null;
        running = true;
        startedAt = now();
        globalBucket = createTokenBucket(
          CONFIG.GLOBAL_RATE_PER_SEC,
          CONFIG.GLOBAL_RATE_BURST,
          startedAt
        );

        if (discoveryPath) {
          try {
            writeDiscoveryFile();
          } catch (err) {
            running = false;
            actualPort = null;
            server = null;
            if (typeof boundServer.closeAllConnections === 'function') {
              boundServer.closeAllConnections();
            }
            await new Promise((res) => boundServer.close(() => res()));
            throw err;
          }
        }

        return getRuntime();
      } finally {
        startPromise = null;
      }
    })();

    return startPromise;
  }

  async function stopOnce() {
    const srv = server;
    server = null;
    running = false;
    actualPort = null;

    if (srv) {
      if (typeof srv.closeAllConnections === 'function') {
        srv.closeAllConnections();
      }
      await new Promise((resolve) => {
        srv.close(() => resolve());
      });
    }

    removeDiscoveryFile();
  }

  // Serialize start/stop so a stop finishing late can never delete the
  // discovery file of a newer start (and vice versa).
  let lifecycleChain = Promise.resolve();
  function enqueueLifecycle(op) {
    const run = lifecycleChain.then(op, op);
    lifecycleChain = run.catch(() => {});
    return run;
  }
  function start() { return enqueueLifecycle(startOnce); }
  function stop() { return enqueueLifecycle(stopOnce); }

  function rotateToken(newToken) {
    const nextToken = newToken === undefined ? generateToken() : newToken;
    if (typeof nextToken !== 'string' || !TOKEN_RE.test(nextToken)) {
      throw new Error('Invalid token: expected 64 lowercase hex characters');
    }
    const previousToken = currentToken;
    currentToken = nextToken;
    currentTokenBuf = Buffer.from(currentToken, 'utf8');
    if (running && discoveryPath) {
      try {
        writeDiscoveryFile();
      } catch (err) {
        currentToken = previousToken;
        currentTokenBuf = Buffer.from(currentToken, 'utf8');
        throw err;
      }
    }
    return getRuntime();
  }

  function setEnvFlags(flags) {
    if (!flags || typeof flags !== 'object') return;
    if (flags.quietMode !== undefined) {
      envFlags.quietMode = Boolean(flags.quietMode);
    }
    if (flags.focusMode !== undefined) {
      envFlags.focusMode = Boolean(flags.focusMode);
    }
  }

  function isRunning() {
    return running;
  }

  function address() {
    return running && server ? server.address() : null;
  }

  return {
    start,
    stop,
    rotateToken,
    setEnvFlags,
    getRuntime,
    isRunning,
    address,
  };
}

module.exports = {
  createStatusHookServer,
  generateToken,
  maskToken,
  validateEventPayload,
  priorityForType,
  CONFIG,
};
