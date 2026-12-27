// R15: first experience (入镇仪式) + tab IA (groups/search/pins/frecency)
// + help center + shared empty states.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FR = require('../web/engine/first-run.js');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('r15 ia: three groups cover the ten tabs exactly once, meta complete', () => {
  assert.equal(FR.TAB_GROUPS.length, 3);
  assert.equal(FR.TAB_IDS.length, 10);
  assert.equal(new Set(FR.TAB_IDS).size, 10);
  for (const group of FR.TAB_GROUPS) {
    assert.ok(group.label.length > 0);
    for (const id of group.tabs) {
      const meta = FR.TAB_META[id];
      assert.ok(meta, id + ' has meta');
      assert.equal(meta.group, group.id);
      // R17: emoji retired from tab labels, two-character labels are complete.
      assert.ok(meta.label.length >= 2 && meta.blurb.length > 4 && meta.keywords.length > 4);
    }
  }
  // Catalog ids match the real registered tools (order fields 1..10).
  const expected = ['pomodoro', 'water', 'todo', 'wardrobe', 'town',
    'importer', 'status-hook', 'duo-station', 'mischief', 'post-office'];
  assert.deepEqual([...FR.TAB_IDS].sort(), [...expected].sort());
});

test('r15 ia: tab search ranks label > keyword > blurb, aliases work', () => {
  assert.deepEqual(FR.searchTabs(''), FR.TAB_IDS.slice());
  assert.deepEqual(FR.searchTabs('   '), FR.TAB_IDS.slice());
  assert.equal(FR.searchTabs('喝水')[0], 'water');
  assert.equal(FR.searchTabs('星星')[0], 'town'); // blurb hit, only town
  assert.equal(FR.searchTabs('分享')[0], 'post-office');
  assert.equal(FR.searchTabs('agent')[0], 'status-hook');
  assert.equal(FR.searchTabs('AGENT')[0], 'status-hook');
  assert.equal(FR.searchTabs('导入')[0], 'importer');
  assert.deepEqual(FR.searchTabs('不存在的东西xyz'), []);
  assert.deepEqual(FR.searchTabs(null), FR.TAB_IDS.slice());
  assert.deepEqual(FR.searchTabs(42), FR.TAB_IDS.slice());
});

test('r15 ia: pins cap at 3, toggle round-trips, hostile input sanitized', () => {
  assert.deepEqual(FR.sanitizePins(null), []);
  assert.deepEqual(FR.sanitizePins(['town', 'town', 'nope', '__proto__', 'todo']),
    ['town', 'todo']);
  assert.deepEqual(FR.sanitizePins(['town', 'todo', 'water', 'wardrobe']),
    ['town', 'todo', 'water']);
  let res = FR.togglePin([], 'town');
  assert.deepEqual(res, { pins: ['town'], ok: true, pinned: true });
  res = FR.togglePin(res.pins, 'town');
  assert.deepEqual(res, { pins: [], ok: true, pinned: false });
  res = FR.togglePin(['town', 'todo', 'water'], 'wardrobe');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'full');
  assert.equal(res.pins.length, 3);
  assert.equal(FR.togglePin([], 'nope').ok, false);
  // Bar order: pins first in pin order, rest in group order, none lost.
  const bar = FR.barOrder(['post-office', 'pomodoro']);
  assert.deepEqual(bar.slice(0, 2), ['post-office', 'pomodoro']);
  assert.equal(bar.length, 10);
  assert.equal(new Set(bar).size, 10);
});

test('r15 ia: frecency decays, frequent list excludes pins, usage sanitized', () => {
  const now = 1700000000000;
  let usage = {};
  usage = FR.recordTabUse(usage, 'town', now);
  usage = FR.recordTabUse(usage, 'town', now);
  usage = FR.recordTabUse(usage, 'todo', now - 14 * 24 * 3600 * 1000);
  usage = FR.recordTabUse(usage, 'nope', now);
  assert.equal(usage.town.count, 2);
  assert.equal(usage.nope, undefined);
  assert.ok(FR.frecencyScore(usage.town, now) > FR.frecencyScore(usage.todo, now));
  assert.deepEqual(FR.frequentTabs(usage, [], now, 3), ['town', 'todo']);
  assert.deepEqual(FR.frequentTabs(usage, ['town'], now, 3), ['todo']);
  assert.deepEqual(FR.sanitizeUsage({ town: { count: -5 }, todo: 'x', water: { count: 3, lastAt: 'y' } }),
    { water: { count: 3, lastAt: 0 } });
  assert.deepEqual(FR.sanitizeUsage(JSON.parse('{"__proto__":{"count":9}}')), {});
});

