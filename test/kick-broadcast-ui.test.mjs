import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
const first='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',second='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeef';
const view=(state,ticket,extra={})=>({state,ticket,busy:false,queuedEvents:['awaiting-delivery','receiving'].includes(state)?null:0,gap:false,reason:null,localListenerOpen:['prepared','awaiting-delivery','receiving'].includes(state),localCleanupPending:false,remoteCleanupPending:false,cleanupPending:false,cleanupFailed:false,...extra});
test('Kick panel does not adopt reported sessions or duplicate Stop for late Begin/Subscribe cleanup-pending acknowledgement',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let releaseBegin,releaseSubscribe,beginCount=0,reported=null;
 const calls=[];
 const call=async(name,...args)=>{
   calls.push({name,args});
   if(name==='summary')return {worldId:'default',worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
   if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
   if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
   if(name==='broadcastKickStatus')return reported??view('idle',null);
   if(name==='broadcastKickBegin'){
     beginCount++;if(beginCount===1)return new Promise(r=>releaseBegin=r);
     return view('prepared',second);
   }
   if(name==='broadcastKickSubscribe'){assert.deepEqual(args,[second]);return new Promise(r=>releaseSubscribe=r);}
   if(name==='broadcastKickStop'){return view('cleanup-pending',args[0],{cleanupPending:true,remoteCleanupPending:true});}
   throw Error('Unavailable fixture action');
 };
 window.mall={call,scopedCall:async(_world,name,...args)=>call(name,...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?kick-panel-late-stop');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
 const until=async fn=>{for(let i=0;i<250;i++){if(fn())return;await new Promise(r=>setTimeout(r,4));}assert.fail(panel.textContent);};
 const open=async()=>{btn('Kick').click();await until(()=>field('Kick read-only panel'));};
 const fill=()=>{for(const [label,value] of [['Kick broadcaster numeric ID','42'],['Kick channel slug','fixture'],['Kick local route ID','relay-1']]){const el=field(label);el.value=value;el.dispatchEvent(new window.Event('input'));}
   const c=field('Request read-only Kick preparation');c.checked=true;c.dispatchEvent(new window.Event('change'));};
 const stops=()=>calls.filter(c=>c.name==='broadcastKickStop').map(c=>c.args[0]);
 await until(()=>btn('Broadcast District'));btn('Broadcast District').click();await until(()=>btn('Kick'));await open();
 // Reporting alone does not grant ownership; detaching an observed session
 // cannot stop another panel's ticket.
 reported=view('prepared',first);btn('Refresh Kick status').click();await until(()=>panel.textContent.includes('Reported session only'));
 assert.equal(btn('Confirm forwarding and subscribe').disabled,true);btn('Twitch').click();assert.deepEqual(stops(),[]);
 reported=null;await open();fill();btn('Prepare Kick relay').click();await until(()=>releaseBegin);
 btn('Twitch').click();releaseBegin(view('prepared',first));await until(()=>stops().length===1);
 await new Promise(r=>setTimeout(r,20));assert.deepEqual(stops(),[first]);
 await open();fill();btn('Prepare Kick relay').click();await until(()=>btn('Confirm forwarding and subscribe')&&!btn('Confirm forwarding and subscribe').disabled);
 btn('Confirm forwarding and subscribe').click();await until(()=>releaseSubscribe);
 btn('Twitch').click();await until(()=>stops().length===2);releaseSubscribe(view('awaiting-delivery',second));
 await new Promise(r=>setTimeout(r,25));assert.deepEqual(stops(),[first,second]);
 assert.equal(panel.textContent.includes('verified signed delivery'),false);
});
