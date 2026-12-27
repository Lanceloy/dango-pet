'use strict';
// R39: hot-update manifest signing skeleton completed.
// - Shell file cap (was 64) must exceed the real manifest count (73) or
//   every remote bundle is silently rejected to the local fallback.
// - Canonical payload byte-identical between main.js and sign-manifest.mjs
//   (golden vector), covering version/minShellVersion/indexSha256/files.
// - Sign/verify roundtrip with an EPHEMERAL key in os.tmpdir() (never a
//   committed key); tampering, wrong key, repo-internal key path, and
//   stale-signature retention all fail loudly.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf-8');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'version.json'), 'utf-8'));

function extractCanonical(src) {
  const start = src.indexOf('function canonicalManifestPayload(manifest) {');
  assert.ok(start >= 0, 'canonicalManifestPayload present in main.js');
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') { depth -= 1; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unbalanced braces');
}

test('R39 shell manifest cap exceeds the real bundle file count', () => {
  const m = mainSrc.match(/const MANIFEST_MAX_FILES = (\d+);/);
  assert.ok(m, 'cap constant present');
  const cap = Number(m[1]);
  const count = Object.keys(manifest.files).length;
  assert.ok(count < cap, `manifest lists ${count} files, shell cap is ${cap} — remote bundle would be rejected`);
  assert.ok(cap <= 512, 'cap stays a hard bound, not effectively unlimited');
  const signSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'sign-manifest.mjs'), 'utf-8');
  assert.match(signSrc, new RegExp(`const MANIFEST_MAX_FILES = ${cap};`), 'sign script cap in sync with shell');
});

