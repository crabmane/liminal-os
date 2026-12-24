// A conventional accessible conference terminal inside the Nexus. A user selects
// real project records; nothing here creates work or claims agents are meeting.
export async function conferencePanel({call,node,text,row,button,box}){
  const out=node('div',null,{class:'conference-board'});
  const initial=await call('harnessConference',{projectId:null,departmentId:null});
  out.append(text('Review real tasks together at the Nexus conference board. This read-only snapshot refreshes when you press Review; it is not an AI meeting or an execution control.',true));
  const pick=(label,options)=>{const s=node('select',null,{'aria-label':label});
    for(const [id,name] of options)s.append(node('option',name,{value:id}));return s;};
  const project=pick('Conference project',[['','Select project'],...initial.projects.map(p=>[p.id,p.name])]);
  const department=pick('Conference department',[['','All departments'],...initial.departments.map(d=>[d.id,d.name])]);
  const content=node('section',null,{'aria-live':'polite','aria-label':'Planning records'});
  let busy=false;
  const refresh=button('Review selected project',async()=>{
    if(busy)return;
    if(!project.value){content.replaceChildren(text('Choose an existing project first.',true));return;}
    busy=true;refresh.disabled=true;project.disabled=true;department.disabled=true;
    try{
      const v=await call('harnessConference',{projectId:project.value,departmentId:department.value||null});
      const children=[node('h3',v.projects.find(p=>p.id===v.projectId)?.name??'Project'),
        text((v.departments.find(d=>d.id===v.departmentId)?.name??'All departments')+' · '+v.done+' of '+v.total+' task records done. This is a count, not a project completion estimate.'),
        text('Current department membership only. Showing '+v.tasks.length+' of '+v.total+' task records, priority then newest first. Check records are not independent proof of final quality.',true)];
      if(!v.tasks.length)children.push(text('No tasks in this selection.',true));
      for(const t of v.tasks){
        const parent=t.parent?t.parent.title+' · '+t.parent.status:t.hasParent?'Parent outside selected scope':'No recorded parent';
        const b=box(node('strong',t.title+' · '+t.status),text(t.agentName+' · '+t.priority+' priority'),
          text('Delegation parent: '+parent+'. Parent relationship is not a dependency schedule.'),
          text('Pending approvals: '+t.approvals+' · '+t.scriptedSteps+' recorded scripted steps (not AI).'),
          text('Recorded usage: '+t.usage.tokensIn+' input / '+t.usage.tokensOut+' output'+(t.usage.estimated?' (includes estimates)':'')+' · '+t.usage.steps+' steps · '+t.usage.ms+' ms'),
          text('Token guard: '+t.budget.maxTokens+' · Time guard: '+t.budget.maxMs+' ms · API cost unknown.',true),
          text(t.dispatch.available?'Dispatch attempts: '+t.dispatch.attemptsUsed+' / '+t.dispatch.attemptLimit+' · '+t.dispatch.unreturnedReservations+' without recorded reply':t.dispatch.reason,true),
          node('h4','Recent linked check records'));
        if(!t.checks.length)b.append(text('No linked check records.',true));
        for(const c of t.checks)b.append(text(c.name+' · '+c.status+(c.exitCode!==null?' · exit '+c.exitCode:'')+' · '+c.id,true));
        children.push(b);
      }
      content.replaceChildren(...children);
    }catch(e){content.replaceChildren(text(e.message,true));}finally{busy=false;refresh.disabled=false;project.disabled=false;department.disabled=false;}
  });
  // Deliberately clear the previous snapshot when the chosen scope changes.
  const clear=()=>content.replaceChildren(text('Select a project and review its recorded work.',true));
  project.addEventListener('change',clear);department.addEventListener('change',clear);clear();
  out.append(row(project,department,refresh),content);
  return out;
}
