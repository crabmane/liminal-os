'use strict';
// Manual SRT preparation only. No audio, voice, video or model work.
const {redact}=require('./tools');
const {roster,projectFor,projectSnapshot,hash,validateProject,writeNewProjectFile}=require('./project-export');
const FILE='captions.srt',MAX_CUES=100,MAX_BYTES=131072,MAX_MS=86400000;
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function format(ms){
  const hours=Math.floor(ms/3600000),minutes=Math.floor(ms/60000)%60,seconds=Math.floor(ms/1000)%60,millis=ms%1000;
  return [hours,minutes,seconds].map(x=>String(x).padStart(2,'0')).join(':')+','+String(millis).padStart(3,'0');
}
function preview(h,input){
  if(!keys(input,['projectId','cues'])||!Array.isArray(input.cues)||input.cues.length<1||input.cues.length>MAX_CUES)throw Error('Choose a project and 1–100 caption cues.');
  const project=projectFor(h,input.projectId),rows=[];let last=0;
  for(const c of input.cues){
    if(!keys(c,['start','end','text'])||!Number.isSafeInteger(c.start)||!Number.isSafeInteger(c.end)||c.start<last||c.start>=c.end||c.end>MAX_MS||
      typeof c.text!=='string'||c.text.length<1||c.text.length>400||c.text!==c.text.trim()||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>{}]/u.test(c.text)||c.text.includes('-->')||redact(c.text)!==c.text)
      throw Error('Use ordered, non-overlapping whole millisecond ranges within 24 hours, and 1–400 plain single-line characters per cue without credentials or markup.');
    rows.push(c);last=c.end;
  }
  const text=rows.map((c,i)=>Number(i+1)+'\n'+format(c.start)+' --> '+format(c.end)+'\n'+c.text+'\n\n').join('');
  const data=Buffer.from(text,'utf8');
  if(data.length>MAX_BYTES)throw Error('The caption file exceeds 128 KiB.');
  return {...projectSnapshot(h,project),file:FILE,cues:rows.length,text,bytes:data.length,sha256:hash(data)};
}
function save(h,held){return {...writeNewProjectFile(h,held,FILE),cues:held.cues};}
module.exports={roster,preview,validateProject,save};
