'use strict';
// Counts-only existing immutable returned-step ledger. No Harness or Runner
// startup. Project only bounded ledger fields needed by the existing partition.
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {SCHEMA}=require('./db');
const {summarizeModelUsageRows,MAX_STEPS,MAX_MODELS}=require('./model-usage');
const EVENT_LIMIT=1000000,FILE_LIMIT=512*1024*1024;
const fail=()=>Error('Recorded resource usage is unavailable.');
const count=n=>Number.isSafeInteger(n)&&n>=0;
function add(target,key,value){const next=target[key]+value;if(!count(value)||!count(next))throw fail();target[key]=next;}
function snapshotResourceUsage(dir){
  const file=path.join(dir,'harness.db'),st=fs.lstatSync(file);
  if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>FILE_LIMIT||fs.realpathSync(file)!==file)throw fail();
  // Existing scoped reader also checks the operational sidecar paths. Bound
  // read work on very large stores instead of inventing a partial integrity check.
  for(const suffix of ['-wal','-shm']){
    let side;try{side=fs.lstatSync(file+suffix);}catch(e){if(e.code==='ENOENT')continue;throw fail();}
    if(!side.isFile()||side.isSymbolicLink()||side.nlink!==1||side.size>FILE_LIMIT||fs.realpathSync(file+suffix)!==file+suffix)throw fail();
  }
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=2000; BEGIN;');
    if(db.prepare('PRAGMA user_version').get().user_version!==SCHEMA||
       db.prepare("SELECT type FROM pragma_table_list() WHERE schema='main' AND name='events'").get()?.type!=='table')throw fail();
    const columns=db.prepare("PRAGMA table_info('events')").all();
    const wanted=[['id','INTEGER',1],['at','INTEGER',0],['type','TEXT',0],['agent_id','TEXT',0],['task_id','TEXT',0],['data','TEXT',0]];
    if(columns.length!==wanted.length||columns.some((c,i)=>c.name!==wanted[i][0]||c.type!==wanted[i][1]||c.pk!==wanted[i][2]))throw fail();
    const n=db.prepare('SELECT COUNT(*) n FROM (SELECT 1 FROM events LIMIT ?)').get(EVENT_LIMIT+1).n;
    if(!count(n)||n>EVENT_LIMIT||db.prepare("PRAGMA quick_check('events')").get()?.quick_check!=='ok')throw fail();
    // Same latest-history/payload caps, integer JSON numeric semantics, and
    // group partition as Treasury. Additionally refuse duplicate top-level
    // JSON keys and NUL-bearing keys as unknown rather than ambiguous
    // interpretations. SQLite JSON path matching may alias NUL-delimited
    // keys; inspect key bytes, not text length or JS retrieval.
    // SQLite projects only the five needed ledger fields. No raw payload,
    // ID, task text, department/worker or unrelated event enters JS.
    const rows=db.prepare(`WITH limited AS (
      SELECT CASE WHEN typeof(data)='text' AND length(CAST(data AS BLOB))<=4096 THEN data END AS data
      FROM events WHERE type='step.model' ORDER BY id DESC LIMIT ?
    ) SELECT CASE WHEN json_valid(data) THEN CASE
      WHEN json_type(data)='object' AND json_type(data,'$.tokensIn')='integer'
      AND json_type(data,'$.tokensOut')='integer'
      AND json_type(data,'$.estimated') IN ('true','false')
      AND NOT EXISTS (SELECT 1 FROM json_each(data) WHERE instr(CAST(key AS BLOB),x'00')>0)
      AND (SELECT COUNT(*) FROM json_each(data))=(SELECT COUNT(DISTINCT key) FROM json_each(data))
      THEN json_object(
        'tokensIn',json_extract(data,'$.tokensIn'),
        'tokensOut',json_extract(data,'$.tokensOut'),
        'estimated',json(CASE json_type(data,'$.estimated') WHEN 'true' THEN 'true' ELSE 'false' END),
        'provider',CASE WHEN json_type(data,'$.provider')='text' AND length(CAST(json_extract(data,'$.provider') AS BLOB))<=32 THEN json_extract(data,'$.provider') END,
        'model',CASE WHEN json_type(data,'$.model')='text' AND length(CAST(json_extract(data,'$.model') AS BLOB))<=480 THEN json_extract(data,'$.model') END
      ) END END AS data FROM limited`).all(MAX_STEPS+1);
    if(rows.length>MAX_STEPS+1)throw fail();
    const usage=summarizeModelUsageRows(rows);
    if(!usage.available||usage.models.length>MAX_MODELS)throw fail();
    const reported={steps:0,tokensIn:0,tokensOut:0},estimated={steps:0,tokensIn:0,tokensOut:0};
    for(const group of usage.models){
      for(const [target,prefix] of [[reported,'reported'],[estimated,'estimated']]){
        add(target,'steps',group[prefix+'Steps']);add(target,'tokensIn',group[prefix+'TokensIn']);add(target,'tokensOut',group[prefix+'TokensOut']);
      }
    }
    const {scriptedSteps,unknownSteps,omittedModelSteps,inspectedSteps,olderHistoryOmitted}=usage;
    if(![scriptedSteps,unknownSteps,omittedModelSteps,inspectedSteps].every(count)||reported.steps+estimated.steps+scriptedSteps+unknownSteps+omittedModelSteps!==inspectedSteps||
       inspectedSteps>MAX_STEPS||typeof olderHistoryOmitted!=='boolean')throw fail();
    const result={format:'liminal-organization-resource-usage/1',edition:'electron',scope:'selected-original-world',
      reported,estimated,scriptedSteps,unknownSteps,omittedModelSteps,inspectedSteps,olderHistoryOmitted,apiCost:null};
    db.exec('COMMIT');return result;
  }finally{db.close();}
}
module.exports={snapshotResourceUsage};
