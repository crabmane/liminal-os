'use strict';
/* Package an already installed Linux Electron distribution, x64 or arm64 (a Raspberry Pi 5 is arm64);
   no downloads or signing. The folder carries the same checksum file as the Windows build, plus which
   files must keep their executable bit, since a zip or a copy across file systems can drop it. */
const fs=require('node:fs');
const path=require('node:path');
const {stageRuntime,verifyRuntime}=require('./runtime-dependencies');
const {MANIFEST,APP_DIRS,EXT,SKIP_RUNTIME,SKIP_DIST,cleanPath,join,json,realDirectory,files,shaFile,write,copy}=require('./package-win').shared;

// ELF e_machine values: EM_X86_64 and EM_AARCH64.
const MACHINE={x64:0x3e,arm64:0xb7};
const LAUNCH='liminal-os';
const WORKER='liminal-worker';
const README='PORTABLE-READ-ME.md';
const PI='liminal_pi.py';
const REQUIRED=['electron','icudtl.dat','resources/app/package.json','resources/app/src/desktop/main.js',
  'resources/app/src/desktop/preload.js','resources/app/src/ui/index.html','resources/app/src/harness/worker-cli.js',LAUNCH,WORKER,README];
// Started by the launchers or by Electron itself; each has to stay executable.
const MUST_RUN=['electron',LAUNCH,WORKER,'chrome_crashpad_handler','chrome-sandbox'];
const runnable=(file)=>(fs.statSync(file).mode&0o100)!==0;

// The launcher is plain POSIX sh. It never adds --no-sandbox: if Chromium's sandbox cannot start,
// the read-me gives the one-time fix instead.
const LAUNCHER=`#!/bin/sh
# LIMINAL OS for Linux (x64 and arm64, Raspberry Pi 5 included). Arguments are passed to Electron.
# LIMINAL_GPU=off draws without the graphics card. See PORTABLE-READ-ME.md.
# Follow a symlink to this file (one in ~/.local/bin, say), so Electron is found beside the real file.
self=$(readlink -f "$0" 2>/dev/null) || self=$0
here=$(CDPATH= cd -- "$(dirname -- "\${self:-$0}")" && pwd -P) || exit 1
page=$(getconf PAGESIZE 2>/dev/null)
if [ -n "$page" ] && [ "$page" != 4096 ]; then
  echo "INFO this kernel uses $((page / 1024)) KB memory pages. If the window stays blank or the app closes by itself, see Troubleshooting in $here/${README}." >&2
fi
exec "$here/electron" "$@"
`;
// The worker program runs on the Electron in this folder as plain Node: no window, no display needed,
// so a headless Raspberry Pi can be a worker. It runs model calls only (see docs/WORKERS.md).
const WORKER_LAUNCHER=`#!/bin/sh
# LIMINAL worker: runs model calls for a LIMINAL colony. liminal-worker --help lists the commands.
self=$(readlink -f "$0" 2>/dev/null) || self=$0
here=$(CDPATH= cd -- "$(dirname -- "\${self:-$0}")" && pwd -P) || exit 1
ELECTRON_RUN_AS_NODE=1 exec "$here/electron" "$here/resources/app/src/harness/worker-cli.js" "$@"
`;

