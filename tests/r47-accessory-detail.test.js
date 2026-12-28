'use strict';
// R47: universal accessories at 2x density + actually equippable on the
// shipped characters. Before R47 only the self-use character defined
// crown/halo/shades/sprout, and the procedural draw branch never drew
// them, so the whole universal-accessory channel was dead in release.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const maps = require(path.join(root, 'web/engine/sprite-maps.js'));

test('r47 maps: 2x density, rectangular, palette-complete, hard edges', () => {
  const expect = {
    ACC_SHADES_MAP: [28, 10], ACC_SPROUT_MAP: [16, 12],
    ACC_CROWN_MAP: [22, 12], ACC_HALO_MAP: [24, 10]
  };
  for (const [name, [cols, rows]] of Object.entries(expect)) {
    const map = maps[name];
    const pal = maps[name.replace('_MAP', '_PAL')];
    assert.equal(map.length, rows, name + ' rows');
    for (const row of map) {
      assert.equal(row.length, cols, name + ' rectangular');
      for (const ch of row) {
        if (ch !== '.') assert.ok(pal[ch], name + ' palette has ' + ch);
      }
    }
    // Detail density: at least 5 palette shades per accessory.
    assert.ok(Object.keys(pal).length >= 5, name + ' palette shades');
    // Every palette color is opaque hex (hard pixel edges, no alpha).
    for (const hex of Object.values(pal)) assert.match(hex, /^#[0-9a-f]{6}$/i);
  }
  // Crown/halo/sprout are mirror-symmetric silhouettes.
  for (const name of ['ACC_CROWN_MAP', 'ACC_HALO_MAP', 'ACC_SPROUT_MAP']) {
    for (const row of maps[name]) {
      assert.equal(row, row.split('').reverse().join(''), name + ' symmetric');
    }
  }
});

test('r47 renderer: density-independent unit keeps legacy footprint', () => {
  const src = read('web/engine/sprite-renderer.js');
  // Shades column count derives from the map, not a hardcoded 14.
  assert.doesNotMatch(src, /const cols = 14;/);
  assert.match(src, /const cols = map\[0\]\.length;/);
  // Headgear unit scales by legacy width / map width; anchor offsets
  // in legacy p units are unchanged (sprout 8, crown 11, halo 12).
  assert.match(src, /const unit = p \* legacyCols \/ map\[0\]\.length;/);
  assert.match(src, /drawMap\(ACC_SPROUT_MAP, ACC_SPROUT_PAL, 8,/);
  assert.match(src, /drawMap\(ACC_CROWN_MAP, ACC_CROWN_PAL, 11,/);
  assert.match(src, /drawMap\(ACC_HALO_MAP, ACC_HALO_PAL, 12,/);
  assert.match(src, /ax - 4 \* p \+ sway \* 0\.4, ay - 6\.2 \* p/);
  assert.match(src, /ax - 5\.5 \* p, ay - 5\.8 \* p/);
  assert.match(src, /ax - 6 \* p, ay - 7\.5 \* p \+ bob/);
  // Overlap is proportional so 2x cells do not fatten.
  assert.match(src, /unit \+ Math\.min\(0\.3, unit \* 0\.12\)/);
});

test('r47 shipped characters can equip universal accessories', () => {
  const cowboy = read('web/characters/cowboy-panda.js');
  const cat = read('web/characters/orange-cat.js');
  for (const id of ['crown', 'halo', 'shades', 'sprout']) {
    assert.match(cowboy, new RegExp("id: '" + id + "'"), 'cowboy ' + id);
    assert.match(cat, new RegExp("id: '" + id + "'"), 'cat ' + id);
  }
  // Panda: authored anchors. Bone cat: dynamic cat.anchors() at draw.
  assert.match(cowboy, /accessoryAnchors: \{/);
  assert.match(cat, /anchorNames: \[/);
  // Procedural branch draws universal accessories + thumbnail preview.
  const renderer = read('web/engine/sprite-renderer.js');
  assert.match(renderer, /universal accessories on procedural characters/);
  assert.ok((renderer.match(/drawUniversalAccessories\(ctx/g) || []).length >= 2, 'procedural + thumbnail call sites');
  assert.match(renderer, /cat\.anchors\(\)/, 'bone accessories ride dynamic anchors');
  // Labels translated in both dictionaries (de keys stay subset of en).
  const en = read('web/data/i18n-en.js');
  const de = read('web/data/i18n-de.js');
  for (const label of ['小皇冠', '天使环', '像素墨镜', '小嫩芽']) {
    assert.ok(en.includes('"' + label + '"'), 'en ' + label);
    assert.ok(de.includes('"' + label + '"'), 'de ' + label);
  }
});
