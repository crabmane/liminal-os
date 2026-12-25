'use strict';
// Read only: literal, case-sensitive substring, not semantic retrieval. All
// records stay in the existing local Memory Archive; bodies never cross IPC.
const {redact}=require('./tools');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const id=v=>typeof v==='string'&&UUID.test(v);
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=120&&redact(v)===v&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v);
const LIMIT=20, PROJECTS=100;
function roster(h){
  const rows=h.all("SELECT id,name FROM projects WHERE typeof(id)='text' AND length(CAST(id AS BLOB))=36 AND typeof(name)='text' AND length(CAST(name AS BLOB))<=480 ORDER BY name,id LIMIT ?",PROJECTS+1);
  return {projects:rows.slice(0,PROJECTS).filter(p=>id(p.id)&&label(p.name)),capped:rows.length>PROJECTS};
}
function search(h,input){
  if(!input||Object.keys(input).sort().join(',')!=='projectId,query'||(input.projectId!==null&&!id(input.projectId))||
      typeof input.query!=='string'||!input.query.trim()||input.query.length>120||redact(input.query)!==input.query||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(input.query))throw Error('Invalid literal memory search.');
  if(input.projectId!==null&&!roster(h).projects.some(p=>p.id===input.projectId))throw Error('Choose a listed current project.');
  // Bound bytes before allocation, and never read bodies from a different scope.
  // Reserved coaching/business records are excluded before matching/count/limit.
  // Match JavaScript trimStart whitespace exactly, as Memory.recall does.
  const rows=h.all(`SELECT id,title,body,source,version,source_ref sourceRef,agent_id agentId,task_id taskId
    FROM memories WHERE scope=? AND owner_id IS ?
      AND typeof(id)='text' AND length(CAST(id AS BLOB))=36
      AND typeof(title)='text' AND length(CAST(title AS BLOB))<=480
      AND typeof(body)='text' AND length(CAST(body AS BLOB))<=32000
      AND (agent_id IS NULL OR (typeof(agent_id)='text' AND length(CAST(agent_id AS BLOB))=36))
      AND (task_id IS NULL OR (typeof(task_id)='text' AND length(CAST(task_id AS BLOB))=36))
      AND typeof(version)='integer' AND version BETWEEN 1 AND 9007199254740991
      AND source IN ('user','document','import','agent','task')
      AND (source_ref IS NULL OR (typeof(source_ref)='text' AND length(CAST(source_ref AS BLOB))<=1600 AND instr(source_ref,char(0))=0
        AND lower(ltrim(source_ref,char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))) NOT LIKE 'enterprise-%'))
      AND (agent_id IS NULL OR EXISTS(SELECT 1 FROM agents a WHERE a.id=memories.agent_id AND a.fired_at IS NULL AND typeof(a.id)='text' AND length(CAST(a.id AS BLOB))=36))
      AND (instr(title,?)>0 OR instr(body,?)>0)
      ORDER BY updated_at DESC,id LIMIT ?`,input.projectId===null?'colony':'project',input.projectId,input.query,input.query,LIMIT+1);
  const records=[];
  for(const r of rows.slice(0,LIMIT)){
    if((r.sourceRef!==null&&r.sourceRef.trimStart().toLowerCase().startsWith('enterprise-'))||!id(r.id)||!label(r.title)||typeof r.body!=='string'||r.body.length>8000||redact(r.body)!==r.body||r.body.includes('\0')||
      !Number.isSafeInteger(r.version)||r.version<1||(r.agentId!==null&&!id(r.agentId))||(r.taskId!==null&&!id(r.taskId)))continue;
    let task=null;
    if(r.source==='agent'||r.source==='task'){
      if(input.projectId===null||!r.agentId||!r.taskId)continue;
      task=h.get(`SELECT t.id,t.agent_id,t.project_id,CASE WHEN t.status='done' THEN 'done' ELSE NULL END status,
        CASE WHEN typeof(t.title)='text' AND length(CAST(t.title AS BLOB))<=480 THEN t.title END title,
        CASE WHEN ?='task' AND typeof(t.result)='text' AND length(CAST(t.result AS BLOB))<=32000 THEN t.result END result
        FROM tasks t JOIN agents a ON a.id=t.agent_id AND a.fired_at IS NULL
        WHERE t.id=? AND t.agent_id=? AND t.project_id=?`,r.source,r.taskId,r.agentId,input.projectId);
      if(!task)continue;
    }else if(r.agentId!==null||r.taskId!==null)continue;
    const citation=h.memory.citation({...r,scope:input.projectId===null?'colony':'project',ownerId:input.projectId},r,task);
    records.push({id:r.id,title:r.title,source:r.source,version:r.version,citation});
  }
  return {projectId:input.projectId,query:input.query,records,capped:rows.length>LIMIT,omitted:Math.min(rows.length,LIMIT)-records.length};
}
module.exports={roster,search,LIMIT,PROJECTS};
