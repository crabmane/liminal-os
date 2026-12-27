import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
test('mounted Command Mode creates a persisted worker Ollama RAM floor without local fallback or dispatch',async t=>{
 keepGlobals(t,'window','document');
 const a={id:'ram-floor-a',root:tempDir('ram-floor-ui-'),paused:true},hub=new HarnessHub({chat:()=>assert.fail('No provider')});t.after(()=>hub.closeAll());
 const actions=hub.actions(()=>a),h=hub.open(a.id,a.root,{paused:true}).harness;
 const W=h.workers;W.key=()=>Buffer.alloc(32); // local disposable enrollment fixture, no connection/listener.
 const {workerId}=W.admit({name:'Fixture worker',platform:{os:'linux',arch:'x64',release:'fixture',cpus:1,memMB:8192,node:'24'}},'127.0.0.1');
 actions.harnessAgentCreate({name:'Initial employee',provider:{kind:'scripted'}});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});
 const calls=[];let refresh;
 window.mall={call:async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:a.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};if(Object.hasOwn(actions,name))return actions[name](...args);throw Error('Unavailable fixture');},onUpdate(fn){refresh=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?worker-memory-floor-ui');
 document.getElementById('command-open').click();
 const panel=document.getElementById('panel'),field=label=>panel.querySelector('[aria-label="'+label+'"]'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
 function type(label,value){const x=field(label);assert(x,label);x.value=value;x.dispatchEvent(new window.Event('input'));}
 function choose(label,value){const x=field(label);assert(x,label);for(const o of x.options)o.removeAttribute('selected');[...x.options].find(o=>o.value===value).selected=true;x.dispatchEvent(new window.Event('change'));}
 await until(()=>field('New agent runs on'),'worker picker');
 assert.equal(field('New agent minimum worker free RAM (MiB)'),null);
 type('New agent name','Guarded employee');type('New agent model','fixture:1b');choose('New agent runs on',workerId);
 await until(()=>field('New agent minimum worker free RAM (MiB)'),'visible floor field');
 assert.match(panel.textContent,/Not a reservation, GPU reading or model-fit guarantee/);
 type('New agent minimum worker free RAM (MiB)','-1');const before=calls.filter(x=>x==='harnessAgentCreate').length;btn('Add agent').click();
 await until(()=>document.body.textContent.includes('Enter a worker Ollama RAM minimum'),'invalid floor rejected');assert.equal(calls.filter(x=>x==='harnessAgentCreate').length,before);
 type('New agent minimum worker free RAM (MiB)','4096');const oldName=field('New agent name');btn('Add agent').click();await until(()=>h.agents().some(x=>x.name==='Guarded employee'),'actual created agent');await until(()=>field('New agent name')&&field('New agent name')!==oldName&&field('New agent name').value==='','fresh rendered draft');
 const employee=h.agents().find(x=>x.name==='Guarded employee');assert.equal(employee.provider.minFreeMiB,4096);assert.equal(employee.provider.worker,workerId);assert.match(employee.providerLabel,/4096 MiB worker-reported/);
 await until(()=>field('New agent minimum worker free RAM (MiB)'),'new draft field');
 type('New agent name','Pinned draft');type('New agent model','fixture:1b');type('New agent minimum worker free RAM (MiB)','4096');
 W.revoke(workerId);await refresh();document.getElementById('command-open').click();
 await until(()=>field('New agent runs on')?.textContent.includes('Previously selected worker (unavailable)'),'stale pinned target retained');
 assert.equal(field('New agent runs on').value,workerId);assert.equal(field('New agent minimum worker free RAM (MiB)').value,'4096');
 const n=calls.filter(x=>x==='harnessAgentCreate').length;btn('Add agent').click();await until(()=>document.body.textContent.includes('selected worker is no longer enrolled'),'unavailable pinned draft refused');assert.equal(calls.filter(x=>x==='harnessAgentCreate').length,n);assert(!h.agents().some(x=>x.name==='Pinned draft'));
 choose('New agent runs on','any');await until(()=>field('New agent runs on')?.value==='any'&&!field('New agent runs on').textContent.includes('Previously selected worker'),'explicit any-worker route');btn('Add agent').click();await until(()=>h.agents().some(x=>x.name==='Pinned draft'),'explicit any-worker saved');const newAgent=h.agents().find(x=>x.name==='Pinned draft');assert.equal(newAgent.provider.worker,null);assert.equal(newAgent.provider.minFreeMiB,4096);
 assert.equal(h.get('SELECT COUNT(*) n FROM worker_jobs').n,0);assert.equal(hub.worlds.get(a.id).runner.paused,true);assert.equal(W.server,null);
 hub.close(a.id);const restored=hub.open(a.id,a.root,{paused:true}).harness;
 assert.equal(restored.agent(employee.id).provider.minFreeMiB,4096);assert.equal(restored.workers.server,null);
});
