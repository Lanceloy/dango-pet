window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'water',
  tabLabel: '💧 喝水',
  order: 2,

  mount(container, api) {
    container.innerHTML = `
      <div class="section-label">
        <span>今日喝水打卡</span>
        <strong id="water-count-text">0 / 8 杯</strong>
      </div>
      <div class="water-cups" id="water-cups"></div>
      <div class="btn-row">
        <button class="px-btn blue" id="btn-drink-one">+ 喝了一杯</button>
        <button class="px-btn" id="btn-water-remind">定时提醒: 关</button>
      </div>
    `;

    const todayKey = new Date().toISOString().slice(0, 10);
    let data = api.storage.get('water', { date: todayKey, cups: 0 });
    if (!data || data.date !== todayKey) {
      data = { date: todayKey, cups: 0 };
      api.storage.set('water', data);
    }

    const cupsEl = container.querySelector('#water-cups');
    const countText = container.querySelector('#water-count-text');
    const btnDrink = container.querySelector('#btn-drink-one');
    const btnRemind = container.querySelector('#btn-water-remind');
    let remindTimer = null;

    const render = () => {
      countText.textContent = `${data.cups} / 8 杯`;
      cupsEl.innerHTML = '';
      for (let i = 0; i < 8; i++) {
        const div = document.createElement('div');
        div.className = 'cup' + (i < data.cups ? ' filled' : '');
        div.textContent = i < data.cups ? '💧' : '○';
        div.addEventListener('click', () => {
          data.cups = (i + 1 === data.cups) ? i : i + 1;
          api.storage.set('water', data);
          render();
          api.audio.pop();
        });
        cupsEl.appendChild(div);
      }
    };

    btnDrink.addEventListener('click', () => {
      if (data.cups < 8) data.cups++;
      api.storage.set('water', data);
      render();
      api.audio.happy();
      api.spawnParticles('star', 4);
      api.say(`干杯！今日已喝第 ${data.cups} 杯水 💧`, 2600);
    });

    btnRemind.addEventListener('click', () => {
      if (remindTimer) {
        clearInterval(remindTimer);
        remindTimer = null;
        btnRemind.textContent = '定时提醒: 关';
      } else {
        remindTimer = setInterval(() => {
          api.audio.pop();
          api.say('💧 搭档，45分钟啦，快喝一口水吧！', 5000);
          api.notify('💧 该喝水啦', '已经工作 45 分钟，快补充一点水分吧~');
        }, 45 * 60 * 1000);
        btnRemind.textContent = '定时提醒: 开(45m)';
        api.say('好嘞！我每 45 分钟提醒你喝水~', 2500);
      }
    });

    render();
  }
});
