const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const { fetchFollowingSameOriginRedirects } = require('../hot-update-fetch.js');
const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const helper = fs.readFileSync(path.join(ROOT, 'hot-update-fetch.js'), 'utf8');

function fakeRes(status, finalUrl) {
  return { status, url: finalUrl, headers: { get: () => null } };
}

test('platform follows same-origin 307 (CF /index.html -> /), final URL validated', async () => {
  const seen = [];
  const fetchFn = async (url, opts) => {
    seen.push([url, opts.redirect]);
    return fakeRes(200, 'https://pet.example/');
  };
  const res = await fetchFollowingSameOriginRedirects(fetchFn, 'https://pet.example/index.html?t=1');
  assert.equal(res.status, 200);
  assert.deepEqual(seen, [['https://pet.example/index.html?t=1', 'follow']]);
});

test('cross-origin and downgrade final URLs are blocked', async () => {
  await assert.rejects(
    fetchFollowingSameOriginRedirects(async () => fakeRes(200, 'https://evil.example/'), 'https://pet.example/app.js'),
    /cross-origin redirect/
  );
  await assert.rejects(
    fetchFollowingSameOriginRedirects(async () => fakeRes(200, 'http://pet.example/app.js'), 'https://pet.example/app.js'),
    /cross-origin redirect/
  );
});

test('empty final URL passes (hash gate still applies); unparseable final URL blocked', async () => {
  const res = await fetchFollowingSameOriginRedirects(async () => fakeRes(200, ''), 'https://pet.example/app.js');
  assert.equal(res.status, 200);
  await assert.rejects(
    fetchFollowingSameOriginRedirects(async () => fakeRes(200, '::not a url::'), 'https://pet.example/app.js'),
    /unparseable final URL/
  );
});

test('no manual/error redirect modes left (Electron net.fetch cancels manual)', () => {
  assert.doesNotMatch(main, /redirect: 'error'/);
  assert.doesNotMatch(helper, /redirect: 'manual'/);
  assert.doesNotMatch(helper, /redirect: 'error'/);
  assert.match(helper, /redirect: 'follow'/);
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
