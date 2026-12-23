const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { Mall, check } = require('../src/core/shift');

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'liminal-2d-test-'));
  let mall;
  const reopen = () => { mall?.close(); return mall = new Mall(dir); };
  t.after(()=>{ mall?.close(); fs.rmSync(dir,{recursive:true,force:true}); });
  return { dir, mall:reopen(), reopen };
}

test('real fixture fails, copied draft passes, and original source stays unchanged after reopen', (t)=>{
  const { dir, mall, reopen } = setup(t);
  const p = mall.claim('single');
  const sample=path.join(dir,p.id);
  const original = fs.readFileSync(path.join(sample,'README.md'),'utf8');
  const checked = mall.run(p.id,true);
  assert.equal(checked.status,'review');
  assert.equal(checked.before[0].exists,false);
  assert.equal(checked.after[0].exists,true);
  assert.equal(checked.cloudUsd,0);
  assert.equal(mall.events()[0].receipt,checked.id);
  if(spawnSync('git',['--version']).status===0){
    const local=path.join(dir,'copied');
    fs.cpSync(sample,local,{recursive:true});
    execFileSync('git',['apply','--check','-'],{cwd:local,input:checked.patch});
    execFileSync('git',['apply','-'],{cwd:local,input:checked.patch});
    const copy=fs.readFileSync(path.join(local,'README.md'),'utf8');
    assert.ok(check(copy,{'docs/getting-started.md':''}).every((x)=>x.exists));
  } else t.diagnostic('Git unavailable; exported patch application not exercised.');
  assert.equal(fs.readFileSync(path.join(sample,'README.md'),'utf8'),original);
  assert.deepEqual(reopen().receipt(checked.id),checked);
});

test('ambiguity yields no patch, wrong target is denied, and exact repeated choice does not duplicate', (t)=>{
  const { mall,dir,reopen }=setup(t);
  const p=mall.claim('two');
  const r=mall.run(p.id,true);
  assert.equal(r.status,'choice');
  assert.equal(r.patch,null);
  assert.throws(()=>mall.run(p.id,true,r.id,'../README.md'),/does not match/);
  const result=reopen().run(p.id,true,r.id,'docs/quick-start.md');
  assert.equal(result.status,'review');
  const next=reopen();
  assert.equal(next.run(p.id,true,r.id,'docs/quick-start.md').id,result.id);
  assert.throws(()=>next.run(p.id,true,r.id,'docs/getting-started.md'),/already saved/);
  assert.deepEqual(fs.readdirSync(path.join(dir,p.id,'docs')),['getting-started.md','quick-start.md']);
  assert.equal(next.summary().receipts.length,2);
});

test('stop persists and blocks dispatch without hiding existing receipts', (t)=>{
  const {mall,reopen}=setup(t);
  const p=mall.claim('single');
  assert.throws(()=>mall.run(p.id,1),/scope/);
  const r=mall.run(p.id,true);
  mall.pause(true);
  const next=reopen();
  assert.equal(next.summary().paused,true);
  assert.equal(next.receipt(r.id).status,'review');
  assert.throws(()=>next.run(p.id,true),/stopped/);
  next.pause(false);
  assert.equal(next.run(p.id,true).status,'review');
});

test('renamed evidence is handled and stale ambiguity is rejected', (t)=>{
  const {dir,mall}=setup(t);
  const p=mall.claim('two'), docs=path.join(dir,p.id,'docs');
  const before=mall.run(p.id,true);
  fs.unlinkSync(path.join(docs,'quick-start.md'));
  fs.renameSync(path.join(docs,'getting-started.md'),path.join(docs,'orientation.md'));
  assert.throws(()=>mall.run(p.id,true,before.id,'docs/getting-started.md'),/changed/);
  assert.equal(mall.run(p.id,true).after[0].target,'docs/orientation.md');
});

test('directory traversal and redirected fixtures are not followed', (t)=>{
  const {dir,mall}=setup(t);
  const p=mall.claim('single');
  assert.throws(()=>mall.run('../../etc',true),/Invalid project/);
  const privateDoc=path.join(dir,'private.md');
  fs.writeFileSync(privateDoc,'# Quick Start\n');
  try { fs.symlinkSync(privateDoc,path.join(dir,p.id,'docs','outside.md'),'file'); }
  catch(err){ if(err.code==='EPERM') return t.skip('Symlinks not enabled on this Windows host.'); throw err; }
  assert.throws(()=>mall.run(p.id,true),/redirected/);
  assert.equal(mall.summary().receipts.length,0);
});

test('receipt is rolled back if the paired audit event cannot be stored', (t)=>{
  const {mall}=setup(t);
  const p=mall.claim('single');
  mall.audit=()=>{ throw new Error('audit failed'); };
  assert.throws(()=>mall.run(p.id,true),/audit failed/);
  assert.equal(mall.summary().receipts.length,0);
});

test('what the sample check makes of a text, its guides and a choice is what the fixture shared with the Godot edition says', () => {
  // editions/godot/tests/guide_check_smoke.gd holds the Godot port to the same file.
  const { stage } = require('../src/core/shift');
  const { texts, guides, choices, cases } = JSON.parse(fs.readFileSync(path.join(__dirname, '../editions/godot/tests/fixtures/guide-parity.json'), 'utf8'));
  const listed = (links) => links && links.map((x) => [x.line, x.target, x.exists, x.offset]);
  assert.equal(cases.length, 269);
  for (const [text, shelf, pick, want] of cases) {
    let made = null;
    try { made = stage({ readme: texts[text], docs: guides[shelf], digest: 'fixture' }, choices[pick]); }
    catch (error) { assert.match(error.message, /not an approved candidate/); }
    assert.deepEqual(made && [made.status, listed(made.before), listed(made.after), made.candidates, made.patch, made.proposed], want);
  }
});
