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

test('actual mounted HQ historical timing binds current selection, world and Stop while showing only retained metrics',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-model-timing-ui-'))),registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile),original=worlds.activeId;
  let paused=true,transport=0,update,held=false,release,forge=null,failPause=false;
  const hub=new HarnessHub({chat:async()=>{transport++;assert.fail('No inference');}});
  t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused}));
  const fixture=hub.open(original,worlds.active.root,{paused:true}).harness;
  const local=fixture.createAgent({name:'Archivist',provider:{kind:'ollama',model:'fixture:v1'}});
  fixture.createAgent({name:'Remote',provider:{kind:'openai-compatible',model:'remote',endpoint:'https://private.example.invalid/v1',remote:true,keyEnv:'PRIVATE_ENV'}});
  fixture.createAgent({name:'Demo',provider:{kind:'scripted',script:[{say:'fixture'}]}});
  // Explicit synthetic typed timing event; real SQLite read, no transport.
  fixture.events.append('step.model',{seq:1,provider:'ollama',model:'fixture:v1',tokensIn:10,tokensOut:3,estimated:true,ms:42,toolCalls:0});
  fixture.events.append('step.model',{seq:1,provider:'scripted',model:'script',tokensIn:0,tokensOut:0,estimated:false,ms:1,toolCalls:0});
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
    if(name==='harnessModelTiming'){if(held){held=false;return new Promise(resolve=>release=()=>resolve(result));}if(forge)return forge(result);}
    return result;
  },onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?model-timing');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async(fn,msg)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(msg??panel.textContent);};
  const field=label=>panel.querySelector('[aria-label="'+label+'"]'),report=()=>field('Retained model timing result');
  const check=(label,value)=>{const f=field(label);f.checked=value;f.dispatchEvent(new window.Event('change'));};
  const callsCount=()=>calls.filter(c=>c.name==='harnessModelTiming').length;
  const openHQ=async()=>{(await until(()=>btn('Executive Headquarters'),'HQ button')).click();(await until(()=>btn('Open Model Research Laboratory'))).click();await until(()=>btn('Read retained model timing'));};
  const setup=()=>check('Compare Archivist',true);
  const measure=async(pattern=/Retained model timing · historical only/)=>{btn('Read retained model timing').click();await until(()=>pattern.test(report()?.textContent??''),'timing result');};
  const snapshot=()=>JSON.stringify(['agents','tasks','events','messages','approvals','tool_calls'].map(table=>fixture.all('SELECT * FROM '+table+' ORDER BY rowid'))),before=snapshot();
  await openHQ();await measure(/Choose exactly one/);assert.equal(callsCount(),0);
  check('Compare Demo',true);await measure(/Choose exactly one/);assert.equal(callsCount(),0);check('Compare Demo',false);
  setup();await measure();
  assert.match(report().textContent,/1 exact provider\/model matches/);assert.match(report().textContent,/1 scripted/);
  assert.match(report().textContent,/minimum 42 · p50 42 · p95 42 · maximum 42/);
  assert.match(report().textContent,/Not a controlled benchmark/);assert.doesNotMatch(report().textContent,/private.example|PRIVATE_ENV/);
  for(const bad of [v=>({...v,worldId:'other'}),v=>({...v,executionAuthorized:true}),v=>({...v,timing:{...v.timing,p95Ms:0}}),
    v=>({...v,counts:{...v.counts,matching:0}}),v=>({...v,raw:'PRIVATE_BODY'}),v=>({...v,configRevision:'0'.repeat(64)})]){
   forge=bad;await measure(/unavailable or changed/);assert.doesNotMatch(report().textContent,/minimum 42|PRIVATE_BODY/);
  }
  forge=null;
  const hold=async()=>{held=true;release=null;btn('Read retained model timing').click();await until(()=>release);};
  const finish=async()=>{release();await until(()=>!btn('Read retained model timing')?.disabled);};
  await hold();check('Compare Archivist',false);check('Compare Archivist',true);await finish();assert.equal(report().textContent,'');
  await hold();document.getElementById('finder-open').click();document.getElementById('finder-close').click();await finish();assert.equal(report().textContent,'');
  // Finder revokes exact mounted scope; reopen before a new read.
  const afterCover=callsCount();await measure(/Timing selection changed/);assert.equal(callsCount(),afterCover);
  const reload=async()=>{const old=field('Compare Archivist');btn('Open Model Research Laboratory').click();await until(()=>field('Compare Archivist')&&field('Compare Archivist')!==old);setup();};
  await reload();await measure();
  await hold();await update();release();await until(()=>!btn('Read retained model timing')?.disabled);assert.equal(report().textContent,'');
  await reload();await hold();const old=btn('Read retained model timing'),oldReport=report();document.getElementById('desktop-open').click();release();await until(()=>!oldReport.isConnected);const n=callsCount();old.click();assert.equal(callsCount(),n);
  await openHQ();setup();await hold();failPause=true;document.getElementById('stop').click();assert.equal(report().textContent,'');release();await until(()=>!btn('Read retained model timing')?.disabled);assert.doesNotMatch(report().textContent,/minimum 42/);failPause=false;
  const reopen=async()=>{await update();panel.querySelector('button').click();await openHQ();setup();};
  await reopen();await hold();const pendingResume=report();document.getElementById('stop').click();release();
  await until(()=>!paused&&!btn('Read retained model timing')?.disabled);assert.doesNotMatch(pendingResume.textContent,/minimum 42/);
  await reopen();await hold();const pendingStop=report();document.getElementById('stop').click();release();
  await until(()=>paused&&!btn('Read retained model timing')?.disabled);assert.doesNotMatch(pendingStop.textContent,/minimum 42/);
  await reopen();await hold();const pending=report(),oldWorld=btn('Read retained model timing');worlds.switch(other);await update();worlds.switch(original);await update();release();await until(()=>!pending.isConnected);const last=callsCount();oldWorld.click();assert.equal(callsCount(),last);assert.doesNotMatch(pending.textContent,/minimum 42/);
  await openHQ();setup();await measure();assert.equal(snapshot(),before);assert.equal(transport,0);
  fixture.updateAgent(local.id,{provider:{kind:'ollama',model:'changed:v1'}});const changed=snapshot();await measure(/unavailable or changed/);assert.equal(snapshot(),changed);assert.equal(transport,0);
  assert(calls.filter(c=>c.name==='harnessModelTiming').every(c=>c.args.length===2&&Object.keys(c.args[1]).sort().join(',')==='agentId,configRevision'));
});
