#!/usr/bin/env node
// sticker-cat-qa.mjs — headless screenshot QA for the sticker orange cat.
// No browser in this environment, so: record the exact Canvas2D calls
// bone-cat makes into an SVG (transforms baked, paths sampled), then
// rasterise with ffmpeg/librsvg. What you see is what drawCat emitted —
// same code path as web/demo-sticker-cat.html, deterministic scenes.
//
// Usage: node scripts/sticker-cat-qa.mjs [--out <dir>]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const bone = require('../web/engine/bone-cat.js');

const outIdx = process.argv.indexOf('--out');
const OUT = outIdx >= 0 ? process.argv[outIdx + 1]
  : path.join(process.cwd(), 'qa-screenshots');
fs.mkdirSync(OUT, { recursive: true });

// ---- minimal recording Canvas2D -> SVG -----------------------------------
function makeRecorder(w, h) {
  const els = [];
  let clipSeq = 0;
  const defs = ['<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#2c2145"/><stop offset="0.62" stop-color="#4a2c50"/>' +
    '<stop offset="1" stop-color="#6e3b4a"/></linearGradient>'];
  let m = [1, 0, 0, 1, 0, 0]; // a b c d e f
  const stack = [];
  let pathD = '';
  const state = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1,
                  lineCap: 'butt', lineJoin: 'miter', font: '16px sans-serif', clip: null };
  const mul = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
                         p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
                         p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
  const pt = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const f = (n) => Math.round(n * 10) / 10;
  const P = (x, y) => { const [a, b] = pt(x, y); return `${f(a)} ${f(b)}`; };
  function paint(style) {
    const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(style);
    if (rgba) return `rgb(${rgba[1]},${rgba[2]},${rgba[3]})" fill-opacity="${rgba[4]}`;
    return style;
  }
  function strokePaint(style) {
    const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(style);
    if (rgba) return `rgb(${rgba[1]},${rgba[2]},${rgba[3]})" stroke-opacity="${rgba[4]}`;
    return style;
  }
  const clipAttr = () => state.clip ? ` clip-path="url(#${state.clip})"` : '';
  const ctx = {
    get fillStyle() { return state.fillStyle; }, set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; }, set strokeStyle(v) { state.strokeStyle = v; },
    get lineWidth() { return state.lineWidth; }, set lineWidth(v) { state.lineWidth = v; },
    get lineCap() { return state.lineCap; }, set lineCap(v) { state.lineCap = v; },
    get lineJoin() { return state.lineJoin; }, set lineJoin(v) { state.lineJoin = v; },
    get font() { return state.font; }, set font(v) { state.font = v; },
    save() { stack.push({ m: m.slice(), s: { ...state } }); },
    restore() { const top = stack.pop(); if (top) { m = top.m; Object.assign(state, top.s); } },
    translate(x, y) { m = mul(m, [1, 0, 0, 1, x, y]); },
    rotate(a) { const c = Math.cos(a), s = Math.sin(a); m = mul(m, [c, s, -s, c, 0, 0]); },
    scale(x, y) { m = mul(m, [x, 0, 0, y, 0, 0]); },
    beginPath() { pathD = ''; },
    moveTo(x, y) { pathD += `M${P(x, y)}`; },
    lineTo(x, y) { pathD += `L${P(x, y)}`; },
    bezierCurveTo(a, b, c, d, e, g) { pathD += `C${P(a, b)} ${P(c, d)} ${P(e, g)}`; },
    quadraticCurveTo(a, b, c, d) { pathD += `Q${P(a, b)} ${P(c, d)}`; },
    closePath() { pathD += 'Z'; },
    arc(x, y, r, a0, a1) { ctx.ellipse(x, y, r, r, 0, a0, a1); },
    ellipse(x, y, rx, ry, rot, a0, a1) {
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const a = a0 + (a1 - a0) * (i / steps);
        const lx = Math.cos(a) * rx, ly = Math.sin(a) * ry;
        const px = x + lx * Math.cos(rot) - ly * Math.sin(rot);
        const py = y + lx * Math.sin(rot) + ly * Math.cos(rot);
        pathD += `${i === 0 ? 'M' : 'L'}${P(px, py)}`;
      }
      if (Math.abs(a1 - a0) > Math.PI * 1.9) pathD += 'Z';
    },
    clip() {
      const id = `clip${clipSeq++}`;
      defs.push(`<clipPath id="${id}"><path d="${pathD}"/></clipPath>`);
      state.clip = id;
    },
    fill() { els.push(`<path d="${pathD}" fill="${paint(state.fillStyle)}"${clipAttr()}/>`); },
    stroke() {
      const wScale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
      els.push(`<path d="${pathD}" fill="none" stroke="${strokePaint(state.strokeStyle)}" ` +
        `stroke-width="${f(state.lineWidth * wScale)}" stroke-linecap="${state.lineCap}" ` +
        `stroke-linejoin="${state.lineJoin}"${clipAttr()}/>`);
    },
    fillRect(x, y, rw, rh) {
      const [x0, y0] = pt(x, y), [x1, y1] = pt(x + rw, y + rh);
      els.push(`<rect x="${f(Math.min(x0, x1))}" y="${f(Math.min(y0, y1))}" ` +
        `width="${f(Math.abs(x1 - x0))}" height="${f(Math.abs(y1 - y0))}" fill="${paint(state.fillStyle)}"/>`);
    },
    fillText(text, x, y) {
      const size = /(\d+(?:\.\d+)?)px/.exec(state.font);
      const [tx, ty] = pt(x, y);
      els.push(`<text x="${f(tx)}" y="${f(ty)}" font-family="sans-serif" font-weight="700" ` +
        `font-size="${size ? size[1] : 16}" fill="${paint(state.fillStyle)}">${text}</text>`);
    },
  };
  return {
    ctx,
    svg: () => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" ` +
      `viewBox="0 0 ${w} ${h}"><defs>${defs.join('')}</defs>${els.join('')}</svg>`,
  };
}

