import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {OrganizationRegistry} from '../src/core/organizations.js';
import {Multiverse} from '../src/core/multiverse.js';
import display from '../src/core/display.js';

test('real HQ sales pipeline creates, edits, archives and reopens private owner records',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-crm-ui-'))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile);const hub=new HarnessHub({chat:async()=>assert.fail('No inference')});
  t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused:true}));
  api.harnessAgentCreate({name:'Archivist',provider:{kind:'ollama',model:'fixture:v1'}});api.harnessAgentCreate({name:'Demo',provider:{kind:'scripted'}});
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});let focused;window.Element.prototype.focus=function(){focused=this;};
  const calls=[];let update;
  window.mall={call:async(name,...args)=>{
    calls.push(name);
    if(name==='summary')return {...worlds.active.summary(),worldId:worlds.activeId,worldLabel:'Mall',paused:true};
    if(name==='displayGet')return {prefs:display.load(profile),gpu:{drawing:true}};
    if(name==='organizationsList')return {...registry.list(),activeId};
    if(api[name])return api[name](...args);
    throw Error('Unavailable fixture capability: '+name);
  },onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?enterprise-crm-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  (await until(()=>btn('Executive Headquarters'))).click();

  (await until(()=>btn('Open sales pipeline'))).click();
  await until(()=>btn('Create local lead'));
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const write=(label,value)=>{const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));};
  const h=hub.worlds.get(worlds.activeId).harness,before=h.events.list({limit:1000}),agents=h.agents();
  write('Company label','Example company');write('Private contact note','private fixture@example.test');write('Owner notes','fixture note');write('Follow-up date (optional)','2028-02-29');
  const original=field('Owner notes');
  await update();await new Promise(r=>setTimeout(r,30));
  assert.equal(field('Owner notes'),original,'passive update must not replace active HQ form');
  assert.equal(original.value,'fixture note');
  btn('Create local lead').click();await until(()=>btn('Save lead edits'));
  assert.equal(focused.textContent,'Edit lead');
  assert.match(panel.textContent,/lead: 1/);
  assert.equal(field('Private contact note').value,'private fixture@example.test');
  // Linkedom's select setter differs from native HTML; selected option is read from browser state.
  const selector=field('Pipeline stage');
  selector.options[3].selected=true;
  btn('Save lead edits').click();await until(()=>panel.textContent.includes('won: 1'));
  btn('Archive lead').click();await until(()=>btn('Reopen archived lead'));assert.match(panel.textContent,/archived: 1/);
  assert.equal(field('Private contact note').disabled,true);
  btn('Reopen archived lead').click();await until(()=>btn('Archive lead'));assert.match(panel.textContent,/won: 1/);
  assert.equal(field('Owner notes').value,'fixture note');
  assert.deepEqual(h.events.list({limit:1000}),before);assert.deepEqual(h.agents(),agents);assert.equal(h.tasks().length,0);
  assert.ok(calls.includes('harnessCRMChange'));
  // Reach the persisted CRM capacity with maximum-length company names
  // through the real scoped API, then count rendered rows via the same HQ.
  let v=api.harnessCRM();
  for(let i=1;i<100;i++) v=api.harnessCRMChange(v.worldId,v.scope,{op:'create',expectedRevision:v.revision,company:String(i).padStart(3,'0')+'W'.repeat(117),stage:'lead',contact:'',followup:null,notes:'record '+i});
  const start=performance.now();
  btn('Open sales pipeline').click();
  await until(()=>panel.textContent.includes('Stored records: 100 / 100'));
  const buttons=[...panel.querySelectorAll('button')].filter(b=>b.textContent.startsWith('View '));
  assert.equal(buttons.length,100);
  const last=buttons.at(-1);last.click();
  assert.equal(focused.textContent,'Edit lead');
  assert.equal(field('Company label').value.length,120);
  assert.equal(field('Owner notes').value,'record 99');
  t.diagnostic('100 real CRM record load and last-record selection: '+Math.round(performance.now()-start)+' ms (linkedom; not native layout/FPS)');
  const old=field('Owner notes');
  worlds.switch(worlds.create('Other local world').id);await update();
  await until(()=>!old.isConnected);assert.equal(old.isConnected,false);assert.equal(panel.querySelector('.enterprise-headquarters'),null);
  assert.equal(h.tasks().length,0);
});
