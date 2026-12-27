// Explicit owner advisory review. Never executes model text or exposes raw
// provider configuration. Only the trusted native dialog authorizes a run.
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const digest=x=>typeof x==='string'&&x.length===64&&/^[0-9a-f]{64}$/.test(x);
const size=x=>typeof x==='string'?new TextEncoder().encode(x).length:Infinity;
const safe=(x,n)=>typeof x==='string'&&x.length<=n&&size(x)<=n&&x.trim().length>0&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(x);
const labels=Object.freeze({'openai-advisory':'OpenAI API','gemini-advisory':'Google Gemini API','anthropic-advisory':'Anthropic Claude API'});
const isExternal=k=>Object.hasOwn(labels,k);
const label=a=>a.scripted?'scripted (not AI)':(a.external?labels[a.kind]+' · ':'')+a.model;
const providerNames=agents=>[...new Set(agents.filter(a=>a.external).map(a=>labels[a.kind]))].join(', ');
const agentOk=x=>x&&uuid(x.agentId)&&safe(x.name,160)&&safe(x.profession,160)&&digest(x.configRevision)&&
  (x.kind==='scripted'&&x.scripted===true&&x.model===null&&x.external===false||(x.kind==='ollama'||isExternal(x.kind))&&x.scripted===false&&safe(x.model,128)&&x.external===isExternal(x.kind));
