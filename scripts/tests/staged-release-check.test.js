'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {spawnSync, execFileSync} = require('node:child_process');
const root = path.resolve(__dirname,'..','..');
const version = require('../../package.json').version;
const commit = execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const python = process.platform === 'win32' ? 'python' : 'python3';
const sha = x => crypto.createHash('sha256').update(x).digest('hex');
const names = ['linux-x64.tar.gz','linux-arm64.tar.gz','win-x64.zip'].map(x=>'LIMINAL-OS-Closing-Shift-'+version+'-'+x)
  .concat(['x64','arm64'].map(a=>'LIMINAL-OS-'+version+'-macos-'+a+'.zip'))
  .concat(['linux-x64','linux-arm64','windows-x64','macos'].map(a=>'LIMINAL-OS-Godot-'+a+'.zip'))
  .concat(['linux-x64','windows-x64','macos-universal'].map(a=>'LIMINAL-OS-Godot-3D-'+version+'-'+a+'.zip'));
// Synthetic byte fixtures, not actual OS packages. This tests transport integrity, not launch.
test('exact staged release archive bytes and pinned records; no stable readiness claim', t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-stage-')); t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const stage=path.join(tmp,'stage'), manifest=path.join(tmp,'manifest.json'); fs.mkdirSync(stage);
  const records={};
  for(const name of names){const data=Buffer.from('synthetic '+name); fs.writeFileSync(path.join(stage,name),data); records[name]={sha256:sha(data),repeatSha256:sha(data),bytes:data.length};}
  const good={format:'liminal-staged-release/1',commit,version,archives:records};
  function run(raw=JSON.stringify(good), pin=sha(raw), selectedCommit=commit){
    fs.writeFileSync(manifest,raw);
    return spawnSync(python,[path.join(root,'scripts','staged-release-check.py'),stage,'--manifest',manifest,'--manifest-sha256',pin,'--commit',selectedCommit,'--version',version],{encoding:'utf8'});
  }
  const ok=run();assert.equal(ok.status,0,ok.stderr);assert.equal(JSON.parse(ok.stdout).stableReleaseReady,false);
  const bad=(raw,pin,chosen)=>assert.notEqual(run(raw,pin,chosen).status,0);
  bad(JSON.stringify(good),'0'.repeat(64));bad(JSON.stringify(good),undefined,'0'.repeat(40));
  bad(JSON.stringify({...good,archives:{...records,'../bad.zip':records[names[0]]}}));
  bad(JSON.stringify(good).replace('"format":','"format":"duplicate","format":'));
  bad(JSON.stringify({...good,archives:{...records,[names[0]]:{...records[names[0]],repeatSha256:'0'.repeat(64)}}}));
  bad(JSON.stringify({...good,archives:{...records,[names[0]]:{...records[names[0]],bytes:true}}}));
  bad(JSON.stringify({...good,archives:{...records,[names[0]]:{...records[names[0]],bytes:4*1024*1024*1024+1}}}));
  const file=path.join(stage,names[0]); const original=fs.readFileSync(file); fs.writeFileSync(file,'changed');
  bad(); fs.writeFileSync(file,original);fs.writeFileSync(path.join(stage,'extra.zip'),'extra');bad();fs.unlinkSync(path.join(stage,'extra.zip'));
  fs.unlinkSync(file);bad();fs.mkdirSync(file);bad();fs.rmdirSync(file);
  if(process.platform!=='win32'){const target=path.join(tmp,'elsewhere');fs.writeFileSync(target,original);fs.symlinkSync(target,file);bad();fs.unlinkSync(file);}
  fs.writeFileSync(file,original);assert.equal(run().status,0);
});
test('the CLI refuses tracked checkout changes even when the version still matches HEAD', t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-stage-dirty-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const repo=path.join(tmp,'repo'),stage=path.join(tmp,'stage'),manifest=path.join(tmp,'manifest.json');
  fs.mkdirSync(path.join(repo,'scripts'),{recursive:true});fs.mkdirSync(stage);
  const script=path.join(repo,'scripts','staged-release-check.py');
  fs.copyFileSync(path.join(root,'scripts','staged-release-check.py'),script);
  const pkg=path.join(repo,'package.json');
  fs.writeFileSync(pkg,JSON.stringify({version}));
  const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  git('init','-q');git('add','package.json','scripts/staged-release-check.py');
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Synthetic fixture');
  const cid=git('rev-parse','HEAD').trim(),records={};
  for(const name of names){const data=Buffer.from('synthetic '+name);fs.writeFileSync(path.join(stage,name),data);records[name]={sha256:sha(data),repeatSha256:sha(data),bytes:data.length};}
  const raw=JSON.stringify({format:'liminal-staged-release/1',commit:cid,version,archives:records});fs.writeFileSync(manifest,raw);
  const run=()=>spawnSync(python,[script,stage,'--manifest',manifest,'--manifest-sha256',sha(raw),'--commit',cid,'--version',version],{encoding:'utf8'});
  assert.equal(run().status,0);
  fs.appendFileSync(pkg,'\n');
  const bad=run();assert.notEqual(bad.status,0);assert.match(bad.stderr,/Tracked checkout changes/);
});
