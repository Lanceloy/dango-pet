'use strict';

// Hot-update fetch with same-origin redirect validation.
//
// Cloudflare Workers static assets canonicalizes HTML paths by default
// (html_handling): GET /index.html -> 307 Location: /, and
// /demo-bone-cat.html -> /demo-bone-cat/.
//
// History: redirect:'error' rejected those hops outright (Lance,
// 2026-12-28 10:05), and redirect:'manual' does not work in Electron's
// net.fetch (Chromium network stack): it throws "Redirect was
// cancelled" instead of returning the redirect response (Lance,
// 2026-12-28 10:26, after R63). So redirects are followed by the
// platform (redirect:'follow', supported by both net.fetch and
// undici) and the FINAL url is validated afterwards: it must stay
// HTTPS on the exact same origin as the request, otherwise we throw
// and the caller falls back to the intact local bundle. Requests are
// plain GETs with no credentials or custom headers, and every
// hot-update payload is additionally SHA-256 verified against the
// manifest before use, so a cross-origin hop cannot inject content.
async function fetchFollowingSameOriginRedirects(fetchFn, url, options = {}) {
  const origin = new URL(url).origin;
  const res = await fetchFn(url, {
    redirect: 'follow',
    cache: 'no-store',
    signal: options.signal
  });
  // res.url is the final URL after redirects (net.fetch and undici
  // both populate it). If an implementation leaves it empty, there is
  // nothing to validate against; the manifest hash check still gates
  // every payload.
  if (res && typeof res.url === 'string' && res.url) {
    let finalUrl;
    try { finalUrl = new URL(res.url); } catch (_) {
      throw new Error(`Blocked unparseable final URL: ${res.url}`);
    }
    if (finalUrl.protocol !== 'https:' || finalUrl.origin !== origin) {
      throw new Error(`Blocked cross-origin redirect: ${url} -> ${finalUrl.href}`);
    }
  }
  return res;
}

module.exports = { fetchFollowingSameOriginRedirects };
