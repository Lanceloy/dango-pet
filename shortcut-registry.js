'use strict';
/**
 * shortcut-registry.js — R44 shell-side global shortcut registry.
 *
 * Lives in the Electron shell (NOT the hot-updated web layer): changing
 * this file requires repacking the EXE. The renderer only ever sends a
 * desired-state list over IPC; this module is the authority that
 * validates it (action whitelist + strict binding format) and owns
 * every globalShortcut registration it makes, so hide / reload / quit
 * can release exactly those accelerators and nothing else (the opt-in
 * volume keys in main.js are a separate registration set).
 *
 * Zero-disturb default is a renderer/storage policy (only the three
 * core actions enabled); this module registers precisely what a valid
 * request asks for and reports per-action state back — registered /
 * conflict (another app holds the combo) / failed / disabled /
 * unbound / suspended — never silently.
 */

// Whitelist: the only actions a renderer may ever bind globally.
// Adding an action here is a shell change (repack), by design.
const SHORTCUT_ACTION_IDS = Object.freeze([
  'toggle-toolbox', 'quiet', 'mute', 'duo',
  'reset-position', 'help', 'settings-search', 'salute'
]);
const ACTION_SET = new Set(SHORTCUT_ACTION_IDS);

// Combos that must never be swallowed globally even if a renderer asks:
// window/app control and the volume keys (owned by the separate opt-in).
const RESERVED_BINDINGS = new Set([
  'Ctrl+R', 'Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Q',
  'Ctrl+Shift+R', 'Ctrl+Shift+W', 'Alt+F4'
]);
const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift'];
const ELECTRON_MODIFIER = { Ctrl: 'Control', Alt: 'Alt', Shift: 'Shift' };
const KEY_RE = /^([A-Z0-9]|F([1-9]|1[0-2]))$/;
const RESERVED_FKEYS = new Set(['F5', 'F11', 'F12']);

/**
 * Canonical binding ("Alt+T", "Ctrl+Shift+K", "F8") -> Electron
 * accelerator ("Alt+T", "Control+Shift+K", "F8"), or null when the
 * binding is not bindable. Strict on purpose: exact modifier spelling
 * and order, single letter/digit or F1-F12 key, Ctrl/Alt required
 * unless an F-key stands alone. "Control" is spelled out (not
 * CommandOrControl) so a Ctrl binding never becomes Cmd on macOS.
 */
