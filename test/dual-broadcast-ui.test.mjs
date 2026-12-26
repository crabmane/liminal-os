// Two real privileged managers and their existing actual protocol helpers in
// one Station DOM. Native choices and provider wire transports are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import * as T from './broadcast-twitch-wire-fixture.mjs';
import * as Y from './broadcast-youtube-wire-fixture.mjs';
import {createProviderFeed} from '../src/ui/broadcast-provider-feed.mjs';
import {createRequire} from 'node:module';
const {createBroadcastConsentGuard}=createRequire(import.meta.url)('../src/desktop/broadcast-consent-guard');

test('each chronological feed orders its own validated UTC times, caps and clears independently',t=>{
  keepGlobals(t,'window','document');const {window}=parseHTML('<html><body></body></html>');
  Object.assign(globalThis,{window,document:window.document});
  const list=()=>document.createElement('ol'),a=list(),b=list();
  const node=(tag,text,attrs={})=>{const el=document.createElement(tag);if(text!==null)el.textContent=text;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;};
  const twitch=createProviderFeed('Twitch',a,node),youtube=createProviderFeed('YouTube',b,node);
  twitch.append([{text:'late',receivedAtMs:3},{text:'early <img>',receivedAtMs:1},{text:'middle',receivedAtMs:2}]);
  youtube.append([{text:'other',receivedAtMs:0}]);
  assert.deepEqual([...a.children].map(x=>x.textContent.split(' — ')[1]),['early <img>','middle','late']);
  assert.equal(a.querySelector('img'),null);assert.doesNotMatch(a.textContent,/YouTube|other/);
  assert.doesNotMatch(b.textContent,/Twitch|early/);
  twitch.append(Array.from({length:60},(_,i)=>({text:'T'+i,receivedAtMs:100-i})));
  assert.equal(a.children.length,50);assert.match(a.lastElementChild.textContent,/T0$/);
  const q=twitch.search.querySelector('input'),set=value=>{q.value=value;q.dispatchEvent(new window.Event('input'));};
  set('T0');assert.equal(a.children.length,1);assert.match(a.textContent,/T0$/);
  set('early');assert.equal(a.children.length,0); // Evicted rows cannot be recovered by search.
  twitch.append([{text:'Early again',receivedAtMs:101}]);assert.equal(a.children.length,1);
  set('x'.repeat(121));assert.equal(q.value,'');assert.equal(a.children.length,50);assert.match(twitch.search.textContent,/Search cleared/);
  set('bad\u202e');assert.equal(q.value,'');assert.equal(a.children.length,50);
  set('Early again');assert.equal(a.children.length,1);
  twitch.clear();assert.equal(q.value,'');assert.equal(q.disabled,true);assert.equal(a.children.length,0);assert.equal(b.children.length,1);
});
test('dual route permits two separately approved actual provider sessions, distinct feeds and exact cleanup',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  let world='world-one',update,dialogRelease=null,holdTwitch=true,promptLog=[];
  let scope={organizationId:'dual-org',worldId:world,instance:{},owner:{}};
  // The actual main-only guard, with only the native user prompt substituted.
  const guard=createBroadcastConsentGuard({scope:()=>scope,blocked:provider=>provider==='twitch'?youtube.manager.coexistenceBlocked():twitch.manager.coexistenceBlocked()});
  async function approve(provider){
    try{return await guard.dialog(provider,async()=>{
      promptLog.push(provider);
      if(provider==='twitch'&&holdTwitch)return new Promise(resolve=>{dialogRelease=resolve;});
      return true;
    });}catch{promptLog.push('blocked-'+provider);throw Error('Native authorization refused.');}
  }
  const twitch=T.fixture({confirm:()=>approve('twitch'),deps:{canProceed:()=>guard.canProceed('twitch')},deviceResponses:[T.json(200,T.authorize),T.json(400,T.pending),T.json(200,T.granted),T.json(200,T.authorize)]});
  const youtube=Y.fixture(t,{confirmation:()=>approve('youtube'),canProceed:()=>guard.canProceed('youtube')});
  twitch.change(scope);youtube.change(scope);t.after(()=>{twitch.manager.clear();youtube.manager.clear();});
  const calls=[];
  const call=async(name,...args)=>{
    calls.push({name,args,world});
    if(name==='summary')return {worldId:world,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
    if(name==='cinematicGet')return {opening:false,openingSeen:true,tutorial:false,tutorialChapter:0,tutorialCompleted:false,shortened:true};
    if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
    if(name==='caseBook')return null;
    if(['researchList','buildings'].includes(name))return [];
    if(Object.hasOwn(twitch.a,name)){const result=await twitch.a[name](...args);T.safe(result);return result;}
    if(Object.hasOwn(youtube.a,name)){const result=await youtube.a[name](...args);Y.safe(result);return result;}
    throw Error('Unavailable fixture action: '+name);
  };
  window.mall={call,scopedCall:async(id,...args)=>{assert.equal(id,world);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?dual-broadcast-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const broadcast=()=>calls.filter(c=>c.name.startsWith('broadcast'));
  const fill=(pairs,consent)=>{
    for(const [label,value] of pairs){const el=field(label);el.value=value;el.dispatchEvent(new window.Event('input'));}
    const check=field(consent);check.checked=true;check.dispatchEvent(new window.Event('change'));
  };
  const fillT=()=>fill([['Public Twitch client ID',T.SELECT.clientId],['Twitch broadcaster numeric ID',T.SELECT.broadcasterId],['Twitch read-as numeric user ID',T.SELECT.readAsUserId]],'Request read-only Twitch device authorization');
  const fillY=()=>fill([['Public YouTube live chat ID',Y.CHAT]],'Request read-only YouTube authorization');
  (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Twitch read-only panel'));
  assert.equal(field('YouTube read-only panel'),null);assert.equal(broadcast().length,0);
  btn('Twitch + YouTube').click();assert.equal(btn('Twitch + YouTube').getAttribute('aria-pressed'),'true');
  assert.ok(field('Twitch read-only panel'));assert.ok(field('YouTube read-only panel'));assert.equal(broadcast().length,0);
  fillT();fillY();btn('Request Twitch device authorization').click();await until(()=>dialogRelease);
  btn('Choose Desktop configuration and request authorization').click();await until(()=>field('YouTube read-only panel').textContent.includes('Connection failed'));
  assert.deepEqual(promptLog,['twitch','blocked-youtube']);assert.equal(youtube.chooses(),0);assert.equal(youtube.opens(),0);
  dialogRelease(true);await until(()=>field('Twitch read-only panel').textContent.includes('User code: '+T.CODE));
  const tTicket=twitch.a.broadcastTwitchStatus().ticket;
  twitch.advance(5000);btn('Check authorization').click();await until(()=>!btn('Check authorization').disabled);
  twitch.advance(5000);btn('Check authorization').click();await until(()=>twitch.sockets.length===1);
  await until(()=>!btn('Refresh connection status').disabled);
  twitch.sockets[0].emit('message',twitch.welcome(),false);await T.flush();
  btn('Refresh connection status').click();await until(()=>field('Twitch read-only panel').textContent.includes('Receiving Twitch chat'));
  fillY();btn('Choose Desktop configuration and request authorization').click();
  await until(()=>field('YouTube read-only panel').textContent.includes('Ready to open official Google authorization'));
  const yTicket=youtube.a.broadcastYouTubeStatus().ticket;assert.notEqual(yTicket,tTicket);
  assert.equal(twitch.a.broadcastTwitchStatus().state,'receiving');assert.equal(youtube.opens(),0);
  btn('Open official Google authorization').click();await until(()=>field('YouTube read-only panel').textContent.includes('Waiting for your Google authorization'));
  const cb=youtube.callback();await Y.tick();assert.equal(cb.res.status,200);
  btn('Refresh YouTube status').click();await until(()=>field('YouTube read-only panel').textContent.includes('YouTube read-only session ready'));
  assert.deepEqual(promptLog,['twitch','blocked-youtube','youtube']);
  twitch.sockets[0].emit('message',twitch.event('Twitch <img src=x> !lights','chat-dual-1'),false);
  youtube.rows(['YouTube <img src=y> !dance']);
  btn('Read buffered Twitch messages').click();await until(()=>field('Twitch received text').textContent.includes('Twitch <img'));
  btn('Poll YouTube live chat').click();await until(()=>field('YouTube read-only panel').textContent.includes('Buffered local messages: 1'));
  btn('Read buffered YouTube messages').click();await until(()=>field('YouTube received text').textContent.includes('YouTube <img'));
  assert.equal(field('Twitch received text').querySelector('img'),null);assert.equal(field('YouTube received text').querySelector('img'),null);
  assert.doesNotMatch(field('Twitch received text').textContent,/YouTube/);assert.doesNotMatch(field('YouTube received text').textContent,/Twitch/);
  const beforeSearch=broadcast().length,ts=field('Search retained Twitch messages'),ys=field('Search retained YouTube messages');
  const search=(el,value)=>{el.value=value;el.dispatchEvent(new window.Event('input'));};
  search(ts,'YOUTUBE');assert.equal(field('Twitch received text').children.length,0);assert.equal(field('YouTube received text').children.length,1);
  assert.match(field('Twitch message filter status').textContent,/0 of 1 retained Twitch messages match/);
  search(ts,'<IMG');assert.equal(field('Twitch received text').children.length,1);assert.equal(field('Twitch received text').querySelector('img'),null);
  search(ys,'[.*]');assert.equal(field('YouTube received text').children.length,0);assert.equal(field('Twitch received text').children.length,1);
  search(ys,'DANCE');assert.equal(field('YouTube received text').children.length,1);assert.equal(broadcast().length,beforeSearch);
  const before=broadcast().length,filter=field('Show Twitch messages in dual view');filter.checked=false;filter.dispatchEvent(new window.Event('change'));
  assert.equal(field('Twitch received text').hasAttribute('hidden'),true);assert.equal(field('YouTube received text').hasAttribute('hidden'),false);
  assert.equal(btn('Stop Twitch session').disabled,false);assert.equal(broadcast().length,before);
  filter.checked=true;filter.dispatchEvent(new window.Event('change'));assert.equal(field('Twitch received text').hasAttribute('hidden'),false);
  btn('Clear displayed messages').click();assert.equal(field('Twitch received text').children.length,0);assert.equal(ts.value,'');assert.equal(ys.value,'DANCE');assert.equal(field('YouTube received text').children.length,1);
  btn('Stop Twitch session').click();await until(()=>twitch.a.broadcastTwitchStatus().state==='stopped');
  assert.equal(youtube.a.broadcastYouTubeStatus().state,'reading');assert.equal(field('YouTube received text').children.length,1);
  // Mode change cleans the other exact ticket, never repeats verified Stop.
  btn('Twitch').click();await until(()=>youtube.a.broadcastYouTubeStatus().state==='stopped');
  assert.deepEqual(broadcast().filter(c=>c.name==='broadcastTwitchStop').map(c=>c.args),[[tTicket]]);
  assert.deepEqual(broadcast().filter(c=>c.name==='broadcastYouTubeStop').map(c=>c.args),[[yTicket]]);
  assert.equal(field('YouTube read-only panel'),null);assert.equal(ys.value,'');assert.equal(field('Twitch received text').children.length,0);assert.equal(field('Search retained Twitch messages').value,'');
  // Pending consent during a world replacement cannot create new work.
  btn('Twitch + YouTube').click();fillT();dialogRelease=null;btn('Request Twitch device authorization').click();await until(()=>dialogRelease);
  const late=twitch.a.broadcastTwitchStatus().ticket;assert.notEqual(late,tTicket);
  world='world-two';const changed={worldId:world,instance:{}};scope={...scope,...changed};twitch.change(changed);youtube.change(changed);
  twitch.manager.clear();youtube.manager.clear();await update();dialogRelease(true);await T.flush();
  assert.equal(field('Broadcast District'),null);assert.ok(!broadcast().some(c=>c.world==='world-two'));
  assert.equal(twitch.a.broadcastTwitchStatus().state,'idle');assert.equal(youtube.a.broadcastYouTubeStatus().state,'idle');
  T.safe(calls);Y.safe(calls);assert.equal(panel.outerHTML.includes(T.ACCESS),false);assert.equal(panel.outerHTML.includes(Y.ACCESS),false);
});

test('foreign ticket in one dual drain clears and stops only that provider, never the other',async t=>{
  keepGlobals(t,'window','document');const {window}=parseHTML('<html><body></body></html>');Object.assign(globalThis,{window,document:window.document});
  const {broadcastPanel}=await import('../src/ui/broadcast-panel.mjs');
  const a='01234567-89ab-cdef-0123-456789abcdef',b='01234567-89ab-cdef-0123-456789abcdea',calls=[];
  const tw=(ticket)=>({state:'receiving',ticket,busy:false,device:null,queuedEvents:1,gap:false,reason:null});
  const yt=(ticket)=>({state:'reading',ticket,busy:false,queuedEvents:1,gap:false,reason:null});
  let poison=false,destroy;
  const call=async(name,...args)=>{
    calls.push({name,args});
    if(name==='broadcastTwitchStatus')return tw(a);
    if(name==='broadcastYouTubeStatus')return yt(b);
    if(name==='broadcastTwitchDrain')return {view:tw(poison?b:a),events:[{text:poison?'foreign text':'twitch text',receivedAtMs:0}]};
    if(name==='broadcastYouTubeDrain')return {view:yt(b),events:[{text:'youtube text',receivedAtMs:0}]};
    if(name==='broadcastTwitchStop')return {...tw(a),state:'stopped',queuedEvents:0};
    if(name==='broadcastYouTubeStop')return {...yt(b),state:'stopped',queuedEvents:0};
    assert.fail('Unexpected action '+name);
  };
  const node=(tag,value,attrs={})=>{const x=document.createElement(tag);if(value!=null)x.textContent=value;for(const [k,v] of Object.entries(attrs))if(v!==false)x.setAttribute(k,String(v));return x;};
  const button=(label,fn)=>{const x=node('button',label);x.addEventListener('click',fn);return x;};
  const row=(...children)=>{const x=node('div');x.append(...children);return x;};
  const panel=broadcastPanel({call,node,button,row,text:v=>node('p',v),box:row,registerCleanup:fn=>{destroy=fn;}});document.body.append(panel);
  const btn=label=>[...panel.querySelectorAll('button')].find(x=>x.textContent===label);
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  btn('Twitch + YouTube').click();
  btn('Refresh connection status').click();btn('Refresh YouTube status').click();await Y.tick();
  btn('Manage reported session').click();btn('Manage reported YouTube session').click();await Y.tick();
  btn('Read buffered Twitch messages').click();btn('Read buffered YouTube messages').click();await Y.tick();
  assert.match(field('Twitch received text').textContent,/twitch text/);assert.match(field('YouTube received text').textContent,/youtube text/);
  const tq=field('Search retained Twitch messages'),yq=field('Search retained YouTube messages');tq.value='TWITCH';tq.dispatchEvent(new window.Event('input'));yq.value='YOUTUBE';yq.dispatchEvent(new window.Event('input'));
  poison=true;btn('Read buffered Twitch messages').click();await Y.tick();
  assert.equal(field('Twitch received text').children.length,0);assert.equal(tq.value,'');assert.equal(yq.value,'YOUTUBE');assert.match(field('YouTube received text').textContent,/youtube text/);
  assert.doesNotMatch(panel.textContent,/foreign text/);
  assert.deepEqual(calls.filter(c=>c.name.endsWith('Stop')),[{name:'broadcastTwitchStop',args:[a]}]);
  destroy();panel.remove();await Y.tick();assert.equal(yq.value,'');
  assert.deepEqual(calls.filter(c=>c.name.endsWith('Stop')),[{name:'broadcastTwitchStop',args:[a]},{name:'broadcastYouTubeStop',args:[b]}]);
});

test('detached pending Stops retry the exact unverified ticket once, including cleanup-blocked and rejected IPC, without touching another provider',async t=>{
  keepGlobals(t,'window','document');const {window}=parseHTML('<html><body></body></html>');Object.assign(globalThis,{window,document:window.document});
  const {broadcastPanel}=await import('../src/ui/broadcast-panel.mjs');
  const a='01234567-89ab-cdef-0123-456789abcdef',b='01234567-89ab-cdef-0123-456789abcdea';
  const tw=(ticket)=>({state:'receiving',ticket,busy:false,device:null,queuedEvents:0,gap:false,reason:null});
  const yt=(ticket)=>({state:'reading',ticket,busy:false,queuedEvents:0,gap:false,reason:null});
  const node=(tag,value,attrs={})=>{const x=document.createElement(tag);if(value!=null)x.textContent=value;for(const [k,v] of Object.entries(attrs))if(v!==false)x.setAttribute(k,String(v));return x;};
  const button=(label,fn)=>{const x=node('button',label);x.addEventListener('click',fn);return x;};
  const row=(...children)=>{const x=node('div');x.append(...children);return x;};
  for(const provider of ['Twitch','YouTube']){
    for(const outcome of ['reject','cleanup-blocked','verified','retry-reject']){
      const calls=[];let destroy,settle,stops=0;
      const call=async(name,...args)=>{
        calls.push({name,args});
        if(name==='broadcastTwitchStatus')return tw(a);
        if(name==='broadcastYouTubeStatus')return yt(b);
        if(name==='broadcast'+provider+'Stop'){
          stops++;
          if(stops===1)return new Promise((resolve,reject)=>{settle=()=>{
            if(outcome==='reject'||outcome==='retry-reject')reject(Error('IPC not delivered'));
            else resolve({...provider==='Twitch'?tw(a):yt(b),state:outcome==='verified'?'stopped':'cleanup-blocked'});
          };});
          if(outcome==='retry-reject')throw Error('Still unavailable');
          return {...provider==='Twitch'?tw(a):yt(b),state:'stopped'};
        }
        if(name==='broadcastTwitchStop')return {...tw(a),state:'stopped'};
        if(name==='broadcastYouTubeStop')return {...yt(b),state:'stopped'};
        assert.fail('Unexpected action '+name);
      };
      const panel=broadcastPanel({call,node,button,row,text:v=>node('p',v),box:row,registerCleanup:fn=>{destroy=fn;}});document.body.append(panel);
      const btn=label=>[...panel.querySelectorAll('button')].find(x=>x.textContent===label);
      btn('Twitch + YouTube').click();
      btn('Refresh connection status').click();btn('Refresh YouTube status').click();await Y.tick();
      btn('Manage reported session').click();btn('Manage reported YouTube session').click();await Y.tick();
      btn('Stop '+provider+' session').click();await Y.tick();assert.ok(settle);
      btn(provider==='Twitch'?'YouTube':'Twitch').click();assert.equal(stops,1,'No duplicate while pending');
      settle();await Y.tick();await Y.tick();
      const expected=outcome==='verified'?1:2;
      assert.equal(stops,expected,'One bounded retry only for unverified detached stop');
      const stopCalls=calls.filter(x=>x.name.endsWith('Stop'));
      assert.deepEqual(stopCalls.filter(x=>x.name==='broadcast'+provider+'Stop').map(x=>x.args),Array.from({length:expected},()=>[provider==='Twitch'?a:b]));
      assert.deepEqual(stopCalls.filter(x=>x.name!=='broadcast'+provider+'Stop').map(x=>x.args),[[provider==='Twitch'?b:a]]);
      destroy();panel.remove();await Y.tick();assert.equal(stops,expected);
    }
  }
});
