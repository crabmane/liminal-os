'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {HarnessHub}=require('../src/harness/desktop');
const {createArchivistSemanticPreparation,PREVIEW_MS,DISPATCH_MS}=require('../src/harness/archivist-semantic-preparation');
const {createArchivistNativeConsent}=require('../src/desktop/archivist-native-consent');
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'semantic-preparation-'));
  const hub=new HarnessHub({chat:()=>assert.fail('No inference')});
  t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
  const api=hub.actions(()=>({id:'mall',root,paused:true}));
  const p=api.harnessProjectCreate({name:'project one'}),other=api.harnessProjectCreate({name:'project two'});
  const make=(projectId,title,body)=>api.harnessMemoryCreate({scope:projectId===null?'colony':'project',ownerId:projectId,title,body});
  const first=make(p.id,'selected first','literal first\nline two');
  const second=make(p.id,'selected second','literal '+('界'.repeat(1000)));
  const unrelated=make(p.id,'unrelated record','second term only');
  const sibling=make(other.id,'foreign record','literal private sibling'),colony=make(null,'colony record','literal colony');
  const h=hub.worlds.get('mall').harness;
  const s={worldId:'mall',organizationId:'test-owner',instance:{},owner:{},harness:h,generation:randomUUID(),allowRun:true};
  const ticket=api.harnessArchivistMemoryScopes();
  const refs=(projectId,query='literal')=>api.harnessArchivistMemorySearch(ticket.worldId,ticket.scope,{projectId,query}).records.map(r=>({id:r.id,version:r.version,sha256:r.citation.sha256}));
  const input={projectId:p.id,literalQuery:'literal',query:'meaning query',selected:refs(p.id).filter(r=>[first.id,second.id].includes(r.id)),model:'embeddinggemma:latest',digest:'a'.repeat(64),dimensions:2};
  return {hub,api,h,p,other,make,first,second,unrelated,sibling,colony,s,scope:()=>s,refs,input};
}
test('real SQLite current eligible snippets, exact native Cancel-default preview, no dispatch before explicit receipt or writes',async t=>{
  const f=fixture(t);let native;
  const guard=createBroadcastConsentGuard({scope:f.scope,blocked:()=>false});
  const confirm=createArchivistNativeConsent({guard,dialog:{showMessageBox:async(owner,options)=>{assert.equal(owner,f.s.owner);native=options;return{response:1};}}});
  const c=createArchivistSemanticPreparation({scope:f.scope,confirm});
  t.after(c.clear);
  const changes=f.h.get('SELECT total_changes() n').n;
  const receipt=c.prepare(f.input);
  assert.equal(receipt.status,'prepared-no-dispatch');assert.equal(receipt.count,2);await assert.rejects(c.dispatch(receipt.ticket));
  assert.doesNotMatch(JSON.stringify(receipt),/literal first|meaning query|界/);
  // Mutation of renderer input after prepare cannot alter the exact fixed consent input.
  f.input.query='changed after preparation';
  const approved=await c.consent(receipt.ticket);assert.equal(approved.status,'approved-awaiting-lease');assert.ok(c.current(receipt.ticket));
  assert.equal(native.defaultId,0);assert.equal(native.cancelId,0);assert.equal(native.buttons[0],'Cancel');assert.match(native.detail,/127\.0\.0\.1:11434\/api\/embed/);
  assert.match(native.detail,/Organization: test-owner/);assert.match(native.detail,/may relay/);assert.match(native.detail,/meaning query/);assert.doesNotMatch(native.detail,/changed after preparation|private sibling|second term only/);
  const batch=JSON.parse(native.detail.split('Query and selected excerpt batch (JSON strings):\n')[1].split('\nThe selected query')[0]);
  assert.equal(batch[0],'meaning query');
  assert.ok(batch.includes('literal first\nline two'));assert.ok(batch.some(s=>s.startsWith('literal 界')&&Buffer.byteLength(s)<=2000&&Buffer.byteLength(s)>=1997&&!s.includes('\uFFFD')));
  assert.equal(f.h.get('SELECT total_changes() n').n,changes);
  await assert.rejects(c.consent(receipt.ticket));assert.equal(c.cancel(receipt.ticket),true);assert.equal(c.current(receipt.ticket),false);
});
test('foreign, reserved, stale version, noncandidate, fabricated snippet and retired task selections refused',t=>{
  const f=fixture(t),c=createArchivistSemanticPreparation({scope:f.scope,confirm:async()=>assert.fail('No dialog for invalid candidate')});
  const reference=id=>{const m=f.h.memory.get(id),citation=f.h.memory.history(id)[0].citation;return {id,version:m.version,sha256:citation.sha256};};
  const forged=[reference(f.sibling.id),reference(f.colony.id),reference(f.unrelated.id),{...f.input.selected[0],snippet:'renderer fabricated'}];
  for(const selected of forged)assert.throws(()=>c.prepare({...f.input,selected:[selected]}));
  const kept=f.input.selected[0];
  f.api.harnessMemoryUpdate(kept.id,{body:'literal revised'});assert.throws(()=>c.prepare({...f.input,selected:[kept]}));
  const now=reference(kept.id);f.h.run('UPDATE memories SET source_ref=? WHERE id=?','\u00a0enterprise-feedback/1',kept.id);
  assert.throws(()=>c.prepare({...f.input,selected:[now]}));
  const agent=f.api.harnessAgentCreate({name:'former',provider:{kind:'scripted'}}),task=f.api.harnessTaskCreate({projectId:f.p.id,agentId:agent.id,title:'task',goal:'test'});
  const retired=f.h.memory.create({scope:'project',ownerId:f.p.id,title:'former memory',body:'literal body',source:'agent',agentId:agent.id,taskId:task.id});
  const retiredRef=reference(retired.id);f.h.run('UPDATE agents SET fired_at=? WHERE id=?',1,agent.id);
  assert.throws(()=>c.prepare({...f.input,selected:[retiredRef]}));
});
test('late native yes after lost Cancel/clear/scope/Stop All/edited profile cannot hold an approved receipt',async t=>{
  const f=fixture(t);
  for(const invalidate of [(c,ticket)=>c.cancel(ticket),(c)=>c.clear(),()=>{f.s.generation=randomUUID();},()=>{f.s.allowRun=false;},()=>{f.s.instance={};},()=>{f.s.owner={};},()=>{f.s.organizationId='different-owner';}]){
    f.s.allowRun=true;let answer;
    const c=createArchivistSemanticPreparation({scope:f.scope,confirm:()=>new Promise(r=>answer=r)});
    const p=c.prepare(f.input),pending=c.consent(p.ticket);
    invalidate(c,p.ticket);answer(true);
    assert.equal((await pending).status,'stopped');assert.equal(c.current(p.ticket),false);c.clear();
  }
  f.s.allowRun=true;
  let answer;const c=createArchivistSemanticPreparation({scope:f.scope,confirm:()=>new Promise(r=>answer=r)});
  const p=c.prepare(f.input),pending=c.consent(p.ticket);
  f.api.harnessMemoryUpdate(f.input.selected[0].id,{body:'literal changed during dialog'});
  answer(true);assert.equal((await pending).status,'stopped');
  assert.equal(c.current(p.ticket),false);
});
test('native refusal/timeout does not leave approval and late cancellation cannot touch newer exact review',async t=>{
  const f=fixture(t),c=createArchivistSemanticPreparation({scope:f.scope,confirm:async()=>false});
  const old=c.prepare(f.input);assert.equal((await c.consent(old.ticket)).status,'cancelled');assert.equal(c.current(old.ticket),false);
  const second=c.prepare(f.input);assert.equal(c.cancel(old.ticket),false);assert.equal((await c.consent(second.ticket)).status,'cancelled');
  const yes=createArchivistSemanticPreparation({scope:f.scope,confirm:async()=>true});t.after(yes.clear);
  const p=yes.prepare(f.input);assert.equal((await yes.consent(p.ticket)).status,'approved-awaiting-lease');
  const original=Date.now;try{Date.now=()=>original()+6000;assert.equal(yes.current(p.ticket),false);}finally{Date.now=original;}
});

