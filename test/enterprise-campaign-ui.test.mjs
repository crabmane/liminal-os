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

test('real HQ campaign draft inspection renders literal bytes and one-use owner decision',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-campaign-ui-'))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile);const hub=new HarnessHub({chat:async()=>assert.fail('No inference')});
  t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused:true}));
  api.harnessAgentCreate({name:'Archivist',provider:{kind:'ollama',model:'fixture:v1'}});api.harnessAgentCreate({name:'Demo',provider:{kind:'scripted'}});
  const project=api.harnessProjectCreate({name:'Product launch'}),h=hub.worlds.get(worlds.activeId).harness;
  const filename=path.join(h.project(project.id).workspace,'campaign.md'),draft='# Actual draft\n<img src=x onerror=alert(1)>\n';
  fs.writeFileSync(filename,draft);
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
  await import('../src/ui/app.mjs?enterprise-campaign-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  (await until(()=>btn('Executive Headquarters'))).click();


  (await until(()=>btn('Open Campaign Draft Review'))).click();
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  await until(()=>btn('Inspect selected draft'));
  field('Draft filename').options[1].selected=true;
  const before=h.events.list({limit:1000}),agents=h.agents();
  btn('Inspect selected draft').click();await until(()=>btn('Accept these bytes for draft only'));
  assert.equal(field('Draft file contents').textContent,draft);
  assert.equal(field('Draft file contents').querySelector('img'),null);
  assert.match(panel.textContent,/SHA-256/);
  fs.writeFileSync(filename,'new draft');
  btn('Accept these bytes for draft only').click();await until(()=>panel.textContent.includes('Draft bytes changed'));
  btn('Inspect selected draft').click();await until(()=>btn('Request revisions to these bytes'));
  assert.equal(field('Draft file contents').textContent,'new draft');
  btn('Request revisions to these bytes').click();await until(()=>panel.textContent.includes('Saved revisions-requested'));
  assert.match(panel.textContent,/No task approval, agent work, or publication occurred/);
  btn('Inspect selected draft').click();await until(()=>panel.textContent.includes('Saved draft-only decision for these bytes'));
  assert.deepEqual(h.events.list({limit:1000}),before);assert.deepEqual(h.agents(),agents);assert.equal(h.tasks().length,0);
  assert.ok(calls.includes('harnessCampaignReview'));
});
