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

test('real HQ manual storyboard preview and confirmed export of exact JSON',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-storyboard-ui-'))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile);let confirms=0;const hub=new HarnessHub({chat:async()=>assert.fail('No inference'),confirmStoryboardExport:async()=>++confirms>1});
  t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused:true}));
  api.harnessAgentCreate({name:'Archivist',provider:{kind:'ollama',model:'fixture:v1'}});api.harnessAgentCreate({name:'Demo',provider:{kind:'scripted'}});
  const project=api.harnessProjectCreate({name:'Product launch'}),h=hub.worlds.get(worlds.activeId).harness;
  const filename=path.join(h.project(project.id).workspace,'storyboard.json');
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
  await import('../src/ui/app.mjs?storyboard-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  (await until(()=>btn('Executive Headquarters'))).click();



  (await until(()=>btn('Open Storyboard Studio'))).click();
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  await until(()=>btn('Preview exact storyboard'));
  const write=(label,value)=>{const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));};
  write('Episode title','Night Line');
  write('Scene 1 duration ms','1000');write('Scene 1 shot','Wide');write('Scene 1 action','Empty station');write('Scene 1 sound note','Rain');
  btn('Add storyboard scene').click();
  write('Scene 2 duration ms','1345');write('Scene 2 shot','Close');write('Scene 2 action','Lights go out');write('Scene 2 sound note','');
  btn('Preview exact storyboard').click();await until(()=>field('Exact storyboard preview'));
  const exact=JSON.stringify({schema:'liminal-storyboard/1',kind:'owner-authored-planning-draft',title:'Night Line',durationMs:2345,scenes:[{number:1,startMs:0,endMs:1000,durationMs:1000,shot:'Wide',action:'Empty station',sound:'Rain'},{number:2,startMs:1000,endMs:2345,durationMs:1345,shot:'Close',action:'Lights go out',sound:''}]},null,2)+'\n';
  assert.equal(field('Exact storyboard preview').textContent,exact);
  assert.match(panel.textContent,/SHA-256/);assert.equal(fs.existsSync(filename),false);
  const before=h.events.list({limit:1000}),agents=h.agents();
  btn('Create new storyboard file…').click();await until(()=>panel.textContent.includes('Storyboard export cancelled'));assert.equal(fs.existsSync(filename),false);
  btn('Preview exact storyboard').click();await until(()=>field('Exact storyboard preview'));
  write('Scene 2 action','Lights return');assert.equal(btn('Create new storyboard file…').disabled,true);
  btn('Preview exact storyboard').click();await until(()=>field('Exact storyboard preview'));
  btn('Create new storyboard file…').click();await until(()=>panel.textContent.includes('Saved verified storyboard.json'));
  assert.equal(fs.readFileSync(filename,'utf8'),exact.replace('Lights go out','Lights return'));
  assert.deepEqual(h.events.list({limit:1000}),before);assert.deepEqual(h.agents(),agents);assert.equal(h.tasks().length,0);
  assert.ok(calls.includes('harnessStoryboardSave'));assert.equal(confirms,2);
});
