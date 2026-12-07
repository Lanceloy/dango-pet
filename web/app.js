(async function bootstrap() {
  const IS_ELECTRON = Boolean(window.desktopPet && window.desktopPet.isElectron);
  if (IS_ELECTRON) {
    document.documentElement.classList.add('electron-mode');
  }

  // 1. Initialize unified storage (Electron local JSON file OR browser localStorage)
  const storage = window.PetApp.storage;
  await storage.init();

  // 2. Initialize 8-bit Audio
  const audio = window.PetApp.audio;
  audio.init(storage);

  // 3. Create & start Pet Engine
  const engineApi = window.PetApp.createEngine({ storage, audio });

  // 4. Mount modular Tool Plugins into Toolbox Tabs
  window.PetApp.tools.mountAll(engineApi);

  // 5. Wire Toolbox Pill, Mute Button & Panel Dragging
  const pillBtn = document.getElementById('toolbox-pill');
  const panel = document.getElementById('toolbox-panel');
  const btnMute = document.getElementById('btn-mute');
  const btnClose = document.getElementById('btn-close-panel');
  const dragHandle = document.getElementById('panel-drag-handle');

  const syncMuteIcon = () => { btnMute.textContent = audio.isMuted() ? '🔇' : '🔊'; };
  syncMuteIcon();
  btnMute.addEventListener('click', () => {
    audio.toggleMute(storage);
    syncMuteIcon();
  });

  const toggleToolbox = () => panel.classList.toggle('hidden');
  pillBtn.addEventListener('click', toggleToolbox);
  btnClose.addEventListener('click', () => panel.classList.add('hidden'));

  let panelDrag = null;
  dragHandle.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    const rect = panel.getBoundingClientRect();
    panelDrag = { ox: e.clientX - rect.left, oy: e.clientY - rect.top };
  });
  window.addEventListener('mousemove', (e) => {
    if (!panelDrag) return;
    const nx = Math.min(Math.max(8, e.clientX - panelDrag.ox), window.innerWidth - panel.offsetWidth - 8);
    const ny = Math.min(Math.max(8, e.clientY - panelDrag.oy), window.innerHeight - panel.offsetHeight - 8);
    panel.style.left = `${nx}px`;
    panel.style.top = `${ny}px`;
    panel.style.right = 'auto';
  });
  window.addEventListener('mouseup', () => { panelDrag = null; });

  // 6. Hook Electron Tray Commands
  if (IS_ELECTRON) {
    window.desktopPet.onToggleToolbox(toggleToolbox);
    window.desktopPet.onResetPet(() => engineApi.resetPetPosition());
    window.desktopPet.onSetScale((s) => engineApi.setScale(s));
  }

  // 7. Launch!
  engineApi.start();
})();
