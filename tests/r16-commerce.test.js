// R16: commercialization — Pro value page facts, 7-day trial that never
// locks companionship, activation UX, pricing/landing consistency,
// what's-new + feedback entry. Pricing is undecided and must stay an
// explicit placeholder on every surface.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const C = require('../web/engine/commerce.js');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const DAY = 24 * 60 * 60 * 1000;

function loadLicense(extraSandbox = {}) {
  const window = {};
  const sandbox = Object.assign({
    window,
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, TextDecoder, Buffer,
    crypto: globalThis.crypto,
    AbortController, URL,
    fetch: () => Promise.reject(new Error('offline'))
  }, extraSandbox);
  vm.createContext(sandbox);
  // Same load order as web/index.html: commerce before license.
  vm.runInContext(read('web/engine/commerce.js'), sandbox);
  vm.runInContext(read('web/engine/license.js'), sandbox);
  return window.PetApp.license;
}
function memStorage(seed) {
  const store = new Map(Object.entries(seed || {}));
  return {
    store,
    get: (k, d) => (store.has(k) ? store.get(k) : d),
    set: (k, v) => store.set(k, v),
    flush() {}
  };
}

test('r16 pricing: placeholder is explicit, buyout not subscription', () => {
  assert.equal(C.PRICING.status, 'pending');
  assert.equal(C.PRICING.subscription, false);
  assert.match(C.PRICING.rangeZh, /¥18–30/);
  assert.match(C.PRICING.pendingZh, /待拍板/);
  assert.match(C.PRICING.purchaseZh, /待公布/);
  // Every public surface carries the same placeholder, none invents a price.
  for (const rel of ['docs/index.html', 'docs/changelog.html', 'README.md']) {
    const text = read(rel);
    assert.match(text, /¥18–30/, rel);
    assert.match(text, /待拍板/, rel);
  }
  assert.doesNotMatch(read('README.md'), /Pro 专属原创皮肤|获取 Pro 永久激活码/);
});

test('r16 boundary: free keeps companionship, Pro is identity layer only', () => {
  const freeZh = C.FREE_FEATURES.map((f) => f.zh).join(' ');
  const proZh = C.PRO_FEATURES.map((f) => f.zh).join(' ');
  assert.match(freeZh, /双宠/);
  assert.match(freeZh, /1 个自定义导入槽位/);
  assert.equal(C.FREE_CUSTOM_CHAR_LIMIT, 1);
  assert.match(read('web/engine/license.js'), /freeCustomCharLimit:\s*1/);
  assert.match(proZh, /不限量/);
  assert.match(proZh, /导出宠物包/);
  assert.doesNotMatch(proZh, /双宠|小镇|番茄|明信片|GIF/);
  assert.match(C.COMPANION_PROMISE.zh, /永不收费/);
  // Landing free/pro cards mirror the catalog.
  const landing = read('docs/index.html');
  for (const f of C.FREE_FEATURES) assert.ok(landing.includes(f.zh), f.zh);
  for (const f of C.PRO_FEATURES) assert.ok(landing.includes(f.zh), f.zh);
});

test('r16 trial pure rules: sanitize caps duration, status lifecycle', () => {
  assert.equal(C.TRIAL_DAYS, 7);
  assert.deepEqual(C.sanitizeTrial(null),
    { startedAt: 0, expiresAt: 0, lastSeenAt: 0, used: false });
  assert.deepEqual(C.sanitizeTrial('junk'),
    { startedAt: 0, expiresAt: 0, lastSeenAt: 0, used: false });
  const t0 = 1_700_000_000_000;
  // Hand-edited record claiming a year gets capped to 7 days.
  const capped = C.sanitizeTrial({ startedAt: t0, expiresAt: t0 + 365 * DAY, used: true });
  assert.equal(capped.expiresAt, t0 + C.TRIAL_MS);
  const rec = C.startTrialRecord(t0);
  assert.equal(C.trialStatus(rec, t0).status, 'active');
  assert.equal(C.trialStatus(rec, t0).daysLeft, 7);
  assert.equal(C.trialStatus(rec, t0 + 6.5 * DAY).daysLeft, 1);
  assert.equal(C.trialStatus(rec, t0 + C.TRIAL_MS).status, 'expired');
  assert.equal(C.trialStatus(null, t0).status, 'available');
  // Clock rollback cannot stretch: lastSeenAt is the floor.
  const seen = { ...rec, lastSeenAt: t0 + 6 * DAY };
  assert.equal(C.trialStatus(seen, t0).daysLeft, 1);
  assert.match(C.trialStatusText(C.trialStatus(rec, t0), 'zh'), /还剩 7 天/);
  assert.match(C.trialStatusText({ status: 'expired' }, 'zh'), /陪伴照常/);
});

