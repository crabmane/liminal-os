'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {assemblePortable,verifyPortable}=require('../scripts/package-win');
function fixture(t){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-package-test-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const projectRoot=path.join(base,'project'),electronDist=path.join(base,'electron'),output=path.join(base,'portable');
  const save=(relative,value='fixture')=>{
    const target=path.join(base,relative);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,value);
  };
  const PE=Buffer.alloc(70);PE.writeUInt16LE(0x5a4d);PE.writeUInt32LE(64,60);PE.writeUInt32LE(0x4550,64);PE.writeUInt16LE(0x8664,68);
  save('electron/electron.exe',PE);
  save('electron/icudtl.dat');save('electron/version','45.6.1\n');
  save('electron/resources/default_app.asar','do not copy');
  save('electron/locales/en-US.pak');save('electron/LICENSE');
  save('project/package.json',JSON.stringify({name:'liminal-test',version:'0.2.0',main:'src/desktop/main.js',devDependencies:{electron:'45.6.1',linkedom:'test'}}));
  save('project/package-lock.json',JSON.stringify({packages:{'node_modules/electron':{version:'45.6.1'}}}));
  for(const file of ['src/core/shift.js','src/core/rehearse.js','src/desktop/main.js','src/desktop/preload.js','src/ui/index.html','src/ui/example.txt',
    'scripts/smoke-windows.ps1','docs/M6-packaging.md','secret.txt','node_modules/dev/test.js']) save('project/'+file);
  return {base,projectRoot,electronDist,output,save,arch:'x64'};
}
test('stages a clean portable package, exact app-only payload and checksums',t=>{
  const f=fixture(t);
  const built=assemblePortable(f);
  assert.equal(built.output,f.output);
  assert.deepEqual(verifyPortable(f.output),{platform:'win32',arch:'x64',files:13,electronVersion:'45.6.1',appVersion:'0.2.0'});
  const app=path.join(f.output,'resources','app');
  assert.equal(JSON.parse(fs.readFileSync(path.join(app,'package.json'))).main,'src/desktop/main.js');
  for(const relative of ['secret.txt','node_modules','src/core/rehearse.js','src/ui/example.txt'])
    assert.equal(fs.existsSync(path.join(app,relative)),false);
  assert.equal(fs.existsSync(path.join(f.output,'resources','default_app.asar')),false);
  assert.match(fs.readFileSync(path.join(f.output,'Launch LIMINAL OS.cmd'),'utf8'),/electron\.exe/);
  assert.throws(()=>assemblePortable(f),/already exists/);
  assert.deepEqual(fs.readdirSync(f.base).sort(),['electron','portable','project']);
});
test('refuses the wrong arch or unpinned Electron without staging a partial release',t=>{
  const f=fixture(t);
  assert.throws(()=>assemblePortable({...f,arch:'arm64'}),/architecture/);
  f.save('electron/version','45.6.2');
  assert.throws(()=>assemblePortable(f),/pinned release/);
  assert.equal(fs.existsSync(f.output),false);
  assert.deepEqual(fs.readdirSync(f.base).sort(),['electron','project']);
});
test('checksum responses reject tampered, extra and path-traversal files',t=>{
  const f=fixture(t);assemblePortable(f);
  const launcher=path.join(f.output,'Launch LIMINAL OS.cmd');
  const original=fs.readFileSync(launcher);
  fs.writeFileSync(launcher,Buffer.alloc(original.length));
  assert.throws(()=>verifyPortable(f.output),/checksum did not match/);
  fs.writeFileSync(launcher,original);
  const extra=path.join(f.output,'unexpected.txt');fs.writeFileSync(extra,'this file was never shipped');
  assert.throws(()=>verifyPortable(f.output),/missing or unexpected files/);fs.unlinkSync(extra);
  const manifestPath=path.join(f.output,'SHA256SUMS.json');
  const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
  manifest.files[0].file='../project/secret.txt';
  fs.writeFileSync(manifestPath,JSON.stringify(manifest));
  assert.throws(()=>verifyPortable(f.output),/Invalid portable checksum entry/);
});
