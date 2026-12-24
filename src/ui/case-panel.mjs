// The casebook: the optional case of the missing Platform 13. It is fiction, kept in the colony
// save and apart from project history. The page shows the ticket, the three leads, what has been
// put in the casebook, the last train's scene and the choice at its end. Nothing here reads a
// file, changes a clock, shows a fake error or runs code, and no task waits for any of it.

const BEAT_MS=2600;
// Where the scene's reader stands: how many of its lines are shown, and whether they are being
// played. The scene needs no wait: Next line and Skip to the end work at any moment.
const stage={shown:Infinity,playing:false};
let timer=null;
const halt=()=>{if(timer)clearInterval(timer);timer=null;};
// Start the scene from its first line. With less motion asked for it starts paused.
export function startScene({calm=false}={}){halt();stage.shown=1;stage.playing=!calm;}
export function endScene(){halt();stage.shown=Infinity;stage.playing=false;}
export const sceneState=()=>({...stage});

const TICKET={
  booth:'The ticket is still at the booth at 12 Hypernet Transit Hub.',
  taken:'You carry the ticket. It has tomorrow’s date.',
  placed:'The ticket lies over the directory at 01. The blank strip between Botanical and Hypernet has turned silver.',
};

export async function casePanel({call,act,say,node,button,row,text,box,go}){
  halt();
  const out=node('div',null,{class:'colony casebook','data-casebook':''});
  const v=await call('caseBook');
  const named=(label,fn,aria,primary=false)=>{const b=button(label,fn,primary);if(aria)b.setAttribute('aria-label',aria);return b;};
  const step=(input,after)=>()=>act(async()=>{const r=await call('caseStep',input);after?.(r);say(r.said);});
  const goTo=(m)=>named('Go to '+m.n,()=>go?.(m.at),'Go to '+m.n+' '+m.place);
  out.append(text('Optional story · fiction. '+v.safety,true));
  out.append(bureauBox({node,button,row,text,box}, v.bureau??{enabled:false},step));

  if(v.shelved){
    out.append(box(node('strong','The case is put away.'),node('span','Nothing is lost: the ticket, the leads and the casebook are as you left them. No district shows a case step while it is put away.')),
      row(named('Reopen the case',step({do:'reopen'}),null,true)));
    return out;
  }

  out.append(node('h3','The ticket'));
  const ticket=box(node('span',TICKET[v.ticket]??v.ticket,{'data-ticket':v.ticket}));
  if(v.ticket==='booth')ticket.append(node('span',v.booth,{class:'muted'}));
  const first=v.ticket==='placed'?null:v.now[0];
  if(first)ticket.append(node('span','Next: '+first.label+' at '+first.n+' '+first.place+'.'),row(goTo(first)));
  out.append(ticket);

  out.append(node('h3','Leads'),text(v.ticket==='placed'?'Three leads, in any order. Each ends with something for the casebook.':'The three leads open once the ticket is placed over the directory at 01.',true));
  const leads=node('ul',null,{class:'colony-factions case-leads'});
  for(const lead of v.leads){
    const li=node('li',null,{'data-lead':lead.id,'data-solved':lead.solved?'yes':'no'});
    li.append(node('strong',lead.name+' · '+lead.route.join(' → ')+' · '+(lead.solved?'solved':lead.step+' of '+lead.of)));
    for(const line of lead.found)li.append(node('span',line,{'data-found':''}));
    if(lead.item)li.append(node('span','In the casebook: '+lead.item.name+'.',{class:'muted'}));
    if(lead.open&&lead.next)li.append(node('span','Next: '+lead.next.label+' at '+lead.next.n+' '+lead.next.place+'.'),row(goTo(lead.next)));
    leads.append(li);
  }
  out.append(leads);

  out.append(node('h3','In the casebook'));
  const items=node('ul',null,{class:'colony-events case-items'});
  if(!v.items.length)items.append(node('li','Empty. A map fragment, a time stamp and a punched ticket go here as the leads are solved.',{class:'muted'}));
  for(const item of v.items)items.append(node('li',item.name+': '+item.note,{'data-item':item.lead}));
  out.append(items);

  out.append(node('h3','The last train'));
  if(v.final==='locked')out.append(text('Closing time can be replayed at 08 once all three leads are solved.',true));
  else if(v.final==='ready'){
    const ride=v.now.find((m)=>m.at==='botanical');
    const ready=box(node('span','All three leads are solved. '+(ride?.prompt??'Replay closing time at 08.')));
    if(ride)ready.append(row(goTo(ride)));
    out.append(ready);
  }else{
    out.append(sceneBox({node,button,row,box},v.scene));
    out.append(node('h3','The choice'),text('Both endings keep the direct train from 08 to 12 and every tool. You can change your mind at any time.',true));
    const choice=node('ul',null,{class:'colony-factions case-endings'});
    for(const e of v.endings){
      const on=v.ending===e.id, li=node('li',null,{'data-ending':e.id,'data-chosen':on?'yes':'no'});
      const b=named(e.label,step({do:'end',choice:e.id}),null,!v.ending);
      b.setAttribute('aria-pressed',String(on));
      li.append(node('span',e.note),text('On the colony map: layer '+(e.id==='market'?'L2 Transit (key 2)':'L4 Hidden rooms (key 4)')+'.',true),row(b));
      choice.append(li);
    }
    out.append(choice);
    const again=v.now.find((m)=>m.at==='botanical');
    if(again)out.append(row(goTo(again)),text('The scene can be replayed from 08 whenever you like.',true));
  }

  const keep=button('Keep my progress',()=>{reset.removeAttribute('data-armed');reset.textContent='Start the case over';keep.setAttribute('hidden','');say('');});
  const reset=button('Start the case over',()=>{
    if(reset.hasAttribute('data-armed')){step({do:'reset'},endScene)();return;}
    reset.setAttribute('data-armed','');reset.textContent='Erase the case’s progress';keep.removeAttribute('hidden');
    say('Starting over erases only the case: the ticket goes back to the booth. Press again to confirm.');
  });
  keep.setAttribute('hidden','');
  out.append(node('h3','Put away or start over'),row(named('Put the case away',step({do:'shelve'},endScene)),reset,keep),
    text('Putting the case away hides its steps from every district and keeps your progress. Neither button touches a task, a project or a file.',true));
  return out;
}

