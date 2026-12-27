/**
 * season-env.js — R9 seasonal environment, holiday calendar, night deepening
 * and local "town weather" derivation (pure logic, zero DOM, zero network).
 *
 * Boundary rules:
 * - Everything derives from the LOCAL date/time only. No weather API, no
 *   geolocation, no network: "weather" is either the user's manual pick or a
 *   deterministic per-day town-weather derivation seeded by the date, and
 *   the UI labels it as such (never presented as real weather).
 * - Ambient particles are a budgeted local field around the pet (the host
 *   anchors it), never a full-screen overlay: hard cap, quiet mode and
 *   reduced-motion suppress fully, focus halves, narrow windows halve.
 * - Holiday props are small ground props beside the pet; they never move
 *   windows/files, never capture clicks (host keeps click-through).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.seasonEnv = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);
  var WEATHERS = Object.freeze(['clear', 'cloud', 'rain', 'snow']);
  var MAX_AMBIENT = 36; // hard particle budget for the whole ambient field

  // Holiday catalogue: id -> display name, ground prop id, dialogue pool.
  // Fixed-date holidays resolve every year; lunar ones use the table below
  // (2024-2035). Outside the table lunar holidays simply do not fire —
  // better silent than wrong.
  var HOLIDAYS = Object.freeze({
    new_year:      { name: '元旦',     prop: 'firework', pool: 'holiday_new_year' },
    spring_festival_eve: { name: '除夕', prop: 'lantern_red', pool: 'holiday_spring_festival_eve' },
    spring_festival:     { name: '春节', prop: 'lantern_red', pool: 'holiday_spring_festival' },
    valentine:     { name: '情人节',   prop: 'rose',     pool: 'holiday_valentine' },
    labor_day:     { name: '劳动节',   prop: 'wrench_flag', pool: 'holiday_labor_day' },
    children_day:  { name: '儿童节',   prop: 'pinwheel', pool: 'holiday_children_day' },
    mid_autumn:    { name: '中秋节',   prop: 'mooncake', pool: 'holiday_mid_autumn' },
    halloween:     { name: '万圣节',   prop: 'pumpkin',  pool: 'holiday_halloween' },
    christmas_eve: { name: '平安夜',   prop: 'pine_tree', pool: 'holiday_christmas_eve' },
    christmas:     { name: '圣诞节',   prop: 'pine_tree', pool: 'holiday_christmas' },
    new_year_eve:  { name: '跨年夜',   prop: 'firework', pool: 'holiday_new_year_eve' }
  });

  var FIXED = { // "M-D" -> holiday id
    '1-1': 'new_year', '2-14': 'valentine', '5-1': 'labor_day',
    '6-1': 'children_day', '10-31': 'halloween',
    '12-24': 'christmas_eve', '12-25': 'christmas', '12-31': 'new_year_eve'
  };

  // Lunar new year / mid-autumn festival local dates, 2024-2035.
  var LUNAR_NEW_YEAR = {
    2024: '2-10', 2025: '1-29', 2026: '2-17', 2027: '2-6', 2028: '1-26',
    2029: '2-13', 2030: '2-3', 2031: '1-23', 2032: '2-11', 2033: '1-31',
    2034: '2-19', 2035: '2-8'
  };
  var MID_AUTUMN = {
    2024: '9-17', 2025: '10-6', 2026: '9-25', 2027: '9-15', 2028: '10-3',
    2029: '9-22', 2030: '9-12', 2031: '10-1', 2032: '9-19', 2033: '10-8',
    2034: '9-27', 2035: '9-16'
  };

  function isDate(v) { return v instanceof Date && isFinite(v.getTime()); }
  function mdKey(d) { return (d.getMonth() + 1) + '-' + d.getDate(); }
  function dateKey(d) {
    var m = String(d.getMonth() + 1); if (m.length < 2) m = '0' + m;
    var day = String(d.getDate()); if (day.length < 2) day = '0' + day;
    return d.getFullYear() + '-' + m + '-' + day;
  }

  // Meteorological seasons, northern hemisphere (user base: Germany).
  function seasonForMonth(month1to12) {
    var m = Math.floor(Number(month1to12));
    if (!(m >= 1 && m <= 12)) return 'winter';
    if (m >= 3 && m <= 5) return 'spring';
    if (m >= 6 && m <= 8) return 'summer';
    if (m >= 9 && m <= 11) return 'autumn';
    return 'winter';
  }

  function holidayForDate(date) {
    if (!isDate(date)) return null;
    var y = date.getFullYear();
    var key = mdKey(date);
    var id = null;
    if (LUNAR_NEW_YEAR[y] === key) id = 'spring_festival';
    else if (MID_AUTUMN[y] === key) id = 'mid_autumn';
    else {
      // CNY eve = day before lunar new year (may fall in the prior year
      // only if CNY were Jan 1, which never happens; still check both).
      var tomorrow = new Date(y, date.getMonth(), date.getDate() + 1);
      if (LUNAR_NEW_YEAR[tomorrow.getFullYear()] === mdKey(tomorrow)) id = 'spring_festival_eve';
      else if (Object.prototype.hasOwnProperty.call(FIXED, key)) id = FIXED[key];
    }
    if (!id) return null;
    var meta = HOLIDAYS[id];
    return { id: id, name: meta.name, prop: meta.prop, pool: meta.pool, dateKey: dateKey(date) };
  }

  // Smooth night factor 0 (day) -> 1 (deep night), aligned with the R2
  // theme switch (night 19:00-07:00): ramps in 18:30-19:30, out 06:00-07:00
  // so lantern glow / stars breathe instead of snapping with the theme.
  function nightFactor(date) {
    if (!isDate(date)) return 0;
    var t = date.getHours() + date.getMinutes() / 60;
    if (t >= 19.5 || t < 6) return 1;
    if (t >= 18.5) return t - 18.5;            // 18:30 -> 19:30 ramp in
    if (t >= 6 && t < 7) return 1 - (t - 6);   // 06:00 -> 07:00 ramp out
    return 0;
  }
  function isNightTheme(date) { // exactly the R2 applyDayNightTheme rule
    if (!isDate(date)) return false;
    var h = date.getHours();
    return h >= 19 || h < 7;
  }

  // Deterministic per-day hash (FNV-1a over the local date key): the same
  // day always derives the same town weather, no storage needed.
  function dayHash(key) {
    var h = 2166136261;
    for (var i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296; // [0,1)
  }

  // Town weather derivation (NOT real weather): seasonal odds, mostly clear.
  function deriveWeather(date, season) {
    if (!isDate(date)) return 'clear';
    var r = dayHash(dateKey(date));
    switch (season) {
      case 'winter': return r < 0.25 ? 'snow' : (r < 0.5 ? 'cloud' : 'clear');
      case 'spring': return r < 0.2 ? 'rain' : (r < 0.45 ? 'cloud' : 'clear');
      case 'summer': return r < 0.15 ? 'rain' : (r < 0.35 ? 'cloud' : 'clear');
      case 'autumn': return r < 0.15 ? 'rain' : (r < 0.45 ? 'cloud' : 'clear');
      default: return 'clear';
    }
  }

  function sanitizePrefs(raw) {
    var p = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    var weather = (p.weather === 'auto' || WEATHERS.indexOf(p.weather) >= 0) ? p.weather : 'auto';
    var season = (p.season === 'auto' || SEASONS.indexOf(p.season) >= 0) ? p.season : 'auto';
    return {
      enabled: p.enabled !== false,       // ambient layer default on, switchable
      holidayProps: p.holidayProps !== false,
      weather: weather,                    // 'auto' = seasonal derivation
      season: season                       // 'auto' = calendar season
    };
  }

  // Resolve the full environment snapshot the host + DSL consume.
  function resolveEnv(date, prefs) {
    var d = isDate(date) ? date : new Date();
    var p = sanitizePrefs(prefs);
    var season = p.season === 'auto' ? seasonForMonth(d.getMonth() + 1) : p.season;
    var weather = p.weather === 'auto' ? deriveWeather(d, season) : p.weather;
    var holiday = holidayForDate(d);
    return {
      dateKey: dateKey(d),
      season: season,
      seasonManual: p.season !== 'auto',
      weather: weather,
      weatherManual: p.weather !== 'auto',
      holiday: holiday,
      nightFactor: nightFactor(d),
      isNight: isNightTheme(d)
    };
  }

  /**
   * Ambient particle plan: which kinds and how many, under the budget.
   * Weather wins over season (rain/snow replace petals/leaves); summer
   * nights get fireflies, summer days sparse pollen; a holiday adds a
   * small sparkle layer on top. Quiet / reduced-motion / disabled -> empty.
   * Focus and narrow windows halve every layer (floor, min 0).
   */
  function planAmbient(env, opts) {
    var o = opts || {};
    if (!env || o.enabled === false || o.quiet || o.reducedMotion) {
      return { layers: [], total: 0, cap: MAX_AMBIENT, suppressed: true };
    }
    var layers = [];
    // Derived town weather stays lighter than an explicit manual pick.
    if (env.weather === 'rain') layers.push({ kind: 'rain', count: env.weatherManual ? 26 : 16 });
    else if (env.weather === 'snow') layers.push({ kind: 'snow', count: env.weatherManual ? 22 : 16 });
    else if (env.season === 'spring') layers.push({ kind: 'petal', count: 14 });
    else if (env.season === 'summer') {
      layers.push(env.nightFactor > 0.4
        ? { kind: 'firefly', count: 12 }
        : { kind: 'pollen', count: 8 });
    } else if (env.season === 'autumn') layers.push({ kind: 'leaf', count: 12 });
    else if (env.season === 'winter') layers.push({ kind: 'snow', count: 16 });
    // Night stars ride along whenever it is properly dark and not raining.
    if (env.nightFactor > 0.6 && env.weather !== 'rain') {
      layers.push({ kind: 'star', count: 10 });
    }
    if (env.holiday && o.holidayProps !== false) {
      layers.push({ kind: 'sparkle', count: 6 });
    }
    var scale = 1;
    if (o.focus) scale *= 0.5;
    if (Number.isFinite(o.width) && o.width > 0 && o.width < 640) scale *= 0.5;
    var total = 0;
    layers = layers.map(function (l) {
      var count = Math.max(0, Math.floor(l.count * scale));
      total += count;
      return { kind: l.kind, count: count };
    }).filter(function (l) { return l.count > 0; });
    // Hard cap: trim from the last (least important) layer backwards.
    while (total > MAX_AMBIENT && layers.length) {
      var last = layers[layers.length - 1];
      var cut = Math.min(last.count, total - MAX_AMBIENT);
      last.count -= cut; total -= cut;
      if (last.count <= 0) layers.pop();
    }
    return { layers: layers, total: total, cap: MAX_AMBIENT, suppressed: false };
  }

  var KIND_MOTION = {
    petal:   { vy: [14, 30],  sway: 26, size: [3, 5] },
    pollen:  { vy: [-4, 6],   sway: 12, size: [2, 3] },
    firefly: { vy: [-6, 6],   sway: 18, size: [2, 3] },
    leaf:    { vy: [20, 38],  sway: 34, size: [4, 6] },
    snow:    { vy: [22, 44],  sway: 16, size: [2, 4] },
    rain:    { vy: [340, 460], sway: 0, size: [7, 11] },
    star:    { vy: [0, 0],    sway: 0,  size: [2, 3] },
    sparkle: { vy: [-14, -6], sway: 10, size: [2, 4] }
  };

  /**
   * Local ambient field: particles live in a box anchored by the host
   * (cx = pet x, groundY, halfW, top). Spawning is gradual (a few per
   * second) so toggling never pops a full field in one frame; particles
   * recycle at the box edges. Pure + rng-injectable for tests.
   */
  function createAmbientField(options) {
    var rng = (options && typeof options.rng === 'function') ? options.rng : Math.random;
    var particles = [];
    var spawnAcc = 0;

    function spawn(kind, box, anywhere) {
      var m = KIND_MOTION[kind] || KIND_MOTION.pollen;
      var x = box.cx + (rng() * 2 - 1) * box.halfW;
      var y;
      if (anywhere || kind === 'star' || kind === 'firefly' || kind === 'pollen') {
        y = box.top + rng() * Math.max(10, box.groundY - box.top);
      } else if (m.vy[1] > 0) y = box.top + rng() * 24;         // fallers enter at top
      else y = box.groundY - rng() * 30;                        // risers enter low
      return {
        kind: kind, x: x, y: y,
        vy: m.vy[0] + rng() * (m.vy[1] - m.vy[0]),
        sway: m.sway * (0.5 + rng() * 0.5),
        phase: rng() * Math.PI * 2,
        size: m.size[0] + rng() * (m.size[1] - m.size[0]),
        rot: rng() * Math.PI * 2,
        vr: (rng() - 0.5) * 2.4,
        seed: rng()
      };
    }

    function tick(dt, plan, box) {
      if (!plan || !box || !(dt > 0)) return particles;
      dt = Math.min(dt, 0.25);
      var want = Object.create(null);
      (plan.layers || []).forEach(function (l) { want[l.kind] = l.count; });
      // Drop kinds no longer planned (weather/season switch, suppression).
      particles = particles.filter(function (p) { return want[p.kind] > 0; });
      var have = Object.create(null);
      particles.forEach(function (p) { have[p.kind] = (have[p.kind] || 0) + 1; });
      // Gradual spawn: at most ~10/s across kinds (rain fills faster).
      spawnAcc += dt * 10;
      var budget = Math.floor(spawnAcc);
      spawnAcc -= budget;
      var kinds = Object.keys(want);
      for (var ki = 0; ki < kinds.length && budget > 0; ki++) {
        var kind = kinds[ki];
        var missing = want[kind] - (have[kind] || 0);
        var rate = kind === 'rain' ? 3 : 1; // rain may spawn 3 per budget unit
        while (missing > 0 && budget > 0 && particles.length < MAX_AMBIENT) {
          particles.push(spawn(kind, box, particles.length === 0));
          missing -= 1; budget -= 1;
          for (var extra = 1; extra < rate && missing > 0 && particles.length < MAX_AMBIENT; extra++) {
            particles.push(spawn(kind, box, true));
            missing -= 1;
          }
        }
      }
      // Trim over-plan kinds (focus/narrow halving) from the tail.
      have = Object.create(null);
      particles = particles.filter(function (p) {
        have[p.kind] = (have[p.kind] || 0) + 1;
        return have[p.kind] <= want[p.kind];
      });
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        p.phase += dt * (p.kind === 'rain' ? 0 : 1.6);
        p.rot += p.vr * dt;
        p.y += p.vy * dt;
        p.x += Math.sin(p.phase) * p.sway * dt;
        // Keep inside the anchored box horizontally (wrap, don't drift off).
        if (p.x < box.cx - box.halfW - 16) p.x = box.cx + box.halfW + 8;
        if (p.x > box.cx + box.halfW + 16) p.x = box.cx - box.halfW - 8;
        if (p.y > box.groundY + 6) { // faller landed: recycle to top
          var fresh = spawn(p.kind, box, false);
          p.x = fresh.x; p.y = box.top + rng() * 16; p.vy = fresh.vy;
        } else if (p.y < box.top - 8) { // riser escaped: recycle low
          p.y = box.groundY - rng() * 24;
          p.x = box.cx + (rng() * 2 - 1) * box.halfW;
        }
      }
      return particles;
    }

    return {
      tick: tick,
      particles: function () { return particles; },
      clear: function () { particles = []; spawnAcc = 0; },
      count: function () { return particles.length; }
    };
  }

  // Holiday greeting gate: once per holiday day, waking hours only,
  // never in quiet/focus. Host persists lastGreetKey ("<holidayId>@<date>").
  function shouldGreetHoliday(env, opts) {
    var o = opts || {};
    if (!env || !env.holiday || o.quiet || o.focus) return false;
    var hour = Number(o.hour);
    if (!(hour >= 8 && hour <= 22)) return false;
    return o.lastGreetKey !== env.holiday.id + '@' + env.holiday.dateKey;
  }

  return {
    SEASONS: SEASONS,
    WEATHERS: WEATHERS,
    HOLIDAYS: HOLIDAYS,
    MAX_AMBIENT: MAX_AMBIENT,
    seasonForMonth: seasonForMonth,
    holidayForDate: holidayForDate,
    nightFactor: nightFactor,
    isNightTheme: isNightTheme,
    deriveWeather: deriveWeather,
    sanitizePrefs: sanitizePrefs,
    resolveEnv: resolveEnv,
    planAmbient: planAmbient,
    createAmbientField: createAmbientField,
    shouldGreetHoliday: shouldGreetHoliday,
    dateKey: dateKey
  };
});
