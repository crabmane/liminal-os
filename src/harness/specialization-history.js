'use strict';
// Owner-selected specialization is descriptive. Review only its typed retained
// transitions, never provider config, model ability, permission or task data.
const {types:{isProxy}}=require('node:util');
const {CATALOG}=require('./classes');
const FORMAT='liminal-specialization-history/1',LIMIT=32,WINDOW=10000,MAX_EVENT_BYTES=512;
const ids=new Set(CATALOG.map(c=>c.id));
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const validClass=v=>v===null||ids.has(v);
const validRev=v=>v===null||uuid(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const fail=()=>Error('Specialization history unavailable or changed. Reopen the current HR staff file.');
function binding(input){
 if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input))||Reflect.ownKeys(input).length!==3)throw fail();
 const result={};for(const k of ['agentId','revision','employmentVersion']){
  const d=Object.getOwnPropertyDescriptor(input,k);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)throw fail();result[k]=d.value;
 }
 if(!uuid(result.agentId)||!validRev(result.revision)||!count(result.employmentVersion))throw fail();return result;
}
function decode(bytes,max){
 if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>max)throw fail();
 try{const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);if(s.charCodeAt(0)===0xfeff)throw fail();return s;}catch{throw fail();}
}
function current(h,q){
 // The fixed bounded projection distinguishes actual NULL from malformed TEXT,
 // BLOB or oversized values; do not materialize the employee's full profile.
 const r=h.get(`SELECT typeof(class_id) classKind,
 CASE WHEN typeof(class_id)='text' AND length(CAST(class_id AS BLOB))<=64 THEN CAST(class_id AS BLOB) END classBytes,
 typeof(class_revision) revisionKind,CASE WHEN typeof(class_revision)='text' AND length(CAST(class_revision AS BLOB))=36 THEN CAST(class_revision AS BLOB) END revisionBytes,
 CASE WHEN typeof(employment_version)='integer' AND employment_version BETWEEN 0 AND 9007199254740991 THEN employment_version END employmentVersion
 FROM agents WHERE id=? COLLATE BINARY AND fired_at IS NULL`,q.agentId);
 if(!r||r.employmentVersion!==q.employmentVersion)throw fail();
 const classId=r.classKind==='null'?null:decode(r.classBytes,64),revision=r.revisionKind==='null'?null:decode(r.revisionBytes,36);
 if(!validClass(classId)||!validRev(revision)||classId!==null&&revision===null||revision!==q.revision)throw fail();return classId;
}
function history(h,input){
 const q=binding(input);if(!h?.db?.isOpen||h.db.isTransaction)throw fail();h.db.exec('BEGIN');
 try{
  const classId=current(h,q),high=h.get('SELECT CASE WHEN COALESCE(MAX(id),0) BETWEEN 0 AND 9007199254740991 THEN COALESCE(MAX(id),0) END id FROM events').id;
  if(!count(high))throw fail();const lower=Math.max(0,high-WINDOW),windowLimited=lower>0;
  const rows=h.all(`SELECT id,CASE WHEN typeof(at)='integer' AND at BETWEEN 0 AND 8640000000000000 THEN at END at,typeof(task_id) taskKind,
   CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB))<=${MAX_EVENT_BYTES} THEN CAST(data AS BLOB) END bytes
   FROM events WHERE id>? AND id<=? AND agent_id=? COLLATE BINARY AND type='agent.class' COLLATE BINARY ORDER BY id DESC LIMIT ?`,lower,high,q.agentId,LIMIT+1);
  const base={format:FORMAT,...q,classId,windowLimited};let result;
  if(rows.length>LIMIT)result={...base,status:'unavailable',reason:'record-limit',records:null};
  else{
   let expected=classId,last=high+1;const records=[];
   if(rows.length&&q.revision===null)throw fail();
   for(const row of rows){
    const raw=decode(row.bytes,MAX_EVENT_BYTES),d=JSON.parse(raw);
    if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).length!==2||!Object.hasOwn(d,'previousId')||!Object.hasOwn(d,'classId')||
      !validClass(d.previousId)||!validClass(d.classId)||d.previousId===d.classId||d.classId!==expected||JSON.stringify({previousId:d.previousId,classId:d.classId})!==raw||
      !count(row.id)||row.id<=lower||row.id>high||row.id>=last||!count(row.at)||row.at>8640000000000000||row.taskKind!=='null')throw fail();
    records.push({eventId:row.id,at:row.at,previousId:d.previousId,classId:d.classId});expected=d.previousId;last=row.id;
   }
   result={...base,status:'recorded',reason:null,records:records.reverse()};
  }
  h.db.exec('COMMIT');return result;
 }catch{try{h.db.exec('ROLLBACK');}catch{}throw fail();}
}
module.exports={history,binding,FORMAT,LIMIT,WINDOW};
