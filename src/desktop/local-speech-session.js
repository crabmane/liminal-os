'use strict';
// Optional local synthetic English speech, no recording, microphone, model API,
// named text file, user-supplied command or filter, background execution.
const fs=require('node:fs');
const {spawn}=require('node:child_process');
const {createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {types}=require('node:util');
const {redact}=require('../harness/tools');
const LIMIT=Object.freeze({text:160,words:25,pcm:480000,stderr:4096,fragments:1024,reviewMs:60000,renderMs:10000});
const executable='/usr/bin/ffmpeg',directory='/dev/shm',TMPFS=0x1021994n;
const ARGS=Object.freeze(['-hide_banner','-loglevel','error','-nostdin','-threads','1','-filter_threads','1','-f','lavfi','-i','flite=textfile=/proc/self/fd/3:voice=slt','-ar','16000','-ac','1','-c:a','pcm_s16le','-f','s16le','pipe:1']);
const ENV=Object.freeze({PATH:'/usr/bin:/bin',LC_ALL:'C.UTF-8',LANG:'C.UTF-8',OMP_THREAD_LIMIT:'1'});
const fail=()=>Error('Local speech unavailable or stopped.');
const exact=(x,keys)=>!!x&&typeof x==='object'&&!types.isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const fields=['organizationId','worldId','instance','owner'];
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeOk=s=>exact(s,fields)&&typeof s.organizationId==='string'&&!!s.organizationId&&typeof s.worldId==='string'&&!!s.worldId&&ref(s.owner)&&ref(s.instance);
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&fields.every(k=>a[k]===b[k]);
const sha=b=>createHash('sha256').update(b).digest('hex');
function plainText(s){
 if(typeof s!=='string'||s.length<1||s.length>LIMIT.text||s.trim()!==s||!/[A-Za-z]/.test(s)||/[^A-Za-z0-9 .,!?'\-]/.test(s)||/ {2,}/.test(s)||s.split(' ').length>LIMIT.words||!/[A-Za-z0-9]/.test(s[0])||redact(s)!==s||/\b(?:password|passcode|credential|secret|token|api[ -]?key|private[ -]?key|bearer|sk-[a-z0-9_-]+)\b/i.test(s)||/\b(?:https?|ftp|file|mailto|javascript|data)\b/i.test(s))throw fail();
 return s;
}
const typed=Object.getPrototypeOf(Uint8Array.prototype);
function copyBytes(b,max){
 if(!Buffer.isBuffer(b)||types.isProxy(b)||['length','byteLength','byteOffset','buffer'].some(k=>Object.hasOwn(b,k)))throw fail();
 const n=Object.getOwnPropertyDescriptor(typed,'byteLength').get.call(b);
 if(n<1||n>max)throw fail();
 return Buffer.from(new Uint8Array(Object.getOwnPropertyDescriptor(typed,'buffer').get.call(b),Object.getOwnPropertyDescriptor(typed,'byteOffset').get.call(b),n));
}
function canonicalWav(pcm){
 const b=copyBytes(pcm,LIMIT.pcm);if(b.length%2||!b.some(x=>x!==0))throw fail();
 const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(36+b.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(b.length,40);
 return Buffer.concat([h,b]);
}
const stamp=s=>[s.dev,s.ino,s.size,s.mode,s.uid,s.gid,s.nlink,s.mtimeNs,s.ctimeNs].join(':');
const dirStamp=s=>[s.dev,s.ino,s.mode,s.uid,s.gid].join(':');
function engineIdentity(){
 if(process.platform!=='linux'||typeof process.getuid!=='function'||process.getuid()===0)throw fail();
 if(fs.realpathSync(executable)!==executable)throw fail();
 const s=fs.lstatSync(executable,{bigint:true});
 if(!s.isFile()||s.nlink!==1n||s.ino===0n||s.uid===BigInt(process.getuid())||(s.mode&18n)!==0n||(s.mode&73n)===0n)throw fail();
 for(const p of ['/usr','/usr/bin']){const d=fs.lstatSync(p,{bigint:true});if(!d.isDirectory()||d.uid===BigInt(process.getuid())||(d.mode&18n)!==0n)throw fail();}
 return stamp(s);
}
function anonymousText(s){
 const payload=Buffer.from(plainText(s),'ascii');
 if(process.platform!=='linux'||typeof process.getuid!=='function'||process.getuid()===0||fs.realpathSync(directory)!==directory||fs.statfsSync(directory,{bigint:true}).type!==TMPFS)throw fail();
 const d=fs.lstatSync(directory,{bigint:true});if(!d.isDirectory())throw fail();
 let fd;
 try{
  // Linux O_TMPFILE = 020000000 | O_DIRECTORY. No named fallback.
  fd=fs.openSync(directory,0o20000000|fs.constants.O_DIRECTORY|fs.constants.O_RDWR,0o600);
  const check=size=>{const a=fs.fstatSync(fd,{bigint:true});if(!a.isFile()||a.nlink!==0n||a.ino===0n||a.dev!==d.dev||a.uid!==BigInt(process.getuid())||(a.mode&0o7777n)!==0o600n||a.size!==BigInt(size)||fs.statfsSync('/proc/self/fd/'+fd,{bigint:true}).type!==TMPFS||dirStamp(fs.lstatSync(directory,{bigint:true}))!==dirStamp(d)||fs.realpathSync(directory)!==directory)throw fail();return a;};
  check(0);
  if(fs.writeSync(fd,payload,0,payload.length,0)!==payload.length)throw fail();
  const written=check(payload.length),back=Buffer.alloc(payload.length);
  if(fs.readSync(fd,back,0,back.length,0)!==back.length||!back.equals(payload)||fs.readSync(fd,Buffer.alloc(1),0,1,back.length)!==0||stamp(check(payload.length))!==stamp(written))throw fail();
  let closed=false;
  return Object.freeze({fd,verify(){if(closed||stamp(check(payload.length))!==stamp(written))throw fail();const b=Buffer.alloc(payload.length);if(fs.readSync(fd,b,0,b.length,0)!==b.length||!b.equals(payload)||stamp(check(payload.length))!==stamp(written))throw fail();},close(){if(!closed){closed=true;fs.closeSync(fd);}}});
 }catch(e){if(fd!==undefined)fs.closeSync(fd);throw fail();}
}
function createLocalSpeechSession({scope,canProceed,confirm,launch=spawn,engine=engineIdentity,openText=anonymousText,mono=()=>performance.now()}={}){
 if([scope,canProceed,confirm,launch,engine,openText,mono].some(f=>typeof f!=='function'))throw fail();
 let slot=null,failed=false;
 const actual=()=>{try{const s=scope();return scopeOk(s)?{...s}:null;}catch{return null;}};
 function valid(i){try{const t=mono();if(slot!==i||i.cancelled||failed||!Number.isFinite(t)||t<i.last||t>=i.deadline||canProceed()!==true||!same(i.scope,actual()))return false;const end=mono();if(!Number.isFinite(end)||end<t||end>=i.deadline||slot!==i||i.cancelled||failed)return false;i.last=end;return true;}catch{return false;}}
 function stop(i){if(!i||slot!==i)return;i.cancelled=true;i.abort?.();}
 async function run(input){
  if(!exact(input,['ticket','text'])||!uuid(input.ticket)||slot||failed)throw fail();
  const ticket=input.ticket,phrase=plainText(input.text),digest=sha(Buffer.from(phrase,'ascii')),start=mono(),i={ticket,scope:null,last:start,deadline:start+LIMIT.reviewMs,cancelled:false,child:false};slot=i;
  const unavailable=()=>({status:'unavailable',ticket});
  try{
   i.scope=actual();if(!valid(i))return unavailable();const identity=engine();
   if(await confirm(i.scope.owner,{text:phrase,sha256:digest,language:'English synthetic voice'})!==true||!valid(i)||engine()!==identity)return unavailable();
   i.deadline=Math.min(i.deadline,i.last+LIMIT.renderMs);
   return await new Promise(resolve=>{
    let child,anon,timer,delivered=false,killed=false,out=[],size=0,errBytes=0,fragments=0,stdoutEnd=false,stderrEnd=false,attached=false;
    const deliver=x=>{if(!delivered){delivered=true;resolve(x);}};
    function closeText(){if(!anon)return;const a=anon;anon=null;try{a.close();}catch{failed=true;throw fail();}}
    function abort(){i.cancelled=true;out=[];clearTimeout(timer);deliver(unavailable());if(child&&!killed){killed=true;try{child.kill('SIGKILL');}catch{failed=true;}}}
    i.abort=abort;
    try{
     if(!valid(i)||engine()!==identity)throw fail();
     anon=openText(phrase);anon.verify();
     if(!valid(i)||engine()!==identity)throw fail();
     if(!valid(i))throw fail();
     anon.verify();
     // The final descriptor verification may outlast review or invalidate
     // the selected world. Recheck the exact live scope/monotonic deadline
     // immediately before creating the child; no further preparatory callback.
     if(!valid(i))throw fail();
     i.child=true;
     child=launch(executable,[...ARGS],{cwd:'/',env:{...ENV},shell:false,stdio:['ignore','pipe','pipe',anon.fd]});
     child.once('close',(code,signal)=>{clearTimeout(timer);try{if(code!==0||signal!==null||!stdoutEnd||!stderrEnd||!valid(i))throw fail();const wav=canonicalWav(Buffer.concat(out,size));if(!valid(i))throw fail();deliver({status:'rendered',ticket,sha256:digest,wav:new Uint8Array(wav)});}catch{deliver(unavailable());}out=[];i.abort=null;i.child=false;if(slot===i)slot=null;});
     child.on('error',abort);child.stdout.on('error',abort);child.stderr.on('error',abort);
     child.stdout.on('data',v=>{if(!valid(i)){abort();return;}try{if(++fragments>LIMIT.fragments)throw fail();const c=copyBytes(v,LIMIT.pcm-size);size+=c.length;out.push(c);}catch{abort();}});
     child.stderr.on('data',v=>{if(!valid(i)){abort();return;}try{if(++fragments>LIMIT.fragments)throw fail();errBytes+=copyBytes(v,LIMIT.stderr-errBytes).length;}catch{abort();}});
     child.stdout.once('end',()=>{stdoutEnd=true;});child.stderr.once('end',()=>{stderrEnd=true;});attached=true;
     closeText();
     timer=setTimeout(abort,Math.ceil(i.deadline-i.last));
     if(!valid(i))throw fail();
    }catch{try{closeText();}catch{}abort();if(!child){i.child=false;if(slot===i)slot=null;}else if(!attached)failed=true;}
   });
  }catch{return unavailable();}
  finally{if(slot===i&&!i.child)slot=null;}
 }
 function cancel(input){if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();if(slot?.ticket===input.ticket)stop(slot);return {status:'cancel-requested',ticket:input.ticket};}
 return Object.freeze({actions:{localSpeechRun:run,localSpeechCancel:cancel},clear:()=>stop(slot),observeCleanup:()=>({active:!!slot?.child&&!slot.cancelled,pending:!!slot?.child&&slot.cancelled,failed})});
}
module.exports={createLocalSpeechSession,plainText,anonymousText,canonicalWav,engineIdentity,LIMIT};
