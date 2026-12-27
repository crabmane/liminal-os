// Explicit local screenplay treatment preview/export; no media execution.
const FILE='screenplay-draft.txt',RESET='liminal-screenplay-reset',CLEAR='liminal-screenplay-clear';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const int=(v,n,m)=>Number.isSafeInteger(v)&&v>=n&&v<=m;
const metadata=v=>v.file===FILE&&hash(v.sha256)&&hash(v.sourceSha256)&&int(v.sourceBytes,1,131072)&&int(v.bytes,1,131072)&&int(v.scenes,1,50)&&int(v.durationMs,1,86400000);
function validList(v){return exact(v,['worldId','scope','projects','omitted'])&&typeof v.worldId==='string'&&uuid(v.scope)&&typeof v.omitted==='boolean'&&Array.isArray(v.projects)&&v.projects.length<=100&&v.projects.every(p=>exact(p,['id','name'])&&uuid(p.id)&&typeof p.name==='string'&&p.name.length<=120&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(p.name))&&new Set(v.projects.map(p=>p.id)).size===v.projects.length;}
async function validPreview(v,view,id){
 if(!exact(v,['worldId','scope','projectId','file','sourceSha256','sourceBytes','scenes','durationMs','text','bytes','sha256','ticket'])||v.worldId!==view.worldId||v.scope!==view.scope||v.projectId!==id||!uuid(v.ticket)||!metadata(v)||typeof v.text!=='string'||v.text.length>131072||/[\u0000-\u0009\u000b-\u001f\u007f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v.text)||!v.text.startsWith('LIMINAL OS / OWNER-AUTHORED SCREENPLAY TREATMENT\nTITLE: ')||!v.text.includes('\nSOURCE: storyboard.json SHA-256 '+v.sourceSha256+'\n'))return false;
 const bytes=new TextEncoder().encode(v.text);if(bytes.length!==v.bytes)return false;
 const digest=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 return digest===v.sha256;
}
function validSave(v,held){return exact(v,['worldId','scope','projectId','file','sourceSha256','sourceBytes','scenes','durationMs','bytes','sha256'])&&metadata(v)&&Object.keys(v).every(k=>v[k]===held[k]);}
export function screenplayPanel({node,button,text,row,screenplayCall,screenplayCurrent}){
 const section=node('section',null,{'aria-label':'Local screenplay treatment'}),body=node('div');
 let serial=0,obsolete=!screenplayCurrent(),invalidate=null;
 const active=()=>!obsolete&&section.isConnected&&screenplayCurrent();
 const open=button('Open Screenplay Desk',async()=>{
  if(!active())return;
  invalidate?.();const s=++serial;open.disabled=true;body.replaceChildren();
  try{const list=await screenplayCall('harnessScreenplayList');if(s!==serial||!active())return;if(!validList(list))throw Error();mount(list);}
  catch{if(s===serial&&active())body.replaceChildren(text('Screenplay desk unavailable. Review the currently open project world.',true));}
  finally{if(s===serial)open.disabled=obsolete;}
 });
 function reset(permanent){
  if(permanent)obsolete=true;serial++;invalidate?.();open.disabled=obsolete;
  body.replaceChildren(text(obsolete?'Leave and reopen Executive Headquarters to review a new screenplay. No export was authorized by this control.':'Preview cleared. Open the Screenplay Desk again to review the current source.',true));
 }
 section.addEventListener(RESET,()=>reset(true));section.addEventListener(CLEAR,()=>reset(false));
 section.append(node('h3','Media Production Studio · Screenplay treatment'),
  text('Create a plain-text timed treatment using only a selected project’s existing owner-authored storyboard. No invented dialogue or locations, rendered media, canon approval or publication. A separate native approval is required for a new local screenplay-draft.txt; never overwrites.',true),open,body);
 open.disabled=obsolete;
 function mount(v){
  if(!v.projects.length){body.replaceChildren(text('No existing project. Create one from Command Mode first.',true));return;}
  const select=node('select',null,{'aria-label':'Screenplay source project'}),previewArea=node('div'),status=node('div',null,{role:'status','aria-live':'polite'});
  select.append(node('option','Choose a project',{value:'',selected:true}));
  for(const p of v.projects)select.append(node('option',p.name,{value:p.id}));
  let held=null,busy=false,generation=0;
  const current=()=>active()&&body.contains(select);
  const cancel=(x)=>{if(x?.scope===v.scope&&uuid(x.ticket))void Promise.resolve(screenplayCall('harnessScreenplayCancel',v.scope,x.ticket)).catch(()=>{});};
  function sync(){if(!current())return;select.disabled=busy;preview.disabled=busy||!v.projects.some(p=>p.id===select.value);save.disabled=busy||!held;open.disabled=busy;}
  function clear(){generation++;cancel(held);held=null;busy=false;previewArea.replaceChildren();status.replaceChildren();sync();}
  invalidate=clear;
  const preview=button('Preview screenplay treatment',async()=>{
   if(!current()||busy||!v.projects.some(p=>p.id===select.value))return;
   clear();const g=++generation,id=select.value;busy=true;sync();let p=null;
   try{
    p=await screenplayCall('harnessScreenplayPreview',v.scope,{projectId:id});
    if(g!==generation||!current()||select.value!==id){cancel(p);return;}
    const valid=await validPreview(p,v,id);
    if(g!==generation||!current()||select.value!==id){cancel(p);return;}
    if(!valid){cancel(p);throw Error();}
    held=p;status.replaceChildren(text('Selected source storyboard.json · '+p.sourceBytes+' bytes · SHA-256 '+p.sourceSha256),text('Exact new '+p.file+' · '+p.scenes+' scenes · '+p.durationMs+' ms · '+p.bytes+' bytes · SHA-256 '+p.sha256));
    previewArea.replaceChildren(node('pre',p.text,{tabindex:0,'aria-label':'Exact screenplay treatment preview',style:'white-space:pre-wrap;overflow-wrap:anywhere;max-height:24rem;overflow:auto'}));
   }catch{cancel(p);if(g===generation&&current())status.replaceChildren(text('Screenplay source or preview unavailable. Review the selected project.',true));}
   finally{if(g===generation){busy=false;sync();}}
  });
  const save=button('Create new screenplay treatment…',async()=>{
   if(!current()||busy||!held||select.value!==held.projectId)return;
   const g=++generation,p=held;busy=true;sync();
   try{
    const r=await screenplayCall('harnessScreenplaySave',v.scope,p.ticket);
    if(g!==generation||!current())return;
    held=null;previewArea.replaceChildren();
    if(r!==null&&!validSave(r,p))throw Error();
    status.replaceChildren(text(r?'Saved verified '+r.file+' · '+r.bytes+' bytes · SHA-256 '+r.sha256+'. Local project only.':'Screenplay export cancelled. No file created.',true));
   }catch{if(g===generation&&current()){cancel(p);held=null;previewArea.replaceChildren();status.replaceChildren(text('Screenplay export unavailable, changed, or could not be verified. A new empty, partial or complete file may remain after failed write verification. No existing file was overwritten or automatically deleted. Inspect the local project manually; no success recorded.',true));}}
   finally{if(g===generation){busy=false;sync();}}
  },true,true);
  select.addEventListener('change',clear);
  const label=node('label');label.append(node('span','Screenplay source project'),select);
  body.replaceChildren(text((v.omitted?'Project listing limited to 100. ':'')+'Choose the project whose canonical saved storyboard to read. Source and exact output are rechecked after approval.',true),label,row(preview,save),status,previewArea);sync();
 }
 return section;
}
