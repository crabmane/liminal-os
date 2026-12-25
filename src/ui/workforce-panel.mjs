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
export function workforcePanel({call,isCurrent=()=>true,node,button,row,text,box},employeeId=null){
  const section=node('section',null,{'aria-label':'Workforce workload'}),body=node('div');
  const current=()=>section.isConnected&&isCurrent();
  let generation=0;
  const start=button('Review workforce workload',async()=>{
    if(!current())return;
    const ticket=++generation;body.replaceChildren(text('Reading scope choices…',true));start.disabled=true;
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
    const invalid=()=>{generation++;results.replaceChildren(text('Scope changed. Read a new snapshot.',true));};
    project.addEventListener('change',invalid);department.addEventListener('change',invalid);
    const review=button('Read workload snapshot',async()=>{
      if(!current())return;
      const ticket=++generation;
      const query={projectId:project.value||null,department:department.value||'all',employeeId};
      results.replaceChildren(text('Reading recorded assignments…',true));
      review.disabled=true;
      try{
        const r=await call('harnessWorkforceView',v.worldId,v.scope,query);
        if(!current()||ticket!==generation)return;
        if(r.worldId!==v.worldId||r.scope!==v.scope)throw Error('Scope changed.');
        const heading='Snapshot as read · '+(r.project?.name??'All projects')+' · '+(typeof r.department==='string'?(r.department==='all'?'All departments':'Unassigned'):r.department.name);
        results.replaceChildren(node('h4',heading),text('Schedule and actual available hours: unknown. Refresh to recheck. Recorded running is a task status, not verified live model activity.',true),
          text(r.entries.length+' roster entries · '+counts(r.totals)),text(Object.entries(categories).map(([key,label])=>r.categories[key]+' '+label).join(' · '),true));
        for(const a of r.entries)results.append(box(node('strong',a.name),text((a.department??'Unassigned')+' · '+categories[a.category]+(a.former?' · former':'')+(a.state?' · recorded '+a.state:'')),text(counts(a.counts),true)));
      }catch{if(current()&&ticket===generation)results.replaceChildren(text('Scope changed or records are unavailable. Reopen the workforce review.',true));}
      finally{review.disabled=false;}
    });
    body.replaceChildren(text(employeeId?'Review the assigned employee only.':'Review the selected owner roster.',true),row(project,department),review,results);
  }
  return section;
}
