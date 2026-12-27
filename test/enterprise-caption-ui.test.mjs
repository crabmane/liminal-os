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

test('real HQ manual caption preview and confirmed export of exact SRT',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-caption-ui-'))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile);let confirms=0;const hub=new HarnessHub({chat:async()=>assert.fail('No inference'),confirmCaptionExport:async()=>++confirms>1});
  t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused:true}));
  api.harnessAgentCreate({name:'Archivist',provider:{kind:'ollama',model:'fixture:v1'}});api.harnessAgentCreate({name:'Demo',provider:{kind:'scripted'}});
  const project=api.harnessProjectCreate({name:'Product launch'}),h=hub.worlds.get(worlds.activeId).harness;
  const filename=path.join(h.project(project.id).workspace,'captions.srt');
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
  await import('../src/ui/app.mjs?enterprise-caption-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  (await until(()=>btn('Executive Headquarters'))).click();



  (await until(()=>btn('Open Media Production Studio'))).click();
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  await until(()=>btn('Preview exact SRT'));
  const write=(label,value)=>{const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));};
  write('Cue 1 start ms','0');write('Cue 1 end ms','1000');write('Cue 1 caption text','Opening caption');
  btn('Add caption cue').click();
  write('Cue 2 start ms','1000');write('Cue 2 end ms','2345');write('Cue 2 caption text','Closing caption');
  btn('Preview exact SRT').click();await until(()=>field('Exact SRT preview'));
  const exact='1\n00:00:00,000 --> 00:00:01,000\nOpening caption\n\n2\n00:00:01,000 --> 00:00:02,345\nClosing caption\n\n';
  assert.equal(field('Exact SRT preview').textContent,exact);
  assert.match(panel.textContent,/SHA-256/);assert.equal(fs.existsSync(filename),false);
  const before=h.events.list({limit:1000}),agents=h.agents();
  btn('Create new SRT file…').click();await until(()=>panel.textContent.includes('Caption export cancelled'));assert.equal(fs.existsSync(filename),false);
  btn('Preview exact SRT').click();await until(()=>field('Exact SRT preview'));
  write('Cue 2 caption text','Changed caption');assert.equal(btn('Create new SRT file…').disabled,true);
  btn('Preview exact SRT').click();await until(()=>field('Exact SRT preview'));
  btn('Create new SRT file…').click();await until(()=>panel.textContent.includes('Saved verified captions.srt'));
  assert.equal(fs.readFileSync(filename,'utf8'),exact.replace('Closing caption','Changed caption'));
  assert.deepEqual(h.events.list({limit:1000}),before);assert.deepEqual(h.agents(),agents);assert.equal(h.tasks().length,0);
  assert.ok(calls.includes('harnessCaptionSave'));assert.equal(confirms,2);
});
