import { heardAs } from './names.mjs';
const scope={
  memory:'SQLite FTS5 against ten fixed questions. Timings are local observations, not a production benchmark.',
  automation:'A scratch ledger exercises incomplete, unapproved and duplicate inputs, and interruption after an effect. Nothing is sent.',
  transit:'The same six simulated trips compare distance and intermediate footfall. The original transit system stays intact.',
  crew:'Fixed review tags check five synthetic issues. These are deterministic checklists, not live agent results.',
};
const copies={
  crew:'Reviewer A: check both original and renamed links. Reviewer B: check heading order, table of contents and review ownership. Compare findings before accepting.',
  automation:'Manual trigger only. Review the requested input before work; after an interruption, inspect the receipt before retrying. Never repeat an external action automatically.',
};
export async function researchPanel({call,act,say,node,button,row,text,box,open}){
  const programs=await call('researchList');
  const view=node('div',null,{'data-research-lab':''});
  view.append(text('Opt-in experiments on synthetic fixtures. Review evidence before keeping a result. Nothing here grants permissions, starts a model, or changes a task.',true));
  for(const p of programs){
    const section=box(node('h3',p.title),text(scope[p.id],true));section.dataset.program=p.id;
    const change=(action,report)=>()=>act(async()=>{
      await call('researchChange',{id:p.id,action,reportId:report??null});
      say(({run:'Research evidence is ready.',adopt:'Saved this version of the artifact.',discard:'Unkept result discarded.',rollback:'Saved artifact removed.'})[action]);
    });
    section.append(button('Run '+p.title,change('run'),true));
    const r=p.report;
    if(r){
      section.append(text(r.baseline+': '+r.baselinePassed+' · '+r.variant+': '+r.variantPassed+' checks passed.',true));
      const rows=node('ul');
      for(const c of r.cases){
        const timings=c.baselineMs==null?'':' · '+c.baselineMs.toFixed(3)+' ms / '+c.variantMs.toFixed(3)+' ms';
        rows.append(node('li',c.label+': '+c.baseline.join(', ')+' → '+c.variant.join(', ')+
          (c.expected?' · Expected: '+c.expected:'')+(c.source?' · Source: '+c.source:'')+timings));
      }
      const detail=node('details');detail.append(heardAs(node('summary','Inspect case-by-case evidence'),'Inspect case-by-case evidence: '+p.title),rows);section.append(detail,
        row(button('Keep '+p.artifact,change('adopt',r.id),false,p.kept?.id===r.id),heardAs(button('Discard result',change('discard',r.id)),'Discard result: '+p.title)));
    }
    if(p.kept){
      section.append(text('Kept: '+p.artifact+' · version '+p.kept.version));
      if(p.id==='memory')section.append(button('Open Memory Archive',()=>open('memory')));
      if(p.id==='automation')section.append(button('Open Automation Plant',()=>open('automation')));
      if(copies[p.id]){
        const recipe=node('textarea',null,{readonly:true,rows:3,'aria-label':p.artifact});
        recipe.value=copies[p.id];section.append(recipe);
      }
      section.append(button('Roll back '+p.artifact,change('rollback',p.kept.id)));
    }
    view.append(section);
  }
  return view;
}
