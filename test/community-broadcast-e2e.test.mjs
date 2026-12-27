import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {fixture,SELECT,CODE,flush,safe} from './broadcast-twitch-wire-fixture.mjs';
const require=createRequire(import.meta.url);
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createCommunityNativeConsent}=require('../src/desktop/community-native-consent');
const {HarnessHub}=require('../src/harness/desktop');
// Provider identifiers are opaque private data, not public proposal IDs. Use
// valid, distinct sentinels that cannot be mistaken for an allowed UUID or
// a safe integer deadline. Preserve the same-author cooldown fixture.
const PRIVATE_AUTHOR='9876543210123456789012444';
const PRIVATE_LIGHT_MESSAGE='private-fixture-light-8f36e6c57d';
const PRIVATE_COOLDOWN_MESSAGE='private-fixture-cooldown-4d38a7be19';
const PRIVATE_DANCE_AUTHOR='8765432101234567890123666';
const PRIVATE_DANCE_MESSAGE='private-fixture-dance-6d30fe9c81';
const PRIVATE_REVIEW_FIELDS=[PRIVATE_AUTHOR,PRIVATE_LIGHT_MESSAGE,PRIVATE_COOLDOWN_MESSAGE,PRIVATE_DANCE_AUTHOR,PRIVATE_DANCE_MESSAGE,'!lights','!dance'];
const UUID_V4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function exactPublicFields(value,keys){
 assert.ok(value&&typeof value==='object'&&!Array.isArray(value));
 assert.equal(Object.getPrototypeOf(value),Object.prototype);
 assert.deepEqual(new Set(Reflect.ownKeys(value)),new Set(keys));
 for(const key of keys){
  const d=Object.getOwnPropertyDescriptor(value,key);
  assert.ok(d?.enumerable&&Object.hasOwn(d,'value'),'public projection contains only plain enumerable own data');
 }
}
function assertPublicLightingReview(result,expiresAtMs){
 exactPublicFields(result,['enabled','proposals','cosmetic']);
 assert.ok(Array.isArray(result.proposals));
 assert.deepEqual(Reflect.ownKeys(result.proposals),['0','length'],'exactly one plain proposal collection element');
 const proposal=result.proposals[0];
 exactPublicFields(proposal,['id','effect','expiresAtMs']);
 assert.match(proposal.id,UUID_V4);
 // Only approved public capability fields and exact local expiry may cross
 // this IPC seam. Never scan a short digit fragment across an opaque ID or
 // legitimate timestamp: it can occur there by chance.
 assert.deepEqual(result,{enabled:true,proposals:[{id:proposal.id,effect:'lights-accent',expiresAtMs}],cosmetic:null});
 assert.ok(Number.isSafeInteger(proposal.expiresAtMs));
 const publicJson=JSON.stringify(result);
 for(const sentinel of PRIVATE_REVIEW_FIELDS)assert.equal(publicJson.includes(sentinel),false,'private viewer identifier or command escaped the projection');
 safe(result);
}
test('projection assertion allows legitimate public 444 collisions and refuses injected viewer data',()=>{
 const expiry=1798200040444;
 const allowed={enabled:true,proposals:[{id:'44444444-4444-4444-8444-444444444444',effect:'lights-accent',expiresAtMs:expiry}],cosmetic:null};
 assert.equal(JSON.stringify(allowed).includes('444'),true,'both public fields can legitimately collide with the former substring');
 assert.doesNotThrow(()=>assertPublicLightingReview(allowed,expiry));
 const proposal=allowed.proposals[0];
 for(const leak of [
  {...allowed,authorId:PRIVATE_AUTHOR},
  {...allowed,proposals:[{...proposal,authorId:PRIVATE_AUTHOR}]},
  {...allowed,proposals:[{...proposal,messageId:PRIVATE_LIGHT_MESSAGE}]},
  {...allowed,proposals:[{...proposal,text:'!lights'}]},
  {...allowed,proposals:[{...proposal,id:PRIVATE_AUTHOR}]},
  {...allowed,proposals:[{...proposal,effect:PRIVATE_COOLDOWN_MESSAGE}]},
  {...allowed,proposals:[{...proposal,expiresAtMs:Number(PRIVATE_DANCE_AUTHOR)}]},
  {...allowed,cosmetic:{effect:'lights-accent',expiresAtMs:expiry,viewer:PRIVATE_DANCE_MESSAGE}},
 ]){
  assert.throws(()=>assertPublicLightingReview(leak,expiry),assert.AssertionError);
 }
 const hidden={...proposal};Object.defineProperty(hidden,'authorId',{value:PRIVATE_AUTHOR});
 assert.throws(()=>assertPublicLightingReview({...allowed,proposals:[hidden]},expiry),assert.AssertionError);
});
test('actual Station DOM to Twitch normalized reader to native scoped review; only explicit approved static preview, stale lease never revives',async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let scope,allowNative=false,blocked=false,latePrompt=null,holdObservation=null,observationRelease=null,activeWorld='world-one',update,paused=false;
 const native=[];
 const guard=createBroadcastConsentGuard({scope:()=>scope,blocked:()=>blocked});
 const consent=createCommunityNativeConsent({guard,dialog:{showMessageBox(owner,options){
   native.push({owner,options});return latePrompt?new Promise(r=>latePrompt.resolve=r):Promise.resolve({response:allowNative?1:0});
 }}});
 const f=fixture({deps:{confirmCommunity:consent,canProceed:()=>guard.canProceed('twitch')}});f.change({worldId:activeWorld});scope=f.scope();
 t.after(()=>f.manager.clear());t.mock.method(Date,'now',()=>f.wallNow());
 const calls=[];
 const call=async(name,...args)=>{
   calls.push({name,args});
   if(name==='summary')return {worldId:activeWorld,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused};
   if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
   if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
   if(Object.hasOwn(f.a,name)){
     const result=await f.a[name](...args);safe(result);
     if(name==='broadcastCommunityObserve'&&holdObservation){holdObservation=false;return new Promise(r=>observationRelease=()=>r(result));}
     return result;
   }
   throw Error('Unavailable fixture capability');
 };
 window.mall={call,scopedCall:(world,...args)=>{assert.equal(world,activeWorld);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?community-broadcast-e2e');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const result=fn();if(result)return result;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const check=label=>{const el=field(label);el.checked=true;el.dispatchEvent(new window.Event('change'));};
 (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Local Twitch cosmetic review'));
 assert.equal(btn('Enable local cosmetic review').disabled,true);assert.equal(calls.some(c=>c.name.startsWith('broadcastCommunity')),false);
 for(const [label,value] of [['Public Twitch client ID',SELECT.clientId],['Twitch broadcaster numeric ID',SELECT.broadcasterId],['Twitch read-as numeric user ID',SELECT.readAsUserId]]){const el=field(label);el.value=value;el.dispatchEvent(new window.Event('input'));}
 check('Request read-only Twitch device authorization');btn('Request Twitch device authorization').click();await until(()=>panel.textContent.includes('User code: '+CODE));
 f.advance(5000);btn('Check authorization').click();await until(()=>!btn('Check authorization').disabled);
 f.advance(5000);btn('Check authorization').click();await until(()=>f.sockets.length===1);await until(()=>!btn('Refresh connection status').disabled);
 f.sockets[0].emit('message',f.welcome(),false);await flush();btn('Refresh connection status').click();await until(()=>panel.textContent.includes('Receiving Twitch chat'));
 const ticket=f.a.broadcastTwitchStatus().ticket,preview=()=>field('Contained local cosmetic preview');
 const map=()=>document.querySelector('[data-viewer-map-preview]');
 const apply=()=>btn('Show approved effect on mall map');assert.equal(apply().disabled,true);assert.equal(map(),null);
 // Buffered before enable; even explicit read after enable cannot propose it.
 f.sockets[0].emit('message',f.event('!lights','before','111'),false);
 check('Allow !lights');check('Allow !dance');btn('Enable local cosmetic review').click();
 await until(()=>panel.textContent.includes('authorization cancelled or refused'));
 assert.equal(native.length,1);assert.equal(native[0].owner,scope.owner);assert.equal(native[0].options.defaultId,0);assert.equal(native[0].options.cancelId,0);
 assert.match(native[0].options.detail,/Selected commands: !lights, !dance/);assert.match(native[0].options.detail,/Broadcaster ID: 12345/);assert.match(native[0].options.detail,/Read-as user ID: 67890/);
 allowNative=true;btn('Enable local cosmetic review').click();await until(()=>panel.textContent.includes('Review enabled')||panel.textContent.includes('Local review enabled'));
 assert.equal(native.length,2);
 // Deliberately choose a valid receipt clock whose public proposal deadline
 // contains the old three-digit privacy substring.
 f.advance(444);f.sockets[0].emit('message',f.event('<img src=x onerror=alert(1)> !lights','malicious','222'),false);
 f.sockets[0].emit('message',f.event('!weather','not-allowed','333'),false);
 f.sockets[0].emit('message',f.event('!lights',PRIVATE_LIGHT_MESSAGE,PRIVATE_AUTHOR),false);
 f.sockets[0].emit('message',f.event('!dance',PRIVATE_COOLDOWN_MESSAGE,PRIVATE_AUTHOR),false);
 f.sockets[0].emit('message',f.event('!dance',PRIVATE_DANCE_MESSAGE,PRIVATE_DANCE_AUTHOR),false);
 assert.equal(f.a.broadcastTwitchStatus().queuedEvents,6);assert.equal(btn('Approve Lighting accent'),undefined);
 btn('Read buffered Twitch messages').click();await until(()=>f.a.broadcastTwitchStatus().queuedEvents===0);
 assert.equal(btn('Approve Lighting accent'),undefined,'Read alone is not explicit review');
 assert.equal(f.a.broadcastCommunityObserve(ticket).cosmetic,null);
 btn('Review viewer proposals').click();await until(()=>btn('Approve Lighting accent'));
 assert.ok(btn('Reject Gesture cue'));assert.equal(btn('Approve Mist overlay'),undefined);
 btn('Reject Gesture cue').click();await until(()=>panel.textContent.includes('Decision recorded'));
 assert.equal(preview().textContent,'No approved local preview.');
 btn('Review viewer proposals').click();await until(()=>btn('Approve Lighting accent'));
 assert.equal(btn('Approve Gesture cue'),undefined);
 assert.equal(preview().textContent,'No approved local preview.');
 assert.equal(field('Twitch received text').querySelector('img'),null);
 const result=f.a.broadcastCommunityView(ticket);
 assert.equal(f.wallNow()+30000,1798200040444,'legitimate clock collision remains deterministic');
 assertPublicLightingReview(result,1798200040444);
 // Mutate a copy of the actual IPC projection to prove this precise
 // assertion still fails if a real private fixture field enters the output.
 assert.throws(()=>assertPublicLightingReview({...result,proposals:[{...result.proposals[0],authorId:PRIVATE_AUTHOR}]},1798200040444),assert.AssertionError);
 assert.throws(()=>assertPublicLightingReview({...result,proposals:[{...result.proposals[0],messageId:PRIVATE_LIGHT_MESSAGE}]},1798200040444),assert.AssertionError);
 assert.throws(()=>f.a.broadcastCommunityDecide('foreign',{id:result.proposals[0].id,decision:'approve'}));
 assert.throws(()=>f.a.broadcastCommunityDecide(ticket,{id:result.proposals[0].id,decision:'approve',effect:'shell'}));
 btn('Approve Lighting accent').click();await until(()=>preview().classList.contains('community-preview-lights-accent'));
 assert.match(preview().textContent,/static, not the world or stream/);
 assert.equal(f.a.broadcastCommunityObserve(ticket).cosmetic.effect,'lights-accent');
 assert.equal(map(),null,'approval alone never affects map');
 await until(()=>!apply().disabled);apply().click();await until(()=>map());
 assert.ok(map().classList.contains('viewer-map-light'));
 assert.match(map().textContent,/Cosmetic viewer preview, not real events/);
 assert.equal(map().parentElement,document.getElementById('mall-map').parentElement);
 assert.equal(map().querySelector('img'),null);assert.equal(apply().disabled,true);
 // Hold the next local observation after rendering. Watchdog must hide
 // within 250 ms of the preceding successful observation, not request.
 holdObservation=true;await until(()=>observationRelease);await until(()=>!preview().classList.contains('community-preview-lights-accent'));
 observationRelease();await flush();assert.equal(preview().textContent,'No approved local preview.');assert.equal(map(),null);assert.equal(apply().disabled,true);
 // Approve another real command, then backend dual clock expiry resets.
 f.advance(5000);f.sockets[0].emit('message',f.event('!dance','second','555'),false);
 btn('Read buffered Twitch messages').click();await until(()=>f.a.broadcastTwitchStatus().queuedEvents===0);
 btn('Review viewer proposals').click();await until(()=>btn('Approve Gesture cue'));
 btn('Approve Gesture cue').click();await until(()=>preview().classList.contains('community-preview-dance-gesture'));
 await until(()=>!apply().disabled);apply().click();await until(()=>map()?.classList.contains('viewer-map-gesture'));
 f.advance(4000);await until(()=>!preview().classList.contains('community-preview-dance-gesture'));assert.equal(map(),null);assert.equal(f.a.broadcastCommunityObserve(ticket).cosmetic,null);
 // Fourth rate-bound proposal: explicitly approve then reset without waiting.
 f.advance(1000);f.sockets[0].emit('message',f.event('!lights','reset-light','777'),false);
 btn('Read buffered Twitch messages').click();await until(()=>f.a.broadcastTwitchStatus().queuedEvents===0);
 btn('Review viewer proposals').click();await until(()=>btn('Approve Lighting accent'));
 btn('Approve Lighting accent').click();await until(()=>preview().classList.contains('community-preview-lights-accent'));
 await until(()=>!apply().disabled);apply().click();await until(()=>map());
 btn('Reset local preview').click();assert.equal(map(),null);await until(()=>f.a.broadcastCommunityObserve(ticket).cosmetic===null);assert.equal(preview().textContent,'No approved local preview.');
 assert.equal(calls.some(c=>/harness(Task|Agent|Workflow|Memory)(Create|Update|Delete)|publish|sendChat/.test(c.name)),false);
 // Exact explicit review stop and no new provider operations.
 btn('Stop local review').click();await until(()=>panel.textContent.includes('Local review stopped.'));
 assert.deepEqual(f.a.broadcastCommunityView(ticket),{enabled:false,proposals:[],cosmetic:null});
 assert.equal(f.http.calls.length,3);assert.equal(f.dc.calls.length,3);assert.equal(f.sockets.length,1);
 // This session is spent. Any pending native consent has no surviving
 // capability after provider switch or owner/world shutdown.
 assert.equal(btn('Enable local cosmetic review').disabled,true);await assert.rejects(f.a.broadcastCommunityBegin(ticket,['!lights']));assert.equal(native.length,2);
 btn('YouTube').click();await flush();
 assert.equal(f.a.broadcastTwitchStatus().state,'stopped');assert.equal(field('Local Twitch cosmetic review'),null);
 assert.deepEqual(f.a.broadcastCommunityView(ticket),{enabled:false,proposals:[],cosmetic:null});safe(calls);
 assert.equal(calls.some(c=>c.name==='broadcastCommunityBegin'&&c.args.length!==2),false);
});
test('late separate native consent cannot revive after owner/world change, shutdown or explicit review stop',async t=>{
 let scope,release,blocked=false,promptCount=0;
 const guard=createBroadcastConsentGuard({scope:()=>scope,blocked:()=>blocked});
 const consent=createCommunityNativeConsent({guard,dialog:{showMessageBox(){promptCount++;return new Promise(r=>release=r);}}});
 const f=fixture({deps:{confirmCommunity:consent,canProceed:()=>guard.canProceed('twitch')}});scope=f.scope();t.after(()=>f.manager.clear());
 const begin=await f.a.broadcastTwitchBegin(SELECT),ticket=begin.ticket;
 f.advance(5000);await f.a.broadcastTwitchPoll(ticket);f.advance(5000);await f.a.broadcastTwitchPoll(ticket);await flush();
 f.sockets[0].emit('message',f.welcome(),false);await flush();assert.equal(f.a.broadcastTwitchStatus().state,'receiving');
 let pending=f.a.broadcastCommunityBegin(ticket,['!lights']);await flush();assert.equal(promptCount,1);
 assert.equal(f.a.broadcastCommunityStop(ticket).status,'stopped');release({response:1});assert.deepEqual(await pending,{enabled:false});
 pending=f.a.broadcastCommunityBegin(ticket,['!lights']);await flush();assert.equal(promptCount,2);blocked=true;release({response:1});assert.deepEqual(await pending,{enabled:false});
 blocked=false;pending=f.a.broadcastCommunityBegin(ticket,['!lights']);await flush();assert.equal(promptCount,3);
 f.change({worldId:'other-world',instance:{}});scope=f.scope();f.manager.clear();release({response:1});assert.deepEqual(await pending,{enabled:false});
 assert.equal(f.a.broadcastTwitchStatus().state,'idle');assert.throws(()=>f.a.broadcastCommunityView(ticket));
 assert.equal(f.http.calls.length,3);assert.equal(f.sockets.length,1);
});
test('fast actual Twitch reconnect and welcome between local observations expires prior review generation',async t=>{
 const f=fixture({deps:{confirmCommunity:async()=>true}});t.after(()=>f.manager.clear());
 const {ticket}=await f.a.broadcastTwitchBegin(SELECT);
 f.advance(5000);await f.a.broadcastTwitchPoll(ticket);f.advance(5000);await f.a.broadcastTwitchPoll(ticket);await flush();
 f.sockets[0].emit('message',f.welcome(),false);await flush();assert.equal(f.a.broadcastTwitchStatus().state,'receiving');
 assert.deepEqual(await f.a.broadcastCommunityBegin(ticket,['!lights']),{enabled:true});f.advance(1);
 f.sockets[0].emit('message',f.event('!lights','prior','111'),false);f.a.broadcastTwitchDrain(ticket);
 const [p]=f.a.broadcastCommunityView(ticket).proposals;assert.ok(p);f.a.broadcastCommunityDecide(ticket,{id:p.id,decision:'approve'});
 assert.equal(f.a.broadcastCommunityObserve(ticket).cosmetic.effect,'lights-accent');
 // Deliberately no manager Status/Observe between these actual wire frames.
 f.sockets[0].emit('message',f.reconnect(),false);assert.equal(f.sockets.length,2);
 f.sockets[1].emit('message',f.welcome('socket-B'),false);
 assert.deepEqual(f.a.broadcastCommunityObserve(ticket),{enabled:false,cosmetic:null});
 assert.equal(f.a.broadcastTwitchStatus().state,'receiving');
 f.advance(1);f.sockets[1].emit('message',f.event('!lights','after','222','socket-B'),false);
 assert.equal(f.a.broadcastTwitchDrain(ticket).events[0].text,'!lights');
 assert.deepEqual(f.a.broadcastCommunityView(ticket),{enabled:false,proposals:[],cosmetic:null});
 assert.equal(f.http.calls.length,3,'Handoff must not authorize or subscribe again');
 assert.equal(f.sockets[0].closed,1);assert.equal(f.sockets[1].closed,0);
 await assert.rejects(f.a.broadcastCommunityBegin(ticket,['!lights']));
});
test('disposed panel late canceled Begin has no authority over a newer review on same retained actual Twitch ticket',async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML('<html><body></body></html>');Object.assign(globalThis,{window,document:window.document});
 const {communityReviewPanel}=await import('../src/ui/community-review-panel.mjs');
 let approve=false,release=null,calls=[];
 const f=fixture({deps:{confirmCommunity:async()=>approve}});t.after(()=>f.manager.clear());
 const {ticket}=await f.a.broadcastTwitchBegin(SELECT);
 f.advance(5000);await f.a.broadcastTwitchPoll(ticket);f.advance(5000);await f.a.broadcastTwitchPoll(ticket);await flush();
 f.sockets[0].emit('message',f.welcome(),false);await flush();
 const node=(tag,value,attrs={})=>{const el=document.createElement(tag);if(value!=null)el.textContent=value;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
 const button=(label,fn)=>{const el=node('button',label);el.addEventListener('click',fn);return el;};
 const row=(...children)=>{const el=node('div');el.append(...children);return el;};
 const text=value=>node('p',value);
 let holdFirst=true;
 const call=async(name,...args)=>{
   calls.push({name,args});const result=await f.a[name](...args);
   if(name==='broadcastCommunityBegin'&&holdFirst){holdFirst=false;assert.deepEqual(result,{enabled:false});return new Promise(r=>release=()=>r(result));}
   return result;
 };
 const mount=()=>{const panel=communityReviewPanel({call,node,button,row,text,session:()=>ticket});document.body.append(panel.element);
   const check=panel.element.querySelector('[aria-label="Allow !lights"]');check.checked=true;check.dispatchEvent(new window.Event('change'));
   const begin=[...panel.element.querySelectorAll('button')].find(x=>x.textContent==='Enable local cosmetic review');return {panel,begin};};
 const first=mount();first.begin.click();await flush();assert.ok(release);first.panel.cleanup();first.panel.element.remove();await flush();
 assert.equal(calls.filter(x=>x.name==='broadcastCommunityStop').length,1);
 approve=true;const second=mount();t.after(()=>second.panel.cleanup());second.begin.click();await flush();assert.equal(f.a.broadcastCommunityObserve(ticket).enabled,true);
 release();await flush();assert.equal(calls.filter(x=>x.name==='broadcastCommunityStop').length,1,'Canceled stale Begin must not stop newer review');
 assert.equal(f.a.broadcastCommunityObserve(ticket).enabled,true);
});
test('fast handoff invalidates pending native review consent; fresh explicit consent may enable an unused generation',async t=>{
 let resolve,prompts=0;const f=fixture({deps:{confirmCommunity:()=>{prompts++;return new Promise(r=>resolve=r);}}});t.after(()=>f.manager.clear());
 const {ticket}=await f.a.broadcastTwitchBegin(SELECT);
 f.advance(5000);await f.a.broadcastTwitchPoll(ticket);f.advance(5000);await f.a.broadcastTwitchPoll(ticket);await flush();
 f.sockets[0].emit('message',f.welcome(),false);await flush();
 const pending=f.a.broadcastCommunityBegin(ticket,['!lights']);await flush();assert.equal(prompts,1);
 f.sockets[0].emit('message',f.reconnect(),false);f.sockets[1].emit('message',f.welcome('socket-B'),false);
 resolve(true);assert.deepEqual(await pending,{enabled:false});assert.equal(f.a.broadcastCommunityObserve(ticket).enabled,false);
 const fresh=f.a.broadcastCommunityBegin(ticket,['!lights']);await flush();assert.equal(prompts,2);resolve(true);
 assert.deepEqual(await fresh,{enabled:true});assert.equal(f.a.broadcastCommunityObserve(ticket).enabled,true);
 f.advance(1);f.sockets[1].emit('message',f.event('!lights','new-gen','222','socket-B'),false);f.a.broadcastTwitchDrain(ticket);
 assert.equal(f.a.broadcastCommunityView(ticket).proposals.length,1);
 assert.equal(f.http.calls.length,3);
});

test('actual Station map effects clear on route, blur, world and Stop All; no automatic reapply',async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const f=fixture({deps:{confirmCommunity:async()=>true}});
 let activeWorld='world-map',paused=false,update,holdPause=null;
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'viewer-map-harness-'));
 const hub=new HarnessHub({chat:async()=>assert.fail('No model dispatch')});
 const api=hub.actions(()=>({id:activeWorld,root:path.join(root,activeWorld),paused:true}));
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 const project=api.harnessProjectCreate({name:'Unchanged project'});
 const agent=api.harnessAgentCreate({name:'Unchanged agent',provider:{kind:'scripted'}});
 api.harnessTaskCreate({projectId:project.id,agentId:agent.id,title:'Unchanged task',goal:'Keep the real queue unchanged'});
 api.harnessMemoryCreate({scope:'project',ownerId:project.id,title:'Unchanged note',body:'No viewer write'});
 const h=hub.worlds.get(activeWorld).harness;
 const records=()=>({projects:h.all('SELECT * FROM projects'),agents:h.all('SELECT * FROM agents'),tasks:h.all('SELECT * FROM tasks'),memories:h.all('SELECT * FROM memories'),events:h.events.list({limit:1000})});
 f.change({worldId:activeWorld});t.after(()=>f.manager.clear());t.mock.method(Date,'now',()=>f.wallNow());
 const calls=[];
 const call=async(name,...args)=>{
   calls.push({name,args});
   if(name==='summary')return {worldId:activeWorld,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused};
   if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
   if(name==='harnessState')return api.harnessState();
   if(name==='pause'){await new Promise(r=>holdPause=r);paused=args[0];f.manager.clear();return true;}
   if(Object.hasOwn(f.a,name))return f.a[name](...args);
   throw Error('Unavailable fixture capability');
 };
 window.mall={call,scopedCall:(world,...args)=>{assert.equal(world,activeWorld);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?community-map-route');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const check=label=>{const el=field(label);el.checked=true;el.dispatchEvent(new window.Event('change'));};
 (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Local Twitch cosmetic review'));
 for(const [label,value] of [['Public Twitch client ID',SELECT.clientId],['Twitch broadcaster numeric ID',SELECT.broadcasterId],['Twitch read-as numeric user ID',SELECT.readAsUserId]]){const el=field(label);el.value=value;el.dispatchEvent(new window.Event('input'));}
 check('Request read-only Twitch device authorization');btn('Request Twitch device authorization').click();await until(()=>panel.textContent.includes('User code: '+CODE));
 f.advance(5000);btn('Check authorization').click();await until(()=>!btn('Check authorization').disabled);
 f.advance(5000);btn('Check authorization').click();await until(()=>f.sockets.length===1);
 await until(()=>!btn('Refresh connection status').disabled);f.sockets[0].emit('message',f.welcome(),false);await flush();
 btn('Refresh connection status').click();await until(()=>panel.textContent.includes('Receiving Twitch chat'));
 check('Allow !lights');check('Allow !weather');check('Allow !dance');btn('Enable local cosmetic review').click();await until(()=>panel.textContent.includes('Local review enabled'));
 const map=()=>document.querySelector('[data-viewer-map-preview]'),apply=()=>btn('Show approved effect on mall map');
 const approve=async(command,label,author)=>{
   f.advance(1000);f.sockets[0].emit('message',f.event(command,'map-'+author,author),false);
   btn('Read buffered Twitch messages').click();await until(()=>f.a.broadcastTwitchStatus().queuedEvents===0);
   btn('Review viewer proposals').click();await until(()=>btn('Approve '+label));
   btn('Approve '+label).click();await until(()=>!apply().disabled);
 };
 const before=records(),changes=h.get('SELECT total_changes() n').n;
 await approve('!lights','Lighting accent','101');apply().click();await until(()=>map());
 document.getElementById('map-toggle').click();assert.equal(map(),null);
 document.getElementById('map-toggle').click();await new Promise(r=>setTimeout(r,130));assert.equal(map(),null);
 await approve('!weather','Mist overlay','102');apply().click();await until(()=>map()?.classList.contains('viewer-map-mist'));
 window.dispatchEvent(new window.Event('blur'));assert.equal(map(),null);await new Promise(r=>setTimeout(r,130));assert.equal(map(),null);
 await approve('!dance','Gesture cue','103');apply().click();await until(()=>map());
 assert.deepEqual(records(),before);assert.equal(h.get('SELECT total_changes() n').n,changes);
 // Local stop clears immediately while backend pause response is held.
 document.getElementById('stop').click();assert.equal(map(),null);await until(()=>holdPause);holdPause();await until(()=>paused);
 assert.equal(map(),null);assert.equal(f.a.broadcastTwitchStatus().state,'idle');
 activeWorld='other-map';f.change({worldId:activeWorld,instance:{}});await update();
 assert.equal(map(),null);
 assert.equal(calls.some(c=>/harness(Task|Agent|Workflow|Memory)(Create|Update|Delete)|publish|sendChat/.test(c.name)),false);
 assert.equal(f.http.calls.length,3);assert.equal(f.dc.calls.length,3);assert.equal(f.sockets.length,1);
});

test('map display leases reject arbitrary classes, route epochs and stale cleanup; detach removes own layer',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML('<html><body><div><svg id="map"></svg></div><section id="panel"></section></body></html>');
 Object.assign(globalThis,{window,document:window.document});
 const {createViewerMapPreview}=await import('../src/ui/viewer-map-preview.mjs');
 const picture=document.getElementById('map'),panel=document.getElementById('panel');
 let route='world-a',live=true;const manager=createViewerMapPreview({picture,route:()=>route});t.after(manager.clear);
 const view=manager.mount(()=>panel.isConnected&&live),map=()=>document.querySelector('[data-viewer-map-preview]');
 assert.equal(view.apply('evil class',()=>true,view.capture()),null);assert.equal(map(),null);
 const firstEpoch=view.capture();route='world-b';manager.reconcile();route='world-a';manager.reconcile();
 assert.equal(view.apply('lights-accent',()=>true,firstEpoch),null);
 const old=view.apply('lights-accent',()=>true,view.capture());assert.ok(old);
 const next=view.apply('weather-mist',()=>true,view.capture());assert.ok(next);old();assert.ok(map()?.classList.contains('viewer-map-mist'));
 panel.remove();await flush();assert.equal(map(),null);next();
});
