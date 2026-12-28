#!/usr/bin/env node
// anim-qa.mjs — R33 pre-acceptance animation QA (zero deps, read-only).
//
// The owner has not yet done Windows real-machine animation acceptance,
// so this gate verifies everything that CAN be verified headlessly in
// Node before that session: spring stability across frame rates
// (including 10fps idle / 5fps nap throttling and sleep-resume dt
// spikes), reaction/idle envelope continuity at full frame rate, the
// needsFullFrame invariant (an active envelope must never be sampled
// at idle/nap throttling, where its anticipation would be skipped),
// gait phase continuity across speed ramps, gait parameter continuity
// across the whole speed sweep, expression continuity, deterministic
// pose replay, and director tick work budget. Thresholds are
// calibrated from measured values with headroom (see FIX-LOG R33);
// they are regression gates, not claims about perceived smoothness —
// that verdict belongs to the real machine.
//
// Usage: node scripts/anim-qa.mjs [--json]   (npm run anim)
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const AD = require('../web/engine/action-director.js');
const SM = require('../web/engine/secondary-motion.js');
const PR = require('../web/engine/pseudo-rig.js');
const EX = require('../web/engine/expression.js');

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail: String(detail || '') });
}
const CTX = { petState: 'idle', mood: 70, energy: 70 };

// ---- 1. spring chains: dt matrix finite, bounded, settle to exact rest
for (const part of ['ear', 'hat', 'scarf', 'tail']) {
  const cfg = SM.CONFIG[part];
  const omegas = Array.isArray(cfg.omega) ? cfg.omega : [cfg.omega];
  const clamp = cfg.clamp || Math.max(cfg.clampX, cfg.clampY);
  let worst = '';
  let ok = true;
  for (const dt of [1 / 240, 1 / 60, 0.1, 0.2, 0.5, 1, 5]) {
    const ch = SM.createChain(omegas, cfg.zeta, clamp);
    let maxAbs = 0;
    ch.step(dt, 2, 1);
    for (let i = 0; i < 600; i++) {
      ch.step(dt, 0, 0);
      for (const s of ch.segs) {
        if (!Number.isFinite(s.x + s.y + s.vx + s.vy)) ok = false;
        maxAbs = Math.max(maxAbs, Math.abs(s.x), Math.abs(s.y));
      }
    }
    const rested = ch.segs.every((s) => s.x === 0 && s.y === 0);
    if (!rested || maxAbs > clamp + 1e-9) {
      ok = false;
      worst = `dt=${dt.toFixed(3)} max=${maxAbs.toFixed(3)} rested=${rested}`;
    }
  }
  check(`spring ${part}: dt matrix bounded + exact rest`, ok,
    worst || `clamp ${clamp}, dt 1/240..5s`);
}

// ---- 2. spring cross-frame-rate consistency at t=0.5s (target held)
for (const part of ['ear', 'hat', 'scarf', 'tail']) {
  const cfg = SM.CONFIG[part];
  const omegas = Array.isArray(cfg.omega) ? cfg.omega : [cfg.omega];
  const clamp = cfg.clamp || Math.max(cfg.clampX, cfg.clampY);
  const at = {};
  for (const fps of [240, 60, 10]) {
    const ch = SM.createChain(omegas, cfg.zeta, clamp);
    for (let i = 0; i < fps * 0.5; i++) ch.step(1 / fps, 1, 0.5);
    at[fps] = ch.segs.map((s) => s.x);
  }
  let maxDev = 0;
  at[240].forEach((v, i) => {
    maxDev = Math.max(maxDev, Math.abs(v - at[60][i]), Math.abs(v - at[10][i]));
  });
  // Measured worst ~0.03 (tail seg1); gate 0.08 keeps substepping honest.
  check(`spring ${part}: 240/60/10fps agree at 0.5s`, maxDev <= 0.08,
    `maxDev ${maxDev.toFixed(3)} grid px`);
}

// ---- 3. reaction/idle envelopes: continuity at full frame rate
const SCENES = [
  ['tool.todo.done', {}], ['tool.pomodoro.done', {}],
  ['tool.water.done', {}], ['tool.water.remind', {}],
  ['pet.idle.variant', { variant: 'yawn', hour: 23 }],
  ['pet.idle.variant', { variant: 'sky', hour: 12 }],
  ['pet.idle.variant', { variant: 'scratch', hour: 12 }]
];
const POSE_KEYS = ['gazeX', 'gazeY', 'headTilt', 'earPerk', 'mouthOpen',
  'bodyBobY', 'breath'];
