'use strict';
// A saved local setup is a preference, not an execution grant or a successful
// test receipt. This module is deliberately not in the IPC/action allowlist.
// The privileged caller must first bind an exact successful synthetic test and
// native owner approval to the project, member, record and expected revision.
// Nothing here probes a runtime, applies model configuration or starts work.
const {randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {localTag}=require('./ollama');
const VERSION=1;
const EVIDENCE_VERSION=1;
const CONTEXT=2048;
const CONCURRENCY=1;
const LIMIT=512;
const TASKS=['conversation','coding','summary'];
const PREFERENCES=['responsive','balanced','quality'];
const SCHEMA=`CREATE TABLE staff_local_ai_setup (
      staff TEXT PRIMARY KEY NOT NULL REFERENCES staff_profiles(id) ON DELETE CASCADE,
      project TEXT NOT NULL, revision TEXT NOT NULL, value TEXT, previous TEXT,
      CHECK (length(CAST(staff AS BLOB))=36 AND length(CAST(project AS BLOB))=36 AND length(CAST(revision AS BLOB))=36),
      CHECK (value IS NULL OR (typeof(value)='text' AND length(CAST(value AS BLOB))<=512)),
      CHECK (previous IS NULL OR (typeof(previous)='text' AND length(CAST(previous AS BLOB))<=512))
    )`;
const uuid=value=>typeof value==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);
const digest=value=>typeof value==='string'&&/^[a-f\d]{64}$/i.test(value);
function exact(value,keys){
  if(!value||typeof value!=='object'||isProxy(value)||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error('Invalid local setup record.');
  const own=Reflect.ownKeys(value);
  if(own.length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))throw Error('Invalid local setup record.');
  const out={};
  for(const key of keys){
    const item=Object.getOwnPropertyDescriptor(value,key);
    if(!item||!Object.hasOwn(item,'value'))throw Error('Invalid local setup record.');
    out[key]=item.value;
  }
  return out;
}
function normalizeRecord(record){
  const v=exact(record,['version','model','digest','task','preference','gaming','context','concurrency','evidenceVersion']);
  if(v.version!==VERSION||v.evidenceVersion!==EVIDENCE_VERSION||!localTag(v.model)||!digest(v.digest)||
     !TASKS.includes(v.task)||!PREFERENCES.includes(v.preference)||typeof v.gaming!=='boolean'||
     v.context!==CONTEXT||v.concurrency!==CONCURRENCY)throw Error('Unsupported local setup record.');
  // Do not preserve arbitrary properties, paths, URLs, raw device data, prompt
  // text, model output, permissions, provider secrets or extra settings.
  return {version:VERSION,model:v.model,digest:v.digest.toLowerCase(),task:v.task,preference:v.preference,
    gaming:v.gaming,context:CONTEXT,concurrency:CONCURRENCY,evidenceVersion:EVIDENCE_VERSION};
}
function encode(record){
  const json=JSON.stringify(normalizeRecord(record));
  if(Buffer.byteLength(json)>LIMIT)throw Error('Local setup record exceeds its limit.');
  return json;
}
function decode(json){
  if(typeof json!=='string'||Buffer.byteLength(json)>LIMIT)throw Error('Saved local setup is invalid; clear it before applying another setting.');
  try{
    const record=normalizeRecord(JSON.parse(json));
    // Only the exact format written by encode is recognized, including
    // canonical key order and digest case; duplicates and malformed data fail.
    if(encode(record)!==json)throw Error('Noncanonical record.');
    return record;
  }catch{throw Error('Saved local setup is invalid; clear it before applying another setting.');}
}
function checkRevision(revision){
  if(revision!==null&&!uuid(revision))throw Error('Review the current local setup revision.');
}
class LocalAISetupStore{
  constructor(staffDesk){
    if(!staffDesk?.db||typeof staffDesk.checkProject!=='function'||typeof staffDesk.checkStaff!=='function'||typeof staffDesk.tx!=='function')throw Error('The existing staff desk is required.');
    this.staff=staffDesk;
    if(staffDesk.db.prepare('PRAGMA foreign_keys').get().foreign_keys!==1)throw Error('Staff storage foreign keys are required.');
    // Existing world-local staff.db, never a new file or competing datastore.
    // This migration is additive: old profiles and old staff/session data need
    // no rewrite. SQL NULL = no current setting; previous 'null' = the previous
    // setting was disabled, distinct from no rollback slot at all.
    staffDesk.db.exec(SCHEMA.replace('CREATE TABLE','CREATE TABLE IF NOT EXISTS'));
    this.#schema();
  }
  #schema(){
    const db=this.staff.db;
    // Fail closed for unknown schema versions, not just a table with the same
    // columns. No check/trigger/index is removed or weakened. This protects the
    // operation against unexpected persisted schema, not a malicious same-user
    // SQLite/file administrator (who can already edit the staff database).
    const schema=db.prepare("SELECT sql FROM main.sqlite_master WHERE type='table' AND name='staff_local_ai_setup'").get();
    if(schema?.sql!==SCHEMA||db.prepare("SELECT 1 FROM sqlite_temp_master WHERE name='staff_local_ai_setup' COLLATE NOCASE LIMIT 1").get()||
      db.prepare("SELECT 1 FROM main.sqlite_master WHERE type='index' AND tbl_name='staff_local_ai_setup' COLLATE NOCASE AND sql IS NOT NULL LIMIT 1").get())
      throw Error('Unsupported local setup storage schema.');
    const columns=db.prepare('PRAGMA main.table_xinfo(staff_local_ai_setup)').all();
    const names=['staff','project','revision','value','previous'];
    const fk=db.prepare('PRAGMA main.foreign_key_list(staff_local_ai_setup)').all();
    const trigger="SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name='staff_local_ai_setup' COLLATE NOCASE LIMIT 1";
    if(db.prepare(trigger).get()||db.prepare(trigger.replace('sqlite_master','sqlite_temp_master')).get())throw Error('Unsupported local setup storage schema.');
    if(db.prepare('PRAGMA foreign_keys').get().foreign_keys!==1||columns.length!==names.length||
      columns.some((c,i)=>c.name!==names[i]||c.type!=='TEXT'||c.hidden!==0||c.pk!==(i===0?1:0)||
        c.notnull!==(i<3?1:0)||c.dflt_value!==null)||fk.length!==1||fk[0].table!=='staff_profiles'||
      fk[0].from!=='staff'||fk[0].to!=='id'||fk[0].on_delete!=='CASCADE')throw Error('Unsupported local setup storage schema.');
  }
  #member(project,staff){
    this.staff.checkProject(project);
    return this.staff.checkStaff(project,staff).id;
  }
  #row(project,staff){
    // Never pull an oversized/corrupt string into JS; retain only invalid flags
    // so the owner can clear this row after reviewing its current revision.
    const row=this.staff.db.prepare(`SELECT CASE WHEN typeof(project)='text' AND length(CAST(project AS BLOB))=36 THEN project END AS project,
      CASE WHEN typeof(revision)='text' AND length(CAST(revision AS BLOB))=36 THEN revision END AS revision,
      CASE WHEN typeof(value)='text' AND length(CAST(value AS BLOB))<=512 THEN value END AS value,
      CASE WHEN typeof(previous)='text' AND length(CAST(previous AS BLOB))<=512 THEN previous END AS previous,
      value IS NOT NULL AS hasValue,previous IS NOT NULL AS hasPrevious
      FROM staff_local_ai_setup WHERE staff=?`).get(staff);
    if(row&&(row.project!==project||!uuid(row.revision)))throw Error('Saved local setup scope or revision is invalid.');
    return row;
  }
  #view(row){
    if(!row)return {revision:null,value:null,previous:null,canRestore:false,status:'disabled'};
    try{
      const value=row.hasValue?decode(row.value):null;
      const previous=row.hasPrevious&&row.previous!=='null'?decode(row.previous):null;
      return {revision:row.revision,value,previous,canRestore:!!row.hasPrevious,status:value?'revalidation-required':'disabled'};
    }catch{
      // No malformed content is reflected in an error, log or view.
      return {revision:row.revision,value:null,previous:null,canRestore:false,status:'invalid'};
    }
  }
  read(project,staff){this.#schema();return this.#view(this.#row(project,this.#member(project,staff)));}
  #change(project,staff,expectedRevision,operation,record){
    checkRevision(expectedRevision);
    return this.staff.tx(()=>{
      this.#schema();
      const member=this.#member(project,staff),row=this.#row(project,member),view=this.#view(row);
      if(view.revision!==expectedRevision)throw Error('Local setup changed. Review it again before making changes.');
      if(view.status==='invalid'&&operation!=='clear')throw Error('Saved local setup is invalid; clear it before applying another setting.');
      let value=null,previous=null;
      if(operation==='apply'){
        value=encode(record);
        if(row?.value===value)return view;
        previous=row?.value??'null';
      }else if(operation==='disable'){
        if(!view.value)return view;
        previous=row.value;
      }else if(operation==='restore'){
        if(!view.canRestore)throw Error('There is no previous local setup to restore.');
        value=row.previous==='null'?null:row.previous;
        previous=row.value??'null';
      }else if(operation!=='clear')throw Error('Unsupported local setup operation.');
      // Clear removes both logical values, not historical SQLite pages or
      // previously exported backups. Retain a revision-only tombstone to make old native review
      // approvals stale, including a review made when this setting was absent.
      const revision=randomUUID();
      this.staff.db.prepare(`INSERT INTO staff_local_ai_setup(staff,project,revision,value,previous) VALUES(?,?,?,?,?)
        ON CONFLICT(staff) DO UPDATE SET revision=excluded.revision,value=excluded.value,previous=excluded.previous`)
        .run(member,project,revision,value,previous);
      return this.#view(this.#row(project,member));
    });
  }
  apply(project,staff,expectedRevision,record){return this.#change(project,staff,expectedRevision,'apply',record);}
  disable(project,staff,expectedRevision){return this.#change(project,staff,expectedRevision,'disable');}
  restore(project,staff,expectedRevision){return this.#change(project,staff,expectedRevision,'restore');}
  clear(project,staff,expectedRevision){return this.#change(project,staff,expectedRevision,'clear');}
  // A fresh trusted model observation can reveal why a setting is stale. Even
  // an identical record MUST NOT become ready: runtime/device/pressure and
  // fresh exact per-request consent are not captured by this persistence layer.
  assess(project,staff,observation){
    const view=this.read(project,staff);
    if(view.status!=='revalidation-required'||observation===undefined)return view;
    if(observation===null)return {...view,status:'model-unavailable'}; // caller observed a missing model, not an unavailable catalogue
    let candidate;
    try{candidate=normalizeRecord(observation);}catch{return {...view,status:'stale-configuration'};}
    if(candidate.model!==view.value.model)return {...view,status:'stale-model'};
    if(candidate.digest!==view.value.digest)return {...view,status:'stale-digest'};
    if(encode(candidate)!==encode(view.value))return {...view,status:'stale-configuration'};
    return view;
  }
}
module.exports={LocalAISetupStore,normalizeRecord,VERSION,EVIDENCE_VERSION,CONTEXT,CONCURRENCY};
