import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';

test('actual HR Training Academy saves only explicit approved, scoped coaching and opens Archive history',async t=>{
  keepGlobals(t,'window','document');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-feedback-ui-'));
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  const hub=new HarnessHub();
  t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:'w',root,paused:true}));
  const summary={worldId:'w',worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
  const calls=[];
  window.mall={
    call:async(key,...args)=>{calls.push(key);return key==='summary'?{...summary}:api[key](...args);},
    onUpdate(){},onHarness(){},
  };
  const lead=api.harnessAgentCreate({name:'Atlas',profession:'Architect',provider:{kind:'scripted'}});
  const other=api.harnessAgentCreate({name:'Ren',profession:'Archivist',provider:{kind:'scripted'}});
  const one=api.harnessProjectCreate({name:'Launch Site'});
  const before=api.harnessState();
  await import('../src/ui/app.mjs?enterprise-feedback');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async fn=>{
    for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}
    assert.fail(panel.textContent+document.getElementById('notice').textContent);
  };
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const select=(label,value)=>{
    const s=field(label);
    for(const opt of s.options)opt.removeAttribute('selected');
    [...s.options].find(opt=>opt.value===value).selected=true;
    assert.equal(s.value,value);
    s.dispatchEvent(new window.Event('change'));
  };
  const write=(label,value)=>{
    const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));
  };
  await until(()=>document.querySelector('[data-colony-crew="h:'+lead.id+'"]'));
  document.querySelector('#district-strip [data-district="residential"]').click();
  btn('HR Department').click();
  (await until(()=>btn('Open Training Academy')));
  assert.equal(calls.filter(k=>k==='harnessFeedbackList').length,0,'HR remains lazy');
  btn('Open Training Academy').click();
  await until(()=>btn('Approve and save feedback'));
  assert.equal(btn('Approve and save feedback').disabled,true);
  select('Training employee',lead.id);
  await until(()=>panel.textContent.includes('Saved feedback (0)'));
  write('Feedback title','Use a clearer <b>heading</b>');
  write('Feedback text','Use plain language instead of slogans.');
  let check=field('Approve storing this feedback');check.checked=true;check.dispatchEvent(new window.Event('change'));
  assert.equal(btn('Approve and save feedback').disabled,true,'no implicit general scope');
  select('Training scope',one.id);
  assert.equal(check.checked,false,'scope change invalidates approval');
  assert.equal(btn('Approve and save feedback').disabled,true);
  check.checked=true;check.dispatchEvent(new window.Event('change'));
  assert.equal(btn('Approve and save feedback').disabled,false);
  btn('Approve and save feedback').click();
  await until(()=>panel.textContent.includes('Saved feedback (1)'));
  const saved=api.harnessFeedbackList({agentId:lead.id}).memories[0];
  assert.equal(saved.projectId,one.id);
  assert.equal(saved.title,'Use a clearer <b>heading</b>');
  assert.equal(panel.querySelector('.training-academy b'),null,'no markup injection');
  assert.equal(check.checked,false);
  assert.equal(api.harnessFeedbackList({agentId:other.id}).total,0);
  assert.match(panel.textContent,/Project: Launch Site/);
  assert.deepEqual(api.harnessState().tasks,before.tasks,'no dispatch');
  assert.deepEqual(api.harnessState().approvals,before.approvals,'no authority change');
  assert.deepEqual(api.harnessState().agents,before.agents,'no employee profile or progression changes');
  select('Training scope','general');
  write('Feedback title','General coaching');
  write('Feedback text','Prefer a short, factual response.');
  check.checked=true;check.dispatchEvent(new window.Event('change'));
  btn('Approve and save feedback').click();
  await until(()=>panel.textContent.includes('Saved feedback (2)'));
  assert.equal(api.harnessFeedbackList({agentId:lead.id,projectId:null}).total,1);
  const projectBox=[...panel.querySelectorAll('.training-academy .readout')].find(x=>x.textContent.includes(saved.title));
  projectBox.querySelector('button').click();
  await until(()=>panel.querySelector('[data-open-memory="'+saved.id+'"]'));
  assert.match(panel.textContent,/Use plain language instead of slogans/);
  assert.equal(api.harnessMemory(saved.id).history.length,1);
});
