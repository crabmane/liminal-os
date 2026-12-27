// Owner-facing business knowledge desk. World and audience IDs are selected
// from the live main-owned view; changing any field clears local consent.
import {openMemory} from './memory-panel.mjs';
export function businessKnowledgePanel({call,say,open,node,button,row,text,box}){
  const section=node('section',null,{class:'business-knowledge'}),content=node('div');
  let busy=false,expanded=false,serial=0;
  const toggle=button('Open Business Knowledge Desk',async()=>{
    if(!section.isConnected||busy)return;
    expanded=!expanded;toggle.textContent=expanded?'Close Business Knowledge Desk':'Open Business Knowledge Desk';
    toggle.setAttribute('aria-expanded',String(expanded));
    const ticket=++serial;
    if(!expanded){content.replaceChildren();return;}
    content.replaceChildren(text('Loading current world…',true));
    try{const view=await call('harnessKnowledgeState');if(expanded&&section.isConnected&&ticket===serial)mount(view);}
    catch(e){if(expanded&&section.isConnected&&ticket===serial)content.replaceChildren(text(e.message,true));}
  });
  toggle.setAttribute('aria-expanded','false');
  section.append(node('h3','Business Knowledge Desk'),text('Shared business reference records in this organization’s selected world. Open the desk to choose an audience; nothing is sent or dispatched here.',true),toggle,content);
  function mount(view){
    if(!view.projects.length){content.replaceChildren(text('Create a project in Command Mode before filing project-bound business knowledge.',true));return;}
    const select=(name,items)=>{
      const el=node('select',null,{'aria-label':name});
      for(const [id,label] of items)el.append(node('option',label,{value:id,selected:id===''}));
      return el;
    };
    const label=(name,el)=>{const x=node('label');x.append(node('span',name),el);return x;};
    const project=select('Knowledge project',[['','Choose a project'],...view.projects.map(x=>[x.id,x.name])]);
    const scope=select('Knowledge audience',[['','Choose an audience'],['project','All employees on this project'],['department','Only the selected department on this project'],['agent','Only the selected employee on this project']]);
    const owner=select('Knowledge audience member',[['','Choose a department or employee']]);
    const type=select('Knowledge type',[['','Choose a type'],...Object.entries(view.kinds)]);
    const title=node('input',null,{type:'text',maxlength:120,'aria-label':'Knowledge title'});
    const body=node('textarea',null,{maxlength:8000,rows:5,'aria-label':'Knowledge text'});
    const consent=node('input',null,{type:'checkbox','aria-label':'Approve storing and using this knowledge'});
    const result=node('div',null,{'aria-live':'polite'});
    const current=()=>expanded&&section.isConnected&&project.isConnected;
    const candidates=()=>scope.value==='department'?view.departments:scope.value==='agent'?view.agents:[];
    const ready=()=>view.projects.some(x=>x.id===project.value)&&Object.hasOwn(view.kinds,type.value)&&
      (scope.value==='project'||candidates().some(x=>x.id===owner.value))&&title.value.trim()&&body.value.trim()&&consent.checked===true;
    const save=button('Approve and file knowledge',async()=>{
      if(!current()||busy||!ready())return;
      busy=true;sync();reviewSync();
      try{
        const saved=await call('harnessKnowledgeCreate',view.worldId,{projectId:project.value,scope:scope.value,
          ownerId:scope.value==='project'?project.value:owner.value,kind:type.value,title:title.value,body:body.value,approved:true});
        if(!current())return;
        title.value='';body.value='';consent.checked=false;
        result.replaceChildren(box(node('strong',saved.title),text(saved.attribution,true),button('Open saved knowledge in Memory Archive',()=>{
          if(current()){openMemory(saved.id);open('memory');}
        })));
        say('Business knowledge saved. No agent work started.');
      }catch(e){if(current())say(e.message);}
      finally{busy=false;sync();reviewSync();}
    },true,true);
    function sync(){
      if(!current())return;
      for(const el of [project,scope,type,title,body,consent,toggle])el.disabled=busy;
      owner.disabled=busy||scope.value==='project'||!scope.value;
      save.disabled=busy||!ready();
    }
    function changed(){consent.checked=false;sync();}
    scope.addEventListener('change',()=>{
      owner.replaceChildren(node('option','Choose a department or employee',{value:'',selected:true}),...candidates().map(x=>node('option',x.name,{value:x.id})));changed();
    });
    for(const el of [project,owner,type,title,body])el.addEventListener(el===title||el===body?'input':'change',changed);
    consent.addEventListener('change',sync);
    content.replaceChildren(text('File owner-written reference data for one project and an explicit audience. Project-wide records may reach matching ordinary tasks. Department and employee records are available only in explicitly confirmed private reference reviews (no tools, delegation, automatic project report, or workflow trigger). Matching project-wide records can be sent to an authorized remote provider or worker. Private reviews require a local provider (a local server can still relay data elsewhere), or labelled scripted mode. Filing a record does not start work. Do not store credentials. Previously disclosed text cannot be recalled.',true),
      box(label('Project',project),label('Audience',scope),label('Audience member',owner),label('Record type',type),label('Title',title),label('Knowledge text',body),
        label('I approve storing this record and its use by matching tasks through their configured providers',consent),row(save)),
      row(button('Browse Memory Archive',()=>{if(current())open('memory');})),result);
    const reviewer=select('Private review employee',[['','Choose an active employee'],...view.agents.map(x=>[x.id,x.name])]);
    const question=node('textarea',null,{maxlength:1000,rows:3,'aria-label':'Private review question'});
    const reviewConsent=node('input',null,{type:'checkbox','aria-label':'Approve queueing a private review'});
    const reviewResult=node('div',null,{'aria-live':'polite'});
    const reviewReady=()=>view.projects.some(x=>x.id===project.value)&&view.agents.some(x=>x.id===reviewer.value)&&question.value.trim()&&reviewConsent.checked===true;
    const review=button('Review matching knowledge privately…',async()=>{
      if(!current()||busy||!reviewReady())return;
      busy=true;sync();reviewSync();
      try{
        const task=await call('harnessKnowledgeReview',view.worldId,{projectId:project.value,agentId:reviewer.value,goal:question.value,approved:true});
        if(!current())return;
        reviewConsent.checked=false;
        if(task){question.value='';reviewResult.replaceChildren(text('Queued task '+task.id+'. Inspect its owner-visible response in Command Mode.',true));say('Private knowledge review queued.');}
        else say('Private knowledge review cancelled. No work started.');
      }catch(e){if(current())say(e.message);}
      finally{busy=false;sync();reviewSync();}
    },true,true);
    function reviewSync(){
      if(!current())return;
      for(const el of [reviewer,question,reviewConsent])el.disabled=busy;
      review.disabled=busy||!reviewReady();
    }
    function reviewChanged(){reviewConsent.checked=false;reviewSync();}
    project.addEventListener('change',reviewChanged);reviewer.addEventListener('change',reviewChanged);question.addEventListener('input',reviewChanged);reviewConsent.addEventListener('change',reviewSync);
    content.append(box(node('h4','Private reference review'),text('Use the selected project above and choose an active employee. A native confirmation names their configured local provider and your question; external providers and workers are refused here. This queues an ordinary bounded task with no tools or workflow/report sharing; response remains in owner-visible task history. Current audience and provider must still match when the review starts.',true),
      label('Employee',reviewer),label('Question',question),label('I approve queueing a private review through this employee’s configured provider',reviewConsent),row(review,button('Open Command Mode',()=>{if(current())open('command');})),reviewResult));
    sync();reviewSync();
  }
  return section;
}
