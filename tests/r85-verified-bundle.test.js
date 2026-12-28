'use strict';
// R85: hot-update TOCTOU closed — hash-verified bytes are retained
// and served from main-process memory (dango-bundle://), so executed
// bytes are the verified bytes. No second network fetch, no disk
// cache, failure still falls back to the bundled local web.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const bundle = require(path.join(ROOT, 'hot-update-bundle.js'));

const V1 = '20261228-154500';
const V2 = '20261228-160000';
function filesMap(entries) {
  return new Map(Object.entries(entries).map(([k, v]) => [k, Buffer.from(v)]));
}

test('r85 store: entry URL, version isolation, retain-2 prune, trust exact entry only', () => {
  const store = bundle.createVerifiedBundleStore();
  const url1 = store.setActive(V1, filesMap({ 'index.html': '<h1>v1</h1>', 'engine/a.js': 'a1' }));
  assert.equal(url1, `dango-bundle://bundle/${V1}/index.html`);
  assert.equal(store.activeVersion(), V1);
  assert.equal(store.get(V1, 'engine/a.js').toString(), 'a1');
  assert.ok(store.isTrustedEntryUrl(url1));
  // Subresources and lookalikes are never trusted senders.
  assert.ok(!store.isTrustedEntryUrl(`dango-bundle://bundle/${V1}/engine/a.js`));
  assert.ok(!store.isTrustedEntryUrl(`dango-bundle://evil/${V1}/index.html`));
  assert.ok(!store.isTrustedEntryUrl(`https://bundle/${V1}/index.html`));
  assert.ok(!store.isTrustedEntryUrl('dango-bundle://bundle/../../index.html'));

  const url2 = store.setActive(V2, filesMap({ 'index.html': '<h1>v2</h1>', 'engine/a.js': 'a2' }));
  assert.equal(store.activeVersion(), V2);
  // Previous version still serves its own bytes (page being replaced
  // resolves late subresources against its own version, no mixing).
  assert.equal(store.get(V1, 'engine/a.js').toString(), 'a1');
  assert.equal(store.get(V2, 'engine/a.js').toString(), 'a2');
  assert.ok(store.isTrustedEntryUrl(url1));
  assert.ok(store.isTrustedEntryUrl(url2));

  // Third version prunes the oldest; same-version re-activate replaces.
  const V3 = '20261228-170000';
  store.setActive(V3, filesMap({ 'index.html': 'v3' }));
  assert.equal(store.get(V1, 'index.html'), undefined);
  assert.ok(!store.isTrustedEntryUrl(url1));
  store.setActive(V3, filesMap({ 'index.html': 'v3b' }));
  assert.equal(store.get(V3, 'index.html').toString(), 'v3b');
  assert.equal(store.activeVersion(), V3);

  store.remove(V3);
  assert.equal(store.activeVersion(), V2);
  store.clear();
  assert.equal(store.activeVersion(), null);
  assert.ok(!store.isTrustedEntryUrl(url2));
});

test('r85 store rejects bad versions and index-less bundles', () => {
  const store = bundle.createVerifiedBundleStore();
  for (const bad of ['../etc', '20261228', 'v1', '', '20261228-154500/..', null, undefined]) {
    assert.throws(() => store.setActive(bad, filesMap({ 'index.html': 'x' })), /Invalid bundle version/);
    assert.throws(() => bundle.bundleEntryUrl(bad), /Invalid bundle version/);
  }
  assert.throws(() => store.setActive(V1, filesMap({ 'a.js': 'x' })), /no index\.html/);
  assert.throws(() => store.setActive(V1, new Map()), /no index\.html/);
  assert.throws(() => store.setActive(V1, { 'index.html': 'x' }), /no index\.html/);
});

