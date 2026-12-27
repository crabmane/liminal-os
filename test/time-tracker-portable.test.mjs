import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {validatePortableTimeTracker,formatPortableTimeTrackerDuration} from '../src/ui/time-tracker-panel.mjs';
const require=createRequire(import.meta.url);
const {HarnessHub}=require('../src/harness/desktop');
const {KEY}=require('../src/harness/time-tracker');
const {tempDir}=require('./tempdir');
const display=require('../src/core/display');
const until=async(ok,msg)=>{for(let i=0;i<400;i++){const v=ok();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(msg);};

test('canonical portable duration shared exact vectors and malformed refusal',()=>{
 const rows=JSON.parse(fs.readFileSync(new URL('./fixtures/time-tracker-duration.json',import.meta.url),'utf8'));
 for(const row of rows)assert.equal(formatPortableTimeTrackerDuration(row.text),row.summary);
 for(const body of [rows[0].text.replace('"recordedWallMs":0','"recordedWallMs":1'),rows[1].text.replace('12345','86400001'),rows[3].text.replace('8640000000','8640000001'),rows[1].text+'\n',rows[1].text.replace('12345','1.2345e4'),null])assert.throws(()=>formatPortableTimeTrackerDuration(body),/unavailable/);
});

test('actual authoritative SQLite history report excludes current timer, IDs and individual data, and rejects stale/foreign scopes',t=>{
 let world={id:'PRIVATE-WORLD',root:tempDir('time-report-'),paused:true},now=Date.UTC(2026,11,25,12);
 const hub=new HarnessHub(),api=hub.actions(()=>world);t.after(()=>hub.closeAll());
 assert.throws(()=>api.harnessTimeTrackerPortable(world.id,'00000000-0000-0000-0000-000000000000',null),/scope changed/);
 const h=hub.open(world.id,world.root,{paused:true}).harness;h.now=()=>now;
 const p=api.harnessProjectCreate({name:'PRIVATE PROJECT'});
 const view=()=>api.harnessTimeTracker(),op=input=>{const v=view();return api.harnessTimeTrackerChange(v.worldId,v.scope,{...input,expectedRevision:v.revision});};
 const empty=view();assert.deepEqual(JSON.parse(api.harnessTimeTrackerPortable(empty.worldId,empty.scope,empty.revision).body).counts,{total:0,stopped:0,interrupted:0});
 let r=op({op:'start',projectId:p.id});now+=12345;op({op:'stop',id:r.active.id});
 r=op({op:'start',projectId:p.id});now+=400;op({op:'interrupt',id:r.active.id});
 r=op({op:'start',projectId:p.id});now+=95000;
 const v=view(),before=h.get('SELECT value FROM settings WHERE key=?',KEY).value;
 // Historical preview does not measure, project-choice read, or reveal active sample.
 h.now=()=>{throw Error('clock must not be sampled for historical report');};
 const reply=api.harnessTimeTrackerPortable(v.worldId,v.scope,v.revision);
 const expected={format:'liminal-time-tracker-history/1',edition:'electron',scope:'selected-world-history',counts:{total:2,stopped:1,interrupted:1},recordedWallMs:12345};
 assert.equal(reply.body,JSON.stringify(expected));assert.equal(validatePortableTimeTracker(reply.body),reply.body);
 assert.equal(h.get('SELECT value FROM settings WHERE key=?',KEY).value,before);
 for(const sentinel of [p.id,p.name,world.id,v.revision,r.active.id,'startedAt','elapsedMs','active','PRIVATE'])assert.equal(reply.body.includes(sentinel),false);
 assert.throws(()=>api.harnessTimeTrackerPortable(v.worldId,v.scope,empty.revision),/changed/);
 assert.throws(()=>api.harnessTimeTrackerPortable(v.worldId,v.scope,{revision:v.revision}),/Invalid/);
 assert.throws(()=>api.harnessTimeTrackerPortable(v.worldId,v.scope,v.revision,'extra'),/explicit/);
 for(const invalid of [reply.body+'\n', ' '+reply.body,reply.body.replace('"total":2','"total":02'),reply.body.replace('"total":2','"total":3'),reply.body.replace('"recordedWallMs":12345','"recordedWallMs":86400001'),reply.body.replace('"total":2','"total":2,"name":"PRIVATE"')])assert.throws(()=>validatePortableTimeTracker(invalid),/unavailable/);
 world={id:'other',root:tempDir('time-other-'),paused:true};api.harnessState();
 assert.throws(()=>api.harnessTimeTrackerPortable(v.worldId,v.scope,v.revision),/scope changed/);
 assert.throws(()=>api.harnessTimeTrackerPortable(world.id,v.scope,v.revision),/scope changed/);
});

test('actual Station explicit preview, no automatic clipboard, old preview scrubbed on change and held world reply discarded',async t=>{
 keepGlobals(t,'window','document');
 const a={id:'history-a',root:tempDir('time-preview-a-'),paused:true},b={id:'history-b',root:tempDir('time-preview-b-'),paused:true};
 let active=a,now=Date.UTC(2026,11,25,12),held=null,passive,previewCalls=0;
 const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());
 const h=hub.open(a.id,a.root,{paused:true}).harness;h.now=()=>now;
 let v=api.harnessTimeTracker();v=api.harnessTimeTrackerChange(v.worldId,v.scope,{op:'start',projectId:null,expectedRevision:v.revision});
 now+=12000;api.harnessTimeTrackerChange(v.worldId,v.scope,{op:'stop',id:v.active.id,expectedRevision:v.revision});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});
 const call=async(name,...args)=>{
   if(name==='summary')return {worldId:active.id,worldLabel:active.id,projects:[],receipts:[],jobs:[],paused:true,events:[]};
   if(name==='displayGet')return {prefs:display.normalize(),gpu:{drawing:true}};
   if(name==='harnessTimeTrackerPortable'){
     previewCalls++;const result=api[name](...args);if(held){const wait=held;held=null;wait.enter();await wait.promise;}return result;
   }
   if(Object.hasOwn(api,name))return api[name](...args);
   throw Error('unexpected call '+name);
 };
 window.mall={call,scopedCall:async(scope,name,...args)=>{if(scope!==active.id)throw Error('World changed.');return call(name,...args);},onUpdate:fn=>{passive=fn;},onHarness:()=>{}};
 await import('../src/ui/app.mjs?portable-time-station');
 const panel=document.getElementById('panel'),btn=s=>[...panel.querySelectorAll('button')].find(x=>x.textContent===s);
 btn('Time Tracker').click();await until(()=>panel.querySelector('.local-time-tracker'),'open tracker');
 const textarea=panel.querySelector('[aria-label="Historical counts JSON to manually copy"]');
 assert.equal(previewCalls,0);assert.equal(textarea.value,'');assert.equal(textarea.hasAttribute('readonly'),true);
 btn('Preview historical counts for Godot').click();await until(()=>textarea.value.includes('"recordedWallMs":12000'),'explicit preview');
 assert.equal(previewCalls,1);
 assert.match(panel.textContent,/nothing copied automatically/);
 assert.match(panel.textContent,/Aggregate recorded wall-clock duration: 12000 ms \(0:00:12\.000\)/);
 assert.match(panel.textContent,/Average per stopped record \(rounded down to whole ms\): 12000 ms \(0:00:12\.000\)/);
 btn('Refresh elapsed / reload').click();
 await until(()=>panel.textContent.includes('Time Tracker refreshed.'),'refresh');
 assert.equal(textarea.value,'');assert.doesNotMatch(panel.textContent,/Average per stopped record/);
 const old=api.harnessTimeTracker();api.harnessTimeTrackerChange(old.worldId,old.scope,{op:'start',projectId:null,expectedRevision:old.revision});
 btn('Preview historical counts for Godot').click();await until(()=>panel.textContent.includes('changed. Reload'),'stale report refused');
 assert.equal(textarea.value,'');
 btn('Refresh elapsed / reload').click();await until(()=>panel.textContent.includes('Time Tracker refreshed.'),'fresh timer view');
 let release,entered;const enteredPromise=new Promise(r=>entered=r);
 held={enter:entered,promise:new Promise(r=>release=r)};
 const oldButton=btn('Preview historical counts for Godot'),oldPanel=panel.querySelector('.local-time-tracker');
 oldButton.click();await enteredPromise;
 active=b;
 try{await passive();assert.equal(panel.querySelector('.local-time-tracker'),null);assert.equal(textarea.value,'');assert.equal(oldPanel.textContent,'');
   oldButton.click();assert.equal(previewCalls,3);
 }finally{release();}
 await new Promise(r=>setImmediate(r));assert.equal(textarea.value,'');assert.equal(oldPanel.textContent,'');
 assert.equal(api.harnessTimeTracker().history.length,0);
});
