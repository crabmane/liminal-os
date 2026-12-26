'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {Harness}=require('../src/harness'),{HarnessHub}=require('../src/harness/desktop');
const {changeCalendar,readCalendar,calendarEmployees}=require('../src/harness/calendar');
const {Multiverse}=require('../src/core/multiverse'),{exportBackup,restoreBackup}=require('../src/core/backup');
const {tempDir}=require('./tempdir');
const start=Date.UTC(2027,0,1,12),end=start+3600000,key='living-hypernet.calendar.v1';
const provider={kind:'scripted',script:[{say:'fixture not executed'}]};
const input=(rev,title='Owner appointment')=>({op:'create',expectedRevision:rev,title,start,end});
const linked=(rev,id,title='Employee appointment')=>({...input(rev,title),employeeId:id});
function seed(h){
 const lead=h.createAgent({name:'Lead',profession:'Engineer',provider});
 const employee=h.hr.hire({leadId:lead.id,name:'Assigned',profession:'Archivist'},p=>p);
 const unrelated=h.hr.hire({leadId:lead.id,name:'Unrelated former',profession:'Archivist'},p=>p);
 h.hr.fire(h.hr.review(unrelated.id));return {lead,employee,unrelated};
}
test('legacy owner data migrates only on explicit valid employee association, preserves historical former links and ordinary edits',()=>{
 const root=tempDir('employee-calendar-');let h=new Harness(root);
 try{
  const a=seed(h),first=changeCalendar(h,input(null));assert.equal(first.version,1);
  const firstRaw=h.get('SELECT value FROM settings WHERE key=?',key).value;
  assert.deepEqual(readCalendar(h),first);assert.equal(h.get('SELECT value FROM settings WHERE key=?',key).value,firstRaw);
  assert.throws(()=>changeCalendar(h,linked(first.revision,a.employee.id)),/explicitly/);
  assert.throws(()=>changeCalendar(h,linked(first.revision,'f0000000-0000-4000-8000-000000000000'),{employeeLinks:true}),/current employee/);
  assert.throws(()=>changeCalendar(h,linked(first.revision,a.unrelated.id),{employeeLinks:true}),/current employee/);
  const v=changeCalendar(h,linked(first.revision,a.employee.id),{employeeLinks:true});assert.equal(v.version,2);
  assert.deepEqual(v.events.find(e=>e.id===first.events[0].id),{...first.events[0],employeeId:null});
  const e=v.events.find(e=>e.employeeId===a.employee.id);assert.ok(e);assert.throws(()=>changeCalendar(h,linked(first.revision,a.lead.id),{employeeLinks:true}),/calendar changed/);
  h.hr.fire(h.hr.review(a.employee.id));
  const roster=calendarEmployees(h);assert.deepEqual(roster.choices.map(x=>x.id),[a.lead.id]);assert.deepEqual(roster.historical.map(x=>x.id),[a.employee.id]);assert.doesNotMatch(JSON.stringify(roster),/Unrelated former/);
  assert.throws(()=>changeCalendar(h,linked(v.revision,a.employee.id),{employeeLinks:true}),/former/);
  const edited=changeCalendar(h,{op:'update',expectedRevision:v.revision,id:e.id,title:'Historical edited title',start,end});
  assert.equal(edited.events.find(x=>x.id===e.id).employeeId,a.employee.id);
  const extra=changeCalendar(h,input(edited.revision,'Ordinary extra'));assert.equal(extra.events.find(x=>x.title==='Ordinary extra').employeeId,null);
  assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);
  h.close();h=new Harness(root);assert.deepEqual(readCalendar(h),extra);
  assert.throws(()=>changeCalendar(h,{op:'update',expectedRevision:extra.revision,id:e.id,title:'Try link',start,end,employeeId:a.employee.id},{employeeLinks:true}),/former/);
  const cleared=changeCalendar(h,{op:'update',expectedRevision:extra.revision,id:e.id,title:'Deliberately unlinked',start,end,employeeId:null},{employeeLinks:true});
  assert.equal(cleared.events.find(x=>x.id===e.id).employeeId,null);assert.deepEqual(calendarEmployees(h).historical,[]);
 }finally{h.close();}
});
test('actual scope-only employee roster/change does not open a runtime and rejects foreign or stale tickets',()=>{
 let world={id:'A',root:tempDir('employee-calendar-scope-'),paused:true};const hub=new HarnessHub(),api=hub.actions(()=>world);
 try{
  assert.throws(()=>api.harnessCalendarEmployeeRoster());assert.equal(hub.worlds.size,0);
  const first=api.harnessCalendar();const a=api.harnessAgentCreate({name:'Owner',profession:'Engineer',provider});
  const roster=api.harnessCalendarEmployeeRoster();assert.equal(roster.revision,first.revision);
  assert.throws(()=>api.harnessCalendarEmployeeChange('B',roster.scope,linked(first.revision,a.id)));
  assert.throws(()=>api.harnessCalendarChange(linked(first.revision,a.id)));
  const saved=api.harnessCalendarEmployeeChange(roster.worldId,roster.scope,linked(first.revision,a.id));assert.equal(saved.events[0].employeeId,a.id);
  world={id:'B',root:tempDir('employee-calendar-foreign-'),paused:true};
  assert.throws(()=>api.harnessCalendarEmployeeChange('B',roster.scope,linked(saved.revision,a.id)));assert.equal(hub.worlds.size,1);
  api.harnessCalendar();const foreign=api.harnessCalendarEmployeeRoster();
  assert.throws(()=>api.harnessCalendarEmployeeChange('B',foreign.scope,linked(null,a.id)),/current employee/);
  assert.deepEqual(api.harnessCalendar().events,[]);
 }finally{hub.closeAll();}
});
test('actual verified backup/restore retains owner and active/former employee appointments, fresh revision and no armed state',t=>{
 const parent=tempDir('employee-calendar-backup-'),worlds=new Multiverse(path.join(parent,'source')),h=new Harness(path.join(worlds.active.root,'harness'));
 t.after(()=>{h.close();worlds.close();});
 const a=seed(h),first=changeCalendar(h,input(null)),second=changeCalendar(h,linked(first.revision,a.employee.id),{employeeLinks:true});
 const third=changeCalendar(h,linked(second.revision,a.lead.id,'Another linked'),{employeeLinks:true});h.hr.fire(h.hr.review(a.employee.id));
 const original=h.get('SELECT value FROM settings WHERE key=?',key).value;
 const backup=exportBackup(worlds.active,parent),backupFile=path.join(backup.folder,'harness','harness.db'),bytes=fs.readFileSync(backupFile);
 const restored=new Harness(path.join(restoreBackup(backup.folder,path.join(parent,'restored')),'harness'));
 try{
  const v=readCalendar(restored);assert.equal(v.version,2);assert.deepEqual(v.events,third.events);assert.notEqual(v.revision,third.revision);
  assert.equal(restored.agent(a.employee.id).state,'offline');assert.equal(restored.tasks().length,0);assert.equal(restored.approvals().length,0);
  assert.throws(()=>changeCalendar(restored,linked(v.revision,a.employee.id),{employeeLinks:true}),/former/);
  assert.throws(()=>changeCalendar(restored,input(third.revision)),/calendar changed/);
 }finally{restored.close();}
 assert.deepEqual(fs.readFileSync(backupFile),bytes);assert.equal(h.get('SELECT value FROM settings WHERE key=?',key).value,original);
});
test('strict v2 original bytes, duplicate fields, orphan and malformed shape fail closed unchanged',()=>{
 const h=new Harness(tempDir('employee-calendar-corrupt-'));try{
  const a=seed(h),v=changeCalendar(h,linked(null,a.employee.id),{employeeLinks:true});
  const raw=h.get('SELECT value FROM settings WHERE key=?',key).value;
  for(const bad of [Buffer.from([0xff]),Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(raw)]),Buffer.from(raw.replace('"employeeId":','"employeeId":null,"employeeId":')),Buffer.from(JSON.stringify({...v,events:v.events.map(e=>({...e,employeeId:'f0000000-0000-4000-8000-000000000000'}))})),Buffer.from(JSON.stringify({...v,events:v.events.map(({employeeId,...e})=>e)}))]){
   h.run('UPDATE settings SET value=CAST(? AS TEXT) WHERE key=?',bad,key);
   assert.throws(()=>readCalendar(h),/invalid/);assert.throws(()=>changeCalendar(h,input(v.revision)),/invalid/);
   assert.deepEqual(Buffer.from(h.get('SELECT CAST(value AS BLOB) bytes FROM settings WHERE key=?',key).bytes),bad);
  }
 }finally{h.close();}
});
test('actual checksummed backup omits an orphaned v2 record atomically without changing source data',()=>{
 const parent=tempDir('employee-calendar-orphan-backup-'),worlds=new Multiverse(path.join(parent,'source')),h=new Harness(path.join(worlds.active.root,'harness'));
 try{
  const a=seed(h),first=changeCalendar(h,input(null)),v=changeCalendar(h,linked(first.revision,a.employee.id),{employeeLinks:true});
  const bad=JSON.stringify({...v,events:v.events.map(e=>e.employeeId?{...e,employeeId:'f0000000-0000-4000-8000-000000000000'}:e)});
  h.run('UPDATE settings SET value=? WHERE key=?',bad,key);
  const backup=exportBackup(worlds.active,parent),file=path.join(backup.folder,'harness','harness.db'),bytes=fs.readFileSync(file);
  const restored=new Harness(path.join(restoreBackup(backup.folder,path.join(parent,'restored')),'harness'));
  try{assert.deepEqual(readCalendar(restored),{version:1,revision:null,events:[]});assert.equal(restored.tasks().length,0);}
  finally{restored.close();}
  assert.equal(h.get('SELECT value FROM settings WHERE key=?',key).value,bad);assert.deepEqual(fs.readFileSync(file),bytes);
 }finally{h.close();worlds.close();}
});
