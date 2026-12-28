'use strict';
/**
 * global-input-hook.js — R50 global keyboard/mouse hook (uiohook-napi).
 *
 * Lance approved 2026-12-28: global hook ON by default, so the pet
 * reacts to typing / clicking / scrolling anywhere (Cat Cursor parity)
 * instead of asking the user to operate the pet.
 *
 * Privacy contract (hard rules, tested in tests/r50-global-input.test.js):
 * - Key events are reduced to { type:'key', at } — keycode and modifier
 *   state are NEVER forwarded, stored, or logged. Nothing downstream
 *   can reconstruct what was typed; this cannot become a keylogger.
 * - ONE narrow exception (R60): the three system volume keys are
 *   recognised by keycode inside this module and reduced to
 *   { type:'volume', at, kind } so the pet can prick its ears. No
 *   other key is ever identified. The hook only OBSERVES (libuiohook
 *   passes every event on): it never swallows the volume key, unlike
 *   the retired Electron globalShortcut path (RegisterHotKey), which
 *   intercepted system volume and therefore had to stay opt-in.
 * - Mouse events carry button only (no coordinates leave this module).
 * - Wheel events carry direction sign only, throttled.
 * - Everything is in-memory and local; no persistence, no network.
 * - Loading the native module is lazy and failure is a first-class
 *   state: available:false + reason, the pet runs hookless.
 *
 * The loader is injectable so tests never touch the native binary.
 */

const WHEEL_THROTTLE_MS = 80;

// libuiohook virtual keycodes for the media volume keys
// (uiohook.h: VC_VOLUME_MUTE 0xE020, VC_VOLUME_DOWN 0xE02E,
// VC_VOLUME_UP 0xE030). uiohook-napi's UiohookKey table omits them,
// but the native event still carries the raw keycode.
const VOLUME_KEYCODES = Object.freeze({
  0xE020: 'mute',
  0xE02E: 'down',
  0xE030: 'up'
});

function sanitizeHookEvent(kind, raw, now) {
  const at = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  if (kind === 'keydown') {
    // R60: volume keys are the only identified keys (see header);
    // every other keycode/modifier is deliberately ignored.
    const volKind = raw ? VOLUME_KEYCODES[raw.keycode] : undefined;
    if (volKind) return { type: 'volume', at, kind: volKind };
    return { type: 'key', at };
  }
  if (kind === 'mousedown') {
    const b = raw && raw.button;
    // uiohook button ids: 1 left, 2 right, 3 middle (others -> left).
    const button = b === 2 ? 'right' : (b === 3 ? 'middle' : 'left');
    return { type: 'mouse-down', at, button };
  }
  if (kind === 'wheel') {
    const rotation = raw && Number(raw.rotation);
    if (!Number.isFinite(rotation) || rotation === 0) return null;
    return { type: 'wheel', at, delta: rotation > 0 ? 1 : -1 };
  }
  return null;
}

function createGlobalInputHook(opts) {
  const o = opts || {};
  const loadHook = typeof o.loadHook === 'function'
    ? o.loadHook
    : () => require('uiohook-napi').uIOhook;
  const onEvent = typeof o.onEvent === 'function' ? o.onEvent : () => {};
  const warn = typeof o.warn === 'function' ? o.warn : () => {};
  const nowFn = typeof o.now === 'function' ? o.now : () => Date.now();

  let hook = null;
  let loadError = null;
  let running = false;
  let lastWheelAt = -Infinity;
  let bound = false;

  function ensureLoaded() {
    if (hook || loadError) return Boolean(hook);
    try {
      hook = loadHook();
      if (!hook || typeof hook.on !== 'function' ||
          typeof hook.start !== 'function' || typeof hook.stop !== 'function') {
        throw new Error('uiohook-napi shape unexpected');
      }
    } catch (err) {
      hook = null;
      loadError = String((err && err.message) || err || 'load-failed').slice(0, 200);
      warn('load failed', loadError);
      return false;
    }
    return true;
  }

  function bind() {
    if (bound || !hook) return;
    bound = true;
    const forward = (kind) => (raw) => {
      if (!running) return;
      const now = nowFn();
      if (kind === 'wheel') {
        if (now - lastWheelAt < WHEEL_THROTTLE_MS) return;
        lastWheelAt = now;
      }
      const ev = sanitizeHookEvent(kind, raw, now);
      if (!ev) return;
      try { onEvent(ev); } catch (_) { /* listener never breaks the hook */ }
    };
    hook.on('keydown', forward('keydown'));
    hook.on('mousedown', forward('mousedown'));
    hook.on('wheel', forward('wheel'));
    // No mousemove: cursor polling already covers position, and a
    // global move stream would be pure IPC noise.
  }

  function status() {
    return {
      available: Boolean(hook) || (!loadError && ensureLoaded()),
      running,
      error: loadError
    };
  }

  function start() {
    if (running) return status();
    if (!ensureLoaded()) return status();
    bind();
    try {
      hook.start();
      running = true;
    } catch (err) {
      running = false;
      loadError = String((err && err.message) || err || 'start-failed').slice(0, 200);
      warn('start failed', loadError);
    }
    return status();
  }

  function stop() {
    if (hook && running) {
      try { hook.stop(); } catch (err) { warn('stop failed', err && err.message); }
    }
    running = false;
    return status();
  }

  return { start, stop, status, sanitizeHookEvent };
}

module.exports = { createGlobalInputHook, sanitizeHookEvent, WHEEL_THROTTLE_MS, VOLUME_KEYCODES };
