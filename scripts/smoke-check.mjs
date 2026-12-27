#!/usr/bin/env node
// smoke-check.mjs — R22 全功能走查清单自动化（零依赖，Node 直接跑）。
//
// 这是发版前一键冒烟：不替代 node --test 的细粒度断言，也不替代
// Windows 实机验收清单（观感/手感只能实机验）；它把「十页签齐不齐、
// 核心流程纯逻辑通不通、README/帮助/changelog 有没有跟功能漂移、
// 版本戳与发布红线守没守」变成一条命令、逐项 PASS/FAIL、失败非零退出。
//
// Usage:
//   node scripts/smoke-check.mjs          # 人读清单
//   node scripts/smoke-check.mjs --json   # 机器读（CI/接力用）
//
// 约定：只读检查，绝不写文件、不联网、不碰存档。新增页签/核心功能时
// 在对应分组加一项，并同步 README 与帮助中心——本脚本就是防漂移门禁。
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
const commerce = require(join(ROOT, 'web/engine/commerce.js'));
const petPack = require(join(ROOT, 'web/engine/pet-pack.js'));
const journal = require(join(ROOT, 'web/engine/town-journal.js'));
const expression = require(join(ROOT, 'web/engine/expression.js'));
const audio = require(join(ROOT, 'web/engine/audio.js'));
const season = require(join(ROOT, 'web/engine/season-env.js'));
const iconSet = require(join(ROOT, 'web/engine/icon-set.js'));

const indexHtml = read('web/index.html');
const appJs = read('web/app.js');
const readme = read('README.md');
const versionJson = JSON.parse(read('web/version.json'));
const pkg = JSON.parse(read('package.json'));

// ---------------------------------------------------------- 十页签走查
section('十页签');
const TAB_FILES = {
  pomodoro: 'web/tools/pomodoro.js', water: 'web/tools/water.js',
  todo: 'web/tools/todo.js', wardrobe: 'web/tools/wardrobe.js',
  town: 'web/tools/town.js', 'duo-station': 'web/tools/duo-station.js',
  mischief: 'web/tools/mischief.js', importer: 'web/tools/importer.js',
  'status-hook': 'web/tools/status-hook.js', 'post-office': 'web/tools/post-office.js'
};
await check('页签目录恰好 10 个、三组（日常/陪伴/进阶）各签只出现一次', () => {
  eq(firstRun.TAB_IDS.length, 10, 'TAB_IDS length');
  eq(new Set(firstRun.TAB_IDS).size, 10, 'TAB_IDS unique');
  eq(firstRun.TAB_GROUPS.length, 3, 'TAB_GROUPS length');
  eq(firstRun.TAB_GROUPS.map((g) => g.label).join('/'), '日常/陪伴/进阶', 'group labels');
  for (const id of firstRun.TAB_IDS) assert(TAB_FILES[id], `no tool file mapped for tab ${id}`);
  return firstRun.TAB_IDS.join(', ');
});
await check('每页签工具文件真实注册同 id，order 唯一且为 1–10', () => {
  const orders = [];
  for (const id of firstRun.TAB_IDS) {
    const src = read(TAB_FILES[id]);
    const m = src.match(/tools\.register\(\{[^}]*?id:\s*'([^']+)'[^}]*?order:\s*(\d+)/s);
    assert(m, `${TAB_FILES[id]}: no tools.register id/order found`);
    eq(m[1], id, `${TAB_FILES[id]} register id`);
    orders.push(Number(m[2]));
  }
  eq(orders.slice().sort((a, b) => a - b).join(','), '1,2,3,4,5,6,7,8,9,10', 'tab orders');
});
await check('每页签有标签/简介/搜索别名/暖棕图标，图标名在图标表内', () => {
  for (const id of firstRun.TAB_IDS) {
    const meta = firstRun.TAB_META[id];
    assert(meta && meta.label && meta.blurb && meta.keywords, `TAB_META incomplete: ${id}`);
    const icon = iconSet.TAB_ICONS[id];
    assert(icon && iconSet.hasIcon(icon), `tab icon missing: ${id}`);
  }
  return firstRun.TAB_IDS.map((id) => firstRun.TAB_META[id].label).join('/');
});
await check('页签搜索/置顶/常用：搜「星星」命中小镇，置顶封顶 3', () => {
  assert(firstRun.searchTabs('星星').includes('town'), 'search 星星 should hit town');
  assert(firstRun.searchTabs('喝水')[0] === 'water', 'search 喝水 should rank water first');
  eq(firstRun.searchTabs('').length, 10, 'empty search returns all tabs');
  let pins = [];
  for (const id of ['town', 'water', 'todo']) pins = firstRun.togglePin(pins, id).pins;
  eq(firstRun.togglePin(pins, 'wardrobe').ok, false, '4th pin must be refused');
});
await check('index.html 按序加载全部页签脚本，registry 提供 activateTab 深链', () => {
  for (const id of firstRun.TAB_IDS) {
    assert(indexHtml.includes(`src="${TAB_FILES[id].replace('web/', '')}?v=`), `index.html missing ${TAB_FILES[id]}`);
  }
  assert(read('web/tools/registry.js').includes('activateTab'), 'registry.activateTab missing');
});

