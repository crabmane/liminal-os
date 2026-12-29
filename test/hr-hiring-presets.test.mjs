import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HarnessHub } from '../src/harness/desktop.js';
import { hiringApplication } from '../src/ui/hr-hiring.mjs';

// Exercise the real hiring application callbacks with the real desktop API;
// the small page adapter does not claim native window or layout coverage.
function page(api) {
  const node=(tag,text,attrs={})=>({
    tag,attrs,text,children:[],listeners:{},selected:false,raw:'',
    append(...items){this.children.push(...items);},
    getAttribute(k){return this.attrs[k];},
    setAttribute(k,v){this.attrs[k]=v;if(k==='selected')this.selected=true;},
    removeAttribute(k){delete this.attrs[k];if(k==='selected')this.selected=false;},
    addEventListener(k,cb){this.listeners[k]=cb;},
    get value(){return this.tag==='select'?(this.children.find(c=>c.selected)??this.children[0])?.attrs.value??'':this.raw;},
    set value(v){if(this.tag==='select')for(const o of this.children)o.selected=o.attrs.value===v;else this.raw=v;}
  });
  const group=(...xs)=>{const n=node('div');n.append(...xs);return n;};
  const button=(label,press)=>Object.assign(node('button',label),{press});
  return {node,button,row:group,box:group,text:s=>node('p',s),call:async(k,...a)=>api[k](...a),act:fn=>fn(),say(){}};
}
const walk=n=>[n,...n.children.flatMap(walk)];
test('role presets are editable drafts; explicit hire records class without new authority',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-hire-template-'));
  const hub=new HarnessHub();
  t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:'role-world',root,paused:true}));
  const lead=api.harnessAgentCreate({name:'Lead',profession:'Architect',provider:{kind:'scripted'}});
  api.harnessAutonomySet(lead.id,0,api.harnessPersonnel().files[lead.id].revision);
  const state=api.harnessState(),registry=api.harnessClasses();
  const app=hiringApplication(page(api),state,registry,[lead],true),nodes=walk(app);
  const field=label=>nodes.find(n=>n.attrs['aria-label']===label);
  const template=field('Hiring role template'),job=field('Sub-agent profession'),cls=field('Hiring professional class'),name=field('Sub-agent name');
  assert.equal(template.children.length,10);
  template.children.find(o=>o.attrs.value==='security').setAttribute('selected','');
  assert.equal(template.value,'security');template.listeners.change();
  assert.equal(job.value,'Sentinel');assert.equal(cls.value,'security-analyst');
  assert.equal(api.harnessState().agents.length,1);assert.equal(api.harnessState().tasks.length,0);
  job.value='Engineer';job.listeners.change();
  assert.equal(template.value,''); assert.equal(cls.value,'security-analyst');
  cls.value='software-engineer';cls.listeners.change();name.value='Rin';name.listeners.input();
  await nodes.find(n=>n.tag==='button'&&n.text==='Hire sub-agent').press();
  const a=api.harnessState().agents.find(a=>a.name==='Rin');
  assert.equal(a.profession,'Engineer');assert.equal(a.leadId,lead.id);
  assert.equal(a.providerLabel,'scripted (not AI)');assert.equal(a.departmentId,null);
  assert.equal(api.harnessClasses().members.find(m=>m.agentId===a.id).classId,'software-engineer');
  const presetLevel=api.harnessPersonnel().files[a.id].autonomy.level;
  assert.equal(api.harnessPersonnel().files[lead.id].autonomy.level,0);
  assert.equal(api.harnessState().tasks.length,0);
  assert.equal(api.harnessPersonnel().files[a.id].xp.total,0);
  hub.close('role-world');
  assert.equal(api.harnessClasses().members.find(m=>m.agentId===a.id).classId,'software-engineer');
  const old=api.harnessHire({leadId:lead.id,name:'Old form',profession:'Oracle'});
  assert.equal(api.harnessClasses().members.find(m=>m.agentId===old.id).classId,null);
  assert.equal(api.harnessPersonnel().files[old.id].autonomy.level,presetLevel);
  const before=api.harnessState().agents.length;
  assert.throws(()=>api.harnessHire({leadId:lead.id,name:'Bad',profession:'Oracle',classId:'unknown'}),/listed professional class/);
  assert.throws(()=>api.harnessHire({leadId:lead.id,name:'Bad',profession:'Oracle',classId:'researcher',provider:{kind:'scripted'}}),/Choose a lead/);
  assert.equal(api.harnessState().agents.length,before);
});
