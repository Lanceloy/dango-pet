(async function bootstrap() {
  const IS_ELECTRON = Boolean(window.desktopPet && window.desktopPet.isElectron);
  if (IS_ELECTRON) {
    document.documentElement.classList.add('electron-mode');
  }

  const storage = window.PetApp.storage;
  await storage.init();

  if (window.PetApp.license) {
    window.PetApp.license.init(storage);
  }
  if (window.PetApp.characters && window.PetApp.characters.loadSavedCustoms) {
    window.PetApp.characters.loadSavedCustoms(storage);
  }

  const audio = window.PetApp.audio;
  audio.init(storage);

  const engineApi = window.PetApp.createEngine({ storage, audio });
  window.PetApp.tools.mountAll(engineApi);

  const pillBtn = document.getElementById('toolbox-pill');
  const panel = document.getElementById('toolbox-panel');
  const btnHelp = document.getElementById('btn-help');
  const helpOverlay = document.getElementById('help-overlay');
  const btnCloseHelp = document.getElementById('btn-close-help');
  const btnMute = document.getElementById('btn-mute');
  const btnClose = document.getElementById('btn-close-panel');
  const dragHandle = document.getElementById('panel-drag-handle');

  const syncMuteIcon = () => { btnMute.textContent = audio.isMuted() ? '🔇' : '🔊'; };
  syncMuteIcon();
  btnMute.addEventListener('click', () => {
    audio.toggleMute(storage);
    syncMuteIcon();
  });

  // Clamp panel neatly inside the screen so it never clips off right/bottom edges
  function clampPanelPosition() {
    if (panel.classList.contains('hidden')) return;
    if (panel.style.left && panel.style.left !== 'auto') {
      const rect = panel.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - rect.width - 12);
      const maxY = Math.max(8, window.innerHeight - rect.height - 12);
      const nx = Math.min(Math.max(8, rect.left), maxX);
      const ny = Math.min(Math.max(8, rect.top), maxY);
      panel.style.left = `${nx}px`;
      panel.style.top = `${ny}px`;
    }
  }

  function resetPanelPosition() {
    panel.style.left = 'auto';
    panel.style.right = '16px';
    panel.style.top = '62px';
  }

  const toggleToolbox = () => {
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) {
      requestAnimationFrame(clampPanelPosition);
    } else if (helpOverlay) {
      helpOverlay.classList.add('hidden');
    }
  };
  window.PetApp.toggleToolbox = toggleToolbox;

  pillBtn.addEventListener('click', toggleToolbox);
  btnClose.addEventListener('click', () => {
    panel.classList.add('hidden');
    if (helpOverlay) helpOverlay.classList.add('hidden');
  });

  if (btnHelp && helpOverlay) {
    btnHelp.addEventListener('click', () => helpOverlay.classList.toggle('hidden'));
  }
  if (btnCloseHelp && helpOverlay) {
    btnCloseHelp.addEventListener('click', () => helpOverlay.classList.add('hidden'));
  }

  let panelDrag = null;
  dragHandle.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    const rect = panel.getBoundingClientRect();
    panelDrag = { ox: e.clientX - rect.left, oy: e.clientY - rect.top };
  });
  dragHandle.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    resetPanelPosition();
  });
  window.addEventListener('mousemove', (e) => {
    if (!panelDrag) return;
    const nx = Math.min(Math.max(8, e.clientX - panelDrag.ox), Math.max(8, window.innerWidth - panel.offsetWidth - 12));
    const ny = Math.min(Math.max(8, e.clientY - panelDrag.oy), Math.max(8, window.innerHeight - panel.offsetHeight - 12));
    panel.style.left = `${nx}px`;
    panel.style.top = `${ny}px`;
    panel.style.right = 'auto';
  });
  window.addEventListener('mouseup', () => { panelDrag = null; });
  window.addEventListener('resize', clampPanelPosition);

  if (IS_ELECTRON) {
    window.desktopPet.onToggleToolbox(toggleToolbox);
    window.desktopPet.onResetPet(() => engineApi.resetPetPosition());
    window.desktopPet.onSetScale((s) => engineApi.setScale(s));
  }

  engineApi.start();
})();
