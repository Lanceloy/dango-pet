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
        <button class="preset-btn" data-sec="10">10秒体验</button>
      </div>
    `;

    const state = { totalSec: 1500, remainSec: 1500, running: false, timerId: null };
    const displayEl = container.querySelector('#timer-display');
    const toggleBtn = container.querySelector('#btn-pomo-toggle');
    const resetBtn = container.querySelector('#btn-pomo-reset');

    const formatMMSS = (sec) => {
      const m = String(Math.floor(sec / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      return `${m}:${s}`;
    };

    const render = () => {
      const str = formatMMSS(state.remainSec);
      displayEl.textContent = str;
      toggleBtn.textContent = state.running ? '暂停专注' : '开始专注';
      api.setFocusMode(state.running);
      api.setPillBadge(state.running ? `🍅 ${str}` : '工具箱', state.running);
    };

    const stop = () => {
      state.running = false;
      clearInterval(state.timerId);
      state.timerId = null;
      render();
    };

    toggleBtn.addEventListener('click', () => {
      if (state.running) {
        stop();
        api.say('暂停专注，稍微喘口气~', 2200);
        return;
      }
      if (state.remainSec <= 0) state.remainSec = state.totalSec;
      state.running = true;
      api.wakeUp();
      api.audio.pop();
      api.say('进入专注模式！我陪你一起搞定它~', 2600);
      render();

      state.timerId = setInterval(() => {
        state.remainSec--;
        if (state.remainSec <= 0) {
          state.remainSec = 0;
          stop();
          api.audio.alarm();
          api.triggerAction('salute', 2.0, 'star');
          api.say('叮铃铃！专注完成！太棒了搭档！🎉', 4500);
          api.notify('🍅 专注时间到！', '辛苦啦搭档，起来活动一下吧~');
        } else {
          render();
        }
      }, 1000);
    });

    resetBtn.addEventListener('click', () => {
      stop();
      state.remainSec = state.totalSec;
      render();
    });

    container.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        container.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        stop();
        state.totalSec = Number(btn.dataset.sec);
        state.remainSec = state.totalSec;
        render();
      });
    });

    render();
  }
});
