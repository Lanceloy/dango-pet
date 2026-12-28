// R22 final polish: full-function walkthrough automation + doc consistency.
// The smoke script is the release gate; these tests lock that it exists,
// passes, and that the drift it caught in R22 (README/help/changelog
// lagging shipped features, hot-update retry missing 13 scripts) cannot
// silently come back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const FR = require(path.join(ROOT, 'web/engine/first-run.js'));
const C = require(path.join(ROOT, 'web/engine/release-info.js'));

test('r22 smoke: scripts/smoke-check.mjs passes the full walkthrough', () => {
  const out = execFileSync(process.execPath,
    [path.join(ROOT, 'scripts/smoke-check.mjs'), '--json'],
    { cwd: ROOT, encoding: 'utf-8' });
  const report = JSON.parse(out);
  assert.equal(report.ok, true, JSON.stringify(report.results.filter((r) => !r.ok)));
  assert.ok(report.total >= 20, // 21 before paid/pack checks cut
     `smoke checklist shrank: ${report.total}`);
  const groups = new Set(report.results.map((r) => r.group));
  for (const g of ['四工具', '加载与版本', '核心流程', '文档一致性', '发布红线']) {
    assert.ok(groups.has(g), `smoke group missing: ${g}`);
  }
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts.smoke, 'node scripts/smoke-check.mjs');
});

test('r22 hot-update retry: registry covers every script index.html loads', () => {
  const indexHtml = read('web/index.html');
  const loaded = [...indexHtml.matchAll(/src="([^"]+)\?v=/g)].map((m) => m[1]);
  const appJs = read('web/app.js');
  const block = appJs.match(/const MODULE_SCRIPTS = \{([\s\S]*?)\n  \};/);
  assert.ok(block, 'MODULE_SCRIPTS block not found');
  const registered = new Set([...block[1].matchAll(/'([^']+\.js)'/g)].map((m) => m[1]));
  const missing = loaded.filter((p) => p !== 'app.js' && !registered.has(p));
  assert.deepEqual(missing, [], 'scripts without cache-bust retry');
  // Tab/character getters verify registration, not just a global existing.
  assert.match(appJs, /function toolRegistered\(id\)/);
  assert.match(appJs, /getRegisteredIds\(\)\.includes\(id\)/);
  assert.match(appJs, /characters\.get\('cowboy-panda', true\)/);
  assert.match(appJs, /characters\.get\('pixel-cat', true\)/);
  assert.match(appJs, /cursorFollow: \(\) => window\.PetApp && window\.PetApp\.cursorFollow/);
});

test('r22 static help: surviving topics in index.html', () => {
  const indexHtml = read('web/index.html');
  for (const topic of ['音效', '存档与快捷键', '高级']) {
    assert.ok(indexHtml.includes(topic), `static help missing: ${topic}`);
  }
});

test('r22 README: four real tool labels + shipped feature surface', () => {
  const readme = read('README.md');
  for (const id of FR.TAB_IDS) {
    assert.ok(readme.includes(FR.TAB_META[id].label),
      `README missing tab label ${FR.TAB_META[id].label}`);
  }
  for (const feature of ['存档备份', '设置搜索', '快捷键', '像素音效', '绘本描边', '骨骼', '表情',
    'smoke-check']) {
    assert.ok(readme.includes(feature), `README missing feature: ${feature}`);
  }
  // Fact gates stay honest: everything free, unsigned, opt-ins default off.
  for (const phrase of ['全部免费', '未购买商业签名证书', '默认关']) {
    assert.ok(readme.includes(phrase), `README missing fact phrase: ${phrase}`);
  }
  // Tab references use the real in-app labels, not retired emoji names.
  assert.ok(!readme.includes('🎨 换装') && !readme.includes('📡 电报站'),
    'README still uses retired emoji tab names');
});

test('r22 changelog: in-app catalog and docs page agree verbatim', () => {
  const page = read('docs/changelog.html');
  for (const item of C.CHANGELOG[0].items) {
    assert.ok(page.includes(item.zh), `docs changelog drift: ${item.zh.slice(0, 24)}`);
    assert.ok(page.includes(item.en), `docs changelog EN drift: ${item.en.slice(0, 24)}`);
  }
  assert.ok(C.CHANGELOG[0].items.length >= 12);
  // R23 content expansion; R25 night-watch; R26 i18n + a11y appended.
  assert.ok(C.CHANGELOG[0].items.some((i) => /终局打磨/.test(i.zh)));
  assert.ok(C.CHANGELOG[0].items.some((i) => /内容扩充/.test(i.zh)));
  assert.ok(C.CHANGELOG[0].items.some((i) => /守夜人/.test(i.zh)));
  assert.ok(C.CHANGELOG[0].items.some((i) => /走出小镇/.test(i.zh)));
  assert.ok(C.CHANGELOG[0].items.some((i) => /小镇说外语/.test(i.zh))); // R27
  assert.ok(C.CHANGELOG[0].items.some((i) => /商店与明信片说德语/.test(i.zh)));
});
