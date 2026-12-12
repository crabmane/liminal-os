'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {stageFixtureWorktree}=require('../src/core/worktree');

const old='Read [the orientation](docs/old.md) first.';
const next='Read [the orientation](docs/orientation.md) first.';
const bytes=(link)=>['# Sample',link,'Footer.',''].join('\n');
const diff=['diff --git a/README.md b/README.md','--- a/README.md','+++ b/README.md','@@ -1,3 +1,3 @@',
  ' # Sample','-'+old,'+'+next,' Footer.',''].join('\n');
const sample=()=>({readme:bytes(old),docs:{'docs/orientation.md':'# Getting Started\nHello.\n',
  'docs/help.md':'# Support\nUnknown.\n'},proposed:bytes(next),patch:diff,approved:true});
const git=spawnSync('git',['--version'],{stdio:'ignore',windowsHide:true});

test('Git applies the exact README patch to a disposable real worktree and cleans it up',{skip:git.status!==0?'Git not installed':false},t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-wt-test-'));
  const previous={};
  for(const key of ['TEMP','TMP','TMPDIR','GIT_DIR','GIT_WORK_TREE','GIT_CONFIG_GLOBAL']){
    previous[key]=process.env[key];
    process.env[key]=['TEMP','TMP','TMPDIR'].includes(key)?dir:path.join(dir,'wrong-git-environment');
  }
  t.after(()=>{
    for(const [key,value] of Object.entries(previous)){
      if(value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const input=sample();
  const before=JSON.stringify(input);
  const result=stageFixtureWorktree(input);
  assert.deepEqual(result,{
    engine:'git-worktree',changedPaths:['README.md'],originalUnchanged:true,cleanupComplete:true,
    stagedSha256:createHash('sha256').update(input.proposed).digest('hex')
  });
  assert.equal(JSON.stringify(input),before);
  assert.deepEqual(fs.readdirSync(dir),[]);
});

test('literal approval is required and malformed or multi-file patches are rejected',()=>{
  for(const approved of [false,null,'true',1,undefined])
    assert.throws(()=>stageFixtureWorktree({...sample(),approved}),/approve/i);
  const input=sample();
  assert.throws(()=>stageFixtureWorktree({...input,patch:diff.replaceAll('README.md','docs/orientation.md')}),/does not match/);
  assert.throws(()=>stageFixtureWorktree({...input,patch:diff+diff}),/does not match/);
  assert.throws(()=>stageFixtureWorktree({...input,proposed:input.proposed.replace('Footer.','Injected.')}),/one verified README link/);
  assert.throws(()=>stageFixtureWorktree({...input,proposed:input.proposed.replace('docs/orientation.md','docs/help.md')}),/one verified README link/);
});

test('fixture limits reject traversal, reserved filenames, invalid text, and ambiguous broken links',()=>{
  for(const key of ['docs/../other.md','Docs/orientation.md','docs/a\\b.md','docs/aux.md','docs/com1.md','README.md','.git/config']){
    const input=sample();
    input.docs[key]='# Getting Started';
    assert.throws(()=>stageFixtureWorktree(input),/bounded local Markdown/);
  }
  assert.throws(()=>stageFixtureWorktree({...sample(),readme:bytes(old).replaceAll('\n','\r\n')}),/Invalid fixture text/);
  assert.throws(()=>stageFixtureWorktree({...sample(),readme:bytes(old+' '+old)}),/exactly one broken/);
  assert.throws(()=>stageFixtureWorktree({...sample(),patch:'x'.repeat(65_537)}),/Invalid fixture text/);
});
