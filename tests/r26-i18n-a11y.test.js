'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const i18n = require('../web/engine/i18n.js');
const announcerApi = require('../web/engine/a11y-announcer.js');
const { DICT, PATTERNS } = require('../web/data/i18n-en.js');
const dialogueEn = require('../web/data/dialogue-en.js');
const dialogueZh = require('../web/data/dialogue-pools.js');

test('r26 i18n: locale normalization and defaults', () => {
  assert.equal(i18n.normalizeLocale('en'), 'en');
  assert.equal(i18n.normalizeLocale('en-US'), 'en');
  assert.equal(i18n.normalizeLocale('zh-CN'), 'zh');
  assert.equal(i18n.normalizeLocale(null), 'zh');
  assert.equal(i18n.normalizeLocale('fr'), 'zh');
  assert.equal(i18n.nextLocale('zh'), 'en');
  assert.equal(i18n.nextLocale('en'), 'de'); // R27: zh->en->de cycle
  assert.equal(i18n.nextLocale('de'), 'zh');
  assert.equal(i18n.STORAGE_KEY, 'ui.locale.v1');
  assert.equal(i18n.HTML_LANG.en, 'en');
});

test('r26 i18n: exact dictionary covers chrome, tabs, menus, help', () => {
  const must = ['工具箱', '专注', '酒馆喝水', '待办', '换装', '小镇', '搭档',
    '通缉', '导入', '电报站', '邮局', '日常', '陪伴', '进阶',
    '团子随身工具箱', '快捷玩法指南', '我知道啦', '桌面体验偏好',
    '脚底阴影: 开', '安静勿扰: 关', '语言: 中文', '屏幕阅读器播报: 关',
    '存档备份与恢复', '快捷键自定义（全局）', '团子邮局', '搭档驿站 · 全部免费',
    '通 缉 模 式', '开启本地电报站', '帮助中心 · 小镇指南'];
  for (const s of must) {
    const out = i18n.translateText(s, DICT, PATTERNS);
    assert.notEqual(out, s, 'untranslated: ' + s);
    assert.equal(i18n.hasCjk(out.replace('中文', '')), false, 'still CJK: ' + s + ' -> ' + out);
  }
  assert.ok(Object.keys(DICT).length >= 900, 'dictionary size');
});

test('r26 i18n: pattern rules handle interpolated strings', () => {
  const cases = [
    ['小镇 ★120 · 心情80 精力65 亲密Lv.2', 'Town ★120 · Mood 80 Energy 65 Bond Lv.2'],
    ['音效音量: 70%', 'SFX volume: 70%'],
    ['3 / 8 杯', '3 / 8 cups'],
    ['铜·10★', 'Bronze · 10★'],
    ['已删除「小咪」', 'Deleted "小咪"'],
    ['Pro 试用中 · 还剩 5 天', 'Pro trial · 5 day(s) left'],
    ['安静勿扰：开', 'Quiet mode: On'],
    ['跟随光标：关', 'Follow cursor: Off'],
    ['屏幕阅读器播报: 开', 'Screen-reader announcements: On'],
    ['需要 Lv.2 亲密度，还差 1 级', 'Needs Lv.2 bond, 1 level(s) to go']
  ];
  for (const [zh, en] of cases) {
    assert.equal(i18n.translateText(zh, DICT, PATTERNS), en, zh);
  }
  // Unknown strings fall back untouched, never garbled.
  assert.equal(i18n.translateText('这是一个不存在的界面字符串xyz', DICT, PATTERNS),
    '这是一个不存在的界面字符串xyz');
  assert.equal(i18n.translateText('  工具箱  ', DICT, PATTERNS), '  Toolbox  ');
  assert.equal(i18n.translateText('Hello', DICT, PATTERNS), 'Hello');
});

