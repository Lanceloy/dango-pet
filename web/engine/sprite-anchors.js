(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.spriteAnchors = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const MAX_VERTICAL_STRETCH = 1.25;
  const MAX_VERTICAL_STRETCH_REDUCED = 1.15;
  const MIN_VERTICAL_STRETCH = 0.68;
  const MIN_HORIZONTAL_SCALE = 0.72;
  const MAX_HORIZONTAL_SCALE = 1.32;

  const DEFAULT_ANCHORS = Object.freeze({
    headTop: Object.freeze({ x: 0.5, y: 0.14 }),
    feet: Object.freeze({ x: 0.5, y: 0.94 }),
    centerOfMass: Object.freeze({ x: 0.5, y: 0.54 }),
    eyeApprox: Object.freeze({ x: 0.5, y: 0.34 }),
    facing: null
  });

  // Complete mapping of Batch 1-3 actions to single-image & multi-frame expressions
  const SINGLE_IMAGE_ACTION_MAP = Object.freeze({
    gaze: Object.freeze({
      id: 'single-gaze-lean',
      batch: 1,
      poseFields: ['gazeX', 'gazeY', 'headTilt'],
      overlay: '',
      multiFrame: 'supported'
    }),
    'poke-tap': Object.freeze({
      id: 'single-paw-tap-press',
      batch: 1,
      poseFields: ['pawTap', 'pawSide'],
      overlay: 'paw-impact',
      multiFrame: 'supported'
    }),
    annoyed: Object.freeze({
      id: 'single-annoyed-sweat-shake',
      batch: 1,
      poseFields: ['annoyed'],
      overlay: 'sweat',
      multiFrame: 'supported'
    }),
    lifted: Object.freeze({
      id: 'single-lifted-scruff-stretch',
      batch: 1,
      poseFields: ['lifted', 'squashHint'],
      overlay: '',
      multiFrame: 'supported'
    }),
    'pomodoro-done': Object.freeze({
      id: 'single-pomodoro-hop-cheer',
      batch: 2,
      poseFields: ['reaction', 'reactionPhase', 'reactionBeat', 'squashHint'],
      overlay: 'pomodoro-done',
      multiFrame: 'supported'
    }),
    'water-remind': Object.freeze({
      id: 'single-water-cup-nod',
      batch: 2,
      poseFields: ['reaction', 'reactionPhase', 'reactionBeat'],
      overlay: 'water-remind',
      multiFrame: 'supported'
    }),
    'water-done': Object.freeze({
      id: 'single-water-done-nod',
      batch: 2,
      poseFields: ['reaction', 'reactionPhase', 'reactionBeat'],
      overlay: 'water-done',
      multiFrame: 'supported'
    }),
    'todo-done': Object.freeze({
      id: 'single-todo-hop-check',
      batch: 2,
      poseFields: ['reaction', 'reactionPhase', 'reactionBeat', 'squashHint'],
      overlay: 'todo-done',
      multiFrame: 'supported'
    }),
    loading: Object.freeze({
      id: 'single-loading-spinner',
      batch: 2,
      poseFields: ['reaction', 'reactionPhase', 'headTilt'],
      overlay: 'loading',
      multiFrame: 'supported'
    }),
    'idle:sky': Object.freeze({
      id: 'single-idle-sky-lean',
      batch: 2,
      poseFields: ['idleVariant', 'idlePhase', 'idleBeat', 'gazeY', 'headTilt'],
      overlay: 'sky',
      multiFrame: 'supported-lazy-0.65x'
    }),
    'idle:scratch': Object.freeze({
      id: 'single-idle-scratch-wobble',
      batch: 2,
      poseFields: ['idleVariant', 'idlePhase', 'idleBeat'],
      overlay: 'scratch',
      multiFrame: 'supported-lazy-0.65x'
    }),
    'idle:yawn': Object.freeze({
      id: 'single-idle-yawn-stretch',
      batch: 2,
      poseFields: ['idleVariant', 'idlePhase', 'idleBeat', 'squashHint'],
      overlay: 'yawn',
      multiFrame: 'supported-lazy-nap-row'
    }),
    'idle:tailPlay': Object.freeze({
      id: 'single-idle-tailplay-wiggle',
      batch: 2,
      poseFields: ['idleVariant', 'idlePhase', 'idleBeat', 'gazeX'],
      overlay: 'tailPlay',
      multiFrame: 'supported-lazy-nap-row'
    }),
    'idle:countStars': Object.freeze({
      id: 'single-idle-countstars-twinkle',
      batch: 2,
      poseFields: ['idleVariant', 'idlePhase', 'idleBeat', 'gazeX', 'gazeY'],
      overlay: 'countStars',
      multiFrame: 'supported-lazy-0.65x'
    }),
    'nap:entering': Object.freeze({
      id: 'single-nap-entering-flatten',
      batch: 2,
      poseFields: ['napPhase', 'napProgress'],
      overlay: 'nap-entering',
      multiFrame: 'supported'
    }),
    'nap:sleeping': Object.freeze({
      id: 'single-nap-sleeping-breath',
      batch: 2,
      poseFields: ['napPhase', 'napProgress'],
      overlay: 'nap-sleeping',
      multiFrame: 'supported-nap-row'
    }),
    'nap:waking': Object.freeze({
      id: 'single-nap-waking-stretch',
      batch: 2,
      poseFields: ['napPhase', 'napProgress', 'squashHint'],
      overlay: '',
      multiFrame: 'supported'
    }),
    dodge: Object.freeze({
      id: 'single-dodge-arc-lean',
      batch: 3,
      poseFields: ['reaction', 'dodgeArc', 'squashHint'],
      overlay: 'dodge',
      multiFrame: 'supported'
    }),
    stare: Object.freeze({
      id: 'single-stare-curious-tilt',
      batch: 3,
      poseFields: ['starePhase', 'headTilt', 'earPerk'],
      overlay: 'stare-perk',
      multiFrame: 'supported'
    }),
    'hourly-chime': Object.freeze({
      id: 'single-hourly-chime-bell',
      batch: 3,
      poseFields: ['reaction', 'reactionPhase', 'reactionBeat'],
      overlay: 'hourly-chime',
      multiFrame: 'supported'
    }),
    'volume-change': Object.freeze({
      id: 'single-volume-perk-sound',
      batch: 3,
      poseFields: ['reaction', 'reactionPhase', 'reactionBeat', 'earPerk', 'mouthOpen'],
      overlay: 'volume-change',
      multiFrame: 'supported'
    }),
    'paw-pat': Object.freeze({
      id: 'single-paw-pat-lean',
      batch: 3,
      poseFields: ['reaction', 'reactionPhase', 'reactionBeat', 'patDir'],
      overlay: 'paw-pat',
      multiFrame: 'supported'
    })
  });

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function quantizeNorm(v) {
    if (!Number.isFinite(v)) return 0.5;
    const c = clamp(v, 0, 1);
    const q = Math.round(c * 1000) / 1000;
    return q === 0 ? 0 : q;
  }

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function cloneDefaultAnchors() {
    return {
      headTop: { x: DEFAULT_ANCHORS.headTop.x, y: DEFAULT_ANCHORS.headTop.y },
      feet: { x: DEFAULT_ANCHORS.feet.x, y: DEFAULT_ANCHORS.feet.y },
      centerOfMass: { x: DEFAULT_ANCHORS.centerOfMass.x, y: DEFAULT_ANCHORS.centerOfMass.y },
      eyeApprox: { x: DEFAULT_ANCHORS.eyeApprox.x, y: DEFAULT_ANCHORS.eyeApprox.y },
      facing: null
    };
  }

  // Local-only alpha/RGBA mask anchor estimator (no network, pure & deterministic).
  // Accepts either 1-channel alpha array (length >= w*h) or 4-channel RGBA (length >= w*h*4).
  function estimateAnchorsFromAlpha(data, width, height, opts) {
    const w = Math.floor(Number(width));
    const h = Math.floor(Number(height));
    if (!data || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return cloneDefaultAnchors();
    }
    const totalPixels = w * h;
    const len = data.length;
    if (!Number.isFinite(len) || len < totalPixels) {
      return cloneDefaultAnchors();
    }
    const isRgba = len >= totalPixels * 4;
    const threshold = (opts && Number.isFinite(opts.alphaThreshold)) ? opts.alphaThreshold : 28;

    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    let opaqueCount = 0;
    let sumW = 0;
    let sumX = 0;
    let sumY = 0;

    for (let y = 0; y < h; y++) {
      const rowBase = y * w;
      for (let x = 0; x < w; x++) {
        const p = rowBase + x;
        const a = isRgba ? data[p * 4 + 3] : data[p];
        if (a > threshold) {
          const wt = a > 255 ? 1 : (a / 255);
          opaqueCount++;
          sumW += wt;
          sumX += (x + 0.5) * wt;
          sumY += (y + 0.5) * wt;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (opaqueCount === 0 || sumW <= 0 || maxX < minX || maxY < minY) {
      return cloneDefaultAnchors();
    }

    const comX = (sumX / sumW) / w;
    const comY = (sumY / sumW) / h;

    // Nearly full-frame solid opaque image (e.g. uncropped JPEG): return clean centered defaults
    if (opaqueCount >= totalPixels * 0.985) {
      return {
        headTop: { x: quantizeNorm(comX), y: quantizeNorm(0.06) },
        feet: { x: quantizeNorm(comX), y: quantizeNorm(0.96) },
        centerOfMass: { x: quantizeNorm(comX), y: quantizeNorm(comY) },
        eyeApprox: { x: quantizeNorm(comX), y: quantizeNorm(0.30) },
        facing: null
      };
    }

    const bodyW = Math.max(1, maxX - minX + 1);
    const bodyH = Math.max(1, maxY - minY + 1);

    // Upper band (head region) & lower band (feet region) weighted centroids
    const headBandEnd = Math.min(maxY, minY + Math.max(0, Math.floor(bodyH * 0.24)));
    const feetBandStart = Math.max(minY, maxY - Math.max(0, Math.floor(bodyH * 0.18)));
    const upperFacingEnd = Math.min(maxY, minY + Math.max(0, Math.floor(bodyH * 0.45)));
    const eyeBandStart = Math.min(maxY, minY + Math.floor(bodyH * 0.18));
    const eyeBandEnd = Math.min(maxY, minY + Math.ceil(bodyH * 0.48));

    let headSumW = 0, headSumX = 0;
    let feetSumW = 0, feetSumX = 0;
    let upperSumW = 0, upperSumX = 0;
    let eyeSumW = 0, eyeSumX = 0;

    for (let y = minY; y <= maxY; y++) {
      const inHead = y <= headBandEnd;
      const inFeet = y >= feetBandStart;
      const inUpper = y <= upperFacingEnd;
      const inEye = y >= eyeBandStart && y <= eyeBandEnd;
      if (!inHead && !inFeet && !inUpper && !inEye) continue;
      const rowBase = y * w;
      for (let x = minX; x <= maxX; x++) {
        const p = rowBase + x;
        const a = isRgba ? data[p * 4 + 3] : data[p];
        if (a <= threshold) continue;
        const wt = a > 255 ? 1 : (a / 255);
        const cx = x + 0.5;
        if (inHead) { headSumW += wt; headSumX += cx * wt; }
        if (inFeet) { feetSumW += wt; feetSumX += cx * wt; }
        if (inUpper) { upperSumW += wt; upperSumX += cx * wt; }
        if (inEye) { eyeSumW += wt; eyeSumX += cx * wt; }
      }
    }

    const headCenterPx = headSumW > 0 ? (headSumX / headSumW) : (comX * w);
    const feetCenterPx = feetSumW > 0 ? (feetSumX / feetSumW) : (comX * w);
    const eyeCenterPx = eyeSumW > 0 ? (eyeSumX / eyeSumW) : headCenterPx;

    // Crown Y along a central vertical strip around headCenterPx (avoids tall side ears/antennas skewing crown)
    const stripHalf = Math.max(1, Math.round(bodyW * 0.12));
    const stripLo = Math.max(minX, Math.floor(headCenterPx - stripHalf));
    const stripHi = Math.min(maxX, Math.ceil(headCenterPx + stripHalf));
    let crownY = minY;
    let foundCrown = false;
    for (let y = minY; y <= maxY && !foundCrown; y++) {
      const rowBase = y * w;
      for (let x = stripLo; x <= stripHi; x++) {
        const p = rowBase + x;
        const a = isRgba ? data[p * 4 + 3] : data[p];
        if (a > threshold) {
          crownY = y;
          foundCrown = true;
          break;
        }
      }
    }

    const headTopY = crownY / h;
    const feetY = (maxY + 1) / h;
    const eyeY = clamp(headTopY + (feetY - headTopY) * 0.28, headTopY, feetY);

    // Facing hint from horizontal asymmetry of upper mass relative to body bbox midpoint
    let facing = null;
    if (upperSumW > 0 && bodyW >= 4 && bodyH >= 4) {
      const upperComPx = upperSumX / upperSumW;
      const bboxMidPx = (minX + maxX + 1) * 0.5;
      const skew = (upperComPx - bboxMidPx) / bodyW;
      if (Math.abs(skew) >= 0.08) {
        facing = skew > 0 ? 1 : -1;
      }
    }

    return {
      headTop: { x: quantizeNorm(headCenterPx / w), y: quantizeNorm(headTopY) },
      feet: { x: quantizeNorm(feetCenterPx / w), y: quantizeNorm(feetY) },
      centerOfMass: { x: quantizeNorm(comX), y: quantizeNorm(comY) },
      eyeApprox: { x: quantizeNorm(eyeCenterPx / w), y: quantizeNorm(eyeY) },
      facing
    };
  }

  function sanitizePoint(pt) {
    if (!isPlainObject(pt)) return null;
    if (typeof pt.x !== 'number' || typeof pt.y !== 'number') return null;
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return null;
    return {
      x: quantizeNorm(pt.x),
      y: quantizeNorm(pt.y)
    };
  }

  // Strict anchor sanitizer for persistence & import pack round-trip.
  // Clamps finite coordinates to [0,1], drops malformed entries, returns undefined if unusable.
  function sanitizeAnchors(raw) {
    if (!isPlainObject(raw)) return undefined;
    const headTop = sanitizePoint(raw.headTop);
    const feet = sanitizePoint(raw.feet);
    const centerOfMass = sanitizePoint(raw.centerOfMass);
    const eyeApprox = sanitizePoint(raw.eyeApprox);

    if (!headTop && !feet && !centerOfMass) {
      return undefined;
    }
    // Reject inverted head/feet anchors
    if (headTop && feet && headTop.y > feet.y) {
      return undefined;
    }

    const out = {};
    if (headTop) out.headTop = headTop;
    if (feet) out.feet = feet;
    if (centerOfMass) out.centerOfMass = centerOfMass;
    if (eyeApprox) out.eyeApprox = eyeApprox;

    if (raw.facing === -1 || raw.facing === 0 || raw.facing === 1) {
      out.facing = raw.facing;
    } else {
      out.facing = null;
    }
    return out;
  }

  // Zero-allocation resolver: charDef.anchors -> getContentBounds fallback -> defaults
  function resolveAnchors(charDef, bounds, out) {
    const target = out || {
      headTopX: 0.5, headTopY: 0.14,
      feetX: 0.5, feetY: 0.94,
      comX: 0.5, comY: 0.54,
      eyeX: 0.5, eyeY: 0.34,
      facing: null
    };
    const a = (charDef && isPlainObject(charDef.anchors)) ? charDef.anchors : null;
    const b = bounds || null;

    const bMinX = (b && Number.isFinite(b.minX)) ? b.minX : 0.14;
    const bMaxX = (b && Number.isFinite(b.maxX)) ? b.maxX : 0.86;
    const bMinY = (b && Number.isFinite(b.minY)) ? b.minY : 0.12;
    const bMaxY = (b && Number.isFinite(b.maxY)) ? b.maxY : 0.94;
    const bMidX = (bMinX + bMaxX) * 0.5;
    const bMidY = (bMinY + bMaxY) * 0.5;
    const bHeadX = (b && Number.isFinite(b.headCenterX)) ? b.headCenterX : bMidX;
    const bHeadY = (b && Number.isFinite(b.headCrownY)) ? b.headCrownY : bMinY;
    const bEyeX = (b && Number.isFinite(b.eyeCenterX)) ? b.eyeCenterX : bHeadX;
    const bEyeY = (b && Number.isFinite(b.estEyeY)) ? b.estEyeY : (bHeadY + (bMaxY - bHeadY) * 0.28);

    const aHead = a && isPlainObject(a.headTop) && Number.isFinite(a.headTop.x) && Number.isFinite(a.headTop.y) ? a.headTop : null;
    const aFeet = a && isPlainObject(a.feet) && Number.isFinite(a.feet.x) && Number.isFinite(a.feet.y) ? a.feet : null;
    const aCom = a && isPlainObject(a.centerOfMass) && Number.isFinite(a.centerOfMass.x) && Number.isFinite(a.centerOfMass.y) ? a.centerOfMass : null;
    const aEye = a && isPlainObject(a.eyeApprox) && Number.isFinite(a.eyeApprox.x) && Number.isFinite(a.eyeApprox.y) ? a.eyeApprox : null;

    target.headTopX = clamp(aHead ? aHead.x : bHeadX, 0, 1);
    target.headTopY = clamp(aHead ? aHead.y : bHeadY, 0, 1);
    target.feetX = clamp(aFeet ? aFeet.x : bMidX, 0, 1);
    target.feetY = clamp(aFeet ? aFeet.y : bMaxY, 0, 1);
    if (target.headTopY > target.feetY) {
      target.headTopY = clamp(bHeadY, 0, 1);
      target.feetY = clamp(bMaxY, 0, 1);
    }
    target.comX = clamp(aCom ? aCom.x : bMidX, 0, 1);
    target.comY = clamp(aCom ? aCom.y : bMidY, 0, 1);
    target.eyeX = clamp(aEye ? aEye.x : bEyeX, 0, 1);
    target.eyeY = clamp(aEye ? aEye.y : bEyeY, 0, 1);
    target.facing = (a && (a.facing === -1 || a.facing === 0 || a.facing === 1)) ? a.facing : null;
    return target;
  }

  // Hard vertical stretch cap (<= 1.25x normal, <= 1.15x reduced-motion) across combined scales
  function clampCombinedStretchY(baseScaleY, extraScaleY, reducedMotion) {
    const base = (Number.isFinite(baseScaleY) && baseScaleY > 0) ? baseScaleY : 1;
    const extra = (Number.isFinite(extraScaleY) && extraScaleY > 0) ? extraScaleY : 1;
    const hi = reducedMotion ? MAX_VERTICAL_STRETCH_REDUCED : MAX_VERTICAL_STRETCH;
    return clamp(base * extra, MIN_VERTICAL_STRETCH, hi);
  }

  function clampCombinedScaleX(baseScaleX, extraScaleX) {
    const base = (Number.isFinite(baseScaleX) && baseScaleX > 0) ? baseScaleX : 1;
    const extra = (Number.isFinite(extraScaleX) && extraScaleX > 0) ? extraScaleX : 1;
    return clamp(base * extra, MIN_HORIZONTAL_SCALE, MAX_HORIZONTAL_SCALE);
  }

  function getSingleImageActionMapping(actionId) {
    return Object.prototype.hasOwnProperty.call(SINGLE_IMAGE_ACTION_MAP, actionId)
      ? SINGLE_IMAGE_ACTION_MAP[actionId]
      : null;
  }

  function listSingleImageActionIds() {
    return Object.keys(SINGLE_IMAGE_ACTION_MAP);
  }

  // Shared zero-allocation pose -> deformation & overlay descriptor mapper
  // Used by both single-image (1x1) and multi-frame (pixel-cat, etc.) renderer paths.
  function computePoseDeform(pose, opts, out) {
    const d = out || {};
    d.hopY = 0;
    d.screenLeanX = 0;
    d.topLeanX = 0;
    d.wobbleX = 0;
    d.rot = 0;
    d.scaleX = 1;
    d.scaleY = 1;
    d.bellyBulge = 0;
    d.headSquish = 0;
    d.reactionOverlay = '';
    d.idleOverlay = '';
    d.napOverlay = '';
    d.showSweat = 0;
    d.pawTap = 0;
    d.pawSide = 0;
    d.starePerk = 0;
    d.beat = 0;
    d.patDir = 0;
    d.suppressMicro = false;
    d.isLifted = false;
    // R20 expression spectrum read-through for sprite/imported pets:
    // authored pixels stay, overlay intensity follows the face vector.
    d.exprCheek = 0; d.exprValence = 0; d.exprEyeOpen = 1; d.exprBrowAngle = 0;

    if (!pose || typeof pose !== 'object') return d;

    const o = opts || {};
    const userScale = (Number.isFinite(o.userScale) && o.userScale > 0) ? o.userScale : 1;
    const reduced = Boolean(o.reducedMotion);
    const isMultiFrame = Boolean(o.isMultiFrame);
    const lazyScale = (Number.isFinite(o.ampScale) && o.ampScale > 0) ? o.ampScale : 1;
    const t = Number.isFinite(o.animTime) ? o.animTime : 0;
    const stateKey = typeof o.stateKey === 'string' ? o.stateKey : 'idle';
    const petDir = o.petDir === -1 ? -1 : 1;

    const amp = (reduced ? 0.4 : 1) * lazyScale;
    const mfRotCap = isMultiFrame ? 0.055 : 0.14;

    const gazeX = Number.isFinite(pose.gazeX) ? clamp(pose.gazeX, -1, 1) : 0;
    const gazeY = Number.isFinite(pose.gazeY) ? clamp(pose.gazeY, -1, 1) : 0;
    const headTilt = Number.isFinite(pose.headTilt) ? clamp(pose.headTilt, -1, 1) : 0;
    const pawTap = Number.isFinite(pose.pawTap) ? clamp(pose.pawTap, 0, 1) : 0;
    const pawSide = pose.pawSide === -1 ? -1 : (pose.pawSide === 1 ? 1 : 0);
    const annoyed = Number.isFinite(pose.annoyed) ? clamp(pose.annoyed, 0, 1) : 0;
    const lifted = Number.isFinite(pose.lifted) ? clamp(pose.lifted, 0, 1) : 0;
    const reaction = typeof pose.reaction === 'string' ? pose.reaction : '';
    const reactionPhase = typeof pose.reactionPhase === 'string' ? pose.reactionPhase : 'idle';
    const reactionBeat = Number.isFinite(pose.reactionBeat) ? clamp(pose.reactionBeat, 0, 1) : 0;
    const idleVariant = typeof pose.idleVariant === 'string' ? pose.idleVariant : '';
    const idlePhase = typeof pose.idlePhase === 'string' ? pose.idlePhase : 'idle';
    const idleBeat = Number.isFinite(pose.idleBeat) ? clamp(pose.idleBeat, 0, 1) : 0;
    const napPhase = typeof pose.napPhase === 'string' ? pose.napPhase : 'awake';
    const napProgress = Number.isFinite(pose.napProgress) ? clamp(pose.napProgress, 0, 1) : 0;
    const earPerk = Number.isFinite(pose.earPerk) ? clamp(pose.earPerk, 0, 1) : 0;
    const mouthOpen = Number.isFinite(pose.mouthOpen) ? clamp(pose.mouthOpen, 0, 1) : 0;
    const dodgeArc = Number.isFinite(pose.dodgeArc) ? clamp(pose.dodgeArc, 0, 1) : 0;
    const starePhase = typeof pose.starePhase === 'string' ? pose.starePhase : 'none';
    const patDir = pose.patDir === -1 ? -1 : (pose.patDir === 1 ? 1 : 0);
    const expr = (pose.expression && typeof pose.expression === 'object') ? pose.expression : null;
    if (expr) {
      d.exprCheek = Number.isFinite(expr.cheek) ? clamp(expr.cheek, 0, 1) : 0;
      d.exprValence = Number.isFinite(expr.valence) ? clamp(expr.valence, -1, 1) : 0;
      d.exprEyeOpen = Number.isFinite(expr.eyeOpen) ? clamp(expr.eyeOpen, 0, 1) : 1;
      d.exprBrowAngle = Number.isFinite(expr.browAngle) ? clamp(expr.browAngle, -1, 1) : 0;
    }

    // 1. Gaze + headTilt (screen-space micro-lean & gentle vertical nod; skipped during drag/lifted/nap)
    if (lifted === 0 && stateKey !== 'drag' && stateKey !== 'nap' && napPhase === 'awake') {
      if (gazeX !== 0) {
        d.screenLeanX += gazeX * (isMultiFrame ? 3.5 : 6.5) * userScale * amp;
        d.rot += gazeX * (isMultiFrame ? 0.022 : 0.036) * amp;
      }
      if (gazeY !== 0) {
        if (gazeY < 0) {
          // Looking up: slight lift & subtle vertical stretch
          d.hopY += gazeY * (isMultiFrame ? 2.0 : 3.0) * userScale * amp;
          d.scaleY *= 1 + (-gazeY) * 0.03 * amp;
        } else {
          // Looking down: gentle downward press
          d.headSquish += gazeY * 0.05 * amp;
          d.scaleY *= 1 - gazeY * 0.025 * amp;
          d.scaleX *= 1 + gazeY * 0.02 * amp;
        }
      }
      if (headTilt !== 0) {
        d.screenLeanX += headTilt * (isMultiFrame ? 2.5 : 4.0) * userScale * amp;
        d.rot += headTilt * (isMultiFrame ? 0.032 : 0.055) * amp;
      }
    }

    // 2. Stare dwell / curious tilt / approach lean
    if (starePhase === 'tilt' || starePhase === 'approach') {
      d.suppressMicro = true;
      const tiltDir = headTilt !== 0 ? headTilt : (gazeX >= 0 ? 1 : -1);
      d.screenLeanX += tiltDir * (isMultiFrame ? 3.0 : 5.0) * userScale * amp;
      d.rot += tiltDir * (isMultiFrame ? 0.035 : 0.065) * amp;
      if (starePhase === 'approach') {
        d.topLeanX += 4 * userScale * amp;
        d.hopY -= 2 * userScale * amp;
      }
      if (earPerk > 0 && reaction === '') d.starePerk = earPerk; // R20 continuous, was snap to 1
    }

    // 3. Lifted (long-press scruff-hold)
    if (lifted > 0) {
      d.isLifted = true;
      d.suppressMicro = true;
      if (isMultiFrame) {
        d.wobbleX += Math.sin(t * 15) * 1.8 * userScale * amp * lifted;
        d.rot += Math.sin(t * 11) * 0.035 * amp * lifted;
      }
    }

    // 4. Poke / tap loop (rhythmic press-down rebound + side paw impact FX)
    if (pawTap > 0) {
      d.suppressMicro = true;
      d.pawTap = pawTap;
      d.pawSide = pawSide !== 0 ? pawSide : petDir;
      const press = pawTap * amp;
      d.scaleY *= 1 - 0.085 * press;
      d.scaleX *= 1 + 0.075 * press;
      d.headSquish += 0.14 * press;
      d.bellyBulge += 0.06 * press;
      d.hopY += 2.5 * userScale * press;
      d.screenLeanX += d.pawSide * 4.5 * userScale * press;
    }

    // 5. Annoyed escalation (sweat drop + slight shrink + tight shake)
    if (annoyed > 0.05) {
      d.suppressMicro = true;
      d.showSweat = annoyed;
      const shrink = (0.01 + 0.035 * annoyed) * (reduced ? 0.5 : 1);
      d.scaleX *= 1 - shrink;
      d.scaleY *= 1 - shrink;
      if (!reduced) {
        const shakeAmp = (0.8 + 2.4 * annoyed) * userScale * lazyScale;
        d.wobbleX += Math.sin(t * 36) * shakeAmp;
      }
    }

    // 6. Nap transition phases (entering / sleeping / waking)
    if (napPhase === 'entering') {
      d.suppressMicro = true;
      d.napOverlay = 'entering';
      // Single-image stateKey==='nap' already lerps flatten by napProgress; avoid double-squish
      if (isMultiFrame || stateKey !== 'nap') {
        const p = napProgress;
        d.scaleY *= 1 - 0.10 * p * (reduced ? 0.6 : 1);
        d.scaleX *= 1 + 0.07 * p * (reduced ? 0.6 : 1);
        d.headSquish += 0.12 * p;
        d.bellyBulge += 0.06 * p;
      }
    } else if (napPhase === 'sleeping') {
      d.suppressMicro = true;
      d.napOverlay = 'sleeping';
      if (isMultiFrame) {
        const breath = Math.sin(t * 2.1);
        d.scaleY *= 0.94 + breath * 0.02 * (reduced ? 0.5 : 1);
        d.scaleX *= 1.05 - breath * 0.015 * (reduced ? 0.5 : 1);
      }
    } else if (napPhase === 'waking') {
      d.suppressMicro = true;
      // napProgress runs 1 -> 0 during waking; keep modest since director also emits squashHint
      const wakeEnv = Math.sin(clamp(napProgress, 0, 1) * Math.PI);
      d.scaleY *= 1 + 0.06 * wakeEnv * amp;
      d.scaleX *= 1 - 0.04 * wakeEnv * amp;
      if (!reduced && napProgress > 0 && napProgress < 0.45) {
        d.wobbleX += Math.sin(t * 34) * 2.5 * userScale * lazyScale;
      }
    }

    // 7. Reactions (P1.5 dodge & P2 tool/system reactions)
    if (reaction) {
      d.suppressMicro = true;
      d.reactionOverlay = reaction;
      d.beat = reactionBeat;

      if (reaction === 'dodge') {
        const lift = dodgeArc * (reduced ? 5 : 12) * userScale;
        d.hopY -= lift;
        d.topLeanX += 8 * userScale * dodgeArc * amp;
        d.rot += petDir * 0.06 * dodgeArc * amp;
      } else if (reaction === 'pomodoro-done') {
        const hop = reactionBeat * (isMultiFrame ? 8 : 13) * userScale * amp;
        d.hopY -= hop;
        d.scaleY *= 1 + 0.09 * reactionBeat * amp;
        d.scaleX *= 1 - 0.05 * reactionBeat * amp;
        d.screenLeanX += Math.sin(t * 10) * 4 * userScale * amp;
      } else if (reaction === 'water-remind') {
        const nod = reactionBeat * amp;
        d.headSquish += 0.11 * nod;
        d.scaleY *= 1 - 0.05 * nod;
        d.scaleX *= 1 + 0.04 * nod;
        d.rot += petDir * 0.03 * nod;
      } else if (reaction === 'water-done') {
        const nod = reactionBeat * amp;
        d.headSquish += 0.10 * nod;
        d.scaleY *= 1 - 0.05 * nod;
        d.scaleX *= 1 + 0.04 * nod;
        d.hopY -= 2.5 * userScale * (1 - reactionBeat) * amp;
      } else if (reaction === 'todo-done') {
        const hop = reactionBeat * (isMultiFrame ? 9 : 14) * userScale * amp;
        d.hopY -= hop;
        d.scaleY *= 1 + 0.08 * reactionBeat * amp;
        d.scaleX *= 1 - 0.05 * reactionBeat * amp;
      } else if (reaction === 'loading') {
        // Gentle attentive tilt while waiting
        if (!reduced) {
          d.rot += 0.035 * lazyScale;
        }
      } else if (reaction === 'hourly-chime') {
        const sway = Math.sin(t * 8.5) * (isMultiFrame ? 4 : 7) * userScale * amp;
        d.screenLeanX += sway;
        d.rot += Math.sin(t * 8.5) * (isMultiFrame ? 0.035 : 0.065) * amp;
        d.hopY -= reactionBeat * (isMultiFrame ? 4 : 6) * userScale * amp;
      } else if (reaction === 'volume-change') {
        const perk = Math.max(reactionBeat, earPerk, mouthOpen) * amp;
        d.scaleY *= 1 + 0.09 * perk;
        d.scaleX *= 1 - 0.05 * perk;
        d.hopY -= 4 * userScale * perk;
      } else if (reaction === 'paw-pat') {
        const dir = patDir !== 0 ? patDir : petDir;
        d.patDir = dir;
        const press = reactionBeat * amp;
        d.screenLeanX += dir * (isMultiFrame ? 6 : 10) * userScale * (0.4 + 0.6 * press);
        d.rot += dir * (isMultiFrame ? 0.03 : 0.055) * (0.4 + 0.6 * press);
        d.headSquish += 0.09 * press;
        d.scaleY *= 1 - 0.05 * press;
        d.scaleX *= 1 + 0.04 * press;
      }
    } else if (dodgeArc > 0) {
      // Defensive fallback if dodgeArc is set without reaction string
      d.hopY -= dodgeArc * (reduced ? 5 : 12) * userScale;
    }

    // 8. Idle variants (P3 — only when no higher-priority reaction is overriding)
    if (idleVariant && !reaction && stateKey === 'idle' && napPhase === 'awake') {
      d.suppressMicro = true;
      d.idleOverlay = idleVariant;
      d.beat = idleBeat;

      if (idleVariant === 'sky') {
        // Lean back slightly & look-up bob
        d.topLeanX -= (isMultiFrame ? 3.5 : 7) * userScale * amp;
        d.rot -= petDir * (isMultiFrame ? 0.025 : 0.05) * amp;
        d.hopY -= (1.5 + idleBeat * 2.5) * userScale * amp;
        d.scaleY *= 1 + 0.035 * idleBeat * amp;
      } else if (idleVariant === 'scratch') {
        // Rhythmic side wobble
        const osc = Math.sin(t * 16) * (0.4 + 0.6 * idleBeat);
        d.wobbleX += osc * (isMultiFrame ? 3.0 : 5.5) * userScale * amp;
        d.rot += osc * (isMultiFrame ? 0.03 : 0.055) * amp;
      } else if (idleVariant === 'yawn') {
        // Cozy stretch + belly swell
        const stretch = (idlePhase === 'loop' ? (0.65 + 0.35 * idleBeat) : idleBeat) * amp;
        d.scaleY *= 1 + 0.08 * stretch;
        d.scaleX *= 1 - 0.05 * stretch;
        d.bellyBulge += 0.05 * stretch;
      } else if (idleVariant === 'tailPlay') {
        // Playful turn/wiggle
        const wig = Math.sin(t * 11) * (0.5 + 0.5 * idleBeat);
        d.topLeanX += wig * (isMultiFrame ? 4 : 9) * userScale * amp;
        d.wobbleX += wig * (isMultiFrame ? 2.5 : 4.5) * userScale * amp;
        d.rot += wig * (isMultiFrame ? 0.035 : 0.065) * amp;
      } else if (idleVariant === 'countStars') {
        // Upward lean + slow starry scan
        d.hopY -= (2 + idleBeat * 2) * userScale * amp;
        d.scaleY *= 1 + 0.03 * amp;
        d.screenLeanX += Math.sin(t * 2.4) * (isMultiFrame ? 2.5 : 5) * userScale * amp;
      }
    }

    // R2: linear offsets stay fractional (screen-space subpixel translate);
    // only rotation is clamped. Integer rounding here was a 1px-step jump.
    d.rot = clamp(d.rot, -mfRotCap, mfRotCap);
    d.scaleY = clampCombinedStretchY(1, d.scaleY, reduced);
    d.scaleX = clampCombinedScaleX(1, d.scaleX);
    return d;
  }

  return {
    MAX_VERTICAL_STRETCH,
    MAX_VERTICAL_STRETCH_REDUCED,
    MIN_VERTICAL_STRETCH,
    DEFAULT_ANCHORS,
    SINGLE_IMAGE_ACTION_MAP,
    estimateAnchorsFromAlpha,
    sanitizeAnchors,
    resolveAnchors,
    clampCombinedStretchY,
    clampCombinedScaleX,
    getSingleImageActionMapping,
    listSingleImageActionIds,
    computePoseDeform
  };
});
