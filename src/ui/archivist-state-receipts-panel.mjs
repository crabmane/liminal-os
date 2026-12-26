// Selected project only; literal status and evidence IDs, not raw events.
const states=['queued','running','approval','waiting','done','failed','cancelled'];
const id=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const label=x=>typeof x==='string'&&x.length<=120&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(x);
function date(x){if(x===null)return true;try{return typeof x==='string'&&new Date(x).toISOString()===x;}catch{return false;}}
function project(x){return exact(x,['id','name'])&&id(x.id)&&label(x.name);}
function task(x){
 if(!exact(x,['id','title','state','lastRecordedUpdate','receipt','classification'])||!id(x.id)||!label(x.title)||!(x.state===null||states.includes(x.state))||!date(x.lastRecordedUpdate))return false;
 if(x.receipt===null)return ['no-state-receipt','invalid-receipt'].includes(x.classification);
 return exact(x.receipt,['id','at','state'])&&Number.isSafeInteger(x.receipt.id)&&x.receipt.id>0&&x.receipt.at!==null&&date(x.receipt.at)&&states.includes(x.receipt.state)&&x.classification===(x.state===null?'row-state-unavailable':x.state===x.receipt.state?'states-agree':'states-differ');
}
export function archivistStateReceiptsPanel({call,node,button,row,text,isCurrent}){
 const root=node('section',null,{'aria-label':'Archivist project state receipts'}),body=node('div'),output=node('div',null,{role:'status','aria-live':'polite'});
 let busy=false,turn=0;
 const active=()=>root.isConnected&&isCurrent();
 const load=button('Choose project state receipts',async()=>{
  if(busy||!active())return;busy=true;load.disabled=true;const n=++turn;body.replaceChildren();output.replaceChildren();
  try{
   const scope=await call('harnessArchivistMemoryScopes');
   if(!active()||n!==turn)return;
   if(typeof scope?.worldId!=='string'||typeof scope.scope!=='string'||!Array.isArray(scope.projects)||scope.projects.length>100||scope.projects.some(p=>!project(p)))throw Error();
   if(!scope.projects.length){output.append(text('No listed projects in this opened world.'));return;}
   const pick=node('select',null,{'aria-label':'Project for state receipt comparison'});
   pick.append(node('option','Choose a project',{value:''}));
   for(const p of scope.projects)pick.append(node('option',p.name,{value:p.id}));
   const read=button('Compare stored states and receipts',async()=>{
    if(busy||!active()||!scope.projects.some(p=>p.id===pick.value))return;
    const selected=pick.value;nothing();const mine=++turn;busy=true;load.disabled=read.disabled=true;
    try{
     const r=await call('harnessArchivistStateReceipts',scope.worldId,scope.scope,selected);
     if(!active()||mine!==turn||pick.value!==selected)return;
     if(!exact(r,['worldId','scope','project','tasks','capped','invalidRows'])||r.worldId!==scope.worldId||r.scope!==scope.scope||!project(r.project)||r.project.id!==selected||!Array.isArray(r.tasks)||r.tasks.length>50||r.tasks.some(x=>!task(x))||typeof r.capped!=='boolean'||!Number.isInteger(r.invalidRows)||r.invalidRows<0||r.invalidRows>50)throw Error();
     const fresh=await call('harnessArchivistScope');
     if(!active()||mine!==turn||pick.value!==selected)return;
     if(fresh?.worldId!==r.worldId||fresh.scope!==r.scope)throw Error();
     const list=node('ul');
     const labels={'states-agree':'Recorded states agree','states-differ':'Recorded states differ','row-state-unavailable':'Stored row state unavailable','no-state-receipt':'No task.state receipt returned','invalid-receipt':'Latest receipt invalid'};
     for(const t of r.tasks)list.append(node('li',t.title+' · Task '+t.id+' · '+labels[t.classification]+' · Stored state: '+(t.state??'unavailable')+' · Updated: '+(t.lastRecordedUpdate??'unavailable')+(t.receipt?' · Receipt #'+t.receipt.id+' · '+t.receipt.at+' · '+t.receipt.state:'')));
     output.replaceChildren(node('h4','Project '+r.project.name+' · '+r.project.id),text('Historical record comparison only. Agreement is not proof of execution, completion, readiness, or correctness. A missing/different receipt is not a recommendation to retry or edit.',true),
       text((r.capped?'First 50 task IDs only; more records exist. ':'No additional task rows returned. ')+r.invalidRows+' malformed task identity row(s) omitted.',true),r.tasks.length?list:text('No task rows in this bounded view.'));
    }catch{if(active()&&mine===turn)output.replaceChildren(text('State receipt comparison unavailable. No evidence established.',true));}
    finally{busy=false;load.disabled=false;read.disabled=!pick.value;}
   });read.disabled=true;
   const nothing=()=>output.replaceChildren();
   pick.addEventListener('change',()=>{++turn;nothing();read.disabled=busy||!pick.value;});
   body.replaceChildren(row(pick,read));
  }catch{if(active()&&n===turn)output.replaceChildren(text('Project selection unavailable. No evidence established.',true));}
  finally{busy=false;load.disabled=false;}
 });
 root.append(node('h3','Archivist · Project state receipts'),text('Compare each selected project task’s stored state with its latest canonical task.state receipt. Only current task links, fixed outcomes and evidence IDs; no goals, results, reason text, memory, or automatic actions.',true),row(load),body,output);
 return root;
}
