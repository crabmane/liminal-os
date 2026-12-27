import {localOcrPanel} from './local-ocr-panel.mjs';
import {webpageArchivePanel} from './webpage-archive-panel.mjs';
import {rssSnapshotPanel} from './rss-snapshot-panel.mjs';
import {researchCollectionPanel} from './research-collection-panel.mjs';
import {memoryCitationCheck} from './memory-citation-check.mjs';
import {coreProjectReplayPanel} from './core-project-replay-panel.mjs';
// Memory Archive: the colony's long-term memory, read from the harness. Each memory says which
// layer it belongs to, who owns it, where it came from and which version it is. State lives at
// module scope because every action re-renders the panel.
const LAYERS={colony:'Colony',agent:'Agent',department:'Department',project:'Project'};
const PAGE=20;
const mem={layer:'',owner:'',q:'',page:0,open:null,edit:null,confirm:null,
  add:{scope:'colony',ownerId:'',title:'',body:''},doc:{scope:'project',ownerId:'',name:'',text:'',file:''}};

export function openMemory(id){ if(typeof id==='string'){mem.open=id;mem.edit=null;mem.confirm=null;} }

export async function memoryPanel({call,act,say,node,button,row,text,box,isCurrent=()=>true,researchCurrent=isCurrent,researchCall=call,publicationCurrent=researchCurrent,briefingCurrent=publicationCurrent,webpageCurrent,webpageCall,ocrCurrent,ocrCall}){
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
  const body=node('div');let renderEpoch=0;
  out.append(body,coreProjectReplayPanel({call,node,button,row,text,isCurrent}),researchCollectionPanel({call:researchCall,node,button,row,text,isCurrent:researchCurrent,reportCurrent:briefingCurrent}),rssSnapshotPanel({node,button,row,text,isCurrent:publicationCurrent}));
  if(ocrCurrent&&ocrCall)out.append(localOcrPanel({node,button,row,text,ocrCurrent,ocrCall}));
  if(webpageCurrent&&webpageCall)out.append(webpageArchivePanel({node,button,row,text,webpageCurrent,webpageCall,ocrCurrent,ocrCall}));
  function showPage(n){if(compact){mem.page=n;render().catch(e=>say(e.message));}else act(async()=>{mem.page=n;});}
  async function render(){
    const epoch=++renderEpoch;
    const size=compact&&mem.q?3:PAGE;
    const page=await call('harnessMemories',{scope:mem.layer||null,ownerId:mem.owner||null,q:mem.q,limit:size,offset:mem.page*size});
    if(epoch!==renderEpoch)return;
    const parts=[node('h3','Memories ('+page.total+')')];
    const search=input('Search memories',mem.q,(v)=>{mem.q=v;},{maxlength:'200',type:'search'});
    search.addEventListener('keydown',(e)=>{if(e.key==='Enter')showPage(0);});
    parts.push(row(...layerOwner('Filter',mem,true),search,button('Search',()=>showPage(0))));
    if(available)parts.push(button(compact?'Use standard result list':'Use research preset (3 results per page)',()=>{compact=!compact;mem.page=0;render().catch(e=>say(e.message));}));
    if(!page.memories.length)parts.push(text(mem.q?'Nothing matches that search.':'No memories here yet.',true));
    const list=node('ul',null,{class:'memory-list'});
    for(const m of page.memories){
      const li=node('li',null,{'data-memory':m.id,'data-layer':m.scope});
      li.append(node('strong',m.title),text(m.attribution,true),
        row(button(mem.open===m.id?'Close':'View',()=>act(async()=>{mem.open=mem.open===m.id?null:m.id;mem.edit=null;mem.confirm=null;}))));
      list.append(li);
    }
    parts.push(list);
    if(page.total>size)parts.push(row(button('Newer',()=>showPage(mem.page-1),false,mem.page===0),
      text('Page '+(mem.page+1)+' of '+Math.ceil(page.total/size),true),
      button('Older',()=>showPage(mem.page+1),false,(mem.page+1)*size>=page.total)));
    if(mem.open){
      try{parts.push(await detail(await call('harnessMemory',mem.open),epoch));}
      catch{if(epoch===renderEpoch)mem.open=null;}
    }
    parts.push(graphSection(),addForm(),docForm());
    parts.push(node('h3','Upkeep'),text('Merging keeps the oldest copy of memories with the same layer, owner and text. Owner-filed webpage snapshots keep separate citations and histories. Exports are plain JSON for this world; keep them private.',true),
      row(button('Merge exact duplicates',()=>act(async()=>{const r=await call('harnessMemoryConsolidate');say(r.removed?r.removed+' duplicate memor'+(r.removed===1?'y':'ies')+' merged.':'No duplicates found.');})),
        button('Export memory archive…',()=>act(async()=>{const r=await call('harnessMemoryExport');say(r?r.count+' memories exported.':'Export cancelled.');})),
        button('Import memory archive…',()=>act(async()=>{const r=await call('harnessMemoryImport');say(r?r.added+' memories imported, '+r.skipped+' skipped.':'Import cancelled.');}))));
    if(epoch===renderEpoch)body.replaceChildren(...parts);
  }
  // Deliberate local graph retrieval: no query until the user chooses a concrete scope
  // and loads it; scope/keyword changes invalidate an in-flight result.
  function graphSection(){
    const out=node('section',null,{'data-knowledge-graph':''});
    const controls=node('div'), result=node('div',null,{'data-knowledge-result':''});
    const graphOwners={...owners,agent:[...owners.agent,...(state.formerAgents??[]).map(a=>[a.id,a.name+' (former)'])]};
    const g={scope:'colony',ownerId:null,q:'',offset:0}, limit=12;
    let revision=0;
    const invalidate=()=>{revision++;g.offset=0;result.replaceChildren();};
    const relation={'stored-in':'stored in','report-of':'recorded report link','saved-during':'saved during recorded task',
      'assigned-agent':'assigned to agent','assigned-project':'belongs to project'};
    const show=()=>{
      const scope=pick('Graph scope',Object.entries(LAYERS),g.scope,v=>{g.scope=v;g.ownerId=null;invalidate();show();});
      const list=graphOwners[g.scope]??[];
      const owner=g.scope==='colony'?null:pick('Graph owner',[['','Choose an owner'],...list],g.ownerId??'',v=>{
        g.ownerId=v||null;invalidate();load.disabled=!g.ownerId;
      });
      const search=input('Graph search',g.q,v=>{g.q=v;invalidate();},{maxlength:'200',type:'search'});
      const load=button('Load evidence graph',()=>read(0),false,g.scope!=='colony'&&!g.ownerId);
      controls.replaceChildren(row(scope,...(owner?[owner]:[]),search,load));
    };
    async function read(offset){
      if(g.scope!=='colony'&&!g.ownerId)return;
      const current=++revision, request={scope:g.scope,ownerId:g.ownerId,q:g.q,limit,offset};
      result.replaceChildren(text('Reading local records…',true));
      try{
        const page=await call('harnessKnowledgeGraph',request);
        if(current!==revision||!out.isConnected)return;
        if(page?.format!=='liminal-knowledge-graph/1'||page.scope!==request.scope||page.ownerId!==request.ownerId||
          page.q!==request.q||page.offset!==request.offset||page.limit!==request.limit)throw Error('Graph response is invalid.');
        g.offset=offset;
        const byId=new Map(page.nodes.map(n=>[n.id,n])), memories=page.nodes.filter(n=>n.kind==='memory');
        const nodes=node('ul',null,{'aria-label':'Knowledge graph nodes'});
        for(const n of page.nodes){
          const item=node('li',null,{'data-knowledge-node':n.id});
          item.append(node('strong',n.label),text(n.kind+(n.source?' · recorded origin: '+n.source+' · version '+n.version:'')+(n.status?' · '+n.status:''),true));
          if(n.kind==='memory')item.append(button('Inspect citation',()=>act(async()=>{mem.open=n.recordId;mem.edit=null;mem.confirm=null;})));
          nodes.append(item);
        }
        const edges=node('ul',null,{'aria-label':'Recorded graph links'});
        for(const e of page.edges)edges.append(node('li',(byId.get(e.from)?.label??'Missing')+' · '+(relation[e.relation]??'Recorded link')+' · '+(byId.get(e.to)?.label??'Missing'),
          {'data-knowledge-edge':e.relation}));
        result.replaceChildren(text('Memory records: '+memories.length+' of '+page.total),
          ...(memories.length?[]:[text('No memories match this scope and search.',true)]),
          node('h4','Nodes'),nodes,node('h4','Recorded links'),edges,
          row(button('Newer graph page',()=>read(Math.max(0,offset-limit)),false,offset===0),
            button('Older graph page',()=>read(offset+limit),false,offset+limit>=page.total)));
      }catch(e){if(current===revision&&out.isConnected)result.replaceChildren(text(e.message,true));}
    }
    out.append(node('h3','Knowledge graph'),text('Explore actual local memory, task and owner links in one chosen scope. These links record stored relationships, not meaning, causal claims or factual truth. No external lookup or model runs.',true),controls,result);
    show();
    return out;
  }
  function citationView(revision,m,epoch){
    const c=revision.citation;
    if(!c||c.format!=='liminal-memory-citation/1')return text('Version citation is unavailable.',true);
    const origin={
      user:'User-written note.',document:'Filed local document; its external origin has not been verified.',
      import:'Imported archive record; its original provenance has not been verified.',
      agent:'Agent-written record.',task:'Task report.'
    };
    const evidence={
      'recorded-origin':'Recorded origin only; no source verification is claimed.',
      'workspace-original-body-match':'Original saved body matches its recorded reviewed workspace body digest; the current file and factual truth are not verified.',
      'workspace-edited':'Edited memory; original workspace provenance is historical, not the current file.',
      'workspace-mismatch':'Stored original body does not match its recorded workspace digest.',
      'workspace-unverified':'Workspace provenance is unverified.',
      'webpage-original-text-match':'Original saved body matches its recorded owner-supplied webpage text digest. No website was fetched or authenticated.',
      'webpage-edited':'Edited revision; the original supplied webpage text remains historical, not a current webpage.',
      'webpage-mismatch':'Stored original text does not match its recorded supplied snapshot digest.',
      'webpage-unverified':'Supplied webpage snapshot provenance is unavailable or malformed.',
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
    if(m.scope==='project'&&m.ownerId&&m.ownerName!=null)v.append(memoryCitationCheck({call,node,button,text,projectId:m.ownerId,memoryId:m.id,version:c.version,
      active:()=>isCurrent()&&out.isConnected&&v.isConnected&&epoch===renderEpoch&&mem.open===m.id&&!mem.edit}));
    if(m?.source==='user'&&m.sourceRef==null&&m.agentId==null&&m.taskId==null&&
      (m.scope==='colony'&&m.ownerId==null||m.scope==='project'&&m.ownerId&&m.ownerName!=null)){
      const feedback=node('p','',{role:'status'});
      const exportButton=button('Export stored version '+c.version+'…',async()=>{
        if(exportButton.disabled||!out.isConnected)return;
        exportButton.disabled=true;
        try{
          const r=await call('harnessNoteExport',{id:m.id,scope:m.scope,projectId:m.ownerId,
            version:c.version,sha256:c.sha256});
          feedback.textContent=r?'Exported stored version '+r.version+'. Keep the file private.':'Export cancelled.';
        }catch(e){feedback.textContent=e.message;}
        finally{exportButton.disabled=false;}
      });
      v.append(text('Export only this visible saved revision and its citation as private local JSON. No other notes, no unsaved edits, no upload. This is not a restorable archive.',true),
        exportButton,feedback);
    }
    return v;
  }
  async function detail(m,epoch){
    const view=box(node('h3',m.title),text(m.attribution,true));
    view.setAttribute('data-open-memory',m.id);
    if(mem.edit){
      view.append(input('Memory title',mem.edit.title,(v)=>{mem.edit.title=v;}),area('Memory text',mem.edit.body,(v)=>{mem.edit.body=v;}),
        row(button('Save changes',()=>act(async()=>{await call('harnessMemoryUpdate',m.id,{title:mem.edit.title,body:mem.edit.body});mem.edit=null;say('Memory saved as a new version.');}),true),
          button('Cancel',()=>act(async()=>{mem.edit=null;}))));
    }else{
      view.append(node('pre',m.body,{class:'memory-body'}),citationView(m.history[0]??{},m,epoch),
        row(button('Edit',()=>act(async()=>{mem.edit={title:m.title,body:m.body};})),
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
          citationView(v,m,epoch),button('Close earlier version',()=>reading.replaceChildren())))));
        h.append(item);
      }
      view.append(node('h4','Earlier versions'),h,reading);
    }
    return view;
  }
  function addForm(){
    const a=mem.add, ready=()=>a.title.trim()&&a.body.trim()&&(a.scope==='colony'||a.ownerId);
    const save=button('Save memory',()=>act(async()=>{
      const m=await call('harnessMemoryCreate',{scope:a.scope,ownerId:a.scope==='colony'?null:a.ownerId,title:a.title,body:a.body});
      a.title='';a.body='';mem.open=m.id;say('Memory saved.');
    }),true,!ready());
    const sync=()=>{save.disabled=!ready();};
    const s=node('section',null,{class:'memory-add'});
    s.append(node('h3','Add a memory'),row(...layerOwner('New memory',a,false)),
      input('Memory title',a.title,(v)=>{a.title=v;sync();}),area('Memory text',a.body,(v)=>{a.body=v;sync();}),row(save));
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
