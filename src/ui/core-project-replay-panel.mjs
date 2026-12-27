// Manual bounded project replay, no live subscription or execution.
const FORMAT='liminal-core-project-state-replay/1';
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const states=['queued','running','approval','waiting','done','failed','cancelled'];
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const date=x=>{try{return typeof x==='string'&&new Date(x).toISOString()===x;}catch{return false;}};
export function coreProjectReplayPanel({call,node,button,row,text,isCurrent}){
 const root=node('section',null,{'aria-label':'CORE project state replay'}),body=node('div'),out=node('div',null,{role:'status','aria-live':'polite'});
 let busy=false,turn=0,pickerGeneration=0;
 const active=()=>root.isConnected&&isCurrent();
 const load=button('Choose project replay',async()=>{
  if(!active()||busy)return;busy=true;load.disabled=true;const n=++turn,generation=++pickerGeneration;body.replaceChildren();out.replaceChildren();
  try{
   const scope=await call('harnessArchivistMemoryScopes');
   if(!active()||n!==turn||generation!==pickerGeneration)return;
   if(typeof scope?.worldId!=='string'||!id(scope.scope)||!Array.isArray(scope.projects)||scope.projects.length>100||
      scope.projects.some(p=>!exact(p,['id','name'])||!id(p.id)||typeof p.name!=='string'||p.name.length>120||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(p.name)))throw Error();
   if(!scope.projects.length){out.append(text('No listed projects in this opened world.'));return;}
   const pick=node('select',null,{'aria-label':'Project for CORE event replay'});pick.append(node('option','Choose a project',{value:''}));
   for(const p of scope.projects)pick.append(node('option',p.name,{value:p.id}));
   const day=node('input',null,{type:'date','aria-label':'UTC date for Time Bureau',min:'1970-01-01',max:'9999-12-31'});
   const validDay=()=>{try{return day.validity?.badInput!==true&&day.validity?.valid!==false&&(!day.value||(/^\d{4}-\d{2}-\d{2}$/.test(day.value)&&Date.parse(day.value+'T00:00:00.000Z')>=0&&new Date(day.value+'T00:00:00.000Z').toISOString().slice(0,10)===day.value));}catch{return false;}};
   let cursor=null,after=0,through=null,cursorProject=null,cursorDay=null;
   // A reload replaces this picker even when the Archive itself remains mounted.
   // Never let detached buttons or date/project controls issue a read or repaint.
   const ownsPicker=()=>active()&&generation===pickerGeneration&&body.contains(pick)&&body.contains(day)&&body.contains(start)&&body.contains(more);
   const canPage=()=>!!cursor&&validDay()&&cursorProject===pick.value&&cursorDay===(day.value||'');
   const invalidate=()=>{cursor=null;after=0;through=null;cursorProject=null;cursorDay=null;out.replaceChildren();};
   function sync(){if(!ownsPicker())return;start.disabled=busy||!pick.value||!validDay();more.disabled=busy||!canPage();load.disabled=busy;}
   async function read(first){
    if(!ownsPicker()||busy||!scope.projects.some(p=>p.id===pick.value)||!validDay()||!first&&!canPage())return;
    if(first)invalidate();const projectId=pick.value,utcDay=day.value||'',mine=++turn,oldAfter=after,oldThrough=through,used=cursor;
    const matches=()=>ownsPicker()&&mine===turn&&validDay()&&pick.value===projectId&&(day.value||'')===utcDay;
    cursor=null;out.replaceChildren();busy=true;sync();
    try{
     const v=await call(first?(utcDay?'harnessCoreReplayDayBegin':'harnessCoreReplayBegin'):'harnessCoreReplayNext',scope.worldId,scope.scope,first?(utcDay?{projectId,day:utcDay}:projectId):used);
     if(!matches())return;
     if(!exact(v,['format','worldId','scope','projectId','through','after','events','skipped','cursor','truncated',...(utcDay?['day']:[])])||v.format!==FORMAT||v.worldId!==scope.worldId||v.scope!==scope.scope||v.projectId!==projectId||(utcDay&&v.day!==utcDay)||
        !int(v.through)||!int(v.after)||v.after<oldAfter||v.after>v.through||(!first&&v.through!==oldThrough)||!Array.isArray(v.events)||v.events.length>25||!int(v.skipped)||v.skipped+v.events.length>25||
        !(v.cursor===null||id(v.cursor))||v.cursor!==null&&(v.after===oldAfter||v.cursor===used)||typeof v.truncated!=='boolean'||v.truncated&&v.cursor!==null)throw Error();
     let prior=oldAfter;for(const e of v.events){if(!exact(e,['id','taskId','at','state'])||!int(e.id)||e.id<=prior||e.id>v.after||!id(e.taskId)||!date(e.at)||(utcDay&&e.at.slice(0,10)!==utcDay)||!states.includes(e.state))throw Error();prior=e.id;}
     const current=await call('harnessArchivistScope');
     if(!matches())return;
     if(current?.worldId!==scope.worldId||current.scope!==scope.scope)throw Error();
     const list=node('ol');for(const e of v.events)list.append(node('li','#'+e.id+' · Task '+e.taskId+' · '+e.at+' · '+e.state));
     after=v.after;through=v.through;cursor=v.cursor;cursorProject=projectId;cursorDay=utcDay;
     const counts=states.map(state=>state+': '+v.events.filter(e=>e.state===state).length).join(' · ');
     out.replaceChildren(node('h4','Recorded state receipts · through #'+through),...(utcDay?[text('UTC '+utcDay+' · This page’s recorded state transitions only: '+counts,true)]:[]),text('Scanned through #'+after+'; '+v.skipped+' invalid row(s) omitted on this page. '+(v.truncated?'Replay page cap reached.':cursor?'More bounded records available.':'No further records returned.'),true),
       v.events.length?list:text('No valid state receipts on this page.'),text('Current task links only; receipt states are historical records, not live work, proof of completion or authorization.',true));
    }catch{if(matches()){invalidate();out.append(text('Replay unavailable or changed. Start again for the selected project.',true));}}
    finally{if(ownsPicker()){busy=false;sync();}else if(generation===pickerGeneration){busy=false;}}
   }
   const start=button('Start finite state replay',()=>read(true)),more=button('Next state receipt page',()=>read(false));
   const changed=()=>{if(!ownsPicker())return;turn++;invalidate();sync();};
   pick.addEventListener('change',changed);
   day.addEventListener('input',changed);
   day.addEventListener('change',changed);
   body.replaceChildren(text('Choose an optional UTC calendar date to see a Time Bureau daily activity page. Blank date reviews all retained events.',true),row(pick,day,start,more));busy=false;sync();
  }catch{if(active()&&n===turn&&generation===pickerGeneration)out.append(text('Project replay selection unavailable.',true));}
  finally{if(generation===pickerGeneration){busy=false;if(active())load.disabled=false;}}
 });
 root.append(node('h3','Time Bureau · CORE project event replay'),text('Review finite stored task.state receipts in increasing event-ID order. Explicit project and manual pages only. No live playback, task text, model data, execution or modification. No screen capture, OCR, microphone, keystrokes or activity outside LIMINAL OS.',true),row(load),body,out);
 return root;
}
