'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {Ecosystem}=require('../src/core/ecosystem');
const {Mall}=require('../src/core/shift');

const releases=new WeakMap();
function profile(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'ecosystem-test-'));
  const close=[];
  releases.set(t,close);
  t.after(()=>{for(const release of close.reverse())release();fs.rmSync(root,{recursive:true,force:true});});
  return root;
}
test('Exchange validates data-only manifest, hashes and exact permissions; versions roll back', t=>{
  const root=profile(t), e=new Ecosystem(root,{now:()=>101});
  releases.get(t).push(()=>e.close());
  const v1=e.preview('sample:1.0.0'),v2=e.preview('sample:1.1.0');
  assert.match(v1.digest,/^[a-f0-9]{64}$/);
  assert.equal(e.preview(JSON.stringify({...v1.manifest,assets:[...v1.manifest.assets].reverse()}),v1.digest).matched,true);
  assert.throws(()=>e.install(v1.manifest,'0'.repeat(64),['notes:read']),/did not match/);
  assert.throws(()=>e.preview({...v1.manifest,permissions:['shell']}),/permission/);
  assert.throws(()=>e.preview({...v1.manifest,assets:[{path:'../note.txt',text:'deny'}]}),/flat/);
  assert.throws(()=>e.preview({...v1.manifest,assets:[{path:'index.js',text:'deny'}]}),/flat/);
  assert.throws(()=>e.preview({...v1.manifest,assets:[{path:'check.md',text:'deny'}]}),/undeclared/);
  assert.throws(()=>e.preview({...v1.manifest,dependencies:[]}),/data-only/);
  assert.throws(()=>e.install(v1.manifest,v1.digest,[]),/Approve/);
  assert.equal(e.install(v1.manifest,v1.digest,['notes:read']).changed,true);
  assert.equal(e.install(v1.manifest,v1.digest,['notes:read']).changed,false);
  const altered=e.preview({...v1.manifest,description:'Different bytes.'});
  assert.throws(()=>e.install(altered.manifest,altered.digest,['notes:read']),/different recorded/);
  e.install(v2.manifest,v2.digest,['template:read','notes:read']);
  assert.equal(e.summary().packs.find(p=>p.active).version,'1.1.0');
  assert.throws(()=>e.rollback(v1.manifest.id,'1.0.0',[]),/Approve/);
  e.rollback(v1.manifest.id,'1.0.0',['notes:read']);
  assert.equal(e.summary().packs.find(p=>p.active).version,'1.0.0');
  assert.deepEqual(e.summary().exchangeHistory.map(a=>a.kind),['rollback','install','install']);
  assert.throws(()=>e.db.prepare('DELETE FROM pack_versions').run(),/Append-only/);
});
test('Academy accepts only native same-project Closing Shift evidence, stores immutable verdicts and records rollbacks', t=>{
  const root=profile(t), m=new Mall(root);
  const e=new Ecosystem(root,{receiptFor:id=>m.receipt(id),projectFor:id=>m.project(id),now:()=>201});
  releases.get(t).push(()=>{e.close();m.close();});
  const project=m.claim('two'), other=m.claim('single');
  const studio=e.createStudio('documentation-release','Arcade Handoff',project.id);
  assert.equal(e.createStudio('documentation-release','Arcade Handoff',project.id).id,studio.id);
  assert.throws(()=>e.createStudio('fabricated-template','Unknown',project.id),/Unknown/);
  const wrong=m.run(other.id,true);
  assert.throws(()=>e.linkReceipt(studio.id,wrong.id),/does not belong/);
  const waiting=m.run(project.id,true);
  assert.throws(()=>e.evaluate(studio.id,waiting.id),/Link/);
  e.linkReceipt(studio.id,waiting.id);
  const failure=e.evaluate(studio.id,waiting.id);
  assert.equal(failure.verdict,'fail');
  assert.throws(()=>e.promote(studio.id,failure.id,true),/Only a passing/);
  const done=m.run(project.id,true,waiting.id,waiting.candidates[0]);
  assert.equal(done.status,'review');
  e.linkReceipt(studio.id,done.id);
  const pass=e.evaluate(studio.id,done.id);
  assert.equal(pass.verdict,'pass');
  assert.equal(e.evaluate(studio.id,done.id).id,pass.id);
  assert.throws(()=>e.promote(studio.id,pass.id,false),/Explicit/);
  assert.equal(e.promote(studio.id,pass.id,true).changed,true);
  assert.equal(e.promote(studio.id,pass.id,true).changed,false);
  assert.equal(e.summary().studios[0].activeEvaluation,pass.id);
  assert.throws(()=>e.revert(studio.id,pass.id,false),/Explicit/);
  assert.throws(()=>e.revert(studio.id,failure.id,true),/current promotion/);
  e.revert(studio.id,pass.id,true);
  const installed=e.summary().studios[0];
  assert.equal(installed.activeEvaluation,null);
  assert.deepEqual(installed.decisions.map(a=>a.kind),['rollback','promotion']);
  assert.deepEqual(installed.evaluations.map(x=>x.verdict),['pass','fail']);
  assert.throws(()=>e.db.prepare('UPDATE evaluations SET verdict=? WHERE id=?').run('pass',failure.id),/Append-only/);
  const reopened=new Ecosystem(root,{receiptFor:id=>m.receipt(id)});
  releases.get(t).push(()=>reopened.close());
  assert.deepEqual(reopened.summary().studios[0].evaluations.map(x=>x.id),[pass.id,failure.id]);
});
test('Renderer previews textual assets without interpreting markup',async()=>{
  const {parseHTML}=require('linkedom');
  const {document}=parseHTML('<html><body></body></html>');
  const {ecosystemPanel}=await import('../src/ui/ecosystem-panel.mjs');
  const node=(tag,value,attrs={})=>{
    const el=document.createElement(tag);
    if(value!=null)el.textContent=value;
    for(const [k,v] of Object.entries(attrs)) if(v!==null&&v!==false)el.setAttribute(k,String(v));
    return el;
  };
  const container=(tag,...kids)=>{const e=node(tag);e.append(...kids);return e;};
  const button=(str,cb)=>{const b=node('button',str);b.addEventListener('click',cb);return b;};
  const operations=[];
  const sample={id:'sample:1.0.0',name:'Data Pack',version:'1.0.0'};
  const p=ecosystemPanel({document,node,button,row:(...kids)=>container('div',...kids),text:x=>node('p',x),
    box:(...kids)=>container('div',...kids),call:async(operation,...args)=>{
      operations.push([operation,...args]);
      if(operation==='ecosystem.summary')return {samples:[sample],packs:[],templates:[],studios:[],exchangeHistory:[]};
      if(operation==='ecosystem.preview') return {manifest:{name:'Pack',version:'1.0.0',description:'<svg onload>Unsafe-looking text',permissions:['notes:read'],
        assets:[{path:'a.txt',text:'<script>sentinel()</script>'}]},digest:'f'.repeat(64)};
    },act:async f=>{try{await f();}catch(e){operations.push(['local-error',e.message]);}},say:()=>{},section:'exchange'});
  document.body.append(p);
  await new Promise(resolve=>setTimeout(resolve,0));
  const find=s=>[...p.querySelectorAll('button')].find(b=>b.textContent===s);
  find('Review bundled pack').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.match(p.textContent,/<script>sentinel/);
  assert.equal(p.querySelector('script'),null);
  assert.equal(p.querySelector('svg'),null);
  find('Install reviewed data pack').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(operations.some(c=>c[0]==='ecosystem.install'),false);
  for(const input of p.querySelectorAll('input[type=checkbox]'))input.checked=true;
  find('Install reviewed data pack').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(operations.find(c=>c[0]==='ecosystem.install')?.slice(-1),[['notes:read']]);
});