test('r16 trial in license: start once, access without paid Pro, expiry keeps gate honest', () => {
  let now = Date.now();
  class FakeDate extends Date { static now() { return now; } }
  const lic = loadLicense({ Date: FakeDate });
  const storage = memStorage();
  lic.init(storage);
  assert.equal(lic.isPro(), false);
  assert.equal(lic.hasProAccess(), false);
  assert.equal(lic.canAddCustomCharacter(1).allowed, false);
  assert.match(lic.canAddCustomCharacter(1).reason, /试用 Pro 7 天/);

  const started = lic.startTrial();
  assert.equal(started.ok, true);
  assert.equal(lic.isPro(), false, 'trial is not paid Pro');
  assert.equal(lic.hasProAccess(), true);
  assert.equal(lic.canAddCustomCharacter(99).allowed, true);
  assert.equal(lic.getState().trial.status, 'active');
  assert.equal(lic.getState().hasProAccess, true);
  assert.equal(lic.startTrial().code, 'trial-active');
  // Persisted for restart.
  const saved = storage.store.get('license');
  assert.equal(saved.trial.used, true);
  assert.equal(saved.isPro, false);

  now += 8 * DAY;
  assert.equal(lic.hasProAccess(), false, 'expired trial grants nothing');
  assert.equal(lic.getState().trial.status, 'expired');
  assert.equal(lic.startTrial().code, 'trial-used');
  // Expiry copy promises no lockout of what already exists.
  assert.match(lic.canAddCustomCharacter(5).reason, /不会被锁/);
  assert.equal(lic.canAddCustomCharacter(0).allowed, true, 'free slot still works');
});

test('r16 trial restore: capped, rollback-proof, paid Pro unaffected', () => {
  const now = Date.now();
  const lic = loadLicense();
  lic.init(memStorage({
    license: {
      deviceId: 'DP-AAAA-BBBB-CCCC', isPro: false, token: null,
      trial: { startedAt: now - DAY, expiresAt: now + 365 * DAY, lastSeenAt: now, used: true }
    }
  }));
  const st = lic.getTrialStatus();
  assert.equal(st.status, 'active');
  assert.ok(st.daysLeft <= 6, 'forged year-long trial capped, daysLeft=' + st.daysLeft);

  const lic2 = loadLicense();
  lic2.init(memStorage({
    license: {
      deviceId: 'DP-AAAA-BBBB-CCCC', isPro: true, keyMask: 'DANGO****TEST',
      activatedAt: new Date(now).toISOString(), verifiedAt: now, expiresAt: null,
      token: 'opaque-token-123456', provider: 'cloud',
      trial: { startedAt: now - 30 * DAY, expiresAt: now - 23 * DAY, used: true }
    }
  }));
  assert.equal(lic2.isPro(), true);
  assert.equal(lic2.hasProAccess(), true, 'expired trial never demotes paid Pro');
  assert.equal(lic2.startTrial().code, 'already-pro');
});

test('r16 activation UX: key normalization and error codes', async () => {
  const lic = loadLicense();
  lic.init(memStorage());
  assert.equal(lic._internals.normalizeKey('  dango pro\n1234 '), 'DANGOPRO1234');
  const empty = await lic.activate('   ');
  assert.equal(empty.code, 'empty');
  // Offline fetch in the sandbox: network code, key not consumed wording.
  const net = await lic.activate('DANGO-TEST-KEY');
  assert.equal(net.ok, false);
  assert.equal(net.code, 'network');
  assert.match(net.message, /还没被使用/);
});

test('r16 gates: importer/post-office use trial access, companionship ungated', () => {
  const importer = read('web/tools/importer.js');
  const post = read('web/tools/post-office.js');
  assert.match(importer, /hasProAccess/);
  assert.match(post, /hasProAccess/);
  assert.match(importer, /免费试用 7 天/);
  assert.match(post, /免费试用 7 天/);
  // Duo/town/tools never consult the license (R6 rule still holds).
  for (const rel of ['web/tools/duo-station.js', 'web/tools/town.js',
    'web/tools/pomodoro.js', 'web/tools/water.js', 'web/tools/todo.js']) {
    assert.doesNotMatch(read(rel), /hasProAccess|license\.isPro/, rel);
  }
});

