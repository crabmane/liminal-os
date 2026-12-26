'use strict';
// An externally retained checkpoint, not a hash chain stored beside its own
// records. Read one bounded immutable-in-this-transaction Harness event prefix.
// No automatic repair, persistence, dispatch, timestamps or external transfers.
const {createHash,timingSafeEqual}=require('node:crypto');
const {check,TYPES}=require('./events');
const FORMAT='liminal-harness-audit/1',MAX_EVENTS=4096,MAX_BYTES=8*1024*1024,MAX_EVENT=24576;
const fail=()=>Error('Audit checkpoint unavailable, incomplete or changed. Reopen the current Security Bureau.');
const count=n=>Number.isSafeInteger(n)&&n>=1;
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
const scopeId=(worldId,root)=>createHash('sha256').update(JSON.stringify([FORMAT,'scope',worldId,root])).digest('hex');
function parse(token){
  if(typeof token!=='string'||token.length>160)throw fail();
  const m=/^liminal-harness-audit\/1:([0-9a-f]{64}):([1-9][0-9]{0,3}):([0-9a-f]{64})$/.exec(token);
  if(!m||m[0]!==token||Number(m[2])>MAX_EVENTS)throw fail();
  return {scope:m[1],end:Number(m[2]),digest:m[3]};
}
function decode(bytes,max){
  if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>max)throw fail();
  try{const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);if(s.charCodeAt(0)===0xfeff)throw fail();return s;}catch{throw fail();}
}
function field(row,kind,key,max,nullable=false){
  if(nullable&&row[kind]==='null'&&row[key]===null)return null;
  if(row[kind]!=='text')throw fail();
  return decode(row[key],max);
}
function auditCheckpoint(h,worldId,root,token){
  if(!(worldId==='default'||uuid(worldId))||typeof root!=='string'||root!==h?.folder||!h?.db?.isOpen||h.db.isTransaction)throw fail();
  const scope=scopeId(worldId,root),expected=token===null?null:parse(token);
  if(expected&&expected.scope!==scope)throw fail(); // before looking at persisted records
  h.db.exec('BEGIN');
  try{
    // Indexed endpoints rather than an aggregate scanning the whole ledger.
    const edge=direction=>h.get(`SELECT CASE WHEN id BETWEEN 1 AND 9007199254740991 THEN id END AS id FROM events ORDER BY id ${direction} LIMIT 1`)?.id;
    const boundary={first:edge('ASC'),last:edge('DESC')};
    // AUTOINCREMENT sequence detects a missing suffix when issuing a new
    // checkpoint. No integer overflow or malformed sequence may be coerced.
    const sequences=h.all(`SELECT CASE WHEN typeof(name)='text' AND name='events' COLLATE BINARY THEN 1 ELSE 0 END AS isEvents,
       CASE WHEN typeof(seq)='integer' AND seq BETWEEN 1 AND 9007199254740991 THEN seq END AS seq
       FROM sqlite_sequence ORDER BY rowid LIMIT 65`),seq=sequences.filter(r=>r.isEvents===1);
    if(sequences.length>64||boundary.first!==1||!count(boundary.last)||seq.length!==1||!count(seq[0].seq)||
       seq[0].seq<boundary.last||!expected&&seq[0].seq!==boundary.last)throw fail();
    const end=expected?.end??boundary.last;
    if(end>MAX_EVENTS||end>boundary.last)throw fail();
    const hash=createHash('sha256');
    // Domain + exact scope + final sequence in one canonical envelope.
    hash.update(JSON.stringify([FORMAT,'prefix',scope,end])+'\n','utf8');
    const rows=h.db.prepare(`SELECT id,
       CASE WHEN typeof(at)='integer' AND at BETWEEN 0 AND 8640000000000000 THEN at END AS at,
       typeof(type) typeKind, CASE WHEN typeof(type)='text' AND length(CAST(type AS BLOB)) BETWEEN 1 AND 80 THEN CAST(type AS BLOB) END AS typeBytes,
       typeof(agent_id) agentKind, CASE WHEN typeof(agent_id)='text' AND length(CAST(agent_id AS BLOB))=36 THEN CAST(agent_id AS BLOB) END AS agentBytes,
       typeof(task_id) taskKind, CASE WHEN typeof(task_id)='text' AND length(CAST(task_id AS BLOB))=36 THEN CAST(task_id AS BLOB) END AS taskBytes,
       typeof(data) dataKind, CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB)) BETWEEN 1 AND ${MAX_EVENT} THEN CAST(data AS BLOB) END AS dataBytes
       FROM events WHERE id BETWEEN 1 AND ? ORDER BY id LIMIT ?`);
    let next=1,bytes=0;
    for(const r of rows.iterate(end,end)){
      if(r.id!==next++||!Number.isSafeInteger(r.at)||r.at<0||r.at>8640000000000000)throw fail();
      const type=field(r,'typeKind','typeBytes',80),agentId=field(r,'agentKind','agentBytes',36,true),taskId=field(r,'taskKind','taskBytes',36,true);
      if(!Object.hasOwn(TYPES,type)||agentId!==null&&!uuid(agentId)||taskId!==null&&!uuid(taskId))throw fail();
      const raw=field(r,'dataKind','dataBytes',MAX_EVENT),data=JSON.parse(raw);
      if(check(type,data)!==raw)throw fail(); // exact JSON, duplicate/unknown fields rejected
      bytes+=r.typeBytes.length+(r.agentBytes?.length??0)+(r.taskBytes?.length??0)+r.dataBytes.length;
      if(bytes>MAX_BYTES)throw fail();
      // Newline-delimited JSON arrays; fields are position-bound and strings
      // escaped by JSON.stringify, so no delimiter ambiguity.
      hash.update(JSON.stringify([r.id,r.at,type,agentId,taskId,raw])+'\n','utf8');
    }
    if(next!==end+1)throw fail();
    const digest=hash.digest('hex');let result;
    if(expected){
      const equal=timingSafeEqual(Buffer.from(digest,'hex'),Buffer.from(expected.digest,'hex'));
      result={format:FORMAT,worldId,status:equal?'match':'different',through:end};
    }else result={format:FORMAT,worldId,status:'created',through:end,checkpoint:FORMAT+':'+scope+':'+end+':'+digest};
    h.db.exec('COMMIT');return result;
  }catch{try{h.db.exec('ROLLBACK');}catch{}throw fail();}
}
module.exports={auditCheckpoint,parse,FORMAT,MAX_EVENTS,MAX_BYTES};
