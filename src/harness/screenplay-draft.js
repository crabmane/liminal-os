'use strict';
// Deterministic local screenplay treatment from the selected retained owner
// storyboard only. No invented dialogue, locations, authorship or media.
const {types:{isProxy}}=require('node:util');
const {readScenePlan}=require('./storyboard-contact-sheet');
const {roster,projectFor,projectSnapshot,validateProject,hash,writeNewProjectFile}=require('./project-export');
const FILE='screenplay-draft.txt',changed=()=>Error('Screenplay source or project changed. Preview again.');
function selection(v){
 if(!v||typeof v!=='object'||isProxy(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw changed();
 const d=Object.getOwnPropertyDescriptors(v);
 if(Reflect.ownKeys(d).length!==1||!Object.hasOwn(d,'projectId')||!Object.hasOwn(d.projectId,'value')||!d.projectId.enumerable||typeof d.projectId.value!=='string')throw changed();
 return d.projectId.value;
}
function render(plan,sourceHash){
 const lines=['LIMINAL OS / OWNER-AUTHORED SCREENPLAY TREATMENT','TITLE: '+plan.title,'SOURCE: storyboard.json SHA-256 '+sourceHash,
  'DRAFT / NOT APPROVED CANON / NO FOOTAGE OR NEW DIALOGUE','TIMING: '+plan.durationMs+' ms across '+plan.scenes.length+' scenes',''];
 for(const s of plan.scenes)lines.push('SCENE '+String(s.number).padStart(2,'0')+' / '+s.startMs+'–'+s.endMs+' ms ('+s.durationMs+' ms)','SHOT: '+s.shot,'ACTION / DIALOGUE (AS AUTHORED): '+s.action,'SOUND NOTE (AS AUTHORED): '+(s.sound||'(not specified)'), '');
 return lines.join('\n');
}
function preview(h,input,guard){
 const projectId=selection(input);guard();const p=projectFor(h,projectId),snapshot=projectSnapshot(h,p);
 const {source,plan}=readScenePlan(h,p),text=render(plan,source.sha256),bytes=Buffer.from(text,'utf8');
 if(!bytes.length||bytes.length>131072)throw Error('Screenplay treatment exceeds 128 KiB.');
 guard();validateProject(h,snapshot);
 const held={...snapshot,file:FILE,sourceSha256:source.sha256,sourceBytes:source.bytes,sourceIdentity:source.identity,scenes:plan.scenes.length,durationMs:plan.durationMs,text,bytes:bytes.length,sha256:hash(bytes)};
 recheck(h,held,guard);return held;
}
function recheck(h,held,guard){
 guard();const p=validateProject(h,held),{source,plan}=readScenePlan(h,p);
 if(source.sha256!==held.sourceSha256||source.bytes!==held.sourceBytes||JSON.stringify(source.identity)!==JSON.stringify(held.sourceIdentity)||plan.scenes.length!==held.scenes||plan.durationMs!==held.durationMs||render(plan,source.sha256)!==held.text)throw changed();
 guard();validateProject(h,held);
}
function save(h,held,guard){
 recheck(h,held,guard);
 return {...writeNewProjectFile(h,held,FILE,()=>recheck(h,held,guard)),sourceSha256:held.sourceSha256,sourceBytes:held.sourceBytes,scenes:held.scenes,durationMs:held.durationMs};
}
module.exports={roster,preview,recheck,save,selection,FILE};
