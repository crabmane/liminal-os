// A personnel file inside the HR Department: job title, rank, experience and the owner's reviews.
// Experience is the harness's own count of finished, approved and checked work. A title and a rank
// are names on the file: this module offers no control that changes what an agent may do.
const WORDS={commended:'Commend',noted:'Note for',corrected:'Correct'};
// Files the person has opened stay open when the panel is drawn again after an action.
const OPEN=new Set();

export function personnelFile(ctx,book,a,active){
  const {call,act,say,node,button,row,text}=ctx;
  const f=book.files[a.id], out=node('details',null,{class:'hr-file','data-personnel':a.id});
  if(!f)return out;
  out.open=OPEN.has(a.id);
  out.addEventListener('toggle',()=>{if(out.open)OPEN.add(a.id);else OPEN.delete(a.id);});
  const c=f.xp.count;
  const summary=node('summary','Personnel file · '+f.rank.name+' · '+f.xp.total+' experience · level '+f.autonomy.level+(f.autonomy.suspended?' · suspended':''));
  summary.setAttribute('aria-label',summary.textContent+' · '+a.name);
  out.append(summary,
    text('Autonomy level '+f.autonomy.level+': '+f.autonomy.name+'. '+f.autonomy.allows+(f.autonomy.suspended?' Suspended: no new task is given and none queued is started.':'')),
    text((f.title||'No job title')+' · '+f.rank.name),
    text('Experience '+f.xp.total+' from verified work: '+c.tasks+' task(s), '+c.subtasks+' delegated task(s), '+c.approvedWrites+' approved write(s), '+c.passedChecks+' passed check(s), '+c.commendations+' commendation(s).',true));
  if(f.xp.scriptedTasks)out.append(text(f.xp.scriptedTasks+' scripted (not AI) task(s) earn no experience.',true));
  out.append(text(f.next?'This supports '+f.eligible.name+'. '+f.next.name+' needs '+f.next.short+' more.':'This supports '+f.eligible.name+', the top of the ladder.',true),
    text('A title and a rank are names on this file. They change no tool, approval, budget or permission.',true));
  for(const r of f.reviews.slice(0,5))out.append(text(new Date(r.at).toISOString().slice(0,10)+' · '+r.rating+(r.note?' · '+r.note:''),true));
  if(!active)return out;
  const title=node('input',null,{type:'text',maxlength:book.limits.title,'aria-label':'Job title for '+a.name});
  title.value=f.title;
  out.append(row(title,button('Save title for '+a.name,()=>act(async()=>{await call('harnessPersonnelTitle',a.id,title.value,f.revision);say('Title saved.');}))));
  const moves=[], up=book.ranks[f.rank.index+1], down=book.ranks[f.rank.index-1];
  if(up)moves.push(button('Promote '+a.name+' to '+up.name,()=>act(async()=>{
    await call('harnessPersonnelRank',a.id,up.index,f.revision);say(a.name+' is now '+up.name+'. Nothing else changed.');
  }),false,f.eligible.index<up.index));
  if(down)moves.push(button('Move '+a.name+' down to '+down.name,()=>act(async()=>{
    await call('harnessPersonnelRank',a.id,down.index,f.revision);say(a.name+' is now '+down.name+'. Nothing else changed.');
  })));
  if(moves.length)out.append(row(...moves));
  // How far this agent may go. Only these controls change it, and each names the level it sets.
  const level=node('select',null,{'aria-label':'Autonomy level for '+a.name});
  for(const l of book.levels)level.append(node('option',l.level+' · '+l.name,{value:String(l.level),...(l.level===f.autonomy.level?{selected:''}:{})}));
  const picked=()=>Number([...level.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??level.value);
  out.append(row(level,button('Set level for '+a.name,()=>act(async()=>{
    const set=await call('harnessAutonomySet',a.id,picked(),f.revision);say(a.name+' is at autonomy level '+set.level+': '+set.name+'.');
  })),button((f.autonomy.suspended?'Reinstate ':'Suspend ')+a.name,()=>act(async()=>{
    const set=await call('harnessAutonomySuspend',a.id,f.revision,!f.autonomy.suspended);say(a.name+(set.suspended?' is suspended. Finished work stays on file.':' is reinstated.'));
  }))));
  const note=node('input',null,{type:'text',maxlength:book.limits.note,'aria-label':'Review note for '+a.name,placeholder:'What you saw in their work'});
  out.append(row(note,...book.ratings.map(rating=>button(WORDS[rating]+' '+a.name,()=>act(async()=>{
    await call('harnessPersonnelReview',a.id,{rating,note:note.value});say('Review saved on '+a.name+"'s file.");
  })))));
  return out;
}