function bindingToAccelerator(binding) {
  if (typeof binding !== 'string' || !binding || binding.length > 24) return null;
  if (RESERVED_BINDINGS.has(binding)) return null;
  const parts = binding.split('+');
  if (parts.length < 1 || parts.length > 4) return null;
  const key = parts[parts.length - 1];
  const mods = parts.slice(0, -1);
  if (!KEY_RE.test(key) || RESERVED_FKEYS.has(key)) return null;
  let lastIndex = -1;
  for (const mod of mods) {
    const idx = MODIFIER_ORDER.indexOf(mod);
    if (idx < 0 || idx <= lastIndex) return null; // unknown, duplicate, or out of order
    lastIndex = idx;
  }
  const isFKey = key.length > 1;
  if (!isFKey && !mods.includes('Ctrl') && !mods.includes('Alt')) return null;
  return mods.map((m) => ELECTRON_MODIFIER[m]).concat([key]).join('+');
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Validate an untrusted renderer request:
 *   { entries: [{ actionId, binding: string|null, enabled: boolean }],
 *     captureSuspended?: boolean }
 * Returns { ok:true, entries (catalog order, missing actions filled as
 * disabled/unbound), captureSuspended } or { ok:false } — the whole
 * request is rejected on any violation, so a hostile or buggy renderer
 * can never leave a half-applied registration set behind.
 */
function sanitizeShortcutRequest(payload) {
  if (!isPlainObject(payload) || !Array.isArray(payload.entries)) return { ok: false };
  if (payload.entries.length > SHORTCUT_ACTION_IDS.length) return { ok: false };
  if (payload.captureSuspended !== undefined &&
      typeof payload.captureSuspended !== 'boolean') return { ok: false };
  const byId = new Map();
  const claimedBindings = new Set();
  for (const entry of payload.entries) {
    if (!isPlainObject(entry)) return { ok: false };
    if (!ACTION_SET.has(entry.actionId) || byId.has(entry.actionId)) return { ok: false };
    if (typeof entry.enabled !== 'boolean') return { ok: false };
    if (entry.binding !== null && typeof entry.binding !== 'string') return { ok: false };
    if (entry.binding !== null && !bindingToAccelerator(entry.binding)) return { ok: false };
    if (entry.enabled && entry.binding === null) return { ok: false };
    if (entry.binding !== null) {
      if (claimedBindings.has(entry.binding)) return { ok: false };
      claimedBindings.add(entry.binding);
    }
    byId.set(entry.actionId, {
      actionId: entry.actionId,
      binding: entry.binding,
      enabled: entry.enabled
    });
  }
  return {
    ok: true,
    captureSuspended: payload.captureSuspended === true,
    entries: SHORTCUT_ACTION_IDS.map((id) =>
      byId.get(id) || { actionId: id, binding: null, enabled: false })
  };
}

/**
 * createShortcutRegistry({ globalShortcut, onAction, warn })
 * Desired state is remembered across suspend/resume (hide, reload,
 * hang, rebind capture); registrations exist only while active.
 */
function createShortcutRegistry(deps) {
  const gs = deps && deps.globalShortcut;
  const onAction = deps && typeof deps.onAction === 'function' ? deps.onAction : () => {};
  const warn = deps && typeof deps.warn === 'function' ? deps.warn : () => {};
  if (!gs || typeof gs.register !== 'function' || typeof gs.unregister !== 'function') {
    throw new Error('shortcut registry requires a globalShortcut implementation');
  }

  let desired = SHORTCUT_ACTION_IDS.map((id) => ({ actionId: id, binding: null, enabled: false }));
  let active = false;
  let suspendedReason = 'not-synced';
  // accelerator -> actionId, only registrations THIS registry made.
  const registered = new Map();
  // actionId -> { state, binding, enabled, accelerator }
  let statusByAction = {};
  for (const id of SHORTCUT_ACTION_IDS) {
    statusByAction[id] = { state: 'disabled', binding: null, enabled: false, accelerator: null };
  }

  function unregisterOurs() {
    for (const accel of Array.from(registered.keys())) {
      try { gs.unregister(accel); } catch (err) { warn('unregister failed', accel, err); }
      registered.delete(accel);
    }
  }

  function applyDesired() {
    unregisterOurs();
    const next = {};
    for (const entry of desired) {
      const accelerator = entry.binding ? bindingToAccelerator(entry.binding) : null;
      const base = { binding: entry.binding, enabled: entry.enabled, accelerator };
      if (!entry.binding) { next[entry.actionId] = { ...base, state: 'unbound' }; continue; }
      if (!entry.enabled) { next[entry.actionId] = { ...base, state: 'disabled' }; continue; }
      if (!active) { next[entry.actionId] = { ...base, state: 'suspended' }; continue; }
      let ok = false;
      try {
        ok = gs.register(accelerator, () => {
          // Stale-callback guard: a callback captured before a rebind /
          // suspend must never fire the action it no longer owns.
          if (registered.get(accelerator) !== entry.actionId) return;
          onAction(entry.actionId);
        }) === true;
      } catch (err) {
        warn('register threw', accelerator, err);
        next[entry.actionId] = { ...base, state: 'failed' };
        continue;
      }
      if (!ok) {
        // register() returning false = the combo is already held
        // (another app, or the OS). That is a conflict the user can
        // fix by rebinding — say so, never retry, never stay silent.
        // (No unregister here: we never held it, and the holder is
        // not ours to release.)
        next[entry.actionId] = { ...base, state: 'conflict' };
        continue;
      }
      if (typeof gs.isRegistered === 'function') {
        let verified = false;
        try { verified = gs.isRegistered(accelerator) === true; } catch (_) { verified = false; }
        if (!verified) {
          try { gs.unregister(accelerator); } catch (_) {}
          next[entry.actionId] = { ...base, state: 'failed' };
          continue;
        }
      }
      registered.set(accelerator, entry.actionId);
      next[entry.actionId] = { ...base, state: 'registered' };
    }
    statusByAction = next;
    return getStatus();
  }

  function getStatus() {
    const actions = {};
    for (const id of SHORTCUT_ACTION_IDS) actions[id] = { ...statusByAction[id] };
    return {
      supported: true,
      active,
      suspendedReason: active ? null : suspendedReason,
      registeredCount: registered.size,
      actions
    };
  }

  return {
    // entries must already be sanitized (sanitizeShortcutRequest).
    sync(entries, opts) {
      desired = entries.map((e) => ({ ...e }));
      active = !opts || opts.active !== false;
      suspendedReason = active ? null : ((opts && opts.reason) || 'suspended');
      return applyDesired();
    },
    suspend(reason) {
      active = false;
      suspendedReason = reason || 'suspended';
      return applyDesired();
    },
    resume() {
      active = true;
      suspendedReason = null;
      return applyDesired();
    },
    dispose() {
      active = false;
      suspendedReason = 'disposed';
      desired = SHORTCUT_ACTION_IDS.map((id) => ({ actionId: id, binding: null, enabled: false }));
      return applyDesired();
    },
    getStatus,
    // Test/diagnostic introspection: accelerators this registry holds.
    registeredAccelerators() { return Array.from(registered.keys()); }
  };
}

module.exports = {
  SHORTCUT_ACTION_IDS,
  bindingToAccelerator,
  sanitizeShortcutRequest,
  createShortcutRegistry
};
