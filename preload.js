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
  // R85: shell-side manifest probe for the update poller (the remote
  // page is served from verified in-memory bytes, not the HTTPS
  // origin, so it cannot fetch version.json relatively). Shape the
  // reply here; main already caps/sanitizes every field.
  getRemoteVersionInfo: () => ipcRenderer.invoke('get-remote-version-info').then((info) => {
    if (!info || typeof info.version !== 'string' || !info.version) return null;
    return {
      version: info.version.slice(0, 64),
      note: typeof info.note === 'string' ? info.note.slice(0, 200) : '',
      minShellVersion: typeof info.minShellVersion === 'string' ? info.minShellVersion.slice(0, 32) : null
    };
  }),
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
  setAutoLaunch: (enabled) => ipcRenderer.invoke('set-auto-launch', Boolean(enabled))
});
