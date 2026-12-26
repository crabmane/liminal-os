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
import temp from './tempdir.js';

test('real map Engineering district opens recorded evidence and a verified website draft; conventional routes remain',async t=>{
  keepGlobals(t,'window','document');
  const root=temp.removeLater(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-enterprise-spatial-')))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile);
  let confirms=0;
  const hub=new HarnessHub({chat:async()=>assert.fail('No inference'),confirmWebsiteExport:async()=>{confirms++;return true;}});
  t.after(()=>{hub.closeAll();worlds.close();});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused:true}));
  const p=api.harnessProjectCreate({name:'Engineering Launch'}),h=hub.worlds.get(worlds.activeId).harness;
  const check=h.dev.saveCheck(null,{projectId:p.id,name:'fixture-check',program:'node',args:['-e','console.log("fixture private output")']});
  assert.equal((await h.dev.startCheck(check.id).done).status,'passed');
  const before=h.events.list({limit:1000}),filename=path.join(p.workspace,'website-draft.html');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const calls=[];let update;
  window.mall={call:async(name,...args)=>{
    calls.push(name);
    if(name==='summary')return {...worlds.active.summary(),worldId:worlds.activeId,worldLabel:'Mall',paused:true};
    if(name==='displayGet')return {prefs:display.load(profile),gpu:{drawing:true}};
    if(name==='organizationsList')return {...registry.list(),activeId};
    if(api[name])return api[name](...args);
    throw Error('Unavailable fixture capability: '+name);
  },onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?enterprise-spatial-ui');
  const $=id=>document.getElementById(id),panel=$('panel'),map=$('mall-map');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const heading=()=>panel.querySelector('h2')?.textContent;
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const click=async s=>(await until(()=>btn(s))).click();
  await until(()=>heading()==='01 The Nexus');
  assert.equal(map.dataset.mode,'colony');
  map.querySelector('[data-layer="colony"] [data-district="engineering"]').dispatchEvent(new window.Event('click',{bubbles:true}));
  assert.equal(heading(),'03 Engineering District');
  assert.equal($('district-strip').querySelector('[data-district="engineering"]').getAttribute('aria-current'),'location');
  assert.ok(btn('Engineering Lab'));assert.ok(btn('Employee Office'));
  assert.equal(calls.includes('harnessEngineeringEvidence'),false);
  await click('Engineering Evidence');assert.equal(heading(),'Engineering District · Evidence desk');
  await click('Open Engineering Evidence');await click('Read recorded engineering evidence');
  await until(()=>panel.textContent.includes('Recorded pass'));
  assert.match(panel.textContent,/fixture-check/);assert.match(panel.textContent,/Release readiness: not established/);
  assert.doesNotMatch(panel.textContent,/fixture private output/);
  const result=field('Engineering Evidence');await update();assert.equal(field('Engineering Evidence'),result);
  assert.equal(map.dataset.mode,'colony');await click('Back to colony map');assert.equal(heading(),'03 Engineering District');
  await click('Website Studio');assert.equal(heading(),'Engineering District · Website Studio');
  await click('Open Website Studio');await until(()=>btn('Preview local website'));
  const write=(label,value)=>{const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));};
  write('Business name','Owner Fixture');write('Website headline','Real headline');write('Business description','Owner description');write('Service 1','Local service');write('Next steps text','Owner next steps');
  const oldField=field('Website headline');await update();assert.equal(field('Website headline'),oldField);assert.equal(oldField.value,'Real headline');
  await click('Preview local website');await until(()=>field('Exact website HTML'));
  const exact=field('Exact website HTML').textContent,source=field('Exact website HTML');
  // The scrollable exact source is keyboard focusable. Arrow/navigation
  // keystrokes inside it must remain native rather than pan or change district.
  const keystroke=(target,key)=>{
    const ev=new window.Event('keydown',{bubbles:true,cancelable:true});
    Object.defineProperty(ev,'key',{value:key});target.dispatchEvent(ev);return ev;
  };
  assert.equal(source.getAttribute('tabindex'),'0');
  for(const target of [source,source.closest('details').querySelector('summary'),field('Website headline')]){
    for(const key of ['ArrowDown','w','1','c','e','Home']){
      assert.equal(keystroke(target,key).defaultPrevented,false,key+' stays with desk control');
      assert.equal(map.dataset.mode,'colony');assert.equal(heading(),'Engineering District · Website Studio');
    }
  }
  await update();assert.equal(field('Exact website HTML'),source);assert.equal(btn('Create new website draft…').disabled,false);
  await click('Create new website draft…');await until(()=>panel.textContent.includes('Saved verified website-draft.html'));
  assert.equal(fs.readFileSync(filename,'utf8'),exact);assert.equal(confirms,1);
  assert.deepEqual(h.events.list({limit:1000}),before);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);
  assert.ok(!calls.includes('harnessCheckRun'));assert.equal(calls.filter(x=>x==='harnessWebsiteSave').length,1);
  await click('Back to colony map');assert.equal(heading(),'03 Engineering District');
  $('district-strip').querySelector('[data-district="nexus"]').click();await click('Enter Atrium');
  assert.equal(map.dataset.mode,'local');await until(()=>heading()==='Atrium');
  assert.ok(btn('Engineering Evidence'));assert.ok(btn('Website Studio'));assert.ok(btn('Executive Headquarters'));
  await click('Station desktop');await until(()=>btn('Website Studio'));assert.ok(btn('Engineering Evidence'));
  await click('Website Studio');await click('Open Website Studio');await until(()=>btn('Preview local website'));
  write('Business name','Unsaved');
  const stale=field('Business name');const other=worlds.create('Other local world');worlds.switch(other.id);await update();
  await until(()=>heading()==='Atrium');assert.equal(stale.isConnected,false);
  assert.equal(calls.filter(x=>x==='harnessWebsiteSave').length,1);assert.equal(fs.readFileSync(filename,'utf8'),exact);
});
