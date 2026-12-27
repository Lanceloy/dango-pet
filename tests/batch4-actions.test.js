const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const AD = require(path.join(__dirname, '..', 'web', 'engine', 'action-director.js'));
const SA = require(path.join(__dirname, '..', 'web', 'engine', 'sprite-anchors.js'));

const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function makeAlphaMask(w, h, fn) {
  const buf = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      buf[y * w + x] = fn(x, y, w, h) ? 255 : 0;
    }
  }
  return buf;
}

function alphaToRgba(alpha, w, h) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 180;
    rgba[i * 4 + 1] = 120;
    rgba[i * 4 + 2] = 90;
    rgba[i * 4 + 3] = alpha[i];
  }
  return rgba;
}

function assertPointInUnit(pt, label) {
  assert.ok(pt && typeof pt === 'object', `${label} must be an object`);
  assert.ok(Number.isFinite(pt.x) && pt.x >= 0 && pt.x <= 1, `${label}.x out of [0,1]: ${pt.x}`);
  assert.ok(Number.isFinite(pt.y) && pt.y >= 0 && pt.y <= 1, `${label}.y out of [0,1]: ${pt.y}`);
  assert.equal(pt.x, Math.round(pt.x * 1000) / 1000, `${label}.x should be quantized to 3 decimals`);
  assert.equal(pt.y, Math.round(pt.y * 1000) / 1000, `${label}.y should be quantized to 3 decimals`);
}

