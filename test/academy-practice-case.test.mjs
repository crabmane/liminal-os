import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash,randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {createAcademyCaseSession,parseCase,FORMAT,REPORT,LIMITS} from '../src/core/academy-case.js';
import {runHoldouts,fixtureDigest} from '../src/core/academy.js';
import {Mall} from '../src/core/shift.js';
import {Ecosystem} from '../src/core/ecosystem.js';
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const caseOne=()=>({format:FORMAT,id:'independent-guide-example',readme:'# Station\n\n[Status](docs/status.md) and [Orientation](docs/retired.md)\n',
 docs:[{path:'docs/status.md',text:'# Status\n'},{path:'docs/new-guide.md',text:'# Getting Started\n'}],expected:{disposition:'review',missingCount:1,output:'# Station\n\n[Status](docs/status.md) and [Orientation](docs/new-guide.md)\n',targets:['docs/status.md','docs/new-guide.md']}});
const cases=()=>[caseOne(),{format:FORMAT,id:'ambiguous',readme:'# Station\n[Guide](docs/old.md)\n',docs:[{path:'docs/a.md',text:'# Getting Started\n'},{path:'docs/b.md',text:'# Quick Start\n'}],expected:{disposition:'choice',missingCount:1,output:null,targets:null}},
 {format:FORMAT,id:'too-many-missing',readme:'# Station\n[X](docs/x.md) and [Y](docs/y.md)\n',docs:[{path:'docs/guide.md',text:'# Quick Start\n'}],expected:{disposition:'blocked',missingCount:2,output:null,targets:null}}];