test('r26 i18n: harvested scoped UI coverage stays >= 85%', () => {
  const scoped = ['web/index.html', 'web/app.js', 'web/tools/registry.js',
    'web/engine/menu-bubble.js', 'web/tools/pomodoro.js', 'web/tools/water.js',
    'web/tools/todo.js', 'web/tools/wardrobe.js', 'web/tools/town.js',
    'web/tools/duo-station.js', 'web/tools/mischief.js', 'web/tools/importer.js',
    'web/tools/status-hook.js', 'web/tools/guide-ui.js',
    'web/tools/settings-care.js', 'web/tools/post-office.js',
    'web/engine/first-run.js', 'web/engine/save-vault.js'];
  const found = new Set();
  for (const f of scoped) {
    const t = read(f);
    const re = /'([^'\\\n]*[\u3400-\u9fff][^'\\\n]*)'|"([^"\\\n]*[\u3400-\u9fff][^"\\\n]*)"|`([^`\\]*[\u3400-\u9fff][^`\\]*)`/g;
    let m;
    while ((m = re.exec(t))) {
      const s = m[1] || m[2] || m[3] || '';
      if (s.includes('<')) {
        for (const tm of s.matchAll(/>([^<]*[\u3400-\u9fff][^<]*)</g)) {
          const v = tm[1].trim();
          if (v) found.add(v);
        }
        for (const am of s.matchAll(/(?:title|placeholder|aria-label)="([^"]*[\u3400-\u9fff][^"]*)"/g)) {
          found.add(am[1].trim());
        }
      } else {
        const v = s.trim();
        if (v && v.length < 220) found.add(v);
      }
    }
    if (f.endsWith('.html')) {
      for (const tm of t.matchAll(/>([^<]*[\u3400-\u9fff][^<]*)</g)) {
        const v = tm[1].trim();
        if (v) found.add(v);
      }
      for (const am of t.matchAll(/(?:title|placeholder|aria-label)="([^"]*[\u3400-\u9fff][^"]*)"/g)) {
        found.add(am[1].trim());
      }
    }
  }
  const strings = [...found].filter((s) =>
    !s.includes('${') && !s.includes('function') && !s.includes('=>') && !s.includes(';'));
  const cov = i18n.coverage(strings, DICT, PATTERNS);
  // Remainder is mostly search keywords (never rendered) and string
  // fragments of interpolated messages; rendered chrome is covered by
  // the exact-match test above.
  assert.ok(cov.ratio >= 0.85,
    'coverage ' + cov.hit + '/' + cov.total + ' = ' + cov.ratio.toFixed(3));
});

test('r26 dialogue-en: 19 scenes x 3 voices, same shape as zh pool', () => {
  const zhScenes = Object.keys(dialogueZh.packs.tuanzi.scenes).sort();
  assert.equal(zhScenes.length, 19);
  let total = 0;
  for (const voice of ['tuanzi', 'juzi', 'neutral']) {
    const pack = dialogueEn.packs[voice];
    assert.ok(pack, voice);
    assert.deepEqual(Object.keys(pack.scenes).sort(), zhScenes, voice + ' scenes');
    for (const scene of zhScenes) {
      const lines = pack.scenes[scene];
      assert.equal(lines.length, voice === 'neutral' ? 2 : 4, voice + '/' + scene);
      for (const line of lines) {
        total += 1;
        assert.ok(line.id.startsWith('en_'), line.id);
        assert.equal(i18n.hasCjk(line.text), false, line.text);
        assert.ok(line.text.length <= 80, line.text);
        assert.equal(line.dailyCap, 2);
      }
    }
  }
  assert.equal(total, 190);
  // Unique ids and texts per voice.
  for (const voice of ['tuanzi', 'juzi', 'neutral']) {
    const ids = new Set(); const texts = new Set();
    for (const lines of Object.values(dialogueEn.packs[voice].scenes)) {
      for (const l of lines) { ids.add(l.id); texts.add(l.text); }
    }
    assert.equal(ids.size, texts.size, voice + ' unique');
  }
});

test('r26 behavior engine: setDialoguePacks swaps voices, keeps pack voices', () => {
  const behavior = require('../web/engine/behavior-engine.js');
  const behaviors = require('../web/data/behaviors-base.js');
  const engine = behavior.createBehaviorEngine({
    behaviors, dialoguePacks: dialogueZh.packs, persistedState: null
  });
  assert.equal(typeof engine.setDialoguePacks, 'function');
  assert.equal(engine.setDialoguePacks(dialogueEn.packs), true);
  assert.equal(engine.setDialoguePacks(null), false);
  assert.equal(engine.setDialoguePacks(dialogueZh.packs), true);
});

test('r26 announcer: opt-in, baseline, transitions only', () => {
  const a = announcerApi.createAnnouncer({ enabled: false, locale: 'zh' });
  const snap = { mood: 60, energy: 60, bondLevel: 1, resting: false, quiet: false, spatialKind: '', agentStatus: 'idle' };
  assert.deepEqual(a.observe(snap, 0), [], 'disabled stays silent');
  const on = a.setEnabled(true, 1000);
  assert.equal(on.length, 1);
  assert.equal(on[0].key, 'enabled');
  assert.deepEqual(a.observe(snap, 2000), [], 'first snapshot is baseline');
  assert.deepEqual(a.observe(snap, 3000), [], 'steady state silent');
  const low = a.observe({ ...snap, mood: 20 }, 40000);
  assert.equal(low.length, 1);
  assert.equal(low[0].key, 'moodLow');
  assert.equal(low[0].priority, 'polite');
});

