'use strict';
// R33: pre-acceptance animation QA gate (scripts/anim-qa.mjs) —
// everything verifiable headlessly before Windows real-machine
// animation acceptance: spring dt matrix, envelope continuity,
// needsFullFrame invariant, gait continuity, deterministic replay.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('r33 anim-qa gate: all checks pass, machine-readable', () => {
  const out = execFileSync(process.execPath,
    [path.join(root, 'scripts/anim-qa.mjs'), '--json'],
    { cwd: root, encoding: 'utf8' });
  const report = JSON.parse(out);
  assert.equal(report.ok, true,
    report.checks.filter((c) => !c.ok).map((c) => c.name).join('; '));
  assert.ok(report.checks.length >= 28, 'checks ' + report.checks.length);
  const names = report.checks.map((c) => c.name).join('\n');
  for (const needle of ['spring tail: dt matrix', 'needsFullFrame while active',
    'gait ramp', 'gait sweep', 'deterministic replay', 'tick work']) {
    assert.ok(names.includes(needle), 'missing check ' + needle);
  }
});

test('r33 wiring: npm anim script, MODULES + README registered', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts.anim, 'node scripts/anim-qa.mjs');
  assert.match(read('MODULES.md'), /scripts\/anim-qa\.mjs/);
  assert.match(read('README.md'), /npm run anim/);
  const script = read('scripts/anim-qa.mjs');
  assert.match(script, /needsFullFrame/);
  assert.doesNotMatch(script, /console\.log\(.*TODO/);
});
