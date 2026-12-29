'use strict';
// Project Infinity's manifest: the committed pages match it, every claim has a proof that exists, and
// the counting rules refuse what they should.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const m = require('../scripts/infinity-manifest');
const { removeLater } = require('./tempdir');

const crit = (met, weight = 1, proof = met ? 'source: test/a.test.js' : null) => ({ text: 'It does the thing.', weight, met, proof });
const feature = (over = {}) => ({ id: '2-thing', area: 2, phase: 3, name: 'Thing', state: 'partial', percent: 0, optional: false, value: 3, effort: 'S', needs: 'nothing', owner: 'none',
  exists: 'Half of it.', remaining: 'The other half.', evidence: ['src/a.js:1'], dependencies: [], limits: '', pullRequests: [], commits: [], criteria: [crit(true), crit(false)], ...over });
const manifest = (...features) => ({ schema: 'liminal-infinity/1', updated: '2026-12-29', baseline: { commit: 'abc1234', hosted: { 'Linux x64': 'passed' } }, areas: [{ id: 2, name: 'Commands' }], phases: [{ id: 3, name: 'Third' }], features });
function folder() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-infinity-')); removeLater(root);
  for (const f of ['src/a.js', 'test/a.test.js']) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), '\n'); }
  fs.mkdirSync(path.join(root, 'docs/infinity'), { recursive: true });
  return root;
}

test('Infinity: the committed manifest holds, and its pages are current', () => {
  assert.deepStrictEqual(m.main(['--check']).wrong, []);
});

test('Infinity: a claim without a proof, with a proof that is gone, or that says more than its criteria, is refused', () => {
  const root = folder(), said = (over) => m.problems(manifest(feature(over)), root).join('\n');
  assert.strictEqual(said({}), '');
  assert.match(said({ criteria: [crit(true, 1, null), crit(false)] }), /met without a proof/);
  assert.match(said({ criteria: [crit(true, 1, 'trust me'), crit(false)] }), /met without a proof/);
  assert.match(said({ criteria: [crit(true, 1, 'source: test/gone.test.js'), crit(false)] }), /gone\.test\.js does not exist/);
  assert.match(said({ criteria: [crit(true), crit(false, 1, 'source: test/a.test.js')] }), /names a proof and is not met/);
  assert.match(said({ state: 'implemented' }), /called implemented at 50%/);
  assert.match(said({ state: 'missing' }), /called missing at 50%/);
  assert.match(said({ criteria: [crit(true), crit(true)] }), /every criterion met and is called partial/);
  assert.match(said({ remaining: '' }), /does not say what remains/);
  assert.match(said({ evidence: ['src/gone.js:4'] }), /src\/gone\.js:4 does not exist/);
  assert.match(said({ dependencies: ['2-other'] }), /not in the manifest/);
  assert.match(said({ progress: 90 }), /unknown field progress/);
  assert.match(m.problems(manifest(feature(), feature()), root).join('\n'), /used twice/);
});

test('Infinity: a percentage is the weight of what is met, and the whole weighs features by value', () => {
  assert.strictEqual(m.percentOf(feature({ criteria: [crit(true, 1), crit(false, 2)] })), 33);
  const done = feature({ value: 1, criteria: [crit(true), crit(true)] }), not = feature({ value: 4, criteria: [crit(false), crit(false)] });
  assert.strictEqual(m.total([done, not]), 20);
  assert.strictEqual(m.total([]), 0);
  assert.strictEqual(m.reach(feature({ criteria: [crit(true), crit(true, 1, 'window: scripts/accept-ui.js step 3')] })), 'window');
  assert.strictEqual(m.reach(not), null);
});

test('Infinity: writing makes the pages, checking changes nothing and says when they are old', () => {
  const root = folder(), at = (f) => path.join(root, 'docs/infinity', f);
  fs.writeFileSync(at('MANIFEST.json'), JSON.stringify(manifest(feature({ name: 'A | B' }))));
  assert.match(m.main(['--check'], root).wrong.join('\n'), /PROGRESS\.md is out of date/);
  assert.ok(!fs.existsSync(at('PROGRESS.md')));
  assert.deepStrictEqual(m.main([], root).wrong, []);
  assert.deepStrictEqual(m.main(['--check'], root).wrong, []);
  assert.strictEqual(JSON.parse(fs.readFileSync(at('MANIFEST.json'), 'utf8')).features[0].percent, 50);
  assert.match(fs.readFileSync(at('PROGRESS.md'), 'utf8'), /\| A \\\| B \| partial \| 50% \| source tests \|/);
  fs.appendFileSync(at('PROGRESS.md'), 'by hand');
  assert.match(m.main(['--check'], root).wrong.join('\n'), /out of date/);
});
