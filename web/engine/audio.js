window.PetApp = window.PetApp || {};

(function () {
  let audioCtx = null;
  let muted = false;
  let idleSuspendTimer = null;
  const activeTimers = new Map(); // groupKey -> Set<timeoutId>
  const IDLE_SUSPEND_MS = 15000;

  function clearGroupTimers(group) {
    const set = activeTimers.get(group);
    if (!set) return;
    for (const id of set) clearTimeout(id);
    set.clear();
    activeTimers.delete(group);
  }

  function clearAllTimers() {
    for (const set of activeTimers.values()) {
      for (const id of set) clearTimeout(id);
      set.clear();
    }
    activeTimers.clear();
  }

  function scheduleInGroup(group, delayMs, fn) {
    if (muted) return;
    let set = activeTimers.get(group);
    if (!set) {
      set = new Set();
      activeTimers.set(group, set);
    }
    const id = setTimeout(() => {
      set.delete(id);
      if (set.size === 0) activeTimers.delete(group);
      if (!muted) fn();
    }, delayMs);
    set.add(id);
  }

  function bumpIdleSuspend() {
    clearTimeout(idleSuspendTimer);
    if (!audioCtx || audioCtx.state === 'closed') return;
    idleSuspendTimer = setTimeout(() => {
      idleSuspendTimer = null;
      if (audioCtx && audioCtx.state === 'running') {
        audioCtx.suspend().catch(() => {});
      }
    }, IDLE_SUSPEND_MS);
  }

  function ensureContext() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AC();
    }
    return audioCtx;
  }

  function withContext(fn) {
    if (muted || typeof fn !== 'function') return;
    try {
      const ctx = ensureContext();
      if (!ctx) return;
      const run = () => {
        if (muted || ctx.state === 'closed') return;
        try {
          fn(ctx);
          bumpIdleSuspend();
        } catch (_) {}
      };
      if (ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') {
          p.then(run).catch(() => {});
        } else {
          run();
        }
      } else {
        run();
      }
    } catch (_) {}
  }

  function playTone(freq, duration = 0.08, type = 'square', gainVal = 0.04, slideTo = null) {
    withContext((ctx) => {
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
      }
      gain.gain.setValueAtTime(gainVal, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration);
    });
  }

  function suspendNow() {
    clearTimeout(idleSuspendTimer);
    idleSuspendTimer = null;
    clearAllTimers();
    if (audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') suspendNow();
    });
  }

  window.PetApp.audio = {
    init(storage) {
      muted = Boolean(storage.get('muted', false));
    },
    isMuted() {
      return muted;
    },
    toggleMute(storage) {
      muted = !muted;
      storage.set('muted', muted);
      if (muted) suspendNow();
      return muted;
    },
    withContext,
    suspend: suspendNow,
    close() {
      clearTimeout(idleSuspendTimer);
      idleSuspendTimer = null;
      clearAllTimers();
      if (audioCtx && audioCtx.state !== 'closed') {
        const ctx = audioCtx;
        audioCtx = null;
        ctx.close().catch(() => {});
      }
    },
    pop() { playTone(520, 0.07, 'square', 0.035, 760); },
    happy() {
      clearGroupTimers('happy');
      playTone(587, 0.07, 'square', 0.03);
      scheduleInGroup('happy', 75, () => playTone(784, 0.09, 'square', 0.03));
    },
    eat() {
      clearGroupTimers('eat');
      playTone(320, 0.06, 'triangle', 0.05, 420);
      scheduleInGroup('eat', 90, () => playTone(460, 0.07, 'triangle', 0.05, 620));
    },
    land() { playTone(160, 0.08, 'triangle', 0.05, 90); },
    alarm() {
      clearGroupTimers('alarm');
      [660, 880, 660, 880].forEach((f, i) => {
        if (i === 0) playTone(f, 0.12, 'square', 0.04);
        else scheduleInGroup('alarm', i * 160, () => playTone(f, 0.12, 'square', 0.04));
      });
    },
    meow() {
      clearGroupTimers('meow');
      playTone(620, 0.11, 'triangle', 0.05, 880);
      scheduleInGroup('meow', 90, () => playTone(840, 0.14, 'triangle', 0.04, 580));
    },
    chime() {
      clearGroupTimers('chime');
      playTone(880, 0.14, 'triangle', 0.04, 860);
      scheduleInGroup('chime', 150, () => playTone(659, 0.22, 'triangle', 0.038, 640));
    },
    squeak() {
      playTone(680, 0.08, 'triangle', 0.04, 960);
    }
  };
})();