test('prepared and confirming expiry is bounded by wall and independent monotonic clocks',async t=>{
  const f=fixture(t);
  let calls=0,answer;
  const c=createArchivistSemanticPreparation({scope:f.scope,confirm:()=>{calls++;return new Promise(r=>answer=r);}});
  t.after(c.clear);
  const wall=Date.now,hr=process.hrtime.bigint;
  const old=c.prepare(f.input);
  try{Date.now=()=>wall()+120001;assert.equal((await c.consent(old.ticket)).status,'stopped');}finally{Date.now=wall;}
  assert.equal(calls,0);assert.equal(c.cancel(old.ticket),false);
  // An affirmative after a frozen wall/performance clock cannot bypass the
  // independent native high-resolution preview deadline.
  const pending=c.prepare(f.input),wait=c.consent(pending.ticket);
  try{process.hrtime.bigint=()=>hr()+120001000000n;answer(true);assert.equal((await wait).status,'stopped');}
  finally{process.hrtime.bigint=hr;}
  assert.equal(c.cancel(pending.ticket),false);assert.equal(c.current(pending.ticket),false);
  // A backwards wall clock is also rejected, even before the expiry timer.
  const rollback=c.prepare(f.input);
  try{Date.now=()=>wall()-1000;assert.equal((await c.consent(rollback.ticket)).status,'stopped');}
  finally{Date.now=wall;}
  assert.equal(calls,1);
});
test('preview timer discards confirming slot before a late yes and leaves a newer prepared review untouched',async t=>{
  const f=fixture(t),callbacks=[];
  let answer;
  const c=createArchivistSemanticPreparation({scope:f.scope,confirm:()=>new Promise(r=>answer=r)});
  const timer=setTimeout,clear=clearTimeout;let p,pending,newer;
  try{
    global.setTimeout=(fn,ms)=>{const handle={fn,ms,unref(){}};callbacks.push(handle);return handle;};
    global.clearTimeout=handle=>{handle.cleared=true;};
    p=c.prepare(f.input);pending=c.consent(p.ticket);
    assert.equal(PREVIEW_MS,120000);assert.ok(callbacks[0].ms>0&&callbacks[0].ms<=PREVIEW_MS);
    callbacks[0].fn();
    assert.equal(c.cancel(p.ticket),false);
    newer=c.prepare(f.input);answer(true);
    assert.equal((await pending).status,'stopped');
    assert.equal(c.cancel(newer.ticket),true);
  }finally{c.clear();global.setTimeout=timer;global.clearTimeout=clear;}
});

