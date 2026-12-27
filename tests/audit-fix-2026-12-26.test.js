const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const AD = require(path.join(ROOT, 'web', 'engine', 'action-director.js'));

function advance(director, totalSec, stepSec = 0.02, ctx = {}) {
  let t = 0;
  while (t < totalSec - 1e-9) {
    const dt = Math.min(stepSec, totalSec - t);
    director.tick(dt, ctx);
    t += dt;
  }
}

// ---------- P0-1: second pointerDown must not deadlock the gesture machine ----------
test('P0-1 drag deadlock: down->drag->down->up releases suppression and poke works', () => {
  const dir = AD.createActionDirector();
  dir.pointerDown(100, 100);
  const mv = dir.pointerMove(130, 100);
  assert.equal(mv.transition, 'drag');
  assert.equal(dir.isSuppressed(), true);
  // mouseup lost (dragged out of click-through window); user clicks again
  dir.pointerDown(100, 100);
  const up = dir.pointerUp({});
  assert.equal(up.outcome, 'poke');
  advance(dir, 2);
  assert.equal(dir.getGestureState(), 'idle');
  assert.equal(dir.isSuppressed(), false, 'drag P0 lock must not remain after second down/up');
  const poke = dir.emit('pet.poke');
  assert.equal(poke.accepted, true, 'poke must be usable after recovery');
});

test('P0-1 lifted deadlock: down->lifted->down->up releases lift slot and suppression', () => {
  const dir = AD.createActionDirector();
  dir.pointerDown(100, 100);
  advance(dir, 0.6); // long-press -> lifted
  assert.equal(dir.getGestureState(), 'lifted');
  dir.pointerDown(100, 100); // mouseup lost, click again
  const up = dir.pointerUp({});
  assert.equal(up.outcome, 'poke');
  advance(dir, 2);
  assert.equal(dir.getGestureState(), 'idle');
  assert.equal(dir.isSuppressed(), false);
  const poke = dir.emit('pet.poke');
  assert.equal(poke.accepted, true);
});

test('P0-1 pending re-down: down->down->up still pokes once, no stuck state', () => {
  const dir = AD.createActionDirector();
  dir.pointerDown(10, 10);
  dir.pointerDown(20, 20);
  const up = dir.pointerUp({});
  assert.equal(up.outcome, 'poke');
  advance(dir, 1);
  assert.equal(dir.isSuppressed(), false);
  assert.equal(dir.getGestureState(), 'idle');
});

// ---------- P1-7 focus suppression consistency ----------
test('P1-7 focus: ambient events suppressed, tool completion + poke still pass', () => {
  const dir = AD.createActionDirector();
  dir.emit('sys.focus.on');
  assert.equal(dir.isFocusSuppressed(), true);
  assert.equal(dir.emit('cursor.near', { dx: 60, dy: 0 }).accepted, false, 'gaze suppressed');
  assert.equal(dir.emit('cursor.dodge', { cursorX: 0, cursorY: 0, cursorVx: 900, cursorVy: 0, petX: 300, petY: 300, windowWidth: 1200 }).accepted, false, 'dodge suppressed');
  assert.equal(dir.emit('cursor.nearby.pat', { dx: 40 }).accepted, false, 'paw-pat suppressed');
  assert.equal(dir.emit('sys.chime.hour').accepted, false, 'chime suppressed');
  assert.equal(dir.emit('sys.volume.change', { kind: 'up' }).accepted, false, 'volume suppressed');
  assert.equal(dir.canTryIdleVariant(30), false, 'idle variants suppressed');
  assert.equal(dir.emit('pet.idle.variant', { variant: 'sky' }).accepted, false);
  // Tool completions must NOT be blocked by focus (pomodoro end celebrates).
  assert.equal(dir.emit('tool.pomodoro.done').accepted, true, 'pomodoro done passes');
  advance(dir, 3);
  assert.equal(dir.emit('tool.todo.done').accepted, true, 'todo done passes');
  advance(dir, 2);
  assert.equal(dir.emit('pet.poke').accepted, true, 'direct poke passes');
  dir.emit('sys.focus.off');
  assert.equal(dir.isFocusSuppressed(), false);
  advance(dir, 2);
  assert.equal(dir.emit('sys.volume.change', { kind: 'up' }).accepted, true, 'volume works again after focus off');
});

test('P1-7 focus on clears active gaze slot', () => {
  const dir = AD.createActionDirector();
  assert.equal(dir.emit('cursor.near', { dx: 60, dy: 0 }).accepted, true);
  assert.equal(dir.getSlot('face').id, 'gaze');
  dir.emit('sys.focus.on');
  assert.equal(dir.getSlot('face').active, false);
});

