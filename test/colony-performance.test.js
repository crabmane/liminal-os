'use strict';
// Determinism/complexity acceptance for simulation optimization. Expected hashes were
// captured by running scripts/bench-colony.js's seeded fixture through the unchanged
// 1fd22b0ed0d2c51f288a3f0a5143fc99b500efe3 core. They include all unrounded state,
// relation values (including fractional fixtures), and fictional events, not just counts.
const test=require('node:test'),assert=require('node:assert/strict');
const {Colony,step,TICK_MS,CATCH_UP}=require('../src/core/colony');
const {StaffDesk}=require('../src/core/staff');
const {makeState,runSteps,digest}=require('../scripts/bench-colony');
const {tempDir}=require('./tempdir');

test('optimized simulation exactly reproduces unrounded baseline states and fictional events',()=>{
  for(const [n,seed,ticks,expected] of [
    [0,17,120,'7892ae841961339b9aee607b33f661da43e94fa4b9e95a6bca7b498531d44a0d'],
    [1,19,120,'c9ac15787837991fd4fefa25b2237024d3df0a8a408c834ef5e5fb12af6faee1'],
    [24,17,120,'4893ca3c81582c775e9c08b178ad8f949b4102cd38edbfac9c5f4480ba76b5fb'],
    [24,99,120,'f122c389d8f8a5a0dfa32c4bd395e1b9615d6f051d070ef58a214d7c513622b6'],
    [128,42,60,'93505b9767d8217471e8d8aeebe09c484dbf713c69a652771269844c840c1241'],
    [512,17,120,'4a27ab139c96b354b0af648eb62a3ca88974c1970beaf595fa89557280d98d2f'],
  ]){
    const state=makeState(n,seed),working=state.crew.filter(c=>c.working).map(c=>c.id);
    const result=runSteps(state,ticks);
    assert.equal(digest(result),expected,n+' profiles, '+ticks+' ticks, seed '+seed);
    assert.equal(result.s.tick,ticks);
    assert.deepEqual(result.s.crew.filter(c=>c.duty==='work').map(c=>c.id),working,'working crew remain at real work');
    assert.ok(result.events.every(e=>e.kind==='sim'),'only fictional events');
  }
});

test('faction cache is bounded per faction, not per pair of crew; archive mood ordering remains immediate',()=>{
  const s=makeState(512),names=Object.keys(s.factions).length;
  let relationReads=0;
  s.relations=new Proxy(s.relations,{get:(target,key,receiver)=>{
    if(typeof key==='string')relationReads++;
    return Reflect.get(target,key,receiver);
  }});
  step(s,()=>0.99);
  assert.ok(relationReads<=s.crew.length*(names+1),'foreign relation lookup bound; includes socializing updates');
  assert.ok(relationReads>0,'fixture actually exercises relations');
  const archive=(id,mood,working=false)=>({id,label:id,role:'Coordinator',job:'archive',faction:'a',working,energy:80,mood,social:80,duty:'job'});
  const c={tick:0,res:{rations:100,power:100,parts:100},relations:{},factions:{a:'A'},crew:[archive('a',70),archive('b',14),archive('c',20,true)]};
  const e=step(c,()=>0.99);
  assert.deepEqual(e,[]);
  assert.deepEqual(c.crew.map(x=>x.duty),['job','job','work'],'earlier archive increment prevents a later low-mood wander');
  assert.deepEqual(c.crew.map(x=>x.mood),[73,17,23],'all faction members receive exact immediate boost');
});

test('the production StaffDesk cap and SQLite simulation catch-up remain bounded and persist across reopen',()=>{
  const root=tempDir('phase10-simulation-'),project='a23d6652-ca80-4359-bec0-649e5b0975bf';
  const now={value:1e12},clock=()=>now.value;
  const desk=new StaffDesk(root,{project:id=>id===project,now:clock});
  let colony=new Colony(root,{now:clock});
  try{
    const roles=['Coordinator','Builder','Reviewer','Researcher'];
    for(let i=0;i<24;i++)desk.create(project,{label:'Fixture '+i,role:roles[i%roles.length]});
    assert.throws(()=>desk.create(project,{label:'Too many',role:'Builder'}),/24 staff profiles/);
    const staff=desk.summary(project); assert.equal(staff.profiles.length,24);
    const initial=colony.sync(project,staff); assert.equal(initial.tick,0);
    for(let i=0;i<3;i++)colony.createFaction(project,staff,{name:'Fixture faction '+i,color:'#123456'});
    assert.throws(()=>colony.createFaction(project,staff,{name:'Too many',color:'#123456'}),/up to 6 factions/);
    now.value+=TICK_MS*5000;
    const v=colony.sync(project,staff);
    assert.equal(v.tick,CATCH_UP);assert.equal(v.crew.length,24);assert.equal(v.factions.length,6);
    assert.equal(colony.sync(project,staff).tick,CATCH_UP,'excess elapsed ticks discarded, not an accumulating backlog');
    assert.ok(v.events.length<=20);
    assert.ok(colony.db.prepare('SELECT COUNT(*) n FROM colony_events WHERE project=?').get(project).n<=60);
    assert.ok(v.crew.every(c=>['energy','mood','social'].every(n=>c[n]>=0&&c[n]<=100)));
    assert.deepEqual(desk.summary(project),staff,'fictional ticks did not write actual staff or sessions');
    colony.close();colony=new Colony(root,{now:clock});
    assert.deepEqual(colony.sync(project,staff),v,'optimized values persist exactly after reopening');
    now.value+=TICK_MS;
    assert.equal(colony.sync(project,staff).tick,CATCH_UP+1,'normal ticking resumes');
  }finally{if(colony.db.isOpen)colony.close();desk.close();}
});
