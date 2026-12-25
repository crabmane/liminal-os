'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validate, ARGS } = require('../scripts/release-audit');

function report() {
  return { auditReportVersion: 2, vulnerabilities: {}, metadata: {
    vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
    dependencies: { prod: 1, dev: 29, optional: 1, peer: 0, peerOptional: 0, total: 29 }
  } };
}
const result = (r = report()) => ({ status: 0, signal: null, stdout: JSON.stringify(r) });
test('release audit requires full dependency coverage and all exact zero counts', () => {
  assert.equal(validate(result()), true);
  for (const kind of ['prod','dev','optional','peer'])
    assert.ok(ARGS.includes('--include='+kind));
  assert.ok(ARGS.includes('--audit-level=low'));
  assert.ok(!ARGS.some(a => a.startsWith('--omit') || a.startsWith('--audit-level=none')));
});
test('release audit rejects failed process, timeout, malformed output and registry errors', () => {
  for (const r of [{...result(),status:1},{...result(),status:null,signal:'SIGTERM'},
    {...result(),error:Object.assign(Error('timeout'),{code:'ETIMEDOUT'})},
    {...result(),stdout:'not json'}, {...result(),stdout:'{}'}, result({error:{code:'E503'}})])
    assert.throws(() => validate(r));
});
test('release audit refuses all findings, missing/unknown counts and incomplete dependency coverage', () => {
  const variants = [
    r=>{r.metadata.vulnerabilities.high=1;},
    r=>{r.metadata.vulnerabilities.info=1;},
    r=>{r.metadata.vulnerabilities.total=1;},
    r=>{r.metadata.vulnerabilities.total='0';},
    r=>{delete r.metadata.vulnerabilities.low;},
    r=>{r.metadata.vulnerabilities.unknown=0;},
    r=>{r.vulnerabilities.bad={severity:'high'};},
    r=>{r.auditReportVersion=3;},
    r=>{r.metadata.dependencies.dev=0;},
    r=>{delete r.metadata.dependencies;},
    r=>{r.metadata.dependencies.total=-1;},
    r=>{r.metadata.dependencies.dev=NaN;},
    r=>{r.error={};}
  ];
  const duplicate = result();
  duplicate.stdout = duplicate.stdout.replace('"high":0','"high":1,"high":0');
  assert.throws(() => validate(duplicate));
  const escaped = result();
  escaped.stdout = escaped.stdout.replace('"high"','"h\\u0069gh"');
  assert.throws(() => validate(escaped));
  for(const mutate of variants){const r=report();mutate(r);assert.throws(()=>validate(result(r)));}
});
