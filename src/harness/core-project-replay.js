'use strict';
// Read-only finite replay of actual persisted task.state receipts. The
// normal EventLog and its live subscriptions remain unchanged.
const {randomUUID,createHash}=require('node:crypto');
const {check,TASK_STATES}=require('./events');
const {roster}=require('./curtain-retrieval');
const FORMAT='liminal-core-project-state-replay/1';
const LIMITS=Object.freeze({page:25,pages:200,tasks:500,ttlMs:300000});
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const fail=()=>Error('Project state replay is unavailable or changed. Choose the project again.');
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const date=x=>integer(x)&&x<=8640000000000000;
function same(a,b){return !!a&&!!b&&a.h===b.h&&a.worldId===b.worldId&&a.scope===b.scope&&a.h.db.isOpen;}
function membership(h,projectId){
 const project=roster(h).projects.find(p=>p.id===projectId);
 if(!project)throw fail();
 const members=h.all(`SELECT CASE WHEN typeof(id)='text' AND length(CAST(id AS BLOB))=36 THEN id END id
 FROM tasks WHERE project_id=? ORDER BY id LIMIT ?`,projectId,LIMITS.tasks+1);
 if(members.length>LIMITS.tasks||members.some(r=>!id(r.id)))throw fail();
 return createHash('sha256').update(JSON.stringify(members.map(r=>r.id))).digest('hex');
}
function readOnly(h,fn){
 if(!h?.db?.isOpen||h.db.isTransaction)throw fail();
 h.db.exec('BEGIN');
 try{const value=fn();h.db.exec('COMMIT');return value;}
 catch{try{h.db.exec('ROLLBACK');}catch{}throw fail();}
}
function highWater(h,projectId){
 // Aggregate remains in the selected project's actual linked state events.
 const r=h.get(`SELECT CASE WHEN max(e.id) IS NULL THEN 0
 WHEN max(e.id) BETWEEN 1 AND 9007199254740991 THEN max(e.id) END AS high
 FROM events e JOIN tasks t ON t.id=e.task_id WHERE t.project_id=? AND e.type='task.state' COLLATE BINARY`,projectId);
 if(!integer(r?.high))throw fail();return r.high;
}
function page(h,s){
 const rows=h.all(`SELECT e.id,
 CASE WHEN typeof(e.task_id)='text' AND length(CAST(e.task_id AS BLOB))=36 THEN e.task_id END taskId,
 CASE WHEN typeof(e.at)='integer' AND e.at BETWEEN 0 AND 8640000000000000 THEN e.at END at,
 CASE WHEN typeof(e.data)='text' AND length(CAST(e.data AS BLOB))<=32768 AND instr(e.data,char(0))=0 THEN CAST(e.data AS BLOB) END bytes
 FROM events e JOIN tasks t ON t.id=e.task_id WHERE t.project_id=? AND e.type='task.state' COLLATE BINARY AND e.id>? AND e.id<=?
 ORDER BY e.id LIMIT ?`,s.projectId,s.after,s.through,LIMITS.page+1);
 const more=rows.length>LIMITS.page,events=[];let skipped=0,after=s.after;
 for(const r of rows.slice(0,LIMITS.page)){
  if(!integer(r.id)||r.id<=after||r.id>s.through)throw fail();after=r.id;
  try{
   if(!id(r.taskId)||!date(r.at)||!(r.bytes instanceof Uint8Array)||r.bytes.byteLength>32768)throw fail();
   const bytes=Buffer.from(r.bytes),raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
   if(raw.length>8192)throw fail();const obj=JSON.parse(raw),canonical=check('task.state',obj);
   if(!Buffer.from(canonical,'utf8').equals(bytes)||!TASK_STATES.includes(obj.status))throw fail();
   events.push({id:r.id,taskId:r.taskId,at:new Date(r.at).toISOString(),state:obj.status});
  }catch{skipped++;}
 }
 return {events,skipped,after,more};
}
function createProjectStateReplay({current}={}){
 if(typeof current!=='function')throw fail();
 let held=null,busy=false,epoch=0;
 function clear(){epoch++;held=null;}
 function invoke(fn){if(busy)throw fail();busy=true;try{return fn();}catch{throw fail();}finally{busy=false;}}
 const scope=(worldId,ticket)=>{
  const c=current();if(held&&!same(held.binding,c))held=null;if(!c||!c.h?.db?.isOpen||c.worldId!==worldId||c.scope!==ticket)throw fail();
  return {h:c.h,worldId:c.worldId,scope:c.scope};
 };
 function fresh(s){
  if(s.epoch!==epoch||!same(s.binding,current()))return false;
  const stamp=process.hrtime.bigint();
  if(s.epoch!==epoch||typeof stamp!=='bigint'||stamp<s.last||stamp>=s.deadline)return false;
  s.last=stamp;return true;
 }
 function output(s,p){
  if(!fresh(s))throw fail();
  s.after=p.after;s.pages++;
  const more=p.more&&s.pages<LIMITS.pages,truncated=p.more&&!more;
  const cursor=more?randomUUID():null;
  // Only one exact opaque cursor can be used; no page replays or arbitrary
  // sequence offsets through the IPC surface.
  if(more){s.cursor=cursor;held=s;}
  return {format:FORMAT,worldId:s.binding.worldId,scope:s.binding.scope,projectId:s.projectId,through:s.through,after:s.after,events:p.events,skipped:p.skipped,cursor,truncated};
 }
 function begin(worldId,ticket,projectId){
  if(!id(projectId))throw fail();const generation=epoch,c=scope(worldId,ticket);if(epoch!==generation)throw fail();
  held=null;
  const started=process.hrtime.bigint();
  const s={epoch,binding:c,projectId,after:0,pages:0,last:started,deadline:started+BigInt(LIMITS.ttlMs)*1000000n,cursor:null};
  const p=readOnly(c.h,()=>{s.members=membership(c.h,projectId);s.through=highWater(c.h,projectId);return page(c.h,s);});
  return output(s,p);
 }
 function next(worldId,ticket,cursor){
  if(!id(cursor)||!held||cursor!==held.cursor)throw fail();
  const s=held,c=scope(worldId,ticket);
  if(held!==s||!same(c,s.binding)||s.epoch!==epoch)throw fail();
  held=null;s.cursor=null;
  if(!fresh(s))throw fail();
  const p=readOnly(c.h,()=>{if(membership(c.h,s.projectId)!==s.members)throw fail();return page(c.h,s);});
  return output(s,p);
 }
 return Object.freeze({begin:(...args)=>invoke(()=>begin(...args)),next:(...args)=>invoke(()=>next(...args)),clear});
}
module.exports={createProjectStateReplay,FORMAT,LIMITS};
