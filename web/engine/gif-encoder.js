/**
 * gif-encoder.js — R8 local GIF89a encoder (pure JS, UMD, zero deps).
 *
 * Why hand-rolled: share GIFs must be synthesized 100% locally (zero
 * upload) with no new dependency in the hot-update bundle. The scene is
 * flat storybook colour, so a single global 256-colour median-cut
 * palette across all frames is plenty and keeps files small.
 *
 * API:
 *   encodeGif({ width, height, frames, delayCs, loop })
 *     frames: array of Uint8ClampedArray/Uint8Array RGBA (width*height*4)
 *     delayCs: per-frame delay in centiseconds (15fps -> 7)
 *     loop: 0 = forever (default), null = play once
 *     -> Uint8Array of GIF bytes
 *   encodeGifChunked(opts, onProgress) -> Promise<Uint8Array>
 *     Same, but yields to the event loop between frames so the toolbox
 *     UI stays responsive; onProgress(done, total) may return false to
 *     cancel (rejects with Error('cancelled')).
 *
 * Alpha is composited over the caller-provided background colour
 * (default parchment) because GIF frames here are opaque scenes.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.gifEncoder = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  const MAX_WIDTH = 640;
  const MAX_HEIGHT = 640;
  const MAX_FRAMES = 90;

  function checkInput(opts) {
    const o = opts || {};
    const width = Math.floor(o.width);
    const height = Math.floor(o.height);
    if (!Number.isFinite(width) || width < 1 || width > MAX_WIDTH) {
      throw new Error('GIF width out of range');
    }
    if (!Number.isFinite(height) || height < 1 || height > MAX_HEIGHT) {
      throw new Error('GIF height out of range');
    }
    if (!Array.isArray(o.frames) || o.frames.length < 1 || o.frames.length > MAX_FRAMES) {
      throw new Error('GIF frame count out of range');
    }
    const need = width * height * 4;
    for (let i = 0; i < o.frames.length; i++) {
      if (!o.frames[i] || o.frames[i].length < need) {
        throw new Error('GIF frame ' + i + ' has insufficient pixel data');
      }
    }
    return { width, height, frames: o.frames };
  }

  // Sample pixels across frames (stride chosen for ~60k samples) and run
  // median-cut to at most 256 colours. Flat-colour scenes usually land
  // well under the cap, which also shrinks the palette table.
  function buildPalette(frames, width, height, bg) {
    const totalPx = width * height * frames.length;
    const stride = Math.max(1, Math.floor(totalPx / 60000));
    const samples = [];
    let pxIndex = 0;
    for (let f = 0; f < frames.length; f++) {
      const data = frames[f];
      for (let i = 0; i < width * height; i++, pxIndex++) {
        if (pxIndex % stride !== 0) continue;
        const o = i * 4;
        const a = data[o + 3] / 255;
        samples.push([
          Math.round(data[o] * a + bg[0] * (1 - a)),
          Math.round(data[o + 1] * a + bg[1] * (1 - a)),
          Math.round(data[o + 2] * a + bg[2] * (1 - a))
        ]);
      }
    }
    if (samples.length === 0) samples.push([bg[0], bg[1], bg[2]]);

    // Exact-colour shortcut: storybook scenes often fit directly.
    const exact = new Map();
    for (const s of samples) {
      const key = (s[0] << 16) | (s[1] << 8) | s[2];
      if (!exact.has(key)) exact.set(key, s);
      if (exact.size > 256) break;
    }
    if (exact.size <= 256) {
      return Array.from(exact.values());
    }

    let boxes = [samples];
    while (boxes.length < 256) {
      // Split the box with the largest channel range.
      let bestIdx = -1;
      let bestRange = -1;
      let bestChannel = 0;
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        if (box.length < 2) continue;
        const mins = [255, 255, 255];
        const maxs = [0, 0, 0];
        for (const p of box) {
          for (let c = 0; c < 3; c++) {
            if (p[c] < mins[c]) mins[c] = p[c];
            if (p[c] > maxs[c]) maxs[c] = p[c];
          }
        }
        for (let c = 0; c < 3; c++) {
          const range = maxs[c] - mins[c];
          if (range > bestRange) {
            bestRange = range;
            bestIdx = i;
            bestChannel = c;
          }
        }
      }
      if (bestIdx < 0 || bestRange <= 0) break;
      const box = boxes[bestIdx];
      box.sort((a, b) => a[bestChannel] - b[bestChannel]);
      const mid = Math.floor(box.length / 2);
      boxes.splice(bestIdx, 1, box.slice(0, mid), box.slice(mid));
    }

    return boxes.map((box) => {
      let r = 0, g = 0, b = 0;
      for (const p of box) { r += p[0]; g += p[1]; b += p[2]; }
      const n = Math.max(1, box.length);
      return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
    });
  }

  function paletteBits(count) {
    let bits = 1;
    while ((1 << bits) < count) bits++;
    return Math.max(2, bits); // GIF minimum code size floor handled by caller
  }

  function mapFrameToIndices(data, width, height, palette, bg, cache) {
    const indices = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) {
      const o = i * 4;
      const a = data[o + 3] / 255;
      const r = Math.round(data[o] * a + bg[0] * (1 - a));
      const g = Math.round(data[o + 1] * a + bg[1] * (1 - a));
      const b = Math.round(data[o + 2] * a + bg[2] * (1 - a));
      const key = (r << 16) | (g << 8) | b;
      let idx = cache.get(key);
      if (idx === undefined) {
        let best = 0;
        let bestDist = Infinity;
        for (let p = 0; p < palette.length; p++) {
          const dr = r - palette[p][0];
          const dg = g - palette[p][1];
          const db = b - palette[p][2];
          // Weighted distance approximates perceived difference.
          const dist = dr * dr * 3 + dg * dg * 4 + db * db * 2;
          if (dist < bestDist) {
            bestDist = dist;
            best = p;
            if (dist === 0) break;
          }
        }
        idx = best;
        if (cache.size < 65536) cache.set(key, idx);
      }
      indices[i] = idx;
    }
    return indices;
  }

  // GIF LZW: variable code width, dictionary reset at 4096 entries,
  // output packed into <=255-byte sub-blocks.
  function lzwEncode(indices, minCodeSize, out) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let nextCode = eoiCode + 1;
    let codeSize = minCodeSize + 1;
    let dict = new Map();

    let bitBuffer = 0;
    let bitCount = 0;
    const block = [];
    function emit(code) {
      bitBuffer |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        block.push(bitBuffer & 0xff);
        bitBuffer >>= 8;
        bitCount -= 8;
        if (block.length === 255) {
          out.push(255);
          for (const byte of block) out.push(byte);
          block.length = 0;
        }
      }
    }

    emit(clearCode);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const existing = dict.get(key);
      if (existing !== undefined) {
        prefix = existing;
        continue;
      }
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode);
        nextCode++;
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(clearCode);
        dict = new Map();
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
      }
      prefix = k;
    }
    emit(prefix);
    emit(eoiCode);
    if (bitCount > 0) block.push(bitBuffer & 0xff);
    if (block.length > 0) {
      out.push(block.length);
      for (const byte of block) out.push(byte);
    }
    out.push(0); // block terminator
  }

  function writeHeader(out, width, height, palette, loop) {
    const header = 'GIF89a';
    for (let i = 0; i < header.length; i++) out.push(header.charCodeAt(i));
    out.push(width & 0xff, (width >> 8) & 0xff, height & 0xff, (height >> 8) & 0xff);
    const bits = paletteBits(palette.length);
    const tableSize = 1 << bits;
    // GCT present, 8-bit colour resolution, GCT size = 2^(bits)
    out.push(0x80 | 0x70 | (bits - 1));
    out.push(0); // background colour index
    out.push(0); // pixel aspect ratio
    for (let i = 0; i < tableSize; i++) {
      const c = palette[i] || [0, 0, 0];
      out.push(c[0], c[1], c[2]);
    }
    if (loop !== null && loop !== undefined) {
      // NETSCAPE2.0 looping extension
      out.push(0x21, 0xff, 11);
      const app = 'NETSCAPE2.0';
      for (let i = 0; i < app.length; i++) out.push(app.charCodeAt(i));
      out.push(3, 1, loop & 0xff, (loop >> 8) & 0xff, 0);
    }
    return bits;
  }

  function writeFrame(out, width, height, indices, delayCs, minCodeSize) {
    // Graphic Control Extension: no transparency, disposal = none
    out.push(0x21, 0xf9, 4, 0x00, delayCs & 0xff, (delayCs >> 8) & 0xff, 0, 0);
    // Image descriptor
    out.push(0x2c, 0, 0, 0, 0, width & 0xff, (width >> 8) & 0xff,
      height & 0xff, (height >> 8) & 0xff, 0);
    out.push(minCodeSize);
    lzwEncode(indices, minCodeSize, out);
  }

  function prepare(opts) {
    const { width, height, frames } = checkInput(opts);
    const bg = Array.isArray(opts.background) && opts.background.length === 3
      ? opts.background : [247, 238, 221];
    const delayCs = Math.max(2, Math.min(1000, Math.round(opts.delayCs || 7)));
    const loop = opts.loop === null ? null : (opts.loop || 0);
    const palette = buildPalette(frames, width, height, bg);
    return { width, height, frames, bg, delayCs, loop, palette };
  }

  function encodeGif(opts) {
    const p = prepare(opts);
    const out = [];
    const bits = writeHeader(out, p.width, p.height, p.palette, p.loop);
    const minCodeSize = Math.max(2, bits);
    const cache = new Map();
    for (const frame of p.frames) {
      const indices = mapFrameToIndices(frame, p.width, p.height, p.palette, p.bg, cache);
      writeFrame(out, p.width, p.height, indices, p.delayCs, minCodeSize);
    }
    out.push(0x3b); // trailer
    return new Uint8Array(out);
  }

  async function encodeGifChunked(opts, onProgress) {
    const p = prepare(opts);
    const out = [];
    const bits = writeHeader(out, p.width, p.height, p.palette, p.loop);
    const minCodeSize = Math.max(2, bits);
    const cache = new Map();
    for (let i = 0; i < p.frames.length; i++) {
      const indices = mapFrameToIndices(p.frames[i], p.width, p.height, p.palette, p.bg, cache);
      writeFrame(out, p.width, p.height, indices, p.delayCs, minCodeSize);
      if (typeof onProgress === 'function') {
        const keepGoing = onProgress(i + 1, p.frames.length);
        if (keepGoing === false) throw new Error('cancelled');
      }
      // Yield so progress UI paints and the pet keeps animating.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    out.push(0x3b);
    return new Uint8Array(out);
  }

  return {
    encodeGif,
    encodeGifChunked,
    MAX_WIDTH,
    MAX_HEIGHT,
    MAX_FRAMES,
    // exposed for tests
    _buildPalette: buildPalette,
    _lzwEncode: lzwEncode
  };
});
