import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {parseHTML} from 'linkedom';import {createRequire} from 'node:module';import {keepGlobals} from './dom.mjs';import {HarnessHub} from '../src/harness/desktop.js';
const require=createRequire(import.meta.url);
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createCouncilNativeConsent,createCouncilExternalConsent}=require('../src/desktop/council-native-consent');
const entries=[
 {label:'OpenAI API',model:'gpt-fixture',base:'https://api.openai.com/v1',url:'https://api.openai.com/v1/chat/completions',keyEnv:'OPENAI_FIXTURE_API_KEY',key:'sk-proj-fixture-Only_1234567890',profession:'Engineer'},
 {label:'Google Gemini API',model:'gemini-fixture',base:'https://generativelanguage.googleapis.com/v1beta/openai',url:'https://generativelanguage.googleapis.com/v1beta/models/gemini-fixture:generateContent',keyEnv:'GEMINI_COUNCIL_API_KEY',key:'AIzaSyFixtureOnly_0123456789ABCDE',profession:'Researcher'},
 {label:'Anthropic Claude API',model:'claude-fixture',base:'https://api.anthropic.com/v1',url:'https://api.anthropic.com/v1/messages',keyEnv:'ANTHROPIC_COUNCIL_API_KEY',key:'sk-ant-fixture-key-1234567890',profession:'Reviewer'}
];
const config=e=>({kind:'openai-compatible',model:e.model,endpoint:e.base,keyEnv:e.keyEnv,remote:true});
const answer=e=>'Public '+e.label+' answer <img src=x onerror=alert(1)>.';
function response(e){
 const content=answer(e),data=e===entries[0]?{object:'chat.completion',model:e.model,choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content}}],usage:{prompt_tokens:10,completion_tokens:4,total_tokens:14}}:
 e===entries[1]?{candidates:[{content:{role:'model',parts:[{text:'Private thought fixture',thought:true},{text:content}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:5,thoughtsTokenCount:2,totalTokenCount:27}}:
 {type:'message',role:'assistant',model:e.model,stop_reason:'end_turn',content:[{type:'thinking',thinking:'Private thought fixture',signature:'private-signature'},{type:'text',text:content}],usage:{input_tokens:30,output_tokens:6}};
 const r=new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:e.url});return r;
}
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'multi-council-'));let identity={organizationId:'org',worldId:'world-one',instance:{},owner:{}},world={id:'world-one',root,paused:false},approve=false,hold=null,block=false;
 const dialogs=[],reads=[],guard=createBroadcastConsentGuard({scope:()=>identity,blocked:()=>block});
 const dialog={showMessageBox(owner,opts){dialogs.push(opts);return opts.title.startsWith('Authorize ')?hold?new Promise(r=>hold.resolve=r):Promise.resolve({response:approve?1:0}):Promise.resolve({response:1});}};
 const hub=new HarnessHub({advisoryScope:()=>({...identity,allowRun:!block}),confirmAdvisory:createCouncilNativeConsent({guard,dialog}),confirmExternalAdvisory:createCouncilExternalConsent({guard,dialog}),advisoryReadEnv:n=>{const e=entries.find(x=>x.keyEnv===n);assert.ok(e);reads.push(n);return e.key;}});
 const api=hub.actions(()=>world),h=hub.open(world.id,root).harness,p=h.createProject({name:'Private project label'});
 const agents=entries.map(e=>h.createAgent({name:e.label+' agent',profession:e.profession,provider:config(e)}));
 const script=h.createAgent({name:'Script fixture',provider:{kind:'scripted',script:[{say:'Fixture not AI.'}]}});
 const input=(list,selected=agents)=>({projectId:p.id,agents:[...selected,script].map(a=>{const row=list.agents.find(x=>x.agentId===a.id);assert.ok(row);return {agentId:a.id,configRevision:row.configRevision};}),agenda:'Compare plan.'});
 const make=(selected=agents)=>{const l=api.harnessAdvisoryList();return {l,v:api.harnessAdvisoryPreview(l.worldId,l.scope,input(l,selected))};};
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 return {hub,api,h,p,agents,script,dialogs,reads,input,make,approve:x=>approve=x,hold:()=>{hold={};return hold;},release:()=>hold=null,block:x=>block=x,move:()=>identity={...identity,instance:{}}};
}
test('actual Station mixed three-cloud Council exact all-recipient native consent, independent payloads and literal responses',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),calls=[];
 t.mock.method(globalThis,'fetch',async(url,o)=>{const e=entries.find(x=>x.url===url);assert.ok(e);calls.push({url,o});
   assert.equal(e===entries[1]?o.headers['x-goog-api-key']:o.headers.authorization,e===entries[1]?e.key:'Bearer '+e.key);
   const b=JSON.parse(o.body),user=e===entries[1]?b.contents[0].parts[0].text:b.messages.at(-1).content;
   assert.deepEqual(JSON.parse(user),{profession:e.profession,agenda:'Compare plan.'});
   assert.equal(Object.hasOwn(b,'tools'),false);for(const x of entries)assert.ok(!o.body.includes(x.key)&&!o.body.includes(x.keyEnv)&&!o.body.includes(answer(x)));
   assert.ok(!o.body.includes('Private project label'));return response(e);
 });
 const before=f.h.get('SELECT count(*) n FROM events').n;
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const call=async(name,...args)=>{if(name==='summary')return {worldId:'world-one',worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused:false};if(f.api[name])return f.api[name](...args);throw Error('Unavailable');};
 window.mall={call,scopedCall:async(_w,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?multicloud-council');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),field=x=>panel.querySelector('[aria-label="'+x+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const select=(label,value)=>{const el=field(label);for(const o of el.options)o.removeAttribute('selected');[...el.options].find(o=>o.value===value).selected=true;el.dispatchEvent(new window.Event('change'));};
 (await until(()=>btn('Advisory-only Council'))).click();await until(()=>btn('Choose advisory project and crew'));btn('Choose advisory project and crew').click();await until(()=>field('Advisory project'));
 select('Advisory project',f.p.id);[...f.agents,f.script].forEach((a,i)=>select('Advisory participant '+(i+1),a.id));
 const agenda=field('Advisory agenda');agenda.value='Compare plan.';agenda.dispatchEvent(new window.Event('input'));
 const names=entries.map(e=>e.label).join(', '),preview=async()=>{btn('Preview advisory ('+names+')').click();await until(()=>panel.textContent.includes('Preview ready'));const consent=field('Approve this exact advisory preview');consent.checked=true;consent.dispatchEvent(new window.Event('change'));};
 await preview();btn('Run advisory ('+names+' consent)').click();await until(()=>panel.textContent.includes('Advisory cancelled'));
 assert.equal(f.dialogs.length,2);assert.equal(f.dialogs[1].defaultId,0);assert.equal(f.dialogs[1].cancelId,0);assert.deepEqual(f.reads,[]);assert.equal(calls.length,0);
 for(const e of entries){assert.ok(f.dialogs[1].detail.includes(e.url));assert.ok(f.dialogs[1].detail.includes(e.model));assert.ok(f.dialogs[1].detail.includes(e.profession));assert.ok(!JSON.stringify(f.dialogs).includes(e.keyEnv));}
 assert.match(f.dialogs[1].detail,/cancel the entire review/);assert.match(f.dialogs[1].detail,/Exact owner agenda: Compare plan/);
 f.approve(true);await preview();btn('Run advisory ('+names+' consent)').click();await until(()=>panel.textContent.includes('Independent advisory answers received'));
 assert.deepEqual(f.reads,entries.map(e=>e.keyEnv));assert.deepEqual(calls.map(c=>c.url),entries.map(e=>e.url));
 for(const e of entries){assert.ok(panel.textContent.includes(answer(e)));assert.ok(panel.textContent.includes('Actual '+e.label+' charges unknown.'));assert.ok(!panel.textContent.includes(e.keyEnv));}
 assert.equal(panel.querySelector('[aria-label="Individual advisory responses"] img'),null);assert.ok(!panel.textContent.includes('Private thought fixture'));
 assert.equal(f.h.get('SELECT count(*) n FROM events').n,before);
});
test('Gemini and Anthropic late consent, revoked scope and raw SQLite tampering deny key or transport before dispatch',async t=>{
 const f=fixture(t);t.mock.method(globalThis,'fetch',()=>assert.fail('No request'));
 for(const [i,e] of entries.entries()){
   const a=f.agents[i],raw=f.h.get('SELECT provider FROM agents WHERE id=?',a.id).provider;
   for(const value of [JSON.stringify({...config(e),model:' '+e.model}),JSON.stringify({...config(e),endpoint:e.base+'/'}),JSON.stringify({...config(e),keyEnv:'OTHER_PROVIDER_API_KEY'}),raw.replace('"model":','"model":"forged","model":')]){
     const {l,v}=f.make([a]);f.h.run('UPDATE agents SET provider=? WHERE id=?',value,a.id);
     assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'stopped');
     assert.equal(f.api.harnessAdvisoryList().agents.some(x=>x.agentId===a.id),false);
     f.h.run('UPDATE agents SET provider=? WHERE id=?',raw,a.id);
   }
   let {l,v}=f.make([a]),hold=f.hold();const run=f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket);await tick();assert.ok(hold.resolve);
   f.block(true);hold.resolve({response:1});assert.equal((await run).status,'stopped');f.release();f.block(false);
   ({l,v}=f.make([a]));f.approve(true);assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');
   f.move();await assert.rejects(f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket));assert.deepEqual(f.reads,[]);
 }
});
test('all cloud routes retain cancelled lease while real synthetic Fetch or reader ignores abort; no fallback',async t=>{
 const f=fixture(t);f.approve(true);let release,signal,calls=0,mode,entry;
 t.mock.method(globalThis,'fetch',(url,o)=>{assert.equal(url,entry.url);signal=o.signal;calls++;
   if(mode==='fetch')return new Promise(r=>release=r);
   return Promise.resolve({status:200,redirected:false,url,headers:new Headers({'content-type':'application/json'}),body:{cancel:async()=>{},getReader(){return {cancel:async()=>{},read(){return new Promise(r=>release=r);}};}}});
 });
 for(const [i,e] of entries.entries())for(const kind of ['fetch','body']){
   entry=e;mode=kind;release=null;const {l,v}=f.make([f.agents[i]]);assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');
   const run=f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);for(let j=0;j<30&&!release;j++)await tick();assert.ok(release);
   f.api.harnessAdvisoryCancel(l.worldId,l.scope,v.ticket);assert.equal(signal.aborted,true);assert.equal((await run).responses.length,0);
   assert.throws(()=>f.api.harnessAdvisoryPreview(l.worldId,l.scope,f.input(l,[f.agents[i]])));
   release(kind==='fetch'?response(e):{done:true});for(let j=0;j<5;j++)await tick();
 }
 assert.equal(calls,6);assert.doesNotThrow(()=>f.make());
});
test('explicit mixed consent does not permit fallback after actual first route failure',async t=>{
 const f=fixture(t);f.approve(true);const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{calls.push(url);throw Error('Synthetic failure');});
 const {l,v}=f.make();assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');
 const out=await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);assert.equal(out.status,'stopped');assert.deepEqual(out.responses,[]);assert.deepEqual(calls,[entries[0].url]);assert.deepEqual(f.reads,entries.map(e=>e.keyEnv));
});
test('known selected credential-variable names are not projected from other selected answers or sent across providers',async t=>{
 const f=fixture(t);f.approve(true);let calls=0;
 const l=f.api.harnessAdvisoryList(),input=f.input(l),encoded=entries[1].keyEnv.replace('G','%2547');
 assert.throws(()=>f.api.harnessAdvisoryPreview(l.worldId,l.scope,{...input,agenda:'Compare '+encoded}));assert.deepEqual(f.reads,[]);
 t.mock.method(globalThis,'fetch',async url=>{calls++;assert.equal(url,entries[0].url);return new Response(JSON.stringify({object:'chat.completion',model:entries[0].model,choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:'Use '+encoded}}]}),{headers:{'content-type':'application/json'}});});
 const v=f.api.harnessAdvisoryPreview(l.worldId,l.scope,input);
 assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');
 const r=await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);
 assert.equal(r.status,'stopped');assert.deepEqual(r.responses,[]);assert.equal(calls,1);assert.deepEqual(f.reads,entries.map(e=>e.keyEnv));
});
test('actual selected foreign key raw, encoded and split prompt refusal before first OpenAI OR local call',async t=>{
 const f=fixture(t);f.approve(true);let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return response(entries[0]);});
 const local=f.h.createAgent({name:'Local first',profession:'Local advisor',provider:{kind:'ollama',model:'fixture:latest',endpoint:'http://127.0.0.1:11434'}});
 const key=entries[1].key,encodings=[key,Buffer.from(key).toString('base64'),Buffer.from(key).toString('hex').toUpperCase(),key.replace('A','%2541'),key.replace('A','\\u0041'),key.replace('A','&#65;')];
 for(const first of [f.agents[0],local])for(const encoded of encodings){
   const l=f.api.harnessAdvisoryList(),input={...f.input(l,[first,f.agents[1]]),agenda:'Compare '+encoded};
   const v=f.api.harnessAdvisoryPreview(l.worldId,l.scope,input),before=f.reads.length;
   assert.equal((await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-dispatch');assert.equal(f.reads.length,before);
   const r=await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);assert.equal(r.status,'stopped');assert.equal(r.attempted,0);assert.equal(calls,0);
 }
 const first=f.h.createAgent({name:'Split first',profession:key.slice(0,12),provider:config(entries[0])});
 const l=f.api.harnessAdvisoryList(),input={...f.input(l,[first,f.agents[1]]),agenda:key.slice(12)};
 const v=f.api.harnessAdvisoryPreview(l.worldId,l.scope,input);await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket);
 const r=await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);assert.equal(r.attempted,0);assert.equal(calls,0);
});
test('foreign selected actual key reflected in first response never projects or dispatches further, including split response',async t=>{
 const f=fixture(t);f.approve(true);let calls=0,mode,output;
 const key=entries[1].key;
 t.mock.method(globalThis,'fetch',async(url)=>{calls++;assert.equal(url,entries[0].url);return new Response(JSON.stringify({object:'chat.completion',model:entries[0].model,choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:output}}]}),{headers:{'content-type':'application/json'}});});
 for(output of [key,Buffer.from(key).toString('base64'),key.replace('A','%2541')]){
   const {l,v}=f.make();await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket);
   const r=await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);assert.equal(r.status,'stopped');assert.deepEqual(r.responses,[]);assert.equal(r.attempted,1);
 }
 assert.equal(calls,3);
 const second=f.h.createAgent({name:'Second OpenAI',profession:'Second advisor',provider:config(entries[0])});
 let i=0;globalThis.fetch=async(url)=>{assert.equal(url,entries[0].url);return new Response(JSON.stringify({object:'chat.completion',model:entries[0].model,choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:i++===0?key.slice(0,12):key.slice(12)}}]}),{headers:{'content-type':'application/json'}});};
 const {l,v}=f.make([f.agents[0],second,f.agents[1]]);await f.api.harnessAdvisoryRun(l.worldId,l.scope,v.ticket);
 const r=await f.api.harnessAdvisoryDispatch(l.worldId,l.scope,v.ticket);assert.equal(r.status,'stopped');assert.deepEqual(r.responses,[]);assert.equal(r.attempted,2);assert.equal(i,2);
});
test('approved credential preflight scope/permission/cancel/expiry and bad key stop before all dispatch; no unselected key reads',async t=>{
 const f=fixture(t),{createCouncilAdvisory,LIMITS}=require('../src/harness/curtain-advisory');
 const l=f.api.harnessAdvisoryList(),input=f.input(l,[f.agents[0],f.agents[1]]);
 let s={organizationId:'org',worldId:'world-one',instance:{},owner:{},harness:f.h,allowRun:true},wall=1000000,elapsed=1000,action,reads=[];
 const original=s,core=createCouncilAdvisory({scope:()=>s,now:()=>wall,elapsedNow:()=>elapsed,readEnv:n=>{
   reads.push(n);assert.equal(n,entries[0].keyEnv);
   if(action==='scope')s={...s,instance:{}};else if(action==='permission')s={...s,allowRun:false};
   else if(action==='cancel')core.cancel(s);else if(action==='expiry'){wall+=LIMITS.totalMs;elapsed+=LIMITS.totalMs;}
   else if(action==='bad')return 'not valid';
   return entries[0].key;
 }});
 t.after(()=>core.clear());t.mock.method(globalThis,'fetch',()=>assert.fail('No request'));
 for(action of ['scope','permission','cancel','expiry','bad']){
   s=original;const v=core.preview(s,input);reads=[];const r=await core.run(s,{ticket:v.ticket,approved:true,approvedExternal:true});
   assert.equal(r.attempted,0);assert.deepEqual(r.responses,[]);assert.deepEqual(reads,[entries[0].keyEnv]);
 }
});
test('invalid second credential, cross-provider key correlation and exact selected recipient reflection all refuse before first call',async t=>{
 const f=fixture(t),{createCouncilAdvisory}=require('../src/harness/curtain-advisory');
 const s={organizationId:'org',worldId:'world-one',instance:{},owner:{},harness:f.h,allowRun:true};
 const l=f.api.harnessAdvisoryList(),input=f.input(l,[f.agents[0],f.agents[1]]);let syntheticGemini,reads=[];
 const core=createCouncilAdvisory({scope:()=>s,readEnv:n=>{reads.push(n);return n===entries[0].keyEnv?entries[0].key:syntheticGemini;}});
 t.after(()=>core.clear());t.mock.method(globalThis,'fetch',()=>assert.fail('No request'));
 for(syntheticGemini of ['bad',entries[0].key,'prefix-'+entries[0].key,'generativelanguage.googleapis.com']){
   reads=[];const v=core.preview(s,input),r=await core.run(s,{ticket:v.ticket,approved:true,approvedExternal:true});
   assert.equal(r.attempted,0);assert.deepEqual(r.responses,[]);assert.deepEqual(reads,entries.slice(0,2).map(e=>e.keyEnv));
 }
});