function fixture(t){
 const root=tempDir('academy-practice-'),mall=new Mall(root),eco=new Ecosystem(root,{receiptFor:i=>mall.receipt(i),projectFor:i=>mall.project(i)});t.after(()=>{eco.close();mall.close();});
 const project=mall.claim('single'),studio=eco.createStudio('documentation-release','Approved native studio',project.id),receipt=mall.run(project.id,true);
 eco.linkReceipt(studio.id,receipt.id);const evaluation=eco.evaluate(studio.id,receipt.id);eco.enroll(studio.id,true);
 const selected={organizationId:'owner',worldId:'local-world',instance:mall,owner:{},paused:false};let active=selected;
 const session=createAcademyCaseSession({current:()=>active?{...active,paused:active.instance===mall?mall.isPaused():active.paused}:null});
 const evaluate=fixture=>{const review=session.preview(JSON.stringify(fixture));return {review,result:session.run(review.ticket,review.fixtureDigest,true)};};
 return {root,mall,eco,project,studio,receipt,evaluation,session,evaluate,selected,active:()=>active,move:s=>{session.clear();active=s;},replace:s=>{active=s;}};
}
const wait=async(fn,label)=>{for(let i=0;i<500;i++){const result=fn();if(result)return result;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};

test('real production checker compares independently supplied portable case, including deliberate failing answer; no studio/task/profile writes',t=>{
 const f=fixture(t),beforeEco=f.eco.db.prepare('SELECT total_changes() n').get().n,beforeMall=f.mall.db.prepare('SELECT total_changes() n').get().n;
 const readme=path.join(f.root,f.project.id,'README.md'),beforeFile=fs.readFileSync(readme);const bundled=runHoldouts();assert.equal(bundled.fixtureDigest,fixtureDigest);assert.equal(f.eco.academyAttempt(f.studio.id,f.evaluation.id),null);
 for(const c of cases()){
  const parsed=parseCase(JSON.stringify(c,null,2)),review=f.session.preview(JSON.stringify(c));
  assert.equal(review.fixtureDigest,hash(parsed.canonicalJSON));assert.equal(review.format,FORMAT);assert.equal(Object.hasOwn(review,'checks'),false);assert.equal(Object.hasOwn(review,'verdict'),false);
  assert.deepEqual(JSON.parse(review.caseJSON).expected,c.expected,'preview never generates or edits expected values');
  const result=f.session.run(review.ticket,review.fixtureDigest,true);assert.equal(result.format,REPORT);assert.equal(result.verdict,'pass');assert.equal(result.status,c.expected.disposition);assert.equal(result.actualMissingCount,c.expected.missingCount);assert.ok(Object.values(result.checks).every(v=>v===true));assert.equal(result.proposedDigest,c.expected.output===null?null:hash(c.expected.output));
  assert.throws(()=>f.session.run(review.ticket,review.fixtureDigest,true),/expired|changed/);
  const copied=f.session.preview(review.caseJSON);assert.equal(copied.fixtureDigest,review.fixtureDigest,'portable reviewed case reproduces exact digest');
 }
 const c=caseOne(),bad={...c,expected:{disposition:'blocked',missingCount:2,output:null,targets:null}},failure=f.evaluate(bad);
 assert.deepEqual(JSON.parse(failure.review.caseJSON).expected,bad.expected);assert.equal(failure.result.verdict,'fail');assert.deepEqual(failure.result.checks,{expectedDisposition:false,expectedMissingCount:false,exactOutput:false,noBrokenReplacement:false});
 assert.equal(failure.result.status,'review');assert.equal(failure.result.actualMissingCount,1);assert.equal(failure.result.proposedDigest,hash(c.expected.output));
 const changedExpected=f.evaluate({...c,expected:{...c.expected,output:'# Different answer\n'}});assert.equal(changedExpected.result.checks.exactOutput,false);assert.equal(changedExpected.result.checks.expectedDisposition,true);assert.equal(changedExpected.result.sourceDigest,failure.result.sourceDigest);assert.notEqual(changedExpected.result.fixtureDigest,failure.result.fixtureDigest);
 assert.equal(f.eco.db.prepare('SELECT total_changes() n').get().n,beforeEco);assert.equal(f.mall.db.prepare('SELECT total_changes() n').get().n,beforeMall);assert.deepEqual(fs.readFileSync(readme),beforeFile);assert.equal(f.eco.academyAttempt(f.studio.id,f.evaluation.id),null);assert.throws(()=>f.eco.promote(f.studio.id,f.evaluation.id,true),/passing holdouts/);
 assert.deepEqual(runHoldouts(),bundled,'bundled sealed fixture results and digest remain unchanged');
});

test('strict bounded data-only schema, malformed/oversized/duplicate input and exact approved scope refusal',t=>{
 const f=fixture(t),c=caseOne(),raw=JSON.stringify(c),bad=[null,7,{},'not json','[]','x'.repeat(LIMITS.bytes+1),raw.replace('"id":','"id":"other","id":'),raw.replace('"id":','"\\u0069d":"other","id":'),
  JSON.stringify({...c,execute:'shell'}),JSON.stringify({...c,id:'foo\n'}),JSON.stringify({...c,id:'UPPER'}),JSON.stringify({...c,readme:'no trailing LF'}),JSON.stringify({...c,readme:'# test\r\n'}),JSON.stringify({...c,readme:'x'.repeat(LIMITS.text+1)+'\n'}),
  JSON.stringify({...c,readme:'sk-'+'A'.repeat(32)+'\n'}),JSON.stringify({...c,readme:'\uD800\n'}),JSON.stringify({...c,readme:'\u202e\n'}),JSON.stringify({...c,docs:[{path:'../outside.md',text:'# Guide\n'}]}),JSON.stringify({...c,docs:[{path:'docs/a.md\n',text:'# Guide\n'}]}),JSON.stringify({...c,docs:[{path:'docs/../a.md',text:'# Guide\n'}]}),JSON.stringify({...c,docs:[{path:'https://example.org/file.md',text:'# Guide\n'}]}),JSON.stringify({...c,docs:[{path:'docs/guide.md',text:'x'.repeat(LIMITS.text+1)}]}),
  JSON.stringify({...c,docs:[c.docs[0],c.docs[0]]}),JSON.stringify({...c,docs:Array.from({length:LIMITS.docs+1},(_,i)=>({path:`docs/file-${i}.md`,text:'guide'}))}),JSON.stringify({...c,docs:[{...c.docs[0],execute:'yes'}]}),JSON.stringify({...c,expected:{...c.expected,missingCount:1.2}}),raw.replace('"missingCount":1','"missingCount":-0'),JSON.stringify({...c,expected:{...c.expected,missingCount:LIMITS.links+1}}),JSON.stringify({...c,expected:{...c.expected,disposition:'success'}}),JSON.stringify({...c,expected:{...c.expected,output:'unsafe\0\n'}}),JSON.stringify({...c,expected:{...c.expected,targets:['../../etc']}}),JSON.stringify({...c,expected:{...c.expected,targets:Array.from({length:LIMITS.links+1},()=> 'docs/a.md')}}),JSON.stringify({...c,expected:null}),JSON.stringify({...c,expected:{...c.expected,extra:true}}),'{"nested":'+ '['.repeat(40)+'0'+']'.repeat(40)+'}'];
 for(const value of bad)assert.throws(()=>f.session.preview(value),/Invalid Academy practice case/);
 const begin=()=>f.session.preview(raw);let r=begin();assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,false));assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));
 r=begin();assert.throws(()=>f.session.run(r.ticket,'0'.repeat(64),true));assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));
 r=begin();const newer=begin();assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));assert.equal(f.session.run(newer.ticket,newer.fixtureDigest,true).verdict,'pass');
 r=begin();assert.throws(()=>f.session.preview('{'));assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));
 r=begin();f.mall.pause(true);assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));const paused=begin();assert.throws(()=>f.session.run(paused.ticket,paused.fixtureDigest,true));f.mall.pause(false);
 r=begin();f.move({...f.selected,worldId:'other-world'});f.move(f.selected);assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));
 for(const replacement of [{...f.selected,owner:{}},{...f.selected,instance:{},paused:false},{...f.selected,organizationId:'other-owner'},{...f.selected,worldId:'other-world'}]){r=begin();f.replace(replacement);assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));f.replace(f.selected);}
 const clock=process.hrtime.bigint;let stamp=clock();process.hrtime.bigint=()=>stamp;try{r=begin();stamp+=BigInt(LIMITS.leaseMs)*1000000n;assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));r=begin();stamp-=1n;assert.throws(()=>f.session.run(r.ticket,r.fixtureDigest,true));}finally{process.hrtime.bigint=clock;}
 assert.equal(f.eco.academyAttempt(f.studio.id,f.evaluation.id),null);
});

