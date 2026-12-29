import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {graphPanel} from '../src/ui/graph-panel.mjs';
import core from '../src/core/shift.js';
import library from '../src/core/workflow-graph.js';
test('graph controls preview the rule, stop at the approval gate, then collect the rendered draft',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-graph-ui-')), mall=new core.Mall(temp);
  t.after(()=>{mall.close();fs.rmSync(temp,{recursive:true,force:true});});
  const {document}=parseHTML('<html><body><div id="host"></div></body></html>');
  const graphs=new library.WorkflowGraphs(mall),p=mall.claim('single');
  const host=document.getElementById('host');
  const route={graphList:'list',graphSave:'save',graphPreview:'preview',graphStart:'start',graphDecide:'decide',graphReplay:'replay'};
  const node=(tag,value,attrs={})=>{
    const e=document.createElement(tag);if(value!=null)e.textContent=value;
    for(const [key,value] of Object.entries(attrs))e.setAttribute(key,value);
    return e;
  };
  const append=(tag,...children)=>{const e=node(tag);e.append(...children);return e;};
  let work=Promise.resolve(),drawing=false;
  const ctx={projectId:p.id,call:(name,...args)=>Promise.resolve(graphs[route[name]](...args)),
    say:()=>{},act:(fn)=>{if(drawing)throw Error('drawing the page ran an action');work=fn().then(render);return work;},node,text:(v)=>node('p',v),
    button:(label,fn)=>{const e=node('button',label);e.addEventListener('click',fn);return e;},row:(...x)=>append('div',...x),box:(...x)=>append('section',...x)};
  // The app's act runs what it is given at once, so a button must be handed a function that calls it.
  async function render(){drawing=true;const page=await graphPanel(ctx);drawing=false;host.replaceChildren(page);}
  async function click(label){
    const target=[...host.querySelectorAll('button')].find(x=>x.textContent===label);
    assert.ok(target,label);
    target.click();await work;
  }
  await render();
  const name=host.querySelector('input[aria-label="Recipe name"]');
  name.value='Two-branch handoff';
  name.dispatchEvent(new document.defaultView.Event('input'));
  await click('Add step');
  assert.match(host.querySelector('[role=status]').textContent,/Added inspect before owner-review/);
  let extra=host.querySelector('input[aria-label="owner-review after inspect"]');
  assert.equal(extra.checked,true);
  extra.checked=false;
  extra.dispatchEvent(new document.defaultView.Event('change'));
  assert.equal(host.querySelector('input[aria-label="owner-review after inspect"]').checked,false);
  extra=host.querySelector('input[aria-label="owner-review after inspect"]');
  extra.checked=true;
  extra.dispatchEvent(new document.defaultView.Event('change'));
  await click('Save new graph');
  assert.equal(graphs.list(p.id).versions[0].definition.name,'Two-branch handoff');
  assert.ok(graphs.list(p.id).versions[0].definition.steps.find(s=>s.id==='owner-review').after.includes('inspect'));
  await click('Preview scope');
  assert.equal(mall.summary().receipts.length,0);
  await click('Approve and run this graph');
  assert.match(host.textContent,/Run #1 · waiting/);
  assert.equal(host.querySelector('pre'),null);
  await click('Approve reviewed evidence');
  assert.match(host.textContent,/Collected with Outbox receipt #1/);
  assert.match(host.querySelector('pre').textContent,/No changes were applied/);
  await click('Remove inspect');
  await click('Save new revision');
  const versions=graphs.list(p.id).versions;
  assert.equal(versions[0].revision,2);
  assert.ok(!versions[0].definition.steps.some(s=>s.id==='inspect'));
  assert.ok(versions[1].definition.steps.some(s=>s.id==='inspect'));
});
