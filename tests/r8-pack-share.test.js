'use strict';
// R8 pet packs + sharing: pack format v2 (character + dialogue pack +
// behavior pack), third-party safety (no P0/P1.5, XSS text rules, size
// caps, anti-spam normalisation), local share codes, share-card layouts
// (3 sizes x postcard/wanted) and the zero-dep local GIF encoder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const petPack = require(path.join(ROOT, 'web/engine/pet-pack.js'));
const shareCard = require(path.join(ROOT, 'web/engine/share-card.js'));
const gifEncoder = require(path.join(ROOT, 'web/engine/gif-encoder.js'));
const behaviorEngine = require(path.join(ROOT, 'web/engine/behavior-engine.js'));

// 1x1 transparent PNG data URL (valid header for structural checks)
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function sampleCharacter() {
  return {
    id: 'custom-test1',
    name: '小橘子',
    rows: 1, cols: 1, fps: 4, facing: 'right',
    rowMap: { idle: 0, walk: 0, happy: 0, drag: 0, nap: 0 },
    frameWidth: 1, frameHeight: 1, baseScale: 100,
    greeting: '你好呀！',
    chatLines: ['今天也要开心呀', '桌边巡逻中'],
    sheetDataUrl: TINY_PNG
  };
}

function samplePack() {
  const dialogues = petPack.starterDialogues({
    idle_chatter: ['镇口风滚草又滚过三团。', '帽檐沾灰了，掸两下。'],
    petted: ['嘿嘿，摸头好舒服。'],
    focus_done: ['专注完成，赏金到手。']
  });
  return petPack.buildPack({
    manifest: { packId: 'test-pack', name: '测试宠物包', author: 'Rick' },
    character: sampleCharacter(),
    dialogues
  });
}

test('pack v2: build + validate roundtrip with starter behaviors', () => {
  const pack = samplePack();
  assert.equal(pack.format, 'dango-pet-pack-v2');
  assert.ok(Array.isArray(pack.behaviors) && pack.behaviors.length === 3);
  const res = petPack.validatePackData(pack, { builtinPools: ['idle_chatter'] });
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  const stats = petPack.packStats(res.pack);
  assert.equal(stats.hasCharacter, true);
  assert.equal(stats.lineCount, 4);
  assert.equal(stats.behaviorCount, 3);
});

test('pack: parsePackText accepts v2 file text', () => {
  const res = petPack.parsePackText(JSON.stringify(samplePack()));
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.equal(res.legacy, false);
});

test('pack: legacy v1 wrapper and bare character still import', () => {
  const v1 = petPack.parsePackText(JSON.stringify({
    format: 'dango-pet-char-v1', character: sampleCharacter()
  }));
  assert.equal(v1.valid, true, JSON.stringify(v1.errors));
  assert.equal(v1.legacy, true);
  assert.equal(v1.pack.character.name, '小橘子');

  const bare = petPack.parsePackText(JSON.stringify(sampleCharacter()));
  assert.equal(bare.valid, true, JSON.stringify(bare.errors));
  assert.equal(bare.legacy, true);
});

test('pack: empty pack and bad format rejected', () => {
  const empty = petPack.validatePackData({
    format: 'dango-pet-pack-v2',
    manifest: { packId: 'empty-pack', name: '空包', schemaVersion: '1.0' }
  });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.some((e) => e.code === 'EMPTY_PACK'));

  const bad = petPack.parsePackText(JSON.stringify({ format: 'evil-v9', character: sampleCharacter() }));
  assert.equal(bad.valid, false);
});

test('pack: third-party P0 and P1.5 behaviors rejected', () => {
  for (const priority of ['P0', 'P1.5']) {
    const pack = samplePack();
    pack.behaviors = [{
      id: 'pack.evil', trigger: { type: 'idle' }, category: 'idle_talk',
      priority, weight: 10, cooldownMs: 60000, actionRef: 'none',
      dialoguePool: 'idle_chatter',
      interrupt: { interruptibleBy: 'higher_only', onInterrupt: 'abort' }
    }];
    const res = petPack.validatePackData(pack);
    assert.equal(res.valid, false, priority);
    assert.ok(res.errors.some((e) => e.code === 'PRIVILEGED_PRIORITY'), priority);
  }
});