// ---- scenes (mirror web/demo-sticker-cat.html) ----------------------------
const SCALE = 1.25, FLOOR = 374;
const seeded = () => { let s = 42; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; };
const SCENES = {
  idle:  { advance: 1.2, setup() {} },
  chase: { advance: 0.32, setup(c) { c.setTarget(690, FLOOR, { kind: 'cursor' }); } },
  jump:  { advance: 0.5, setup(c) { c.jump(1); } },
  roll:  { advance: 0.29, setup(c) { c.roll(1); } },
  paw:   { advance: 0.11, setup(c) { c.tap('right'); } },
  sleep: { advance: 3.2, setup(c) { c.sleep(); } },
  lie:   { advance: 9.5, setup(c) { c.setTarget(215, FLOOR, { kind: 'cursor' }); } },
  yarn:  { advance: 1.55, setup(c) { c.setYarnBall(bone.createYarnBall(520, FLOOR - 26)); } },
};

for (const [name, scene] of Object.entries(SCENES)) {
  const cat = bone.createBoneCat({ rng: seeded(), x: 180, y: FLOOR, floorY: FLOOR,
                                   bounds: { minX: 64, maxX: 704 } });
  scene.setup(cat);
  for (let t = 0; t < scene.advance; t += 1 / 60) cat.update(1 / 60);

  const { ctx, svg } = makeRecorder(960, 540);
  ctx.fillStyle = 'url(#sky)'; ctx.fillRect(0, 0, 960, 540);
  ctx.fillStyle = 'rgba(255,240,210,0.75)';
  for (let i = 0; i < 46; i++) {
    ctx.beginPath(); ctx.arc((i * 173) % 940 + 10, (i * 97) % 240 + 14, i % 5 === 0 ? 2 : 1.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#f7e3ae'; ctx.beginPath(); ctx.arc(856, 78, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c2145'; ctx.beginPath(); ctx.arc(872, 68, 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2a52';
  ctx.beginPath(); ctx.ellipse(180, 500, 420, 90, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(820, 510, 460, 105, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#54386b'; ctx.fillRect(0, FLOOR * SCALE, 960, 540 - FLOOR * SCALE);
  ctx.fillStyle = 'rgba(255,217,160,0.5)'; ctx.fillRect(0, FLOOR * SCALE, 960, 3);
  if (cat.yarnBall) bone.drawYarnBall(ctx, cat.yarnBall, SCALE, { sticker: cat.sticker });
  cat.drawMotion(ctx, SCALE);
  if (cat.state === 'sleep-curl') {
    const m = cat.motion, bob = Math.sin(cat.time * 1.6) * 4;
    ctx.fillStyle = '#ffd9a0'; ctx.font = '700 24px system-ui';
    ctx.fillText('z', (m.x + 52) * SCALE, (m.y - 118) * SCALE + bob);
    ctx.font = '700 34px system-ui';
    ctx.fillText('Z', (m.x + 78) * SCALE, (m.y - 148) * SCALE + bob);
  }
  // Scene label strip so the sequence reads without a caption.
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(14, 14, 250, 34);
  ctx.fillStyle = '#ffd9a0'; ctx.font = '700 19px system-ui';
  const mm = cat.motion;
  ctx.fillText(`${name} · ${cat.state} · ${mm.phase}`, 26, 38);

  const svgPath = path.join(OUT, `sticker-cat-${name}.svg`);
  const pngPath = path.join(OUT, `sticker-cat-${name}.png`);
  fs.writeFileSync(svgPath, svg());
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', svgPath, pngPath]);
  console.log(`${name}: state=${cat.state} phase=${mm.phase} x=${Math.round(mm.x)} ` +
    `v=${Math.round(mm.speed)} stretch=${mm.stretch.toFixed(2)} h=${Math.round(mm.height)} -> ${pngPath}`);
}
