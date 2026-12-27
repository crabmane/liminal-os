'use strict';
// Historical answer comparison, not model dispatch or a live benchmark.
const {types:{isProxy}}=require('node:util');
const {createHash}=require('node:crypto');
const {canonicalEvent,read}=require('./department-performance');
const {redact}=require('./tools');
const FORMAT='liminal-model-answer-arena/1',LIMIT=20,PROJECTS=100,TEXT=8192,WINDOW=10000;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,HASH=/^[a-f0-9]{64}$/;
const id=v=>typeof v==='string'&&v.length===36&&UUID.test(v),hash=v=>typeof v==='string'&&v.length===64&&HASH.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0&&!Object.is(v,-0);
const stamp=v=>count(v)&&v<=8640000000000000;
const bad=()=>Error('Invalid or changed retained answer selection. Reload the arena.');
const sha=v=>createHash('sha256').update(v,'utf8').digest('hex');
const legalText=(v,n=TEXT)=>typeof v==='string'&&v.length<=n&&v.trim().length>0&&Buffer.byteLength(v,'utf8')<=n&&!/[\p{Cs}\p{Cf}\x00-\x08\x0b-\x1f\x7f-\x9f\p{Zl}\p{Zp}]/u.test(v);
const safeLabel=(v,n)=>legalText(v,n)&&!/[\n\t]/.test(v)&&redact(v)===v;
const providers=new Set(['scripted','ollama','openai-compatible','magnitude','claude-code']);
const safeModel=v=>typeof v==='string'&&v.length<=120&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*(?![\s\S])/.test(v)&&redact(v)===v&&!v.includes(':/')&&!v.split('/').includes('..');
function own(value,keys){
 if(!value||typeof value!=='object'||isProxy(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Reflect.ownKeys(value).length!==keys.length)throw bad();
 const out={};for(const k of keys){const d=Object.getOwnPropertyDescriptor(value,k);if(!d?.enumerable||!Object.hasOwn(d,'value'))throw bad();out[k]=d.value;}return out;
}
const snapshots=new WeakSet();
function snapshot(input){
 if(!input||typeof input!=='object'||isProxy(input))throw bad();
 const op=Object.getOwnPropertyDescriptor(input,'operation');if(!op?.enumerable||!Object.hasOwn(op,'value'))throw bad();
 let q;
 if(op.value==='projects')q=own(input,['operation']);
 else if(op.value==='list')q=own(input,['operation','projectId']);
 else if(op.value==='compare'){
  q=own(input,['operation','projectId','candidates','expected']);
  if(!legalText(q.expected)||redact(q.expected)!==q.expected)throw bad();
  const a=q.candidates;if(isProxy(a)||!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype)throw bad();
  const n=Object.getOwnPropertyDescriptor(a,'length')?.value;if(!count(n)||n<2||n>4||Reflect.ownKeys(a).length!==n+1)throw bad();
  const tasks=new Set(),agents=new Set(),rows=[];
  for(let i=0;i<n;i++){const d=Object.getOwnPropertyDescriptor(a,String(i));if(!d?.enumerable||!Object.hasOwn(d,'value'))throw bad();
   const r=own(d.value,['taskId','agentId','revision']);if(!id(r.taskId)||!id(r.agentId)||!hash(r.revision)||tasks.has(r.taskId)||agents.has(r.agentId))throw bad();
   tasks.add(r.taskId);agents.add(r.agentId);rows.push(Object.freeze(r));
  }q.candidates=Object.freeze(rows);
 }else throw bad();
 if(q.operation!=='projects'&&!id(q.projectId))throw bad();Object.freeze(q);snapshots.add(q);return q;
}
// Strict UTF-8 and canonical JSON; refuse duplicate keys or noncanonical encoding.
const blob=(col,n)=>`CASE WHEN typeof(${col})='text' AND length(CAST(${col} AS BLOB))<=${n} THEN CAST(${col} AS BLOB) END`;
function decode(b,max){if(!(b instanceof Uint8Array)||b.byteLength<1||b.byteLength>max)throw bad();try{const v=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);if(v.charCodeAt(0)===0xfeff)throw bad();return v;}catch{throw bad();}}
function json(b,max){const raw=decode(b,max),v=JSON.parse(raw);if(JSON.stringify(v)!==raw)throw bad();return v;}
function exact(v,k){return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));}
function project(h,p){if(!h.get('SELECT 1 FROM projects WHERE id=? COLLATE BINARY',p))throw bad();}
function proof(h,p,t){
 const r=h.get(`SELECT ${blob('t.agent_id',36)} agent,${blob('t.title',320)} title,${blob('t.goal',TEXT)} goal,${blob('t.result',TEXT)} result,${blob('t.usage',512)} usage,
 CASE WHEN typeof(t.created_at)='integer' THEN t.created_at END created,CASE WHEN typeof(t.finished_at)='integer' THEN t.finished_at END finished,
 ${blob('a.name',160)} name
 FROM tasks t JOIN agents a ON a.id=t.agent_id WHERE t.id=? COLLATE BINARY AND t.project_id=? COLLATE BINARY AND t.parent_id IS NULL AND typeof(t.depth)='integer' AND t.depth=0 AND t.status='done' COLLATE BINARY AND t.error IS NULL`,t,p);
 if(!r||!id(t)||!stamp(r.created)||!stamp(r.finished)||r.finished<r.created)throw bad();
 const agentId=decode(r.agent,36),title=decode(r.title,320),goal=decode(r.goal,TEXT),result=decode(r.result,TEXT),agentName=decode(r.name,160);
 if(!id(agentId)||!safeLabel(title,320)||!safeLabel(agentName,160)||!legalText(goal)||!legalText(result))throw bad();
 // No private or business context, tool, error, second attempt or delegated child.
 if(h.get('SELECT 1 FROM tool_calls WHERE task_id=? LIMIT 1',t)||h.get('SELECT 1 FROM approvals WHERE task_id=? LIMIT 1',t)||h.get('SELECT 1 FROM tasks WHERE parent_id=? LIMIT 1',t))throw bad();
 const eventKinds=['task.created','task.state','step.dispatch','step.model'];
 const all=h.all(`SELECT id,CASE WHEN typeof(at)='integer' AND at BETWEEN 0 AND 8640000000000000 THEN at END at,CASE WHEN typeof(agent_id)='text' AND length(CAST(agent_id AS BLOB))=36 THEN agent_id END agent_id,
 CASE WHEN typeof(type)='text' AND length(CAST(type AS BLOB))<=64 THEN type END type,
 CASE WHEN type IN ('task.created','task.state','step.dispatch','step.model') THEN ${blob('data',32768)} END bytes
 FROM events WHERE task_id=? ORDER BY id LIMIT 129`,t);
 if(all.length>128||all.some(e=>!count(e.id)||!e.id||!stamp(e.at)||typeof e.type!=='string'||['task.handoff','memory.private-review','memory.private-review-refused','memory.business-context','step.tool','agent.tool-refused','approval.requested','approval.decided','provider.error','task.budget','task.budget_unavailable'].includes(e.type)))throw bad();
 const ev=all.filter(e=>eventKinds.includes(e.type));
 const types=['task.created','task.state','step.dispatch','step.model','task.state'];
 if(ev.length!==types.length||ev.some((e,i)=>!count(e.id)||!e.id||i>0&&(e.id<=ev[i-1].id||e.at<ev[i-1].at)||e.agent_id!==agentId||e.type!==types[i]))throw bad();
 // Producer writes created_at before appending task.created, records the
 // model step before finishing, and writes finished_at before appending
 // the terminal event. Distinct wall-clock reads may be equal or later;
 // rollback/incoherent chronology makes this retained evidence unavailable.
 if(ev[0].at<r.created||ev[3].at>r.finished||r.finished>ev[4].at)throw bad();
 const [created,running,dispatch,step,ended]=ev.map(e=>canonicalEvent(e.type,e.bytes));
 if(!created||!running||!dispatch||!step||!ended||created.parentId!==null||created.title!==title||!exact(running,['status'])||running.status!=='running'||!exact(ended,['status'])||ended.status!=='done'||
 dispatch.ordinal!==1||!count(dispatch.timeoutMs)||dispatch.timeoutMs<1||!id(dispatch.attemptId)||dispatch.attemptId!==step.attemptId||dispatch.provider!==step.provider||!providers.has(step.provider)||step.seq!==1||step.toolCalls!==0||created.scripted!==(step.provider==='scripted')||!safeModel(step.model)||step.worker!=null||
 ![step.tokensIn,step.tokensOut,step.tokensIn+step.tokensOut,step.ms].every(count)||typeof step.estimated!=='boolean'||step.provider==='scripted'&&(step.model!=='script'||step.tokensIn!==0||step.tokensOut!==0||step.estimated))throw bad();
 const u=json(r.usage,512);if(!exact(u,['steps','tokensIn','tokensOut','estimated','ms'])||u.steps!==1||u.tokensIn!==step.tokensIn||u.tokensOut!==step.tokensOut||u.estimated!==step.estimated||u.ms!==step.ms)throw bad();
 // Do not read system text. Require exactly one user goal and one returned
 // assistant answer, no recalled/context/protocol/tool messages.
 const m=h.all(`SELECT seq,CASE WHEN typeof(role)='text' AND length(CAST(role AS BLOB))<=16 THEN role END role,CASE WHEN seq<>0 THEN ${blob('body',32768)} END bytes FROM messages WHERE task_id=? ORDER BY seq LIMIT 4`,t);
 if(m.length!==3||m.some((v,i)=>v.seq!==i||v.role!==['system','user','assistant'][i]))throw bad();
 const user=json(m[1].bytes,32768),answer=json(m[2].bytes,32768);
 if(!exact(user,['role','content'])||user.role!=='user'||user.content!==goal||!exact(answer,['role','content','toolCalls'])||answer.role!=='assistant'||answer.content!==result||!Array.isArray(answer.toolCalls)||answer.toolCalls.length!==0)throw bad();
 const meta={taskId:t,agentId,agentName,title,challengeDigest:sha(JSON.stringify([title,goal])),resultDigest:sha(result),resultBytes:Buffer.byteLength(result),provider:step.provider,model:step.provider==='scripted'?null:step.model,scripted:created.scripted,usage:{input:step.tokensIn,output:step.tokensOut,estimated:step.estimated,stepMs:step.ms},finishedAt:r.finished};
 const revision=sha(JSON.stringify([meta,ev.map(e=>[e.id,e.at,decode(e.bytes,32768)]),r.created]));
 return {row:{...meta,revision},goal,result};
}
function arena(h,input){
 const q=snapshots.has(input)?input:snapshot(input);
 return read(h,()=>{
  if(q.operation==='projects'){
   const rows=h.all(`SELECT ${blob('id',36)} id,${blob('name',320)} name FROM projects ORDER BY created_at,id LIMIT ?`,PROJECTS+1);
   return {format:FORMAT,operation:q.operation,projects:rows.slice(0,PROJECTS).map(r=>{const projectId=decode(r.id,36),name=decode(r.name,320);if(!id(projectId)||!safeLabel(name,320))throw bad();return {projectId,name};}),omitted:rows.length>PROJECTS};
  }
  project(h,q.projectId);
  const high=h.get('SELECT CASE WHEN COALESCE(MAX(rowid),0) BETWEEN 0 AND 9007199254740991 THEN COALESCE(MAX(rowid),0) END high FROM tasks').high;
  if(!count(high))throw bad();const lower=Math.max(0,high-WINDOW);
  const candidates=h.all(`SELECT ${blob('id',36)} id FROM tasks WHERE rowid>? AND rowid<=? AND project_id=? COLLATE BINARY AND parent_id IS NULL AND status='done' COLLATE BINARY ORDER BY rowid DESC LIMIT ?`,lower,high,q.projectId,LIMIT+1);
  const base={format:FORMAT,operation:q.operation,projectId:q.projectId};
  if(q.operation==='list'){
   let unavailable=0;const rows=[];for(const c of candidates.slice(0,LIMIT)){try{rows.push(proof(h,q.projectId,decode(c.id,36)).row);}catch{unavailable++;}}
   return {...base,rows,unavailable,omitted:candidates.length>LIMIT||lower>0};
  }
  const ids=new Set(candidates.slice(0,LIMIT).map(c=>decode(c.id,36)));
  const chosen=q.candidates.map(c=>{if(!ids.has(c.taskId))throw bad();const p=proof(h,q.projectId,c.taskId);if(p.row.agentId!==c.agentId||p.row.revision!==c.revision)throw bad();return p;});
  if(chosen.some(c=>c.row.title!==chosen[0].row.title||c.goal!==chosen[0].goal))throw bad();
  return {...base,expectedDigest:sha(q.expected),expectedBytes:Buffer.byteLength(q.expected),rows:chosen.map(c=>({...c.row,matches:c.result===q.expected})),executionAuthorized:false};
 });
}
// Internal caller owns the read/write transaction; reuse exactly the retained source proof.
function handoffSource(h,p,t,{window=true}={}){
 project(h,p);if(!window)return proof(h,p,t);const high=h.get('SELECT CASE WHEN COALESCE(MAX(rowid),0) BETWEEN 0 AND 9007199254740991 THEN COALESCE(MAX(rowid),0) END high FROM tasks').high;
 if(!count(high))throw bad();
 const ids=h.all("SELECT CASE WHEN typeof(id)='text' AND length(CAST(id AS BLOB))=36 THEN id END id FROM tasks WHERE rowid>? AND rowid<=? AND project_id=? COLLATE BINARY AND parent_id IS NULL AND status='done' COLLATE BINARY ORDER BY rowid DESC LIMIT ?",Math.max(0,high-WINDOW),high,p,LIMIT);
 if(!ids.some(x=>x.id===t))throw bad();return proof(h,p,t);
}
module.exports={arena,snapshot,FORMAT,LIMIT,PROJECTS,TEXT,handoffSource};