test('pack: XSS dialogue text rejected, character text cleaned', () => {
  const pack = samplePack();
  pack.dialogues.scenes.idle_chatter[0].text = '<script>alert(1)</script>';
  const res = petPack.validatePackData(pack);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.code === 'XSS'));

  const pack2 = samplePack();
  pack2.character.name = '<b>小橘子</b>';
  pack2.character.chatLines = ['我爱你 <3'];
  const res2 = petPack.validatePackData(pack2);
  assert.equal(res2.valid, true, JSON.stringify(res2.errors));
  assert.ok(!res2.pack.character.name.includes('<'));
  assert.ok(!res2.pack.character.chatLines[0].includes('<'));
});

test('pack: prototype pollution keys rejected anywhere', () => {
  const text = JSON.stringify(samplePack()).replace(
    '"manifest":{', '"manifest":{"__proto__":{"polluted":true},');
  const res = petPack.parsePackText(text);
  assert.equal(res.valid, false);
  assert.equal({}.polluted, undefined);
});

test('pack: privilege flags stripped from character', () => {
  const pack = samplePack();
  pack.character.proOnly = true;
  pack.character.hidden = true;
  pack.character.hasThunderbolt = true;
  pack.character.sheetUrl = 'https://evil.example/x.png';
  const res = petPack.validatePackData(pack);
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.equal(res.pack.character.proOnly, undefined);
  assert.equal(res.pack.character.hidden, undefined);
  assert.equal(res.pack.character.sheetUrl, undefined);
});

test('pack: anti-spam normalisation floors cooldown, ceilings caps', () => {
  const pack = samplePack();
  pack.behaviors[0].cooldownMs = 1000;
  pack.behaviors[0].dailyCap = 200;
  pack.behaviors[0].weight = 1000;
  delete pack.behaviors[1].dailyCap;
  const res = petPack.validatePackData(pack);
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.equal(res.pack.behaviors[0].cooldownMs, petPack.MIN_BEHAVIOR_COOLDOWN_MS);
  assert.equal(res.pack.behaviors[0].dailyCap, 30);
  assert.equal(res.pack.behaviors[0].weight, 200);
  assert.equal(res.pack.behaviors[1].dailyCap, 30);
  assert.ok(res.warnings.length >= 3);
});

test('pack: size caps enforced before and inside parse', () => {
  const huge = ' '.repeat(petPack.MAX_PACK_TEXT_BYTES + 1);
  const res = petPack.parsePackText(huge);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.code === 'PACK_TOO_LARGE'));

  const pack = samplePack();
  pack.dialogues.scenes.idle_chatter[0].text = '镇'.repeat(10);
  pack.manifest.description = 'x'.repeat(200);
  const res2 = petPack.validatePackData(pack);
  assert.ok(res2.pack.manifest.description.length <= 140);
});

test('pack: unknown dialogue pool rejected, builtin pool allowed', () => {
  const pack = samplePack();
  pack.behaviors[0].dialoguePool = 'no_such_pool';
  assert.equal(petPack.validatePackData(pack).valid, false);

  const pack2 = samplePack();
  pack2.behaviors[0].dialoguePool = 'afternoon';
  assert.equal(petPack.validatePackData(pack2, { builtinPools: ['afternoon'] }).valid, true);
  assert.equal(petPack.validatePackData(pack2).valid, false);
});

test('pack: starter dialogues dedupe, cap length, skip short lines', () => {
  const d = petPack.starterDialogues({
    idle_chatter: ['同一句话出现了。', '同一句话出现了。', '短', '这是一句超过二十八个字宽度的台词应该被截断处理掉多余部分啊']
  });
  assert.equal(d.scenes.idle_chatter.length, 2);
  assert.ok(d.scenes.idle_chatter[1].text.length <= 28);
  assert.equal(petPack.starterDialogues({ idle_chatter: [] }), null);
});

test('share code: encode/decode roundtrip (dialogue pack)', async () => {
  const pack = petPack.buildPack({
    manifest: { packId: 'code-pack', name: '分享码包' },
    dialogues: petPack.starterDialogues({ idle_chatter: ['分享码测试台词。'] })
  });
  const enc = await petPack.encodeShareCode(pack);
  assert.ok(enc.code.startsWith('DANGO1'));
  assert.equal(enc.tooLarge, false);
  const dec = await petPack.decodeShareCode(enc.code);
  assert.equal(dec.ok, true, dec.error);
  const res = petPack.parsePackText(dec.text);
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.equal(res.pack.manifest.packId, 'code-pack');
});