function checkELF(file,arch){
  if(!Object.hasOwn(MACHINE,arch)) throw Error('Unsupported Linux architecture.');
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{
    const head=Buffer.alloc(20);
    if(fs.readSync(fd,head,0,20,0)!==20||head.readUInt32BE(0)!==0x7f454c46) throw Error('Installed Electron is not a Linux ELF binary.');
    if(head[4]!==2||head[5]!==1) throw Error('Installed Electron is not a 64-bit little-endian Linux binary.');
    if(head.readUInt16LE(18)!==MACHINE[arch]) throw Error('Installed Electron does not match the requested Linux architecture.');
  }finally{fs.closeSync(fd);}
}
function verifyPortable(input){
  const root=realDirectory(input), manifestPath=path.join(root,MANIFEST);
  const stat=fs.lstatSync(manifestPath);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>2*1024*1024) throw Error('Invalid portable checksum file.');
  const manifest=json(manifestPath);
  if(manifest.format!==1||manifest.platform!=='linux'||!Object.hasOwn(MACHINE,manifest.arch)||
    !Array.isArray(manifest.files)||!manifest.files.length||manifest.files.length>5000)
    throw Error('Invalid portable checksum manifest.');
  const expected=new Map();
  for(const row of manifest.files){
    if(!row||!cleanPath(row.file)||row.file===MANIFEST||expected.has(row.file)||!Number.isSafeInteger(row.bytes)||row.bytes<0||
      typeof row.sha256!=='string'||!/^[a-f0-9]{64}$/.test(row.sha256)||typeof row.executable!=='boolean')
      throw Error('Invalid portable checksum entry.');
    expected.set(row.file,row);
  }
  const actual=files(root,{skipped:new Set([MANIFEST])});
  if(actual.length!==expected.size||actual.some(f=>!expected.has(f))||REQUIRED.some(f=>!expected.has(f)))
    throw Error('Portable release has missing or unexpected files.');
  for(const name of MUST_RUN) if(expected.has(name)&&!expected.get(name).executable) throw Error('The checksum file does not mark '+name+' as executable.');
  for(const relative of actual){
    const witnessed=shaFile(join(root,relative)), calculated=expected.get(relative);
    if(witnessed.bytes!==calculated.bytes||witnessed.sha256!==calculated.sha256) throw Error('Portable file checksum did not match: '+relative);
    if(calculated.executable&&!runnable(join(root,relative)))
      throw Error(relative+' lost its executable bit. Unpack the .tar.gz release with tar, not a zip tool.');
  }
  const runtime=verifyRuntime(path.join(root,'resources','app'));
  if(runtime.packages&&!expected.has('resources/app/THIRD_PARTY_LICENSES.md'))throw Error('Portable release has missing runtime dependency notice.');
  checkELF(path.join(root,'electron'),manifest.arch);
  return {platform:'linux',arch:manifest.arch,files:actual.length,electronVersion:manifest.electronVersion,appVersion:manifest.appVersion};
}
function assemblePortable({projectRoot,electronDist,output,arch}){
  if(!Object.hasOwn(MACHINE,arch)) throw Error('Unsupported Linux architecture.');
  const root=realDirectory(projectRoot), dist=realDirectory(electronDist), outputDir=path.resolve(output);
  const parent=realDirectory(path.dirname(outputDir));
  if(fs.existsSync(outputDir)) throw Error('The versioned release folder already exists; nothing was overwritten.');
  const pkg=json(path.join(root,'package.json')), lock=json(path.join(root,'package-lock.json'));
  const pinned=pkg.devDependencies?.electron;
  if(typeof pinned!=='string'||!/^\d+\.\d+\.\d+$/.test(pinned)||pinned!==lock.packages?.['node_modules/electron']?.version||
    !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version)||!/^[-a-z0-9]+$/.test(pkg.name)||
    pkg.main!=='src/desktop/main.js') throw Error('Invalid app manifest or Electron dependency is not pinned in the lockfile.');
  const electronVersion=fs.readFileSync(path.join(dist,'version'),'utf8').trim().replace(/^v/,'');
  if(electronVersion!==pinned) throw Error('Installed Electron version does not match the pinned release. Run npm ci.');
  checkELF(path.join(dist,'electron'),arch);
  const staged=fs.mkdtempSync(path.join(parent,'.liminal-portable-'));
  try{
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
    write(staged,LAUNCH,LAUNCHER);
    fs.chmodSync(join(staged,LAUNCH),0o755);
    write(staged,WORKER,WORKER_LAUNCHER);
    fs.chmodSync(join(staged,WORKER),0o755);
    if(fs.existsSync(path.join(root,'scripts','mcp-receipts.js')))copy(path.join(root,'scripts','mcp-receipts.js'),staged,'resources/app/scripts/mcp-receipts.js');
    if(arch==='arm64')copy(path.join(root,'scripts',PI),staged,PI);
    copy(path.join(root,'docs','RASPBERRY-PI.md'),staged,README);
    if(fs.existsSync(path.join(root,'LICENSE')))copy(path.join(root,'LICENSE'),staged,'resources/app/LICENSE');
    for(const name of MUST_RUN) if(fs.existsSync(join(staged,name))&&!runnable(join(staged,name)))
      throw Error('Installed Electron file '+name+' is not executable. Run npm ci again.');
    if(runtime.dependencies)copy(path.join(root,'docs','THIRD_PARTY_LICENSES.md'),staged,'resources/app/THIRD_PARTY_LICENSES.md');
    const manifest={format:1,platform:'linux',arch,appVersion:pkg.version,electronVersion,
      files:files(staged).map(file=>({file,...shaFile(join(staged,file)),executable:runnable(join(staged,file))}))};
    write(staged,MANIFEST,JSON.stringify(manifest,null,2)+'\n');
    const verified=verifyPortable(staged);
    fs.renameSync(staged,outputDir);
    return {...verified,output:outputDir};
  }finally{fs.rmSync(staged,{recursive:true,force:true,maxRetries:3,retryDelay:50});}
}
const USAGE='Usage: node scripts/package-linux.js [--arch x64|arm64 --electron-dist <folder>] | --verify <portable-directory>';
function cli(args){
  if(args.length===2&&args[0]==='--verify') return verifyPortable(args[1]);
  let arch=process.arch, electronDist=null;
  // --arch and --electron-dist come together: they package another Electron download, such as
  // the linux-arm64 one on an x64 machine.
  if(args.length===4&&args[0]==='--arch'&&args[2]==='--electron-dist'){arch=args[1];electronDist=path.resolve(process.env.INIT_CWD||process.cwd(),args[3]);}
  else if(args.length) throw Error(USAGE);
  if(process.platform!=='linux') throw Error('Building the Linux package needs Linux, which keeps the executable bits the package records.');
  const projectRoot=path.resolve(__dirname,'..'), pkg=json(path.join(projectRoot,'package.json'));
  const parent=path.join(projectRoot,'release');
  fs.mkdirSync(parent,{recursive:true});realDirectory(parent);
  return assemblePortable({projectRoot,arch,electronDist:electronDist||path.join(projectRoot,'node_modules','electron','dist'),
    output:path.join(parent,'LIMINAL-OS-Closing-Shift-'+pkg.version+'-linux-'+arch)});
}
if(require.main===module){
  try{console.log(JSON.stringify(cli(process.argv.slice(2)),null,2));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={assemblePortable,verifyPortable,checkELF,LAUNCHER,WORKER_LAUNCHER};
