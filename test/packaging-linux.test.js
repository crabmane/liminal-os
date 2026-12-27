'use strict';
// The Linux portable folder (x64 and arm64, Raspberry Pi 5 included). Fixture binaries carry only the
// ELF header fields the packager reads, so these tests run on any Linux or macOS machine.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {assemblePortable,verifyPortable,LAUNCHER,WORKER_LAUNCHER}=require('../scripts/package-linux');
const { removeLater } = require('./tempdir');

const posix=process.platform!=='win32';
const ROOT=path.join(__dirname,'..');
const elf=(machine)=>{const b=Buffer.alloc(64);b.writeUInt32BE(0x7f454c46,0);b[4]=2;b[5]=1;b.writeUInt16LE(machine,18);return b;};
function fixture(t,{machine=0xb7}={}){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-package-linux-'));
  removeLater(base);
  const projectRoot=path.join(base,'project'),electronDist=path.join(base,'electron'),output=path.join(base,'portable');
  const save=(relative,value='fixture',mode)=>{
    const target=path.join(base,relative);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,value);
    if(mode)fs.chmodSync(target,mode);
  };
  save('electron/electron',elf(machine),0o755);
  save('electron/chrome-sandbox','sandbox',0o755);save('electron/chrome_crashpad_handler','crashpad',0o755);
  save('electron/icudtl.dat');save('electron/version','45.6.1\n');
  save('electron/resources/default_app.asar','do not copy');save('electron/locales/en-US.pak');
  save('project/package.json',JSON.stringify({name:'liminal-test',version:'0.2.0',main:'src/desktop/main.js',devDependencies:{electron:'45.6.1'}}));
  save('project/package-lock.json',JSON.stringify({packages:{'node_modules/electron':{version:'45.6.1'}}}));
  save('project/docs/RASPBERRY-PI.md','# Pi');
  save('project/scripts/liminal_pi.py',fs.readFileSync(path.join(ROOT,'scripts','liminal_pi.py')));
  for(const file of ['src/core/shift.js','src/harness/index.js','src/harness/worker-cli.js','src/plugins/demo/liminal-plugin.json','src/plugins/demo/tool.wasm','src/core/rehearse.js','src/desktop/main.js','src/desktop/preload.js','src/ui/index.html','secret.txt'])
    save('project/'+file);
  return {base,projectRoot,electronDist,output,save,arch:'arm64'};
}

test('builds an arm64 folder with the launcher, the read-me and the run permissions recorded',{skip:!posix},t=>{
  const f=fixture(t);
  const built=assemblePortable(f);
  assert.equal(built.output,f.output);
  assert.deepEqual(verifyPortable(f.output),{platform:'linux',arch:'arm64',files:19,electronVersion:'45.6.1',appVersion:'0.2.0'});
  const manifest=JSON.parse(fs.readFileSync(path.join(f.output,'SHA256SUMS.json'),'utf8'));
  const executable=manifest.files.filter(row=>row.executable).map(row=>row.file).sort();
  assert.deepEqual(executable,['chrome-sandbox','chrome_crashpad_handler','electron','liminal-os','liminal-worker']);
  assert.deepEqual(fs.readFileSync(path.join(f.output,'liminal_pi.py')),fs.readFileSync(path.join(ROOT,'scripts','liminal_pi.py')));
  assert.equal(fs.readFileSync(path.join(f.output,'liminal-worker'),'utf8'),WORKER_LAUNCHER);
  assert.equal(fs.readFileSync(path.join(f.output,'PORTABLE-READ-ME.md'),'utf8'),'# Pi');
  assert.equal(fs.readFileSync(path.join(f.output,'liminal-os'),'utf8'),LAUNCHER);
  assert.ok(fs.existsSync(path.join(f.output,'resources','app','src','harness','index.js')),'the harness the main process loads is packaged');
  assert.ok(fs.existsSync(path.join(f.output,'resources','app','src','plugins','demo','tool.wasm')),'the plugin catalog, WebAssembly included, is packaged');
  for(const relative of ['resources/app/secret.txt','resources/app/src/core/rehearse.js','resources/default_app.asar'])
    assert.equal(fs.existsSync(path.join(f.output,relative)),false,relative);
  assert.throws(()=>assemblePortable(f),/already exists/);
});

test('refuses an Electron built for the other architecture, leaving nothing behind',{skip:!posix},t=>{
  const f=fixture(t,{machine:0x3e});
  assert.throws(()=>assemblePortable(f),/does not match the requested Linux architecture/);
  assert.throws(()=>assemblePortable({...f,arch:'ia32'}),/Unsupported Linux architecture/);
  f.save('electron/electron',Buffer.from('MZ not an ELF file at all, padded out to twenty bytes'),0o755);
  assert.throws(()=>assemblePortable({...f,arch:'x64'}),/not a Linux ELF binary/);
  assert.deepEqual(fs.readdirSync(f.base).sort(),['electron','project']);
});

test('the check catches a lost run permission, a changed file and an extra file',{skip:!posix},t=>{
  const f=fixture(t);assemblePortable(f);
  const launcher=path.join(f.output,'liminal-os');
  fs.chmodSync(launcher,0o644);
  assert.throws(()=>verifyPortable(f.output),/lost its executable bit\. Unpack the \.tar\.gz release with tar/);
  fs.chmodSync(launcher,0o755);
  fs.appendFileSync(path.join(f.output,'resources','app','src','ui','index.html'),'!');
  assert.throws(()=>verifyPortable(f.output),/checksum did not match: resources\/app\/src\/ui\/index\.html/);
  fs.writeFileSync(path.join(f.output,'resources','app','src','ui','index.html'),'fixture');
  verifyPortable(f.output);
  fs.writeFileSync(path.join(f.output,'extra.txt'),'x');
  assert.throws(()=>verifyPortable(f.output),/missing or unexpected files/);
});

