import {linkedTriageRetrospectivePanel} from './triage-retrospective-panel.mjs';
import {coreProjectReplayPanel} from './core-project-replay-panel.mjs';
import {archivistStateReceiptsPanel} from './archivist-state-receipts-panel.mjs';
import {curtainRetrievalPanel} from './curtain-retrieval-panel.mjs';
// The Curtain Archive retrospective is read-only; its Dream Journal opens the existing notebook.
// Only selected task event IDs and fixed event outcomes are rendered.
export function curtainArchivePanel({call,node,button,row,text,box,open,isCurrent,registerCleanup,say,linkedTaskRetrospective=null,linkedTaskCurrent=()=>false}){
  const section=node('section',null,{'aria-label':'Curtain Archive'}),body=node('div'),archivist=node('div',null,{'aria-live':'polite'});
  let busy=false;
  const load=button('Choose recorded task',async()=>{
    if(busy||!section.isConnected)return;
    busy=true;load.disabled=true;body.replaceChildren(text('Reading the current task list…',true));
    try{
      const state=await call('harnessRetrospectiveList');
      if(section.isConnected)mount(state);
    }catch{if(section.isConnected)body.replaceChildren(text('Task list unavailable. Reopen the Archive and try again.',true));}
    finally{busy=false;load.disabled=false;}
  });
  if(linkedTaskRetrospective) section.append(linkedTriageRetrospectivePanel({report:linkedTaskRetrospective,node,button,row,text,open,isCurrent:linkedTaskCurrent}));
  section.append(node('h3','Curtain Archive · Task retrospective'),
    text('Choose a real recorded task. Review its event receipts, not private reasoning, model prompts or messages. A historical status is not verified correctness, readiness or authorization.',true),
    row(load,button('Open Dream Council',()=>open('curtainCouncil')),button('Open Advisory-only Council',()=>open('curtainAdvisory'))),body);
  section.append(node('h3','Dream Journal · Owner-written notebook'),
    text('Open DreamNotes to write, explicitly save and revise your own journal entries in this world. It shares the existing Memory Archive and its ordinary notes; it is not a separate or private diary. Choose colony or project scope: agents with that scope may recall saved notes. Your journal is your reflection, not verified task evidence or an instruction to execute. Nothing is copied from a retrospective or saved automatically.',true),
    row(button('Open Dream Journal',()=>{if(section.isConnected)open('notes');})));
  let archiveBusy=false;
  const scan=button('Review unfinished work',async()=>{
    if(archiveBusy||!section.isConnected)return;
    archiveBusy=true;scan.disabled=true;archivist.replaceChildren(text('Reading the selected world’s stored project and task records…',true));
    try{
      const state=await call('harnessArchivistScope');
      if(!section.isConnected)return;
      if(state?.reason){archivist.replaceChildren(text(state.reason,true));return;}
      if(typeof state?.worldId!=='string'||typeof state.scope!=='string')throw Error();
      const report=await call('harnessArchivistReport',state.worldId,state.scope);
      if(!section.isConnected)return;
      if(report?.worldId!==state.worldId||report.scope!==state.scope||!Array.isArray(report.tasks)||!Array.isArray(report.emptyProjects))throw Error();
      const current=await call('harnessArchivistScope');
      if(!section.isConnected)return;
      if(current?.worldId!==state.worldId||current.scope!==state.scope)throw Error();
      showArchivist(report);
    }catch{if(section.isConnected)archivist.replaceChildren(text('Stored work review unavailable. No evidence established.',true));}
    finally{archiveBusy=false;scan.disabled=false;}
  });
  section.append(node('h3','Archivist · Unfinished work'),
    text('Review bounded stored records in this open world only. Older update times are not evidence that a project was forgotten. Nothing starts, changes or enters memory.',true),
    row(scan),archivist);
  section.append(archivistStateReceiptsPanel({call,node,button,row,text,isCurrent}));
  section.append(coreProjectReplayPanel({call,node,button,row,text,isCurrent}));
  section.append(curtainRetrievalPanel({call,node,button,row,text,isCurrent,registerCleanup,say}));
  function showArchivist(report){
    const search=node('input',null,{'aria-label':'Filter recorded work',maxlength:120,placeholder:'Filter displayed titles'});
    const found=node('div');
    function draw(){
      const q=search.value.toLowerCase().slice(0,120);
      const matches=(...labels)=>labels.some(s=>typeof s==='string'&&s.toLowerCase().includes(q));
      const work=node('ul'),failed=node('ul'),empty=node('ul');
      for(const t of report.tasks){
        if(!matches(t.project,t.title,t.status))continue;
        const list=t.category==='unfinished-record'?work:t.category==='failed-record'?failed:null;
        if(list)list.append(node('li',t.project+' · '+t.title+' · '+t.status+' · Last recorded update: '+(t.lastRecordedUpdate??'unavailable')+' · Project '+t.projectId+' · Task '+t.id));
      }
      for(const p of report.emptyProjects)if(matches(p.title))empty.append(node('li',p.title+' · Project '+p.id+' · Recorded creation: '+(p.recordedCreation??'unavailable')));
      found.replaceChildren(node('h4','Recorded unfinished states'),text('Queued, running, awaiting approval and waiting are stored statuses, not proof of current activity or permission.',true),work,
        node('h4','Recorded failed tasks (terminal)'),text('Historical failures are separate, not automatically unfinished or retried.',true),failed,
        node('h4','Projects with no recorded tasks'),text('No task rows is not evidence of incomplete work.',true),empty);
      for(const [list,message] of [[work,'No matching unfinished records in this bounded view.'],[failed,'No matching failed records in this bounded view.'],[empty,'No matching empty projects in this bounded view.']])if(!list.children.length)list.append(node('li',message));
    }
    search.addEventListener('input',draw);
    archivist.replaceChildren(text('Stored task/project evidence only; no memory body, goal, result, private reasoning, model or provider data. Up to 50 known-state tasks, oldest valid update first, and 30 projects without tasks. Review manually to refresh.',true),
      text((report.taskLimitReached||report.projectLimitReached?'More records exist; this is not exhaustive. ':'No additional rows were returned in these categories. ')+report.invalidRows+' malformed identity row(s) omitted.',true),
      search,found);
    draw();
  }
  function mount(state){
    if(state?.reason){body.replaceChildren(text(state.reason,true));return;}
    if(!Array.isArray(state?.tasks))throw Error('Unavailable task list.');
    const tasks=state.tasks;
    if(!tasks.length){body.replaceChildren(text('No recent tasks in this world.',true));return;}
    const select=node('select',null,{'aria-label':'Retrospective task'});
    for(const [i,t] of tasks.entries())select.append(node('option',t.project+' · '+t.title,{value:t.id,selected:i===0}));
    const report=node('div',null,{role:'status','aria-live':'polite'}),reflection=node('textarea',null,{'aria-label':'Your reflection and next step',maxlength:2000,rows:4});
    const prepared=node('div',null,{role:'status','aria-live':'polite'});
    let held=null;
    const active=()=>section.isConnected&&body.contains(select);
    const clearReflection=()=>{reflection.value='';prepared.replaceChildren();reflection.disabled=true;prepare.disabled=true;held=null;};
    const prepare=button('Prepare retrospective',()=>{
      if(!active()||!held||held.task.id!==select.value)return;
      const authored=reflection.value;
      if(!authored.trim()||authored.length>2000){prepared.replaceChildren(text('Enter your own next step within 2,000 characters.',true));return;}
      prepared.replaceChildren(box(node('strong','Owner-authored retrospective (session only)'),
        text('Task: '+held.task.title),text('Evidence: '+(held.events.length?held.events.map(e=>'#'+e.id).join(', '):'No eligible receipts returned.')),
        text(authored),text('Your text is separate from recorded evidence. Not saved, sent or added to agent memory.',true)));
    });
    reflection.disabled=true;prepare.disabled=true;
    reflection.addEventListener('input',()=>prepared.replaceChildren());
    const read=button('Read task event receipts',async()=>{
      if(busy||!active())return;
      const task=tasks.find(t=>t.id===select.value);
      if(!task)return;
      busy=true;read.disabled=true;load.disabled=true;select.disabled=true;
      clearReflection();report.replaceChildren(text('Reading selected task event receipts…',true));
      try{
        const result=await call('harnessRetrospectiveEvents',state.worldId,state.scope,task.id);
        if(!active()||select.value!==task.id||result.task?.id!==task.id)return;
        const list=node('ol');
        for(const e of result.events)list.append(node('li','#'+e.id+' · '+e.at+' · '+e.label));
        report.replaceChildren(node('h4','Recorded evidence · '+result.task.title),
          text('Status at this historical review: '+result.task.status+'. Review manually to refresh.',true),
          text('Source: selected task’s stored Harness event stream; earliest 100 events, recognized facts only. '+(result.capped?'More events exist; this is not a complete history.':'No additional events were returned.'),true),
          text(result.invalid+' invalid and '+result.unrecognized+' unrecognized event(s) omitted.',true),
          ...(result.events.length?[list]:[text('No recognized event receipts in this selection.',true)]));
        held={task:result.task,events:result.events};reflection.disabled=false;prepare.disabled=false;
      }catch{if(active())report.replaceChildren(text('Could not review this task’s receipts. No evidence established.',true));}
      finally{busy=false;read.disabled=false;load.disabled=false;select.disabled=false;}
    });
    select.addEventListener('change',()=>{clearReflection();report.replaceChildren(text('Task changed. Read its receipts first.',true));});
    body.replaceChildren(text('Up to 50 recent tasks from this opened world. Choose one explicitly.',true),row(select,read),report,
      node('h4','Your reflection'),text('Optional: record what you learned and the next action as an unsaved, local preview. This does not execute an action.',true),
      reflection,row(prepare),prepared);
  }
  return section;
}
