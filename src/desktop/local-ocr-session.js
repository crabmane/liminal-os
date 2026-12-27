'use strict';
// Optional local, owner-selected OCR. No caller-supplied executable, arguments,
// environment, path or image bytes. This is not an OS sandbox.
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {types}=require('node:util');
const {redact}=require('../harness/tools');
const LIMIT=Object.freeze({dimension:2048,raw:54+2048*2048*3,output:16384,stderr:4096,fragments:128,reviewMs:60000,readMs:10000});
const executable='/usr/bin/tesseract',data='/usr/share/tesseract-ocr/5/tessdata/eng.traineddata';
const hash=b=>createHash('sha256').update(b).digest('hex');
const fail=()=>Error('Selected local OCR unavailable or stopped.');
const exact=(x,keys)=>!!x&&typeof x==='object'&&!types.isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const fields=['organizationId','worldId','instance','owner'];
const scopeOk=s=>exact(s,fields)&&typeof s.organizationId==='string'&&!!s.organizationId&&typeof s.worldId==='string'&&!!s.worldId&&s.owner&&s.instance;
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&fields.every(k=>a[k]===b[k]);
const typed=Object.getPrototypeOf(Uint8Array.prototype);
function copyBytes(b,max){
 if(!Buffer.isBuffer(b)||types.isProxy(b)||['length','byteLength','byteOffset','buffer'].some(k=>Object.hasOwn(b,k)))throw fail();
 const n=Object.getOwnPropertyDescriptor(typed,'byteLength').get.call(b);
 if(n<1||n>max)throw fail();
 return Buffer.from(new Uint8Array(Object.getOwnPropertyDescriptor(typed,'buffer').get.call(b),Object.getOwnPropertyDescriptor(typed,'byteOffset').get.call(b),n));
}
function normalizeImage(value){
 const b=copyBytes(value,LIMIT.raw);let w,h,pixels;
 if(b[0]===80&&b[1]===53){
  const m=/^P5\n([1-9][0-9]{0,3}) ([1-9][0-9]{0,3})\n255\n/.exec(b.subarray(0,32).toString('latin1'));
  if(!m)throw fail();w=+m[1];h=+m[2];
  if(w>LIMIT.dimension||h>LIMIT.dimension||b.length!==m[0].length+w*h)throw fail();
  pixels=b.subarray(m[0].length);
 }else{
  if(b.length<54||b[0]!==66||b[1]!==77||b.readUInt32LE(2)!==b.length||b.readUInt32LE(6)!==0||b.readUInt32LE(10)!==54||b.readUInt32LE(14)!==40)throw fail();
  w=b.readInt32LE(18);const signed=b.readInt32LE(22);h=Math.abs(signed);
  if(w<1||w>LIMIT.dimension||h<1||h>LIMIT.dimension||b.readUInt16LE(26)!==1||b.readUInt16LE(28)!==24||b.readUInt32LE(30)!==0||b.readUInt32LE(46)!==0||b.readUInt32LE(50)!==0||[38,42].some(o=>b.readInt32LE(o)<0||b.readInt32LE(o)>1000000))throw fail();
  const stride=Math.ceil(w*3/4)*4,size=stride*h;
  if(b.length!==54+size||![0,size].includes(b.readUInt32LE(34)))throw fail();
  pixels=Buffer.alloc(w*h);
  for(let y=0;y<h;y++){
   const start=54+(signed<0?y:h-y-1)*stride;
   for(let i=w*3;i<stride;i++)if(b[start+i]!==0)throw fail();
   for(let x=0;x<w;x++){const i=start+x*3;pixels[y*w+x]=(77*b[i+2]+150*b[i+1]+29*b[i]+128)>>8;}
  }
 }
 return {width:w,height:h,digest:hash(b),bytes:b.length,pgm:Buffer.concat([Buffer.from('P5\n'+w+' '+h+'\n255\n'),pixels])};
}
const stamp=s=>[s.dev,s.ino,s.size,s.mode,s.uid,s.gid,s.nlink,s.mtimeNs,s.ctimeNs].join(':');
function regular(s){return s.isFile()&&s.nlink===1n&&s.ino!==0n;}
function readSelected(p){
 if(typeof p!=='string'||p.length>4096||!path.isAbsolute(p)||path.normalize(p)!==p||fs.realpathSync(p)!==p)throw fail();
 const before=fs.lstatSync(p,{bigint:true});if(!regular(before)||before.size<1n||before.size>BigInt(LIMIT.raw))throw fail();
 const fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const a=fs.fstatSync(fd,{bigint:true});if(!regular(a)||stamp(a)!==stamp(before))throw fail();
  const b=Buffer.alloc(Number(a.size));let n=0;while(n<b.length){const got=fs.readSync(fd,b,n,b.length-n,null);if(!got)throw fail();n+=got;}
  if(fs.readSync(fd,Buffer.alloc(1),0,1,null)!==0||stamp(fs.fstatSync(fd,{bigint:true}))!==stamp(a)||stamp(fs.lstatSync(p,{bigint:true}))!==stamp(a)||fs.realpathSync(p)!==p)throw fail();
  return {...normalizeImage(b),identity:stamp(a)};
 }finally{fs.closeSync(fd);}
}
function trustedEngine(){
 if(process.platform!=='linux'||typeof process.getuid!=='function'||process.getuid()===0)throw fail();
 return [executable,data].map((p,i)=>{
  if(fs.realpathSync(p)!==p)throw fail();
  const s=fs.lstatSync(p,{bigint:true});if(!regular(s)||s.uid===BigInt(process.getuid())||(s.mode&18n)!==0n||(i===0&&(s.mode&73n)===0n))throw fail();
  for(let d=path.dirname(p);d!=='/';d=path.dirname(d)){const q=fs.lstatSync(d,{bigint:true});if(!q.isDirectory()||q.uid===BigInt(process.getuid())||(q.mode&18n)!==0n)throw fail();}
  return stamp(s);
 }).join('|');
}
function textOutput(b){
 const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
 if(redact(s)!==s||/[\p{C}\p{Default_Ignorable_Code_Point}]/u.test(s.replace(/[\n\t]/g,''))||/(?:sk-[A-Za-z0-9_-]{12,}|-----BEGIN [^-]+PRIVATE KEY-----|\b(?:password|api[_ -]?key|secret|token)\s*[:=])/i.test(s))throw fail();
 return s;
}
function createLocalOcrSession({scope,canProceed,choose,confirm,launch=spawn,mono=()=>performance.now(),engine=trustedEngine}={}){
 if([scope,canProceed,choose,confirm,launch,mono,engine].some(f=>typeof f!=='function'))throw fail();
 let slot=null,failed=false;
 const actual=()=>{try{const s=scope();return scopeOk(s)?{...s}:null;}catch{return null;}};
 function valid(i){try{const t=mono();if(slot!==i||i.cancelled||failed||!Number.isFinite(t)||t<i.last||t>=i.deadline||canProceed()!==true||!same(i.scope,actual()))return false;const end=mono();if(!Number.isFinite(end)||end<t||end>=i.deadline||slot!==i||i.cancelled||failed)return false;i.last=end;return true;}catch{return false;}}
 function stop(i){if(!i||slot!==i)return;i.cancelled=true;i.abort?.();}
 async function run(input){
  if(!exact(input,['ticket'])||!uuid(input.ticket)||slot||failed)throw fail();
  const ticket=input.ticket,start=mono(),i={ticket,scope:actual(),last:start,deadline:start+LIMIT.reviewMs,cancelled:false,child:false};slot=i;
  const unavailable=()=>({status:'unavailable',ticket});
  try{
   if(!valid(i))return unavailable();const identity=engine();const p=await choose(i.scope.owner);
   if(!valid(i)||typeof p!=='string')return unavailable();
   const a=readSelected(p);if(!valid(i)||engine()!==identity)return unavailable();
   if(await confirm(i.scope.owner,{width:a.width,height:a.height,bytes:a.bytes,digest:a.digest})!==true||!valid(i))return unavailable();
   const b=readSelected(p);if(a.identity!==b.identity||a.digest!==b.digest||engine()!==identity||!valid(i))return unavailable();
   i.deadline=Math.min(i.deadline,i.last+LIMIT.readMs);
   return await new Promise(resolve=>{
    let child,timer,delivered=false,killed=false,out=[],outBytes=0,errBytes=0,fragments=0,stdoutEnd=false,stderrEnd=false,inputEnd=false,attached=false;
    const deliver=x=>{if(!delivered){delivered=true;resolve(x);}};
    function abort(){i.cancelled=true;out=[];clearTimeout(timer);deliver(unavailable());if(child&&!killed){killed=true;try{child.kill('SIGKILL');}catch{failed=true;}}}
    i.abort=abort;
    try{
     if(!valid(i)||engine()!==identity)throw fail();
     i.child=true;
     child=launch(executable,['stdin','stdout','--tessdata-dir',path.dirname(data),'-l','eng','--psm','6','--dpi','300'],{cwd:'/',env:{PATH:'/usr/bin:/bin',LC_ALL:'C.UTF-8',LANG:'C.UTF-8',OMP_THREAD_LIMIT:'1'},shell:false,stdio:['pipe','pipe','pipe']});
     child.once('close',(code,signal)=>{clearTimeout(timer);try{if(code!==0||signal!==null||!inputEnd||!stdoutEnd||!stderrEnd||!valid(i))throw fail();deliver({status:'recognized',ticket,text:textOutput(Buffer.concat(out,outBytes))});}catch{deliver(unavailable());}out=[];i.abort=null;i.child=false;if(slot===i)slot=null;});
     child.on('error',abort);child.stdin.on('error',abort);child.stdout.on('error',abort);child.stderr.on('error',abort);
     child.stdout.on('data',v=>{if(!valid(i)){abort();return;}try{if(++fragments>LIMIT.fragments)throw fail();const c=copyBytes(v,LIMIT.output-outBytes);outBytes+=c.length;out.push(c);}catch{abort();}});
     child.stderr.on('data',v=>{if(!valid(i)){abort();return;}try{if(++fragments>LIMIT.fragments)throw fail();errBytes+=copyBytes(v,LIMIT.stderr-errBytes).length;}catch{abort();}});
     child.stdout.once('end',()=>{stdoutEnd=true;});child.stderr.once('end',()=>{stderrEnd=true;});child.stdin.once('finish',()=>{inputEnd=true;});attached=true;
     timer=setTimeout(abort,Math.ceil(i.deadline-i.last));
     if(!valid(i)||engine()!==identity)throw fail();
     child.stdin.end(b.pgm);
    }catch{abort();if(!child){i.child=false;if(slot===i)slot=null;}else if(!attached)failed=true;}
   });
  }catch{return unavailable();}
  finally{if(slot===i&&!i.child)slot=null;}
 }
 function cancel(input){if(!exact(input,['ticket'])||!uuid(input.ticket))throw fail();if(slot?.ticket===input.ticket)stop(slot);return {status:'cancel-requested',ticket:input.ticket};}
 return Object.freeze({actions:{localOcrRun:run,localOcrCancel:cancel},clear:()=>stop(slot),observeCleanup:()=>({active:!!slot?.child&&!slot.cancelled,pending:!!slot?.child&&slot.cancelled,failed})});
}
module.exports={createLocalOcrSession,normalizeImage,readSelected,trustedEngine,LIMIT};
