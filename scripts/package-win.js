'use strict';
/* Package an already installed Windows Electron distribution; no downloads or signing. */
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {stageRuntime,verifyRuntime}=require('./runtime-dependencies');

const MANIFEST='SHA256SUMS.json';
const APP_DIRS=['core','desktop','harness','plugins','ui'];
const MACHINE={x64:0x8664,arm64:0xaa64,ia32:0x014c};
const EXT=new Set(['.js','.mjs','.cjs','.html','.css','.json','.svg','.png','.jpg','.jpeg','.webp','.ico','.woff2','.ttf','.ogg','.wav','.wasm','.wat']);
const LAUNCH='Launch LIMINAL OS.cmd';
const WORKER='liminal-worker.cmd';
// The worker program runs on this folder's Electron as plain Node (no window). Model calls only.
const WORKER_CMD='@echo off\r\nsetlocal\r\nset ELECTRON_RUN_AS_NODE=1\r\n"%~dp0electron.exe" "%~dp0resources\\app\\src\\harness\\worker-cli.js" %*\r\n';
const SKIP_RUNTIME=new Set(['src/core/rehearse.js']);
const SKIP_DIST=new Set(['resources/default_app.asar','resources/app','resources/app.asar']);
const REQUIRED=['electron.exe', 'icudtl.dat', 'resources/app/package.json','resources/app/src/desktop/main.js',
  'resources/app/src/desktop/preload.js','resources/app/src/ui/index.html','resources/app/src/harness/worker-cli.js',LAUNCH,WORKER,'smoke-windows.ps1'];
