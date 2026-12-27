'use strict';
// Structural scope/evidence test, not product runtime or platform verification.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const manifest = require('../docs/frontier/FEATURE_INVENTORY.json');
const statuses = ['Already implemented', 'Partially implemented', 'Missing', 'Blocked', 'Not applicable'];
const sha = /^[a-f0-9]{40}$/;
const nonempty = s => typeof s === 'string' && s.trim().length > 0;
const asPath = p => {
  assert.ok(nonempty(p) && !path.isAbsolute(p) && !p.includes('\\') && !p.split('/').includes('..'), p);
  const full = path.resolve(root, p);
  assert.ok(full.startsWith(root + path.sep) && fs.statSync(full).isFile(), p);
};
// NF-077's actual narrow evidence runs in Godot, not an unrelated Node test.
// Only exact reviewed Godot source tests may be cited for their specific criteria.
const verifiedTestPath = (id, p) => {
  asPath(p);
  if (id === 'NF-076-1') assert.equal(p, 'editions/godot-3d/smoke_blender_receipt.gd');
  else if (id === 'NF-077-1') assert.equal(p, 'editions/godot-3d/smoke_city_assets.gd');
  else if (id === 'NF-006-1') assert.equal(p, 'editions/godot/tests/note_links_smoke.gd');
  else if (id === 'NF-034-1' || id === 'NF-038-1') assert.equal(p, 'editions/godot-3d/smoke_research_panel.gd');
  else assert.ok(/^test\/.*\.test\.(js|mjs)$/.test(p));
};
const phases = [2,3,3,4,1,5,5,4,2,3];
const districts = ['Memory Vault','Automation Factory','AI University','Research Institute','Security Bureau','Power Grid','Residential District','Creative Studios','Central Command Center','Living Civilization'];
test('frontier inventory covers all 100 numbered requests and valid source evidence paths', () => {
  assert.equal(manifest.schemaVersion, 1);
  assert.deepEqual(manifest.statusVocabulary, statuses);
  for (const k of ['liveMain', 'stagedAuditBase', 'stagedAuditTree']) assert.match(manifest[k], sha);
  assert.ok(Number.isFinite(Date.parse(manifest.auditedAtUTC)));
  assert.equal(manifest.features.length, 100);
  assert.equal(new Set(manifest.features.map(r => r.name)).size, 100);
  for (let i = 0; i < 100; i++) {
    const row = manifest.features[i], group = Math.floor(i / 10);
    assert.equal(row.id, 'NF-' + String(i+1).padStart(3, '0'));
    assert.equal(row.number, i+1);
    assert.equal(row.district, districts[group]);
    assert.equal(row.phase, phases[group]);
    assert.ok(statuses.includes(row.status), row.id);
    for (const key of ['name', 'remainingWork', 'evidenceScope']) assert.ok(nonempty(row[key]), row.id + ': ' + key);
    assert.ok(Array.isArray(row.referencePaths) && row.referencePaths.length > 0, row.id);
    assert.equal(new Set(row.referencePaths).size, row.referencePaths.length);
    row.referencePaths.forEach(asPath);
    if (row.liveMainEvidence) {
      assert.equal(row.liveMainEvidence.ref, manifest.liveMain);
      assert.ok(nonempty(row.liveMainEvidence.scope));
      // Live-main paths deliberately aren't treated as present in staged checkout.
      assert.ok(row.liveMainEvidence.paths.every(p => nonempty(p) && !path.isAbsolute(p) && !p.split('/').includes('..')));
    }
  }
});
test('frontier progress is calculated from explicit, test-backed narrow criteria only', () => {
  let total = 0, verified = 0, full = 0;
  const counts = {};
  for (const row of manifest.features) {
    counts[row.status] = (counts[row.status] ?? 0) + 1;
    assert.equal(row.acceptanceCriteria.length, 4);
    for (const [index, gate] of row.acceptanceCriteria.entries()) {
      assert.equal(gate.id, row.id + '-' + (index+1));
      assert.ok(nonempty(gate.requirement));
      assert.equal(typeof gate.verified, 'boolean');
      total++;
      if (gate.verified) {
        verified++;
        assert.ok(gate.verification && nonempty(gate.verification.scope));
        assert.ok(Number.isFinite(Date.parse(gate.verification.observedAtUTC)));
        assert.match(gate.verification.ref, sha);
        assert.match(gate.verification.tree, sha);
        verifiedTestPath(gate.id, gate.verification.testPath);
      } else assert.equal(gate.verification, undefined);
    }
    if (row.acceptanceCriteria.every(g => g.verified)) full++;
  }
  assert.deepEqual(manifest.progress, {
    classificationCounts: counts, totalFeatures: 100, verifiedFeatures: full,
    totalCriteria: total, verifiedCriteria: verified,
    featureCompletionPercent: Math.round(full * 10000 / 100) / 100,
    criterionCompletionPercent: Math.round(verified * 10000 / total) / 100
  });
});