test('r85 protocol handler serves exact verified bytes only', async () => {
  const store = bundle.createVerifiedBundleStore();
  store.setActive(V1, filesMap({
    'index.html': '<html>stage</html>',
    'engine/pet-engine.js': 'engine-bytes',
    'css/style.css': 'css-bytes'
  }));
  const handle = bundle.createBundleProtocolHandler(store);

  const index = await handle({ method: 'GET', url: `dango-bundle://bundle/${V1}/index.html` });
  assert.equal(index.status, 200);
  assert.equal(await index.text(), '<html>stage</html>');
  assert.match(index.headers.get('content-type'), /text\/html/);
  assert.equal(index.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(index.headers.get('cache-control'), 'no-store');

  // ?v= cache-bust and ?retry= module-retry queries address same bytes.
  const js = await handle({ method: 'GET', url: `dango-bundle://bundle/${V1}/engine/pet-engine.js?v=${V1}` });
  assert.equal(await js.text(), 'engine-bytes');
  assert.match(js.headers.get('content-type'), /text\/javascript/);
  const retry = await handle({ method: 'GET', url: `dango-bundle://bundle/${V1}/engine/pet-engine.js?retry=123` });
  assert.equal(await retry.text(), 'engine-bytes');

  // Anything not an exact verified key 404s: unknown path, unknown
  // version, traversal, encoded traversal, wrong host, version.json
  // (manifest itself is not part of the bundle).
  for (const url of [
    `dango-bundle://bundle/${V1}/engine/evil.js`,
    `dango-bundle://bundle/${V2}/index.html`,
    // Note: a literal ../ segment is normalized away by URL parsing
    // before the handler runs (it just addresses the entry directly);
    // encoded traversal must not decode into a different key.
    `dango-bundle://bundle/${V1}/%2e%2e/index.html`,
    `dango-bundle://bundle/${V1}/engine/%2e%2e%2findex.html`,
    `dango-bundle://evil/${V1}/index.html`,
    `dango-bundle://bundle/${V1}/version.json`,
    'dango-bundle://bundle/index.html'
  ]) {
    const res = await handle({ method: 'GET', url });
    assert.equal(res.status, 404, url);
  }
  const post = await handle({ method: 'POST', url: `dango-bundle://bundle/${V1}/index.html` });
  assert.equal(post.status, 405);
});

test('r85 manifest index binding: files[index.html] must equal indexSha256', () => {
  const h = 'a'.repeat(64);
  assert.equal(bundle.assertManifestIndexBinding({
    indexSha256: h, files: { 'index.html': h, 'app.js': 'b'.repeat(64) }
  }), h);
  assert.throws(() => bundle.assertManifestIndexBinding({
    indexSha256: h, files: { 'app.js': 'b'.repeat(64) }
  }), /no index\.html entry/);
  assert.throws(() => bundle.assertManifestIndexBinding({
    indexSha256: h, files: { 'index.html': 'c'.repeat(64) }
  }), /does not match indexSha256/);
  assert.throws(() => bundle.assertManifestIndexBinding(null), /no index\.html entry/);
  // Live manifest satisfies the binding (cloud shape already does).
  const live = JSON.parse(read('web/version.json'));
  assert.equal(bundle.assertManifestIndexBinding(live), live.indexSha256);
});

test('r85 caps: total bundle cap bounds retained memory', () => {
  assert.equal(bundle.BUNDLE_MAX_TOTAL_BYTES, 16 * 1024 * 1024);
  assert.equal(bundle.BUNDLE_MAX_RETAINED, 2);
  const main = read('main.js');
  assert.match(main, /totalBytes > BUNDLE_MAX_TOTAL_BYTES/);
  assert.match(main, /verifiedFiles\.set\(relPath, bytes\)/);
  assert.match(main, /return \{ checked: true, count: entries\.length, files: verifiedFiles, totalBytes \}/);
});

test('r85 shell wiring: verified bytes load, never a second network load', () => {
  const main = read('main.js');
  // Scheme registered privileged before ready; handler before window.
  assert.match(main, /protocol\.registerSchemesAsPrivileged/);
  assert.match(main, /standard: true, secure: true, supportFetchAPI: true, corsEnabled: true/);
  const handleIdx = main.indexOf('protocol.handle(BUNDLE_SCHEME');
  const windowIdx = main.indexOf('createWindow();', handleIdx);
  assert.ok(handleIdx > -1 && windowIdx > handleIdx);
  // Manifest-first, binding, verify, marker check on verified bytes,
  // publish bundle, then load the bundle entry.
  const order = [
    "new URL('version.json', REMOTE_URL_INFO.href)",
    'assertManifestIndexBinding(manifest)',
    'const verified = await verifyManifestFiles(manifest, timeoutMs)',
    "verified.files.get('index.html').toString('utf-8')",
    'entryUrl = verifiedBundles.setActive(remoteVersion, verified.files)',
    "currentMode = 'remote';",
    'mainWindow.loadURL(entryUrl)'
  ].map((s) => main.indexOf(s));
  assert.ok(order.every((i) => i > -1), JSON.stringify(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  // The only origin loadURL left is the dev-only escape hatch, inert
  // in packaged builds.
  assert.match(main, /function allowUnverifiedRemoteDev\(\) \{\s*\n\s*return SHELL_CONFIG\.allowUnverifiedRemote === true && !app\.isPackaged;/);
  assert.equal((main.match(/entryUrl = targetUrl;/g) || []).length, 1);
  assert.ok(!main.includes('mainWindow.loadURL(targetUrl)'));
  // Failed bundle stops being trusted/served; bootstrap fallback clears.
  assert.match(main, /verifiedBundles\.remove\(pendingBundleVersion\)/);
  assert.match(main, /verifiedBundles\.clear\(\);/);
  // Trust + mode derivation include the bundle entry.
  assert.match(main, /verifiedBundles\.isTrustedEntryUrl\(rawUrl\)/);
  assert.match(main, /else if \(verifiedBundles\.isTrustedEntryUrl\(url\)\) mode = 'remote';/);
  // Build ships the new module.
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('hot-update-bundle.js'));
});

test('r85 version probe IPC: trusted, capped, cached, read-only', () => {
  const main = read('main.js');
  const ipcIdx = main.indexOf("ipcMain.handle('get-remote-version-info'");
  assert.ok(ipcIdx > -1);
  const block = main.slice(ipcIdx, ipcIdx + 2600);
  assert.match(block, /if \(!isTrustedIpcSender\(event\)\) return null;/);
  assert.match(block, /FETCH_CAP_MANIFEST_BYTES/);
  assert.match(block, /REMOTE_VERSION_CACHE_MS = 60000|remoteVersionCache\.at < REMOTE_VERSION_CACHE_MS/);
  assert.match(block, /remoteVersionInFlight/);
  assert.ok(!block.includes('lastVerifiedVersion'), 'probe must not advance anti-rollback HWM');
  assert.match(read('preload.js'), /getRemoteVersionInfo: \(\) => ipcRenderer\.invoke\('get-remote-version-info'\)/);
});

test('r85 renderer poller: shell probe off-origin, https path unchanged', async () => {
  const { createHotUpdate } = require(path.join(ROOT, 'web/engine/hot-update.js'));
  const fakeDoc = {
    querySelector: () => ({ content: V1 }),
    getElementById: () => null,
    createElement: () => ({
      classList: { add() {}, toggle() {} },
      addEventListener() {},
      querySelector: () => ({ addEventListener() {} })
    }),
    body: { appendChild() {} },
    addEventListener() {},
    removeEventListener() {},
    visibilityState: 'visible'
  };
  const baseHost = {
    document: fakeDoc,
    sessionStorage: { getItem: () => null, setItem() {} },
    storage: { flushSync() {} },
    panel: null, ctxMenu: null,
    fetch: async () => { throw new Error('relative fetch must not run off-origin'); },
    say() {}, emitListeners() {},
    compareShellVersions: () => 0,
    isNewerVersion: (a, b) => a > b,
    autoHotUpdate: false, focusMode: false, quietMode: false,
    pet: { isDragging: false }, foods: [], director: null,
    wakeLoopNow() {}, petState: 'idle', typingRecently: false
  };

  // Desktop shell, bundle protocol page: poller supported via IPC.
  let probes = 0;
  const shellHost = Object.assign({}, baseHost, {
    isElectron: true,
    window: {
      location: { protocol: 'dango-bundle:' },
      desktopPet: {
        getShellInfo: async () => ({ mode: 'remote', hasRemote: true, shellVersion: '1.2.0' }),
        getRemoteVersionInfo: async () => { probes++; return { version: V2, note: 'n', minShellVersion: null }; },
        reloadApp() {}
      }
    }
  });
  const hu = createHotUpdate(shellHost);
  assert.equal(hu.updateState.supported, false);
  const res = await hu.checkForUpdate(false);
  assert.equal(hu.updateState.supported, true);
  assert.equal(res.status, 'available');
  assert.equal(res.version, V2);
  assert.equal(probes, 1);

  // Old shell (no probe bridge) on https: relative fetch path intact.
  const httpsHost = Object.assign({}, baseHost, {
    isElectron: true,
    window: { location: { protocol: 'https:' }, desktopPet: { reloadApp() {} } },
    fetch: async () => ({
      ok: true,
      text: async () => JSON.stringify({ version: V1, note: '', minShellVersion: null })
    })
  });
  const hu2 = createHotUpdate(httpsHost);
  assert.equal(hu2.updateState.supported, true);
  const res2 = await hu2.checkForUpdate(false);
  assert.equal(res2.status, 'latest');

  // Local bundled page, shell without remote: stays offline-local.
  const localHost = Object.assign({}, baseHost, {
    isElectron: true,
    window: {
      location: { protocol: 'file:' },
      desktopPet: {
        getShellInfo: async () => ({ mode: 'local', hasRemote: false }),
        getRemoteVersionInfo: async () => null,
        reloadApp() {}
      }
    }
  });
  const hu3 = createHotUpdate(localHost);
  const res3 = await hu3.checkForUpdate(false);
  assert.equal(res3.status, 'offline-local');
  assert.equal(hu3.updateState.supported, false);
});

test('r85 bootstrap fallback asks shell mode, https fallback for old shells', () => {
  const app = read('web/app.js');
  assert.match(app, /const info = await window\.desktopPet\.getShellInfo\(\);/);
  assert.match(app, /shellMode === 'remote'/);
  assert.match(app, /shellMode === null && \/\^https\?:\$\/i\.test\(window\.location\.protocol\)/);
});
