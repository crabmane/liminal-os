import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {fixture,SELECT,flush} from './broadcast-twitch-wire-fixture.mjs';
async function connect(f){
 const start=await f.a.broadcastTwitchBegin(SELECT);
 f.advance(5000);await f.a.broadcastTwitchPoll(start.ticket);f.advance(5000);await f.a.broadcastTwitchPoll(start.ticket);await flush();
 f.sockets[0].emit('message',f.welcome(),false);await flush();assert.equal(f.a.broadcastTwitchStatus().state,'receiving');return start.ticket;
}
test('actual Station UI prepares native-approved selected drained literal sample and clears on new drain/handoff/detach',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let approve=false,confirms=0;
 const f=fixture({confirmBroadcaster:async()=>{confirms++;return approve;}});f.change({worldId:'world-one'});t.after(()=>f.manager.clear());
 const ticket=await connect(f),calls=[];
 const call=async(name,...args)=>{
   calls.push({name,args});
   if(name==='summary')return {worldId:'world-one',worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
   if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
   if(name==='cinematicGet')return {opening:false,openingSeen:true,tutorial:false,tutorialChapter:0,tutorialCompleted:false,shortened:true};
   if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
   if(Object.hasOwn(f.a,name))return f.a[name](...args);
   throw Error('Unavailable '+name);
 };
 window.mall={call,scopedCall:(id,...args)=>{assert.equal(id,'world-one');return call(...args);},onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?broadcaster-station');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const root=()=>field('Local Twitch sample review');
 (await until(()=>btn('Broadcast District'))).click();await until(root);
 assert.equal(btn('Enable local sample review').disabled,true);
 btn('Refresh connection status').click();await until(()=>!btn('Manage reported session').disabled);btn('Manage reported session').click();await until(()=>!btn('Enable local sample review').disabled);
 f.sockets[0].emit('message',f.event('before enable?','prior','987654321'),false);btn('Read buffered Twitch messages').click();await until(()=>!btn('Read buffered Twitch messages').disabled);
 btn('Enable local sample review').click();await until(()=>!btn('Enable local sample review').disabled);assert.equal(confirms,1);assert.equal(f.a.broadcastBroadcasterView(ticket).enabled,false);
 approve=true;btn('Enable local sample review').click();await until(()=>root().textContent.includes('0 retained rows'));assert.equal(confirms,2);assert.doesNotMatch(root().textContent,/before enable/);
 const raw=['<img src=x onerror=alert(1)> question?','Suggestion: add a room','Suggestion: add a room','not selected'];
 raw.forEach((x,i)=>f.sockets[0].emit('message',f.event(x,'after-'+i,'987654321'),false));
 assert.equal(f.a.broadcastBroadcasterView(ticket).rows.length,0);
 btn('Read buffered Twitch messages').click();await until(()=>!btn('Read buffered Twitch messages').disabled);
 btn('Refresh local sample').click();await until(()=>field('Select sample row 4'));
 assert.doesNotMatch(root().textContent,/987654321|before enable/);
 for(let i=1;i<=3;i++){const e=field('Select sample row '+i);e.checked=true;e.dispatchEvent(new window.Event('change'));}
 const before=f.http.calls.length,old=f.a.broadcastBroadcasterView(ticket).revision;
 btn('Prepare selected local review').click();await until(()=>field('Untrusted local draft input'));
 assert.match(root().textContent,/3 selected rows/);assert.match(root().textContent,/2 selected row\(s\) — Suggestion: add a room/);assert.equal(root().querySelector('img'),null);assert.doesNotMatch(field('Local extractive Twitch report').textContent,/not selected/);
 const prepared=calls.find(x=>x.name==='broadcastBroadcasterPrepare');assert.deepEqual(prepared.args,[ticket,{revision:old,indices:[1,2,3]}]);assert.equal(f.http.calls.length,before);
 f.sockets[0].emit('message',f.event('new?','new','987654321'),false);btn('Read buffered Twitch messages').click();await until(()=>!field('Untrusted local draft input'));
 assert.throws(()=>f.a.broadcastBroadcasterPrepare(ticket,{revision:old,indices:[1]}));
 btn('Refresh local sample').click();await until(()=>field('Select sample row 5'));
 f.sockets[0].emit('message',f.reconnect(),false);f.sockets[1].emit('message',f.welcome('socket-B'),false);await flush();
 await until(()=>!field('Select sample row 1'));assert.equal(f.a.broadcastBroadcasterView(ticket).enabled,false);
 btn('YouTube').click();assert.equal(field('Local Twitch sample review'),null);await until(()=>f.a.broadcastTwitchStatus().state==='stopped');
});
test('native consent late scope replacement and immutable revision/selection refusal',async t=>{
 let release;const f=fixture({confirmBroadcaster:()=>new Promise(r=>{release=r;})});t.after(()=>f.manager.clear());const ticket=await connect(f);
 const pending=f.a.broadcastBroadcasterBegin(ticket);await flush();f.change({instance:{}});release(true);assert.equal((await pending).enabled,false);
 const g=fixture({confirmBroadcaster:async()=>true});t.after(()=>g.manager.clear());const t2=await connect(g);
 await g.a.broadcastBroadcasterBegin(t2);g.sockets[0].emit('message',g.event('question?','sample','111'),false);g.a.broadcastTwitchDrain(t2);
 const v=g.a.broadcastBroadcasterView(t2);assert.equal(v.rows.length,1);
 for(const bad of [{revision:v.revision,indices:[1,1]},{revision:v.revision,indices:[2]},{revision:v.revision,indices:[1],text:'fake'},{revision:'stale',indices:[1]}])assert.throws(()=>g.a.broadcastBroadcasterPrepare(t2,bad));
 assert.equal(g.a.broadcastBroadcasterClear(t2).rows.length,0);assert.throws(()=>g.a.broadcastBroadcasterPrepare(t2,{revision:v.revision,indices:[1]}));
 assert.equal(g.a.broadcastBroadcasterStop(t2).status,'stopped');assert.equal(g.a.broadcastBroadcasterView(t2).enabled,false);
});
test('actual receipt monotonic age, not manual drain time: frozen wall, pre-aged queue, private timer and stale timer generation',async t=>{
 const f=fixture({confirmBroadcaster:async()=>true});t.after(()=>f.manager.clear());const ticket=await connect(f);
 await f.a.broadcastBroadcasterBegin(ticket);
 f.sockets[0].emit('message',f.event('receipt?','receipt','111'),false);f.a.broadcastTwitchDrain(ticket);
 const v=f.a.broadcastBroadcasterView(ticket);assert.equal(v.rows.length,1);
 assert.deepEqual(Object.keys(v.rows[0]).sort(),['receivedAtMs','text']);
 const expiry=[...f.timers.values()].find(x=>x.ms===900000);assert.ok(expiry);
 // Same wall time, elapsed age beyond the bound; no provider or UI accesses
 // are needed for the independent local timer to wipe the private sample.
 f.advanceElapsed(960000);expiry.fn();assert.equal(f.a.broadcastBroadcasterObserve(ticket,v.revision).enabled,false);
 assert.equal(f.a.broadcastBroadcasterView(ticket).rows.length,0);assert.throws(()=>f.a.broadcastBroadcasterPrepare(ticket,{revision:v.revision,indices:[1]}));
 const g=fixture({confirmBroadcaster:async()=>true});t.after(()=>g.manager.clear());const gt=await connect(g);
 g.sockets[0].emit('message',g.event('pre-aged?','old','111'),false);g.advanceElapsed(960000);
 await g.a.broadcastBroadcasterBegin(gt);const normal=g.a.broadcastTwitchDrain(gt);assert.equal(normal.events[0].text,'pre-aged?');
 assert.deepEqual(g.a.broadcastBroadcasterView(gt).rows,[]);
 const h=fixture({confirmBroadcaster:async()=>true});t.after(()=>h.manager.clear());const ht=await connect(h);
 await h.a.broadcastBroadcasterBegin(ht);h.sockets[0].emit('message',h.event('old sample?','old-sample','111'),false);h.a.broadcastTwitchDrain(ht);
 const stale=[...h.timers.values()].find(x=>x.ms===900000);assert.ok(stale);
 h.a.broadcastBroadcasterStop(ht);await h.a.broadcastBroadcasterBegin(ht);h.sockets[0].emit('message',h.event('new sample?','new-sample','111'),false);h.a.broadcastTwitchDrain(ht);
 stale.fn();assert.equal(h.a.broadcastBroadcasterView(ht).rows[0].text,'new sample?');
 h.advanceElapsed(960000);const old=h.a.broadcastBroadcasterView(ht);assert.equal(old.enabled,false);
});
