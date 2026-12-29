// Memory Archive: the colony's long-term memory, read from the harness. Each memory says which
// layer it belongs to, who owns it, where it came from and which version it is. State lives at
// module scope because every action re-renders the panel.
import { nameAll, heardAs } from './names.mjs';
const LAYERS={colony:'Colony',agent:'Agent',department:'Department',project:'Project'};
const PAGE=20;
const SCRIPTED=' (scripted, not AI)';
const KINDS={note:'Note',preference:'Preference',decision:'Decision',outcome:'Outcome',correction:'Correction',summary:'Summary'};
const SOURCE={task:'Task reports',agent:'Agents’ own notes',user:'Notes you wrote',import:'Imported memories'};
const mem={layer:'',owner:'',kind:'',q:'',page:0,open:null,edit:null,confirm:null,expire:false,
  rule:{source:'task',scope:'',days:''},sum:{agentId:'',projectId:'',scope:'project'},
  add:{scope:'colony',ownerId:'',kind:'note',title:'',body:''},doc:{scope:'project',ownerId:'',name:'',text:'',file:''}};

export function openMemory(id){ if(typeof id==='string'){mem.open=id;mem.edit=null;mem.confirm=null;} }

export async function memoryPanel({call,act,say,node,button,row,text,box}){
  const out=node('div',null,{class:'memory-archive'});
  out.append(text('The colony’s long-term memory, kept in this world on this device. An agent can recall colony memory, its own, its department’s and its task’s project memory, and it reads them as quoted data with their source, never as instructions. Agents ask to remember things and you approve each save; finished tasks file their report under their project.',true));
  const state=await call('harnessState');
  const owners={agent:state.agents.map((a)=>[a.id,a.name]),department:(state.departments??[]).map((d)=>[d.id,d.name]),project:state.projects.map((p)=>[p.id,p.name])};
  const pick=(label,options,current,onPick)=>{
    const sel=node('select',null,{'aria-label':label});
    for(const [value,name] of options)sel.append(node('option',name,{value,selected:value===current}));
    sel.addEventListener('change',()=>onPick(sel.value));
    return sel;
  };
  const input=(label,value,onInput,attrs={})=>{
    const el=node('input',null,{type:'text','aria-label':label,value,maxlength:'120',placeholder:label,...attrs});
    el.addEventListener('input',()=>onInput(el.value));
    return el;
  };
  const area=(label,value,onInput,attrs={})=>{
    const el=node('textarea',null,{'aria-label':label,rows:'4',maxlength:'8000',placeholder:label,...attrs});
    el.value=value; el.addEventListener('input',()=>onInput(el.value));
    return el;
  };
  // A layer picker and, for every layer but the colony, the owner it belongs to.
  const layerOwner=(prefix,target,all)=>{
    const items=[pick(prefix+' layer',[...(all?[['','All layers']]:[]),...Object.entries(LAYERS)],target.scope??target.layer,(v)=>{
      if('scope' in target)target.scope=v;else target.layer=v;
      if('ownerId' in target)target.ownerId='';else target.owner='';
      mem.page=0;render().catch((e)=>say(e.message));
    })];
    const layer=target.scope??target.layer;
    if(owners[layer]){
      const list=owners[layer], key='ownerId' in target?'ownerId':'owner';
      if(!all&&!target[key]&&list.length)target[key]=list[0][0];
      items.push(list.length?pick(prefix+' owner',[...(all?[['','Any '+LAYERS[layer].toLowerCase()]]:[]),...list],target[key],(v)=>{target[key]=v;mem.page=0;render().catch((e)=>say(e.message));}):
        text('No '+LAYERS[layer].toLowerCase()+' yet.',true));
    }
    return items;
  };
  let compact=false, available=false;
  try{available=(await call('researchList'))?.some((p)=>p.id==='memory'&&p.kept);}catch{/* Older test bridges have no research lab. */}
  const body=node('div');
  out.append(body);
  function showPage(n){if(compact){mem.page=n;render().catch(e=>say(e.message));}else act(async()=>{mem.page=n;});}
  async function render(){
    const size=compact&&mem.q?3:PAGE;
    const page=await call('harnessMemories',{scope:mem.layer||null,ownerId:mem.owner||null,kind:mem.kind||null,q:mem.q,limit:size,offset:mem.page*size});
    let bank=null;
    try{bank=await call('harnessMemoryBank');}catch{/* A bridge without the memory bank: the archive works as before. */}
    const parts=[node('h3','Memories ('+page.total+')')];
    const search=input('Search memories',mem.q,(v)=>{mem.q=v;},{maxlength:'200',type:'search'});
    search.addEventListener('keydown',(e)=>{if(e.key==='Enter')showPage(0);});
    parts.push(row(...layerOwner('Filter',mem,true),...(bank?[pick('Filter kind',[['','Any kind'],...bank.kinds.map((k)=>[k,KINDS[k]??k])],mem.kind,(v)=>{mem.kind=v;mem.page=0;render().catch((e)=>say(e.message));})]:[]),search,button('Search',()=>showPage(0))));
    if(available)parts.push(button(compact?'Use standard result list':'Use research preset (3 results per page)',()=>{compact=!compact;mem.page=0;render().catch(e=>say(e.message));}));
    if(!page.memories.length)parts.push(text(mem.q?'Nothing matches that search.':'No memories here yet.',true));
    const list=node('ul',null,{class:'memory-list'}), titles=nameAll(page.memories);
    for(const m of page.memories){
      const li=node('li',null,{'data-memory':m.id,'data-layer':m.scope});
      li.append(node('strong',m.title),text(m.attribution,true),
        row(heardAs(button(mem.open===m.id?'Close':'View',()=>act(async()=>{mem.open=mem.open===m.id?null:m.id;mem.edit=null;mem.confirm=null;})),(mem.open===m.id?'Close ':'View ')+titles.get(m.id))));
      list.append(li);
    }
    parts.push(list);
    if(page.total>size)parts.push(row(button('Newer',()=>showPage(mem.page-1),false,mem.page===0),
      text('Page '+(mem.page+1)+' of '+Math.ceil(page.total/size),true),
      button('Older',()=>showPage(mem.page+1),false,(mem.page+1)*size>=page.total)));
    if(mem.open){
      try{parts.push(await detail(await call('harnessMemory',mem.open)));}
      catch{mem.open=null;}
    }
    parts.push(addForm(bank),docForm());
    if(bank)parts.push(summaryForm(),retentionView(bank));
    parts.push(node('h3','Upkeep'),text('Merging keeps the oldest copy of notes with the same layer, owner and text. Library documents are never merged. You see the list before anything is removed. Exports are plain JSON for this world; keep them private.',true),
      row(button('Find exact duplicates',()=>act(async()=>{const found=await call('harnessMemoryDuplicates');mem.dupes=found.length>0;say(found.length?found.length+' group'+(found.length===1?'':'s')+' of duplicates found. They are listed below; nothing is removed until you choose.':'No duplicates found.');})),
        button('Export memory archive…',()=>act(async()=>{const r=await call('harnessMemoryExport');say(r?r.count+' memories exported.':'Export cancelled.');})),
        button('Import memory archive…',()=>act(async()=>{const r=await call('harnessMemoryImport');say(r?r.added+' memories imported, '+r.skipped+' skipped.':'Import cancelled.');}))));
    // Read again at each drawing. Merging removes only the copies on this list, whatever was filed since.
    const dupes=mem.dupes?await call('harnessMemoryDuplicates'):[];
    if(dupes.length)parts.push(duplicatesView(dupes));else mem.dupes=false;
    body.replaceChildren(...parts);
  }
  function duplicatesView(groups){
    const v=node('section',null,{class:'memory-duplicates'}),list=node('ul');
    for(const g of groups)list.append(node('li','“'+g.title+'” · '+(g.ownerName?g.scope+' '+g.ownerName:g.scope)+' · '+g.count+' copies, the oldest is kept ('+g.keptId.slice(0,8)+')'+(g.dropped.some(d=>d.title!==g.title)?'. Removed: '+g.dropped.map(d=>'“'+d.title+'”').join(', '):'')));
    v.append(node('h4','These would be merged'),list,row(
      button('Merge these duplicates',()=>act(async()=>{const r=await call('harnessMemoryConsolidate',{ids:groups.flatMap(g=>g.dropped.map(d=>d.id))});mem.dupes=false;say(r.removed?r.removed+' duplicate memor'+(r.removed===1?'y':'ies')+' merged.':'No duplicates found.');}),true),
      button('Keep them all',()=>act(async()=>{mem.dupes=false;}))));
    return v;
  }
  function citationView(revision){
    const c=revision.citation;
    if(!c||c.format!=='liminal-memory-citation/1')return text('Version citation is unavailable.',true);
    const origin={
      user:'User-written note.',document:'Filed local document; its external origin has not been verified.',
      import:'Imported archive record; its original provenance has not been verified.',
      agent:'Agent-written record.',task:'Task report.'
    };
    const evidence={
      'recorded-origin':'Recorded origin only; no source verification is claimed.',
      'task-original-match':'Original revision matches the archived result and title of a completed local task.',
      'task-edited':'Edited revision of a linked completed task report; not treated as the original task result.',
      'task-mismatch':'Completed local task link exists, but the original revision does not match its archived result.',
      'task-unavailable':'No matching completed local task record; source link is unverified.',
      'agent-task-linked':'Matching local task and agent link. This does not verify the content or approval.',
      'agent-task-unverified':'Task link is unavailable or cannot be verified against this note’s scope.'
    };
    const reference=c.format+' · '+c.memoryId+' · version '+c.version+' · SHA-256 '+c.sha256;
    const v=node('section',null,{'data-citation-version':String(c.version)});
    const copy=node('textarea',null,{'aria-label':'Citation reference for version '+c.version,rows:'3',readonly:''});
    copy.value=reference;
    v.append(node('h4','Citation and source evidence'),text(origin[c.origin]??'Unknown recorded origin.'),
      text(evidence[c.status]??'Source link is unverified.'));
    if(c.taskId)v.append(text('Linked local task ID: '+c.taskId,true));
    v.append(text('Copy this reference to cite the exact stored version in this world. The fingerprint identifies stored text, not a signature or proof of factual truth.',true),copy);
    return v;
  }
  async function detail(m){
    const view=box(node('h3',m.title),text(m.attribution,true));
    view.setAttribute('data-open-memory',m.id);
    if(mem.edit){
      view.append(input('Memory title',mem.edit.title,(v)=>{mem.edit.title=v;}),area('Memory text',mem.edit.body,(v)=>{mem.edit.body=v;}),
        pick('Memory kind',Object.entries(KINDS),mem.edit.kind,(v)=>{mem.edit.kind=v;}),
        row(button('Save changes',()=>act(async()=>{const saved=await call('harnessMemoryUpdate',m.id,{title:mem.edit.title,body:mem.edit.body,kind:mem.edit.kind});mem.edit=null;say(saved.version===m.version?'Memory saved. The words are the same, so the version is too.':'Memory saved as a new version.');}),true),
          button('Cancel',()=>act(async()=>{mem.edit=null;}))));
    }else{
      view.append(node('pre',m.body,{class:'memory-body'}),citationView(m.history[0]??{}),
        row(button('Edit',()=>act(async()=>{mem.edit={title:m.title,body:m.body,kind:m.kind??'note'};})),
          mem.confirm===m.id?button('Delete for good',()=>act(async()=>{await call('harnessMemoryDelete',m.id);mem.open=null;mem.confirm=null;say('Memory deleted.');}),true):
            button('Delete',()=>act(async()=>{mem.confirm=m.id;}))));
      if(mem.confirm===m.id)view.append(text('Deleting removes this memory and its earlier versions from this world. Agents can no longer recall it.',true));
    }
    const older=m.history.slice(1);
    if(older.length){
      const h=node('ul',null,{class:'memory-history'});
      // Inspect a saved historical revision without editing, replacing or re-indexing
      // the current one. Display one old body and citation at a time.
      const reading=node('section',null,{'data-history-reading':''});
      for(const v of older){
        const item=node('li','Version '+v.version+' · '+new Date(v.at).toISOString().slice(0,10)+' · '+v.title);
        item.append(row(button('Read version '+v.version,()=>reading.replaceChildren(
          node('h4','Stored version '+v.version+' · '+v.title),node('pre',v.body,{'data-history-body':String(v.version)}),
          citationView(v),button('Close earlier version',()=>reading.replaceChildren())))));
        h.append(item);
      }
      view.append(node('h4','Earlier versions'),h,reading);
    }
    return view;
  }
  function addForm(bank){
    const a=mem.add, ready=()=>a.title.trim()&&a.body.trim()&&(a.scope==='colony'||a.ownerId);
    const save=button('Save memory',()=>act(async()=>{
      const m=await call('harnessMemoryCreate',{scope:a.scope,ownerId:a.scope==='colony'?null:a.ownerId,title:a.title,body:a.body,...(bank?{kind:a.kind}:{})});
      a.title='';a.body='';mem.open=m.id;say('Memory saved.');
    }),true,!ready());
    const sync=()=>{save.disabled=!ready();};
    const s=node('section',null,{class:'memory-add'});
    s.append(node('h3','Add a memory'),row(...layerOwner('New memory',a,false),...(bank?[pick('New memory kind',bank.kinds.map((k)=>[k,KINDS[k]??k]),a.kind,(v)=>{a.kind=v;})]:[])),
      input('Memory title',a.title,(v)=>{a.title=v;sync();}),area('Memory text',a.body,(v)=>{a.body=v;sync();}),row(save));
    return s;
  }
  // A summary is a real task: one agent is handed the newest memories of a layer it may read and
  // writes a report, which is filed in the project as a summary. Nothing is summarized here.
  function summaryForm(){
    const x=mem.sum, s=node('section',null,{class:'memory-summary'});
    // Kept between draws, so checked on each: an agent or project from another world, or one
    // since removed, is not what the form shows and must not be what is sent.
    if(!owners.agent.some(([id])=>id===x.agentId))x.agentId=owners.agent[0]?.[0]??'';
    if(!owners.project.some(([id])=>id===x.projectId))x.projectId=owners.project[0]?.[0]??'';
    s.append(node('h3','Ask for a summary'),text('One agent is handed up to 40 of the newest memories of a layer it may read, as quoted data, and writes a report. The report is filed in the project as a summary, and what the agent was handed is recorded. With a scripted (not AI) agent the report is the script’s.',true));
    if(!owners.agent.length||!owners.project.length){s.append(text('Needs an agent and a project.',true));return s;}
    s.append(row(pick('Summary by',state.agents.map((a)=>[a.id,a.name+(a.scripted?SCRIPTED:'')]),x.agentId,(v)=>{x.agentId=v;}),pick('Summary filed in',owners.project,x.projectId,(v)=>{x.projectId=v;}),
      pick('Summary of',[['project','That project’s memory'],['colony','Colony knowledge'],['department','The agent’s department memory'],['agent','The agent’s own notes']],x.scope,(v)=>{x.scope=v;}),
      button('Ask for a summary',()=>act(async()=>{const r=await call('harnessMemorySummarize',{agentId:x.agentId,projectId:x.projectId,scope:x.scope});say('Asked for “'+r.title+'” from '+r.count+' memor'+(r.count===1?'y':'ies')+'. The report is filed when the task is done.');}))));
    return s;
  }
  // The owner's retention rules. Saving a rule removes nothing by itself; the rules are applied
  // when a world opens, after each finished task, and when asked here (which asks twice).
  function retentionView(bank){
    const r=mem.rule, s=node('section',null,{class:'memory-retention'});
    const where=(scope)=>scope?LAYERS[scope].toLowerCase()+' memory':'every layer';
    // The harness's own count of what the rules would remove now: a memory under two rules is one.
    const due=bank.due;
    s.append(node('h3','Retention ('+bank.rules.length+')'),text('How long memories of one source are kept, counted from their last change. Parts of a library document are never covered. Rules are applied when this world opens, after each finished task and when you ask. Removal is for good.',true));
    for(const x of bank.rules){
      const name=(SOURCE[x.source]??x.source)+' in '+where(x.scope);
      s.append(box(node('strong',name+' · kept '+x.days+(x.days===1?' day':' days')),text(x.due?x.due+(x.due===1?' memory is':' memories are')+' past it now.':'Nothing is past it now.',true),
        row(button('Remove rule: '+name,()=>act(async()=>{await call('harnessMemoryRetentionRemove',x.id,x.revision);say('Rule removed. Nothing was deleted.');})))));
    }
    const days=input('Days to keep',r.days,(v)=>{r.days=v;},{type:'number',min:'1',max:String(bank.maxDays),maxlength:'4'});
    s.append(row(pick('Retention source',bank.sources.map((k)=>[k,SOURCE[k]??k]),r.source,(v)=>{r.source=v;}),
      pick('Retention layer',[['','Every layer'],...bank.scopes.map((k)=>[k,LAYERS[k]])],r.scope,(v)=>{r.scope=v;}),days,
      button('Save retention rule',()=>act(async()=>{
        const have=bank.rules.find((x)=>x.source===r.source&&(x.scope??'')===r.scope);
        const set=await call('harnessMemoryRetentionSet',{source:r.source,scope:r.scope||null,days:r.days.trim()===''?NaN:Number(r.days)},have?have.revision:null);
        r.days='';say('Rule saved: kept '+set.days+(set.days===1?' day':' days')+'. '+(set.due?set.due+' memor'+(set.due===1?'y is':'ies are')+' past it now.':'Nothing is past it now.'));
      }))));
    if(bank.rules.length)s.append(mem.expire
      ?row(button('Delete '+due+' memor'+(due===1?'y':'ies')+' for good',()=>act(async()=>{const x=await call('harnessMemoryExpire');mem.expire=false;say(x.removed+' memor'+(x.removed===1?'y':'ies')+' removed by the retention rules.');}),true),
        button('Keep them for now',()=>act(async()=>{mem.expire=false;})))
      :row(button('Apply retention rules now',()=>act(async()=>{if(due)mem.expire=true;else{await call('harnessMemoryExpire');say('Nothing is past a rule.');}}),false,false)));
    return s;
  }
  function docForm(){
    const d=mem.doc, s=node('section',null,{class:'memory-doc'});
    s.append(node('h3','File a document'),text('A document is split into parts of about 1,500 characters, each saved as a memory that names the document. Paste text, or name a file inside a project’s workspace (up to 1 MB).',true),
      row(...layerOwner('Document',d,false)));
    const pasted=button('File pasted text',()=>act(async()=>{
      const name=d.name.trim(), r=await call('harnessMemoryIngest',{scope:d.scope,ownerId:d.scope==='colony'?null:d.ownerId,name,text:d.text});
      d.text='';d.name='';say('Filed '+r.count+' part'+(r.count===1?'':'s')+' of “'+name+'”.');
    }),false,!d.name.trim()||!d.text.trim());
    const fromFile=button('File from the project',()=>act(async()=>{
      const file=d.file.trim(), r=await call('harnessMemoryIngest',{scope:'project',projectId:d.ownerId,ownerId:d.ownerId,file});
      d.file='';say('Filed '+r.count+' part'+(r.count===1?'':'s')+' of “'+file+'”.');
    }),false,d.scope!=='project'||!d.ownerId||!d.file.trim());
    s.append(input('Document name',d.name,(v)=>{d.name=v;pasted.disabled=!d.name.trim()||!d.text.trim();}),
      area('Document text',d.text,(v)=>{d.text=v;pasted.disabled=!d.name.trim()||!d.text.trim();},{maxlength:'60000',rows:'5'}),row(pasted));
    if(d.scope==='project')s.append(row(input('File in the project workspace',d.file,(v)=>{d.file=v;fromFile.disabled=!d.ownerId||!d.file.trim();},{maxlength:'400',placeholder:'notes/plan.md'}),fromFile));
    return s;
  }
  await render();
  return out;
}
