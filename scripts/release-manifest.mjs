#!/usr/bin/env node
// Release manifest generator (P0-7 partial / P1-9).
//
// Walks the web bundle, SHA-256 hashes every file (excluding the self-use
// IP characters and version.json itself), and writes indexSha256 + files
// into version.json. The desktop shell verifies these hashes before loading
// the remote bundle (main.js verifyManifestFiles); a mismatch falls back to
// the local bundle instead of loading a partial/corrupt deploy.
//
// NOTE: same-origin hashes are integrity-against-accidents, not a trust
// root. The trust root arrives when version.json also carries an Ed25519
// `signature` over the canonical payload and the shell pins the public key
// (see README「热更新签名接入」). Signing itself lives in
// scripts/sign-manifest.mjs; this script only hashes (and drops any stale
// signature the new hashes would invalidate).
//
// Usage:
//   node scripts/release-manifest.mjs [--root web] [--check]
//   --check  verify version.json hashes against the files, write nothing.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const rootIdx = args.indexOf('--root');
const root = rootIdx >= 0 && args[rootIdx + 1] ? args[rootIdx + 1] : 'web';

// Self-use IP assets: never in a release manifest (P0-5). They are also
// excluded from the EXE (package.json build.files) and deployments.
const EXCLUDED_PREFIXES = ['characters/reborn/', 'characters/lilith/'];

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const versionPath = join(root, 'version.json');
const manifest = JSON.parse(readFileSync(versionPath, 'utf-8'));

const files = {};
for (const full of listFiles(root)) {
  const rel = relative(root, full).split(sep).join('/');
  if (rel === 'version.json') continue;
  if (EXCLUDED_PREFIXES.some((pre) => rel.startsWith(pre))) continue;
  files[rel] = sha256File(full);
}

if (checkOnly) {
  const listed = manifest.files || {};
  let bad = 0;
  for (const [rel, expected] of Object.entries(listed)) {
    if (files[rel] !== expected) {
      console.error(`MISMATCH ${rel}`);
      bad += 1;
    }
  }
  for (const rel of Object.keys(files)) {
    if (!(rel in listed)) {
      console.error(`UNLISTED ${rel} (regenerate the manifest)`);
      bad += 1;
    }
  }
  if (manifest.indexSha256 && manifest.indexSha256 !== files['index.html']) {
    console.error('MISMATCH indexSha256');
    bad += 1;
  }
  if (bad > 0) {
    console.error(`release-manifest --check: ${bad} problem(s)`);
    process.exit(1);
  }
  console.log(`release-manifest --check: OK (${Object.keys(files).length} files)`);
  process.exit(0);
}

manifest.indexSha256 = files['index.html'];
manifest.files = files;
// R39: regenerating hashes invalidates any existing signature. Drop the
// stale one loudly instead of shipping a manifest that fails verification
// (or, worse, looks signed). Re-sign with scripts/sign-manifest.mjs.
if (manifest.signature) {
  delete manifest.signature;
  console.error('release-manifest: WARNING removed stale signature — re-sign with scripts/sign-manifest.mjs before publishing');
}
writeFileSync(versionPath, JSON.stringify(manifest) + '\n', 'utf-8');
console.log(`release-manifest: wrote ${versionPath} (${Object.keys(files).length} files, version ${manifest.version})`);
