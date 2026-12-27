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

test('focus cave: rejected end observations leave the exact active session intact',()=>{
  const cave=createFocusCave();
  const {id}=cave.start({goal:'ship',host:'host',now:1000});
  cave.checkIn(id,{who:'witness',now:2000});
  const before=cave.list(), summary=cave.summary();
  for(const input of [{now:999},{now:1999},{now:NaN},{now:Infinity},{now:2000,goalMet:'yes'}]){
    assert.throws(()=>cave.end(id,input));
    assert.deepEqual(cave.list(),before);assert.deepEqual(cave.summary(),summary);
  }
  assert.throws(()=>cave.end(id,{now:()=>{throw Error('clock unavailable');}}),/clock unavailable/);
  assert.deepEqual(cave.list(),before);
  const result=cave.end(id,{now:2000,goalMet:false});
  assert.equal(result.durationMs,1000);assert.equal(result.outcome,'goal-not-met');assert.equal(result.witnessed,true);
  const extreme=createFocusCave();const ex=extreme.start({goal:'x',host:'y',now:-Number.MAX_VALUE});
  assert.throws(()=>extreme.end(ex.id,{now:Number.MAX_VALUE}),/finite range/);
  assert.throws(()=>extreme.checkIn(ex.id,{who:'bad',now:Number.MAX_VALUE}),/finite range/);
  assert.equal(extreme.list()[0].endedAt,null);assert.deepEqual(extreme.list()[0].checkIns,[]);
  assert.equal(extreme.end(ex.id,{now:0}).durationMs,Number.MAX_VALUE);
});

test('black box: only constant labels survive arbitrary arguments and session metadata',()=>{
  const box=createBlackBox();
  const secret='PRIVATE_FIXTURE_8675309';
  const commands=[
    `npm --token ${secret}`, `git --password='${secret} with spaces'`,
    `node --api-key="${secret} with spaces"`, `npm --authorization="Bearer ${secret}"`,
    `git -c http.extraHeader='Authorization: Bearer ${secret}'`,
    `docker login -u demo -p ${secret}`, `echo ${secret}`, `git status\n${secret}`,
    `${secret} npm test`, `npm run ${secret}`, `npm --flag=${secret}`, `Bearer ${secret}`,
    `git\t--token\t${secret}`, `npm\u0000${secret}`
  ];
  for(const command of commands){
    const e=box.record({command,session:`session-${secret}`,at:123});
    assert.equal(e.session,null);assert.equal(e.outcome,'unknown');
    assert.ok(!JSON.stringify(e).includes(secret));
    assert.ok(!box.redact(command).includes(secret));
  }
  assert.equal(box.search(secret).length,0);
  assert.equal(box.search('Bearer').length,0);
  assert.equal(box.search('arguments withheld').length,9);
  assert.equal(box.search('[command withheld]').length,5);
  for(const row of box.search('withheld'))assert.ok(!JSON.stringify(row).includes(secret));
  assert.equal(box.record({command:'npm test',exitCode:0}).command,'npm test');
  assert.equal(box.record({command:'git status',exitCode:4}).command,'git status');
  assert.equal(box.record({command:'git status -s',exitCode:null}).command,'git [arguments withheld]');
  assert.equal(box.record({command:'arbitrary-script',session:secret.repeat(2)}).command,'[command withheld]');
});

test('black box: invalid or excessive metadata and bounds fail without altering receipts',()=>{
  const box=createBlackBox({maxEntries:1});
  assert.equal(box.record({command:'npm test',session:'a'.repeat(128),at:0}).session,null);
  const before=box.summary();
  for(const input of [
    {command:'a'.repeat(8193)},{command:' '},{command:{toString(){throw Error('must not coerce');}}},
    {command:'npm test',session:'a'.repeat(129)},{command:'npm test',session:{private:'secret'}},
    {command:'npm test',at:NaN},{command:'npm test',at:Infinity},{command:'npm test',at:'private'},
    {command:'npm test',exitCode:NaN}
  ]){assert.throws(()=>box.record(input));assert.deepEqual(box.summary(),before);}
  assert.throws(()=>box.search('a'.repeat(129)),/bounded string/);
  assert.throws(()=>createBlackBox({maxEntries:10001}),/bounded integer/);
  assert.deepEqual(box.search('npm').map(e=>e.id),[1]);
  const next=box.record({command:'a'.repeat(8192),exitCode:0});
  assert.equal(next.id,2);assert.equal(next.command,'[command withheld]');
  assert.equal(box.summary().dropped,1);
});

test('focus cave: reentrant callbacks cannot close or witness the same session',()=>{
  const cave=createFocusCave();const {id}=cave.start({goal:'ship',host:'host',now:0});
  const before=cave.list();
  const reenter=[
    ()=>cave.end(id,{now:1,goalMet:false}),
    ()=>cave.checkIn(id,{who:'witness',now:1})
  ];
  for(const nested of reenter){
    for(const swallow of [true,false]){
      const now=()=>{if(swallow){assert.throws(nested,/observation already in progress/);}else nested();return 2;};
      assert.throws(()=>cave.end(id,{now,goalMet:true}),/observation already in progress/);
      assert.deepEqual(cave.list(),before);
      assert.throws(()=>cave.checkIn(id,{who:'outer',now}),/observation already in progress/);
      assert.deepEqual(cave.list(),before);
    }
  }
  assert.throws(()=>cave.checkIn(id,{who:'outer',now:2,get note(){assert.throws(reenter[0],/observation already in progress/);return 'ignored';}}),/observation already in progress/);
  assert.deepEqual(cave.list(),before);
  cave.checkIn(id,{who:'actual',now:3});
  const done=cave.end(id,{now:4,goalMet:false});assert.equal(done.outcome,'goal-not-met');
  assert.deepEqual(done.witnesses,['actual']);
});

test('black box: data-only input refuses getters, proxies and unknown fields without evaluation',()=>{
  let traps=0;
  const accessor={get command(){traps++;return 'SECRET';}};
  const proxy=new Proxy({command:'npm test'},{get(){traps++;throw Error('private trap');},getPrototypeOf(){traps++;throw Error('private trap');}});
  assert.throws(()=>createBlackBox({get maxEntries(){traps++;return 2;}}),/data fields/);
  const box=createBlackBox();
  for(const input of [accessor,proxy,{command:'npm test',private:'SECRET'},[],Object.create({command:'npm test'})])assert.throws(()=>box.record(input));
  assert.equal(traps,0);assert.equal(box.summary().total,0);
  assert.equal(box.record({command:'npm test'}).id,1);
});
