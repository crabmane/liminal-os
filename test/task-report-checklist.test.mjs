import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {parseTaskReportChecklist as parse} from '../src/ui/task-report-checklist.mjs';
const packet=(...labels)=>['liminal-checklist/1',...labels.map(x=>'- [ ] '+x),'end-checklist'].join('\n');
test('whole bounded checklist format refuses ambiguous/truncated/control/markup/duplicate data',()=>{
  assert.deepEqual(parse(packet('Verify the paper','检查说明','Review café')),['Verify the paper','检查说明','Review café']);
  const visible=['Review: café','Καλημέρα','בדוק מסמך','Check 🧪 results','Inspect cafe\u0301'];
  assert.deepEqual(parse(packet(...visible)),visible);
  for(const cp of [0x034f,0x115f,0x1160,0x17b4,0x180b,0x3164,0xfe00,0xfe0f,0xffa0,0xe0100]){
    const hidden=String.fromCodePoint(cp);
    assert.equal(parse(packet('Read evi'+hidden+'dence')),null,cp.toString(16));
    assert.equal(parse(packet('Read evidence','Read evi'+hidden+'dence')),null,cp.toString(16));
  }
  for(const label of ['_review_','# Heading','---','- - -','tel:123','vbscript:foo','foo:bar','https:','www.example.invalid','- item','+ item','1. item','1) item','a|b','a\\b','\u0301','\uE000','\uFFFF'])assert.equal(parse(packet(label)),null,label);
  assert(Object.isFrozen(parse(packet('Valid'))));
  assert.equal(parse(packet('é'.repeat(120)))[0],'é'.repeat(120));
  assert.equal(parse(packet(...Array.from({length:20},(_,i)=>'Label '+i))).length,20);
  const valid=packet('One');
  for(const raw of [null,3,{},'','prefix\n'+valid,valid+'\n',valid.replace('end-checklist',''),valid.replaceAll('\n','\r\n'),valid.replace('- [ ]','- [x]'),packet(),packet(''),packet(' '),packet(' leading'),packet('trailing '),packet('a\tb'),packet('a\u0000b'),packet('a\u202eb'),packet('a\u200bb'),packet('a\u2028b'),packet('a\ufffdb'),packet('a\ud800b'),packet('A','a'),packet('café','cafe\u0301'),packet('same  words','same words'),packet('<img src=x>'),packet('[click](https://x)'),packet('https://example.invalid'),packet('javascript:alert(1)'),packet('&lt;script'),packet('a`code`'),packet('é'.repeat(121)),packet(...Array.from({length:21},(_,i)=>'Label '+i)),valid+'x'.repeat(8192)]){
    assert.equal(parse(raw),null,JSON.stringify(raw)?.slice(0,100));
  }
});
const until=async(fn,label)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
test('actual injected Runner reply persists and Command review marks remain session-only, scope-bound and inert',async t=>{
  keepGlobals(t,'window','document');
  const a={id:'checklist-a',root:tempDir('checklist-a-'),paused:false},b={id:'checklist-b',root:tempDir('checklist-b-'),paused:true};
  let world=a,invocations=0,up,holdTask=false,release,forge=null;
  const original=packet('Read the requirements','Inspect locale café');
  const other=packet('Other report');
  const hub=new HarnessHub({chat:async()=>({text:[original,other][invocations++],toolCalls:[],model:'fixture',usage:{input:10,output:20,estimated:false}})});
  t.after(()=>hub.closeAll());
  const w=hub.open(a.id,a.root),h=w.harness,p=h.createProject({name:'Fixture'}),agent=h.createAgent({name:'Fixture agent',provider:{kind:'ollama',model:'fixture'}});
  const make=title=>h.createTask({projectId:p.id,agentId:agent.id,title,goal:'Return fixture checklist'});
  const first=make('Review first');await w.runner.idle();
  const second=make('Review second');await w.runner.idle();
  assert.equal(h.task(first.id).status,'done');assert.equal(h.task(first.id).result,original);
  assert.equal(h.task(second.id).result,other);assert.equal(invocations,2);
  hub.close(a.id);const persisted=hub.open(a.id,a.root),db=persisted.harness;
  assert.equal(db.task(first.id).result,original);
  const snapshot=()=>JSON.stringify({tasks:db.all('SELECT * FROM tasks ORDER BY id'),events:db.all('SELECT * FROM events ORDER BY id'),approvals:db.all('SELECT * FROM approvals ORDER BY id'),calls:db.all('SELECT * FROM tool_calls ORDER BY id')});
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const api=hub.actions(()=>world),calls=[];
  window.mall={call:async(name,...args)=>{
    calls.push(name);
    if(name==='summary')return {worldId:world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:world.paused};
    if(name==='pause'){world.paused=args[0];return true;}
    if(!api[name])throw Error('Unavailable '+name);
    const result=api[name](...args);
    if(name==='harnessTask'&&holdTask){holdTask=false;return new Promise(resolve=>release=()=>resolve(result));}
    if(name==='harnessTask'&&forge)return forge(result);
    return result;
  },onUpdate(fn){up=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?checklist');
  const panel=document.getElementById('panel'),host=()=>panel.querySelector('[aria-label="Retained task report checklist"]');
  const btn=(s,scope=panel)=>[...scope.querySelectorAll('button')].find(v=>v.textContent===s);
  const clickTask=async task=>{const row=await until(()=>panel.querySelector('[data-task="'+task.id+'"]'),'task row');(btn('View',row)||btn('Open',row)).click();};
  const openCommand=()=>document.getElementById('command-open').click();
  const openReview=async()=>{const x=await until(()=>host()&&btn('Review checklist',host()),'review entry');x.click();return until(()=>host()?.querySelector('[role=status]'),'review mounted');};
  const toggle=()=>host().querySelector('button[aria-pressed]');
  openCommand();await clickTask(first);
  await until(host,'first retained checklist');const before=snapshot(),callsBefore=calls.length;
  let status=await openReview();assert.equal(status.textContent,'0 of 2 labels reviewed');
  assert.deepEqual([...host().querySelectorAll('li span')].map(x=>x.textContent),['Read the requirements','Inspect locale café']);
  assert.match(host().textContent,/not verified facts or task completion/);
  const old=toggle();old.click();assert.equal(status.textContent,'1 of 2 labels reviewed');
  btn('Reset review marks',host()).click();assert.equal(status.textContent,'0 of 2 labels reviewed');
  btn('Close checklist',host()).click();assert(!host().querySelector('[role=status]'));
  old.click();status=await openReview();assert.equal(status.textContent,'0 of 2 labels reviewed');
  assert.equal(snapshot(),before);assert.equal(calls.length,callsBefore);assert.equal(invocations,2);
  // Held same-task control cannot act during inert/foreign route or after refresh.
  const held=toggle(),holder=host().parentElement.parentElement;
  holder.inert=true;held.click();assert.equal(status.textContent,'0 of 2 labels reviewed');holder.inert=false;
  await clickTask(second);await until(()=>host()&&!host().querySelector('[role=status]')&&panel.textContent.includes(other),'second report selected');
  held.click();status=await openReview();assert.equal(status.textContent,'0 of 1 labels reviewed');
  const staleSecond=toggle();await clickTask(first);await until(()=>host()&&panel.textContent.includes(original),'first reselected');
  staleSecond.click();status=await openReview();assert.equal(status.textContent,'0 of 2 labels reviewed');
  // Explicit refresh destroys marks and stale controls.
  const oldRefresh=toggle();oldRefresh.click();assert.equal(status.textContent,'1 of 2 labels reviewed');
  await up();await until(()=>host()&&!host().querySelector('[role=status]'),'refresh clears marks');oldRefresh.click();
  status=await openReview();assert.equal(status.textContent,'0 of 2 labels reviewed');
  const oldRoute=toggle();document.getElementById('desktop-open').click();assert(!oldRoute.isConnected);oldRoute.click();
  openCommand();await until(host,'return to command');status=await openReview();assert.equal(status.textContent,'0 of 2 labels reviewed');
  // Stop/Resume invalidates synchronously, even before acknowledgement.
  const oldPause=toggle();document.getElementById('stop').click();assert(!oldPause.isConnected);oldPause.click();
  await until(()=>world.paused&&host(),'paused new view');document.getElementById('stop').click();await until(()=>!world.paused&&host(),'resumed view');
  // Actual independent world switch and return cannot resurrect old controls.
  status=await openReview();const oldWorld=toggle();world=b;await up();await until(()=>!host(),'foreign world no artifact');oldWorld.click();
  world=a;await up();openCommand();await clickTask(first);await until(host,'return world and reselect');status=await openReview();assert.equal(status.textContent,'0 of 2 labels reviewed');
  // Forged wrong task identity and malformed retained response cannot mount.
  const refreshed=async()=>{const old=panel.querySelector('.command-mode');await up();await until(()=>panel.querySelector('.command-mode')&&panel.querySelector('.command-mode')!==old,'new command view');};
  forge=r=>({...r,task:{...r.task,id:second.id}});await refreshed();assert(!host(),'wrong task response');
  forge=r=>({...r,task:{...r.task,result:original.replace('end-checklist','')}});await refreshed();assert(!host(),'truncated report refused');
  forge=null;await up();await until(host,'valid report restored');
  holdTask=true;const pending=up();await until(()=>release,'held selected report');
  document.getElementById('desktop-open').click();release();await pending;await until(()=>!host(),'stale reply not mounted');
  assert.equal(invocations,2);assert.equal(db.task(first.id).result,original);assert.equal(db.task(second.id).result,other);
  assert.equal(db.all('SELECT * FROM tool_calls').length,0);assert.equal(db.all('SELECT * FROM approvals').length,0);
});
