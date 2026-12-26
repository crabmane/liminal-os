import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {parseHTML} from 'linkedom';import {createRequire} from 'node:module';import {keepGlobals} from './dom.mjs';import {HarnessHub} from '../src/harness/desktop.js';
const require=createRequire(import.meta.url);
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createCouncilNativeConsent,createCouncilExternalConsent}=require('../src/desktop/council-native-consent');
const config={kind:'openai-compatible',model:'gpt-6.2-sol',endpoint:'https://api.openai.com/v1',keyEnv:'OPENAI_COUNCIL_API_KEY',remote:true};
const key='sk-proj-synthetic-Only_1234567890',output='<img src=x onerror=alert(1)> Public answer.';
const response=()=>new Response(JSON.stringify({object:'chat.completion',model:config.model,choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:output}}],usage:{prompt_tokens:50,completion_tokens:10,total_tokens:60}}),{headers:{'content-type':'application/json'}});
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'openai-council-'));let identity={organizationId:'org',worldId:'world-one',instance:{},owner:{}},world={id:'world-one',root,paused:false},external=false,hold=null,reads=0,block=false;
 const dialogs=[],guard=createBroadcastConsentGuard({scope:()=>identity,blocked:()=>block});
 const dialog={showMessageBox(owner,opts){dialogs.push(opts);if(opts.title.startsWith('Authorize OpenAI'))return hold?new Promise(r=>hold.resolve=r):Promise.resolve({response:external?1:0});return Promise.resolve({response:1});}};
 const hub=new HarnessHub({advisoryScope:()=>({...identity,allowRun:!block}),confirmAdvisory:createCouncilNativeConsent({guard,dialog}),confirmExternalAdvisory:createCouncilExternalConsent({guard,dialog}),advisoryReadEnv:n=>{assert.equal(n,config.keyEnv);reads++;return key;}});
 const api=hub.actions(()=>world),h=hub.open(world.id,root).harness,p=h.createProject({name:'Private project label'}),a=h.createAgent({name:'Cloud A',profession:'Engineer',provider:config}),b=h.createAgent({name:'Script B',provider:{kind:'scripted',script:[{say:'Fixture not AI.'}]}});
 h.createAgent({name:'Wrong host',provider:{...config,endpoint:'https://invalid.test/v1'}});h.createAgent({name:'Wrong key var',provider:{...config,keyEnv:'OTHER_API_KEY'}});
 const make=()=>{const l=api.harnessAdvisoryList();return {l,v:api.harnessAdvisoryPreview(l.worldId,l.scope,{projectId:p.id,agents:l.agents.map(a=>({agentId:a.agentId,configRevision:a.configRevision})),agenda:'Compare plan.'})};};
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 return {hub,api,h,p,a,b,dialogs,make,reads:()=>reads,approve:x=>external=x,hold:()=>{hold={};return hold;},release:()=>hold=null,block:x=>block=x,move:()=>identity={...identity,instance:{}}};
}
test('actual Station official OpenAI only roster, separate native deny then approve, no key until dispatch; literal bounded response',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),calls=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{calls.push({url,opts});assert.equal(opts.headers.authorization,'Bearer '+key);return response();});
 const before=f.h.get('SELECT count(*) n FROM events').n,l=f.api.harnessAdvisoryList();assert.equal(l.agents.length,2);assert.equal(l.agents.some(a=>a.external),true);
 assert.doesNotMatch(JSON.stringify(l),/OPENAI_COUNCIL_API_KEY|invalid.test|OTHER_API_KEY/);assert.equal(f.reads(),0);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const call=async(name,...args)=>{if(name==='summary')return {worldId:'world-one',worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused:false};if(f.api[name])return f.api[name](...args);throw Error('Unavailable');};
 window.mall={call,scopedCall:async(_w,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?openai-council');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),field=x=>panel.querySelector('[aria-label="'+x+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const select=(label,value)=>{const el=field(label);for(const o of el.options)o.removeAttribute('selected');[...el.options].find(o=>o.value===value).selected=true;el.dispatchEvent(new window.Event('change'));};
 (await until(()=>btn('Advisory-only Council'))).click();await until(()=>btn('Choose advisory project and crew'));btn('Choose advisory project and crew').click();await until(()=>field('Advisory project'));
 select('Advisory project',f.p.id);select('Advisory participant 1',f.a.id);select('Advisory participant 2',f.b.id);const agenda=field('Advisory agenda');agenda.value='Compare plan.';agenda.dispatchEvent(new window.Event('input'));
 const preview=async()=>{btn('Preview advisory (OpenAI API)').click();await until(()=>panel.textContent.includes('Preview ready'));assert.match(panel.textContent,/OpenAI API/);assert.match(panel.textContent,/Actual charges unknown/i);const consent=field('Approve this exact advisory preview');consent.checked=true;consent.dispatchEvent(new window.Event('change'));};
 await preview();btn('Run advisory (OpenAI API consent)').click();await until(()=>panel.textContent.includes('Advisory cancelled'));assert.equal(f.dialogs.length,2);assert.equal(f.reads(),0);assert.equal(calls.length,0);
 assert.equal(f.dialogs[1].defaultId,0);assert.equal(f.dialogs[1].cancelId,0);assert.match(f.dialogs[1].detail,/consumer subscriptions do not imply API access/);assert.match(f.dialogs[1].detail,/Exact owner agenda: Compare plan/);
 f.approve(true);await preview();btn('Run advisory (OpenAI API consent)').click();await until(()=>panel.textContent.includes('Independent advisory answers received'));
 assert.equal(f.reads(),1);assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.openai.com/v1/chat/completions');
 const body=JSON.parse(calls[0].opts.body);assert.deepEqual(JSON.parse(body.messages[1].content),{profession:'Engineer',agenda:'Compare plan.'});assert.equal(Object.hasOwn(body,'tools'),false);
 assert.equal(JSON.stringify(body).includes('Private project label'),false);assert.equal(JSON.stringify(body).includes(key),false);
 assert.match(panel.textContent,/Actual OpenAI API charges unknown/);assert.equal(panel.querySelector('[aria-label="Individual advisory responses"] img'),null);assert.equal(panel.textContent.includes(key),false);assert.equal(panel.textContent.includes(config.keyEnv),false);
 assert.equal(f.h.get('SELECT count(*) n FROM events').n,before);
});
test('external native late scope/permission and no dispatch receipt never read key, exact two-stage approval',async t=>{
 const f=fixture(t);let calls=0;t.mock.method(globalThis,'fetch',()=>{calls++;assert.fail('No call');});
 let {l,v}=f.make(),hold=f.hold();const run=f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket);await tick();assert.ok(hold.resolve);assert.equal(f.reads(),0);
 f.api.harnessAdvisoryCancel(l.worldId,l.scope,v.ticket);hold.resolve({response:1});await run;f.release();assert.equal(f.reads(),0);
 ({l,v}=f.make());hold=f.hold();const late=f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket);await tick();f.block(true);hold.resolve({response:1});assert.equal((await late).status,'stopped');f.release();f.block(false);
 ({l,v}=f.make());f.approve(true);assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');assert.equal(f.reads(),0);
 f.move();await assert.rejects(f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket));assert.equal(f.reads(),0);assert.equal(calls,0);
});
test('actual external Council cancellation retains lease for ignored Fetch and body read until transport operations settle',async t=>{
 const f=fixture(t);f.approve(true);let release,signal,calls=0,mode='fetch';
 t.mock.method(globalThis,'fetch',(_url,opts)=>{signal=opts.signal;calls++;
   if(mode==='fetch')return new Promise(r=>release=r);
   return Promise.resolve({status:200,redirected:false,url:'https://api.openai.com/v1/chat/completions',headers:new Headers({'content-type':'application/json'}),body:{cancel:async()=>{},getReader(){return {cancel:async()=>{},read(){return new Promise(r=>release=r);}};}}});
 });
 for(const kind of ['fetch','body']){
   mode=kind;release=null;const {l,v}=f.make();assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');
   const run=f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);for(let i=0;i<20&&!release;i++)await tick();assert.ok(release);
   f.api.harnessAdvisoryCancel(l.worldId,l.scope,v.ticket);assert.equal(signal.aborted,true);assert.equal((await run).responses.length,0);
   assert.throws(()=>f.api.harnessAdvisoryPreview(l.worldId,l.scope,{projectId:f.p.id,agents:l.agents.map(a=>({agentId:a.agentId,configRevision:a.configRevision})),agenda:'Compare plan.'}));
   release(kind==='fetch'?response():{done:true});for(let i=0;i<5;i++)await tick();
 }
 assert.equal(calls,2);assert.doesNotThrow(()=>f.make());
});
test('core exact external approval cannot be omitted or inherited from ordinary local approval',async t=>{
 const f=fixture(t),{createCouncilAdvisory}=require('../src/harness/curtain-advisory');
 const s={organizationId:'org',worldId:'world-one',owner:{},instance:{},harness:f.h,allowRun:true};
 let reads=0,calls=0;const core=createCouncilAdvisory({scope:()=>s,readEnv:()=>{reads++;return key;}});
 t.after(()=>core.clear());t.mock.method(globalThis,'fetch',()=>{calls++;assert.fail('No external request');});
 const l=f.api.harnessAdvisoryList(),input={projectId:f.p.id,agents:l.agents.map(a=>({agentId:a.agentId,configRevision:a.configRevision})),agenda:'Compare plan.'};
 for(const approval of [{approved:true},{approved:true,approvedExternal:false}]){
   const v=core.preview(s,input);assert.equal(v.requiresExternalApproval,true);await assert.rejects(core.run(s,{ticket:v.ticket,...approval}));
 }
 assert.equal(reads,0);assert.equal(calls,0);
});
test('tampered persisted OpenAI config never qualifies through ordinary provider normalization or duplicate fields',async t=>{
 const f=fixture(t),{createCouncilAdvisory}=require('../src/harness/curtain-advisory'),providers=require('../src/harness/providers');
 const s={organizationId:'org',worldId:'world-one',owner:{},instance:{},harness:f.h,allowRun:true};
 const core=createCouncilAdvisory({scope:()=>s,readEnv:()=>assert.fail('No key read')});
 t.after(()=>core.clear());t.mock.method(globalThis,'fetch',()=>assert.fail('No transport'));
 const initial=f.api.harnessAdvisoryList(),input={projectId:f.p.id,agents:initial.agents.map(a=>({agentId:a.agentId,configRevision:a.configRevision})),agenda:'Compare plan.'};
 const raw=f.h.get('SELECT provider FROM agents WHERE id=?',f.a.id).provider;
 const variants=[
   JSON.stringify({...config,model:'  '+config.model+'  '}),
   JSON.stringify({...config,keyEnv:' '+config.keyEnv}),
   JSON.stringify({...config,endpoint:config.endpoint+'/'}),
   JSON.stringify({...config,remote:1}),
   JSON.stringify({...config,unknown:true}),
   JSON.stringify({...config,model:[config.model]}),
   raw.replace('"model":','"model":"not-canonical","model":')
 ];
 assert.equal(providers.validate(JSON.parse(variants[0])).model,config.model,'Ordinary provider normalization is unchanged');
 for(const value of variants){
   const preview=core.preview(s,input);
   f.h.run('UPDATE agents SET provider=? WHERE id=?',value,f.a.id);
   assert.equal(f.api.harnessAdvisoryList().agents.some(a=>a.agentId===f.a.id),false,'Malformed stored profile must not appear on Council roster');
   await assert.rejects(core.run(s,{ticket:preview.ticket,approved:true,approvedExternal:true}));
   assert.throws(()=>core.preview(s,input));
   f.h.run('UPDATE agents SET provider=? WHERE id=?',raw,f.a.id);
 }
 assert.equal(f.api.harnessAdvisoryList().agents.some(a=>a.agentId===f.a.id),true);
 assert.equal(f.reads(),0);
});
