// audio.js — R20 procedural pixel SFX (UMD; browser global + Node).
// Default OFF: new installs start silent, opt in via toolbox speaker
// or wardrobe toggle; legacy explicit `muted` migrates. All sounds
// synthesised from the catalog (square/triangle notes + bandpass
// noise), <=0.7s, capped gains, one master gain with ramped volume
// persisted in `sfx.v1`. Volume-key linkage: opt-in system volume
// keys step the level / toggle SFX with a pitch-tracking preview.
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.audio = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  // notes: [freq, offset, dur, type, gain, slideTo?]
  // noise: [offset, dur, gain, bandpassCentre]
  const SFX_CATALOG = Object.freeze({
    pop: { minGapMs: 45, notes: [[520, 0, 0.07, 'square', 0.035, 760]] },
    happy: { minGapMs: 120, notes: [[587, 0, 0.07, 'square', 0.03], [784, 0.075, 0.09, 'square', 0.03], [988, 0.16, 0.11, 'square', 0.024]] },
    eat: { minGapMs: 90, notes: [[320, 0, 0.06, 'triangle', 0.05, 420], [460, 0.09, 0.07, 'triangle', 0.05, 620]], noise: [[0.02, 0.05, 0.012, 900]] },
    land: { minGapMs: 80, notes: [[160, 0, 0.09, 'triangle', 0.055, 82]], noise: [[0, 0.06, 0.014, 320]] },
    alarm: { minGapMs: 400, notes: [[660, 0, 0.12, 'square', 0.04], [880, 0.16, 0.12, 'square', 0.04], [660, 0.32, 0.12, 'square', 0.04], [880, 0.48, 0.14, 'square', 0.04]] },
    meow: { minGapMs: 200, notes: [[620, 0, 0.11, 'triangle', 0.05, 880], [840, 0.09, 0.14, 'triangle', 0.04, 580]] },
    chime: { minGapMs: 300, notes: [[880, 0, 0.14, 'triangle', 0.04, 860], [659, 0.15, 0.22, 'triangle', 0.038, 640]] },
    squeak: { minGapMs: 70, notes: [[680, 0, 0.08, 'triangle', 0.04, 960]] },
    woodblock: { minGapMs: 150, notes: [[520, 0, 0.07, 'triangle', 0.032], [660, 0.11, 0.09, 'triangle', 0.03]] },
    spur: { minGapMs: 150, notes: [[1320, 0, 0.05, 'triangle', 0.02, 1560], [1760, 0.07, 0.08, 'triangle', 0.018, 1320]] },
    pat: { minGapMs: 90, notes: [[392, 0, 0.06, 'triangle', 0.04, 523]], noise: [[0, 0.04, 0.008, 1400]] },
    dodge: { minGapMs: 150, notes: [[980, 0, 0.1, 'square', 0.02, 520]], noise: [[0, 0.12, 0.016, 1800]] },
    stamp: { minGapMs: 200, notes: [[196, 0, 0.1, 'square', 0.045, 147]], noise: [[0, 0.07, 0.02, 500]] },
    star: { minGapMs: 120, notes: [[1047, 0, 0.06, 'square', 0.026], [1319, 0.06, 0.06, 'square', 0.026], [1568, 0.12, 0.1, 'square', 0.022]] },
    yawn: { minGapMs: 400, notes: [[440, 0, 0.22, 'triangle', 0.035, 294]] },
    salute: { minGapMs: 250, notes: [[523, 0, 0.08, 'square', 0.032], [659, 0.09, 0.08, 'square', 0.032], [784, 0.18, 0.14, 'square', 0.034]] },
    page: { minGapMs: 100, notes: [], noise: [[0, 0.09, 0.014, 2400]] },
    error: { minGapMs: 250, notes: [[330, 0, 0.1, 'square', 0.03, 262], [262, 0.11, 0.14, 'square', 0.028, 220]] }
  });
  const MAX_VOICES = 6;
  const DEFAULT_VOLUME = 0.7;
  const VOLUME_STEP = 0.1;
  function clamp01(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : DEFAULT_VOLUME;
  }
  function resolveSettings(saved, legacyMuted) {
    if (saved && typeof saved === 'object') {
      return { enabled: Boolean(saved.enabled),
        volume: clamp01(saved.volume === undefined ? DEFAULT_VOLUME : saved.volume) };
    }
    if (legacyMuted !== undefined && legacyMuted !== null) {
      return { enabled: !Boolean(legacyMuted), volume: DEFAULT_VOLUME };
    }
    return { enabled: false, volume: DEFAULT_VOLUME }; // R20 default off
  }
  function applyVolumeKey(settings, kind) {
    const cur = resolveSettings(settings, null);
    if (kind === 'mute') return { enabled: !cur.enabled, volume: cur.volume };
    if (kind === 'up') {
      return { enabled: true, volume: cur.enabled
        ? Math.min(1, Math.round((cur.volume + VOLUME_STEP) * 10) / 10)
        : Math.max(0.3, cur.volume) };
    }
    if (kind === 'down') {
      if (!cur.enabled) return cur;
      const volume = Math.round((cur.volume - VOLUME_STEP) * 10) / 10;
      return volume <= 0 ? { enabled: false, volume: DEFAULT_VOLUME }
        : { enabled: true, volume };
    }
    return cur;
  }
  let audioCtx = null;
  let masterGain = null;
  let settings = { enabled: false, volume: DEFAULT_VOLUME };
  let idleSuspendTimer = null;
  let activeVoices = 0;
  const lastPlayedAt = Object.create(null);
  function persist(storage) {
    if (!storage || typeof storage.set !== 'function') return;
    storage.set('sfx.v1', { enabled: settings.enabled, volume: settings.volume });
    storage.set('muted', !settings.enabled);
  }
  function bumpIdleSuspend() {
    clearTimeout(idleSuspendTimer);
    if (!audioCtx || audioCtx.state === 'closed') return;
    idleSuspendTimer = setTimeout(() => {
      idleSuspendTimer = null;
      if (audioCtx && audioCtx.state === 'running') audioCtx.suspend().catch(() => {});
    }, 15000);
  }
  function ensureContext() {
    const AC = root && (root.AudioContext || root.webkitAudioContext);
    if (!AC) return null;
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = settings.volume;
      masterGain.connect(audioCtx.destination);
    }
    return audioCtx;
  }
  function applyVolumeRamp() {
    if (!audioCtx || !masterGain || audioCtx.state === 'closed') return;
    const t = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(t);
    masterGain.gain.setValueAtTime(masterGain.gain.value, t);
    masterGain.gain.linearRampToValueAtTime(settings.volume, t + 0.03);
  }
  function withContext(fn) {
    if (!settings.enabled || typeof fn !== 'function') return;
    try {
      const ctx = ensureContext();
      if (!ctx) return;
      const run = () => {
        if (!settings.enabled || ctx.state === 'closed') return;
        try { fn(ctx); bumpIdleSuspend(); } catch (_) {}
      };
      if (ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') p.then(run).catch(() => {});
        else run();
      } else run();
    } catch (_) {}
  }
  function playNote(ctx, note, t0) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note[3];
    osc.frequency.setValueAtTime(note[0], t0 + note[1]);
    if (note[5]) osc.frequency.exponentialRampToValueAtTime(note[5], t0 + note[1] + note[2]);
    gain.gain.setValueAtTime(note[4], t0 + note[1]);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + note[1] + note[2]);
    osc.connect(gain); gain.connect(masterGain);
    activeVoices++;
    osc.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    osc.start(t0 + note[1]); osc.stop(t0 + note[1] + note[2] + 0.02);
  }
  function playNoise(ctx, spec, t0) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * spec[1]));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = spec[3] || 1000; filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(spec[2], t0 + spec[0]);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + spec[0] + spec[1]);
    src.connect(filter); filter.connect(gain); gain.connect(masterGain);
    activeVoices++;
    src.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    src.start(t0 + spec[0]);
  }
  function play(id) {
    const def = SFX_CATALOG[id];
    if (!def || !settings.enabled) return false;
    const now = Date.now();
    if (lastPlayedAt[id] && now - lastPlayedAt[id] < def.minGapMs) return false;
    if (activeVoices >= MAX_VOICES) return false;
    lastPlayedAt[id] = now;
    withContext((ctx) => {
      const t0 = ctx.currentTime;
      for (const note of def.notes) playNote(ctx, note, t0);
      for (const spec of def.noise || []) playNoise(ctx, spec, t0);
    });
    return true;
  }
  function suspendNow() {
    clearTimeout(idleSuspendTimer); idleSuspendTimer = null;
    if (audioCtx && audioCtx.state === 'running') audioCtx.suspend().catch(() => {});
  }
  if (root && root.document && typeof root.document.addEventListener === 'function') {
    root.document.addEventListener('visibilitychange', () => {
      if (root.document.visibilityState === 'hidden') suspendNow();
    });
  }
  const api = {
    SFX_CATALOG, MAX_VOICES, DEFAULT_VOLUME, VOLUME_STEP,
    resolveSettings, applyVolumeKey,
    init(storage) {
      const get = storage && typeof storage.get === 'function'
        ? (k) => storage.get(k, null) : () => null;
      settings = resolveSettings(get('sfx.v1'), get('muted'));
      return api.getSettings();
    },
    getSettings() { return { enabled: settings.enabled, volume: settings.volume }; },
    isEnabled() { return settings.enabled; },
    isMuted() { return !settings.enabled; },
    getVolume() { return settings.volume; },
    setEnabled(enabled, storage) {
      settings.enabled = Boolean(enabled);
      if (!settings.enabled) suspendNow();
      persist(storage);
      return api.getSettings();
    },
    setVolume(volume, storage) {
      settings.volume = clamp01(volume); applyVolumeRamp(); persist(storage);
      return api.getSettings();
    },
    toggleMute(storage) {
      api.setEnabled(!settings.enabled, storage);
      return !settings.enabled;
    },
    handleVolumeKey(kind, storage) {
      settings = applyVolumeKey(settings, kind);
      applyVolumeRamp();
      if (!settings.enabled) suspendNow();
      persist(storage);
      if (settings.enabled) {
        const base = 520 + settings.volume * 520;
        withContext((ctx) => playNote(ctx,
          [base, 0, 0.08, 'triangle', 0.04, base * 1.35], ctx.currentTime));
      }
      return api.getSettings();
    },
    play, withContext, suspend: suspendNow,
    master() { return masterGain; }, // thunder SFX routes through volume
    close() {
      clearTimeout(idleSuspendTimer); idleSuspendTimer = null;
      if (audioCtx && audioCtx.state !== 'closed') {
        const ctx = audioCtx; audioCtx = null; masterGain = null;
        ctx.close().catch(() => {});
      }
    }
  };
  for (const id of Object.keys(SFX_CATALOG)) api[id] = () => play(id);
  return api;
});