test('r16 value page wiring: catalog-rendered compare, trial, two-step unbind', () => {
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /Pro 价值页/);
  assert.match(wardrobe, /commerce\.FREE_FEATURES/);
  assert.match(wardrobe, /commerce\.PRO_FEATURES/);
  assert.match(wardrobe, /commerce\.PRICING/);
  assert.match(wardrobe, /startTrial\(\)/);
  assert.match(wardrobe, /licDeactivateArmed/);
  assert.match(wardrobe, /再点一次确认解绑/);
  assert.match(wardrobe, /btn-lic-copy-device/);
  assert.match(wardrobe, /licInput\.addEventListener\('keydown'/);
  // No IP character promised as a Pro perk anywhere in the value flow.
  assert.doesNotMatch(wardrobe, /莉莉丝与无限导入/);
  // Module registered for hot-update completeness, loaded before license.
  const index = read('web/index.html');
  assert.ok(index.indexOf('engine/commerce.js') < index.indexOf('engine/license.js'));
  const app = read('web/app.js');
  assert.match(app, /commerce: 'engine\/commerce\.js'/);
  assert.match(app, /PetApp\.commerce/);
});

test('r16 changelog: catalog, in-app panel and docs page agree', () => {
  assert.equal(C.APP_VERSION, '1.2.0');
  assert.equal(C.CHANGELOG[0].version, C.APP_VERSION);
  assert.ok(C.CHANGELOG[0].items.length >= 6);
  const page = read('docs/changelog.html');
  for (const item of C.CHANGELOG[0].items) {
    // Docs page may append the trial clause to the post-office line.
    assert.ok(page.includes(item.zh.slice(0, 18)), item.zh.slice(0, 18));
  }
  assert.match(page, /id="feedback"/);
  assert.match(page, /反馈联系方式待公布/); // R58: pending stated plainly
  const guide = read('web/tools/guide-ui.js');
  assert.match(guide, /新版看点/);
  assert.match(guide, /commerce\.CHANGELOG/);
  // Landing + privacy link to the changelog; no external requests added.
  assert.match(read('docs/index.html'), /changelog\.html/);
  assert.match(read('docs/privacy.html'), /changelog\.html/);
  assert.doesNotMatch(page, /https?:\/\//);
});

test('r16 feedback: whitelisted report, local-only, contact placeholder', () => {
  const report = C.buildFeedbackReport({
    version: '1.2.0', build: '20261227-024500', shell: 'Windows 桌面版',
    plan: 'trial', message: '摸头没反应\n重启恢复',
    token: 'SECRET-TOKEN', key: 'DANGO-SECRET', deviceId: 'DP-AAAA-BBBB-CCCC'
  });
  assert.match(report, /v1\.2\.0/);
  assert.match(report, /Pro 试用中/);
  assert.match(report, /摸头没反应\n重启恢复/);
  assert.doesNotMatch(report, /SECRET|DP-AAAA/);
  assert.equal(C.FEEDBACK_CONTACT.status, 'pending');
  assert.match(C.FEEDBACK_CONTACT.zh, /需核实/);
  const guide = read('web/tools/guide-ui.js');
  assert.match(guide, /buildFeedbackReport/);
  assert.match(guide, /不会自动发送|不会自动上传/);
  // Privacy page discloses trial + feedback stay local.
  assert.match(read('docs/privacy.html'), /试用只在本机计时/);
});

test('r16 help center: Pro/trial/activation/feedback entries searchable', () => {
  const FR = require('../web/engine/first-run.js');
  const pro = FR.HELP_SECTIONS.find((s) => s.id === 'pro');
  assert.ok(pro && pro.items.length >= 4);
  assert.ok(FR.searchHelp('试用').some((s) => s.id === 'pro'));
  assert.ok(FR.searchHelp('激活码').some((s) => s.id === 'pro'));
  assert.ok(FR.searchHelp('反馈').length >= 1);
  for (const item of pro.items) {
    if (item.tabId) assert.ok(FR.TAB_META[item.tabId], item.title);
  }
});
