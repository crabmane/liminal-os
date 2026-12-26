// Explicit owner search; no bodies, agent actions, or semantic inference.
const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=120&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v);
export function curtainRetrievalPanel({call,node,button,row,text,isCurrent,registerCleanup,say}){
  const section=node('section',null,{'aria-label':'Archivist memory retrieval'}),content=node('div'),result=node('div',null,{role:'status'});
  let generation=0,semanticTicket=null,semanticScope=null,disposed=false;
  const cancelling=new Map();
  const cancel=(s,t)=>{if(!s||!id(t))return Promise.resolve();if(cancelling.has(t))return cancelling.get(t);
    const task=(async()=>{for(let i=0;i<2;i++){let timer;try{const r=await Promise.race([Promise.resolve(call('harnessArchivistSemanticCancel',s.worldId,s.scope,t)),new Promise(r=>{timer=setTimeout(()=>r(null),300);})]);if(r?.ticket===t&&r.cancelled===true)return;}catch{}finally{clearTimeout(timer);}}
      say?.('Semantic cancellation could not be verified. Use Stop All; no late ranking will be shown.');})();cancelling.set(t,task);if(cancelling.size>32)cancelling.delete(cancelling.keys().next().value);return task;};
  const retire=()=>{void cancel(semanticScope,semanticTicket);semanticTicket=semanticScope=null;};
  registerCleanup?.(()=>{disposed=true;generation++;retire();result.replaceChildren();});
  const active=()=>!disposed&&section.isConnected&&isCurrent();
  const alive=n=>active()&&n===generation;
  const choose=button('Choose memory scope',async()=>{
    if(!active())return;
    retire();const n=++generation;
    content.replaceChildren(text('Reading current memory scopes…',true));result.replaceChildren();
    try{
      const ticket=await call('harnessArchivistMemoryScopes');
      if(!alive(n))return;
      if(ticket?.reason){content.replaceChildren(text(ticket.reason,true));return;}
      if(typeof ticket?.worldId!=='string'||typeof ticket.scope!=='string'||!Array.isArray(ticket.projects)||ticket.projects.length>100||ticket.projects.some(p=>!id(p?.id)||!label(p.name)))throw Error();
      const scope=node('select',null,{'aria-label':'Archivist memory scope'});
      scope.append(node('option','Choose an exact scope',{value:'',selected:true}),node('option','Colony knowledge only',{value:'colony'}));
      for(const p of ticket.projects)scope.append(node('option',p.name,{value:p.id}));
      const query=node('input',null,{'aria-label':'Literal memory search',maxlength:120});
      const changed=()=>{if(active()&&content.contains(scope)){retire();generation++;result.replaceChildren();}};
      scope.addEventListener('change',changed);query.addEventListener('input',changed);
      const find=button('Search selected memory',async()=>{
        if(!active()||!content.contains(scope)||!scope.value||!query.value.trim()||query.value.length>120)return;
        retire();const projectId=scope.value==='colony'?null:scope.value,q=query.value,start=++generation;
        if(projectId!==null&&!ticket.projects.some(p=>p.id===projectId))return;
        const same=()=>alive(start)&&content.contains(scope)&&scope.value===(projectId??'colony')&&query.value===q;
        result.replaceChildren(text('Searching stored titles and document/note text…',true));
        try{
          const r=await call('harnessArchivistMemorySearch',ticket.worldId,ticket.scope,{projectId,query:q});
          if(!same())return;
          if(r?.worldId!==ticket.worldId||r.scope!==ticket.scope||r.projectId!==projectId||r.query!==q||!Array.isArray(r.records)||r.records.length>20||typeof r.capped!=='boolean'||!Number.isInteger(r.omitted)||r.omitted<0||r.omitted+r.records.length>20)throw Error();
          const current=await call('harnessArchivistMemoryScopes');
          if(!same())return;
          if(current?.worldId!==ticket.worldId||current.scope!==ticket.scope||(projectId!==null&&!current.projects?.some(p=>p.id===projectId)))throw Error();
          const list=node('ul');
          for(const m of r.records){
            const c=m?.citation;
            if(!id(m?.id)||!label(m.title)||!['user','document','import','agent','task'].includes(m.source)||!Number.isSafeInteger(m.version)||m.version<1||
                c?.format!=='liminal-memory-citation/1'||c.memoryId!==m.id||c.version!==m.version||c.origin!==m.source||typeof c.sha256!=='string'||!/^[0-9a-f]{64}$/.test(c.sha256)||!['recorded-origin','task-unavailable','task-edited','task-mismatch','task-original-match','agent-task-linked','agent-task-unverified'].includes(c.status))throw Error();
            list.append(node('li',m.title+' · '+m.source+' · version '+m.version+' · '+c.status+' · memory '+m.id+' · SHA-256 '+c.sha256));
          }
          result.replaceChildren(text((r.capped?'More matches may exist. ':'Bounded search complete. ')+r.omitted+' malformed or ineligible matches omitted. These are stored revision fingerprints at search time, not proof of truth or a live revision view. Refresh manually after edits.',true),
            ...(list.children.length?[list]:[text('No eligible literal matches in this scope.',true)]));
          if(r.records.length)mountSemantic(ticket,r,same);

        }catch{if(same())result.replaceChildren(text('Memory search unavailable or scope changed. Choose the scope again.',true));}
      });
      content.replaceChildren(text(ticket.capped?'Only the first 100 listed projects are offered.':'Select colony or one project explicitly.',true),row(scope,query,find));
    }catch{if(alive(n))content.replaceChildren(text('Memory scopes unavailable. Reopen the Archive.',true));}
  });
  function mountSemantic(s,r,same){
    const panel=node('section',null,{'aria-label':'Optional local semantic review'}),status=node('p','No model request made.',{role:'status'}),out=node('div');
    const records=r.records.map(m=>({m,box:node('input',null,{type:'checkbox','aria-label':'Select memory '+m.title})}));
    const model=node('input',null,{'aria-label':'Installed embedding model',maxlength:120}),digest=node('input',null,{'aria-label':'Installed model SHA-256',maxlength:64}),dims=node('input',null,{'aria-label':'Embedding dimensions',type:'number',min:1,max:2048}),q=node('input',null,{'aria-label':'Semantic query',maxlength:512});
    let held=null,busy=false,receiptTimer=null,operation=0;
    const live=()=>same()&&panel.isConnected;
    const controls=()=>{for(const x of [...records.map(x=>x.box),model,digest,dims,q])x.disabled=busy||!!held;prepare.disabled=busy||!!held;run.disabled=busy||!held||held.approved===true;dispatch.disabled=busy||!held||held.approved!==true;stop.disabled=!held;};
    const prepare=button('Prepare semantic review',async()=>{
      if(!live()||busy||held)return;
      out.replaceChildren();
      const selected=records.filter(x=>x.box.checked).map(({m})=>({id:m.id,version:m.version,sha256:m.citation.sha256}));
      if(!selected.length||selected.length>8||!q.value.trim()||!model.value.trim()||!/^([a-f0-9]{64})$/.test(digest.value)||!Number.isInteger(Number(dims.value))||Number(dims.value)<1||Number(dims.value)>2048){status.textContent='Choose 1–8 current records and enter exact installed model, digest, dimensions and query.';return;}
      const op=++operation;busy=true;controls();let p;
      try{p=await call('harnessArchivistSemanticPrepare',s.worldId,s.scope,{projectId:r.projectId,literalQuery:r.query,query:q.value,selected,model:model.value,digest:digest.value,dimensions:Number(dims.value)});
        if(!live()||operation!==op){void cancel(s,p?.ticket);return;}
        if(!id(p?.ticket)||p.status!=='prepared-no-dispatch'||p.worldId!==s.worldId||p.projectId!==r.projectId||p.model!==model.value||p.count!==selected.length)throw Error();
        held={ticket:p.ticket,selected};semanticTicket=p.ticket;semanticScope=s;status.textContent='Prepared without dispatch. Native consent will show the exact snippets and query.';
      }catch{if(live()&&operation===op)status.textContent='Semantic review unavailable; no model request started.';if(id(p?.ticket))void cancel(s,p.ticket);}
      finally{if(live()&&operation===op){busy=false;controls();}}
    });
    const run=button('Review exact semantic input',async()=>{
      if(!live()||busy||!held||held.approved)return;
      const p=held,op=++operation;busy=true;controls();status.textContent='Awaiting separate native consent…';
      try{
        const a=await call('harnessArchivistSemanticConsent',s.worldId,s.scope,p.ticket);
        if(!live()||held!==p){void cancel(s,p.ticket);return;}
        if(a?.ticket!==p.ticket||!['approved-awaiting-lease','cancelled','stopped'].includes(a.status))throw Error();
        if(a.status!=='approved-awaiting-lease'){held=null;semanticTicket=semanticScope=null;status.textContent='Semantic review '+a.status+'. No model request started.';return;}
        p.approved=true;status.textContent='Approved. Click Dispatch approved semantic review within five seconds.';
        receiptTimer=setTimeout(()=>{if(live()&&held===p&&!busy){held=null;retire();status.textContent='Approval expired; prepare again. No model request started.';controls();}},5000);receiptTimer.unref?.();
      }catch{if(live()&&held===p&&operation===op){status.textContent='Semantic consent unavailable; no model request started.';held=null;semanticTicket=semanticScope=null;}void cancel(s,p.ticket);}
      finally{if(live()&&operation===op){busy=false;controls();}}
    });
    const dispatch=button('Dispatch approved semantic review',async()=>{
      if(!live()||busy||!held||held.approved!==true)return;
      const p=held,op=++operation;p.approved=false;clearTimeout(receiptTimer);busy=true;controls();status.textContent='Waiting for bounded local estimates…';
      try{
        const z=await call('harnessArchivistSemanticDispatch',s.worldId,s.scope,p.ticket);
        if(!live()||held!==p)return;
        const x=z?.result;if(z?.ticket!==p.ticket||z.status!=='complete'||x?.kind!=='local-model-cosine-estimate'||x.model!==model.value||x.digest!==digest.value||x.dimensions!==Number(dims.value)||x.projectId!==r.projectId||!Array.isArray(x.ranking)||x.ranking.length!==p.selected.length||new Set(x.ranking.map(a=>a.id)).size!==p.selected.length||x.ranking.some(a=>!p.selected.some(b=>a.id===b.id&&a.version===b.version&&a.sha256===b.sha256)||typeof a.score!=='number'||!Number.isFinite(a.score)||a.score< -1||a.score>1||!label(a.title)))throw Error();
        out.replaceChildren(...x.ranking.map(a=>text(a.title+' · cosine '+a.score.toFixed(4))),text('Local-model estimate, not relevance proof. '+(x.usageSource==='reported'?'Reported input tokens: '+x.inputTokens:'Token usage unknown')+'. No vectors saved.',true));status.textContent='Semantic estimates received.';
      }catch{if(live()&&held===p&&operation===op)status.textContent='Semantic review stopped or unavailable; no ranking established.';void cancel(s,p.ticket);}
      finally{if(live()&&held===p&&operation===op){held=null;semanticTicket=semanticScope=null;busy=false;controls();}}
    });
    const stop=button('Cancel semantic review',()=>{if(!held)return;const p=held;operation++;clearTimeout(receiptTimer);held=null;busy=false;retire();out.replaceChildren();status.textContent='Cancellation requested. A local daemon may still be processing; Stop All if unverified.';controls();});
    const changed=()=>{if(live()&&!busy&&!held){out.replaceChildren();status.textContent='Inputs changed. Prepare a new review; no ranking is current.';}};
    for(const field of [...records.map(x=>x.box),model,digest,dims,q]){field.addEventListener('input',changed);field.addEventListener('change',changed);}
    panel.append(node('h4','Optional local semantic review'),text('Select 1–8 literal matches; manually enter the installed local embedding model tag, exact SHA-256 digest and dimensions. No model discovery, installation or network request before native consent.',true),...records.map(x=>row(x.box,text(x.m.title))),row(model,digest,dims,q),row(prepare,run,dispatch,stop),status,out);result.append(panel);controls();
  }
  section.append(node('h3','Archivist · Literal memory retrieval'),text('Search current stored titles and text in the selected scope only. Exact, case-sensitive substring, not semantic or forgotten-memory discovery. Up to 20 matches; titles, source kinds, current versions and revision fingerprints only. No bodies, old versions, agent-only or department-only records, former staff, reserved business/coaching records, or unverifiable task links. Nothing is sent, written or executed.',true),row(choose),content,result);
  return section;
}
