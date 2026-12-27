import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {fixture,SELECT,flush} from './broadcast-twitch-wire-fixture.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
async function connect(f){
 const start=await f.a.broadcastTwitchBegin(SELECT);
 f.advance(5000);await f.a.broadcastTwitchPoll(start.ticket);f.advance(5000);await f.a.broadcastTwitchPoll(start.ticket);await flush();f.sockets[0].emit('message',f.welcome(),false);await flush();return start.ticket;
}
test('actual Station physical CRT exact native review then manual display; literal rows, blur, route, expiry, lost cancellation',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let f,yes=false,hold=null,lose=false,heldShow=null,spoof=false;const native=[];
 const privateGuard=createBroadcastConsentGuard({scope:()=>f.scope(),blocked:()=>false});
 const privateDialog={showMessageBox(owner,opts){assert.equal(owner,f.scope().owner);native.push(opts);if(hold)return new Promise(r=>hold.resolve=r);return Promise.resolve({response:yes?1:0});}};
 f=fixture({confirmBroadcaster:async()=>true,deps:{privateGuard,privateDialog}});t.after(()=>f.manager.clear());
 const ticket=await connect(f),calls=[];
 const call=async(name,...args)=>{
  calls.push({name,args});
  if(name==='summary')return {worldId:'default',worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:false};
  if(name==='displayGet')return {prefs:{},gpu:{}};
  if(lose&&['broadcastBroadcasterStop','broadcastBroadcasterStopIfRevision','broadcastTwitchStop','broadcastBroadcasterDisplayClear'].includes(name))return new Promise(()=>{});
  if(Object.hasOwn(f.a,name)){const v=await f.a[name](...args);if(name==='broadcastBroadcasterDisplayShow'&&heldShow)return new Promise(r=>heldShow.resolve=()=>r(v));if(name==='broadcastBroadcasterDisplayShow'&&spoof)return {...v,rows:[{text:'INJECTED',receivedAtMs:v.rows[0].receivedAtMs}]};return v;}
  throw Error('Unavailable');
 };
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?private-crt');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),field=x=>panel.querySelector('[aria-label="'+x+'"]'),crt=()=>document.querySelector('[data-private-twitch-crt]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 (await until(()=>btn('Broadcast District'))).click();await until(()=>btn('Refresh connection status'));btn('Refresh connection status').click();await until(()=>!btn('Manage reported session').disabled);btn('Manage reported session').click();await until(()=>!btn('Enable local sample review').disabled);
 btn('Enable local sample review').click();await until(()=>!btn('Refresh local sample').disabled);
 const loadRows=async(mark)=>{
  f.sockets[0].emit('message',f.event('<img src=x onerror=alert(1)> '+mark,'id-'+mark,'987654321'),false);
  f.sockets[0].emit('message',f.event('UNSELECTED '+mark,'other-'+mark,'111'),false);
  btn('Read buffered Twitch messages').click();await until(()=>!btn('Read buffered Twitch messages').disabled);
  btn('Refresh local sample').click();await until(()=>field('Select sample row 1'));
 };
 const chooseLastFirst=()=>{const rows=[...panel.querySelectorAll('[aria-label^="Select sample row "]')],pick=rows.at(-2);pick.checked=true;pick.dispatchEvent(new window.Event('change'));};
 const review=async()=>{btn('Review private CRT snapshot').click();await until(()=>!btn('Display approved private CRT').disabled);assert.equal(crt(),null);};
 const show=async()=>{btn('Display approved private CRT').click();await until(crt);};
 await loadRows('first');chooseLastFirst();btn('Review private CRT snapshot').click();await until(()=>panel.textContent.includes('Private CRT cancelled.'));
 assert.equal(crt(),null);assert.equal(native[0].defaultId,0);assert.equal(native[0].cancelId,0);assert.doesNotMatch(native[0].detail,/UNSELECTED|987654321/);
 const before=f.http.calls.length;yes=true;await review();assert.equal(calls.filter(x=>x.name==='broadcastBroadcasterDisplayShow').length,0);
 await show();assert.match(crt().textContent,/<img src=x onerror=alert\(1\)> first/);assert.equal(crt().querySelector('img'),null);assert.doesNotMatch(crt().textContent,/UNSELECTED|987654321/);assert.equal(f.http.calls.length,before);
 assert.deepEqual(calls.find(x=>x.name==='broadcastBroadcasterDisplayReview').args,[ticket,{revision:f.a.broadcastBroadcasterView(ticket).revision,indices:[1]}]);
 window.dispatchEvent(new window.Event('blur'));assert.equal(crt(),null);window.dispatchEvent(new window.Event('focus'));assert.equal(crt(),null);
 await review();await show();document.getElementById('map-toggle').click();assert.equal(crt(),null);document.getElementById('map-toggle').click();assert.equal(crt(),null);
 // Fresh explicit display after route, then clear before another sample.
 await review();await show();btn('Clear private CRT display').click();assert.equal(crt(),null);
 await loadRows('second');chooseLastFirst();await review();spoof=true;btn('Display approved private CRT').click();await until(()=>panel.textContent.includes('Sample unavailable or changed.'));assert.equal(crt(),null);spoof=false;
 await loadRows('held');chooseLastFirst();await review();heldShow={};btn('Display approved private CRT').click();await until(()=>heldShow.resolve);
 window.dispatchEvent(new window.Event('blur'));heldShow.resolve();await flush();assert.equal(crt(),null);window.dispatchEvent(new window.Event('focus'));heldShow=null;
 // New review after a fresh manual sample, then all cancellation IPC lost
 // during native modal and detached provider pane. No second display click.
 await loadRows('third');chooseLastFirst();hold={};btn('Review private CRT snapshot').click();await until(()=>hold.resolve);
 const old=btn('Display approved private CRT'),sent=calls.filter(x=>x.name==='broadcastBroadcasterDisplayShow').length;
 lose=true;btn('YouTube').click();hold.resolve({response:1});await flush();await flush();old.click();await flush();
 assert.equal(crt(),null);assert.equal(calls.filter(x=>x.name==='broadcastBroadcasterDisplayShow').length,sent);
 f.manager.clear();
});
test('backend rejects stale/foreign/extra text selection and handoff late yes',async t=>{
 let f,release,dialogs=0;const privateGuard=createBroadcastConsentGuard({scope:()=>f.scope(),blocked:()=>false});
 const privateDialog={showMessageBox(){dialogs++;return new Promise(r=>release=r);}};
 f=fixture({confirmBroadcaster:async()=>true,deps:{privateGuard,privateDialog}});t.after(()=>f.manager.clear());
 const ticket=await connect(f);await f.a.broadcastBroadcasterBegin(ticket);f.sockets[0].emit('message',f.event('selected','id','111'),false);f.a.broadcastTwitchDrain(ticket);
 const v=f.a.broadcastBroadcasterView(ticket);
 for(const bad of [{revision:v.revision,indices:[2]},{revision:'stale',indices:[1]},{revision:v.revision,indices:[1],text:'forged'}])await assert.rejects(f.a.broadcastBroadcasterDisplayReview(ticket,bad));
 assert.equal(dialogs,0);const p=f.a.broadcastBroadcasterDisplayReview(ticket,{revision:v.revision,indices:[1]});await flush();assert.equal(dialogs,1);
 f.sockets[0].emit('message',f.reconnect(),false);f.sockets[1].emit('message',f.welcome('socket-B'),false);await flush();release({response:1});assert.equal((await p).status,'cancelled');
});

