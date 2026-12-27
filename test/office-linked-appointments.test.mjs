import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {Harness} from '../src/harness/index.js';
import {assignOffice,linkedAppointments,officeView} from '../src/harness/office.js';
import {readCalendar,changeCalendar} from '../src/harness/calendar.js';
import {Multiverse} from '../src/core/multiverse.js';
import {exportBackup,restoreBackup} from '../src/core/backup.js';
import {tempDir} from './tempdir.js';
const provider={kind:'scripted',script:[{say:'fixture not executed'}]};
const start=Date.UTC(2027,0,2,12),end=start+3600000;
const owner=(revision,title)=>({op:'create',expectedRevision:revision,title,start,end});
const linked=(revision,title,employeeId)=>({...owner(revision,title),employeeId});
function fixture(){
 const world={id:'A',root:tempDir('office-linked-'),paused:true},hub=new HarnessHub(),api=hub.actions(()=>world);
 const a=api.harnessAgentCreate({name:'Lead actual',profession:'Engineer',provider});
 const b=api.harnessHire({leadId:a.id,name:'Selected actual',profession:'Archivist'});
 const h=hub.worlds.get(world.id).harness;
 const assign=id=>{const v=api.harnessOffice();return api.harnessOfficeAssign({agentId:id,expectedAgentId:v.employee?.id??null,expectedRevision:v.revision});};
 assign(b.id);
 const v1=api.harnessCalendarChange(owner(null,'PRIVATE_OWNER_ONLY'));
 const link=(rev,title,id)=>{const r=api.harnessCalendarEmployeeRoster();return api.harnessCalendarEmployeeChange(r.worldId,r.scope,linked(rev,title,id));};
 const read=(v=api.harnessOffice())=>api.harnessOfficeLinkedAppointments(v.worldId,v.scope,{employeeId:v.employee.id,revision:v.revision});
 const current=(v,r)=>api.harnessOfficeLinkedAppointmentsCurrent(v.worldId,v.scope,{employeeId:v.employee.id,revision:v.revision,calendarRevision:r.calendarRevision});
 return {world,hub,api,a,b,h,assign,v1,link,read,current};
}
test('actual v1 empty, v2 selected former linked appointments only, both revision guards, corrupt and foreign fail closed',()=>{
 const f=fixture();try{
  const v=f.api.harnessOffice(),empty=f.read(v);assert.deepEqual(empty.appointments,[]);assert.equal(empty.calendarRevision,f.v1.revision);assert.doesNotMatch(JSON.stringify(empty),/PRIVATE_OWNER/);
  const first=f.link(f.v1.revision,'Selected actual appointment',f.b.id);
  const second=f.link(first.revision,'PRIVATE_OTHER_APPOINTMENT',f.a.id);
  const r=f.read(v);assert.deepEqual(r.appointments,second.events.filter(e=>e.employeeId===f.b.id).map(({id,title,start,end})=>({id,title,start,end})));
  assert.equal(r.schedule,null);assert.equal(r.availability,null);assert.doesNotMatch(JSON.stringify(r),new RegExp(f.a.id+'|PRIVATE_OTHER|PRIVATE_OWNER'));
  assert.equal(f.current(v,r).current,true);
  assert.throws(()=>f.api.harnessOfficeLinkedAppointments('foreign',v.scope,{employeeId:f.b.id,revision:v.revision}));
  assert.throws(()=>f.api.harnessOfficeLinkedAppointments(v.worldId,v.scope,{employeeId:f.a.id,revision:v.revision}));
  const changed=f.api.harnessCalendarChange(owner(second.revision,'PRIVATE_NEW_OWNER'));
  assert.throws(()=>f.current(v,r),/appointment evidence unavailable/);
  f.h.hr.fire(f.h.hr.review(f.b.id));assert.equal(f.read(v).appointments.length,1);assert.equal(f.read(v).appointments[0].title,'Selected actual appointment');
  // Raw malformed UTF-8, duplicate key and orphaned employee in a v2 calendar
  // fail closed without disclosing other titles or mutating original bytes.
  const key='living-hypernet.calendar.v1',raw=f.h.get('SELECT value FROM settings WHERE key=?',key).value;
  for(const bytes of [Buffer.from([0xff]),Buffer.from(raw.replace('"employeeId":','"employeeId":null,"employeeId":')),Buffer.from(JSON.stringify({...changed,events:changed.events.map(e=>e.employeeId?{...e,employeeId:'f0000000-0000-4000-8000-000000000000'}:e)}))]){
   f.h.run('UPDATE settings SET value=CAST(? AS TEXT) WHERE key=?',bytes,key);assert.throws(()=>f.read(v),/appointment evidence unavailable/);
   assert.deepEqual(Buffer.from(f.h.get('SELECT CAST(value AS BLOB) bytes FROM settings WHERE key=?',key).bytes),bytes);
  }
  f.h.run('UPDATE settings SET value=? WHERE key=?',raw,key);
  f.hub.close(f.world.id);assert.throws(()=>f.read(v));assert.equal(f.hub.worlds.size,0);
  const reopened=f.api.harnessOffice();assert.notEqual(reopened.scope,v.scope);assert.throws(()=>f.read(v));assert.equal(f.read(reopened).appointments.length,1);
 }finally{f.hub.closeAll();}
});
test('actual backup restores selected linked former appointment and fresh both revisions without dispatch',()=>{
 const parent=tempDir('office-appointments-backup-'),worlds=new Multiverse(path.join(parent,'source')),h=new Harness(path.join(worlds.active.root,'harness'));
 try{
  const lead=h.createAgent({name:'Lead',profession:'Engineer',provider}),a=h.hr.hire({leadId:lead.id,name:'Former',profession:'Archivist'},p=>p);
  const office=assignOffice(h,{agentId:a.id,expectedAgentId:null,expectedRevision:null});
  const v1=changeCalendar(h,owner(null,'PRIVATE_UNLINKED')),v2=changeCalendar(h,linked(v1.revision,'Selected appointment',a.id),{employeeLinks:true});h.hr.fire(h.hr.review(a.id));
  const backup=exportBackup(worlds.active,parent),file=path.join(backup.folder,'harness','harness.db'),before=fs.readFileSync(file);
  const r=new Harness(path.join(restoreBackup(backup.folder,path.join(parent,'restored')),'harness'));
  try{
   const restored=officeView(r),calendar=readCalendar(r);
   assert.notEqual(restored.revision,office.revision);assert.notEqual(calendar.revision,v2.revision);
   assert.throws(()=>linkedAppointments(r,{employeeId:a.id,revision:office.revision}));
   const out=linkedAppointments(r,{employeeId:a.id,revision:restored.revision});
   assert.equal(out.appointments[0].title,'Selected appointment');assert.equal(out.appointments.length,1);assert.doesNotMatch(JSON.stringify(out),/PRIVATE_UNLINKED/);
   assert.equal(r.tasks().length,0);assert.equal(r.approvals().length,0);
  }finally{r.close();}
  assert.deepEqual(fs.readFileSync(file),before);
 }finally{h.close();worlds.close();}
});
test('Actual Station physical Employee Office explicit linked appointments and held selection, route, calendar revision and desk ABA invalidation',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const f=fixture();t.after(()=>f.hub.closeAll());
 const first=f.link(f.v1.revision,'Selected appointment',f.b.id),second=f.link(first.revision,'PRIVATE_OTHER_APPOINTMENT',f.a.id);
 let hold=false,release,reads=0,checks=0;
 window.mall={call:async(name,...args)=>{
  if(name==='summary')return {worldId:f.world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
  if(name==='harnessOfficeLinkedAppointments'){reads++;const r=f.api[name](...args);if(hold)return new Promise(resolve=>release=()=>resolve(r));return r;}
  if(name==='harnessOfficeLinkedAppointmentsCurrent')checks++;
  return f.api[name](...args);
 },onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?office-linked-actual');
 const panel=document.getElementById('panel'),btn=name=>[...panel.querySelectorAll('button')].find(b=>b.textContent===name),section=()=>panel.querySelector('[aria-label="Linked office appointments"]');
 const until=async(pred,msg)=>{for(let i=0;i<400;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}assert.fail(msg+' '+panel.textContent);};
 const open=async()=>{await until(()=>document.querySelector('[data-district="engineering"]'),'engineering');document.querySelector('#district-strip [data-district="engineering"]').click();btn('Employee Office').click();await until(()=>btn('Read linked employee appointments'),'office');};
 const read=()=>btn('Read linked employee appointments').click(),waitHeld=async()=>{release=null;read();await until(()=>release,'held read');};
 await open();assert.equal(reads,0);read();await until(()=>section().textContent.includes('Selected appointment'),'selected actual appointment');
 assert.doesNotMatch(section().textContent,/PRIVATE_OTHER|PRIVATE_OWNER/);assert.match(section().textContent,/Nothing schedules work/);assert.equal(checks,1);
 hold=true;await waitHeld();const select=panel.querySelector('[aria-label="Office employee"]');
 const choose=id=>{select.querySelector('option[selected]')?.removeAttribute('selected');select.querySelector('option[value="'+id+'"]').selected=true;select.dispatchEvent(new window.Event('change'));};
 choose(f.a.id);release();await new Promise(r=>setTimeout(r,15));assert.doesNotMatch(section().textContent,/Selected appointment/);assert.equal(checks,1);
 choose(f.b.id);await waitHeld();const prior=section();document.getElementById('desktop-open').click();await until(()=>panel.textContent.includes('Station desktop'),'route detached');release();await new Promise(r=>setTimeout(r,15));assert.equal(prior.isConnected,false);assert.equal(checks,1);
 await open();await waitHeld();f.api.harnessCalendarChange(owner(second.revision,'PRIVATE_NEW_OWNER'));release();await until(()=>section().textContent.includes('evidence unavailable'),'calendar revision denied');assert.doesNotMatch(section().textContent,/Selected appointment/);assert.equal(checks,2);
 await waitHeld();const before=f.api.harnessOffice().revision;f.assign(f.a.id);f.assign(f.b.id);assert.notEqual(f.api.harnessOffice().revision,before);release();await until(()=>!btn('Read linked employee appointments').disabled,'ABA retired');assert.match(section().textContent,/evidence unavailable/);assert.doesNotMatch(section().textContent,/Selected appointment/);assert.equal(checks,3);
});
