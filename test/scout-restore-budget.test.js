'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {snapshotInput,createSnapshotBudget}=require('../src/core/scout-restore');
test('live budget and restored input agree on serialized bytes and aggregate node bounds',()=>{
  const budget=createSnapshotBudget();
  const nodes=Array.from({length:11},()=>Array(10000).fill(null));
  assert.throws(()=>budget(nodes),/retention budget/);
  assert.throws(()=>snapshotInput(JSON.stringify(nodes)),/plain-data snapshot/);
  // JSON escaping counts; raw strings may be shorter than their serialized forms.
  const escaped=Array.from({length:10},()=> '\0'.repeat(100000));
  assert.throws(()=>budget(escaped),/retention budget/);
  assert.throws(()=>snapshotInput(escaped),/plain-data snapshot/);
  assert.throws(()=>budget({x:'\ud800'}),/retention budget/);
  assert.throws(()=>snapshotInput({x:'\ud800'}),/plain-data snapshot/);
});