test('actual receipt lease expires from original elapsed age; local CRT timer and hidden route clear without provider calls',async t=>{
 let f;const guard=createBroadcastConsentGuard({scope:()=>f.scope(),blocked:()=>false});
 f=fixture({confirmBroadcaster:async()=>true,deps:{privateGuard:guard,privateDialog:{showMessageBox:async()=>({response:1})}}});t.after(()=>f.manager.clear());
 const ticket=await connect(f);await f.a.broadcastBroadcasterBegin(ticket);f.sockets[0].emit('message',f.event('selected','id','111'),false);f.a.broadcastTwitchDrain(ticket);
 const sample=f.a.broadcastBroadcasterView(ticket),approve=await f.a.broadcastBroadcasterDisplayReview(ticket,{revision:sample.revision,indices:[1]});
 assert.equal(approve.status,'approved-awaiting-display');const displayed=f.a.broadcastBroadcasterDisplayShow(ticket,approve.receipt);
 assert.equal(f.a.broadcastBroadcasterDisplayObserve(ticket,displayed.lease).current,true);
 assert.throws(()=>f.a.broadcastBroadcasterDisplayShow(ticket,approve.receipt));
 f.advanceElapsed(31000);assert.equal(f.a.broadcastBroadcasterDisplayObserve(ticket,displayed.lease).current,false);
 keepGlobals(t,'window','document');const {window}=parseHTML('<html><body><div><svg id="map"></svg></div></body></html>');Object.assign(globalThis,{window,document:window.document});
 const {createTwitchMapSnapshot}=await import('../src/ui/twitch-map-snapshot.mjs');
 const map=createTwitchMapSnapshot({picture:document.getElementById('map'),route:()=> 'scope'}),panel=map.mount(()=>true),epoch=panel.capture();
 assert.ok(panel.show([{text:'literal',receivedAtMs:0}],20,epoch,()=>true));
 await new Promise(r=>setTimeout(r,40));assert.equal(document.querySelector('[data-private-twitch-crt]'),null);
});
test('actual Station Stop All removes physical CRT before held acknowledgement, world refresh never revives it',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let f,world='default',paused=false,update,release;const guard=createBroadcastConsentGuard({scope:()=>f.scope(),blocked:()=>false});
 f=fixture({confirmBroadcaster:async()=>true,deps:{privateGuard:guard,privateDialog:{showMessageBox:async()=>({response:1})}}});t.after(()=>f.manager.clear());
 await connect(f);
 const call=async(name,...args)=>{
  if(name==='summary')return {worldId:world,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='displayGet')return {prefs:{},gpu:{}};
  if(name==='pause')return new Promise(r=>release=()=>{paused=args[0];f.manager.clear();r(true);});
  if(Object.hasOwn(f.a,name))return f.a[name](...args);throw Error('Unavailable');
 };
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?private-crt-stop');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),field=x=>panel.querySelector('[aria-label="'+x+'"]'),crt=()=>document.querySelector('[data-private-twitch-crt]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 (await until(()=>btn('Broadcast District'))).click();await until(()=>btn('Refresh connection status'));btn('Refresh connection status').click();await until(()=>!btn('Manage reported session').disabled);btn('Manage reported session').click();await until(()=>!btn('Enable local sample review').disabled);
 btn('Enable local sample review').click();await until(()=>!btn('Refresh local sample').disabled);
 f.sockets[0].emit('message',f.event('private selected','id','111'),false);btn('Read buffered Twitch messages').click();await until(()=>!btn('Read buffered Twitch messages').disabled);
 btn('Refresh local sample').click();await until(()=>field('Select sample row 1'));field('Select sample row 1').checked=true;field('Select sample row 1').dispatchEvent(new window.Event('change'));
 btn('Review private CRT snapshot').click();await until(()=>!btn('Display approved private CRT').disabled);btn('Display approved private CRT').click();await until(crt);
 document.getElementById('stop').click();assert.equal(crt(),null);await until(()=>release);release();await until(()=>paused);
 world='other';f.change({worldId:world});await update();assert.equal(crt(),null);
});
