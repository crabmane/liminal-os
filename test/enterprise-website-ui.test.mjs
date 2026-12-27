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

test('real HQ Website Studio visual preview, cancel and verified exact HTML export',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-website-ui-'))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile);let confirms=0;const hub=new HarnessHub({chat:async()=>assert.fail('No inference'),confirmWebsiteExport:async()=>++confirms>1});
  t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused:true}));
  api.harnessAgentCreate({name:'Archivist',provider:{kind:'ollama',model:'fixture:v1'}});api.harnessAgentCreate({name:'Demo',provider:{kind:'scripted'}});
  const project=api.harnessProjectCreate({name:'Product launch'}),h=hub.worlds.get(worlds.activeId).harness;
  const filename=path.join(h.project(project.id).workspace,'website-draft.html');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const calls=[];
  window.mall={call:async(name,...args)=>{
    calls.push(name);
    if(name==='summary')return {...worlds.active.summary(),worldId:worlds.activeId,worldLabel:'Mall',paused:true};
    if(name==='displayGet')return {prefs:display.load(profile),gpu:{drawing:true}};
    if(name==='organizationsList')return {...registry.list(),activeId};
    if(api[name])return api[name](...args);
    throw Error('Unavailable fixture capability: '+name);
  },onUpdate(){},onHarness(){}};
  await import('../src/ui/app.mjs?enterprise-website-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  (await until(()=>btn('Executive Headquarters'))).click();




  (await until(()=>btn('Open Website Studio'))).click();
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  await until(()=>btn('Preview local website'));
  const write=(label,value)=>{const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));};
  write('Business name','Fixture & Co');write('Website headline','<img src=x onerror=alert(1)>');
  write('Business description','Owner provided description');write('Service 1','Service label');write('Next steps text','Owner next steps');
  btn('Preview local website').click();await until(()=>field('Exact website HTML'));
  const visual=field('Website visual preview');
  assert.match(visual.textContent,/<img src=x onerror=alert\(1\)>/);assert.equal(visual.querySelector('img'),null);assert.match(field('Exact website HTML').textContent,/&lt;img/);
  assert.equal(fs.existsSync(filename),false);
  const before=h.events.list({limit:1000}),agents=h.agents();
  btn('Create new website draft…').click();await until(()=>panel.textContent.includes('Website export cancelled'));assert.equal(fs.existsSync(filename),false);
  btn('Preview local website').click();await until(()=>field('Exact website HTML'));
  write('Website headline','Changed headline');assert.equal(btn('Create new website draft…').disabled,true);
  btn('Preview local website').click();await until(()=>field('Exact website HTML'));
  const exact=field('Exact website HTML').textContent;
  btn('Create new website draft…').click();await until(()=>panel.textContent.includes('Saved verified website-draft.html'));
  assert.equal(fs.readFileSync(filename,'utf8'),exact);
  assert.deepEqual(h.events.list({limit:1000}),before);assert.deepEqual(h.agents(),agents);assert.equal(h.tasks().length,0);
  assert.ok(calls.includes('harnessWebsiteSave'));assert.equal(confirms,2);
});
