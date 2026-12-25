'use strict';
// Read-only comparison of stored task row and latest exact task.state receipt.
// No current execution, correctness, transfer history, or release inference.
const {check,TASK_STATES}=require('./events');
const {roster}=require('./curtain-retrieval');
const {redact}=require('./tools');
const LIMIT=50,ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validId=x=>typeof x==='string'&&ID.test(x);
const date=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const label=x=>typeof x==='string'&&x.length<=120&&x.trim()&&redact(x)===x&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x)?x:'Label unavailable';
const marks=TASK_STATES.map(()=>'?').join(',');
function report(h,projectId){
 const project=roster(h).projects.find(p=>p.id===projectId);
 if(!project)throw Error('Choose a listed project.');
 const rows=h.all(`SELECT
  CASE WHEN typeof(t.id)='text' AND length(CAST(t.id AS BLOB))=36 THEN t.id END id,
  CASE WHEN typeof(t.title)='text' AND length(CAST(t.title AS BLOB))<=480 AND instr(t.title,char(0))=0 THEN t.title END title,
  CASE WHEN typeof(t.status)='text' AND t.status IN (${marks}) THEN t.status END status,
  CASE WHEN typeof(t.updated_at)='integer' AND typeof(t.created_at)='integer' AND t.created_at BETWEEN 0 AND t.updated_at AND t.updated_at BETWEEN 0 AND 8640000000000000 THEN t.updated_at END updated,
  e.id IS NOT NULL AS hasReceipt,
  CASE WHEN typeof(e.id)='integer' AND e.id BETWEEN 1 AND 9007199254740991 THEN e.id END receiptId,
  CASE WHEN typeof(e.at)='integer' AND e.at BETWEEN 0 AND 8640000000000000 THEN e.at END receiptAt,
  CASE WHEN typeof(e.data)='text' AND length(CAST(e.data AS BLOB))<=32768 AND instr(e.data,char(0))=0 THEN CAST(e.data AS BLOB) END receiptData
  FROM tasks t LEFT JOIN events e ON e.id=(SELECT n.id FROM events n WHERE n.task_id=t.id AND n.type='task.state' COLLATE BINARY ORDER BY n.id DESC LIMIT 1)
  WHERE t.project_id=? ORDER BY t.id LIMIT ?`,...TASK_STATES,project.id,LIMIT+1);
 const tasks=[];
 for(const r of rows.slice(0,LIMIT)){
  if(!validId(r.id))continue;
  const state=TASK_STATES.includes(r.status)?r.status:null;
  let receipt=null,classification=r.hasReceipt?'invalid-receipt':'no-state-receipt';
  if(r.hasReceipt)try{
   if(!Number.isSafeInteger(r.receiptId)||r.receiptId<1||!date(r.receiptAt)||!(r.receiptData instanceof Uint8Array)||r.receiptData.byteLength>32768)throw Error();
   const bytes=Buffer.from(r.receiptData);
   // SQLite's TEXT conversion can replace invalid UTF-8 with U+FFFD.
   // Decode original bytes fatally and preserve a BOM as invalid JSON.
   const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
   if(raw.length>8192)throw Error();
   const data=JSON.parse(raw),canonical=check('task.state',data);
   if(!Buffer.from(canonical,'utf8').equals(bytes)||!TASK_STATES.includes(data.status))throw Error();
   receipt={id:r.receiptId,at:new Date(r.receiptAt).toISOString(),state:data.status};
   classification=state===null?'row-state-unavailable':state===data.status?'states-agree':'states-differ';
  }catch{}
  tasks.push({id:r.id,title:label(r.title),state,lastRecordedUpdate:date(r.updated)?new Date(r.updated).toISOString():null,receipt,classification});
 }
 return {project,tasks,capped:rows.length>LIMIT,invalidRows:Math.min(rows.length,LIMIT)-tasks.length};
}
module.exports={report,LIMIT};