// ---------- P1-8 chime/volume nap suppression, tool wake transition ----------
test('P1-8 chime does not wake napping pet; pomodoro done wakes via waking', () => {
  const dir = AD.createActionDirector();
  dir.emit('pet.nap.start');
  advance(dir, 1); // entering -> sleeping
  assert.equal(dir.pose.napPhase, 'sleeping');
  const chime = dir.emit('sys.chime.hour');
  assert.equal(chime.accepted, false);
  assert.equal(chime.reason, 'nap');
  advance(dir, 0.5);
  assert.equal(dir.pose.napPhase, 'sleeping', 'still asleep after chime');
  const vol = dir.emit('sys.volume.change', { kind: 'up' });
  assert.equal(vol.accepted, false);
  assert.equal(dir.pose.napPhase, 'sleeping');
  const pomo = dir.emit('tool.pomodoro.done');
  assert.equal(pomo.accepted, true);
  advance(dir, 0.1);
  assert.equal(dir.pose.napPhase, 'waking', 'tool completion uses waking transition, not teleport');
  advance(dir, 1);
  assert.equal(dir.pose.napPhase, 'awake');
});

// ---------- helpers for browser-module tests ----------
function loadModule(rel, extraSandbox = {}) {
  const window = {};
  const sandbox = Object.assign({
    window,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    TextEncoder,
    TextDecoder,
    Buffer,
    crypto: globalThis.crypto,
    AbortController,
    fetch: () => Promise.reject(new Error('offline'))
  }, extraSandbox);
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf-8'), sandbox, { filename: rel });
  return window;
}

function pngDataUrl(width, height) {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return 'data:image/png;base64,' + buf.toString('base64');
}

// ---------- P1-5 character pack validation ----------
test('P1-5 registry: oversized sheet header rejected, display-size product clamped', () => {
  const win = loadModule('web/characters/registry.js');
  const reg = win.PetApp.characters;

  const bomb = reg.sanitizeCustomChar({
    id: 'bomb-1', name: 'bomb', rows: 1, cols: 1,
    frameWidth: 160, frameHeight: 160, baseScale: 1,
    sheetDataUrl: pngDataUrl(8192, 8192) // 67M pixels > 25M cap
  });
  assert.equal(bomb.ok, false, 'decompression bomb rejected by header pixels');

  const wide = reg.sanitizeCustomChar({
    id: 'wide-1', name: 'wide', rows: 1, cols: 1,
    frameWidth: 160, frameHeight: 160, baseScale: 1,
    sheetDataUrl: pngDataUrl(9000, 100)
  });
  assert.equal(wide.ok, false, 'single side > 8192 rejected');

  const garbage = reg.sanitizeCustomChar({
    id: 'garbage-1', name: 'x', rows: 1, cols: 1,
    frameWidth: 160, frameHeight: 160,
    sheetDataUrl: 'data:image/png;base64,' + Buffer.from('not a png at all, really').toString('base64')
  });
  assert.equal(garbage.ok, false, 'unparseable header rejected');

  const mismatch = reg.sanitizeCustomChar({
    id: 'mismatch-1', name: 'x', rows: 1, cols: 1,
    frameWidth: 160, frameHeight: 160,
    sheetDataUrl: pngDataUrl(64, 64).replace('image/png', 'image/jpeg')
  });
  assert.equal(mismatch.ok, false, 'MIME/header mismatch rejected');

  const giant = reg.sanitizeCustomChar({
    id: 'giant-1', name: 'giant', rows: 1, cols: 1,
    frameWidth: 1280, frameHeight: 1280, baseScale: 8,
    sheetDataUrl: pngDataUrl(1280, 1280)
  });
  assert.equal(giant.ok, true);
  assert.ok(giant.value.frameWidth * giant.value.baseScale <= 400 + 1e-9,
    `display product clamped: ${giant.value.frameWidth} x ${giant.value.baseScale}`);

  const normal = reg.sanitizeCustomChar({
    id: 'normal-1', name: 'ok', rows: 1, cols: 1,
    frameWidth: 128, frameHeight: 128, baseScale: 1.188,
    sheetDataUrl: pngDataUrl(128, 128)
  });
  assert.equal(normal.ok, true);
  assert.equal(normal.value.baseScale, 1.188, 'normal scale untouched');
});

test('P1-5 parseSheetDimensions: jpeg + webp headers', () => {
  const win = loadModule('web/characters/registry.js');
  const parse = win.PetApp.characters.parseSheetDimensions;
  // JPEG: SOI, APP0 segment, SOF0 with height=480 width=640
  const jpg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01
  ]);
  const jpgDims = parse('data:image/jpeg;base64,' + jpg.toString('base64'));
  assert.deepEqual([jpgDims.width, jpgDims.height, jpgDims.format], [640, 480, 'jpeg']);
  // WebP VP8X: canvas 300x200 stored as (w-1, h-1) 24-bit LE at 24/27
  const webp = Buffer.alloc(30);
  webp.write('RIFF', 0, 'ascii'); webp.write('WEBP', 8, 'ascii'); webp.write('VP8X', 12, 'ascii');
  webp.writeUIntLE(299, 24, 3); webp.writeUIntLE(199, 27, 3);
  const webpDims = parse('data:image/webp;base64,' + webp.toString('base64'));
  assert.deepEqual([webpDims.width, webpDims.height, webpDims.format], [300, 200, 'webp']);
});

