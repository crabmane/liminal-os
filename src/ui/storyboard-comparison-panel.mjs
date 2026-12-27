// A count/position-only local difference report, independent of export drafts.
const fields=['durationMs','shot','action','sound'],labels={durationMs:'duration',shot:'shot label',action:'action / dialogue',sound:'sound note'};
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const integer=(x,n,m)=>Number.isSafeInteger(x)&&x>=n&&x<=m;
const meta=v=>exact(v,['sha256','bytes','scenes','durationMs'])&&hash(v.sha256)&&integer(v.bytes,1,131072)&&integer(v.scenes,1,50)&&integer(v.durationMs,1,86400000);
export function validStoryboardComparison(v,worldId,scope,input){
 if(!exact(v,['format','worldId','scope','projectId','prior','draft','titleChanged','rows'])||v.format!=='liminal-storyboard-comparison/1'||v.worldId!==worldId||v.scope!==scope||v.projectId!==input.projectId||!meta(v.prior)||!meta(v.draft)||typeof v.titleChanged!=='boolean'||!Array.isArray(v.rows)||v.rows.length!==Math.max(v.prior.scenes,v.draft.scenes)||v.draft.scenes!==input.scenes.length)return false;
 let priorMs=0,draftMs=0;
 for(const [i,r] of v.rows.entries()){
  if(!exact(r,['position','status','fields','priorDurationMs','draftDurationMs'])||r.position!==i+1||!Array.isArray(r.fields)||r.fields.length>4||r.fields.some((f,n)=>!fields.includes(f)||n>0&&fields.indexOf(f)<=fields.indexOf(r.fields[n-1])))return false;
  const a=i<v.prior.scenes,b=i<v.draft.scenes;
  if(a?!integer(r.priorDurationMs,1,86400000):r.priorDurationMs!==null)return false;
  if(b?r.draftDurationMs!==input.scenes[i].durationMs:r.draftDurationMs!==null)return false;
  if(r.status!==(!a?'added-position':!b?'removed-position':r.fields.length?'changed':'unchanged')||(!a||!b)&&r.fields.length||a&&b&&r.fields.includes('durationMs')!==(r.priorDurationMs!==r.draftDurationMs))return false;
  priorMs+=r.priorDurationMs??0;draftMs+=r.draftDurationMs??0;
 }
 if(v.prior.sha256===v.draft.sha256&&(v.titleChanged||v.rows.some(r=>r.status!=='unchanged')||v.prior.bytes!==v.draft.bytes||v.prior.durationMs!==v.draft.durationMs))return false;
 return priorMs===v.prior.durationMs&&draftMs===v.draft.durationMs;
}
export const RESET='liminal-storyboard-comparison-reset',CLEAR='liminal-storyboard-comparison-clear';
export function storyboardComparisonPanel({node,button,text,comparisonCall,comparisonCurrent,view,getInput,editorCurrent}){
 const section=node('section',null,{'aria-label':'Saved storyboard draft comparison'}),output=node('div',null,{role:'status','aria-live':'polite'});
 let turn=0,busy=false,obsolete=!comparisonCurrent();
 const current=()=>!obsolete&&section.isConnected&&editorCurrent()&&comparisonCurrent();
 const compare=button('Compare with saved storyboard',async()=>{
  if(busy||!current())return;
  clear();const serial=++turn;let input;
  try{input=getInput();}catch{output.replaceChildren(text('Enter a valid timed storyboard draft before comparing.',true));return;}
  busy=true;compare.disabled=true;
  try{
   const v=await comparisonCall(view.worldId,view.scope,input);
   if(serial!==turn||!current())return;
   if(!validStoryboardComparison(v,view.worldId,view.scope,input))throw Error();
   output.replaceChildren(node('h4','Saved storyboard vs current unsaved draft'),
    text('Saved · '+v.prior.scenes+' scenes · '+v.prior.durationMs+' ms · '+v.prior.bytes+' bytes · SHA-256 '+v.prior.sha256),
    text('Draft · '+v.draft.scenes+' scenes · '+v.draft.durationMs+' ms · '+v.draft.bytes+' bytes · SHA-256 '+v.draft.sha256),
    text('Title '+(v.titleChanged?'changed':'unchanged')+' · total duration difference '+(v.draft.durationMs-v.prior.durationMs)+' ms.'),
    node('ul',null,{'aria-label':'Scene positions compared'}));
   const list=output.querySelector('ul');
   for(const r of v.rows){
    const status=r.status==='added-position'?'new position':r.status==='removed-position'?'no longer present at that position':r.status==='changed'?'changed '+r.fields.map(f=>labels[f]).join(', '):'unchanged compared fields';
    list.append(node('li','Position '+r.position+' · '+status+' · saved '+(r.priorDurationMs===null?'not present':r.priorDurationMs+' ms')+' · draft '+(r.draftDurationMs===null?'not present':r.draftDurationMs+' ms')));
   }
  }catch{if(serial===turn&&current())output.replaceChildren(text('Saved storyboard comparison unavailable or changed. Review this project and draft.',true));}
  finally{if(serial===turn){busy=false;compare.disabled=obsolete;}}
 });
 function clear(){turn++;busy=false;compare.disabled=obsolete;output.replaceChildren();if(obsolete)output.append(text('Leave and reopen Executive Headquarters before comparing again. Your unsaved storyboard draft has not been saved or changed.',true));}
 section.addEventListener(RESET,()=>{obsolete=true;clear();});section.addEventListener(CLEAR,clear);
 section.append(node('h4','Compare a proposed revision'),text('Read the selected project’s existing storyboard.json and compare it to your current draft by scene position. This is not scene identity, movement detection, saved revision history or an export. No raw saved dialogue, action or sound text is returned. Nothing is written.',true),compare,output);
 if(obsolete)clear();
 return {section,clear};
}
