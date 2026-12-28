'use strict';
// R23 content expansion: +245 dual-voice scene lines (anti-repeat).
// R65: letters/holiday skits deleted with the town/duo layer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const base = require(path.join(ROOT, 'web/data/dialogue-pools.js'));
const expansion = require(path.join(ROOT, 'web/data/dialogue-expansion.js'));

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function allLines(packs) {
  const out = [];
  for (const [voice, pack] of Object.entries(packs)) {
    for (const [scene, ls] of Object.entries(pack.scenes)) {
      for (const l of ls) out.push({ voice, scene, ...l });
    }
  }
  return out;
}

test('r23 expansion: 245 lines, 19 scenes x 2 voices x 6 + thin-scene top-up, neutral untouched', () => {
  assert.deepEqual(Object.keys(expansion.packs).sort(), ['juzi', 'tuanzi']);
  const ls = allLines(expansion.packs);
  assert.equal(ls.length, 245);
  for (const voice of ['tuanzi', 'juzi']) {
    const scenes = expansion.packs[voice].scenes;
    assert.equal(Object.keys(scenes).length, 19, voice);
    // Every expansion scene exists in the base pool (no orphan scenes the
    // behavior table can never trigger).
    for (const scene of Object.keys(scenes)) {
      assert.ok(base.packs[voice].scenes[scene], `${voice}:${scene} orphan`);
      assert.ok(scenes[scene].length >= 6, `${voice}:${scene}`);
    }
  }
});

test('r23 expansion: unique ids/texts vs base, short, no emoji/guilt', () => {
  const seenText = new Set(allLines(base.packs).map((l) => l.text));
  const seenId = new Set(allLines(base.packs).map((l) => l.id));
  for (const l of allLines(expansion.packs)) {
    assert.ok(!seenText.has(l.text), `duplicate text: ${l.text}`);
    assert.ok(!seenId.has(l.id), `duplicate id: ${l.id}`);
    seenText.add(l.text); seenId.add(l.id);
    assert.ok([...l.text].length <= 26, l.text);
    assert.ok(!EMOJI.test(l.text), l.text);
    assert.ok(!/失望|惩罚|扣分|活该|不许/.test(l.text), l.text);
    assert.ok(l.dailyCap >= 1 && l.dailyCap <= 3, l.id);
  }
});

test('r23 merged depth: every core scene holds 11+ lines per voice', () => {
  for (const voice of ['tuanzi', 'juzi']) {
    for (const scene of Object.keys(expansion.packs[voice].scenes)) {
      const merged = base.packs[voice].scenes[scene].length +
        expansion.packs[voice].scenes[scene].length;
      assert.ok(merged >= 11, `${voice}:${scene} only ${merged}`);
    }
  }
});