test('r15 ceremony: name validation and deterministic suggestions', () => {
  assert.deepEqual(FR.validatePetName(' 团子 '), { ok: true, reason: '', name: '团子' });
  assert.equal(FR.validatePetName('').ok, false);
  assert.equal(FR.validatePetName('   ').reason, 'empty');
  assert.equal(FR.validatePetName(null).ok, false);
  const long = FR.validatePetName('一二三四五六七八九');
  assert.equal(long.ok, false);
  assert.equal(long.reason, 'too-long');
  assert.equal(Array.from(long.name).length, 8);
  assert.equal(FR.validatePetName('<b>团</b>').name, 'b团/b');
  assert.equal(FR.validatePetName('a\u0007b').name, 'ab');
  assert.equal(FR.suggestName(0), FR.NAME_POOL[0]);
  assert.equal(FR.suggestName(-1), FR.NAME_POOL[1]);
  assert.ok(FR.NAME_POOL.includes(FR.suggestName(12345)));
  assert.ok(FR.NAME_POOL.includes(FR.suggestName(NaN)));
});

test('r15 ceremony: auto-show only for genuine new arrivals', () => {
  assert.equal(FR.shouldShowCeremony({}), true);
  assert.equal(FR.shouldShowCeremony({ openDays: 1 }), true);
  // Legacy residents are never ambushed after an update.
  assert.equal(FR.shouldShowCeremony({ hasSeenOnboarding: true }), false);
  assert.equal(FR.shouldShowCeremony({ onboardingDoneSteps: ['greet'] }), false);
  assert.equal(FR.shouldShowCeremony({ openDays: 5 }), false);
  // Completed / skipped stay closed; interrupted arrival resumes.
  assert.equal(FR.shouldShowCeremony({ ceremony: { completedAt: 123 } }), false);
  assert.equal(FR.shouldShowCeremony({ ceremony: { skipped: true } }), false);
  assert.equal(FR.shouldShowCeremony({
    ceremony: { startedAt: 123, step: 'name' }, openDays: 9
  }), true);
});

test('r15 ceremony: state sanitization and starter-task progress', () => {
  const hostile = FR.sanitizeCeremony(JSON.parse(
    '{"step":"hack","name":"<x>","partnerId":"evil","tasksDone":["pat","pat","nope"],"completedAt":"soon"}'));
  assert.equal(hostile.step, 'welcome');
  assert.equal(hostile.partnerId, '');
  assert.deepEqual(hostile.tasksDone, ['pat']);
  assert.equal(hostile.completedAt, 0);
  assert.equal(FR.sanitizeCeremony({ completedAt: 5, step: 'name' }).step, 'done');
  assert.deepEqual(FR.sanitizeCeremony(null).tasksDone, []);

  let state = FR.sanitizeCeremony(null);
  assert.deepEqual(FR.taskProgress(state), { done: 0, total: 3, allDone: false });
  state = FR.completeStarterTask(state, 'pat');
  state = FR.completeStarterTask(state, 'pat');
  state = FR.completeStarterTask(state, 'nope');
  assert.equal(FR.taskProgress(state).done, 1);
  state = FR.completeStarterTask(state, 'wanted');
  state = FR.completeStarterTask(state, 'feed');
  assert.equal(FR.taskProgress(state).allDone, true);
  assert.equal(FR.STARTER_TASKS.length, 3);
  for (const task of FR.STARTER_TASKS) {
    assert.ok(task.title && task.hint);
    if (task.tabId) assert.ok(FR.TAB_META[task.tabId], task.id + ' deep link valid');
  }
  assert.equal(FR.PARTNERS.length, 2);
  assert.deepEqual(FR.PARTNERS.map((p) => p.id), ['cowboy-panda', 'pixel-cat']);
});

test('r15 help: grouped catalog covers core play, search filters, links valid', () => {
  assert.ok(FR.HELP_SECTIONS.length >= 5);
  const all = FR.HELP_SECTIONS.flatMap((s) => s.items);
  assert.ok(all.length >= 18, 'help is a manual, not a stub: ' + all.length);
  for (const item of all) {
    assert.ok(item.title.length > 2 && item.body.length > 10, item.title);
    if (item.tabId) assert.ok(FR.TAB_META[item.tabId], item.title + ' link valid');
  }
  // The old flat 13-item list topics all survive somewhere.
  const text = all.map((i) => i.title + i.body).join(' ');
  for (const topic of ['摸头', '右键', '爬墙', '星星', '导入', '双宠', '通缉模式',
    '邮局', '电报站', '季节', '托盘', '安静']) {
    assert.ok(text.includes(topic), 'help covers ' + topic);
  }
  assert.equal(FR.searchHelp(''), FR.HELP_SECTIONS);
  const hits = FR.searchHelp('恶作剧');
  assert.ok(hits.length >= 1 && hits[0].items.length >= 1);
  assert.deepEqual(FR.searchHelp('不存在的东西xyz'), []);
});

