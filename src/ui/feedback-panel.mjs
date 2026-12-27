// Training Academy stores explicitly approved coaching as the existing world's
// agent memory, not model training. No new dispatch, tools, or privileges.
import { openMemory } from './memory-panel.mjs';
import { coachingRevisionPanel } from './coaching-revision-panel.mjs';

const PAGE=10;
export function feedbackPanel({call,say,open,node,button,row,text,box,isCurrent=()=>true,coachingCurrent=isCurrent},state){
  const outer=node('section',null,{class:'training-academy'});
  const content=node('div');
  const employees=state.agents;
  const projectNames=new Map(state.projects.map(p=>[p.id,p.name]));
  let shown=false,busy=false,serial=0,offset=0,agent,scope,title,body,consent,save,results,activeHistory=null;
  const toggle=button('Open Training Academy',()=>{
    if(!outer.isConnected)return;
    shown=!shown;
    toggle.textContent=shown?'Close Training Academy':'Open Training Academy';
    toggle.setAttribute('aria-expanded',String(shown));
    if(!shown){serial++;content.replaceChildren();return;}
    mount();
  });
  toggle.setAttribute('aria-expanded','false');
  outer.append(node('h3','Training Academy'),text('Coaching notes for active employees. Opening this desk starts no work.',true),toggle,content);

  function label(name,element){
    const l=node('label');l.append(node('span',name),element);return l;
  }
  function chooser(name,items){
    const select=node('select',null,{'aria-label':name});
    for(const [id,label] of items)select.append(node('option',label,{value:id,selected:id===''}));
    return select;
  }
  function mounted(){
    return shown && outer.isConnected && agent?.isConnected;
  }
  function ready(){
    return employees.some(a=>a.id===agent?.value) && (scope?.value==='general'||projectNames.has(scope?.value)) &&
      !!title?.value.trim() && !!body?.value.trim() && consent?.checked===true;
  }
  function sync(){
    if(!mounted())return;
    for(const el of [agent,scope,title,body,consent,toggle])el.disabled=busy;
    save.disabled=busy||!ready();
  }
  function mount(){
    if(!employees.length){content.replaceChildren(text('Create or rehire an employee in HR before saving training feedback.',true));return;}
    agent=chooser('Training employee',[['','Choose an active employee'],...employees.map(a=>[a.id,a.name])]);
    scope=chooser('Training scope',[['','Choose a scope'],['general','General coaching for this employee'],...state.projects.map(p=>[p.id,'Project: '+p.name])]);
    title=node('input',null,{'aria-label':'Feedback title',type:'text',maxlength:120});
    body=node('textarea',null,{'aria-label':'Feedback text',rows:4,maxlength:8000});
    consent=node('input',null,{type:'checkbox','aria-label':'Approve storing this feedback'});
    save=button('Approve and save feedback',saveFeedback,true,true);
    results=node('div',null,{'aria-live':'polite'});
    content.replaceChildren(
      text('Save a user-written correction or instruction for one employee, optionally limited to one project. Matching future tasks may retrieve the note as quoted data, not authority. This is memory-based adaptation, not fine-tuning. Saving feedback does not change permissions, XP, or start work. Do not include passwords, keys, or private credentials.',true),
      box(label('Employee',agent),label('Scope',scope),label('Title',title),label('Correction or coaching',body),
        label('I approve storing this feedback in the local Memory Archive',consent),row(save)),results);
    agent.addEventListener('change',()=>{consent.checked=false;offset=0;sync();void load();});
    for(const input of [scope,title,body]){
      const event=input===scope?'change':'input';
      input.addEventListener(event,()=>{consent.checked=false;sync();});
    }
    consent.addEventListener('change',sync);
    sync();void load();
  }
  async function load(){
    if(!mounted())return;
    const id=agent.value, token=++serial;
    if(!employees.some(a=>a.id===id)){results.replaceChildren(text('Choose an active employee to view their feedback.',true));return;}
    results.replaceChildren(text('Loading saved feedback…',true));
    try{
      const page=await call('harnessFeedbackList',{agentId:id,limit:PAGE,offset});
      if(!mounted()||token!==serial)return;
      const entries=[node('h4','Saved feedback ('+page.total+')')];
      if(!page.memories.length)entries.push(text('No saved feedback on this page.',true));
      activeHistory=null;
      for(const m of page.memories){
        const project=m.projectId==null?'General coaching':'Project: '+(projectNames.get(m.projectId)??'Unavailable project');
        const card=box(node('strong',m.title),text(project+' · version '+m.version,true),
          button('Open feedback in Memory Archive',()=>{if(mounted()){openMemory(m.id);open('memory');}}));
        card.append(coachingRevisionPanel({call,node,button,row,text,selection:{agentId:id,projectId:m.projectId,memoryId:m.id,currentVersion:m.version},
          active:()=>mounted()&&coachingCurrent()&&token===serial&&agent.value===id&&results.contains(card),
          activate:clear=>{if(activeHistory&&activeHistory!==clear)activeHistory();activeHistory=clear;}}));entries.push(card);
      }
      if(page.total>PAGE)entries.push(row(button('Newer feedback',()=>{offset=Math.max(0,offset-PAGE);void load();},false,offset===0),
        button('Older feedback',()=>{offset+=PAGE;void load();},false,offset+PAGE>=page.total)));
      results.replaceChildren(...entries);
    }catch(e){if(mounted()&&token===serial)results.replaceChildren(text('Feedback could not be read. '+e.message,true));}
  }
  async function saveFeedback(){
    if(!mounted()||busy||!ready())return;
    const input={agentId:agent.value,projectId:scope.value==='general'?null:scope.value,title:title.value,body:body.value,approved:true};
    busy=true;sync();
    try{
      await call('harnessFeedbackCreate',input);
      if(!mounted())return;
      title.value='';body.value='';consent.checked=false;offset=0;
      say('Approved feedback saved to Memory Archive. No work started.');
      await load();
    }catch(e){if(mounted())say(e.message);}
    finally{busy=false;sync();}
  }
  return outer;
}
