'use strict';
// One read-only comparison of the selected project's canonical retained
// storyboard against an explicitly authored current draft. No version write.
const {types:{isProxy}}=require('node:util');
const storyboard=require('./storyboard-export');
const {readScenePlan}=require('./storyboard-contact-sheet');
const {projectFor,validateProject}=require('./project-export');
const FORMAT='liminal-storyboard-comparison/1',fail=()=>Error('Storyboard comparison unavailable or changed. Review the current project and draft.');
function record(value,keys){
 if(!value||typeof value!=='object'||isProxy(value)||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw fail();
 const d=Object.getOwnPropertyDescriptors(value);
 if(Reflect.ownKeys(d).length!==keys.length)throw fail();
 const out={};
 for(const k of keys){if(!Object.hasOwn(d,k)||!Object.hasOwn(d[k],'value')||!d[k].enumerable)throw fail();out[k]=d[k].value;}
 return out;
}
function inputFor(raw){
 const v=record(raw,['projectId','title','scenes']),a=v.scenes;
 if(typeof v.projectId!=='string'||typeof v.title!=='string'||v.title.length>120||!a||isProxy(a)||!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype||a.length<1||a.length>50)throw fail();
 const d=Object.getOwnPropertyDescriptors(a);if(Reflect.ownKeys(d).length!==a.length+1)throw fail();
 const scenes=[];
 for(let i=0;i<a.length;i++){
  if(!Object.hasOwn(d,i)||!Object.hasOwn(d[i],'value')||!d[i].enumerable)throw fail();
  const x=record(d[i].value,['durationMs','shot','action','sound']);
  if(!Number.isSafeInteger(x.durationMs)||x.durationMs<1||typeof x.shot!=='string'||x.shot.length>120||typeof x.action!=='string'||x.action.length>600||typeof x.sound!=='string'||x.sound.length>240)throw fail();
  scenes.push(x);
 }
 return {projectId:v.projectId,title:v.title,scenes};
}
const sameSource=(a,b)=>a.sha256===b.sha256&&a.bytes===b.bytes&&a.text===b.text&&JSON.stringify(a.identity)===JSON.stringify(b.identity);
function compare(h,raw,current){
 try{
  const input=inputFor(raw);current();
  const draft=storyboard.preview(h,input),p=projectFor(h,input.projectId),prior=readScenePlan(h,p),next=JSON.parse(draft.text);
  const fields=['durationMs','shot','action','sound'],rows=[];
  for(let i=0;i<Math.max(prior.plan.scenes.length,next.scenes.length);i++){
   const a=prior.plan.scenes[i],b=next.scenes[i];
   rows.push({position:i+1,status:!a?'added-position':!b?'removed-position':fields.some(k=>a[k]!==b[k])?'changed':'unchanged',fields:a&&b?fields.filter(k=>a[k]!==b[k]):[],priorDurationMs:a?.durationMs??null,draftDurationMs:b?.durationMs??null});
  }
  // Verify the same project/workspace and canonical source identity/content a
  // second time; refuse if a changed or substituted file is observable.
  current();validateProject(h,draft);
  const fresh=readScenePlan(h,projectFor(h,input.projectId));
  if(!sameSource(prior.source,fresh.source))throw fail();
  current();validateProject(h,draft);
  return {format:FORMAT,projectId:draft.projectId,prior:{sha256:prior.source.sha256,bytes:prior.source.bytes,scenes:prior.plan.scenes.length,durationMs:prior.plan.durationMs},draft:{sha256:draft.sha256,bytes:draft.bytes,scenes:next.scenes.length,durationMs:next.durationMs},titleChanged:prior.plan.title!==next.title,rows};
 }catch{throw fail();}
}
module.exports={compare,inputFor,FORMAT};
