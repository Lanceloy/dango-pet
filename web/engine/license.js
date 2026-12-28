window.PetApp = window.PetApp || {};

(function () {
  // =======================================================
  // 轻量化授权配置（上线前只需改这 3 项）
  // =======================================================
  const CONFIG = {
    // 部署 license-worker 后，把 Worker 地址填在这里（留空则仅支持演示测试码）
    // 例如: 'https://dango-license.你的账号.workers.dev'
    apiBaseUrl: 'https://dango-pet-license.hongtaoyu94.workers.dev',

    // 免费版允许导入的自定义角色数量（设为 1 让免费用户先体验，第 2 个起提示升级 Pro）
    freeCustomCharLimit: 1,

    // 是否启用本地测试激活码（正式商业发布前改成 false）
    enableDemoKey: false,
    demoKey: 'DANGO-PRO-DEMO',

    // P0-6 signed-token skeleton (NOT yet enabled — server must issue first):
    // When the license Worker starts signing tokens as
    //   base64url(header).base64url(payload).base64url(ed25519-signature)
    // with payload {deviceId, iat, expiresAt, keyMask}, paste the Ed25519
    // public key JWK here and flip requireSignedToken to true. From then on
    // unsigned/forged tokens never grant Pro, online or offline. Until the
    // server side ships, this stays null/false and the mitigations below
    // (grace enforcement in isPro, tightened silent re-verify) are what run.
    // Server接入步骤见 README「Pro 授权签名接入（服务端待办）」。
    signedTokenPublicKeyJwk: null,
    requireSignedToken: false
  };

  const DEVICE_ID_RE = /^DP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
  const REQUEST_TIMEOUT_MS = 8000;
  // shortcut: client-side offline grace without cryptographic signature; upgrade when license-worker issues signed Ed25519/JWT tokens
  const OFFLINE_GRACE_MS = 14 * 24 * 60 * 60 * 1000;

  let storageRef = null;
  let state = {
    deviceId: '',
    isPro: false,
    keyMask: '',
    activatedAt: null,
    verifiedAt: null,
    expiresAt: null,
    token: null,
    provider: ''
  };
  const listeners = [];

  // R16 trial: one local 7-day Pro preview (commerce.js owns the terms).
  // Paid Pro (isPro) and trial access are deliberately separate:
  // hasProAccess() = paid || trial-active gates identity-layer features,
  // while isPro() stays paid-only so badges/activation never lie.
  let trial = { startedAt: 0, expiresAt: 0, lastSeenAt: 0, used: false };
  let trialTimer = null;

  function commerce() {
    return (window.PetApp && window.PetApp.commerce) || null;
  }
  function sanitizeTrial(raw) {
    const c = commerce();
    if (c) return c.sanitizeTrial(raw);
    // commerce.js loads before license.js; this fallback only guards a
    // partially deployed bundle and never grants a longer trial.
    const out = { startedAt: 0, expiresAt: 0, lastSeenAt: 0, used: false };
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const st = Number(raw.startedAt); const ex = Number(raw.expiresAt);
      if (Number.isFinite(st) && st > 0 && Number.isFinite(ex) && ex > st) {
        out.startedAt = st;
        out.expiresAt = Math.min(ex, st + 7 * 24 * 60 * 60 * 1000);
        out.used = true;
      }
      if (raw.used === true) out.used = true;
      const ls = Number(raw.lastSeenAt);
      if (Number.isFinite(ls) && ls > 0) out.lastSeenAt = ls;
    }
    return out;
  }
  function trialStatus(nowMs) {
    const c = commerce();
    if (c) return c.trialStatus(trial, nowMs);
    const now = Math.max(nowMs || Date.now(), trial.lastSeenAt || 0);
    if (!trial.used) return { status: 'available', startedAt: 0, expiresAt: 0, msLeft: 0, daysLeft: 0 };
    if (trial.expiresAt > now) {
      const msLeft = trial.expiresAt - now;
      return { status: 'active', startedAt: trial.startedAt, expiresAt: trial.expiresAt,
        msLeft, daysLeft: Math.max(1, Math.ceil(msLeft / 86400000)) };
    }
    return { status: 'expired', startedAt: trial.startedAt, expiresAt: trial.expiresAt, msLeft: 0, daysLeft: 0 };
  }
  function touchTrialClock() {
    // Persist the high-water mark so a rolled-back clock cannot stretch
    // the trial across restarts. Only writes when it actually advances
    // by a minute, to avoid storage churn on every gate check.
    const now = Date.now();
    if (trial.used && now > (trial.lastSeenAt || 0) + 60000) {
      trial.lastSeenAt = now;
      saveState();
    }
  }
  function scheduleTrialExpiry() {
    if (trialTimer) { clearTimeout(trialTimer); trialTimer = null; }
    const st = trialStatus();
    if (st.status !== 'active') return;
    // Cap the timer; hasProAccess() re-checks on every gate anyway.
    trialTimer = setTimeout(() => {
      trialTimer = null;
      touchTrialClock();
      emitChange();
      scheduleTrialExpiry(); // 6h cap: re-arm until the real expiry
    }, Math.min(st.msLeft + 250, 6 * 60 * 60 * 1000));
    if (trialTimer && typeof trialTimer.unref === 'function') trialTimer.unref();
  }
  function normalizeKey(rawKey) {
    // Paste-friendly: drop whitespace anywhere, upper-case. The server
    // remains the authority on validity.
    return String(rawKey || '').replace(/\s+/g, '').toUpperCase().slice(0, 128);
  }

  function generateDeviceId() {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      return `DP-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
    }
    const seg = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0').toUpperCase();
    return `DP-${seg()}-${seg()}-${seg()}`;
  }

  function isValidToken(t) {
    return typeof t === 'string' && t.trim().length >= 8 && t.length <= 2048 && !/\s/.test(t.trim());
  }

  function base64UrlDecodeToString(seg) {
    const b64 = String(seg || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    if (typeof atob === 'function') {
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    // Node/test fallback
    return Buffer.from(padded, 'base64').toString('utf-8');
  }

  // Structural validation for signed tokens (P0-6 skeleton): three
  // base64url segments, JSON header/payload, payload bound to this device
  // with a sane expiry. Returns {header, payload, signingInput, signature}
  // or null. Signature cryptography is verifySignedToken() below.
  function parseTokenStructure(token) {
    if (!isValidToken(token)) return null;
    const parts = token.trim().split('.');
    if (parts.length !== 3) return null;
    try {
      const header = JSON.parse(base64UrlDecodeToString(parts[0]));
      const payload = JSON.parse(base64UrlDecodeToString(parts[1]));
      if (!header || typeof header !== 'object' || Array.isArray(header)) return null;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
      if (typeof payload.deviceId !== 'string' || !DEVICE_ID_RE.test(payload.deviceId)) return null;
      const expMs = parseExpiryMs(payload.expiresAt);
      if (expMs === null) return null;
      if (!/^[A-Za-z0-9_-]+$/.test(parts[2]) || parts[2].length < 32) return null;
      return {
        header,
        payload,
        expiresAtMs: expMs,
        signingInput: `${parts[0]}.${parts[1]}`,
        signatureB64Url: parts[2]
      };
    } catch (_) {
      return null;
    }
  }

  // Ed25519 verification via WebCrypto. Returns:
  //   {checked:false, reason:'not-configured'} when no public key is pinned
  //   {checked:true, valid:boolean, reason?}   when a key is configured
  async function verifySignedToken(token) {
    if (!CONFIG.signedTokenPublicKeyJwk) {
      return { checked: false, valid: false, reason: 'not-configured' };
    }
    const parsed = parseTokenStructure(token);
    if (!parsed) return { checked: true, valid: false, reason: 'malformed' };
    if (parsed.payload.deviceId !== state.deviceId) {
      return { checked: true, valid: false, reason: 'device-mismatch' };
    }
    if (Date.now() > parsed.expiresAtMs) {
      return { checked: true, valid: false, reason: 'expired' };
    }
    try {
      const subtle = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : null;
      if (!subtle) return { checked: true, valid: false, reason: 'no-webcrypto' };
      const key = await subtle.importKey('jwk', CONFIG.signedTokenPublicKeyJwk, { name: 'Ed25519' }, false, ['verify']);
      const sigB64 = parsed.signatureB64Url.replace(/-/g, '+').replace(/_/g, '/');
      const sigPadded = sigB64 + '='.repeat((4 - (sigB64.length % 4)) % 4);
      let sigBytes;
      if (typeof atob === 'function') {
        const bin = atob(sigPadded);
        sigBytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) sigBytes[i] = bin.charCodeAt(i);
      } else {
        sigBytes = new Uint8Array(Buffer.from(sigPadded, 'base64'));
      }
      const ok = await subtle.verify(
        { name: 'Ed25519' },
        key,
        sigBytes,
        new TextEncoder().encode(parsed.signingInput)
      );
      return { checked: true, valid: Boolean(ok), reason: ok ? '' : 'bad-signature' };
    } catch (_) {
      return { checked: true, valid: false, reason: 'verify-error' };
    }
  }

  // Gate used wherever Pro would be granted from a token. While signing is
  // not required (server not issuing yet) this passes, preserving current
  // behaviour; once requireSignedToken flips on, only verified tokens pass.
  async function tokenGrantsPro(token) {
    if (!CONFIG.requireSignedToken) return true;
    const res = await verifySignedToken(token);
    return res.checked && res.valid;
  }

  function parseExpiryMs(val) {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
    if (typeof val === 'string') {
      const ms = Date.parse(val);
      return Number.isFinite(ms) ? ms : null;
    }
    return null;
  }

  function isHttpsApiBase() {
    if (!CONFIG.apiBaseUrl) return false;
    try {
      return new URL(CONFIG.apiBaseUrl).protocol === 'https:';
    } catch (_) {
      return false;
    }
  }

  function fetchWithTimeout(url, options, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    const opts = controller ? Object.assign({}, options, { signal: controller.signal }) : options;
    return fetch(url, opts).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  function clearLicenseFields() {
    licenseGen += 1; // R55 I2: invalidate in-flight verifies
    state.isPro = false;
    state.keyMask = '';
    state.activatedAt = null;
    state.verifiedAt = null;
    state.expiresAt = null;
    state.token = null;
    state.provider = '';
  }

  function emitChange() {
    const pub = getPublicState();
    listeners.slice().forEach((fn) => {
      try { fn(pub); } catch (_) {}
    });
  }

  function getPublicState() {
    return {
      isPro: Boolean(state.isPro),
      keyMask: state.keyMask || '',
      deviceId: state.deviceId,
      activatedAt: state.activatedAt,
      provider: state.provider || '',
      freeCustomCharLimit: CONFIG.freeCustomCharLimit,
      apiConfigured: isHttpsApiBase(),
      // Mirror isPro()'s grace/expiry checks without its side effects,
      // so the badge never claims access the gates would deny.
      hasProAccess: (Boolean(state.isPro) && state.provider === 'demo') ||
        (Boolean(state.isPro) &&
          (parseExpiryMs(state.expiresAt) === null || Date.now() <= parseExpiryMs(state.expiresAt)) &&
          typeof state.verifiedAt === 'number' &&
          state.verifiedAt <= Date.now() + 5 * 60 * 1000 &&
          (Date.now() - state.verifiedAt) <= OFFLINE_GRACE_MS) ||
        trialStatus().status === 'active',
      trial: trialStatus()
    };
  }

  function saveState() {
    if (storageRef) {
      // Never persist Pro without a valid token (unless explicit local demo mode)
      const canPersistPro = Boolean(state.isPro) && (
        isValidToken(state.token) || (CONFIG.enableDemoKey && state.provider === 'demo')
      );
      const snapshot = {
        deviceId: state.deviceId,
        isPro: canPersistPro,
        keyMask: canPersistPro ? state.keyMask : '',
        activatedAt: canPersistPro ? state.activatedAt : null,
        verifiedAt: canPersistPro ? state.verifiedAt : null,
        expiresAt: canPersistPro ? state.expiresAt : null,
        token: isValidToken(state.token) ? state.token : null,
        provider: canPersistPro ? state.provider : '',
        trial: sanitizeTrial(trial)
      };
      storageRef.set('license', snapshot);
      if (typeof storageRef.flush === 'function') storageRef.flush();
    }
  }

  function maskKey(key) {
    const clean = String(key || '').trim();
    if (!clean) return '';
    if (clean.length <= 4) return '*'.repeat(clean.length);
    if (clean.length <= 8) return clean.slice(0, 1) + '****' + clean.slice(-2);
    return clean.slice(0, 5) + '****' + clean.slice(-4);
  }

  // P0-6 silent re-verify policy (tightened):
  //  - explicit rejection (401/403, valid===false, revoked) -> revoke now
  //  - server reachable but answering 5xx / malformed JSON repeatedly
  //    (>=3 consecutive) -> withhold Pro (keep token) until a clean verify;
  //    a blocking proxy faking errors can no longer extend Pro forever
  //  - network unreachable (genuinely offline) -> keep Pro only inside the
  //    14-day grace window, which isPro() now enforces continuously
  //  - retries back off 1m -> 5m -> 15m; a 6h periodic re-verify runs while
  //    the app stays open so long sessions cannot outlive verification
  let verifyServerFailures = 0;
  let verifyInFlight = false; // R55 I2
  let licenseGen = 0; // bumped on activate/deactivate/clear
  let verifyRetryTimer = null;
  let verifyPeriodicTimer = null;
  const VERIFY_RETRY_DELAYS_MS = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];
  const VERIFY_PERIODIC_MS = 6 * 60 * 60 * 1000;
  const VERIFY_MAX_SERVER_FAILURES = 3;

  function scheduleVerifyRetry() {
    if (verifyRetryTimer || !isValidToken(state.token)) return;
    const delay = VERIFY_RETRY_DELAYS_MS[Math.min(verifyServerFailures, VERIFY_RETRY_DELAYS_MS.length - 1)];
    verifyRetryTimer = setTimeout(() => {
      verifyRetryTimer = null;
      silentVerifyOnline();
    }, delay);
    if (verifyRetryTimer && typeof verifyRetryTimer.unref === 'function') verifyRetryTimer.unref();
  }

  function noteServerVerifyFailure() {
    verifyServerFailures += 1;
    if (verifyServerFailures >= VERIFY_MAX_SERVER_FAILURES && state.isPro) {
      // Withhold (do not delete the token): a later clean verify restores Pro.
      state.isPro = false;
      state.verifiedAt = null;
      saveState();
      emitChange();
    }
    scheduleVerifyRetry();
  }

  function startPeriodicVerify() {
    if (verifyPeriodicTimer) return;
    verifyPeriodicTimer = setInterval(() => {
      if (isValidToken(state.token)) silentVerifyOnline();
    }, VERIFY_PERIODIC_MS);
    if (verifyPeriodicTimer && typeof verifyPeriodicTimer.unref === 'function') verifyPeriodicTimer.unref();
  }

  async function silentVerifyOnline() {
    if (verifyInFlight) return; // R55 I2 single-flight
    if (!isValidToken(state.token) || !isHttpsApiBase()) return;
    verifyInFlight = true;
    const genAtStart = licenseGen;
    const tokenAtStart = state.token;
    const stale = () => genAtStart !== licenseGen || state.token !== tokenAtStart;
    try {
      const res = await fetchWithTimeout(`${CONFIG.apiBaseUrl.replace(/\/$/, '')}/api/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenAtStart, deviceId: state.deviceId })
      });
      if (stale()) return; // R55 I2: newer activation wins
      if (res.status === 401 || res.status === 403) {
        verifyServerFailures = 0;
        clearLicenseFields();
        saveState();
        emitChange();
        return;
      }
      if (!res.ok) {
        noteServerVerifyFailure();
        return;
      }
      const data = await res.json().catch(() => null);
      if (stale()) return;
      if (!data || typeof data !== 'object') {
        noteServerVerifyFailure();
        return;
      }
      if (data.valid === false || data.ok === false || data.revoked === true) {
        verifyServerFailures = 0;
        clearLicenseFields();
        saveState();
        emitChange();
        return;
      }
      if (data.valid !== true && data.ok !== true) {
        // Reachable server, unrecognisable answer: count it, do not extend.
        noteServerVerifyFailure();
        return;
      }
      if (data.valid === true || data.ok === true) {
        // Once signed tokens are required, a server "ok" is not enough:
        // the stored token itself must verify against the pinned key.
        const grants = await tokenGrantsPro(tokenAtStart);
        if (stale()) return;
        if (!grants) {
          clearLicenseFields();
          saveState();
          emitChange();
          return;
        }
        verifyServerFailures = 0;
        const expMs = parseExpiryMs(data.expiresAt);
        if (expMs !== null && Date.now() > expMs) {
          clearLicenseFields();
          saveState();
          emitChange();
          return;
        }
        const changed = !state.isPro;
        state.isPro = true;
        state.verifiedAt = Date.now();
        if (data.expiresAt !== undefined) state.expiresAt = data.expiresAt || null;
        if (typeof data.keyMask === 'string' && data.keyMask.trim()) {
          state.keyMask = data.keyMask.trim().slice(0, 64);
        }
        saveState();
        if (changed) emitChange();
      }
    } catch (_) {
      // Genuinely offline / timeout: keep Pro only inside the grace window
      // (enforced by isPro), retry with backoff. Not counted as a server
      // failure so legitimate offline users are not punished.
      if (!stale()) scheduleVerifyRetry();
    } finally {
      verifyInFlight = false;
    }
  }

  window.PetApp.license = {
    init(storage) {
      storageRef = storage;
      const saved = storage.get('license', null);
      let dirty = false;

      clearLicenseFields();
      state.deviceId = '';
      trial = sanitizeTrial(saved && typeof saved === 'object' ? saved.trial : null);

      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        if (typeof saved.deviceId === 'string' && DEVICE_ID_RE.test(saved.deviceId)) {
          state.deviceId = saved.deviceId;
        }

        const isDemoSaved = CONFIG.enableDemoKey && saved.provider === 'demo' && saved.isPro === true;
        const savedToken = isValidToken(saved.token) ? saved.token.trim() : null;
        const expMs = parseExpiryMs(saved.expiresAt);
        const expired = expMs !== null && Date.now() > expMs;

        if (isDemoSaved) {
          state.isPro = true;
          state.provider = 'demo';
          state.keyMask = typeof saved.keyMask === 'string' ? saved.keyMask.slice(0, 64) : maskKey(CONFIG.demoKey);
          state.activatedAt = typeof saved.activatedAt === 'string' ? saved.activatedAt.slice(0, 64) : null;
        } else if (savedToken && !expired) {
          state.token = savedToken;
          state.keyMask = typeof saved.keyMask === 'string' ? saved.keyMask.slice(0, 64) : '';
          state.activatedAt = typeof saved.activatedAt === 'string' ? saved.activatedAt.slice(0, 64) : null;
          state.expiresAt = expMs !== null ? saved.expiresAt : null;
          state.provider = typeof saved.provider === 'string' ? saved.provider.slice(0, 32) : 'cloud';

          const vAt = typeof saved.verifiedAt === 'number' && Number.isFinite(saved.verifiedAt) ? saved.verifiedAt : null;
          const withinGrace = vAt !== null && vAt <= Date.now() + 5 * 60 * 1000 && (Date.now() - vAt) <= OFFLINE_GRACE_MS;
          if (saved.isPro === true && withinGrace) {
            state.isPro = true;
            state.verifiedAt = vAt;
          } else {
            // Missing/stale verifiedAt: withhold Pro locally until online verify confirms the token
            state.isPro = false;
            state.verifiedAt = null;
          }
        } else if (saved.isPro) {
          // Forged isPro without valid token or expired token: scrub from storage
          dirty = true;
        }
      }

      if (!state.deviceId) {
        state.deviceId = generateDeviceId();
        dirty = true;
      }
      if (dirty) saveState();

      touchTrialClock();
      scheduleTrialExpiry();
      startPeriodicVerify();
      if (state.isPro && CONFIG.requireSignedToken) {
        // Restored Pro must prove its token signature before it counts.
        state.isPro = false;
        const initGen = licenseGen;
        const initToken = state.token;
        tokenGrantsPro(initToken).then((ok) => {
          if (initGen !== licenseGen || state.token !== initToken) return; // R55 I2
          if (ok && isValidToken(state.token)) {
            state.isPro = true;
            saveState();
            emitChange();
          } else {
            clearLicenseFields();
            saveState();
            emitChange();
          }
        }).catch(() => {});
      }
      silentVerifyOnline();
      return getPublicState();
    },

    getState: getPublicState,

    isPro() {
      if (!state.isPro) return false;
      const expMs = parseExpiryMs(state.expiresAt);
      if (expMs !== null && Date.now() > expMs) {
        clearLicenseFields();
        saveState();
        emitChange();
        return false;
      }
      // P0-6: enforce the offline grace window continuously, not only at
      // startup — a pet left open for weeks must not stay Pro forever on a
      // stale verification. Demo mode is exempt (local test only).
      if (state.provider !== 'demo') {
        const vAt = (typeof state.verifiedAt === 'number' && Number.isFinite(state.verifiedAt))
          ? state.verifiedAt
          : null;
        const now = Date.now();
        if (vAt === null || vAt > now + 5 * 60 * 1000 || (now - vAt) > OFFLINE_GRACE_MS) {
          state.isPro = false;
          state.verifiedAt = null;
          saveState();
          emitChange();
          silentVerifyOnline();
          return false;
        }
      }
      return true;
    },

    // Paid Pro OR an active trial. Trial expiry never locks characters
    // already imported — this gate only pauses *adding* beyond the free
    // limit, and companionship features never consult it at all.
    hasProAccess() {
      if (this.isPro()) return true;
      touchTrialClock();
      return trialStatus().status === 'active';
    },

    getTrialStatus() {
      return trialStatus();
    },

    startTrial() {
      if (this.isPro()) {
        return { ok: false, code: 'already-pro', message: '已经是 Pro 啦，不用试用。' };
      }
      const st = trialStatus();
      if (st.status === 'active') {
        return { ok: false, code: 'trial-active', message: `Pro 试用已经在进行中，还剩 ${st.daysLeft} 天。` };
      }
      if (st.status === 'expired') {
        return { ok: false, code: 'trial-used', message: '这台设备已经试用过啦。陪伴功能一直免费，Pro 只解锁不限量导入与宠物包导出。' };
      }
      const c = commerce();
      trial = c ? c.startTrialRecord(Date.now())
        : { startedAt: Date.now(), expiresAt: Date.now() + 7 * 86400000, lastSeenAt: Date.now(), used: true };
      saveState();
      scheduleTrialExpiry();
      emitChange();
      return { ok: true, code: 'trial-started', message: 'Pro 试用已开启，7 天内不限量导入与宠物包导出全开放。到期不锁陪伴，已导入的角色也不会被收走。' };
    },

    canAddCustomCharacter(currentCustomCount) {
      if (this.hasProAccess()) return { allowed: true };
      if (currentCustomCount < CONFIG.freeCustomCharLimit) return { allowed: true };
      const tried = trialStatus().status === 'expired';
      return {
        allowed: false,
        reason: tried
          ? `免费版最多导入 ${CONFIG.freeCustomCharLimit} 个自定义角色（已导入的都还在，不会被锁）。升级 Pro 即可继续不限量导入与导出宠物包。`
          : `免费版最多导入 ${CONFIG.freeCustomCharLimit} 个自定义角色。可以先在「换装」页免费试用 Pro 7 天，或升级 Pro 解锁无限导入与角色包导出！`
      };
    },

    async activate(rawKey) {
      const key = normalizeKey(rawKey);
      if (!key) return { ok: false, code: 'empty', message: '请输入激活码（粘贴时带空格也没关系）' };

      // 1. 本地演示测试码（开发调试用，正式版把 enableDemoKey 设为 false）
      if (CONFIG.enableDemoKey && key === CONFIG.demoKey) {
        state.isPro = true;
        state.keyMask = maskKey(key);
        state.activatedAt = new Date().toISOString();
        state.verifiedAt = Date.now();
        state.expiresAt = null;
        state.provider = 'demo';
        state.token = null;
        licenseGen += 1;
        saveState();
        emitChange();
        return { ok: true, code: 'demo', message: '演示 Pro 授权已激活！（上线前请关闭 enableDemoKey）' };
      }

      // 2. 走 Cloudflare Worker 在线校验（仅限 HTTPS）
      if (!isHttpsApiBase()) {
        return {
          ok: false, code: 'not-configured',
          message: '激活服务尚未配置好，先用免费版陪伴功能不受影响。'
        };
      }

      try {
        const res = await fetchWithTimeout(`${CONFIG.apiBaseUrl.replace(/\/$/, '')}/api/activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, deviceId: state.deviceId })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          const serverMsg = typeof data.message === 'string' ? data.message.slice(0, 160) : '';
          return { ok: false, code: res.status === 409 ? 'device-limit' : 'invalid-key',
            message: serverMsg || '激活码无效，或已达到绑定设备上限。检查一下有没有抄错字符，或先解绑旧设备。' };
        }
        if (!isValidToken(data.token)) {
          return { ok: false, code: 'bad-token', message: '服务端未返回有效授权凭证，请稍后重试；免费陪伴功能不受影响。' };
        }
        if (!(await tokenGrantsPro(data.token.trim()))) {
          return { ok: false, code: 'bad-signature', message: '授权凭证签名校验失败，请更新桌宠或联系支持。' };
        }

        state.isPro = true;
        state.keyMask = (typeof data.keyMask === 'string' && data.keyMask.trim())
          ? data.keyMask.trim().slice(0, 64)
          : maskKey(key);
        state.activatedAt = new Date().toISOString();
        state.verifiedAt = Date.now();
        state.expiresAt = parseExpiryMs(data.expiresAt) !== null ? data.expiresAt : null;
        state.token = data.token.trim();
        licenseGen += 1; // R55 I2
        state.provider = typeof data.provider === 'string' ? data.provider.slice(0, 32) : 'cloud';
        saveState();
        emitChange();
        return { ok: true, code: 'activated', message: (typeof data.message === 'string' && data.message.slice(0, 160)) || 'Pro 授权激活成功！感谢支持~' };
      } catch (err) {
        return { ok: false, code: 'network', message: '网络连接失败或超时，激活码还没被使用，联网后重试即可。' };
      }
    },

    deactivate() {
      const oldToken = state.token;
      const oldDeviceId = state.deviceId;
      clearLicenseFields();
      saveState();
      emitChange();

      // Best-effort notify server to unbind device
      if (isValidToken(oldToken) && isHttpsApiBase()) {
        fetchWithTimeout(`${CONFIG.apiBaseUrl.replace(/\/$/, '')}/api/deactivate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: oldToken, deviceId: oldDeviceId })
        }).catch(() => {});
      }
    },

    // Exposed for unit tests / diagnostics; not used by the UI.
    _internals: {
      parseTokenStructure,
      verifySignedToken,
      OFFLINE_GRACE_MS,
      normalizeKey,
      trialStatus: () => trialStatus(),
      config: CONFIG
    },

    onChange(fn) {
      if (typeof fn !== 'function') return () => {};
      if (!listeners.includes(fn)) listeners.push(fn);
      return () => {
        const idx = listeners.indexOf(fn);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    }
  };
})();
