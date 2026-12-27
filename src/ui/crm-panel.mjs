// Local owner desk; no CRM data are passed to agents, tasks or external services.
const stages=['lead','qualified','proposal','won','lost'];
export function crmPanel({call,say,node,button,row,text,box}){
  const section=node('section',null,{'aria-label':'Sales pipeline'}),body=node('div');
  const load=button('Open sales pipeline',async()=>{
    load.disabled=true;
    try{const v=await call('harnessCRM');if(section.isConnected)mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{load.disabled=false;}
  });
  section.append(node('h3','Sales Department · local CRM'),
    text('Private owner notes for the selected organization and world. These are unencrypted local records and may be in backups. No outreach, reminders, agent retrieval, scraping or automatic work. Never enter credentials; minimize contact information.',true),load,body);
  function mount(v,selected=null,focus=false){
    if(v.reason){body.replaceChildren(text(v.reason,true));return;}
    const current=v.leads.find(r=>r.id===selected),locked=current?.archived===true;
    const status=node('div',null,{role:'status','aria-live':'polite'}),controls=[];
    const make=(label,tag,attrs,val)=>{
      const input=node(tag,null,{'aria-label':label,...attrs});if(tag!=='select')input.value=val;
      const l=node('label');l.append(node('span',label),input);controls.push(input);return {input,label:l};
    };
    const company=make('Company label','input',{maxlength:120,required:true},current?.company??'');
    const stage=make('Pipeline stage','select',{},current?.stage??'lead');
    for(const s of stages)stage.input.append(node('option',s,{value:s,selected:s===(current?.stage??'lead')}));
    const contact=make('Private contact note','textarea',{maxlength:240,rows:2},current?.contact??'');
    const followup=make('Follow-up date (optional)','input',{type:'date',min:'2000-01-01',max:'2100-12-31'},current?.followup??'');
    const notes=make('Owner notes','textarea',{maxlength:1000,rows:3},current?.notes??'');
    let busy=false;
    const run=async input=>{
      if(busy||!section.isConnected)return;
      busy=true;load.disabled=true;
      for(const b of body.querySelectorAll('button,input,textarea,select'))b.disabled=true;
      try{
        const next=await call('harnessCRMChange',v.worldId,v.scope,{expectedRevision:v.revision,...input});
        if(section.isConnected){
          mount(next,input.id??next.leads.at(-1)?.id,true);say('Local sales pipeline saved. No external action was taken.');
        }
      }catch(e){
        if(section.isConnected){
          status.replaceChildren(text(e.message,true));
          for(const b of body.querySelectorAll('button,input,textarea,select'))b.disabled=false;
          for(const b of controls)b.disabled=locked;
        }
      }finally{busy=false;load.disabled=false;}
    };
    const heading=node('h4',current?(locked?'Archived record':'Edit lead'):'New lead',{tabindex:-1});
    const recordForm=box(heading,company.label,stage.label,contact.label,followup.label,notes.label);
    if(locked)for(const c of controls)c.disabled=true;
    if(!locked)recordForm.append(button(current?'Save lead edits':'Create local lead',()=>run({op:current?'update':'create',...(current?{id:current.id}:{}),company:company.input.value,stage:stage.input.value,contact:contact.input.value,followup:followup.input.value||null,notes:notes.input.value}),true));
    if(current)recordForm.append(button(locked?'Reopen archived lead':'Archive lead',()=>run({op:locked?'reopen':'archive',id:current.id})),
      text('Archive retains the saved record and removes it from active stage counts. Reopen restores it. Unsaved edits are not included when archiving.',true));
    const cards=v.leads.map(r=>box(node('strong',r.company),text((r.archived?'Archived · ':'')+r.stage+(r.followup?' · Follow-up '+r.followup:''),true),
      button('View '+r.company,()=>mount(v,r.id,true))));
    body.replaceChildren(text('Stored records: '+v.leads.length+' / '+v.capacity+' (including archived). Follow-up is a date note, not a scheduled action.',true),
      text(stages.map(s=>s+': '+v.counts[s]).join(' · ')+' · archived: '+v.counts.archived),
      button('New local lead',()=>mount(v,null,true)),recordForm,status,node('h4','Saved companies'),...cards);
    if(focus)heading.focus();
  }
  return section;
}
