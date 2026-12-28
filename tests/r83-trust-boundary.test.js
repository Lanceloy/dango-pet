'use strict';
// R83 trust boundary: staged hot-update signature enforcement +
// input-sensing disclosure vs code reconciliation.
// - Manifest is mandatory for remote load; shape + anti-rollback gate.
// - Signature decision matrix (no key pinned yet: enforcement flip is
//   gated on owner key custody + signed cloud manifest, in that order).
// - Native hook truly stops on quiet/hidden/lock/renderer-gone and the
//   opt-out survives process restart via the shell-prefs mirror.
// - Disclosure copy: two variants, three senses, honest quiet claim.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const mainSrc = read('main.js');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} present in main.js`);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') { depth -= 1; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unbalanced braces');
}

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// eslint-disable-next-line no-eval
const shell = eval(`(function (crypto, isPlainObject, SHELL_CONFIG) {
  const MANIFEST_VERSION_RE = /^\\d{8}-\\d{6}$/;
  ${extractFn(mainSrc, 'canonicalManifestPayload')}
  ${extractFn(mainSrc, 'pinnedUpdatePublicKeys')}
  ${extractFn(mainSrc, 'verifyManifestSignature')}
  ${extractFn(mainSrc, 'validateRemoteManifest')}
  return { canonicalManifestPayload, pinnedUpdatePublicKeys, verifyManifestSignature, validateRemoteManifest };
})`)(crypto, isPlainObject, {});

const goodManifest = (over) => Object.assign({
  version: '20261228-160000',
  minShellVersion: '1.0.1',
  indexSha256: 'a'.repeat(64),
  files: { 'index.html': 'a'.repeat(64), 'app.js': 'b'.repeat(64) },
}, over || {});

test('r83 manifest gate: shape mandatory, anti-rollback, equal allowed', () => {
  const v = shell.validateRemoteManifest;
  assert.equal(v(goodManifest(), '20261228-154500'), '20261228-160000');
  assert.equal(v(goodManifest(), '20261228-160000'), '20261228-160000', 'equal reload allowed');
  assert.equal(v(goodManifest(), null), '20261228-160000', 'no floor readable: shape still enforced');
  assert.throws(() => v(goodManifest(), '20261228-170000'), /rolls back/);
  assert.throws(() => v(goodManifest({ files: {} }), null), /files table/);
  assert.throws(() => v(goodManifest({ files: undefined }), null), /files table/);
  assert.throws(() => v(goodManifest({ indexSha256: '' }), null), /indexSha256/);
  assert.throws(() => v(goodManifest({ indexSha256: 'xyz' }), null), /indexSha256/);
  assert.throws(() => v(goodManifest({ version: 'v2' }), null), /publish timestamp/);
  assert.throws(() => v(null, null), /not an object/);
});

test('r83 signature matrix: staged compat, bad signature always rejected once pinned', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
  const other = crypto.generateKeyPairSync('ed25519');
  const otherPub = other.publicKey.export({ type: 'spki', format: 'pem' });
  const manifest = goodManifest();
  const sig = crypto.sign(null,
    Buffer.from(shell.canonicalManifestPayload(manifest), 'utf8'), privateKey).toString('base64');
  const signed = goodManifest({ signature: sig });
  const verify = shell.verifyManifestSignature;

  // No pinned key (today): unsigned and signed both load, with reasons.
  assert.deepEqual(verify(manifest, {}), { checked: false, reason: 'not-configured' });
  assert.deepEqual(verify(signed, {}), { checked: false, reason: 'unverifiable-no-pinned-key' });
  // Required but no key: misconfigured build fails closed.
  assert.throws(() => verify(signed, { requireSignedManifest: true }), /no update public key/);
  // Pinned, cloud not signing yet: transition allow.
  assert.deepEqual(verify(manifest, { updatePublicKeyPems: [pubPem] }),
    { checked: false, reason: 'unsigned-transition' });
  // Pinned + good signature; rotation overlap via second key.
  assert.deepEqual(verify(signed, { updatePublicKeyPems: [pubPem] }), { checked: true, valid: true });
  assert.deepEqual(verify(signed, { updatePublicKeyPems: [otherPub, pubPem] }),
    { checked: true, valid: true }, 'rotation: any pinned key may verify');
  assert.deepEqual(verify(signed, { updatePublicKeyPem: pubPem }),
    { checked: true, valid: true }, 'legacy single-key field honoured');
  // Pinned + wrong/tampered signature: reject even in transition.
  assert.throws(() => verify(signed, { updatePublicKeyPems: [otherPub] }), /mismatch/);
  assert.throws(() => verify(goodManifest({ signature: sig, version: '20261228-170000' }),
    { updatePublicKeyPems: [pubPem] }), /mismatch/, 'tampered version breaks signature');
  assert.throws(() => verify(goodManifest({ signature: 'not-base64!' }),
    { updatePublicKeyPems: [pubPem] }), /strict base64/);
  // Full enforcement.
  assert.throws(() => verify(manifest,
    { updatePublicKeyPems: [pubPem], requireSignedManifest: true }), /unsigned/);
  assert.deepEqual(verify(signed,
    { updatePublicKeyPems: [pubPem], requireSignedManifest: true }), { checked: true, valid: true });
});

