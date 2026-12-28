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
  loadLocalFallback: () => ipcRenderer.send('load-local-fallback'),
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
  // R44 global shortcuts: shape the payload here (main re-validates
  // against its whitelist); action/state events are plain data.
  syncShortcuts: (payload) => ipcRenderer.invoke('sync-shortcuts', {
    entries: (payload && Array.isArray(payload.entries) ? payload.entries : [])
      .slice(0, 8)
      .map((e) => ({
        actionId: e && typeof e.actionId === 'string' ? e.actionId : '',
        binding: e && typeof e.binding === 'string' ? e.binding : null,
        enabled: Boolean(e && e.enabled)
      })),
    captureSuspended: Boolean(payload && payload.captureSuspended)
  }),
  onShortcutAction: (cb) => {
    const listener = (_e, actionId) => cb(actionId);
    ipcRenderer.on('shortcut-action', listener);
    return () => ipcRenderer.removeListener('shortcut-action', listener);
  },
  onShortcutsState: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('shortcuts-state', listener);
    return () => ipcRenderer.removeListener('shortcuts-state', listener);
  },
  // R50 global input hook: events arrive pre-sanitized from main
  // (key = timestamp only, never keycode). Shape again here so a
  // compromised/older main cannot smuggle identity fields through.
  setGlobalInputEnabled: (enabled) => ipcRenderer.invoke('set-global-input-enabled', Boolean(enabled)),
  onGlobalInput: (cb) => {
    const listener = (_e, ev) => {
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'key') cb({ type: 'key', at: Number(ev.at) || Date.now() });
      // R60: volume keys ride the observe-only hook (kind only);
      // the old globalShortcut path that swallowed them is retired.
      else if (ev.type === 'volume') cb({ type: 'volume', at: Number(ev.at) || Date.now(), kind: ['up', 'down', 'mute'].includes(ev.kind) ? ev.kind : 'up' });
      else if (ev.type === 'mouse-down') cb({ type: 'mouse-down', at: Number(ev.at) || Date.now(), button: ['left', 'right', 'middle'].includes(ev.button) ? ev.button : 'left' });
      else if (ev.type === 'wheel') cb({ type: 'wheel', at: Number(ev.at) || Date.now(), delta: ev.delta > 0 ? 1 : -1 });
    };
    ipcRenderer.on('global-input', listener);
    return () => ipcRenderer.removeListener('global-input', listener);
  },
  onGlobalInputState: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('global-input-state', listener);
    return () => ipcRenderer.removeListener('global-input-state', listener);
  },
  // R61 autostart login item (Settings toggle; tray shares it).
  getAutoLaunch: () => ipcRenderer.invoke('get-auto-launch'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('set-auto-launch', Boolean(enabled)),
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
  }
});
