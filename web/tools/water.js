window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'water',
  tabLabel: '喝水',
  order: 2,

  mount(container, api) {
    container.innerHTML = `
      <div class="section-label water-header">
        <span>喝水</span>
        <strong id="water-count-text">0 / 8 杯</strong>
      </div>
      <div class="water-cups" id="water-cups"></div>
      <div class="btn-row">
        <button class="px-btn blue" id="btn-drink-one">+ 喝了一杯</button>
        <button class="px-btn" id="btn-water-remind">定时提醒: 关</button>
      </div>
    `;

    const MAX_CUPS = 8;
    // P1-6: quiet mode suppresses tool sounds/popups too (timer/records keep
    // running; only alarm, notification and sfx are gated). Default: full
    // suppression, no pomodoro exception (Lance may revisit).
    const isQuiet = () => typeof api.getQuietMode === 'function' && api.getQuietMode();

    const getLocalDateKey = () => {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    const clampCups = (val) => {
      const n = Math.floor(Number(val));
      if (!Number.isFinite(n)) return 0;
      return Math.max(0, Math.min(MAX_CUPS, n));
    };

    let data = { date: getLocalDateKey(), cups: 0 };

    const ensureTodayData = () => {
      const todayKey = getLocalDateKey();
      const saved = api.storage.get('water', null);
      if (saved && typeof saved === 'object' && !Array.isArray(saved) && saved.date === todayKey) {
        const validCups = clampCups(saved.cups);
        const changed = validCups !== saved.cups;
        data = { date: todayKey, cups: validCups };
        if (changed) api.storage.set('water', data);
      } else {
        const hadDifferentDate = data.date !== todayKey || !saved || saved.date !== todayKey;
        data = { date: todayKey, cups: 0 };
        if (hadDifferentDate) api.storage.set('water', data);
      }
      return data;
    };

    const cupsEl = container.querySelector('#water-cups');
    const countText = container.querySelector('#water-count-text');
    const btnDrink = container.querySelector('#btn-drink-one');
    const btnRemind = container.querySelector('#btn-water-remind');
    let remindTimer = null;

    const handleCupIncrease = (useHappySound) => {
      const line = `干杯！今日已喝第 ${data.cups} 杯水`;

      if (!isQuiet() && api.audio) {
        if (useHappySound && typeof api.audio.happy === 'function') api.audio.happy();
        else if (typeof api.audio.pop === 'function') api.audio.pop();
      }
      if (typeof api.emitEvent === 'function') {
        api.emitEvent('tool.water.done', {
          cups: data.cups,
          waterCount: data.cups,
          line,
          duration: 2600,
        });
      } else {
        if (typeof api.spawnParticles === 'function') api.spawnParticles('star', 4);
        if (typeof api.say === 'function') api.say(line, 2600);
      }
    };

    const render = () => {
      ensureTodayData();
      if (countText) countText.textContent = `${data.cups} / ${MAX_CUPS} 杯`;
      if (!cupsEl) return;
      cupsEl.innerHTML = '';
      for (let i = 0; i < MAX_CUPS; i++) {
        const div = document.createElement('div');
        div.className = 'cup' + (i < data.cups ? ' filled' : '');
        if (window.PetApp.iconSet) div.appendChild(window.PetApp.iconSet.iconSpan(document, 'droplet', 20));
        div.addEventListener('click', () => {
          ensureTodayData();
          const prevCups = data.cups;
          data.cups = clampCups((i + 1 === data.cups) ? i : i + 1);
          api.storage.set('water', data);
          render();
          if (data.cups > prevCups) {
            handleCupIncrease(false);
          } else if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') {
            api.audio.pop();
          }
        });
        cupsEl.appendChild(div);
      }
    };

    if (btnDrink) {
      btnDrink.addEventListener('click', () => {
        ensureTodayData();
        const prevCups = data.cups;
        if (data.cups < MAX_CUPS) data.cups = clampCups(data.cups + 1);
        api.storage.set('water', data);
        render();
        if (data.cups === prevCups) {
          // Already at the daily cap: no new cup, so no celebration reaction.
          if (typeof api.say === 'function') {
            api.say(`今日 ${MAX_CUPS} 杯已满啦，水分充足`, 2600);
          }
          return;
        }
        handleCupIncrease(true);
      });
    }

    if (btnRemind) {
      btnRemind.addEventListener('click', () => {
        if (remindTimer) {
          clearInterval(remindTimer);
          remindTimer = null;
          btnRemind.textContent = '定时提醒: 关';
        } else {
          remindTimer = setInterval(() => {
            const prevDate = data.date;
            ensureTodayData();
            if (data.date !== prevDate) render();
            if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
            if (typeof api.emitEvent === 'function') {
              api.emitEvent('tool.water.remind', {
                waterCount: data.cups,
                line: '45 分钟啦，喝一口水吧',
                duration: 5000
              });
            } else if (typeof api.say === 'function') {
              api.say('45 分钟啦，喝一口水吧', 5000);
            }
            if (!isQuiet()) api.notify('该喝水啦', '已经工作 45 分钟，快补充一点水分吧~');
          }, 45 * 60 * 1000);
          btnRemind.textContent = '定时提醒: 开(45m)';
          if (typeof api.say === 'function') {
            api.say('好嘞！我每 45 分钟提醒你喝水~', 2500);
          }
        }
      });
    }

    const checkRollover = () => {
      if (getLocalDateKey() !== data.date) {
        render();
      }
    };
    const midnightTimer = setInterval(checkRollover, 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkRollover();
    };
    document.addEventListener('visibilitychange', onVisibility);

    this.onShow = () => render();
    render();

    return () => {
      clearInterval(remindTimer);
      clearInterval(midnightTimer);
      remindTimer = null;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }
});
