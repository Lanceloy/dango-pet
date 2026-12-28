const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const { fetchFollowingSameOriginRedirects } = require('../hot-update-fetch.js');
const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function fakeRes(status, location) {
  return {
    status,
    headers: { get: (n) => (n.toLowerCase() === 'location' ? location : null) },
    body: { cancel: async () => {} }
  };
}

test('same-origin 307 (CF /index.html -> /) is followed', async () => {
  const seen = [];
  const fetchFn = async (url, opts) => {
    seen.push([url, opts.redirect]);
    return url.includes('/index.html') ? fakeRes(307, '/') : fakeRes(200, null);
  };
  const res = await fetchFollowingSameOriginRedirects(fetchFn, 'https://pet.example/index.html?t=1');
  assert.equal(res.status, 200);
  assert.deepEqual(seen, [
    ['https://pet.example/index.html?t=1', 'manual'],
    ['https://pet.example/', 'manual']
  ]);
});

test('cross-origin and downgrade redirects are blocked', async () => {
  await assert.rejects(
    fetchFollowingSameOriginRedirects(async () => fakeRes(302, 'https://evil.example/'), 'https://pet.example/app.js'),
    /cross-origin redirect/
  );
  await assert.rejects(
    fetchFollowingSameOriginRedirects(async () => fakeRes(302, 'http://pet.example/'), 'https://pet.example/app.js'),
    /cross-origin redirect/
  );
});

test('redirect loop hits hop cap; missing Location throws', async () => {
  await assert.rejects(
    fetchFollowingSameOriginRedirects(async () => fakeRes(307, '/loop'), 'https://pet.example/loop'),
    /Too many redirects/
  );
  await assert.rejects(
    fetchFollowingSameOriginRedirects(async () => fakeRes(307, null), 'https://pet.example/x'),
    /without Location/
  );
});

test('main.js uses same-origin redirect fetch, no redirect:error left', () => {
  assert.doesNotMatch(main, /redirect: 'error'/);
  assert.match(main, /require\('\.\/hot-update-fetch\.js'\)/);
  assert.equal((main.match(/fetchFollowingSameOriginRedirects\(fetchFn, url/g) || []).length, 2);
});

test('manifest verify fetches directory root for index.html entries', () => {
  assert.match(main, /relPath === 'index\.html' \? ''/);
  assert.match(main, /endsWith\('\/index\.html'\)/);
});

test('hot-update-fetch.js ships in the EXE build files', () => {
  assert.ok(pkg.build.files.includes('hot-update-fetch.js'));
});