test('only the matching NF-076-1, NF-077-1, NF-006-1, NF-034-1 and NF-038-1 may cite their exact Godot tests', () => {
  verifiedTestPath('NF-076-1', 'editions/godot-3d/smoke_blender_receipt.gd');
  assert.throws(() => verifiedTestPath('NF-076-2', 'editions/godot-3d/smoke_blender_receipt.gd'));
  assert.throws(() => verifiedTestPath('NF-075-1', 'editions/godot-3d/smoke_blender_receipt.gd'));
  assert.throws(() => verifiedTestPath('NF-076-1', 'editions/godot-3d/smoke_city_assets.gd'));
  assert.throws(() => verifiedTestPath('NF-076-1', 'editions/godot-3d/nonexistent_blender_test.gd'));
  assert.throws(() => verifiedTestPath('NF-076-1', 'editions/godot-3d/../godot-3d/smoke_blender_receipt.gd'));
  assert.throws(() => verifiedTestPath('NF-076-1', 'test/city-layout.test.js'));
  verifiedTestPath('NF-077-1', 'editions/godot-3d/smoke_city_assets.gd');
  assert.throws(() => verifiedTestPath('NF-077-2', 'editions/godot-3d/smoke_city_assets.gd'));
  assert.throws(() => verifiedTestPath('NF-006-1', 'editions/godot-3d/smoke_city_assets.gd'));
  assert.throws(() => verifiedTestPath('NF-077-1', 'editions/godot-3d/smoke_city_memory.gd'));
  assert.throws(() => verifiedTestPath('NF-077-1', 'editions/godot-3d/nonexistent_geometry_test.gd'));
  assert.throws(() => verifiedTestPath('NF-077-1', 'editions/godot-3d/../godot-3d/smoke_city_assets.gd'));
  assert.throws(() => verifiedTestPath('NF-077-1', 'test/city-layout.test.js'));
  verifiedTestPath('NF-006-1', 'editions/godot/tests/note_links_smoke.gd');
  assert.throws(() => verifiedTestPath('NF-006-2', 'editions/godot/tests/note_links_smoke.gd'));
  assert.throws(() => verifiedTestPath('NF-077-1', 'editions/godot/tests/note_links_smoke.gd'));
  assert.throws(() => verifiedTestPath('NF-006-1', 'editions/godot/tests/../tests/note_links_smoke.gd'));
  assert.throws(() => verifiedTestPath('NF-006-1', 'test/knowledge-graph.test.mjs'));
  verifiedTestPath('NF-034-1', 'editions/godot-3d/smoke_research_panel.gd');
  assert.throws(() => verifiedTestPath('NF-034-2', 'editions/godot-3d/smoke_research_panel.gd'));
  assert.throws(() => verifiedTestPath('NF-077-1', 'editions/godot-3d/smoke_research_panel.gd'));
  assert.throws(() => verifiedTestPath('NF-034-1', 'editions/godot-3d/../godot-3d/smoke_research_panel.gd'));
  assert.throws(() => verifiedTestPath('NF-034-1', 'editions/godot-3d/smoke_city_memory.gd'));
  verifiedTestPath('NF-038-1', 'editions/godot-3d/smoke_research_panel.gd');
  assert.throws(() => verifiedTestPath('NF-038-2', 'editions/godot-3d/smoke_research_panel.gd'));
  assert.throws(() => verifiedTestPath('NF-039-1', 'editions/godot-3d/smoke_research_panel.gd'));
  assert.throws(() => verifiedTestPath('NF-038-1', 'editions/godot-3d/smoke_city_memory.gd'));
  assert.throws(() => verifiedTestPath('NF-038-1', 'editions/godot-3d/nonexistent_screening_test.gd'));
  assert.throws(() => verifiedTestPath('NF-038-1', 'editions/godot-3d/../godot-3d/smoke_research_panel.gd'));
  assert.throws(() => verifiedTestPath('NF-038-1', 'test/city-layout.test.js'));
  verifiedTestPath('NF-050-1', 'test/security-conditions.test.mjs');
});