test('r26 announcer: polite throttle, bond/rest/spatial, quiet suppression', () => {
  const a = announcerApi.createAnnouncer({ enabled: true, locale: 'en' });
  const base = { mood: 60, energy: 60, bondLevel: 1, resting: false, quiet: false, spatialKind: '', agentStatus: 'idle' };
  a.observe(base, 0);
  const bond = a.observe({ ...base, bondLevel: 2 }, 1000);
  assert.equal(bond[0].key, 'bondUp');
  assert.match(bond[0].text, /Lv\.2/);
  // Inside the polite gap: resting transition is throttled away.
  assert.deepEqual(a.observe({ ...base, bondLevel: 2, resting: true }, 5000), []);
  const rest = a.observe({ ...base, bondLevel: 2, resting: false }, 30000);
  assert.equal(rest[0].key, 'restingEnd');
  const quiet = a.observe({ ...base, bondLevel: 2, quiet: true }, 60000);
  assert.equal(quiet[0].key, 'quietOn');
  // Quiet suppresses polite state changes.
  assert.deepEqual(a.observe({ ...base, bondLevel: 3, quiet: true, mood: 10 }, 90000), []);
});

test('r26 announcer: agent waiting/error are assertive and quiet-proof', () => {
  const a = announcerApi.createAnnouncer({ enabled: true, locale: 'zh' });
  const base = { mood: 60, energy: 60, bondLevel: 0, resting: false, quiet: true, spatialKind: '', agentStatus: 'idle', agentLabel: '' };
  a.observe(base, 0);
  const waiting = a.observe({ ...base, agentStatus: 'waiting', agentLabel: '构建审批' }, 1000);
  assert.equal(waiting.length, 1);
  assert.equal(waiting[0].priority, 'assertive');
  assert.match(waiting[0].text, /构建审批/);
  const err = a.observe({ ...base, agentStatus: 'error', agentLabel: 'CI' }, 10000);
  assert.equal(err[0].key, 'agentError');
  assert.equal(err[0].priority, 'assertive');
  // Done is polite and quiet-suppressed.
  assert.deepEqual(a.observe({ ...base, agentStatus: 'done', agentLabel: 'CI' }, 40000), []);
});

test('r26 announcer: canvas label bilingual summary', () => {
  const zh = announcerApi.canvasLabel('zh', '团子', { mood: 90, energy: 20, resting: true });
  assert.match(zh, /心情很好/);
  assert.match(zh, /精力不足/);
  assert.match(zh, /正在休息/);
  const en = announcerApi.canvasLabel('en', 'Dango', { mood: 90, energy: 20, quiet: true });
  assert.match(en, /great mood/);
  assert.match(en, /quiet mode on/);
  assert.equal(announcerApi.STORAGE_KEY, 'a11y.announce.v1');
});

test('r26 wiring: index/app/wardrobe/save-vault/help/changelog', () => {
  const index = read('web/index.html');
  assert.match(index, /id="btn-lang"/);
  assert.match(index, /id="pet-status-live"[^>]*aria-live="polite"/);
  assert.match(index, /id="pet-status-alert"[^>]*aria-live="assertive"/);
  assert.match(index, /engine\/i18n\.js\?v=/);
  assert.match(index, /engine\/a11y-announcer\.js\?v=/);
  assert.match(index, /data\/i18n-en\.js\?v=/);
  assert.match(index, /data\/dialogue-en\.js\?v=/);
  const app = read('web/app.js');
  assert.match(app, /createDomTranslator/);
  assert.match(app, /setDialoguePacks/);
  assert.match(app, /ui\.locale\.v1|STORAGE_KEY/);
  assert.match(app, /announcer\.observe/);
  const wardrobe = read('web/tools/wardrobe.js');
  assert.match(wardrobe, /btn-pref-lang/);
  assert.match(wardrobe, /btn-pref-announce/);
  const vault = require('../web/engine/save-vault.js');
  assert.ok(vault.SAVE_KEYS.includes('ui.locale.v1'));
  assert.ok(vault.SAVE_KEYS.includes('a11y.announce.v1'));
  assert.equal(vault.SETTINGS.length, 26);
  assert.ok(vault.searchSettings('english').some((s) => s.id === 'language'));
  assert.ok(vault.searchSettings('屏幕阅读器').some((s) => s.id === 'announce'));
  const firstRun = require('../web/engine/first-run.js');
  const help = JSON.stringify(firstRun.HELP_SECTIONS);
  assert.match(help, /英文\/德语界面与屏幕阅读器播报/);
  const commerce = require('../web/engine/commerce.js');
  const items = commerce.CHANGELOG[0].items;
  assert.equal(items.length, 33); // R58-R61 appended input/first-60 entry // R42 appended click-through fix // R36 appended German long-tail two
  assert.match(items[items.length - 18].zh, /EN 一键切换英文界面/); // R37 shifted
  assert.match(items[items.length - 18].en, /English interface/);
  const docs = read('docs/changelog.html');
  assert.ok(docs.includes(items[items.length - 7].zh), 'docs changelog synced');
  const css = read('web/css/style.css');
  assert.match(css, /\.sr-only \{/);
  const pet = read('web/engine/pet-engine.js');
  assert.ok(pet.split('\n').length - 1 <= 7100, 'pet-engine ceiling held');
});
