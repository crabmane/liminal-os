// Owner-authored council graph draft. No dispatch from this screen.
export function curtainCouncilPanel({call,node,button,row,text,box,open}){
  const section=node('section',null,{'aria-label':'Dream Council'}),body=node('div');
  let busy=false;
  const load=button('Choose council project and crew',async()=>{
    if(busy||!section.isConnected)return;
    busy=true;load.disabled=true;body.replaceChildren(text('Reading the opened-world roster…',true));
    try{const v=await call('harnessCouncilList');if(section.isConnected)mount(v);}
    catch{if(section.isConnected)body.replaceChildren(text('Council roster unavailable.',true));}
    finally{busy=false;load.disabled=false;}
  });
  section.append(node('h3','Dream Council · Workflow draft'),
    text('Build a manual workflow from 2–4 existing agents. Saving creates only a disabled, unscheduled definition. Start and approve it separately in the Automation Plant. Existing providers, ordinary task budgets, delegation and tool permissions remain in effect. Advisory instructions are not an enforced read-only sandbox.',true),
    row(load,button('Open Advisory-only Council',()=>open('curtainAdvisory')),button('Back to Curtain Archive',()=>open('curtainArchive'))),body);
  function mount(v){
    if(v.reason){body.replaceChildren(text(v.reason,true));return;}
    if(!v.projects.length||v.agents.length<2){body.replaceChildren(text('Choose an opened world with a project and at least two active agents.',true));return;}
    const pick=(label,options)=>{const select=node('select',null,{'aria-label':label});
      select.append(node('option','Choose…',{value:'',selected:true}));
      for(const [id,name] of options)select.append(node('option',name,{value:id}));return select;};
    const project=pick('Council project',v.projects.map(p=>[p.id,p.name]));
    const agents=Array.from({length:4},(_,i)=>pick('Council agent '+(i+1),v.agents.map(a=>[a.id,a.name+' · '+a.kind+(a.scripted?' (scripted, not AI)':'')])));
    const title=node('input',null,{type:'text',maxlength:40,'aria-label':'Council title'});
    const agenda=node('input',null,{type:'text',maxlength:1200,'aria-label':'Council agenda'});
    const previewArea=node('div',null,{'aria-live':'polite',role:'status'});
    const approval=node('input',null,{type:'checkbox','aria-label':'Approve saving this exact draft'});
    let held=null;
    const active=()=>section.isConnected&&body.contains(project);
    const fields=[project,...agents,title,agenda];
    const clear=()=>{held=null;approval.checked=false;approval.disabled=true;save.disabled=true;previewArea.replaceChildren();};
    const lock=value=>{busy=value;load.disabled=value;preview.disabled=value;for(const f of fields)f.disabled=value;approval.disabled=value||!held;save.disabled=value||!held||!approval.checked;};
    const input=()=>({projectId:project.value,agentIds:agents.map(a=>a.value).filter(Boolean),title:title.value,agenda:agenda.value});
    const preview=button('Preview Council draft',async()=>{
      if(busy||!active())return;clear();lock(true);
      try{
        const d=await call('harnessCouncilPreview',v.worldId,v.scope,input());
        if(!active())return;
        held=d.ticket;
        const members=d.agents.map(a=>text(a.name+' · '+a.kind+(a.scripted?' (scripted, not AI)':'')));
        previewArea.replaceChildren(box(node('strong',d.name),text('Project: '+d.project.name),text('Owner agenda: '+d.agenda),
          node('h4','Selected agents'),...members,node('h4','Actual workflow stations'),...d.steps.map(s=>text(s.kind+' · '+s.title)),
          text('Each ordinary task: '+d.budget.maxSteps+' coordinator dispatch attempts, '+d.budget.maxTokens+' recorded token guard, '+d.budget.maxMs/60000+' minutes, zero workflow retries. Not a dollar cap or a bound on delegated work/provider retries.',true),
          text('The initial human gate blocks task creation until approved. Final gate is your manual review; no automated consolidation or subsequent action.',true)));
      }catch(e){if(active())previewArea.replaceChildren(text(e.message,true));}
      finally{lock(false);}
    });
    const save=button('Save disabled Council draft',async()=>{
      if(busy||!active()||!held||!approval.checked)return;
      const ticket=held;held=null;approval.checked=false;lock(true);
      try{
        const result=await call('harnessCouncilSave',v.worldId,v.scope,ticket);
        if(!active())return;
        previewArea.replaceChildren(text('Saved '+result.name+' (version '+result.version+'). No run or task was started.'),
          button('Open Automation Plant',()=>open('automation')));
      }catch(e){if(active())previewArea.replaceChildren(text(e.message,true));}
      finally{lock(false);}
    });
    for(const f of fields){f.addEventListener('input',clear);f.addEventListener('change',clear);}
    approval.addEventListener('change',()=>{save.disabled=busy||!held||!approval.checked;});
    approval.disabled=true;save.disabled=true;
    body.replaceChildren(text(v.omitted?'Roster capped. Select a listed project and crew.':'Select from the current opened-world roster.',true),
      text('Project'),project,...agents.flatMap((a,i)=>[text('Participant '+(i+1)+(i>=2?' (optional)':'')),a]),
      text('Title'),title,text('One-line agenda, no secrets or placeholders'),agenda,
      row(preview),previewArea,row(approval,text('I approve saving this exact disabled draft, not running it.')),row(save));
  }
  return section;
}
