import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
const require=createRequire(import.meta.url);
const {Mall}=require('../src/core/shift');
const {StaffDesk}=require('../src/core/staff');
const {Colony}=require('../src/core/colony');
const {Ollama}=require('../src/core/ollama');
const {localSetupApi}=require('../src/desktop/local-ai-setup-api');
const {LocalAISetupStore}=require('../src/core/local-ai-persistence');
const {PROBES,OPTIONS}=require('../src/core/local-ai-setup');
const {HarnessHub}=require('../src/harness/desktop');
const display=require('../src/core/display');
const G=1024**3, digest='a'.repeat(64);
const model={name:'small:3b',model:'small:3b',digest,size:2*G,details:{format:'gguf'}};
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-local-crew-'));
  let owner,staff,colony,controller,inventory=[model],freeMB=24576,clock=0,identity={},measureHook=()=>{},replyHook=null,replyOverride=null;
  const requests=[],dialogs=[],decisions=[];
  const close=()=>{controller?.clear();colony?.close();staff?.close();owner?.close();};
  function open(){
    owner=new Mall(root);
    owner.ollama=new Ollama(async(route,payload)=>{
      requests.push({route,payload});
      if(route==='tags')return {models:inventory};
      if(replyHook)await replyHook();
      if(replyOverride)return replyOverride(payload);
      return {done:true,done_reason:'stop',model:payload.model,message:{role:'assistant',
        content:payload.messages[1].content===PROBES.conversation.prompt?'READY':'Fixture reply only.'}};
    });
    staff=new StaffDesk(root,{project:id=>owner.summary().projects.find(p=>p.id===id)});
    colony=new Colony(root);
    controller=localSetupApi({scope:()=>owner,crewTools:()=>({staff,colony}),
      ownerIdentity:()=>identity,measure:()=>{measureHook();return {platform:'linux',arch:'x64',cpus:8,totalMB:32768,freeMB};},now:()=>clock,
      confirm:async details=>{dialogs.push(details);return decisions.length?decisions.shift():true;}});
  }
  open();const project=owner.claim('single').id;
  const rivet=staff.create(project,{label:'Rivet',role:'Builder'});
  const other=staff.create(project,{label:'Aster',role:'Reviewer'});
  t.after(()=>{close();fs.rmSync(root,{recursive:true,force:true});});
  const read=()=>controller.actions.localSetupRead(project,rivet);
  const scan=()=>controller.actions.localSetupScan({task:'conversation',preference:'balanced',gaming:false});
  async function successful(){const p=await scan();return controller.actions.localSetupProbe({token:p.token,model:p.recommended,cloudDisabled:true});}
  return {root,project,rivet,other,requests,dialogs,decisions,read,successful,
    get staff(){return staff;},get owner(){return owner;},get colony(){return colony;},get controller(){return controller;},
    restart(){close();open();},set inventory(v){inventory=v;},set freeMB(v){freeMB=v;},set clock(v){clock=v;},replaceWindow(){identity={};},set measureHook(v){measureHook=v;},set replyHook(v){replyHook=v;},set replyOverride(v){replyOverride=v;}};
}
test('mounted app applies tested Staff preference, database and controller reopen, exact saved local chat, missing model refusal and restore',async t=>{
  keepGlobals(t,'window','document');
  const f=fixture(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  const $=id=>document.getElementById(id),panel=$('panel'),finder=$('finder-dialog');
  finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
  const hub=new HarnessHub({send:()=>{}});t.after(()=>hub.closeAll());
  const actions=hub.actions(()=>({id:'world',root:f.root,paused:f.owner.isPaused()}));
  let update,holdCrew=false,releaseCrew,visibleWorld='world';
  window.mall={onUpdate:fn=>{update=fn;},onHarness:()=>{},call:async(name,...args)=>{
    if(name==='summary')return {...f.owner.summary(),worldId:visibleWorld,worldLabel:'Fixture world'};
    if(name==='staffSummary'){if(holdCrew)await new Promise(resolve=>{releaseCrew=resolve;});return f.staff.summary(args[0]);}
    if(name==='colonySummary')return f.colony.sync(args[0],f.staff.summary(args[0]));
    if(name==='crewChatLog')return f.colony.chatLog(args[0],f.staff.summary(args[0]),args[1]);
    if(name==='displayGet')return {prefs:display.load(f.root),gpu:{drawing:true}};
    if(name==='presenceGet')return {available:false,prefs:{on:false,world:false},preview:{plain:[],world:[]}};
    if(name==='cinematicGet')return {opening:false,closing:false,tutorial:false,shortened:false};
    if(Object.hasOwn(f.controller.actions,name))return f.controller.actions[name](...args);
    if(Object.hasOwn(actions,name))return actions[name](...args);
    throw Error('unexpected '+name);
  }};
  await import('../src/ui/app.mjs?assigned-local-crew');
  const until=async(ok,label)=>{for(let i=0;i<320;i++){if(ok())return;await new Promise(r=>setTimeout(r,5));}assert.fail(label+'; '+panel.textContent);};
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const choose=(select,value)=>{
    select.querySelector('option[selected]')?.removeAttribute('selected');
    select.querySelector('option[value="'+value+'"]').selected=true;
    select.dispatchEvent(new window.Event('change'));
  };
  $('command-open').click();await until(()=>btn('Local AI Setup'),'setup entry');
  btn('Local AI Setup').click();await until(()=>btn('Check this device'),'setup mounted');
  assert.equal(f.requests.length,0,'opening does not probe');
  btn('Check this device').click();await until(()=>btn('Review and run one synthetic test'),'review available');
  const cloud=panel.querySelector('#local-ai-cloud-off');cloud.checked=true;cloud.dispatchEvent(new window.Event('change'));
  btn('Review and run one synthetic test').click();await until(()=>btn('Review and save exact local setup'),'member assignment offered');
  assert.equal(f.read().value,null,'passing synthetic result does not assign');
  assert.equal(panel.querySelector('[aria-label="Actual Staff member for saved setup"]').value,f.rivet);
  btn('Review and save exact local setup').click();await until(()=>/Saved local setup for Rivet/.test(panel.textContent),'native apply completed');
  assert.deepEqual(f.requests.map(x=>x.route),['tags','tags','chat']);
  assert.equal(f.dialogs.length,3,'distinct scan, probe and apply approvals');
  assert.match(f.dialogs[2].detail,/testedDiskBytes/);assert.equal(Object.hasOwn(f.read().value,'digest'),false,'digest stays in native main/storage');
  assert.match(f.dialogs[2].detail,new RegExp(f.rivet));assert.match(f.dialogs[2].detail,new RegExp(digest));
  assert.equal(f.controller.actions.localSetupRead(f.project,f.other).value,null);
  const prior=f.read();
  $('desktop-open').click();await until(()=>panel.querySelector('.station-desktop'),'left setup before restart');
  f.restart();assert.deepEqual(f.read(),prior,'new Mall, real StaffDesk, Colony and controller reload saved exact record');
  await until(()=>document.querySelector('[aria-label="Talk to Rivet"]'),'actual Staff roster');
  document.querySelector('[aria-label="Talk to Rivet"]').click();
  await until(()=>panel.querySelector('[aria-label="Message to Rivet"]'),'Crew Chat');
  assert.match(panel.textContent,/small:3b · 2048 context requested · revalidation required/);
  choose(panel.querySelector('[aria-label="Model route"]'),'assigned');
  await until(()=>btn('Approve and send to Saved local setup'),'explicit saved route');
  const draft=value=>{const field=panel.querySelector('[aria-label="Message to Rivet"]');field.value=value;field.dispatchEvent(new window.Event('input'));
    const cloud=panel.querySelector('#assigned-cloud-off');cloud.checked=true;cloud.dispatchEvent(new window.Event('change'));};
  draft('One short fixture message');assert.equal(f.requests.length,3);
  btn('Approve and send to Saved local setup').click();await until(()=>panel.textContent.includes('Fixture reply only.'),'real saved chat log fixture');
  assert.deepEqual(f.requests.map(x=>x.route),['tags','tags','chat','tags','chat']);
  const sent=f.requests.at(-1).payload;
  assert.deepEqual(sent.options,OPTIONS);assert.equal(sent.messages.length,2);
  assert.equal(sent.messages[1].content,'One short fixture message');
  assert.equal(Object.hasOwn(sent,'tools'),false);assert.match(f.dialogs.at(-1).detail,/One short fixture message/);
  const shown=JSON.parse(f.dialogs.at(-1).detail.slice(f.dialogs.at(-1).detail.indexOf('\n')+1));
  assert.deepEqual(shown.payload,sent,'exact native preview equals the transport payload');
  assert.deepEqual(f.colony.chatLog(f.project,f.staff.summary(f.project),f.rivet).map(x=>x.text),['One short fixture message','Fixture reply only.']);
  // Switching real Staff by its roster Talk button keeps the same overlay.
  // It must nevertheless revoke the old member's pending native approval.
  let accept;f.decisions.push(new Promise(resolve=>{accept=resolve;}));
  const beforeNavigation=f.requests.length;
  draft('Held consent for Rivet');btn('Approve and send to Saved local setup').click();
  await until(()=>f.dialogs.at(-1).detail.includes('Held consent for Rivet'),'native held for Rivet');
  document.querySelector('[aria-label="Talk to Aster"]').click();
  await until(()=>panel.querySelector('[aria-label="Message to Aster"]'),'same-overlay member changed');
  accept(true);
  await until(()=>!f.controller.pending(),'same-overlay cancellation settled');
  assert.doesNotMatch($('notice').textContent,/Held consent for Rivet|Rivet replied/,'old operation does not repaint the newer member view');
  assert.match(panel.textContent,/Say hello to Aster/);
  assert.equal(f.requests.length,beforeNavigation,'late consent cannot begin tags or chat for an old crew member');
  assert.equal(f.colony.chatLog(f.project,f.staff.summary(f.project),f.rivet).length,2);
  document.querySelector('[aria-label="Talk to Rivet"]').click();
  await until(()=>panel.querySelector('[aria-label="Message to Rivet"]'),'back to Rivet');
  f.inventory=[];draft('Must not fall back');btn('Approve and send to Saved local setup').click();
  await until(()=>/missing or changed/.test($('notice').textContent),'missing saved model refusal');
  assert.equal(f.requests.filter(x=>x.route==='chat').length,2);
  assert.equal(f.colony.chatLog(f.project,f.staff.summary(f.project),f.rivet).length,2);
  btn('Disable saved setup').click();await until(()=>f.read().value===null&&/No active saved setup/.test(panel.textContent),'native disable');
  btn('Restore previous setup').click();await until(()=>f.read().value?.model===model.name&&/revalidation required/.test(panel.textContent),'native restore');
  assert.equal(f.requests.filter(x=>x.route==='chat').length,2,'disable and restore never dispatch');
  // The combined renderer keeps a passive local setup view but an explicit
  // route reopen detaches it, revokes an outstanding review and does not
  // allow retained controls to initiate a subsequent native request.
  $('command-open').click();await until(()=>btn('Local AI Setup'),'return to command mode');
  btn('Local AI Setup').click();await until(()=>btn('Check this device'),'fresh setup');
  const staleScan=btn('Check this device');let acceptScan;
  f.decisions.push(new Promise(resolve=>{acceptScan=resolve;}));const beforeScan=f.requests.length,beforeDialogs=f.dialogs.length;
  staleScan.click();await until(()=>f.dialogs.length===beforeDialogs+1,'held scan approval');
  $('desktop-open').click();await until(()=>panel.querySelector('.station-desktop'),'leave held setup');
  assert.equal(staleScan.isConnected,false);staleScan.click();assert.equal(f.dialogs.length,beforeDialogs+1);
  acceptScan(true);await until(()=>!f.controller.pending(),'navigation-revoked scan settled');
  assert.equal(f.requests.length,beforeScan,'late scan approval cannot send even tags');
  assert.doesNotMatch(panel.textContent,/Device check finished|Synthetic test passed/);
  // Opening the Finder without selecting a new route is also a modal
  // boundary. A held scan approval is revoked and no stale plan remains.
  $('command-open').click();await until(()=>btn('Local AI Setup'),'setup via command after cancellation');
  btn('Local AI Setup').click();await until(()=>btn('Check this device'),'setup before Finder');
  let allowFinderScan;f.decisions.push(new Promise(resolve=>{allowFinderScan=resolve;}));
  const finderRequests=f.requests.length,finderDialogs=f.dialogs.length;
  btn('Check this device').click();await until(()=>f.dialogs.length===finderDialogs+1,'held Finder scan');
  $('finder-open').click();assert.equal(finder.open,true);assert.match(panel.textContent,/Finder opened. Check this device again/);
  allowFinderScan(true);await until(()=>!f.controller.pending(),'Finder-revoked scan settled');
  assert.equal(f.requests.length,finderRequests);assert.doesNotMatch(panel.textContent,/Device check finished|Synthetic test passed/);
  $('finder-close').click();assert.equal(finder.open,false);await until(()=>!btn('Check this device').disabled,'setup can be reviewed again');
  assert.equal(f.dialogs.length,finderDialogs+1,'closing Finder does not probe or request approval');
  // The accepted next-world summary must synchronously remove old setup
  // information before an unrelated crew lookup can finish. Native world
  // switching has already cleared the main-owned review in this fixture.
  f.inventory=[model];btn('Check this device').click();await until(()=>btn('Review and run one synthetic test'),'review before accepted world change');
  const oldRun=btn('Review and run one synthetic test'),worldRequests=f.requests.length;
  f.controller.clear();visibleWorld='second-world';holdCrew=true;const refresh=update();
  await until(()=>releaseCrew,'held new-world crew lookup');
  assert.equal(oldRun.isConnected,false);
  assert.doesNotMatch(panel.textContent,/Recommendation: small:3b/,'prior world review not shown while crew lookup is held');
  oldRun.click();assert.equal(f.requests.length,worldRequests);
  holdCrew=false;releaseCrew();await refresh;assert.equal(f.requests.length,worldRequests,'new world does not probe automatically');



});
test('native denial, replay, stale revision, foreign Staff, memory and digest drift, Stop All and expiry cannot dispatch or save',async t=>{
  const f=fixture(t),api=f.controller.actions;
  const result=await f.successful(),input={token:result.assignmentToken,project:f.project,staff:f.rivet,revision:null};
  f.decisions.push(false);assert.equal(await api.localSetupAssign(input),null);
  await assert.rejects(api.localSetupAssign(input),/expired/);
  assert.equal(f.read().value,null);
  const passed=await f.successful();
  await assert.rejects(api.localSetupAssign({...input,token:passed.assignmentToken,staff:'h:fake'}),/staff profile/);
  const again=await f.successful();
  const saved=await api.localSetupAssign({...input,token:again.assignmentToken});
  const msg={revision:saved.revision,text:'Private test fixture',cloudDisabled:true};
  const initial=f.requests.length;
  f.decisions.push(false);assert.equal(await api.localSetupChat(f.project,f.rivet,msg),null);
  await assert.rejects(api.localSetupChat(f.project,f.rivet,{...msg,revision:null}),/changed/);
  await assert.rejects(api.localSetupChat(f.project,f.rivet,{...msg,cloudDisabled:false}),/disable/);
  await assert.rejects(api.localSetupChat(f.project,f.rivet,{...msg,endpoint:'https://invalid.example'}),/disable/);
  await assert.rejects(api.localSetupChat(f.project,f.rivet,{...msg,text:'界'.repeat(600)}),/short-context limit/);
  assert.equal(f.requests.length,initial);
  f.inventory=[{...model,digest:'b'.repeat(64)}];
  await assert.rejects(api.localSetupChat(f.project,f.rivet,msg),/missing or changed/);
  f.inventory=[model];f.freeMB=1024;
  await assert.rejects(api.localSetupChat(f.project,f.rivet,msg),/not a known estimated fit/);
  assert.equal(f.requests.slice(initial).filter(x=>x.route==='chat').length,0);
  f.freeMB=24576;
  let accept;f.decisions.push(new Promise(resolve=>{accept=resolve;}));
  const stopped=api.localSetupChat(f.project,f.rivet,msg);f.controller.clear();accept(true);
  await assert.rejects(stopped,/stopped/);
  let later;f.decisions.push(new Promise(resolve=>{later=resolve;}));
  const expired=api.localSetupChat(f.project,f.rivet,msg);f.clock=120001;later(true);
  await assert.rejects(expired,/expired/);
  assert.equal(f.requests.slice(initial).filter(x=>x.route==='chat').length,0);
  assert.equal(f.colony.chatLog(f.project,f.staff.summary(f.project),f.rivet).length,0);
  f.replyOverride=p=>({done:true,done_reason:'length',model:p.model,message:{role:'assistant',content:'Incomplete'}});
  await assert.rejects(api.localSetupChat(f.project,f.rivet,msg),/incomplete/);
  f.replyOverride=p=>({done:true,model:p.model,message:{role:'assistant',content:'Unexpected',tool_calls:[{}]}});
  await assert.rejects(api.localSetupChat(f.project,f.rivet,msg),/unexpected/);
  assert.equal(f.colony.chatLog(f.project,f.staff.summary(f.project),f.rivet).length,0,'truncation and unexpected tool calls never save');
  const disabled=await api.localSetupChange({project:f.project,staff:f.rivet,revision:saved.revision,operation:'disable'});
  assert.equal(disabled.value,null);
  await assert.rejects(api.localSetupChange({project:f.project,staff:f.rivet,revision:saved.revision,operation:'restore'}),/changed/);
  const restored=await api.localSetupChange({project:f.project,staff:f.rivet,revision:disabled.revision,operation:'restore'});
  assert.equal(restored.value.model,model.name);
  const cleared=await api.localSetupChange({project:f.project,staff:f.rivet,revision:restored.revision,operation:'clear'});
  assert.equal(cleared.value,null);assert.equal(cleared.canRestore,false);
});

test('window replacement, changed member after approval and synchronous remeasurement revision drift fail closed',async t=>{
  const f=fixture(t),api=f.controller.actions;
  let passed=await f.successful(),before=f.dialogs.length;
  f.replaceWindow();
  await assert.rejects(api.localSetupAssign({token:passed.assignmentToken,project:f.project,staff:f.rivet,revision:null}),/expired/);
  assert.equal(f.dialogs.length,before);
  passed=await f.successful();
  let approve;f.decisions.push(new Promise(resolve=>{approve=resolve;}));
  const apply=api.localSetupAssign({token:passed.assignmentToken,project:f.project,staff:f.rivet,revision:null});
  f.staff.db.prepare('UPDATE staff_profiles SET role=? WHERE id=?').run('Reviewer',f.rivet);
  approve(true);await assert.rejects(apply,/crew member changed/);
  assert.equal(f.read().value,null);
  passed=await f.successful();
  const saved=await api.localSetupAssign({token:passed.assignmentToken,project:f.project,staff:f.rivet,revision:null});
  const msg={revision:saved.revision,text:'One guarded fixture message',cloudDisabled:true},calls=f.requests.length;
  f.measureHook=()=>{new LocalAISetupStore(f.staff).disable(f.project,f.rivet,saved.revision);};
  await assert.rejects(api.localSetupChat(f.project,f.rivet,msg),/changed/);
  assert.deepEqual(f.requests.slice(calls).map(r=>r.route),['tags'],'revision drift during synchronous estimate never dispatches chat');
  f.measureHook=()=>{};
  const restored=await api.localSetupChange({project:f.project,staff:f.rivet,revision:f.read().revision,operation:'restore'});
  const valid={...msg,revision:restored.revision};
  f.measureHook=()=>{f.replaceWindow();};
  const windowCalls=f.requests.length;
  await assert.rejects(api.localSetupChat(f.project,f.rivet,valid),/window changed/);
  assert.deepEqual(f.requests.slice(windowCalls).map(r=>r.route),['tags'],'window replacement during memory estimate never dispatches chat');
  f.measureHook=()=>{};
  let reply,started;const entered=new Promise(resolve=>{started=resolve;});
  f.replyHook=()=>{started();return new Promise(resolve=>{reply=resolve;});};
  const running=api.localSetupChat(f.project,f.rivet,valid);
  await entered;f.replaceWindow();reply();
  await assert.rejects(running,/window changed/);
  assert.equal(f.colony.chatLog(f.project,f.staff.summary(f.project),f.rivet).length,0,'no reply is stored after window replacement');
});
