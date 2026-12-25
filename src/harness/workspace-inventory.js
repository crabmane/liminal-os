'use strict';
// Owner-only metadata snapshot, not an agent tool. No file contents are opened
// for reading. Linux O_PATH descriptors anchor every inspected component and
// fdinfo mount IDs reject mount aliases, including same-device bind mounts.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {redact}=require('./tools');
const {roster}=require('./engineering-evidence');
const LIMIT=200,DEPTH=2,PREVIEW_MAX=32768,PREVIEW_FILES=16,PREVIEW_TTL=30000;
let retainedLeases=0;
const identity=require('./workspace-identity');
const {supported,stat,fstat,same,mount,fdPath,openMetadata}=identity;
const EXT=new Set(['md','txt','html','htm','css','js','mjs','cjs','ts','tsx','jsx','py','gd','tscn','tres','json','csv','svg','png','jpg','jpeg','webp','glb','gltf','obj','blend','wav','ogg','mp3','mp4','webm']);
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const fail=()=>Error('Safe project file inventory unavailable. Links, mounts, changing paths and unsupported platforms are refused.');
function safeName(name){
 // Deliberately conservative ASCII display names, not a proof of absence of
 // secrets. Never emit hidden, known sensitive or credential-looking names.
 return typeof name==='string'&&/^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$/.test(name)&&!/[ .]$/.test(name)&&
 !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(name)&&
 !/(secret|credential|password|passwd|token|private|auth|key|env|config|backup|wallet|cookie|session|node_modules|cache|vendor|dist|build)/i.test(name)&&redact(name)===name;
}
const fileSame=(a,b)=>same(a,b)&&a.isFile()&&b.isFile()&&a.nlink===1n&&b.nlink===1n&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
function scan(h,projectId,retain=false){
 if(!supported()||!uuid(projectId)||!h.db.isOpen)throw fail();
 const project=roster(h).projects.find(p=>p.id===projectId);
 if(!project)throw fail();
 let root,trusted;
 try{trusted=identity.trusted(h,projectId);root=trusted.project.abs;}catch{throw fail();}
 const chain=[h.folder,h.workspaces,root],held=[],observed=[],rows=[],retained=new Set();
 let leaseCleanup=null;
 let omitted=false,truncated=false,depthLimited=false,examined=0,rootMount;
 function verifyDirs(dirs){
  identity.trusted(h,projectId);
  for(const d of dirs){
   const now=stat(d.abs),fdNow=fstat(d.fd);
   if(!now.isDirectory()||!fdNow.isDirectory()||!same(d.before,now)||!same(now,fdNow)||fs.realpathSync(d.abs)!==d.abs||mount(d.fd)!==rootMount)throw fail();
  }
 }
 function directory(abs,target,parentMount){
  const before=stat(target);
  if(!before.isDirectory()||before.isSymbolicLink()||fs.realpathSync(abs)!==abs)throw fail();
  const fd=openMetadata(target,true);
  try{
   const got=fstat(fd),mid=mount(fd);
   if(!got.isDirectory()||!same(before,got)||!same(got,stat(abs))||parentMount!==undefined&&mid!==parentMount)throw fail();
   return {abs,fd,before,mid};
  }catch(e){fs.closeSync(fd);throw e;}
 }
 function walk(dirs,parts){
  verifyDirs(dirs);
  const dir=dirs.at(-1),handle=fs.opendirSync(fdPath(dir.fd),{encoding:'utf8',bufferSize:16});
  try{
   for(;;){
    if(examined>=LIMIT){truncated=true;break;}
    const e=handle.readSync();if(e===null)break;
    examined++;
    if(!safeName(e.name)){omitted=true;continue;}
    const rel=[...parts,e.name].join('/'),abs=path.join(dir.abs,e.name),target=path.join(fdPath(dir.fd),e.name);
    if(rel.length>161){omitted=true;continue;}
    const before=stat(target);
    if(before.isSymbolicLink()||!before.isDirectory()&&!before.isFile()){omitted=true;continue;}
    if(before.isDirectory()){
     const child=directory(abs,target,rootMount);
     observed.push({kind:'directory',...child});
     verifyDirs([...dirs,child]);rows.push({path:rel,kind:'directory',bytes:null});
     if(parts.length+1<DEPTH)walk([...dirs,child],[...parts,e.name]);else depthLimited=true;
     verifyDirs([...dirs,child]);
    }else{
     if(before.nlink!==1n||!EXT.has(e.name.split('.').at(-1).toLowerCase())||!e.name.includes('.')||before.size<0n||before.size>BigInt(Number.MAX_SAFE_INTEGER)){omitted=true;continue;}
     const fd=openMetadata(target);
     try{const actual=fstat(fd);
      if(!fileSame(before,actual)||mount(fd)!==rootMount||!fileSame(actual,stat(abs))||fs.realpathSync(abs)!==abs)throw fail();
      verifyDirs(dirs);
      observed.push({kind:'file',abs,fd,before:actual,rel,dirs:[...dirs]});rows.push({path:rel,kind:'file',bytes:Number(actual.size)});
     }catch(e){fs.closeSync(fd);throw e;}
    }
   }
  }finally{handle.closeSync();}
  verifyDirs(dirs);
 }
 try{
  for(const [i,abs] of chain.entries()){
   if(!path.isAbsolute(abs)||i&&path.dirname(abs)!==chain[i-1])throw fail();
   const d=directory(abs,i?path.join(fdPath(held.at(-1).fd),path.basename(abs)):abs,rootMount);
   held.push(d);if(i===0)rootMount=d.mid;
   const original=[trusted.root,trusted.workspaces,trusted.project][i];
   if(!same(d.before,original.before)||d.mid!==original.mid)throw fail();
  }
  walk(held,[]);
  if(h.project(projectId).workspace!==root)throw fail();
  verifyDirs(held);
  // Hold at most LIMIT metadata descriptors until the final review, so an
  // earlier emitted path renamed or replaced during the walk is refused.
  for(const item of observed){
   if(item.kind==='directory')verifyDirs([item]);
   else if(!fileSame(item.before,fstat(item.fd))||!fileSame(item.before,stat(item.abs))||mount(item.fd)!==rootMount||fs.realpathSync(item.abs)!==item.abs)throw fail();
  }
  verifyDirs(held);
  rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const view={version:1,projectId,entries:rows,omitted,truncated,depthLimited};
  // Only the privileged explicit inventory caller can retain an optional
  // bounded O_PATH lease; direct metadata-only callers retain nothing.
  if(!retain||retainedLeases>=4)return {view,lease:null};
  const candidates=new Map();
  for(const [index,row] of rows.entries()){
   if(candidates.size>=PREVIEW_FILES)break;
   if(row.kind!=='file'||row.bytes>PREVIEW_MAX||!/[.](md|txt)$/i.test(row.path))continue;
   const item=observed.find(o=>o.kind==='file'&&o.rel===row.path);
   if(!item)throw fail();
   candidates.set(index,{item,row});retained.add(item.fd);
   for(const d of item.dirs)retained.add(d.fd);
  }
  if(!candidates.size)return {view,lease:null};
  let deadline=process.hrtime.bigint()+BigInt(PREVIEW_TTL)*1000000n;
  let closed=false,used=false,timer=null,unregister=()=>{},closeFailed=false,selected=null,committing=null;
  retainedLeases++;
  function close(){
   if(closed)return;closed=true;clearTimeout(timer);unregister();
   for(const fd of retained)try{fs.closeSync(fd);}catch{closeFailed=true;}
   candidates.clear();selected=null;committing=null;if(!closeFailed)retainedLeases--;
  }
  leaseCleanup=close;unregister=identity.registerLease(h,close);timer=setTimeout(close,PREVIEW_TTL);timer.unref?.();
  const alive=check=>!closed&&process.hrtime.bigint()<deadline&&check()===true&&!closed&&process.hrtime.bigint()<deadline;
  function readContent(index,{item,row},check){
   let contentFd,bytes;
   const verified=()=>{
    if(!alive(check))throw fail();
    verifyDirs(item.dirs);
    if(!fileSame(item.before,fstat(item.fd))||!fileSame(item.before,stat(item.abs))||mount(item.fd)!==rootMount||fs.realpathSync(item.abs)!==item.abs||!alive(check))throw fail();
   };
   try{
    verified();
    // The only content open is our own previously pinned O_PATH descriptor.
    // /proc/self/fd/<number> is an intentional kernel link to that descriptor.
    contentFd=fs.openSync(fdPath(item.fd),fs.constants.O_RDONLY|(fs.constants.O_NONBLOCK||0));
    const sameRead=()=>fileSame(item.before,fstat(contentFd))&&mount(contentFd)===rootMount;
    if(!sameRead())throw fail();verified();
    bytes=Buffer.alloc(row.bytes);let n=0,iterations=0;
    while(n<bytes.length){
     if(++iterations>1024||!alive(check))throw fail();
     const k=fs.readSync(contentFd,bytes,n,bytes.length-n,n);if(k<=0)throw fail();n+=k;
    }
    if(!sameRead())throw fail();verified();
    if(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)throw fail();
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)||/\r(?!\n)/.test(text)||redact(text)!==text||/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)||
      /(?:password|passwd|secret|token|api[_ -]?key|credential|authorization)\s*[:=]\s*[^\s]/i.test(text))throw fail();
    if(!alive(check))throw fail();
    return {version:1,projectId,index,path:row.path,bytes:row.bytes,text,sourceSha256:createHash('sha256').update(bytes).digest('hex')};
   }catch{throw Error('Selected text preview unavailable. Read a fresh inventory; changed, unsafe or non-UTF-8 text is refused.');}
   finally{bytes?.fill(0);try{if(contentFd!==undefined)fs.closeSync(contentFd);}catch{closeFailed=true;throw fail();}}
  }
  function read(index,check,{retainSelected=false}={}){
   if(used||closed||typeof check!=='function'||!Number.isInteger(index)||!candidates.has(index))throw fail();
   used=true;let keep=false;
   try{
    const candidate=candidates.get(index),result=readContent(index,candidate,check);
    if(retainSelected){
     if(!alive(check))throw fail();
     const keepFds=new Set([candidate.item.fd,...candidate.item.dirs.map(d=>d.fd)]);
     for(const fd of [...retained])if(!keepFds.has(fd)){
      retained.delete(fd);try{fs.closeSync(fd);}catch{closeFailed=true;throw fail();}
     }
     selected={index,candidate,sourceSha256:result.sourceSha256};candidates.clear();
     // One short review window starts only after an explicit selected preview.
     clearTimeout(timer);deadline=process.hrtime.bigint()+BigInt(PREVIEW_TTL)*1000000n;
     timer=setTimeout(close,PREVIEW_TTL);timer.unref?.();keep=true;
    }
    return result;
   }finally{if(!keep)close();}
  }
  function reread(check){
   if(closed||!selected||typeof check!=='function')throw fail();
   const original=selected;selected=null;
   let ok=false;
   try{
    const result=readContent(original.index,original.candidate,check);
    if(result.sourceSha256!==original.sourceSha256)throw fail();
    committing=original.candidate;ok=true;return result;
   }finally{if(!ok)close();}
  }
  function verifyCommit(check){
   if(!committing||!alive(check))throw fail();
   const {item}=committing;verifyDirs(item.dirs);
   if(!fileSame(item.before,fstat(item.fd))||!fileSame(item.before,stat(item.abs))||mount(item.fd)!==rootMount||fs.realpathSync(item.abs)!==item.abs||!alive(check))throw fail();
   committing=null;
  }
  return {view,lease:Object.freeze({indices:[...candidates.keys()],read,reread,verifyCommit,close})};
 }catch{if(leaseCleanup)leaseCleanup();else for(const fd of retained)try{fs.closeSync(fd);}catch{}throw fail();}
 finally{for(const d of [...observed,...held].reverse())if(!retained.has(d.fd))fs.closeSync(d.fd);}
}
function workspaceInventory(h,projectId){return scan(h,projectId).view;}
function captureWorkspaceInventory(h,projectId){return scan(h,projectId,true);}
module.exports={workspaceInventory,captureWorkspaceInventory,supported,PREVIEW_TTL};
