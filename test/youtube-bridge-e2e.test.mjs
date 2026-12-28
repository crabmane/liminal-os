import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import { fixture,safe,ID,SECRET,CODE,ACCESS,REFRESH,PORT,BASE,CHAT,selected,config,encoded,tick,dir,AUTH,TOKEN,SCOPE,ENDPOINT } from './broadcast-youtube-wire-fixture.mjs';

test('Station YouTube route uses actual scoped manager with explicit Open, bounded literal text and exact provider/world cleanup',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  let world='world-one',update,approve=false,waitConfirm=null;
  // Native approval and picker are fixture substitutes; the real privileged
  // manager must ask them and actually parse the selected regular JSON.
  const f=fixture(t,{confirmation:()=>waitConfirm?new Promise(resolve=>{waitConfirm.resolve=resolve;}):Promise.resolve(approve)});
  const calls=[],results=[];
  const call=async(name,...args)=>{
    calls.push({name,args,world});
    if(name==='summary')return {worldId:world,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
    // Main's optional weather service only reads the disabled local preference
    // at startup. Keep the complete bridge allowlist assertion below.
    if(name==='weatherGet'){assert.equal(args.length,0);return {point:null,sample:null,status:'off',pending:false};}
    if(name==='cinematicGet'){assert.equal(args.length,0);return {opening:false,openingSeen:true,tutorial:false,tutorialChapter:0,tutorialCompleted:false,shortened:true};}
    if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
    if(name==='caseBook')return null;
    if(['researchList','buildings'].includes(name))return [];
    if(Object.hasOwn(f.a,name)){
      const result=await f.a[name](...args);safe(result);results.push(result);return result;
    }
    throw Error('Unavailable fixture operation: '+name);
  };
  window.mall={call,scopedCall:async(id,...args)=>{assert.equal(id,world);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?youtube-bridge-e2e');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const until=async fn=>{for(let i=0;i<400;i++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const broadcast=()=>calls.filter(c=>c.name.startsWith('broadcast'));
  const cleanDom=()=>{
    for(const secret of [ID,SECRET,CODE,ACCESS,REFRESH,AUTH,f.file])assert.equal(panel.outerHTML.includes(secret),false);
    assert.equal(panel.querySelector('a'),null);assert.equal(panel.querySelector('input[type=password]'),null);
  };
  const fill=()=>{
    const fieldId=field('Public YouTube live chat ID');fieldId.value=CHAT;fieldId.dispatchEvent(new window.Event('input'));
    const consent=field('Request read-only YouTube authorization');consent.checked=true;consent.dispatchEvent(new window.Event('change'));
  };
  const begin=()=>btn('Choose Desktop configuration and request authorization');
  const openPanel=async()=>{
    (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Twitch read-only panel'));
    btn('YouTube').click();await until(()=>field('YouTube read-only panel'));
  };
  await openPanel();cleanDom();assert.equal(broadcast().length,0);
  assert.equal(begin().disabled,true);assert.equal(btn('Open official Google authorization').disabled,true);
  fill();assert.equal(f.confirms(),0);assert.equal(f.chooses(),0);
  begin().click();await until(()=>panel.textContent.includes('Authorization cancelled'));
  assert.equal(f.confirms(),1);assert.equal(f.chooses(),0);assert.equal(f.server(),undefined);assert.equal(f.opens(),0);
  approve=true;fill();begin().click();await until(()=>panel.textContent.includes('Ready to open official Google authorization'));
  const earlyTicket=f.a.broadcastYouTubeStatus().ticket;cleanDom();
  assert.equal(f.opens(),0);assert.equal(f.tokenCalls.length,0);assert.equal(f.fetchCalls.length,0);
  // A synthetic provider that knows the private nonce still cannot exchange
  // before the user's independent Open click.
  const early=f.callback(f.privateUrl());await tick();assert.equal(early.res.status,400);
  assert.equal(f.tokenCalls.length,0);assert.equal(f.readers(),0);
  btn('Refresh YouTube status').click();await until(()=>panel.textContent.includes('Connection failed'));
  assert.equal(btn('Open official Google authorization').disabled,true);cleanDom();
  fill();begin().click();await until(()=>panel.textContent.includes('Ready to open official Google authorization'));
  const ticket=f.a.broadcastYouTubeStatus().ticket;assert.notEqual(ticket,earlyTicket);
  assert.equal(f.confirms(),3);assert.equal(f.chooses(),2);
  assert.equal(f.fetchCalls.length,0);assert.equal(f.opens(),0);cleanDom();
  btn('Open official Google authorization').click();await until(()=>panel.textContent.includes('Waiting for your Google authorization'));
  const url=f.openUrl();assert.equal(url.origin+url.pathname,AUTH);assert.equal(url.searchParams.get('client_id'),ID);assert.equal(url.searchParams.get('scope'),SCOPE);
  assert.equal(f.opens(),1);assert.equal(f.tokenCalls.length,0);assert.equal(btn('Poll YouTube live chat').disabled,true);cleanDom();
  const callback=f.callback();await tick();assert.equal(callback.res.status,200);assert.equal(f.readers(),1);assert.equal(f.tokenCalls.length,1);
  assert.equal(f.fetchCalls.length,0);assert.equal(f.a.broadcastYouTubeStatus().state,'reading');assert.equal(f.manager.observeConnection(),'unknown');
  btn('Refresh YouTube status').click();await until(()=>panel.textContent.includes('YouTube read-only session ready'));
  f.rows([...Array.from({length:100},(_,i)=>'fixture '+i),'<img src=x onerror=alert(1)> !dance']);
  btn('Poll YouTube live chat').click();await until(()=>panel.textContent.includes('Buffered local messages: 100'));
  assert.equal(f.fetchCalls.length,1);assert.equal(f.manager.observeConnection(),'live');assert.equal(new URL(f.fetchCalls[0].url).searchParams.get('liveChatId'),CHAT);
  assert.equal(field('YouTube received text').children.length,0);assert.doesNotMatch(panel.textContent,/<img src=x/);
  btn('Read buffered YouTube messages').click();await until(()=>panel.textContent.includes('<img src=x onerror=alert(1)> !dance'));
  const history=field('YouTube received text');assert.equal(history.children.length,50);assert.equal(history.querySelector('img'),null);
  const query=field('Search retained YouTube messages'),beforeSearch=broadcast().length;
  query.value='FIXTURE 0';query.dispatchEvent(new window.Event('input'));assert.equal(history.children.length,0);
  query.value='<IMG';query.dispatchEvent(new window.Event('input'));assert.equal(history.children.length,1);assert.equal(history.querySelector('img'),null);
  assert.equal(broadcast().length,beforeSearch);
  assert.match(history.textContent,new RegExp(new Date(BASE).toISOString().replace('.','\.')));assert.match(panel.textContent,/gap was reported/);
  cleanDom();assert.equal(f.a.broadcastYouTubeStatus().queuedEvents,0);f.advanceWall(-1);assert.equal(f.manager.observeConnection(),'unknown');f.advanceWall(1);assert.equal(f.manager.observeConnection(),'live');f.advanceElapsed(-1);assert.equal(f.manager.observeConnection(),'unknown');f.advanceElapsed(1);assert.equal(f.manager.observeConnection(),'live');f.advanceElapsed(60001);assert.equal(f.manager.observeConnection(),'unknown');assert.equal(f.fetchCalls.length,1);
  assert.deepEqual(broadcast().filter(c=>['broadcastYouTubeOpen','broadcastYouTubePoll','broadcastYouTubeDrain'].includes(c.name)).map(c=>c.args),[[ticket],[ticket],[ticket]]);
  // Switching provider is cleanup of exactly the owned session, not an
  // automatic Twitch connection or another chat request.
  btn('Twitch').click();await until(()=>f.a.broadcastYouTubeStatus().state==='stopped');
  assert.equal(field('YouTube read-only panel'),null);assert.equal(query.value,'');assert.doesNotMatch(panel.textContent,/onerror=alert/);
  assert.equal(f.timers.size,0);assert.deepEqual(broadcast().filter(c=>c.name==='broadcastYouTubeStop').map(c=>c.args),[[ticket]]);
  assert.ok(!broadcast().some(c=>c.name.startsWith('broadcastTwitch')));
  // A late Begin after switching tabs must stop that exact returned ticket.
  btn('YouTube').click();await until(()=>field('YouTube read-only panel'));fill();waitConfirm={};
  begin().click();await until(()=>waitConfirm.resolve);
  const late=f.a.broadcastYouTubeStatus().ticket;assert.notEqual(late,ticket);
  btn('Twitch').click();waitConfirm.resolve(true);
  await until(()=>broadcast().some(c=>c.name==='broadcastYouTubeStop'&&c.args[0]===late));
  await until(()=>f.a.broadcastYouTubeStatus().state==='stopped');assert.equal(f.server().listening,false);
  assert.equal(f.opens(),1);assert.equal(f.tokenCalls.length,1);assert.equal(f.fetchCalls.length,1);
  // World change invalidates a pending approval before the native picker or
  // listener can run. Explicit main lifecycle cleanup is simulated here.
  btn('YouTube').click();await until(()=>field('YouTube read-only panel'));fill();waitConfirm={};
  begin().click();await until(()=>waitConfirm.resolve);
  const stale=f.a.broadcastYouTubeStatus().ticket,chooses=f.chooses();
  world='world-two';f.change({worldId:world,instance:{}});f.manager.clear();await update();waitConfirm.resolve(true);await tick();
  assert.equal(f.a.broadcastYouTubeStatus().state,'idle');assert.equal(f.chooses(),chooses);assert.ok(!broadcast().some(c=>c.world==='world-two'));
  assert.equal(field('Broadcast District'),null);
  waitConfirm=null;await openPanel();fill();begin().click();await until(()=>panel.textContent.includes('Ready to open official Google authorization'));
  const fresh=f.a.broadcastYouTubeStatus().ticket;assert.notEqual(fresh,stale);assert.notEqual(fresh,late);
  await assert.rejects(f.a.broadcastYouTubeOpen(stale));assert.throws(()=>f.a.broadcastYouTubeDrain(stale));assert.throws(()=>f.a.broadcastYouTubeStop(stale));
  assert.equal(f.a.broadcastYouTubeStatus().ticket,fresh);
  btn('Twitch').click();await until(()=>f.a.broadcastYouTubeStatus().state==='stopped');
  assert.deepEqual(broadcast().filter(c=>c.world==='world-two'&&c.name==='broadcastYouTubeStop').map(c=>c.args),[[fresh]]);
  assert.equal(f.tokenCalls.length,1);assert.equal(f.fetchCalls.length,1);assert.equal(f.opens(),1);
  safe(calls);safe(results);cleanDom();
  const wire=new URLSearchParams(f.tokenCalls[0].payload.toString()),rendererEvidence=JSON.stringify({calls,results,dom:panel.outerHTML});
  for(const secret of [f.file,url.searchParams.get('state'),url.searchParams.get('code_challenge'),wire.get('code_verifier')]){
    assert.ok(secret);assert.equal(rendererEvidence.includes(secret),false);
  }
  assert.deepEqual(fs.readdirSync(f.folder),['client.json']);assert.equal(fs.readFileSync(f.file,'utf8'),JSON.stringify(config));
  assert.deepEqual(calls.filter(c=>c.name.startsWith('weather')).map(c=>[c.name,c.args]),[['weatherGet',[]]]);
  assert.deepEqual([...new Set(calls.map(c=>c.name))].filter(name=>!['summary','displayGet','weatherGet','cinematicGet','harnessState','caseBook','researchList','buildings','broadcastYouTubeBegin','broadcastYouTubeOpen','broadcastYouTubeStatus','broadcastYouTubePoll','broadcastYouTubeDrain','broadcastYouTubeStop'].includes(name)),[]);
});
