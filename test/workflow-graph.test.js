const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const {Mall}=require('../src/core/shift');
const {WorkflowGraphs,normalize,DEMO}=require('../src/core/workflow-graph');
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-dag-'));
  let mall;
  const reopen=()=>{mall?.close();mall=new Mall(dir);return {mall,graph:new WorkflowGraphs(mall)};};
  t.after(()=>{mall?.close();fs.rmSync(dir,{recursive:true,force:true});});
  return {dir,reopen,...reopen()};
}
const copy=()=>JSON.parse(JSON.stringify(DEMO));
const start=(g,p,v)=>g.start(p,{version:v.id,sha:g.preview(p,v.id).sha,approved:true});

test('graph parser sorts branches and rejects cycles, unknown dependencies and unapproved capabilities',()=>{
  const backwards=copy();backwards.steps.reverse();
  const d=normalize(backwards);
  for(const item of d.steps)for(const dep of item.after)assert.ok(d.steps.findIndex(x=>x.id===dep)<d.steps.indexOf(item));
  const cyc=copy();cyc.steps[1].after=['owner-review'];assert.throws(()=>normalize(cyc),/cycle/i);
  const unknown=copy();unknown.steps[1].after=['missing'];assert.throws(()=>normalize(unknown),/existing step/);
  const unsafe=copy();unsafe.steps[1].kind='shell';assert.throws(()=>normalize(unsafe),/unsupported capability/);
  const bypass=copy();bypass.steps[4].after=['verify-patch'];bypass.steps[5].after.push('owner-review');assert.throws(()=>normalize(bypass),/wait for owner review/);
  const stranded=copy();stranded.steps[3].after=['verify-patch'];assert.throws(()=>normalize(stranded),/terminal|branch/);
});
test('exact plan approval, two branches, durable gate, local draft, immutable revision and read-only replay',t=>{
  const {dir,reopen,mall,graph}=setup(t);
  const p=mall.claim('varied'), other=mall.claim('single');
  const input=path.join(dir,p.id,'README.md'), untouched=fs.readFileSync(input,'utf8');
  const version=graph.save({definition:copy()});
  const changed=copy();changed.name='Second recipe name';
  const revision=graph.save({definition:changed,previous:version.id});
  assert.equal(revision.revision,2);
  assert.equal(graph.version(version.id).definition.name,'Documentation handoff');
  assert.throws(()=>graph.start(p.id,{version:version.id,sha:revision.sha,approved:true}),/exact workflow revision/);
  assert.throws(()=>graph.start(p.id,{version:version.id,sha:version.sha,approved:false}),/approve/);
  assert.equal(mall.summary().receipts.length,0);
  const waiting=start(graph,p.id,version);
  assert.equal(waiting.status,'waiting');
  assert.deepEqual(waiting.steps.map(x=>x.status),['done','done','done','waiting']);
  assert.equal(mall.summary().receipts.length,1);
  assert.match(mall.receipt(waiting.receipt).patch,/docs\/orientation.md/);
  assert.throws(()=>graph.replay(other.id,waiting.id),/not found/);
  const resumed=reopen();
  const completed=resumed.graph.decide(p.id,{run:waiting.id,step:'owner-review',approved:true});
  assert.equal(completed.status,'complete');
  assert.match(completed.steps.find(s=>s.step==='handoff-draft').evidence.markdown,/No changes were applied/);
  assert.equal(completed.steps.find(s=>s.step==='outbox').evidence.artifacts.length,1);
  const draft=resumed.graph.artifact(p.id,{run:waiting.id,step:'handoff-draft'});
  assert.equal(draft.sha256,completed.steps.find(s=>s.step==='outbox').evidence.artifacts[0].sha256);
  assert.match(draft.filename,/^workflow-1-handoff-draft\.md$/);
  assert.throws(()=>resumed.graph.decide(p.id,{run:waiting.id,step:'owner-review',approved:true}),/no longer pending/);
  assert.deepEqual(resumed.graph.replay(p.id,waiting.id),completed);
  assert.equal(resumed.mall.summary().receipts.length,1);
  assert.equal(fs.readFileSync(input,'utf8'),untouched);
});
test('declined, ambiguous, stale, or stopped decisions never produce a draft',t=>{
  const {dir,mall,graph}=setup(t);
  const v=graph.save({definition:DEMO});
  const p=mall.claim('single');
  let r=start(graph,p.id,v);
  r=graph.decide(p.id,{run:r.id,step:'owner-review',approved:false});
  assert.equal(r.status,'blocked');
  assert.equal(r.steps.find(x=>x.step==='handoff-draft').status,'skipped');
  assert.throws(()=>graph.artifact(p.id,{run:r.id,step:'handoff-draft'}),/collect this run/i);
  const ambiguous=start(graph,mall.claim('two').id,v);
  assert.equal(ambiguous.status,'blocked');
  assert.equal(mall.receipt(ambiguous.receipt).status,'choice');
  r=start(graph,p.id,v);
  mall.pause(true);
  assert.throws(()=>graph.decide(p.id,{run:r.id,step:'owner-review',approved:true}),/stopped/);
  mall.pause(false);
  fs.appendFileSync(path.join(dir,p.id,'README.md'),'Modified during review.\n');
  r=graph.decide(p.id,{run:r.id,step:'owner-review',approved:true});
  assert.equal(r.status,'blocked');
  assert.match(r.steps.find(x=>x.step==='owner-review').evidence.reason,/changed/);
  assert.ok(!r.steps.some(x=>x.evidence?.markdown));
});
test('the graph check and durable step output roll back together on storage failure',t=>{
  const {mall,graph}=setup(t), p=mall.claim('single'), v=graph.save({definition:DEMO});
  const old=graph.write;
  graph.write=function(...args){if(args[1]==='verify-patch')throw Error('injected store fault');return old.apply(this,args);};
  assert.throws(()=>start(graph,p.id,v),/store fault/);
  assert.equal(mall.summary().receipts.length,0);
  assert.equal(graph.list(p.id).runs.length,0);
});

