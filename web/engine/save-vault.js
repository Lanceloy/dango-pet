/**
 * save-vault.js — R21 product care (UMD, pure logic, no DOM, no network).
 *
 * Three product-completeness pieces that share one catalog mindset:
 *
 *  1. Full-save backup / restore. One JSON file carries every save key
 *     (companion, tools, prefs) with a CRC32 checksum over
 *     a canonical serialization, so a truncated or hand-edited file is
 *     rejected before anything is overwritten. The legacy `license`
 *     key (from the cut paid tier) is deliberately EXCLUDED: it may
 *     hold an old token + device id, and a backup file is exactly the
 *     thing users mail to themselves or drop in a cloud drive —
 *     credentials never ride along. Unknown future keys (valid name,
 *     not excluded) are carried as "other" so a newer save restored into
 *     this build does not silently lose them. R81: keys of features
 *     deleted with their code (LEGACY_DEAD_KEYS) are purged instead of
 *     carried — imported-character/pack blobs otherwise bloat every
 *     save flush and loop through backup/restore forever.
 *
 *  2. Settings search catalog. Every preference a user might hunt for,
 *     with the tab it lives on and (for wardrobe prefs) the element id
 *     to flash. Ranked like the R15 tab search: label > keywords > blurb.
 *
 *  3. Shortcut customization (R44). In the desktop shell, enabled
 *     bindings are registered as OS-global hotkeys by main.js (the
 *     renderer syncs desired state over IPC; the shell validates and
 *     reports registered / conflict / failed per action). Zero-disturb
 *     default: only the three core actions (toolbox / quiet / sound)
 *     start enabled; the rest are opt-in per row. On the web (or an
 *     old shell without the IPC) the same bindings degrade to
 *     focused-window keydown only. Defaults use Alt+letter so they
 *     cannot collide with typing; the keydown matcher ignores
 *     repeats, IME composition and editable targets.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.saveVault = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function cleanText(v, max) {
    if (typeof v !== 'string') return '';
    return v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max || 64);
  }

  // ------------------------------------------------------------ checksum
  // CRC32 (IEEE) over UTF-8 bytes of the canonical form. This is an
  // integrity check against truncation / accidental edits, not a
  // signature — anyone can recompute it, and the restore preview +
  // per-module sanitizers remain the real safety net.
  var CRC_TABLE = null;
  function crc32(str) {
    if (!CRC_TABLE) {
      CRC_TABLE = [];
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        CRC_TABLE.push(c >>> 0);
      }
    }
    var bytes = unescape(encodeURIComponent(str));
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes.charCodeAt(i)) & 0xFF] ^ (crc >>> 8);
    }
    return ('0000000' + ((crc ^ 0xFFFFFFFF) >>> 0).toString(16)).slice(-8);
  }

  // Deterministic JSON: object keys sorted at every depth, so the same
  // save always checksums the same regardless of insertion order.
  function canonicalStringify(value, depth) {
    var d = depth || 0;
    if (d > 40) return 'null';
    if (value === null || typeof value === 'number' || typeof value === 'boolean') {
      return JSON.stringify(value);
    }
    if (typeof value === 'string') return JSON.stringify(value);
    if (Array.isArray(value)) {
      return '[' + value.map(function (v) { return canonicalStringify(v, d + 1); }).join(',') + ']';
    }
    if (isPlainObject(value)) {
      var keys = Object.keys(value).sort();
      return '{' + keys.map(function (k) {
        return JSON.stringify(k) + ':' + canonicalStringify(value[k], d + 1);
      }).join(',') + '}';
    }
    return 'null';
  }

  // Deep-clean an untrusted parsed value: strip prototype-pollution keys
  // at every depth, cap depth, drop non-JSON leaves. Returns
  // { value, stripped } — stripped counts removed dangerous keys.
  function cleanValue(value, depth, stats) {
    var d = depth || 0;
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (d > 32) { stats.stripped += 1; return null; }
    if (Array.isArray(value)) {
      return value.slice(0, 10000).map(function (v) { return cleanValue(v, d + 1, stats); });
    }
    if (isPlainObject(value)) {
      var out = {};
      Object.keys(value).slice(0, 2000).forEach(function (k) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
          stats.stripped += 1;
          return;
        }
        out[k] = cleanValue(value[k], d + 1, stats);
      });
      return out;
    }
    stats.stripped += 1;
    return null;
  }

  // ---------------------------------------------------------- save keys
  // Every key the app persists, grouped for the backup preview. If a new
  // module adds a storage key it belongs here too — the R21 test scans
  // the source for storage.get/set literals and fails on unlisted keys.
  var SAVE_GROUPS = Object.freeze([
    Object.freeze({ id: 'companion', label: '伙伴与外观', keys: Object.freeze([
      'characterId', 'petDisplayName',
      'scale', 'showShadow', 'storybookFinish', 'petDepth'
    ]) }),
    Object.freeze({ id: 'tools', label: '工具记录', keys: Object.freeze([
      'todos', 'todos.archiveVersion', 'water', 'pomodoro'
    ]) }),
    Object.freeze({ id: 'prefs', label: '偏好与陪伴记录', keys: Object.freeze([
      'quietMode', 'followCursorEnabled', 'pointerPartnerEnabled',
      'partnerClickEnabled', 'partnerWheelEnabled', 'partnerDragEnabled', 'partnerIdleEnabled', 'boneStickerEnabled', 'dayNightEnabled', 'hourlyChimeEnabled', 'volumeReactEnabled',
      'globalInputEnabled', 'globalInputDisclosed',
      'globalInputFailureDisclosed',       'first60AutostartInviteShown',
      'autoHotUpdate', 'sfx.v1', 'muted', 'shortcuts.v1', 'shortcutsEnabled.v1',
      'onboardingDoneSteps', 'hasSeenOnboarding',
      'dailyGreetingFirstDate', 'dailyGreetingLastOpenDate',
      'dailyGreetingOpenDays', 'dailyGreetingLastShownDate',
      'dailyGreetingLastMilestone', 'dailyGreetingPendingGap',
      'pet.behavior.daily.v1', 'toolbox.usage.v1', 'showToolboxPill',
      'ui.locale.v1',
      'a11y.announce.v1'
    ]) })
  ]);
  var SAVE_KEYS = Object.freeze(SAVE_GROUPS.reduce(function (acc, g) {
    return acc.concat(g.keys);
  }, []));
  var SAVE_KEY_SET = {};
  SAVE_KEYS.forEach(function (k) { SAVE_KEY_SET[k] = true; });

  // Never exported, never restored — even if a crafted backup contains
  // them. Legacy `license` may carry an old paid-tier token (see header).
  var EXCLUDED_KEYS = Object.freeze(['license']);

  // R81 legacy purge: exact keys of features deleted with their code
  // (town/duo/mischief/season/status-hook game layer, paid tier,
  // custom-character import, pet packs, wearable items, tab pins/more).
  // Exact match only — no prefix rules, so a future build reusing a
  // namespace is never wiped by this list; genuinely unknown keys are
  // still carried as "other" (downgrade safety). Evidence for each key:
  // FIX-LOG R4/R6/R7/R8/R12/R57/R65/R67/R69 + r21/r65/swarm-cut tests.
  // storage.js carries an identical copy (it loads first and must purge
  // at init without a load-order race); r81 test locks the two lists
  // equal. NOT listed: boneStickerEnabled — the engine still reads it
  // once at boot to migrate the finish mode, then deletes it.
  var LEGACY_DEAD_KEYS = Object.freeze([
    'accessories', 'accessoryAdjust',
    'town.state', 'town.wallet', 'town.inventory', 'town.mail',
    'town.archive', 'town.journal',
    'duo.state.v1', 'mischief.state', 'mischief.state.v1',
    'seasonEnv.v1', 'statusHook.config',
    'customCharacters', 'petPacks.v1', 'showHiddenChars',
    'pro', 'license',
    'toolbox.pins.v1', 'toolbox.moreOpen.v1'
  ]);
  var LEGACY_DEAD_SET = {};
  LEGACY_DEAD_KEYS.forEach(function (k) { LEGACY_DEAD_SET[k] = true; });
  function isLegacyDeadKey(key) {
    return typeof key === 'string' && LEGACY_DEAD_SET[key] === true;
  }

  var KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
  function isBackupKey(key) {
    return typeof key === 'string' && KEY_RE.test(key) &&
      EXCLUDED_KEYS.indexOf(key) < 0 && !isLegacyDeadKey(key);
  }

  var BACKUP_FORMAT = 'dango-pet-save';
  var BACKUP_VERSION = 1;
  var MAX_BACKUP_BYTES = 16 * 1024 * 1024; // matches the shell store cap
  // R81: a legacy backup file may exceed the store cap almost entirely
  // with dead blobs; parse up to 64MB, strip dead keys, and let the
  // store cap judge what actually lands. MAX_BACKUP_BYTES stays the
  // export-warning / store threshold.
  var MAX_BACKUP_FILE_BYTES = 64 * 1024 * 1024;
  var MAX_BACKUP_KEYS = 200;
  // R81: unknown ("other") keys survive for downgrade safety, but their
  // total on import is capped — one uncatalogued media blob must not
  // re-brick the ~5MB web quota with no UI left to delete it. Largest
  // unknown keys drop first and are reported in droppedKeys.
  var MAX_OTHER_BYTES = 512 * 1024;

  function pickBackupData(snapshot) {
    var data = {};
    var otherKeys = [];
    if (!isPlainObject(snapshot)) return { data: data, otherKeys: otherKeys };
    Object.keys(snapshot).forEach(function (key) {
      if (!isBackupKey(key)) return;
      var stats = { stripped: 0 };
      data[key] = cleanValue(snapshot[key], 0, stats);
      if (!SAVE_KEY_SET[key]) otherKeys.push(key);
    });
    return { data: data, otherKeys: otherKeys.sort() };
  }

  function buildBackup(snapshot, meta) {
    var m = isPlainObject(meta) ? meta : {};
    var picked = pickBackupData(snapshot);
    var backup = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      appVersion: cleanText(m.appVersion, 32) || '1.2.0',
      createdAt: typeof m.createdAt === 'string' && m.createdAt
        ? m.createdAt.slice(0, 40) : new Date().toISOString(),
      data: picked.data
    };
    backup.checksum = crc32(canonicalStringify(backup.data));
    backup.otherKeys = picked.otherKeys;
    return backup;
  }

  function serializeBackup(backup) {
    return JSON.stringify(backup, null, 2) + '\n';
  }

  function backupFileName(date) {
    var d = date instanceof Date && !isNaN(date.getTime()) ? date : new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return 'dango-pet-save-' + d.getFullYear() + pad(d.getMonth() + 1) +
      pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json';
  }

  // Parse + verify an untrusted backup file. Error codes are stable so
  // the UI can speak plainly: empty / too-large / not-json / bad-format /
  // bad-version / checksum / no-data.
  function parseBackup(text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'empty' };
    if (text.length > MAX_BACKUP_FILE_BYTES) return { ok: false, error: 'too-large' };
    var raw;
    try { raw = JSON.parse(text); } catch (_) { return { ok: false, error: 'not-json' }; }
    if (!isPlainObject(raw) || raw.format !== BACKUP_FORMAT) {
      return { ok: false, error: 'bad-format' };
    }
    if (raw.version !== BACKUP_VERSION) return { ok: false, error: 'bad-version' };
    if (!isPlainObject(raw.data)) return { ok: false, error: 'no-data' };
    var keys = Object.keys(raw.data);
    if (keys.length === 0) return { ok: false, error: 'no-data' };
    if (keys.length > MAX_BACKUP_KEYS) return { ok: false, error: 'too-large' };
    // Checksum is verified over the file's own data BEFORE cleaning, so
    // any edit after export — even a benign-looking one — is caught.
    if (typeof raw.checksum !== 'string' ||
        raw.checksum.toLowerCase() !== crc32(canonicalStringify(raw.data))) {
      return { ok: false, error: 'checksum' };
    }
    var stats = { stripped: 0 };
    var data = {};
    var droppedKeys = [];
    keys.forEach(function (key) {
      if (!isBackupKey(key)) { droppedKeys.push(key); return; }
      data[key] = cleanValue(raw.data[key], 0, stats);
    });
    // Cap unknown-key bulk (see MAX_OTHER_BYTES): drop largest first.
    var otherSized = Object.keys(data)
      .filter(function (k) { return !SAVE_KEY_SET[k]; })
      .map(function (k) {
        return { key: k, bytes: canonicalStringify(data[k]).length };
      })
      .sort(function (a, b) { return b.bytes - a.bytes; });
    var otherTotal = otherSized.reduce(function (a, x) { return a + x.bytes; }, 0);
    otherSized.forEach(function (x) {
      if (otherTotal <= MAX_OTHER_BYTES) return;
      delete data[x.key];
      droppedKeys.push(x.key);
      otherTotal -= x.bytes;
    });
    if (Object.keys(data).length === 0) return { ok: false, error: 'no-data' };
    return {
      ok: true,
      backup: {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        appVersion: cleanText(raw.appVersion, 32),
        createdAt: cleanText(raw.createdAt, 40),
        data: data
      },
      droppedKeys: droppedKeys.sort(),
      strippedNested: stats.stripped
    };
  }

  // Human preview: what is actually inside, peeked defensively. Counts
  // only — a preview must never render raw save contents.
  function previewBackup(backup) {
    var data = isPlainObject(backup) && isPlainObject(backup.data) ? backup.data : {};
    var groups = SAVE_GROUPS.map(function (g) {
      var present = g.keys.filter(function (k) { return hasOwn(data, k); });
      return { id: g.id, label: g.label, present: present.length, total: g.keys.length };
    });
    var other = Object.keys(data).filter(function (k) {
      return !SAVE_KEY_SET[k] && !isLegacyDeadKey(k);
    });
    var todos = Array.isArray(data.todos) ? data.todos : [];
    return {
      createdAt: cleanText(backup && backup.createdAt, 40),
      appVersion: cleanText(backup && backup.appVersion, 32),
      keyCount: Object.keys(data).length,
      groups: groups,
      otherKeys: other.sort(),
      petDisplayName: cleanText(data.petDisplayName, 16),
      characterId: cleanText(data.characterId, 64),
      stars: null,
      openDays: Number.isFinite(data.dailyGreetingOpenDays)
        ? Math.max(0, Math.floor(data.dailyGreetingOpenDays)) : null,
      todos: todos.length
    };
  }

  // Restore plan against the current snapshot. Catalog keys are exact:
  // present in backup -> set, absent -> remove (so restoring an older
  // save really rolls back). Unknown current keys are preserved (a
  // newer build's data must not be wiped by an older backup), unknown
  // backup keys are restored. R81: legacy dead keys are never set, and
  // dead keys still sitting in the current store are listed separately
  // as purgeLegacy (cleanup, not a settings rollback — the preview
  // must not count them as removed settings).
  function planRestore(backup, currentSnapshot) {
    var data = isPlainObject(backup) && isPlainObject(backup.data) ? backup.data : {};
    var current = isPlainObject(currentSnapshot) ? currentSnapshot : {};
    var set = {};
    var remove = [];
    Object.keys(data).forEach(function (key) {
      if (isBackupKey(key)) set[key] = data[key];
    });
    SAVE_KEYS.forEach(function (key) {
      if (!hasOwn(data, key) && hasOwn(current, key)) remove.push(key);
    });
    var purgeLegacy = LEGACY_DEAD_KEYS.filter(function (key) {
      return hasOwn(current, key);
    });
    return {
      set: set,
      remove: remove.sort(),
      purgeLegacy: purgeLegacy,
      setCount: Object.keys(set).length,
      removeCount: remove.length
    };
  }

  // ------------------------------------------------------ settings search
  // focusId: element to scroll to + flash inside the wardrobe tab.
  // Entries without focusId deep-link to their tab only.
  var SETTINGS = Object.freeze([
    { id: 'character', label: '切换角色', tabId: 'wardrobe', focusId: 'char-list', blurb: '团子 / 橘子之间切换', keywords: '角色 切换 换宠 团子 橘子 character' },
    { id: 'scale', label: '宠物缩放大小', tabId: 'wardrobe', focusId: 'scale-row', blurb: '75% / 100% / 125% / 150% 四档', keywords: '大小 缩放 尺寸 scale zoom' },
    { id: 'shadow', label: '脚底阴影', tabId: 'wardrobe', focusId: 'btn-pref-shadow', blurb: '脚底柔和椭圆形阴影开关', keywords: '阴影 影子 shadow' },
    { id: 'quiet', label: '安静勿扰', tabId: 'wardrobe', focusId: 'btn-pref-quiet', blurb: '原地安静陪伴，不乱走不弹窗', keywords: '安静 勿扰 静音 打扰 quiet' },
    { id: 'chime', label: '整点报时', tabId: 'wardrobe', focusId: 'btn-pref-chime', blurb: '每个整点敲小钟（默认关）', keywords: '报时 整点 钟 chime clock' },
    { id: 'follow', label: '跟随光标', tabId: 'wardrobe', focusId: 'btn-pref-follow', blurb: '走到光标附近待着（默认关）', keywords: '跟随 光标 鼠标 follow cursor' },
    { id: 'partner', label: '指针伙伴', tabId: 'wardrobe', focusId: 'btn-pref-partner', blurb: '陪在光标旁，点击爪印不盖点击位（默认关）', keywords: '指针 伙伴 光标 点击 爪印 pointer partner cursor click paw' },
    { id: 'volkeys', label: '音量键反应', tabId: 'wardrobe', focusId: 'btn-pref-volkeys', blurb: '系统音量键让它竖耳，并同步音效音量（默认关）', keywords: '音量键 系统音量 volume keys' },
    { id: 'daynight', label: '昼夜色温', tabId: 'wardrobe', focusId: 'btn-pref-daynight', blurb: '工具箱随时间切昼色 / 夜巡色', keywords: '昼夜 深色 夜间 主题 颜色 theme dark' },
    { id: 'finish', label: '绘本描边', tabId: 'wardrobe', focusId: 'btn-pref-finish', blurb: '绘本描边 / 贴纸白边 / 原像素三档', keywords: '描边 绘本 贴纸 像素 画风 finish' },
    { id: 'sfx', label: '像素音效', tabId: 'wardrobe', focusId: 'btn-pref-sfx', blurb: '互动像素声开关（默认关）', keywords: '音效 声音 静音 sfx sound mute' },
    { id: 'sfxvol', label: '音效音量', tabId: 'wardrobe', focusId: 'btn-pref-sfxvol', blurb: '像素音效音量档位', keywords: '音量 大小声 volume' },
    { id: 'autoupd', label: '空闲自动热更', tabId: 'wardrobe', focusId: 'btn-pref-autoupd', blurb: '空闲时自动无感升级（关则只提醒）', keywords: '更新 热更新 升级 自动 update' },
    { id: 'backup', label: '存档备份与恢复', tabId: 'wardrobe', focusId: 'save-vault-box', blurb: '全存档一键导出 / 导入，带校验', keywords: '备份 恢复 存档 导出 导入 迁移 换机 backup restore export' },
    { id: 'shortcuts', label: '快捷键自定义', tabId: 'wardrobe', focusId: 'shortcut-box', blurb: '全局快捷键改绑与逐个开关（默认只开工具箱/安静/音效）', keywords: '快捷键 热键 键盘 改绑 shortcut hotkey' },
    { id: 'language', label: '界面语言', tabId: 'wardrobe', focusId: 'btn-pref-lang', blurb: '中文 / English / Deutsch', keywords: '语言 英文 english 德语 deutsch german language i18n 中文' },
    { id: 'globalinput', label: '全局输入反应', tabId: 'wardrobe', focusId: 'btn-pref-globalinput', blurb: '数打字/点击/滚轮节奏拍爪，不读键位（默认开）', keywords: '全局 输入 钩子 打字 节奏 隐私 hook input' },
    { id: 'autostart', label: '开机自启', tabId: 'wardrobe', focusId: 'btn-pref-autostart', blurb: '开机自动在桌面等你（默认关）', keywords: '开机 自启 启动 登录 autostart login' },
    { id: 'announce', label: '屏幕阅读器播报', tabId: 'wardrobe', focusId: 'btn-pref-announce', blurb: 'aria-live 播报宠物状态（默认关）', keywords: '无障碍 屏幕阅读器 播报 aria accessibility screen reader' }
  ].map(function (s) { return Object.freeze(s); }));

  function normalizeQuery(q) {
    return cleanText(typeof q === 'string' ? q : '', 40).toLowerCase();
  }
  function searchSettings(query) {
    var q = normalizeQuery(query);
    if (!q) return SETTINGS.slice();
    var scored = [];
    SETTINGS.forEach(function (s, idx) {
      var score = -1;
      if (s.label.toLowerCase().indexOf(q) >= 0) score = 3;
      else if (s.keywords.toLowerCase().indexOf(q) >= 0) score = 2;
      else if (s.blurb.toLowerCase().indexOf(q) >= 0) score = 1;
      if (score >= 0) scored.push({ entry: s, score: score, idx: idx });
    });
    scored.sort(function (a, b) { return b.score - a.score || a.idx - b.idx; });
    return scored.map(function (s) { return s.entry; });
  }

  // ---------------------------------------------------------- shortcuts
  var SHORTCUT_ACTIONS = Object.freeze([
    { id: 'toggle-toolbox', label: '开关工具箱', defaultBinding: 'Alt+T', defaultEnabled: true, blurb: '打开 / 收起工具箱面板' },
    { id: 'quiet', label: '安静勿扰开关', defaultBinding: 'Alt+Q', defaultEnabled: true, blurb: '原地安静陪伴与恢复活泼之间切换' },
    { id: 'mute', label: '音效开关', defaultBinding: 'Alt+M', defaultEnabled: true, blurb: '像素音效开 / 关' },
    { id: 'reset-position', label: '宠物回桌面中央', defaultBinding: 'Alt+R', defaultEnabled: false, blurb: '找不到它时一键召回' },
    { id: 'help', label: '打开帮助', defaultBinding: 'Alt+H', defaultEnabled: false, blurb: '玩法指南与设置入口' },
    { id: 'settings-search', label: '搜索设置', defaultBinding: 'Alt+F', defaultEnabled: false, blurb: '跳到高级里的设置搜索框' },
    { id: 'salute', label: '敬礼互动', defaultBinding: 'Alt+S', defaultEnabled: false, blurb: '让它敬个礼打招呼' }
  ].map(function (a) { return Object.freeze(a); }));
  var ACTION_IDS = {};
  SHORTCUT_ACTIONS.forEach(function (a) { ACTION_IDS[a.id] = a; });

  // Keys that must never become a binding: window/app control, editing
  // keys, and the volume keys (owned by the separate opt-in in main.js).
  var RESERVED_KEYS = {
    Escape: true, Tab: true, Enter: true, ' ': true, Backspace: true,
    Delete: true, Insert: true, Home: true, End: true,
    PageUp: true, PageDown: true,
    ArrowUp: true, ArrowDown: true, ArrowLeft: true, ArrowRight: true,
    F5: true, F11: true, F12: true,
    AudioVolumeUp: true, AudioVolumeDown: true, AudioVolumeMute: true,
    VolumeUp: true, VolumeDown: true, VolumeMute: true,
    Meta: true, Control: true, Alt: true, Shift: true, CapsLock: true
  };
  var RESERVED_COMBOS = {
    'Ctrl+R': true, 'Ctrl+W': true, 'Ctrl+T': true, 'Ctrl+N': true,
    'Ctrl+Q': true, 'Ctrl+Shift+R': true, 'Ctrl+Shift+W': true,
    'Alt+F4': true, 'Alt+Tab': true
  };

  function normalizeKeyName(key) {
    if (typeof key !== 'string' || !key) return '';
    if (key.length === 1) return key.toUpperCase();
    return key;
  }

  // Canonical binding string, e.g. "Ctrl+Shift+K", "Alt+T", "F8".
  // Returns '' when the combo is not bindable; reason via validateBinding.
  function canonicalBinding(parts) {
    var p = isPlainObject(parts) ? parts : {};
    var key = normalizeKeyName(p.key);
    if (!key) return '';
    var mods = [];
    if (p.ctrl) mods.push('Ctrl');
    if (p.alt) mods.push('Alt');
    if (p.shift) mods.push('Shift');
    return mods.concat([key]).join('+');
  }

  function validateBinding(binding) {
    if (typeof binding !== 'string' || !binding) return { ok: false, reason: 'empty' };
    if (RESERVED_COMBOS[binding]) return { ok: false, reason: 'reserved' };
    var parts = binding.split('+');
    var key = parts[parts.length - 1];
    var mods = parts.slice(0, -1);
    if (!key || RESERVED_KEYS[key]) return { ok: false, reason: 'reserved' };
    var seen = {};
    for (var i = 0; i < mods.length; i++) {
      if (['Ctrl', 'Alt', 'Shift'].indexOf(mods[i]) < 0) return { ok: false, reason: 'bad-modifier' };
      if (seen[mods[i]]) return { ok: false, reason: 'bad-modifier' };
      seen[mods[i]] = true;
    }
    var isFKey = /^F([1-9]|1[0-2])$/.test(key);
    var hasStrongMod = Boolean(seen.Ctrl || seen.Alt);
    // Plain typing keys and Shift+letter are text input, never bindings.
    if (!isFKey && !hasStrongMod) return { ok: false, reason: 'needs-modifier' };
    if (key.length > 1 && !isFKey) return { ok: false, reason: 'bad-key' };
    return { ok: true };
  }

  function bindingFromEvent(e) {
    if (!e || typeof e.key !== 'string') return '';
    if (e.metaKey) return ''; // Win/Cmd combos belong to the OS
    var key = normalizeKeyName(e.key);
    if (RESERVED_KEYS[key]) return '';
    var binding = canonicalBinding({
      key: key, ctrl: Boolean(e.ctrlKey), alt: Boolean(e.altKey),
      shift: Boolean(e.shiftKey)
    });
    return validateBinding(binding).ok ? binding : '';
  }

  function defaultShortcuts() {
    var out = {};
    SHORTCUT_ACTIONS.forEach(function (a) { out[a.id] = a.defaultBinding; });
    return out;
  }

  // Stored form: { actionId: binding|null } — null means explicitly
  // unbound, missing means default. Conflicting or invalid stored
  // bindings fall back to default (first action in catalog order wins).
  function sanitizeShortcuts(raw) {
    var out = defaultShortcuts();
    if (!isPlainObject(raw)) return out;
    var claimed = {};
    SHORTCUT_ACTIONS.forEach(function (a) {
      if (!hasOwn(raw, a.id)) {
        if (claimed[out[a.id]]) out[a.id] = null;
        else claimed[out[a.id]] = a.id;
        return;
      }
      var v = raw[a.id];
      if (v === null) { out[a.id] = null; return; }
      if (typeof v === 'string' && validateBinding(v).ok && !claimed[v]) {
        out[a.id] = v;
        claimed[v] = a.id;
      } else if (!claimed[out[a.id]]) {
        claimed[out[a.id]] = a.id;
      } else {
        out[a.id] = null;
      }
    });
    return out;
  }

  // R44 per-action enable switches, stored separately
  // (shortcutsEnabled.v1) so the bindings map keeps its old flat shape
  // and an older web build still reads it. Zero-disturb default: only
  // the core three start enabled.
  function defaultShortcutEnabled() {
    var out = {};
    SHORTCUT_ACTIONS.forEach(function (a) { out[a.id] = a.defaultEnabled === true; });
    return out;
  }

  // rawEnabled absent (pre-R44 storage) derives intent from the
  // bindings themselves: core actions on, and a non-core action the
  // user explicitly rebound away from its default stays on — anything
  // untouched stays off, so upgrading never suddenly swallows five
  // extra combos in other apps. A present map is authoritative
  // (missing keys fall back to the per-action default). An unbound
  // action is always disabled.
  function sanitizeShortcutEnabled(rawEnabled, bindings) {
    var map = sanitizeShortcuts(bindings);
    var out = {};
    if (!isPlainObject(rawEnabled)) {
      SHORTCUT_ACTIONS.forEach(function (a) {
        out[a.id] = Boolean(map[a.id]) &&
          (a.defaultEnabled === true || map[a.id] !== a.defaultBinding);
      });
      return out;
    }
    SHORTCUT_ACTIONS.forEach(function (a) {
      var v = hasOwn(rawEnabled, a.id) ? rawEnabled[a.id] : a.defaultEnabled;
      out[a.id] = v === true && Boolean(map[a.id]);
    });
    return out;
  }

  function setShortcutEnabled(enabled, bindings, actionId, on) {
    var map = sanitizeShortcuts(bindings);
    var current = sanitizeShortcutEnabled(
      isPlainObject(enabled) ? enabled : null, map);
    if (!ACTION_IDS[actionId]) {
      return { ok: false, reason: 'unknown-action', enabled: current };
    }
    if (on && !map[actionId]) {
      return { ok: false, reason: 'unbound', enabled: current };
    }
    current[actionId] = Boolean(on);
    return { ok: true, enabled: current };
  }

  // Desired-state list for the shell IPC (main.js re-validates it
  // against its own whitelist; this is shaping, not trust).
  function shortcutSyncEntries(bindings, enabled) {
    var map = sanitizeShortcuts(bindings);
    var on = sanitizeShortcutEnabled(
      isPlainObject(enabled) ? enabled : null, map);
    return SHORTCUT_ACTIONS.map(function (a) {
      return { actionId: a.id, binding: map[a.id], enabled: on[a.id] };
    });
  }

  function assignShortcut(bindings, actionId, binding) {
    var current = sanitizeShortcuts(bindings);
    if (!ACTION_IDS[actionId]) return { ok: false, reason: 'unknown-action', bindings: current };
    if (binding === null) {
      current[actionId] = null;
      return { ok: true, bindings: current };
    }
    var check = validateBinding(binding);
    if (!check.ok) return { ok: false, reason: check.reason, bindings: current };
    var conflict = null;
    SHORTCUT_ACTIONS.forEach(function (a) {
      if (a.id !== actionId && current[a.id] === binding) conflict = a.id;
    });
    if (conflict) {
      return { ok: false, reason: 'conflict', conflictWith: conflict, bindings: current };
    }
    current[actionId] = binding;
    return { ok: true, bindings: current };
  }

  function isEditableTarget(target) {
    if (!target) return false;
    if (target.isContentEditable) return true;
    var tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  // eventLike: { key, ctrlKey, altKey, shiftKey, metaKey, repeat,
  // isComposing, target } — a real KeyboardEvent satisfies this.
  // enabled (optional): when given, disabled actions never match —
  // the focused-window fallback must respect the same switches as
  // the global registration.
  function matchShortcut(bindings, eventLike, enabled) {
    if (!eventLike || eventLike.repeat || eventLike.isComposing) return null;
    if (isEditableTarget(eventLike.target)) return null;
    var binding = bindingFromEvent(eventLike);
    if (!binding) return null;
    var map = sanitizeShortcuts(bindings);
    var on = isPlainObject(enabled)
      ? sanitizeShortcutEnabled(enabled, map) : null;
    for (var i = 0; i < SHORTCUT_ACTIONS.length; i++) {
      var a = SHORTCUT_ACTIONS[i];
      if (map[a.id] === binding && (!on || on[a.id])) return a.id;
    }
    return null;
  }

  return {
    crc32: crc32,
    canonicalStringify: canonicalStringify,
    SAVE_GROUPS: SAVE_GROUPS,
    SAVE_KEYS: SAVE_KEYS,
    EXCLUDED_KEYS: EXCLUDED_KEYS,
    LEGACY_DEAD_KEYS: LEGACY_DEAD_KEYS,
    isLegacyDeadKey: isLegacyDeadKey,
    isBackupKey: isBackupKey,
    BACKUP_FORMAT: BACKUP_FORMAT,
    BACKUP_VERSION: BACKUP_VERSION,
    MAX_BACKUP_BYTES: MAX_BACKUP_BYTES,
    MAX_BACKUP_FILE_BYTES: MAX_BACKUP_FILE_BYTES,
    MAX_OTHER_BYTES: MAX_OTHER_BYTES,
    buildBackup: buildBackup,
    serializeBackup: serializeBackup,
    backupFileName: backupFileName,
    parseBackup: parseBackup,
    previewBackup: previewBackup,
    planRestore: planRestore,
    SETTINGS: SETTINGS,
    searchSettings: searchSettings,
    SHORTCUT_ACTIONS: SHORTCUT_ACTIONS,
    canonicalBinding: canonicalBinding,
    validateBinding: validateBinding,
    bindingFromEvent: bindingFromEvent,
    defaultShortcuts: defaultShortcuts,
    sanitizeShortcuts: sanitizeShortcuts,
    defaultShortcutEnabled: defaultShortcutEnabled,
    sanitizeShortcutEnabled: sanitizeShortcutEnabled,
    setShortcutEnabled: setShortcutEnabled,
    shortcutSyncEntries: shortcutSyncEntries,
    assignShortcut: assignShortcut,
    isEditableTarget: isEditableTarget,
    matchShortcut: matchShortcut
  };
});
