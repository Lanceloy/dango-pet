window.PetApp = window.PetApp || {};

window.PetApp.tools.register({
  id: 'todo',
  tabLabel: '📝 待办',
  order: 3,

  mount(container, api) {
    container.innerHTML = `
      <div class="todo-input-row">
        <input type="text" class="todo-input" id="todo-input" placeholder="记一条待办事项..." maxlength="60" />
        <button class="px-btn green" style="flex:0 0 auto;" id="btn-todo-add">添加</button>
      </div>
      <ul class="todo-list" id="todo-list"></ul>
    `;

    const MAX_TODOS = 200;
    // P1-6: quiet mode suppresses tool sounds/popups too (timer/records keep
    // running; only alarm, notification and sfx are gated). Default: full
    // suppression, no pomodoro exception (Lance may revisit).
    const isQuiet = () => typeof api.getQuietMode === 'function' && api.getQuietMode();

    const MAX_TODO_LEN = 60;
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
        if (cleanText !== entry.text || done !== entry.done) changed = true;
        items.push({ id, text: cleanText, done });
      }
      return { items, changed };
    };

    const loaded = normalizeTodos(api.storage.get('todos', []));
    let todos = loaded.items;

    const inputEl = container.querySelector('#todo-input');
    const addBtn = container.querySelector('#btn-todo-add');
    const listEl = container.querySelector('#todo-list');

    const save = () => api.storage.set('todos', todos);
    if (loaded.changed) save();

    const render = () => {
      listEl.textContent = '';
      if (todos.length === 0) {
        const li = document.createElement('li');
        li.style.cssText = 'font-size:12px;color:#8c6e5d;text-align:center;padding:12px 0;';
        li.textContent = '还没有待办，轻松惬意~';
        listEl.appendChild(li);
        return;
      }
      const frag = document.createDocumentFragment();
      for (let i = 0; i < todos.length; i++) {
        const item = todos[i];
        if (!item || typeof item !== 'object' || typeof item.text !== 'string') continue;

        const li = document.createElement('li');
        li.className = 'todo-item' + (item.done ? ' done' : '');
        li.dataset.todoId = item.id;

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(item.done);
        cb.addEventListener('change', () => {
          item.done = cb.checked;
          li.classList.toggle('done', item.done);
          save();
          if (item.done) {
            if (!isQuiet()) api.audio.happy();
            if (typeof api.emitEvent === 'function') {
              api.emitEvent('tool.todo.done', {
                line: '搞定一条待办！超赞！⭐',
                duration: 2200
              });
            } else {
              api.spawnParticles('star', 4);
              api.say('搞定一条待办！超赞！⭐', 2200);
            }
          }
        });

        const span = document.createElement('span');
        span.className = 'todo-text';
        span.textContent = item.text;
        span.addEventListener('click', () => cb.click());

        const del = document.createElement('button');
        del.className = 'todo-del';
        del.title = '删除待办';
        del.textContent = '×';
        del.addEventListener('click', () => {
          const targetId = item.id;
          todos = todos.filter((t) => t && t.id !== targetId);
          save();
          render();
        });

        li.append(cb, span, del);
        frag.appendChild(li);
      }
      listEl.appendChild(frag);
    };

    const addTodo = () => {
      const val = inputEl.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_TODO_LEN);
      if (!val) return;
      if (todos.length >= MAX_TODOS) {
        api.say(`待办已达上限（${MAX_TODOS} 条），先清理几条已完成的吧~`, 2600, true);
        return;
      }
      todos.unshift({ id: makeId(), text: val, done: false });
      inputEl.value = '';
      save();
      render();
      if (!isQuiet()) api.audio.pop();
    };

    addBtn.addEventListener('click', addTodo);
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') addTodo();
    });

    render();
  }
});
