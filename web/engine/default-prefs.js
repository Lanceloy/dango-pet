/** default-prefs.js — R60 default tier table (Cat Cursor parity).
 *
 * The default IS the finished product: a fresh save must already be
 * the zero-operation companion, not a kit of opt-ins to assemble.
 * Three tiers (Lance 2026-12-28, roadmap G2/R56):
 *   on        — reacts by itself, no user operation (hook reactions,
 *               volume-key reaction, gaze, dodge, idle grading)
 *   one-click — default OFF, reachable in one obvious toggle
 *               (sound, follow-cursor, quiet)
 *   (R65: the deep game layer was deleted, not hidden.)
 *
 * This module is the single definition point for the boolean prefs
 * pet-engine reads at boot. Resolution is read-time only: a stored
 * value always wins (old saves keep their settings, nothing is
 * migrated or rewritten); only an absent key falls back to the tier
 * default. Flipping a default therefore affects fresh saves and
 * never-touched settings, never an explicit user choice.
 *
 * Features owned by other modules (sound in audio.js, gaze/dodge/idle
 * hard-coded in pet-engine) are listed for the table's completeness
 * with `owner` naming where their default actually lives; tests
 * cross-check those owners so the table cannot drift from reality.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.defaultPrefs = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // coerce mirrors the historical read semantics per pref:
  //  'not-false' — default-ON prefs: only an explicit stored false is off
  //  'truthy'    — default-OFF prefs: any truthy stored value is on
  var PREFS = Object.freeze([
    // ---- tier: on (zero-operation reactions) ----
    { key: 'globalInputEnabled', tier: 'on', def: true, coerce: 'not-false',
      label: '全局输入反应（打字/点击/滚轮拍爪歪头）' },
    { key: 'volumeReactEnabled', tier: 'on', def: true, coerce: 'not-false',
      label: '音量键反应（钩子只观察不吞键，系统音量照常）' },
    { key: 'showShadow', tier: 'on', def: true, coerce: 'not-false',
      label: '脚底阴影' },
    { key: 'dayNightEnabled', tier: 'on', def: true, coerce: 'not-false',
      label: '昼夜色温' },
    { key: 'autoHotUpdate', tier: 'on', def: true, coerce: 'not-false',
      label: '空闲自动热更' },
    // ---- tier: one-click (off, one obvious toggle) ----
    { key: 'quietMode', tier: 'one-click', def: false, coerce: 'truthy',
      label: '安静勿扰（右键菜单 / Alt+Q）' },
    { key: 'followCursorEnabled', tier: 'one-click', def: false, coerce: 'truthy',
      label: '跟随光标（设置首屏开关）' },
    // R71 pointer-partner mode: opt-in, desktop companionship stays
    // the default. Channel switches default ON inside partner mode
    // and mute only their own reactions (action-system gate).
    { key: 'pointerPartnerEnabled', tier: 'one-click', def: false, coerce: 'truthy',
      label: '指针伙伴模式（默认关，设置首屏开关）' },
    { key: 'partnerClickEnabled', tier: 'on', def: true, coerce: 'not-false',
      label: '伙伴·点击拍爪' },
    { key: 'partnerWheelEnabled', tier: 'on', def: true, coerce: 'not-false',
      label: '伙伴·滚轮歪头' },
    { key: 'partnerDragEnabled', tier: 'on', def: true, coerce: 'not-false',
      label: '伙伴·拖拽演出' },
    { key: 'partnerIdleEnabled', tier: 'on', def: true, coerce: 'not-false',
      label: '伙伴·闲置动作' },
    { key: 'hourlyChimeEnabled', tier: 'one-click', def: false, coerce: 'truthy',
      label: '整点报时（高级偏好开关）' },
    { key: 'showToolboxPill', tier: 'one-click', def: false, coerce: 'truthy',
      label: '工具箱悬浮钮（默认只留右键入口）' },
    // ---- owned elsewhere, listed so the table is whole ----
    { key: 'sfx.v1.enabled', tier: 'one-click', def: false, owner: 'audio.js',
      label: '像素音效（Alt+M / 设置首屏，声音默认关维持）' },
    { key: 'gaze', tier: 'on', def: true, owner: 'pet-engine (hard-coded)',
      label: '看光标（注视跟随）' },
    { key: 'dodge', tier: 'on', def: true, owner: 'pet-engine (hard-coded)',
      label: '躲避（光标逼近让开）' },
    { key: 'idleGrading', tier: 'on', def: true, owner: 'pet-engine (hard-coded)',
      label: '闲置分级（发呆/打盹，任意输入唤醒）' },
  ].map(function (p) { return Object.freeze(p); }));

  var BY_KEY = {};
  PREFS.forEach(function (p) { BY_KEY[p.key] = p; });

  // Resolve the boot prefs pet-engine owns. `get(key, fallback)` is
  // storage.get; absent keys yield the fallback we pass (the tier
  // default), stored values pass through the pref's coerce rule —
  // exactly the semantics the inline reads had before R60, except
  // volumeReactEnabled whose default flipped off->on (hook path).
  function resolvePrefs(get) {
    var out = {};
    PREFS.forEach(function (p) {
      if (p.owner) return;
      var raw = typeof get === 'function' ? get(p.key, p.def) : p.def;
      out[p.key] = p.coerce === 'not-false' ? raw !== false : Boolean(raw);
    });
    return out;
  }

  return { PREFS: PREFS, BY_KEY: BY_KEY, resolvePrefs: resolvePrefs };
});