// ---------- P0-6 license grace enforcement ----------
test('P0-6 license: isPro enforces offline grace continuously (long-open expiry)', async () => {
  let now = Date.now();
  class FakeDate extends Date {
    static now() { return now; }
  }
  const win = loadModule('web/engine/license.js', { Date: FakeDate });
  const lic = win.PetApp.license;
  const store = new Map();
  const storage = {
    get: (k, d) => (store.has(k) ? store.get(k) : d),
    set: (k, v) => store.set(k, v),
    flush() {}
  };
  store.set('license', {
    deviceId: 'DP-AAAA-BBBB-CCCC',
    isPro: true,
    keyMask: 'DANGO****TEST',
    activatedAt: new Date(now - 13 * 86400000).toISOString(),
    verifiedAt: now - 13 * 86400000, // inside 14d grace at startup
    expiresAt: null,
    token: 'opaque-token-123456',
    provider: 'cloud'
  });
  lic.init(storage);
  assert.equal(lic.isPro(), true, 'inside grace at startup');
  now += 2 * 86400000; // app left open; grace now exceeded, no restart
  assert.equal(lic.isPro(), false, 'grace expiry enforced without restart');
  assert.equal(lic.getState().isPro, false);
});

test('P0-6 license: forged isPro without token scrubbed; token structure parser', () => {
  const win = loadModule('web/engine/license.js');
  const lic = win.PetApp.license;
  const store = new Map();
  const storage = {
    get: (k, d) => (store.has(k) ? store.get(k) : d),
    set: (k, v) => store.set(k, v),
    flush() {}
  };
  store.set('license', {
    deviceId: 'DP-AAAA-BBBB-CCCC', isPro: true, token: null,
    verifiedAt: Date.now(), provider: 'cloud'
  });
  lic.init(storage);
  assert.equal(lic.isPro(), false);

  const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const good = `${b64url({ alg: 'EdDSA' })}.${b64url({ deviceId: 'DP-AAAA-BBBB-CCCC', expiresAt: Date.now() + 86400000 })}.${'A'.repeat(86)}`;
  const parsed = lic._internals.parseTokenStructure(good);
  assert.ok(parsed && parsed.payload.deviceId === 'DP-AAAA-BBBB-CCCC');
  assert.equal(lic._internals.parseTokenStructure('opaque-token-123456'), null);
  assert.equal(lic._internals.parseTokenStructure('a.b.c'), null);
  // Signing not yet configured: skeleton reports not-configured, not valid.
  return lic._internals.verifySignedToken(good).then((res) => {
    assert.equal(res.checked, false);
    assert.equal(res.reason, 'not-configured');
  });
});

// ---------- release engineering static checks ----------
test('release config: versions synced, IP excluded, CSP narrowed, cache-bust unified', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
  const shell = JSON.parse(fs.readFileSync(path.join(ROOT, 'shell-config.json'), 'utf-8'));
  const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/version.json'), 'utf-8'));
  const index = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf-8');

  assert.equal(pkg.version, '1.2.0');
  assert.equal(shell.shellVersion, pkg.version, 'shell/package version synced');
  assert.ok(pkg.build.files.includes('!web/characters/reborn/**'));
  assert.ok(pkg.build.files.includes('!web/characters/lilith/**'));
  assert.ok(ver.minShellVersion, 'version.json carries minShellVersion');

  const meta = /<meta name="app-version" content="([^"]+)"/.exec(index)[1];
  assert.equal(meta, ver.version, 'index meta == version.json version');
  const busts = [...index.matchAll(/\?v=([0-9]{8}-[0-9]{6})/g)].map((m) => m[1]);
  assert.ok(busts.length >= 18, `subresources cache-busted (${busts.length})`);
  assert.ok(busts.every((v) => v === ver.version), 'all ?v= match web version');

  assert.ok(!/connect-src[^;]*\bhttps:;/.test(index), 'CSP connect-src has no https: wildcard');
  assert.ok(index.includes('https://dango-pet-license.hongtaoyu94.workers.dev'));
  assert.ok(!index.includes('characters/lilith/character.js"></script>'), 'lilith not hard-loaded');
  assert.ok(!index.includes('characters/reborn'), 'reborn not referenced');
});

test('release config: CI gates + publish script full-commit', () => {
  const build = fs.readFileSync(path.join(ROOT, '.github/workflows/build-exe.yml'), 'utf-8');
  assert.ok(build.includes('node --test tests/*.test.js'), 'CI runs tests');
  assert.ok(build.includes('sha256sum'), 'CI emits SHA256');
  const pages = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy-pages.yml'), 'utf-8');
  assert.ok(!/^\s+push:/m.test(pages), 'Pages mirror is manual-only (single channel)');
  assert.ok(pages.includes('rm -rf _site/characters/reborn _site/characters/lilith'), 'deploy excludes IP');
  const bat = fs.readFileSync(path.join(ROOT, '3_publish_update.bat'), 'utf-8');
  assert.ok(bat.includes('git add -A'), 'publish script stages everything');
  assert.ok(!bat.includes('git add web/'), 'publish script no longer stages only web/');
  assert.ok(bat.includes('release-manifest'), 'publish script stamps manifest');
  const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf-8');
  assert.ok(!/tests|workflows/.test(gi), '.gitignore does not swallow tests/workflows');
});
