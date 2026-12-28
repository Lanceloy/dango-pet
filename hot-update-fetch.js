'use strict';

// Hot-update fetch with same-origin redirect following.
//
// Cloudflare Workers static assets canonicalizes HTML paths by default
// (html_handling): GET /index.html -> 307 Location: /, and
// /demo-bone-cat.html -> /demo-bone-cat/. The shell previously fetched
// with redirect:'error', so manifest verification of index.html always
// threw "Attempted to redirect, but redirect policy was 'error'" and
// hot update silently fell back to the local bundle (Lance, 2026-12-28).
//
// Security intent is unchanged: redirects are followed manually, at
// most MAX_REDIRECTS hops, and every hop must stay HTTPS on the exact
// same origin as the original URL. Cross-origin or downgrade redirects
// throw, and the caller falls back to the intact local bundle.
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function fetchFollowingSameOriginRedirects(fetchFn, url, options = {}) {
  const origin = new URL(url).origin;
  let current = url;
  for (let hop = 0; ; hop++) {
    const res = await fetchFn(current, {
      redirect: 'manual',
      cache: 'no-store',
      signal: options.signal
    });
    if (!REDIRECT_STATUSES.has(res.status)) return res;
    const location = res.headers && typeof res.headers.get === 'function'
      ? res.headers.get('location')
      : null;
    if (!location) throw new Error(`Redirect ${res.status} without Location header`);
    if (hop >= MAX_REDIRECTS) throw new Error(`Too many redirects (> ${MAX_REDIRECTS})`);
    const next = new URL(location, current);
    if (next.protocol !== 'https:' || next.origin !== origin) {
      throw new Error(`Blocked cross-origin redirect: ${current} -> ${next.href}`);
    }
    // Drain/cancel the redirect body so the connection is not held open.
    try { if (res.body && typeof res.body.cancel === 'function') await res.body.cancel(); } catch (_) {}
    current = next.href;
  }
}

module.exports = { fetchFollowingSameOriginRedirects, MAX_REDIRECTS };
