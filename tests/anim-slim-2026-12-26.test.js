// Post-cut (2026-12-28): imported-PNG accessory/preset tests deleted
// with the custom-import pipeline; flagship tuning checks remain.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const read = (p) => fs.readFileSync(p, 'utf8');

test('flagship animation tuning params in range', () => {
  const cow = read('web/characters/cowboy-panda.js');
  assert.match(cow, /walkHz: 9\.5/);
  assert.match(cow, /walkBobPx: 2/);
  assert.match(cow, /headLagSec: 0\.09/);
  assert.match(read('web/engine/sprite-renderer.js'), /turn compression/); // R77 envelope wording
  // R65: pixel cat deleted; bone cat under same id, walk is a bone state.
  assert.match(read('web/characters/orange-cat.js'), /id: 'pixel-cat'/);
  assert.match(read('web/characters/orange-cat.js'), /type: 'bone'/);
});
