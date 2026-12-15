import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const view={simulation:true,tick:1,tickMs:30000,jobs:{auto:'Role default'},resources:{rations:30,power:22,parts:5},
  crew:[{id:'a',label:'Ada',role:'Builder',faction:'lantern',working:false,duty:'job',job:'auto',energy:70,mood:55,social:40},
    {id:'b',label:'Bo',role:'Reviewer',faction:'lantern',working:false,duty:'rest',job:'auto',energy:20,mood:35,social:60}],
  factions:[{id:'lantern',name:'Lantern Guild',color:'#ffcf6e',motto:'',members:2}],relations:[],events:[]};

// Talking to the crew: the roster and the avatars open the chat, and a message goes out only on approval.
test('crew chat opens from the roster or an avatar and sends one approved message to the chosen route',async(t)=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  const calls=[], log=[];
  window.mall={call:async(name,...args)=>{
    calls.push([name,...args]);
    if(name==='summary')return {worldLabel:'W',projects:[{id:'p1',label:'Sample'}],receipts:[],jobs:[],paused:false,events:[]};
    if(name==='staffSummary')return {profiles:[{id:'a',label:'Ada',role:'Builder'},{id:'b',label:'Bo',role:'Reviewer'}],sessions:[]};
    if(name==='colonySummary')return view;
    if(name==='crewChatLog')return log;
    if(name==='models')return [{name:'llama3.2:3b',digest:'x'}];
    if(name==='crewChat'){log.push({who:'you',route:'ollama',model:'llama3.2:3b',text:args[2].text},{who:'crew',route:'ollama',model:'llama3.2:3b',text:'Resting, but glad of the company.'});
      return {log,route:'ollama',model:'llama3.2:3b'};}
    throw Error('unexpected '+name);
  }};
  await import('../src/ui/app.mjs?chat');
  const until=async(ok,label)=>{for(let i=0;i<80;i++){if(ok())return;await new Promise((r)=>setTimeout(r,5));}assert.fail(label);};
  const panel=document.getElementById('panel');
  await until(()=>document.querySelector('[aria-label="Talk to Bo"]'),'talk button in roster');
  assert.doesNotMatch(document.querySelector('.crew-dock').textContent,/#\d/);
  document.querySelector('[aria-label="Talk to Bo"]').click();
  await until(()=>panel.querySelector('[aria-label="Message to Bo"]'),'chat panel for Bo');
  assert.match(panel.textContent,/^Crew chat/);
  assert.match(panel.textContent,/can only talk/);
  assert.match(panel.textContent,/No messages yet. Say hello to Bo/);
  const send=()=>[...panel.querySelectorAll('button')].find((b)=>b.textContent.startsWith('Approve and send'));
  assert.equal(send().textContent,'Approve and send to Local Ollama');
  assert.ok(send().disabled,'no model, no send');
  [...panel.querySelectorAll('button')].find((b)=>b.textContent==='Find installed models').click();
  await until(()=>panel.querySelector('[aria-label="Chat model"]'),'model list');
  const field=panel.querySelector('[aria-label="Message to Bo"]');
  field.value='How was the shift?';field.dispatchEvent(new window.Event('input'));
  assert.equal(send().disabled,false);
  assert.equal(calls.some((c)=>c[0]==='crewChat'),false,'typing sends nothing');
  send().click();
  await until(()=>panel.textContent.includes('glad of the company'),'reply shown');
  assert.deepEqual(calls.find((c)=>c[0]==='crewChat').slice(1),['p1','b',{text:'How was the shift?',route:'ollama',model:'llama3.2:3b',approved:true}]);
  assert.match(panel.textContent,/Bo \(llama3\.2:3b · Local Ollama\)/);
  assert.equal(panel.querySelector('[aria-label="Message to Bo"]').value,'','the draft clears after a reply');
  // An avatar on the floor opens its inspect card, and the card's Talk opens the same chat.
  document.querySelector('[data-crew="a"]').dispatchEvent(new window.Event('click'));
  await until(()=>document.querySelector('#inspect[data-kind="crew"]')?.textContent.includes('Ada'),'inspect card for Ada');
  assert.equal(document.querySelector('[data-crew="a"]').getAttribute('class'),'prop crew picked','the picked colonist is marked on the map');
  document.querySelector('[aria-label="Talk to Ada (inspect card)"]').click();
  await until(()=>panel.querySelector('[aria-label="Message to Ada"]'),'chat panel for Ada');
  const route=panel.querySelector('[aria-label="Model route"]');
  route.querySelector('option[selected]').removeAttribute('selected');route.querySelector('option[value="claude-code"]').selected=true;route.dispatchEvent(new window.Event('change'));
  await until(()=>send()?.textContent==='Approve and send to Claude Code','Claude Code route');
  assert.match(panel.textContent,/sends this conversation[^.]*to Anthropic under your sign-in/);
});

test('no test in this file leaves its window or document behind',()=>{
  assert.equal(Object.hasOwn(globalThis,'document'),false);
  assert.equal(Object.hasOwn(globalThis,'window'),false);
});
