window.PetApp = window.PetApp || {};

(function () {
  let audioCtx = null;
  let muted = false;

  function playTone(freq, duration = 0.08, type = 'square', gainVal = 0.04, slideTo = null) {
    if (muted) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + duration);
      }
      gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (_) {}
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
      return muted;
    },
    pop() { playTone(520, 0.07, 'square', 0.035, 760); },
    happy() {
      playTone(587, 0.07, 'square', 0.03);
      setTimeout(() => playTone(784, 0.09, 'square', 0.03), 75);
    },
    eat() {
      playTone(320, 0.06, 'triangle', 0.05, 420);
      setTimeout(() => playTone(460, 0.07, 'triangle', 0.05, 620), 90);
    },
    land() { playTone(160, 0.08, 'triangle', 0.05, 90); },
    alarm() {
      [660, 880, 660, 880].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.12, 'square', 0.04), i * 160);
      });
    },
    meow() {
      playTone(620, 0.11, 'triangle', 0.05, 880);
      setTimeout(() => playTone(840, 0.14, 'triangle', 0.04, 580), 90);
    }
  };
})();
