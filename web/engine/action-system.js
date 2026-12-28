// action-system.js — R71 unified action spec (single source of truth).
//
// Lance 2026-12-28 (Cat Cursor 2.0 comparison): learn the interaction
// structure, not the IP. One table decides, for every input reaction:
//   - which switchable channel it belongs to (click / wheel / drag /
//     idle, plus typing/shake/wake which stay always-on companions),
//   - its minimum re-fire interval (timing),
//   - which scenes suppress it,
//   - how each character performs it (same timing, different show:
//     panda pats/salutes, cat pounces/chases/curls).
// input-events.js owns detection + rhythm; this module owns the spec
// the settings switches and the pointer-partner mode read, so the UI,
// the engine gate and the tests can never drift apart.
//
// Switch granularity: pointer-partner mode is opt-in (default OFF,
// desktop companionship stays the default). Inside partner mode each
// channel can be switched off alone; outside partner mode the channel
// switches do not mute the ordinary companion reactions.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.actionSystem = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Switchable channels. prefKey = storage key, default ON inside
  // partner mode (only an explicit stored false turns one off).
  var CHANNELS = Object.freeze([
    { id: 'click', prefKey: 'partnerClickEnabled', label: '点击拍爪', def: true },
    { id: 'wheel', prefKey: 'partnerWheelEnabled', label: '滚轮歪头', def: true },
    { id: 'drag', prefKey: 'partnerDragEnabled', label: '拖拽演出', def: true },
    { id: 'idle', prefKey: 'partnerIdleEnabled', label: '闲置动作', def: true }
  ].map(function (c) { return Object.freeze(c); }));

  var PARTNER_PREF = Object.freeze({
    key: 'pointerPartnerEnabled', def: false,
    label: '指针伙伴模式（默认关，开启后陪在光标旁）'
  });

  // Reaction timing + performance table. cooldownMs mirrors the
  // input-events vocabulary budget; suppress lists the scenes that
  // must never be interrupted (quiet/nap/menu/panel/dragging).
  // panda/cat = the same moment performed in each character's idiom.
  var ACTIONS = Object.freeze({
    'paw-left':    { channel: 'click', cooldownMs: 180, panda: '左爪拍', cat: '左爪拍/近距扑' },
    'paw-right':   { channel: 'click', cooldownMs: 180, panda: '右爪拍', cat: '右爪拍/近距扑' },
    'paw-middle':  { channel: 'click', cooldownMs: 260, panda: '双爪按+敬礼', cat: '双爪扑按' },
    'wheel-up':    { channel: 'wheel', cooldownMs: 220, panda: '歪头看', cat: '歪头+耳抖' },
    'wheel-down':  { channel: 'wheel', cooldownMs: 220, panda: '歪头看', cat: '歪头+耳抖' },
    'type-tap':    { channel: 'typing', cooldownMs: 140, panda: '交替拍爪', cat: '交替拍爪' },
    'type-fast':   { channel: 'typing', cooldownMs: 140, panda: '快拍', cat: '快拍+压低' },
    'type-frantic':{ channel: 'typing', cooldownMs: 140, panda: '狂拍', cat: '狂拍+耳压' },
    'typing-stop': { channel: 'typing', cooldownMs: 6000, panda: '抬头看你+敬礼', cat: '抬头看你+耳竖' },
    'shake-gentle':{ channel: 'shake', cooldownMs: 1600, panda: '闭眼抖毛', cat: '闭眼抖耳' },
    'shake-hard':  { channel: 'shake', cooldownMs: 4500, panda: '晕乎', cat: '晕乎转头' },
    'overload':    { channel: 'shake', cooldownMs: 9000, panda: '受不了啦', cat: '耳压扁+挥爪' },
    'idle-play':   { channel: 'idle', cooldownMs: 30000, panda: '玩风滚草', cat: '扑风滚草' },
    'idle-lie':    { channel: 'idle', cooldownMs: 30000, panda: '趴卧', cat: '趴卧半蜷' },
    'idle-sleep':  { channel: 'idle', cooldownMs: 30000, panda: '打盹', cat: '蜷睡' },
    'wake-stretch':{ channel: 'wake', cooldownMs: 3000, panda: '伸懒腰', cat: '伸懒腰打哈欠' },
    'volume-meow': { channel: 'volume', cooldownMs: 850, panda: '竖耳', cat: '喵一声' },
    'drag-lift':   { channel: 'drag', cooldownMs: 0, panda: '拎起悬挂晃腿+落点环', cat: '拎起悬挂垂爪+落点环' },
    'drag-drop':   { channel: 'drag', cooldownMs: 0, panda: '落地弹', cat: '四脚落地压扁回弹' }
  });
  Object.keys(ACTIONS).forEach(function (k) { Object.freeze(ACTIONS[k]); });

  var SUPPRESS_SCENES = Object.freeze(['quiet', 'napping', 'menuOpen', 'panelOpen', 'dragging']);

  // R82 partner idle staging: SAME timings as desktop companionship
  // (input-events IDLE_DEFAULTS 45/150/300s, test-locked), different
  // show — the pet stays at its cursor station instead of wandering
  // off with a tumbleweed. gaze fills the active window (director /
  // bone gaze already track the cursor); shift is the 45s 挪步
  // (outward-only, pointer-partner.onIdleShift); lie/sleep curl at
  // the station. The cat's internal 7s parked-target lie is a
  // companion-follow behaviour and is disabled in partner mode so
  // this table is the only idle clock (no dual-timer desync).
  var PARTNER_IDLE_STAGES = Object.freeze([
    { id: 'gaze', afterMs: 0, reaction: null,
      panda: '凝视光标', cat: '凝视光标+耳向' },
    { id: 'shift', afterMs: 45000, reaction: 'idle-play',
      panda: '向外挪步+回望', cat: '向外挪步+扑空爪' },
    { id: 'lie', afterMs: 150000, reaction: 'idle-lie',
      panda: '站位趴卧', cat: '站位半蜷' },
    { id: 'sleep', afterMs: 300000, reaction: 'idle-sleep',
      panda: '站位打盹', cat: '站位蜷睡' }
  ].map(function (s) { return Object.freeze(s); }));

  function channelOf(reactionId) {
    var a = ACTIONS[reactionId];
    return a ? a.channel : null;
  }
  function isSwitchable(channelId) {
    return CHANNELS.some(function (c) { return c.id === channelId; });
  }
  // Gate one reaction. prefs = {partner: bool, channels: {click: bool..}}
  // Outside partner mode everything passes (companion default); inside,
  // a switched-off channel mutes only its own reactions. Suppression
  // scenes always win, partner or not.
  function gate(reactionId, prefs, scene) {
    var a = ACTIONS[reactionId];
    if (!a) return { allowed: false, reason: 'unknown-reaction' };
    if (scene) {
      for (var i = 0; i < SUPPRESS_SCENES.length; i++) {
        var s = SUPPRESS_SCENES[i];
        // Dragging suppresses everything except the drag performance.
        if (scene[s] && !(s === 'dragging' && a.channel === 'drag')) {
          return { allowed: false, reason: 'suppressed:' + s, channel: a.channel };
        }
      }
    }
    if (prefs && prefs.partner && isSwitchable(a.channel)) {
      var on = !prefs.channels || prefs.channels[a.channel] !== false;
      if (!on) return { allowed: false, reason: 'channel-off:' + a.channel, channel: a.channel };
    }
    return { allowed: true, reason: 'ok', channel: a.channel };
  }

  return {
    CHANNELS: CHANNELS, PARTNER_PREF: PARTNER_PREF, ACTIONS: ACTIONS,
    SUPPRESS_SCENES: SUPPRESS_SCENES, PARTNER_IDLE_STAGES: PARTNER_IDLE_STAGES,
    channelOf: channelOf,
    isSwitchable: isSwitchable, gate: gate
  };
});
