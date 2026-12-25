'use strict';
// Optional Linux metadata anchors for the owner inventory, held for this
// actual Harness lifetime only. Never discover/re-pin an unknown path at
// inventory time. Unsupported or unsafe anchors leave the ordinary app alone.
const fs=require('node:fs'),path=require('node:path');
const O_PATH=0o10000000,MAX_PROJECTS=100,MAX_ANCHORS=256;
let anchors=0;
const states=new WeakMap(),leaseCleanups=new WeakMap();
const supported=()=>process.platform==='linux'&&['x64','arm64'].includes(process.arch)&&!!fs.constants.O_NOFOLLOW&&!!fs.constants.O_DIRECTORY;
const stat=p=>fs.lstatSync(p,{bigint:true}),fstat=fd=>fs.fstatSync(fd,{bigint:true});
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.mode===b.mode;
const fdPath=fd=>'/proc/self/fd/'+fd;
const fail=()=>Error('Safe project file inventory unavailable.');
function mount(fd){
 const info=fs.openSync('/proc/self/fdinfo/'+fd,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{
  const buffer=Buffer.alloc(1025),n=fs.readSync(info,buffer,0,buffer.length,0);
  if(n<1||n>1024)throw fail();
  const found=[...buffer.subarray(0,n).toString('ascii').matchAll(/^mnt_id:\s*([1-9][0-9]*)$/gm)];
  if(found.length!==1)throw fail();return found[0][1];
 }finally{fs.closeSync(info);}
}
const openMetadata=(target,dir=false)=>fs.openSync(target,O_PATH|fs.constants.O_NOFOLLOW|(dir?fs.constants.O_DIRECTORY:0));
function matchesType(s,dir){return dir?s.isDirectory():s.isFile()&&s.nlink===1n;}
function pin(abs,parent,dir){
 if(anchors>=MAX_ANCHORS)throw fail();
 if(!path.isAbsolute(abs)||parent&&path.dirname(abs)!==parent.abs||fs.realpathSync(abs)!==abs)throw fail();
 const target=parent?path.join(fdPath(parent.fd),path.basename(abs)):abs,before=stat(target);
 if(!matchesType(before,dir)||before.isSymbolicLink())throw fail();
 const fd=openMetadata(target,dir);
 try{
  const actual=fstat(fd),mid=mount(fd);
  if(!matchesType(actual,dir)||!same(before,actual)||!same(actual,stat(abs))||fs.realpathSync(abs)!==abs||parent&&mid!==parent.mid)throw fail();
  anchors++;return {abs,fd,before:actual,mid,dir,closed:false};
 }catch(e){fs.closeSync(fd);throw e;}
}
function verify(p){
 if(!p||p.closed)throw fail();
 const actual=fstat(p.fd),named=stat(p.abs);
 if(!matchesType(actual,p.dir)||!matchesType(named,p.dir)||!same(p.before,actual)||!same(actual,named)||fs.realpathSync(p.abs)!==p.abs||mount(p.fd)!==p.mid)throw fail();
 return p;
}
function absent(abs){try{stat(abs);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}}
function optional(abs,parent,dir){return absent(abs)?null:pin(abs,parent,dir);}
function unpin(p){if(!p||p.closed)return;p.closed=true;try{fs.closeSync(p.fd);anchors--;}catch{}}
function release(s){
 if(!s)return;
 for(const p of [...s.projects.values(),s.workspaces,s.db,s.root])unpin(p)
 s.projects.clear();s.root=s.db=s.workspaces=null;
}
function begin(folder){
 if(!supported())return null;
 const s={projects:new Map(),root:null,db:null,workspaces:null};
 try{
  s.root=pin(folder,null,true);
  s.db=optional(path.join(folder,'harness.db'),s.root,false);
  s.workspaces=optional(path.join(folder,'workspaces'),s.root,true);
  return s;
 }catch{release(s);return null;}
}
function baseCurrent(h,s){
 if(!s||!h.db.isOpen||s.root?.abs!==h.folder||s.db?.abs!==path.join(h.folder,'harness.db'))throw fail();
 verify(s.root);verify(s.db);
 if(s.workspaces){if(s.workspaces.abs!==h.workspaces)throw fail();verify(s.workspaces);}
 else if(!absent(h.workspaces))throw fail();
}
function projectPin(h,s,id){
 if(!s.workspaces||s.projects.size>=MAX_PROJECTS||s.projects.has(id))return;
 let p=null;
 try{
  const project=h.project(id);
  p=pin(project.workspace,s.workspaces,true);baseCurrent(h,s);verify(p);
  s.projects.set(id,p);p=null;
 }catch{}finally{unpin(p)}
}
function finish(h,s){
 if(!s)return;
 try{
  verify(s.root);
  if(s.db)verify(s.db);else s.db=pin(path.join(h.folder,'harness.db'),s.root,false);
  baseCurrent(h,s);
  for(const row of h.all('SELECT id FROM projects ORDER BY created_at,id LIMIT ?',MAX_PROJECTS)){
   if(typeof row.id==='string'&&row.id.length===36&&/^[a-f0-9-]{36}$/.test(row.id))projectPin(h,s,row.id);
  }
  states.set(h,s);
 }catch{release(s);}
}
function beforeCreate(h){
 const s=states.get(h);if(!s)return null;
 try{baseCurrent(h,s);return {s,missing:!s.workspaces};}catch{return null;}
}
function afterCreate(h,token,id,createdPath){
 const s=states.get(h);if(!token||token.s!==s||!s)return;
 try{
  verify(s.root);verify(s.db);
  const project=h.project(id),expected=token.missing?h.workspaces:project.workspace;
  // recursive mkdir returns the first directory it really had to create.
  // A pre-existing/raced workspace is never adopted by this hook.
  if(createdPath!==expected)return;
  if(token.missing){
   if(s.workspaces)return;
   s.workspaces=pin(h.workspaces,s.root,true);
  }
  baseCurrent(h,s);projectPin(h,s,id);
 }catch{}
}
function trusted(h,id){
 const s=states.get(h);baseCurrent(h,s);
 const project=s.projects.get(id);if(!project||project.abs!==h.project(id).workspace)throw fail();
 verify(project);
 return {root:s.root,workspaces:s.workspaces,project,db:s.db};
}
function registerLease(h,cleanup){
 if(!states.has(h)||typeof cleanup!=='function')throw fail();
 let set=leaseCleanups.get(h);if(!set){set=new Set();leaseCleanups.set(h,set);}
 set.add(cleanup);return ()=>set.delete(cleanup);
}
function close(h){
 const s=states.get(h),leases=leaseCleanups.get(h);
 states.delete(h);leaseCleanups.delete(h);
 if(leases)for(const cleanup of [...leases])try{cleanup();}catch{}
 release(s);
}
module.exports={supported,stat,fstat,same,mount,fdPath,openMetadata,begin,finish,release,beforeCreate,afterCreate,trusted,registerLease,close};
