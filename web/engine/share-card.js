/**
 * share-card.js — R8 share card + GIF scene painter (UMD, zero deps).
 *
 * Implements the playground spec's share surfaces inside the desktop
 * app: three sizes (Xiaohongshu 3:4, Threads/X 16:9, square 1:1) and
 * two layouts (town postcard / wanted poster), all composited locally
 * on an offscreen canvas — zero upload, the pet is redrawn from the
 * engine, never a desktop screenshot.
 *
 * R28: canvas text is trilingual. Canvas glyphs are invisible to the
 * R26 DOM translation layer, so the painter takes an explicit
 * opts.locale ('zh' | 'en' | 'de', default 'zh') and every string it
 * draws itself — presets, wanted-poster chrome, weekly-report labels,
 * weekday marks, watermark — comes from the locale tables below.
 * Caller-supplied text (pet name, custom caption/reason) is user
 * content and is drawn verbatim in any locale.
 *
 * The painter is host-agnostic: drawShareCard(ctx, opts, drawPet) where
 * drawPet(ctx, cx, groundY, targetH) renders the pet centred at cx with
 * feet on groundY at roughly targetH px tall. That keeps this module
 * testable with a recording fake ctx and reusable by a future web
 * playground.
 *
 * Palette follows the R2 storybook-western tokens (parchment paper,
 * warm brown ink, sunset orange, tavern red, cactus green, night blue).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.shareCard = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  const SIZES = Object.freeze({
    xhs: Object.freeze({ id: 'xhs', label: '小红书 3:4', width: 1080, height: 1440 }),
    wide: Object.freeze({ id: 'wide', label: '横版 16:9', width: 1600, height: 900 }),
    square: Object.freeze({ id: 'square', label: '方形 1:1', width: 1080, height: 1080 })
  });

  const STYLES = Object.freeze({
    postcard: Object.freeze({ id: 'postcard', label: '小镇明信片' }),
    wanted: Object.freeze({ id: 'wanted', label: '西部通缉令' })
  });

  // R28 locale tables. zh stays the source of truth; en/de mirror the
  // same slots so preset pickers keep their shape in every language.
  const LOCALES = Object.freeze(['zh', 'en', 'de']);

  function normalizeLocale(raw) {
    if (typeof raw !== 'string') return 'zh';
    const v = raw.trim().toLowerCase();
    if (v === 'en' || v.indexOf('en-') === 0) return 'en';
    if (v === 'de' || v.indexOf('de-') === 0) return 'de';
    return 'zh';
  }

  const CAPTION_PRESETS_BY_LOCALE = Object.freeze({
    zh: Object.freeze([
      '工作暂停，先摸一把再说',
      '西部治安官勒令：立刻喝水',
      '今天也守在桌边巡逻',
      '专注的时候，它比谁都安静'
    ]),
    en: Object.freeze([
      'Work paused. Head pats first.',
      'Sheriff orders: drink water now',
      'On desk-edge patrol again today',
      'When you focus, it is quieter than anyone'
    ]),
    de: Object.freeze([
      'Arbeit pausiert. Erst streicheln.',
      'Sheriff-Befehl: Jetzt Wasser trinken',
      'Heute wieder Patrouille am Schreibtisch',
      'Beim Fokussieren ist es stiller als alle'
    ])
  });

  const WANTED_REASONS_BY_LOCALE = Object.freeze({
    zh: Object.freeze([
      '连续死盯屏幕不喝水',
      '摸鱼被抓个正着',
      '偷叼桌边小鱼干',
      '硬撑完一轮番茄钟'
    ]),
    en: Object.freeze([
      'Staring at the screen, no water',
      'Caught slacking red-handed',
      'Stole the desk-side fish snacks',
      'Powered through a full pomodoro'
    ]),
    de: Object.freeze([
      'Starrt auf den Bildschirm, trinkt nichts',
      'Beim Faulenzen auf frischer Tat ertappt',
      'Hat die Fischsnacks vom Tisch geklaut',
      'Hat eine ganze Pomodoro-Runde durchgehalten'
    ])
  });

  const WANTED_STAMPS_BY_LOCALE = Object.freeze({
    zh: Object.freeze(['已就擒', '摸鱼现行', '专注达人', '治安官认证']),
    en: Object.freeze(['CAPTURED', 'CAUGHT SLACKING', 'FOCUS PRO', 'SHERIFF APPROVED']),
    de: Object.freeze(['GEFANGEN', 'BEIM FAULENZEN ERWISCHT', 'FOKUS-PROFI', 'VOM SHERIFF GEPRÜFT'])
  });

  // Back-compat zh aliases (post-office pickers, older callers).
  const CAPTION_PRESETS = CAPTION_PRESETS_BY_LOCALE.zh;
  const WANTED_REASONS = WANTED_REASONS_BY_LOCALE.zh;
  const WANTED_STAMPS = WANTED_STAMPS_BY_LOCALE.zh;

  function presetsFor(locale) {
    const loc = normalizeLocale(locale);
    return {
      locale: loc,
      captions: CAPTION_PRESETS_BY_LOCALE[loc],
      reasons: WANTED_REASONS_BY_LOCALE[loc],
      stamps: WANTED_STAMPS_BY_LOCALE[loc]
    };
  }

  // Every string the painter draws itself, per locale. Functions take
  // the numbers so word order stays natural in each language.
  const STRINGS = Object.freeze({
    zh: Object.freeze({
      defaultPetName: '团子',
      watermark: 'DangoPet 团子 · 桌面小牛仔',
      openDays: (n) => '陪伴第 ' + n + ' 天',
      wantedSubtitle: '西 部 桌 沿 通 缉 令',
      wantedReason: (reason) => '通缉理由：' + reason,
      bounty: (n) => '赏金：专注 ' + n + ' 分钟',
      bountySub: (n) => 'BOUNTY · ' + n + ' MIN FOCUS',
      weeklyTitle: '小 镇 周 报',
      weeklyDefaultHeadline: '这一周小镇很安静，灯一直给你留着。',
      weeklyStampFull: '全勤巡逻',
      weeklyStampPatrol: '本周已巡逻',
      weeklyStampLamps: '灯火留守',
      weekday: (i, label) => '周' + label,
      delta: (d) => '(上周' + (d > 0 ? '+' : '') + d + ')',
      statFocus: '专注巡逻',
      statFocusValue: (n, delta) => n + ' 分钟 ' + delta,
      statTodos: '撕榜结案',
      statTodosValue: (n) => n + ' 张通缉令',
      statWater: '酒馆喝水',
      statWaterValue: (n) => n + ' 杯',
      statPets: '摸头陪伴',
      statPetsValue: (n) => n + ' 次',
      statMischief: '通缉剧目',
      statMischiefValue: (n) => n + ' 出',
      statDuo: '双人戏',
      statDuoValue: (duo, letters) => duo + ' 出 · 来信 ' + letters + ' 封',
      weeklyFooter: (name, days) => name + ' 与你同行 · 本周到镇 ' + days + ' 天'
    }),
    en: Object.freeze({
      defaultPetName: 'Dango',
      watermark: 'DangoPet · Pixel Desktop Pet',
      openDays: (n) => 'Day ' + n + ' together',
      wantedSubtitle: 'DESK-EDGE WANTED POSTER',
      wantedReason: (reason) => 'Wanted for: ' + reason,
      bounty: (n) => 'Bounty: ' + n + ' min of focus',
      bountySub: () => 'DEAD OR ALIVE · MOSTLY ALIVE',
      weeklyTitle: 'TOWN GAZETTE',
      weeklyDefaultHeadline: 'A quiet week in town; the lamps stayed lit for you.',
      weeklyStampFull: 'FULL PATROL',
      weeklyStampPatrol: 'ON PATROL',
      weeklyStampLamps: 'LAMPS LIT',
      weekday: (i) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i] || '',
      delta: (d) => '(last week ' + (d > 0 ? '+' : '') + d + ')',
      statFocus: 'Focus patrol',
      statFocusValue: (n, delta) => n + ' min ' + delta,
      statTodos: 'Cases closed',
      statTodosValue: (n) => n + ' posters',
      statWater: 'Tavern water',
      statWaterValue: (n) => n + ' cups',
      statPets: 'Head pats',
      statPetsValue: (n) => n + ' times',
      statMischief: 'Mischief acts',
      statMischiefValue: (n) => n + ' acts',
      statDuo: 'Duo scenes',
      statDuoValue: (duo, letters) => duo + ' scenes · ' + letters + ' letters',
      weeklyFooter: (name, days) => name + ' by your side · ' + days + ' days in town this week'
    }),
    de: Object.freeze({
      defaultPetName: 'Dango',
      watermark: 'DangoPet · Pixel-Desktophaustier',
      openDays: (n) => 'Tag ' + n + ' zusammen',
      wantedSubtitle: 'STECKBRIEF VOM SCHREIBTISCH',
      wantedReason: (reason) => 'Gesucht wegen: ' + reason,
      bounty: (n) => 'Kopfgeld: ' + n + ' Min. Fokus',
      bountySub: () => 'TOT ODER LEBENDIG · LIEBER LEBENDIG',
      weeklyTitle: 'STADTZEITUNG',
      weeklyDefaultHeadline: 'Eine ruhige Woche in der Stadt; die Lampen blieben für dich an.',
      weeklyStampFull: 'VOLLE PATROUILLE',
      weeklyStampPatrol: 'PATROUILLE',
      weeklyStampLamps: 'LICHT AN',
      weekday: (i) => ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][i] || '',
      delta: (d) => '(Vorwoche ' + (d > 0 ? '+' : '') + d + ')',
      statFocus: 'Fokus-Patrouille',
      statFocusValue: (n, delta) => n + ' Min. ' + delta,
      statTodos: 'Fälle erledigt',
      statTodosValue: (n) => n + ' Steckbriefe',
      statWater: 'Wasser',
      statWaterValue: (n) => n + ' Gläser',
      statPets: 'Streicheln',
      statPetsValue: (n) => n + '-mal',
      statMischief: 'Streiche',
      statMischiefValue: (n) => n + ' Szenen',
      statDuo: 'Duo-Szenen',
      statDuoValue: (duo, letters) => duo + ' Szenen · ' + letters + ' Briefe',
      weeklyFooter: (name, days) => name + ' an deiner Seite · ' + days + ' Tage in der Stadt'
    })
  });

  function stringsFor(locale) {
    return STRINGS[normalizeLocale(locale)];
  }

  const COLORS = Object.freeze({
    paper: '#F7EEDD',
    paperWarm: '#EFE2C9',
    parchment: '#F2E4C9',
    ink: '#4A3428',
    inkStrong: '#2D1E16',
    inkMuted: '#6E5241',
    sunset: '#E08A4C',
    tavern: '#B5543F',
    tavernText: '#963F2D',
    cactus: '#7A9B6D',
    night: '#3E4A6B',
    nightDeep: '#2A334D',
    skyDayTop: '#F9E6C8',
    skyDayBottom: '#F7EEDD',
    ground: '#E3C9A0',
    groundLine: '#C9A876',
    silhouette: '#D8BE96',
    silhouetteNight: '#2A334D'
  });

  // Latin display glyphs fall through to Georgia (western poster feel)
  // when no CJK serif is present; CJK keeps Songti/SimSun first.
  const FONT_DISPLAY = '"Songti SC", "STSong", "SimSun", Georgia, "Times New Roman", serif';
  const FONT_BODY = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif';
  const FONT_MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

  function clampBounty(minutes) {
    const n = Math.round(Number(minutes));
    if (!Number.isFinite(n)) return 25;
    return Math.min(240, Math.max(5, n));
  }

  function cleanCaption(text, maxChars) {
    const s = typeof text === 'string'
      ? text.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
    return Array.from(s).slice(0, maxChars || 36).join('');
  }

  function fitText(ctx, text, maxWidth) {
    let out = String(text || '');
    if (ctx.measureText(out).width <= maxWidth) return out;
    const chars = Array.from(out);
    while (chars.length > 1 && ctx.measureText(chars.join('') + '…').width > maxWidth) {
      chars.pop();
    }
    return chars.join('') + '…';
  }

  function wrapText(ctx, text, maxWidth, maxLines) {
    const lines = [];
    let current = '';
    for (const ch of Array.from(String(text || ''))) {
      if (ch === '\n') {
        lines.push(current);
        current = '';
        continue;
      }
      if (current && ctx.measureText(current + ch).width > maxWidth) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current += ch;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    return lines.slice(0, maxLines);
  }

  // R28: Latin captions/headlines wrap on word boundaries — the CJK
  // char wrap above would slice German compounds mid-word. Text with
  // CJK (or no spaces) keeps the original char wrap verbatim; a single
  // word wider than the line falls back to char wrap for that word.
  function wrapTextLocale(ctx, text, maxWidth, maxLines, locale) {
    const s = String(text || '');
    if (normalizeLocale(locale) === 'zh' || /[\u3400-\u9fff]/.test(s) ||
        s.indexOf(' ') < 0) {
      return wrapText(ctx, s, maxWidth, maxLines);
    }
    const lines = [];
    let current = '';
    const pushWord = (word) => {
      if (ctx.measureText(word).width > maxWidth) {
        // Overlong single word: char-wrap it into the remaining lines.
        const room = maxLines - lines.length;
        const chunks = wrapText(ctx, word, maxWidth, room);
        chunks.forEach((chunk, i) => {
          if (i < chunks.length - 1) lines.push(chunk);
          else current = chunk;
        });
        return;
      }
      const next = current ? current + ' ' + word : word;
      if (current && ctx.measureText(next).width > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    };
    for (const word of s.split(/\s+/).filter(Boolean)) {
      if (lines.length >= maxLines) break;
      pushWord(word);
    }
    if (current && lines.length < maxLines) lines.push(current);
    return lines.slice(0, maxLines);
  }

  // Shrink a display font until the text fits maxWidth (German titles
  // are longer than their Chinese counterparts at the same px size).
  function fitFontPx(ctx, text, startPx, weight, family, maxWidth) {
    let px = startPx;
    ctx.font = weight + ' ' + px + 'px ' + family;
    while (px > 12 && ctx.measureText(text).width > maxWidth) {
      px = Math.floor(px * 0.92);
      ctx.font = weight + ' ' + px + 'px ' + family;
    }
    return px;
  }

  /**
   * Paint the paper-theatre stage backdrop inside a rect: sky, sun/moon,
   * town silhouette, sand street with a ground line. Shared by share
   * cards and GIF frames so both look like the same little town.
   */
  function paintStage(ctx, x, y, w, h, theme) {
    const night = theme === 'night';
    const groundH = Math.round(h * 0.16);
    const groundY = y + h - groundH;

    const sky = ctx.createLinearGradient(x, y, x, groundY);
    if (night) {
      sky.addColorStop(0, COLORS.night);
      sky.addColorStop(1, COLORS.nightDeep);
    } else {
      sky.addColorStop(0, COLORS.skyDayTop);
      sky.addColorStop(1, COLORS.skyDayBottom);
    }
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);

    // Sun / moon
    const orbR = Math.round(Math.min(w, h) * 0.055);
    const orbX = x + w * 0.82;
    const orbY = y + h * 0.16;
    ctx.save();
    ctx.fillStyle = night ? '#F7EEDD' : COLORS.sunset;
    ctx.beginPath();
    ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
    ctx.fill();
    if (night) {
      ctx.fillStyle = COLORS.night;
      ctx.beginPath();
      ctx.arc(orbX + orbR * 0.45, orbY - orbR * 0.25, orbR * 0.82, 0, Math.PI * 2);
      ctx.fill();
      // Stars: deterministic pseudo-random from position seed
      ctx.fillStyle = 'rgba(247,238,221,0.85)';
      for (let i = 0; i < 26; i++) {
        const sx = x + ((i * 197) % 100) / 100 * w;
        const sy = y + ((i * 89) % 45) / 100 * h;
        const r = 1.5 + (i % 3);
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Town silhouette: saloon block, water tower, cactus (flat paper cut)
    ctx.save();
    ctx.fillStyle = night ? COLORS.silhouetteNight : COLORS.silhouette;
    const base = groundY;
    const u = w / 100;
    // saloon
    ctx.fillRect(x + 4 * u, base - h * 0.30, 20 * u, h * 0.30);
    ctx.fillRect(x + 6 * u, base - h * 0.36, 16 * u, h * 0.06);
    // house
    ctx.fillRect(x + 27 * u, base - h * 0.20, 13 * u, h * 0.20);
    ctx.beginPath();
    ctx.moveTo(x + 26 * u, base - h * 0.20);
    ctx.lineTo(x + 33.5 * u, base - h * 0.28);
    ctx.lineTo(x + 41 * u, base - h * 0.20);
    ctx.closePath();
    ctx.fill();
    // water tower
    ctx.fillRect(x + 80 * u, base - h * 0.42, 11 * u, h * 0.13);
    ctx.fillRect(x + 81.5 * u, base - h * 0.29, 1.6 * u, h * 0.29);
    ctx.fillRect(x + 87.9 * u, base - h * 0.29, 1.6 * u, h * 0.29);
    // cactus
    const cxp = x + 70 * u;
    ctx.fillRect(cxp, base - h * 0.22, 2.4 * u, h * 0.22);
    ctx.fillRect(cxp - 3.4 * u, base - h * 0.17, 3.4 * u, 1.8 * u);
    ctx.fillRect(cxp - 3.4 * u, base - h * 0.21, 1.8 * u, h * 0.055);
    ctx.fillRect(cxp + 2.4 * u, base - h * 0.14, 3.2 * u, 1.8 * u);
    ctx.fillRect(cxp + 3.8 * u, base - h * 0.185, 1.8 * u, h * 0.045);
    if (night) {
      // Lit windows
      ctx.fillStyle = COLORS.sunset;
      ctx.fillRect(x + 8 * u, base - h * 0.24, 3 * u, h * 0.05);
      ctx.fillRect(x + 15 * u, base - h * 0.24, 3 * u, h * 0.05);
      ctx.fillRect(x + 31 * u, base - h * 0.14, 3 * u, h * 0.05);
    }
    ctx.restore();

    // Sand street + ground line
    ctx.fillStyle = night ? '#4A4238' : COLORS.ground;
    ctx.fillRect(x, groundY, w, groundH);
    ctx.fillStyle = night ? '#5C5142' : COLORS.groundLine;
    ctx.fillRect(x, groundY, w, Math.max(2, Math.round(h * 0.008)));
    return { groundY: groundY + groundH * 0.72 };
  }

  function nail(ctx, x, y, r) {
    ctx.save();
    ctx.fillStyle = '#8E6B4A';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#C9A876';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function stamp(ctx, x, y, text, fontPx, maxWidth, maxRight) {
    // R28: long Latin stamps ('BEIM FAULENZEN ERWISCHT') shrink to
    // stay inside the portrait frame instead of crossing the border,
    // and the centre shifts left so the box never passes maxRight.
    if (maxWidth) {
      fontPx = fitFontPx(ctx, text, fontPx, '700', FONT_DISPLAY,
        Math.max(80, maxWidth - fontPx * 0.9));
    }
    ctx.font = '700 ' + fontPx + 'px ' + FONT_DISPLAY;
    const w = ctx.measureText(text).width + fontPx * 0.9;
    if (maxRight && x + w / 2 > maxRight) x = maxRight - w / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-6 * Math.PI / 180);
    ctx.font = '700 ' + fontPx + 'px ' + FONT_DISPLAY;
    const h = fontPx * 1.7;
    ctx.strokeStyle = COLORS.tavern;
    ctx.lineWidth = Math.max(2, fontPx * 0.09);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = COLORS.tavern;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, fontPx * 0.06);
    ctx.restore();
  }

  function watermark(ctx, x, y, align, fontPx, locale) {
    ctx.save();
    ctx.font = '500 ' + fontPx + 'px ' + FONT_BODY;
    ctx.fillStyle = 'rgba(74,52,40,0.58)';
    ctx.textAlign = align || 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(stringsFor(locale).watermark, x, y);
    ctx.restore();
  }

  /**
   * Draw a full share card. opts:
   * { size:'xhs'|'wide'|'square', style:'postcard'|'wanted',
   *   theme:'day'|'night', locale:'zh'|'en'|'de', petName, caption,
   *   reason, bountyMinutes, stampText, dateKey, openDays }
   * drawPet(ctx, cx, groundY, targetH)
   * Latin captions/reasons get a larger char budget than CJK (a German
   * reason is naturally 2-3x the glyphs); an explicit stamp from any
   * locale's preset list is honored, the default follows opts.locale.
   */
  function drawShareCard(ctx, opts, drawPet) {
    const o = opts || {};
    const size = SIZES[o.size] || SIZES.xhs;
    const W = size.width;
    const H = size.height;
    const style = o.style === 'wanted' ? 'wanted' : 'postcard';
    const theme = o.theme === 'night' ? 'night' : 'day';
    const locale = normalizeLocale(o.locale);
    const presets = presetsFor(locale);
    const latin = locale !== 'zh';
    const petName = cleanCaption(o.petName, 16) || STRINGS[locale].defaultPetName;
    const caption = cleanCaption(o.caption, latin ? 72 : 36) || presets.captions[0];
    const dateKey = typeof o.dateKey === 'string' ? o.dateKey : '';
    const openDays = Math.max(0, Math.floor(Number(o.openDays) || 0));
    const stampKnown = LOCALES.some((loc) =>
      WANTED_STAMPS_BY_LOCALE[loc].includes(o.stampText));

    ctx.save();
    ctx.fillStyle = style === 'wanted' ? COLORS.parchment : COLORS.paper;
    ctx.fillRect(0, 0, W, H);

    if (style === 'wanted') {
      drawWanted(ctx, { W, H, theme, locale, petName, caption, dateKey, openDays,
        reason: cleanCaption(o.reason, latin ? 48 : 18) || presets.reasons[1],
        bounty: clampBounty(o.bountyMinutes),
        stampText: stampKnown ? o.stampText : presets.stamps[0]
      }, drawPet);
    } else if (size.id === 'wide') {
      drawPostcardWide(ctx, { W, H, theme, locale, petName, caption, dateKey, openDays }, drawPet);
    } else {
      drawPostcardTall(ctx, { W, H, theme, locale, petName, caption, dateKey, openDays,
        stageRatio: size.id === 'xhs' ? 0.64 : 0.72 }, drawPet);
    }
    ctx.restore();
    return { width: W, height: H, size: size.id, style, locale };
  }

  function drawPostcardTall(ctx, p, drawPet) {
    const { W, H } = p;
    const margin = Math.round(W * 0.055);
    const stageH = Math.round(H * p.stageRatio);
    const stage = paintStage(ctx, margin, margin, W - margin * 2, stageH - margin, p.theme);
    // Wood frame
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 4;
    ctx.strokeRect(margin, margin, W - margin * 2, stageH - margin);
    nail(ctx, margin + 14, margin + 14, 7);
    nail(ctx, W - margin - 14, margin + 14, 7);

    drawPet(ctx, W / 2, stage.groundY, (stageH - margin) * 0.62);

    const textTop = stageH + Math.round(H * 0.035);
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 ' + Math.round(W * 0.042) + 'px ' + FONT_DISPLAY;
    ctx.fillText(fitText(ctx, p.petName, W - margin * 2), margin, textTop + W * 0.042);

    ctx.font = '500 ' + Math.round(W * 0.034) + 'px ' + FONT_BODY;
    ctx.fillStyle = COLORS.inkMuted;
    const lines = wrapTextLocale(ctx, p.caption, W - margin * 2, 2, p.locale);
    lines.forEach((line, i) => {
      ctx.fillText(line, margin, textTop + W * 0.105 + i * W * 0.048);
    });

    const footY = H - margin;
    ctx.font = '500 ' + Math.round(W * 0.024) + 'px ' + FONT_MONO;
    ctx.fillStyle = COLORS.inkMuted;
    const meta = [p.dateKey, p.openDays > 0 ? stringsFor(p.locale).openDays(p.openDays) : '']
      .filter(Boolean).join(' · ');
    if (meta) ctx.fillText(meta, margin, footY);
    watermark(ctx, W - margin, footY, 'right', Math.round(W * 0.021), p.locale);
  }

  function drawPostcardWide(ctx, p, drawPet) {
    const { W, H } = p;
    const margin = Math.round(H * 0.06);
    const stageW = Math.round(W * 0.62) - margin;
    const stage = paintStage(ctx, margin, margin, stageW, H - margin * 2, p.theme);
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 4;
    ctx.strokeRect(margin, margin, stageW, H - margin * 2);
    nail(ctx, margin + 14, margin + 14, 7);
    nail(ctx, margin + stageW - 14, margin + 14, 7);
    drawPet(ctx, margin + stageW / 2, stage.groundY, (H - margin * 2) * 0.66);

    const tx = Math.round(W * 0.62) + Math.round(W * 0.03);
    const tw = W - tx - margin;
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 ' + Math.round(H * 0.062) + 'px ' + FONT_DISPLAY;
    const nameLines = wrapText(ctx, p.petName, tw, 2);
    nameLines.forEach((line, i) => {
      ctx.fillText(line, tx, margin + H * 0.14 + i * H * 0.075);
    });
    ctx.fillStyle = COLORS.sunset;
    ctx.fillRect(tx, margin + H * 0.14 + nameLines.length * H * 0.075, Math.round(tw * 0.35), 5);

    ctx.font = '500 ' + Math.round(H * 0.042) + 'px ' + FONT_BODY;
    ctx.fillStyle = COLORS.inkMuted;
    const lines = wrapTextLocale(ctx, p.caption, tw, 3, p.locale);
    lines.forEach((line, i) => {
      ctx.fillText(line, tx, margin + H * 0.36 + i * H * 0.06);
    });

    const footY = H - margin;
    ctx.font = '500 ' + Math.round(H * 0.03) + 'px ' + FONT_MONO;
    ctx.fillStyle = COLORS.inkMuted;
    const meta = [p.dateKey, p.openDays > 0 ? stringsFor(p.locale).openDays(p.openDays) : '']
      .filter(Boolean).join(' · ');
    if (meta) ctx.fillText(meta, tx, footY - H * 0.05);
    watermark(ctx, tx, footY, 'left', Math.round(H * 0.026), p.locale);
  }

  function drawWanted(ctx, p, drawPet) {
    const { W, H } = p;
    const margin = Math.round(Math.min(W, H) * 0.05);
    // Double woodcut inner frame + corner nails
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(margin, margin, W - margin * 2, H - margin * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(margin + 12, margin + 12, W - (margin + 12) * 2, H - (margin + 12) * 2);
    nail(ctx, margin + 22, margin + 22, 8);
    nail(ctx, W - margin - 22, margin + 22, 8);
    nail(ctx, margin + 22, H - margin - 22, 8);
    nail(ctx, W - margin - 22, H - margin - 22, 8);

    const cx = W / 2;
    const titlePx = Math.round(Math.min(W, H) * 0.11);
    ctx.fillStyle = COLORS.inkStrong;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '900 ' + titlePx + 'px ' + FONT_DISPLAY;
    ctx.fillText('WANTED', cx, margin + titlePx * 1.25);
    const str = stringsFor(p.locale);
    fitFontPx(ctx, str.wantedSubtitle, Math.round(titlePx * 0.34),
      '700', FONT_DISPLAY, W - margin * 4);
    ctx.fillStyle = COLORS.tavernText;
    ctx.fillText(str.wantedSubtitle, cx, margin + titlePx * 1.72);
    ctx.fillStyle = COLORS.tavern;
    ctx.fillRect(cx - W * 0.18, margin + titlePx * 1.88, W * 0.36, 4);

    // Framed pet portrait (height capped so name/reason/bounty/footer
    // never overlap on wide/square canvases)
    const frameTop = margin + titlePx * 2.15;
    const frameW = Math.round(W * 0.72);
    const frameH = Math.max(160, Math.min(
      Math.round(H * 0.42),
      Math.round(H - frameTop - H * 0.36)
    ));
    const frameX = cx - frameW / 2;
    const stage = paintStage(ctx, frameX, frameTop, frameW, frameH, p.theme);
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 4;
    ctx.strokeRect(frameX, frameTop, frameW, frameH);
    drawPet(ctx, cx, stage.groundY, frameH * 0.78);
    stamp(ctx, frameX + frameW - frameW * 0.13, frameTop + frameH - frameH * 0.10,
      p.stampText, Math.round(Math.min(W, H) * 0.032), frameW * 0.66,
      frameX + frameW - 10);

    let y = frameTop + frameH + Math.round(H * 0.055);
    ctx.fillStyle = COLORS.inkStrong;
    ctx.font = '700 ' + Math.round(Math.min(W, H) * 0.045) + 'px ' + FONT_DISPLAY;
    ctx.fillText(fitText(ctx, p.petName, W - margin * 4), cx, y);

    y += Math.round(H * 0.05);
    fitFontPx(ctx, str.wantedReason(p.reason),
      Math.round(Math.min(W, H) * 0.034), '500', FONT_BODY, W - margin * 4);
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText(str.wantedReason(p.reason), cx, y);

    y += Math.round(H * 0.075);
    fitFontPx(ctx, str.bounty(p.bounty), Math.round(Math.min(W, H) * 0.058),
      '900', FONT_DISPLAY, W - margin * 4);
    ctx.fillStyle = COLORS.tavernText;
    ctx.fillText(str.bounty(p.bounty), cx, y);
    ctx.font = '600 ' + Math.round(Math.min(W, H) * 0.026) + 'px ' + FONT_MONO;
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText(fitText(ctx, str.bountySub(p.bounty), W - margin * 4),
      cx, y + Math.round(H * 0.038));

    const footY = H - margin - Math.round(H * 0.03);
    ctx.font = '500 ' + Math.round(Math.min(W, H) * 0.024) + 'px ' + FONT_MONO;
    ctx.fillStyle = COLORS.inkMuted;
    ctx.textAlign = 'left';
    if (p.dateKey) ctx.fillText(p.dateKey, margin + 28, footY);
    watermark(ctx, W - margin - 28, footY, 'right',
      Math.round(Math.min(W, H) * 0.021), p.locale);
  }

  /**
   * R19 小镇周报: storybook weekly report card (1080x1440), painted
   * locally from the town journal summary. opts:
   * { theme, locale, petName, headline, weekStart, weekEnd, openDays,
   *   totals:{focusMin,patrols,todos,water,pets,mischief,duo,letters,stars},
   *   days:[{weekday,focusMin,isToday,isFuture} x7], activeDays,
   *   focusDelta }
   * All numbers are clamped here too — the painter never trusts input.
   */
  function drawWeeklyReport(ctx, opts, drawPet) {
    const o = opts || {};
    const W = 1080;
    const H = 1440;
    const theme = o.theme === 'night' ? 'night' : 'day';
    const locale = normalizeLocale(o.locale);
    const str = STRINGS[locale];
    const petName = cleanCaption(o.petName, 16) || str.defaultPetName;
    const headline = cleanCaption(o.headline, locale === 'zh' ? 40 : 96) ||
      str.weeklyDefaultHeadline;
    const totals = (o.totals && typeof o.totals === 'object') ? o.totals : {};
    const num = (v) => {
      const n = Math.floor(Number(v));
      return Number.isFinite(n) && n > 0 ? Math.min(100000, n) : 0;
    };
    const days = Array.isArray(o.days) ? o.days.slice(0, 7) : [];
    while (days.length < 7) days.push({ weekday: '', focusMin: 0, isFuture: true });
    const activeDays = Math.min(7, num(o.activeDays));
    const focusDelta = Math.floor(Number(o.focusDelta) || 0);
    const openDays = num(o.openDays);
    const range = [cleanCaption(o.weekStart, 10), cleanCaption(o.weekEnd, 10)]
      .filter(Boolean).join(' ~ ');

    ctx.save();
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, W, H);
    const margin = 60;
    // Double woodcut frame + nails, same family as the wanted poster.
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(margin - 18, margin - 18, W - (margin - 18) * 2, H - (margin - 18) * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(margin - 6, margin - 6, W - (margin - 6) * 2, H - (margin - 6) * 2);
    nail(ctx, margin + 6, margin + 6, 8);
    nail(ctx, W - margin - 6, margin + 6, 8);
    nail(ctx, margin + 6, H - margin - 6, 8);
    nail(ctx, W - margin - 6, H - margin - 6, 8);

    // Masthead
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COLORS.tavernText;
    ctx.font = '600 30px ' + FONT_MONO;
    ctx.fillText('D A N G O   T O W N   G A Z E T T E', W / 2, margin + 52);
    ctx.fillStyle = COLORS.inkStrong;
    fitFontPx(ctx, str.weeklyTitle, 92, '900', FONT_DISPLAY, W - margin * 2);
    ctx.fillText(str.weeklyTitle, W / 2, margin + 152);
    ctx.fillStyle = COLORS.tavern;
    ctx.fillRect(W / 2 - 190, margin + 176, 380, 5);
    ctx.font = '500 30px ' + FONT_MONO;
    ctx.fillStyle = COLORS.inkMuted;
    const metaLine = [range, openDays > 0 ? str.openDays(openDays) : '']
      .filter(Boolean).join(' · ');
    if (metaLine) ctx.fillText(metaLine, W / 2, margin + 224);

    // Stage with the pet
    const stageY = margin + 252;
    const stageH = 380;
    const stage = paintStage(ctx, margin, stageY, W - margin * 2, stageH, theme);
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 4;
    ctx.strokeRect(margin, stageY, W - margin * 2, stageH);
    drawPet(ctx, W / 2, stage.groundY, stageH * 0.72);
    stamp(ctx, W - margin - 108, stageY + stageH - 52,
      activeDays >= 5 ? str.weeklyStampFull
        : (num(totals.focusMin) > 0 ? str.weeklyStampPatrol : str.weeklyStampLamps),
      30, (W - margin * 2) * 0.52, W - margin - 10);

    // Headline (long Latin headlines shrink a step rather than
    // silently dropping their last words past line two)
    let y = stageY + stageH + 66;
    ctx.fillStyle = COLORS.ink;
    ctx.font = '700 40px ' + FONT_DISPLAY;
    let headLines = wrapTextLocale(ctx, headline, W - margin * 2 - 40, 2, locale);
    if (locale !== 'zh' && headLines.join(' ') !== headline) {
      ctx.font = '700 33px ' + FONT_DISPLAY;
      headLines = wrapTextLocale(ctx, headline, W - margin * 2 - 40, 2, locale);
    }
    headLines.forEach((line, i) => ctx.fillText(line, W / 2, y + i * 52));
    y += headLines.length * 52 + 26;
    // A two-line Latin headline pushes the footer into the watermark;
    // tighten chart/stats rhythm only then (zh one-liners unchanged).
    const tight = headLines.length > 1;

    // 7-day focus bars
    const chartX = margin + 30;
    const chartW = W - margin * 2 - 60;
    const chartH = tight ? 148 : 170;
    const maxFocus = Math.max(25, ...days.map((d) => num(d && d.focusMin)));
    const slotW = chartW / 7;
    const barW = Math.round(slotW * 0.52);
    ctx.strokeStyle = COLORS.groundLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(chartX, y + chartH);
    ctx.lineTo(chartX + chartW, y + chartH);
    ctx.stroke();
    days.forEach((d, i) => {
      const v = num(d && d.focusMin);
      const future = Boolean(d && d.isFuture);
      const bh = v > 0 ? Math.max(10, Math.round((v / maxFocus) * (chartH - 34))) : 6;
      const bx = chartX + slotW * i + (slotW - barW) / 2;
      ctx.fillStyle = future ? 'rgba(110,82,65,0.18)'
        : (d && d.isToday ? COLORS.tavern : COLORS.sunset);
      ctx.fillRect(bx, y + chartH - bh, barW, bh);
      ctx.font = '600 26px ' + FONT_BODY;
      ctx.fillStyle = future ? 'rgba(110,82,65,0.45)' : COLORS.inkMuted;
      ctx.fillText(str.weekday(i, cleanCaption(d && d.weekday, 1)),
        chartX + slotW * i + slotW / 2, y + chartH + 38);
      if (v > 0) {
        ctx.font = '600 24px ' + FONT_MONO;
        ctx.fillStyle = COLORS.ink;
        ctx.fillText(String(v), chartX + slotW * i + slotW / 2, y + chartH - bh - 10);
      }
    });
    y += chartH + (tight ? 70 : 78);

    // Stat rows (2 columns x 3): focus / bounties / companionship.
    // R28: the value column starts after the measured label — German
    // labels ('Fokus-Patrouille') are wider than the old fixed 138px
    // offset and would collide with the value.
    const deltaText = focusDelta !== 0 ? str.delta(focusDelta) : '';
    const stats = [
      [str.statFocus, str.statFocusValue(num(totals.focusMin), deltaText)],
      [str.statTodos, str.statTodosValue(num(totals.todos))],
      [str.statWater, str.statWaterValue(num(totals.water))],
      [str.statPets, str.statPetsValue(num(totals.pets))],
      [str.statMischief, str.statMischiefValue(num(totals.mischief))],
      [str.statDuo, str.statDuoValue(num(totals.duo), num(totals.letters))]
    ];
    const colW = (W - margin * 2 - 40) / 2;
    stats.forEach((row, i) => {
      const cx = margin + 20 + (i % 2) * colW;
      const ry = y + Math.floor(i / 2) * (tight ? 66 : 72);
      ctx.textAlign = 'left';
      ctx.font = '600 28px ' + FONT_BODY;
      ctx.fillStyle = COLORS.tavernText;
      ctx.fillText(row[0], cx, ry);
      const labelW = ctx.measureText(row[0]).width;
      const valueX = cx + Math.max(138, Math.ceil(labelW) + 18);
      ctx.font = '500 30px ' + FONT_BODY;
      ctx.fillStyle = COLORS.ink;
      const valueW = ctx.measureText(row[1]).width;
      if (valueX + valueW <= cx + colW - 12) {
        ctx.fillText(row[1], valueX, ry);
      } else {
        // Latin label+value pairs run ~35% longer than Chinese and
        // overflow the column: the value drops under its label (the
        // 72px row pitch has room) instead of truncating mid-word.
        ctx.fillText(fitText(ctx, row[1], colW - 12), cx, ry + 38);
      }
    });
    y += 3 * (tight ? 66 : 72) + 18;

    ctx.textAlign = 'center';
    ctx.font = '500 28px ' + FONT_BODY;
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText(fitText(ctx, str.weeklyFooter(petName, activeDays), W - margin * 2), W / 2, y);
    watermark(ctx, W - margin, H - margin + 6, 'right', 24, locale);
    ctx.restore();
    return { width: W, height: H, size: 'xhs', style: 'weekly', locale };
  }

  return {
    SIZES,
    STYLES,
    LOCALES,
    CAPTION_PRESETS,
    WANTED_REASONS,
    WANTED_STAMPS,
    CAPTION_PRESETS_BY_LOCALE,
    WANTED_REASONS_BY_LOCALE,
    WANTED_STAMPS_BY_LOCALE,
    normalizeLocale,
    presetsFor,
    stringsFor,
    COLORS,
    clampBounty,
    cleanCaption,
    paintStage,
    drawShareCard,
    drawWeeklyReport
  };
});
