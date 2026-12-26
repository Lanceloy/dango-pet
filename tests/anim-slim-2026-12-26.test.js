const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const read = (p) => fs.readFileSync(p, 'utf8');

test('imported PNG has no accessories or motion preset UI', () => {
  assert.match(read('web/characters/registry.js'), /accessories: \[\]/);
  assert.doesNotMatch(read('web/tools/wardrobe.js'), /motion-section|单图动效性格/);
  assert.doesNotMatch(read('web/tools/importer.js'), /imp-motion-preset|单图动效性格预设/);
  assert.match(read('web/engine/pet-engine.js'), /imported PNG: no accessories/);
});

test('legacy custom preset/accessory data is ignored safely', () => {
  const reg = read('web/characters/registry.js');
  assert.match(reg, /const motionPreset = 'jelly'/);
  // getCharAccessories merges only ids declared by the character (custom: none)
  assert.match(read('web/engine/pet-engine.js'), /\(activeChar\.accessories \|\| \[\]\)\.forEach/);
});

test('flagship animation tuning params in range', () => {
  const cow = read('web/characters/cowboy-panda.js');
  assert.match(cow, /walkHz: 9\.5/);
  assert.match(cow, /walkBobPx: 2/);
  assert.match(cow, /headLagSec: 0\.09/);
  assert.match(read('web/engine/sprite-renderer.js'), /turn anticipation/);
  assert.match(read('web/characters/pixel-cat/character.js'), /walk:.*fps: 9/);
});
