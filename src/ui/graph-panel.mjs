import {labels,visualGraphEditor} from './graph-editor.mjs';
const cache=new Map();
export async function graphPanel({call,act,say,node,button,row,text,box,projectId}){
  const el=node('section',null,{'aria-label':'Workflow Graph'});
  if(!projectId){el.append(text('Claim a storefront first.'));return el;}
  const data=await call('graphList',projectId);
  const state=cache.get(projectId)||{version:data.versions[0]?.id??null,preview:null,run:null,editor:null};
  cache.set(projectId,state);
  const active=()=>data.versions.find(x=>x.id===state.version);
  const editor=node('textarea',null,{'aria-label':'Editable workflow definition',maxlength:8192,rows:10});
  editor.value=state.editor??JSON.stringify(active()?.definition??data.template,null,2);
  editor.addEventListener('input',()=>{state.editor=editor.value;});
  const visual=visualGraphEditor({node,button,text,editor});
  const advanced=node('details');advanced.append(node('summary','Advanced JSON'),editor);
  const versions=node('select',null,{'aria-label':'Graph version'});
  versions.append(node('option','New recipe',{value:'',selected:state.version===null}));
  for(const v of data.versions)versions.append(node('option',v.definition.name+' · v'+v.revision+' (#'+v.id+')',{value:v.id,selected:state.version===v.id}));
  const previewHost=node('section');
  versions.addEventListener('change',()=>{
    state.version=versions.value?Number(versions.value):null;
    state.preview=null;state.editor=JSON.stringify(active()?.definition??data.template,null,2);
    editor.value=state.editor;visual.redraw();previewHost.replaceChildren();
  });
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
  const submit=(revision)=>()=>act(async()=>{
    const v=await call('graphSave',{definition:editor.value,previous:revision?state.version:null});
    state.version=v.id;state.editor=null;state.preview=null;say('Saved immutable workflow revision #'+v.id+'.');
  });
  const preview=()=>act(async()=>{
    if(!state.version)throw Error('Save this recipe first.');
    state.preview=await call('graphPreview',projectId,state.version);
    say('Scope previewed. No check was run.');
  });
  el.append(text('Connect local checks, evidence review and draft collection. These steps cannot run arbitrary commands, use a model, publish or contact the network.',true),
    node('h3','Recipe editor'),versions,visual.host,advanced,row(button('Save new graph',submit(false)),button('Save new revision',submit(true)),
      button('Preview scope',preview)));
  if(state.preview?.project===projectId&&state.preview.version===state.version){
    const plan=state.preview;
    previewHost.append(box(node('h3','Reviewed dependency plan'),stepList(plan.steps),
      text('Scope: '+plan.capabilities.join(', ')+'. Drafts wait for owner review.',true),
      button('Approve and run this graph',()=>act(async()=>{
        if(state.preview!==plan||state.version!==plan.version)throw Error('Preview this exact revision first.');
        if(state.editor!==null && state.editor!==JSON.stringify(active()?.definition??data.template,null,2))throw Error('Save editor changes before running a revision.');
        state.run=await call('graphStart',projectId,{version:plan.version,sha:plan.sha,approved:true});
        say('Graph run #'+state.run.id+' · '+state.run.status+'.');
      }),true)));
  }
  el.append(previewHost);
  if(data.runs.length){
    el.append(node('h3','Run history'));
    for(const run of data.runs.slice(0,8))el.append(row(button('Open run #'+run.id+' ('+run.status+')',()=>act(async()=>{
      state.run=await call('graphReplay',projectId,run.id);say('Read-only run history loaded.');
    }))));
  }
  if(state.run?.project===projectId){
    const live=state.run;
    el.append(node('h3','Run #'+live.id+' · '+live.status),stepList(live.definition.steps,live.steps));
    const gate=live.steps.find(x=>x.status==='waiting');
    if(live.status==='waiting'&&gate){
      const decision=(approved)=>()=>act(async()=>{
        state.run=await call('graphDecide',projectId,{run:live.id,step:gate.step,approved});
        say(state.run.status==='complete'?'Owner approved. Draft collected locally.':'Run is '+state.run.status+'.');
      });
      el.append(box(text('Review Outbox receipt #'+live.receipt+' before approving the draft. The patch has not been applied.'),
        row(button('Approve reviewed evidence',decision(true),true),button('Decline and skip draft',decision(false)))));
    }
    for(const s of live.steps){
      if(s.evidence?.markdown)el.append(box(node('h3',labels.draft),node('pre',s.evidence.markdown),
        button('Export this draft…',()=>act(async()=>{
          const done=await call('graphExport',projectId,{run:live.id,step:s.step});
          say(done?'Workflow draft exported.':'Export cancelled.');
        }))));
      if(s.evidence?.artifacts)el.append(box(text('Collected with Outbox receipt #'+s.evidence.receipt),
        ...s.evidence.artifacts.map(x=>text(x.step+' · SHA-256 '+x.sha256,true))));
    }
  }
  return el;
}