test('actual SQLite final scope callback cancels or replaces an approved receipt; old catch cannot clear newer review',async t=>{
  const f=fixture(t);let calls=0,trigger=null,c,newer;
  c=createArchivistSemanticPreparation({scope:()=>{
    calls++;if(trigger&&calls===4){const action=trigger;trigger=null;action();}
    return f.scope();
  },confirm:async()=>true});t.after(c.clear);
  const p=c.prepare(f.input);assert.equal((await c.consent(p.ticket)).status,'approved-awaiting-lease');
  calls=0;trigger=()=>assert.equal(c.cancel(p.ticket),true);
  assert.equal(c.current(p.ticket),false);assert.equal(c.current(p.ticket),false);
  const q=c.prepare(f.input);assert.equal((await c.consent(q.ticket)).status,'approved-awaiting-lease');
  calls=0;trigger=()=>{assert.equal(c.cancel(q.ticket),true);newer=c.prepare(f.input);};
  assert.equal(c.current(q.ticket),false);assert.ok(newer);assert.equal((await c.consent(newer.ticket)).status,'approved-awaiting-lease');
  assert.equal(c.current(newer.ticket),true);
});
test('reentrant native affirmative and preparation scope callback cannot clear replacement or create false receipt',async t=>{
  const f=fixture(t);let c,old,newer,replace=false;
  c=createArchivistSemanticPreparation({scope:f.scope,confirm:async()=>{
    if(replace){replace=false;assert.equal(c.cancel(old.ticket),true);newer=c.prepare(f.input);}return true;
  }});t.after(c.clear);
  old=c.prepare(f.input);replace=true;assert.equal((await c.consent(old.ticket)).status,'stopped');assert.equal(c.current(old.ticket),false);
  assert.equal((await c.consent(newer.ticket)).status,'approved-awaiting-lease');assert.equal(c.current(newer.ticket),true);
  let calls=0,inner,trigger=true;
  const d=createArchivistSemanticPreparation({scope:()=>{
    calls++;if(trigger&&calls===2){trigger=false;d.clear();inner=d.prepare(f.input);}return f.scope();
  },confirm:async()=>true});t.after(d.clear);
  assert.throws(()=>d.prepare(f.input));assert.ok(inner);
  assert.equal((await d.consent(inner.ticket)).status,'approved-awaiting-lease');assert.equal(d.current(inner.ticket),true);
});
test('actual blocking final scope callback beyond dispatch window cannot leave a current native receipt',async t=>{
  const f=fixture(t);let calls=0,block=false;
  const c=createArchivistSemanticPreparation({scope:()=>{
    calls++;if(block&&calls===4){block=false;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,DISPATCH_MS+20);}return f.scope();
  },confirm:async()=>true});t.after(c.clear);
  const p=c.prepare(f.input);assert.equal((await c.consent(p.ticket)).status,'approved-awaiting-lease');
  calls=0;block=true;const started=process.hrtime.bigint();assert.equal(c.current(p.ticket),false);assert.ok(process.hrtime.bigint()-started>=BigInt(DISPATCH_MS)*1000000n);assert.equal(c.cancel(p.ticket),false);
});
