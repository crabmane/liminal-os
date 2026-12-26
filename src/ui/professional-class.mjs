// HR class selections are independent from execution, permissions and existing professions.
import { openClassDraft } from './command-panel.mjs';
import { specializationHistoryPanel } from './specialization-history-panel.mjs';

export function classControls(ctx,registry,a,active){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const saved=registry.members.find(m=>m.agentId===a.id);
  const chosen=registry.catalog.find(c=>c.id===saved?.classId);
  const area=box(node('strong','Professional class: '+(chosen?.name??'Not selected')),
    text('Descriptive class only. Existing profession, provider, permissions and work are unchanged.',true));
  area.setAttribute('data-employee-class',a.id);
  if(!saved||saved.invalid){
    area.append(text('Saved class record is unavailable or invalid; no recommendation can be prepared.',true));
    return area;
  }
  const recommendation=(c)=>c
    ?box(node('strong',c.title),text(c.goal),text('Suggested task only. Review and queue explicitly in Command Mode. No skill or experience is awarded by this selection.',true))
    :text('No class selected. Existing custom or plugin profession stays as it is.',true);
  if(!active){
    area.append(recommendation(chosen));
    return area;
  }
  const pick=node('select',null,{'aria-label':'Professional class for '+a.name});
  pick.append(node('option','No class selected',{value:'',selected:!chosen}));
  for(const c of registry.catalog)pick.append(node('option',c.name,{value:c.id,selected:c.id===saved.classId}));
  const history=specializationHistoryPanel(ctx,a,saved,registry,()=> (pick.value||null)===saved.classId);
  const preview=node('div');
  preview.append(recommendation(chosen));
  const save=button('Save class',()=>{history.reset(true);return act(async()=>{
    await call('harnessClassAssign',{agentId:a.id,classId:pick.value||null,expectedRevision:saved.revision});
    say(a.name+'’s professional class saved. No work started.');
  });},false,true);
  save.setAttribute('aria-label','Save class for '+a.name);
  const prepare=button('Prepare class task',()=>{
    openClassDraft(a.id,chosen);open('command');
  },true,!chosen);
  prepare.setAttribute('aria-label','Prepare class task for '+a.name);
  pick.addEventListener('change',()=>{
    const current=registry.catalog.find(c=>c.id===pick.value);
    save.disabled=(pick.value||null)===saved.classId;
    prepare.disabled=!chosen||!save.disabled;
    preview.replaceChildren(recommendation(current));history.reset();
  });
  area.append(row(pick,save),preview,text('Prepare class task replaces the current task draft, not any queued task.',true),row(prepare),history.section);
  return area;
}
