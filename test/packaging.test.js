'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {assemblePortable,verifyPortable}=require('../scripts/package-win');
const { removeLater } = require('./tempdir');
function fixture(t){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-package-test-'));
  removeLater(base);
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
  for(const file of ['src/core/shift.js','src/harness/index.js','src/harness/worker-cli.js','src/plugins/demo/liminal-plugin.json','src/plugins/demo/tool.wasm','src/core/rehearse.js','src/desktop/main.js','src/desktop/preload.js','src/ui/index.html','src/ui/example.txt',
    'scripts/smoke-windows.ps1','docs/M6-packaging.md','secret.txt','node_modules/dev/test.js']) save('project/'+file);
  return {base,projectRoot,electronDist,output,save,arch:'x64'};
}
test('stages a clean portable package, exact app-only payload and checksums',t=>{
  const f=fixture(t);
  const built=assemblePortable(f);
  assert.equal(built.output,f.output);
  assert.deepEqual(verifyPortable(f.output),{platform:'win32',arch:'x64',files:18,electronVersion:'45.6.1',appVersion:'0.2.0'});
  const app=path.join(f.output,'resources','app');
  assert.equal(JSON.parse(fs.readFileSync(path.join(app,'package.json'))).main,'src/desktop/main.js');
  assert.ok(fs.existsSync(path.join(app,'src','harness','index.js')),'the harness the main process loads is packaged');
  assert.ok(fs.existsSync(path.join(app,'src','plugins','demo','tool.wasm')),'the plugin catalog, WebAssembly included, is packaged');
  for(const relative of ['secret.txt','node_modules','src/core/rehearse.js','src/ui/example.txt'])
    assert.equal(fs.existsSync(path.join(app,relative)),false);
  assert.equal(fs.existsSync(path.join(f.output,'resources','default_app.asar')),false);
  assert.match(fs.readFileSync(path.join(f.output,'Launch LIMINAL OS.cmd'),'utf8'),/electron\.exe/);
  // The worker program runs on the bundled Electron as plain Node, with every argument passed on.
  assert.equal(fs.readFileSync(path.join(f.output,'liminal-worker.cmd'),'utf8'),
    '@echo off\r\nsetlocal\r\nset ELECTRON_RUN_AS_NODE=1\r\n"%~dp0electron.exe" "%~dp0resources\\app\\src\\harness\\worker-cli.js" %*\r\n');
  assert.ok(fs.existsSync(path.join(app,'src','harness','worker-cli.js')));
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
// Found on a real Windows 11 PC, where the read-me's self-check failed twice over. Windows PowerShell 5.1
// started with -File leaves $PSScriptRoot empty while it fills in the param() defaults of an advanced
// script, and a stock PC refuses script files unless the command asks for them. This pins the text;
// the hosted Windows job runs the read-me's command itself.
test('the packaged self-check finds its own folder and the read-me commands run on a stock PC',()=>{
  const root=path.join(__dirname,'..');
  // A Windows checkout gives these two files CRLF line ends, so they are read without them.
  const text=(...parts)=>fs.readFileSync(path.join(root,...parts),'utf8').replace(/\r\n/g,'\n');
  const script=text('scripts','smoke-windows.ps1');
  const params=script.slice(script.indexOf('param('),script.indexOf('$ErrorActionPreference'));
  assert.ok(params.includes('[string]$Package'));
  // PowerShell reads $psscriptroot and ${PSScriptRoot} as the same variable, so no spelling of it may be in param().
  assert.equal(/psscriptroot/i.test(params),false,'param() must not use $PSScriptRoot: Windows PowerShell 5.1 leaves it empty there when started with -File');
  assert.match(script,/\nif \(-not \$Package\) \{ \$Package = \$PSScriptRoot \}/);
  const readme=text('docs','M6-packaging.md');
  const commands=readme.match(/powershell [^`\n]*smoke-windows\.ps1[^`\n]*/g)||[];
  assert.ok(commands.length>=3);
  // Every mention of the script has to be one of those commands, so one written another way
  // (powershell.exe, another shell, split over lines) cannot go unchecked.
  assert.equal((readme.match(/smoke-windows\.ps1/gi)||[]).length,commands.length,'every mention of smoke-windows.ps1 in docs/M6-packaging.md must be a one-line command that starts "powershell -NoProfile -ExecutionPolicy Bypass -File .\\smoke-windows.ps1"');
  for(const command of commands) assert.match(command,/^powershell -NoProfile -ExecutionPolicy Bypass -File \.\\smoke-windows\.ps1( |$)/);
  assert.equal(commands.filter((command)=>/ -VerifyOnly$/.test(command)).length,1);
});
