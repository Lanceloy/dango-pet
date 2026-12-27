const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPet', {
  isElectron: true,
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  onIgnoreMouseState: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('ignore-mouse-state', listener);
    return () => ipcRenderer.removeListener('ignore-mouse-state', listener);
  },
  loadStorage: () => ipcRenderer.invoke('storage-load'),
  saveStorage: (data) => ipcRenderer.invoke('storage-save', data),
  saveStorageSync: (data) => ipcRenderer.sendSync('storage-save-sync', data),
  getShellInfo: () => ipcRenderer.invoke('get-shell-info'),
  checkHotUpdate: () => ipcRenderer.invoke('check-hot-update'),
  notify: (title, body) => ipcRenderer.send('notify', { title, body }),
  reloadApp: () => ipcRenderer.send('reload-app'),
  reportHealth: (entry) => ipcRenderer.send('report-health', {
    level: entry && typeof entry.level === 'string' ? entry.level : 'info',
    source: entry && typeof entry.source === 'string' ? entry.source : 'renderer',
    message: entry && typeof entry.message === 'string' ? entry.message.slice(0, 600) : ''
  }),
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
  // R5 local status hook: token never crosses to the renderer; copy
  // actions are performed by the main process clipboard handlers.
  statusGetRuntime: () => ipcRenderer.invoke('status-get-runtime'),
  statusSetHttpEnabled: (enabled) => ipcRenderer.invoke('status-set-http-enabled', Boolean(enabled)),
  statusRotateToken: () => ipcRenderer.invoke('status-rotate-token'),
  statusCopyToken: () => ipcRenderer.invoke('status-copy-token'),
  statusCopyCurlExample: () => ipcRenderer.invoke('status-copy-curl-example'),
  statusSyncEnvFlags: (flags) => ipcRenderer.send('status-sync-env-flags', {
    quietMode: Boolean(flags && flags.quietMode),
    focusMode: Boolean(flags && flags.focusMode)
  }),
  statusSetTrayDot: (color) => ipcRenderer.send('status-set-tray-dot', typeof color === 'string' ? color : null),
  onStatusEvent: (cb) => {
    const listener = (_e, event) => cb(event);
    ipcRenderer.on('status-incoming-event', listener);
    return () => ipcRenderer.removeListener('status-incoming-event', listener);
  },
  onStatusAgentCleared: (cb) => {
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on('status-agent-cleared', listener);
    return () => ipcRenderer.removeListener('status-agent-cleared', listener);
  },
  onStatusSystemSignal: (cb) => {
    const listener = (_e, signal) => cb(signal);
    ipcRenderer.on('status-system-signal', listener);
    return () => ipcRenderer.removeListener('status-system-signal', listener);
  },
  onVolumeKeysState: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('volume-keys-state', listener);
    return () => ipcRenderer.removeListener('volume-keys-state', listener);
  }
});