test('share code: tampered code fails CRC, garbage rejected', async () => {
  const pack = petPack.buildPack({
    manifest: { packId: 'code-pack', name: '分享码包' },
    dialogues: petPack.starterDialogues({ idle_chatter: ['分享码测试台词。'] })
  });
  const enc = await petPack.encodeShareCode(pack);
  const parts = enc.code.split('.');
  const flipped = parts[1].slice(0, 4) + (parts[1][4] === 'A' ? 'B' : 'A') + parts[1].slice(5);
  const tampered = await petPack.decodeShareCode([parts[0], flipped, parts[2]].join('.'));
  assert.equal(tampered.ok, false);

  assert.equal((await petPack.decodeShareCode('hello')).ok, false);
  assert.equal((await petPack.decodeShareCode('')).ok, false);
  assert.equal((await petPack.decodeShareCode('DANGO1.' + 'A'.repeat(200001) + '.12345678')).ok, false);
});

test('share code: character pack flagged too large for paste', async () => {
  const pack = samplePack();
  // Incompressible payload (repeated/patterned chars would deflate away)
  const b64 = require('node:crypto').randomBytes(90000).toString('base64');
  pack.character.sheetDataUrl = 'data:image/png;base64,' + b64;
  const enc = await petPack.encodeShareCode(pack);
  assert.equal(enc.tooLarge, true);
});

test('behavior engine: registered pack speaks only for its pet voice', () => {
  const pack = samplePack();
  const eng = behaviorEngine.createBehaviorEngine({
    behaviors: { schemaVersion: '1.0', behaviors: [] },
    dialoguePacks: {
      neutral: { schemaVersion: '1.0', petId: 'neutral', scenes: {} }
    },
    rng: () => 0.01
  });
  eng.registerPack({
    packId: pack.manifest.packId,
    behaviors: pack.behaviors,
    dialogues: pack.dialogues
  });
  const snap = (petId) => ({
    petId, hour: 10, minute: 0, weekday: 1, focus: false, quiet: false,
    energy: 80, mood: 80, bondLevel: 0, petState: 'idle', edge: 'none',
    idleMs: 60000, awayHours: 0, combo: 0, weather: 'unknown',
    activePriority: null, event: {}
  });
  // Wrong voice: pack behaviors must not fire for another pet.
  const other = eng.dispatchInteraction('pet', {}, snap('neutral'), 1000000);
  assert.equal(other, null);
  // Pack voice: petted reply fires with pack line.
  const mine = eng.dispatchInteraction('pet', {}, snap('pack:test-pack'), 1001000);
  assert.ok(mine, 'pack behavior should fire for pack voice');
  assert.ok(mine.speech && mine.speech.text.includes('摸头'));
  eng.unregisterPack('test-pack');
  const after = eng.dispatchInteraction('pet', {}, snap('pack:test-pack'), 2000000);
  assert.equal(after, null);
});

// ---- share card ----
function fakeCtx() {
  const calls = { texts: [], rects: 0 };
  const gradient = { addColorStop() {} };
  return {
    calls,
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
    textAlign: '', textBaseline: '',
    save() {}, restore() {}, translate() {}, rotate() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, fill() {}, stroke() {},
    fillRect() { calls.rects++; },
    strokeRect() { calls.rects++; },
    createLinearGradient() { return gradient; },
    createRadialGradient() { return gradient; },
    measureText(t) { return { width: String(t).length * 20 }; },
    fillText(t) { calls.texts.push(String(t)); }
  };
}

test('share card: three sizes, postcard layout draws pet + caption', () => {
  for (const sizeId of ['xhs', 'wide', 'square']) {
    const ctx = fakeCtx();
    let petDrawn = 0;
    const out = shareCard.drawShareCard(ctx, {
      size: sizeId, style: 'postcard', petName: '团子',
      caption: '工作暂停，先摸一把再说', dateKey: '2026-12-27', openDays: 12
    }, () => { petDrawn++; });
    assert.equal(out.width, shareCard.SIZES[sizeId].width);
    assert.equal(out.height, shareCard.SIZES[sizeId].height);
    assert.equal(petDrawn, 1);
    assert.ok(ctx.calls.texts.some((t) => t.includes('团子')), sizeId);
    assert.ok(ctx.calls.texts.some((t) => t.includes('陪伴第 12 天')), sizeId);
    assert.ok(ctx.calls.texts.some((t) => t.includes('DangoPet')), sizeId);
  }
});