const projectOk=x=>x&&uuid(x.id)&&safe(x.name,120);
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
function responseOk(r,a){
  if(!agentOk(r)||r.agentId!==a.agentId||r.configRevision!==a.configRevision||r.name!==a.name||r.profession!==a.profession||r.kind!==a.kind||r.model!==a.model||r.external!==a.external||
    typeof r.text!=='string'||r.text.length>1024||size(r.text)>1024||!r.text.trim()||!r.usage||!['reported','reported-partial','estimated-visible','unknown','scripted'].includes(r.usage.kind))return false;
  const u=r.usage;
  if(a.scripted)return u.kind==='scripted'&&u.input===0&&u.output===0&&r.finish==='scripted';
  if(a.external)return ['stop','length'].includes(r.finish)&&['reported','reported-partial','unknown'].includes(u.kind)&&(u.input===null||count(u.input,1000000000))&&(u.output===null||count(u.output,256));
  return ['stop','length','unknown'].includes(r.finish)&&(u.kind==='unknown'?u.input===null&&u.output===null:['reported','estimated-visible'].includes(u.kind)&&count(u.input,4096)&&count(u.output,256));
}
function usage(u){
  if(u.kind==='scripted')return 'Scripted fixture (not AI); no inference tokens.';
  if(u.kind==='unknown')return 'Token usage unknown.';
  if(u.kind==='reported-partial')return 'Partially provider-reported: '+(u.input??'unknown')+' input / '+(u.output??'unknown')+' output tokens. Actual API charges unknown.';
  return (u.kind==='reported'?'Provider-reported':'Estimated visible text only')+': '+u.input+' input / '+u.output+' output tokens. No cost estimate.';
}
export function curtainAdvisoryPanel({call,node,button,row,text,box,open,registerCleanup,say}){
  const section=node('section',null,{'aria-label':'Advisory-only Council'}),body=node('div'),status=node('p','No advisory selected.',{role:'status','aria-live':'polite'});
  let disposed=false,busy=false,seq=0,scope=null,held=null,runTicket=null,sourceRunId=null,synthesisTicket=null,sourceTimer=null;
  const active=()=>!disposed&&section.isConnected;
  const same=(v,s)=>v&&v.worldId===s.worldId&&v.scope===s.scope;
  const cancelling=new Map();
  const warning='Advisory cancellation could not be verified. Use Stop All to invalidate outstanding work; no late answers will be shown.';
  function reportUnverified(){if(active())status.textContent=warning;else say?.(warning);}
  function cancelRemote(s,t,notify=false){
    if(!s||!uuid(t))return Promise.resolve(false);
    const key=JSON.stringify([s.worldId,s.scope,t]);
    let entry=cancelling.get(key);
    if(!entry){
      if(cancelling.size>=32){
        const old=[...cancelling].find(([,v])=>v.settled);
        if(old)cancelling.delete(old[0]);
        else{if(notify)reportUnverified();return Promise.resolve(false);}
      }
      entry={settled:false,notified:false,task:null};
      entry.task=(async()=>{
        for(let attempt=0;attempt<2;attempt++){
          let timer;
          try{
            const reply=await Promise.race([Promise.resolve(call('harnessAdvisoryCancel',s.worldId,s.scope,t)),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),300);})]);
            if(same(reply,s)&&reply.ticket===t&&['cancel-requested','not-active'].includes(reply.status))return true;
          }catch{}finally{if(timer!==undefined)clearTimeout(timer);}
        }
        return false;
      })();
      cancelling.set(key,entry);void entry.task.then(()=>entry.settled=true);
    }
    if(notify&&!entry.notified){entry.notified=true;void entry.task.then(ok=>{if(!ok)reportUnverified();});}
    return entry.task;
  }
  function forgetSource(s,notify=false){
    clearTimeout(sourceTimer);sourceTimer=null;
    void cancelRemote(s,synthesisTicket??sourceRunId,notify);sourceRunId=synthesisTicket=null;
  }
  function cleanup(){if(disposed)return;disposed=true;seq++;void cancelRemote(scope,runTicket??held?.ticket,true);forgetSource(scope,true);scope=held=runTicket=null;body.replaceChildren();status.textContent='';}
  registerCleanup?.(cleanup);
  const load=button('Choose advisory project and crew',async()=>{
    if(!active()||busy)return;const serial=++seq;cancelRemote(scope,held?.ticket);forgetSource(scope,true);scope=held=null;
    busy=true;load.disabled=true;body.replaceChildren();status.textContent='Reading the already-open roster…';
    try{
      const v=await call('harnessAdvisoryList');if(!active()||serial!==seq)return;
      if(v?.reason){status.textContent='Open this world’s Harness and resume dispatch first. No runtime was started.';return;}
      if(!v||typeof v.worldId!=='string'||!uuid(v.scope)||!Array.isArray(v.projects)||v.projects.length>100||!v.projects.every(projectOk)||!Array.isArray(v.agents)||v.agents.length>100||!v.agents.every(agentOk))throw Error();
      scope={worldId:v.worldId,scope:v.scope};busy=false;mount(v);
    }catch{if(active()&&serial===seq)status.textContent='Advisory roster unavailable.';}
    finally{if(active()&&serial===seq){busy=false;load.disabled=false;}}
  });
  section.append(node('h3','Advisory-only Council'),text('One-use private review from 2–4 existing eligible local Ollama, text-only scripted or explicitly configured official OpenAI, Google Gemini or Anthropic Claude API participants. External data and possible charges require separate native consent. The local endpoint may relay data elsewhere; local processing, model availability and cost are not verified. No tools, task, memory, file, publication, or automatic synthesis.',true),
    row(load,button('Ordinary disabled Council workflow',()=>open('curtainCouncil')),button('Back to Curtain Archive',()=>open('curtainArchive'))),status,body);
  function mount(v){
    if(!v.projects.length||v.agents.length<2){status.textContent='Need an existing project and two eligible active participants. Only fixed local Ollama, text-only scripted or canonical official OpenAI, Google Gemini or Anthropic Claude API configurations qualify.';return;}
    const s=scope,select=(label,items)=>{const x=node('select',null,{'aria-label':label});x.append(node('option','Choose…',{value:'',selected:true}));for(const [id,labelText] of items)x.append(node('option',labelText,{value:id}));return x;};
    const project=select('Advisory project',v.projects.map(p=>[p.id,p.name]));
    const agents=Array.from({length:4},(_,i)=>select('Advisory participant '+(i+1),v.agents.map(a=>[a.agentId,a.name+' · '+label(a)])));
    const agenda=node('input',null,{type:'text',maxlength:1200,'aria-label':'Advisory agenda'});
    const summary=node('div',null,{'aria-label':'Advisory preview'}),results=node('div',null,{'aria-label':'Individual advisory responses'}),synthesis=node('div',null,{'aria-label':'Local synthesis suggestion'});
    const consent=node('input',null,{type:'checkbox','aria-label':'Approve this exact advisory preview'});
    const fields=[project,...agents,agenda],mounted=()=>active()&&scope===s&&body.contains(project);
    const clearPreview=()=>{cancelRemote(s,held?.ticket);forgetSource(s,true);synthesis.replaceChildren();held=null;consent.checked=false;summary.replaceChildren();results.replaceChildren();controls();};
    function controls(){
      load.disabled=busy;for(const f of fields)f.disabled=busy;
      preview.disabled=busy;const names=providerNames(agents.map(a=>v.agents.find(x=>x.agentId===a.value)).filter(Boolean));preview.textContent=names?'Preview advisory ('+names+')':'Preview local advisory';consent.disabled=busy||!held;run.disabled=busy||!held||!consent.checked;run.textContent=held?.requiresExternalApproval?'Run advisory ('+providerNames(held.agents)+' consent)':'Run local advisory';
      cancel.disabled=!runTicket;
    }
    const preview=button('Preview local advisory',async()=>{
      if(!mounted()||busy)return;clearPreview();
      const selected=agents.map(a=>v.agents.find(x=>x.agentId===a.value)).filter(Boolean),input={projectId:project.value,agents:selected.map(a=>({agentId:a.agentId,configRevision:a.configRevision})),agenda:agenda.value};
      if(!uuid(input.projectId)||selected.length<2||new Set(selected.map(a=>a.agentId)).size!==selected.length||!safe(input.agenda,1200)){status.textContent='Choose a project, two to four distinct participants and a one-line agenda.';return;}
      const serial=++seq;busy=true;controls();status.textContent='Checking the exact local preview…';
      let p;
      try{
        p=await call('harnessAdvisoryPreview',s.worldId,s.scope,input);
        if(!mounted()||seq!==serial){if(same(p,s))void cancelRemote(s,p.ticket,true);return;}
        if(!same(p,s)||!uuid(p.ticket)||p.requiresApproval!==true||!projectOk(p.project)||p.project.id!==input.projectId||p.agenda!==input.agenda.trim()||
          !Array.isArray(p.agents)||p.agents.length!==selected.length||p.agents.some((a,i)=>!agentOk(a)||a.agentId!==selected[i].agentId||a.configRevision!==selected[i].configRevision||a.kind!==selected[i].kind||a.model!==selected[i].model||a.external!==selected[i].external||a.name!==selected[i].name||a.profession!==selected[i].profession)||
          p.requiresExternalApproval!==selected.some(a=>a.external===true)||p.limits?.maxCalls!==selected.length||p.limits.maxOutputTokensEach!==256||p.limits.maxAcceptedBytesEach!==1024||p.limits.maxCallMs!==30000||p.limits.maxTotalMs!==120000)throw Error();
        held=p;status.textContent='Preview ready. No model call has started.';
        summary.replaceChildren(box(node('strong','Exact advisory preview'),text('Project: '+p.project.name),text('Owner agenda: '+p.agenda),...p.agents.map(a=>text(a.name+' · '+a.profession+' · '+label(a))),
          text(p.requiresExternalApproval?providerNames(p.agents)+' will receive the exact agenda, its selected participant profession and fixed advisory instruction at each official endpoint. Separate external consent lists all recipients; actual charges unknown.':'No external API participant selected.',true),text(p.limits.maxCalls+' independent calls maximum; 256 requested output tokens and 1 KiB accepted answer each, 30 seconds each / 120 seconds total. No cost estimate. Native confirmation is next.',true)));
      }catch{if(same(p,s))cancelRemote(s,p.ticket);if(mounted()&&seq===serial)status.textContent='Preview refused. Load a fresh roster.';}
      finally{if(mounted()&&seq===serial){busy=false;controls();}}
    });
    const run=button('Run local advisory',async()=>{
      if(!mounted()||busy||!held||!consent.checked)return;
      const p=held,ticket=p.ticket,serial=++seq;held=null;runTicket=ticket;consent.checked=false;busy=true;controls();results.replaceChildren();status.textContent='Awaiting native owner consent or individual advisory replies…';
      try{
        const approved=await call('harnessAdvisoryRun',s.worldId,s.scope,ticket);
        if(!mounted()||seq!==serial){
          // A late native receipt is not dispatch authority in a detached
          // panel, even when every cancellation IPC was lost.
          if(same(approved,s)&&approved.ticket===ticket&&approved.status==='approved-awaiting-dispatch')void cancelRemote(s,ticket,true);
          return;
        }
        if(!same(approved,s)||approved.ticket!==ticket||!Array.isArray(approved.responses)||approved.responses.length!==0||approved.attempted!==0||
          !['approved-awaiting-dispatch','cancelled','stopped'].includes(approved.status))throw Error();
        if(approved.status!=='approved-awaiting-dispatch'){status.textContent='Advisory '+approved.status+'. No model call started.';return;}
        // Still the exact mounted panel after the native owner approved.
        const r=await call('harnessAdvisoryDispatch',s.worldId,s.scope,ticket);
        if(!mounted()||seq!==serial){if(same(r,s))void cancelRemote(s,r.sourceRunId,true);return;}
        if(!same(r,s)||r.ticket!==ticket||!Array.isArray(r.responses)||!count(r.attempted,p.agents.length)||!['complete','cancelled','stopped'].includes(r.status))throw Error();
        if(r.status!=='complete'){if(r.responses.length)throw Error();status.textContent='Advisory '+r.status+'. No answers released; an already-sent request may have run.';return;}
        if(r.attempted!==p.agents.length||r.responses.length!==p.agents.length||r.responses.some((x,i)=>!responseOk(x,p.agents[i])))throw Error();
        status.textContent='Independent advisory answers received. No tasks or further actions started.';
        results.replaceChildren(...r.responses.map(x=>box(node('strong',x.name+' · '+label(x)),text(x.text),text(usage(x.usage)+(x.external?' Actual '+labels[x.kind]+' charges unknown.':''),true),...(x.finish==='length'?[text('Output length limit reported; answer may be truncated.',true)]:[]))));
        if(uuid(r.sourceRunId)){sourceRunId=r.sourceRunId;mountSynthesis(r.responses);}
      }catch{void cancelRemote(s,ticket,true);if(mounted()&&seq===serial){results.replaceChildren();status.textContent='Advisory result unavailable; no answers released.';}}
      finally{if(mounted()&&seq===serial){runTicket=null;busy=false;controls();}}
    },true);
    const cancel=button('Cancel advisory',async()=>{
      if(!mounted()||!runTicket)return;const ticket=runTicket,serial=++seq;runTicket=null;busy=false;summary.replaceChildren();results.replaceChildren();forgetSource(s,true);synthesis.replaceChildren();controls();status.textContent='Cancel requested. No late answers will be shown.';
      const ok=await cancelRemote(s,ticket);
      if(!ok){if(mounted()&&seq===serial)status.textContent=warning;else if(!active())say?.(warning);}
    });
    function mountSynthesis(answers){
      const source=sourceRunId,locals=v.agents.filter(a=>!a.external),selected=answers.map((a,i)=>node('input',null,{type:'checkbox','aria-label':'Include advisory answer '+(i+1)}));
      const crew=select('Local synthesis participant',locals.map(a=>[a.agentId,a.name+' · '+label(a)]));
      const review=node('div'),message=node('p','Optional separate local synthesis. Select two to four exact public answers.',{role:'status'}),approve=node('input',null,{type:'checkbox','aria-label':'Approve exact synthesis preview'});
      let proposal=null;
      const live=()=>mounted()&&sourceRunId===source;
      const end=()=>{sourceRunId=synthesisTicket=null;};
      function update(){const locked=busy||!!proposal;crew.disabled=locked;for(const c of selected)c.disabled=locked;prepare.disabled=locked;approve.disabled=busy||!proposal;execute.disabled=busy||!proposal||!approve.checked;}
      const prepare=button('Preview local synthesis',async()=>{
        if(!live()||busy||proposal)return;
        const a=locals.find(a=>a.agentId===crew.value),chosen=answers.filter((_,i)=>selected[i].checked);
        if(!a||chosen.length<2){message.textContent='Choose an existing local participant and at least two answers.';return;}
        const serial=++seq;busy=true;controls();update();let p;
        try{
          p=await call('harnessAdvisorySynthesisPreview',s.worldId,s.scope,{sourceRunId:source,selectedAnswerIds:chosen.map(b=>b.agentId),synthesisAgentId:a.agentId,synthesisConfigRevision:a.configRevision});
          if(!live()||seq!==serial){if(same(p,s))void cancelRemote(s,p.ticket,true);return;}
          if(!same(p,s)||!uuid(p.ticket)||p.sourceRunId!==source||!p.requiresSeparateApproval||!p.requiresSharedCouncilLease||p.synthesisAgentId!==a.agentId||p.synthesisConfigRevision!==a.configRevision||p.providerKind!==a.kind||p.model!==a.model||p.scripted!==a.scripted||!Array.isArray(p.answers)||p.answers.length!==chosen.length||p.answers.some((b,i)=>b.answerId!==chosen[i].agentId||b.text!==chosen[i].text||b.providerKind!==chosen[i].kind||b.model!==chosen[i].model||b.external!==chosen[i].external)||p.maxOutputTokens!==256||p.timeoutMs!==30000||p.maxVisibleBytes!==1024)throw Error();
          proposal=p;synthesisTicket=p.ticket;review.replaceChildren(text('Exact selected text:'),...p.answers.map((x,i)=>box(text('Answer '+(i+1)),text(x.text))),text('Recipient: '+label(a)+(a.scripted?'':' at 127.0.0.1:11434. A local daemon may relay data externally; costs unknown.'),true));
          message.textContent='Synthesis preview ready. No additional model call has started.';
        }catch{if(same(p,s))void cancelRemote(s,p.ticket,true);if(live()&&serial===seq)message.textContent='Synthesis preview unavailable. Start a fresh advisory review.';}
        finally{if(live()&&seq===serial){busy=false;controls();update();}}
      });
      const execute=button('Run local synthesis',async()=>{
        if(!live()||busy||!proposal||!approve.checked)return;
        const p=proposal,ticket=p.ticket,serial=++seq;runTicket=ticket;busy=true;controls();update();message.textContent='Awaiting separate native synthesis consent…';
        try{
          const a=await call('harnessAdvisoryRun',s.worldId,s.scope,ticket);
          if(!live()||seq!==serial){if(same(a,s)&&a.ticket===ticket&&a.status==='approved-awaiting-dispatch')void cancelRemote(s,ticket,true);return;}
          if(!same(a,s)||a.ticket!==ticket||a.attempted!==0||a.responses?.length!==0||!['approved-awaiting-dispatch','cancelled','stopped'].includes(a.status))throw Error();
          if(a.status!=='approved-awaiting-dispatch'){message.textContent='Synthesis '+a.status+'. No model call started.';return;}
          const r=await call('harnessAdvisoryDispatch',s.worldId,s.scope,ticket);
          if(!live()||seq!==serial)return;
          if(!same(r,s)||r.ticket!==ticket||r.responses?.length!==0||!['complete','cancelled','stopped'].includes(r.status))throw Error();
          if(r.status!=='complete'){message.textContent='Synthesis '+r.status+'. No suggestion released.';return;}
          const x=r.suggestion,u=x?.usage;
          if(r.attempted!==1||x?.kind!=='synthesis-suggestion'||x.verifiedConsensus!==false||x.autoExecute!==false||x.providerKind!==p.providerKind||x.model!==p.model||x.scripted!==p.scripted||x.cost!=='unknown'||typeof x.text!=='string'||!x.text.trim()||size(x.text)>1024||!u||!['reported','estimated-visible','unknown','scripted'].includes(u.source)||!['stop','length','unknown','scripted'].includes(x.finish)||!(u.input===null||count(u.input,4096))||!(u.output===null||count(u.output,256)))throw Error();
          review.replaceChildren(box(node('strong','Synthesis suggestion — not verified consensus'),text(x.text),text(usage({kind:u.source,input:u.input,output:u.output}),true),text('No action started.',true)));
          message.textContent='Optional synthesis suggestion received.';
        }catch{void cancelRemote(s,ticket,true);if(live()&&seq===serial)message.textContent='Synthesis result unavailable; no suggestion released.';}
        finally{if(live()&&seq===serial){end();runTicket=null;busy=false;controls();crew.disabled=true;for(const c of selected)c.disabled=true;prepare.disabled=execute.disabled=approve.disabled=true;}}
      },true);
      approve.addEventListener('change',update);
      synthesis.replaceChildren(node('h3','Optional local synthesis'),text('Separate owner approval; selected public text only, no automatic consensus or action.',true),...answers.map((a,i)=>row(selected[i],text('Answer '+(i+1)+' · '+a.name))),crew,row(prepare),review,row(approve,text('I approve requesting native synthesis consent.')),row(execute),message);update();
      sourceTimer=setTimeout(()=>{if(!mounted())return;const pending=live();seq++;if(pending)void cancelRemote(s,runTicket??synthesisTicket??source,true);end();sourceTimer=null;runTicket=null;busy=false;results.replaceChildren();synthesis.replaceChildren();status.textContent='Advisory synthesis source expired. Start a fresh review.';controls();},120000);
      sourceTimer.unref?.();
    }
    for(const f of fields){f.addEventListener('change',clearPreview);f.addEventListener('input',clearPreview);}
    consent.addEventListener('change',controls);
    body.replaceChildren(text(v.omitted?'Roster capped. Select from these eligible participants.':'Select from the eligible opened-world roster.',true),text('Project'),project,...agents.flatMap((a,i)=>[text('Participant '+(i+1)+(i>=2?' (optional)':'')),a]),text('One-line agenda, no secrets or private data'),agenda,row(preview),summary,row(consent,text('I approve requesting native consent for this exact preview.')),row(run,cancel),results,synthesis);
    status.textContent='Select the project, participants and agenda.';controls();
  }
  return section;
}
