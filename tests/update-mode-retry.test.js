const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const preload = fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8');
const wardrobe = fs.readFileSync(path.join(ROOT, 'web', 'tools', 'wardrobe.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'web', 'app.js'), 'utf8');

test('mode is set to remote before loadURL (no label race)', () => {
  const setIdx = main.indexOf("currentMode = 'remote';");
  // R85: entryUrl is the verified-bundle URL (dev hatch: origin URL).
  const loadIdx = main.indexOf('mainWindow.loadURL(entryUrl)');
  assert.ok(setIdx > -1 && loadIdx > -1 && setIdx < loadIdx);
});

test('shell info derives mode from actual sender frame URL', () => {
  assert.match(main, /senderFrame\.url/);
  assert.match(main, /\^https:/);
  assert.match(main, /\^file:/);
});

test('toolbox and tray share check-hot-update path', () => {
  assert.match(main, /ipcMain\.handle\('check-hot-update'/);
  assert.match(main, /label: '检查热更新 \/ 重载',\s*\n\s*click: \(\) => loadPetUI\(\)/);
  assert.match(preload, /checkHotUpdate: \(\) => ipcRenderer\.invoke\('check-hot-update'\)/);
  assert.match(wardrobe, /window\.desktopPet\.checkHotUpdate\(\)/);
});

test('wardrobe refreshes shell status on show and after check', () => {
  assert.match(wardrobe, /refreshShellStatus\(\);/);
  assert.match(wardrobe, /this\.onShow = \(\) => \{[^}]*refreshShellStatus\(\)/);
});

test('bootstrap auto-retries missing modules once with cache-bust before error', () => {
  assert.match(app, /async function ensureModules\(\)/);
  assert.match(app, /gait: 'engine\/gait\.js'/);
  assert.match(app, /actionDirector: 'engine\/action-director\.js'/);
  assert.match(app, /\?retry=\$\{Date\.now\(\)\}/);
  const ensureIdx = app.indexOf('await ensureModules()');
  const throwIdx = app.indexOf('核心脚本加载不完整');
  assert.ok(ensureIdx > -1 && throwIdx > ensureIdx);
});

test('right-edge clamp keeps margin at least 58px or 45% sprite', () => {
  const engine = fs.readFileSync(path.join(ROOT, 'web', 'engine', 'pet-engine.js'), 'utf8');
  const margins = engine.match(/Math\.max\(58, sz \* 0\.45\)/g) || [];
  assert.ok(margins.length >= 2, 'approach and dodge clamp to right edge');
});
