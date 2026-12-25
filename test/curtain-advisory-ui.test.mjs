import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {createRequire} from 'node:module';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
const require=createRequire(import.meta.url);
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createCouncilNativeConsent}=require('../src/desktop/council-native-consent');
const local={kind:'ollama',model:'fixture:latest',endpoint:'http://127.0.0.1:11434'};
const output='<img src=x onerror=alert(1)> Public advisory answer.';
const response=model=>new Response(JSON.stringify({model,done:true,done_reason:'stop',message:{role:'assistant',content:output,thinking:'PRIVATE_TRACE_NOT_SHOWN'},prompt_eval_count:50,eval_count:10}));
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'advisory-station-')));
 let world={id:'world-one',root,paused:false},identity={organizationId:'fixture-org',worldId:world.id,instance:{},owner:{}},shutdown=false,approval=false,hold=null;
 const native=[];
 const guard=createBroadcastConsentGuard({scope:()=>identity,blocked:()=>shutdown});
 const consent=createCouncilNativeConsent({guard,dialog:{showMessageBox(owner,options){native.push({owner,options});return hold?new Promise(r=>hold.resolve=r):Promise.resolve({response:approval?1:0});}}});
 const hub=new HarnessHub({advisoryScope:()=>({...identity,allowRun:!shutdown}),confirmAdvisory:consent});
 const api=hub.actions(()=>world);t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 const open=()=>{
   const {harness:h}=hub.open(world.id,world.root,{paused:world.paused});
   const project=h.createProject({name:'Fixture Project'}),a=h.createAgent({name:'Local A',profession:'Engineer',provider:local}),b=h.createAgent({name:'Script B',profession:'Reviewer',provider:{kind:'scripted',script:[{say:'Text-only fixture perspective.'}]}});
   h.createAgent({name:'Remote excluded',profession:'Engineer',provider:{kind:'openai-compatible',model:'remote',endpoint:'https://invalid.test/v1',keyEnv:'PRIVATE_KEY_ENV',remote:true}});
   h.createAgent({name:'Tool fixture excluded',profession:'Engineer',provider:{kind:'scripted',script:[{say:'No tools',tool:{name:'list_files',arguments:{path:'.'}}}]}});
   return {h,project,a,b};
 };
 const input=(v,p)=>({projectId:p.id,agents:v.agents.map(a=>({agentId:a.agentId,configRevision:a.configRevision})),agenda:'Compare the plan and unknown evidence.'});
 return {root,hub,api,native,open,input,identity:()=>identity,world:()=>world,approve:x=>approval=x,hold:()=>{hold={};return hold;},release:()=>{hold=null;},
  shutdown:x=>shutdown=x,pause:x=>world={...world,paused:x},move:x=>{identity={...identity,...x};world={...world,id:identity.worldId};}};
}
test('actual Station Archive and advisory-only Council, native cancel/approve, real Harness selected roster and synthetic provider output remain literal',async t=>{
 keepGlobals(t,'window','document');
 const f=fixture(t);assert.match(f.api.harnessAdvisoryList().reason,/No runtime was started/);assert.equal(f.hub.worlds.size,0);
 const {h,project,a,b}=f.open(),before=()=>Object.fromEntries(['events','tasks','messages','tool_calls','memories','workflows'].map(table=>[table,h.get('SELECT count(*) n FROM '+table).n])),baseline=before();
 const requests=[];let holdModel=false,settleModel,modelSignal;t.mock.method(globalThis,'fetch',async(url,opts)=>{requests.push({url,body:JSON.parse(opts.body)});if(holdModel){modelSignal=opts.signal;return new Promise(r=>settleModel=r);}return response(local.model);});
 const list=f.api.harnessAdvisoryList();assert.equal(list.agents.length,2);assert.doesNotMatch(JSON.stringify(list),/PRIVATE_KEY_ENV|invalid.test|list_files|Text-only fixture perspective/);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const calls=[],call=async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:f.world().id,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused:f.world().paused};if(f.api[name])return f.api[name](...args);throw Error('Unavailable fixture');};
 window.mall={call,scopedCall:async(worldId,...args)=>{assert.equal(worldId,f.world().id);return call(...args);},onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?curtain-advisory-ui');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const select=(label,value)=>{const el=field(label);for(const o of el.options)o.removeAttribute('selected');[...el.options].find(o=>o.value===value).selected=true;el.dispatchEvent(new window.Event('change'));};
 (await until(()=>btn('Curtain Archive'))).click();await until(()=>btn('Open Dream Council'));assert.ok(btn('Open Advisory-only Council'));
 btn('Open Advisory-only Council').click();await until(()=>field('Advisory-only Council'));assert.ok(btn('Ordinary disabled Council workflow'));assert.equal(requests.length,0);
 btn('Choose advisory project and crew').click();await until(()=>field('Advisory project'));assert.equal(field('Advisory project').disabled,false);
 select('Advisory project',project.id);select('Advisory participant 1',a.id);select('Advisory participant 2',b.id);
 const agenda=field('Advisory agenda');agenda.value='Compare plan.';agenda.dispatchEvent(new window.Event('input'));
 btn('Preview local advisory').click();await until(()=>panel.textContent.includes('Preview ready'));assert.equal(requests.length,0);assert.equal(f.native.length,0);
 assert.equal(btn('Run local advisory').disabled,true);
 const consent=field('Approve this exact advisory preview');consent.checked=true;consent.dispatchEvent(new window.Event('change'));btn('Run local advisory').click();await until(()=>panel.textContent.includes('Advisory cancelled'));
 assert.equal(requests.length,0);assert.equal(f.native.length,1);assert.equal(f.native[0].owner,f.identity().owner);assert.equal(f.native[0].options.defaultId,0);assert.equal(f.native[0].options.cancelId,0);
 assert.match(f.native[0].options.detail,/Organization: fixture-org/);assert.match(f.native[0].options.detail,/World: world-one/);assert.match(f.native[0].options.detail,/Owner agenda: Compare plan/);
 assert.match(f.native[0].options.detail,/may relay data elsewhere/);assert.match(f.native[0].options.detail,/No tools/);
 f.approve(true);btn('Preview local advisory').click();await until(()=>panel.textContent.includes('Preview ready'));consent.checked=true;consent.dispatchEvent(new window.Event('change'));
 btn('Run local advisory').click();await until(()=>panel.textContent.includes('Independent advisory answers received'));
 assert.equal(requests.length,1);assert.equal(requests[0].url,local.endpoint+'/api/chat');assert.equal(Object.hasOwn(requests[0].body,'tools'),false);
 assert.deepEqual(JSON.parse(requests[0].body.messages[1].content),{profession:'Engineer',agenda:'Compare plan.'});
 const result=field('Individual advisory responses');assert.match(result.textContent,/Public advisory answer/);assert.match(result.textContent,/Text-only fixture perspective/);
 assert.match(result.textContent,/Provider-reported: 50 input \/ 10 output/);assert.match(result.textContent,/Scripted fixture \(not AI\)/);assert.equal(result.querySelector('img'),null);assert.equal(result.textContent.includes('PRIVATE_TRACE'),false);
 assert.deepEqual(before(),baseline);
 holdModel=true;btn('Preview local advisory').click();await until(()=>panel.textContent.includes('Preview ready'));consent.checked=true;consent.dispatchEvent(new window.Event('change'));btn('Run local advisory').click();await until(()=>settleModel);
 assert.equal(btn('Cancel advisory').disabled,false);btn('Cancel advisory').click();await until(()=>panel.textContent.includes('Cancel requested'));assert.equal(modelSignal.aborted,true);
 settleModel(response(local.model));await tick();assert.equal(field('Individual advisory responses').textContent,'');assert.equal(panel.textContent.includes(output),false);
 assert.deepEqual(before(),baseline);assert.equal(calls.some(x=>['harnessTaskCreate','harnessWorkflowRun','harnessCouncilSave'].includes(x)),false);
 btn('Back to Curtain Archive').click();await until(()=>field('Curtain Archive'));assert.equal(panel.textContent.includes(output),false);
});
test('actual Hub native consent cancellation, scope/permission/revision changes and one-use stale tickets refuse all provider dispatch',async t=>{
 const f=fixture(t),{h,project,a}=f.open();let calls=0;t.mock.method(globalThis,'fetch',()=>{calls++;assert.fail('No local call');});
 const make=()=>{const l=f.api.harnessAdvisoryList();return {l,p:f.api.harnessAdvisoryPreview(l.worldId,l.scope,f.input(l,project))};};
 let {l,p}=make(),hold=f.hold(),run=f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket);await tick();assert.ok(hold.resolve);
 assert.equal(f.api.harnessAdvisoryCancel(l.worldId,l.scope,p.ticket).status,'cancel-requested');hold.resolve({response:1});assert.equal((await run).responses.length,0);f.release();
 ({l,p}=make());hold=f.hold();run=f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket);await tick();h.updateAgent(a.id,{name:'Revised A'});hold.resolve({response:1});assert.equal((await run).status,'stopped');f.release();
 ({l,p}=make());hold=f.hold();run=f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket);await tick();f.shutdown(true);hold.resolve({response:1});assert.equal((await run).responses.length,0);f.release();f.shutdown(false);
 ({l,p}=make());hold=f.hold();run=f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket);await tick();f.hub.stopAll();f.pause(true);hold.resolve({response:1});assert.equal((await run).responses.length,0);f.release();
 assert.match(f.api.harnessAdvisoryList().reason,/resume dispatch/);f.pause(false);f.hub.resume(f.world().id);
 ({l,p}=make());hold=f.hold();run=f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket);await tick();f.move({instance:{}});hold.resolve({response:1});assert.equal((await run).responses.length,0);f.release();
 await assert.rejects(f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket));assert.equal(calls,0);
});
test('actual Hub abort and ignored transport lease; stale late native result cannot cancel newer review',async t=>{
 const f=fixture(t),{project}=f.open();f.approve(true);let settle,signal,calls=0;
 t.mock.method(globalThis,'fetch',(_url,opts)=>{calls++;signal=opts.signal;return new Promise(r=>settle=r);});
 const make=()=>{const l=f.api.harnessAdvisoryList();return {l,p:f.api.harnessAdvisoryPreview(l.worldId,l.scope,f.input(l,project))};};
 let {l,p}=make();assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket)).status,'approved-awaiting-dispatch');assert.equal(calls,0);let run=f.api.harnessAdvisoryDispatch(l.worldId,l.scope,p.ticket);await tick();assert.equal(calls,1);
 assert.equal(f.api.harnessAdvisoryCancel(l.worldId,l.scope,p.ticket).status,'cancel-requested');assert.equal(signal.aborted,true);assert.equal((await run).responses.length,0);
 assert.throws(()=>f.api.harnessAdvisoryPreview(l.worldId,l.scope,f.input(l,project)));
 settle(response(local.model));await tick();
 ({l,p}=make());const hold=f.hold();run=f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket);await tick();f.api.harnessAdvisoryCancel(l.worldId,l.scope,p.ticket);
 const newReview=make();hold.resolve({response:0});await run;f.release();
 assert.equal((await f.api.harnessAdvisoryRun(newReview.l.worldId,newReview.l.scope,newReview.p.ticket)).status,'approved-awaiting-dispatch');assert.equal(calls,1);const newRun=f.api.harnessAdvisoryDispatch(newReview.l.worldId,newReview.l.scope,newReview.p.ticket);await tick();assert.equal(calls,2);
 settle(response(local.model));assert.equal((await newRun).status,'complete');
});

