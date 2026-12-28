'use strict';
// Explicit online release gate, deliberately separate from offline packaging.
// Audit only the committed public dependency snapshot in an isolated temporary
// npm directory. No fix/install, project/user npmrc, ambient credential env,
// raw registry response or persistent receipt.
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {types}=require('node:util');
const REGISTRY='https://registry.npmjs.org/';
const COUNTS=['info','low','moderate','high','critical','total'];
const DEPENDENCIES=['prod','dev','optional','peer','peerOptional','total'];
const LIMIT=Object.freeze({manifest:64*1024,lock:1024*1024,packages:4096,output:8*1024*1024,timeout:120000});
const ARGS=Object.freeze(['audit','--json','--include=prod','--include=dev','--include=optional','--include=peer','--audit-level=low',
 '--offline=false','--prefer-offline=false','--prefer-online','--package-lock=true','--package-lock-only=true','--ignore-scripts=true',
 '--registry='+REGISTRY,'--strict-ssl=true','--fetch-retries=0','--update-notifier=false','--fund=false','--progress=false','--color=false']);
class AuditFailure extends Error{}
const fail=message=>new AuditFailure(message);
const plain=v=>v!==null&&typeof v==='object'&&!types.isProxy(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exactObject=(v,keys)=>plain(v)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(v,k)??{},'value'));
const own=(v,k)=>Object.getOwnPropertyDescriptor(v,k)?.value;
const sha=b=>createHash('sha256').update(b).digest('hex');
const clock=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const nameOk=s=>typeof s==='string'&&s.length<=214&&/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?![\s\S])/.test(s);
const versionOk=s=>typeof s==='string'&&s.length<=100&&/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?![\s\S])/.test(s);
const specOk=s=>typeof s==='string'&&s.length>=1&&s.length<=160&&s.trim()===s&&/^[0-9A-Za-z.*^~<>=|+ -]+(?![\s\S])/.test(s)&&!/[A-Za-z]{2,}/.test(s);
const digestOk=s=>typeof s==='string'&&/^sha512-[A-Za-z0-9+/]{86}==$/.test(s)&&Buffer.from(s.slice(7),'base64').length===64&&Buffer.from(s.slice(7),'base64').toString('base64')===s.slice(7);
const depFields=['dependencies','devDependencies','optionalDependencies','peerDependencies'];
const typed=Object.getPrototypeOf(Uint8Array.prototype);
function copyBuffer(v,max){
 if(types.isProxy(v)||!Buffer.isBuffer(v)||['length','byteLength','byteOffset','buffer'].some(k=>Object.hasOwn(v,k)))throw fail('Release audit bytes unavailable.');
 const n=Object.getOwnPropertyDescriptor(typed,'byteLength').get.call(v);
 if(n<1||n>max)throw fail('Release audit bytes unavailable.');
 const backing=Object.getOwnPropertyDescriptor(typed,'buffer').get.call(v);
 if(types.isSharedArrayBuffer(backing))throw fail('Release audit bytes unavailable.');
 return Buffer.from(new Uint8Array(backing,Object.getOwnPropertyDescriptor(typed,'byteOffset').get.call(v),n));
}
function decode(v,max){
 if(typeof v==='string'){if(Buffer.byteLength(v,'utf8')>max||!v.isWellFormed())throw fail('Release audit response too large or invalid.');return v;}
 try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(copyBuffer(v,max));}catch{throw fail('Release audit response too large or invalid.');}
}
function resultOk(result){
 if(!plain(result))return false;
 const data=k=>Object.hasOwn(Object.getOwnPropertyDescriptor(result,k)??{},'value');
 return ['status','signal','stdout'].every(data)&&(!Object.hasOwn(result,'error')||data('error')&&!own(result,'error'))&&own(result,'signal')===null&&own(result,'status')===0;
}
function parseResult(result,expected){
 if(!resultOk(result))
  throw fail('npm audit did not complete successfully (including registry errors and timeouts).');
 const raw=decode(own(result,'stdout'),LIMIT.output);let report;
 try{report=JSON.parse(raw);}catch{throw fail('npm audit returned malformed JSON.');}
 if(!exactObject(report,['auditReportVersion','vulnerabilities','metadata'])||report.auditReportVersion!==2||!exactObject(report.vulnerabilities,[])||
    !exactObject(report.metadata,['vulnerabilities','dependencies'])||!exactObject(report.metadata.vulnerabilities,COUNTS)||
    !COUNTS.every(k=>report.metadata.vulnerabilities[k]===0))
  throw fail('npm audit did not report a recognized, entirely zero-vulnerability result.');
 // An exact empty report contains no string values. Reject duplicate and
 // escaped member spellings before trusting the parsed zero counts.
 const members=3+2+COUNTS.length+DEPENDENCIES.length;
 if(raw.includes('\\')||[...raw.matchAll(/"[a-zA-Z]+"\s*:/g)].length!==members||/[^\x20-\x7e\r\n\t]/.test(raw))
  throw fail('npm audit returned ambiguous JSON members.');
 const deps=report.metadata.dependencies;
 if(!exactObject(deps,DEPENDENCIES)||!DEPENDENCIES.every(k=>Number.isSafeInteger(deps[k])&&deps[k]>=0)||
    deps.dev<1||deps.total<1||deps.total>LIMIT.packages||DEPENDENCIES.slice(0,-1).some(k=>deps[k]>deps.total+1)||
    DEPENDENCIES.slice(0,-1).reduce((n,k)=>n+deps[k],0)<deps.total||
    (expected!==undefined&&(typeof expected==='number'?(!Number.isSafeInteger(expected)||expected<1||deps.total!==expected):
      !exactObject(expected,DEPENDENCIES)||!DEPENDENCIES.every(k=>Number.isSafeInteger(own(expected,k))&&deps[k]===own(expected,k)))))
  throw fail('npm audit dependency coverage is missing or malformed (development dependencies required).');
 return {dependencies:{...deps},vulnerabilities:{...report.metadata.vulnerabilities}};
}
function validate(result){parseResult(result);return true;}
// Recognize only a structurally consistent completed advisory report. It is
// never success evidence: no raw finding name, URL, text or stderr is emitted.
function recognizedFindingCounts(result,initial){
 try{
  if(!plain(result)||!['status','signal','stdout'].every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(result,k)??{},'value'))||
     (Object.hasOwn(result,'error')&&(!Object.hasOwn(Object.getOwnPropertyDescriptor(result,'error')??{},'value')||own(result,'error')))||
     own(result,'signal')!==null||![0,1].includes(own(result,'status')))return null;
  const raw=decode(own(result,'stdout'),LIMIT.output),report=JSON.parse(raw);
  // Match the bundled JSON reporter exactly, allowing its terminal LF.
  // Reserializing rejects duplicate keys and ambiguous spellings even deep
  // inside advisories; huge malformed nesting fails closed in this catch.
  const pretty=JSON.stringify(report,null,2);
  if(raw!==pretty&&raw!==pretty+'\n')return null;
  if(!exactObject(report,['auditReportVersion','vulnerabilities','metadata'])||report.auditReportVersion!==2||
     !plain(report.vulnerabilities)||!exactObject(report.metadata,['vulnerabilities','dependencies']))return null;
  const expected=initial.dependencies,counts=report.metadata.vulnerabilities,deps=report.metadata.dependencies;
  if(!exactObject(deps,DEPENDENCIES)||!DEPENDENCIES.every(k=>Number.isSafeInteger(deps[k])&&deps[k]===expected[k])||
     !exactObject(counts,COUNTS)||!COUNTS.every(k=>Number.isSafeInteger(counts[k])&&counts[k]>=0&&counts[k]<=initial.packages))return null;
  const rows=Object.entries(report.vulnerabilities),actual=Object.fromEntries(COUNTS.map(k=>[k,0]));
  if(!rows.length||rows.length!==counts.total||rows.length>initial.packages)return null;
  const lock=canonicalJson(initial.lock.bytes,LIMIT.lock).packages;
  const validFields=['name','severity','isDirect','via','effects','range','nodes','fixAvailable'];
  for(const [name,row] of rows){
   if(!nameOk(name)||!exactObject(row,validFields)||row.name!==name||!COUNTS.slice(0,-1).includes(row.severity)||
      typeof row.isDirect!=='boolean'||typeof row.range!=='string'||!row.range.length||row.range.length>4096||
      !Array.isArray(row.via)||!row.via.length||row.via.length>LIMIT.packages||
      !row.via.every(v=>nameOk(v)||(plain(v)&&typeof v.name==='string'&&nameOk(v.name)&&typeof v.severity==='string'&&COUNTS.slice(0,-1).includes(v.severity)))||
      !Array.isArray(row.effects)||row.effects.length>LIMIT.packages||!row.effects.every(nameOk)||
      !Array.isArray(row.nodes)||!row.nodes.length||row.nodes.length>initial.packages||new Set(row.nodes).size!==row.nodes.length||
      !row.nodes.every(n=>typeof n==='string'&&Object.hasOwn(lock,n)&&packageNameAt(n)===name)||
      !(typeof row.fixAvailable==='boolean'||(exactObject(row.fixAvailable,['name','version','isSemVerMajor'])&&nameOk(row.fixAvailable.name)&&versionOk(row.fixAvailable.version)&&typeof row.fixAvailable.isSemVerMajor==='boolean')))return null;
   actual[row.severity]++;actual.total++;
  }
  if(!COUNTS.every(k=>actual[k]===counts[k])||own(result,'status')!==(actual.total>actual.info?1:0))return null;
  return {dependencies:{...deps},vulnerabilities:actual};
 }catch{return null;}
}
const stamp=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
function readRegular(file,cap){
 const a=fs.lstatSync(file,{bigint:true});if(!a.isFile()||a.nlink!==1n||a.ino===0n||a.size<1n||a.size>BigInt(cap)||fs.realpathSync(file)!==file)throw fail('Public dependency snapshot unavailable.');
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
 try{
  const b=fs.fstatSync(fd,{bigint:true});if(stamp(a)!==stamp(b))throw fail('Public dependency snapshot changed.');
  const bytes=Buffer.alloc(Number(b.size));let n=0;while(n<bytes.length){const got=fs.readSync(fd,bytes,n,bytes.length-n,null);if(!got)throw fail('Public dependency snapshot changed.');n+=got;}
  if(fs.readSync(fd,Buffer.alloc(1),0,1,null)!==0||stamp(fs.fstatSync(fd,{bigint:true}))!==stamp(b)||stamp(fs.lstatSync(file,{bigint:true}))!==stamp(b)||fs.realpathSync(file)!==file)throw fail('Public dependency snapshot changed.');
  return {bytes,sha256:sha(bytes),identity:stamp(b)};
 }finally{fs.closeSync(fd);}
}
function canonicalJson(bytes,max){
 const raw=decode(bytes,max);let value;try{value=JSON.parse(raw);}catch{throw fail('Public dependency JSON is malformed.');}
 if(!plain(value)||JSON.stringify(value,null,2)+'\n'!==raw)throw fail('Public dependency JSON is not canonical.');
 return value;
}
function depMap(v){
 if(v===undefined)return {};
 if(!plain(v)||Object.keys(v).length>LIMIT.packages)throw fail('Public dependency declarations unavailable.');
 for(const [k,s] of Object.entries(v))if(!nameOk(k)||!specOk(s))throw fail('Only reviewed public registry dependency declarations are supported.');
 return v;
}
function sameMap(a,b){const aa=depMap(a),bb=depMap(b);return Object.keys(aa).length===Object.keys(bb).length&&Object.keys(aa).every(k=>Object.hasOwn(bb,k)&&aa[k]===bb[k]);}
function overrides(v,depth=0){
 if(v===undefined)return;
 if(!plain(v)||depth>4||Object.keys(v).length>LIMIT.packages)throw fail('Unsupported dependency override.');
 for(const [k,x] of Object.entries(v)){if(!nameOk(k))throw fail('Unsupported dependency override.');if(typeof x==='string'){if(!versionOk(x))throw fail('Unsupported dependency override.');}else overrides(x,depth+1);}
}
function packageNameAt(p){
 if(typeof p!=='string'||p.length>1024||!p.startsWith('node_modules/'))throw fail('Unsupported lock package path.');
 const values=p.slice(13).split('/node_modules/');if(values.length>16||!values.every(nameOk))throw fail('Unsupported lock package path.');
 return values.at(-1);
}
function inspectSnapshot(manifestBytes,lockBytes){
 const pkg=canonicalJson(manifestBytes,LIMIT.manifest),lock=canonicalJson(lockBytes,LIMIT.lock);
 const pkgFields=['name','version','private','license','description','main','engines','scripts','dependencies','devDependencies','optionalDependencies','peerDependencies','peerDependenciesMeta','overrides'];
 if(!Object.keys(pkg).every(k=>pkgFields.includes(k))||!nameOk(pkg.name)||!versionOk(pkg.version)||pkg.private!==true||
    !exactObject(lock,['name','version','lockfileVersion','requires','packages'])||lock.name!==pkg.name||lock.version!==pkg.version||lock.lockfileVersion!==3||lock.requires!==true||!plain(lock.packages))
  throw fail('Unsupported public dependency snapshot.');
 overrides(pkg.overrides);
 const rootFields=['name','version','license','engines','dependencies','devDependencies','optionalDependencies','peerDependencies','peerDependenciesMeta'];
 const root=lock.packages[''];if(!plain(root)||!Object.keys(root).every(k=>rootFields.includes(k))||root.name!==pkg.name||root.version!==pkg.version||!depFields.every(k=>sameMap(root[k],pkg[k]))||!Object.keys(depMap(pkg.devDependencies)).length||
    !depFields.every(k=>Object.values(depMap(pkg[k])).every(versionOk)))
  throw fail('Public lock root differs from exact pinned package declarations.');
 const rows=Object.entries(lock.packages);if(rows.length<2||rows.length>LIMIT.packages+1)throw fail('Public lock package count unavailable.');
 for(const k of depFields)for(const [name,version] of Object.entries(depMap(pkg[k])))if(lock.packages['node_modules/'+name]?.version!==version)throw fail('Pinned direct dependency differs from lock.');
 // npm audit's version-2 dependency metadata counts the virtual root in
 // the category tallies but excludes it from total; category flags overlap.
 // Compare every reported count, not merely a nonzero development count.
 const dependencies={prod:1,dev:0,optional:0,peer:0,peerOptional:0,total:rows.length-1};
 const allowed=['name','version','resolved','integrity','license','dev','optional','peer','peerOptional','devOptional','dependencies','optionalDependencies','peerDependencies','peerDependenciesMeta','engines','bin','funding','hasInstallScript','os','cpu','libc'];
 for(const [key,r] of rows){
  if(key==='')continue;
  const name=packageNameAt(key),short=name.slice(name.lastIndexOf('/')+1);
  if(!plain(r)||!Object.keys(r).every(k=>allowed.includes(k))||(r.name!==undefined&&r.name!==name)||!versionOk(r.version)||
    r.resolved!==REGISTRY+name+'/-/'+short+'-'+r.version+'.tgz'||!digestOk(r.integrity)||
    ['dev','optional','peer','peerOptional','devOptional','hasInstallScript'].some(k=>r[k]!==undefined&&typeof r[k]!=='boolean'))throw fail('Only pinned public registry lock rows are supported.');
  for(const k of depFields)depMap(r[k]);
  let prod=true;for(const k of ['dev','optional','peer','peerOptional'])if(r[k]===true){dependencies[k]++;prod=false;}if(prod)dependencies.prod++;
 }
 return {packages:rows.length-1,dependencies};
}
function fixedTools(){
 const node=fs.realpathSync(process.execPath),bin=path.dirname(node);
 const candidates=process.platform==='win32'?[path.join(bin,'node_modules','npm','bin','npm-cli.js')]:[path.resolve(bin,'../lib/node_modules/npm/bin/npm-cli.js'),
  ...(node==='/usr/bin/node'?['/usr/share/nodejs/npm/bin/npm-cli.js']:[])];
 let cli;
 for(const p of candidates){try{const a=fs.lstatSync(p);if(a.isFile()&&fs.realpathSync(p)===p){cli=p;break;}}catch(e){if(e.code!=='ENOENT')throw e;}}
 if(!cli||typeof process.env.npm_execpath!=='string'||path.resolve(process.env.npm_execpath)!==cli)throw fail('Run this explicit gate using the bundled npm installation.');
 const npmRoot=path.dirname(path.dirname(cli)),builtin=path.join(npmRoot,'npmrc');
 // A custom built-in npmrc is not inspected or inherited. Refuse it rather
 // than assume it has no registry/proxy/auth settings.
 try{fs.lstatSync(builtin);throw fail('Custom bundled npm config is unsupported by this audit gate.');}catch(e){if(e.code!=='ENOENT')throw e;}
 const npmManifest=JSON.parse(decode(readRegular(path.join(npmRoot,'package.json'),LIMIT.manifest).bytes,LIMIT.manifest));
 if(npmManifest.name!=='npm'||!versionOk(npmManifest.version))throw fail('Bundled npm identity unavailable.');
 const gitCandidates=process.platform==='win32'?['C:\\Program Files\\Git\\cmd\\git.exe']:[ '/usr/bin/git','/bin/git'];
 let git;
 for(const p of gitCandidates){try{const q=fs.realpathSync(p);if(fs.statSync(q).isFile()){git=q;break;}}catch(e){if(e.code!=='ENOENT')throw e;}}
 if(!git)throw fail('Supported local Git executable unavailable.');
 return {node,cli,git,npmVersion:npmManifest.version,nodeVersion:process.version};
}
function isolatedWorkspace(){
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-release-audit-')));
 try{
  if(process.platform!=='win32')fs.chmodSync(dir,0o700);
  const home=path.join(dir,'home'),cache=path.join(dir,'cache'),temp=path.join(dir,'temp'),project=path.join(dir,'project');
  for(const p of [home,cache,temp,project])fs.mkdirSync(p,{mode:0o700});
  const userconfig=path.join(dir,'user.npmrc'),globalconfig=path.join(dir,'global.npmrc'),gitconfig=path.join(dir,'git.config');
  for(const p of [userconfig,globalconfig,gitconfig])fs.writeFileSync(p,Buffer.alloc(0),{flag:'wx',mode:0o600});
  return {dir,home,cache,temp,project,userconfig,globalconfig,gitconfig};
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
}
function minimalEnv(work,tools){
 const out={HOME:work.home,USERPROFILE:work.home,APPDATA:work.home,LOCALAPPDATA:work.home,TMPDIR:work.temp,TMP:work.temp,TEMP:work.temp,
  PATH:path.dirname(tools.node),LANG:'C.UTF-8',LC_ALL:'C.UTF-8'};
 if(process.platform==='win32'){out.SystemRoot='C:\\Windows';out.WINDIR='C:\\Windows';}
 return out;
}
function child(run,file,args,options,limit=LIMIT.output){
 const result=run(file,args,{...options,timeout:LIMIT.timeout,maxBuffer:limit,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
 if(!resultOk(result))throw fail('Local release audit prerequisite did not complete.');
 return result;
}
function gitSnapshot(root,tools,work,run){
 const env={...minimalEnv(work,tools),GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:work.gitconfig,GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:''};
 const call=(args,max)=>copyBuffer(own(child(run,tools.git,['--no-pager','--no-replace-objects','-C',root,...args],{cwd:root,env},max),'stdout'),max);
 const top=decode(call(['rev-parse','--show-toplevel'],4096),4096).replace(/\r?\n$/,'');
 if(fs.realpathSync(top)!==root)throw fail('Audit must run at the exact repository root.');
 const getRevision=()=>{const raw=decode(call(['rev-parse','--verify','HEAD'],128),128);if(!/^[a-f0-9]{40}\r?\n(?![\s\S])/.test(raw))throw fail('Git revision unavailable.');return raw.trim();};
 const revision=getRevision();
 const manifest=readRegular(path.join(root,'package.json'),LIMIT.manifest),lock=readRegular(path.join(root,'package-lock.json'),LIMIT.lock);
 if(!manifest.bytes.equals(call(['cat-file','blob',revision+':package.json'],LIMIT.manifest))||!lock.bytes.equals(call(['cat-file','blob',revision+':package-lock.json'],LIMIT.lock)))
  throw fail('Public package and lock must exactly match the committed Git revision.');
 const inspected=inspectSnapshot(manifest.bytes,lock.bytes);
 if(getRevision()!==revision||!sameFile(manifest,readRegular(path.join(root,'package.json'),LIMIT.manifest))||!sameFile(lock,readRegular(path.join(root,'package-lock.json'),LIMIT.lock)))throw fail('Public dependency snapshot changed.');
 return {revision,manifest,lock,packages:inspected.packages,dependencies:inspected.dependencies};
}
const sameFile=(a,b)=>a.identity===b.identity&&a.sha256===b.sha256&&a.bytes.equals(b.bytes);
const unchanged=(a,b)=>a.revision===b.revision&&a.packages===b.packages&&['manifest','lock'].every(k=>sameFile(a[k],b[k]));
function emptyConfig(file){
 const before=fs.lstatSync(file,{bigint:true});if(!before.isFile()||before.nlink!==1n||before.size!==0n||fs.realpathSync(file)!==file||(process.platform!=='win32'&&((before.mode&0o7777n)!==0o600n||before.uid!==BigInt(process.getuid()))))throw fail('Isolated audit configuration changed.');
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
 try{if(stamp(fs.fstatSync(fd,{bigint:true}))!==stamp(before)||fs.readSync(fd,Buffer.alloc(1),0,1,null)!==0||stamp(fs.fstatSync(fd,{bigint:true}))!==stamp(before)||stamp(fs.lstatSync(file,{bigint:true}))!==stamp(before)||fs.realpathSync(file)!==file)throw fail('Isolated audit configuration changed.');return stamp(before);}finally{fs.closeSync(fd);}
}
function checkIsolation(work,empty=true){
 const directories=[work.dir,work.project,work.home,work.cache,work.temp].map(p=>{const s=fs.lstatSync(p,{bigint:true});if(!s.isDirectory()||fs.realpathSync(p)!==p||(process.platform!=='win32'&&((s.mode&0o7777n)!==0o700n||s.uid!==BigInt(process.getuid()))))throw fail('Isolated audit directory changed.');return [s.dev,s.ino,s.mode,s.uid,s.gid].join(':');});
 const names=fs.readdirSync(work.project).sort();if(JSON.stringify(names)!==JSON.stringify(['package-lock.json','package.json']))throw fail('Unexpected isolated audit project files.');
 if(empty&&[work.home,work.cache,work.temp].some(p=>fs.readdirSync(p).length))throw fail('Unexpected isolated audit environment files.');
 return {directories,configs:[work.userconfig,work.globalconfig,work.gitconfig].map(emptyConfig)};
}
function toolSnapshot(tools){
 const keys=['node','cli','git','npmVersion','nodeVersion'];if(!exactObject(tools,keys)||!keys.every(k=>typeof own(tools,k)==='string')||!['node','cli','git'].every(k=>path.isAbsolute(own(tools,k)))||!versionOk(own(tools,'npmVersion'))||!/^v[0-9]+\.[0-9]+\.[0-9]+(?![\s\S])/.test(own(tools,'nodeVersion')))throw fail('Audit receipt identity unavailable.');
 return Object.freeze(Object.fromEntries(keys.map(k=>[k,own(tools,k)])));
}
// Injectable runner is solely a test seam. CLI always fixes repository root,
// bundled npm, official registry, Git and temporary environment.
function runAudit({root=path.join(__dirname,'..'),run=spawnSync,tools=fixedTools(),now=Date.now}={}){
 tools=toolSnapshot(tools);root=fs.realpathSync(root);
 const work=isolatedWorkspace();
 try{
  const initial=gitSnapshot(root,tools,work,run);
  const pm=path.join(work.project,'package.json'),pl=path.join(work.project,'package-lock.json');
  fs.writeFileSync(pm,initial.manifest.bytes,{flag:'wx',mode:0o600});fs.writeFileSync(pl,initial.lock.bytes,{flag:'wx',mode:0o600});
  const before=[readRegular(pm,LIMIT.manifest),readRegular(pl,LIMIT.lock)];
  if(!before[0].bytes.equals(initial.manifest.bytes)||!before[1].bytes.equals(initial.lock.bytes))throw fail('Isolated public dependency copy changed.');
  const configs=checkIsolation(work);
  const args=[tools.cli,...ARGS,'--userconfig='+work.userconfig,'--globalconfig='+work.globalconfig,'--cache='+work.cache];
  const result=run(tools.node,args,{cwd:work.project,env:minimalEnv(work,tools),timeout:LIMIT.timeout,maxBuffer:LIMIT.output,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
  let report,findings=false;
  try{report=parseResult(result,initial.dependencies);}catch(error){
   report=recognizedFindingCounts(result,initial);
   if(!report)throw error;
   findings=true;
  }
  const stamp=now();if(!clock(stamp))throw fail('Audit receipt identity unavailable.');
  const final=gitSnapshot(root,tools,work,run);
  const after=[readRegular(pm,LIMIT.manifest),readRegular(pl,LIMIT.lock)];
  if(!before.every((v,i)=>sameFile(v,after[i]))||JSON.stringify(checkIsolation(work,false))!==JSON.stringify(configs)||
     !initial.manifest.bytes.equals(after[0].bytes)||!initial.lock.bytes.equals(after[1].bytes)||!unchanged(initial,final))
   throw fail('Public dependency snapshot changed during audit.');
  const receipt={schema:'liminal-npm-audit/1',status:findings?'reported-vulnerabilities':'zero-reported-vulnerabilities',revision:initial.revision,packageSha256:initial.manifest.sha256,lockSha256:initial.lock.sha256,
    registry:REGISTRY,lockPackages:initial.packages,lockDependencies:initial.dependencies,reportedDependencies:report.dependencies,reportedVulnerabilities:report.vulnerabilities,npmVersion:tools.npmVersion,nodeVersion:tools.nodeVersion,observedAtUTC:new Date(stamp).toISOString()};
  if(findings){
   const error=fail('npm audit reported vulnerabilities; release gate remains closed.');
   error.receipt=receipt;
   throw error;
  }
  return receipt;
 }finally{fs.rmSync(work.dir,{recursive:true,force:true});}
}
function main(){
 if(process.argv.length!==2)throw fail('Run the fixed release audit without arguments.');
 const receipt=runAudit();
 console.log('Full npm audit: zero vulnerabilities reported (including development dependencies).');
 console.log(JSON.stringify(receipt));
}
if(require.main===module){try{main();}catch(error){console.error('Release audit failed: '+(error instanceof AuditFailure?error.message:'Local release audit unavailable.'));if(error instanceof AuditFailure&&error.receipt)console.error(JSON.stringify(error.receipt));process.exitCode=1;}}
module.exports={validate,ARGS,REGISTRY,LIMIT,inspectSnapshot,runAudit,parseResult,fixedTools};
