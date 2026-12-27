'use strict';
// Versioned owner-approved business data. No new store or authority: records
// are Memory entries, with an exact project and optional employee/department
// audience. The record's attribution is not evidence of factual truth.
const {createHash}=require('node:crypto');
const PREFIX='enterprise-knowledge';
const REF=PREFIX+'/1/project/';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KINDS=Object.freeze({brief:'Business brief',brand:'Brand guidance',sop:'Operating procedure',decision:'Decision record'});
const SCOPES=['project','department','agent'];
const FIELDS=['projectId','scope','ownerId','kind','title','body','approved'];
const reservedKnowledge=ref=>typeof ref==='string'&&ref.trimStart().toLowerCase().startsWith(PREFIX);
function knowledgeRef(projectId,kind){
  if(typeof projectId!=='string'||!UUID.test(projectId)||typeof kind!=='string'||!Object.hasOwn(KINDS,kind))return null;
  return REF+projectId+'/'+kind;
}
function parseKnowledge(ref){
  if(typeof ref!=='string'||!ref.startsWith(REF))return null;
  const parts=ref.slice(REF.length).split('/');
  return parts.length===2&&knowledgeRef(parts[0],parts[1])===ref?{projectId:parts[0],kind:parts[1]}:null;
}
function ownerKnowledge(r){
  const info=parseKnowledge(r.source_ref);
  if(!info||r.source!=='user'||!SCOPES.includes(r.scope)||typeof r.owner_id!=='string'||!UUID.test(r.owner_id)||
      r.agent_id!=null||r.task_id!=null||(r.scope==='project'&&r.owner_id!==info.projectId))return null;
  return info;
}
function checkAudience(h,scope,ownerId,projectId){
  if(!SCOPES.includes(scope)||typeof ownerId!=='string'||!UUID.test(ownerId)||!UUID.test(projectId))throw Error('Choose an exact project and a supported audience.');
  h.project(projectId);
  if(scope==='project'){
    if(ownerId!==projectId)throw Error('Project audience must be the selected project.');
  }else if(scope==='agent')h.activeAgent(ownerId);
  else h.department(ownerId);
}
function visibleText(value,limit,oneLine){
  if(typeof value!=='string'||!value.trim()||value.length>limit||/[\p{Cc}\p{Cf}]/u.test(oneLine?value:value.replace(/\r\n|\n/g,'')))
    throw Error('Business knowledge must be bounded visible text.');
}
function createKnowledge(h,input){
  if(!input||typeof input!=='object'||!([Object.prototype,null].includes(Object.getPrototypeOf(input)))||Reflect.ownKeys(input).length!==FIELDS.length||FIELDS.some(k=>!Object.hasOwn(input,k)))throw Error('Invalid business knowledge.');
  if(input.approved!==true)throw Error('Review and explicitly approve storing this business knowledge.');
  const sourceRef=knowledgeRef(input.projectId,input.kind);
  if(!sourceRef)throw Error('Choose a valid project and knowledge type.');
  visibleText(input.title,120,true);visibleText(input.body,8000,false);
  return h.events.transaction(()=>{
    checkAudience(h,input.scope,input.ownerId,input.projectId);
    return h.memory.create({scope:input.scope,ownerId:input.ownerId,title:input.title,body:input.body,source:'user',sourceRef},{ownerKnowledgeApproved:true});
  });
}
// An owner explicitly queues one top-level private reference review. It uses
// the existing task budget and provider, but cannot delegate, execute tools,
// publish an automatic project-memory result or trigger another workflow.
function providerDigest(provider){return createHash('sha256').update(JSON.stringify(provider),'utf8').digest('hex');}
function privateLocalProvider(provider){return ['scripted','ollama','magnitude','openai-compatible'].includes(provider?.kind)&&provider.remote!==true;}
function reviewInput(h,input){
  const fields=['projectId','agentId','goal','approved'];
  if(!input||typeof input!=='object'||!([Object.prototype,null].includes(Object.getPrototypeOf(input)))||Reflect.ownKeys(input).length!==fields.length||fields.some(k=>!Object.hasOwn(input,k))||input.approved!==true)throw Error('Review and explicitly approve a private reference task.');
  if(typeof input.agentId!=='string'||!UUID.test(input.agentId)||typeof input.projectId!=='string'||!UUID.test(input.projectId))throw Error('Choose a valid project and active employee.');
  visibleText(input.goal,1000,false);
  const agent=h.activeAgent(input.agentId),project=h.project(input.projectId);
  if(!privateLocalProvider(agent.provider))throw Error('Private reference reviews currently require a local provider (or labelled scripted mode).');
  return {projectId:project.id,agentId:agent.id,goal:input.goal,projectName:project.name,agentName:agent.name,providerLabel:agent.providerLabel,
    providerHash:providerDigest(agent.provider),departmentId:agent.departmentId??null,employmentVersion:agent.employmentVersion};
}
function createKnowledgeReview(h,input,reviewed){
  const now=reviewInput(h,input);
  if(!reviewed||JSON.stringify(now)!==JSON.stringify(reviewed))throw Error('Private review changed; approve it again.');
  return h.createTask({projectId:now.projectId,agentId:now.agentId,title:'Private knowledge review',goal:now.goal},{privateKnowledgeReview:now});
}
function privateReview(h,taskId){
  const row=h.get("SELECT data FROM events WHERE task_id=? AND type='memory.private-review' LIMIT 1",taskId);
  if(!row)return null;
  try{
    const data=JSON.parse(row.data);
    if(data&&typeof data==='object'&&Object.keys(data).length===4&&UUID.test(data.projectId??'')&&/^[0-9a-f]{64}$/.test(data.providerHash??'')&&
       (data.departmentId===null||UUID.test(data.departmentId??''))&&Number.isSafeInteger(data.employmentVersion)&&data.employmentVersion>=0)return data;
  }catch{/* corrupted review marker must fail closed */}
  return {invalid:true};
}
module.exports={PREFIX,REF,KINDS,reservedKnowledge,knowledgeRef,parseKnowledge,ownerKnowledge,checkAudience,createKnowledge,createKnowledgeReview,reviewInput,providerDigest,privateLocalProvider,privateReview};
