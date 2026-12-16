// Crew Quarters: two things kept apart on one page. A saved pairing is a real record in the
// harness: a suggestion for future reviews that assigns nothing. Friendships, home scenes,
// decorations and the debrief bench are a simulation kept in the colony save, labelled so here.
// Nothing on this page starts, delays or changes a task.
import { routineFor } from './crew-routines.mjs';

// A task's recorded status in plain words, for the card and this page.
const JOB={queued:'queued',running:'running',approval:'waiting for your approval',waiting:'waiting on another task'};
// Agent states with nothing in hand: the same ones the map draws as idle.
const OFF=['idle','completed','offline'];
export const jobLine=(job)=>'Job: “'+job.title+'” · '+(JOB[job.status]??job.status);

export async function crewPanel({call,act,say,open,node,button,row,text}){
  const out=node('div',null,{class:'colony crew-quarters'});
  out.append(text('Two records, kept apart. A saved pairing is a real record: a suggestion for future reviews, shown in Command Mode. It assigns nothing. Friendships, home scenes and decorations are a simulation kept in the colony save. They never start, delay or change work, and you can change either at any time.',true));
  const v=await call('crewQuarters'), hour=new Date().getHours();
  const named=(label,fn,aria,primary=false)=>{const b=button(label,fn,primary);b.setAttribute('aria-label',aria);return b;};

  out.append(node('h3','Crew'));
  const crew=node('ul',null,{class:'colony-crew'});
  if(!v.crew.length){
    const li=node('li',null,{class:'muted'});
    li.append(node('span','No agents yet. Start the crew of three (June, Kit and Moss) in Command Mode.'),row(button('Open Command Mode',()=>open('command'),true)));
    crew.append(li);
  }
  for(const c of v.crew){
    const li=node('li',null,{'data-crew-member':c.id});
    li.append(node('strong',c.name+' · '+c.profession+' · AI agent'+(c.scripted?' · scripted, not AI':'')),
      node('span',c.job?jobLine(c.job):'Idle: no open task.'+(c.last?' Last: “'+c.last.title+'” · '+c.last.status+'.':'')));
    if(!c.job&&OFF.includes(c.state))li.append(node('span','Off duty (simulation): '+routineFor(c,hour).doing+'.',{class:'muted','data-off-duty':''}));
    crew.append(li);
  }
  out.append(crew);

  out.append(node('h3','Pairings'),
    text('A pairing can be saved after one of the two has completed a review of the other’s finished work. Skills are shown by reviewed work, not by friendship.',true));
  const list=node('ul',null,{class:'colony-factions'});
  if(!v.pairs.length)list.append(node('li','No completed reviews yet. Run a review workflow in the Automation Plant, or have one agent hand a review to another.',{class:'muted'}));
  for(const p of v.pairs){
    const both=p.a.name+' and '+p.b.name, ids={a:p.a.id,b:p.b.id};
    const story=(part,to,done)=>()=>act(async()=>{await call('crewStory',{...ids,part,to});say(done+' (simulation).');});
    const li=node('li',null,{'data-pair':p.key,'data-saved':p.saved?'yes':'no'});
    li.append(node('strong',both+(p.saved?' · saved pairing':'')),
      node('span',p.review?'Completed review: '+p.review.reviewer+' reviewed '+p.review.author+'’s finished work (“'+p.review.title+'”) through '+p.review.via+'.'+
        (p.review.count>1?' '+p.review.count+' reviews on record.':''):'No completed review on record.'));
    li.append(row(p.saved
      ?named('Remove pairing',()=>act(async()=>{await call('crewUnpair',ids);say('Pairing of '+both+' removed. Their friendship is unchanged.');}),'Remove the pairing of '+both)
      :named('Save pairing for future reviews',()=>act(async()=>{await call('crewPair',ids);say('Pairing of '+both+' saved as a suggestion for future reviews. A shared scene at home is on offer (simulation).');}),
        'Save the pairing of '+both+' for future reviews',true)));
    const b=p.bond;
    if(b){
      const s=b.story, home=node('div',null,{class:'readout','data-bond':p.key});
      home.append(node('strong','Simulation · at home · '+s.title));
      if(b.scene==='offered')home.append(node('span','A shared scene is on offer. It is cosmetic and can be skipped.'),
        row(named('Watch the scene',story('scene','watched','Scene watched'),'Watch the scene of '+both,true),named('Skip the scene',story('scene','skipped','Scene skipped'),'Skip the scene of '+both)));
      else if(b.scene==='watched')for(const line of s.lines)home.append(node('span',line,{'data-scene-line':''}));
      else home.append(node('span','Scene skipped.'),row(named('Watch it after all',story('scene','watched','Scene watched'),'Watch the scene of '+both)));
      if(b.decoration==='offered')home.append(node('span','New room decoration on offer: '+s.decoration[0]+'.'),
        row(named('Place it at home',story('decoration','placed',s.decoration[0]+' placed at home'),'Place the decoration of '+both+' at home',true),
          named('Keep it in storage',story('decoration','stored',s.decoration[0]+' put in storage'),'Keep the decoration of '+both+' in storage')));
      else if(b.decoration==='placed')home.append(node('span','At home: '+s.decoration[0]+'. '+s.decoration[1],{'data-decoration':'placed'}),
        row(named('Store it',story('decoration','stored',s.decoration[0]+' put in storage'),'Store the decoration of '+both)));
      else home.append(node('span','In storage: '+s.decoration[0]+'.',{'data-decoration':'stored'}),
        row(named('Place it at home',story('decoration','placed',s.decoration[0]+' placed at home'),'Place the decoration of '+both+' at home')));
      if(b.bench==='offered')home.append(node('span','Optional debrief in the Botanical District: a shared story and a bench to return to.'),
        row(named('Hold the debrief',story('bench','held','Debrief held'),'Hold the debrief of '+both),named('Skip the debrief',story('bench','skipped','Debrief skipped'),'Skip the debrief of '+both)));
      else if(b.bench==='held')home.append(node('span','Botanical District: '+s.bench[0]+'. '+s.bench[1],{'data-bench':'held'}));
      else home.append(node('span','Debrief skipped.'),row(named('Hold it after all',story('bench','held','Debrief held'),'Hold the debrief of '+both)));
      home.append(row(named('Forget this friendship',()=>act(async()=>{await call('crewForget',ids);say('Friendship of '+both+' forgotten (simulation). Their pairing is unchanged.');}),'Forget the friendship of '+both)));
      li.append(home);
    }else if(p.saved)li.append(row(named('Offer a shared scene',()=>act(async()=>{await call('crewOffer',ids);say('A shared scene at home is on offer for '+both+' (simulation).');}),'Offer a shared scene to '+both)));
    list.append(li);
  }
  out.append(list);
  return out;
}
