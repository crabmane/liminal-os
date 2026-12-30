import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HarnessHub } from '../src/harness/desktop.js';
import { personnelFile } from '../src/ui/personnel-file.mjs';

// Minimal page-helper doubles: run the actual personnel component and its button callbacks
// through the real local desktop actions. No DOM/layout or native window claim.
function page(api) {
  const node=(tag, text, attrs={})=>({
    tag, attrs, text:text??'', children:[], value:attrs.value??'',
    append(...children){this.children.push(...children);},
    addEventListener(){},
    get textContent(){return this.text;},
    setAttribute(k,v){this.attrs[k]=v;},
    getAttribute(k){return this.attrs[k];},
    querySelectorAll(sel){return this.children.flatMap(c=>[c,...c.querySelectorAll(sel)]).filter(c=>c.tag===sel);},
  });
  const group=(...children)=>{const n=node('div');n.append(...children);return n;};
  const button=(label, press)=>Object.assign(node('button',label),{press});
  return {node,button,row:group,text:s=>node('p',s),call:async(k,...a)=>api[k](...a),act:fn=>fn(),say(){}};
}
const walk=n=>[n,...n.children.flatMap(walk)];
test('personnel review chooser shows only the employee’s finished tasks, records the chosen id, and exposes earlier feedback',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-personnel-linked-'));
  const hub=new HarnessHub();
  t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:'review-world',root,paused:true}));
  const a=api.harnessAgentCreate({name:'Review lead',provider:{kind:'scripted'}});
  const b=api.harnessAgentCreate({name:'Other lead',provider:{kind:'scripted'}});
  const p=api.harnessProjectCreate({name:'Review work'});
  const make=(agent,title)=>api.harnessTaskCreate({agentId:agent.id,projectId:p.id,title,goal:'Private goal marker'});
  const one=make(a,'Repeated title'),two=make(a,'Repeated title'),other=make(b,'Other person'),queued=make(a,'Still queued');
  for(const task of [one,two,other])await api.harnessCancel(task.id);
  const before=api.harnessState().tasks.map(t=>[t.id,t.status]);
  for(let i=0;i<6;i++)api.harnessPersonnelReview(a.id,{rating:'noted',note:'General '+i});
  const draw=()=>personnelFile(page(api),api.harnessPersonnel(),a,true);
  const found=walk(draw());
  const chooser=found.find(n=>n.attrs['aria-label']==='Review task for '+a.name);
  assert.deepEqual(new Set(chooser.children.map(n=>n.attrs.value)),new Set(['',one.id,two.id]));
  assert.ok(chooser.children.some(n=>n.text.includes(one.id)));
  assert.ok(!JSON.stringify(api.harnessPersonnel().files[a.id].reviewTasks).includes('Private goal marker'));
  chooser.value=two.id;
  found.find(n=>n.attrs['aria-label']==='Review note for '+a.name).value='Specific correction';
  await found.find(n=>n.tag==='button'&&n.text==='Correct '+a.name).press();
  let file=api.harnessPersonnel().files[a.id];
  assert.ok(file.reviews.some(r=>r.taskId===two.id&&r.task.title==='Repeated title'&&r.note==='Specific correction'));
  assert.equal(file.xp.total,0);
  assert.throws(()=>api.harnessPersonnelReview(a.id,{rating:'noted',taskId:other.id}),/not one of this agent/);
  const after=walk(draw());
  assert.ok(after.some(n=>n.tag==='summary'&&n.text==='Earlier reviews for '+a.name+' (2)'));
  assert.ok(after.some(n=>n.text.includes('Specific correction')&&n.text.includes(two.id)));
  assert.ok(after.some(n=>n.text.includes('General 0')));
  assert.deepEqual(api.harnessState().tasks.map(t=>[t.id,t.status]),before);
  assert.equal(queued.status,'queued');
});
