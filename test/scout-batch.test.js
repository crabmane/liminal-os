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
test('quest board: caller assertions become reported proposals, never verified completion or HP',()=>{
  const b=createQuestBoard();
  b.addQuest({title:'merge',eventKind:'pr-merged',subject:'liminal-os'});
  assert.equal(b.boss().hp,null); assert.equal(b.boss().state,'unknown');
  assert.equal(b.recordEvent({kind:'pr-merged',subject:'liminal-os'}).reported.length,0);
  assert.equal(b.recordEvent({kind:'pr-merged',subject:'other',verified:true}).reported.length,0);
  const matches=b.recordEvent({kind:'pr-merged',subject:'liminal-os',verified:true,ref:'#1'});
  assert.deepEqual(matches.completed,[]);assert.equal(matches.reported.length,1);
  assert.equal(matches.reported[0].status,'open');assert.equal(matches.reported[0].evidence,null);
  assert.equal(matches.reported[0].reportedEvidence[0].verification,'caller-reported-unverified');
  assert.equal(b.boss().openQuests,1);
  b.setBacklog(0);assert.equal(b.boss().hp,null);assert.equal(b.boss().reportedHp,0);assert.equal(b.boss().state,'unknown');
  assert.equal(b.boss().backlogVerification,'caller-reported-unverified');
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
test('post office: queued stays queued until a caller reports a terminal receipt, not verified transport',()=>{
  const po=createPostOffice(); po.subscribe('alerts','amric'); po.subscribe('alerts','june');
  const m=po.publish('alerts',{body:'build done',at:5});
  assert.deepEqual(po.summary('alerts'),{topic:'alerts',messages:1,subscribers:2,queued:2,reportedDelivered:0,reportedFailed:0,deliveryVerified:false});
  po.confirm('alerts',m.id,'amric',true); po.confirm('alerts',m.id,'june',false);
  const s=po.summary('alerts'); assert.equal(s.reportedDelivered,1); assert.equal(s.reportedFailed,1); assert.equal(s.queued,0);assert.equal(s.deliveryVerified,false);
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

test('post office: data-only inputs and terminal immutability protect state',()=>{
  const po=createPostOffice();let traps=0;
  const getter={get body(){traps++;po.subscribe('unexpected','person');return 'hello';}};
  const proxy=new Proxy({body:'hello'},{getPrototypeOf(){traps++;throw Error('trap');}});
  for(const input of [getter,proxy,{body:'hello',extra:true},{body:'x'.repeat(2001)},{body:'bad\u0000value'},{body:'hello',at:Infinity}])assert.throws(()=>po.publish('uncreated',input));
  assert.equal(traps,0);assert.deepEqual(po.inbox('unexpected'),[]);
  assert.throws(()=>po.subscribe('uncreated','a'.repeat(129)),/bounded/);
  assert.throws(()=>po.confirm('uncreated','msg-1','person',true),/No such message/);
  assert.equal(po.summary('uncreated').messages,0);assert.deepEqual(po.unsubscribe('uncreated','person'),[]);
  po.subscribe('alerts','person');const first=po.publish('alerts',{body:'hello\nworld',at:0});
  first.receipts[0].status='made-up';assert.equal(po.inbox('alerts')[0].receipts[0].status,'queued');assert.equal(first.id,'msg-1');
  const delivered=po.confirm('alerts',first.id,'person',true);assert.equal(delivered.receipts[0].status,'reported-delivered');
  assert.deepEqual(po.confirm('alerts',first.id,'person',true),delivered);
  const before=po.inbox('alerts');assert.throws(()=>po.confirm('alerts',first.id,'person',false),/terminal/);
  assert.throws(()=>po.confirm('alerts',first.id,'person',1),/caller report/);assert.deepEqual(po.inbox('alerts'),before);
  po.unsubscribe('alerts','person');assert.deepEqual(po.confirm('alerts',first.id,'person',true),delivered);
  assert.equal(po.summary('alerts').deliveryVerified,false);
});

test('post office: independent topic, subscriber, message and receipt limits fail closed',()=>{
  const {LIMITS:L}=require('../src/core/post-office');const topics=createPostOffice();
  for(let i=0;i<L.topics+2;i++){
    assert.deepEqual(topics.inbox('read'+i),[]);assert.equal(topics.summary('read'+i).messages,0);
    assert.throws(()=>topics.publish('read'+i,{body:''}));
  }
  for(let i=0;i<L.topics;i++)topics.subscribe('topic'+i,'person');
  assert.throws(()=>topics.subscribe('extra','person'),/Topic limit/);assert.throws(()=>topics.publish('extra',{body:'hello'}),/Topic limit/);
  assert.deepEqual(topics.subscribers('extra'),[]);
  const subs=createPostOffice();for(let i=0;i<L.subscribersPerTopic;i++)subs.subscribe('alerts','person'+i);
  assert.equal(subs.subscribe('alerts','person0').length,L.subscribersPerTopic);assert.throws(()=>subs.subscribe('alerts','extra'),/Subscriber limit/);
  for(let i=0;i<L.receipts/L.subscribersPerTopic;i++)subs.publish('alerts',{body:'one'});
  const summary=subs.summary('alerts');assert.equal(summary.queued,L.receipts);
  assert.throws(()=>subs.publish('alerts',{body:'extra'}),/Receipt limit/);assert.deepEqual(subs.summary('alerts'),summary);
  assert.equal(subs.publish('empty',{body:'no recipients'}).id,`msg-${summary.messages+1}`);
  const msgs=createPostOffice();for(let i=0;i<L.messages;i++)msgs.publish('empty',{body:'one'});
  assert.throws(()=>msgs.publish('other',{body:'extra'}),/Message limit/);assert.equal(msgs.summary('empty').messages,L.messages);assert.deepEqual(msgs.inbox('other'),[]);
});

test('quest board: reported events are data-only, cloned, bounded, and cannot create actual evidence',()=>{
  const q=createQuestBoard();let traps=0;const x=q.addQuest({title:'work',eventKind:'done',subject:'project'});const before=q.list();
  const getter={get kind(){traps++;q.addQuest({title:'bad',eventKind:'done'});return 'done';}};
  const proxy=new Proxy({kind:'done',reported:true},{get(){traps++;throw Error('trap');},getPrototypeOf(){traps++;throw Error('trap');}});
  for(const input of [getter,proxy,{kind:'done',reported:true,verified:true},{kind:'done',verified:'true'},
    {kind:'done',reported:true,permission:'grant'},{kind:'done',reported:true,ref:{secret:'x'}},
    {kind:'done',reported:true,at:NaN},{kind:'done',reported:true,subject:'a'.repeat(129)}])assert.throws(()=>q.recordEvent(input));
  assert.equal(traps,0);assert.deepEqual(q.list(),before);
  const r=q.recordEvent({kind:'done',subject:'project',reported:true,at:0,ref:'task-reference'});
  assert.deepEqual(r.completed,[]);assert.equal(r.reported[0].id,x.id);r.reported[0].status='complete';r.reported[0].reportedEvidence[0].verification='verified';
  assert.equal(q.list()[0].status,'open');assert.equal(q.list()[0].evidence,null);assert.equal(q.list()[0].reportedEvidence[0].verification,'caller-reported-unverified');
  assert.equal(q.boss().openQuests,1);assert.equal(q.setBacklog(0).state,'unknown');
  assert.throws(()=>q.addQuest({title:'bad',eventKind:'done',status:'complete'}));assert.throws(()=>q.setBacklog({valueOf(){traps++;return 0;}}));assert.equal(traps,0);
});

test('quest board: report-cap refusal is atomic across all matches and never awards completion',()=>{
  const {LIMITS:L}=require('../src/core/quest-board');const q=createQuestBoard();
  for(let i=0;i<L.quests;i++)q.addQuest({title:'fixture'+i,eventKind:'done'});
  assert.throws(()=>q.addQuest({title:'overflow',eventKind:'done'}),/Quest limit/);
  for(let i=0;i<L.reports/L.quests;i++)assert.deepEqual(q.recordEvent({kind:'done',reported:true}).completed,[]);
  const before=q.list();assert.equal(before.flatMap(x=>x.reportedEvidence).length,L.reports);
  assert.throws(()=>q.recordEvent({kind:'done',verified:true}),/Quest report limit/);
  assert.deepEqual(q.list(),before);assert.equal(q.boss().openQuests,L.quests);assert.equal(q.boss().hp,null);
});