test('actual Station Ecosystem Academy session-only editor, preview approval, failed report, stale controls/world and native IPC exact',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let holdName=null,release,forge=null,update;const calls=[];
 const api={'ecosystem.summary':()=>f.eco.summary(),'ecosystem.academyCasePreview':f.session.preview,'ecosystem.academyCaseRun':f.session.run};
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {...f.mall.summary(),worldId:f.active().worldId,worldLabel:'Mall'};if(name==='harnessState')return {agents:[],formerAgents:[],projects:[],tasks:[],approvals:[],departments:[],plugins:{}};if(!api[name])throw Error('Unavailable');const r=api[name](...args);if(name==='ecosystem.academyCasePreview'&&forge)return {...r,...forge};if(name===holdName)return new Promise(resolve=>release=()=>resolve(r));return r;};
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?academy-practice-case');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Academy practice evaluation case"]'),btn=(s,where=panel)=>[...where.querySelectorAll('button')].find(b=>b.textContent===s);
 await wait(()=>document.querySelector('#district-strip [data-district="mall"]'),'mall district');document.querySelector('#district-strip [data-district="mall"]').click();(await wait(()=>btn('Ecosystem Wing'),'Ecosystem Station tools')).click();const view=await wait(()=>section(),'Academy practice editor'),draft=view.querySelector('[aria-label="Practice evaluation case JSON"]');
 assert.equal(calls.filter(n=>n.startsWith('ecosystem.academyCase')).length,0);btn('Start empty practice case template',view).click();assert.equal(JSON.parse(draft.value).expected.disposition,'');assert.equal(JSON.parse(draft.value).expected.missingCount,null);
 const input=v=>{draft.value=typeof v==='string'?v:JSON.stringify(v);draft.dispatchEvent(new window.Event('input'));};
 input(caseOne());btn('Review practice case',view).click();await wait(()=>view.querySelector('[aria-label="Reviewed practice case JSON"]'),'preview');assert.equal(calls.filter(n=>n==='ecosystem.academyCaseRun').length,0);
 assert.deepEqual(JSON.parse(view.querySelector('[aria-label="Reviewed practice case JSON"]').value).expected,caseOne().expected);const run=()=>btn('Run reviewed practice case',view),approval=()=>view.querySelector('[aria-label="Approve exact practice case"]');assert.equal(run().disabled,true);run().click();assert.equal(calls.filter(n=>n==='ecosystem.academyCaseRun').length,0);
 approval().checked=true;approval().dispatchEvent(new window.Event('change'));assert.equal(run().disabled,false);run().click();await wait(()=>view.textContent.includes('Practice result: PASS'),'actual pass');const report=JSON.parse(view.querySelector('[aria-label="Practice evaluation report JSON"]').value);assert.equal(report.verdict,'pass');assert.equal(report.actualMissingCount,1);assert.equal(f.eco.academyAttempt(f.studio.id,f.evaluation.id),null);
 const oldRun=run(),oldApproval=approval();input({...caseOne(),expected:{...caseOne().expected,missingCount:0}});btn('Review practice case',view).click();await wait(()=>run(),'new preview');const count=calls.filter(n=>n==='ecosystem.academyCaseRun').length;oldApproval.checked=true;oldApproval.dispatchEvent(new window.Event('change'));oldRun.click();assert.equal(calls.filter(n=>n==='ecosystem.academyCaseRun').length,count);assert.equal(run().disabled,true);
 approval().checked=true;approval().dispatchEvent(new window.Event('change'));run().click();await wait(()=>view.textContent.includes('Practice result: FAIL'),'actual fail');assert.match(view.textContent,/Expected missing-link count: Fail/);
 // Forged preview changes expected values despite real ticket/digest: refuse before approval.
 forge={caseJSON:JSON.stringify({...caseOne(),expected:{...caseOne().expected,missingCount:10}},null,2)};input(caseOne());btn('Review practice case',view).click();await wait(()=>view.textContent.includes('Invalid practice case or scope changed'),'forged review refused');assert.equal(run(),undefined);forge=null;
 // A valid preview response after editing the draft must not surface controls.
 holdName='ecosystem.academyCasePreview';release=null;btn('Review practice case',view).click();await wait(()=>release,'held preview');input(cases()[1]);release();await wait(()=>!btn('Review practice case',view).disabled,'old preview settled');assert.equal(run(),undefined);holdName=null;
 btn('Review practice case',view).click();await wait(()=>run(),'preview choice case');approval().checked=true;approval().dispatchEvent(new window.Event('change'));
 // Programmatic edits without an input event must still refuse the old run.
 const noRun=calls.filter(n=>n==='ecosystem.academyCaseRun').length;draft.value=JSON.stringify(caseOne());run().click();assert.equal(calls.filter(n=>n==='ecosystem.academyCaseRun').length,noRun);input(caseOne());
 btn('Review practice case',view).click();await wait(()=>run(),'fresh preview');approval().checked=true;approval().dispatchEvent(new window.Event('change'));holdName='ecosystem.academyCaseRun';release=null;run().click();await wait(()=>release,'held run result');f.move({...f.selected,worldId:'other-world'});await update();release();await new Promise(r=>setTimeout(r,30));assert.doesNotMatch(panel.textContent,/Practice result: PASS/);f.move(f.selected);holdName=null;
 // Actual main handler + preload, lexical dependencies only. Both new
 // operations are ordinary world-scoped, never root actions.
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.selected.worldId};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api,win,worlds,ipcMain:{handle:(ch,fn)=>{assert.equal(ch,'liminal2d:call');handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:m=>{assert.equal(m,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(ch,...args)=>handler(event,...args)}};}});
 const raw=JSON.stringify(caseOne());await assert.rejects(bridge.call('ecosystem.academyCasePreview',raw),/active world changed/);const review=await bridge.scopedCall(f.selected.worldId,'ecosystem.academyCasePreview',raw);
 await assert.rejects(bridge.scopedCall(f.selected.worldId,'ecosystem.academyCaseRun',review.ticket,review.fixtureDigest,true,1),/Unknown operation/);await assert.rejects(bridge.scopedCall('wrong','ecosystem.academyCaseRun',review.ticket,review.fixtureDigest,true),/active world changed/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'ecosystem.academyCaseRun',[review.ticket,review.fixtureDigest,true],f.selected.worldId)).error,'Invalid sender.');assert.equal((await bridge.scopedCall(f.selected.worldId,'ecosystem.academyCaseRun',review.ticket,review.fixtureDigest,true)).verdict,'pass');
});
