// Explicit owner-scoped read. No task bodies, dispatch, promotions or scheduling.
const categories={
  unavailable:'Unavailable (former or recorded offline)',active:'Recorded running tasks',
  blocked:'Awaiting approval/dependency',queued:'Queued work',
  idle:'No open tasks (recorded idle/terminal state)',
  'no-scoped-work':'No open work in this project; availability unknown',
  unknown:'Availability unknown (recorded state without open tasks)'
};
const tasks={queued:'queued',running:'running',approval:'approval',waiting:'waiting',done:'done',failed:'failed',cancelled:'cancelled'};
const counts=c=>Object.keys(tasks).map(k=>c[k]+' '+tasks[k]).join(' · ');
// Only fixed flags and integer counts, never scope tickets or identities.
function matchesQuery(report,query){
  if(!report||!query)return false;
  return (report.project===null?null:report.project?.id)===query.projectId &&
    (typeof report.department==='string'?report.department:report.department?.id)===query.department &&
    report.employeeId===query.employeeId;
}
export function portableWorkforceCounts(report,query){
  if(!matchesQuery(report,query))throw Error('Workforce scope changed.');
  const count=(n,max)=>{if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('Workforce counts unavailable.');return n;};
  const fields=(source,keys,max)=>Object.fromEntries(keys.map(k=>[k,count(source[k],max)]));
  const roster=count(report.entries.length,500);
  const group=fields(report.categories,Object.keys(categories),500);
  const totals=fields(report.totals,Object.keys(tasks),1000000);
  const total=count(Object.values(totals).reduce((a,b)=>a+b,0),1000000);
  const filters={projectFiltered:report.project!==null?1:0,
    departmentFiltered:typeof report.department==='object'?1:0,
    unassignedOnly:report.department==='unassigned'?1:0,employeeFiltered:report.employeeId!==null?1:0};
  if(Object.values(group).reduce((a,b)=>a+b,0)!==roster||(!roster&&total)||
     (filters.employeeFiltered&&roster>1)||(filters.projectFiltered?(group.idle!==0||group.unknown!==0):group['no-scoped-work']!==0)||
     group.active>totals.running||group.blocked>totals.approval+totals.waiting||group.queued>totals.queued||
     (totals.running>0&&group.active+group.unavailable===0)||
     (totals.approval+totals.waiting>0&&group.blocked+group.active+group.unavailable===0)||
     (totals.queued>0&&group.queued+group.blocked+group.active+group.unavailable===0))
    throw Error('Workforce counts unavailable.');
  return JSON.stringify({format:'liminal-workforce-counts/1',edition:'electron',scope:'selected-world-filtered',
    filters,roster,categories:group,tasks:{total,...totals}});
}

