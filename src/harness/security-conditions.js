'use strict';
// Existing operational evidence, not a simulated anomaly detector. Read a
// bounded contiguous suffix of typed Harness records; never return payloads.
const {check,TYPES}=require('./events');
const FORMAT='liminal-harness-security-conditions/1',TIMELINE='liminal-harness-security-timeline/1',WINDOW=256,MAX_BYTES=2*1024*1024,MAX_EVENT=24576,SAMPLES=5;
const CATEGORIES=Object.freeze(['approval-denied','approval-voided','tool-denied','tool-refused','employee-policy-refusal','private-review-refusal','plugin-refusal','plugin-failure','worker-revoked']);
const fail=()=>Error('Recorded security conditions unavailable or selection changed. Reopen the Security Bureau.');
const id=v=>Number.isSafeInteger(v)&&v>=1;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
function decode(r,kind,key,max,optional=false){
  if(optional&&r[kind]==='null'&&r[key]===null)return null;
  if(r[kind]!=='text'||!(r[key] instanceof Uint8Array)||r[key].length<1||r[key].length>max)throw fail();
  const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(r[key]);if(s.charCodeAt(0)===0xfeff)throw fail();return s;
}
function category(type,d,agent,task){
  // Validate linkage even for non-counted outcomes of the selected families.
  // Historical event rows are evidence of what was recorded, not proof of
  // current approval state, live membership, task success or malicious intent.
  const taskBound=()=>{if(!uuid(agent)||!uuid(task))throw fail();};
  if(type==='approval.decided'){
    taskBound();if(!uuid(d.approvalId))throw fail();
    return d.decision==='denied'?'approval-denied':d.decision==='void'?'approval-voided':null;
  }
  if(type==='step.tool'){
    taskBound();if(!uuid(d.callId))throw fail();
    return d.outcome==='denied'?'tool-denied':d.outcome==='refused'?'tool-refused':null;
  }
  if(type==='agent.tool-refused'){taskBound();return 'employee-policy-refusal';}
  if(type==='memory.private-review-refused'){
    taskBound();if(d.reason==='tool-request'&&d.toolCalls<1||d.reason==='protocol'&&d.toolCalls!==0)throw fail();return 'private-review-refusal';
  }
  if(type==='plugin.run'){
    if(d.by==='agent')taskBound();else if(agent!==null||task!==null)throw fail();
    return d.outcome==='refused'?'plugin-refusal':['error','timeout'].includes(d.outcome)?'plugin-failure':null;
  }
  if(type==='worker.revoked'){
    if(agent!==null||task!==null||!uuid(d.worker))throw fail();return 'worker-revoked';
  }
  return null;
}
function securityConditions(h,mode=null){
  if(mode!==null&&mode!==TIMELINE)throw fail();
  const timeline=mode===TIMELINE?{format:TIMELINE,entries:[]}:null;
  const withTimeline=result=>timeline?{...result,timeline}:result;
  if(!h?.db?.isOpen||h.db.isTransaction)throw fail();
  h.db.exec('BEGIN');
  try{
    const last=h.get('SELECT CASE WHEN id BETWEEN 1 AND 9007199254740991 THEN id END AS id FROM events ORDER BY id DESC LIMIT 1');
    const first=h.get('SELECT CASE WHEN id BETWEEN 1 AND 9007199254740991 THEN id END AS id FROM events ORDER BY id ASC LIMIT 1');
    const sequences=h.all(`SELECT CASE WHEN typeof(name)='text' AND name='events' COLLATE BINARY THEN 1 ELSE 0 END AS isEvents,
      CASE WHEN typeof(seq)='integer' AND seq BETWEEN 1 AND 9007199254740991 THEN seq END AS seq FROM sqlite_sequence ORDER BY rowid LIMIT 65`),seq=sequences.filter(r=>r.isEvents===1);
    if(sequences.length>64)throw fail();
    const groups=CATEGORIES.map(code=>({code,count:0,eventIds:[]}));
    if(last===undefined){
      if(first!==undefined||seq.length!==0)throw fail();h.db.exec('COMMIT');
      return withTimeline({format:FORMAT,status:'recorded',from:null,through:null,reviewed:0,olderOmitted:false,groups});
    }
    if(!id(last.id)||!id(first?.id)||first.id>last.id||seq.length!==1||seq[0].seq!==last.id)throw fail();
    const through=last.id,from=Math.max(1,through-WINDOW+1),reviewed=through-from+1;
    // Query only the indexed ID range and return at most one bounded payload
    // to JS at a time. No filtered SQL count can silently omit a malformed row.
    const rows=h.db.prepare(`SELECT id,
      CASE WHEN typeof(at)='integer' AND at BETWEEN 0 AND 8640000000000000 THEN at END AS at,
      typeof(type) typeKind,CASE WHEN typeof(type)='text' AND length(CAST(type AS BLOB)) BETWEEN 1 AND 80 THEN CAST(type AS BLOB) END AS typeBytes,
      typeof(agent_id) agentKind,CASE WHEN typeof(agent_id)='text' AND length(CAST(agent_id AS BLOB))=36 THEN CAST(agent_id AS BLOB) END AS agentBytes,
      typeof(task_id) taskKind,CASE WHEN typeof(task_id)='text' AND length(CAST(task_id AS BLOB))=36 THEN CAST(task_id AS BLOB) END AS taskBytes,
      typeof(data) dataKind,CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB)) BETWEEN 1 AND ${MAX_EVENT} THEN CAST(data AS BLOB) END AS dataBytes
      FROM events WHERE id BETWEEN ? AND ? ORDER BY id DESC LIMIT ?`);
    let next=through,bytes=0;
    for(const r of rows.iterate(from,through,WINDOW)){
      if(r.id!==next--||!Number.isSafeInteger(r.at)||r.at<0||r.at>8640000000000000)throw fail();
      const type=decode(r,'typeKind','typeBytes',80),agent=decode(r,'agentKind','agentBytes',36,true),task=decode(r,'taskKind','taskBytes',36,true),raw=decode(r,'dataKind','dataBytes',MAX_EVENT);
      if(!Object.hasOwn(TYPES,type)||agent!==null&&!uuid(agent)||task!==null&&!uuid(task))throw fail();
      bytes+=r.typeBytes.length+(r.agentBytes?.length??0)+(r.taskBytes?.length??0)+r.dataBytes.length;if(bytes>MAX_BYTES)throw fail();
      const d=JSON.parse(raw);if(check(type,d)!==raw)throw fail();
      const code=category(type,d,agent,task);
      if(code){const g=groups.find(g=>g.code===code);g.count++;if(g.eventIds.length<SAMPLES){g.eventIds.push(r.id);if(timeline)timeline.entries.push({eventId:r.id,recordedAt:r.at,category:code});}}
    }
    if(next!==from-1)throw fail();
    h.db.exec('COMMIT');return withTimeline({format:FORMAT,status:'recorded',from,through,reviewed,olderOmitted:from>1,groups});
  }catch{try{h.db.exec('ROLLBACK');}catch{}throw fail();}
}
module.exports={securityConditions,FORMAT,TIMELINE,WINDOW,MAX_BYTES,SAMPLES,CATEGORIES};
