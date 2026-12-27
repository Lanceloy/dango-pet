#!/usr/bin/env node
// Ed25519 signing for the hot-update release manifest (P0-7, R39).
//
// Signs web/version.json in place: signature = base64 Ed25519 over
// canonicalManifestPayload() — byte-identical to main.js (golden-vector
// test tests/r39-manifest-signing.test.js locks the two implementations).
// The payload covers version + minShellVersion + indexSha256 + the sorted
// per-file hash table, so no update-behaviour field can be tampered with
// without breaking the signature.
//
// Key handling red lines:
//   - The private key NEVER lives in this repo. It is read from the
//     DANGO_SIGNING_KEY_PEM environment variable (CI secret) or from
//     --key-file pointing OUTSIDE the repo (realpath-checked, symlinks
//     resolved; POSIX permissions must not be group/other-readable).
//   - No key generation here: generating/pinning the production keypair is
//     a release-owner decision (README「热更新签名接入」). Tests generate
//     ephemeral keys in os.tmpdir() only.
//   - Errors never echo key material.
//
// Usage:
//   node scripts/sign-manifest.mjs [--root web] (--key-file <outside-repo.pem>)
//   DANGO_SIGNING_KEY_PEM=... node scripts/sign-manifest.mjs [--root web]
//   node scripts/sign-manifest.mjs --verify --public-key-file <pub.pem> [--root web]
//   node scripts/sign-manifest.mjs --print-canonical [--root web]
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync, realpathSync, statSync } from 'node:fs';
import { join, resolve, relative, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const MANIFEST_MAX_FILES = 256; // keep in sync with main.js (test-locked)
const PATH_RE = /^[A-Za-z0-9._\/-]+$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const SIG_B64_RE = /^[A-Za-z0-9+/]{86}==$/; // 64-byte Ed25519 signature

export function canonicalManifestPayload(manifest) {
  const files = (manifest && typeof manifest.files === 'object' && manifest.files !== null && !Array.isArray(manifest.files))
    ? manifest.files : {};
  const sorted = Object.create(null);
  Object.keys(files).sort().forEach((k) => { sorted[k] = files[k]; });
  return JSON.stringify({
    version: String((manifest && manifest.version) || ''),
    minShellVersion: String((manifest && manifest.minShellVersion) || ''),
    indexSha256: String((manifest && manifest.indexSha256) || ''),
    files: sorted,
  });
}

function fail(msg) {
  console.error(`sign-manifest: ${msg}`);
  process.exit(1);
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail('version.json is not an object');
  if (typeof manifest.version !== 'string' || !manifest.version.trim()) fail('manifest.version must be a non-empty string');
  const files = manifest.files;
  if (!files || typeof files !== 'object' || Array.isArray(files)) fail('manifest.files missing — run release-manifest.mjs first');
  const entries = Object.entries(files);
  if (entries.length === 0) fail('manifest.files is empty');
  if (entries.length > MANIFEST_MAX_FILES) fail(`manifest lists ${entries.length} files, over the shell cap ${MANIFEST_MAX_FILES}`);
  for (const [rel, hash] of entries) {
    if (!PATH_RE.test(rel) || rel.includes('..') || rel.startsWith('/') || rel.includes('//') || rel.startsWith('./')) {
      fail(`unsafe manifest path: ${rel}`);
    }
    if (typeof hash !== 'string' || !SHA256_RE.test(hash)) fail(`invalid sha256 for ${rel} (need 64-char lowercase hex)`);
  }
  if (manifest.indexSha256 !== undefined && manifest.indexSha256 !== ''
      && (typeof manifest.indexSha256 !== 'string' || !SHA256_RE.test(manifest.indexSha256))) {
    fail('manifest.indexSha256 must be 64-char lowercase hex');
  }
}

function readKeyFileOutsideRepo(keyPath, repoRoot) {
  let real;
  try { real = realpathSync(resolve(keyPath)); } catch { fail('key file not found'); }
  const rel = relative(repoRoot, real);
  if (rel === '' || (!rel.startsWith('..' + sep) && rel !== '..' && !isAbsolute(rel))) {
    fail('refusing private key inside the repo — keep it in a CI secret or outside the working tree');
  }
  if (process.platform !== 'win32') {
    const mode = statSync(real).mode;
    if (mode & 0o077) fail('private key file is group/other-readable — chmod 600 it first');
  }
  return readFileSync(real, 'utf-8');
}

function main() {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const root = opt('--root') || 'web';
  const versionPath = join(root, 'version.json');
  let manifest;
  try { manifest = JSON.parse(readFileSync(versionPath, 'utf-8')); }
  catch { fail(`cannot read ${versionPath}`); }

  if (args.includes('--print-canonical')) {
    process.stdout.write(canonicalManifestPayload(manifest));
    return;
  }
  validateManifest(manifest);
  const payload = Buffer.from(canonicalManifestPayload(manifest), 'utf-8');

  if (args.includes('--verify')) {
    const pubPath = opt('--public-key-file');
    if (!pubPath) fail('--verify needs --public-key-file <pub.pem>');
    const sig = typeof manifest.signature === 'string' ? manifest.signature.trim() : '';
    if (!SIG_B64_RE.test(sig)) fail('manifest signature missing or not strict base64 of 64 bytes');
    let ok = false;
    try {
      ok = verify(null, payload, createPublicKey(readFileSync(pubPath, 'utf-8')), Buffer.from(sig, 'base64'));
    } catch { fail('public key unreadable or not a valid PEM'); }
    if (!ok) fail('signature mismatch — manifest was tampered with or signed by another key');
    console.log(`sign-manifest --verify: OK (${Object.keys(manifest.files).length} files, version ${manifest.version})`);
    return;
  }

  const keyFile = opt('--key-file');
  const envPem = process.env.DANGO_SIGNING_KEY_PEM || '';
  if (keyFile && envPem) fail('provide either --key-file or DANGO_SIGNING_KEY_PEM, not both');
  if (!keyFile && !envPem) fail('no signing key: set DANGO_SIGNING_KEY_PEM (CI secret) or pass --key-file <outside-repo.pem>');
  const repoRoot = realpathSync(resolve(fileURLToPath(new URL('..', import.meta.url))));
  const pem = keyFile ? readKeyFileOutsideRepo(keyFile, repoRoot) : envPem;
  let key;
  try { key = createPrivateKey(pem); } catch { fail('signing key is not a valid PEM private key'); }
  if (key.asymmetricKeyType !== 'ed25519') fail(`signing key must be Ed25519, got ${key.asymmetricKeyType || 'unknown'}`);
  manifest.signature = sign(null, payload, key).toString('base64');
  writeFileSync(versionPath, JSON.stringify(manifest) + '\n', 'utf-8');
  console.log(`sign-manifest: signed ${versionPath} (${Object.keys(manifest.files).length} files, version ${manifest.version})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
