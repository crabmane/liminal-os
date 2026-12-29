'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { sbom, write, problems } = require('../scripts/sbom');
const { tempDir } = require('./tempdir');

const ROOT = path.join(__dirname, '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

test('the SBOM has the required fields, only Electron ships, and the same input gives the same file', () => {
  const doc = sbom(read('package.json'), read('package-lock.json'), '2026-01-01T00:00:00.000Z');
  assert.deepEqual(doc, sbom(read('package.json'), read('package-lock.json'), '2026-01-01T00:00:00.000Z'));
  assert.deepEqual([doc.bomFormat, doc.specVersion], ['CycloneDX', '1.7']);
  assert.match(doc.serialNumber, /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(doc.components.filter((c) => c.scope === 'required').map((c) => c.name), ['electron']);
  for (const c of doc.components) assert.ok(c.purl && c.version && /^[0-9a-f]{128}$/.test(c.hashes[0].content), c.name);
});

test('release-check sbom reports a list that differs from the lockfile', () => {
  const root = tempDir('sbom-');
  for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(ROOT, f), path.join(root, f));
  assert.match(problems(root)[0], /missing/);
  const out = write(root, { SOURCE_DATE_EPOCH: '0' });
  assert.deepEqual(problems(root), []);
  const doc = JSON.parse(fs.readFileSync(out, 'utf8'));
  doc.components.pop();
  fs.writeFileSync(out, JSON.stringify(doc));
  assert.equal(problems(root).length, 1);
});