// Tail/scarf offsets are grid-px channels (authored wag amplitude ~2.9),
// gated separately from the normalized pose channels above.
const GRID_KEYS = ['tailSeg0Y', 'tailSeg1Y', 'scarf0Y', 'scarf1Y'];
for (const [ev, payload] of SCENES) {
  const label = ev + (payload.variant ? ':' + payload.variant : '');
  const d = AD.createActionDirector({});
  d.tick(1 / 60, CTX);
  d.emit(ev, payload);
  let prev = null;
  let peak = 0;
  let midSamples = 0;
  let maxEnvStep = 0;
  let maxPoseStep = 0;
  let maxGridStep = 0;
  let fullFrameWhileActive = true;
  let sawActive = false;
  for (let i = 0; i < 60 * 5; i++) {
    const p = d.tick(1 / 60, CTX);
    const env = Math.max(p.reactionEnv || 0, p.idleEnv || 0);
    peak = Math.max(peak, env);
    if (env > 0.05 && env < 0.95) midSamples += 1;
    if (env > 0.01) {
      sawActive = true;
      if (!d.needsFullFrame()) fullFrameWhileActive = false;
    }
    if (prev) {
      maxEnvStep = Math.max(maxEnvStep, Math.abs(env - prev.env));
      for (const k of POSE_KEYS) {
        maxPoseStep = Math.max(maxPoseStep,
          Math.abs((p[k] || 0) - (prev[k] || 0)));
      }
      for (const k of GRID_KEYS) {
        maxGridStep = Math.max(maxGridStep,
          Math.abs((p[k] || 0) - (prev[k] || 0)));
      }
    }
    prev = { ...p, env };
  }
  // Measured: maxEnvStep <= 0.21, maxPoseStep <= 0.13, tail wag grid
  // step <= 0.66 (continuous sinusoid zero-crossing, not a pop),
  // midSamples >= 14.
  check(`envelope ${label}: peak/mid/continuity/settle`,
    peak >= 0.99 && midSamples >= 8 && maxEnvStep <= 0.32 &&
      maxPoseStep <= 0.2 && maxGridStep <= 0.85 && prev.env === 0,
    `peak ${peak.toFixed(2)} mid ${midSamples} envStep ${maxEnvStep.toFixed(3)} ` +
      `poseStep ${maxPoseStep.toFixed(3)} gridStep ${maxGridStep.toFixed(3)} ` +
      `endEnv ${prev.env}`);
  check(`envelope ${label}: needsFullFrame while active (no throttle skip)`,
    sawActive && fullFrameWhileActive, sawActive ? '' : 'never active');
}

// ---- 4. action timing audit: every definition has anticipation+settle
{
  const audit = AD.auditActionTiming();
  const minStart = Math.min(...audit.map((a) => a.startDur));
  const minStop = Math.min(...audit.map((a) => a.stopDur));
  // R59: count grows with the input vocabulary (68 -> 136); gate is a
  // floor so new actions are audited, never a reason to shrink coverage.
  check('action timing: >=68 definitions, anticipation+settle sampled >=2 frames @60fps',
    audit.length >= 68 && minStart * 60 >= 2 && minStop * 60 >= 2,
    `n=${audit.length} minStart ${minStart}s minStop ${minStop}s`);
}

// ---- 5. gait: phase monotonic across speed ramp, bounded steps
{
  const d = AD.createActionDirector({});
  let prev = null;
  let maxPhase = 0;
  let maxAmp = 0;
  let maxBlend = 0;
  let monotonic = true;
  const tiers = new Set();
  for (let i = 0; i <= 60 * 6; i++) {
    const t = i / 60;
    const speed = t < 3 ? (t / 3) * 260 : ((6 - t) / 3) * 260;
    const p = d.tick(1 / 60, { petState: 'walk', speed, mood: 70, energy: 70 });
    tiers.add(p.gaitTier);
    if (prev) {
      let diff = p.gaitPhase - prev.gaitPhase;
      if (diff < -0.5) diff += 1;
      if (diff < -1e-9) monotonic = false;
      maxPhase = Math.max(maxPhase, diff);
      maxAmp = Math.max(maxAmp, Math.abs(p.gaitAmp - prev.gaitAmp));
      maxBlend = Math.max(maxBlend, Math.abs(p.gaitBlend - prev.gaitBlend));
    }
    prev = { ...p };
  }
  // Measured: phaseStep 0.056, ampStep 0.019, blendStep 0.070.
  check('gait ramp 0->260->0: phase monotonic, steps bounded',
    monotonic && maxPhase <= 0.09 && maxAmp <= 0.04 && maxBlend <= 0.12,
    `phaseStep ${maxPhase.toFixed(4)} ampStep ${maxAmp.toFixed(3)} ` +
      `blendStep ${maxBlend.toFixed(3)} tiers ${[...tiers].join('/')}`);
}