test('Academy enrollment binds independent repair, abstain and block checks to an exact evaluation across restart',t=>{
  const root=profile(t), mall=new Mall(root);
  let changedReceipt=null;
  const options={
    receiptFor:id=>{
      const receipt=mall.receipt(id);
      return id===changedReceipt?{...receipt,digest:'0'.repeat(64)}:receipt;
    },projectFor:id=>mall.project(id),now:()=>301,
  };
  let academy=new Ecosystem(root,options);
  releases.get(t).push(()=>{academy.close();mall.close();});
  const project=mall.claim('varied'),studio=academy.createStudio('documentation-release','Weather Room',project.id);
  const receipt=mall.run(project.id,true);
  academy.linkReceipt(studio.id,receipt.id);
  const evaluation=academy.evaluate(studio.id,receipt.id);
  assert.throws(()=>academy.assess(studio.id,evaluation.id,true),/Enroll/);
  assert.throws(()=>academy.enroll(studio.id,false),/Confirm/);
  academy.enroll(studio.id,true);
  assert.throws(()=>academy.assess(studio.id,evaluation.id,false),/Approve/);
  assert.throws(()=>academy.promote(studio.id,evaluation.id,true),/passing holdouts/);
  const snapshot=mall.snapshot(project.id);
  const proof=academy.assess(studio.id,evaluation.id,true);
  assert.equal(proof.verdict,'pass');
  assert.match(proof.fixtureDigest,/^[a-f0-9]{64}$/);
  assert.equal(proof.linkedDigest,evaluation.details.linkedDigest);
  assert.deepEqual(proof.results.map(x=>[x.status,x.verdict]),[['review','pass'],['choice','pass'],['blocked','pass']]);
  assert.equal(new Set(proof.results.map(x=>x.sourceDigest)).size,3);
  assert.deepEqual(mall.snapshot(project.id),snapshot);
  assert.equal(mall.summary().receipts.length,1);
  assert.equal(academy.assess(studio.id,evaluation.id,true).changed,false);
  assert.throws(()=>academy.db.exec('DELETE FROM academy_attempts'),/Append-only/);
  academy.close();
  academy=new Ecosystem(root,options);
  assert.equal(academy.summary().studios[0].evaluations[0].academy.fixtureDigest,proof.fixtureDigest);
  changedReceipt=receipt.id;
  assert.throws(()=>academy.promote(studio.id,evaluation.id,true),/underlying receipt changed/);
  changedReceipt=null;
  assert.equal(academy.promote(studio.id,evaluation.id,true).changed,true);
  const next=mall.run(project.id,true);
  academy.linkReceipt(studio.id,next.id);
  const newEvaluation=academy.evaluate(studio.id,next.id);
  assert.throws(()=>academy.promote(studio.id,newEvaluation.id,true),/passing holdouts/);
  assert.equal(academy.summary().studios[0].activeEvaluation,evaluation.id);
});

