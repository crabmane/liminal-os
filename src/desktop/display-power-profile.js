'use strict';
// One locally reviewed reversible presentation tuple in the existing scoped
// display.json. Read the exact persisted file, never a renderer-supplied path.
const fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const display=require('../core/display');
const MAX_BYTES=256*1024,TTL=60000000000n;
const fail=()=>Error('Low-power review unavailable or changed. Reopen Comfort and display.');
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const statFields=['dev','ino','size','mtimeNs','ctimeNs','nlink'];
const validFile=s=>s.isFile()&&s.nlink===1n&&s.ino>0n&&s.dev>=0n&&s.size>=1n&&s.size<=BigInt(MAX_BYTES);
const sameFile=(a,b)=>validFile(a)&&validFile(b)&&statFields.every(k=>a[k]===b[k]);
function inspect(captured,shown,strict=false){
 try{
  if(!captured)throw fail();const scope=display.assertDisplayRoot(captured),root=scope.root;
  const file=path.join(root,display.FILE),directory=scope.dev+':'+scope.ino;let before;
  try{before=fs.lstatSync(file,{bigint:true});}catch(e){
    if(e.code!=='ENOENT'||JSON.stringify(shown)!==JSON.stringify(display.normalize()))throw fail();display.assertDisplayRoot(captured);
    return JSON.stringify([root,directory,null]);
  }
  if(!validFile(before)||fs.realpathSync(file)!==file)throw fail();
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
  let raw;
  try{
   if(!sameFile(before,fs.fstatSync(fd,{bigint:true})))throw fail();
   const buffer=Buffer.alloc(MAX_BYTES+1);let total=0;
   while(total<buffer.length){const n=fs.readSync(fd,buffer,total,buffer.length-total,null);if(!n)break;total+=n;}
   if(total<1||total>MAX_BYTES||BigInt(total)!==before.size||!sameFile(before,fs.fstatSync(fd,{bigint:true})))throw fail();
   raw=buffer.subarray(0,total);
  }finally{fs.closeSync(fd);}
  display.assertDisplayRoot(captured);if(!sameFile(before,fs.lstatSync(file,{bigint:true}))||fs.realpathSync(file)!==file)throw fail();
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw),parsed=JSON.parse(text);
  // Existing display.save writes this canonical pretty JSON form. Do not
  // coerce duplicate keys, corrupt/handwritten files or an external edit.
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||JSON.stringify(parsed,null,2)+'\n'!==text||JSON.stringify(display.normalize(parsed))!==JSON.stringify(shown)||strict&&text!==JSON.stringify(shown,null,2)+'\n')throw fail();
  return JSON.stringify([root,directory,...statFields.map(k=>String(before[k])),createHash('sha256').update(raw).digest('hex')]);
 }catch{throw fail();}
}
function createPowerProfileReview({root,prefs,scope,commit,now=process.hrtime.bigint}){
 let held=null,captured=null;try{captured=display.captureDisplayRoot(root);}catch{/* optional feature unavailable, ordinary display remains */}
 const clear=()=>{held=null;};
 const clock=()=>{const n=now();if(typeof n!=='bigint'||n<0n)throw fail();return n;};
 function review(op){
  clear();const selected=scope(),started=clock();if(typeof selected!=='string'||!selected||!['apply','restore','keep'].includes(op))throw fail();
  const current=prefs(),fingerprint=inspect(captured,current),plan=display.powerProfilePlan(current,op);
  const time=clock();if(time<started||time-started>=TTL||scope()!==selected)throw fail();
  const ticket=randomUUID();held={ticket,selected,fingerprint,plan:JSON.stringify(plan),started,deadline:started+TTL};return {...plan,ticket};
 }
 function cancel(ticket){if(!uuid(ticket)||held?.ticket!==ticket)return false;clear();return true;}
 function apply(ticket){
  if(!uuid(ticket)||held?.ticket!==ticket)throw fail();
  const saved=held;clear();const time=clock();if(time<saved.started||time>=saved.deadline||scope()!==saved.selected)throw fail();
  const current=prefs(),fingerprint=inspect(captured,current),op=JSON.parse(saved.plan).op,plan=display.powerProfilePlan(current,op);
  if(fingerprint!==saved.fingerprint||JSON.stringify(plan)!==saved.plan||scope()!==saved.selected)throw fail();
  const finalTime=clock();if(finalTime<time||finalTime>=saved.deadline||scope()!==saved.selected)throw fail();
  return commit(display.changePowerProfile(current,op));
 }
 return {review,apply,cancel,clear};
}
module.exports={createPowerProfileReview,inspectDisplaySnapshot:inspect,MAX_BYTES,TTL};