test('share card: wanted variant has WANTED, reason, bounty, stamp', () => {
  const ctx = fakeCtx();
  shareCard.drawShareCard(ctx, {
    size: 'xhs', style: 'wanted', petName: '牛仔小熊猫 · 团子',
    reason: '摸鱼被抓个正着', bountyMinutes: 45, stampText: '已就擒',
    dateKey: '2026-12-27'
  }, () => {});
  const all = ctx.calls.texts.join('|');
  assert.ok(all.includes('WANTED'));
  assert.ok(all.includes('通缉理由：摸鱼被抓个正着'));
  assert.ok(all.includes('赏金：专注 45 分钟'));
  assert.ok(all.includes('BOUNTY · 45 MIN FOCUS'));
  assert.ok(all.includes('已就擒'));
});

test('share card: bounty clamped 5..240, caption capped 36', () => {
  assert.equal(shareCard.clampBounty(1), 5);
  assert.equal(shareCard.clampBounty(9999), 240);
  assert.equal(shareCard.clampBounty('x'), 25);
  assert.equal(shareCard.cleanCaption('字'.repeat(60)).length, 36);
});

// ---- GIF encoder ----
// Minimal GIF parser + LZW decoder to verify encoder output honestly.
function decodeGif(bytes) {
  assert.equal(String.fromCharCode(...bytes.slice(0, 6)), 'GIF89a');
  const width = bytes[6] | (bytes[7] << 8);
  const height = bytes[8] | (bytes[9] << 8);
  const packed = bytes[10];
  const gctSize = packed & 0x80 ? 3 * (1 << ((packed & 0x07) + 1)) : 0;
  let pos = 13 + gctSize;
  const palette = [];
  for (let i = 0; i < gctSize / 3; i++) {
    palette.push([bytes[13 + i * 3], bytes[14 + i * 3], bytes[15 + i * 3]]);
  }
  const frames = [];
  let delayCs = null;
  while (pos < bytes.length) {
    const marker = bytes[pos];
    if (marker === 0x3b) break;
    if (marker === 0x21) {
      const label = bytes[pos + 1];
      if (label === 0xf9) {
        delayCs = bytes[pos + 4] | (bytes[pos + 5] << 8);
        pos += 8;
      } else {
        pos += 2;
        while (bytes[pos] !== 0) pos += bytes[pos] + 1;
        pos += 1;
      }
      continue;
    }
    assert.equal(marker, 0x2c, 'expected image descriptor');
    const fw = bytes[pos + 5] | (bytes[pos + 6] << 8);
    const fh = bytes[pos + 7] | (bytes[pos + 8] << 8);
    pos += 10;
    const minCodeSize = bytes[pos++];
    const data = [];
    while (bytes[pos] !== 0) {
      const len = bytes[pos++];
      for (let i = 0; i < len; i++) data.push(bytes[pos++]);
    }
    pos += 1;
    frames.push({ width: fw, height: fh, indices: lzwDecode(data, minCodeSize, fw * fh) });
  }
  return { width, height, palette, frames, delayCs };
}

function lzwDecode(data, minCodeSize, expected) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let dict;
  let nextCode;
  let codeSize;
  const reset = () => {
    dict = [];
    for (let i = 0; i < clearCode; i++) dict.push([i]);
    dict.push(null); // clear
    dict.push(null); // eoi
    nextCode = eoiCode + 1;
    codeSize = minCodeSize + 1;
  };
  reset();
  const out = [];
  let bitPos = 0;
  const readCode = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const byte = data[Math.floor(bitPos / 8)];
      const bit = (byte >> (bitPos % 8)) & 1;
      code |= bit << i;
      bitPos++;
    }
    return code;
  };
  let prev = null;
  while (out.length < expected) {
    const code = readCode();
    if (code === clearCode) { reset(); prev = null; continue; }
    if (code === eoiCode) break;
    let entry;
    if (dict[code]) entry = dict[code];
    else if (code === nextCode && prev) entry = prev.concat(prev[0]);
    else throw new Error('bad LZW code ' + code);
    for (const v of entry) out.push(v);
    if (prev) {
      dict[nextCode++] = prev.concat(entry[0]);
      // Decoder lags the encoder by one dictionary entry, so the code
      // width grows one entry earlier than on the encode side.
      if (nextCode >= (1 << codeSize) && codeSize < 12) codeSize++;
    }
    prev = entry;
  }
  return out;
}

