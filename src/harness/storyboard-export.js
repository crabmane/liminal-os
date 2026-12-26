'use strict';
// Owner-authored planning document only. No rendering, canon mutation or inference.
const {redact}=require('./tools');
const {roster,projectFor,projectSnapshot,hash,validateProject,writeNewProjectFile}=require('./project-export');
const FILE='storyboard.json',MAX_SCENES=50,MAX_BYTES=131072,MAX_MS=86400000;
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const clean=(s,max,min=1)=>typeof s==='string'&&s.length>=min&&s.length<=max&&s===s.trim()&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>{}]/u.test(s)&&redact(s)===s;
function preview(h,input){
  if(!keys(input,['projectId','title','scenes'])||!clean(input.title,120)||!Array.isArray(input.scenes)||input.scenes.length<1||input.scenes.length>MAX_SCENES)throw Error('Choose a project, plain episode title and 1–50 storyboard scenes.');
  const project=projectFor(h,input.projectId),scenes=[];let durationMs=0;
  for(const s of input.scenes){
    if(!keys(s,['durationMs','shot','action','sound'])||!Number.isSafeInteger(s.durationMs)||s.durationMs<1||s.durationMs>MAX_MS-durationMs||!clean(s.shot,120)||!clean(s.action,600)||!clean(s.sound,240,0))throw Error('Use positive whole millisecond durations totaling at most 24 hours, a shot label, action and optional sound note. Plain single-line text only, without credentials or markup.');
    const startMs=durationMs;durationMs+=s.durationMs;
    scenes.push({number:scenes.length+1,startMs,endMs:durationMs,durationMs:s.durationMs,shot:s.shot,action:s.action,sound:s.sound});
  }
  const text=JSON.stringify({schema:'liminal-storyboard/1',kind:'owner-authored-planning-draft',title:input.title,durationMs,scenes},null,2)+'\n';
  const data=Buffer.from(text,'utf8');
  if(data.length>MAX_BYTES)throw Error('The storyboard exceeds 128 KiB.');
  return {...projectSnapshot(h,project),file:FILE,scenes:scenes.length,durationMs,text,bytes:data.length,sha256:hash(data)};
}
function save(h,held){return {...writeNewProjectFile(h,held,FILE),scenes:held.scenes,durationMs:held.durationMs};}
module.exports={roster,preview,validateProject,save};