test('r15 empty states: registry complete, one voice, valid next steps', () => {
  const keys = ['todo', 'townMail', 'townFood', 'townAcc', 'townBadge',
    'duoCandidates', 'duoSkits', 'statusAgents', 'statusLog', 'postPacks',
    'mischiefNoEngine', 'tabSearch', 'helpSearch'];
  for (const key of keys) {
    const spec = FR.EMPTY_STATES[key];
    assert.ok(spec, key);
    assert.ok(spec.icon && spec.title.length > 2 && spec.hint.length > 8, key);
    if (spec.actionLabel) assert.ok(spec.tabId && FR.TAB_META[spec.tabId], key + ' action');
  }
});

test('r15 wiring: modules loaded, registered, ceremony + help hosted', () => {
  const index = read('web/index.html');
  const app = read('web/app.js');
  const guide = read('web/tools/guide-ui.js');
  assert.match(index, /id="ceremony-overlay"/);
  const firstRunAt = index.indexOf('engine/first-run.js');
  const toolsAt = index.indexOf('tools/registry.js');
  const guideAt = index.indexOf('tools/guide-ui.js');
  const engineAt = index.indexOf('engine/pet-engine.js');
  assert.ok(firstRunAt > 0 && firstRunAt < toolsAt, 'first-run before tools');
  assert.ok(guideAt > toolsAt && guideAt < engineAt, 'guide-ui after tools, before engine');
  assert.match(app, /firstRun: 'engine\/first-run\.js'/);
  assert.match(app, /guideUi: 'tools\/guide-ui\.js'/);
  assert.match(app, /guideUi\.mount\(engineApi/);
  assert.match(app, /isCeremonyOpen/);
  // Ceremony applies real choices: character, duo partner, display name.
  assert.match(guide, /api\.setCharacter\(chosen\)/);
  assert.match(guide, /duoSetSecondary/);
  assert.match(guide, /petDisplayName/);
  assert.match(guide, /shouldShowCeremony/);
  assert.match(guide, /searchHelp/);
  // User name never reaches innerHTML.
  assert.ok(!/innerHTML\s*=\s*[^'"]*state\.name/.test(guide), 'name via textContent only');
  assert.ok(!guide.includes('innerHTML = state'), 'no state innerHTML');
});

test('r15 wiring: registry IA keeps R12 tab semantics, adds search/pin/frequent', () => {
  const registry = read('web/tools/registry.js');
  assert.match(registry, /setAttribute\('role', 'tablist'\)/);
  assert.match(registry, /ArrowRight/);
  assert.match(registry, /tab-search-input/);
  assert.match(registry, /searchTabs/);
  assert.match(registry, /togglePin/);
  assert.match(registry, /frequentTabs/);
  assert.match(registry, /TAB_IDS/); // R43 core+more fold, groups no longer rendered
  assert.match(registry, /activateTab\(id\)/);
  assert.match(registry, /toolbox\.pins\.v1/);
  assert.match(registry, /toolbox\.usage\.v1/);
  // Arrow keys skip search-hidden tabs.
  assert.match(registry, /classList\.contains\('hidden'\)/);
});

test('r15 wiring: every empty list uses the shared component with fallback', () => {
  const sites = [
    ['web/tools/todo.js', "'todo'"],
    ['web/tools/town.js', "'townMail'"],
    ['web/tools/town.js', "'townFood'"],
    ['web/tools/town.js', "'townAcc'"],
    ['web/tools/town.js', "'townBadge'"],
    ['web/tools/duo-station.js', "'duoCandidates'"],
    ['web/tools/duo-station.js', "'duoSkits'"],
    ['web/tools/status-hook.js', "'statusAgents'"],
    ['web/tools/status-hook.js', "'statusLog'"],
    ['web/tools/post-office.js', "'postPacks'"],
    ['web/tools/mischief.js', "'mischiefNoEngine'"]
  ];
  for (const [file, key] of sites) {
    const src = read(file);
    assert.ok(src.includes('guideUi.emptyState(' + key + ')'), file + ' ' + key);
    assert.ok(/window\.PetApp\.guideUi\s*(\?|\n)/.test(src) ||
      src.includes('if (window.PetApp.guideUi)'), file + ' fallback guard');
  }
  const css = read('web/css/style.css');
  for (const cls of ['.ceremony-overlay', '.empty-state', '.tab-search-row',
    '.tab-group-cap', '.help-section-title', '.help-tasks-card']) {
    assert.ok(css.includes(cls), 'css ' + cls);
  }
  // No new god files: R15 modules stay focused (guide-ui ceiling raised
  // 560->640 in R16 for the what's-new/feedback help panels).
  for (const rel of ['web/engine/first-run.js', 'web/tools/guide-ui.js', 'web/tools/registry.js']) {
    assert.ok(read(rel).split('\n').length <= 640, rel + ' focused');
  }
});
