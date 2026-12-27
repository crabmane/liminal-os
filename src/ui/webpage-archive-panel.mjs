// Owner-only supplied text snapshot. Never fetch, navigate, parse or execute
// a URL or markup. Exact visible bytes require a separate native approval.
const RESET='liminal-webpage-archive-reset',CLEAR='liminal-webpage-archive-clear';
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const count=x=>Number.isSafeInteger(x)&&x>0&&x<=32000;
const sha=async s=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
function validList(v){return exact(v,['worldId','scope','projects','omitted'])&&typeof v.worldId==='string'&&id(v.scope)&&typeof v.omitted==='boolean'&&Array.isArray(v.projects)&&v.projects.length<=100&&new Set(v.projects.map(p=>p?.id)).size===v.projects.length&&v.projects.every(p=>exact(p,['id','name'])&&id(p.id)&&typeof p.name==='string'&&p.name.length<=120);}
async function validPreview(v,view,input){
 return exact(v,['worldId','scope','ticket','projectId','title','url','body','bytes','bodySha256'])&&v.worldId===view.worldId&&v.scope===view.scope&&id(v.ticket)&&v.projectId===input.projectId&&v.title===input.title&&v.url===input.url&&v.body===input.body&&count(v.bytes)&&new TextEncoder().encode(v.body).byteLength===v.bytes&&digest(v.bodySha256)&&await sha(v.body)===v.bodySha256;
}
function validSave(v,p){return exact(v,['worldId','scope','projectId','ticket','memoryId','version','status','bytes','bodySha256'])&&v.worldId===p.worldId&&v.scope===p.scope&&v.projectId===p.projectId&&v.ticket===p.ticket&&id(v.memoryId)&&v.version===1&&v.status==='saved'&&v.bytes===p.bytes&&v.bodySha256===p.bodySha256;}
export function webpageArchivePanel({node,button,row,text,webpageCall,webpageCurrent}){
 const root=node('section',null,{'aria-label':'Offline webpage text archive'}),body=node('div');
 let sequence=0,obsolete=!webpageCurrent(),invalidate=()=>{};
 const current=()=>!obsolete&&root.isConnected&&webpageCurrent();
 const open=button('Open Webpage Archive Desk',async()=>{
  if(!current())return;
  invalidate();const turn=++sequence;open.disabled=true;body.replaceChildren();
  try{const v=await webpageCall('harnessWebpageArchiveProjects');if(turn!==sequence||!current())return;if(!validList(v))throw Error();mount(v);}
  catch{if(turn===sequence&&current())body.replaceChildren(text('Webpage archive unavailable. Reopen the current Memory Archive.',true));}
  finally{if(turn===sequence)open.disabled=obsolete;}
 });
 function reset(permanent){
  if(permanent)obsolete=true;sequence++;invalidate();open.disabled=obsolete;
  body.replaceChildren(text(obsolete?'Reopen Memory Archive to review a new supplied snapshot. Unsaved text was cleared.':'Preview and pasted text cleared. Open the desk again to select a project.',true));
 }
 root.addEventListener(RESET,()=>reset(true));root.addEventListener(CLEAR,()=>reset(false));
 root.append(node('h3','Research Institute · supplied webpage text archive'),
  text('Paste already authorized plain text copied from a webpage and enter its source URL as an unverified label. No website is opened, downloaded or checked. Exact accepted UTF-8 text only, not original HTML/response bytes. Owner-only project archive record; no automatic agent recall, sharing or publication.',true),open,body);
 open.disabled=obsolete;
 function mount(v){
  if(!v.projects.length){body.replaceChildren(text('No current project. Create one first.',true));return;}
  const pick=node('select',null,{'aria-label':'Webpage archive project'}),title=node('input',null,{maxlength:120,'aria-label':'Webpage snapshot title'}),url=node('input',null,{maxlength:220,'aria-label':'Recorded webpage source URL'}),input=node('textarea',null,{maxlength:8000,rows:8,'aria-label':'Pasted webpage plain text'}),output=node('div',null,{role:'status','aria-live':'polite'}),previewArea=node('div');
  pick.append(node('option','Choose a project',{value:'',selected:true}));for(const p of v.projects)pick.append(node('option',p.name,{value:p.id}));
  let held=null,turn=0,busy=false;
  const active=()=>current()&&body.contains(pick);
  const cancel=p=>{if(p?.scope===v.scope&&id(p.ticket))void Promise.resolve(webpageCall('harnessWebpageArchiveCancel',v.scope,p.ticket)).catch(()=>{});};
  const raw=()=>({projectId:pick.value,title:title.value,url:url.value,body:input.value});
  const ready=()=>v.projects.some(p=>p.id===pick.value)&&!!title.value&&!!url.value&&!!input.value;
  function sync(){if(!active())return;pick.disabled=busy;title.disabled=busy;url.disabled=busy;input.disabled=busy;preview.disabled=busy||!ready();save.disabled=busy||!held;open.disabled=busy;}
  function clear(){turn++;cancel(held);held=null;busy=false;const old=previewArea.querySelector('textarea');if(old)old.value='';previewArea.replaceChildren();output.replaceChildren();sync();}
  invalidate=()=>{clear();title.value='';url.value='';input.value='';save.disabled=true;preview.disabled=true;};
  const preview=button('Preview exact webpage text',async()=>{
   if(!active()||busy||!ready())return;
   clear();const mine=++turn,wanted=raw();busy=true;sync();let p=null;
   const same=()=>active()&&mine===turn&&Object.keys(wanted).every(k=>wanted[k]===raw()[k]);
   try{
    p=await webpageCall('harnessWebpageArchivePreview',v.scope,wanted);if(!same()){cancel(p);return;}
    const valid=await validPreview(p,v,wanted);if(!same()){cancel(p);return;}
    if(!valid){cancel(p);throw Error();}
    held=p;output.replaceChildren(text('Recorded URL (not verified): '+p.url),text('Title: '+p.title),text('Exact pasted UTF-8 · '+p.bytes+' bytes · SHA-256 '+p.bodySha256+' · no content retrieved from the URL.'));
    const field=node('textarea',null,{rows:12,readonly:'','aria-label':'Exact webpage archive text preview'});field.value=p.body;previewArea.append(field);
   }catch{cancel(p);if(same())output.replaceChildren(text('Snapshot refused or unavailable. Use a canonical plain-text body and bounded HTTP(S) URL without query, fragment, credentials, encoded ambiguities or recognized sensitive tokens. No text saved.',true));}
   finally{if(mine===turn){busy=false;sync();}}
  });
  const save=button('Save exact webpage snapshot…',async()=>{
   if(!active()||busy||!held)return;
   const p=held,wanted=raw();if(p.projectId!==wanted.projectId||p.title!==wanted.title||p.url!==wanted.url||p.body!==wanted.body){clear();return;}
   const mine=++turn;busy=true;sync();
   try{
    const result=await webpageCall('harnessWebpageArchiveSave',v.scope,p.ticket);
    if(!active()||mine!==turn)return;
    if(result!==null&&!validSave(result,p))throw Error();
    held=null;clear();
    if(result){title.value='';url.value='';input.value='';sync();output.replaceChildren(text('Saved exact local webpage text · memory '+result.memoryId+' · version 1 · '+result.bytes+' bytes · SHA-256 '+result.bodySha256+'. Find it by title in the ordinary Memory Archive. The URL is recorded only, not verified.',true));}
    else output.replaceChildren(text('Snapshot save cancelled. No record created.',true));
   }catch{if(active()&&mine===turn){clear();output.replaceChildren(text('Save refused or unavailable. No success recorded. Review the current Memory Archive before retrying.',true));}}
   finally{if(mine===turn){busy=false;sync();}}
  },true,true);
  for(const field of [pick,title,url,input])field.addEventListener(field===pick?'change':'input',clear);
  const label=(name,field)=>{const x=node('label');x.append(node('span',name),field);return x;};
  body.replaceChildren(text((v.omitted?'Project listing capped at 100. ':'')+'Plain LF text, 8,000 UTF-16 units / 32,000 UTF-8 bytes maximum. No leading/trailing whitespace, hidden controls or recognized secrets; rejected rather than silently changed. Canonical plain HTTP(S) URL, no query/fragment, credentials or encoded forms. Separate native confirmation saves a new record; existing notes remain unchanged.',true),
    label('Project',pick),label('Snapshot title',title),label('Recorded source URL',url),label('Paste authorized webpage text',input),row(preview,save),output,previewArea);
  sync();
 }
 return root;
}
