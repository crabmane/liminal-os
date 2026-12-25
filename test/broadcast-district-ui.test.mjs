import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';

const ticket='01234567-89ab-cdef-0123-456789abcdef',second='01234567-89ab-cdef-0123-456789abcdea';
const view=(state,extra={})=>({state,ticket:state==='idle'||state==='stopped'?null:ticket,busy:false,device:null,queuedEvents:0,gap:false,reason:null,...extra});
const authView=(t=ticket)=>view('awaiting-authorization',{ticket:t,device:{verificationUri:'https://www.twitch.tv/activate',userCode:'ABCD-EFGH'}});
test('accessible Broadcast District uses only explicit scoped read-only controls, literal text, stop and detach cleanup',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  let activeWorld='world-one',current=view('idle'),delayBegin=false,releaseBegin,invalidActivation=false,update;
  const calls=[];
  const call=async(name,...args)=>{
    calls.push({name,args,world:activeWorld});
    if(name==='summary')return {worldId:activeWorld,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
    if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
    if(name==='broadcastTwitchStatus')return current;
    if(name==='broadcastTwitchBegin'){
      assert.deepEqual(args,[{clientId:'PublicClientQ7x9mK2v',broadcasterId:'12345',readAsUserId:'67890'}]);
      if(delayBegin)return new Promise(resolve=>{releaseBegin=()=>resolve(authView(second));});
      current=invalidActivation?view('awaiting-authorization',{device:{verificationUri:'https://not-twitch.invalid/activate',userCode:'ABCD-EFGH'}}):authView();return current;
    }
    if(name==='broadcastTwitchPoll'){assert.deepEqual(args,[ticket]);current=view('receiving',{queuedEvents:1});return current;}
    if(name==='broadcastTwitchDrain'){
      assert.deepEqual(args,[ticket]);current=view('receiving',{gap:true});
      return {view:current,events:[...Array.from({length:99},(_,i)=>({text:'Fixture '+i,receivedAtMs:Date.parse('2026-12-25T00:00:00Z')})),{text:'<img src=x onerror=alert(1)> !lights',receivedAtMs:Date.parse('2026-12-25T00:00:00Z')}]};
    }
    if(name==='broadcastTwitchStop'){assert.ok([ticket,second].includes(args[0]));current=view('stopped',{reason:'cleanup-failed',gap:true});return current;}
    throw Error('Unavailable fixture capability: '+name);
  };
  window.mall={call,scopedCall:async(worldId,...args)=>{assert.equal(worldId,activeWorld);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?broadcast-district-ui');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const back=()=>[...panel.querySelectorAll('button')].find(x=>x.textContent.startsWith('Back to ')).click();
  const broadcasts=()=>calls.filter(x=>x.name.startsWith('broadcastTwitch'));
  const fill=()=>{
    for(const [label,value] of [['Public Twitch client ID','PublicClientQ7x9mK2v'],['Twitch broadcaster numeric ID','12345'],['Twitch read-as numeric user ID','67890']]){
      const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));
    }
    const consent=field('Request read-only Twitch device authorization');consent.checked=true;consent.dispatchEvent(new window.Event('change'));
  };
  (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Broadcast District'));
  assert.equal(broadcasts().length,0);assert.equal(btn('Request Twitch device authorization').disabled,true);
  assert.equal(panel.querySelector('input[type=password]'),null);assert.equal(panel.querySelector('a'),null);
  fill();assert.equal(btn('Request Twitch device authorization').disabled,false);
  btn('Request Twitch device authorization').click();await until(()=>panel.textContent.includes('ABCD-EFGH'));
  assert.match(panel.textContent,/https:\/\/www\.twitch\.tv\/activate/);assert.equal(panel.querySelector('a'),null);
  assert.deepEqual(broadcasts().map(x=>x.name),['broadcastTwitchBegin']);
  btn('Check authorization').click();await until(()=>panel.textContent.includes('Receiving Twitch chat'));
  assert.doesNotMatch(panel.textContent,/ABCD-EFGH/);
  btn('Read buffered Twitch messages').click();await until(()=>panel.textContent.includes('<img src=x onerror=alert(1)>'));
  assert.equal(field('Twitch received text').querySelector('img'),null);assert.equal(field('Twitch received text').children.length,50);
  assert.match(panel.textContent,/Twitch · 2026-12-25T00:00:00.000Z/);
  assert.match(panel.textContent,/gap was reported/);
  assert.deepEqual(broadcasts().map(x=>x.name),['broadcastTwitchBegin','broadcastTwitchPoll','broadcastTwitchDrain']);
  btn('Stop Twitch session').click();await until(()=>panel.textContent.includes('Cleanup could not be fully verified'));
  assert.doesNotMatch(panel.textContent,/<img src=x|ABCD-EFGH/);
  back();(await until(()=>btn('Station desktop'))).click();(await until(()=>btn('Broadcast District'))).click();await until(()=>field('Broadcast District'));
  assert.equal(broadcasts().length,4);fill();
  btn('Request Twitch device authorization').click();await until(()=>panel.textContent.includes('ABCD-EFGH'));
  back();await until(()=>broadcasts().filter(x=>x.name==='broadcastTwitchStop').length===2);
  assert.doesNotMatch(panel.textContent,/ABCD-EFGH/);
  // A pending Begin has no ticket yet. A detached late reply must stop its
  // specific returned ticket, without drawing a code or stopping a new one.
  (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Broadcast District'));
  fill();delayBegin=true;btn('Request Twitch device authorization').click();await until(()=>releaseBegin);
  back();releaseBegin();
  await until(()=>broadcasts().some(x=>x.name==='broadcastTwitchStop'&&x.args[0]===second));
  assert.doesNotMatch(panel.textContent,/ABCD-EFGH/);
  // World switch detaches the previous panel; production manager separately
  // enforces scope and closes its owned connection during switch.
  (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Broadcast District'));
  assert.equal(btn('Request Twitch device authorization').disabled,true);
  fill();releaseBegin=null;btn('Request Twitch device authorization').click();await until(()=>releaseBegin);
  activeWorld='world-two';await update();releaseBegin();
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(field('Broadcast District'),null);assert.doesNotMatch(panel.textContent,/ABCD-EFGH/);
  assert.ok(!broadcasts().some(x=>x.world==='world-two'));
  // Malformed activation data from an otherwise scoped synthetic backend is
  // never rendered as a URL/code; the exact known ticket is stopped.
  (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Broadcast District'));
  fill();delayBegin=false;invalidActivation=true;btn('Request Twitch device authorization').click();
  await until(()=>panel.textContent.includes('Connection status could not be verified'));
  assert.doesNotMatch(panel.textContent,/not-twitch|ABCD-EFGH/);
  assert.equal(btn('Request Twitch device authorization').disabled,true);
  assert.ok(broadcasts().some(x=>x.world==='world-two'&&x.name==='broadcastTwitchStop'&&x.args[0]===ticket));
});

test('Poll, Drain and Stop refuse foreign tickets including terminal responses; only the known ticket may be cleaned up',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML('<html><body></body></html>');
  Object.assign(globalThis,{window,document:window.document});
  const {broadcastPanel}=await import('../src/ui/broadcast-panel.mjs');
  const node=(tag,value,attrs={})=>{const x=document.createElement(tag);if(value!==null&&value!==undefined)x.textContent=value;for(const [k,v] of Object.entries(attrs))if(v!==false)x.setAttribute(k,String(v));return x;};
  const button=(label,fn)=>{const x=node('button',label);x.addEventListener('click',fn);return x;};
  const row=(...children)=>{const x=node('div');x.append(...children);return x;};
  const text=value=>node('p',value);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  async function mount(operation,response,late=false){
    const calls=[];let destroy,release,entered=false;
    const call=async(name,...args)=>{
      calls.push({name,args});
      if(name==='broadcastTwitchStatus')return operation==='poll'?authView():view('receiving');
      if(name==='broadcastTwitchPoll'||name==='broadcastTwitchDrain'||name==='broadcastTwitchStop'){
        const wanted=name==='broadcastTwitchPoll'?'poll':name==='broadcastTwitchDrain'?'drain':'stop';
        if(wanted===operation&&!entered){entered=true;if(late)return new Promise(resolve=>{release=()=>resolve(response);});return response;}
        return view('stopped');
      }
      assert.fail('Unexpected action '+name);
    };
    const section=broadcastPanel({call,node,button,row,text,box:row,registerCleanup:fn=>{destroy=fn;}});
    document.body.append(section);
    const btn=label=>[...section.querySelectorAll('button')].find(x=>x.textContent===label);
    btn('Refresh connection status').click();await tick();
    assert.equal(btn('Stop Twitch session').disabled,true);
    btn('Manage reported session').click();await tick();
    const label={poll:'Check authorization',drain:'Read buffered Twitch messages',stop:'Stop Twitch session'}[operation];
    assert.equal(btn(label).disabled,false);btn(label).click();await tick();
    if(late){destroy();section.remove();release();await tick();}
    return {calls,section,cleanup:()=>{destroy();section.remove();}};
  }
  const responseFor=(operation,v)=>operation==='drain'?{view:v,events:[{text:'FOREIGN CHAT',receivedAtMs:0}]}:v;
  for(const operation of ['poll','drain','stop']){
    for(const state of ['receiving','stopped']){
      const result=await mount(operation,responseFor(operation,view(state,{ticket:second})));
      assert.match(result.section.textContent,operation==='stop'?/Stop could not be verified/:/Connection status could not be verified/);
      assert.doesNotMatch(result.section.textContent,/FOREIGN CHAT|Receiving Twitch chat\./);
      assert.ok(result.calls.filter(c=>c.name==='broadcastTwitchStop').every(c=>c.args[0]===ticket));
      result.cleanup();
      assert.ok(result.calls.filter(c=>c.name==='broadcastTwitchStop').every(c=>c.args[0]===ticket));
    }
    const terminalNull=await mount(operation,responseFor(operation,view('stopped')));
    assert.match(terminalNull.section.textContent,/Stopped\./);
    assert.doesNotMatch(terminalNull.section.textContent,/could not be verified|FOREIGN CHAT/);
    terminalNull.cleanup();
    assert.ok(terminalNull.calls.filter(c=>c.name==='broadcastTwitchStop').every(c=>c.args[0]===ticket));
  }
  for(const operation of ['poll','drain','stop']){
    const detached=await mount(operation,responseFor(operation,view('stopped',{ticket:second})),true);
    assert.ok(detached.calls.filter(c=>c.name==='broadcastTwitchStop').length>0);
    assert.ok(detached.calls.filter(c=>c.name==='broadcastTwitchStop').every(c=>c.args[0]===ticket));
    assert.doesNotMatch(detached.section.textContent,/FOREIGN CHAT|ABCD-EFGH/);
  }
});

test('status is observational until an explicit same-ticket claim; stale status, consent edits and cleanup-blocked state fail closed',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML('<html><body></body></html>');Object.assign(globalThis,{window,document:window.document});
  const {broadcastPanel}=await import('../src/ui/broadcast-panel.mjs');
  const node=(tag,value,attrs={})=>{const x=document.createElement(tag);if(value!=null)x.textContent=value;for(const [k,v] of Object.entries(attrs))if(v!==false)x.setAttribute(k,String(v));return x;};
  const button=(label,fn)=>{const x=node('button',label);x.addEventListener('click',fn);return x;};
  const row=(...children)=>{const x=node('div');x.append(...children);return x;};
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  function mount(responses){
    const calls=[];let destroy,release;
    const call=async(name,...args)=>{
      calls.push({name,args});
      if(name==='broadcastTwitchStatus'){
        const response=responses.shift();
        if(response==='late')return new Promise(resolve=>{release=resolve;});
        return response;
      }
      if(name==='broadcastTwitchStop')return view('stopped');
      assert.fail('Unexpected action '+name);
    };
    const section=broadcastPanel({call,node,button,row,text:v=>node('p',v),box:row,registerCleanup:fn=>{destroy=fn;}});document.body.append(section);
    return {section,calls,btn:label=>[...section.querySelectorAll('button')].find(b=>b.textContent===label),
      field:label=>section.querySelector('[aria-label="'+label+'"]'),close:()=>{destroy();section.remove();},release:response=>release(response)};
  }
  const late=mount(['late']);
  late.btn('Refresh connection status').click();await tick();late.close();late.release(authView(second));await tick();
  assert.deepEqual(late.calls.map(c=>c.name),['broadcastTwitchStatus']);
  assert.doesNotMatch(late.section.textContent,/ABCD-EFGH/);
  const observed=mount([authView(second)]);
  observed.btn('Refresh connection status').click();await tick();
  assert.match(observed.section.textContent,/Reported session only/);assert.doesNotMatch(observed.section.textContent,/ABCD-EFGH/);
  assert.equal(observed.btn('Stop Twitch session').disabled,true);assert.equal(observed.btn('Check authorization').disabled,true);
  observed.close();assert.deepEqual(observed.calls.map(c=>c.name),['broadcastTwitchStatus']);
  const changed=mount([authView(ticket),authView(second)]);
  changed.btn('Refresh connection status').click();await tick();changed.btn('Manage reported session').click();await tick();
  assert.match(changed.section.textContent,/Connection status could not be verified/);changed.close();
  assert.deepEqual(changed.calls.map(c=>c.name),['broadcastTwitchStatus','broadcastTwitchStatus']);
  const claimed=mount([authView(ticket),authView(ticket)]);
  claimed.btn('Refresh connection status').click();await tick();claimed.btn('Manage reported session').click();await tick();
  assert.match(claimed.section.textContent,/ABCD-EFGH/);assert.equal(claimed.btn('Stop Twitch session').disabled,false);
  claimed.close();assert.deepEqual(claimed.calls.at(-1),{name:'broadcastTwitchStop',args:[ticket]});
  const blocked=mount([view('failed',{ticket:null,gap:true,reason:'cleanup-failed'})]);
  for(const [label,value] of [['Public Twitch client ID','PublicClientQ7x9mK2v'],['Twitch broadcaster numeric ID','12345'],['Twitch read-as numeric user ID','67890']]){
    const f=blocked.field(label);f.value=value;f.dispatchEvent(new window.Event('input'));
  }
  const consent=blocked.field('Request read-only Twitch device authorization');consent.checked=true;consent.dispatchEvent(new window.Event('change'));
  assert.equal(blocked.btn('Request Twitch device authorization').disabled,false);
  const edited=blocked.field('Twitch broadcaster numeric ID');edited.value='12346';edited.dispatchEvent(new window.Event('input'));
  assert.equal(consent.checked,false);assert.equal(blocked.btn('Request Twitch device authorization').disabled,true);
  consent.checked=true;consent.dispatchEvent(new window.Event('change'));
  blocked.btn('Refresh connection status').click();await tick();
  assert.match(blocked.section.textContent,/cleanup/i);assert.equal(blocked.btn('Request Twitch device authorization').disabled,true);
  blocked.close();assert.deepEqual(blocked.calls.map(c=>c.name),['broadcastTwitchStatus']);
});
