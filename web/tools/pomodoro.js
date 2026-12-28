window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'pomodoro',
  tabLabel: '专注',
  order: 1,

  mount(container, api) {
    container.innerHTML = `
      <div class="section-label pomo-header">
        <span id="pomo-phase-label">小镇巡逻</span>
        <strong class="town-stars" id="pomo-stars"></strong>
      </div>
      <div class="timer-display" id="timer-display">25:00</div>
      <div class="btn-row">
        <button class="px-btn primary" id="btn-pomo-toggle">开始巡逻</button>
        <button class="px-btn" id="btn-pomo-abort" style="display:none;">提前收队</button>
        <button class="px-btn" id="btn-pomo-reset">重置</button>
      </div>
      <div class="preset-row">
        <button class="preset-btn" data-sec="900">15分钟巡逻</button>
        <button class="preset-btn selected" data-sec="1500">25分钟巡逻</button>
        <button class="preset-btn" data-sec="2700">45分钟巡逻</button>
      </div>
      <div class="pomo-custom-row">
        <input type="number" class="px-input pomo-custom-input" id="pomo-custom-min" min="10" max="90" step="1" placeholder="自定义巡逻 (10-90分钟)" aria-label="自定义巡逻分钟数" />
        <button class="px-btn pomo-custom-btn" id="btn-pomo-custom">设定</button>
      </div>
    `;

    const STORAGE_KEY = 'pomodoro';
    // P1-6: quiet mode suppresses tool sounds/popups too (timer/records keep
    // running; only alarm, notification and sfx are gated). Default: full
    // suppression, no pomodoro exception (Lance may revisit).
    const isQuiet = () => typeof api.getQuietMode === 'function' && api.getQuietMode();
    const town = (api && api.town && typeof api.town === 'object') ? api.town : null;

    const MIN_PATROL_MIN = 10;
    const MAX_PATROL_MIN = 90;
    const MIN_SEC = MIN_PATROL_MIN * 60;
    const MAX_SEC = MAX_PATROL_MIN * 60;
    const RESTORE_MIN_SEC = 60;
    const RESTORE_MAX_SEC = 7200;
    const REST_MIN_SEC = 180;
    const REST_MAX_SEC = 900;
    const SLEEP_GAP_MS = 5 * 60 * 1000;
    const CLAIMABLE_FOCUS_MS = 30 * 60 * 1000; // R55 E2
    const ENDAT_TOLERANCE_MS = 60 * 1000; // R55 E1 clock slack
    const VALID_PHASES = ['idle', 'patrolling', 'paused', 'claimable', 'resting'];

    const state = {
      totalSec: 1500,
      remainSec: 1500,
      running: false,
      endAt: null,
      phase: 'idle',
      restSec: 0,
      timerId: null,
      lastTickAt: 0,
      claimableSince: 0
    };
    let lastFocusSent = null;
    let lastRestingSent = null;
    let lastPillText = '';
    let lastPillActive = null;

    const phaseLabelEl = container.querySelector('#pomo-phase-label');
    const starsEl = container.querySelector('#pomo-stars');
    const displayEl = container.querySelector('#timer-display');
    const toggleBtn = container.querySelector('#btn-pomo-toggle');
    const abortBtn = container.querySelector('#btn-pomo-abort');
    const resetBtn = container.querySelector('#btn-pomo-reset');
    const presetBtns = Array.from(container.querySelectorAll('.preset-btn'));
    const customInput = container.querySelector('#pomo-custom-min');
    const customBtn = container.querySelector('#btn-pomo-custom');

    const clampTotalSec = (sec) => {
      const n = Math.floor(Number(sec));
      if (!Number.isFinite(n)) return 1500;
      return Math.max(MIN_SEC, Math.min(MAX_SEC, n));
    };

    const calcRestSec = (totalSec) => {
      const raw = Math.round(totalSec / 5);
      return Math.max(REST_MIN_SEC, Math.min(REST_MAX_SEC, raw));
    };

    const formatMMSS = (sec) => {
      const safe = Math.max(0, Math.floor(sec));
      const m = String(Math.floor(safe / 60)).padStart(2, '0');
      const s = String(safe % 60).padStart(2, '0');
      return `${m}:${s}`;
    };

    const syncResting = (flag) => {
      const next = Boolean(flag);
      if (lastRestingSent === next) return;
      lastRestingSent = next;
      if (town && typeof town.setResting === 'function') {
        town.setResting(next);
      }
    };

    const updateStars = () => {
      if (!starsEl) return;
      if (town && typeof town.getSnapshot === 'function') {
        const snap = town.getSnapshot();
        const stars = snap && snap.wallet && Number.isFinite(Number(snap.wallet.stars))
          ? Math.floor(Number(snap.wallet.stars))
          : 0;
        starsEl.textContent = `★${stars}`;
      } else {
        starsEl.textContent = '';
      }
    };

    const persist = () => {
      api.storage.set(STORAGE_KEY, {
        totalSec: state.totalSec,
        remainSec: state.remainSec,
        running: state.running,
        endAt: state.running ? state.endAt : null,
        phase: state.phase,
        restSec: state.restSec,
        claimableSince: state.phase === 'claimable' ? (state.claimableSince || Date.now()) : 0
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

    const clearTicker = () => {
      if (state.timerId !== null) {
        clearInterval(state.timerId);
        state.timerId = null;
      }
    };

    const render = () => {
      const isPatrolling = state.phase === 'patrolling';
      const isPaused = state.phase === 'paused';
      const isClaimable = state.phase === 'claimable';
      const isResting = state.phase === 'resting';
      const isIdle = state.phase === 'idle';
      const str = formatMMSS(state.remainSec);

      if (displayEl) {
        if (isClaimable) {
          displayEl.textContent = '巡逻归来·待盖章';
        } else if (isResting) {
          displayEl.textContent = `酒馆歇脚 ${formatMMSS(state.restSec)}`;
        } else {
          displayEl.textContent = str;
        }
      }

      if (phaseLabelEl) {
        if (isPatrolling) phaseLabelEl.textContent = '巡逻执勤中';
        else if (isPaused) phaseLabelEl.textContent = '巡逻小憩中';
        else if (isClaimable) phaseLabelEl.textContent = '巡逻归来';
        else if (isResting) phaseLabelEl.textContent = '酒馆歇脚';
        else phaseLabelEl.textContent = '小镇巡逻';
      }

      if (toggleBtn) {
        if (isPatrolling) toggleBtn.textContent = '暂停巡逻';
        else if (isPaused) toggleBtn.textContent = '继续巡逻';
        else if (isClaimable) toggleBtn.textContent = '盖章领赏 ★';
        else if (isResting) toggleBtn.textContent = '结束休息';
        else toggleBtn.textContent = '开始巡逻';
      }

      if (abortBtn && abortBtn.style) {
        abortBtn.style.display = (isPatrolling || isPaused) ? '' : 'none';
      }
      if (resetBtn && resetBtn.style) {
        resetBtn.style.display = isIdle ? '' : 'none';
      }

      const lockPresets = !isIdle;
      presetBtns.forEach((b) => { b.disabled = lockPresets; });
      if (customInput) customInput.disabled = lockPresets;
      if (customBtn) customBtn.disabled = lockPresets;

      // R55 E2: unclaimed reward keeps the badge, not focus forever.
      const claimableFocusAlive = isClaimable &&
        (!state.claimableSince || (Date.now() - state.claimableSince) < CLAIMABLE_FOCUS_MS);
      const shouldFocus = isPatrolling || claimableFocusAlive;
      if (lastFocusSent !== shouldFocus) {
        lastFocusSent = shouldFocus;
        api.setFocusMode(shouldFocus);
      }

      syncResting(isResting);

      let nextPillText = '工具箱';
      let nextPillActive = false;
      if (isPatrolling) {
        nextPillText = `${str}`;
        nextPillActive = true;
      } else if (isClaimable) {
        nextPillText = '★待盖章';
        nextPillActive = true;
      }
      if (nextPillText !== lastPillText || nextPillActive !== lastPillActive) {
        lastPillText = nextPillText;
        lastPillActive = nextPillActive;
        api.setPillBadge(nextPillText, nextPillActive);
      }
    };

    const applyDurationSec = (sec) => {
      clearTicker();
      state.phase = 'idle';
      state.running = false;
      state.endAt = null;
      state.restSec = 0;
      state.lastTickAt = 0;
      state.totalSec = clampTotalSec(sec);
      state.remainSec = state.totalSec;
      syncPresetSelection();
      persist();
      render();
    };

    const enterClaimable = (playChime) => {
      clearTicker();
      state.phase = 'claimable';
      state.running = false;
      state.endAt = null;
      state.remainSec = 0;
      state.lastTickAt = 0;
      state.claimableSince = Date.now(); // R55 E2
      persist();
      render();
      const focusRelease = setTimeout(() => { if (state.phase === 'claimable') render(); }, CLAIMABLE_FOCUS_MS + 1000);
      if (focusRelease && typeof focusRelease.unref === 'function') focusRelease.unref();
      if (playChime && !isQuiet() && api.audio && typeof api.audio.alarm === 'function') {
        api.audio.alarm();
      }
    };

    const endRest = (skipped) => {
      clearTicker();
      state.phase = 'idle';
      state.running = false;
      state.endAt = null;
      state.restSec = 0;
      state.remainSec = state.totalSec;
      state.lastTickAt = 0;
      persist();
      render();
      if (!skipped && typeof api.say === 'function') {
        api.say('歇脚结束，精神满满，随时可以再出发巡逻~', 2600);
      }
    };

    const claimReward = () => {
      if (state.phase !== 'claimable') return;
      const elapsedMinutes = Math.max(1, Math.round(state.totalSec / 60));
      const hour = new Date().getHours();
      const settlement = (town && typeof town.settlePomodoro === 'function')
        ? town.settlePomodoro({ elapsedMinutes, completed: true, hour })
        : null;

      let line = '叮铃铃！专注完成！太棒了搭档！';
      if (settlement) {
        const notes = [];
        const granted = Number.isFinite(Number(settlement.granted)) ? Number(settlement.granted) : 0;
        if (granted > 0) notes.push(`+${granted}★`);
        if (settlement.shardGranted) {
          const shardCount = typeof settlement.shardGranted === 'number' && settlement.shardGranted > 1
            ? settlement.shardGranted
            : 1;
          notes.push(`来信碎片+${shardCount}`);
        }
        if (settlement.postcard) {
          const pcName = typeof settlement.postcard === 'object'
            ? (settlement.postcard.title || settlement.postcard.name || '新明信片')
            : (typeof settlement.postcard === 'string' ? settlement.postcard : '新明信片');
          notes.push(`收到明信片「${pcName}」`);
        }
        if (settlement.leveledUpTo) {
          notes.push(`小镇升至 Lv.${settlement.leveledUpTo}`);
        }
        line = notes.length > 0
          ? `巡逻盖章完成！${notes.join(' · ')}`
          : '巡逻盖章完成！辛苦啦搭档';
      }

      if (!isQuiet() && api.audio && typeof api.audio.happy === 'function') {
        api.audio.happy();
      }
      if (typeof api.emitEvent === 'function') {
        api.emitEvent('tool.pomodoro.done', {
          line,
          duration: 4500,
          durationMin: elapsedMinutes,
          grantedStars: (settlement && Number(settlement.granted)) || 0,
          shardGranted: Boolean(settlement && settlement.shardGranted),
          postcard: (settlement && settlement.postcard) || null
        });
      } else {
        if (typeof api.triggerAction === 'function') api.triggerAction('salute', 2.0, 'star');
        if (typeof api.say === 'function') api.say(line, 4500);
      }
      if (!isQuiet()) api.notify('专注时间到！', '巡逻盖章完成，去酒馆歇歇脚、喝口水吧~');
      if (settlement && typeof api.townAnnounce === 'function') api.townAnnounce(settlement);

      // Transition to tavern rest
      state.phase = 'resting';
      state.restSec = calcRestSec(state.totalSec);
      state.remainSec = state.totalSec;
      state.running = true;
      state.endAt = Date.now() + state.restSec * 1000;
      state.lastTickAt = Date.now();
      persist();
      updateStars();
      render();
      startTicker();
    };

    const autoPauseForSleep = () => {
      clearTicker();
      state.phase = 'paused';
      state.running = false;
      state.endAt = null;
      state.lastTickAt = 0;
      persist();
      render();
      const sleepLine = '刚才像是睡着了，巡逻先暂停，醒来继续。';
      if (typeof api.emitEvent === 'function') {
        api.emitEvent('tool.pomodoro.pause', {
          line: sleepLine,
          duration: 3200,
          reason: 'sleep',
          durationMin: Math.round(state.totalSec / 60),
          focusElapsedMin: Math.max(0, Math.round((state.totalSec - state.remainSec) / 60))
        });
      } else if (typeof api.say === 'function') {
        api.say(sleepLine, 3200);
      }
    };

    const syncFromClock = () => {
      if (!state.running || !state.endAt) return;
      const now = Date.now();
      if (state.phase === 'patrolling') {
        if (state.lastTickAt > 0 && (now - state.lastTickAt) > SLEEP_GAP_MS) {
          autoPauseForSleep();
          return;
        }
        state.lastTickAt = now;
        const leftMs = state.endAt - now;
        if (leftMs > state.totalSec * 1000 + ENDAT_TOLERANCE_MS) { // R55 E1
          enterClaimable(true);
          return;
        }
        if (leftMs <= 0) {
          enterClaimable(true);
          return;
        }
        const nextSec = Math.min(state.totalSec, Math.ceil(leftMs / 1000));
        if (nextSec !== state.remainSec) {
          state.remainSec = nextSec;
          render();
        }
        return;
      }
      if (state.phase === 'resting') {
        state.lastTickAt = now;
        const leftMs = state.endAt - now;
        if (leftMs > REST_MAX_SEC * 1000 + ENDAT_TOLERANCE_MS) { // R55 E1
          endRest(false);
          return;
        }
        if (leftMs <= 0) {
          endRest(false);
          return;
        }
        const nextRest = Math.ceil(leftMs / 1000);
        if (nextRest !== state.restSec) {
          state.restSec = nextRest;
          render();
        }
      }
    };

    const startTicker = () => {
      clearTicker();
      state.timerId = setInterval(syncFromClock, 250);
    };

    const pausePatrol = () => {
      if (state.phase === 'patrolling' && state.running && state.endAt) {
        state.remainSec = Math.max(0, Math.min(state.totalSec, Math.ceil((state.endAt - Date.now()) / 1000)));
      }
      state.phase = 'paused';
      state.running = false;
      state.endAt = null;
      state.lastTickAt = 0;
      clearTicker();
      persist();
      render();
    };

    const abortPatrol = () => {
      if (state.phase !== 'patrolling' && state.phase !== 'paused') return;
      if (state.phase === 'patrolling' && state.running && state.endAt) {
        state.remainSec = Math.max(0, Math.min(state.totalSec, Math.ceil((state.endAt - Date.now()) / 1000)));
      }
      const elapsedMinutes = Math.max(0, Math.floor((state.totalSec - state.remainSec) / 60));
      const settlement = (town && typeof town.abortPomodoro === 'function')
        ? town.abortPomodoro({ elapsedMinutes })
        : null;
      const granted = (settlement && Number.isFinite(Number(settlement.granted)))
        ? Number(settlement.granted)
        : 0;

      clearTicker();
      state.phase = 'idle';
      state.running = false;
      state.endAt = null;
      state.restSec = 0;
      state.remainSec = state.totalSec;
      state.lastTickAt = 0;
      persist();
      updateStars();
      render();

      if (settlement && typeof api.townAnnounce === 'function') api.townAnnounce(settlement);
      const line = granted > 0
        ? `先收队歇会儿吧，这一趟也辛苦啦 +${granted}★`
        : '先收队歇会儿吧，状态好了随时再出发~';
      if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
      if (typeof api.say === 'function') api.say(line, 2800);
    };

    // Restore persisted pomodoro session across reloads / hot-updates
    const saved = api.storage.get(STORAGE_KEY, null);
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      const tSec = Math.floor(Number(saved.totalSec));
      if (Number.isFinite(tSec) && tSec >= RESTORE_MIN_SEC && tSec <= RESTORE_MAX_SEC) {
        state.totalSec = tSec;
      }
      const rSec = Math.floor(Number(saved.remainSec));
      state.remainSec = (Number.isFinite(rSec) && rSec >= 0 && rSec <= state.totalSec) ? rSec : state.totalSec;
      const savedRestSec = Math.floor(Number(saved.restSec));
      state.restSec = (Number.isFinite(savedRestSec) && savedRestSec > 0 && savedRestSec <= REST_MAX_SEC)
        ? savedRestSec
        : 0;

      const savedEnd = Number(saved.endAt);
      const savedPhase = VALID_PHASES.includes(saved.phase)
        ? saved.phase
        : (saved.running === true
          ? 'patrolling'
          : ((state.remainSec > 0 && state.remainSec < state.totalSec) ? 'paused' : 'idle'));

      if (savedPhase === 'claimable') {
        state.phase = 'claimable';
        state.running = false;
        state.endAt = null;
        state.remainSec = 0;
        const cs = Number(saved.claimableSince);
        state.claimableSince = (Number.isFinite(cs) && cs > 0 && cs <= Date.now()) ? cs : Date.now();
      } else if (savedPhase === 'resting') {
        if (saved.running === true && Number.isFinite(savedEnd) && savedEnd > Date.now() &&
            (savedEnd - Date.now()) <= REST_MAX_SEC * 1000 + ENDAT_TOLERANCE_MS) { // R55 E1
          state.phase = 'resting';
          state.running = true;
          state.endAt = savedEnd;
          state.restSec = Math.min(REST_MAX_SEC, Math.ceil((savedEnd - Date.now()) / 1000));
          state.lastTickAt = Date.now();
          startTicker();
        } else {
          state.phase = 'idle';
          state.running = false;
          state.endAt = null;
          state.restSec = 0;
          state.remainSec = state.totalSec;
          persist();
        }
      } else if (savedPhase === 'patrolling' && saved.running === true && Number.isFinite(savedEnd) && savedEnd > 0) {
        const leftMs = savedEnd - Date.now();
        if (leftMs > 0 && leftMs <= state.totalSec * 1000 + ENDAT_TOLERANCE_MS) { // R55 E1
          state.phase = 'patrolling';
          state.running = true;
          state.endAt = savedEnd;
          state.remainSec = Math.min(state.totalSec, Math.ceil(leftMs / 1000));
          state.lastTickAt = Date.now();
          startTicker();
        } else {
          // Passed while away: becomes claimable, NOT auto-rewarded
          state.phase = 'claimable';
          state.running = false;
          state.endAt = null;
          state.remainSec = 0;
          persist();
        }
      } else if (savedPhase === 'paused' && state.remainSec > 0 && state.remainSec < state.totalSec) {
        state.phase = 'paused';
        state.running = false;
        state.endAt = null;
      } else {
        state.phase = 'idle';
        state.running = false;
        state.endAt = null;
        state.remainSec = state.totalSec;
      }
    }
    syncPresetSelection();

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (state.phase === 'claimable') {
          claimReward();
          return;
        }
        if (state.phase === 'resting') {
          endRest(true);
          if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
          return;
        }
        if (state.phase === 'patrolling') {
          pausePatrol();
          if (typeof api.emitEvent === 'function') {
            api.emitEvent('tool.pomodoro.pause', {
              line: '暂停巡逻，稍微喘口气~',
              duration: 2200,
              durationMin: Math.round(state.totalSec / 60),
              focusElapsedMin: Math.max(0, Math.round((state.totalSec - state.remainSec) / 60))
            });
          } else if (typeof api.say === 'function') {
            api.say('暂停巡逻，稍微喘口气~', 2200);
          }
          return;
        }

        const isResume = state.phase === 'paused' && state.remainSec > 0 && state.remainSec < state.totalSec;
        if (state.remainSec <= 0) state.remainSec = state.totalSec;
        state.phase = 'patrolling';
        state.running = true;
        state.endAt = Date.now() + state.remainSec * 1000;
        state.lastTickAt = Date.now();
        persist();
        if (typeof api.wakeUp === 'function') api.wakeUp();
        if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
        if (typeof api.emitEvent === 'function') {
          api.emitEvent('tool.pomodoro.start', {
            line: isResume ? '继续巡逻！一口气搞定它~' : '进入巡逻模式！我陪你一起守好这段时间~',
            duration: 2600,
            durationMin: Math.round(state.totalSec / 60),
            focusElapsedMin: Math.max(0, Math.round((state.totalSec - state.remainSec) / 60)),
            resumed: isResume
          });
        } else if (typeof api.say === 'function') {
          api.say(isResume ? '继续巡逻！一口气搞定它~' : '进入巡逻模式！我陪你一起守好这段时间~', 2600);
        }
        render();
        startTicker();
      });
    }

    if (abortBtn) {
      abortBtn.addEventListener('click', abortPatrol);
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        clearTicker();
        state.phase = 'idle';
        state.running = false;
        state.endAt = null;
        state.restSec = 0;
        state.remainSec = state.totalSec;
        state.lastTickAt = 0;
        persist();
        render();
      });
    }

    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.phase !== 'idle') return;
        applyDurationSec(Number(btn.dataset.sec) || 1500);
        if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
      });
    });

    const applyCustomMinutes = () => {
      if (state.phase !== 'idle' || !customInput) return;
      const raw = Number(customInput.value);
      if (!Number.isFinite(raw) || raw <= 0) {
        customInput.focus();
        return;
      }
      const clampedMin = Math.max(MIN_PATROL_MIN, Math.min(MAX_PATROL_MIN, Math.round(raw)));
      applyDurationSec(clampedMin * 60);
      if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
      if (typeof api.say === 'function') {
        api.say(`已设定巡逻时长：${clampedMin} 分钟`, 2000);
      }
    };

    if (customBtn) customBtn.addEventListener('click', applyCustomMinutes);
    if (customInput) {
      customInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') applyCustomMinutes();
      });
    }

    let unsubTown = null;
    if (town && typeof town.subscribe === 'function') {
      unsubTown = town.subscribe(() => {
        updateStars();
      });
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncFromClock();
    };
    document.addEventListener('visibilitychange', onVisibility);

    this.onShow = () => {
      updateStars();
      syncFromClock();
    };
    updateStars();
    render();

    return () => {
      clearTicker();
      if (typeof unsubTown === 'function') unsubTown();
      unsubTown = null;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }
});
