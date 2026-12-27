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
import storyboard from '../src/harness/storyboard-export.js';

test('real HQ contact sheet selected source preview and confirmed export',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-contact-sheet-ui-'))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile);let confirms=0;const hub=new HarnessHub({chat:async()=>assert.fail('No inference'),confirmContactSheetExport:async()=>++confirms>1});
  t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused:true}));
  api.harnessAgentCreate({name:'Archivist',provider:{kind:'ollama',model:'fixture:v1'}});api.harnessAgentCreate({name:'Demo',provider:{kind:'scripted'}});
  const project=api.harnessProjectCreate({name:'Product launch'}),h=hub.worlds.get(worlds.activeId).harness;
  const p=h.project(project.id),draft=storyboard.preview(h,{projectId:p.id,title:'Night & Line',scenes:[{durationMs:1000,shot:'Wide',action:'Empty station',sound:'Rain'}]});storyboard.save(h,draft);
  const filename=path.join(p.workspace,'storyboard-contact-sheet.html');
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
  await import('../src/ui/app.mjs?contact-sheet-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  (await until(()=>btn('Executive Headquarters'))).click();



  (await until(()=>btn('Open Contact Sheet Desk'))).click();
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  await until(()=>btn('Preview contact sheet'));
  btn('Preview contact sheet').click();await until(()=>field('Exact contact sheet HTML'));
  const preview=field('Exact contact sheet HTML').textContent,visual=field('Contact sheet visual preview');
  assert.ok(visual.textContent.includes('Night & Line'));assert.ok(visual.textContent.includes('Empty station'));assert.ok(panel.textContent.includes(draft.sha256));
  assert.equal(visual.querySelector('script,iframe,img'),null);assert.equal(fs.existsSync(filename),false);
  const before=h.events.list({limit:1000}),agents=h.agents();
  btn('Create new contact sheet…').click();await until(()=>panel.textContent.includes('Contact sheet export cancelled'));assert.equal(fs.existsSync(filename),false);
  btn('Preview contact sheet').click();await until(()=>field('Exact contact sheet HTML'));
  btn('Create new contact sheet…').click();await until(()=>panel.textContent.includes('Saved verified storyboard-contact-sheet.html'));
  assert.equal(fs.readFileSync(filename,'utf8'),preview);assert.deepEqual(h.events.list({limit:1000}),before);assert.deepEqual(h.agents(),agents);assert.equal(h.tasks().length,0);assert.ok(calls.includes('harnessContactSheetSave'));assert.equal(confirms,2);
});