function loadBrowserModules(files) {
  const recordedScales = [];
  const recordedDraws = [];

  function makeFakeCtx() {
    return {
      imageSmoothingEnabled: false,
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '12px monospace',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale(sx, sy) { recordedScales.push({ sx, sy }); },
      clearRect() {},
      fillRect(x, y, w, h) { recordedDraws.push({ op: 'fillRect', x, y, w, h }); },
      strokeRect() {},
      setLineDash() {},
      fillText() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      fill() { recordedDraws.push({ op: 'fill' }); },
      stroke() {},
      drawImage() { recordedDraws.push({ op: 'drawImage' }); },
      createRadialGradient() { return { addColorStop() {} }; },
      getImageData(x, y, w, h) {
        const data = new Uint8ClampedArray(w * h * 4);
        // Centered opaque blob inside 64x64 scan canvas
        for (let py = 12; py < 56; py++) {
          for (let px = 18; px < 46; px++) {
            const idx = (py * w + px) * 4;
            data[idx] = 220;
            data[idx + 1] = 160;
            data[idx + 2] = 100;
            data[idx + 3] = 255;
          }
        }
        return { data };
      }
    };
  }

  class FakeImage {
    constructor() {
      this.complete = true;
      this._loadFailed = false;
      this.naturalWidth = 128;
      this.naturalHeight = 128;
      this._src = '';
    }
    set src(v) {
      this._src = v;
      if (String(v).includes('pixel-cat')) {
        this.naturalWidth = 128;
        this.naturalHeight = 160;
      } else {
        this.naturalWidth = 128;
        this.naturalHeight = 128;
      }
    }
    get src() { return this._src; }
    addEventListener() {}
  }

  const sandbox = {
    window: null,
    console,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Uint8Array,
    Uint8ClampedArray,
    Int32Array,
    Image: FakeImage,
    document: {
      createElement(tag) {
        if (tag === 'canvas') {
          return {
            width: 64,
            height: 64,
            getContext() { return makeFakeCtx(); }
          };
        }
        return {};
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.PetApp = { spriteAnchors: SA };
  const ctx = vm.createContext(sandbox);
  for (const rel of files) {
    const code = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  return {
    window: sandbox,
    makeFakeCtx,
    recordedScales,
    recordedDraws
  };
}

test('batch4 anchor estimation: synthetic masks (centered, off-center, asymmetric, empty, full, tall, wide, RGBA)', () => {
  const S = 64;

  // 1. Centered symmetric blob
  const centered = makeAlphaMask(S, S, (x, y) => x >= 20 && x < 44 && y >= 10 && y < 58);
  const aCenter = SA.estimateAnchorsFromAlpha(centered, S, S);
  assertPointInUnit(aCenter.headTop, 'centered.headTop');
  assertPointInUnit(aCenter.feet, 'centered.feet');
  assertPointInUnit(aCenter.centerOfMass, 'centered.com');
  assertPointInUnit(aCenter.eyeApprox, 'centered.eye');
  assert.ok(Math.abs(aCenter.headTop.x - 0.5) < 0.03);
  assert.ok(Math.abs(aCenter.feet.x - 0.5) < 0.03);
  assert.ok(Math.abs(aCenter.centerOfMass.x - 0.5) < 0.03);
  assert.ok(aCenter.headTop.y < aCenter.eyeApprox.y && aCenter.eyeApprox.y < aCenter.centerOfMass.y && aCenter.centerOfMass.y < aCenter.feet.y);
  assert.equal(aCenter.facing, null);

  // RGBA input produces identical anchors to 1-channel alpha input
  const aCenterRgba = SA.estimateAnchorsFromAlpha(alphaToRgba(centered, S, S), S, S);
  assert.deepEqual(aCenterRgba, aCenter);

  // 2. Off-center symmetric blob (shifted left)
  const offLeft = makeAlphaMask(S, S, (x, y) => x >= 4 && x < 24 && y >= 12 && y < 52);
  const aLeft = SA.estimateAnchorsFromAlpha(offLeft, S, S);
  assertPointInUnit(aLeft.headTop, 'offLeft.headTop');
  assertPointInUnit(aLeft.feet, 'offLeft.feet');
  assertPointInUnit(aLeft.centerOfMass, 'offLeft.com');
  assert.ok(aLeft.centerOfMass.x < 0.3, `expected left-shifted com.x, got ${aLeft.centerOfMass.x}`);
  assert.ok(aLeft.headTop.x < 0.3);
  assert.equal(aLeft.facing, null, 'symmetric off-center blob must not invent facing');

  // 3. Asymmetric silhouette (upper head leans right vs wider base -> facing = 1)
  const asymRight = makeAlphaMask(S, S, (x, y) => {
    const inHead = y >= 10 && y < 28 && x >= 34 && x < 52;
    const inBody = y >= 28 && y < 56 && x >= 12 && x < 52;
    return inHead || inBody;
  });
  const aAsymR = SA.estimateAnchorsFromAlpha(asymRight, S, S);
  assert.equal(aAsymR.facing, 1);

  const asymLeft = makeAlphaMask(S, S, (x, y) => {
    const inHead = y >= 10 && y < 28 && x >= 12 && x < 30;
    const inBody = y >= 28 && y < 56 && x >= 12 && x < 52;
    return inHead || inBody;
  });
  const aAsymL = SA.estimateAnchorsFromAlpha(asymLeft, S, S);
  assert.equal(aAsymL.facing, -1);

  // 4. Empty alpha mask -> safe fallback
  const empty = new Uint8Array(S * S);
  const aEmpty = SA.estimateAnchorsFromAlpha(empty, S, S);
  assert.deepEqual(aEmpty, {
    headTop: { x: 0.5, y: 0.14 },
    feet: { x: 0.5, y: 0.94 },
    centerOfMass: { x: 0.5, y: 0.54 },
    eyeApprox: { x: 0.5, y: 0.34 },
    facing: null
  });

  // 5. Full opaque mask -> safe centered anchors, facing null
  const full = new Uint8Array(S * S).fill(255);
  const aFull = SA.estimateAnchorsFromAlpha(full, S, S);
  assertPointInUnit(aFull.headTop, 'full.headTop');
  assertPointInUnit(aFull.feet, 'full.feet');
  assertPointInUnit(aFull.centerOfMass, 'full.com');
  assert.equal(aFull.facing, null);
  assert.ok(aFull.headTop.y < aFull.feet.y);

  // 6. Tall narrow & wide flat & degenerate 1px / null inputs
  const tall = makeAlphaMask(S, S, (x, y) => x >= 30 && x < 34 && y >= 2 && y < 62);
  const aTall = SA.estimateAnchorsFromAlpha(tall, S, S);
  assertPointInUnit(aTall.headTop, 'tall.headTop');
  assertPointInUnit(aTall.feet, 'tall.feet');
  assert.ok(aTall.feet.y - aTall.headTop.y > 0.85);

  const wide = makeAlphaMask(S, S, (x, y) => x >= 2 && x < 62 && y >= 28 && y < 36);
  const aWide = SA.estimateAnchorsFromAlpha(wide, S, S);
  assertPointInUnit(aWide.headTop, 'wide.headTop');
  assertPointInUnit(aWide.feet, 'wide.feet');
  assert.ok(aWide.feet.y - aWide.headTop.y < 0.25);

  const singlePx = makeAlphaMask(S, S, (x, y) => x === 10 && y === 20);
  const aSingle = SA.estimateAnchorsFromAlpha(singlePx, S, S);
  assertPointInUnit(aSingle.headTop, 'single.headTop');
  assertPointInUnit(aSingle.feet, 'single.feet');
  assert.equal(aSingle.facing, null);

  assert.deepEqual(SA.estimateAnchorsFromAlpha(null, 0, 0), aEmpty);
});

test('batch4 old-save compatibility & anchor sanitization (pure helper + registry integration)', () => {
  // 1. Pure sanitizeAnchors edge cases
  assert.equal(SA.sanitizeAnchors(undefined), undefined);
  assert.equal(SA.sanitizeAnchors(null), undefined);
  assert.equal(SA.sanitizeAnchors('bad'), undefined);
  assert.equal(SA.sanitizeAnchors([]), undefined);
  assert.equal(SA.sanitizeAnchors({ headTop: 'bad', feet: null }), undefined);

  // Clamping & quantization of out-of-range finite numbers
  const clamped = SA.sanitizeAnchors({
    headTop: { x: -0.5, y: -0.1 },
    feet: { x: 1.8, y: 1.23456 },
    centerOfMass: { x: 0.33333, y: 0.66666 },
    eyeApprox: { x: 0.5, y: NaN }, // malformed optional point dropped
    facing: 999 // invalid facing -> null
  });
  assert.deepEqual(clamped, {
    headTop: { x: 0, y: 0 },
    feet: { x: 1, y: 1 },
    centerOfMass: { x: 0.333, y: 0.667 },
    facing: null
  });

  // Inverted headTop.y > feet.y is rejected as malformed
  assert.equal(SA.sanitizeAnchors({
    headTop: { x: 0.5, y: 0.9 },
    feet: { x: 0.5, y: 0.2 },
    centerOfMass: { x: 0.5, y: 0.5 }
  }), undefined);

  // 2. Registry integration: old save without anchors & malformed anchors
  const env = loadBrowserModules(['web/characters/registry.js']);
  const reg = env.window.PetApp.characters;

  const oldSave = {
    id: 'custom-old-save-1',
    name: '老存档团子',
    rows: 1,
    cols: 1,
    frameWidth: 128,
    frameHeight: 128,
    sheetDataUrl: VALID_PNG_DATA_URL
  };
  const oldSan = reg.sanitizeCustomChar(oldSave);
  assert.equal(oldSan.ok, true);
  assert.equal(oldSan.value.anchors, undefined);
  const oldDef = reg.registerCustom(oldSave);
  assert.equal(oldDef.isStaticSingle, true);
  assert.equal(oldDef.anchors, undefined);

  // Malformed anchors dropped without blocking character load
  const badAnchorSave = Object.assign({}, oldSave, {
    id: 'custom-bad-anchor-2',
    anchors: { headTop: { x: 'oops', y: NaN }, feet: 'nope' }
  });
  const badSan = reg.sanitizeCustomChar(badAnchorSave);
  assert.equal(badSan.ok, true);
  assert.equal(badSan.value.anchors, undefined);
});

test('batch4 action mapping coverage: every Batch 1-3 action maps to single-image expression & deform', () => {
  const requiredActions = [
    // Batch 1
    'gaze', 'poke-tap', 'annoyed', 'lifted',
    // Batch 2 reactions
    'pomodoro-done', 'water-remind', 'water-done', 'todo-done', 'loading',
    // Batch 2 idle variants
    'idle:sky', 'idle:scratch', 'idle:yawn', 'idle:tailPlay', 'idle:countStars',
    // Batch 2 nap phases
    'nap:entering', 'nap:sleeping', 'nap:waking',
    // Batch 3
    'dodge', 'stare', 'hourly-chime', 'volume-change', 'paw-pat'
  ];

  const mappedIds = SA.listSingleImageActionIds();
  for (const act of requiredActions) {
    assert.ok(mappedIds.includes(act), `Missing action mapping for: ${act}`);
    const entry = SA.getSingleImageActionMapping(act);
    assert.ok(entry && typeof entry.id === 'string' && entry.id.startsWith('single-'), `Invalid mapping entry for ${act}`);
    assert.ok(Array.isArray(entry.poseFields) && entry.poseFields.length > 0);
  }

  // Defensive: undefined/null pose returns neutral
  const neutral = SA.computePoseDeform(undefined, { userScale: 1, animTime: 1 });
  assert.equal(neutral.hopY, 0);
  assert.equal(neutral.screenLeanX, 0);
  assert.equal(neutral.scaleY, 1);
  assert.equal(neutral.reactionOverlay, '');
  assert.equal(neutral.idleOverlay, '');
  assert.equal(neutral.suppressMicro, false);

  // Verify every pose triggers distinct single-image expression + micro suppression where expected
  const cases = [
    { name: 'gaze', pose: { gazeX: 1, gazeY: -0.5, headTilt: 1 }, check: (d) => d.screenLeanX > 0 && d.rot > 0 },
    { name: 'poke-tap', pose: { pawTap: 1, pawSide: -1 }, check: (d) => d.pawTap === 1 && d.pawSide === -1 && d.scaleY < 1 && d.suppressMicro },
    { name: 'annoyed', pose: { annoyed: 1 }, check: (d) => d.showSweat === 1 && d.scaleY < 1 && d.suppressMicro },
    { name: 'lifted', pose: { lifted: 1 }, check: (d) => d.isLifted === true && d.suppressMicro },
    { name: 'pomodoro-done', pose: { reaction: 'pomodoro-done', reactionPhase: 'loop', reactionBeat: 1 }, check: (d) => d.hopY < 0 && d.reactionOverlay === 'pomodoro-done' },
    { name: 'water-remind', pose: { reaction: 'water-remind', reactionPhase: 'loop', reactionBeat: 1 }, check: (d) => d.headSquish > 0 && d.reactionOverlay === 'water-remind' },
    { name: 'water-done', pose: { reaction: 'water-done', reactionPhase: 'loop', reactionBeat: 1 }, check: (d) => d.headSquish > 0 && d.reactionOverlay === 'water-done' },
    { name: 'todo-done', pose: { reaction: 'todo-done', reactionPhase: 'loop', reactionBeat: 1 }, check: (d) => d.hopY < 0 && d.reactionOverlay === 'todo-done' },
    { name: 'loading', pose: { reaction: 'loading', reactionPhase: 'loop', headTilt: 1 }, check: (d) => d.reactionOverlay === 'loading' && d.suppressMicro },
    { name: 'idle:sky', pose: { idleVariant: 'sky', idlePhase: 'loop', idleBeat: 1 }, check: (d) => d.idleOverlay === 'sky' && d.suppressMicro && d.topLeanX < 0 },
    { name: 'idle:scratch', pose: { idleVariant: 'scratch', idlePhase: 'loop', idleBeat: 1 }, check: (d) => d.idleOverlay === 'scratch' && d.suppressMicro },
    { name: 'idle:yawn', pose: { idleVariant: 'yawn', idlePhase: 'loop', idleBeat: 1 }, check: (d) => d.idleOverlay === 'yawn' && d.scaleY > 1 && d.suppressMicro },
    { name: 'idle:tailPlay', pose: { idleVariant: 'tailPlay', idlePhase: 'loop', idleBeat: 1 }, check: (d) => d.idleOverlay === 'tailPlay' && d.suppressMicro },
    { name: 'idle:countStars', pose: { idleVariant: 'countStars', idlePhase: 'loop', idleBeat: 1 }, check: (d) => d.idleOverlay === 'countStars' && d.hopY < 0 && d.suppressMicro },
    { name: 'nap:entering', pose: { napPhase: 'entering', napProgress: 1 }, check: (d) => d.napOverlay === 'entering' && d.scaleY < 1 },
    { name: 'nap:sleeping', pose: { napPhase: 'sleeping', napProgress: 1 }, check: (d) => d.napOverlay === 'sleeping' },
    { name: 'nap:waking', pose: { napPhase: 'waking', napProgress: 0.5 }, check: (d) => d.scaleY > 1 },
    { name: 'dodge', pose: { reaction: 'dodge', dodgeArc: 1 }, check: (d) => d.hopY < 0 && d.reactionOverlay === 'dodge' },
    { name: 'stare', pose: { starePhase: 'tilt', headTilt: -1, earPerk: 1 }, check: (d) => d.starePerk === 1 && d.rot < 0 && d.suppressMicro },
    { name: 'hourly-chime', pose: { reaction: 'hourly-chime', reactionPhase: 'loop', reactionBeat: 1 }, check: (d) => d.reactionOverlay === 'hourly-chime' && d.hopY < 0 },
    { name: 'volume-change', pose: { reaction: 'volume-change', reactionPhase: 'loop', reactionBeat: 1, earPerk: 1, mouthOpen: 1 }, check: (d) => d.reactionOverlay === 'volume-change' && d.scaleY > 1 },
    { name: 'paw-pat', pose: { reaction: 'paw-pat', reactionPhase: 'loop', reactionBeat: 1, patDir: -1 }, check: (d) => d.reactionOverlay === 'paw-pat' && d.screenLeanX < 0 && d.patDir === -1 }
  ];

  for (const c of cases) {
    const d = SA.computePoseDeform(c.pose, { userScale: 1, animTime: 0.37, stateKey: 'idle', petDir: 1 });
    assert.ok(c.check(d), `Deform assertion failed for ${c.name}: ${JSON.stringify(d)}`);
    assert.ok(d.scaleY <= 1.25, `${c.name} exceeded 1.25 stretch cap: ${d.scaleY}`);
  }

  // Reduced-motion dampens amplitudes cleanly
  const normalPom = SA.computePoseDeform(
    { reaction: 'pomodoro-done', reactionPhase: 'loop', reactionBeat: 1 },
    { userScale: 1, animTime: 0.4, reducedMotion: false }
  );
  const reducedPom = SA.computePoseDeform(
    { reaction: 'pomodoro-done', reactionPhase: 'loop', reactionBeat: 1 },
    { userScale: 1, animTime: 0.4, reducedMotion: true }
  );
  assert.ok(Math.abs(reducedPom.hopY) < Math.abs(normalPom.hopY));
  assert.ok(reducedPom.scaleY <= SA.MAX_VERTICAL_STRETCH_REDUCED);
});

test('batch4 stretch cap helper: combined vertical scale never exceeds 1.25x (or 1.15x reduced-motion)', () => {
  assert.equal(SA.MAX_VERTICAL_STRETCH, 1.25);
  const extremes = [
    [1.25, 1.25],
    [1.38, 1.2],
    [2.0, 2.0],
    [1.15, 1.18],
    [Infinity, 1.5],
    [NaN, 1.4],
    [1.0, 1.0],
    [0.5, 0.5],
    [-1, 1.2]
  ];
  for (const [b, e] of extremes) {
    const vNorm = SA.clampCombinedStretchY(b, e, false);
    const vRed = SA.clampCombinedStretchY(b, e, true);
    assert.ok(Number.isFinite(vNorm) && vNorm >= SA.MIN_VERTICAL_STRETCH && vNorm <= 1.25, `normal cap broken: ${vNorm}`);
    assert.ok(Number.isFinite(vRed) && vRed >= SA.MIN_VERTICAL_STRETCH && vRed <= SA.MAX_VERTICAL_STRETCH_REDUCED, `reduced cap broken: ${vRed}`);
  }
});

test('batch4 quiet suppression: director pose stays neutral across Batch 1-3 events under quiet mode', () => {
  const dir = AD.createActionDirector();
  dir.emit('sys.quiet.on');
  dir.emit('pet.poke');
  dir.emit('cursor.near', { dx: 80, dy: -20, speed: 10 });
  dir.emit('cursor.dodge', { cursorX: 400, cursorY: 500, cursorVx: 1300, cursorVy: 0, petX: 500, petY: 500, windowWidth: 1200 });
  dir.emit('cursor.nearby.pat', { dx: 90, dy: 0 });
  dir.emit('tool.pomodoro.done');
  dir.emit('tool.water.remind');
  dir.emit('sys.chime.hour', { hour: 12 });
  dir.emit('sys.volume.change', { kind: 'up' });
  dir.emit('pet.idle.variant', { variant: 'yawn' });

  const pose = dir.tick(0.05, { petState: 'idle', reducedMotion: false });
  assert.equal(pose.gazeX, 0);
  assert.equal(pose.gazeY, 0);
  assert.equal(pose.pawTap, 0);
  assert.equal(pose.annoyed, 0);
  assert.equal(pose.lifted, 0);
  assert.equal(pose.reaction, '');
  assert.equal(pose.idleVariant, '');
  assert.equal(pose.dodgeArc, 0);

  const d = SA.computePoseDeform(pose, { userScale: 1, animTime: 0.5, stateKey: 'idle' });
  assert.equal(d.hopY, 0);
  assert.equal(d.screenLeanX, 0);
  assert.equal(d.reactionOverlay, '');
  assert.equal(d.idleOverlay, '');
  assert.equal(d.showSweat, 0);
  assert.equal(d.pawTap, 0);
});

test('batch4 synthetic import pipeline + single-image & pixel-cat sprite-renderer defensive draw', () => {
  const env = loadBrowserModules([
    'web/engine/perf-budget.js',
    'web/engine/sprite-maps.js',
    'web/engine/sprite-renderer.js',
    'web/characters/registry.js',
    'web/characters/pixel-cat/character.js'
  ]);
  const reg = env.window.PetApp.characters;
  const renderer = env.window.PetApp.spriteRenderer;

  // 1. Synthetic RGBA -> estimateAnchors -> JSON export/import round-trip -> sanitize -> buildCustomCharDef
  const S = 64;
  const alpha = makeAlphaMask(S, S, (x, y) => x >= 16 && x < 48 && y >= 8 && y < 60);
  const rgba = alphaToRgba(alpha, S, S);
  const estAnchors = SA.estimateAnchorsFromAlpha(rgba, S, S);

  const rawPayload = {
    id: 'custom-import-roundtrip',
    name: '导入小团子',
    rows: 1,
    cols: 1,
    fps: 4,
    facing: 'right',
    motionPreset: 'jelly',
    frameWidth: 128,
    frameHeight: 128,
    baseScale: 1.188,
    sheetDataUrl: VALID_PNG_DATA_URL,
    anchors: estAnchors
  };

  // Export pack & re-import round-trip
  const exportedJson = JSON.stringify({ format: 'dango-pet-char-v1', character: rawPayload });
  const importedPack = JSON.parse(exportedJson);
  const sanRes = reg.sanitizeCustomChar(importedPack.character);
  assert.equal(sanRes.ok, true);
  assert.deepEqual(sanRes.value.anchors, estAnchors);

  const singleCharDef = reg.registerCustom(sanRes.value);
  assert.equal(singleCharDef.isStaticSingle, true);
  assert.deepEqual(singleCharDef.anchors, estAnchors);

  const pixelCatDef = reg.get('pixel-cat');
  assert.ok(pixelCatDef && !pixelCatDef.isStaticSingle);

  const samplePoses = [
    undefined,
    null,
    { gazeX: 1, gazeY: -0.5, headTilt: 1 },
    { pawTap: 1, pawSide: -1, annoyed: 1 },
    { lifted: 1, squashHint: { x: 0.88, y: 1.25 } },
    { reaction: 'pomodoro-done', reactionPhase: 'loop', reactionBeat: 1 },
    { reaction: 'water-remind', reactionPhase: 'loop', reactionBeat: 1 },
    { reaction: 'water-done', reactionPhase: 'loop', reactionBeat: 0.5 },
    { reaction: 'todo-done', reactionPhase: 'loop', reactionBeat: 1 },
    { reaction: 'loading', reactionPhase: 'loop', headTilt: 1 },
    { reaction: 'hourly-chime', reactionPhase: 'loop', reactionBeat: 1 },
    { reaction: 'volume-change', reactionPhase: 'loop', reactionBeat: 1, earPerk: 1, mouthOpen: 1 },
    { reaction: 'paw-pat', reactionPhase: 'loop', reactionBeat: 1, patDir: -1 },
    { reaction: 'dodge', dodgeArc: 1 },
    { starePhase: 'tilt', headTilt: 1, earPerk: 1 },
    { idleVariant: 'sky', idlePhase: 'loop', idleBeat: 1 },
    { idleVariant: 'scratch', idlePhase: 'loop', idleBeat: 1 },
    { idleVariant: 'yawn', idlePhase: 'loop', idleBeat: 1 },
    { idleVariant: 'tailPlay', idlePhase: 'loop', idleBeat: 1 },
    { idleVariant: 'countStars', idlePhase: 'loop', idleBeat: 1 },
    { napPhase: 'entering', napProgress: 0.5 },
    { napPhase: 'sleeping', napProgress: 1 },
    { napPhase: 'waking', napProgress: 0.5 }
  ];

  const oldSaveCharDef = Object.assign({}, singleCharDef, { id: 'custom-no-anchors', anchors: undefined });
  const malformedAnchorCharDef = Object.assign({}, singleCharDef, { id: 'custom-bad-anchors', anchors: { headTop: 'bad' } });

  const testChars = [singleCharDef, oldSaveCharDef, malformedAnchorCharDef, pixelCatDef];
  const fakeCtx = env.makeFakeCtx();

  for (const ch of testChars) {
    for (const reducedMotion of [false, true]) {
      for (let i = 0; i < samplePoses.length; i++) {
        env.recordedScales.length = 0;
        const pet = {
          x: 400,
          y: 500,
          vx: 0,
          vy: 0,
          dir: i % 2 === 0 ? 1 : -1,
          state: samplePoses[i] && samplePoses[i].napPhase === 'sleeping' ? 'nap' : 'idle',
          animTime: 1.2 + i * 0.08,
          squashX: 1,
          // Deliberately pass high squashY (1.25) to prove final combined stretch stays capped!
          squashY: 1.25,
          pose: samplePoses[i]
        };
        renderer.drawCharacter(fakeCtx, ch, pet, {
          userScale: 1,
          accessories: { crown: true, shades: true },
          accessoryAdjust: null,
          thunderboltReady: i === 0,
          reducedMotion
        });
        const maxAllowedY = reducedMotion ? SA.MAX_VERTICAL_STRETCH_REDUCED : SA.MAX_VERTICAL_STRETCH;
        for (const sc of env.recordedScales) {
          // Accessory sunglasses also call ctx.scale(pxUnit, pxUnit); check character scale calls
          // Character scale calls have |sx| <= 1.35 and sy <= 1.35
          if (Math.abs(sc.sx) <= 1.5 && sc.sy <= 1.5) {
            assert.ok(
              sc.sy <= maxAllowedY + 1e-9,
              `${ch.id} (reduced=${reducedMotion}) pose #${i} exceeded vertical stretch cap: ${sc.sy} > ${maxAllowedY}`
            );
          }
        }
      }
    }
  }
});

test('batch4 audit regressions: zero-alloc reuse, nap:entering no double-squish, thumbnail/tuner unaffected', () => {
  // 1. In-place object reuse for hot-path helpers
  const outAnchors = {};
  assert.equal(SA.resolveAnchors(null, null, outAnchors), outAnchors);
  const outDeform = {};
  assert.equal(SA.computePoseDeform({ gazeX: 0.5 }, { userScale: 1 }, outDeform), outDeform);

  // 2. Single-image nap:entering avoids double-flatten when stateKey==='nap', while multi-frame applies flatten
  const singleNapEnter = SA.computePoseDeform(
    { napPhase: 'entering', napProgress: 1 },
    { isMultiFrame: false, stateKey: 'nap', userScale: 1 }
  );
  assert.equal(singleNapEnter.scaleY, 1);
  assert.equal(singleNapEnter.napOverlay, 'entering');

  const mfNapEnter = SA.computePoseDeform(
    { napPhase: 'entering', napProgress: 1 },
    { isMultiFrame: true, stateKey: 'nap', userScale: 1 }
  );
  assert.ok(mfNapEnter.scaleY < 1, 'multi-frame nap entering should flatten gently');

  // 3. Thumbnail & tuner preview render cleanly for custom single-image with anchors & without anchors
  const env = loadBrowserModules([
    'web/engine/perf-budget.js',
    'web/engine/sprite-maps.js',
    'web/engine/sprite-renderer.js',
    'web/characters/registry.js'
  ]);
  const renderer = env.window.PetApp.spriteRenderer;
  const reg = env.window.PetApp.characters;
  const defWithAnchors = reg.registerCustom({
    id: 'custom-thumb-test',
    name: '缩略图测试',
    rows: 1,
    cols: 1,
    frameWidth: 128,
    frameHeight: 128,
    sheetDataUrl: VALID_PNG_DATA_URL,
    anchors: {
      headTop: { x: 0.45, y: 0.12 },
      feet: { x: 0.5, y: 0.94 },
      centerOfMass: { x: 0.48, y: 0.54 },
      facing: null
    }
  });
  const thumbCanvas = env.window.document.createElement('canvas');
  thumbCanvas.width = 48;
  thumbCanvas.height = 48;
  assert.equal(renderer.renderThumbnail(thumbCanvas, defWithAnchors, { crown: true, shades: true }, null), true);
  renderer.renderTunerPreview(thumbCanvas, defWithAnchors, { crown: true, shades: true }, null, 'shades');
  const adj = renderer.canvasPointToAdjust(thumbCanvas, defWithAnchors, 'shades', 24, 20);
  assert.ok(adj && Number.isFinite(adj.dx) && Number.isFinite(adj.dy));
});

