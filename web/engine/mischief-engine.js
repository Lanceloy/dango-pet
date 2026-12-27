(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.mischiefEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // R7 mischief mode ("wanted mode"): opt-in low-intensity pranks.
  // Pure logic, zero DOM. Iron rules live here, not just in the UI:
  // default off, first enable needs confirmation, three intensities,
  // quiet/focus/hidden/panel/menu/busy fully suppress, frequency caps,
  // bottom-lane out-and-back acts only, actor returns near its start,
  // the fake cursor is a cartoon prop and nothing here can touch the
  // real cursor, user windows, or files.

  const CONFIG = Object.freeze({
    intensities: Object.freeze({
      light: Object.freeze({
        minGapMs: 12 * 60000, maxGapMs: 25 * 60000,
        hourlyCap: 2, dailyCap: 8, firstDelayMs: 4 * 60000
      }),
      rowdy: Object.freeze({
        minGapMs: 4 * 60000, maxGapMs: 9 * 60000,
        hourlyCap: 6, dailyCap: 24, firstDelayMs: 90000
      })
    }),
    actCooldownMs: 20 * 60000,
    recentExclude: 2,
    retryMs: 55000,
    interruptRetryMs: 60000,
    laneMargin: 70,
    travelMaxPx: 420,
    travelFrac: 0.35,
    travelMinPx: 120,
    printsCap: 24,
    printLifeMs: 6000,
    printSpacingPx: 40,
    actHardCapMs: 14000,
    minScreenW: 640,
    cursorLaneBandPx: 180,
    cursorLaneDistPx: 280,
    returnTolerancePx: 40
  });

  const INTENSITIES = Object.freeze(['off', 'light', 'rowdy']);
  const TIER_RANK = Object.assign(Object.create(null), { off: 0, light: 1, rowdy: 2 });

  const ACTS = Object.freeze([
    Object.freeze({ id: 'carry_orange', label: '叼橘子', icon: 'orange', minIntensity: 'light', durationMs: 9000, desc: '叼着橘子沿桌边巡一圈，掉了再捡回来' }),
    Object.freeze({ id: 'wanted_note', label: '叼通缉令', icon: 'scroll', minIntensity: 'light', durationMs: 10000, desc: '拖一张通缉令纸条钉在桌边，风一吹就跑' }),
    Object.freeze({ id: 'hoofprints', label: '马蹄印涂鸦', icon: 'paw', minIntensity: 'light', durationMs: 8000, desc: '小跑一圈，留下一串慢慢消失的蹄印' }),
    Object.freeze({ id: 'tumbleweed_roll', label: '风滚草滚过', icon: 'cactus', minIntensity: 'light', durationMs: 9000, desc: '风滚草滚过桌边，追两步扑个空（或抱住）' }),
    Object.freeze({ id: 'saddlebag_rummage', label: '翻马鞍袋', icon: 'backpack', minIntensity: 'light', durationMs: 9000, desc: '翻出袜子和星星徽章，再心虚地塞回去' }),
    Object.freeze({ id: 'hide_hat', label: '藏帽子', icon: 'cowboy', minIntensity: 'rowdy', durationMs: 11000, desc: '把警长帽藏到仙人掌后，帽子最后一定回来' }),
    Object.freeze({ id: 'fake_cursor', label: '叼假光标', icon: 'cursor', minIntensity: 'rowdy', durationMs: 9000, desc: '拖着系绳的卡通假光标得意巡街，真光标毫发无损' })
  ]);
  const ACT_BY_ID = Object.create(null);
  for (const a of ACTS) ACT_BY_ID[a.id] = a;

  const BAD_KEYS = Object.assign(Object.create(null),
    { __proto__: 1, constructor: 1, prototype: 1 });
  const VOICES = Object.assign(Object.create(null),
    { tuanzi: 1, juzi: 1, neutral: 1 });

  function finite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function smooth(u) {
    const t = clamp(u, 0, 1);
    return t * t * (3 - 2 * t);
  }
  function lerp(a, b, u) { return a + (b - a) * clamp(u, 0, 1); }
  // Out-and-back envelope: 0 -> 1 over [0,outEnd], hold, back to 0 by 1.
  function outBack(p, outEnd, holdEnd) {
    if (p <= 0) return 0;
    if (p < outEnd) return smooth(p / outEnd);
    if (p < holdEnd) return 1;
    if (p >= 1) return 0;
    return 1 - smooth((p - holdEnd) / (1 - holdEnd));
  }
  function seg(p, a, b) { return clamp((p - a) / Math.max(0.0001, b - a), 0, 1); }
  function isSafeKey(key) {
    return typeof key === 'string' && key.length > 0 && key.length <= 64 &&
      !BAD_KEYS[key];
  }

  function sanitizePersisted(raw) {
    const out = {
      intensity: 'off', confirmed: false, counts: {},
      todayCount: 0, todayDateKey: '', totalCount: 0, shooedCount: 0,
      recentStarts: [], actLastAt: {}, recentActIds: [],
      lastActAtMs: 0, lastActId: ''
    };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    if (INTENSITIES.includes(raw.intensity)) out.intensity = raw.intensity;
    out.confirmed = raw.confirmed === true;
    // An unconfirmed non-off intensity can never be legitimate state.
    if (!out.confirmed) out.intensity = 'off';
    if (raw.counts && typeof raw.counts === 'object') {
      for (const id of Object.keys(raw.counts)) {
        if (!ACT_BY_ID[id]) continue;
        out.counts[id] = Math.floor(clamp(finite(raw.counts[id], 0), 0, 99999));
      }
    }
    if (raw.actLastAt && typeof raw.actLastAt === 'object') {
      for (const id of Object.keys(raw.actLastAt)) {
        if (!ACT_BY_ID[id]) continue;
        const v = finite(raw.actLastAt[id], 0);
        if (v > 0) out.actLastAt[id] = v;
      }
    }
    out.todayCount = Math.floor(clamp(finite(raw.todayCount, 0), 0, 999));
    out.todayDateKey = typeof raw.todayDateKey === 'string'
      ? raw.todayDateKey.slice(0, 16) : '';
    out.totalCount = Math.floor(clamp(finite(raw.totalCount, 0), 0, 999999));
    out.shooedCount = Math.floor(clamp(finite(raw.shooedCount, 0), 0, 999999));
    if (Array.isArray(raw.recentStarts)) {
      out.recentStarts = raw.recentStarts
        .map((v) => finite(v, 0)).filter((v) => v > 0).slice(-32);
    }
    if (Array.isArray(raw.recentActIds)) {
      out.recentActIds = raw.recentActIds
        .filter((id) => Boolean(ACT_BY_ID[id])).slice(-4);
    }
    out.lastActAtMs = Math.max(0, finite(raw.lastActAtMs, 0));
    out.lastActId = ACT_BY_ID[raw.lastActId] ? raw.lastActId : '';
    return out;
  }

  // R27: line caps are display-width units (CJK/fullwidth = 2, Latin = 1)
  // so the 28-char Chinese bubble rule (56 units) admits natural English
  // lines of the same visual width instead of butchering them to 28 chars.
  function displayWidth(str) {
    let w = 0;
    for (const ch of String(str)) {
      w += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 2 : 1;
    }
    return w;
  }

  function poolErrors(errors, label, pool, maxLen) {
    if (!pool || typeof pool !== 'object') {
      errors.push(`${label}: missing pool`);
      return;
    }
    for (const voice of Object.keys(VOICES)) {
      const lines = pool[voice];
      if (!Array.isArray(lines) || lines.length < 2) {
        errors.push(`${label}.${voice}: needs >=2 lines`);
        continue;
      }
      for (const line of lines) {
        if (typeof line !== 'string' || !line.trim()) {
          errors.push(`${label}.${voice}: empty line`);
        } else if (displayWidth(line) > maxLen * 2) {
          errors.push(`${label}.${voice}: line over ${maxLen} chars`);
        } else if (/[<>]/.test(line)) {
          errors.push(`${label}.${voice}: angle brackets not allowed`);
        }
      }
    }
  }

  function validateDialogue(lines) {
    const errors = [];
    if (!lines || typeof lines !== 'object') {
      return { ok: false, errors: ['lines missing'] };
    }
    const acts = lines.acts || {};
    for (const act of ACTS) {
      const entry = acts[act.id];
      if (!entry) { errors.push(`${act.id}: missing`); continue; }
      poolErrors(errors, `${act.id}.start`, entry.start, 28);
      poolErrors(errors, `${act.id}.end`, entry.end, 28);
      poolErrors(errors, `${act.id}.partner`, entry.partner, 28);
    }
    poolErrors(errors, 'shoo', lines.shoo, 28);
    poolErrors(errors, 'stop', lines.stop, 28);
    if (!Array.isArray(lines.notes) || lines.notes.length < 8) {
      errors.push('notes: needs >=8');
    } else {
      for (const note of lines.notes) {
        if (typeof note !== 'string' || !note.trim() ||
            displayWidth(note) > 48 || /[<>]/.test(note)) {
          errors.push('notes: bad note');
          break;
        }
      }
    }
    return { ok: errors.length === 0, errors };
  }

  function createMischiefDirector(opts) {
    const o = opts || {};
    let lines = (o.lines && typeof o.lines === 'object') ? o.lines : {};
    const rng = typeof o.rng === 'function' ? o.rng : Math.random;
    const bootMs = finite(o.nowMs, Date.now());
    const st = sanitizePersisted(o.persisted);
    let dirty = false;
    let active = null; // {id,def,startMs,durationMs,ctx,preview,spokeEnd,lastPrintX}
    let prints = [];
    let suppressedReason = st.intensity === 'off' ? 'off' : '';
    // Boot with intensity on: first act after the first-delay, never an
    // ambush for an overdue schedule (nextAt is not persisted).
    let nextAtMs = st.intensity === 'off'
      ? 0
      : bootMs + CONFIG.intensities[st.intensity].firstDelayMs;
    const lastLineByKey = Object.create(null);
    let pendingEvents = [];
    let pendingBubbles = [];

    function rand() { return clamp(finite(rng(), 0.5), 0, 0.999999); }
    function tier() {
      return st.intensity === 'off' ? null : CONFIG.intensities[st.intensity];
    }
    function gapMs() {
      const t = tier() || CONFIG.intensities.light;
      return t.minGapMs + rand() * (t.maxGapMs - t.minGapMs);
    }
    function pickLine(pool, voice, key) {
      if (!pool || typeof pool !== 'object') return '';
      const v = VOICES[voice] ? voice : 'neutral';
      const arr = Array.isArray(pool[v]) && pool[v].length
        ? pool[v]
        : (Array.isArray(pool.neutral) ? pool.neutral : []);
      if (!arr.length) return '';
      let idx = Math.floor(rand() * arr.length);
      if (arr.length > 1 && lastLineByKey[key] === arr[idx]) {
        idx = (idx + 1) % arr.length;
      }
      lastLineByKey[key] = arr[idx];
      return arr[idx];
    }
    function rollDate(env) {
      const key = env && typeof env.dateKey === 'string' ? env.dateKey : '';
      if (key && st.todayDateKey && key !== st.todayDateKey) {
        st.todayCount = 0;
        dirty = true;
      }
      if (key) st.todayDateKey = key;
    }
    function startsInLastHour(nowMs) {
      return st.recentStarts.filter((t) => nowMs - t < 3600000).length;
    }
    function actorXOf(env) {
      return env && env.duoPresent ? finite(env.duoX, 0) : finite(env && env.primaryX, 0);
    }
    // Suppression for starting an act. Preview bypasses panel/menu (the
    // click itself is the consent) but nothing else.
    function suppression(env, nowMs, forPreview) {
      const e = env || {};
      if (active) return 'active';
      if (e.quiet) return 'quiet';
      if (e.focus) return 'focus';
      if (e.hidden) return 'hidden';
      if (!forPreview && e.panelOpen) return 'panel';
      if (!forPreview && e.menuOpen) return 'menu';
      if (e.busy) return 'busy';
      if (finite(e.W, 0) < CONFIG.minScreenW) return 'narrow';
      if (e.cursorRecent &&
          finite(e.cursorY, 0) > finite(e.groundY, 0) - CONFIG.cursorLaneBandPx &&
          Math.abs(finite(e.cursorX, 0) - actorXOf(e)) < CONFIG.cursorLaneDistPx) {
        return 'cursor_lane';
      }
      if (!forPreview) {
        if (st.intensity === 'off') return 'off';
        const t = tier();
        if (startsInLastHour(nowMs) >= t.hourlyCap) return 'cap_hour';
        if (st.todayCount >= t.dailyCap) return 'cap_day';
      }
      return '';
    }
    function eligibleActs(nowMs) {
      const rank = TIER_RANK[st.intensity];
      return ACTS.filter((a) => {
        if (TIER_RANK[a.minIntensity] > rank) return false;
        if (st.recentActIds.slice(-CONFIG.recentExclude).includes(a.id)) return false;
        const last = st.actLastAt[a.id] || 0;
        if (nowMs - last < CONFIG.actCooldownMs) return false;
        return true;
      });
    }
    function startAct(def, nowMs, env, preview) {
      const W = Math.max(CONFIG.minScreenW, finite(env.W, 1280));
      const groundY = finite(env.groundY, 900);
      const duo = Boolean(env.duoPresent);
      const margin = CONFIG.laneMargin;
      const startX = clamp(actorXOf(env), margin, W - margin);
      // Travel toward the roomier side so the lane run never clips.
      const dir = (W - margin - startX) >= (startX - margin) ? 1 : -1;
      const room = dir > 0 ? (W - margin - startX) : (startX - margin);
      const dist = clamp(
        Math.min(CONFIG.travelMaxPx, W * CONFIG.travelFrac, room),
        Math.min(CONFIG.travelMinPx, Math.max(0, room)), CONFIG.travelMaxPx);
      const partnerStartX = duo
        ? clamp(finite(env.primaryX, startX), margin, W - margin) : null;
      const reduced = Boolean(env.reducedMotion);
      const durationMs = Math.min(CONFIG.actHardCapMs,
        Math.round(def.durationMs * (reduced ? 1.25 : 1)));
      const notes = Array.isArray(lines.notes) ? lines.notes : [];
      active = {
        id: def.id, def, startMs: nowMs, durationMs,
        preview: Boolean(preview), spokeEnd: false, lastPrintX: startX,
        ctx: {
          W, groundY, duo, startX, dir, dist,
          targetX: startX + dir * dist,
          partnerStartX, reduced,
          actorVoice: duo
            ? (VOICES[env.secondaryVoice] ? env.secondaryVoice : 'neutral')
            : (VOICES[env.primaryVoice] ? env.primaryVoice : 'neutral'),
          partnerVoice: VOICES[env.primaryVoice] ? env.primaryVoice : 'neutral',
          noteText: notes.length
            ? pickLine({ neutral: notes }, 'neutral', 'notes') : '',
          hugWeed: rand() < 0.5
        }
      };
      st.counts[def.id] = (st.counts[def.id] || 0) + 1;
      st.totalCount += 1;
      st.lastActAtMs = nowMs;
      st.lastActId = def.id;
      st.actLastAt[def.id] = nowMs;
      st.recentActIds = st.recentActIds.concat(def.id).slice(-4);
      if (!preview) {
        st.todayCount += 1;
        st.recentStarts = st.recentStarts.concat(nowMs).slice(-32);
      }
      dirty = true;
      suppressedReason = '';
      const entry = (lines.acts || {})[def.id] || {};
      const text = pickLine(entry.start, active.ctx.actorVoice, `${def.id}.start`);
      return {
        events: [{ type: 'act_start', id: def.id, progress: 0, preview: Boolean(preview) }],
        bubbles: text
          ? [{ speaker: 'actor', voice: active.ctx.actorVoice, text, durationMs: 2600 }]
          : []
      };
    }
    function endAct(nowMs, kind, progress) {
      const done = active;
      active = null;
      if (st.intensity !== 'off') {
        // Completed, shooed, or previewed: the next auto act always
        // waits at least a fresh gap (shoo pushes by min gap at least).
        const wait = kind === 'act_shooed'
          ? Math.max((tier() || CONFIG.intensities.light).minGapMs, gapMs())
          : gapMs();
        nextAtMs = Math.max(nextAtMs, nowMs + wait);
        if (kind === 'act_end') nextAtMs = nowMs + wait;
      }
      dirty = true;
      return { type: kind, id: done ? done.id : '', progress: progress || 0 };
    }
    function addPrint(x, y, kind, flip) {
      prints.push({ x, y, kind, flip: flip ? 1 : 0, ageMs: 0, alpha: 1 });
      if (prints.length > CONFIG.printsCap) {
        prints.splice(0, prints.length - CONFIG.printsCap);
      }
    }
    function decayPrints(dtMs) {
      if (!prints.length) return;
      for (const pr of prints) {
        pr.ageMs += dtMs;
        pr.alpha = clamp(1 - pr.ageMs / CONFIG.printLifeMs, 0, 1);
      }
      prints = prints.filter((pr) => pr.alpha > 0.02);
    }

    // ---- choreography: pure function of progress ----
    function choreograph(p) {
      const c = active.ctx;
      const id = active.id;
      const gy = c.groundY;
      const dir = c.dir;
      let actorX = c.startX;
      let pose = 'idle';
      let squashX = 1;
      let squashY = 1;
      let actorDir = dir;
      const props = [];
      let partner = null;
      const hop = (a, b) => {
        const u = seg(p, a, b);
        return (u > 0 && u < 1 && !c.reduced) ? Math.sin(u * Math.PI) : 0;
      };
      const walkSquash = (moving) => {
        if (moving && !c.reduced) {
          squashY = 1 + Math.sin(p * Math.PI * 14) * 0.03;
          squashX = 2 - squashY;
        }
      };

      if (id === 'carry_orange') {
        const u = outBack(p, 0.42, 0.62);
        actorX = c.startX + dir * c.dist * u;
        pose = p < 0.42 || p > 0.62 ? 'carry' : 'hop';
        const h = hop(0.46, 0.6);
        squashY = 1 + h * 0.12; squashX = 1 - h * 0.06;
        walkSquash(p < 0.42 || p > 0.62);
        if (p > 0.62) actorDir = -dir;
        // Orange: carried, dropped+rolls at the beat, carried home.
        let ox; let oy = gy - 46;
        if (p < 0.42) { ox = actorX + dir * 44; }
        else if (p < 0.62) {
          const r = seg(p, 0.42, 0.58);
          ox = c.targetX + dir * (44 + 58 * smooth(r));
          oy = gy - 14 - Math.sin(r * Math.PI) * 10;
        } else { ox = actorX - dir * 44; }
        props.push({ id: 'orange', x: clamp(ox, 40, c.W - 40), y: oy,
          rot: p * dir * 4, alpha: p > 0.94 ? 1 - seg(p, 0.94, 1) : 1 });
      } else if (id === 'wanted_note') {
        const u = outBack(p, 0.4, 0.68);
        actorX = c.startX + dir * c.dist * u;
        pose = p < 0.4 ? 'sneak' : (p < 0.68 ? 'sit' : 'walk');
        if (p > 0.68) actorDir = -dir;
        walkSquash(p < 0.4 || p > 0.68);
        const pinX = clamp(c.targetX + dir * 78, 60, c.W - 60);
        let nx; let ny = gy - 30; let alpha = 1;
        if (p < 0.4) { nx = actorX - dir * 52; ny = gy - 26; }
        else if (p < 0.72) { nx = pinX; ny = gy - 6; }
        else {
          const w = seg(p, 0.72, 0.95);
          nx = pinX + dir * 190 * smooth(w);
          ny = gy - 6 - Math.sin(w * Math.PI) * 46;
          alpha = 1 - w;
        }
        props.push({ id: 'wanted_note', x: clamp(nx, 52, c.W - 52), y: ny,
          rot: p < 0.4 ? dir * 0.16 : dir * seg(p, 0.72, 0.95) * 0.7,
          alpha, text: c.noteText });
      } else if (id === 'hoofprints') {
        const u = outBack(p, 0.48, 0.54);
        actorX = c.startX + dir * c.dist * u;
        pose = 'run';
        if (p > 0.54) actorDir = -dir;
        const h = hop(0.48, 0.56);
        squashY = 1 + h * 0.1; squashX = 1 - h * 0.05;
        walkSquash(true);
      } else if (id === 'tumbleweed_roll') {
        const u = outBack(p, 0.5, 0.62);
        actorX = c.startX + dir * c.dist * 0.82 * u;
        pose = p < 0.5 ? 'run' : (p < 0.62 ? 'pounce' : 'walk');
        if (p > 0.62) actorDir = -dir;
        const h = hop(0.5, 0.62);
        squashY = 1 + h * 0.14; squashX = 1 - h * 0.07;
        walkSquash(p < 0.5 || p > 0.62);
        // Weed rolls in from the travel side, past the actor, exits.
        const wx = lerp(c.targetX + dir * 300, c.startX - dir * 320, smooth(seg(p, 0, 0.92)));
        const caught = c.hugWeed && p >= 0.56 && p < 0.72;
        props.push({ id: 'tumbleweed',
          x: caught ? actorX + dir * 40 : clamp(wx, 30, c.W - 30),
          y: gy - 18 - (c.reduced ? 0 : Math.abs(Math.sin(p * Math.PI * 6)) * 12),
          rot: -dir * p * 14,
          alpha: p > 0.9 ? 1 - seg(p, 0.9, 1) : 1 });
        if (c.duo && p >= 0.5 && p < 0.75) {
          partner = { x: c.partnerStartX, y: gy, dir: actorX >= c.partnerStartX ? 1 : -1,
            pose: 'shock', squashX: 1, squashY: 1 + hop(0.5, 0.66) * 0.1, rot: 0 };
        }
      } else if (id === 'saddlebag_rummage') {
        const bagX = clamp(c.startX + dir * 84, 60, c.W - 60);
        const u = outBack(p, 0.22, 0.86);
        actorX = c.startX + (bagX - dir * 46 - c.startX) * u;
        pose = p < 0.22 ? 'walk' : (p < 0.58 ? 'dig' : (p < 0.72 ? 'sit' : (p < 0.86 ? 'dig' : 'walk')));
        if (p > 0.86) actorDir = -dir;
        if (pose === 'dig') { squashY = 0.92; squashX = 1.06; }
        walkSquash(p < 0.22 || p > 0.86);
        props.push({ id: 'saddlebag', x: bagX, y: gy, rot: 0,
          alpha: p < 0.06 ? seg(p, 0, 0.06) : (p > 0.94 ? 1 - seg(p, 0.94, 1) : 1) });
        // Sock and badge: tossed out, then sheepishly put back.
        const toss = (a, b, backA, backB, dx) => {
          if (p < a) return null;
          if (p < backA) {
            const t = seg(p, a, b);
            return { x: bagX + dir * dx * smooth(t),
              y: gy - 30 - Math.sin(t * Math.PI) * 64 - (t >= 1 ? -16 : 0),
              alpha: 1, rot: dir * t * 3 };
          }
          const t = seg(p, backA, backB);
          return { x: bagX + dir * dx * (1 - smooth(t)),
            y: gy - 14 - Math.sin(t * Math.PI) * 40,
            alpha: t >= 1 ? 0 : 1, rot: dir * (1 - t) * 3 };
        };
        const sock = toss(0.34, 0.46, 0.72, 0.84, 96);
        if (sock && sock.alpha > 0) props.push(Object.assign({ id: 'sock' }, sock));
        const badge = toss(0.46, 0.58, 0.78, 0.9, -78);
        if (badge && badge.alpha > 0) props.push(Object.assign({ id: 'star_badge' }, badge));
      } else if (id === 'hide_hat') {
        const cactusX = clamp(c.targetX + dir * 40, 70, c.W - 70);
        props.push({ id: 'cactus', x: cactusX, y: gy, rot: 0,
          alpha: p < 0.08 ? seg(p, 0, 0.08) : (p > 0.94 ? 1 - seg(p, 0.94, 1) : 1) });
        if (c.duo) {
          const stealX = c.partnerStartX + (c.startX >= c.partnerStartX ? 64 : -64);
          if (p < 0.24) {
            actorX = lerp(c.startX, stealX, smooth(seg(p, 0, 0.24)));
            pose = 'sneak'; actorDir = stealX >= c.startX ? 1 : -1;
          } else if (p < 0.5) {
            actorX = lerp(stealX, cactusX - dir * 56, smooth(seg(p, 0.24, 0.5)));
            pose = 'run'; actorDir = dir;
          } else if (p < 0.78) {
            actorX = cactusX - dir * 56; pose = 'sit'; actorDir = -dir;
          } else {
            actorX = lerp(cactusX - dir * 56, c.startX, smooth(seg(p, 0.78, 1)));
            pose = 'walk'; actorDir = c.startX >= cactusX ? 1 : -1;
          }
          walkSquash(pose === 'run' || pose === 'walk' || pose === 'sneak');
          // Hat: partner head -> culprit -> behind cactus -> partner head.
          let hx; let hy;
          if (p < 0.24) { hx = c.partnerStartX; hy = gy - 118; }
          else if (p < 0.5) { hx = actorX + dir * 30; hy = gy - 62; }
          else if (p < 0.78) { hx = cactusX + dir * 16; hy = gy - 30; }
          else {
            const t = smooth(seg(p, 0.78, 0.92));
            hx = lerp(cactusX + dir * 16, c.partnerStartX, t);
            hy = lerp(gy - 30, gy - 118, t) - Math.sin(t * Math.PI) * 30;
          }
          props.push({ id: 'sheriff_hat', x: clamp(hx, 40, c.W - 40), y: hy,
            rot: p >= 0.5 && p < 0.78 ? dir * 0.5 : 0,
            alpha: p > 0.96 ? 1 - seg(p, 0.96, 1) : 1 });
          // Partner searches halfway to the cactus and back.
          const search = outBack(seg(p, 0.5, 0.92), 0.45, 0.6);
          partner = {
            x: c.partnerStartX + (cactusX - c.partnerStartX) * 0.45 * search,
            y: gy, dir: cactusX >= c.partnerStartX ? 1 : -1,
            pose: p < 0.5 ? 'shock' : (p < 0.92 ? 'walk' : 'hop'),
            squashX: 1, squashY: 1 + hop(0.92, 1) * 0.1, rot: 0
          };
        } else {
          // Solo: the wind takes the actor's own hat to the cactus.
          const u = outBack(p, 0.55, 0.72);
          actorX = c.startX + (cactusX - dir * 60 - c.startX) * u;
          pose = p < 0.3 ? 'shock' : (p < 0.55 ? 'run' : (p < 0.72 ? 'dig' : 'walk'));
          if (p > 0.72) actorDir = -dir;
          walkSquash(pose === 'run' || pose === 'walk');
          let hx; let hy;
          if (p < 0.3) {
            const t = smooth(seg(p, 0.05, 0.3));
            hx = lerp(c.startX, cactusX + dir * 16, t);
            hy = lerp(gy - 118, gy - 30, t) - Math.sin(t * Math.PI) * 44;
          } else if (p < 0.72) { hx = cactusX + dir * 16; hy = gy - 30; }
          else {
            const t = smooth(seg(p, 0.72, 0.9));
            hx = lerp(cactusX + dir * 16, actorX, t);
            hy = lerp(gy - 30, gy - 118, t);
          }
          props.push({ id: 'sheriff_hat', x: clamp(hx, 40, c.W - 40), y: hy,
            rot: p >= 0.3 && p < 0.72 ? dir * 0.5 : dir * seg(p, 0.05, 0.3) * 1.2,
            alpha: p > 0.96 ? 1 - seg(p, 0.96, 1) : 1 });
        }
      } else if (id === 'fake_cursor') {
        const u = outBack(p, 0.42, 0.62);
        actorX = c.startX + dir * c.dist * u;
        pose = p < 0.42 ? 'carry' : (p < 0.62 ? 'hop' : 'carry');
        if (p > 0.62) actorDir = -dir;
        const h = hop(0.44, 0.6);
        squashY = 1 + h * 0.12; squashX = 1 - h * 0.06;
        walkSquash(p < 0.42 || p > 0.62);
        // Cartoon prop on a string, dragged behind in the lane. It is
        // oversized with an orange outline so nobody mistakes it for
        // the real cursor, which is never touched.
        const cx = actorX - actorDir * 96;
        props.push({ id: 'fake_cursor', fake: true,
          x: clamp(cx, 44, c.W - 44),
          y: gy - 40 - (c.reduced ? 0 : Math.abs(Math.sin(p * Math.PI * 10)) * 8),
          rot: actorDir * 0.12,
          alpha: p > 0.95 ? 1 - seg(p, 0.95, 1) : 1 });
        if (c.duo && p >= 0.42 && p < 0.8) {
          partner = { x: c.partnerStartX, y: gy,
            dir: actorX >= c.partnerStartX ? 1 : -1, pose: 'hop',
            squashX: 1, squashY: 1 + hop(0.44, 0.62) * 0.12, rot: 0 };
        }
      }

      actorX = clamp(actorX, CONFIG.laneMargin - 15, c.W - CONFIG.laneMargin + 15);
      return {
        actor: { x: actorX, y: gy, dir: actorDir, pose,
          squashX, squashY, rot: pose === 'sneak' ? actorDir * 0.05 : 0 },
        partner, props
      };
    }

    function frameBase(events, bubbles) {
      return {
        active: Boolean(active),
        actId: active ? active.id : '',
        phase: 'none', progress: 0,
        actorRole: active ? (active.ctx.duo ? 'secondary' : 'primary') : null,
        actor: null, partner: null, props: [],
        prints: prints.map((pr) => ({ x: pr.x, y: pr.y, alpha: pr.alpha,
          flip: pr.flip, kind: pr.kind })),
        bubbles: bubbles || [], events: events || [],
        frameIntervalMs: active ? 33 : (prints.length ? 100 : 166),
        suppressedReason
      };
    }

    function tick(dtMs, env) {
      const e = env || {};
      const nowMs = finite(e.nowMs, Date.now());
      const dt = clamp(finite(dtMs, 0), 0, 1000);
      rollDate(e);
      decayPrints(dt);
      const events = pendingEvents; pendingEvents = [];
      let bubbles = pendingBubbles; pendingBubbles = [];

      if (active && (e.quiet || e.focus || e.hidden)) {
        // Ambient locks interrupt at once; props vanish with the frame.
        events.push(endAct(nowMs, 'act_interrupted',
          clamp((nowMs - active.startMs) / active.durationMs, 0, 1)));
        suppressedReason = e.quiet ? 'quiet' : (e.focus ? 'focus' : 'hidden');
        nextAtMs = Math.max(nextAtMs, nowMs + CONFIG.interruptRetryMs);
        return frameBase(events, bubbles);
      }

      if (!active && st.intensity !== 'off' && nowMs >= nextAtMs) {
        const reason = suppression(e, nowMs, false);
        if (reason) {
          suppressedReason = reason;
          if (reason === 'cap_hour') {
            const oldest = Math.min(...st.recentStarts.filter(
              (t) => nowMs - t < 3600000));
            nextAtMs = Math.max(nowMs + CONFIG.retryMs,
              Number.isFinite(oldest) ? oldest + 3600000 : nowMs + 300000);
          } else if (reason === 'cap_day') {
            nextAtMs = nowMs + 30 * 60000;
          } else {
            nextAtMs = nowMs + CONFIG.retryMs;
          }
        } else {
          const eligible = eligibleActs(nowMs);
          if (!eligible.length) {
            suppressedReason = 'cooldown';
            nextAtMs = nowMs + CONFIG.retryMs;
          } else {
            const def = eligible[Math.floor(rand() * eligible.length)];
            const started = startAct(def, nowMs, e, false);
            events.push(...started.events);
            bubbles = started.bubbles;
          }
        }
      } else if (!active) {
        suppressedReason = st.intensity === 'off'
          ? 'off'
          : (suppression(e, nowMs, false) || '');
      }

      if (!active) return frameBase(events, bubbles);

      const p = clamp((nowMs - active.startMs) / active.durationMs, 0, 1);
      const scene = choreograph(p);
      // Prints trail the actor while it actually travels.
      const spacing = CONFIG.printSpacingPx * (active.ctx.reduced ? 2 : 1);
      if (Math.abs(scene.actor.x - active.lastPrintX) >= spacing) {
        active.lastPrintX = scene.actor.x;
        addPrint(scene.actor.x - scene.actor.dir * 10,
          active.ctx.groundY + 6,
          active.id === 'hoofprints' ? 'hoof' : 'paw',
          prints.length % 2 === 0);
      }
      if (!active.spokeEnd && p >= 0.62) {
        active.spokeEnd = true;
        const entry = (lines.acts || {})[active.id] || {};
        if (active.ctx.duo) {
          const text = pickLine(entry.partner, active.ctx.partnerVoice,
            `${active.id}.partner`);
          if (text) bubbles.push({ speaker: 'partner',
            voice: active.ctx.partnerVoice, text, durationMs: 2600 });
        } else {
          const text = pickLine(entry.end, active.ctx.actorVoice,
            `${active.id}.end`);
          if (text) bubbles.push({ speaker: 'actor',
            voice: active.ctx.actorVoice, text, durationMs: 2600 });
        }
      }
      const frame = frameBase(events, bubbles);
      frame.phase = p < 0.4 ? 'out' : (p < 0.65 ? 'beat' : 'return');
      frame.progress = p;
      frame.actor = scene.actor;
      frame.partner = scene.partner;
      // Hard lane clamp for every prop, whatever the choreography did.
      frame.props = scene.props.map((prop) => Object.assign({}, prop, {
        x: clamp(prop.x, 24, active.ctx.W - 24),
        y: clamp(prop.y, active.ctx.groundY - 260, active.ctx.groundY + 10)
      }));
      frame.prints = prints.map((pr) => ({ x: pr.x, y: pr.y,
        alpha: pr.alpha, flip: pr.flip, kind: pr.kind }));
      if (p >= 1) {
        // Final frame still shows the actor home; act ends now.
        frame.events = events.concat(endAct(nowMs, 'act_end', 1));
        frame.active = false;
        frame.phase = 'done';
      }
      return frame;
    }

    function cancelActive() {
      pendingEvents = []; pendingBubbles = [];
      const was = active;
      active = null;
      return was;
    }

    return {
      getState() {
        return {
          intensity: st.intensity, confirmed: st.confirmed,
          active: Boolean(active), actId: active ? active.id : '',
          phase: active ? 'running' : 'none',
          todayCount: st.todayCount, todayDateKey: st.todayDateKey,
          totalCount: st.totalCount, shooedCount: st.shooedCount,
          counts: Object.assign({}, st.counts),
          nextAtMs, lastActAtMs: st.lastActAtMs, lastActId: st.lastActId,
          suppressedReason
        };
      },
      exportPersisted() {
        return {
          intensity: st.intensity, confirmed: st.confirmed,
          counts: Object.assign({}, st.counts),
          todayCount: st.todayCount, todayDateKey: st.todayDateKey,
          totalCount: st.totalCount, shooedCount: st.shooedCount,
          recentStarts: st.recentStarts.slice(),
          actLastAt: Object.assign({}, st.actLastAt),
          recentActIds: st.recentActIds.slice(),
          lastActAtMs: st.lastActAtMs, lastActId: st.lastActId
        };
      },
      isDirty() { return dirty; },
      markClean() { dirty = false; },
      confirmAndSetIntensity(level, nowMs) {
        if (!INTENSITIES.includes(level)) return { ok: false, reason: 'bad_level' };
        if (level !== 'off') { st.confirmed = true; dirty = true; }
        return this.setIntensity(level, nowMs);
      },
      setIntensity(level, nowMs) {
        if (!INTENSITIES.includes(level)) return { ok: false, reason: 'bad_level' };
        const now = finite(nowMs, Date.now());
        if (level !== 'off' && !st.confirmed) {
          return { ok: false, reason: 'need_confirm' };
        }
        const prev = st.intensity;
        if (level === 'off') {
          cancelActive();
          prints = [];
          st.intensity = 'off';
          nextAtMs = 0;
          suppressedReason = 'off';
          dirty = true;
          return { ok: true, intensity: 'off' };
        }
        st.intensity = level;
        suppressedReason = '';
        if (prev === 'off') {
          nextAtMs = now + CONFIG.intensities[level].firstDelayMs;
        } else if (TIER_RANK[level] > TIER_RANK[prev]) {
          nextAtMs = Math.min(nextAtMs || Infinity,
            now + CONFIG.intensities[level].firstDelayMs);
        } else if (TIER_RANK[level] < TIER_RANK[prev]) {
          // Downgrade stops a rowdy-only act in progress.
          if (active && TIER_RANK[active.def.minIntensity] > TIER_RANK[level]) {
            cancelActive();
          }
          nextAtMs = Math.max(nextAtMs, now + CONFIG.intensities[level].minGapMs);
        }
        dirty = true;
        return { ok: true, intensity: level };
      },
      stopAll(nowMs) {
        const wasActive = Boolean(active);
        cancelActive();
        prints = [];
        st.intensity = 'off';
        nextAtMs = 0;
        suppressedReason = 'off';
        dirty = true;
        return { ok: true, stopped: wasActive, intensity: 'off' };
      },
      shoo(nowMs) {
        if (!active) return { ok: false, reason: 'not_active' };
        const now = finite(nowMs, Date.now());
        const progress = clamp((now - active.startMs) / active.durationMs, 0, 1);
        const voice = active.ctx.actorVoice;
        const text = pickLine(lines.shoo, voice, 'shoo');
        const ev = endAct(now, 'act_shooed', progress);
        st.shooedCount += 1;
        dirty = true;
        return { ok: true, actId: ev.id, progress,
          speech: text ? { voice, text, durationMs: 2200 } : null };
      },
      interrupt(reason, nowMs) {
        if (!active) return { ok: true, stopped: false };
        const now = finite(nowMs, Date.now());
        const progress = clamp((now - active.startMs) / active.durationMs, 0, 1);
        const ev = endAct(now, 'act_interrupted', progress);
        if (st.intensity !== 'off') {
          nextAtMs = Math.max(nextAtMs, now + CONFIG.interruptRetryMs);
        }
        suppressedReason = typeof reason === 'string' ? reason : '';
        return { ok: true, stopped: true, actId: ev.id, progress };
      },
      preview(actId, nowMs, env) {
        if (!isSafeKey(actId) || !ACT_BY_ID[actId]) {
          return { ok: false, reason: 'bad_act' };
        }
        const now = finite(nowMs, Date.now());
        const e = env || {};
        rollDate(e);
        const reason = suppression(e, now, true);
        if (reason) return { ok: false, reason };
        const started = startAct(ACT_BY_ID[actId], now, e, true);
        pendingEvents = started.events;
        pendingBubbles = started.bubbles;
        return { ok: true, actId };
      },
      // R27: hot-swap dialogue pools on locale change (shape-checked).
      setLines(next) {
        if (!next || typeof next !== 'object' || !next.acts ||
            typeof next.acts !== 'object') return false;
        lines = next;
        return true;
      },
      getSuppression(env, nowMs) {
        const now = finite(nowMs, Date.now());
        if (active) return 'active';
        return suppression(env || {}, now, false);
      },
      tick
    };
  }

  return {
    CONFIG, ACTS, INTENSITIES,
    createMischiefDirector, sanitizePersisted, validateDialogue
  };
});
