#!/usr/bin/env node
// smoke-check.mjs — R22 全功能走查清单自动化（零依赖，Node 直接跑）。
//
// 这是发版前一键冒烟：不替代 node --test 的细粒度断言，也不替代
// Windows 实机验收清单（观感/手感只能实机验）；它把「四工具齐不齐、
// 核心流程纯逻辑通不通、README/帮助/changelog 有没有跟功能漂移、
// 版本戳与发布红线守没守」变成一条命令、逐项 PASS/FAIL、失败非零退出。
//
// Usage:
//   node scripts/smoke-check.mjs          # 人读清单
//   node scripts/smoke-check.mjs --json   # 机器读（CI/接力用）
//
// 约定：只读检查，绝不写文件、不联网、不碰存档。新增页签/核心功能时
// 在对应分组加一项，并同步 README——本脚本就是防漂移门禁。
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => readFileSync(join(ROOT, rel), 'utf-8');
const jsonOut = process.argv.includes('--json');

const results = [];
let group = '';
function section(name) { group = name; }
async function check(name, fn) {
  try {
    const note = await fn();
    results.push({ group, name, ok: true, note: note || '' });
  } catch (err) {
    results.push({ group, name, ok: false, note: String((err && err.message) || err) });
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(actual, expected, what) {
  if (actual !== expected) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

const firstRun = require(join(ROOT, 'web/engine/first-run.js'));
const saveVault = require(join(ROOT, 'web/engine/save-vault.js'));
const releaseInfo = require(join(ROOT, 'web/engine/release-info.js'));
const expression = require(join(ROOT, 'web/engine/expression.js'));
const audio = require(join(ROOT, 'web/engine/audio.js'));
const iconSet = require(join(ROOT, 'web/engine/icon-set.js'));

const indexHtml = read('web/index.html');
const appJs = read('web/app.js');
const readme = read('README.md');
const versionJson = JSON.parse(read('web/version.json'));
const pkg = JSON.parse(read('package.json'));

// ---------------------------------------------------------- 四工具走查
section('四工具');
const TAB_FILES = {
  pomodoro: 'web/tools/pomodoro.js', water: 'web/tools/water.js',
  todo: 'web/tools/todo.js', wardrobe: 'web/tools/wardrobe.js'
};
await check('工具目录恰好 4 个（R65 砍游戏层，2026-12-28 砍导入）', () => {
  eq(firstRun.TAB_IDS.length, 4, 'TAB_IDS length');
  eq(new Set(firstRun.TAB_IDS).size, 4, 'TAB_IDS unique');
  for (const id of firstRun.TAB_IDS) assert(TAB_FILES[id], `no tool file mapped for tool ${id}`);
  return firstRun.TAB_IDS.join(', ');
});
await check('每工具文件真实注册同 id，order 唯一且为 1–4', () => {
  const orders = [];
  for (const id of firstRun.TAB_IDS) {
    const src = read(TAB_FILES[id]);
    const m = src.match(/tools\.register\(\{[^}]*?id:\s*'([^']+)'[^}]*?order:\s*(\d+)/s);
    assert(m, `${TAB_FILES[id]}: no tools.register id/order found`);
    eq(m[1], id, `${TAB_FILES[id]} register id`);
    orders.push(Number(m[2]));
  }
  eq(orders.slice().sort((a, b) => a - b).join(','), '1,2,3,4', 'tool orders');
});
await check('每工具有标签/简介/暖棕图标，图标名在图标表内', () => {
  for (const id of firstRun.TAB_IDS) {
    const meta = firstRun.TAB_META[id];
    assert(meta && meta.label && meta.blurb, `TAB_META incomplete: ${id}`);
    const icon = iconSet.TAB_ICONS[id];
    assert(icon && iconSet.hasIcon(icon), `tab icon missing: ${id}`);
  }
  return firstRun.TAB_IDS.map((id) => firstRun.TAB_META[id].label).join('/');
});
await check('使用记录：已删工具 id 从旧存档丢弃，计数封顶', () => {
  const usage = firstRun.sanitizeUsage({
    wardrobe: { count: 5000, lastAt: 1 }, town: { count: 9, lastAt: 1 }
  });
  eq(Object.keys(usage).join(','), 'wardrobe', 'deleted tool ids dropped');
  eq(usage.wardrobe.count, 999, 'count capped');
});
await check('index.html 加载全部工具脚本，registry 提供 activateTab 深链', () => {
  for (const id of firstRun.TAB_IDS) {
    assert(indexHtml.includes(`src="${TAB_FILES[id].replace('web/', '')}?v=`), `index.html missing ${TAB_FILES[id]}`);
  }
  assert(read('web/tools/registry.js').includes('activateTab'), 'registry.activateTab missing');
});

// ---------------------------------------------------------- 加载与版本
section('加载与版本');
await check('index.html 每个脚本文件都存在，?v= 版本戳与 meta/version.json 三处一致', () => {
  const srcs = [...indexHtml.matchAll(/src="([^"]+)\?v=([^"]+)"/g)];
  assert(srcs.length >= 40, `expected >=40 versioned scripts, got ${srcs.length}`);
  for (const [, path, stamp] of srcs) {
    assert(existsSync(join(ROOT, 'web', path)), `missing script file web/${path}`);
    eq(stamp, versionJson.version, `stamp of ${path}`);
  }
  const meta = indexHtml.match(/<meta name="app-version" content="([^"]+)"/);
  assert(meta, 'app-version meta missing');
  eq(meta[1], versionJson.version, 'meta stamp vs version.json');
  return `${srcs.length} scripts @ ${versionJson.version}`;
});
await check('app.js 缺模块重试注册表覆盖 index.html 全部引擎/工具脚本', () => {
  const block = appJs.match(/const MODULE_SCRIPTS = \{([\s\S]*?)\n  \};/);
  assert(block, 'MODULE_SCRIPTS not found in app.js');
  const registered = new Set([...block[1].matchAll(/'([^']+\.js)'/g)].map((m) => m[1]));
  const loaded = [...indexHtml.matchAll(/src="([^"]+)\?v=/g)].map((m) => m[1]);
  const missing = loaded.filter((p) => p !== 'app.js' && !registered.has(p));
  eq(missing.join(','), '', 'scripts loaded but not in MODULE_SCRIPTS');
  return `${registered.size} modules registered`;
});
await check('版本号五处一致：package/shell-config/release-info/README/docs', () => {
  const shell = JSON.parse(read('shell-config.json'));
  eq(shell.shellVersion, pkg.version, 'shellVersion');
  eq(releaseInfo.APP_VERSION, pkg.version, 'releaseInfo APP_VERSION');
  assert(readme.includes(`DangoPet_v${pkg.version}.exe`), 'README exe name version drift');
  for (const page of ['docs/index.html', 'docs/changelog.html', 'docs/privacy.html']) {
    assert(read(page).includes(pkg.version), `${page} missing version ${pkg.version}`);
  }
  return `v${pkg.version}`;
});

// ---------------------------------------------------------- 核心流程
section('核心流程');
await check('首次一分钟：披露文案三语在位，邀请已删除', () => {
  assert(firstRun.first60Copy('hookDisclosure', 'zh').includes('永不读你按了哪个键'), 'zh disclosure');
  assert(firstRun.first60Copy('hookDisclosure', 'en').includes('never read which key'), 'en disclosure');
  eq(firstRun.first60Copy('invite', 'zh'), '', 'naming/partner invite deleted');
});
await check('存档备份往返：校验码防篡改，license 凭证永不进文件', () => {
  const backup = saveVault.buildBackup(
    { characterId: 'cowboy-panda', license: { token: 'SMOKE-SECRET' } },
    { appVersion: pkg.version, now: 1766800000000 });
  const text = saveVault.serializeBackup(backup);
  assert(!text.includes('SMOKE-SECRET'), 'credential leaked into backup');
  eq(saveVault.parseBackup(text).ok, true, 'backup roundtrip');
  eq(saveVault.parseBackup(text.replace('cowboy-panda', 'pixel-catx')).ok, false, 'tampered backup accepted');
});
await check('设置搜索深链有效；快捷键 7 动作默认唯一、匹配与输入框守卫', () => {
  eq(saveVault.SETTINGS.length, 19, 'settings catalog');
  const webSrc = firstRun.TAB_IDS.map((id) => read(TAB_FILES[id])).join('\n') +
    read('web/tools/settings-care.js') + indexHtml;
  for (const s of saveVault.SETTINGS) {
    assert(firstRun.TAB_IDS.includes(s.tabId), `setting ${s.id} tabId invalid`);
    if (s.focusId) assert(webSrc.includes(s.focusId), `setting ${s.id} focusId ${s.focusId} not in source`);
  }
  assert(saveVault.searchSettings('备份').some((s) => s.id === 'backup'), 'search 备份');
  const defaults = saveVault.defaultShortcuts();
  eq(Object.keys(defaults).length, 7, 'shortcut actions');
  eq(new Set(Object.values(defaults)).size, 7, 'shortcut defaults unique');
  eq(saveVault.matchShortcut(defaults, { key: 't', altKey: true }), 'toggle-toolbox', 'Alt+T match');
  eq(saveVault.matchShortcut(defaults, { key: 't', altKey: true, target: { tagName: 'INPUT' } }), null, 'editable guard');
});
await check('表情谱/音效：14 情绪锚点、音效默认关', () => {
  eq(Object.keys(expression.EMOTIONS).length, 14, 'emotion anchors');
  const face = expression.restingExpression(80, 70);
  assert(face.eyeOpen > 0 && face.eyeOpen <= 1.2, 'resting face eyeOpen range');
  eq(audio.resolveSettings(null, null).enabled, false, 'SFX must default off');
  eq(Object.keys(audio.SFX_CATALOG).length, 18, 'SFX catalog size');
});
await check('无付费层：付费/导入/自留文件不存在，旧存档字段兼容', () => {
  for (const rel of ['web/engine/license.js', 'web/engine/commerce.js',
    'web/tools/importer.js', 'web/engine/pet-pack.js', 'web/engine/pack-host.js',
    'web/characters/lilith', 'web/characters/reborn']) {
    assert(!existsSync(join(ROOT, rel)), `cut file still present: ${rel}`);
  }
  // Old save with legacy paid/import records: backup keeps unknown
  // keys as inert data, never crashes, license token never exported.
  const backup = saveVault.buildBackup(
    { characterId: 'lilith-succubus', pro: true, license: { token: 'OLD' },
      customCharacters: [{ id: 'x' }], 'petPacks.v1': { packs: [] } },
    { appVersion: pkg.version });
  const parsed = saveVault.parseBackup(saveVault.serializeBackup(backup));
  eq(parsed.ok, true, 'legacy backup parses');
  assert(!saveVault.serializeBackup(backup).includes('OLD'), 'legacy token leaked');
  eq(saveVault.previewBackup(parsed.backup).characterId, 'lilith-succubus', 'preview legacy char');
});

// ------------------------------------------------- README 一致性
section('文档一致性');
await check('README 提到全部四工具真实标签（与 TAB_META 同名）', () => {
  const missing = firstRun.TAB_IDS
    .map((id) => firstRun.TAB_META[id].label)
    .filter((label) => !readme.includes(label));
  eq(missing.join(','), '', 'README missing tab labels');
});
await check('README 覆盖核心功能面（备份/快捷键/音效/绘本/骨骼）', () => {
  const features = ['存档备份', '设置搜索', '快捷键', '像素音效', '绘本描边', '骨骼', '表情'];
  const missing = features.filter((f) => !readme.includes(f));
  eq(missing.join(','), '', 'README missing features');
});
await check('README 事实门禁：全免费/无付费/未签名/默认关', () => {
  for (const phrase of ['全部免费', '未购买商业签名证书', '默认关']) {
    assert(readme.includes(phrase), `README missing fact phrase: ${phrase}`);
  }
  for (const banned of ['¥18', '试用 Pro', 'afdian', '爱发电']) {
    assert(!readme.includes(banned), `README still carries paid copy: ${banned}`);
  }
});
await check('更新日志应用内与 docs 双处逐条一致', () => {
  const docsChangelog = read('docs/changelog.html');
  for (const item of releaseInfo.CHANGELOG[0].items) {
    assert(docsChangelog.includes(item.zh), `docs changelog missing: ${item.zh.slice(0, 24)}…`);
  }
  return `changelog ${releaseInfo.CHANGELOG[0].items.length} 条双处一致`;
});

// ---------------------------------------------------------- 发布红线
section('发布红线');
await check('自用 IP 已删：源码/manifest 均无 lilith/reborn', () => {
  assert(!existsSync(join(ROOT, 'web/characters/lilith')), 'lilith dir present');
  assert(!existsSync(join(ROOT, 'web/characters/reborn')), 'reborn dir present');
  for (const rel of Object.keys(versionJson.files)) {
    assert(!rel.startsWith('characters/reborn/') && !rel.startsWith('characters/lilith/'),
      `manifest leaks IP file ${rel}`);
  }
  return `manifest ${Object.keys(versionJson.files).length} 文件无 IP`;
});
await check('bat 纯 ASCII + CRLF；docs 零外部请求（无 http 资源引用）', () => {
  for (const bat of readdirSync(ROOT).filter((f) => f.endsWith('.bat'))) {
    const buf = readFileSync(join(ROOT, bat));
    assert(buf.every((b) => b < 128), `${bat} not pure ASCII`);
    assert(!/(^|[^\r])\n/.test(buf.toString('latin1')), `${bat} has bare LF`);
  }
  for (const page of ['docs/index.html', 'docs/playground.html', 'docs/privacy.html', 'docs/changelog.html']) {
    const html = read(page);
    assert(!/(src|href)="https?:\/\//.test(html), `${page} loads external resource`);
  }
});
await check('web 源码无 console.log/TODO/FIXME 残留', () => {
  const bad = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (name.endsWith('.js')) {
        const src = readFileSync(full, 'utf-8');
        if (/console\.log\(|\bTODO(?::|\s)|\bFIXME\b/.test(src)) bad.push(full.replace(ROOT + '/', ''));
      }
    }
  };
  walk(join(ROOT, 'web'));
  eq(bad.join(','), '', 'console.log/TODO/FIXME leftovers');
});

// ---------------------------------------------------------- 汇总
const failed = results.filter((r) => !r.ok);
if (jsonOut) {
  console.log(JSON.stringify({ ok: failed.length === 0, total: results.length, failed: failed.length, results }, null, 2));
} else {
  let lastGroup = '';
  for (const r of results) {
    if (r.group !== lastGroup) { console.log(`\n[${r.group}]`); lastGroup = r.group; }
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.note ? ` — ${r.note}` : ''}`);
  }
  console.log(`\nsmoke-check: ${results.length - failed.length}/${results.length} passed` +
    (failed.length ? `, ${failed.length} FAILED` : ''));
}
process.exit(failed.length ? 1 : 0);
