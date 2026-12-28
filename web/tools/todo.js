window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'todo',
  tabLabel: '待办',
  order: 3,

  mount(container, api) {
    container.innerHTML = `
      <div class="section-label todo-header">
        <span>待办</span>
      </div>
      <div class="todo-input-row">
        <input type="text" class="todo-input" id="todo-input" placeholder="记一条待办事项..." maxlength="60" />
        <button type="button" class="px-btn todo-tier-btn tier-bronze" style="flex:0 0 auto;" id="btn-todo-tier" title="切换优先级">普通</button>
        <button type="button" class="px-btn green" style="flex:0 0 auto;" id="btn-todo-add">添加</button>
      </div>
      <div class="todo-meta-row">
        <span class="todo-due-caption">截止日期（可选）</span>
        <input type="date" class="px-input todo-due-input" id="todo-due" aria-label="截止日期（可选）" />
      </div>
      <div class="todo-empty-board" id="todo-empty-board" style="display:none;"></div>
      <ul class="todo-list" id="todo-list"></ul>
    `;

    const MAX_TODOS = 200;
    const MAX_TODO_LEN = 60;
    const TIER_ORDER = ['bronze', 'silver', 'gold'];
    // Tier ids kept for save compatibility; they are priorities now.
    const TIER_LABELS = { bronze: '普通', silver: '重要', gold: '紧急' };
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

    // P1-6: quiet mode suppresses tool sounds/popups too (timer/records keep
    // running; only alarm, notification and sfx are gated). Default: full
    // suppression, no pomodoro exception (Lance may revisit).
    const isQuiet = () => typeof api.getQuietMode === 'function' && api.getQuietMode();

    const formatTierBadge = (tier) => TIER_LABELS[TIER_ORDER.includes(tier) ? tier : 'bronze'];

    const nextTier = (tier) => {
      const idx = TIER_ORDER.indexOf(tier);
      return TIER_ORDER[(idx + 1 + TIER_ORDER.length) % TIER_ORDER.length];
    };

    const getLocalDateKey = () => {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    const getLogicalToday = () => getLocalDateKey();

    let idSeq = 0;
    const makeId = () => `td_${Date.now().toString(36)}_${(++idSeq).toString(36)}`;

    const normalizeTodos = (raw) => {
      if (!Array.isArray(raw)) return { items: [], changed: raw !== undefined };
      const seenIds = new Set();
      const items = [];
      let changed = false;

      for (let i = 0; i < raw.length; i++) {
        if (items.length >= MAX_TODOS) {
          changed = true;
          break;
        }
        const entry = raw[i];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          changed = true;
          continue;
        }
        if (typeof entry.text !== 'string') {
          changed = true;
          continue;
        }
        const cleanText = entry.text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_TODO_LEN);
        if (!cleanText) {
          changed = true;
          continue;
        }
        let id = (typeof entry.id === 'string' && entry.id.trim()) ? entry.id.trim().slice(0, 48) : '';
        if (!id || seenIds.has(id)) {
          id = makeId();
          changed = true;
        }
        seenIds.add(id);
        const done = Boolean(entry.done);
        const tier = TIER_ORDER.includes(entry.tier) ? entry.tier : 'bronze';
        const dueDate = (typeof entry.dueDate === 'string' && DATE_RE.test(entry.dueDate)) ? entry.dueDate : null;
        const rewardedAt = entry.rewardedAt !== undefined && entry.rewardedAt !== null ? entry.rewardedAt : null;
        const stateRewardedAt = entry.stateRewardedAt !== undefined && entry.stateRewardedAt !== null ? entry.stateRewardedAt : null;
        const completedAt = entry.completedAt !== undefined && entry.completedAt !== null ? entry.completedAt : null;

        if (cleanText !== entry.text || done !== entry.done || tier !== entry.tier || dueDate !== (entry.dueDate || null)) {
          changed = true;
        }
        items.push({ id, text: cleanText, done, tier, dueDate, rewardedAt, stateRewardedAt, completedAt });
      }
      return { items, changed };
    };

    const rawSaved = api.storage.get('todos', []);
    const loaded = normalizeTodos(rawSaved);
    let todos = loaded.items;

    const inputEl = container.querySelector('#todo-input');
    const tierBtn = container.querySelector('#btn-todo-tier');
    const dueInput = container.querySelector('#todo-due');
    const addBtn = container.querySelector('#btn-todo-add');
    const emptyBoardEl = container.querySelector('#todo-empty-board');
    const listEl = container.querySelector('#todo-list');

    let selectedTier = 'bronze';

    let seenArchiveVersion = Number(api.storage.get('todos.archiveVersion', 0)) || 0;
    const save = () => {
      // R55 E5: host archived rows while panel stayed open -> reload
      // first so this save cannot resurrect them.
      const v = Number(api.storage.get('todos.archiveVersion', 0)) || 0;
      if (v !== seenArchiveVersion) {
        seenArchiveVersion = v;
        try { todos = normalizeTodos(api.storage.get('todos', [])).items; } catch (_) {}
        return; // callers render() after save()
      }
      api.storage.set('todos', todos);
    };
    if (loaded.changed) save();

    const syncTierButton = () => {
      if (!tierBtn) return;
      tierBtn.textContent = formatTierBadge(selectedTier);
      tierBtn.className = `px-btn todo-tier-btn tier-${selectedTier}`;
    };

    const updateEmptyBoard = (activeCount, doneCount) => {
      if (!emptyBoardEl) return;
      if (todos.length > 0 && activeCount === 0 && doneCount >= 3) {
        emptyBoardEl.textContent = '今天的待办全搞定啦';
        if (emptyBoardEl.style) emptyBoardEl.style.display = '';
      } else {
        emptyBoardEl.textContent = '';
        if (emptyBoardEl.style) emptyBoardEl.style.display = 'none';
      }
    };

    const render = () => {
      if (!listEl) return;
      listEl.textContent = '';
      const today = getLogicalToday();
      const activeCount = todos.filter((t) => t && !t.done).length;
      const doneCount = todos.filter((t) => t && t.done).length;
      updateEmptyBoard(activeCount, doneCount);

      if (todos.length === 0) {
        const li = document.createElement('li');
        li.className = 'todo-empty-li';
        li.appendChild(document.createTextNode('还没有待办，轻松惬意~'));
        listEl.appendChild(li);
        return;
      }

      const frag = document.createDocumentFragment();

      if (activeCount === 0 && doneCount < 3) {
        const hintLi = document.createElement('li');
        hintLi.className = 'todo-all-done-hint';
        hintLi.style.cssText = 'font-size:12px;color:#8c6e5d;text-align:center;padding:6px 0;';
        hintLi.textContent = '眼前的待办都清空啦，歇口气慢慢来~';
        frag.appendChild(hintLi);
      }

      for (let i = 0; i < todos.length; i++) {
        const item = todos[i];
        if (!item || typeof item !== 'object' || typeof item.text !== 'string') continue;

        const tier = TIER_ORDER.includes(item.tier) ? item.tier : 'bronze';
        const isOverdue = Boolean(!item.done && item.dueDate && item.dueDate < today);
        const tierLocked = Boolean(item.done || item.rewardedAt);

        const li = document.createElement('li');
        li.className = 'todo-item'
          + (item.done ? ' done todo-stamped' : '')
          + (isOverdue ? ' todo-curled' : '');
        li.dataset.todoId = item.id;

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(item.done);
        cb.addEventListener('change', () => {
          item.done = cb.checked;
          li.classList.toggle('done', item.done);
          li.classList.toggle('todo-stamped', item.done);

          if (!item.done) {
            save();
            render();
            return;
          }

          item.completedAt = Date.now();
          save();
          const line = '搞定一条待办！超赞！';
          if (!isQuiet() && api.audio && typeof api.audio.happy === 'function') {
            api.audio.happy();
          }
          if (typeof api.emitEvent === 'function') {
            api.emitEvent('tool.todo.done', { line, duration: 2400 });
          } else {
            if (typeof api.spawnParticles === 'function') api.spawnParticles('star', 4);
            if (typeof api.say === 'function') api.say(line, 2400);
          }
          render();
        });

        const sealBtn = document.createElement('button');
        sealBtn.type = 'button';
        sealBtn.className = `todo-tier-seal tier-${tier}` + (tierLocked ? ' locked' : '');
        sealBtn.textContent = formatTierBadge(tier);
        sealBtn.disabled = tierLocked;
        sealBtn.title = tierLocked ? '已完成' : '点击切换优先级';
        sealBtn.addEventListener('click', () => {
          if (item.done || item.rewardedAt) return;
          item.tier = nextTier(item.tier);
          save();
          render();
          if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
        });

        const span = document.createElement('span');
        span.className = 'todo-text';
        span.textContent = item.text;
        span.addEventListener('click', () => cb.click());

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'todo-del';
        del.title = '删除待办';
        del.textContent = '×';
        del.addEventListener('click', () => {
          const targetId = item.id;
          todos = todos.filter((t) => t && t.id !== targetId);
          save();
          render();
        });

        // Keep checkbox as li.children[0] for test and DOM consistency
        li.append(cb, sealBtn, span);

        if (item.dueDate) {
          const dueSpan = document.createElement('span');
          dueSpan.className = 'todo-due';
          dueSpan.textContent = item.dueDate === today ? '今天' : item.dueDate;
          li.appendChild(dueSpan);
        }

        if (isOverdue) {
          const curledWrap = document.createElement('span');
          curledWrap.className = 'todo-curled-actions';

          const curledTag = document.createElement('span');
          curledTag.className = 'todo-curled-tag';
          curledTag.textContent = '风吹卷边';

          const btnToday = document.createElement('button');
          btnToday.type = 'button';
          btnToday.className = 'todo-curled-btn';
          btnToday.textContent = '挪到今天';
          btnToday.addEventListener('click', () => {
            item.dueDate = getLogicalToday();
            save();
            render();
          });

          const btnNoDue = document.createElement('button');
          btnNoDue.type = 'button';
          btnNoDue.className = 'todo-curled-btn';
          btnNoDue.textContent = '改无期限';
          btnNoDue.addEventListener('click', () => {
            item.dueDate = null;
            save();
            render();
          });

          curledWrap.append(curledTag, btnToday, btnNoDue);
          li.appendChild(curledWrap);
        }

        if (item.done) {
          const stampEl = document.createElement('span');
          stampEl.className = 'todo-stamp';
          stampEl.textContent = '完成';
          li.appendChild(stampEl);
        }

        li.appendChild(del);
        frag.appendChild(li);
      }
      listEl.appendChild(frag);
    };

    const addTodo = () => {
      if (!inputEl) return;
      const val = inputEl.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_TODO_LEN);
      if (!val) return;
      if (todos.length >= MAX_TODOS) {
        if (typeof api.say === 'function') {
          api.say(`待办已达上限（${MAX_TODOS} 条），先清理几条已完成的吧~`, 2600);
        }
        return;
      }
      const dueVal = (dueInput && typeof dueInput.value === 'string' && DATE_RE.test(dueInput.value))
        ? dueInput.value
        : null;
      todos.unshift({
        id: makeId(),
        text: val,
        done: false,
        tier: selectedTier,
        dueDate: dueVal,
        rewardedAt: null,
        stateRewardedAt: null,
        completedAt: null
      });
      inputEl.value = '';
      if (dueInput) dueInput.value = '';
      selectedTier = 'bronze';
      syncTierButton();
      save();
      render();
      if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
    };

    if (tierBtn) {
      tierBtn.addEventListener('click', () => {
        selectedTier = nextTier(selectedTier);
        syncTierButton();
        if (!isQuiet() && api.audio && typeof api.audio.pop === 'function') api.audio.pop();
      });
    }
    if (addBtn) addBtn.addEventListener('click', addTodo);
    if (inputEl) {
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addTodo();
      });
    }

    this.onShow = () => {
      // Host may archive completed todos;
      // reload so a stale in-memory list never resurrects them on save.
      try {
        const fresh = normalizeTodos(api.storage.get('todos', []));
        todos = fresh.items;
        seenArchiveVersion = Number(api.storage.get('todos.archiveVersion', 0)) || 0;
      } catch (_) {}
      render();
    };

    syncTierButton();
    render();

    return () => {};
  }
});
