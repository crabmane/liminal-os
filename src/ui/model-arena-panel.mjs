// Offline retained-answer arena. No model calls or execution controls.
const FORMAT='liminal-model-answer-arena/1',HASH=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const id=v=>typeof v==='string'&&v.length===36&&UUID.test(v),hash=v=>typeof v==='string'&&v.length===64&&HASH.test(v);
const count=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max&&!Object.is(v,-0);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const label=(v,n)=>typeof v==='string'&&v.trim()&&new TextEncoder().encode(v).length<=n&&!/[\p{Cs}\p{Cf}\p{Cc}\p{Zl}\p{Zp}]/u.test(v);
const model=v=>typeof v==='string'&&v.length<=120&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*(?![\s\S])/.test(v)&&!v.includes(':/')&&!v.split('/').includes('..');
const providers=['scripted','ollama','openai-compatible','magnitude','claude-code'];
const fields=['taskId','agentId','agentName','title','challengeDigest','resultDigest','resultBytes','provider','model','scripted','usage','finishedAt','revision'];
function validRow(v){
 return exact(v,fields)&&id(v.taskId)&&id(v.agentId)&&label(v.agentName,160)&&label(v.title,320)&&hash(v.challengeDigest)&&hash(v.resultDigest)&&count(v.resultBytes,8192)&&v.resultBytes>0&&
 providers.includes(v.provider)&&typeof v.scripted==='boolean'&&v.scripted===(v.provider==='scripted')&&(v.scripted?v.model===null:model(v.model))&&
 exact(v.usage,['input','output','estimated','stepMs'])&&[v.usage.input,v.usage.output,v.usage.stepMs].every(n=>count(n))&&typeof v.usage.estimated==='boolean'&&
 (!v.scripted||v.usage.input===0&&v.usage.output===0&&!v.usage.estimated)&&count(v.finishedAt)&&hash(v.revision);
}
const sameRow=(a,b)=>fields.every(k=>k==='usage'?['input','output','estimated','stepMs'].every(x=>a.usage[x]===b.usage[x]):a[k]===b[k]);
const projectRow=v=>exact(v,['projectId','name'])&&id(v.projectId)&&label(v.name,320);
const textValue=v=>typeof v==='string'&&v.length<=8192&&v.trim()&&new TextEncoder().encode(v).length<=8192&&!/[\p{Cs}\p{Cf}\x00-\x08\x0b-\x1f\x7f-\x9f\p{Zl}\p{Zp}]/u.test(v);
async function digest(v){const b=new TextEncoder().encode(v);return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',b))].map(n=>n.toString(16).padStart(2,'0')).join('');}
export function modelArenaPanel({call,node,button,row,text,box,worldId,modelLabCurrent}){
 const host=node('section',null,{'aria-label':'Retained answer comparison arena'}),body=node('div'),report=node('div',null,{'aria-label':'Retained answer comparison result',role:'status','aria-live':'polite'});
 let epoch=0,taskRows=[],choices=[],project=null,expected=null,flight=null;
 const current=()=>host.isConnected&&modelLabCurrent();
 function invalidate(){epoch++;taskRows=[];choices=[];project=null;if(expected)expected.value='';expected=null;body.replaceChildren();report.replaceChildren();flight=null;}
 function clearResult(){epoch++;report.replaceChildren();}
 host.addEventListener('liminal-model-arena-close',invalidate);
 const open=button('Open retained answer arena',async()=>{
  if(!current()||flight||!open.isConnected)return;invalidate();const lease={};flight=lease;const token=epoch;
  try{
   const r=await call('harnessModelArena',worldId,{operation:'projects'});
   if(!current()||token!==epoch)return;
   if(!exact(r,['format','operation','projects','omitted','worldId'])||r.format!==FORMAT||r.operation!=='projects'||r.worldId!==worldId||typeof r.omitted!=='boolean'||!Array.isArray(r.projects)||r.projects.length>100||!r.projects.every(projectRow)||new Set(r.projects.map(p=>p.projectId)).size!==r.projects.length)throw Error();
   if(!r.projects.length){body.append(text('No current Harness projects. Create a project and complete comparable tasks in Command Mode.',true));return;}
   const pick=node('select',null,{'aria-label':'Arena Harness project'});
   pick.append(node('option','Choose a project',{value:'',selected:true}));
   for(const p of r.projects)pick.append(node('option',p.name,{value:p.projectId}));
   const load=button('Load retained answers',async()=>{
    if(!current()||!pick.isConnected||!load.isConnected||!r.projects.some(p=>p.projectId===pick.value)||flight)return;
    clearResult();taskRows=[];choices=[];project=pick.value;if(expected)expected.value='';expected=null;list.replaceChildren();
    const p=project,t=epoch,lease={};flight=lease;
    try{
     const v=await call('harnessModelArena',worldId,{operation:'list',projectId:p});
     if(!current()||t!==epoch||pick.value!==p||project!==p)return;
     if(!exact(v,['format','operation','projectId','rows','unavailable','omitted','worldId'])||v.format!==FORMAT||v.operation!=='list'||v.worldId!==worldId||v.projectId!==p||
      !Array.isArray(v.rows)||v.rows.length>20||!v.rows.every(validRow)||new Set(v.rows.map(x=>x.taskId)).size!==v.rows.length||!count(v.unavailable,20)||v.rows.length+v.unavailable>20||typeof v.omitted!=='boolean')throw Error();
     taskRows=v.rows;
     list.append(text('Latest 20 completed root tasks in the latest 10,000 task row IDs only. '+v.rows.length+' comparable-candidate records; '+v.unavailable+' unavailable'+(v.omitted?' · older tasks omitted':'')+'. Same exact title and goal required; same goal is not an identical model prompt.',true));
     for(const a of taskRows){
      const check=node('input',null,{type:'checkbox','aria-label':'Arena answer '+a.taskId});
      check.addEventListener('change',()=>{if(current()&&check.isConnected&&choices.some(c=>c.check===check))clearResult();});
      const l=node('label');l.append(check,node('span',a.title+' · '+a.agentName+' · '+(a.scripted?'scripted (not AI)':a.provider+' / '+a.model)+' · task '+a.taskId));
      list.append(box(l,text('Challenge SHA-256 '+a.challengeDigest,true)));
      choices.push({a,check});
     }
     if(!taskRows.length)return;
     const field=node('textarea',null,{'aria-label':'Independent expected answer',maxlength:8192,rows:4});
     expected=field;
     field.addEventListener('input',()=>{if(current()&&field.isConnected&&expected===field)clearResult();});
     const compare=button('Compare retained answers',async()=>{
      if(!current()||!compare.isConnected||expected!==field||!field.isConnected||flight||project!==p||pick.value!==p)return;
      clearResult();
      const selected=choices.filter(c=>c.check.checked).map(c=>c.a),value=field.value;
      if(selected.length<2||selected.length>4||new Set(selected.map(a=>a.agentId)).size!==selected.length||
       selected.some(a=>a.challengeDigest!==selected[0]?.challengeDigest)||!textValue(value)){report.append(text('Choose 2–4 distinct employees’ recorded answers to the same challenge and enter an independent expected answer.',true));return;}
      const t=epoch;
      const same=()=>current()&&t===epoch&&expected===field&&field.isConnected&&field.value===value&&project===p&&pick.value===p&&
       choices.filter(c=>c.check.checked).map(c=>c.a.taskId).join()===selected.map(a=>a.taskId).join();
      const lease={};flight=lease;compare.disabled=true;
      try{
       const expectedDigest=await digest(value),expectedBytes=new TextEncoder().encode(value).length;
       if(!same())return;
       const v=await call('harnessModelArena',worldId,{operation:'compare',projectId:p,candidates:selected.map(({taskId,agentId,revision})=>({taskId,agentId,revision})),expected:value});
       if(!same())return;
       if(!exact(v,['format','operation','projectId','expectedDigest','expectedBytes','rows','executionAuthorized','worldId'])||v.format!==FORMAT||v.operation!=='compare'||v.worldId!==worldId||v.projectId!==p||
        v.expectedDigest!==expectedDigest||v.expectedBytes!==expectedBytes||v.executionAuthorized!==false||!Array.isArray(v.rows)||v.rows.length!==selected.length||
        !v.rows.every((r,i)=>{if(!exact(r,[...fields,'matches'])||typeof r.matches!=='boolean')return false;const {matches,...meta}=r;return validRow(meta)&&sameRow(meta,selected[i])&&matches===(meta.resultDigest===expectedDigest&&meta.resultBytes===expectedBytes);}))throw Error();
       report.replaceChildren(node('h4','Retained answer comparison · exact text only'),text('Expected SHA-256 '+expectedDigest,true),
        ...v.rows.map(r=>box(node('strong',r.agentName+' · '+(r.matches?'Exact match':'Different answer')),text(r.scripted?'Scripted, not AI':r.provider+' / '+r.model),text(r.resultBytes+' bytes · SHA-256 '+r.resultDigest,true),
         text(r.scripted?'No model usage.':(r.usage.estimated?'Estimated':'Reported')+' input '+r.usage.input+' / output '+r.usage.output+' tokens · '+r.usage.stepMs+' recorded step ms.',true))),
        text('Exact equality against the answer you entered, not quality, a controlled benchmark, a model ranking or execution approval. No new inference, charges or changes.',true));
      }catch{if(same())report.replaceChildren(text('Retained answer comparison unavailable or changed. Reload the arena.',true));}
      finally{if(flight===lease){flight=null;compare.disabled=false;}}
     });
     list.append(text('Expected answer is independent, exact, session-only plain text. Do not enter secrets. Whitespace matters. No answer bodies are displayed here.',true),field,compare);
    }catch{if(current()&&t===epoch)list.replaceChildren(text('Retained answers unavailable. Reload the arena.',true));}
    finally{if(flight===lease)flight=null;}
   });
   const list=node('div');pick.addEventListener('change',()=>{if(!current()||!pick.isConnected)return;clearResult();project=null;taskRows=[];choices=[];if(expected)expected.value='';expected=null;list.replaceChildren();flight=null;});
   body.append(pick,load,list,text(r.omitted?'Only the first 100 projects are listed.':'',true));
  }catch{if(current()&&token===epoch)report.replaceChildren(text('Retained answer arena unavailable. Reopen Executive HQ.',true));}
  finally{if(flight===lease)flight=null;}
 });
 host.append(node('h4','Retained answer comparison arena'),text('Review existing completed answers without running models. Only one-turn no-tool records with exact retained evidence can enter; no hidden prompt or answer text is loaded into this panel.',true),open,body,report);
 return host;
}
