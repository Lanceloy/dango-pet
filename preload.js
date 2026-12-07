const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPet', {
  isElectron: true,
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  loadStorage: () => ipcRenderer.invoke('storage-load'),
  saveStorage: (data) => ipcRenderer.invoke('storage-save', data),
  getShellInfo: () => ipcRenderer.invoke('get-shell-info'),
  notify: (title, body) => ipcRenderer.send('notify', { title, body }),
  reloadApp: () => ipcRenderer.send('reload-app'),
  quitApp: () => ipcRenderer.send('quit-app'),
  onToggleToolbox: (cb) => ipcRenderer.on('toggle-toolbox', () => cb()),
  onResetPet: (cb) => ipcRenderer.on('reset-pet', () => cb()),
  onSetScale: (cb) => ipcRenderer.on('set-scale', (_e, scale) => cb(scale))
});