// ---------------------------------------------------------- 加载与版本
section('加载与版本');
await check('index.html 每个脚本文件都存在，?v= 版本戳与 meta/version.json 三处一致', () => {
  const srcs = [...indexHtml.matchAll(/src="([^"]+)\?v=([^"]+)"/g)];
  assert(srcs.length >= 50, `expected >=50 versioned scripts, got ${srcs.length}`);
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
await check('版本号五处一致：package/shell-config/commerce/README/docs', () => {
  const shell = JSON.parse(read('shell-config.json'));
  eq(shell.shellVersion, pkg.version, 'shellVersion');
  eq(commerce.APP_VERSION, pkg.version, 'commerce APP_VERSION');
  assert(readme.includes(`DangoPet_v${pkg.version}.exe`), 'README exe name version drift');
  for (const page of ['docs/index.html', 'docs/changelog.html', 'docs/privacy.html']) {
    assert(read(page).includes(pkg.version), `${page} missing version ${pkg.version}`);
  }
  return `v${pkg.version}`;
});

// ---------------------------------------------------------- 核心流程
section('核心流程');
await check('入镇仪式：起名校验/三件小事/老用户不被 ambush', () => {
  eq(firstRun.validatePetName(' 小镇长 ').name, '小镇长', 'name trim');
  eq(firstRun.validatePetName('').ok, false, 'empty name refused');
  eq(firstRun.STARTER_TASKS.length, 3, 'starter tasks');
  eq(firstRun.shouldShowCeremony({}), true, 'new user should see ceremony');
  eq(firstRun.shouldShowCeremony({ hasSeenOnboarding: true }), false, 'legacy user ambushed');
  eq(firstRun.shouldShowCeremony({ openDays: 5 }), false, 'returning user ambushed');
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
await check('设置搜索 26 条深链有效；快捷键 8 动作默认唯一、匹配与输入框守卫', () => {
  eq(saveVault.SETTINGS.length, 26, 'settings catalog');
  const webSrc = firstRun.TAB_IDS.map((id) => read(TAB_FILES[id])).join('\n') +
    read('web/tools/settings-care.js') + read('web/tools/guide-ui.js') + indexHtml;
  for (const s of saveVault.SETTINGS) {
    assert(firstRun.TAB_IDS.includes(s.tabId), `setting ${s.id} tabId invalid`);
    if (s.focusId) assert(webSrc.includes(s.focusId), `setting ${s.id} focusId ${s.focusId} not in source`);
  }
  assert(saveVault.searchSettings('备份').some((s) => s.id === 'backup'), 'search 备份');
  const defaults = saveVault.defaultShortcuts();
  eq(Object.keys(defaults).length, 8, 'shortcut actions');
  eq(new Set(Object.values(defaults)).size, 8, 'shortcut defaults unique');
  eq(saveVault.matchShortcut(defaults, { key: 't', altKey: true }), 'toggle-toolbox', 'Alt+T match');
  eq(saveVault.matchShortcut(defaults, { key: 't', altKey: true, target: { tagName: 'INPUT' } }), null, 'editable guard');
});
await check('宠物包/分享码往返：建包校验通过，分享码篡改被拒', async () => {
  const pack = petPack.buildPack({
    manifest: { packId: 'smoke-pack', name: '冒烟宠物包', author: 'smoke' },
    dialogues: petPack.starterDialogues({ idle_chatter: ['镇口风滚草又滚过三团。'] })
  });
  eq(petPack.validatePackData(pack, { builtinPools: ['idle_chatter'] }).valid, true, 'pack validate');
  const enc = await petPack.encodeShareCode(pack);
  assert(enc && enc.code, 'share code encode');
  eq((await petPack.decodeShareCode(enc.code)).ok, true, 'share code roundtrip');
  eq((await petPack.decodeShareCode('hello')).ok, false, 'garbage share code accepted');
});
await check('小镇账本/周报：记账进 ISO 周汇总，图鉴进度钳制', () => {
  let j = journal.sanitizeJournal(null);
  j = journal.record(j, 'focusMin', 25, '2026-12-21');
  j = journal.record(j, 'todos', 2, '2026-12-21');
  const week = journal.weekSummary(j, new Date(2026, 11, 27, 10));
  eq(week.weekStart, '2026-12-21', 'ISO week start');
  eq(week.totals.focusMin, 25, 'weekly focus minutes');
  const atlas = journal.atlasProgress([{ id: 'badges', label: '徽章', have: 99, total: 8 }]);
  assert(atlas.rows[0].have <= 8, 'atlas have not clamped');
});
await check('表情谱/音效/季节：14 情绪锚点、音效默认关、四季与节日表', () => {
  eq(Object.keys(expression.EMOTIONS).length, 14, 'emotion anchors');
  const face = expression.restingExpression(80, 70);
  assert(face.eyeOpen > 0 && face.eyeOpen <= 1.2, 'resting face eyeOpen range');
  eq(audio.resolveSettings(null, null).enabled, false, 'SFX must default off');
  eq(Object.keys(audio.SFX_CATALOG).length, 18, 'SFX catalog size');
  eq(season.seasonForMonth(12), 'winter', 'December season');
  eq(Object.keys(season.HOLIDAYS).length, 11, 'holiday calendar');
  eq(season.holidayForDate(new Date(2027, 1, 6)).id, 'spring_festival', '2027 spring festival');
});
await check('商业化边界：定价待拍板占位、7 天试用、陪伴层不查授权', () => {
  eq(commerce.PRICING.status, 'pending', 'pricing must stay pending until decided');
  eq(commerce.TRIAL_DAYS, 7, 'trial days');
  eq(commerce.trialStatus(commerce.startTrialRecord(1000), 2000).status, 'active', 'trial active');
  assert(commerce.FREE_FEATURES.length > 0 && commerce.PRO_FEATURES.length > 0, 'feature boundary catalogs');
});

// ------------------------------------------------- README 与帮助一致性
section('文档一致性');
await check('README 提到全部十页签真实标签（与 TAB_META 同名）', () => {
  const missing = firstRun.TAB_IDS
    .map((id) => firstRun.TAB_META[id].label)
    .filter((label) => !readme.includes(label));
  eq(missing.join(','), '', 'README missing tab labels');
});
await check('README 覆盖核心功能面（入镇/小镇/邮局/四季/备份/快捷键/音效/绘本/伪骨骼）', () => {
  const features = ['入镇仪式', '帮助中心', '小镇周报', '成就图鉴', '团子邮局', '四季',
    '存档备份', '设置搜索', '快捷键', '像素音效', '绘本描边', '伪骨骼', '表情'];
  const missing = features.filter((f) => !readme.includes(f));
  eq(missing.join(','), '', 'README missing features');
});
await check('README 事实门禁：定价待拍板/7 天试用/未签名/电报站默认关', () => {
  for (const phrase of ['最终定价', '待拍板', '试用 Pro 7 天', '未购买商业签名证书', '默认关']) {
    assert(readme.includes(phrase), `README missing fact phrase: ${phrase}`);
  }
});
await check('帮助中心：每页签至少一条深链条目，深链 tabId 全部有效', () => {
  const linked = new Set();
  let items = 0;
  for (const sec of firstRun.HELP_SECTIONS) {
    for (const item of sec.items) {
      items += 1;
      if (item.tabId) {
        assert(firstRun.TAB_IDS.includes(item.tabId), `help deep link invalid: ${item.title} -> ${item.tabId}`);
        linked.add(item.tabId);
      }
    }
  }
  const uncovered = firstRun.TAB_IDS.filter((id) => !linked.has(id));
  eq(uncovered.join(','), '', 'tabs without help deep link');
  return `${firstRun.HELP_SECTIONS.length} 章 ${items} 条`;
});
await check('帮助中心可搜到新功能（周报/图鉴/音效/绘本描边/备份/快捷键）', () => {
  const helpText = JSON.stringify(firstRun.HELP_SECTIONS);
  const missing = ['周报', '图鉴', '音效', '绘本描边', '备份', '快捷键']
    .filter((k) => !helpText.includes(k));
  eq(missing.join(','), '', 'help missing topics');
  assert(firstRun.searchHelp('周报').length > 0, 'searchHelp 周报');
});
await check('空状态注册表深链有效；更新日志应用内与 docs 双处逐条一致', () => {
  for (const [key, st] of Object.entries(firstRun.EMPTY_STATES)) {
    if (st.tabId) assert(firstRun.TAB_IDS.includes(st.tabId), `empty state ${key} tabId invalid`);
  }
  const docsChangelog = read('docs/changelog.html');
  for (const item of commerce.CHANGELOG[0].items) {
    assert(docsChangelog.includes(item.zh), `docs changelog missing: ${item.zh.slice(0, 24)}…`);
  }
  return `changelog ${commerce.CHANGELOG[0].items.length} 条双处一致`;
});

// ---------------------------------------------------------- 发布红线
section('发布红线');
await check('自用 IP 排除：build.files/manifest/发布清单脚本三处齐全', () => {
  const files = pkg.build.files.join('\n');
  assert(files.includes('!web/characters/reborn/**'), 'build.files reborn exclusion');
  assert(files.includes('!web/characters/lilith/**'), 'build.files lilith exclusion');
  for (const rel of Object.keys(versionJson.files)) {
    assert(!rel.startsWith('characters/reborn/') && !rel.startsWith('characters/lilith/'),
      `manifest leaks IP file ${rel}`);
  }
  assert(read('scripts/release-manifest.mjs').includes('characters/reborn/'), 'manifest script exclusion');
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
await check('web 源码无 console.log/TODO/FIXME 残留（IP 目录除外）', () => {
  const bad = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (!full.includes('characters/reborn') && !full.includes('characters/lilith')) walk(full);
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
