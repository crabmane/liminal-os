'use strict';
// Owner-reviewed feedback is attributed, versioned Memory data. It neither
// changes agent prompts/permissions nor fine-tunes a model.
const {feedbackRef,feedbackProject,ownerFeedback,FEEDBACK_GENERAL,FEEDBACK_PROJECT_PREFIX}=require('./memory');
const FIELDS=['agentId','projectId','title','body','approved'];
const options=['agentId','projectId','limit','offset'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const isObject=x=>x!==null&&typeof x==='object'&&
  (Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
function active(h,id) {
  if(typeof id!=='string'||!uuid.test(id))throw Error('Choose a valid employee.');
  return h.activeAgent(id);
}
function checkedProject(h,id) {
  const ref=feedbackRef(id);
  if(ref===null)throw Error('Choose a valid project or explicitly select general feedback.');
  if(id!==null)h.project(id);
  return ref;
}
function text(value,limit,oneLine) {
  if(typeof value!=='string'||!value.trim()||value.length>limit||
      /[\p{Cc}\p{Cf}]/u.test(oneLine?value:value.replace(/\r\n|\n/g,'')))
    throw Error('Coaching text must be bounded visible text.');
}
function createFeedback(h,input) {
  if(!isObject(input)||Reflect.ownKeys(input).length!==FIELDS.length||
      FIELDS.some(k=>!Object.hasOwn(input,k)))throw Error('Invalid coaching feedback.');
  if(input.approved!==true)throw Error('Review and explicitly approve this coaching feedback.');
  active(h,input.agentId);
  const sourceRef=checkedProject(h,input.projectId);
  text(input.title,120,true);text(input.body,8000,false);
  return {...h.memory.create({scope:'agent',ownerId:input.agentId,title:input.title,body:input.body,
    source:'user',sourceRef},{ownerFeedbackApproved:true}),projectId:input.projectId};
}
function listFeedback(h,input) {
  if(!isObject(input)||Reflect.ownKeys(input).some(k=>!options.includes(k))||!Object.hasOwn(input,'agentId'))
    throw Error('Invalid coaching list.');
  const agent=active(h,input.agentId);
  const specific=Object.hasOwn(input,'projectId');
  const ref=specific?checkedProject(h,input.projectId):null;
  const limit=input.limit===undefined?50:input.limit, offset=input.offset===undefined?0:input.offset;
  if(!Number.isSafeInteger(limit)||limit<1||limit>200||!Number.isSafeInteger(offset)||offset<0||offset>10000)
    throw Error('Invalid coaching page.');
  // Select only exact authorized markers; malformed and imported rows never
  // appear as coaching even if imported owner names match.
  const rows=h.all(`SELECT id,scope,owner_id,source,source_ref,agent_id,task_id FROM memories WHERE scope='agent' AND source='user' AND owner_id=?
    AND agent_id IS NULL AND task_id IS NULL
    AND (source_ref=? OR substr(source_ref,1,length(?))=?) ORDER BY updated_at DESC,n DESC`,
  agent.id,FEEDBACK_GENERAL,FEEDBACK_PROJECT_PREFIX,FEEDBACK_PROJECT_PREFIX);
  const selected=rows.filter(r=>ownerFeedback(r)&&(!specific||r.source_ref===ref));
  return {memories:selected.slice(offset,offset+limit).map(r=>({...h.memory.get(r.id),projectId:feedbackProject(r.source_ref)})),total:selected.length};
}
module.exports={createFeedback,listFeedback};
