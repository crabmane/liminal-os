// Templates only fill an editable application with existing profession and descriptive
// class IDs. No action takes place until the owner presses the existing Hire button.
const PRESETS=Object.freeze([
  ['developer','Developer','Engineer','software-engineer'],
  ['researcher','Researcher','Oracle','researcher'],
  ['marketing','Marketing','Oracle','creative-designer'],
  ['designer','Designer','Architect','creative-designer'],
  ['sales','Sales representative','Oracle','executive-coordinator'],
  ['accounting','Accountant','Archivist','financial-analyst'],
  ['manager','Project manager','Architect','project-manager'],
  ['security','Security analyst','Sentinel','security-analyst'],
  ['assistant','Executive assistant','Archivist','executive-coordinator'],
].map(([id,label,profession,classId])=>Object.freeze({id,label,profession,classId})));
export function hiringApplication(ctx,state,registry,leads,expanded,usage){
  const {call,act,say,node,button,row,text,box}=ctx;
  const select=(caption,items)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [value,label] of items)s.append(node('option',label,{value}));
    return s;
  };
  const field=(name,el)=>{const l=node('label');l.append(node('span',name),el);return l;};
  const roles=Object.entries(state.professions),catalog=registry.catalog;
  const templates=PRESETS.filter(p=>Object.hasOwn(state.professions,p.profession)&&catalog.some(c=>c.id===p.classId));
  // The same all-task usage snapshot as the HR cards, not the 50-task recent list.
  // Group by actual active staff relationship. Counts inform a choice; never choose a lead.
  const teams=new Map(leads.map(a=>[a.id,{own:usage.agents[a.id]?.open??0,staff:0,staffOpen:0}]));
  for(const a of state.agents){
    const team=teams.get(a.leadId);
    if(team){team.staff++;team.staffOpen+=usage.agents[a.id]?.open??0;}
  }
  const lead=select('Lead agent',leads.map(a=>{
    const team=teams.get(a.id);
    return [a.id,a.name+' · '+a.providerLabel+' · '+(team.own+team.staffOpen)+' team open'];
  }));
  const workload=node('p',null,{'aria-live':'polite','data-hr-workload':''});
  const describeLead=()=>{
    const team=teams.get(lead.value||leads[0].id);
    workload.textContent=team
      ? 'Recorded open tasks: '+team.own+' for lead; '+team.staffOpen+' for '+team.staff+' active direct report(s).'
      : 'No lead workload available.';
  };
  lead.addEventListener('change',describeLead);
  describeLead();
  const job=select('Sub-agent profession',roles.map(([key,focus])=>[key,key+' · '+focus]));
  const professional=select('Hiring professional class',[['','No class selected'],...catalog.map(c=>[c.id,c.name])]);
  const preset=select('Hiring role template',[['','Custom application'],...templates.map(p=>[p.id,p.label])]);
  const name=node('input',null,{type:'text',maxlength:40,'aria-label':'Sub-agent name',placeholder:'e.g. Ren'});
  const preview=node('p',null,{'aria-live':'polite'});
  const read=(s,fallback)=>s.value??fallback;
  // Clear the old default first, then set the requested option last. The selected
  // attribute also keeps the mounted DOM fixture in step with native selection.
  const set=(s,value)=>{
    const options=[...s.children], chosen=options.find(o=>o.getAttribute('value')===value);
    if(!chosen)return;
    for(const o of options)o.removeAttribute('selected');
    chosen.setAttribute('selected','');
    chosen.selected=true;
  };
  const describe=()=>{
    const c=catalog.find(c=>c.id===read(professional,''));
    preview.textContent=c?c.name+': '+c.title+' — '+c.goal:'No professional class selected.';
  };
  preset.addEventListener('change',()=>{
    const p=templates.find(p=>p.id===preset.value);
    if(p){set(job,p.profession);set(professional,p.classId);}
    describe();
  });
  for(const s of [job,professional])s.addEventListener('change',()=>{set(preset,'');describe();});
  describe();
  const hire=button('Hire sub-agent',()=>act(async()=>{
    const a=await call('harnessHire',{name:name.value.trim(),profession:job.value||roles[0][0],
      leadId:lead.value||leads[0].id,classId:professional.value||null});
    say(a.name+' hired. They are available in Command Mode.');
  }),true,true);
  name.addEventListener('input',()=>{hire.disabled=!name.value.trim();});
  const application=node('details',null,{class:'hr-application'});
  application.open=expanded;
  application.append(node('summary','Hire a sub-agent'),box(field('Role template',preset),
    text('Templates fill existing profession and descriptive class fields; review or edit either. The class is not a permission or a task.',true),
    field('Reports to',lead),workload,text('Open task counts are a roster snapshot, not agent capacity or a recommendation. The owner chooses the lead.',true),field('Name',name),field('Specialty',job),field('Professional class',professional),preview,
    text('Uses the lead’s model. No private memories, approvals or department access transfer. Hiring starts no work.',true),row(hire)));
  return application;
}
