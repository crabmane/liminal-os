// HR performance review. The owner reads one task/check evidence card, then explicitly
// accepts that exact record. A passed check and an accepted record are not quality scores.
export function performanceControls({call,say,node,button,row,text,box},a,active){
  const area=box(node('strong','Performance evidence'),text('Owner-accepted checked tasks support a read-only rank recommendation, not a promotion, model quality rating or permission. Open a saved record to review.',true));
  area.setAttribute('data-performance-agent',a.id);
  const body=node('div');
  const load=async()=>{
    try{
      const v=await call('harnessPerformance',a.id);
      if(!area.isConnected)return;
      render(v);
    }catch(err){if(area.isConnected)say(err.message);}
    finally{show.disabled=false;}
  };
  const show=button('Review performance',()=>{show.disabled=true;void load();});
  show.setAttribute('aria-label','Review performance for '+a.name);
  area.append(row(show),body);
  const label=r=>r.scripted?'Contains scripted steps (not AI).':'Recorded work; live model capability is not verified here.';
  const render=v=>{
    const bits=[node('h4',v.acceptedTotal+' owner-accepted checked task'+(v.acceptedTotal===1?'':'s')),
      text('One checked task can be accepted once. A passed check is evidence from during the task, not verification of final workspace bytes or overall correctness.',true)];
    const rank=v.progression;
    if(rank?.recommendationOnly===true){
      bits.push(box(node('strong','Recommended rank: '+rank.rankRecommendation),
        text(rank.experiencePoints+' verified-work experience points · '+rank.acceptedScriptedTotal+' scripted / '+rank.acceptedOtherTotal+' other checked tasks'),
        text(rank.nextRank?rank.nextRank.acceptedTasksRemaining+' additional accepted checked task(s) to '+rank.nextRank.name:'Highest recommendation reached.',true),
        text('A recommendation rewards accepted, checked work only; it never changes job title, model, tools or permissions. Scripted work is not AI performance.',true)));
    }
    if(v.invalidRecords)bits.push(text(v.invalidRecords+' stored review record(s) could not be validated or were duplicates and are not counted.',true));
    for(const r of v.accepted)bits.push(box(node('strong',r.title+' · '+r.project),text('Stored accepted review · check '+r.checkName+' passed · '+new Date(r.acceptedAt).toLocaleString()),
      text(label(r)+(r.detailRetained?'':' Detailed check cache no longer retained; linked check event remains.'),true)));
    if(!active||v.former){bits.push(text('Former employee: historical reviews only.',true));body.replaceChildren(...bits);return;}
    bits.push(node('h4','Recent eligible checked tasks'),text('Requires a completed task, a passed check run by its agent with an exact approval, and your separate acceptance. Searches up to 50 recent passed runs; older unlinked checks are not eligible.',true));
    if(!v.candidates.length)bits.push(text('No eligible unchecked review records here yet.',true));
    for(const c of v.candidates){
      const card=box(node('strong',c.title+' · '+c.project),text('Recorded check “'+c.checkName+'” passed (exit '+c.exitCode+').'),
        text('Task report (excerpt): '+(c.report||'No report text.')),
        text('Check output (excerpt): '+(c.checkOutput||'No output text.')),text(label(c),true));
      card.setAttribute('data-review-task',c.taskId);
      const accept=button('Accept checked task',async()=>{
        if(!card.isConnected)return;
        accept.disabled=true;
        try{
          await call('harnessPerformanceAccept',{agentId:c.agentId,taskId:c.taskId,checkRunId:c.checkRunId,fingerprint:c.fingerprint});
          if(area.isConnected){say('Accepted one checked task. Rank recommendation refreshed; no work, promotion or permissions changed.');await load();}
        }catch(err){if(area.isConnected){say(err.message);accept.disabled=false;}}
      },true);
      accept.setAttribute('aria-label','Accept checked task: '+c.title);
      card.append(row(accept));bits.push(card);
    }
    body.replaceChildren(...bits);
  };
  return area;
}
