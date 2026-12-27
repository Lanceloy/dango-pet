// pseudo-rig.js — R14 second-layer pseudo-skeletal mesh deformation.
//
// Imported single PNGs used to deform as one jelly sheet (18 horizontal
// slices: whole rows lean/bulge together). This module calibrates soft
// body regions (head / eyes / ears / chest / tail / arms / legs) from the
// sprite-anchors landmarks + content bounds, then evaluates a smooth
// radial-basis displacement field over a shared-vertex mesh. Regions bend
// independently: the head rotates about a neck pivot, the eye band shifts
// toward the gaze, ears perk/lag asymmetrically, the chest expands with
// breathing, the tail-side flank wags, and limbs swing/lift with the gait.
//
// Honest ceiling: this is NOT skeletal animation. There is no segmentation
// or inpainting — pixels are only warped, so a region can only move what
// the flat image already shows (no true eye rotation inside a socket, no
// limb articulation behind the body, no tail that was not in the picture).
// Amplitudes are capped small (<= ~5.5% of sprite size) so warping reads
// as life, not rubber. When calibration is untrustworthy (full-frame
// opaque photo, degenerate bounds, inverted anchors) calibrateRig returns
// ok:false and the renderer falls back to the previous whole-image slices.
//
// Pure UMD, zero DOM. Hot path reuses caller-provided out objects/arrays.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.pseudoRig = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const CONFIG = Object.freeze({
    meshCols: 8,
    meshRows: 10,
    meshColsReduced: 6,
    meshRowsReduced: 8,
    // Hard cap on any vertex displacement, as a fraction of sprite size.
    maxDisp: 0.055,
    // Differential amplitudes (fraction of sprite size, before amp scale).
    headRotMax: 0.075,      // rad, extra head-only rotation at full tilt
    eyeShiftMax: 0.016,     // eye band translation at full gaze
    headShiftMax: 0.007,    // head band translation at full gaze
    earPerkLift: 0.020,
    chestAmp: 0.016,        // chest half-width expansion at breath peak
    tailWagMax: 0.026,
    limbSwingMax: 0.022,
    limbLiftMax: 0.018,
    armSwingMax: 0.018,
    pawLiftMax: 0.030,
    reducedAmp: 0.35,
    lazyAmp: 0.7
  });

  // Gait grading anchors: [speed px/s, leg-cycle Hz, bob grid-px,
  // limb amplitude factor, forward lean rad]. Real speeds in the engine:
  // idle stroll 66, follow amble 96, food chase 135, follow run 230.
  // Values interpolate smoothly (smoothstep) between anchors — tiers are
  // labels for humans, never a snap in the motion itself.
  const GAIT_ANCHORS = Object.freeze([
    Object.freeze([0, 0, 0, 0, 0]),
    Object.freeze([35, 1.05, 0.6, 0.42, 0.010]),
    Object.freeze([66, 1.5, 1.1, 0.68, 0.026]),
    Object.freeze([96, 1.85, 1.45, 0.85, 0.042]),
    Object.freeze([135, 2.3, 1.9, 1.0, 0.062]),
    Object.freeze([180, 2.75, 2.3, 1.12, 0.088]),
    Object.freeze([230, 3.2, 2.7, 1.26, 0.115]),
    Object.freeze([300, 3.55, 3.0, 1.36, 0.135])
  ]);

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function finite(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function smoothstep(t) {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }
  function gauss(dx, dy) {
    const d2 = dx * dx + dy * dy;
    return d2 >= 9 ? 0 : Math.exp(-d2 * 1.6);
  }

  function gaitTierName(speed) {
    if (speed < 12) return 'idle';
    if (speed < 50) return 'amble';
    if (speed < 82) return 'walk';
    if (speed < 115) return 'brisk';
    if (speed < 160) return 'trot';
    if (speed < 260) return 'run';
    return 'dash';
  }

  // Continuous gait parameters for a ground speed. `blend` is a 0..1
  // locomotion intensity used to crossfade walk cycles in/out.
  function gaitForSpeed(speed, opts, out) {
    const o = opts || {};
    const g = out || {};
    const s = clamp(Math.abs(finite(speed, 0)), 0, 340);
    let i = 0;
    while (i < GAIT_ANCHORS.length - 2 && s > GAIT_ANCHORS[i + 1][0]) i++;
    const a = GAIT_ANCHORS[i];
    const b = GAIT_ANCHORS[i + 1];
    const span = Math.max(1, b[0] - a[0]);
    const t = smoothstep((s - a[0]) / span);
    const lerp = (j) => a[j] + (b[j] - a[j]) * t;
    const reduced = Boolean(o.reducedMotion);
    const lazy = Boolean(o.lazy);
    g.speed = s;
    g.tier = gaitTierName(s);
    g.freqHz = lerp(1) * (reduced ? 0.7 : 1) * (lazy ? 0.85 : 1);
    g.bobPx = lerp(2) * (reduced ? 0.45 : 1) * (lazy ? 0.8 : 1);
    g.limbAmp = lerp(3) * (reduced ? 0.45 : 1) * (lazy ? 0.78 : 1);
    g.leanRad = lerp(4) * (reduced ? 0.5 : 1);
    g.blend = clamp(s / 66, 0, 1);
    return g;
  }

  // Calibrate soft regions from resolved anchors + content bounds.
  // anchors: sprite-anchors resolveAnchors output (normalized).
  // bounds: getContentBounds output (normalized, may carry headWidth).
  // Returns { ok:false, reason } when the landmarks cannot be trusted;
  // the caller must fall back to whole-image deformation.
  function calibrateRig(anchors, bounds) {
    if (!anchors || !bounds) return { ok: false, reason: 'missing-landmarks', confidence: 0 };
    const a = anchors;
    const b = bounds;
    const minX = finite(b.minX, 0.14);
    const maxX = finite(b.maxX, 0.86);
    const minY = finite(b.minY, 0.12);
    const maxY = finite(b.maxY, 0.94);
    const spanW = maxX - minX;
    const spanH = maxY - minY;
    if (!(spanW > 0.18) || !(spanH > 0.22)) {
      return { ok: false, reason: 'degenerate-bounds', confidence: 0 };
    }
    // A full-frame opaque rectangle (uncropped photo/JPEG) has no
    // silhouette to calibrate against: regions would be fiction.
    if (spanW > 0.965 && spanH > 0.965) {
      return { ok: false, reason: 'full-frame', confidence: 0 };
    }
    const headTopX = clamp(finite(a.headTopX, (minX + maxX) / 2), 0, 1);
    const headTopY = clamp(finite(a.headTopY, minY), 0, 1);
    const feetX = clamp(finite(a.feetX, (minX + maxX) / 2), 0, 1);
    const feetY = clamp(finite(a.feetY, maxY), 0, 1);
    const comX = clamp(finite(a.comX, (minX + maxX) / 2), 0, 1);
    const comY = clamp(finite(a.comY, (minY + maxY) / 2), 0, 1);
    const eyeX = clamp(finite(a.eyeX, headTopX), 0, 1);
    const eyeY = clamp(finite(a.eyeY, headTopY + spanH * 0.28), 0, 1);
    if (headTopY >= feetY - 0.1 || eyeY <= headTopY - 0.05 || eyeY >= feetY) {
      return { ok: false, reason: 'inverted-anchors', confidence: 0 };
    }

    const headWidth = clamp(finite(b.headWidth, spanW * 0.52), spanW * 0.24, spanW * 0.85);
    const neckX = headTopX * 0.55 + comX * 0.45;
    const neckY = clamp(eyeY + spanH * 0.17, eyeY + 0.03, Math.max(eyeY + 0.04, comY + spanH * 0.08));
    const headRx = clamp(headWidth * 0.55, 0.11, 0.34);
    const headRy = clamp((neckY - headTopY) * 0.78, 0.11, 0.30);
    const chestY = clamp(neckY + spanH * 0.15, neckY + 0.02, feetY - spanH * 0.18);
    // Tail lives on the flank opposite the head-mass skew when known,
    // otherwise the local left flank (behind a right-facing sprite).
    const facing = (a.facing === 1 || a.facing === -1) ? a.facing : null;
    const tailSide = facing ? -facing : -1;

    let confidence = 1;
    if (spanW > 0.92 || spanH > 0.94) confidence -= 0.25;
    if (Math.abs(comX - (minX + maxX) / 2) > spanW * 0.3) confidence -= 0.2;
    if (eyeY - headTopY < spanH * 0.08) confidence -= 0.2;
    confidence = clamp(confidence, 0, 1);
    if (confidence < 0.45) {
      return { ok: false, reason: 'low-confidence', confidence };
    }

    return {
      ok: true,
      confidence,
      spanW,
      spanH,
      minX, maxX, minY, maxY,
      headTopX, headTopY, feetX, feetY, comX, comY, eyeX, eyeY,
      neck: { x: neckX, y: neckY },
      head: { x: headTopX, y: (headTopY + eyeY) / 2 + spanH * 0.03, rx: headRx, ry: headRy },
      eye: { x: eyeX, y: eyeY, rx: clamp(headRx * 0.72, 0.09, 0.24), ry: clamp(spanH * 0.11, 0.06, 0.14) },
      earL: { x: headTopX - headRx * 0.8, y: headTopY + spanH * 0.045, rx: 0.11, ry: 0.10 },
      earR: { x: headTopX + headRx * 0.8, y: headTopY + spanH * 0.045, rx: 0.11, ry: 0.10 },
      chest: { x: comX, y: chestY, rx: clamp(spanW * 0.32, 0.13, 0.34), ry: clamp(spanH * 0.17, 0.09, 0.22) },
      tailSide,
      tailRoot: { x: comX + tailSide * spanW * 0.30, y: comY + spanH * 0.10 },
      tailTip: {
        x: tailSide < 0 ? minX + spanW * 0.05 : maxX - spanW * 0.05,
        y: comY + spanH * 0.15
      },
      armL: { x: comX - spanW * 0.35, y: chestY + spanH * 0.09, rx: 0.12, ry: clamp(spanH * 0.16, 0.09, 0.20) },
      armR: { x: comX + spanW * 0.35, y: chestY + spanH * 0.09, rx: 0.12, ry: clamp(spanH * 0.16, 0.09, 0.20) },
      legL: { x: feetX - spanW * 0.21, y: feetY - spanH * 0.075, rx: 0.13, ry: clamp(spanH * 0.13, 0.08, 0.18) },
      legR: { x: feetX + spanW * 0.21, y: feetY - spanH * 0.075, rx: 0.13, ry: clamp(spanH * 0.13, 0.08, 0.18) }
    };
  }

  function makeField() {
    return {
      amp: 1,
      headRot: 0, headShiftX: 0, headShiftY: 0,
      eyeShiftX: 0, eyeShiftY: 0,
      earLiftL: 0, earLiftR: 0, earShiftX: 0,
      chest: 0, tailWag: 0,
      legSwing: 0, armSwing: 0, pawLiftSide: 0, pawLift: 0,
      baseLean: 0, baseWobble: 0, belly: 0, squish: 0,
      energy: 0
    };
  }

  const TAIL_MOOD_WAG = Object.freeze({
    happy: Object.freeze([9, 0.020]),
    playful: Object.freeze([10, 0.022]),
    curious: Object.freeze([5, 0.012]),
    neutral: Object.freeze([4.2, 0.008]),
    sleepy: Object.freeze([2, 0.004]),
    tucked: Object.freeze([3, 0.003])
  });

  // Pose -> field controls, in sprite-local space. opts.localFlip is the
  // renderer's total horizontal flip (+1/-1): screen-space pose signs
  // (gaze/headTilt/pawSide) are converted so regions move the way the
  // viewer sees, whichever way the sprite is mirrored.
  function computeField(pose, opts, out) {
    const f = out || makeField();
    const o = opts || {};
    const p = pose || {};
    const flip = o.localFlip === -1 ? -1 : 1;
    const amp = (o.reducedMotion ? CONFIG.reducedAmp : 1) * (o.lazy ? CONFIG.lazyAmp : 1);
    const t = finite(o.animTime, 0);
    const stateKey = typeof o.stateKey === 'string' ? o.stateKey : 'idle';
    const awake = p.napPhase !== 'sleeping' && p.napPhase !== 'entering';
    const lifted = clamp(finite(p.lifted, 0), 0, 1);

    const gazeX = awake && !lifted ? clamp(finite(p.gazeX, 0), -1, 1) : 0;
    const gazeY = awake && !lifted ? clamp(finite(p.gazeY, 0), -1, 1) : 0;
    const headTilt = awake && !lifted ? clamp(finite(p.headTilt, 0), -2, 2) / 2 : 0;

    f.amp = amp;
    f.headRot = headTilt * CONFIG.headRotMax * amp * flip;
    f.headShiftX = gazeX * CONFIG.headShiftMax * amp * flip;
    f.headShiftY = gazeY * CONFIG.headShiftMax * 0.7 * amp;
    f.eyeShiftX = gazeX * CONFIG.eyeShiftMax * amp * flip;
    f.eyeShiftY = gazeY * CONFIG.eyeShiftMax * 0.75 * amp;

    const earPerk = clamp(finite(p.earPerk, 0), 0, 1);
    // earLagY is a signed offset (negative = lifted), perk always lifts.
    f.earLiftL = (-earPerk * CONFIG.earPerkLift + clamp(finite(p.earLagYL, 0), -1.2, 1.2) * 0.007) * amp;
    f.earLiftR = (-earPerk * CONFIG.earPerkLift + clamp(finite(p.earLagYR, 0), -1.2, 1.2) * 0.007) * amp;
    f.earShiftX = clamp(finite(p.earLagX, 0), -1.2, 1.2) * 0.005 * amp * flip;

    // Breathing chest: pose.breath is 0..1 from secondary-motion. Nap
    // breathing is slower/deeper there already; keep the same channel.
    const breath = clamp(finite(p.breath, 0.5), 0, 1);
    const breathDepth = stateKey === 'nap' || !awake ? 1.25 : 1;
    f.chest = (breath - 0.5) * 2 * CONFIG.chestAmp * breathDepth * amp;

    // Tail: spring-chain tip when present, mood wag as the fallback.
    const tailSeg = finite(p.tailSeg2Y, 0);
    if (Math.abs(tailSeg) > 0.01) {
      f.tailWag = clamp(tailSeg, -4, 4) * 0.0065 * amp;
    } else {
      const mood = TAIL_MOOD_WAG[p.tailMood] || TAIL_MOOD_WAG.neutral;
      f.tailWag = Math.sin(t * mood[0]) * mood[1] * amp;
    }
    f.tailWag += clamp(finite(p.tailTipHook, 0), -2, 2) * -0.004 * amp;
    f.tailWag = clamp(f.tailWag, -CONFIG.tailWagMax, CONFIG.tailWagMax);

    // Limbs: director gait phase when available, fixed walk cycle as
    // fallback for standalone rendering (thumbnails / stage demos).
    const gaitAmp = clamp(finite(p.gaitAmp, 0), 0, 1.4);
    if (gaitAmp > 0.01 && Number.isFinite(p.gaitPhase)) {
      f.legSwing = Math.sin(p.gaitPhase * Math.PI * 2) * gaitAmp;
    } else if (stateKey === 'walk') {
      f.legSwing = Math.sin(t * 8.5) * 0.68;
    } else {
      f.legSwing = 0;
    }
    f.legSwing *= amp;
    f.armSwing = -f.legSwing;

    const pawTap = clamp(finite(p.pawTap, 0), 0, 1);
    f.pawLift = pawTap * CONFIG.pawLiftMax * amp;
    f.pawLiftSide = (p.pawSide === -1 ? -1 : 1) * flip;

    // Whole-body base deformation (replaces the old slice formulas so the
    // mesh is a superset, not a second competing warp).
    const drawW = Math.max(1, finite(o.drawW, 160));
    f.baseLean = finite(o.baseLeanPx, 0) / drawW;
    f.baseWobble = finite(o.baseWobblePx, 0) / drawW;
    f.belly = clamp(finite(o.bellyBulge, 0), -0.08, 0.16);
    f.squish = clamp(finite(o.headSquish, 0), 0, 0.34);

    f.energy =
      Math.abs(f.headRot) * 2 + Math.abs(f.eyeShiftX) + Math.abs(f.eyeShiftY) +
      Math.abs(f.earLiftL) + Math.abs(f.earLiftR) + Math.abs(f.chest) +
      Math.abs(f.tailWag) + Math.abs(f.legSwing) * 0.02 +
      Math.abs(f.pawLift) + Math.abs(f.baseLean) + Math.abs(f.baseWobble) +
      Math.abs(f.belly) * 0.4 + Math.abs(f.squish) * 0.4;
    return f;
  }

  // Displacement (normalized sprite units) at normalized point (u, v).
  function displacePoint(u, v, rig, field, out) {
    const d = out || { dx: 0, dy: 0 };
    if (!rig || !rig.ok || !field) { d.dx = 0; d.dy = 0; return d; }

    // Base jelly (feet-anchored, same shape language as drawSlicedSprite).
    const heightU = clamp((rig.feetY - v) / Math.max(0.15, rig.spanH), 0, 1);
    let dx = field.baseLean * heightU * heightU +
      field.baseWobble * Math.sin(heightU * Math.PI) +
      (u - 0.5) * field.belly * Math.sin(heightU * Math.PI) +
      (u - 0.5) * field.squish * 0.14 * heightU;
    let dy = field.squish * 0.16 * heightU * heightU;

    // Regional differential, pinned near the feet anchor so the pet does
    // not float or skate while limbs/tail move.
    let rx = 0;
    let ry = 0;

    const wHead = gauss((u - rig.head.x) / rig.head.rx, (v - rig.head.y) / rig.head.ry);
    if (wHead > 0.001) {
      // Small-angle rotation about the neck pivot, weighted by head mass.
      rx += wHead * (-(v - rig.neck.y) * field.headRot + field.headShiftX);
      ry += wHead * ((u - rig.neck.x) * field.headRot + field.headShiftY);
    }
    const wEye = gauss((u - rig.eye.x) / rig.eye.rx, (v - rig.eye.y) / rig.eye.ry);
    if (wEye > 0.001) {
      rx += wEye * field.eyeShiftX;
      ry += wEye * field.eyeShiftY;
    }
    const wEarL = gauss((u - rig.earL.x) / rig.earL.rx, (v - rig.earL.y) / rig.earL.ry);
    if (wEarL > 0.001) { rx += wEarL * field.earShiftX; ry += wEarL * field.earLiftL; }
    const wEarR = gauss((u - rig.earR.x) / rig.earR.rx, (v - rig.earR.y) / rig.earR.ry);
    if (wEarR > 0.001) { rx += wEarR * field.earShiftX; ry += wEarR * field.earLiftR; }

    const wChest = gauss((u - rig.chest.x) / rig.chest.rx, (v - rig.chest.y) / rig.chest.ry);
    if (wChest > 0.001 && field.chest !== 0) {
      const side = clamp((u - rig.chest.x) / rig.chest.rx, -1, 1);
      rx += wChest * side * field.chest;
      ry -= wChest * field.chest * 0.35;
    }

    if (field.tailWag !== 0) {
      // Normalized by root->tip distance so the tip moves most.
      const lateral = clamp(
        (rig.tailSide * (u - rig.tailRoot.x)) / Math.max(0.05, rig.spanW * 0.17), 0, 1);
      const band = gauss(0, (v - rig.tailTip.y) / (rig.spanH * 0.30));
      const wTail = lateral * lateral * band;
      ry += wTail * field.tailWag;
      rx += wTail * field.tailWag * 0.35 * rig.tailSide;
    }

    if (field.legSwing !== 0) {
      const wLegL = gauss((u - rig.legL.x) / rig.legL.rx, (v - rig.legL.y) / rig.legL.ry);
      const wLegR = gauss((u - rig.legR.x) / rig.legR.rx, (v - rig.legR.y) / rig.legR.ry);
      const swing = field.legSwing;
      rx += wLegL * swing * CONFIG.limbSwingMax;
      ry -= wLegL * Math.max(0, swing) * CONFIG.limbLiftMax;
      rx -= wLegR * swing * CONFIG.limbSwingMax;
      ry -= wLegR * Math.max(0, -swing) * CONFIG.limbLiftMax;
      const wArmL = gauss((u - rig.armL.x) / rig.armL.rx, (v - rig.armL.y) / rig.armL.ry);
      const wArmR = gauss((u - rig.armR.x) / rig.armR.rx, (v - rig.armR.y) / rig.armR.ry);
      rx += wArmL * field.armSwing * CONFIG.armSwingMax;
      rx -= wArmR * field.armSwing * CONFIG.armSwingMax;
    }

    if (field.pawLift > 0) {
      const arm = field.pawLiftSide < 0 ? rig.armL : rig.armR;
      const wArm = gauss((u - arm.x) / arm.rx, (v - arm.y) / arm.ry);
      ry -= wArm * field.pawLift;
      rx += wArm * field.pawLift * 0.3 * field.pawLiftSide;
    }

    const wPin = gauss((u - rig.feetX) / 0.10, (v - rig.feetY) / 0.07);
    const pin = 1 - 0.72 * wPin;
    dx += rx * pin;
    dy += ry * pin;

    d.dx = clamp(dx, -CONFIG.maxDisp, CONFIG.maxDisp);
    d.dy = clamp(dy, -CONFIG.maxDisp, CONFIG.maxDisp);
    return d;
  }

  // Fill a shared-vertex grid: (cols+1)*(rows+1) displaced normalized
  // points, row-major, into a caller-owned Float32Array (or plain array).
  function meshVertices(rig, field, cols, rows, out) {
    const c = Math.max(1, Math.floor(cols) || CONFIG.meshCols);
    const r = Math.max(1, Math.floor(rows) || CONFIG.meshRows);
    const verts = out || new Float32Array((c + 1) * (r + 1) * 2);
    const d = { dx: 0, dy: 0 };
    let k = 0;
    for (let j = 0; j <= r; j++) {
      const v = j / r;
      for (let i = 0; i <= c; i++) {
        const u = i / c;
        displacePoint(u, v, rig, field, d);
        verts[k++] = u + d.dx;
        verts[k++] = v + d.dy;
      }
    }
    return verts;
  }

  // Affine mapping the unit square onto a quad's first three corners
  // (p11 is implied). Returns null for a degenerate quad so the renderer
  // can fall back instead of smearing.
  function affineFromQuad(p00x, p00y, p10x, p10y, p01x, p01y, out) {
    const a = p10x - p00x;
    const b = p10y - p00y;
    const c = p01x - p00x;
    const dd = p01y - p00y;
    const det = a * dd - b * c;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-6) return null;
    const m = out || {};
    m.a = a; m.b = b; m.c = c; m.d = dd; m.e = p00x; m.f = p00y; m.det = det;
    return m;
  }


  // Ground-speed tracker for gait grading: smoothed per-frame
  // displacement, teleport-guarded (summon/resize jumps are not gait).
  function createSpeedTracker() {
    let prevX = null;
    let smooth = 0;
    return {
      sample(x, dt) {
        if (prevX !== null && dt > 0.0005 && Number.isFinite(x)) {
          const frameDx = Math.abs(x - prevX);
          if (frameDx > 90) smooth = 0;
          else smooth += (Math.min(frameDx / dt, 420) - smooth) * 0.45;
        }
        if (Number.isFinite(x)) prevX = x;
        return smooth;
      },
      reset() { prevX = null; smooth = 0; },
      get speed() { return smooth; }
    };
  }

  // Calibration cache (landmarks rounded so bounds jitter cannot thrash;
  // failures cached too — they mean slice fallback).
  const rigCache = new Map();
  function calibrateCached(id, anchors, bounds) {
    if (!bounds || !anchors) return null;
    const r3 = (v) => Math.round((Number(v) || 0) * 1000);
    const key = id + '|' + r3(bounds.minX) + ',' + r3(bounds.maxX) + ',' +
      r3(bounds.minY) + ',' + r3(bounds.maxY) + ',' + r3(bounds.headWidth) + '|' +
      r3(anchors.headTopX) + ',' + r3(anchors.headTopY) + ',' + r3(anchors.eyeX) + ',' +
      r3(anchors.eyeY) + ',' + r3(anchors.feetX) + ',' + r3(anchors.feetY) + ',' +
      r3(anchors.comX) + ',' + r3(anchors.comY) + '|' + anchors.facing;
    let rig = rigCache.get(key);
    if (!rig) {
      rig = calibrateRig(anchors, bounds);
      rigCache.set(key, rig);
      while (rigCache.size > 24) rigCache.delete(rigCache.keys().next().value);
    }
    return rig;
  }
  function evictRig(id) {
    const prefix = id + '|';
    for (const k of Array.from(rigCache.keys())) {
      if (k.startsWith(prefix)) rigCache.delete(k);
    }
  }

  // Mesh warp renderer: shared-vertex grid, each cell affine-mapped from
  // its source sub-rect with an expanded margin overlapping neighbours.
  // All affines validate before anything draws; a degenerate cell
  // returns false and the caller falls back to sliced rendering.
  const meshVerts = new Float32Array(9 * 11 * 2);
  const meshAffines = new Float32Array(8 * 10 * 6);
  function drawMeshSprite(ctx, src, sx, sy, fw, fh, destX, destY, drawW, drawH, rig, field, reducedMotion) {
    if (!ctx || !rig || !rig.ok || !field) return false;
    const cols = reducedMotion ? CONFIG.meshColsReduced : CONFIG.meshCols;
    const rows = reducedMotion ? CONFIG.meshRowsReduced : CONFIG.meshRows;
    const verts = meshVertices(rig, field, cols, rows, meshVerts);
    const stride = cols + 1;
    const px = (i, j) => destX + verts[(j * stride + i) * 2] * drawW;
    const py = (i, j) => destY + verts[(j * stride + i) * 2 + 1] * drawH;
    const m = { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0, det: 0 };
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        if (!affineFromQuad(px(i, j), py(i, j), px(i + 1, j), py(i + 1, j),
          px(i, j + 1), py(i, j + 1), m)) return false;
        const k = (j * cols + i) * 6;
        meshAffines[k] = m.a; meshAffines[k + 1] = m.b;
        meshAffines[k + 2] = m.c; meshAffines[k + 3] = m.d;
        meshAffines[k + 4] = m.e; meshAffines[k + 5] = m.f;
      }
    }
    const cellSrcW = fw / cols;
    const cellSrcH = fh / rows;
    // No per-cell clip: the expanded source margin overlaps neighbours
    // with approximately-correct pixels, which covers seams at a
    // fraction of the cost (clip was ~half the software-render time).
    const margin = 0.02;
    // Compose base*cell matrices manually: no per-cell save/restore.
    // Without getTransform we cannot compose safely: bail to slices.
    if (typeof ctx.getTransform !== 'function' ||
        typeof ctx.setTransform !== 'function') return false;
    const base = ctx.getTransform();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = (j * cols + i) * 6;
        const ca = meshAffines[k], cb = meshAffines[k + 1];
        const cc = meshAffines[k + 2], cd = meshAffines[k + 3];
        const ce = meshAffines[k + 4], cf = meshAffines[k + 5];
        ctx.setTransform(
          base.a * ca + base.c * cb,
          base.b * ca + base.d * cb,
          base.a * cc + base.c * cd,
          base.b * cc + base.d * cd,
          base.a * ce + base.c * cf + base.e,
          base.b * ce + base.d * cf + base.f);
        ctx.drawImage(src,
          sx + i * cellSrcW - margin * cellSrcW,
          sy + j * cellSrcH - margin * cellSrcH,
          cellSrcW * (1 + margin * 2), cellSrcH * (1 + margin * 2),
          -margin, -margin, 1 + margin * 2, 1 + margin * 2);
      }
    }
    ctx.setTransform(base.a, base.b, base.c, base.d, base.e, base.f);
    return true;
  }

  const rigFieldScratch = makeField();
  const rigDispScratch = { dx: 0, dy: 0 };
  const rigOptsScratch = { animTime: 0, stateKey: 'idle', reducedMotion: false,
    lazy: false, localFlip: 1, drawW: 160, baseLeanPx: 0, baseWobblePx: 0,
    bellyBulge: 0, headSquish: 0 };
  // One-call rigged draw for the sprite renderer. Returns true when the
  // mesh was drawn; out.headLeanPx / out.eyeLeanPx then carry the warped
  // head/eye displacement so accessories and overlays stay glued.
  function drawRigged(ctx, src, sx, sy, fw, fh, destX, destY, drawW, drawH,
    charId, bounds, anchors, pose, animTime, stateKey, reducedMotion,
    localFlip, baseLeanPx, baseWobblePx, bellyBulge, headSquish, out) {
    const rig = calibrateCached(charId, anchors, bounds);
    if (!rig || !rig.ok) return false;
    Object.assign(rigOptsScratch, { animTime, stateKey, reducedMotion,
      localFlip, drawW, baseLeanPx, baseWobblePx, bellyBulge, headSquish });
    computeField(pose, rigOptsScratch, rigFieldScratch);
    if (rigFieldScratch.energy <= 0.0025) return false;
    const drew = drawMeshSprite(ctx, src, sx, sy, fw, fh, destX, destY,
      drawW, drawH, rig, rigFieldScratch, reducedMotion);
    if (drew && out) {
      displacePoint(anchors.headTopX, anchors.headTopY, rig, rigFieldScratch, rigDispScratch);
      out.headLeanPx = rigDispScratch.dx * drawW;
      displacePoint(anchors.eyeX, anchors.eyeY, rig, rigFieldScratch, rigDispScratch);
      out.eyeLeanPx = rigDispScratch.dx * drawW;
    }
    return drew;
  }


  // Walk frame step from integrated gait phase; -1 = use authored fps.
  function gaitFrameStep(pose, stateKey, frameCount) {
    if (stateKey !== 'walk' || !pose || !Number.isFinite(pose.gaitPhase) ||
        (Number(pose.gaitBlend) || 0) <= 0.05 || !(frameCount > 0)) return -1;
    const phase = ((pose.gaitPhase % 1) + 1) % 1;
    return Math.floor(phase * frameCount) % frameCount;
  }


  // Walk-cycle parameters for single-PNG presets (angle/amp/lean).
  function gaitCycle(pose, drawW, out) {
    const g = out || {};
    g.has = Boolean(pose && Number.isFinite(pose.gaitPhase) &&
      (Number(pose.gaitBlend) || 0) > 0.05);
    g.angle = g.has ? pose.gaitPhase * Math.PI * 2 : null;
    g.ampScale = g.has ? clamp((Number(pose.gaitAmp) || 0.68) / 0.68, 0.55, 1.6) : 1;
    g.leanPx = g.has ? (Number(pose.gaitLean) || 0) * Math.max(1, finite(drawW, 160)) * 0.55 : 0;
    return g;
  }

  return {
    CONFIG,
    GAIT_ANCHORS,
    gaitForSpeed,
    gaitTierName,
    calibrateRig,
    makeField,
    computeField,
    displacePoint,
    meshVertices,
    affineFromQuad,
    createSpeedTracker,
    calibrateCached,
    evictRig,
    drawMeshSprite,
    drawRigged,
    gaitFrameStep,
    gaitCycle
  };
});
