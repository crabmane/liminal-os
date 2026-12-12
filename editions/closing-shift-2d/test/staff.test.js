'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {Mall}=require('../src/core/shift');
const {StaffDesk}=require('../src/core/staff');

test('staff sessions are evidence-linked, separate, scoped, and recover after restart',t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'closing-staff-test-'));
  const mall=new Mall(folder);
  const opts={
    project:id=>mall.summary().projects.find(p=>p.id===id),
    receipt:id=>mall.receipt(id),
    receipts:id=>mall.summary().receipts.filter(r=>r.project===id),
  };
  let desk=new StaffDesk(folder,opts);
  t.after(()=>{desk?.close(); mall.close(); fs.rmSync(folder,{recursive:true,force:true});});
  const project=mall.claim('single').id;
  const foreign=mall.claim('single').id;
  const first=mall.run(project,true).id;
  const second=mall.run(project,true).id;
  const other=mall.run(foreign,true).id;
  const sam=desk.create(project,{label:'Sam',role:'Builder'});
  const jo=desk.create(project,{label:'Jo',role:'Reviewer'});
  assert.throws(()=>desk.create(project,{label:'sam',role:'Builder'}),/already used/);
  assert.throws(()=>desk.create(project,{label:'Jo',role:'shell agent'}),/role/);
  assert.throws(()=>desk.create(project,{label:'Test',role:'Reviewer',cmd:'anything'}),/Invalid staff/);
  const unrelated=desk.create(foreign,{label:'Sam',role:'Builder'});
  const assign=(values)=>desk.assign(project,{staff:sam,title:'Verify docs',scope:'Review patch only',receipt:first,...values});
  assert.throws(()=>assign({staff:unrelated}),/from this project/);
  assert.throws(()=>assign({receipt:other}),/Evidence must belong/);
  assert.throws(()=>assign({receipt:99_999}),/existing evidence/);
  const one=assign({});
  const two=assign({staff:jo, title:'Review dependencies',receipt:second});
  const read=id=>desk.summary(project).sessions.find(s=>s.id===id);
  const initial=read(one).version;
  const update=(session,next,extra)=>desk.transition(project,{session,expected:read(session).version,next,note:'checked receipt; no writes',...extra});
  assert.throws(()=>update(one,'done'),/workf/);
  assert.throws(()=>update(one,'active',{receipt:other}),/Evidence/);
  assert.throws(()=>update(one,'handoff',{staff:unrelated}),/this project/);
  update(one,'active');
  assert.throws(()=>update(one,'blocked',{expected:initial}),/Refresh/);
  update(one,'review');
  update(one,'handoff',{staff:jo,note:'Apply reviewer checklist only',receipt:second});
  assert.equal(read(one).staff,jo);
  assert.equal(read(one).status,'queued');
  assert.equal(read(one).scope,'Review patch only');
  assert.equal(read(two).status,'queued');
  assert.deepEqual(read(two).history.map(h=>h.kind),['assigned']);
  assert.equal(read(one).history.at(-1).prior,sam);
  assert.equal(read(one).history.at(-1).receipt,second);
  assert.deepEqual(desk.summary(project).receipts.map(r=>r.id),[second,first]);
  update(two,'active');
  update(two,'review');
  update(two,'done');
  assert.throws(()=>update(two,'handoff',{staff:sam}),/closed/);
  desk.close(); desk=null;
  desk=new StaffDesk(folder,opts);
  assert.equal(read(two).status,'done');
  assert.deepEqual(read(one).history.map(h=>h.kind),['assigned','status','status','handoff']);
  assert.equal(desk.summary(foreign).sessions.length,0);
  assert.throws(()=>desk.summary('bogus'),/existing mall project/);
});

test('fixed discovery reads PATH metadata without launching a found binary',t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'closing-staff-bin-'));
  const desk=new StaffDesk(folder,{env:{PATH:folder}});
  t.after(()=>{desk.close();fs.rmSync(folder,{recursive:true,force:true});});
  const bin=path.join(folder,process.platform==='win32'?'claude.exe':'claude');
  const sentinel=path.join(folder,'attached');
  fs.writeFileSync(bin,'#!/bin/sh\ntouch "'+sentinel+'"\n',{mode:0o700});
  assert.deepEqual(desk.discover(),[{name:'claude',found:true,diagnostic:false,mode:'path-only'},{name:'codex',found:false,diagnostic:false,mode:'path-only'}]);
  assert.equal(fs.existsSync(sentinel),false);
});

