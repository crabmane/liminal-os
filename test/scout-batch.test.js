'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const {createFocusCave}=require('../src/core/focus-cave');
const {createQuestBoard}=require('../src/core/quest-board');
const {createBlackBox}=require('../src/core/black-box');
const {createPostOffice}=require('../src/core/post-office');
const {createHeatmap}=require('../src/core/activity-heatmap');
const {createMallHours}=require('../src/core/mall-hours');

test('focus cave: witnessed only with a real witness; unknown outcome stays unknown',()=>{
  const cave=createFocusCave({now:()=>1000});
  const s=cave.start({goal:'ship it',host:'amric',now:1000});
  assert.equal(s.witnessed,false);
  cave.checkIn(s.id,{who:'amric',now:2000});
  assert.equal(cave.list()[0].witnessed,false,'host check-in is not a witness');
  cave.checkIn(s.id,{who:'june',now:3000});
  const done=cave.end(s.id,{now:4000});
  assert.equal(done.witnessed,true); assert.equal(done.outcome,'unknown'); assert.equal(done.durationMs,3000);
  assert.throws(()=>cave.end(s.id,{now:5000}),/already ended/);
  assert.throws(()=>createFocusCave().start({goal:'x',host:'y'}),/never fabricated/);
});
test('quest board: only verified matching events complete; unknown backlog is null HP',()=>{
  const b=createQuestBoard();
  b.addQuest({title:'merge',eventKind:'pr-merged',subject:'liminal-os'});
  assert.equal(b.boss().hp,null); assert.equal(b.boss().state,'unknown');
  assert.equal(b.recordEvent({kind:'pr-merged',subject:'liminal-os'}).completed.length,0,'unverified ignored');
  assert.equal(b.recordEvent({kind:'pr-merged',subject:'other',verified:true}).completed.length,0);
  assert.equal(b.recordEvent({kind:'pr-merged',subject:'liminal-os',verified:true,ref:'#1'}).completed.length,1);
  assert.equal(b.boss().openQuests,0);
  b.setBacklog(0); assert.equal(b.boss().state,'defeated');
  assert.throws(()=>b.setBacklog(-1),/non-negative/);
});
test('black box: unknown exit is not success; secrets redacted before storage',()=>{
  const box=createBlackBox({maxEntries:2});
  const e=box.record({command:'deploy --token=supersecretvalue',at:1});
  assert.equal(e.outcome,'unknown'); assert.ok(!e.command.includes('supersecretvalue'));
  box.record({command:'npm test',exitCode:0}); box.record({command:'npm run x',exitCode:2});
  const s=box.summary(); assert.equal(s.total,2); assert.equal(s.dropped,1);
  assert.equal(box.search('NPM').length,2);
  assert.throws(()=>box.record({command:'x',exitCode:1.5}),/integer or null/);
});
test('post office: queued is not delivered until transport confirms',()=>{
  const po=createPostOffice(); po.subscribe('alerts','amric'); po.subscribe('alerts','june');
  const m=po.publish('alerts',{body:'build done',at:5});
  assert.deepEqual(po.summary('alerts'),{topic:'alerts',messages:1,subscribers:2,queued:2,delivered:0,failed:0});
  po.confirm('alerts',m.id,'amric',true); po.confirm('alerts',m.id,'june',false);
  const s=po.summary('alerts'); assert.equal(s.delivered,1); assert.equal(s.failed,1); assert.equal(s.queued,0);
  assert.throws(()=>po.confirm('alerts',m.id,'mallory',true),/not a subscriber/);
});
test('heatmap: uncovered zone is unknown (null), covered empty zone is a real zero',()=>{
  const h=createHeatmap(); h.registerZone('atrium',{covered:true}); h.registerZone('arcade',{covered:true});
  h.record('atrium',100); h.record('atrium',200); h.record('ghost-wing',150);
  const snap=h.snapshot({from:0,to:1000});
  const byId=Object.fromEntries(snap.zones.map(z=>[z.zone,z]));
  assert.equal(byId.atrium.intensity,1); assert.equal(byId.arcade.count,0); assert.equal(byId.arcade.intensity,0);
  assert.equal(byId['ghost-wing'].state,'unknown'); assert.equal(byId['ghost-wing'].intensity,null);
  assert.equal(h.snapshot({from:0,to:150}).excludedOutsideWindow,2);
});
test('mall hours: unreported is unknown, stale report is stale, never assumed open',()=>{
  const mh=createMallHours({maxAgeMs:1000}); mh.register('cafe','Cafe'); mh.register('arcade');
  assert.equal(mh.view('cafe',0).state,'unknown');
  mh.report('cafe',{open:true,at:100,source:'cron'});
  assert.equal(mh.view('cafe',500).state,'open');
  assert.equal(mh.view('cafe',5000).state,'stale'); assert.equal(mh.view('cafe',5000).open,null);
  mh.report('arcade',{open:null,at:100});
  assert.equal(mh.view('arcade',200).state,'unknown');
  assert.throws(()=>mh.report('cafe',{open:true}),/never fabricated/);
});
