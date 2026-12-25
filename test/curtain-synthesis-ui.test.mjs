import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {parseHTML} from 'linkedom';import {createRequire} from 'node:module';import {keepGlobals} from './dom.mjs';import {HarnessHub} from '../src/harness/desktop.js';
const require=createRequire(import.meta.url),{createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard'),{createCouncilNativeConsent,createCouncilExternalConsent,createCouncilSynthesisConsent}=require('../src/desktop/council-native-consent');
const local={kind:'ollama',model:'fixture:latest',endpoint:'http://127.0.0.1:11434'},cloud={kind:'openai-compatible',model:'gpt-fixture',endpoint:'https://api.openai.com/v1',keyEnv:'OPENAI_FIXTURE_API_KEY',remote:true};
const key='sk-proj-fixture-Only_1234567890',first='Local public perspective.',second='Scripted public perspective.',suggestion='<img src=x onerror=alert(1)> Compare evidence; disagreement remains.';
const response=(content=first)=>new Response(JSON.stringify({model:local.model,done:true,done_reason:'stop',message:{role:'assistant',content,thinking:'PRIVATE_TRACE_NOT_SHOWN'},prompt_eval_count:50,eval_count:10}));
const cloudResponse=()=>new Response(JSON.stringify({object:'chat.completion',model:cloud.model,choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:'Cloud public perspective.'}}]}),{headers:{'content-type':'application/json'}});
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synthesis-station-'));let world={id:'world-one',root,paused:false},identity={organizationId:'fixture-org',worldId:world.id,instance:{},owner:{}},allow=true,approve=true,hold=null,reads=0;
 const native=[],guard=createBroadcastConsentGuard({scope:()=>identity,blocked:()=>!allow});
 const dialog={showMessageBox(owner,opts){native.push(opts);if(opts.title==='Authorize local Council synthesis?')return hold?new Promise(r=>hold.resolve=r):Promise.resolve({response:approve?1:0});return Promise.resolve({response:1});}};
 const hub=new HarnessHub({advisoryScope:()=>({...identity,allowRun:allow}),confirmAdvisory:createCouncilNativeConsent({guard,dialog}),confirmExternalAdvisory:createCouncilExternalConsent({guard,dialog}),confirmSynthesisAdvisory:createCouncilSynthesisConsent({guard,dialog}),advisoryReadEnv:n=>{assert.equal(n,cloud.keyEnv);reads++;return key;}});
 const api=hub.actions(()=>world),h=hub.open(world.id,root).harness,p=h.createProject({name:'Private project label'}),a=h.createAgent({name:'Local A',profession:'Engineer',provider:local}),b=h.createAgent({name:'Script B',provider:{kind:'scripted',script:[{say:second}]}}),c=h.createAgent({name:'Cloud C',provider:cloud});
 const original=async(selected=[a,b])=>{const l=api.harnessAdvisoryList(),v=api.harnessAdvisoryPreview(l.worldId,l.scope,{projectId:p.id,agents:selected.map(x=>{const y=l.agents.find(z=>z.agentId===x.id);return {agentId:x.id,configRevision:y.configRevision};}),agenda:'Private owner agenda.'});assert.equal((await api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');const r=await api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);assert.equal(r.status,'complete');assert.ok(r.sourceRunId);return {l,r};};
 const input=(l,r,agent=a)=>({sourceRunId:r.sourceRunId,selectedAnswerIds:r.responses.map(x=>x.agentId),synthesisAgentId:agent.id,synthesisConfigRevision:l.agents.find(x=>x.agentId===agent.id).configRevision});
 const synth=(l,r,agent=a)=>api.harnessAdvisorySynthesisPreview(l.worldId,l.scope,input(l,r,agent));
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 return {hub,api,h,p,a,b,c,native,original,input,synth,reads:()=>reads,approve:x=>approve=x,hold:()=>{hold={};return hold;},release:()=>hold=null,block:x=>allow=!x,move:()=>identity={...identity,instance:{}}};
}
test('actual Station selects completed public answers, separate native consent, local-only one-use suggestion with literal output',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),calls=[];t.mock.method(globalThis,'fetch',async(url,o)=>{calls.push({url,o});return response(calls.length===1?first:suggestion);});
 const before=f.h.get('SELECT count(*) n FROM events').n,{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let dispatches=0,paused=false;const call=async(name,...args)=>{if(name==='summary')return {worldId:'world-one',worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};if(name==='pause'){paused=args[0];f.hub.stopAll();return true;}if(name==='harnessAdvisoryDispatch')dispatches++;if(f.api[name])return f.api[name](...args);throw Error('Unavailable');};window.mall={call,scopedCall:async(_w,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?curtain-synthesis');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),field=x=>panel.querySelector('[aria-label="'+x+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const select=(label,value)=>{const el=field(label);for(const o of el.options)o.removeAttribute('selected');[...el.options].find(o=>o.value===value).selected=true;el.dispatchEvent(new window.Event('change'));};
 (await until(()=>btn('Advisory-only Council'))).click();await until(()=>btn('Choose advisory project and crew'));btn('Choose advisory project and crew').click();await until(()=>field('Advisory project'));
 select('Advisory project',f.p.id);select('Advisory participant 1',f.a.id);select('Advisory participant 2',f.b.id);
 const agenda=field('Advisory agenda');agenda.value='Private owner agenda.';agenda.dispatchEvent(new window.Event('input'));btn('Preview local advisory').click();await until(()=>panel.textContent.includes('Preview ready'));
 const consent=field('Approve this exact advisory preview');consent.checked=true;consent.dispatchEvent(new window.Event('change'));btn('Run local advisory').click();await until(()=>btn('Preview local synthesis'));
 assert.equal(calls.length,1);assert.equal(dispatches,1);assert.equal([...field('Local synthesis participant').options].some(o=>o.value===f.c.id),false);
 select('Local synthesis participant',f.a.id);field('Include advisory answer 1').checked=true;field('Include advisory answer 2').checked=true;btn('Preview local synthesis').click();
 await until(()=>panel.textContent.includes('Synthesis preview ready'));assert.equal(calls.length,1);assert.equal(btn('Run local synthesis').disabled,true);
 const confirm=field('Approve exact synthesis preview');confirm.checked=true;confirm.dispatchEvent(new window.Event('change'));btn('Run local synthesis').click();await until(()=>panel.textContent.includes('Optional synthesis suggestion received'));
 assert.equal(calls.length,2);assert.equal(dispatches,2);assert.equal(f.native.at(-1).title,'Authorize local Council synthesis?');assert.equal(f.native.at(-1).defaultId,0);assert.match(f.native.at(-1).detail,/may relay data externally/);
 assert.ok(f.native.at(-1).detail.includes(first)&&f.native.at(-1).detail.includes(second));assert.ok(!f.native.at(-1).detail.includes('Private owner agenda'));
 const body=JSON.parse(calls[1].o.body);assert.deepEqual(JSON.parse(body.messages[1].content),{selectedPublicAnswers:[{answer:1,text:first},{answer:2,text:second}]});assert.equal(calls[1].url,local.endpoint+'/api/chat');assert.equal(Object.hasOwn(body,'tools'),false);
 assert.ok(panel.textContent.includes(suggestion));assert.ok(panel.textContent.includes('not verified consensus'));assert.equal(field('Local synthesis suggestion').querySelector('img'),null);assert.equal(f.reads(),0);assert.equal(f.h.get('SELECT count(*) n FROM events').n,before);
 document.getElementById('stop').click();await until(()=>paused&&!panel.textContent.includes(suggestion));assert.ok(!panel.textContent.includes(first));
});
test('native synthesis denial, late scope/profile/source changes and foreign or fabricated text refuse before dispatch',async t=>{
 const f=fixture(t);let calls=0;t.mock.method(globalThis,'fetch',()=>{calls++;return response();});
 let {l,r}=await f.original();assert.throws(()=>f.api.harnessAdvisorySynthesisPreview(l.worldId,l.scope,{...f.input(l,r),answers:['fabricated']}));assert.throws(()=>f.synth(l,r,f.c));
 let v=f.synth(l,r);f.approve(false);assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'cancelled');assert.equal(calls,1);await assert.rejects(f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket));
 f.approve(true);({l,r}=await f.original());v=f.synth(l,r);const hold=f.hold(),run=f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket);await tick();assert.ok(hold.resolve);
 f.api.harnessAdvisoryCancel(l.worldId,l.scope,v.ticket);hold.resolve({response:1});assert.equal((await run).status,'stopped');f.release();assert.equal(calls,2);
 ({l,r}=await f.original());v=f.synth(l,r);f.h.updateAgent(f.a.id,{name:'Revised local'});assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'stopped');assert.equal(calls,3);
 ({l,r}=await f.original());v=f.synth(l,r);assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');f.move();await assert.rejects(f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket));assert.equal(calls,4);
 ({l,r}=await f.original());const old={l,r};({l,r}=await f.original());assert.throws(()=>f.synth(old.l,old.r));assert.equal(calls,6);
});
test('cancelled synthesis holds exact shared ordinary process lease until ignored local transport settles',async t=>{
 const f=fixture(t),other=fixture(t);let release,signal,calls=0,hold=false;
 t.mock.method(globalThis,'fetch',(_url,o)=>{calls++;if(!hold)return response();signal=o.signal;return new Promise(r=>release=r);});
 const {l,r}=await f.original(),v=f.synth(l,r);assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');hold=true;
 const run=f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);for(let i=0;i<30&&!release;i++)await tick();assert.ok(release);
 f.api.harnessAdvisoryCancel(l.worldId,l.scope,v.ticket);assert.equal(signal.aborted,true);assert.equal((await run).status,'stopped');
 const ol=other.api.harnessAdvisoryList(),input={projectId:other.p.id,agents:ol.agents.filter(x=>!x.external).map(x=>({agentId:x.agentId,configRevision:x.configRevision})),agenda:'Other project.'};
 assert.throws(()=>other.api.harnessAdvisoryPreview(ol.worldId,ol.scope,input));release(response());for(let i=0;i<5;i++)await tick();assert.doesNotThrow(()=>other.api.harnessAdvisoryPreview(ol.worldId,ol.scope,input));assert.equal(calls,2);
});
test('previous selected cloud key and encoded reflection blocked in optional local synthesis without re-reading cloud credential',async t=>{
 const f=fixture(t);let calls=0,out=key;
 t.mock.method(globalThis,'fetch',async(url)=>{calls++;return url===cloud.endpoint+'/chat/completions'?cloudResponse():response(out);});
 for(out of [key,Buffer.from(key).toString('base64'),key.replace('s','%2573')]){
   const {l,r}=await f.original([f.c,f.b]),v=f.synth(l,r);const before=f.reads();
   await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket);const result=await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);
   assert.equal(result.status,'stopped');assert.equal(result.suggestion,undefined);assert.equal(f.reads(),before);
 }
 assert.equal(calls,6);
});
test('detached real Station with both synthesis cancellation IPCs lost never hands late native approval to dispatch',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),calls=[];t.mock.method(globalThis,'fetch',async(url)=>{calls.push(url);return response();});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let dispatches=0,lost=0,detaching=false;
 const call=async(name,...args)=>{if(name==='summary')return {worldId:'world-one',worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused:false};if(name==='harnessAdvisoryDispatch')dispatches++;if(detaching&&name==='harnessAdvisoryCancel'){lost++;throw Error('Both IPC attempts lost');}if(f.api[name])return f.api[name](...args);throw Error('Unavailable');};
 window.mall={call,scopedCall:async(_w,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?curtain-synthesis-detached');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),field=x=>panel.querySelector('[aria-label="'+x+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const select=(label,value)=>{const el=field(label);for(const o of el.options)o.removeAttribute('selected');[...el.options].find(o=>o.value===value).selected=true;el.dispatchEvent(new window.Event('change'));};
 (await until(()=>btn('Advisory-only Council'))).click();await until(()=>btn('Choose advisory project and crew'));btn('Choose advisory project and crew').click();await until(()=>field('Advisory project'));
 select('Advisory project',f.p.id);select('Advisory participant 1',f.a.id);select('Advisory participant 2',f.b.id);
 const agenda=field('Advisory agenda');agenda.value='Compare plan.';agenda.dispatchEvent(new window.Event('input'));btn('Preview local advisory').click();await until(()=>panel.textContent.includes('Preview ready'));
 const consent=field('Approve this exact advisory preview');consent.checked=true;consent.dispatchEvent(new window.Event('change'));btn('Run local advisory').click();await until(()=>btn('Preview local synthesis'));
 select('Local synthesis participant',f.a.id);field('Include advisory answer 1').checked=true;field('Include advisory answer 2').checked=true;btn('Preview local synthesis').click();await until(()=>panel.textContent.includes('Synthesis preview ready'));
 const hold=f.hold(),approve=field('Approve exact synthesis preview');approve.checked=true;approve.dispatchEvent(new window.Event('change'));btn('Run local synthesis').click();await until(()=>hold.resolve);
 detaching=true;btn('Back to Curtain Archive').click();await until(()=>field('Curtain Archive'));hold.resolve({response:1});for(let i=0;i<10;i++)await tick();
 assert.equal(calls.length,1);assert.equal(dispatches,1);assert.equal(lost,2);assert.ok(!panel.textContent.includes(suggestion));
});
test('completed source expires on either injected clock, can be used for at most one dispatch, and scripted synthesis stays not AI',async t=>{
 const f=fixture(t),{createCouncilAdvisory}=require('../src/harness/curtain-advisory'),s={organizationId:'org',worldId:'world-one',instance:{},owner:{},harness:f.h,allowRun:true};let wall=1000000,elapsed=1000,calls=0;
 const core=createCouncilAdvisory({scope:()=>s,now:()=>wall,elapsedNow:()=>elapsed,readEnv:()=>assert.fail('No credentials')});
 t.after(()=>core.clear());t.mock.method(globalThis,'fetch',()=>{calls++;return response();});
 const l=f.api.harnessAdvisoryList(),input={projectId:f.p.id,agents:[f.a,f.b].map(a=>{const y=l.agents.find(x=>x.agentId===a.id);return {agentId:y.agentId,configRevision:y.configRevision};}),agenda:'Compare plan.'};
 const make=async()=>{const v=core.preview(s,input),r=await core.run(s,{ticket:v.ticket,approved:true});assert.equal(r.status,'complete');return f.input(l,r,f.b);};
 let x=await make();wall+=120000;assert.throws(()=>core.synthesisPreview(s,x));
 x=await make();elapsed+=120000;assert.throws(()=>core.synthesisPreview(s,x));
 x=await make();const denied=core.synthesisPreview(s,x);await assert.rejects(core.synthesisRun(s,{ticket:denied.ticket,approved:true}));
 const v=core.synthesisPreview(s,x);core.synthesisRevalidate(s,v.ticket);
 const r=await core.synthesisRun(s,{ticket:v.ticket,approved:true,approvedLocalData:true});assert.equal(r.status,'complete');assert.equal(r.suggestion.scripted,true);assert.equal(r.suggestion.verifiedConsensus,false);assert.equal(r.suggestion.usage.source,'scripted');assert.equal(calls,3);
 await assert.rejects(core.synthesisRun(s,{ticket:v.ticket,approved:true,approvedLocalData:true}));assert.throws(()=>core.synthesisPreview(s,x));
});