// Separate real local source evidence from the optional fictional field account. The rendering
// never turns an imagined clue into an incident, task, alert or project memory.
function bureauBox({node,button,row,text,box},v,step){
  const panel=box(node('h3','Midnight Bureau · optional fiction'),
    text('A fictional investigation may be inspired by a recorded task completion. This is not an actual incident, check result, task report or security event.',true));
  panel.setAttribute('data-midnight-bureau','');
  if(!v.enabled){
    panel.append(text('The folio is off. No account is displayed or filed.',true),
      row(button('Enable fictional folio',step({do:'bureau-enable'}))));
    return panel;
  }
  panel.append(row(button('Put fictional folio away',step({do:'bureau-disable'}))));
  if(v.phase==='empty'||v.phase==='unavailable'){
    panel.append(text(v.phase==='unavailable'?'The saved source is unavailable. No anomaly is presented as linked to work.':'No fictional account has been filed.',true),
      row(button('File latest recorded completion',step({do:'bureau-file'}))));
    return panel;
  }
  const evidence=box(node('strong','Recorded local source · actual task status'),
    text('Completion event #'+v.source.eventId+' · task '+v.source.taskId+' · done'),
    text('Recorded timestamp (ms): '+v.source.at+' · Evidence matches this profile; it is not proof of correctness or AI use.',true));
  evidence.setAttribute('data-bureau-evidence','');
  const fiction=box(node('strong','Fiction · '+v.fiction.title),text(v.fiction.line));
  fiction.setAttribute('data-bureau-fiction','');
  if(v.fiction.clue)fiction.append(text(v.fiction.clue));
  if(v.fiction.ending)fiction.append(text(v.fiction.ending));
  panel.append(evidence,fiction);
  if(v.phase==='filed')panel.append(row(button('Examine fictional clue',step({do:'bureau-examine'}))));
  if(v.phase==='examined')panel.append(row(button('Archive fictional account',step({do:'bureau-decide',choice:'archive'})),
    button('Seal fictional account',step({do:'bureau-decide',choice:'seal'}))));
  if(v.phase==='resolved')panel.append(row(button('File latest recorded completion',step({do:'bureau-file'}))),
    text('Filing another completion replaces only this fictional folio; no actual evidence or task history is removed.',true));
  return panel;
}

// The scene, a line at a time. It can be paused, played, stepped, skipped and replayed, and it is
// complete the moment you skip: nothing unlocks by waiting.
function sceneBox({node,button,row,box},scene){
  const n=scene.length, wrap=box();
  wrap.setAttribute('data-case-scene','');
  const lines=node('div',null,{class:'case-lines','aria-live':'polite'}), where=node('span',null,{class:'muted','data-scene-at':''});
  const shown=()=>Math.max(1,Math.min(n,stage.shown));
  const paint=()=>{
    const k=shown(), done=k>=n;
    if(done){stage.playing=false;halt();}
    lines.replaceChildren(...scene.slice(0,k).map((line,i)=>node('p',line,{'data-scene-line':i+1})));
    where.textContent=done?'End of the scene.':'Line '+k+' of '+n+(stage.playing?' · playing':' · paused');
    wrap.setAttribute('data-scene-shown',String(k));
    play.textContent=stage.playing?'Pause':'Play';
    for(const b of [play,next,skip])b.toggleAttribute('disabled',done);
  };
  const run=()=>{
    halt();
    if(!stage.playing)return;
    timer=setInterval(()=>{
      // A page that was closed stops its scene where it stands.
      if(wrap.isConnected===false){stage.playing=false;halt();return;}
      stage.shown=shown()+1;paint();
    },BEAT_MS);
    timer?.unref?.(); // never hold a test process open
  };
  const play=button('Play',()=>{stage.playing=!stage.playing;run();paint();});
  const next=button('Next line',()=>{stage.shown=shown()+1;paint();},true);
  const skip=button('Skip to the end',()=>{stage.shown=n;paint();});
  const again=button('Read again from the start',()=>{stage.shown=1;stage.playing=false;halt();paint();});
  play.setAttribute('data-scene','play');next.setAttribute('data-scene','next');skip.setAttribute('data-scene','skip');again.setAttribute('data-scene','again');
  wrap.append(node('strong','Fiction · closing time, replayed'),lines,where,row(next,play,skip,again));
  paint();run();
  return wrap;
}