test('recipes and runs come out as the evidence shared with the Godot edition says',t=>{
  const {recipes,runs}=require('../editions/godot/tests/fixtures/flow-parity.json');
  assert.deepEqual([recipes.length,runs.length],[240,94]);
  const {dir,mall,graph}=setup(t);
  for(const [raw,want] of recipes){
    if(typeof want==='string'){assert.throws(()=>normalize(raw),{message:want});assert.throws(()=>graph.save({definition:raw}),{message:want});continue;}
    const saved=graph.save({definition:raw});
    assert.deepEqual([saved.definition.name,saved.definition.steps.map(s=>s.id),saved.sha,saved.id],want);
  }
  const claimed={};
  for(const [at,sample,decision,receipt,number,status,steps,words] of runs){
    const [, ,sha,version]=recipes[at][1], p=claimed[sample]??=mall.claim(sample).id;
    let run=graph.start(p,{version,sha,approved:true});
    if(decision){
      const readme=path.join(dir,p,'README.md'), old=fs.readFileSync(readme);
      if(decision==='changed')fs.appendFileSync(readme,'More.\n');
      run=graph.decide(p,{run:run.id,step:run.steps.find(s=>s.status==='waiting').step,approved:decision!=='declined'});
      fs.writeFileSync(readme,old);
    }
    assert.deepEqual([run.receipt,run.id,run.status],[receipt,number,status]);
    assert.deepEqual(run.steps.map(s=>[s.step,s.status,s.evidence?.reason??null]),steps);
    assert.deepEqual([...new Set(run.steps.map(s=>s.evidence?.markdown).filter(Boolean))],words===null?[]:[words]);
  }
});

test('its editor changes a recipe as the evidence shared with the Godot edition says',async()=>{
  const {recipes,edits}=require('../editions/godot/tests/fixtures/flow-parity.json');
  const {drive}=await import('./graph-editor-driver.mjs');
  assert.deepEqual([edits.length,edits.flat().length],[12,108]);
  for(const walk of edits){
    const editor=drive(recipes[0][0]);
    for(const [act,...want] of walk){editor.act(act);assert.deepEqual([editor.steps(),...editor.shown()],want);}
  }
});
