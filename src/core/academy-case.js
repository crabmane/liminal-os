'use strict';
// A private, data-only, one-case practice dataset. It cannot become an
// enrollment, studio evaluation, promotion, task, filesystem path or model.
const {createHash,randomUUID}=require('node:crypto');
const {parseStrict}=require('./mcp-resource-usage');
const {redact}=require('../harness/tools');
const {evaluateCase}=require('./academy');
const FORMAT='liminal-academy-evaluation-case/1',REPORT='liminal-academy-practice-report/1';
const LIMITS=Object.freeze({bytes:32768,text:4096,docs:8,links:512,leaseMs:60000});
const hash=value=>createHash('sha256').update(value,'utf8').digest('hex');
const digest=v=>typeof v==='string'&&v.length===64&&/^[a-f0-9]{64}$/.test(v);
const id=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const virtualPath=v=>typeof v==='string'&&v.length<=69&&/^docs\/[a-z][a-z0-9-]{0,60}\.md$/.test(v)&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v);
const text=v=>typeof v==='string'&&v.length>0&&v.length<=LIMITS.text&&Buffer.byteLength(v,'utf8')<=LIMITS.text&&
 !/[\x00-\x08\x0b-\x1f\x7f-\x9f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v)&&redact(v)===v;
const bad=()=>Error('Invalid Academy practice case. Enter one complete data-only fixture and independent expected outcome.');
function parseCase(raw){
 if(typeof raw!=='string'||raw.length>LIMITS.bytes||Buffer.byteLength(raw,'utf8')>LIMITS.bytes||/[\p{Cs}]/u.test(raw))throw bad();
 let v;try{v=parseStrict(Buffer.from(raw,'utf8'));}catch{throw bad();}
 if(!exact(v,['format','id','readme','docs','expected'])||v.format!==FORMAT||typeof v.id!=='string'||v.id.length>64||!(/^[a-z][a-z0-9-]*$/.test(v.id))||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v.id)||
    !text(v.readme)||!v.readme.endsWith('\n')||!Array.isArray(v.docs)||v.docs.length>LIMITS.docs||!exact(v.expected,['disposition','missingCount','output','targets']))throw bad();
 const e=v.expected;
 if(!['review','choice','blocked'].includes(e.disposition)||!Number.isSafeInteger(e.missingCount)||e.missingCount<0||e.missingCount>LIMITS.links||Object.is(e.missingCount,-0)||
   !(e.output===null||text(e.output)&&e.output.endsWith('\n'))||!(e.targets===null||Array.isArray(e.targets)&&e.targets.length<=LIMITS.links&&e.targets.every(virtualPath)))throw bad();
 const paths=new Set(),docs=[];
 for(const row of v.docs){
  if(!exact(row,['path','text'])||!virtualPath(row.path)||!text(row.text)||paths.has(row.path))throw bad();
  paths.add(row.path);docs.push({path:row.path,text:row.text});
 }
 // Normalize ordering without inferring or changing ANY expected answer.
 // These paths name only in-memory object keys, NEVER filesystem paths.
 docs.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const portable={format:FORMAT,id:v.id,readme:v.readme,docs,expected:{disposition:e.disposition,missingCount:e.missingCount,output:e.output,targets:e.targets===null?null:[...e.targets]}};
 const canonicalJSON=JSON.stringify(portable),previewJSON=JSON.stringify(portable,null,2);
 if(Buffer.byteLength(canonicalJSON,'utf8')>LIMITS.bytes||Buffer.byteLength(previewJSON,'utf8')>LIMITS.bytes)throw bad();
 return {portable,canonicalJSON,previewJSON,fixtureDigest:hash(canonicalJSON)};
}
function evaluateFixture(parsed){
 const p=parsed.portable,e=p.expected;
 const c={id:p.id,readme:p.readme,docs:Object.fromEntries(p.docs.map(d=>[d.path,d.text])),status:e.disposition,missing:e.missingCount,expected:e.output,targets:e.targets};
 return {format:REPORT,fixtureDigest:parsed.fixtureDigest,...evaluateCase(c,{observations:true})};
}
// One exact case is held in volatile memory. The preview validates shape and
// hashes, but does NOT evaluate the checker or populate expected answers.
function createAcademyCaseSession({current}){
 let held=null,epoch=0;
 const changed=()=>Error('Academy practice selection expired, changed, or was not explicitly approved.');
 const equal=(a,b)=>!!a&&!!b&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner&&a.organizationId===b.organizationId;
 const clear=()=>{epoch++;held=null;};
 function preview(...args){
  if(args.length!==1)throw bad();clear();
  const generation=epoch,selection=current();if(!selection||generation!==epoch)throw changed();
  const parsed=parseCase(args[0]);
  const after=current();if(!equal(selection,after)||generation!==epoch)throw changed();
  const started=process.hrtime.bigint(),ticket=randomUUID();
  held={scope:{worldId:selection.worldId,instance:selection.instance,owner:selection.owner,organizationId:selection.organizationId},generation,parsed,ticket,started,deadline:started+BigInt(LIMITS.leaseMs)*1000000n};
  return {format:FORMAT,worldId:selection.worldId,ticket,fixtureDigest:parsed.fixtureDigest,caseJSON:parsed.previewJSON};
 }
 function run(...args){
  if(args.length!==3)throw changed();const [ticket,expectedDigest,approved]=args,s=held;
  if(!s||!id(ticket)||ticket!==s.ticket)throw changed();held=null;
  const scope=current(),now=process.hrtime.bigint();
  if(approved!==true||!digest(expectedDigest)||expectedDigest!==s.parsed.fixtureDigest||s.generation!==epoch||!equal(s.scope,scope)||scope.paused!==false||now<s.started||now>=s.deadline)throw changed();
  const result=evaluateFixture(s.parsed),after=current(),finished=process.hrtime.bigint();
  if(s.generation!==epoch||!equal(s.scope,after)||after.paused!==false||finished<now||finished>=s.deadline)throw changed();
  return {worldId:scope.worldId,...result};
 }
 return Object.freeze({preview,run,clear});
}
module.exports={createAcademyCaseSession,parseCase,FORMAT,REPORT,LIMITS};
