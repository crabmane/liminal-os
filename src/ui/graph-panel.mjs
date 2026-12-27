import {labels,visualGraphEditor,reorderableSteps} from './graph-editor.mjs';
const cache=new Map();
const missingSelection='The previously selected saved revision is outside the latest 20. The old preview was discarded. Select a visible saved revision or save the current draft as a new graph.';
const recheckSelection='The selected saved revision could not be confirmed in the latest 20. The old preview was discarded. Select a visible saved revision or save the current draft as a new graph.';
const exact=(value,fields)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===fields.length&&fields.every(k=>Object.hasOwn(value,k));
const id=value=>Number.isSafeInteger(value)&&value>0;
const canonicalDefinition=value=>reorderableSteps(value)&&value.name===value.name.trim();
function validGraphList(fresh,project){
  if(!exact(fresh,['template','versions','runs'])||!canonicalDefinition(fresh.template)||
    !Array.isArray(fresh.versions)||fresh.versions.length>20||!Array.isArray(fresh.runs)||fresh.runs.length>20)return false;
  let previous=Infinity;
  for(const v of fresh.versions){
    if(!exact(v,['id','parent','revision','definition','sha','created'])||!id(v.id)||v.id>=previous||
      !(v.parent===null||id(v.parent))||!id(v.revision)||!Number.isSafeInteger(v.created)||
      typeof v.sha!=='string'||v.sha.length!==64||!/^[0-9a-f]{64}$/.test(v.sha)||!canonicalDefinition(v.definition))return false;
    previous=v.id;
  }
  previous=Infinity;
  for(const run of fresh.runs){
    if(!exact(run,['id','graph','project','receipt','status','created'])||!id(run.id)||run.id>=previous||!id(run.graph)||
      run.project!==project||!(run.receipt===null||id(run.receipt))||!['running','waiting','complete','blocked'].includes(run.status)||
      !Number.isSafeInteger(run.created))return false;
    previous=run.id;
  }
  return true;
}
export async function graphPanel({call,act,say,node,button,row,text,box,projectId,worldId,graphRoute,isCurrent,registerCleanup}){
  const el=node('section',null,{'aria-label':'Workflow Graph'});
  if(!projectId){el.append(text('Claim a storefront first.'));return el;}
  const data=await call('graphList',projectId);
  if(typeof isCurrent==='function'&&!isCurrent())throw Error('The workflow selection changed. Reopen it.');
  const key=JSON.stringify([worldId??null,projectId]);
  const state=cache.get(key)||{version:data.versions[0]?.id??null,preview:null,run:null,editor:null,route:graphRoute,draftEpoch:0};
  if(state.route!==graphRoute){state.route=graphRoute;state.preview=null;state.run=null;}
  // graphList intentionally retains only the latest twenty versions.
  // Never associate a stale cached version/preview with the New recipe
  // fallback when that saved selection no longer appears in the list.
  const visible=data.versions.find(v=>v.id===state.version);
  if(state.version!==null&&!visible){
    state.reselectNotice=missingSelection;state.version=null;state.preview=null;state.draftEpoch++;
  }else if(state.preview&&(!visible||state.preview.project!==projectId||
    state.preview.version!==visible.id||state.preview.sha!==visible.sha)){
    state.preview=null;
  }
  cache.set(key,state);
  let disposed=false;
  const current=()=>!disposed&&el.isConnected&&state.route===graphRoute&&(typeof isCurrent!=='function'||isCurrent());
  // Station act() runs immediately; constructing a button must only
  // create a callback, not start a save, preview or approved operation.
  const perform=fn=>()=>{if(current())return act(async operationCurrent=>{
    const live=()=>current()&&(typeof operationCurrent!=='function'||operationCurrent());
    if(live())await fn(live);
  });};
  const active=()=>data.versions.find(x=>x.id===state.version);
  const canonical=()=>JSON.stringify(active()?.definition??data.template,null,2);
  const editor=node('textarea',null,{'aria-label':'Editable workflow definition',maxlength:8192,rows:10});
  editor.value=state.editor??canonical();
  const savedDraft=()=>{
    const v=active();
    return v&&editor.value===JSON.stringify(v.definition,null,2)?v:null;
  };
  const previewHost=node('section');
  function invalidatePreview(){state.preview=null;previewHost.replaceChildren();}
  editor.addEventListener('input',()=>{
    if(!current())return;
    state.editor=editor.value;state.draftEpoch++;invalidatePreview();
  });
  const visual=visualGraphEditor({node,button,text,editor,isCurrent:current});
  registerCleanup?.(()=>{disposed=true;visual.dispose();});
  const advanced=node('details');advanced.append(node('summary','Advanced JSON'),editor);
  let saveRevision;
  const selectionNotice=text(state.reselectNotice??'',true);
  selectionNotice.setAttribute('aria-live','polite');
  selectionNotice.hidden=!state.reselectNotice;
  const versions=node('select',null,{'aria-label':'Graph version'});
  versions.append(node('option','New recipe',{value:'',selected:state.version===null}));
  for(const v of data.versions)versions.append(node('option',v.definition.name+' · v'+v.revision+' (#'+v.id+')',{value:v.id,selected:state.version===v.id}));
  versions.addEventListener('change',()=>{
    if(!current()||versions.disabled)return;
    const version=versions.value?Number(versions.value):null;
    if(version!==null&&!data.versions.some(v=>v.id===version))return;
    state.version=version;state.draftEpoch++;invalidatePreview();
    state.reselectNotice=null;selectionNotice.textContent='';selectionNotice.hidden=true;
    if(saveRevision)saveRevision.disabled=version===null;
    state.editor=canonical();editor.value=state.editor;visual.redraw();
  });
  // The mounted versions list can already be stale when another writer
  // saves enough versions to evict a still-visible selection. Recheck the
  // existing latest-20 list immediately before any saved-version action.
  // This is a point-in-time UI guard, not a transaction with the backend.
  const capture=(saved,live)=>({route:state.route,epoch:state.draftEpoch,version:saved.id,sha:saved.sha,
    canonical:JSON.stringify(saved.definition,null,2),draft:editor.value,preview:state.preview,live});
  const sameSelection=snapshot=>current()&&state.route===snapshot.route&&state.draftEpoch===snapshot.epoch&&
    state.version===snapshot.version&&active()?.sha===snapshot.sha&&editor.value===snapshot.draft&&state.preview===snapshot.preview&&
    !versions.disabled&&versions.value===String(snapshot.version);
  function unchanged(snapshot){
    if(!sameSelection(snapshot))return false;
    if(!snapshot.live()){invalidatePreview();return false;} // same panel, but its accepted operation epoch was revoked
    return true;
  }
  function discardSelection(message){
    state.editor=editor.value;state.version=null;state.draftEpoch++;state.reselectNotice=message;
    invalidatePreview();
    saveRevision.disabled=true;
    // Do not let the old, potentially stale options act before redraw.
    versions.disabled=true;
    for(const option of versions.querySelectorAll('option'))option.selected=option.value==='';
    selectionNotice.textContent=message;selectionNotice.hidden=false;
    say(message);
  }
  async function recheck(snapshot){
    if(!unchanged(snapshot))return false;
    let fresh;
    try{fresh=await call('graphList',projectId);}
    catch{if(unchanged(snapshot))discardSelection(recheckSelection);return false;}
    if(!unchanged(snapshot))return false;
    try{
      if(!validGraphList(fresh,projectId))throw Error('Invalid graph list.');
      const saved=fresh.versions.find(v=>v.id===snapshot.version);
      if(!saved){if(unchanged(snapshot))discardSelection(missingSelection);return false;}
      if(saved.sha!==snapshot.sha||JSON.stringify(saved.definition,null,2)!==snapshot.canonical){
        if(unchanged(snapshot))discardSelection(recheckSelection);return false;
      }
      return unchanged(snapshot);
    }catch{if(unchanged(snapshot))discardSelection(recheckSelection);return false;}
  }
  function stepList(steps,record=[]){
    const list=node('ol',null,{class:'graph-steps'});
    for(const s of steps){
      const observed=record.find(x=>x.step===s.id);
      const entry=node('li');entry.append(node('strong',labels[s.kind]||s.kind),
        text(s.id+(s.after.length?' · after '+s.after.join(', '):' · start'),true));
      if(observed)entry.append(text(observed.status+(observed.evidence?.reason?' · '+observed.evidence.reason:'')));
      else if(record.length)entry.append(text('Waiting for dependencies.',true));
      list.append(entry);
    }
    return list;
  }
  const submit=(revision)=>perform(async live=>{
    if(!live())return;
    const saved=active();
    if(revision&&!saved)throw Error('Select a saved recipe before saving a new revision.');
    const definition=editor.value,version=state.version,epoch=state.draftEpoch;
    if(revision){
      const snapshot=capture(saved,live);
      if(!await recheck(snapshot)||!unchanged(snapshot))return;
    }
    const v=await call('graphSave',{definition,previous:revision?version:null});
    if(!live()||state.draftEpoch!==epoch||state.version!==version||editor.value!==definition)return;
    state.version=v.id;state.editor=null;state.draftEpoch++;state.reselectNotice=null;invalidatePreview();
    say('Saved immutable workflow revision #'+v.id+'.');
  });
  const preview=()=>perform(async live=>{
    if(!live())return;
    const saved=savedDraft();
    if(!saved)throw Error('Save this recipe first.');
    invalidatePreview();
    const snapshot=capture(saved,live),version=saved.id;
    if(!await recheck(snapshot)||!unchanged(snapshot))return;
    const plan=await call('graphPreview',projectId,version);
    if(!unchanged(snapshot))return;
    const currentSaved=savedDraft();
    if(!currentSaved||currentSaved.id!==version||currentSaved.sha!==saved.sha||plan.project!==projectId||plan.version!==version||plan.sha!==saved.sha)throw Error('Preview did not match the saved workflow.');
    state.preview=plan;
    say('Scope previewed. No check was run.');
  });
  el.append(text('Connect local checks, evidence review and draft collection. These steps cannot run arbitrary commands, use a model, publish or contact the network.',true));
  el.append(selectionNotice);
  saveRevision=button('Save new revision',submit(true),false,!active());
  el.append(node('h3','Recipe editor'),versions,visual.host,advanced,row(button('Save new graph',submit(false)),saveRevision,
      button('Preview scope',preview())));
  const selectedSaved=savedDraft();
  if(selectedSaved&&state.preview?.project===projectId&&state.preview.version===selectedSaved.id&&state.preview.sha===selectedSaved.sha){
    const plan=state.preview;
    previewHost.append(box(node('h3','Reviewed dependency plan'),stepList(plan.steps),
      text('Scope: '+plan.capabilities.join(', ')+'. Drafts wait for owner review.',true),
      button('Approve and run this graph',perform(async live=>{
        if(!live())return;
        if(state.preview!==plan||state.version!==plan.version)throw Error('Preview this exact revision first.');
        const saved=savedDraft();
        if(!saved||saved.id!==plan.version||saved.sha!==plan.sha||plan.project!==projectId)throw Error('Save editor changes and preview the exact saved revision before running.');
        const snapshot=capture(saved,live);
        if(!await recheck(snapshot)||!unchanged(snapshot))return;
        const run=await call('graphStart',projectId,{version:plan.version,sha:plan.sha,approved:true});
        if(!current())return;state.run=run;
        say('Graph run #'+state.run.id+' · '+state.run.status+'.');
      }),true)));
  }
  el.append(previewHost);
  if(data.runs.length){
    el.append(node('h3','Run history'));
    for(const run of data.runs.slice(0,8))el.append(row(button('Open run #'+run.id+' ('+run.status+')',perform(async()=>{
      if(!current())return;const result=await call('graphReplay',projectId,run.id);
      if(!current())return;state.run=result;say('Read-only run history loaded.');
    }))));
  }
  if(state.run?.project===projectId){
    const live=state.run;
    el.append(node('h3','Run #'+live.id+' · '+live.status),stepList(live.definition.steps,live.steps));
    const gate=live.steps.find(x=>x.status==='waiting');
    if(live.status==='waiting'&&gate){
      const decision=(approved)=>perform(async()=>{
        if(!current())return;const result=await call('graphDecide',projectId,{run:live.id,step:gate.step,approved});
        if(!current())return;state.run=result;
        say(state.run.status==='complete'?'Owner approved. Draft collected locally.':'Run is '+state.run.status+'.');
      });
      el.append(box(text('Review Outbox receipt #'+live.receipt+' before approving the draft. The patch has not been applied.'),
        row(button('Approve reviewed evidence',decision(true),true),button('Decline and skip draft',decision(false)))));
    }
    for(const s of live.steps){
      if(s.evidence?.markdown)el.append(box(node('h3',labels.draft),node('pre',s.evidence.markdown),
        button('Export this draft…',perform(async()=>{
          if(!current())return;const done=await call('graphExport',projectId,{run:live.id,step:s.step});
          if(!current())return;say(done?'Workflow draft exported.':'Export cancelled.');
        }))));
      if(s.evidence?.artifacts)el.append(box(text('Collected with Outbox receipt #'+s.evidence.receipt),
        ...s.evidence.artifacts.map(x=>text(x.step+' · SHA-256 '+x.sha256,true))));
    }
  }
  return el;
}
