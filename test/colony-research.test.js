'use strict';
const {test}=require('node:test'), a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,readFileSync,rmSync}=require('node:fs');
const {join}=require('node:path'), {tmpdir}=require('node:os');
const {ColonyResearch}=require('../src/core/colony-research');
const {TEMPLATES}=require('../src/harness/automation');
const {parseHTML}=require('linkedom');
const program=(state,id)=>state.find(x=>x.id===id);
test('four offline experiments show comparable evidence, with no kept result unless the founder adopts one',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const lab=new ColonyResearch(db);
    a.equal(lab.overview().length,4);
    const run=(id)=>program(lab.change({id,action:'run'}),id);
    const mem=run('memory');a.equal(mem.report.cases.length,10);
    a.ok(mem.report.cases.every(c=>c.source&&c.expected&&c.variantMs>=0));
    a.equal(mem.report.variantPassed,10);
    const auto=run('automation');
    a.match(auto.report.cases.find(c=>c.label==='Unique effects').variant[0],/^2 writes/);
    a.ok(auto.report.variantPassed>auto.report.baselinePassed);
    const template=TEMPLATES.find(t=>t.id==='research-reviewed-intake-v1');
    a.equal(template.schedule,undefined);a.equal(template.trigger,undefined);
    a.equal(template.steps[0].kind,'approval');a.deepEqual(template.steps[1].after,['approve']);
    a.match(template.steps[1].goal,/Do not edit files or contact any external service/);
    const transit=run('transit').report.cases.at(-1);
    a.ok(parseInt(transit.baseline[0])>parseInt(transit.variant[0]));
    a.ok(parseInt(transit.variant[1].split(': ')[1])<parseInt(transit.baseline[1].split(': ')[1]));
    const crew=run('crew');a.equal(crew.report.baselinePassed,2);a.equal(crew.report.variantPassed,5);
    a.ok(lab.overview().every(p=>!p.kept));
    a.deepEqual(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(r=>r.name),['colony_research']);
  }finally{db.close();}
});
test('adoption, stale approval refusal, discard, restart and rollback are separate actions',()=>{
  const tmp=mkdtempSync(join(tmpdir(),'liminal-research-'));const path=join(tmp,'colony.db');
  let db=new DatabaseSync(path);
  try{
    let lab=new ColonyResearch(db);
    const act=(action,reportId)=>program(lab.change({id:'crew',action,reportId}),'crew');
    const first=act('run').report.id, second=act('run').report.id;
    a.throws(()=>act('adopt',first),/changed/);
    a.equal(act('adopt',second).kept.id,second);
    a.equal(act('discard',second).report,null);
    db.close();db=new DatabaseSync(path);lab=new ColonyResearch(db);
    a.equal(program(lab.overview(),'crew').kept.id,second);
    a.equal(act('rollback',second).kept,null);
  }finally{db.close();rmSync(tmp,{recursive:true,force:true});}
});
test('research panel runs evidence, keeps exact results, and rolls back through its visible controls',async()=>{
  const {document}=parseHTML('<html><body></body></html>'),db=new DatabaseSync(':memory:');
  const lab=new ColonyResearch(db), messages=[];
  const node=(tag,label,attrs={})=>{const e=document.createElement(tag);if(label)e.textContent=label;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
  const button=(label,fn)=>{const e=node('button',label);e.onclick=fn;return e;};
  const wrap=(...x)=>{const el=node('div');el.append(...x);return el;};
  const get=(p,label)=>[...p.querySelectorAll('button')].find(b=>b.textContent===label);
  const {researchPanel}=await import('../src/ui/research-panel.mjs');
  const view=()=>researchPanel({node,button,act:(fn)=>fn(),say:(x)=>messages.push(x),text:(x)=>node('p',x),row:wrap,box:wrap,
    call:(method,input)=>method==='researchList'?lab.overview():lab.change(input)});
  try{
    let p=await view();
    await get(p,'Run Crew review').onclick();p=await view();
    a.match(p.querySelector('[data-program="crew"]').textContent,/Expected: ownership/);
    await get(p,'Keep Reviewer pairing checklist').onclick();p=await view();
    a.match(p.querySelector('textarea[aria-label="Reviewer pairing checklist"]').value,/Reviewer A/);
    await get(p,'Roll back Reviewer pairing checklist').onclick();
    a.equal(program(lab.overview(),'crew').kept,null);
    a.equal(messages.length,3);
  }finally{db.close();}
});
test('the fixture shared with the Godot edition is what these experiments find',()=>{
  // editions/godot/tests/research_smoke.gd holds the Godot port to the same file. Timings are left out.
  const fixture=JSON.parse(readFileSync(join(__dirname,'../editions/godot/tests/fixtures/research-parity.json'),'utf8'));
  const db=new DatabaseSync(':memory:');
  try{
    const lab=new ColonyResearch(db);
    a.deepEqual(Object.keys(fixture.programs),lab.overview().map(p=>p.id));
    for(const {id,title,artifact} of lab.overview()){
      const r=program(lab.change({id,action:'run'}),id).report;
      a.deepEqual({title,artifact,baseline:r.baseline,variant:r.variant,baseline_passed:r.baselinePassed,variant_passed:r.variantPassed,
        cases:r.cases.map(c=>({label:c.label,source:c.source??null,expected:c.expected??null,baseline:c.baseline,variant:c.variant,
          baseline_ok:c.baselineOk??null,variant_ok:c.variantOk??null}))},fixture.programs[id]);
    }
  }finally{db.close();}
});