const validName=(x)=>/^[A-Za-z0-9._ -]+$/.test(x)&&!/[. ]$/.test(x)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x);
const cleanPath=(x)=>typeof x==='string'&&x.length<250&&x.split('/').every(validName);
const join=(base,rel)=>path.join(base,...rel.split('/'));
const json=(file)=>JSON.parse(fs.readFileSync(file,'utf8'));
function realDirectory(input){
  const root=path.resolve(input);
  if(!fs.lstatSync(root).isDirectory()||fs.lstatSync(root).isSymbolicLink()||fs.realpathSync(root)!==root)
    throw Error('Packaging roots must be real directories, not links.');
  return root;
}
function checkPE(file,arch){
  if(!Object.hasOwn(MACHINE,arch)) throw Error('Unsupported Windows architecture.');
  const fd=fs.openSync(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW||0));
  try {
    const head=Buffer.alloc(64);
    if(fs.readSync(fd,head,0,64,0)!==64||head.readUInt16LE(0)!==0x5a4d) throw Error('Installed Electron is not a Windows PE binary.');
    const offset=head.readUInt32LE(60);
    if(offset<64||offset>8*1024*1024) throw Error('Invalid Windows PE header.');
    const signature=Buffer.alloc(6);
    if(fs.readSync(fd,signature,0,6,offset)!==6||signature.readUInt32LE(0)!==0x4550||signature.readUInt16LE(4)!==MACHINE[arch])
      throw Error('Installed Electron does not match the requested Windows architecture.');
  } finally { fs.closeSync(fd); }
}
function files(root,{skipped=new Set(),permit=()=>true}={}){
  const result=[],folded=new Set();
  function walk(dir,prefix){
    for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
      const name=prefix+ent.name;
      if(skipped.has(name)) continue;
      if(!cleanPath(name)||folded.has(name.toLowerCase())) throw Error('An unsafe or conflicting package file name was found.');
      folded.add(name.toLowerCase());
      if(ent.isSymbolicLink()) throw Error('Links are not allowed in portable releases.');
      const absolute=path.join(dir,ent.name);
      if(ent.isDirectory()) walk(absolute,name+'/');
      else if(ent.isFile()){
        if(permit(name)) result.push(name);
      }else throw Error('Non-file content is not allowed in portable releases.');
    }
  }
  walk(root,'');
  return result.sort();
}
function shaFile(file){
  const fd=fs.openSync(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW||0));
  try{
    const buffer=Buffer.allocUnsafe(262_144), h=createHash('sha256');
    let bytes=0,n;
    while((n=fs.readSync(fd,buffer,0,buffer.length,null))>0){h.update(buffer.subarray(0,n));bytes+=n;}
    return {bytes,sha256:h.digest('hex')};
  }finally{fs.closeSync(fd);}
}
function write(root,relative,contents,encoding='utf8'){
  const target=join(root,relative);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,contents,{flag:'wx',encoding});
}
function copy(source,root,relative){
  const stat=fs.lstatSync(source);
  if(!stat.isFile()||stat.isSymbolicLink()) throw Error('Runtime source must be a regular file.');
  const target=join(root,relative);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);
}
function verifyPortable(input){
  const root=realDirectory(input), manifestPath=path.join(root,MANIFEST);
  const stat=fs.lstatSync(manifestPath);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>2*1024*1024) throw Error('Invalid portable checksum file.');
  const manifest=json(manifestPath);
  if(manifest.format!==1||manifest.platform!=='win32'||!Object.hasOwn(MACHINE,manifest.arch)||
    !Array.isArray(manifest.files)||!manifest.files.length||manifest.files.length>5000)
    throw Error('Invalid portable checksum manifest.');
  const expected=new Map(), folded=new Set();
  for(const row of manifest.files){
    if(!row||!cleanPath(row.file)||row.file.toLowerCase()===MANIFEST.toLowerCase()||folded.has(row.file.toLowerCase())||!Number.isSafeInteger(row.bytes)||
      row.bytes<0||typeof row.sha256!=='string'||! /^[a-f0-9]{64}$/.test(row.sha256)) throw Error('Invalid portable checksum entry.');
    folded.add(row.file.toLowerCase());expected.set(row.file,row);
  }
  const actual=files(root,{skipped:new Set([MANIFEST])});
  if(actual.length!==expected.size||actual.some(f=>!expected.has(f))||REQUIRED.some(f=>!expected.has(f)))
    throw Error('Portable release has missing or unexpected files.');
  for(const relative of actual){
    const witnessed=shaFile(join(root,relative)), calculated=expected.get(relative);
    if(witnessed.bytes!==calculated.bytes||witnessed.sha256!==calculated.sha256) throw Error('Portable file checksum did not match: '+relative);
  }
  const runtime=verifyRuntime(path.join(root,'resources','app'));
  if(runtime.packages&&!expected.has('resources/app/THIRD_PARTY_LICENSES.md'))throw Error('Portable release has missing runtime dependency notice.');
  checkPE(path.join(root,'electron.exe'),manifest.arch);
  return {platform:'win32',arch:manifest.arch,files:actual.length,electronVersion:manifest.electronVersion,appVersion:manifest.appVersion};
}
function assemblePortable({projectRoot,electronDist,output,arch}){
  if(!Object.hasOwn(MACHINE,arch)) throw Error('Unsupported Windows architecture.');
  const root=realDirectory(projectRoot), dist=realDirectory(electronDist), outputDir=path.resolve(output);
  const parent=realDirectory(path.dirname(outputDir));
  if(fs.existsSync(outputDir)||fs.readdirSync(parent).some(n=>n.toLowerCase()===path.basename(outputDir).toLowerCase()))
    throw Error('The versioned release folder already exists; nothing was overwritten.');
  const pkg=json(path.join(root,'package.json')), lock=json(path.join(root,'package-lock.json'));
  const pinned=pkg.devDependencies?.electron;
  if(typeof pinned!=='string'||!/^\d+\.\d+\.\d+$/.test(pinned)||pinned!==lock.packages?.['node_modules/electron']?.version||
    !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version)||!/^[-a-z0-9]+$/.test(pkg.name)||
    pkg.main!=='src/desktop/main.js') throw Error('Invalid app manifest or Electron dependency is not pinned in the lockfile.');
  const electronVersion=fs.readFileSync(path.join(dist,'version'),'utf8').trim().replace(/^v/,'');
  if(electronVersion!==pinned) throw Error('Installed Electron version does not match the pinned release. Run npm ci on Windows.');
  checkPE(path.join(dist,'electron.exe'),arch);
  const staged=fs.mkdtempSync(path.join(parent,'.liminal-portable-'));
  try {
    for(const rel of files(dist,{skipped:SKIP_DIST})) copy(join(dist,rel),staged,rel);
    for(const sub of APP_DIRS){
      const source=realDirectory(path.join(root,'src',sub));
      for(const rel of files(source,{permit:(f)=>EXT.has(path.extname(f).toLowerCase())})){
        const logical='src/'+sub+'/'+rel;
        if(!SKIP_RUNTIME.has(logical)) copy(join(source,rel),staged,'resources/app/'+logical);
      }
    }
    const runtime=stageRuntime(root,path.join(staged,'resources','app'),pkg,lock);
    write(staged,'resources/app/package.json',JSON.stringify({
      name:pkg.name,version:pkg.version,private:true,description:pkg.description,main:pkg.main,...runtime
    },null,2)+'\n');
    write(staged,LAUNCH,'@echo off\r\nsetlocal\r\ncd /d "%~dp0"\r\nstart "" "%~dp0electron.exe"\r\n');
    write(staged,WORKER,WORKER_CMD);
    copy(path.join(root,'scripts','smoke-windows.ps1'),staged,'smoke-windows.ps1');
    if(fs.existsSync(path.join(root,'scripts','mcp-receipts.js')))copy(path.join(root,'scripts','mcp-receipts.js'),staged,'resources/app/scripts/mcp-receipts.js');
    copy(path.join(root,'docs','M6-packaging.md'),staged,'PORTABLE-READ-ME.md');
    if(fs.existsSync(path.join(root,'LICENSE')))copy(path.join(root,'LICENSE'),staged,'resources/app/LICENSE');
    if(runtime.dependencies)copy(path.join(root,'docs','THIRD_PARTY_LICENSES.md'),staged,'resources/app/THIRD_PARTY_LICENSES.md');
    const manifest={format:1,platform:'win32',arch,appVersion:pkg.version,electronVersion,
      files:files(staged).map(file=>({file,...shaFile(join(staged,file))}))};
    write(staged,MANIFEST,JSON.stringify(manifest,null,2)+'\n');
    const verified=verifyPortable(staged);
    fs.renameSync(staged,outputDir);
    return {...verified,output:outputDir};
  }finally{fs.rmSync(staged,{recursive:true,force:true,maxRetries:3,retryDelay:50});}
}
function cli(args){
  if(args.length===2&&args[0]==='--verify') return verifyPortable(args[1]);
  if(args.length) throw Error('Usage: node scripts/package-win.js [--verify <portable-directory>]');
  if(process.platform!=='win32') throw Error('Building the portable application requires native Windows and its locally installed Electron.');
  const projectRoot=path.resolve(__dirname,'..'), pkg=json(path.join(projectRoot,'package.json'));
  const parent=path.join(projectRoot,'release');
  fs.mkdirSync(parent,{recursive:true});realDirectory(parent);
  const arch=process.arch;
  return assemblePortable({projectRoot,arch,electronDist:path.join(projectRoot,'node_modules','electron','dist'),
    output:path.join(parent,'LIMINAL-OS-Closing-Shift-'+pkg.version+'-win-'+arch)});
}
if(require.main===module){
  try { console.log(JSON.stringify(cli(process.argv.slice(2)),null,2)); }
  catch(error){ console.error(error.message);process.exitCode=1; }
}
module.exports={assemblePortable,verifyPortable,checkPE,
  // The Linux packager (scripts/package-linux.js) builds the same kind of folder with these.
  shared:{MANIFEST,APP_DIRS,EXT,SKIP_RUNTIME,SKIP_DIST,cleanPath,join,json,realDirectory,files,shaFile,write,copy}};