test('advisory roster requires exact valid native owner scope and main lifecycle wires shared gate/clear',t=>{
 const f=fixture(t);f.open();f.move({owner:null});assert.match(f.api.harnessAdvisoryList().reason,/No runtime was started/);
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),guard=fs.readFileSync(new URL('../src/desktop/broadcast-consent-guard.js',import.meta.url),'utf8');
 assert.match(main,/advisoryScope:.*broadcastShutdown\.canBegin\(\)/);assert.match(main,/confirmAdvisory:createCouncilNativeConsent/);
 assert.match(main,/const clearBroadcast=.*hub\.clearAdvisory\(\)/);
 for(const event of ['closed','render-process-gone','did-start-navigation'])assert.ok(main.includes("'"+event+"',()=>{clearBroadcast();}"));
 assert.match(main,/worldsSwitch:.*clearBroadcast\(\)/);assert.match(main,/if\(value\).*clearBroadcast\(\)/);assert.match(main,/clear:clearBroadcast,observe:/);
 assert.match(guard,/'advisory'/);
});
test('native approval is a short one-use dispatch receipt; exact terminal retry cannot cancel newer preview',async t=>{
 const f=fixture(t),{project}=f.open();f.approve(true);
 let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return response(local.model);});
 const l=f.api.harnessAdvisoryList(),input=f.input(l,project);
 const old=f.api.harnessAdvisoryPreview(l.worldId,l.scope,input);
 await assert.rejects(f.api.harnessAdvisoryDispatch(l.worldId,l.scope,old.ticket));assert.equal(calls,0);
 assert.equal(f.api.harnessAdvisoryCancel(l.worldId,l.scope,old.ticket).status,'cancel-requested');
 const p=f.api.harnessAdvisoryPreview(l.worldId,l.scope,input);
 assert.equal(f.api.harnessAdvisoryCancel(l.worldId,l.scope,old.ticket).status,'cancel-requested','Exact duplicate acknowledgment only');
 const consent=await f.api.harnessAdvisoryRun(l.worldId,l.scope,p.ticket);
 assert.equal(consent.status,'approved-awaiting-dispatch');assert.equal(consent.attempted,0);assert.equal(calls,0);
 await assert.rejects(f.api.harnessAdvisoryDispatch(l.worldId,l.scope,old.ticket));assert.equal(calls,0);
 const result=await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,p.ticket);assert.equal(result.status,'complete');assert.equal(calls,1);
 await assert.rejects(f.api.harnessAdvisoryDispatch(l.worldId,l.scope,p.ticket));assert.equal(calls,1);
 assert.equal(f.api.harnessAdvisoryCancel(l.worldId,l.scope,p.ticket).status,'not-active');
 const fresh=f.api.harnessAdvisoryPreview(l.worldId,l.scope,input);assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,fresh.ticket)).status,'approved-awaiting-dispatch');
 const now=Date.now();const clock=t.mock.method(Date,'now',()=>now+6000);
 try{assert.equal((await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,fresh.ticket)).status,'stopped');}
 finally{clock.mock.restore();}
 assert.equal(calls,1);assert.equal(f.api.harnessAdvisoryCancel(l.worldId,l.scope,fresh.ticket).status,'not-active');
});
