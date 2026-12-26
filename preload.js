const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPet', {
  isElectron: true,
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  loadStorage: () => ipcRenderer.invoke('storage-load'),
  saveStorage: (data) => ipcRenderer.invoke('storage-save', data),
  saveStorageSync: (data) => ipcRenderer.sendSync('storage-save-sync', data),
  getShellInfo: () => ipcRenderer.invoke('get-shell-info'),
  checkHotUpdate: () => ipcRenderer.invoke('check-hot-update'),
  notify: (title, body) => ipcRenderer.send('notify', { title, body }),
  reloadApp: () => ipcRenderer.send('reload-app'),
  quitApp: () => ipcRenderer.send('quit-app'),
  onToggleToolbox: (cb) => ipcRenderer.on('toggle-toolbox', () => cb()),
  onResetPet: (cb) => ipcRenderer.on('reset-pet', () => cb()),
  onSetScale: (cb) => ipcRenderer.on('set-scale', (_e, scale) => cb(scale)),
  onCursorPosition: (cb) => {
    const listener = (_e, point) => cb(point);
    ipcRenderer.on('cursor-position', listener);
    return () => ipcRenderer.removeListener('cursor-position', listener);
  },
  setCursorPollState: (state) => ipcRenderer.send('cursor-poll-state', {
    quiet: Boolean(state && state.quiet),
    followEnabled: Boolean(state && state.followEnabled)
  }),
  getCursorDiagnostics: () => ipcRenderer.invoke('get-cursor-diagnostics'),
  setVolumeKeysEnabled: (enabled) => ipcRenderer.invoke('set-volume-keys-enabled', Boolean(enabled)),
  onVolumeKey: (cb) => {
    const listener = (_e, kind) => cb(kind);
    ipcRenderer.on('volume-key', listener);
    return () => ipcRenderer.removeListener('volume-key', listener);
  },
  onVolumeKeysState: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('volume-keys-state', listener);
    return () => ipcRenderer.removeListener('volume-keys-state', listener);
  }
});