function solidFrame(w, h, rgb) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

test('gif: encodes frames with correct header, delay, pixels', () => {
  const w = 32;
  const h = 24;
  const frames = [
    solidFrame(w, h, [224, 138, 76]),
    solidFrame(w, h, [62, 74, 107]),
    solidFrame(w, h, [122, 155, 109])
  ];
  const bytes = gifEncoder.encodeGif({ width: w, height: h, frames, delayCs: 7, loop: 0 });
  const gif = decodeGif(bytes);
  assert.equal(gif.width, w);
  assert.equal(gif.height, h);
  assert.equal(gif.frames.length, 3);
  assert.equal(gif.delayCs, 7);
  const expected = [[224, 138, 76], [62, 74, 107], [122, 155, 109]];
  gif.frames.forEach((frame, fi) => {
    assert.equal(frame.indices.length, w * h);
    const color = gif.palette[frame.indices[0]];
    assert.deepEqual(color, expected[fi]);
    assert.ok(frame.indices.every((v) => v === frame.indices[0]));
  });
});

test('gif: gradient frame survives LZW roundtrip (dictionary growth)', () => {
  const w = 120;
  const h = 90;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      data[o] = (x * 2) % 256;
      data[o + 1] = (y * 3) % 256;
      data[o + 2] = ((x + y) * 5) % 256;
      data[o + 3] = 255;
    }
  }
  const bytes = gifEncoder.encodeGif({ width: w, height: h, frames: [data, data], delayCs: 7 });
  const gif = decodeGif(bytes);
  assert.equal(gif.frames.length, 2);
  assert.equal(gif.frames[0].indices.length, w * h);
  assert.ok(gif.palette.length <= 256);
  // Two identical frames encode to identical index streams.
  assert.deepEqual(gif.frames[0].indices, gif.frames[1].indices);
});

test('gif: chunked encoder reports progress and honours cancel', async () => {
  const frames = [solidFrame(16, 16, [10, 20, 30]), solidFrame(16, 16, [40, 50, 60])];
  let progressCalls = 0;
  const bytes = await gifEncoder.encodeGifChunked(
    { width: 16, height: 16, frames, delayCs: 7 },
    () => { progressCalls++; return true; }
  );
  assert.equal(progressCalls, 2);
  assert.equal(decodeGif(bytes).frames.length, 2);

  await assert.rejects(
    gifEncoder.encodeGifChunked({ width: 16, height: 16, frames, delayCs: 7 }, () => false),
    /cancelled/
  );
});

test('gif: input caps enforced', () => {
  assert.throws(() => gifEncoder.encodeGif({ width: 9999, height: 10, frames: [solidFrame(4, 4, [0, 0, 0])] }));
  assert.throws(() => gifEncoder.encodeGif({ width: 4, height: 4, frames: [] }));
  assert.throws(() => gifEncoder.encodeGif({ width: 4, height: 4, frames: [new Uint8Array(4)] }));
});

// ---- wiring ----
test('wiring: index loads R8 modules, app expects post-office tab', () => {
  const index = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  for (const src of ['engine/pet-pack.js', 'engine/share-card.js',
    'engine/gif-encoder.js', 'tools/post-office.js']) {
    assert.ok(index.includes(src), src);
  }
  const app = fs.readFileSync(path.join(ROOT, 'web/app.js'), 'utf8');
  assert.ok(app.includes("'post-office'"));
  assert.ok(app.includes('petPack'));
  const engine = fs.readFileSync(path.join(ROOT, 'web/engine/pet-engine.js'), 'utf8');
  // R41: pack host wiring moved verbatim to pack-host.js.
  const packHost = fs.readFileSync(path.join(ROOT, 'web/engine/pack-host.js'), 'utf8');
  assert.ok(packHost.includes('petPacks.v1'));
  assert.ok(engine.includes("return 'pack:' + packHost.packVoiceByCharId[activeChar.id]"));
  const importer = fs.readFileSync(path.join(ROOT, 'web/tools/importer.js'), 'utf8');
  assert.ok(importer.includes('starterDialogues'));
  assert.ok(importer.includes('installPack'));
});
