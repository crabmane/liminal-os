// Explicit owner search; no bodies, agent actions, or semantic inference.
const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=120&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v);
export function curtainRetrievalPanel({call,node,button,row,text,isCurrent}){
  const section=node('section',null,{'aria-label':'Archivist memory retrieval'}),content=node('div'),result=node('div',null,{role:'status'});
  let generation=0;
  const active=()=>section.isConnected&&isCurrent();
  const alive=n=>active()&&n===generation;
  const choose=button('Choose memory scope',async()=>{
    if(!active())return;
    const n=++generation;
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
      const changed=()=>{if(active()&&content.contains(scope)){generation++;result.replaceChildren();}};
      scope.addEventListener('change',changed);query.addEventListener('input',changed);
      const find=button('Search selected memory',async()=>{
        if(!active()||!content.contains(scope)||!scope.value||!query.value.trim()||query.value.length>120)return;
        const projectId=scope.value==='colony'?null:scope.value,q=query.value,start=++generation;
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
        }catch{if(same())result.replaceChildren(text('Memory search unavailable or scope changed. Choose the scope again.',true));}
      });
      content.replaceChildren(text(ticket.capped?'Only the first 100 listed projects are offered.':'Select colony or one project explicitly.',true),row(scope,query,find));
    }catch{if(alive(n))content.replaceChildren(text('Memory scopes unavailable. Reopen the Archive.',true));}
  });
  section.append(node('h3','Archivist · Literal memory retrieval'),text('Search current stored titles and text in the selected scope only. Exact, case-sensitive substring, not semantic or forgotten-memory discovery. Up to 20 matches; titles, source kinds, current versions and revision fingerprints only. No bodies, old versions, agent-only or department-only records, former staff, reserved business/coaching records, or unverifiable task links. Nothing is sent, written or executed.',true),row(choose),content,result);
  return section;
}