export function workforcePanel({call,isCurrent=()=>true,node,button,row,text,box,paused=false,registerCleanup=()=>{}},employeeId=null){
  const section=node('section',null,{'aria-label':'Workforce workload'}),body=node('div');
  const current=()=>section.isConnected&&isCurrent();
  let generation=0,privateCleanup=()=>{};
  const invalidate=()=>{generation++;privateCleanup();privateCleanup=()=>{};};
  registerCleanup(invalidate);
  section.addEventListener('workforce-invalidate',invalidate);
  const start=button('Review workforce workload',async()=>{
    if(!current())return;
    invalidate();const ticket=generation;body.replaceChildren(text('Reading scope choices…',true));start.disabled=true;
    try{
      const v=await call('harnessWorkforceRoster');
      if(!current()||ticket!==generation)return;
      if(v.reason){body.replaceChildren(text(v.reason,true));return;}
      mount(v);
    }catch{if(current()&&ticket===generation)body.replaceChildren(text('Workforce scope unavailable. Reopen the review.',true));}
    finally{start.disabled=false;}
  });
  section.append(node('h3','Workforce workload · recorded tasks'),
    text('Owner-only read of the selected world. Counts from persisted task assignments, grouped by current department. No live presence, schedule, working hours, capacity hours, utilization or automatic staffing changes.',true),start,body);
  function mount(v){
    const project=node('select',null,{'aria-label':'Workforce project'});
    project.append(node('option','All projects',{value:'',selected:true}));
    for(const p of v.projects)project.append(node('option',p.name,{value:p.id}));
    const department=node('select',null,{'aria-label':'Workforce department'});
    department.append(node('option','All departments',{value:'all',selected:true}),node('option','Unassigned department',{value:'unassigned'}));
    for(const d of v.departments)department.append(node('option',d.name,{value:d.id}));
    const results=node('div',null,{'role':'status','aria-live':'polite'});
    const invalid=()=>{invalidate();results.replaceChildren(text('Scope changed. Read a new snapshot.',true));};
    project.addEventListener('change',invalid);department.addEventListener('change',invalid);
    const review=button('Read workload snapshot',async()=>{
      if(!current())return;
      invalidate();const ticket=generation;
      const query={projectId:project.value||null,department:department.value||'all',employeeId};
      results.replaceChildren(text('Reading recorded assignments…',true));
      review.disabled=true;
      try{
        const r=await call('harnessWorkforceView',v.worldId,v.scope,query);
        if(!current()||ticket!==generation)return;
        if(r.worldId!==v.worldId||r.scope!==v.scope||!matchesQuery(r,query))throw Error('Scope changed.');
        const heading='Snapshot as read · '+(r.project?.name??'All projects')+' · '+(typeof r.department==='string'?(r.department==='all'?'All departments':'Unassigned'):r.department.name);
        results.replaceChildren(node('h4',heading),text('Schedule and actual available hours: unknown. Refresh to recheck. Recorded running is a task status, not verified live model activity.',true),
          text(r.entries.length+' roster entries · '+counts(r.totals)),text(Object.entries(categories).map(([key,label])=>r.categories[key]+' '+label).join(' · '),true));
        const exportButton=button('Prepare portable counts',()=>{
          if(!current()||ticket!==generation||!results.isConnected)return;
          try{
            const value=portableWorkforceCounts(r,query);
            const out=node('textarea',null,{'aria-label':'Portable workforce counts JSON',readonly:true,rows:6});
            out.value=value;
            exportButton.replaceWith(box(text('Counts-only historical snapshot. No names or IDs; even counts can reveal activity. Select and copy deliberately. Godot Enterprise operations review accepts this JSON. Nothing is sent or saved.',true),out));
            out.focus();
          }catch{exportButton.replaceWith(text('Portable counts unavailable. Read a new snapshot.',true));}
        });
        results.append(exportButton);
        if(!paused){
          const handoff=node('section',null,{'aria-label':'Private local Godot handoff'});
          results.append(handoff);
          privateCleanup=mountPrivate(handoff,v,query,()=>current()&&ticket===generation&&results.isConnected);
        }
        for(const a of r.entries)results.append(box(node('strong',a.name),text((a.department??'Unassigned')+' · '+categories[a.category]+(a.former?' · former':'')+(a.state?' · recorded '+a.state:'')),text(counts(a.counts),true)));
      }catch{if(current()&&ticket===generation)results.replaceChildren(text('Scope changed or records are unavailable. Reopen the workforce review.',true));}
      finally{review.disabled=false;}
    });
    body.replaceChildren(text(employeeId?'Review the assigned employee only.':'Review the selected owner roster.',true),row(project,department),review,results);
  }
  function mountPrivate(host,v,query,active){
    const status=node('p','Nothing shared.',{'role':'status'}),controls=node('div');
    let receipt=null,phase='idle',dead=false,busy=false,timer=null;
    const valid=()=>!dead&&active()&&host.isConnected;
    const opaque=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
    const stopExact=async id=>{if(!opaque(id))return;try{await call('workforcePrivateStop',id);}catch{try{await call('workforcePrivateStop',id);}catch{}}};
    const clear=()=>{dead=true;clearTimeout(timer);const id=receipt;receipt=null;if(id)void stopExact(id);controls.replaceChildren();status.textContent='Private handoff cleared; any unconfirmed local cleanup expires within the native limit.';};
    const render=()=>{
      if(!valid())return;
      host.setAttribute('data-workforce-handoff-active',String(busy||phase!=='idle'));
      controls.replaceChildren(
        button('Review one private Godot read',review,false,busy||phase!=='idle'),
        button('Start one-time local listener',dispatch,false,busy||phase!=='approved'),
        button('Copy one-time URL in native dialog',copy,false,busy||phase!=='listening'),
        button('Check local handoff status',check,false,busy||!receipt),
        button('Stop private Godot handoff',()=>{const id=receipt;receipt=null;phase='idle';clearTimeout(timer);if(id)void stopExact(id);status.textContent='Stop requested. No cleanup success assumed.';render();},false,busy||!receipt)
      );
    };
    async function review(){
      if(!valid()||busy||phase!=='idle')return;
      busy=true;status.textContent='Review the exact historical counts in the native dialog.';render();
      try{
        const r=await call('workforcePrivateReview',v.worldId,v.scope,query);
        if(!valid()){if(r?.status==='approved-awaiting-dispatch')void stopExact(r.ticket);return;}
        if(r?.status==='approved-awaiting-dispatch'&&opaque(r.ticket)){receipt=r.ticket;phase='approved';status.textContent='Approved, not listening. Start separately if still desired.';timer=setTimeout(()=>{if(receipt){void stopExact(receipt);receipt=null;phase='idle';if(valid()){status.textContent='Private handoff expired.';render();}}},30000);}
        else status.textContent='Private review cancelled or unavailable.';
      }catch{if(valid())status.textContent='Private review unavailable.';}
      finally{busy=false;render();}
    }
    async function dispatch(){
      if(!valid()||busy||phase!=='approved'||!receipt)return;
      const id=receipt;busy=true;phase='dispatching';render();
      try{
        const r=await call('workforcePrivateDispatch',id);
        if(!valid()){void stopExact(id);return;}
        if(r?.status==='listening'&&r.ticket===id){phase='listening';status.textContent='Local listener prepared. No URL copied. Use the separate native copy dialog.';}
        else{phase='idle';receipt=null;void stopExact(id);status.textContent='Listener not verified.';}
      }catch{void stopExact(id);if(valid()){phase='idle';receipt=null;status.textContent='Local listener unavailable; cleanup requested.';}}
      finally{busy=false;render();}
    }
    async function copy(){
      if(!valid()||busy||phase!=='listening'||!receipt)return;
      const id=receipt;busy=true;render();
      try{
        const r=await call('workforcePrivateCopy',id);
        if(!valid()){void stopExact(id);return;}
        if(r?.status==='copied'){phase='copied';status.textContent='Native copy confirmed. Paste only into trusted local Godot workforce review before expiry.';}
        else status.textContent='Copy cancelled or unavailable.';
      }catch{if(valid())status.textContent='Copy unavailable.';}
      finally{busy=false;render();}
    }
    async function check(){
      if(!valid()||busy||!receipt)return;
      const id=receipt;busy=true;render();
      try{
        const r=await call('workforcePrivateStatus',id);
        if(!valid())return;
        if(r?.cleanupFailed===true)status.textContent='Local cleanup unverified; stop and review manually.';
        else if(r?.cleanupPending===true)status.textContent='Local cleanup pending.';
        else if(r?.state==='consumed'){status.textContent='One local response consumed; listener closure observed. No claim about recipient display.';receipt=null;phase='idle';clearTimeout(timer);}
        else if(r?.state==='listening')status.textContent='One-time listener is prepared; not a live feed.';
        else if(r?.state==='approved-awaiting-dispatch')status.textContent='Approved, not listening.';
        else{status.textContent='Private handoff unavailable or stopped.';receipt=null;phase='idle';clearTimeout(timer);}
      }catch{if(valid())status.textContent='Status unavailable; no cleanup success assumed.';}
      finally{busy=false;render();}
    }
    host.append(node('h4','Private local Godot handoff'),text('Optional one-time counts-only historical snapshot. Native review, separate start and separate copy. No public link or live data. Other local processes and clipboard sync can expose the capability; never use OBS or share externally.',true),status,controls);
    // At construction the host is attached to the results.
    render();return clear;
  }

  return section;
}
