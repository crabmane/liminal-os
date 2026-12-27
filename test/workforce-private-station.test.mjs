import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {createWorkforcePrivateNative} from '../src/desktop/workforce-private-native.js';
import {createBroadcastConsentGuard} from '../src/desktop/broadcast-consent-guard.js';
import {tempDir} from './tempdir.js';
test('actual Station HR exact native review, separate listener and copy, lost cleanup IPC late approval cannot dispatch',{skip:process.env.LIMINAL_TEST_LOOPBACK!=='1'},async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const world={id:'A',root:tempDir('liminal-workforce-private-ui-'),paused:true},owner={},instance={};
 const hub=new HarnessHub(),api=hub.actions(()=>world);const a=api.harnessAgentCreate({name:'PRIVATE_EMPLOYEE',profession:'Engineer',provider:{kind:'scripted'}});
 const p=api.harnessProjectCreate({name:'PRIVATE_PROJECT'});api.harnessTaskCreate({agentId:a.id,projectId:p.id,title:'PRIVATE_TITLE',goal:'PRIVATE_GOAL'});
 // Persisted task fixture; opened runner remains paused so no scripted execution.
 world.paused=false;
 let release,hold=false,allow=true,loseStop=false,copied=null,reviewOptions=null,copyOptions=null,dispatches=0,stops=0;
 const scope=()=>({organizationId:'org',worldId:world.id,owner,instance});
 const guard=createBroadcastConsentGuard({scope,blocked:()=>world.paused});
 const manager=createWorkforcePrivateNative({current:()=>{const c=hub.workforceScope();return c&&!world.paused?{...scope(),scope:c.scope,harness:c.h}:null;},
 confirm:async(o,options)=>(await guard.dialog('advisory',async actual=>{assert.equal(o,actual);reviewOptions=options;if(hold)return new Promise(r=>release=r);return {response:allow?1:0};}))?.response===1,
 reveal:async(o,options)=>(await guard.dialog('advisory',actual=>{assert.equal(o,actual);copyOptions=options;return {response:1};}))?.response===1,
 copy:url=>{copied=url;}});
 t.after(()=>{manager.clear();hub.closeAll();});
 const actions={...api,workforcePrivateReview:manager.review,workforcePrivateDispatch:id=>{dispatches++;return manager.dispatch(id);},workforcePrivateCopy:manager.copyUrl,
 workforcePrivateStatus:manager.statusFor,
 workforcePrivateStop:id=>{stops++;if(loseStop)throw Error('lost stop IPC');return manager.stop(id);}};
 window.mall={call:async(name,...args)=>{if(name==='summary')return {worldId:world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:world.paused};return actions[name](...args);},scopedCall:async(s,name,...args)=>{assert.equal(s,world.id);return window.mall.call(name,...args);},onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?workforce-private-actual');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),click=label=>{const b=btn(label);assert.ok(b&&!b.disabled,label);b.click();};
 const until=async(pred,msg)=>{for(let i=0;i<400;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}assert.fail(msg+' '+panel.textContent);};
 async function open(){
  await until(()=>document.querySelector('[data-district="residential"]'),'map');
  document.querySelector('#district-strip [data-district="residential"]').click();click('HR Department');
  await until(()=>btn('Review workforce workload'),'HR');click('Review workforce workload');
  await until(()=>btn('Read workload snapshot'),'choices');click('Read workload snapshot');
  await until(()=>btn('Review one private Godot read'),'actual report');
 }
 await open();allow=false;click('Review one private Godot read');await until(()=>panel.textContent.includes('Private review cancelled'),'denied');
 assert.equal(dispatches,0);assert.equal(copied,null);assert.equal(reviewOptions.defaultId,0);assert.equal(reviewOptions.cancelId,0);assert.doesNotMatch(reviewOptions.detail,/PRIVATE|[a-f0-9]{8}-/);
 allow=true;click('Review one private Godot read');await until(()=>panel.textContent.includes('Approved, not listening'),'approved');assert.equal(dispatches,0);assert.equal(copied,null);
 click('Start one-time local listener');await until(()=>panel.textContent.includes('Local listener prepared'),'bound');assert.equal(dispatches,1);assert.equal(copied,null);
 click('Copy one-time URL in native dialog');await until(()=>panel.textContent.includes('Native copy confirmed'),'copied');assert.equal(copyOptions.defaultId,0);assert.equal(copyOptions.cancelId,0);assert.match(copied,/^http:\/\/127\.0\.0\.1:/);assert.doesNotMatch(panel.textContent,/private-workforce\/|127\.0\.0\.1:/);
 const u=new URL(copied),response=await new Promise((resolve,reject)=>{let out='';const s=net.createConnection({host:'127.0.0.1',port:Number(u.port)},()=>s.write('GET '+u.pathname+' HTTP/1.1\r\nHost: '+u.host+'\r\nAccept: application/json\r\nConnection: close\r\n\r\n'));s.on('data',b=>out+=b.toString());s.on('error',reject);s.on('end',()=>resolve(out));});
 assert.match(response,/HTTP\/1.1 200 OK/);assert.equal(JSON.parse(response.split('\r\n\r\n')[1]).tasks.queued,1);assert.doesNotMatch(response,/PRIVATE/);
 await until(()=>!manager.observe().cleanupPending,'close');click('Check local handoff status');await until(()=>panel.textContent.includes('listener closure observed'),'consumed');
 hold=true;loseStop=true;click('Review one private Godot read');await until(()=>release,'pending review');
 document.getElementById('desktop-open').click();await until(()=>panel.textContent.includes('Station desktop'),'detach');
 release({response:1});await until(()=>stops>=2,'late cleanup attempts lost');
 assert.equal(dispatches,1);assert.equal(manager.observe().state,'approved-awaiting-dispatch');assert.equal(panel.textContent.includes('Start one-time local listener'),false);
 manager.clear();assert.deepEqual(manager.observeCleanup(),{active:false,pending:false,failed:false});
});
