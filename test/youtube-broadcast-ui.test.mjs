import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
const A='01234567-89ab-cdef-0123-456789abcdef',B='01234567-89ab-cdef-0123-456789abcdea';
const view=(state,extra={})=>({state,ticket:state==='idle'?null:A,busy:false,queuedEvents:0,gap:false,reason:null,...extra});
const CHAT='FixtureLiveChat_9Q=';
const at=Date.parse('2026-12-25T00:00:00Z');
test('YouTube tab uses actual Broadcast route and only intentional native actions; provider switch wipes and stops exact owned session',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const calls=[];let world='w1',update,current=view('idle'),delayBegin=false,releaseBegin,malformed=false;
  const call=async(name,...args)=>{
    calls.push({name,args,world});
    if(name==='summary')return {worldId:world,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
    if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
    if(name==='broadcastYouTubeBegin'){
      assert.deepEqual(args,[{liveChatId:CHAT}]);
      if(delayBegin)return new Promise(resolve=>{releaseBegin=()=>resolve(view('awaiting-browser',{ticket:B}));});
      current=view('awaiting-browser');
      return malformed?{...current,authorizationUrl:'https://not-google.invalid/',clientSecret:'fixture-private-never-render'}:current;
    }
    if(name==='broadcastYouTubeOpen'){assert.deepEqual(args,[A]);current=view('awaiting-authorization');return current;}
    if(name==='broadcastYouTubeStatus')return current;
    if(name==='broadcastYouTubePoll'){assert.deepEqual(args,[A]);current=view('reading',{queuedEvents:100});return current;}
    if(name==='broadcastYouTubeDrain'){assert.deepEqual(args,[A]);current=view('reading',{gap:true});
      return {view:current,events:[...Array.from({length:99},(_,i)=>({text:'Fixture '+i,receivedAtMs:at})),{text:'<img src=x onerror=alert(1)> !dance',receivedAtMs:at}]};}
    if(name==='broadcastYouTubeStop'){assert.ok([A,B].includes(args[0]));return view('stopped',{ticket:args[0]});}
    throw Error('Unavailable fixture operation: '+name);
  };
  window.mall={call,scopedCall:async(id,...args)=>{assert.equal(id,world);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?youtube-broadcast-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const broadcast=()=>calls.filter(c=>c.name.startsWith('broadcast'));
  const fill=()=>{
    const f=field('Public YouTube live chat ID');f.value=CHAT;f.dispatchEvent(new window.Event('input'));
    const check=field('Request read-only YouTube authorization');check.checked=true;check.dispatchEvent(new window.Event('change'));
  };
  (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Twitch read-only panel'));
  assert.equal(broadcast().length,0);btn('YouTube').click();await until(()=>field('YouTube read-only panel'));
  assert.equal(broadcast().length,0);assert.equal(field('Twitch read-only panel'),null);
  assert.equal(panel.querySelector('a'),null);assert.equal(panel.querySelector('input[type=password]'),null);
  const begin=()=>btn('Choose Desktop configuration and request authorization');
  assert.equal(begin().disabled,true);fill();assert.equal(begin().disabled,false);
  const input=field('Public YouTube live chat ID');input.value='OtherLiveChat';input.dispatchEvent(new window.Event('input'));
  assert.equal(field('Request read-only YouTube authorization').checked,false);assert.equal(begin().disabled,true);fill();
  assert.equal(btn('Open official Google authorization').disabled,true);begin().click();
  await until(()=>panel.textContent.includes('Ready to open official Google authorization'));
  assert.deepEqual(broadcast().map(c=>c.name),['broadcastYouTubeBegin']);
  assert.equal(panel.querySelector('a'),null);btn('Open official Google authorization').click();
  await until(()=>panel.textContent.includes('Waiting for your Google authorization'));
  assert.equal(btn('Open official Google authorization').disabled,true);assert.equal(btn('Poll YouTube live chat').disabled,true);
  assert.deepEqual(broadcast().map(c=>c.name),['broadcastYouTubeBegin','broadcastYouTubeOpen']);
  current=view('reading');btn('Refresh YouTube status').click();await until(()=>panel.textContent.includes('YouTube read-only session ready'));
  btn('Poll YouTube live chat').click();await until(()=>panel.textContent.includes('Buffered local messages: 100'));
  btn('Read buffered YouTube messages').click();await until(()=>panel.textContent.includes('<img src=x onerror=alert(1)>'));
  assert.equal(field('YouTube received text').children.length,50);assert.equal(field('YouTube received text').querySelector('img'),null);
  assert.match(panel.textContent,/YouTube · 2026-12-25T00:00:00.000Z/);assert.match(panel.textContent,/gap was reported/);
  btn('Twitch').click();await until(()=>broadcast().some(c=>c.name==='broadcastYouTubeStop'&&c.args[0]===A));
  assert.equal(field('YouTube read-only panel'),null);assert.doesNotMatch(panel.textContent,/onerror=alert|Buffered local messages: 100/);
  assert.ok(!broadcast().some(c=>c.name.startsWith('broadcastTwitch')));
  btn('YouTube').click();await until(()=>field('YouTube read-only panel'));
  fill();delayBegin=true;begin().click();await until(()=>releaseBegin);
  btn('Twitch').click();releaseBegin();await until(()=>broadcast().some(c=>c.name==='broadcastYouTubeStop'&&c.args[0]===B));
  assert.equal(field('YouTube read-only panel'),null);assert.ok(!broadcast().some(c=>c.name.startsWith('broadcastTwitch')));
  btn('YouTube').click();await until(()=>field('YouTube read-only panel'));fill();releaseBegin=null;begin().click();await until(()=>releaseBegin);
  world='w2';await update();releaseBegin();await new Promise(r=>setTimeout(r,20));
  assert.equal(field('Broadcast District'),null);assert.ok(!broadcast().some(c=>c.world==='w2'));
  (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Twitch read-only panel'));btn('YouTube').click();await until(()=>field('YouTube read-only panel'));
  delayBegin=false;malformed=true;fill();begin().click();await until(()=>panel.textContent.includes('YouTube connection status could not be verified'));
  assert.doesNotMatch(panel.textContent,/not-google|fixture-private/);assert.ok(broadcast().some(c=>c.world==='w2'&&c.name==='broadcastYouTubeStop'&&c.args[0]===A));
});

test('YouTube controls never adopt foreign replies; observational status needs fresh explicit same-ticket claim; cleanup block and terminal null handled',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML('<html><body></body></html>');Object.assign(globalThis,{window,document:window.document});
  const {youtubeBroadcastPanel}=await import('../src/ui/youtube-broadcast-panel.mjs');
  const node=(tag,value,attrs={})=>{const x=document.createElement(tag);if(value!=null)x.textContent=value;for(const [k,v] of Object.entries(attrs))if(v!==false)x.setAttribute(k,String(v));return x;};
  const button=(label,fn)=>{const x=node('button',label);x.addEventListener('click',fn);return x;};
  const row=(...children)=>{const x=node('div');x.append(...children);return x;};
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  function mount(operation,response,{statuses,late=false}={}){
    const calls=[];let destroy,release,entered=false;
    const baseState=operation==='open'?'awaiting-browser':'reading';
    const queue=statuses??[view(baseState),view(baseState)];
    const call=async(name,...args)=>{
      calls.push({name,args});
      if(name==='broadcastYouTubeStatus'){
        const next=queue.shift();if(next==='late')return new Promise(resolve=>{release=resolve;});return next;
      }
      const wanted={broadcastYouTubeOpen:'open',broadcastYouTubePoll:'poll',broadcastYouTubeDrain:'drain',broadcastYouTubeStop:'stop'}[name];
      if(wanted===operation&&!entered){entered=true;if(late)return new Promise(resolve=>{release=resolve;});return response;}
      if(name==='broadcastYouTubeStop')return view('stopped',{ticket:null});
      assert.fail('Unexpected action '+name);
    };
    const section=youtubeBroadcastPanel({call,node,button,row,text:v=>node('p',v),registerCleanup:fn=>{destroy=fn;}});document.body.append(section);
    return {section,calls,btn:label=>[...section.querySelectorAll('button')].find(b=>b.textContent===label),
      field:label=>section.querySelector('[aria-label="'+label+'"]'),close:()=>{destroy();section.remove();},release:response=>release(response)};
  }
  const labels={open:'Open official Google authorization',poll:'Poll YouTube live chat',drain:'Read buffered YouTube messages',stop:'Stop YouTube session'};
  const responseFor=(kind,v)=>kind==='drain'?{view:v,events:[{text:'FOREIGN CHAT',receivedAtMs:at}]}:v;
  for(const kind of Object.keys(labels)){
    for(const state of ['reading','stopped']){
      const f=mount(kind,responseFor(kind,view(state,{ticket:B})));
      f.btn('Refresh YouTube status').click();await tick();assert.equal(f.btn(labels[kind]).disabled,true);
      f.btn('Manage reported YouTube session').click();await tick();assert.equal(f.btn(labels[kind]).disabled,false);
      f.btn(labels[kind]).click();await tick();
      assert.match(f.section.textContent,kind==='stop'?/stop could not be verified/:/connection status could not be verified/);
      assert.doesNotMatch(f.section.textContent,/FOREIGN CHAT/);f.close();
      assert.ok(f.calls.filter(c=>c.name!=='broadcastYouTubeStatus').every(c=>c.args[0]===A));
    }
    const f=mount(kind,responseFor(kind,view('stopped',{ticket:null})));
    f.btn('Refresh YouTube status').click();await tick();f.btn('Manage reported YouTube session').click();await tick();f.btn(labels[kind]).click();await tick();
    assert.match(f.section.textContent,/Stopped\./);assert.doesNotMatch(f.section.textContent,/could not be verified|FOREIGN CHAT/);f.close();
  }
  for(const kind of Object.keys(labels)){
    const late=mount(kind,responseFor(kind,view('stopped',{ticket:B})),{late:true});
    late.btn('Refresh YouTube status').click();await tick();late.btn('Manage reported YouTube session').click();await tick();
    late.btn(labels[kind]).click();await tick();late.close();late.release(responseFor(kind,view('stopped',{ticket:B})));await tick();
    assert.ok(late.calls.filter(c=>c.name==='broadcastYouTubeStop').length>0);
    assert.ok(late.calls.filter(c=>c.name!=='broadcastYouTubeStatus').every(c=>c.args[0]===A));
    assert.doesNotMatch(late.section.textContent,/FOREIGN CHAT/);
  }
  const observed=mount('status',null,{statuses:[view('reading',{ticket:B})]});
  observed.btn('Refresh YouTube status').click();await tick();assert.match(observed.section.textContent,/Reported session only/);
  assert.equal(observed.btn('Stop YouTube session').disabled,true);observed.close();assert.deepEqual(observed.calls.map(c=>c.name),['broadcastYouTubeStatus']);
  const stale=mount('status',null,{statuses:['late']});stale.btn('Refresh YouTube status').click();await tick();stale.close();stale.release(view('reading',{ticket:B}));await tick();
  assert.deepEqual(stale.calls.map(c=>c.name),['broadcastYouTubeStatus']);
  const changed=mount('status',null,{statuses:[view('reading',{ticket:A}),view('reading',{ticket:B})]});
  changed.btn('Refresh YouTube status').click();await tick();changed.btn('Manage reported YouTube session').click();await tick();assert.match(changed.section.textContent,/could not be verified/);changed.close();assert.deepEqual(changed.calls.map(c=>c.name),['broadcastYouTubeStatus','broadcastYouTubeStatus']);
  const blocked=mount('status',null,{statuses:[view('failed',{ticket:null,gap:true,reason:'cleanup-failed'})]});
  blocked.btn('Refresh YouTube status').click();await tick();blocked.field('Public YouTube live chat ID').value=CHAT;const check=blocked.field('Request read-only YouTube authorization');check.checked=true;check.dispatchEvent(new window.Event('change'));
  assert.equal(blocked.btn('Choose Desktop configuration and request authorization').disabled,true);assert.match(blocked.section.textContent,/Cleanup could not be fully verified/);blocked.close();
});