test('R39 canonical payload: main.js and sign script byte-identical (golden vector)', () => {
  const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  // eslint-disable-next-line no-eval
  const shellCanonical = eval(`(function (isPlainObject) { ${extractCanonical(mainSrc)}; return canonicalManifestPayload; })`)(isPlainObject);
  const fixture = {
    version: '20261227-141500', minShellVersion: '1.0.1',
    indexSha256: 'a'.repeat(64),
    files: { 'z.js': 'b'.repeat(64), 'a/b.js': 'c'.repeat(64), '10.js': 'd'.repeat(64), '2.js': 'e'.repeat(64) },
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dango-r39-'));
  try {
    fs.writeFileSync(path.join(tmp, 'version.json'), JSON.stringify(fixture));
    const scriptOut = execFileSync(process.execPath,
      [path.join(ROOT, 'scripts', 'sign-manifest.mjs'), '--root', tmp, '--print-canonical'],
      { encoding: 'utf-8' });
    assert.equal(scriptOut, shellCanonical(fixture), 'signer and shell canonicalize identically');
    const parsed = JSON.parse(scriptOut);
    assert.deepEqual(Object.keys(parsed), ['version', 'minShellVersion', 'indexSha256', 'files']);
    assert.equal(parsed.minShellVersion, '1.0.1', 'minShellVersion is inside the signed payload');
    assert.equal(parsed.indexSha256, 'a'.repeat(64), 'indexSha256 is inside the signed payload');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('R39 sign/verify roundtrip with ephemeral key; tamper and wrong key fail', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dango-r39-'));
  try {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const privPath = path.join(tmp, 'key.pem');
    const pubPath = path.join(tmp, 'pub.pem');
    fs.writeFileSync(privPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    fs.writeFileSync(pubPath, publicKey.export({ type: 'spki', format: 'pem' }));
    const webDir = path.join(tmp, 'web');
    fs.mkdirSync(webDir);
    const fixture = {
      version: 'v-test', minShellVersion: '1.0.1', indexSha256: 'a'.repeat(64),
      files: { 'index.html': 'a'.repeat(64), 'app.js': 'b'.repeat(64) },
    };
    const versionPath = path.join(webDir, 'version.json');
    fs.writeFileSync(versionPath, JSON.stringify(fixture));
    const sign = spawnSync(process.execPath,
      [path.join(ROOT, 'scripts', 'sign-manifest.mjs'), '--root', webDir, '--key-file', privPath],
      { encoding: 'utf-8' });
    assert.equal(sign.status, 0, sign.stderr);
    const signed = JSON.parse(fs.readFileSync(versionPath, 'utf-8'));
    assert.match(signed.signature, /^[A-Za-z0-9+/]{86}==$/, 'strict base64 64-byte signature written');
    const verify = (extra) => spawnSync(process.execPath,
      [path.join(ROOT, 'scripts', 'sign-manifest.mjs'), '--root', webDir, '--verify', '--public-key-file', pubPath, ...(extra || [])],
      { encoding: 'utf-8' });
    assert.equal(verify().status, 0, 'fresh signature verifies');
    // Tamper a signed field that used to be unsigned.
    signed.minShellVersion = '0.0.1';
    fs.writeFileSync(versionPath, JSON.stringify(signed));
    assert.notEqual(verify().status, 0, 'tampered minShellVersion fails verification');
    signed.minShellVersion = '1.0.1';
    signed.files['app.js'] = 'f'.repeat(64);
    fs.writeFileSync(versionPath, JSON.stringify(signed));
    assert.notEqual(verify().status, 0, 'tampered file hash fails verification');
    // Wrong public key.
    const other = crypto.generateKeyPairSync('ed25519');
    const otherPub = path.join(tmp, 'other.pem');
    fs.writeFileSync(otherPub, other.publicKey.export({ type: 'spki', format: 'pem' }));
    signed.files['app.js'] = 'b'.repeat(64);
    fs.writeFileSync(versionPath, JSON.stringify(signed));
    const wrong = spawnSync(process.execPath,
      [path.join(ROOT, 'scripts', 'sign-manifest.mjs'), '--root', webDir, '--verify', '--public-key-file', otherPub],
      { encoding: 'utf-8' });
    assert.notEqual(wrong.status, 0, 'another key does not verify');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('R39 signing refuses repo-internal key and missing key; no key material in repo', () => {
  const inside = spawnSync(process.execPath,
    [path.join(ROOT, 'scripts', 'sign-manifest.mjs'), '--root', 'web', '--key-file', 'package.json'],
    { cwd: ROOT, encoding: 'utf-8' });
  assert.notEqual(inside.status, 0, 'repo-internal key path refused');
  assert.match(inside.stderr, /inside the repo/);
  const none = spawnSync(process.execPath,
    [path.join(ROOT, 'scripts', 'sign-manifest.mjs'), '--root', 'web'],
    { cwd: ROOT, encoding: 'utf-8', env: { ...process.env, DANGO_SIGNING_KEY_PEM: '' } });
  assert.notEqual(none.status, 0, 'missing key fails instead of writing an unsigned manifest silently');
  // No private key material anywhere in shipped sources.
  for (const rel of ['main.js', 'shell-config.json', 'scripts/sign-manifest.mjs', 'scripts/release-manifest.mjs']) {
    assert.ok(!fs.readFileSync(path.join(ROOT, rel), 'utf-8').includes('PRIVATE KEY'), `${rel} carries no private key`);
  }
  const shellCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'shell-config.json'), 'utf-8'));
  assert.equal(shellCfg.requireSignedManifest, false, 'enforcement stays off until the owner pins a real key');
});

test('R39 release-manifest regeneration drops stale signature loudly', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dango-r39-'));
  try {
    fs.writeFileSync(path.join(tmp, 'index.html'), '<html></html>');
    fs.writeFileSync(path.join(tmp, 'version.json'), JSON.stringify({
      version: 'v-test', signature: 'A'.repeat(86) + '==', files: {},
    }));
    const run = spawnSync(process.execPath,
      [path.join(ROOT, 'scripts', 'release-manifest.mjs'), '--root', tmp],
      { encoding: 'utf-8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stderr, /stale signature/, 'warning printed');
    const after = JSON.parse(fs.readFileSync(path.join(tmp, 'version.json'), 'utf-8'));
    assert.ok(!('signature' in after), 'stale signature removed, not blanked');
    assert.ok(after.files['index.html'], 'hashes regenerated');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('R39 shell strict signature format + docs describe the completed skeleton', () => {
  assert.match(mainSrc, /\^\[A-Za-z0-9\+\/\]\{86\}==\$/, 'shell rejects non-strict base64 signatures');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf-8');
  assert.match(readme, /sign-manifest\.mjs/, 'README points at the signing script');
  assert.match(readme, /minShellVersion/, 'README canonical payload includes minShellVersion');
});