test('staff panel displays evidence, ownership and history as text, with discovery only on click',async()=>{
  const {parseHTML}=require('linkedom');
  const {staffPanel}=await import('../src/ui/staff-panel.mjs');
  const {document,Event}=parseHTML('<html><body></body></html>');
  const node=(tag,content,attrs={})=>{
    const el=document.createElement(tag);
    if(content!=null)el.textContent=content;
    for(const [k,v] of Object.entries(attrs)) if(v!=null&&v!==false)el.setAttribute(k,v===true?'':v);
    return el;
  };
  const wrap=(...elements)=>{const el=node('div');el.append(...elements);return el;};
  const button=(label,action)=>{const el=node('button',label);el.addEventListener('click',action);return el;};
  const notes=[];
  const calls=[];
  const el=await staffPanel({projectId:'demo',act:fn=>fn(),say:x=>notes.push(x),node,button,row:wrap,
    box:wrap,text:s=>node('p',s),call:async(name,...args)=>{
      calls.push([name,...args]);
      if(name==='staffDiscover')return [{name:'claude',found:true},{name:'codex',found:false}];
      return {profiles:[{id:'sam',label:'<img src=x>',role:'Reviewer'}],receipts:[{id:18,status:'review'}],
        sessions:[{id:'s1',staff:'sam',title:'Review guide',scope:'Evidence only',receipt:18,status:'queued',version:1,
          history:[{kind:'assigned',staff:'sam',status:'queued',at:0,receipt:18,note:'<svg onload=bad>'}],next:['active']}]};
    }});
  assert.deepEqual(calls,[['staffSummary','demo']]);
  assert.match(el.textContent,/<img src=x>/);
  assert.match(el.textContent,/Evidence #18/);
  assert.match(el.textContent,/<svg onload=bad>/);
  assert.equal(el.querySelectorAll('img,svg').length,0);
  const discovery=Array.from(el.querySelectorAll('button')).find(e=>e.textContent.includes('Check for'));
  discovery.dispatchEvent(new Event('click'));
  await Promise.resolve();
  assert.deepEqual(calls.at(-1),['staffDiscover']);
  assert.match(el.textContent,/found on PATH \(not run or authenticated\)/);
  assert.deepEqual(notes,[]);
});

test('native --version is fixed, explicit, isolated, and bounded; scripts and unknown names are rejected',async t=>{
  const {EventEmitter}=require('node:events');
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'closing-staff-native-'));
  const codex=path.join(folder,'codex');
  fs.writeFileSync(codex,Buffer.from('7f454c46','hex'),{mode:0o700});
  const claude=path.join(folder,'claude');
  fs.writeFileSync(claude,'#!/bin/bash\necho "1.2.3"\n',{mode:0o700});
  const launches=[];let outcome='ok';
  const launch=(file,args,opts)=>{
    const child=new EventEmitter();
    child.stdout=new EventEmitter();child.stderr=new EventEmitter();
    child.kill=(signal)=>{child.killed=signal;};
    launches.push({file,args,opts,child});
    setImmediate(()=>{
      if(outcome==='ok'){child.stdout.emit('data',Buffer.from('codex-cli 1.2.3\n'));child.emit('close',0);}
      if(outcome==='oversize')child.stderr.emit('data',Buffer.alloc(2049));
    });
    return child;
  };
  const d=new StaffDesk(folder,{env:{PATH:folder,ANTHROPIC_API_KEY:'not-forwarded',HTTPS_PROXY:'not-forwarded'},platform:'linux',launch,timeout:25});
  t.after(()=>{d.close();fs.rmSync(folder,{recursive:true,force:true});});
  assert.equal(d.discover().find(x=>x.name==='codex').diagnostic,true);
  assert.equal(d.discover().find(x=>x.name==='claude').diagnostic,false);
  await assert.rejects(d.diagnose('./codex',true),/Unsupported/);
  await assert.rejects(d.diagnose('codex',1),/Approve/);
  await assert.rejects(d.diagnose('claude',true),/shims/);
  assert.equal(launches.length,0);
  assert.deepEqual(await d.diagnose('codex',true),{name:'codex',status:'version-reported',version:'1.2.3'});
  assert.deepEqual(launches[0].args,['--version']);
  assert.equal(launches[0].file,codex);
  assert.equal(launches[0].opts.shell,false);
  assert.notEqual(launches[0].opts.cwd,folder);
  assert.equal(launches[0].opts.env.ANTHROPIC_API_KEY,undefined);
  assert.equal(launches[0].opts.env.HTTPS_PROXY,undefined);
  assert.equal(launches[0].opts.env.CODEX_HOME,launches[0].opts.cwd);
  assert.equal(fs.existsSync(launches[0].opts.cwd),false);
  outcome='oversize';
  assert.equal((await d.diagnose('codex',true)).status,'output-limit');
  assert.equal(launches[1].child.killed,'SIGKILL');
  outcome='hang';
  const active=d.diagnose('codex',true);
  await assert.rejects(d.diagnose('codex',true),/already active/);
  assert.equal((await active).status,'timed-out');
  assert.equal(launches[2].child.killed,'SIGKILL');
});
