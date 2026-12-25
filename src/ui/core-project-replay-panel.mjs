// Manual bounded project replay, no live subscription or execution.
const FORMAT='liminal-core-project-state-replay/1';
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const states=['queued','running','approval','waiting','done','failed','cancelled'];
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const date=x=>{try{return typeof x==='string'&&new Date(x).toISOString()===x;}catch{return false;}};
export function coreProjectReplayPanel({call,node,button,row,text,isCurrent}){
 const root=node('section',null,{'aria-label':'CORE project state replay'}),body=node('div'),out=node('div',null,{role:'status','aria-live':'polite'});
 let busy=false,turn=0;
 const active=()=>root.isConnected&&isCurrent();
 const load=button('Choose project replay',async()=>{
  if(!active()||busy)return;busy=true;load.disabled=true;const n=++turn;body.replaceChildren();out.replaceChildren();
  try{
   const scope=await call('harnessArchivistMemoryScopes');
   if(!active()||n!==turn)return;
   if(typeof scope?.worldId!=='string'||!id(scope.scope)||!Array.isArray(scope.projects)||scope.projects.length>100||
      scope.projects.some(p=>!exact(p,['id','name'])||!id(p.id)||typeof p.name!=='string'||p.name.length>120||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(p.name)))throw Error();
   if(!scope.projects.length){out.append(text('No listed projects in this opened world.'));return;}
   const pick=node('select',null,{'aria-label':'Project for CORE event replay'});pick.append(node('option','Choose a project',{value:''}));
   for(const p of scope.projects)pick.append(node('option',p.name,{value:p.id}));
   let cursor=null,after=0,through=null;
   const invalidate=()=>{cursor=null;after=0;through=null;out.replaceChildren();};
   function sync(){start.disabled=busy||!pick.value;more.disabled=busy||!cursor;load.disabled=busy;}
   async function read(first){
    if(!active()||busy||!scope.projects.some(p=>p.id===pick.value)||!first&&!cursor)return;
    if(first)invalidate();const projectId=pick.value,mine=++turn,oldAfter=after,oldThrough=through,used=cursor;
    cursor=null;out.replaceChildren();busy=true;sync();
    try{
     const v=await call(first?'harnessCoreReplayBegin':'harnessCoreReplayNext',scope.worldId,scope.scope,first?projectId:used);
     if(!active()||mine!==turn||pick.value!==projectId)return;
     if(!exact(v,['format','worldId','scope','projectId','through','after','events','skipped','cursor','truncated'])||v.format!==FORMAT||v.worldId!==scope.worldId||v.scope!==scope.scope||v.projectId!==projectId||
        !int(v.through)||!int(v.after)||v.after<oldAfter||v.after>v.through||(!first&&v.through!==oldThrough)||!Array.isArray(v.events)||v.events.length>25||!int(v.skipped)||v.skipped+v.events.length>25||
        !(v.cursor===null||id(v.cursor))||v.cursor!==null&&(v.after===oldAfter||v.cursor===used)||typeof v.truncated!=='boolean'||v.truncated&&v.cursor!==null)throw Error();
     let prior=oldAfter;for(const e of v.events){if(!exact(e,['id','taskId','at','state'])||!int(e.id)||e.id<=prior||e.id>v.after||!id(e.taskId)||!date(e.at)||!states.includes(e.state))throw Error();prior=e.id;}
     const current=await call('harnessArchivistScope');
     if(!active()||mine!==turn||pick.value!==projectId)return;
     if(current?.worldId!==scope.worldId||current.scope!==scope.scope)throw Error();
     const list=node('ol');for(const e of v.events)list.append(node('li','#'+e.id+' · Task '+e.taskId+' · '+e.at+' · '+e.state));
     after=v.after;through=v.through;cursor=v.cursor;
     out.replaceChildren(node('h4','Recorded state receipts · through #'+through),text('Scanned through #'+after+'; '+v.skipped+' invalid row(s) omitted on this page. '+(v.truncated?'Replay page cap reached.':cursor?'More bounded records available.':'No further records returned.'),true),
       v.events.length?list:text('No valid state receipts on this page.'),text('Current task links only; receipt states are historical records, not live work, proof of completion or authorization.',true));
    }catch{if(active()&&mine===turn){invalidate();out.append(text('Replay unavailable or changed. Start again for the selected project.',true));}}
    finally{busy=false;sync();}
   }
   const start=button('Start finite state replay',()=>read(true)),more=button('Next state receipt page',()=>read(false));
   pick.addEventListener('change',()=>{turn++;invalidate();sync();});
   body.replaceChildren(row(pick,start,more));busy=false;sync();
  }catch{if(active()&&n===turn)out.append(text('Project replay selection unavailable.',true));}
  finally{busy=false;load.disabled=false;}
 });
 root.append(node('h3','CORE · Project event replay'),text('Review finite stored task.state receipts in increasing event-ID order. Explicit project and manual pages only. No live playback, task text, model data, execution or modification.',true),row(load),body,out);
 return root;
}
