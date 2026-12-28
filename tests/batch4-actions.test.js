// Batch4 (post-cut): the anchor-estimation / single-image deform /
// import-pipeline tests served the custom-import pipeline and were
// deleted with it (2026-12-28). What remains is the director-level
// quiet-suppression guarantee for the built-in companions.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const AD = require(path.join(__dirname, '..', 'web', 'engine', 'action-director.js'));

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
});
