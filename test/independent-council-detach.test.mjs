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

for(const lost of [1,2])test('detached Council while consent pending and '+lost+' cancellation IPC failure(s) cannot dispatch',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),{project,a,b}=f.open();let requests=0,release=f.hold();
 t.mock.method(globalThis,'fetch',async()=>{requests++;return response(local.model);});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let cancelAttempts=0,dispatchAttempts=0;
 const call=async(name,...args)=>{
   if(name==='summary')return {worldId:f.world().id,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused:false};
   if(name==='harnessAdvisoryCancel'&&++cancelAttempts<=lost)throw Error('IPC not delivered');
   if(name==='harnessAdvisoryDispatch')dispatchAttempts++;
   if(f.api[name])return f.api[name](...args);throw Error('Unavailable fixture');
 };
 window.mall={call,scopedCall:async(worldId,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?independent-council-detach-'+lost);
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const select=(label,value)=>{const el=field(label);for(const o of el.options)o.removeAttribute('selected');[...el.options].find(o=>o.value===value).selected=true;el.dispatchEvent(new window.Event('change'));};
 (await until(()=>btn('Curtain Archive'))).click();await until(()=>btn('Open Advisory-only Council'));btn('Open Advisory-only Council').click();
 (await until(()=>btn('Choose advisory project and crew'))).click();await until(()=>field('Advisory project'));
 select('Advisory project',project.id);select('Advisory participant 1',a.id);select('Advisory participant 2',b.id);
 const agenda=field('Advisory agenda');agenda.value='Compare plan.';agenda.dispatchEvent(new window.Event('input'));
 btn('Preview local advisory').click();await until(()=>panel.textContent.includes('Preview ready'));
 const consent=field('Approve this exact advisory preview');consent.checked=true;consent.dispatchEvent(new window.Event('change'));btn('Run local advisory').click();
 await until(()=>release.resolve);btn('Back to Curtain Archive').click();await until(()=>field('Curtain Archive'));await until(()=>cancelAttempts===2);
 if(lost===2)await until(()=>document.getElementById('notice').textContent.includes('Use Stop All'));
 release.resolve({response:1});for(let i=0;i<5;i++)await tick();
 assert.equal(requests,0,'detached advisory must not dispatch after failed cancel');assert.equal(dispatchAttempts,0);assert.equal(cancelAttempts,2,'Exact ticket retry remains bounded after late native receipt');

});
