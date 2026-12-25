// DreamNotes is the focused notebook of the existing Memory Archive. A save is an
// explicit edit of a user-authored note in this world. Nothing is executed.
import { openMemory } from './memory-panel.mjs';

const SIZE = 12;
export async function notesPanel({call,open,node,button,text,row}) {
  const projects = (await call('harnessState')).projects;
  const out = node('div',null,{class:'dream-notes'});
  out.append(text('Write your own notes in the existing local Memory Archive. Choose colony knowledge (agents in any project may recall it) or one project (that project’s agents may recall it). Never put credentials here. Notes are quoted data, not instructions to run a task.',true));
  const status = node('p','Choose a saved note or write a new one.',{role:'status','aria-live':'polite'});
  const notebook = node('select',null,{'aria-label':'Notebook'});
  notebook.append(node('option','Colony knowledge',{value:'colony',selected:true}));
  for (const p of projects) notebook.append(node('option',p.name,{value:p.id}));
  const search = node('input',null,{type:'search','aria-label':'Search DreamNotes',maxlength:200});
  const list = node('div',null,{class:'dream-notes-list','aria-label':'Saved notes'});
  const title = node('input',null,{type:'text','aria-label':'Note title',maxlength:120});
  const body = node('textarea',null,{'aria-label':'Note body',maxlength:8000,rows:10});
  const counter = text('',true);
  let scopeKey='colony', query='', page=0, total=0, notes=[], saved=null, busy=false;
  const blank = () => ({title:'',body:''});
  const draft = () => ({title:title.value??'',body:body.value??''});
  const dirty = () => { const d=draft(), b=saved??blank();return d.title!==b.title||d.body!==b.body; };
  const scope = () => scopeKey==='colony'?{scope:'colony',projectId:null}:{scope:'project',projectId:scopeKey};
  const say = msg => { status.textContent=msg; };
  const canSwitch = () => {
    if (!dirty()) return true;
    say('Save your edits or discard the draft before switching notes.');
    return false;
  };
  const newNote = button('New note',()=>{if(!busy&&canSwitch())edit(null,true);},true);
  const find = button('Search',()=>run(async()=>{query=search.value;page=0;await loadList();}));
  const prev = button('Newer',()=>run(async()=>{if(page>0){page--;await loadList();}}));
  const next = button('Older',()=>run(async()=>{if((page+1)*SIZE<total){page++;await loadList();}}));
  const refresh = button('Refresh list',()=>run(loadList));
  const save = button('Save note',()=>run(async()=>{
    const d=draft();
    const result = saved
      ? await call('harnessNoteUpdate',saved.id,{expectedVersion:saved.version,...d})
      : await call('harnessNoteCreate',{...scope(),...d});
    // Use the canonical saved/redacted text, not the untrusted draft.
    edit(result,false);
    say('Saved version '+result.version+'. The Archive keeps earlier versions; known secrets are masked.');
    try{await loadList();}catch{say('Saved version '+result.version+'. The list could not refresh; use Refresh list.');}
  }),true);
  const discard = button('Discard unsaved edits',()=>{if(!busy){edit(saved,false);say('Unsaved edits discarded. The stored note is unchanged.');}});
  const reload = button('Reload saved version',()=>{if(!busy&&saved&&canSwitch())run(async()=>{edit(await call('harnessNote',saved.id),true);say('Loaded the current saved version.');});});
  const archive = button('Read versions in Memory Archive',()=>{
    if(!busy&&saved&&canSwitch()){openMemory(saved.id);open('memory');}
  });
  const selectedLabel = node('p','New unsaved note',{class:'dream-notes-selection'});
  out.append(row(node('label','Notebook:',{for:'dream-notes-book'}),notebook),row(search,find,refresh),list,
    row(prev,next,newNote),selectedLabel,title,body,counter,row(save,discard,reload,archive),status,
    text('Unsaved edits stay only in this open editor. Save before leaving DreamNotes. For delete, citations or documents use the Memory Archive.',true));
  notebook.id='dream-notes-book';
  notebook.addEventListener('change',()=>{
    if(busy||!canSwitch()){
      for(const option of notebook.children) {if(option.value===scopeKey)option.selected=true;else option.removeAttribute('selected');}
      return;
    }
    const key=notebook.value;
    if(key!=='colony'&&!projects.some(p=>p.id===key))return;
    scopeKey=key;query='';search.value='';page=0;edit(null,false);
    run(loadList);
  });
  title.addEventListener('input',sync);
  body.addEventListener('input',sync);
  search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(!busy)find.click();}});

  async function run(action) {
    if(busy||!out.isConnected)return;
    busy=true;sync();
    try{await action();}
    catch(e){say(e?.message??'The local notebook operation did not finish.');}
    finally{busy=false;sync();}
  }
  function edit(record,focus) {
    saved=record;
    title.value=record?.title??'';
    body.value=record?.body??'';
    selectedLabel.textContent=record?'Editing saved version '+record.version+' · '+record.title:'New unsaved note';
    sync();
    if(focus)title.focus();
  }
  async function loadList() {
    const response=await call('harnessNotes',{...scope(),q:query,limit:SIZE,offset:page*SIZE});
    total=response.total;notes=response.memories;
    // When a search/edit moves the last item off the current final page, move
    // to the last available page rather than presenting a misleading empty page.
    if(page>0&&page*SIZE>=total){page=Math.max(0,Math.ceil(total/SIZE)-1);return loadList();}
    const cards=notes.map(n=>{
      const b=button(n.title,()=>{
        if(!busy&&canSwitch())run(async()=>{const record=await call('harnessNote',n.id);edit(record,true);say('Opened saved version '+record.version+'.');});
      });
      b.setAttribute('data-note-id',n.id);
      const line=node('div',null,{class:'dream-note-row'});
      line.append(b,text('Version '+n.version+' · '+new Date(n.updatedAt).toISOString().slice(0,10),true));
      return line;
    });
    list.replaceChildren(node('h3','Saved notes · '+total),
      ...(cards.length?cards:[text(query?'No notes match this search.':'No handwritten notes in this notebook yet.',true)]),
      text('Page '+(page+1)+' of '+Math.max(1,Math.ceil(total/SIZE)),true));
    sync();
  }
  function sync() {
    const d=draft();
    counter.textContent=d.body.length+' / 8000 characters · '+(dirty()?'Unsaved edits':'No unsaved edits');
    const good=d.title.trim().length>0&&d.title.length<=120&&d.body.trim().length>0&&d.body.length<=8000;
    save.disabled=busy||!dirty()||!good;
    discard.disabled=busy||!dirty();
    reload.disabled=busy||!saved||dirty();
    archive.disabled=busy||!saved||dirty();
    prev.disabled=busy||page===0;next.disabled=busy||(page+1)*SIZE>=total;
    for(const b of [notebook,search,find,refresh,newNote,...list.querySelectorAll('button')])b.disabled=busy;
    title.readOnly=busy;body.readOnly=busy;
    for(const b of list.querySelectorAll('[data-note-id]'))b.setAttribute('aria-current',String(saved?.id===b.dataset.noteId));
  }

  try{await loadList();}
  catch(e){say(e?.message??'Saved notes unavailable.');}
  edit(null,false);
  return out;
}
