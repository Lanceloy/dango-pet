window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'pomodoro',
  tabLabel: '🍅 专注',
  order: 1,

  mount(container, api) {
    container.innerHTML = `
      <div class="timer-display" id="timer-display">25:00</div>
      <div class="btn-row">
        <button class="px-btn primary" id="btn-pomo-toggle">开始专注</button>
        <button class="px-btn" id="btn-pomo-reset">重置</button>
      </div>
      <div class="preset-row">
        <button class="preset-btn selected" data-sec="1500">25分钟</button>
        <button class="preset-btn" data-sec="300">5分钟休息</button>
        <button class="preset-btn" data-sec="900">15分钟长休</button>
      </div>
      <div class="pomo-custom-row">
        <input type="number" class="px-input pomo-custom-input" id="pomo-custom-min" min="1" max="120" step="1" placeholder="自定义分钟 (1-120)" aria-label="自定义专注分钟数" />
        <button class="px-btn pomo-custom-btn" id="btn-pomo-custom">设定</button>
      </div>
    `;

    const STORAGE_KEY = 'pomodoro';
    // P1-6: quiet mode suppresses tool sounds/popups too (timer/records keep
    // running; only alarm, notification and sfx are gated). Default: full
    // suppression, no pomodoro exception (Lance may revisit).
    const isQuiet = () => typeof api.getQuietMode === 'function' && api.getQuietMode();

    const MIN_SEC = 60;
    const MAX_SEC = 7200; // 120 min
    const state = { totalSec: 1500, remainSec: 1500, running: false, endAt: null, timerId: null };
    let lastFocusSent = null;
    let lastPillText = '';
    let lastPillActive = null;

    const displayEl = container.querySelector('#timer-display');
    const toggleBtn = container.querySelector('#btn-pomo-toggle');
    const resetBtn = container.querySelector('#btn-pomo-reset');
    const presetBtns = Array.from(container.querySelectorAll('.preset-btn'));
    const customInput = container.querySelector('#pomo-custom-min');
    const customBtn = container.querySelector('#btn-pomo-custom');

    const clampTotalSec = (sec) => {
      const n = Math.floor(Number(sec));
      if (!Number.isFinite(n)) return 1500;
      return Math.max(MIN_SEC, Math.min(MAX_SEC, n));
    };

    const formatMMSS = (sec) => {
      const safe = Math.max(0, Math.floor(sec));
      const m = String(Math.floor(safe / 60)).padStart(2, '0');
      const s = String(safe % 60).padStart(2, '0');
      return `${m}:${s}`;
    };

    const persist = () => {
      api.storage.set(STORAGE_KEY, {
        totalSec: state.totalSec,
        remainSec: state.remainSec,
        running: state.running,
        endAt: state.running ? state.endAt : null
      });
    };

    const syncPresetSelection = () => {
      let matchedPreset = false;
      presetBtns.forEach((b) => {
        const hit = Number(b.dataset.sec) === state.totalSec;
        b.classList.toggle('selected', hit);
        if (hit) matchedPreset = true;
      });
      if (customInput) {
        customInput.value = matchedPreset ? '' : String(Math.round(state.totalSec / 60));
      }
    };

    const render = () => {
      const str = formatMMSS(state.remainSec);
      displayEl.textContent = str;
      if (state.running) {
        toggleBtn.textContent = '暂停专注';
      } else if (state.remainSec > 0 && state.remainSec < state.totalSec) {
        toggleBtn.textContent = '继续专注';
      } else {
        toggleBtn.textContent = '开始专注';
      }
      if (lastFocusSent !== state.running) {
        lastFocusSent = state.running;
        api.setFocusMode(state.running);
      }
      const nextPillText = state.running ? `🍅 ${str}` : '工具箱';
      if (nextPillText !== lastPillText || state.running !== lastPillActive) {
        lastPillText = nextPillText;
        lastPillActive = state.running;
        api.setPillBadge(nextPillText, state.running);
      }
    };

    const clearTicker = () => {
      if (state.timerId !== null) {
        clearInterval(state.timerId);
        state.timerId = null;
      }
    };

    const applyDurationSec = (sec) => {
      state.running = false;
      state.endAt = null;
      clearTicker();
      state.totalSec = clampTotalSec(sec);
      state.remainSec = state.totalSec;
      syncPresetSelection();
      persist();
      render();
    };

    const completeSession = () => {
      clearTicker();
      state.running = false;
      state.endAt = null;
      state.remainSec = 0;
      persist();
      render();
      if (!isQuiet()) api.audio.alarm();
      if (typeof api.emitEvent === 'function') {
        api.emitEvent('tool.pomodoro.done', {
          line: '叮铃铃！专注完成！太棒了搭档！🎉',
          duration: 4500
        });
      } else {
        api.triggerAction('salute', 2.0, 'star');
        api.say('叮铃铃！专注完成！太棒了搭档！🎉', 4500);
      }
      if (!isQuiet()) api.notify('🍅 专注时间到！', '辛苦啦搭档，起来活动一下吧~');
    };

    const syncFromClock = () => {
      if (!state.running || !state.endAt) return;
      const leftMs = state.endAt - Date.now();
      if (leftMs <= 0) {
        completeSession();
        return;
      }
      const nextSec = Math.ceil(leftMs / 1000);
      if (nextSec !== state.remainSec) {
        state.remainSec = nextSec;
        render();
      }
    };

    const startTicker = () => {
      clearTicker();
      state.timerId = setInterval(syncFromClock, 250);
    };

    const stop = () => {
      if (state.running && state.endAt) {
        state.remainSec = Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
      }
      state.running = false;
      state.endAt = null;
      clearTicker();
      persist();
      render();
    };

    // Restore persisted pomodoro session across reloads / hot-updates
    const saved = api.storage.get(STORAGE_KEY, null);
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      const tSec = Math.floor(Number(saved.totalSec));
      if (Number.isFinite(tSec) && tSec >= MIN_SEC && tSec <= MAX_SEC) {
        state.totalSec = tSec;
      }
      const rSec = Math.floor(Number(saved.remainSec));
      state.remainSec = (Number.isFinite(rSec) && rSec >= 0 && rSec <= state.totalSec) ? rSec : state.totalSec;
      const savedEnd = Number(saved.endAt);
      if (saved.running === true && Number.isFinite(savedEnd) && savedEnd > 0) {
        const leftMs = savedEnd - Date.now();
        if (leftMs > 0) {
          state.running = true;
          state.endAt = savedEnd;
          state.remainSec = Math.min(state.totalSec, Math.ceil(leftMs / 1000));
          startTicker();
        } else {
          state.running = false;
          state.endAt = null;
          state.remainSec = 0;
          persist();
        }
      }
    }
    syncPresetSelection();

    toggleBtn.addEventListener('click', () => {
      if (state.running) {
        stop();
        api.say('暂停专注，稍微喘口气~', 2200);
        return;
      }
      const isResume = state.remainSec > 0 && state.remainSec < state.totalSec;
      if (state.remainSec <= 0) state.remainSec = state.totalSec;
      state.running = true;
      state.endAt = Date.now() + state.remainSec * 1000;
      persist();
      api.wakeUp();
      if (!isQuiet()) api.audio.pop();
      api.say(isResume ? '继续专注！一口气搞定它~' : '进入专注模式！我陪你一起搞定它~', 2600);
      render();
      startTicker();
    });

    resetBtn.addEventListener('click', () => {
      state.running = false;
      state.endAt = null;
      clearTicker();
      state.remainSec = state.totalSec;
      persist();
      render();
    });

    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyDurationSec(Number(btn.dataset.sec) || 1500);
        if (!isQuiet()) api.audio.pop();
      });
    });

    const applyCustomMinutes = () => {
      const raw = Number(customInput.value);
      if (!Number.isFinite(raw) || raw <= 0) {
        customInput.focus();
        return;
      }
      const clampedMin = Math.max(1, Math.min(120, Math.round(raw)));
      applyDurationSec(clampedMin * 60);
      if (!isQuiet()) api.audio.pop();
      api.say(`已设定专注时长：${clampedMin} 分钟 🍅`, 2000);
    };

    customBtn.addEventListener('click', applyCustomMinutes);
    customInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') applyCustomMinutes();
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncFromClock();
    };
    document.addEventListener('visibilitychange', onVisibility);

    this.onShow = () => syncFromClock();
    render();

    return () => {
      clearTicker();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }
});
