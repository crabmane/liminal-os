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

test('mounted Executive HQ contextual dry run binds exact input, config, world, Stop/Resume and retained scope without model work',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-routing-ui-'))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile),original=worlds.activeId;
  let paused=true,transport=0,update,held=false,release,forge=null,failPause=false;
  const hub=new HarnessHub({chat:async()=>{transport++;assert.fail('No inference');}});
  t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused}));
  const fixture=hub.open(original,worlds.active.root,{paused:true}).harness;
  const local=fixture.createAgent({name:'Archivist',provider:{kind:'ollama',model:'fixture:v1'}});
  fixture.createAgent({name:'Remote',provider:{kind:'openai-compatible',model:'remote',endpoint:'https://private.example.invalid/v1',remote:true,keyEnv:'PRIVATE_ENV'}});
  fixture.createAgent({name:'Demo',provider:{kind:'scripted',script:[{say:'fixture'}]}});
  const other=worlds.create('Other local world').id;
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const finder=document.getElementById('finder-dialog');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
  const calls=[];
  window.mall={call:async(name,...args)=>{
    calls.push({name,args});
    if(name==='summary')return {...worlds.active.summary(),worldId:worlds.activeId,worldLabel:'Mall',paused};
    if(name==='pause'){if(failPause)throw Error('fixture pause refused');paused=args[0];return true;}
    if(name==='displayGet')return {prefs:display.load(profile),gpu:{drawing:true}};
    if(name==='organizationsList')return {...registry.list(),activeId};
    if(!api[name])throw Error('Unavailable fixture capability: '+name);
    const result=api[name](...args);
    if(name==='harnessModelCompare'&&args[1]?.policy){if(held){held=false;return new Promise(resolve=>release=()=>resolve(result));}if(forge)return forge(result);}
    return result;
  },onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?context-routing');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async(fn,msg)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(msg??panel.textContent);};
  const field=label=>panel.querySelector('[aria-label="'+label+'"]'),report=()=>field('Contextual routing dry run');
  const write=(label,value)=>{const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));};
  const check=(label,value)=>{const f=field(label);f.checked=value;f.dispatchEvent(new window.Event('change'));};
  const select=value=>{const f=field('Routing route boundary');[...f.options].find(o=>o.value===value).selected=true;f.dispatchEvent(new window.Event('change'));};
  const callsCount=()=>calls.filter(c=>c.name==='harnessModelCompare'&&c.args[1]?.policy).length;
  const openHQ=async()=>{(await until(()=>btn('Executive Headquarters'),'HQ button')).click();(await until(()=>btn('Open Model Research Laboratory'))).click();await until(()=>btn('Evaluate routing dry run'));};
  const setup=()=>{check('Compare Archivist',true);check('Compare Remote',true);check('Compare Demo',true);write('Requested input tokens','1000');write('Requested output tokens','200');write('Input USD per million for Archivist','1');write('Output USD per million for Archivist','2');write('Input USD per million for Remote','0');write('Output USD per million for Remote','0');write('Maximum estimated request USD','0.0014');};
  const evaluate=async(pattern=/Routing dry run · review only/)=>{btn('Evaluate routing dry run').click();await until(()=>pattern.test(report()?.textContent??''),'routing result');};
  const h=hub.worlds.get(original).harness,snapshot=()=>JSON.stringify(['agents','tasks','events','approvals','tool_calls'].map(table=>h.all('SELECT * FROM '+table+' ORDER BY id'))),before=snapshot();
  await openHQ();setup();await evaluate();
  assert.match(report().textContent,/First candidate for owner review: Archivist/);assert.match(report().textContent,/Configured route is not a loopback address/);assert.match(report().textContent,/Scripted, not AI/);
  assert.match(report().textContent,/may relay/);assert.match(report().textContent,/No verified model capability/);assert.doesNotMatch(report().textContent,/private.example|PRIVATE_ENV/);
  write('Maximum estimated request USD','0.001399');assert.equal(report().textContent,'');await evaluate();assert.match(report().textContent,/No candidate satisfies/);assert.match(report().textContent,/estimate exceeds/);
  select('configured-ai');await evaluate();assert.match(report().textContent,/First candidate for owner review: Remote/);
  select('verified-private');await evaluate();assert.match(report().textContent,/Private on-device processing is not verified/);assert.match(report().textContent,/No candidate satisfies/);
  select('configured-ai');check('Require verified model tool support',true);check('Require verified model context capacity',true);await evaluate();assert.match(report().textContent,/Required model tool capability is not verified/);assert.match(report().textContent,/Required context capacity is not verified/);
  check('Require verified model tool support',false);check('Require verified model context capacity',false);select('loopback-address');write('Maximum estimated request USD','0.0014');
  for(const bad of [v=>({...v,routing:{...v.routing,executionAuthorized:true}}),v=>({...v,worldId:'foreign'}),
    v=>({...v,routing:{...v.routing,format:'liminal-model-routing/2'}}),v=>({...v,candidates:v.candidates.map((c,i)=>i===0?{...c,configRevision:'changed'}:c)}),
    v=>({...v,routing:{...v.routing,admissions:v.routing.admissions.map((a,i)=>i===0?{...a,reasons:['forged']}:a)}})]){
    forge=bad;await evaluate(/Routing review unavailable/);assert.doesNotMatch(report().textContent,/First candidate/);
  }
  forge=null;
  const hold=async()=>{held=true;release=null;btn('Evaluate routing dry run').click();await until(()=>release,'held route result');};
  const finish=async()=>{release();await until(()=>!btn('Evaluate routing dry run')?.disabled);};
  await hold();write('Maximum estimated request USD','0');write('Maximum estimated request USD','0.0014');await finish();assert.equal(report().textContent,'');
  await hold();check('Compare Archivist',false);check('Compare Archivist',true);await finish();assert.equal(report().textContent,'');
  await hold();await update();await finish();assert.equal(report().textContent,'');
  await hold();document.getElementById('finder-open').click();document.getElementById('finder-close').click();await finish();assert.equal(report().textContent,'');
  await evaluate();const oldField=field('Maximum estimated request USD'),oldButton=btn('Evaluate routing dry run');
  btn('Open Model Research Laboratory').click();await until(()=>field('Maximum estimated request USD')!==oldField);setup();await evaluate();
  const retained=report().textContent,priorCount=callsCount();oldField.value='0';oldField.dispatchEvent(new window.Event('input'));oldButton.click();
  assert.equal(report().textContent,retained);assert.equal(callsCount(),priorCount);
  await evaluate();document.getElementById('finder-open').click();assert.equal(report().textContent,'');document.getElementById('finder-close').click();
  await evaluate();const savedButton=btn('Evaluate routing dry run'),savedCount=callsCount(),holder=report().closest('.enterprise-headquarters').parentElement;
  holder.inert=true;savedButton.click();assert.equal(callsCount(),savedCount);holder.inert=false;
  await hold();const staleRoute=btn('Evaluate routing dry run'),oldReport=report();document.getElementById('desktop-open').click();release();await until(()=>!oldReport.isConnected);staleRoute.click();assert.equal(callsCount(),savedCount+1);
  // Return from desktop by its actual HQ route (same world).
  await openHQ();setup();await hold();const pendingStop=report();failPause=true;document.getElementById('stop').click();assert.equal(pendingStop.textContent,'');release();await until(()=>!btn('Evaluate routing dry run')?.disabled);assert.doesNotMatch(pendingStop.textContent,/First candidate/);failPause=false;
  // Existing Stop/Resume (including a successful pause-state A→B→A)
  // invalidates each old mounted operation. Only reopen can start another review.
  const reopen=async()=>{panel.querySelector('button').click();await openHQ();setup();};
  await reopen();await hold();const pendingResume=report();document.getElementById('stop').click();assert.equal(pendingResume.textContent,'');release();
  await until(()=>!paused&&!btn('Evaluate routing dry run')?.disabled);assert.doesNotMatch(pendingResume.textContent,/First candidate/);
  await reopen();await hold();const pendingPause=report();document.getElementById('stop').click();assert.equal(pendingPause.textContent,'');release();
  await until(()=>paused&&!btn('Evaluate routing dry run')?.disabled);assert.doesNotMatch(pendingPause.textContent,/First candidate/);
  await reopen();await hold();const pendingWorld=report(),oldWorldButton=btn('Evaluate routing dry run');
  worlds.switch(other);await update();worlds.switch(original);await update();release();await until(()=>!pendingWorld.isConnected);oldWorldButton.click();assert(!pendingWorld.textContent.includes('First candidate'));
  // Reopen in original world and prove current provider revisions are checked.
  await openHQ();setup();await evaluate();
  assert.equal(snapshot(),before);assert.equal(transport,0);
  h.updateAgent(local.id,{provider:{kind:'ollama',model:'changed:v1'}});
  const changed=snapshot();await evaluate(/Routing review unavailable/);
  assert.equal(snapshot(),changed);assert.equal(transport,0);
  assert(calls.filter(c=>c.name==='harnessModelCompare'&&c.args[1]?.policy).every(c=>c.args.length===2));
});
