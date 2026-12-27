(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.spatialPlay = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // R1 spatial play pack (2026-12-26): Shimeji-style space without real
  // window tracking. Pure logic only — the engine owns rendering, speech,
  // particles and the gravity/squash landing; this module owns the phase
  // state machine, desired pet position, pose parameters and cooldowns.
  // All tuning lives in CONFIG so later rounds can rebalance in one place.
  const CONFIG = Object.freeze({
    // Triggering (per idle wander decision in the engine, ~every 4-8s)
    climbChance: 0.14,
    sitChance: 0.12,
    weedChance: 0.014,
    climbCooldownSec: 210,
    climbHangCooldownSec: 420, // a top hang is conspicuous: rest longer
    sitCooldownSec: 70,
    weedCooldownSec: 900,      // automatic tumbleweed stays a surprise
    weedSummonCooldownSec: 240,
    globalCooldownSec: 45,     // after climb/weed, only quiet sitting may start
    initialClimbDelaySec: 18,  // let a fresh launch show the trick soon
    initialSitDelaySec: 10,
    initialWeedDelaySec: 150,
    minWindowW: 420,
    minWindowH: 420,
    // Walking to the edge
    toEdgeSpeed: 94,
    toEdgeSpeedLazy: 74,
    toEdgeSpeedReduced: 70,
    edgeInsetRatio: 0.34,      // pet.x inset from the wall, x sprite size
    // Climbing
    climbSpeed: 48,
    climbSpeedLazy: 35,
    climbSpeedReduced: 30,
    climbBeatHz: 1.35,         // alternating limb cycle
    perchMinRatio: 0.34,       // perch height as fraction of window height
    perchMaxRatio: 0.62,
    perchMinSec: 1.6,
    perchMaxSec: 3.2,
    topChance: 0.45,           // perch -> continue to the top and hang
    topChanceLazy: 0.12,
    lazyGiveUpChance: 0.55,    // lazy profile abandons mid-climb
    lazyGiveUpMinRatio: 0.4,   // ...after this fraction of the perch climb
    lazyGiveUpMaxRatio: 0.75,
    slideAccel: 165,
    slideMaxSpeed: 215,
    slideMaxSpeedLazy: 165,
    slideSpeedReduced: 78,     // constant gentle slide, no acceleration
    // Top hang
    hangMinSec: 3.8,
    hangMaxSec: 6.2,
    hangSwayAmpRad: 0.26,      // ~15 degrees pendulum
    hangSwayAmpReducedRad: 0.09,
    hangSwayHz: 0.58,
    hangSwayHzReduced: 0.34,
    hatRiskStartRatio: 0.52,   // hat starts slipping past this hang progress
    slipSec: 0.24,             // one-paw slip anticipation before the drop
    // Edge sitting
    sitMinSec: 7,
    sitMaxSec: 13,
    sitMinSecLazy: 6,
    sitMaxSecLazy: 10.5,
    sitLegHz: 0.95,
    sitLegHzReduced: 0.45,
    lazySleepAfterSec: 3.4,    // lazy sitter dozes off, legs stop
    // Tumbleweed chase
    weedSpeed: 84,
    weedSpeedReduced: 50,
    weedRadiusRatio: 0.11,
    chaseSpeed: 150,
    chaseSpeedLazy: 120,
    chaseSpeedReduced: 94,
    pounceDistPx: 42,
    pounceSec: 0.32,
    pounceArcPx: 28,
    catchChanceAuto: 0.68,
    catchChanceSummon: 0.85,
    catchChanceLazy: 0.45,
    hugSec: 1.2,
    brakeSec: 0.72,
    chaseTimeoutSec: 10,
    // Paw prints
    pawSpacingPx: 24,
    pawSpacingReducedPx: 34,
    pawLifeSec: 2.9,
    pawLifeReducedSec: 1.6,
    pawMax: 16,
    pawMaxReduced: 8
  });

  function finite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // Suppression gate shared by start + mid-sequence checks. Direct user
  // control (drag/lift) and ambient locks (quiet/focus/nap/thunderbolt)
  // always win over autonomous spatial play (director P0/P3 ordering).
  function spatialSuppressed(env) {
    const e = env || {};
    return Boolean(
      e.quiet || e.focus || e.dragging || e.lifted || e.nap ||
      e.thunderbolt || e.hidden || e.panelOpen || e.menuOpen ||
      e.gestureBusy || e.poseBusy
    );
  }

  function windowFits(env, kind) {
    const e = env || {};
    const W = finite(e.W, 0);
    const H = finite(e.H, 0);
    const sz = finite(e.sz, 160);
    const groundY = finite(e.groundY, H);
    if (W < CONFIG.minWindowW || H < 300) return false;
    if (kind === 'climb') {
      // Need real vertical room: ground to top must clear the sprite plus
      // a meaningful climb, otherwise the trick reads as a glitch.
      return H >= CONFIG.minWindowH && groundY - sz * 1.15 > 140;
    }
    return true;
  }

  // Bounded fading paw-print pool. Fixed-capacity ring semantics: adding
  // past the cap recycles the oldest print, so memory/draw cost is O(cap)
  // forever. Alpha is stepped (pixel-art fade) rather than smooth.
  function createPawPrints() {
    const prints = [];
    return {
      list: prints,
      add(x, y, dir, side, lifeSec, maxCount) {
        const cap = Math.max(1, Math.floor(finite(maxCount, CONFIG.pawMax)));
        while (prints.length >= cap) prints.shift();
        prints.push({
          x: finite(x, 0), y: finite(y, 0),
          dir: dir < 0 ? -1 : 1, side: side < 0 ? -1 : 1,
          age: 0, life: Math.max(0.2, finite(lifeSec, CONFIG.pawLifeSec)),
          alpha: 0.55
        });
      },
      step(dt) {
        const d = Math.max(0, finite(dt, 0));
        for (let i = prints.length - 1; i >= 0; i--) {
          const p = prints[i];
          p.age += d;
          if (p.age >= p.life) { prints.splice(i, 1); continue; }
          const remain = 1 - p.age / p.life;
          p.alpha = remain > 0.66 ? 0.55 : (remain > 0.4 ? 0.38 : (remain > 0.18 ? 0.22 : 0.1));
        }
      },
      clear() { prints.length = 0; },
      count() { return prints.length; }
    };
  }

  function createSpatialPlay(options) {
    const opts = options || {};
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    const cfg = Object.assign({}, CONFIG, opts.config || {});

    let active = false;
    let kind = '';          // 'climb' | 'sit' | 'weed'
    let phase = 'none';
    let phaseTime = 0;
    let side = -1;          // wall side: -1 left, +1 right
    let petX = 0;
    let petY = 0;
    let dir = 1;
    let targetY = 0;        // perch / hang feet Y
    let phaseDur = 0;
    let slideVy = 0;
    let lazy = false;
    let reduced = false;
    let summoned = false;
    let hungThisRun = false;
    let lazyGiveUpAtY = null;
    let sleepAnnounced = false;
    let weed = null;        // {x,y,r,dir,speed,rot,alpha,state}
    let pounceFromX = 0;
    let pounceToX = 0;
    let catchDecided = false;
    let petFree = false;    // weed rolling out alone; engine keeps pet control

    const cooldowns = {
      climb: cfg.initialClimbDelaySec,
      sit: cfg.initialSitDelaySec,
      weed: cfg.initialWeedDelaySec,
      global: 0
    };

    // Reused output object (engine consumes immediately, zero per-frame GC
    // beyond the small events array which is cleared each tick).
    const out = {
      active: false, kind: '', phase: 'none', petFree: false,
      x: 0, y: 0, dir: 1, petState: 'idle',
      pose: {
        kind: '', phase: 'none', side: -1, beat: 0, sway: 0,
        legSwing: 0, hatRisk: 0, rot: 0, squashX: 1, squashY: 1,
        lazySleep: false
      },
      weed: null,
      events: []
    };

    function edgeX(env) {
      const W = finite(env.W, 0);
      const sz = finite(env.sz, 160);
      const inset = clamp(sz * cfg.edgeInsetRatio, 40, 92);
      return side < 0 ? inset : Math.max(inset, W - inset);
    }
    function hangY(env) {
      const sz = finite(env.sz, 160);
      // Feet Y while hanging: sprite top (y - sz + groundOffset) sits just
      // below the top edge so the raised paws visually grip y=0.
      return clamp(sz * 0.94, 70, Math.max(70, finite(env.groundY, 600) - 120));
    }
    // Events raised between ticks (start / weed-spawn / abort) queue in
    // pendingEvents and flush on the next tick; tick-internal events go
    // straight to out.events. Without this the engine never hears 'start'.
    const pendingEvents = [];
    let inTick = false;
    function emitEvent(type, extra) {
      const ev = { type, kind, phase, side };
      if (extra) Object.assign(ev, extra);
      if (inTick) out.events.push(ev);
      else pendingEvents.push(ev);
    }
    function setPhase(next, dur) {
      phase = next;
      phaseTime = 0;
      phaseDur = Math.max(0, finite(dur, 0));
    }
    function finish(reason) {
      const wasKind = kind;
      active = false;
      kind = '';
      phase = 'none';
      weed = null;
      petFree = false;
      if (wasKind === 'climb') {
        cooldowns.climb = hungThisRun ? cfg.climbHangCooldownSec : cfg.climbCooldownSec;
        cooldowns.global = Math.max(cooldowns.global, cfg.globalCooldownSec);
      } else if (wasKind === 'sit') {
        cooldowns.sit = cfg.sitCooldownSec;
      } else if (wasKind === 'weed') {
        cooldowns.weed = summoned ? cfg.weedSummonCooldownSec : cfg.weedCooldownSec;
        cooldowns.global = Math.max(cooldowns.global, cfg.globalCooldownSec);
      }
      emitEvent('end', { reason: reason || 'done', finishedKind: wasKind });
    }

    function canStart(env, startKind) {
      if (active) return false;
      if (spatialSuppressed(env)) return false;
      if (env && env.follow && !(env && env.summoned)) return false;
      if (env && env.foodPresent) return false;
      if (!windowFits(env, startKind)) return false;
      return true;
    }

    // Autonomous roll at an idle wander decision. Returns a kind or ''.
    // Cooldowns gate first so probabilities stay meaningful over hours.
    function rollKind(env) {
      if (active || spatialSuppressed(env)) return '';
      if (env && (env.follow || env.foodPresent)) return '';
      const r = rng();
      let acc = 0;
      if (cooldowns.global <= 0 && cooldowns.climb <= 0 && windowFits(env, 'climb')) {
        acc += cfg.climbChance;
        if (r < acc) return 'climb';
      }
      if (cooldowns.sit <= 0 && windowFits(env, 'sit')) {
        acc += cfg.sitChance;
        if (r < acc) return 'sit';
      }
      if (cooldowns.global <= 0 && cooldowns.weed <= 0 && windowFits(env, 'weed')) {
        acc += cfg.weedChance;
        if (r < acc) return 'weed';
      }
      return '';
    }

    function start(startKind, env, startOpts) {
      const e = env || {};
      const o = startOpts || {};
      summoned = Boolean(o.summoned);
      if (!canStart(Object.assign({}, e, { summoned }), startKind)) return false;
      kind = startKind;
      active = true;
      petFree = false;
      hungThisRun = false;
      sleepAnnounced = false;
      catchDecided = false;
      lazy = Boolean(e.lazy);
      reduced = Boolean(e.reducedMotion);
      petX = finite(e.petX, finite(e.W, 800) / 2);
      petY = finite(e.groundY, finite(e.H, 600));
      const W = finite(e.W, 800);
      // Nearest wall = least pointless walking; summon keeps it snappy too.
      side = petX <= W / 2 ? -1 : 1;
      dir = side;
      slideVy = 0;
      lazyGiveUpAtY = null;
      weed = null;

      if (kind === 'weed') {
        // Weed enters from the far edge and rolls across the pet, so the
        // chase reads left-to-right or right-to-left across the taskbar.
        const weedDir = petX <= W / 2 ? 1 : -1;
        const sz = finite(e.sz, 160);
        const r = clamp(sz * cfg.weedRadiusRatio, 13, 23);
        weed = {
          x: weedDir > 0 ? -r - 6 : W + r + 6,
          y: finite(e.groundY, 600) - r,
          r, dir: weedDir,
          speed: reduced ? cfg.weedSpeedReduced : cfg.weedSpeed,
          rot: 0, alpha: 1, state: 'rolling'
        };
        side = weedDir;
        dir = weedDir;
        setPhase('chase', cfg.chaseTimeoutSec);
        emitEvent('weed-spawn', { summoned });
      } else {
        setPhase('toEdge', 30); // generous timeout; arrival ends it
      }
      emitEvent('start', { summoned });
      return true;
    }

    // Abort semantics: airborne phases degrade to a controlled slide when
    // the interruption is ambient (quiet/focus/food/panel), and cancel
    // outright when the user grabs the pet (drag/lift/poke/reset) — the
    // engine's own physics then owns the fall. Grounded phases just stop.
    function abort(reason, env) {
      if (!active) return { mode: 'none' };
      // Already degrading gracefully: repeated suppression ticks (quiet
      // mode checks every frame) must not cancel the slide mid-way.
      if (phase === 'slideDown') return { mode: 'slide', x: petX, y: petY };
      if (phase === 'weedExit') return { mode: 'weed-exit', x: petX, y: petY };
      const airborne = phase === 'climbUp' || phase === 'perch' ||
        phase === 'climbTop' || phase === 'hang' || phase === 'slip';
      const userGrab = reason === 'drag' || reason === 'lift' ||
        reason === 'poke' || reason === 'reset' || reason === 'switch';
      if (airborne && !userGrab) {
        if (phase !== 'slideDown') {
          slideVy = reduced ? cfg.slideSpeedReduced : 30;
          setPhase('slideDown', 30);
          emitEvent('abort-slide', { reason });
        }
        return { mode: 'slide', x: petX, y: petY };
      }
      if (kind === 'weed' && weed && !userGrab && phase === 'chase') {
        // Let the weed roll out alone instead of popping out of existence.
        petFree = true;
        setPhase('weedExit', 20);
        emitEvent('abort-weed-exit', { reason });
        return { mode: 'weed-exit', x: petX, y: petY };
      }
      const res = { mode: airborne ? 'drop' : 'cancel', x: petX, y: petY, vx: 0 };
      finish('abort:' + (reason || 'unknown'));
      return res;
    }

    function tick(rawDt, env) {
      const dt = clamp(finite(rawDt, 0), 0, 0.25);
      const e = env || {};
      out.events.length = 0;
      for (let i = 0; i < pendingEvents.length; i++) out.events.push(pendingEvents[i]);
      pendingEvents.length = 0;
      inTick = true;
      // Cooldowns always decay, active or not.
      cooldowns.climb = Math.max(0, cooldowns.climb - dt);
      cooldowns.sit = Math.max(0, cooldowns.sit - dt);
      cooldowns.weed = Math.max(0, cooldowns.weed - dt);
      cooldowns.global = Math.max(0, cooldowns.global - dt);

      if (!active) {
        out.active = false;
        out.kind = '';
        out.phase = 'none';
        out.petFree = false;
        out.weed = null;
        out.pose.kind = '';
        out.pose.phase = 'none';
        out.pose.rot = 0;
        out.pose.squashX = 1;
        out.pose.squashY = 1;
        out.pose.lazySleep = false;
        inTick = false;
        return out;
      }

      // Live profile flags may change mid-run (character switch aborts in
      // the engine, but reduced-motion can toggle under us).
      reduced = Boolean(e.reducedMotion);
      const W = finite(e.W, 800);
      const H = finite(e.H, 600);
      const groundY = finite(e.groundY, H);
      const sz = finite(e.sz, 160);
      phaseTime += dt;

      const pose = out.pose;
      pose.kind = kind;
      pose.phase = phase;
      pose.side = side;
      pose.beat = 0;
      pose.sway = 0;
      pose.legSwing = 0;
      pose.hatRisk = 0;
      pose.rot = 0;
      pose.squashX = 1;
      pose.squashY = 1;
      pose.lazySleep = false;
      out.petState = 'idle';
      out.petFree = petFree;

      const ex = edgeX(e);

      if (phase === 'toEdge') {
        out.petState = 'walk';
        const speed = reduced ? cfg.toEdgeSpeedReduced
          : (lazy ? cfg.toEdgeSpeedLazy : cfg.toEdgeSpeed);
        const dx = ex - petX;
        dir = dx >= 0 ? 1 : -1;
        if (Math.abs(dx) <= Math.max(4, speed * dt)) {
          petX = ex;
          dir = side;
          petY = kind === 'sit' ? groundY - 12 : groundY;
          if (kind === 'sit') {
            const dur = lazy
              ? cfg.sitMinSecLazy + rng() * (cfg.sitMaxSecLazy - cfg.sitMinSecLazy)
              : cfg.sitMinSec + rng() * (cfg.sitMaxSec - cfg.sitMinSec);
            setPhase('sit', dur);
            emitEvent('sit');
          } else {
            const ratio = cfg.perchMinRatio + rng() * (cfg.perchMaxRatio - cfg.perchMinRatio);
            targetY = clamp(groundY - H * ratio, hangY(e) + 60, groundY - 90);
            if (lazy && rng() < cfg.lazyGiveUpChance) {
              const frac = cfg.lazyGiveUpMinRatio +
                rng() * (cfg.lazyGiveUpMaxRatio - cfg.lazyGiveUpMinRatio);
              lazyGiveUpAtY = groundY - (groundY - targetY) * frac;
            }
            setPhase('climbUp', 40);
            emitEvent('climb-start');
          }
        } else {
          petX += dir * speed * dt;
          petY = groundY;
        }
        if (phase === 'toEdge' && phaseTime > phaseDur) finish('timeout');
      } else if (phase === 'climbUp' || phase === 'climbTop') {
        out.petState = 'climb';
        petX = ex;
        dir = side;
        const speed = reduced ? cfg.climbSpeedReduced
          : (lazy ? cfg.climbSpeedLazy : cfg.climbSpeed);
        petY -= speed * dt;
        pose.beat = Math.sin(phaseTime * Math.PI * 2 * cfg.climbBeatHz);
        pose.rot = side * (reduced ? 0.05 : 0.11); // lean into the wall
        pose.squashX = 0.9; // side-profile illusion
        pose.squashY = 1.04;
        const goalY = phase === 'climbTop' ? hangY(e) : targetY;
        if (phase === 'climbUp' && lazyGiveUpAtY !== null && petY <= lazyGiveUpAtY) {
          lazyGiveUpAtY = null;
          slideVy = 24;
          setPhase('slideDown', 30);
          emitEvent('giveup');
        } else if (petY <= goalY) {
          petY = goalY;
          if (phase === 'climbTop') {
            hungThisRun = true;
            const dur = cfg.hangMinSec + rng() * (cfg.hangMaxSec - cfg.hangMinSec);
            setPhase('hang', dur);
            emitEvent('hang');
          } else {
            const dur = cfg.perchMinSec + rng() * (cfg.perchMaxSec - cfg.perchMinSec);
            setPhase('perch', dur);
            emitEvent('perch');
          }
        }
        if (active && phaseTime > phaseDur) { // safety: never climb forever
          slideVy = 30;
          setPhase('slideDown', 30);
        }
      } else if (phase === 'perch') {
        out.petState = 'idle';
        petX = ex;
        dir = -side; // turn around and look at the room / cursor
        pose.beat = Math.sin(phaseTime * Math.PI * 2 * 0.5) * 0.3;
        pose.rot = side * 0.04;
        pose.squashX = 0.94;
        if (phaseTime >= phaseDur) {
          const topP = lazy ? cfg.topChanceLazy : cfg.topChance;
          if (!reduced && rng() < topP && windowFits(e, 'climb')) {
            setPhase('climbTop', 40);
            emitEvent('climb-top');
          } else if (reduced && rng() < topP * 0.6 && windowFits(e, 'climb')) {
            // Reduced motion may still hang (gentle sway, slide exit).
            setPhase('climbTop', 40);
            emitEvent('climb-top');
          } else {
            slideVy = reduced ? cfg.slideSpeedReduced : 22;
            setPhase('slideDown', 30);
            emitEvent('slide-start');
          }
        }
      } else if (phase === 'hang' || phase === 'slip') {
        out.petState = 'idle';
        dir = -side;
        const amp = reduced ? cfg.hangSwayAmpReducedRad : cfg.hangSwayAmpRad;
        const hz = reduced ? cfg.hangSwayHzReduced : cfg.hangSwayHz;
        const sway = Math.sin(phaseTime * Math.PI * 2 * hz) * amp;
        pose.sway = sway;
        pose.rot = sway;
        pose.beat = Math.sin(phaseTime * Math.PI * 2 * hz - 0.7); // leg lag
        pose.legSwing = Math.sin(phaseTime * Math.PI * 2 * hz - 0.7);
        // Pendulum around the grip point at the top corner.
        const gripX = ex;
        petX = clamp(gripX + Math.sin(sway) * sz * 0.62, sz * 0.28, Math.max(sz * 0.28, W - sz * 0.28));
        petY = hangY(e) + (1 - Math.cos(sway)) * sz * 0.3;
        const progress = phaseDur > 0 ? clamp(phaseTime / phaseDur, 0, 1) : 1;
        if (progress > cfg.hatRiskStartRatio) {
          pose.hatRisk = clamp((progress - cfg.hatRiskStartRatio) /
            Math.max(0.05, 1 - cfg.hatRiskStartRatio), 0, 1);
        }
        if (phase === 'hang' && phaseTime >= phaseDur) {
          if (reduced) {
            slideVy = cfg.slideSpeedReduced;
            petX = ex;
            setPhase('slideDown', 30);
            emitEvent('slide-start');
          } else {
            setPhase('slip', cfg.slipSec);
            emitEvent('slip');
          }
        } else if (phase === 'slip' && phaseTime >= phaseDur) {
          // Hand off to engine gravity + landing spring.
          const vx = Math.cos(sway) * amp * Math.PI * 2 * hz * sz * 0.62 *
            Math.cos(phaseTime * Math.PI * 2 * hz);
          const dropX = petX;
          const dropY = petY;
          finish('drop');
          emitEvent('drop', { x: dropX, y: dropY, vx: clamp(vx, -160, 160) });
          out.x = dropX;
          out.y = dropY;
          out.dir = dir;
          out.active = false;
          out.kind = '';
          out.phase = 'none';
          out.weed = null;
          inTick = false;
          return out;
        }
      } else if (phase === 'slideDown') {
        out.petState = 'climb';
        petX = ex;
        dir = side;
        if (reduced) {
          slideVy = cfg.slideSpeedReduced;
        } else {
          const cap = lazy ? cfg.slideMaxSpeedLazy : cfg.slideMaxSpeed;
          slideVy = Math.min(cap, slideVy + cfg.slideAccel * dt);
        }
        petY += slideVy * dt;
        pose.beat = 1; // both paws braking on the wall
        pose.rot = side * (reduced ? 0.03 : 0.07);
        pose.squashX = 0.92;
        pose.squashY = 1.03;
        if (petY >= groundY) {
          petY = groundY;
          const impact = slideVy;
          finish('landed');
          emitEvent('land', { impactVy: impact });
          out.x = petX; out.y = petY; out.dir = -side;
          out.active = false; out.kind = ''; out.phase = 'none'; out.weed = null;
          inTick = false;
          return out;
        }
        if (phaseTime > phaseDur) { petY = groundY; finish('timeout'); }
      } else if (phase === 'sit') {
        out.petState = 'idle'; // gaze tracking stays live while sitting
        petX = ex;
        petY = groundY - 12; // ledge height: feet dangle visibly over the edge
        dir = -side;
        const sleeping = lazy && phaseTime > cfg.lazySleepAfterSec;
        pose.lazySleep = sleeping;
        if (sleeping && !sleepAnnounced) {
          sleepAnnounced = true;
          emitEvent('sleep');
        }
        const legHz = reduced ? cfg.sitLegHzReduced : cfg.sitLegHz;
        const fade = sleeping
          ? clamp(1 - (phaseTime - cfg.lazySleepAfterSec) / 1.2, 0, 1)
          : clamp(phaseTime / 0.5, 0, 1);
        pose.legSwing = Math.sin(phaseTime * Math.PI * 2 * legHz) * fade *
          (reduced ? 0.55 : 1);
        pose.beat = pose.legSwing;
        pose.squashY = sleeping ? 0.94 : 0.97;
        pose.squashX = sleeping ? 1.05 : 1.02;
        if (phaseTime >= phaseDur) {
          finish('sat');
          out.x = petX; out.y = groundY; out.dir = dir;
          out.active = false; out.kind = ''; out.phase = 'none'; out.weed = null;
          inTick = false;
          return out;
        }
      } else if (phase === 'chase' || phase === 'weedExit') {
        if (weed) {
          weed.x += weed.dir * weed.speed * dt;
          weed.rot += (weed.dir * weed.speed * dt) / Math.max(8, weed.r);
          const bounce = reduced ? 0 : Math.abs(Math.sin(phaseTime * Math.PI * 2 * 1.6)) * 4;
          weed.y = groundY - weed.r - bounce;
        }
        if (phase === 'weedExit') {
          out.petState = 'idle';
          if (!weed || weed.x < -60 || weed.x > W + 60 || phaseTime > phaseDur) {
            finish('weed-gone');
            out.active = false; out.kind = ''; out.phase = 'none'; out.weed = null;
            return out;
          }
        } else {
          out.petState = 'walk';
          petY = groundY;
          const dx = (weed ? weed.x : petX) - petX;
          dir = dx >= 0 ? 1 : -1;
          const speed = reduced ? cfg.chaseSpeedReduced
            : (lazy ? cfg.chaseSpeedLazy : cfg.chaseSpeed);
          // Only chase once the weed is actually on screen.
          const weedOnScreen = weed && weed.x > 10 && weed.x < W - 10;
          if (weedOnScreen) {
            petX += dir * Math.min(Math.abs(dx), speed * dt);
          }
          petX = clamp(petX, 44, Math.max(44, W - 44));
          pose.beat = Math.sin(phaseTime * Math.PI * 2 * 2.2);
          const weedEscaped = weed && (weed.x < -50 || weed.x > W + 50);
          if (weedOnScreen && Math.abs(dx) <= cfg.pounceDistPx &&
              weed.x > 70 && weed.x < W - 70) {
            pounceFromX = petX;
            pounceToX = clamp(weed.x + weed.dir * 10, 48, Math.max(48, W - 48));
            const catchP = lazy ? cfg.catchChanceLazy
              : (summoned ? cfg.catchChanceSummon : cfg.catchChanceAuto);
            catchDecided = rng() < catchP;
            setPhase('pounce', cfg.pounceSec);
            emitEvent('pounce', { willCatch: catchDecided });
          } else if (weedEscaped || phaseTime >= phaseDur) {
            petFree = true;
            setPhase('weedExit', 20);
            emitEvent('escape');
          }
        }
      } else if (phase === 'pounce') {
        out.petState = 'pounce';
        const p = clamp(phaseTime / Math.max(0.05, phaseDur), 0, 1);
        petX = pounceFromX + (pounceToX - pounceFromX) * p;
        petY = groundY - Math.sin(p * Math.PI) * (reduced ? cfg.pounceArcPx * 0.4 : cfg.pounceArcPx);
        pose.rot = dir * Math.sin(p * Math.PI) * (reduced ? 0.08 : 0.22);
        pose.squashX = 1.06;
        pose.squashY = 0.94;
        if (weed) {
          weed.x += weed.dir * weed.speed * (catchDecided ? 0.25 : 0.8) * dt;
          weed.rot += (weed.dir * weed.speed * dt) / Math.max(8, weed.r);
          weed.y = groundY - weed.r;
        }
        if (p >= 1) {
          petY = groundY;
          if (catchDecided) {
            if (weed) { weed.state = 'caught'; weed.x = petX + dir * 16; }
            setPhase('hug', cfg.hugSec);
            emitEvent('catch');
          } else {
            if (weed) weed.speed *= 1.4;
            setPhase('brake', cfg.brakeSec);
            emitEvent('miss');
          }
        }
      } else if (phase === 'hug') {
        out.petState = 'idle';
        const p = clamp(phaseTime / Math.max(0.05, phaseDur), 0, 1);
        // Happy full roll with the weed, eased so it settles upright
        // (skipped under reduced motion: just hug).
        pose.rot = reduced ? 0
          : dir * (p - Math.sin(p * Math.PI * 2) / (Math.PI * 2)) * Math.PI * 2;
        pose.squashX = 1.05;
        pose.squashY = 0.95;
        petY = groundY - (reduced ? 0 : Math.abs(Math.sin(p * Math.PI * 2)) * 7);
        if (weed) {
          weed.x = petX + dir * 16;
          weed.y = groundY - weed.r;
          weed.rot += dir * dt * 3;
          weed.alpha = p > 0.75 ? clamp(1 - (p - 0.75) / 0.25, 0, 1) : 1;
        }
        if (phaseTime >= phaseDur) {
          finish('caught');
          out.x = petX; out.y = groundY; out.dir = dir;
          out.active = false; out.kind = ''; out.phase = 'none'; out.weed = null;
          inTick = false;
          return out;
        }
      } else if (phase === 'brake') {
        out.petState = 'idle';
        const p = clamp(phaseTime / Math.max(0.05, phaseDur), 0, 1);
        petX = clamp(petX + dir * 26 * (1 - p) * dt * 2.2, 44, Math.max(44, W - 44));
        petY = groundY;
        pose.rot = -dir * 0.14 * (1 - p); // braking lean-back
        pose.squashX = 1.08;
        pose.squashY = 0.92;
        pose.beat = 1;
        if (weed) {
          weed.x += weed.dir * weed.speed * dt;
          weed.rot += (weed.dir * weed.speed * dt) / Math.max(8, weed.r);
          weed.y = groundY - weed.r;
        }
        if (phaseTime >= phaseDur) {
          petFree = true;
          setPhase('weedExit', 20);
        }
      }

      // Resize safety: whatever happened above, stay inside the window.
      petX = clamp(petX, 30, Math.max(30, W - 30));
      petY = clamp(petY, 40, groundY);

      out.petState = (phase === 'toEdge' || phase === 'chase') ? 'walk'
        : (phase === 'climbUp' || phase === 'climbTop' || phase === 'slideDown') ? 'climb'
        : (phase === 'pounce') ? 'pounce' : 'idle';
      out.active = active;
      out.kind = kind;
      out.phase = phase;
      out.petFree = petFree;
      out.x = petX;
      out.y = petY;
      out.dir = dir;
      out.weed = weed
        ? { x: weed.x, y: weed.y, r: weed.r, dir: weed.dir, rot: weed.rot, alpha: weed.alpha, state: weed.state }
        : null;
      pose.kind = kind;
      pose.phase = phase;
      pose.side = side;
      inTick = false;
      return out;
    }

    // Silent clear without cooldowns/events (director rejected the start,
    // character switch mid-trick, engine teardown).
    function reset() {
      active = false;
      kind = '';
      phase = 'none';
      weed = null;
      petFree = false;
    }

    return {
      config: cfg,
      cooldowns,
      isActive: () => active,
      getKind: () => kind,
      getPhase: () => phase,
      canStart,
      rollKind,
      start,
      abort,
      reset,
      tick
    };
  }

  return {
    CONFIG,
    spatialSuppressed,
    windowFits,
    createPawPrints,
    createSpatialPlay
  };
});
