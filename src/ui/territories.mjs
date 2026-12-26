// A territory selects existing project records. It never changes a task draft or an assignment.
export function projectTerritories({node,button,text,row,projects,usage,names,selected,select,plant}) {
  const section=node('section',null,{class:'project-territories','aria-label':'Project territories'});
  section.append(node('h3','Project territories'),text('Choose a hex to filter the task board. Counts cover all departments. Your draft stays put.',true));
  const grid=node('div',null,{class:'territory-grid'});
  for(const p of projects){
    const u=usage[p.id];
    const hex=button('',()=>select(p.id));
    hex.setAttribute('aria-pressed',String(selected===p.id));
    hex.setAttribute('data-territory',p.id);
    const label=u?.approval?'Review '+u.approval:u?.running?'Running '+u.running:u?.queued?'Queued '+u.queued:u?.waiting?'Waiting '+u.waiting:'Idle';
    hex.setAttribute('data-signal',u?.approval?'review':u?.running?'active':u?.open?'pending':'idle');
    const signal=node('span',label,{class:'territory-signal'});
    hex.append(signal,node('strong',p.name),node('span',u?u.done+' / '+u.tasks+' done':'No tasks'));
    grid.append(hex);
  }
  section.append(grid);
  const p=projects.find(x=>x.id===selected);
  if(!p)return section;
  const u=usage[p.id];
  const report=node('section',null,{class:'readout','data-project-report':p.id});
  report.append(node('strong',p.name));
  if(u){
    report.append(text(u.done+' done · '+u.failed+' failed or cancelled · '+u.open+' open'),
      text('Open work · '+u.queued+' queued · '+u.running+' running · '+u.approval+' awaiting approval · '+u.waiting+' waiting on dependencies'),
      text('Assigned to open tasks · '+(u.assigned.map(id=>names[id]??'Unavailable agent').join(', ')||'Nobody')),
      text('Tokens · '+u.tokensIn+' in / '+u.tokensOut+' out'+(u.estimated?' (includes estimates)':' (recorded)')+' · '+u.modelSeconds+' s model time · cost unknown',true),
      text('Last task update · '+new Date(u.lastActivity).toLocaleString(),true));
  }else report.append(text('No task history for this project.'));
  report.append(row(button('All territories',()=>select('')),button('View production lines',()=>plant(p.id))));
  section.append(report);
  return section;
}
