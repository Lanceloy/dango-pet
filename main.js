const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, Notification, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let tray = null;
let trayIcon = null;
let currentMode = 'local'; // 'remote' | 'local'

// Load shell configuration
function loadShellConfig() {
  const cfgPath = path.join(__dirname, 'shell-config.json');
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
  } catch (_) {
    return { shellVersion: '1.0.0', remoteUrl: '', fallbackToLocal: true, remoteTimeoutMs: 6000 };
  }
}

const SHELL_CONFIG = loadShellConfig();
const DATA_FILE = path.join(app.getPath('userData'), 'pet-data.json');

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
    }
  });
}

// Persistent local JSON storage helpers (shared across online/offline modes)
function readPetData() {
  try {
    if (!fs.existsSync(DATA_FILE)) return {};
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (err) {
    console.error('[Storage] Failed to read pet-data.json:', err);
    return {};
  }
}

function writePetData(data) {
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, DATA_FILE);
    return true;
  } catch (err) {
    console.error('[Storage] Failed to write pet-data.json:', err);
    return false;
  }
}

// Procedurally generate a 16x16 pixel cowboy red panda tray icon
function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    buf[idx] = b;
    buf[idx + 1] = g;
    buf[idx + 2] = r;
    buf[idx + 3] = a;
  };
  for (let x = 2; x <= 13; x++) setPx(x, 4, 140, 82, 40);
  for (let x = 4; x <= 11; x++) {
    setPx(x, 3, 140, 82, 40);
    setPx(x, 2, 181, 113, 61);
  }
  setPx(7, 3, 246, 201, 69);
  setPx(8, 3, 246, 201, 69);
  for (let y = 5; y <= 13; y++) {
    for (let x = 3; x <= 12; x++) {
      if ((y === 5 || y === 13) && (x === 3 || x === 12)) continue;
      setPx(x, y, 216, 90, 38);
    }
  }
  for (let y = 8; y <= 11; y++) {
    setPx(3, y, 255, 247, 235);
    setPx(4, y, 255, 247, 235);
    setPx(11, y, 255, 247, 235);
    setPx(12, y, 255, 247, 235);
  }
  for (let x = 6; x <= 9; x++) {
    setPx(x, 10, 255, 247, 235);
    setPx(x, 11, 255, 247, 235);
  }
  setPx(5, 8, 30, 18, 13);
  setPx(10, 8, 30, 18, 13);
  setPx(7, 10, 30, 18, 13);
  setPx(8, 10, 30, 18, 13);
  for (let x = 4; x <= 11; x++) setPx(x, 14, 217, 56, 58);

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

// Remote-first loader with automatic local offline fallback
async function loadPetUI() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const localEntry = path.join(__dirname, 'web', 'index.html');
  const remoteBase = (SHELL_CONFIG.remoteUrl || '').trim();

  if (remoteBase && /^https?:\/\//i.test(remoteBase)) {
    const sep = remoteBase.includes('?') ? '&' : '?';
    const targetUrl = `${remoteBase}${sep}t=${Date.now()}`;
    try {
      await Promise.race([
        mainWindow.loadURL(targetUrl),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Remote load timeout')), SHELL_CONFIG.remoteTimeoutMs || 6000)
        )
      ]);
      currentMode = 'remote';
      return;
    } catch (err) {
      console.warn('[HotUpdate] Remote load failed, falling back to local bundle:', err.message);
    }
  }

  currentMode = 'local';
  await mainWindow.loadFile(localEntry);
}

function createWindow() {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;

  mainWindow = new BrowserWindow({
    x,
    y,
    // 宽或高少 1px（视觉完全无感），防止 Windows DWM 判定为全屏遮挡窗口而掐断底层视频渲染
    width: width - 1,
    height: height - 1,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  // Security guard: allow only file:// or configured remoteUrl origin inside Electron
  const allowedOrigin = (() => {
    try {
      return SHELL_CONFIG.remoteUrl ? new URL(SHELL_CONFIG.remoteUrl).origin : null;
    } catch (_) {
      return null;
    }
  })();

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('file://')) return;
    if (allowedOrigin && url.startsWith(allowedOrigin)) return;
    event.preventDefault();
    shell.openExternal(url);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  loadPetUI();

  const syncBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const area = screen.getPrimaryDisplay().workArea;
    mainWindow.setBounds(area);
  };

  screen.on('display-metrics-changed', syncBounds);
  screen.on('display-added', syncBounds);
  screen.on('display-removed', syncBounds);
}

function createTray() {
  trayIcon = createTrayIcon();
  tray = new Tray(trayIcon);
  tray.setToolTip('像素桌宠 · 团子');

  const sendToPet = (channel, payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.webContents.send(channel, payload);
    }
  };

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '始终置顶',
      type: 'checkbox',
      checked: true,
      click: (item) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setAlwaysOnTop(item.checked, item.checked ? 'screen-saver' : 'normal');
        }
      }
    },
    {
      label: '显示 / 隐藏桌宠',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isVisible()) mainWindow.hide();
        else mainWindow.show();
      }
    },
    {
      label: '打开工具箱 / 换装',
      click: () => sendToPet('toggle-toolbox')
    },
    {
      label: '宠物缩放大小',
      submenu: [
        { label: '75%（迷你）', click: () => sendToPet('set-scale', 0.75) },
        { label: '100%（标准）', click: () => sendToPet('set-scale', 1.0) },
        { label: '125%（偏大）', click: () => sendToPet('set-scale', 1.25) },
        { label: '150%（超大）', click: () => sendToPet('set-scale', 1.5) }
      ]
    },
    {
      label: '重置位置到中央',
      click: () => sendToPet('reset-pet')
    },
    { type: 'separator' },
    {
      label: '检查热更新 / 重载',
      click: () => loadPetUI()
    },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked });
      }
    },
    { type: 'separator' },
    {
      label: '退出桌宠',
      click: () => app.quit()
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
}

// IPC Handlers
ipcMain.on('set-ignore-mouse', (event, ignore) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  if (ignore) win.setIgnoreMouseEvents(true, { forward: true });
  else win.setIgnoreMouseEvents(false);
});

ipcMain.handle('storage-load', () => readPetData());
ipcMain.handle('storage-save', (_event, data) => writePetData(data));

ipcMain.handle('get-shell-info', () => ({
  shellVersion: SHELL_CONFIG.shellVersion || '1.0.0',
  mode: currentMode,
  remoteUrl: SHELL_CONFIG.remoteUrl || '',
  dataFile: DATA_FILE
}));

ipcMain.on('notify', (_event, payload) => {
  if (!Notification.isSupported()) return;
  const title = (payload && payload.title) ? String(payload.title) : '像素桌宠提醒';
  const body = (payload && payload.body) ? String(payload.body) : '';
  new Notification({ title, body, icon: trayIcon || undefined }).show();
});

ipcMain.on('reload-app', () => loadPetUI());
ipcMain.on('quit-app', () => app.quit());

// 关闭外壳 GPU 硬件加速，彻底避免与 Chrome/Edge 的硬件视频叠加层 (MPO) 冲突导致黑屏
// （2D 像素桌宠纯软渲染占用极低，还能顺便省下 50~100MB 内存）
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

app.whenReady().then(() => {
  createWindow();
  createTray();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
