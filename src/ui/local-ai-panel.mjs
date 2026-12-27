// An advisory panel with separately approved per-Staff preference saving. Rendering,
// switching tabs, and startup never ask a daemon for its inventory.
const JOBS=[['conversation','Conversation'],['coding','Coding'],['summary','Summarize a synthetic example'],['agents','Agent tasks (structured tools not verified)']];
const PRIORITIES=[['responsive','Responsiveness'],['balanced','Balanced'],['quality','Answer quality']];
const examples={
  conversation:'Reply with exactly the single word READY.',
  coding:'For a zero-based array of length n, which comparison keeps i in bounds: i < n or i <= n? Reply with exactly < or <=.',
  summary:'Fictional example: a team agreed to meet on Tuesday. On which day? Reply with exactly the day name.',
};
const fmt=n=>Number.isSafeInteger(n)?n.toLocaleString()+' MiB':'unknown';
export function localAiPanel({call,open,node,button,row,text,box,paused=false,projectId,crew=[]}){
  const out=node('div',null,{class:'local-ai-setup'});
  const status=node('p','No device check has been run.',{role:'status','aria-live':'polite'});
  const view=node('div');
  let plan=null,busy=false,revision=0,assignment=false;
  const pick=(label,items,value)=>{
    const el=node('select',null,{'aria-label':label});
    for(const [k,name] of items)el.append(node('option',name,{value:k,selected:k===value}));
    return el;
  };
  const task=pick('Local AI job',JOBS,'conversation');
  const preference=pick('Local AI priority',PRIORITIES,'balanced');
  const gaming=node('input',null,{type:'checkbox',id:'local-ai-gaming'});
  const gamingLabel=node('label',' Keep resources free for games',{for:'local-ai-gaming'});
  gamingLabel.prepend(gaming);
  const fields=[task,preference,gaming];
  const clear=(reason='Settings changed. Check this device again.')=>{
    const hadReview=!!plan||busy||assignment;
    revision++;plan=null;assignment=false;
    if(hadReview)void call('localSetupCancel').catch(()=>{});
    view.replaceChildren();
    status.textContent=reason;
  };
  for(const field of fields)field.addEventListener('change',()=>clear());
  out.addEventListener('liminal-local-setup-finder',()=>clear('Finder opened. Check this device again.'));
  const scan=button('Check this device',async()=>{
    if(!out.isConnected||busy||paused)return;
    const turn=++revision;plan=null;assignment=false;view.replaceChildren();
    setBusy(true);
    status.textContent='Waiting for native approval and local inventory…';
    try{
      const value=await call('localSetupScan',{task:task.value,preference:preference.value,gaming:gaming.checked===true});
      if(!out.isConnected||revision!==turn)return;
      if(!value){status.textContent='Device check cancelled.';return;}
      plan=value;
      status.textContent='Device check finished. This setup has not run a model.';
      draw();
    }catch{if(out.isConnected&&revision===turn)status.textContent='Device check could not finish. No recommendation was saved.';}
    finally{setBusy(false);}
  },true,paused);
  function setBusy(value){
    busy=value;scan.disabled=busy||paused;
    for(const field of fields)field.disabled=busy;
  }
  out.append(text('A local, opt-in setup review. No software or model weights are downloaded. No inference or assignment starts automatically. Your independent Ollama daemon may log or relay loopback requests.',true),
    row(task,preference,gamingLabel),row(scan),status,view);
  if(paused)out.append(text('Dispatch is stopped. Resume before checking or testing a model.'));
  function offerAssignment(result,turn){
    const members=crew.filter(m=>!m.agent);
    if(!result?.assignmentToken||!projectId||!members.length)return;
    assignment=true;
    const target=pick('Actual Staff member for saved setup',members.map(m=>[m.id,m.label+' · '+m.role]),members[0].id);
    const boxView=node('div');
    const card=box(node('h3','Save one tested local setup'),text('Save a preference for one actual Staff member, not a dispatch grant. Each conversation needs new native approval and current model/memory checks.'),row(target),boxView);
    view.append(card);
    let generation=0;
    async function load(){
      const n=++generation,staff=target.value;
      boxView.replaceChildren(text('Reviewing current saved revision…'));
      try{
        const saved=await call('localSetupRead',projectId,staff);
        if(!card.isConnected||revision!==turn||generation!==n||target.value!==staff||!assignment)return;
        const apply=button('Review and save exact local setup',async()=>{
          if(!apply.isConnected||!card.isConnected||revision!==turn||generation!==n||target.value!==staff||!assignment||busy)return;
          assignment=false;apply.disabled=true;target.disabled=true;setBusy(true);
          status.textContent='Waiting for native owner approval to save this preference…';
          try{
            const changed=await call('localSetupAssign',{token:result.assignmentToken,project:projectId,staff,revision:saved.revision});
            if(!card.isConnected||revision!==turn)return;
            status.textContent=changed?'Saved local setup for '+members.find(m=>m.id===staff).label+'. Revalidation required before use.':'Save cancelled. Run a new synthetic test before applying.';
          }catch{if(card.isConnected&&revision===turn)status.textContent='The setup could not be saved; run a new synthetic test.';}
          finally{setBusy(false);}
        },true,paused||saved.status==='invalid');
        boxView.replaceChildren(text(saved.value?'Current preference: '+saved.value.model+' (revalidation required).':'No active saved local preference.'),row(apply));
      }catch{if(card.isConnected&&revision===turn&&generation===n)boxView.replaceChildren(text('Could not review this Staff member’s setup.'));}
    }
    target.addEventListener('change',()=>{if(assignment&&!busy&&card.isConnected)void load();});
    void load();
  }
  function draw(){
    const m=plan.machine;
    view.replaceChildren(box(node('h3','Device snapshot'),text(m.platform+' · '+m.arch+' · '+(m.cpus??'unknown')+' available CPU threads'),
      text('Host RAM: '+fmt(m.totalMB)+' total; '+fmt(m.freeMB)+' OS-reported free.'),
      text('GPU acceleration, VRAM and available storage: unknown. No GPU memory is added.'),
      text('Reserved RAM: '+fmt(plan.budget?.reserveMB)+'; estimated budget: '+fmt(plan.budget?.budgetMB)+'.')));
    if(!plan.catalogAvailable){
      view.append(text('The local Ollama catalog could not be verified. Start your trusted, installed Ollama service manually if needed, then Check this device again. No service was started.'));
      return;
    }
    view.append(node('h3','Installed local GGUF models'),
      text('Estimate only: disk bytes × 1.2–1.5 plus 512–1024 MiB for a single short 2048-context request. Actual memory and acceleration may differ; independently approved tasks may still run.'),
      text('No task-quality or latency measurements yet. All priorities use conservative smallest estimated footprint ordering. A short test is not a full benchmark or proof of agent tool support.',true));
    const list=node('ul');
    for(const c of plan.candidates)list.append(node('li',c.name+' · '+c.fit+' · '+(c.memory?fmt(c.memory.lowerMB)+'–'+fmt(c.memory.upperMB):'memory estimate unknown')));
    view.append(list);
    if(!plan.recommended){
      view.append(text(plan.task==='agents'?'No agent model recommended: structured tool support is not verified.':
        !plan.candidates.length?'No eligible local model installed. Install a trusted small GGUF model manually and check again.':
        'No model has a known estimated fit. Free memory before checking again, or leave local AI disabled.'));
      return;
    }
    const drawPlan=plan,eligible=plan.candidates.filter(c=>c.fit==='estimated-fit');
    const model=pick('Review local model',eligible.map(c=>[c.name,c.name]),plan.recommended);
    const cloud=node('input',null,{id:'local-ai-cloud-off',type:'checkbox'});
    const label=node('label',' I disabled Ollama cloud features.',{for:'local-ai-cloud-off'});label.prepend(cloud);
    const run=button('Review and run one synthetic test',async()=>{
      if(!out.isConnected||!run.isConnected||!view.contains(run)||busy||paused||cloud.checked!==true||plan!==drawPlan)return;
      const turn=++revision,selected={token:drawPlan.token,model:model.value,cloudDisabled:true};
      // Native consent and the single-use main ticket are the actual gate.
      // A rejected/cancelled test always needs a new device check.
      plan=null;run.disabled=true;model.disabled=true;cloud.disabled=true;setBusy(true);
      status.textContent='Waiting for native approval and one bounded test… Stop All cancels.';
      try{
        const result=await call('localSetupProbe',selected);
        if(!out.isConnected||revision!==turn)return;
        status.textContent=result?(result.passed?'Synthetic test passed.':'Synthetic test did not match the expected answer.')+
          ' '+result.model+' · '+result.elapsedMs+' ms · input '+(result.promptTokens??'unknown')+
          ' / output '+(result.outputTokens??'unknown')+' tokens reported. No model assignment saved.':'Synthetic test cancelled.';
        if(result?.passed)offerAssignment(result,turn);
      }catch{if(out.isConnected&&revision===turn)status.textContent='Synthetic test could not finish or its approval expired. No fallback or model assignment was made.';}
      finally{setBusy(false);}
    },true,true);
    cloud.addEventListener('change',()=>{if(run.isConnected&&plan===drawPlan)run.disabled=cloud.checked!==true||paused;});
    model.addEventListener('change',()=>{cloud.checked=false;run.disabled=true;});
    const navigation=(label,destination)=>{
      const link=button(label,()=>{if(out.isConnected&&link.isConnected&&view.contains(link))open(destination);});
      return link;
    };
    view.append(box(node('h3','Recommendation: '+plan.recommended),
      text('Smallest model whose upper estimated RAM fits the current conservative budget. Task support remains unverified.'),
      ...(plan.alternative?[text('Another estimated-fit candidate: '+plan.alternative)]:[]),
      row(model),text('Fixed synthetic prompt: '+examples[plan.task]),text('One request, 2048 context and 32 output tokens requested; no tools. You will see the exact request and model digest in a native approval dialog.'),
      label,row(run),text('Test results are temporary. A successful test can be followed by a separate native approval to save one Staff preference. Manual Crew Chat remains available.',true),
      ...(open?[row(navigation('Open Crew Chat','chat'),navigation('Back to Command Mode','command'))]:[])));
  }
  return out;
}
