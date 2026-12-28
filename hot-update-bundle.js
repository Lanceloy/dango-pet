'use strict';

// R85: verified-bytes bundle store + custom-protocol handler.
//
// Before R85 the shell hash-verified every manifest file, discarded
// the bytes, and loadURL()d the HTTPS origin — the renderer then
// re-fetched index + subresources and executed that second fetch
// (TOCTOU: verified bytes != executed bytes, and the HTTP cache could
// serve same-?v= stale bytes). Now the verified bytes themselves are
// retained in main-process memory and served to the renderer over a
// privileged standard scheme, dango-bundle://bundle/<version>/...,
// so the bytes that were hashed are exactly the bytes that run.
// There is no second network fetch and no on-disk copy to race,
// lock (Windows AV), prune, or tamper with; a same-user attacker who
// could rewrite a disk cache gains nothing here. Disk materialization
// was considered and rejected (Gemini neon-high review, R85): offline
// stale-cache loading is deliberately NOT enabled (remote failure
// still falls back to the bundled local web), so persistence would
// buy nothing while importing path/rename/prune hazards.
//
// The store retains at most two bundle versions: the active one and
// the previous one, so a page being replaced can still resolve its
// own late subresource requests against its own version's bytes
// (version is part of the URL path) instead of mixing versions.
// Only exact manifest keys are served; everything else 404s.

const BUNDLE_SCHEME = 'dango-bundle';
const BUNDLE_HOST = 'bundle';
// Manifest versions are publish timestamps (validateRemoteManifest in
// main.js enforces the same shape before a bundle reaches the store;
// re-checked here so a version can never become a path segment with
// separators or traversal in it).
const BUNDLE_VERSION_RE = /^\d{8}-\d{6}$/;
// Total verified-bundle size cap. Per-file (4MiB) and count (256)
// caps alone allowed a 1GiB amplification; 16MiB is ~12x the current
// 1.36MB bundle. Enforced on decompressed bytes as they are read
// (main.js readBodyCapped counts what the stream actually yields).
const BUNDLE_MAX_TOTAL_BYTES = 16 * 1024 * 1024;
const BUNDLE_MAX_RETAINED = 2;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
};

function contentTypeFor(relPath) {
  const dot = String(relPath || '').lastIndexOf('.');
  const ext = dot >= 0 ? String(relPath).slice(dot).toLowerCase() : '';
  return CONTENT_TYPES[ext] || 'application/octet-stream';
}

function bundleEntryUrl(version) {
  if (!BUNDLE_VERSION_RE.test(String(version || ''))) {
    throw new Error(`Invalid bundle version: ${version}`);
  }
  return `${BUNDLE_SCHEME}://${BUNDLE_HOST}/${version}/index.html`;
}

// Parse a dango-bundle URL into { version, relPath } or null. The
// query (?v=<version> cache-busts, ?retry=<ts> module retries) is
// deliberately ignored: bytes are addressed by version + path only.
function parseBundleUrl(rawUrl) {
  let parsed;
  try { parsed = new URL(rawUrl); } catch (_) { return null; }
  if (parsed.protocol !== `${BUNDLE_SCHEME}:` || parsed.hostname !== BUNDLE_HOST) return null;
  let pathname;
  try { pathname = decodeURIComponent(parsed.pathname); } catch (_) { return null; }
  const parts = pathname.split('/').filter((seg) => seg.length > 0);
  if (parts.length < 2) return null;
  const version = parts[0];
  if (!BUNDLE_VERSION_RE.test(version)) return null;
  const relPath = parts.slice(1).join('/');
  // Exact-key lookup against the verified map is the real gate; this
  // only keeps nonsense (traversal, backslashes, NUL) out of logs.
  if (!relPath || relPath.includes('..') || relPath.includes('\\') || relPath.includes('\0')) return null;
  return { version, relPath };
}

function createVerifiedBundleStore() {
  // Insertion-ordered version -> Map<relPath, Buffer>. The last
  // inserted version is the active one.
  const bundles = new Map();

  function setActive(version, files) {
    if (!BUNDLE_VERSION_RE.test(String(version || ''))) {
      throw new Error(`Invalid bundle version: ${version}`);
    }
    if (!(files instanceof Map) || files.size === 0 || !files.has('index.html')) {
      throw new Error('Verified bundle has no index.html');
    }
    // Re-activating the same version (same-version reload) replaces
    // its bytes with the freshly verified ones and makes it newest.
    bundles.delete(version);
    bundles.set(version, files);
    while (bundles.size > BUNDLE_MAX_RETAINED) {
      bundles.delete(bundles.keys().next().value);
    }
    return bundleEntryUrl(version);
  }

  function remove(version) {
    bundles.delete(version);
  }

  function clear() {
    bundles.clear();
  }

  function activeVersion() {
    let last = null;
    for (const v of bundles.keys()) last = v;
    return last;
  }

  function get(version, relPath) {
    const files = bundles.get(version);
    return files ? files.get(relPath) : undefined;
  }

  // IPC/navigation trust: only the exact entry page of a retained
  // (hash-verified this session) bundle. Subresource URLs, other
  // versions, and lookalike hosts are not trusted senders.
  function isTrustedEntryUrl(rawUrl) {
    const parsed = parseBundleUrl(rawUrl);
    if (!parsed || parsed.relPath !== 'index.html') return false;
    return bundles.has(parsed.version);
  }

  return { setActive, remove, clear, activeVersion, get, isTrustedEntryUrl };
}

// protocol.handle callback factory. ResponseCtor is injectable for
// Node tests (global Response in Electron main and Node >= 18).
function createBundleProtocolHandler(store, ResponseCtor) {
  const Resp = ResponseCtor || (typeof Response === 'function' ? Response : null);
  return async function handleBundleRequest(request) {
    if (!Resp) throw new Error('Response constructor unavailable');
    if (!request || (request.method && request.method !== 'GET')) {
      return new Resp('method not allowed', { status: 405 });
    }
    const parsed = parseBundleUrl(request.url);
    const bytes = parsed ? store.get(parsed.version, parsed.relPath) : undefined;
    if (!bytes) return new Resp('not found', { status: 404 });
    return new Resp(bytes, {
      status: 200,
      headers: {
        'content-type': contentTypeFor(parsed.relPath),
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }
    });
  };
}

// The executed index must be the manifest's index: files['index.html']
// (whose fetched bytes were hash-verified) must carry the same hash
// as the top-level indexSha256 the preflight/pinned checks use.
// Otherwise a manifest could bind the checks to one index and the
// bundle to another.
function assertManifestIndexBinding(manifest) {
  const files = (manifest && typeof manifest === 'object' && manifest.files
    && typeof manifest.files === 'object' && !Array.isArray(manifest.files))
    ? manifest.files : null;
  const indexHash = files && typeof files['index.html'] === 'string'
    ? files['index.html'].trim().toLowerCase() : '';
  const declared = manifest && typeof manifest.indexSha256 === 'string'
    ? manifest.indexSha256.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(indexHash)) {
    throw new Error('Remote manifest files table has no index.html entry');
  }
  if (indexHash !== declared) {
    throw new Error('Remote manifest index.html hash does not match indexSha256');
  }
  return indexHash;
}

module.exports = {
  BUNDLE_SCHEME,
  BUNDLE_HOST,
  BUNDLE_VERSION_RE,
  BUNDLE_MAX_TOTAL_BYTES,
  BUNDLE_MAX_RETAINED,
  bundleEntryUrl,
  parseBundleUrl,
  contentTypeFor,
  createVerifiedBundleStore,
  createBundleProtocolHandler,
  assertManifestIndexBinding
};
