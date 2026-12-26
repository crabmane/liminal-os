'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto'),{createRequire}=require('node:module'),{execFileSync}=require('node:child_process'),zlib=require('node:zlib');
const runtime=require('../scripts/runtime-dependencies'),win=require('../scripts/package-win'),linux=require('../scripts/package-linux'),rc=require('../scripts/release-check');
const ROOT=path.resolve(__dirname,'..'),INSTALLED=path.join(ROOT,'node_modules','ws');
const sourceLock=JSON.parse(fs.readFileSync(path.join(ROOT,'package-lock.json'),'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
function fixture(t,platform='win32'){
 const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-wss-package-')));t.after(()=>fs.rmSync(base,{recursive:true,force:true,maxRetries:3,retryDelay:30}));
 const projectRoot=path.join(base,'project'),electronDist=path.join(base,'electron'),output=path.join(base,'portable'),arch='x64';
 const put=(relative,data='fixture\n',mode=0o644)=>{const target=path.join(base,...relative.split('/'));fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,data,{mode});};
 if(platform==='win32'){
   const PE=Buffer.alloc(70);PE.writeUInt16LE(0x5a4d);PE.writeUInt32LE(64,60);PE.writeUInt32LE(0x4550,64);PE.writeUInt16LE(0x8664,68);put('electron/electron.exe',PE);
 }else{
   const ELF=Buffer.alloc(64);ELF.writeUInt32BE(0x7f454c46,0);ELF[4]=2;ELF[5]=1;ELF.writeUInt16LE(0x3e,18);put('electron/electron',ELF,0o755);
   put('electron/chrome-sandbox','fixture',0o755);put('electron/chrome_crashpad_handler','fixture',0o755);
 }
 for(const file of ['electron/icudtl.dat','electron/LICENSE','electron/LICENSES.chromium.html','project/LICENSE','project/docs/M6-packaging.md','project/docs/RASPBERRY-PI.md','project/scripts/smoke-windows.ps1','project/src/core/shift.js','project/src/harness/index.js','project/src/harness/worker-cli.js','project/src/plugins/demo/liminal-plugin.json','project/src/desktop/main.js','project/src/desktop/preload.js','project/src/ui/index.html','project/node_modules/dev/private.js','project/secret.txt'])put(file);
 put('electron/version','45.6.1\n');
 put('project/docs/THIRD_PARTY_LICENSES.md',fs.readFileSync(path.join(ROOT,'docs/THIRD_PARTY_LICENSES.md')));
 const pkg={name:'liminal-test',version:'0.2.0',main:'src/desktop/main.js',devDependencies:{electron:'45.6.1'},dependencies:{ws:'8.23.4'}};
 put('project/package.json',JSON.stringify(pkg));put('project/package-lock.json',JSON.stringify({packages:{'':{dependencies:pkg.dependencies},'node_modules/electron':{version:'45.6.1',dev:true},'node_modules/ws':sourceLock.packages['node_modules/ws']}}));
 for(const f of runtime.FILES)put('project/node_modules/ws/'+f,fs.readFileSync(path.join(INSTALLED,...f.split('/'))));
 return {base,projectRoot,electronDist,output,arch,put};
}
function assertActualModule(app){
 assert.deepEqual(runtime.verifyRuntime(app),{packages:1,files:19,version:'8.23.4'});
 const req=createRequire(path.join(app,'package.json'));assert.equal(req.resolve('ws'),path.join(app,'node_modules','ws','index.js'));
 // Fresh child executes the same offline receiver probe planned for
 // actual extracted Electron binaries; no network or ambient module path.
 const env={...process.env,NODE_PATH:'',NODE_OPTIONS:'',WS_NO_BUFFER_UTIL:'1',WS_NO_UTF_8_VALIDATE:'1'};
 const probe=execFileSync(process.execPath,[path.join(ROOT,'scripts','probe-wss-runtime.js'),app],{cwd:app,env,encoding:'utf8',timeout:10000});
 assert.deepEqual(JSON.parse(probe),{version:'8.23.4',validFrame:true,oversizeRefused:true});
}
function unpackZip(zip,dest){
 // Own deterministic ZIP fixture only; verify each entry stays under root.
 const b=fs.readFileSync(zip),end=b.length-22;assert.equal(b.readUInt32LE(end),0x06054b50);
 let at=b.readUInt32LE(end+16);const count=b.readUInt16LE(end+10);
 for(let i=0;i<count;i++){
   assert.equal(b.readUInt32LE(at),0x02014b50);
   const n=b.readUInt16LE(at+28),name=b.toString('latin1',at+46,at+46+n),local=b.readUInt32LE(at+42),method=b.readUInt16LE(at+10),packed=b.readUInt32LE(at+20);
   assert.ok(name.startsWith('portable/')&&name.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!x.includes('\\')));
   const data=b.subarray(local+30+n,local+30+n+packed),out=path.join(dest,...name.split('/'));
   fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,method===8?zlib.inflateRawSync(data):data,{flag:'wx'});at+=46+n;
 }
}
test('actual pinned npm package assembled into Windows fixture, ZIP re-extracted, exact dependency and actual Receiver from extracted root',async t=>{
 const f=fixture(t);win.assemblePortable(f);const app=path.join(f.output,'resources','app');
 assertActualModule(app);assert.deepEqual(fs.readdirSync(path.join(app,'node_modules')),['ws']);assert.equal(fs.existsSync(path.join(app,'secret.txt')),false);
 const manifest=JSON.parse(fs.readFileSync(path.join(f.output,'SHA256SUMS.json'),'utf8'));
 assert.equal(manifest.files.filter(x=>x.file.startsWith('resources/app/node_modules/ws/')).length,19);
 assert.ok(manifest.files.some(x=>x.file==='resources/app/node_modules/ws/LICENSE'));assert.ok(manifest.files.some(x=>x.file==='resources/app/THIRD_PARTY_LICENSES.md'));
 const zip=await rc.archive(f.output,1700000000),dest=path.join(f.base,'unpacked');unpackZip(zip.archive,dest);
 const extracted=path.join(dest,'portable');assert.deepEqual(win.verifyPortable(extracted),win.verifyPortable(f.output));assertActualModule(path.join(extracted,'resources','app'));
});
test('actual Linux fixture contains exact runtime dependency, deterministic tar extraction, no host lookup',{skip:process.platform!=='linux'},async t=>{
 const f=fixture(t,'linux');linux.assemblePortable(f);assertActualModule(path.join(f.output,'resources','app'));
 const tar=await rc.archive(f.output,1700000000),dest=path.join(f.base,'unpacked');fs.mkdirSync(dest);execFileSync('tar',['-xzf',tar.archive,'-C',dest]);
 const extracted=path.join(dest,'portable');assert.deepEqual(linux.verifyPortable(extracted),linux.verifyPortable(f.output));assertActualModule(path.join(extracted,'resources','app'));
});
test('runtime staging rejects missing/edited/extra/linked source files and wrong dependency/lock integrity, no partial release',t=>{
 const f=fixture(t),root=path.join(f.projectRoot,'node_modules','ws'),idx=path.join(root,'index.js'),original=fs.readFileSync(idx);
 fs.unlinkSync(idx);assert.throws(()=>win.assemblePortable(f),/runtime dependency/);fs.writeFileSync(idx,original);
 fs.appendFileSync(idx,'// altered');assert.throws(()=>win.assemblePortable(f),/runtime dependency/);fs.writeFileSync(idx,original);
 fs.writeFileSync(path.join(root,'extra.js'),'x');assert.throws(()=>win.assemblePortable(f),/runtime dependency/);fs.unlinkSync(path.join(root,'extra.js'));
 fs.mkdirSync(path.join(root,'unexpected'));assert.throws(()=>win.assemblePortable(f),/runtime dependency/);fs.rmdirSync(path.join(root,'unexpected'));
 if(process.platform!=='win32'){
   fs.renameSync(idx,idx+'.old');fs.symlinkSync(idx+'.old',idx);assert.throws(()=>win.assemblePortable(f),/runtime dependency/);fs.unlinkSync(idx);fs.renameSync(idx+'.old',idx);
 }
 const lockFile=path.join(f.projectRoot,'package-lock.json'),lock=JSON.parse(fs.readFileSync(lockFile,'utf8'));const originalLock=JSON.stringify(lock);lock.packages['node_modules/ws'].integrity='sha512-invalid';fs.writeFileSync(lockFile,JSON.stringify(lock));assert.throws(()=>win.assemblePortable(f),/runtime dependency/);fs.writeFileSync(lockFile,originalLock);
 const pkg=path.join(f.projectRoot,'package.json'),p=JSON.parse(fs.readFileSync(pkg,'utf8'));p.dependencies.ws='^8.23.4';fs.writeFileSync(pkg,JSON.stringify(p));assert.throws(()=>win.assemblePortable(f),/runtime dependency/);
 assert.equal(fs.existsSync(f.output),false);assert.deepEqual(fs.readdirSync(f.base).sort(),['electron','project']);
});
test('independent package pin refuses tampered bytes even with forged checksum row, and rejects extra app module',t=>{
 const f=fixture(t);win.assemblePortable(f);const manifestFile=path.join(f.output,'SHA256SUMS.json'),manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8')),file='resources/app/node_modules/ws/index.js',target=path.join(f.output,...file.split('/'));
 const original=fs.readFileSync(target),changed=Buffer.from(original);changed[0]^=1;fs.writeFileSync(target,changed);const row=manifest.files.find(r=>r.file===file);row.sha256=sha(changed);fs.writeFileSync(manifestFile,JSON.stringify(manifest));assert.throws(()=>win.verifyPortable(f.output),/runtime dependency/);
 fs.writeFileSync(target,original);row.sha256=sha(original);fs.writeFileSync(manifestFile,JSON.stringify(manifest));win.verifyPortable(f.output);
 const modules=path.join(f.output,'resources','app','node_modules');fs.mkdirSync(path.join(modules,'other'));assert.throws(()=>runtime.verifyRuntime(path.join(f.output,'resources','app')),/runtime dependency/);
});
test('macOS-style actual app staging uses same pinned bytes; source script verifies before signing and after extraction',t=>{
 const f=fixture(t),app=path.join(f.base,'LIMINAL OS.app','Contents','Resources','app');fs.mkdirSync(app,{recursive:true});
 const pkg=JSON.parse(fs.readFileSync(path.join(f.projectRoot,'package.json'),'utf8')),lock=JSON.parse(fs.readFileSync(path.join(f.projectRoot,'package-lock.json'),'utf8'));
 const staged=runtime.stageRuntime(f.projectRoot,app,pkg,lock);fs.writeFileSync(path.join(app,'package.json'),JSON.stringify({name:'fixture',...staged}));assertActualModule(app);
 const script=fs.readFileSync(path.join(ROOT,'scripts/package-macos.js'),'utf8');assert.ok(script.indexOf('stageRuntime(root,appRoot')<script.indexOf("run('/usr/bin/codesign', ['--force'"));assert.ok(script.indexOf('verifyRuntime(extractedRoot)')>script.indexOf("const extractedRoot ="));
});
test('release license gate allows only official exact lock row, rejects integrity substitutions and unreviewed prod dependencies',()=>{
 const good=JSON.parse(JSON.stringify(sourceLock));assert.deepEqual(rc.auditLock(good).problems,[]);
 good.packages['node_modules/ws'].integrity='sha512-wrong';assert.match(rc.auditLock(good).problems.join('\n'),/ws.*would ship/);
 const extra=JSON.parse(JSON.stringify(sourceLock));extra.packages['node_modules/other']={version:'1.0.0',license:'MIT'};assert.match(rc.auditLock(extra).problems.join('\n'),/other.*would ship/);
});

test('newly created verification temp directory canonicalizes a trusted parent alias, strict package check still refuses aliased app roots',{skip:process.platform==='win32'},t=>{
 const f=fixture(t),real=path.join(f.base,'real-temp'),alias=path.join(f.base,'alias-temp');fs.mkdirSync(real);fs.symlinkSync(real,alias);
 const fresh=runtime.canonicalTemp(path.join(alias,'extract-'));assert.equal(path.dirname(fresh),real);
 const pkg=JSON.parse(fs.readFileSync(path.join(f.projectRoot,'package.json'),'utf8')),lock=JSON.parse(fs.readFileSync(path.join(f.projectRoot,'package-lock.json'),'utf8'));const app=path.join(fresh,'LIMINAL OS.app','Contents','Resources','app');fs.mkdirSync(app,{recursive:true});const staged=runtime.stageRuntime(f.projectRoot,app,pkg,lock);fs.writeFileSync(path.join(app,'package.json'),JSON.stringify(staged));assert.equal(runtime.verifyRuntime(app).version,'8.23.4');
 const aliasApp=path.join(alias,path.relative(real,app));assert.throws(()=>runtime.verifyRuntime(aliasApp),/runtime dependency/);
});