test('Academy panel enrolls a real studio, then runs holdouts before offering promotion',async t=>{
  const root=profile(t),mall=new Mall(root),project=mall.claim('single');
  const academy=new Ecosystem(root,{receiptFor:id=>mall.receipt(id),projectFor:id=>mall.project(id)});
  releases.get(t).push(()=>{academy.close();mall.close();});
  const studio=academy.createStudio('documentation-release','Front Counter',project.id),receipt=mall.run(project.id,true);
  academy.linkReceipt(studio.id,receipt.id);
  const evaluation=academy.evaluate(studio.id,receipt.id);
  const {parseHTML}=require('linkedom');
  const {document}=parseHTML('<html><body></body></html>');
  const {ecosystemPanel}=await import('../src/ui/ecosystem-panel.mjs');
  const node=(tag,content,attributes={})=>{
    const el=document.createElement(tag);
    if(content!=null)el.textContent=content;
    for(const [key,value] of Object.entries(attributes))el.setAttribute(key,value);
    return el;
  };
  const container=(...children)=>{const el=node('div');el.append(...children);return el;};
  let pending;
  const render=async()=>{
    const methods={summary:'summary',enroll:'enroll',assess:'assess',promote:'promote'};
    document.body.replaceChildren(ecosystemPanel({
      section:'academy',projectId:project.id,node,row:container,box:container,text:x=>node('p',x),say:()=>{},
      call:async(name,...args)=>academy[methods[name.split('.')[1]]](...args),
      act:fn=>{pending=Promise.resolve().then(fn).then(render);},
      button:(label,action)=>{const el=node('button',label);el.addEventListener('click',action);return el;},
    }));
    await Promise.resolve();
  };
  const find=label=>[...document.querySelectorAll('button')].find(el=>el.textContent===label);
  const click=async label=>{assert.ok(find(label),label);find(label).click();await pending;};
  await render();
  document.querySelector('input[type=checkbox]').checked=true;
  await click('Enroll in documentation holdouts');
  assert.equal(find('Promote evaluation'),undefined);
  await click('Run holdouts for evaluation #'+evaluation.id);
  assert.match(document.body.textContent,/Synthetic holdout results: PASS/);
  document.querySelector('input[type=checkbox]').checked=true;
  await click('Promote evaluation');
  assert.equal(academy.summary().studios[0].activeEvaluation,evaluation.id);
});
