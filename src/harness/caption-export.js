'use strict';
// Manual SRT preparation only. No audio, voice, video or model work.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {inside,redact}=require('./tools');
const FILE='captions.srt',MAX_CUES=100,MAX_BYTES=131072,MAX_MS=86400000;
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function roster(h){
  const rows=h.all('SELECT id,name FROM projects ORDER BY created_at,id LIMIT 101');
  return {projects:rows.slice(0,100).filter(x=>id(x.id)&&typeof x.name==='string'&&x.name.length<=120&&redact(x.name)===x.name&&!/[\p{Cc}\p{Cf}]/u.test(x.name)),omitted:rows.length>100};
}
function projectFor(h,projectId){
  if(!id(projectId)||!roster(h).projects.some(x=>x.id===projectId))throw Error('Choose a listed project.');
  try{return h.project(projectId);}catch{throw Error('The selected project is unavailable.');}
}
function workspaceIdentity(h,p){
  try{
    return [h.folder,h.workspaces,p.workspace].map(dir=>{
      const st=fs.lstatSync(dir,{bigint:true});
      if(!st.isDirectory()||st.isSymbolicLink()||fs.realpathSync(dir)!==dir)throw Error('Unsafe workspace.');
      return {dev:String(st.dev),ino:String(st.ino)};
    });
  }catch{throw Error('The project workspace is unsafe or unavailable.');}
}
const hash=b=>createHash('sha256').update(b).digest('hex');
function format(ms){
  const hours=Math.floor(ms/3600000),minutes=Math.floor(ms/60000)%60,seconds=Math.floor(ms/1000)%60,millis=ms%1000;
  return [hours,minutes,seconds].map(x=>String(x).padStart(2,'0')).join(':')+','+String(millis).padStart(3,'0');
}
function preview(h,input){
  if(!keys(input,['projectId','cues'])||!Array.isArray(input.cues)||input.cues.length<1||input.cues.length>MAX_CUES)throw Error('Choose a project and 1–100 caption cues.');
  const project=projectFor(h,input.projectId),rows=[];let last=0;
  for(const c of input.cues){
    if(!keys(c,['start','end','text'])||!Number.isSafeInteger(c.start)||!Number.isSafeInteger(c.end)||c.start<last||c.start>=c.end||c.end>MAX_MS||
      typeof c.text!=='string'||c.text.length<1||c.text.length>400||c.text!==c.text.trim()||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>{}]/u.test(c.text)||c.text.includes('-->')||redact(c.text)!==c.text)
      throw Error('Use ordered, non-overlapping whole millisecond ranges within 24 hours, and 1–400 plain single-line characters per cue without credentials or markup.');
    rows.push(c);last=c.end;
  }
  const text=rows.map((c,i)=>Number(i+1)+'\n'+format(c.start)+' --> '+format(c.end)+'\n'+c.text+'\n\n').join('');
  const data=Buffer.from(text,'utf8');
  if(data.length>MAX_BYTES)throw Error('The caption file exceeds 128 KiB.');
  return {projectId:project.id,projectName:project.name,projectFolder:project.folder,projectCreatedAt:project.createdAt,workspaceIdentity:workspaceIdentity(h,project),file:FILE,cues:rows.length,text,bytes:data.length,sha256:hash(data)};
}
const stat=p=>fs.lstatSync(p,{bigint:true}),fstat=fd=>fs.fstatSync(fd,{bigint:true}),same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const noFollow=fs.constants.O_NOFOLLOW||0,nonblock=fs.constants.O_NONBLOCK||0;
function validateProject(h,held){
  const p=projectFor(h,held.projectId);
  if(p.name!==held.projectName||p.folder!==held.projectFolder||p.createdAt!==held.projectCreatedAt||JSON.stringify(workspaceIdentity(h,p))!==JSON.stringify(held.workspaceIdentity))throw Error('The project changed. Preview the captions again.');
  return p;
}
function save(h,held){
  const p=validateProject(h,held),data=Buffer.from(held.text,'utf8');
  if(data.length!==held.bytes||hash(data)!==held.sha256||held.file!==FILE)throw Error('The preview changed. Preview again.');
  const dirs=[h.folder,h.workspaces,p.workspace],fds=[],stats=[];
  let fileFd,created=false;
  try{
    const anchored=process.platform==='linux'&&fs.existsSync('/proc/self/fd');
    for(let i=0;i<dirs.length;i++){
      const dir=dirs[i],s=stat(dir);
      if(!s.isDirectory()||s.isSymbolicLink()||fs.realpathSync(dir)!==dir||String(s.dev)!==held.workspaceIdentity[i].dev||String(s.ino)!==held.workspaceIdentity[i].ino)throw Error('Unsafe workspace.');
      stats.push(s);
      if(anchored){
        const target=i===0?dir:path.join('/proc/self/fd',String(fds[i-1]),path.basename(dir));
        const fd=fs.openSync(target,fs.constants.O_RDONLY|noFollow|nonblock|(fs.constants.O_DIRECTORY||0));fds.push(fd);
        const actual=fstat(fd);
        if(!actual.isDirectory()||!same(s,actual))throw Error('Workspace changed.');
      }
    }
    const {abs}=inside(p.workspace,FILE);
    const verifyDirs=()=>{
      for(let i=0;i<dirs.length;i++){
        const s=stat(dirs[i]);
        if(!s.isDirectory()||s.isSymbolicLink()||!same(s,stats[i])||fs.realpathSync(dirs[i])!==dirs[i]||(anchored&&!same(s,fstat(fds[i]))))throw Error('Workspace changed.');
      }
    };
    verifyDirs();
    const target=anchored?path.join('/proc/self/fd',String(fds.at(-1)),FILE):abs;
    // Never replace an existing name, including a link or directory.
    fileFd=fs.openSync(target,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_RDWR|noFollow|nonblock,0o600);
    created=true;
    const first=fstat(fileFd);
    const verifyFile=()=>{
      const held=fstat(fileFd),named=stat(abs);
      if(!held.isFile()||held.nlink!==1n||named.isSymbolicLink()||!same(first,held)||!same(held,named))throw Error('File changed.');
      verifyDirs();
      return held;
    };
    if(verifyFile().size!==0n)throw Error('File changed.');
    let n=0;
    while(n<data.length){const amount=fs.writeSync(fileFd,data,n,data.length-n,n);if(amount<1)throw Error('Write incomplete.');n+=amount;}
    fs.fsyncSync(fileFd);
    const before=verifyFile();
    if(before.size!==BigInt(data.length))throw Error('Write incomplete.');
    const readback=Buffer.alloc(data.length);n=0;
    while(n<readback.length){const amount=fs.readSync(fileFd,readback,n,readback.length-n,n);if(amount<1)throw Error('Readback incomplete.');n+=amount;}
    const after=verifyFile();
    if(after.size!==before.size||after.mtimeNs!==before.mtimeNs||after.ctimeNs!==before.ctimeNs||!readback.equals(data))throw Error('Readback differs.');
    fs.closeSync(fileFd);fileFd=undefined;
    return {projectId:p.id,file:FILE,bytes:data.length,sha256:hash(readback),cues:held.cues};
  }catch{
    // Never remove a name after an error; another process could have replaced it.
    throw Error(created?'Caption export could not be verified. A partial new file may remain; inspect the project manually. No success is recorded.':'Cannot create captions.srt. Existing names and unsafe or unavailable workspaces are refused.');
  }finally{
    if(fileFd!==undefined)fs.closeSync(fileFd);
    for(const fd of fds.reverse())fs.closeSync(fd);
  }
}
module.exports={roster,preview,validateProject,save};