test('the launcher only ever starts the bundled Electron, never with the sandbox off, and warns about 16K pages',()=>{
  assert.match(LAUNCHER,/^#!\/bin\/sh\n/);
  assert.match(LAUNCHER,/\nexec "\$here\/electron" "\$@"\n$/);
  assert.doesNotMatch(LAUNCHER,/no-sandbox/);
  assert.match(LAUNCHER,/getconf PAGESIZE/);
  assert.match(WORKER_LAUNCHER,/\nELECTRON_RUN_AS_NODE=1 exec "\$here\/electron" "\$here\/resources\/app\/src\/harness\/worker-cli\.js" "\$@"\n$/);
});

test('the shell scripts are executable and parse',{skip:!posix},()=>{
  const scripts=['setup-linux.sh','start-liminal.sh'];
  for(const name of scripts){
    const file=path.join(ROOT,name);
    assert.ok(fs.statSync(file).mode&0o100,name+' is not executable');
    execFileSync('sh',['-n',file]);
  }
  const launcher=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-launcher-')),'liminal-os');
  try{fs.writeFileSync(launcher,LAUNCHER);execFileSync('sh',['-n',launcher]);fs.writeFileSync(launcher,WORKER_LAUNCHER);execFileSync('sh',['-n',launcher]);}
  finally{fs.rmSync(path.dirname(launcher),{recursive:true,force:true});}
  // The development launcher never turns the sandbox off either.
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT,'start-liminal.sh'),'utf8'),/no-sandbox/);
});

test('both launchers find Electron through a symlink to them',{skip:!posix},()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-link-'));
  const fake='#!/bin/sh\necho "ran $(pwd -P) $*"\n';
  const put=(file,text)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text,{mode:0o755});};
  try{
    const pkg=path.join(tmp,'pkg'),dev=path.join(tmp,'dev'),bin=path.join(tmp,'bin');
    put(path.join(pkg,'liminal-os'),LAUNCHER);
    put(path.join(pkg,'liminal-worker'),WORKER_LAUNCHER);
    put(path.join(pkg,'electron'),'#!/bin/sh\necho "ran $(pwd -P) $ELECTRON_RUN_AS_NODE $*"\n');
    put(path.join(dev,'start-liminal.sh'),fs.readFileSync(path.join(ROOT,'start-liminal.sh'),'utf8'));
    put(path.join(dev,'node_modules','electron','dist','electron'),fake);
    fs.mkdirSync(bin);
    fs.symlinkSync(path.join(pkg,'liminal-os'),path.join(bin,'liminal-os'));
    fs.symlinkSync(path.join(pkg,'liminal-worker'),path.join(bin,'liminal-worker'));
    fs.symlinkSync(path.join(dev,'start-liminal.sh'),path.join(bin,'start-liminal'));
    const run=(name)=>execFileSync(path.join(bin,name),['x'],{cwd:tmp,encoding:'utf8',stdio:['ignore','pipe','ignore']});
    assert.equal(run('liminal-os'),`ran ${fs.realpathSync(tmp)}  x\n`);
    assert.equal(run('liminal-worker'),`ran ${fs.realpathSync(tmp)} 1 ${fs.realpathSync(pkg)}/resources/app/src/harness/worker-cli.js x\n`);
    assert.equal(run('start-liminal'),`ran ${fs.realpathSync(dev)} . x\n`);
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});

// Two ways to draw without the graphics card: LIMINAL_GPU=off when starting, or the saved
// "Draw without the graphics card" choice (Comfort and display). Both are read before the app is ready.
test('LIMINAL_GPU=off or the saved choice turns the graphics card off, read before the app is ready',()=>{
  const main=fs.readFileSync(path.join(ROOT,'src','desktop','main.js'),'utf8');
  const decide=main.indexOf("const gpuByEnv = process.env.LIMINAL_GPU === 'off', gpuOff = gpuByEnv || shown.gpu === 'off';");
  const off=main.indexOf('if (gpuOff) app.disableHardwareAcceleration();');
  assert.ok(decide>0&&off>decide,'the switch is gone');
  assert.ok(main.indexOf('let shown = display.load(PROFILE);')<decide,'the saved choice is read first');
  assert.ok(off<main.indexOf('app.whenReady'),'the switch must come before the app is ready');
  assert.equal((main.match(/disableHardwareAcceleration/g)||[]).length,1);
});

test('x64 portable keeps the standard launcher without the Pi helper',{skip:!posix},t=>{
  const f=fixture(t,{machine:0x3e});
  assemblePortable({...f,arch:'x64'});
  assert.equal(fs.existsSync(path.join(f.output,'liminal_pi.py')),false);
  assert.equal(verifyPortable(f.output).arch,'x64');
});

test('Pi launcher preflight, session flags and private diagnostics',{skip:process.platform!=='linux'},t=>{
  try { execFileSync('python3',['-B',path.join(__dirname,'liminal_pi_test.py')]); }
  catch (error) {
    if(error.code==='ENOENT')return t.skip('Python 3 is optional outside the Pi launcher.');
    throw error;
  }
});
