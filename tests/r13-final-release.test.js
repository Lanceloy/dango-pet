// R13 final release gate: version 1.2.0 must agree everywhere it is
// published (package, shell, lockfile, docs, README), the web bundle
// stamp must be uniform, and the release red lines (bat ASCII+CRLF,
// self-use IP excluded from build + manifest) must hold.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

test('r13: package/shell/lockfile versions all 1.2.0', () => {
  const pkg = JSON.parse(read('package.json'));
  const shell = JSON.parse(read('shell-config.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version, '1.2.0');
  assert.equal(shell.shellVersion, '1.2.0');
  assert.equal(lock.version, '1.2.0');
  assert.equal(lock.packages[''].version, '1.2.0');
});

test('r13: docs pages carry v1.2.0 and no stale v1.1.0', () => {
  for (const page of ['docs/index.html', 'docs/playground.html', 'docs/privacy.html']) {
    const html = read(page);
    assert.ok(html.includes('v1.2.0'), `${page} shows v1.2.0`);
    assert.ok(!html.includes('v1.1.0'), `${page} has no stale v1.1.0`);
  }
});

test('r13: README download name and shell example at 1.2.0', () => {
  const readme = read('README.md');
  assert.ok(readme.includes('DangoPet_v1.2.0.exe'));
  assert.ok(!readme.includes('DangoPet_v1.1.0.exe'));
  assert.ok(readme.includes('"shellVersion": "1.2.0"'));
});

test('r13: web bundle stamp uniform and note names 1.2.0', () => {
  const ver = JSON.parse(read('web/version.json'));
  const index = read('web/index.html');
  assert.match(ver.version, /^\d{8}-\d{6}$/);
  assert.ok(ver.note.includes('1.2.0'), 'version note names the release');
  const meta = /<meta name="app-version" content="([^"]+)"/.exec(index)[1];
  assert.equal(meta, ver.version);
  const busts = [...index.matchAll(/\?v=([0-9]{8}-[0-9]{6})/g)].map((m) => m[1]);
  assert.ok(busts.length >= 40, `cache-busted subresources (${busts.length})`);
  assert.ok(busts.every((b) => b === ver.version), 'every ?v= equals bundle version');
  assert.equal(ver.minShellVersion, '1.0.1', 'old shell still hot-updates (degraded panel)');
});

test('r13: bat files ASCII+CRLF, self-use IP excluded from build and manifest', () => {
  for (const bat of ['1_run_test.bat', '2_build_exe.bat', '3_publish_update.bat']) {
    const buf = fs.readFileSync(path.join(ROOT, bat));
    assert.ok(buf.every((c) => c < 128), `${bat} pure ASCII`);
    const text = buf.toString('latin1');
    assert.ok(!/(?<!\r)\n/.test(text), `${bat} CRLF only, no bare LF`);
  }
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('!web/characters/reborn/**'));
  assert.ok(pkg.build.files.includes('!web/characters/lilith/**'));
  const ver = JSON.parse(read('web/version.json'));
  for (const rel of Object.keys(ver.files)) {
    assert.ok(!rel.startsWith('characters/reborn/'), `manifest excludes ${rel}`);
    assert.ok(!rel.startsWith('characters/lilith/'), `manifest excludes ${rel}`);
  }
});
