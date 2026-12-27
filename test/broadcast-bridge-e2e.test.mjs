import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import { fixture,safe,SELECT,ORG,DEVICE,CODE,ACCESS,REFRESH,authorize,granted,pending,auth,sub,json,flush,ACTIVATE,SCOPE,TYPE,VERSION } from './broadcast-twitch-wire-fixture.mjs';

test('Station Broadcast explicit consent, real manager and synthetic wire lifecycle stay bound to exact world and ticket',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  let activeWorld='world-one',update,approve=false,confirmWait=null;
  const f=fixture({
    // This substitutes for the native confirm only. Production manager must ask it.
    confirm:()=>confirmWait?new Promise(resolve=>{confirmWait.resolve=resolve;}):approve,
    deviceResponses:[json(200,authorize),json(400,pending),json(200,granted),json(200,authorize)]
  });
  f.change({worldId:activeWorld});
  t.after(()=>f.manager.clear());
  const calls=[],results=[];
  const call=async(name,...args)=>{
    calls.push({name,args,world:activeWorld});
    if(name==='summary')return {worldId:activeWorld,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
    if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
    if(Object.hasOwn(f.a,name)){
      const result=await f.a[name](...args);
      safe(result);results.push(result);return result;
    }
    throw Error('Unavailable fixture capability: '+name);
  };
  window.mall={call,scopedCall:async(worldId,...args)=>{
    assert.equal(worldId,activeWorld);return call(...args);
  },onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?broadcast-bridge-e2e');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const until=async fn=>{
    for(let i=0;i<400;i++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,5));}
    assert.fail(panel.textContent);
  };
  const back=()=>[...panel.querySelectorAll('button')].find(x=>x.textContent.startsWith('Back to ')).click();
  const broadcasts=()=>calls.filter(x=>x.name.startsWith('broadcastTwitch'));
  const fill=()=>{
    for(const [label,value] of [['Public Twitch client ID',SELECT.clientId],['Twitch broadcaster numeric ID',SELECT.broadcasterId],['Twitch read-as numeric user ID',SELECT.readAsUserId]]){
      const input=field(label);input.value=value;input.dispatchEvent(new window.Event('input'));
    }
    const consent=field('Request read-only Twitch device authorization');consent.checked=true;consent.dispatchEvent(new window.Event('change'));
  };
  const open=async()=>{(await until(()=>btn('Broadcast District'))).click();await until(()=>field('Broadcast District'));};
  const cleanDom=()=>{for(const secret of [DEVICE,ACCESS,REFRESH])assert.equal(panel.outerHTML.includes(secret),false);};
  await open();
  assert.equal(broadcasts().length,0);assert.equal(f.confirms(),0);assert.equal(f.dc.calls.length,0);
  assert.equal(btn('Request Twitch device authorization').disabled,true);
  fill();assert.equal(f.dc.calls.length,0);assert.equal(f.confirms(),0);
  btn('Request Twitch device authorization').click();await until(()=>panel.textContent.includes('Authorization cancelled'));
  assert.equal(f.confirms(),1);assert.equal(f.dc.calls.length,0);assert.equal(f.sockets.length,0);
  approve=true;fill();btn('Request Twitch device authorization').click();
  await until(()=>panel.textContent.includes('User code: '+CODE));
  const ticket=f.a.broadcastTwitchStatus().ticket;
  assert.match(panel.textContent,/https:\/\/www\.twitch\.tv\/activate/);
  assert.equal(panel.querySelector('a'),null);cleanDom();
  assert.equal(f.dc.calls.length,1);assert.equal(f.http.calls.length,0);assert.equal(f.sockets.length,0);
  btn('Check authorization').click();await until(()=>!btn('Check authorization').disabled);
  assert.equal(f.dc.calls.length,1);
  f.advance(5000);btn('Check authorization').click();await until(()=>!btn('Check authorization').disabled);
  assert.equal(f.dc.calls.length,2);
  f.advance(5000);btn('Check authorization').click();await until(()=>f.sockets.length===1);
  await until(()=>!btn('Refresh connection status').disabled);
  assert.equal(f.http.calls[0].options.path,'/oauth2/validate');
  f.sockets[0].emit('message',f.welcome(),false);await flush();
  assert.equal(f.manager.observeConnection(),'live');assert.equal(f.a.broadcastTwitchStatus().state,'receiving');
  btn('Refresh connection status').click();await until(()=>panel.textContent.includes('Receiving Twitch chat'));
  assert.doesNotMatch(panel.textContent,new RegExp(CODE));cleanDom();
  f.sockets[0].emit('message',f.event('<img src=x onerror=alert(1)> !lights'),false);
  assert.equal(f.a.broadcastTwitchStatus().queuedEvents,1);
  assert.doesNotMatch(panel.textContent,/<img src=x/);
  btn('Read buffered Twitch messages').click();await until(()=>panel.textContent.includes('<img src=x onerror=alert(1)> !lights'));
  assert.equal(field('Twitch received text').querySelector('img'),null);cleanDom();
  assert.equal(f.a.broadcastTwitchStatus().queuedEvents,0);
  assert.deepEqual(broadcasts().filter(x=>['broadcastTwitchPoll','broadcastTwitchDrain'].includes(x.name)).map(x=>x.args),[[ticket],[ticket],[ticket],[ticket]]);
  btn('Stop Twitch session').click();await until(()=>panel.textContent.includes('Stopped.'));
  assert.equal(f.sockets[0].closed,1);assert.equal(f.intervals.size,0);assert.doesNotMatch(panel.textContent,/<img src=x/);
  assert.deepEqual(broadcasts().filter(x=>x.name==='broadcastTwitchStop').map(x=>x.args),[[ticket]]);
  // A pending native-consent substitute in the old world may resolve after
  // navigation. Its generation is invalidated before that reply can start work.
  back();await open();fill();confirmWait={};
  btn('Request Twitch device authorization').click();await until(()=>confirmWait.resolve);
  const stale=f.a.broadcastTwitchStatus().ticket;assert.notEqual(stale,ticket);
  activeWorld='world-two';f.change({worldId:activeWorld,instance:{}});
  f.manager.clear();await update();confirmWait.resolve(true);await flush();
  assert.equal(f.a.broadcastTwitchStatus().state,'idle');assert.equal(f.dc.calls.length,3);
  assert.equal(field('Broadcast District'),null);assert.doesNotMatch(panel.textContent,new RegExp(CODE));
  assert.ok(!broadcasts().some(x=>x.world==='world-two'));
  confirmWait=null;await open();fill();btn('Request Twitch device authorization').click();
  await until(()=>panel.textContent.includes('User code: '+CODE));
  const fresh=f.a.broadcastTwitchStatus().ticket;assert.notEqual(fresh,stale);
  assert.throws(()=>f.a.broadcastTwitchStop(stale));assert.throws(()=>f.a.broadcastTwitchDrain(stale));
  assert.equal(f.a.broadcastTwitchStatus().ticket,fresh);
  back();await until(()=>f.a.broadcastTwitchStatus().state==='stopped');
  assert.deepEqual(broadcasts().filter(x=>x.world==='world-two'&&x.name==='broadcastTwitchStop').map(x=>x.args),[[fresh]]);
  cleanDom();safe(calls);safe(results);
  assert.equal(f.sockets.length,1);assert.equal(f.dc.calls.length,4);
});