test('r83 shell wiring: manifest mandatory, HWM only on verified, staged config untouched', () => {
  assert.ok(!mainSrc.includes('continuing without it'),
    'manifest fetch failure no longer loads remote unverified');
  // R85: dev hatch additionally inert in packaged builds.
  assert.match(mainSrc, /if \(!allowUnverifiedRemoteDev\(\)\) throw manifestErr;/);
  assert.match(mainSrc, /allowUnverifiedRemote === true && !app\.isPackaged/);
  assert.match(mainSrc, /validateRemoteManifest\(manifest, floorVersion\)/);
  assert.match(mainSrc, /if \(sigState\.checked && \(!lastVerifiedVersion/,
    'high-water mark advances only on signature-verified manifests');
  assert.match(mainSrc, /Remote manifest files table missing/);
  const cfg = JSON.parse(read('shell-config.json'));
  assert.equal(cfg.requireSignedManifest, false,
    'enforcement flip gated on key custody + signed cloud (README order)');
  assert.deepEqual(cfg.updatePublicKeyPems, []);
  assert.equal(cfg.updatePublicKeyPem, '');
  assert.ok(!('allowUnverifiedRemote' in cfg), 'dev escape hatch never shipped on');
  const bat = read('3_publish_update.bat');
  assert.match(bat, /sign-manifest\.mjs --root web --key-file/);
  assert.match(bat, /requireSignedManifest.*true|requires signed manifests but no signing key/);
  assert.match(bat, /DANGO_ALLOW_UNSIGNED/);
});

test('r83 hook lifecycle: one reconciler, quiet/hidden/power/renderer stop the native hook', () => {
  assert.match(mainSrc, /function globalInputSuspendedReason\(\)/);
  assert.match(mainSrc, /if \(globalInputDesired && !globalInputSuspendedReason\(\)\) globalInputHook\.start\(\);\s*\n\s*else globalInputHook\.stop\(\);/);
  for (const anchor of [
    "globalInputRendererSuspended = true;", // navigation/gone/unresponsive
    'globalInputPowerSuspended = true;', // suspend/lock-screen
    'globalInputQuiet = clean.quiet;', // quiet via cursor-poll-state
    'globalInputDesired = shellPrefs.globalInputEnabled;', // restart mirror
    'globalInputQuiet = shellPrefs.quietMode;',
    'globalInputEnabled: globalInputDesired, quietMode: globalInputQuiet,', // persisted
  ]) assert.ok(mainSrc.includes(anchor), `wiring: ${anchor}`);
  const hideBlock = mainSrc.slice(mainSrc.indexOf("mainWindow.on('hide'"));
  assert.ok(hideBlock.slice(0, 500).includes('applyGlobalInputDesired()'),
    'hide reconciles (hook stops)');
  // Native start/stop idempotent across rapid cycles (fake loader).
  const { createGlobalInputHook } = require('../global-input-hook.js');
  let starts = 0; let stops = 0;
  const fake = { on() {}, start() { starts += 1; }, stop() { stops += 1; } };
  const hook = createGlobalInputHook({ loadHook: () => fake, onEvent() {} });
  for (let i = 0; i < 50; i += 1) { hook.start(); hook.start(); hook.stop(); hook.stop(); }
  assert.equal(starts, 50); assert.equal(stops, 50);
  assert.equal(hook.status().running, false);
});

test('r83 disclosure: two variants, three senses, honest quiet claim, engine wiring', () => {
  const FR = require('../web/engine/first-run.js');
  const fb = FR.FIRST60_COPY.hookDisclosure;
  const re = FR.FIRST60_COPY.hookDisclosureReacted;
  for (const copy of [fb, re]) {
    assert.match(copy.zh, /光标/); assert.match(copy.zh, /打字点击滚轮/);
    assert.match(copy.zh, /音量键只观察不拦截/); assert.match(copy.zh, /永不读你按了哪个键/);
    assert.match(copy.zh, /不记录、不上传，本地处理。设置里可关；安静或藏起来时，打字和音量感知会停。/);
    assert.match(copy.en, /cursor/); assert.match(copy.en, /volume keys are observed, never blocked/);
    assert.ok(!/监听/.test(copy.zh), 'no 监听 in user copy (Morty red line)');
  }
  assert.match(re.zh, /^你刚才看到它动，就是这个原因/);
  assert.ok(!/刚才/.test(fb.zh), 'fallback makes no after-reaction claim');
  const engine = read('web/engine/pet-engine.js');
  assert.match(engine, /first60Text\(reactedVariant \? 'hookDisclosureReacted' : 'hookDisclosure'\)/,
    'localized variant, no hardcoded zh bubble');
  assert.match(engine, /if \(volumeReactEnabled && !quietMode\) noteFirstInputReaction\(\);/,
    'volume-first input pulls disclosure forward');
  assert.match(engine, /if \(globalInputAvailable === false\) \{ maybeHookFailureDisclosure\(\); return; \}/,
    'blocked hook gets failure copy, not a sensing claim');
  assert.match(engine, /turning sensing off cancels a pending disclosure/);
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /全局输入反应: 暂停/);
  assert.match(wardrobe, /音量键反应: 暂停/);
  assert.match(wardrobe, /安静、隐藏或关掉开关时感知停/);
  const privacy = read('docs/privacy.html');
  assert.ok(privacy.includes(fb.zh), 'privacy page quotes the real fallback bubble');
  assert.match(read('README.md'), /输入感知（桌面版，默认开，设置可关）/);
});
