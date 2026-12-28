/* DangoPet live stage — shared by landing Hero (attract) and playground.
   Reuses the real character rendering: cowboy-panda procedural draw() and
   pixel-cat spritesheet from ../web/characters/. The stage itself is a
   simplified web performance; the Windows app runs the full engine.
   Zero network: no fetch/XHR/beacon anywhere in this file. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DangoStage = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /* 13 actions, all live in the Windows app (duo shipped in R6). */
  var ACTIONS = [
    { id: 'head_pat',     group: 'interact', zh: '摸头冒心',   en: 'Head Pat',     de: 'Kopf streicheln', dur: 1600, loop: false },
    { id: 'drag_throw',   group: 'interact', zh: '抛起落地',   en: 'Toss & Squish', de: 'Werfen & Federn', dur: 1900, loop: false },
    { id: 'walk_paws',    group: 'interact', zh: '散步留印',   en: 'Walk & Paws',  de: 'Spazieren & Pfoten', dur: 3600, loop: false },
    { id: 'climb_edge',   group: 'tricks',   zh: '攀爬桌边',   en: 'Climb Edge',   de: 'Rand hochklettern', dur: 3800, loop: false },
    { id: 'hang_top',     group: 'tricks',   zh: '顶边悬垂',   en: 'Hang Top',     de: 'Oben hängen', dur: 3400, loop: false },
    { id: 'sit_swing',    group: 'tricks',   zh: '坐边晃腿',   en: 'Sit & Swing',  de: 'Sitzen & Baumeln', dur: 4200, loop: true },
    { id: 'tumbleweed',   group: 'tricks',   zh: '风滚草滚过', en: 'Tumbleweed',   de: 'Steppenläufer', dur: 3200, loop: false },
    { id: 'pomodoro',     group: 'routine',  zh: '番茄钟专注', en: 'Pomodoro',     de: 'Pomodoro-Fokus', dur: 15000, loop: true },
    { id: 'water_remind', group: 'routine',  zh: '喝水提醒',   en: 'Drink Water',  de: 'Wasser trinken', dur: 2800, loop: false },
    { id: 'sleep_patrol', group: 'routine',  zh: '打盹夜巡',   en: 'Nap / Patrol', de: 'Nickerchen / Patrouille', dur: 5200, loop: true },
    { id: 'duo_chase',    group: 'duo',      zh: '追着满街跑', en: 'Duo Chase',    de: 'Verfolgungsjagd', dur: 4200, loop: false },
    { id: 'duo_cuddle',   group: 'duo',      zh: '贴贴打盹',   en: 'Duo Cuddle',   de: 'Kuscheln & Dösen', dur: 5200, loop: true },
    { id: 'duo_snatch',   group: 'duo',      zh: '抢小鱼干',   en: 'Snack Snatch', de: 'Snack klauen', dur: 4000, loop: false }
  ];
  var GROUPS = [
    { id: 'interact', zh: '互动宠爱', en: 'Interact', de: 'Streicheleinheiten' },
    { id: 'tricks',   zh: '桌面耍宝', en: 'Stage Tricks', de: 'Bühnentricks' },
    { id: 'routine',  zh: '专注陪伴', en: 'Desk Routine', de: 'Schreibtisch-Routine' },
    { id: 'duo',      zh: '双宠剧场', en: 'Duo Show', de: 'Partner-Show' }
  ];

  /* R58 live input reactor — the web demo of the desktop global hook.
     Pure logic, unit-tested in Node. Privacy contract mirrors the app:
     key events are COUNTED ONLY. note('key') takes no key identity and
     ignores any that is passed; clicks carry button only, wheel carries
     direction sign only. Everything lives in a 3 s sliding window and
     is forgotten; nothing is stored or sent anywhere.
     note(kind, detail, now) -> reaction {id, tier?, side?, dir?, woke?}
     or null. tick(now) -> typing-stop / nap transitions. */
  function createInputReactor(opts) {
    var o = opts || {};
    var idleNapMs = o.idleNapMs || 20000;
    var typingStopMs = o.typingStopMs || 1200;
    var keyStamps = [], lastKeyAt = -Infinity, typing = false;
    var lastInputAt = Number.isFinite(Number(o.now0)) ? Number(o.now0) : null, napping = false;
    var wheelAcc = 0, wheelLastAt = -Infinity;
    var moveDir = 0, moveLastX = null, moveLastAt = -Infinity, reversals = [];
    var shakeCooldownUntil = -Infinity;

    function tier(now) {
      while (keyStamps.length && now - keyStamps[0] > 3000) keyStamps.shift();
      var rate = keyStamps.length / 3;
      if (rate >= 5) return 'frantic';
      if (rate >= 2.5) return 'fast';
      return 'tap';
    }
    function wake(now) {
      lastInputAt = now;
      if (napping) { napping = false; return true; }
      return false;
    }
    function note(kind, detail, now) {
      now = Number.isFinite(Number(now)) ? Number(now) : Date.now();
      detail = detail || {};
      if (kind === 'key') {
        var wokeK = wake(now);
        keyStamps.push(now); lastKeyAt = now; typing = true;
        return { id: 'type', tier: tier(now), woke: wokeK };
      }
      if (kind === 'click') {
        var wokeC = wake(now);
        var side = detail.button === 2 || detail.button === 'right' ? 'right'
          : (detail.button === 1 || detail.button === 'middle' ? 'middle' : 'left');
        return { id: 'paw', side: side, woke: wokeC };
      }
      if (kind === 'wheel') {
        var dir = Math.sign(Number(detail.delta) || 0);
        if (!dir) return null;
        var wokeW = wake(now);
        if (now - wheelLastAt > 600) wheelAcc = 0;
        wheelLastAt = now; wheelAcc++;
        if (wheelAcc >= 4) { wheelAcc = 0; return { id: 'wheel-dizzy', dir: dir, woke: wokeW }; }
        return { id: 'wheel', dir: dir, woke: wokeW };
      }
      if (kind === 'move') {
        var x = Number(detail.x);
        if (!Number.isFinite(x)) return null;
        if (moveLastX === null) { moveLastX = x; moveLastAt = now; return null; }
        var dx = x - moveLastX;
        if (Math.abs(dx) < 40) return null;
        var dirM = dx > 0 ? 1 : -1;
        var dt = now - moveLastAt;
        moveLastX = x; moveLastAt = now;
        var isReversal = moveDir !== 0 && dirM !== moveDir && dt <= 400;
        moveDir = dirM;
        if (isReversal) {
          reversals.push(now);
          reversals = reversals.filter(function (t) { return now - t <= 900; });
          if (now >= shakeCooldownUntil && reversals.length >= 4) {
            shakeCooldownUntil = now + 2500; reversals = [];
            return { id: 'shake', level: 'hard', woke: wake(now) };
          }
          if (now >= shakeCooldownUntil && reversals.length === 2) {
            return { id: 'shake', level: 'gentle', woke: wake(now) };
          }
        }
        return null;
      }
      return null;
    }
    function tick(now) {
      now = Number.isFinite(Number(now)) ? Number(now) : Date.now();
      if (typing && now - lastKeyAt > typingStopMs) {
        typing = false;
        return { id: 'typing-stop' };
      }
      if (!napping && lastInputAt !== null && now - lastInputAt > idleNapMs) {
        napping = true;
        return { id: 'nap' };
      }
      return null;
    }
    return {
      note: note, tick: tick,
      state: function () {
        return { napping: napping, typing: typing, lastInputAt: lastInputAt };
      }
    };
  }

  /* Local corner flood-fill white removal (pure; unit-tested in Node).
     img: {data:Uint8ClampedArray,width,height}. Mutates alpha in place.
     Only near-white pixels connected to the border are cleared, so white
     fur enclosed by outline survives. Returns cleared pixel count. */
  function floodFillWhiteRemoval(img, tolerance) {
    var w = img.width, h = img.height, d = img.data;
    var tol = tolerance == null ? 28 : Math.max(0, Math.min(120, tolerance));
    var seen = new Uint8Array(w * h);
    var stack = [];
    function nearWhite(i) {
      var o = i * 4;
      return d[o] >= 255 - tol && d[o + 1] >= 255 - tol && d[o + 2] >= 255 - tol;
    }
    function push(i) { if (!seen[i] && nearWhite(i)) { seen[i] = 1; stack.push(i); } }
    for (var x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (var y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    var cleared = 0;
    while (stack.length) {
      var i = stack.pop();
      d[i * 4 + 3] = 0;
      cleared++;
      var px = i % w, py = (i / w) | 0;
      if (px > 0) push(i - 1);
      if (px < w - 1) push(i + 1);
      if (py > 0) push(i - w);
      if (py < h - 1) push(i + w);
    }
    return cleared;
  }

  var api = { ACTIONS: ACTIONS, GROUPS: GROUPS, floodFillWhiteRemoval: floodFillWhiteRemoval,
    createInputReactor: createInputReactor };
  if (typeof document === 'undefined') return api;

  var REDUCED = typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var easeInOut = function (t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };

  function makePet(kind) {
    return {
      kind: kind, x: 0, y: 0, vx: 0, vy: 0, dir: 1, state: 'idle',
      animTime: Math.random() * 10, squashX: 1, squashY: 1, squashV: 0,
      rot: 0, blink: 0, nextBlink: 2 + Math.random() * 3,
      pose: { gazeX: 0, gazeY: 0, lifted: 0, napPhase: 'awake', napProgress: 0, headTilt: 0 },
      size: 148, visible: true, catRow: 0, catFps: 1.8
    };
  }

  /* mount(container, opts) — container holds .stage>canvas + optional bubble.
     opts: {mode:'attract'|'playground', onStatus(text), lang:()=>'zh'|'en'} */
  function mount(container, opts) {
    opts = opts || {};
    var canvas = container.querySelector('canvas');
    var bubble = container.querySelector('.stage-bubble');
    var ctx = canvas.getContext('2d');
    var W = 800, H = 500, dpr = 1;
    var night = false, paused = REDUCED, speed = 1;
    var main = makePet('cowboy'), partner = makePet('cat');
    partner.visible = false; partner.size = 128;
    var particles = [], pawPrints = [], tumble = null;
    var current = null;        // {def, t0, from:{x,y}}
    var pending = null;        // 1-slot buffer, last-write-wins
    var bubbleUntil = 0, attractIdx = 0, attractNext = 0, lastInteract = 0;
    var drag = null;
    var off = document.createElement('canvas'); off.width = 160; off.height = 160;
    var catImg = new Image();
    catImg.src = (opts.assetBase || '../web/') + 'characters/pixel-cat/sheet.png';
    var cowboyDef = null;
    function findCowboy() {
      var chars = window.PetApp && window.PetApp.characters;
      if (!chars || !chars.get) return null;
      return chars.get('cowboy-panda');
    }
    cowboyDef = findCowboy();

    function groundY() { return H - Math.max(34, H * 0.09); }
    function homeX() { return W * 0.58; }
    main.x = homeX(); main.y = groundY();
    partner.x = W * 0.3; partner.y = groundY();

    function resize() {
      var r = canvas.parentElement.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(320, r.width); H = Math.max(240, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      main.y = Math.min(main.y, groundY()); partner.y = Math.min(partner.y, groundY());
      if (!current) { main.x = clamp(main.x, 70, W - 70); main.y = groundY(); partner.y = groundY(); }
    }
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(canvas.parentElement);
    window.addEventListener('resize', resize);
    resize();

    function say(zh, en, ms, de) {
      if (!bubble) return;
      var lang = opts.lang ? opts.lang() : 'zh';
      bubble.textContent = lang === 'de' ? (de || en) : (lang === 'en' ? en : zh);
      bubble.classList.add('show');
      bubbleUntil = performance.now() + (ms || 2600);
    }
    function status(zh, en, de) { if (opts.onStatus) opts.onStatus(zh, en, de); }
    function hearts(pet, n) {
      for (var i = 0; i < (n || 3); i++) particles.push({
        kind: 'heart', x: pet.x + (Math.random() - .5) * 44, y: pet.y - pet.size * .92,
        vx: (Math.random() - .5) * 22, vy: -46 - Math.random() * 26,
        life: 0, max: 1.15, size: 7 + Math.random() * 5 });
    }
    function dust(pet, n) {
      for (var i = 0; i < (n || 6); i++) particles.push({
        kind: 'dust', x: pet.x + (Math.random() - .5) * 70, y: groundY() - 3,
        vx: (Math.random() - .5) * 60, vy: -8 - Math.random() * 18,
        life: 0, max: .7, size: 3 + Math.random() * 4 });
    }
    function land(pet, strength) {
      pet.squashV = -(strength || 2.6); dust(pet, 6);
    }

    /* ---- action timelines: fn(t01, dt) mutates pets ---- */
    function setState(pet, s, row, fps) {
      pet.state = s;
      if (pet.kind === 'cat') { pet.catRow = row == null ? 0 : row; pet.catFps = fps || 1.8; }
    }
    var TIMELINES = {
      head_pat: function (t) {
        setState(main, 'petted'); main.pose.headTilt = Math.sin(t * Math.PI) * .12;
        if (t > .12 && !this.fired) { this.fired = true; hearts(main, 4); say('摸头收到，今天也辛苦了。', 'Head pat received. Good work today.'); }
        if (t >= 1) { setState(main, 'idle'); main.pose.headTilt = 0; }
      },
      drag_throw: function (t, dt) {
        var x0 = this.from.x, x1 = clamp(x0 + (x0 > W / 2 ? -1 : 1) * W * .34, 80, W - 80);
        if (t < .16) { setState(main, 'drag'); main.pose.lifted = t / .16; main.y = groundY() - easeOut(t / .16) * 60; }
        else if (t < .72) {
          var u = (t - .16) / .56;
          main.x = lerp(x0, x1, u); main.dir = x1 > x0 ? 1 : -1;
          main.y = groundY() - 60 - Math.sin(u * Math.PI) * H * .34;
          main.rot = Math.sin(u * Math.PI * 2) * .22; main.pose.lifted = 1;
        } else {
          if (!this.fired) { this.fired = true; main.y = groundY(); main.rot = 0; main.pose.lifted = 0; land(main, 3.4); setState(main, 'idle'); say('落地压扁，帽子还在。', 'Squash landing. Hat still on.'); }
        }
      },
      walk_paws: function (t) {
        var x0 = this.from.x, x1 = x0 > W / 2 ? W * .22 : W * .78;
        setState(main, 'walk'); main.dir = x1 > x0 ? 1 : -1;
        main.x = lerp(x0, x1, easeInOut(t)); main.y = groundY();
        if (Math.abs(main.x - (this.lastPaw || 0)) > 34) {
          this.lastPaw = main.x;
          pawPrints.push({ x: main.x - main.dir * 10, y: groundY() + 8, life: 0, flip: pawPrints.length % 2 });
          if (pawPrints.length > 24) pawPrints.shift();
        }
        if (t >= 1) setState(main, 'idle');
      },
      climb_edge: function (t) {
        var edgeX = W - 52;
        if (t < .3) { setState(main, 'walk'); main.dir = 1; main.x = lerp(this.from.x, edgeX, easeInOut(t / .3)); main.y = groundY(); }
        else if (t < .72) { var u = (t - .3) / .42; setState(main, 'walk'); main.x = edgeX; main.y = lerp(groundY(), H * .34, easeInOut(u)); main.rot = -.5; }
        else if (t < .88) { main.rot = -.5 + Math.sin(t * 40) * .05; say('爬到一半，先看看风景。', 'Halfway up. Checking the view.'); }
        else { main.y = lerp(H * .34, groundY(), easeInOut((t - .88) / .12)); main.rot = lerp(-.5, 0, (t - .88) / .12); if (t >= 1) { land(main, 2.2); setState(main, 'idle'); } }
      },
      hang_top: function (t) {
        if (t < .22) { setState(main, 'drag'); main.pose.lifted = 1; main.x = lerp(this.from.x, W * .5, easeInOut(t / .22)); main.y = lerp(groundY(), main.size * .98, easeOut(t / .22)); }
        else if (t < .8) { var u = (t - .22) / .58; main.y = main.size * .98; main.rot = Math.sin(u * Math.PI * 3) * .16; main.x = W * .5 + Math.sin(u * Math.PI * 3) * 26; if (u > .3 && !this.fired) { this.fired = true; say('挂在顶边晃一晃。', 'Hanging from the top edge.'); } }
        else { main.y = lerp(main.size * .98, groundY(), Math.pow((t - .8) / .2, 2)); main.rot = 0; if (t >= 1) { main.pose.lifted = 0; land(main, 3); setState(main, 'idle'); } }
      },
      sit_swing: function (t) {
        var ledgeY = H * .52, ledgeX = W * .8;
        if (t < .18) { main.x = lerp(this.from.x, ledgeX, easeInOut(t / .18)); main.y = lerp(groundY(), ledgeY, easeOut(t / .18)); setState(main, 'idle'); }
        else { main.x = ledgeX; main.y = ledgeY + Math.sin(t * Math.PI * 6) * 3; main.rot = Math.sin(t * Math.PI * 6) * .045; main.pose.gazeX = Math.sin(t * Math.PI * 2) * .6; }
        if (t >= 1 && !this.looping) { main.y = groundY(); main.rot = 0; }
      },
      tumbleweed: function (t, dt) {
        if (!tumble) tumble = { x: -40, rot: 0 };
        tumble.x = lerp(-40, W + 40, t); tumble.rot += dt * 6;
        main.pose.gazeX = clamp((tumble.x - main.x) / 220, -1, 1);
        main.dir = tumble.x >= main.x ? 1 : -1;
        if (t > .45 && t < .6) setState(main, 'walk'); else if (t >= .6) setState(main, 'idle');
        if (t >= 1) { tumble = null; main.pose.gazeX = 0; }
      },
      pomodoro: function (t) {
        setState(main, 'idle'); main.pose.gazeY = .3;
        var remain = Math.max(0, Math.ceil((1 - t) * 25 * 60));
        var mm = String(Math.floor(remain / 60)).padStart(2, '0');
        var ss = String(remain % 60).padStart(2, '0');
        this.bubbleText = '番茄钟 ' + mm + ':' + ss + '（网页加速演示）';
        this.bubbleTextEn = 'Pomodoro ' + mm + ':' + ss + ' (sped-up web demo)';
        say(this.bubbleText, this.bubbleTextEn, 400);
        if (t >= 1) { say('一轮专注结束，起来走走。', 'Focus round done. Stretch a little.', 3200); hearts(main, 3); }
      },
      water_remind: function (t) {
        setState(main, 'salute');
        if (!this.fired) { this.fired = true; say('该喝口水啦。', 'Time for a sip of water.', 3000); }
        if (t >= 1) setState(main, 'idle');
      },
      sleep_patrol: function (t) {
        if (night) {
          setState(main, 'walk'); main.dir = Math.sin(t * Math.PI * 2) >= 0 ? 1 : -1;
          main.x = W * .5 + Math.sin(t * Math.PI * 2) * W * .22; main.y = groundY();
          if (!this.fired) { this.fired = true; say('夜巡中，桌面一切正常。', 'Night patrol. All quiet on the desktop.'); }
        } else {
          setState(main, 'nap'); main.pose.napPhase = 'sleeping';
          main.pose.napProgress = clamp(t * 3, 0, 1);
          if (t > .25 && Math.random() < .02) particles.push({ kind: 'zzz', x: main.x + 34, y: main.y - main.size * .8, vx: 8, vy: -22, life: 0, max: 1.6, size: 13 });
        }
        if (t >= 1 && !this.looping) { setState(main, 'idle'); main.pose.napPhase = 'awake'; main.pose.napProgress = 0; }
      },
      duo_chase: function (t) {
        partner.visible = true;
        var cx = W * .5, rx = W * .3;
        var a = t * Math.PI * 4;
        main.x = cx + Math.cos(a) * rx; main.dir = -Math.sin(a) >= 0 ? 1 : -1; setState(main, 'walk');
        partner.x = cx + Math.cos(a - .85) * rx; partner.dir = -Math.sin(a - .85) >= 0 ? 1 : -1;
        setState(partner, 'walk', 1, 9);
        main.y = partner.y = groundY();
        if (t >= 1) { setState(main, 'idle'); setState(partner, 'idle', 0, 1.8); }
      },
      duo_cuddle: function (t) {
        partner.visible = true;
        main.x = lerp(this.from.x, W * .47, easeInOut(clamp(t * 2.4, 0, 1)));
        partner.x = lerp(partner.x, W * .47 + 92, .06);
        main.y = partner.y = groundY(); main.dir = 1; partner.dir = -1;
        if (t > .3) {
          setState(main, 'nap'); main.pose.napPhase = 'sleeping'; main.pose.napProgress = clamp((t - .3) * 2, 0, 1);
          setState(partner, 'nap', 4, 1.4);
          if (Math.random() < .015) hearts(main, 1);
        }
        if (t >= 1 && !this.looping) { setState(main, 'idle'); main.pose.napPhase = 'awake'; main.pose.napProgress = 0; setState(partner, 'idle', 0, 1.8); }
      },
      duo_snatch: function (t) {
        partner.visible = true;
        var fishX = W * .52;
        this.fishX = fishX;
        if (t < .4) {
          main.x = lerp(this.from.x, fishX - 64, easeInOut(t / .4)); main.dir = 1; setState(main, 'walk');
          partner.x = lerp(W * .86, fishX + 64, easeInOut(t / .4)); partner.dir = -1; setState(partner, 'walk', 1, 9);
        } else if (t < .75) {
          var tug = Math.sin((t - .4) / .35 * Math.PI * 5) * 12;
          main.x = fishX - 64 + tug; partner.x = fishX + 64 + tug;
          setState(main, 'petted'); setState(partner, 'petted', 2, 5);
          if (!this.fired) { this.fired = true; say('小鱼干归谁，还没谈拢。', 'Still negotiating over the fish snack.'); }
        } else {
          partner.x = lerp(fishX + 64, W * .8, easeInOut((t - .75) / .25)); partner.dir = 1;
          setState(partner, 'walk', 1, 9); setState(main, 'idle'); main.pose.headTilt = .1;
          this.fishX = partner.x - 40;
        }
        main.y = partner.y = groundY();
        if (t >= 1) { setState(partner, 'idle', 0, 1.8); main.pose.headTilt = 0; this.fishX = null; }
      }
    };

    function resetPets() {
      [main, partner].forEach(function (p) {
        p.rot = 0; p.pose.lifted = 0; p.pose.gazeX = 0; p.pose.gazeY = 0;
        p.pose.headTilt = 0; p.pose.napPhase = 'awake'; p.pose.napProgress = 0;
      });
      setState(main, 'idle'); setState(partner, 'idle', 0, 1.8);
      main.y = groundY(); partner.y = groundY();
    }

    function trigger(id) {
      var def = ACTIONS.filter(function (a) { return a.id === id; })[0];
      if (!def) return false;
      lastInteract = performance.now();
      if (current && current.def.id === id && def.loop) { stop(); return true; }
      var grace = current && (current.def.id === 'drag_throw' || current.def.id === 'hang_top') &&
        (performance.now() - current.t0) / current.def.dur > .55 &&
        (performance.now() - current.t0) / current.def.dur < 1;
      if (grace) { pending = id; status('下一招已排队：' + def.zh, 'Queued next: ' + def.en); return true; }
      start(def);
      return true;
    }
    function start(def) {
      resetPets();
      if (def.group !== 'duo' && opts.mode !== 'playground') partner.visible = false;
      if (def.group === 'duo') partner.visible = true;
      current = { def: def, t0: performance.now(), from: { x: main.x, y: main.y },
        fired: false, lastPaw: 0, fishX: null, looping: def.loop };
      status('正在演：' + def.zh, 'Now showing: ' + def.en);
      if (opts.onAction) opts.onAction(def.id);
    }
    function stop() {
      current = null; pending = null; tumble = null; resetPets();
      status('待机中，点一只宠物或按一块木牌。', 'Idle. Tap a pet or press a plaque.');
      if (opts.onAction) opts.onAction(null);
    }

    /* ---- R58 live input reactions (web demo of the global hook) ---- */
    var reactor = createInputReactor({ now0: performance.now() });
    var inputTilt = 0, inputTiltApplied = 0, inputGazeY = 0, inputGazeYApplied = 0;
    var dizzyUntil = 0, pawFlip = 1, lastFranticSay = 0, lastWakeSay = 0, napZzzAt = 0;
    function applyReaction(r) {
      if (!r) return null;
      var now = performance.now();
      if (r.id !== 'nap' && r.id !== 'typing-stop') lastInteract = now;
      if (r.woke) {
        setState(main, 'idle'); main.pose.napPhase = 'awake'; main.pose.napProgress = 0;
        main.squashV = 3.2; /* wake-up stretch */
        if (now - lastWakeSay > 15000) {
          lastWakeSay = now;
          say('醒啦，继续陪你。', 'Awake again, back with you.', 2200, 'Wieder wach, ich bin da.');
        }
      }
      if (r.id === 'type') {
        if (opts.mode === 'attract' && current) stop();
        pawFlip = -pawFlip;
        main.squashV = r.tier === 'frantic' ? -3.4 : (r.tier === 'fast' ? -2.4 : -1.5);
        inputTilt = pawFlip * (r.tier === 'tap' ? .05 : .09);
        inputGazeY = .3;
        if (r.tier === 'frantic' && now - lastFranticSay > 8000) {
          lastFranticSay = now;
          say('爪子跟不上啦！', 'Paws cannot keep up!', 2400, 'Die Pfoten kommen nicht hinterher!');
        }
      } else if (r.id === 'typing-stop') {
        inputGazeY = -.25; inputTilt = .07;
        if (Math.random() < .5) hearts(main, 1);
      } else if (r.id === 'paw') {
        if (opts.mode === 'attract' && current) stop();
        if (r.side === 'middle') {
          main.squashV = -3.6; inputTilt = 0;
          say('中键也收到，双爪拍！', 'Middle click too — both paws!', 2200,
            'Mittelklick auch – beide Pfoten!');
        } else {
          main.dir = r.side === 'right' ? 1 : -1;
          main.squashV = -2.6;
          inputTilt = r.side === 'right' ? .12 : -.12;
          dust(main, 3);
        }
      } else if (r.id === 'wheel') {
        inputTilt = clamp(inputTilt + r.dir * .16, -.3, .3);
        inputGazeY = r.dir * .2;
      } else if (r.id === 'wheel-dizzy' || (r.id === 'shake' && r.level === 'hard')) {
        if (!REDUCED) dizzyUntil = now + 1100;
        main.blink = .3;
        say('晕……慢一点。', 'Dizzy… slower, please.', 2200, 'Mir ist schwindelig … langsamer, bitte.');
      } else if (r.id === 'shake') {
        main.blink = .25; main.squashV = -1.6;
      } else if (r.id === 'nap') {
        if (!current && !drag) {
          setState(main, 'nap'); main.pose.napPhase = 'sleeping'; main.pose.napProgress = 1;
        }
      }
      if (opts.onReact) opts.onReact(r);
      return r;
    }
    function reactInput(kind, detail) {
      if (drag) return null;
      return applyReaction(reactor.note(kind, detail, performance.now()));
    }

    /* attract script for the landing Hero */
    var ATTRACT = ['walk_paws', 'tumbleweed', 'head_pat', 'duo_chase', 'sit_swing', 'water_remind'];

    /* ---- drawing ---- */
    function drawScene(now) {
      var sky = ctx.createLinearGradient(0, 0, 0, H);
      if (night) { sky.addColorStop(0, '#3E4A6B'); sky.addColorStop(1, '#2B3552'); }
      else { sky.addColorStop(0, '#F9E6C8'); sky.addColorStop(1, '#F7EEDD'); }
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      if (night) {
        ctx.fillStyle = '#F4E7CF';
        for (var i = 0; i < 42; i++) {
          var sx = (i * 173) % W, sy = (i * 97) % (H * .5);
          ctx.globalAlpha = .35 + .4 * Math.abs(Math.sin(now / 900 + i));
          ctx.fillRect(sx, sy, 2.4, 2.4);
        }
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(W - 84, 62, 24, 0, Math.PI * 2); ctx.fillStyle = '#F4E7CF'; ctx.fill();
        ctx.beginPath(); ctx.arc(W - 94, 54, 20, 0, Math.PI * 2); ctx.fillStyle = '#3E4A6B'; ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(W - 84, 62, 27, 0, Math.PI * 2); ctx.fillStyle = '#E08A4C'; ctx.fill();
        ctx.beginPath(); ctx.arc(W - 84, 62, 34, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(224,138,76,.45)'; ctx.lineWidth = 5; ctx.stroke();
        ctx.fillStyle = 'rgba(255,253,248,.85)';
        [[W * .16, 54], [W * .42, 38]].forEach(function (c, ci) {
          var cx = c[0] + Math.sin(now / 9000 + ci * 2) * 14;
          ctx.beginPath();
          ctx.ellipse(cx, c[1], 44, 13, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 30, c[1] + 4, 32, 10, 0, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      /* town silhouette */
      var base = groundY();
      ctx.fillStyle = night ? '#232B45' : '#E4CDA6';
      var bw = W / 7;
      for (var b = 0; b < 7; b++) {
        var bh = H * (.2 + ((b * 37) % 10) / 55);
        ctx.fillRect(b * bw + 4, base - bh, bw - 10, bh);
        ctx.beginPath();
        ctx.moveTo(b * bw, base - bh); ctx.lineTo(b * bw + bw / 2, base - bh - 20);
        ctx.lineTo(b * bw + bw - 4, base - bh); ctx.closePath(); ctx.fill();
      }
      /* water tower */
      ctx.fillRect(W * .06, base - H * .42, 8, H * .42);
      ctx.fillRect(W * .06 + 34, base - H * .42, 8, H * .42);
      ctx.beginPath(); ctx.ellipse(W * .06 + 21, base - H * .46, 34, 22, 0, 0, Math.PI * 2); ctx.fill();
      /* windows / lanterns */
      ctx.fillStyle = night ? '#F2B478' : 'rgba(154,116,78,.55)';
      for (var wn = 0; wn < 16; wn++) {
        ctx.globalAlpha = night ? .75 + .25 * Math.sin(now / 700 + wn) : 1;
        ctx.fillRect((wn * 149) % (W - 30) + 14, base - 34 - (wn * 53) % (H * .24), 9, 12);
      }
      ctx.globalAlpha = 1;
      /* cactus */
      ctx.fillStyle = night ? '#2E4A3A' : '#7A9B6D';
      var cxp = W * .9;
      ctx.fillRect(cxp, base - 74, 14, 74); ctx.fillRect(cxp - 18, base - 56, 10, 30);
      ctx.fillRect(cxp - 18, base - 56, 18, 9); ctx.fillRect(cxp + 22, base - 64, 10, 36);
      ctx.fillRect(cxp + 14, base - 36, 18, 9);
      /* ground + taskbar strip */
      ctx.fillStyle = night ? '#1F273D' : '#EFE1C6'; ctx.fillRect(0, base, W, H - base);
      ctx.fillStyle = night ? '#151B2C' : '#D4BA9A'; ctx.fillRect(0, base, W, 3);
      ctx.fillStyle = night ? 'rgba(244,231,207,.8)' : 'rgba(74,52,40,.65)';
      ctx.font = '600 12px Nunito, sans-serif';
      ctx.fillText(night ? '夜巡桌面 · Night Patrol' : '你的 Windows 桌面 · Your Windows desktop', 14, H - 12);
      /* paw prints */
      pawPrints.forEach(function (p) {
        ctx.globalAlpha = clamp(1 - p.life / 6, 0, .55);
        ctx.fillStyle = '#9A744E';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 5, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(p.x + (p.flip ? 7 : -7), p.y - 5, 3.4, 2.8, 0, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;
      /* sit_swing ledge */
      if (current && current.def.id === 'sit_swing') {
        ctx.fillStyle = '#614126';
        ctx.fillRect(W * .8 - 62, H * .52 + 2, 124, 10);
        ctx.fillRect(W * .8 - 52, H * .52 + 12, 8, 34); ctx.fillRect(W * .8 + 44, H * .52 + 12, 8, 34);
      }
      /* tumbleweed */
      if (tumble) {
        ctx.save(); ctx.translate(tumble.x, groundY() - 20); ctx.rotate(tumble.rot);
        ctx.strokeStyle = '#9A744E'; ctx.lineWidth = 2.4;
        for (var s = 0; s < 7; s++) {
          ctx.beginPath(); ctx.arc(0, 0, 8 + s * 2.2, s, s + 3.6); ctx.stroke();
        }
        ctx.restore();
      }
      /* fish snack */
      if (current && current.fishX != null) {
        var fx = current.fishX, fy = groundY() - 58;
        ctx.fillStyle = '#B5543F';
        ctx.beginPath(); ctx.ellipse(fx, fy, 17, 7, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(fx + 15, fy); ctx.lineTo(fx + 26, fy - 8); ctx.lineTo(fx + 26, fy + 8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#FFFDF8'; ctx.beginPath(); ctx.arc(fx - 9, fy - 2, 2.4, 0, Math.PI * 2); ctx.fill();
      }
      /* night lantern glow by main pet */
      if (night && current && current.def.id === 'sleep_patrol') {
        var g = ctx.createRadialGradient(main.x + 52, main.y - 34, 4, main.x + 52, main.y - 34, 86);
        g.addColorStop(0, 'rgba(242,180,120,.55)'); g.addColorStop(1, 'rgba(242,180,120,0)');
        ctx.fillStyle = g; ctx.fillRect(main.x - 40, main.y - 130, 190, 150);
        ctx.fillStyle = '#472D19'; ctx.fillRect(main.x + 46, main.y - 48, 12, 18);
        ctx.fillStyle = '#F2B478'; ctx.fillRect(main.x + 49, main.y - 44, 6, 10);
      }
    }

    function drawCowboy(pet) {
      if (!cowboyDef) cowboyDef = findCowboy();
      var size = pet.size;
      ctx.save();
      ctx.translate(pet.x, pet.y);
      if (pet.rot) { ctx.translate(0, -size / 2); ctx.rotate(pet.rot); ctx.translate(0, size / 2); }
      ctx.scale(pet.dir * pet.squashX, pet.squashY);
      ctx.imageSmoothingEnabled = false;
      if (cowboyDef && cowboyDef.draw) {
        var octx = off.getContext('2d');
        octx.setTransform(4, 0, 0, 4, 0, 0);
        octx.clearRect(0, 0, 40, 40);
        cowboyDef.draw(octx, {
          animTime: pet.animTime, state: pet.state, dir: 1, pose: pet.pose,
          isBlinking: pet.blink > 0, hatLagY: 0, targetFood: null
        }, { accessories: {}, isFocus: false, reducedMotion: REDUCED });
        octx.setTransform(1, 0, 0, 1, 0, 0);
        var yOff = Math.round((cowboyDef.groundOffset || 8) * (size / 160));
        ctx.drawImage(off, -size / 2, -size + yOff, size, size);
      } else {
        ctx.fillStyle = '#D85A26';
        ctx.beginPath(); ctx.ellipse(0, -size * .42, size * .3, size * .36, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    function drawCat(pet) {
      var size = pet.size;
      ctx.save();
      ctx.translate(pet.x, pet.y);
      ctx.scale(pet.dir * pet.squashX, pet.squashY);
      ctx.imageSmoothingEnabled = false;
      if (catImg.complete && catImg.naturalWidth > 0) {
        var frames = pet.catRow === 1 ? 4 : 2;
        var frame = Math.floor(pet.animTime * pet.catFps) % frames;
        ctx.drawImage(catImg, frame * 32, pet.catRow * 32, 32, 32,
          -size / 2, -size + 8, size, size);
      } else {
        ctx.fillStyle = '#E8913A';
        ctx.beginPath(); ctx.ellipse(0, -size * .4, size * .3, size * .32, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    function drawParticles(dt) {
      particles = particles.filter(function (p) { return p.life < p.max; });
      particles.forEach(function (p) {
        p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt;
        var a = clamp(1 - p.life / p.max, 0, 1);
        ctx.globalAlpha = a;
        if (p.kind === 'heart') {
          ctx.fillStyle = '#B5543F';
          var s = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y + s * .8);
          ctx.bezierCurveTo(p.x - s * 1.2, p.y - s * .2, p.x - s * .5, p.y - s * 1.1, p.x, p.y - s * .35);
          ctx.bezierCurveTo(p.x + s * .5, p.y - s * 1.1, p.x + s * 1.2, p.y - s * .2, p.x, p.y + s * .8);
          ctx.fill();
        } else if (p.kind === 'zzz') {
          ctx.fillStyle = night ? '#F4E7CF' : '#725747';
          ctx.font = '700 ' + p.size + 'px Nunito, sans-serif';
          ctx.fillText('Z', p.x, p.y);
        } else {
          ctx.fillStyle = '#D4BA9A';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
        }
      });
      ctx.globalAlpha = 1;
    }

    /* ---- main loop ---- */
    var last = performance.now(), visible = true;
    if (typeof IntersectionObserver !== 'undefined') {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; },
        { threshold: .05 }).observe(canvas);
    }
    function frame(now) {
      requestAnimationFrame(frame);
      var dt = Math.min(.05, (now - last) / 1000); last = now;
      if (paused || !visible || document.hidden) { draw(now, 0); return; }
      var sdt = dt * speed;
      [main, partner].forEach(function (p) {
        p.animTime += sdt;
        p.nextBlink -= sdt;
        if (p.nextBlink <= 0) { p.blink = .14; p.nextBlink = 2.4 + Math.random() * 3.6; }
        if (p.blink > 0) p.blink -= sdt;
        /* squash spring, capped at the canonical ±11% */
        var k = 190, c = 13;
        p.squashV += (-(p.squashY - 1) * k - p.squashV * c) * sdt;
        p.squashY = clamp(p.squashY + p.squashV * sdt, .89, 1.11);
        p.squashX = clamp(2 - p.squashY, .89, 1.11);
        if (p.state === 'idle' && !REDUCED) {
          p.squashY = clamp(p.squashY + Math.sin(p.animTime * 2.2) * .0016, .89, 1.11);
        }
      });
      pawPrints.forEach(function (p) { p.life += sdt; });
      pawPrints = pawPrints.filter(function (p) { return p.life < 6; });

      if (drag) {
        main.x = drag.x; main.y = drag.y;
      } else if (current) {
        var elapsed = (now - current.t0) * speed;
        var t = elapsed / current.def.dur;
        if (t >= 1) {
          if (current.def.loop) {
            TIMELINES[current.def.id].call(current, 1, sdt);
            current.t0 = now; current.fired = false; current.from = { x: main.x, y: main.y };
          } else {
            TIMELINES[current.def.id].call(current, 1, sdt);
            var wasId = current.def.id;
            current = null;
            if (opts.onAction) opts.onAction(null);
            if (pending) { var p = pending; pending = null; trigger(p); }
            else if (opts.mode === 'attract') attractNext = now + 1400;
            void wasId;
          }
        } else {
          TIMELINES[current.def.id].call(current, t, sdt);
        }
      } else if (opts.mode === 'attract' && !REDUCED && now > attractNext &&
                 now - lastInteract > 6000 && !reactor.state().napping) {
        trigger(ATTRACT[attractIdx % ATTRACT.length]);
        attractIdx++;
      }
      /* R58 input layer: typing-stop / idle nap, pose overlays decay */
      var tickR = reactor.tick(now);
      if (tickR) applyReaction(tickR);
      inputTilt *= Math.pow(.02, sdt); inputGazeY *= Math.pow(.05, sdt);
      main.pose.headTilt = (main.pose.headTilt || 0) + (inputTilt - inputTiltApplied);
      inputTiltApplied = inputTilt;
      main.pose.gazeY = clamp((main.pose.gazeY || 0) + (inputGazeY - inputGazeYApplied), -1, 1);
      inputGazeYApplied = inputGazeY;
      if (now < dizzyUntil && !drag) main.rot = Math.sin(now / 55) * .14;
      else if (!current && !drag && main.rot) main.rot *= Math.pow(.001, sdt);
      if (reactor.state().napping && main.state === 'nap' && now > napZzzAt) {
        napZzzAt = now + 1400;
        particles.push({ kind: 'zzz', x: main.x + 34, y: main.y - main.size * .8,
          vx: 8, vy: -22, life: 0, max: 1.6, size: 13 });
      }
      if (bubble && now > bubbleUntil) bubble.classList.remove('show');
      if (bubble && bubble.classList.contains('show')) {
        var r = canvas.getBoundingClientRect();
        bubble.style.left = (main.x / W * r.width) + 'px';
        bubble.style.top = ((main.y - main.size - 8) / H * r.height) + 'px';
      }
      draw(now, sdt);
    }
    function draw(now, sdt) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScene(now);
      if (partner.visible) drawCat(partner);
      drawCowboy(main);
      drawParticles(sdt || 0);
    }
    requestAnimationFrame(frame);

    /* ---- pointer: pat / drag-throw ---- */
    function toStage(e) {
      var r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
    }
    canvas.addEventListener('pointerdown', function (e) {
      var p = toStage(e);
      lastInteract = performance.now();
      var hitMain = Math.abs(p.x - main.x) < main.size * .55 && p.y > main.y - main.size && p.y < main.y + 16;
      var hitCat = partner.visible && Math.abs(p.x - partner.x) < partner.size * .55 &&
        p.y > partner.y - partner.size && p.y < partner.y + 16;
      if (hitMain) {
        drag = { x: main.x, y: main.y, startX: p.x, startY: p.y, moved: false, vx: 0, lastX: p.x, lastT: performance.now() };
        canvas.setPointerCapture(e.pointerId);
      } else if (hitCat) {
        hearts(partner, 3); setState(partner, 'petted', 2, 5);
        say('小橘咕噜咕噜。', 'Xiaoju purrs.');
        setTimeout(function () { setState(partner, 'idle', 0, 1.8); }, 1200);
      }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var p = toStage(e), now = performance.now();
      if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > 8) {
        if (!drag.moved) { drag.moved = true; current = null; setState(main, 'drag'); main.pose.lifted = 1; }
        drag.vx = (p.x - drag.lastX) / Math.max(1, now - drag.lastT) * 1000;
        drag.x = clamp(p.x, 60, W - 60); drag.y = clamp(p.y + main.size * .4, main.size, groundY());
      }
      drag.lastX = p.x; drag.lastT = now;
    });
    function endDrag() {
      if (!drag) return;
      var wasDrag = drag.moved, vx = drag.vx;
      drag = null;
      if (!wasDrag) { trigger('head_pat'); return; }
      main.pose.lifted = 0; main.rot = 0;
      main.x = clamp(main.x + vx * .22, 70, W - 70);
      main.y = groundY(); land(main, 3.2); setState(main, 'idle');
      say('稳稳落地。', 'Stuck the landing.');
    }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    return {
      trigger: trigger,
      stop: stop,
      setNight: function (v) { night = !!v; if (night && !current) say('夜巡桌面，轮廓照样清楚。', 'Night desk — silhouettes stay clear.'); },
      isNight: function () { return night; },
      setPaused: function (v) { paused = !!v; },
      isPaused: function () { return paused; },
      setSpeed: function (v) { speed = clamp(v, .25, 1.5); },
      setDuo: function (v) { partner.visible = !!v; if (!v && current && current.def.group === 'duo') stop(); },
      currentId: function () { return current ? current.def.id : null; },
      reactInput: reactInput,
      reactorState: function () { return reactor.state(); },
      say: say
    };
  }

  api.mount = mount;
  return api;
});
