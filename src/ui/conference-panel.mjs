// A conventional accessible conference terminal inside the Nexus. A user selects
// real project records; nothing here creates work or claims agents are meeting.
export async function conferencePanel({call,node,text,row,button,box}){
  const out=node('div',null,{class:'conference-board'});
  const initial=await call('harnessConference',{projectId:null,departmentId:null});
  out.append(text('Review real tasks together at the Nexus conference board. This read-only snapshot refreshes when you press Review. Owner-written records are separate from real task evidence. This is not an AI meeting or execution control.',true));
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
      children.push(ownerPlan(v));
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
  // Records are bound to the exact reviewed scope and revision. Changing the
  // filter/review discards the draft; a failed write leaves it untouched.
  function ownerPlan(view){
    const region=node('section',null,{'aria-label':'Owner meeting records'});
    const status=node('p','',{role:'status','aria-live':'polite'});
    const list=node('div',null,{'aria-label':'Saved owner records'});
    const kind=pick('Record kind',[['agenda','Agenda'],['decision','Decision'],['action','Action item']]);
    const entry=node('input',null,{type:'text',maxlength:500,'aria-label':'Owner record text'});
    const task=pick('Linked task',[['','No task'],...view.tasks.map(t=>[t.id,t.title])]);
    const done=node('input',null,{type:'checkbox','aria-label':'Owner action item done'});
    let saved=view.plan,selected=null,pending=false,confirmRemove=null;
    const select=(el,value)=>{el.querySelector('option[selected]')?.removeAttribute('selected');for(const x of el.querySelectorAll('option'))x.selected=x.value===value;};
    const active=()=>region.isConnected&&!busy&&project.value===view.projectId&&(department.value||null)===view.departmentId;
    const reset=()=>{selected=null;confirmRemove=null;select(kind,'agenda');entry.value='';setTask(null);done.checked=false;draw();};
    const setTask=e=>{
      task.querySelectorAll('[data-extra-link]').forEach(x=>x.remove());
      if(e?.taskId&&!Array.from(task.options??task.querySelectorAll('option')).some(x=>x.value===e.taskId))
        task.append(node('option',e.taskTitle,{value:e.taskId,'data-extra-link':'true'}));
      select(task,e?.taskId??'');
    };
    async function run(fn){
      if(pending||!active())return;pending=true;refresh.disabled=project.disabled=department.disabled=true;draw();
      try{await fn();}catch(e){status.textContent=e.message;}finally{pending=false;refresh.disabled=project.disabled=department.disabled=false;draw();}
    }
    const newRecord=button('New owner record',()=>{if(!pending&&active())reset();});
    const save=button('Save owner record',()=>run(async()=>{
      const input={op:selected?'update':'create',projectId:view.projectId,departmentId:view.departmentId,expectedRevision:saved.revision,
        kind:kind.value,text:entry.value,taskId:task.value||null,done:kind.value==='action'&&!!done.checked};
      if(selected)input.id=selected;
      saved=await call('harnessConferenceChange',input);reset();status.textContent='Owner record saved.';
    }));
    const remove=button('Remove owner record',()=>{
      if(pending||!active()||!selected)return;
      if(confirmRemove!==selected){confirmRemove=selected;status.textContent='Press Confirm record removal to remove this owner record.';draw();return;}
      run(async()=>{saved=await call('harnessConferenceChange',{op:'remove',projectId:view.projectId,departmentId:view.departmentId,expectedRevision:saved.revision,id:selected});reset();status.textContent='Owner record removed.';});
    });
    function draw(){
      list.replaceChildren();
      for(const e of saved.items){
        const b=button(e.kind+': '+e.text,()=>{if(!pending&&active()){
          selected=e.id;confirmRemove=null;select(kind,e.kind);entry.value=e.text;setTask(e);done.checked=e.done;draw();entry.focus();
        }});
        b.setAttribute('data-owner-record-id',e.id);b.disabled=pending;
        list.append(row(b,text((e.kind==='action'?(e.done?'Owner marked done. ':'Owner open. '):'')+(e.unavailableLink?'Linked task no longer in scope.':e.taskId?'Linked task: '+e.taskTitle:'No task link.'),true)));
      }
      if(!saved.items.length)list.append(text('No owner records saved.',true));
      newRecord.disabled=save.disabled=kind.disabled=entry.disabled=task.disabled=pending;
      done.disabled=pending||kind.value!=='action';
      remove.disabled=pending||!selected;remove.textContent=confirmRemove?'Confirm record removal':'Remove owner record';
    }
    kind.addEventListener('change',()=>{if(kind.value!=='action')done.checked=false;draw();});
    region.append(node('h3','Owner agenda, decisions and action items'),text('Only owner-entered notes; a done mark is not a completed task. No attendance, transcript, scheduling or dispatch. Review or change filters to discard the draft.',true),status,list,newRecord,kind,entry,task,row(done,text('Owner marks action done',true)),row(save,remove));
    reset();return region;
  }
  // Deliberately clear the previous snapshot when the chosen scope changes.
  const clear=()=>content.replaceChildren(text('Select a project and review its recorded work.',true));
  project.addEventListener('change',clear);department.addEventListener('change',clear);clear();
  out.append(row(project,department,refresh),content);
  return out;
}
