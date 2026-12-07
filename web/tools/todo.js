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

    let todos = api.storage.get('todos', []);
    if (!Array.isArray(todos)) todos = [];

    const inputEl = container.querySelector('#todo-input');
    const addBtn = container.querySelector('#btn-todo-add');
    const listEl = container.querySelector('#todo-list');

    const save = () => api.storage.set('todos', todos);

    const render = () => {
      listEl.innerHTML = '';
      if (todos.length === 0) {
        const li = document.createElement('li');
        li.style.cssText = 'font-size:12px;color:#8c6e5d;text-align:center;padding:12px 0;';
        li.textContent = '还没有待办，轻松惬意~';
        listEl.appendChild(li);
        return;
      }
      todos.forEach((item, idx) => {
        const li = document.createElement('li');
        li.className = 'todo-item' + (item.done ? ' done' : '');

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(item.done);
        cb.addEventListener('change', () => {
          item.done = cb.checked;
          save();
          render();
          if (item.done) {
            api.audio.happy();
            api.spawnParticles('star', 4);
            api.say('搞定一条待办！超赞！⭐', 2200);
          }
        });

        const span = document.createElement('span');
        span.className = 'todo-text';
        span.textContent = item.text;
        span.addEventListener('click', () => cb.click());

        const del = document.createElement('button');
        del.className = 'todo-del';
        del.textContent = '×';
        del.addEventListener('click', () => {
          todos.splice(idx, 1);
          save();
          render();
        });

        li.append(cb, span, del);
        listEl.appendChild(li);
      });
    };

    const addTodo = () => {
      const val = inputEl.value.trim();
      if (!val) return;
      todos.unshift({ text: val, done: false });
      inputEl.value = '';
      save();
      render();
      api.audio.pop();
    };

    addBtn.addEventListener('click', addTodo);
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') addTodo();
    });

    render();
  }
});
