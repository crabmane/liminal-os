import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {tempDir} from './tempdir.js';
const provider={kind:'scripted',script:[{say:'fixture not executed'}]};
function fixture(){
 const world={id:'A',root:tempDir('office-history-'),paused:true},hub=new HarnessHub(),api=hub.actions(()=>world);
 const a=api.harnessAgentCreate({name:'Selected',profession:'Engineer',provider}),b=api.harnessAgentCreate({name:'OTHER_PRIVATE',profession:'Archivist',provider});
 const assign=id=>{const view=api.harnessOffice();return api.harnessOfficeAssign({agentId:id,expectedAgentId:view.employee?.id??null,expectedRevision:view.revision});};
 assign(a.id);assign(b.id);assign(null);assign(b.id);assign(a.id);assign(null);assign(a.id);
 const read=(v=api.harnessOffice())=>api.harnessOfficeAssignmentHistory(v.worldId,v.scope,{employeeId:v.employee.id,revision:v.revision});
 return {world,hub,api,a,b,assign,read,h:hub.worlds.get(world.id).harness};
}
test('actual SQLite desk change evidence excludes other occupants; exact scope/revision, read-only, restart and corrupt input',()=>{
 const f=fixture();
 try{
  const before=f.h.get('SELECT COUNT(*) n FROM events').n,view=f.api.harnessOffice(),r=f.read(view);
  assert.deepEqual(r.records.map(x=>x.change),['assigned','vacated','assigned','replaced','assigned']);
  assert.equal(r.schedule,null);assert.equal(r.availability,null);assert.equal(r.truncated,false);
  const current=v=>f.api.harnessOfficeAssignmentCurrent(v.worldId,v.scope,{employeeId:v.employee.id,revision:v.revision});
  assert.deepEqual(current(view),{worldId:view.worldId,scope:view.scope,version:1,employeeId:f.a.id,revision:view.revision,current:true});
  assert.equal(f.h.get('SELECT COUNT(*) n FROM events').n,before);assert.doesNotMatch(JSON.stringify(r),new RegExp(f.b.id+'|OTHER_PRIVATE'));
  assert.throws(()=>f.api.harnessOfficeAssignmentHistory('B',view.scope,{employeeId:f.a.id,revision:view.revision}));
  assert.throws(()=>f.api.harnessOfficeAssignmentHistory(view.worldId,view.scope,{employeeId:f.b.id,revision:view.revision}));
  assert.throws(()=>f.api.harnessOfficeAssignmentHistory(view.worldId,view.scope,{employeeId:f.a.id,revision:view.revision,extra:true}));
  f.assign(f.b.id);f.assign(f.a.id);assert.throws(()=>f.read(view));assert.throws(()=>current(view));
  const latest=f.h.get("SELECT id,CAST(data AS BLOB) data FROM events WHERE type='office.assigned' ORDER BY id DESC LIMIT 1");
  for(const bad of [Buffer.from([0xff]),Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),latest.data]),Buffer.from('{"previousId":null,"occupantId":null}'),Buffer.from('{"previousId":null,"previousId":null,"occupantId":"'+f.a.id+'"}')]){
   f.h.run('UPDATE events SET data=CAST(? AS TEXT) WHERE id=?',bad,latest.id);
   assert.throws(()=>f.read(),/evidence unavailable/);
  }
  f.h.run('UPDATE events SET data=CAST(? AS TEXT) WHERE id=?',latest.data,latest.id);
  const expected=f.read().records,old=f.api.harnessOffice();f.hub.close(f.world.id);
  assert.throws(()=>f.read(old),'read never opens runtime');assert.throws(()=>current(old));assert.equal(f.hub.worlds.size,0);
  const reopened=f.api.harnessOffice();assert.notEqual(reopened.scope,old.scope);assert.throws(()=>f.read(old));assert.deepEqual(f.read(reopened).records,expected);
 }finally{f.hub.closeAll();}
});
test('bounded receipt review explicitly marks possible older history and no selected capacity',()=>{
 const f=fixture();try{
  for(let i=0;i<104;i++)f.assign(i%2?f.a.id:f.b.id);
  const r=f.read();assert.equal(r.records.length,100);assert.equal(r.truncated,true);assert.equal(r.availability,null);
  // High-water scan cannot walk the entire history looking for older assignments.
  const high=f.h.get('SELECT MAX(id) id FROM events').id;
  f.h.run("INSERT INTO events(id,at,type,data) VALUES(?,?,?,?)",high+5001,1,'harness.stop','{"stopped":true}');
  const empty=f.read();assert.equal(empty.records.length,0);assert.equal(empty.truncated,true);
 }finally{f.hub.closeAll();}
});
test('actual Station office explicitly reads selected receipts and rejects delayed detached reply',async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const f=fixture();t.after(()=>f.hub.closeAll());
 let reads=0,checks=0,hold=false,release=null;
 window.mall={call:async(name,...args)=>{
   if(name==='summary')return {worldId:f.world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
   if(name==='harnessOfficeAssignmentHistory'){reads++;const v=f.api[name](...args);if(hold)return new Promise(r=>release=()=>r(v));return v;}
   if(name==='harnessOfficeAssignmentCurrent')checks++;
   return f.api[name](...args);
 },onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?actual-office-history');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
 const until=async(pred,msg)=>{for(let i=0;i<400;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}assert.fail(msg+' '+panel.textContent);};
 await until(()=>document.querySelector('[data-district="engineering"]'),'engineering');
 document.querySelector('#district-strip [data-district="engineering"]').click();btn('Employee Office').click();
 await until(()=>btn('Read office assignment history'),'office history');
 assert.equal(reads,0);btn('Read office assignment history').click();
 const section=()=>panel.querySelector('[aria-label="Office assignment evidence"]');
 await until(()=>section().textContent.includes('Receipt #'),'actual receipt');
 assert.match(section().textContent,/Assigned to this desk/);assert.match(section().textContent,/Replaced at this desk/);assert.match(section().textContent,/No attendance, staffing capacity/);
 assert.doesNotMatch(section().textContent,/OTHER_PRIVATE/);assert.equal(checks,1);
 hold=true;btn('Read office assignment history').click();await until(()=>release,'held read');
 const select=panel.querySelector('[aria-label="Office employee"]'),choose=id=>{select.querySelector('option[selected]')?.removeAttribute('selected');select.querySelector('option[value="'+id+'"]').selected=true;select.dispatchEvent(new window.Event('change'));};
 choose(f.b.id);release();release=null;await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(section().textContent,/Receipt #/);assert.match(section().textContent,/Selection changed/);
 choose(f.a.id);btn('Read office assignment history').click();await until(()=>release,'held route read');
 const prior=section();document.getElementById('desktop-open').click();await until(()=>panel.textContent.includes('Station desktop'),'route changed');release();await new Promise(r=>setTimeout(r,20));
 assert.equal(prior.isConnected,false);assert.doesNotMatch(panel.textContent,/Receipt #.*Assigned to this desk/);assert.equal(reads,3);assert.equal(checks,1,'detached or changed selection does not initiate metadata recheck');
 document.querySelector('#district-strip [data-district="engineering"]').click();btn('Employee Office').click();
 await until(()=>btn('Read office assignment history'),'reopened office');
 release=null;btn('Read office assignment history').click();await until(()=>release,'held ABA read');
 const before=f.api.harnessOffice().revision;f.assign(f.b.id);f.assign(f.a.id);
 assert.notEqual(f.api.harnessOffice().revision,before);release();
 await until(()=>!btn('Read office assignment history').disabled,'ABA response retired');
 assert.doesNotMatch(section().textContent,/Receipt #/,'stale assignment revision must not paint old receipts');
 assert.match(section().textContent,/evidence unavailable/);assert.equal(checks,2);
});
