'use strict';
// Structural documentation contract only; not runtime or release verification.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const manifest = JSON.parse(fs.readFileSync(path.join(root,'docs/civilization/FEATURE_INVENTORY.json'),'utf8'));
const statusNames = ['Not started','In development','Partially implemented','Implemented but unverified','Verified','Blocked','Deferred'];
const validEditions = ['Electron','Godot2D','Godot3D'];
const idPattern = /^[a-z][a-z0-9_]*$/;
const shaPattern = /^[a-f0-9]{40}$/;
const isString = x => typeof x==='string' && x.trim().length>0;
const arrays = (values, check) => Array.isArray(values) && new Set(values).size===values.length && values.every(check);
const checkedPath = file => {
  assert.ok(isString(file) && !path.isAbsolute(file) && !file.includes('\\') && !file.split('/').includes('..'), file);
  const entry = path.resolve(root,file);
  assert.ok(entry.startsWith(root+path.sep) && fs.statSync(entry).isFile(),file);
};

test('civilization manifest schema, paths, phase IDs and dependency DAG remain valid', () => {
  assert.equal(manifest.schemaVersion,1);
  assert.deepEqual(manifest.statuses,statusNames);
  for (const key of ['liveMain','stagedAuditBase','stagedAuditTree']) assert.match(manifest[key],shaPattern);
  const entries = manifest.features;
  assert.ok(Array.isArray(entries) && entries.length>0);
  const ids = entries.map(row=>row.id);
  assert.ok(arrays(ids,id=>idPattern.test(id)));
  const byId = new Map(entries.map(row=>[row.id,row]));
  const phases = new Set();
  for (const row of entries) {
    assert.ok(Number.isInteger(row.milestone) && row.milestone>=0 && row.milestone<=9,row.id);
    phases.add(row.milestone);
    assert.ok(statusNames.includes(row.implementationStatus),row.id);
    for (const key of ['name','description','testStatus','knownLimitations','remainingWork']) assert.ok(isString(row[key]),row.id+': '+key);
    assert.ok(arrays(row.supportedEditions,e=>validEditions.includes(e)),row.id);
    assert.ok(arrays(row.targetEditions,e=>validEditions.includes(e)) && row.targetEditions.length>0,row.id);
    assert.ok(row.supportedEditions.every(e=>row.targetEditions.includes(e)),row.id);
    assert.ok(arrays(row.dependencies,dep=>byId.has(dep) && dep!==row.id),row.id);
    for (const dep of row.dependencies) assert.ok(byId.get(dep).milestone<=row.milestone,row.id+' -> '+dep);
    assert.ok(Array.isArray(row.evidence) && row.evidence.length>0,row.id);
    for (const file of row.evidence) checkedPath(file);
  }
  assert.deepEqual([...phases].sort((a,b)=>a-b),[0,1,2,3,4,5,6,7,8,9]);
  const recursion = new Set(), complete = new Set();
  const visit = id => {
    assert.ok(!recursion.has(id),'dependency cycle: '+id);
    if (complete.has(id)) return;
    recursion.add(id);
    for (const dep of byId.get(id).dependencies) visit(dep);
    recursion.delete(id);
    complete.add(id);
  };
  for (const id of ids) visit(id);
});

test('civilization criterion evidence and calculated progress agree with recorded acceptance', () => {
  const seen = new Set();
  let total=0,verified=0,features=0;
  for (const row of manifest.features) {
    assert.ok(Array.isArray(row.acceptanceCriteria) && row.acceptanceCriteria.length>0,row.id);
    for (let i=0;i<row.acceptanceCriteria.length;i++) {
      const criterion = row.acceptanceCriteria[i];
      assert.equal(criterion.id,row.id+'-'+(i+1));
      assert.ok(!seen.has(criterion.id));
      seen.add(criterion.id);total++;
      assert.ok(isString(criterion.requirement),criterion.id);
      assert.equal(typeof criterion.verified,'boolean');
      if (criterion.verified) {
        verified++;
        const evidence = criterion.verification;
        assert.ok(evidence && isString(evidence.scope) && Number.isFinite(Date.parse(evidence.observedAtUTC)),criterion.id);
        assert.ok(isString(evidence.ref) && evidence.ref.split(' / ').every(ref=>shaPattern.test(ref)),criterion.id);
        assert.ok(Array.isArray(evidence.paths) && evidence.paths.length>0,criterion.id);
        for (const file of evidence.paths) checkedPath(file);
        assert.ok(Array.isArray(evidence.urls) && evidence.urls.every(url=>new URL(url).protocol==='https:'),criterion.id);
      } else {
        assert.equal(criterion.verification,undefined,criterion.id+' contains apparent passing evidence without a verified decision');
      }
    }
    const all = row.acceptanceCriteria.every(c=>c.verified);
    assert.equal(row.implementationStatus==='Verified',all,row.id+' broad gate must agree with all criteria');
    if (all) features++;
  }
  const expected = {
    totalFeatures:manifest.features.length,
    verifiedFeatures:features,
    totalAcceptanceCriteria:total,
    verifiedAcceptanceCriteria:verified,
    criterionCompletionPercent:Math.round(10000*verified/total)/100,
    completionPercent:Math.round(10000*features/manifest.features.length)/100
  };
  for (const [key,value] of Object.entries(expected)) assert.equal(manifest.progress[key],value,key);
});