// ---- 6. gait parameter continuity across the full speed sweep
{
  let prev = null;
  const max = {};
  for (let s = 0; s <= 340; s++) {
    const g = PR.gaitForSpeed(s, {});
    if (prev) {
      for (const k of ['freqHz', 'bobPx', 'limbAmp', 'leanRad', 'blend']) {
        max[k] = Math.max(max[k] || 0, Math.abs(g[k] - prev[k]));
      }
    }
    prev = g;
  }
  // Measured per +1px/s: freq .045 bob .026 amp .018 lean .0009 blend .015.
  check('gait sweep 0..340px/s: no parameter cliff at tier boundaries',
    max.freqHz <= 0.07 && max.bobPx <= 0.04 && max.limbAmp <= 0.03 &&
      max.leanRad <= 0.002 && max.blend <= 0.025,
    Object.entries(max).map(([k, v]) => `${k} ${v.toFixed(4)}`).join(' '));
}

// ---- 7. expression continuity: mood sweep + staggered step, no overshoot
{
  let prev = null;
  let maxStep = 0;
  for (let mood = 25; mood <= 100; mood += 1) {
    const r = EX.restingExpression(mood, 60, {});
    if (prev) {
      for (const k of EX.PARAMS) {
        maxStep = Math.max(maxStep, Math.abs(r[k] - prev[k]));
      }
    }
    prev = r;
  }
  const cur = EX.neutralOut({});
  const target = { ...EX.EMOTIONS.excited, emotion: 'excited' };
  let overshoot = false;
  for (let i = 0; i < 300; i++) {
    EX.stepExpression(cur, target, 1 / 60, false);
    for (const k of EX.PARAMS) {
      const lo = Math.min(0, target[k]) - 0.35;
      const hi = Math.max(1, target[k]) + 0.35;
      if (cur[k] < lo || cur[k] > hi) overshoot = true;
    }
  }
  const settled = EX.PARAMS.every((k) => cur[k] === target[k]);
  check('expression: mood sweep continuous, step settles exact',
    maxStep <= 0.05 && !overshoot && settled,
    `maxStep/1mood ${maxStep.toFixed(4)} settled ${settled}`);
}

// ---- 8. deterministic pose replay: same script twice, identical hash
function replayHash() {
  const d = AD.createActionDirector({});
  const rows = [];
  d.emit('tool.todo.done', {});
  for (let i = 0; i < 60 * 3; i++) {
    const speed = i < 90 ? 90 : 0;
    const p = d.tick(1 / 60, {
      petState: speed ? 'walk' : 'idle', speed, mood: 72, energy: 64
    });
    rows.push(POSE_KEYS.concat(GRID_KEYS, ['gaitPhase', 'gaitAmp', 'reactionEnv'])
      .map((k) => (p[k] || 0).toFixed(6)).join(','));
  }
  return createHash('sha256').update(rows.join('\n')).digest('hex');
}
{
  const h1 = replayHash();
  const h2 = replayHash();
  check('deterministic replay: identical pose hash across runs', h1 === h2,
    h1.slice(0, 16));
}

// ---- 9. director tick work budget (work, not callback delay)
{
  const d = AD.createActionDirector({});
  d.emit('tool.pomodoro.done', {});
  const N = 3000;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) {
    d.tick(1 / 60, { petState: 'walk', speed: 120, mood: 70, energy: 70 });
  }
  const avgMs = Number(process.hrtime.bigint() - t0) / 1e6 / N;
  check('director tick work < 0.5ms avg (perf-budget gate)',
    avgMs < 0.5, `avg ${avgMs.toFixed(4)}ms over ${N} ticks`);
}

const failed = checks.filter((c) => !c.ok);
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ ok: failed.length === 0, checks }, null, 1));
} else {
  for (const c of checks) {
    console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ' — ' + c.detail : ''}`);
  }
  console.log(`\nanim-qa: ${checks.length - failed.length}/${checks.length} passed`);
}
process.exit(failed.length ? 1 : 0);
