'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {Colony,step,rng,TICK_MS,CATCH_UP}=require('../src/core/colony');

const roster=(sessions=[])=>({profiles:[
  {id:'a1',label:'Ada',role:'Builder'},{id:'b2',label:'Bo',role:'Reviewer'},{id:'c3',label:'Cy',role:'Researcher'}],sessions,receipts:[]});
function make(t,clock){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'colony-test-'));
  const colony=new Colony(folder,{now:()=>clock.now});
  t.after(()=>{colony.close();fs.rmSync(folder,{recursive:true,force:true});});
  return colony;
}

test('a new colony seeds three factions, places crew by role and labels itself simulation',t=>{
  const clock={now:1e12}, colony=make(t,clock);
  const v=colony.sync('p1',roster());
  assert.equal(v.simulation,true);
  assert.deepEqual(v.factions.map(f=>f.name),['Lantern Guild','Tidewater Circle','Static Choir']);
  assert.deepEqual(v.crew.map(c=>c.faction),['lantern','tidewater','choir']);
  assert.deepEqual(v.resources,{rations:40,power:40,parts:6});
  assert.equal(v.tick,0);
  assert.equal(colony.sync(null,roster()),null);
});

test('ticks replay the same way, are owed by elapsed time and capped after a long absence',t=>{
  const a={now:1e12}, b={now:1e12}, one=make(t,a), two=make(t,b);
  one.sync('p1',roster()); two.sync('p1',roster());
  a.now+=TICK_MS*7+5; b.now+=TICK_MS*7+5;
  const x=one.sync('p1',roster()), y=two.sync('p1',roster());
  assert.equal(x.tick,7);
  assert.deepEqual({...x,events:x.events.map(e=>e.text)},{...y,events:y.events.map(e=>e.text)});
  a.now+=TICK_MS*5000;
  assert.equal(one.sync('p1',roster()).tick,7+CATCH_UP);
  assert.equal(one.sync('p1',roster()).tick,7+CATCH_UP,'skipped ticks are dropped, not owed later');
  for(const c of one.sync('p1',roster()).crew)for(const n of ['energy','mood','social'])assert.ok(c[n]>=0&&c[n]<=100);
});

test('real work always wins over sim duties and real session changes move the sim once',t=>{
  const clock={now:1e12}, colony=make(t,clock);
  const s=(status,extra={})=>({id:'s1',staff:'a1',title:'Ship the dock',status,history:[],...extra});
  colony.sync('p1',roster([s('done')]));
  assert.equal(colony.sync('p1',roster([s('done')])).events.length,0,'sessions already done on first sight do not fire');
  let v=colony.sync('p1',roster([{...s('active'),id:'s2'}]));
  clock.now+=TICK_MS*3;
  v=colony.sync('p1',roster([{...s('active'),id:'s2'}]));
  assert.equal(v.crew.find(c=>c.id==='a1').duty,'work');
  assert.equal(v.crew.find(c=>c.id==='a1').working,true);
  const before=v.crew.find(c=>c.id==='a1').mood;
  const lt=()=>v.relations.find(r=>r.a==='lantern'&&r.b==='tidewater').value;
  const relBefore=lt();
  v=colony.sync('p1',roster([{...s('done'),id:'s2',history:[{kind:'handoff',staff:'a1',prior:'b2'}]}]));
  assert.equal(v.crew.find(c=>c.id==='a1').mood,Math.min(100,before+20));
  assert.equal(lt(),relBefore+6,'a cross-faction handoff that ends done warms the two factions');
  assert.match(v.events[0].text,/Ada finished a real session: Ship the dock/);
  assert.equal(v.events[0].kind,'real');
  const again=colony.sync('p1',roster([{...s('done'),id:'s2'}]));
  assert.equal(again.events.length,v.events.length,'the same change is not counted twice');
  v=colony.sync('p1',roster([{...s('active'),id:'s3'}]));
  v=colony.sync('p1',roster([{...s('blocked'),id:'s3'}]));
  assert.match(v.events[0].text,/hit a block/);
});

test('jobs, factions and truces are validated and cost what they say',t=>{
  const clock={now:1e12}, colony=make(t,clock), r=roster();
  colony.sync('p1',r);
  assert.throws(()=>colony.assignJob('p1',r,{staff:'a1',job:'shell'}),/colony job/);
  assert.throws(()=>colony.assignJob('p1',r,{staff:'zz',job:'generator'}),/crew member/);
  assert.throws(()=>colony.assignJob('p1',r,{staff:'a1',job:'generator',run:'x'}),/Invalid colony action/);
  assert.equal(colony.assignJob('p1',r,{staff:'a1',job:'generator'}).crew.find(c=>c.id==='a1').job,'generator');
  assert.throws(()=>colony.createFaction('p1',r,{name:'Rust',color:'red'}),/color/);
  assert.throws(()=>colony.createFaction('p1',r,{name:'lantern guild',color:'#112233'}),/already exists/);
  assert.throws(()=>colony.createFaction('p1',r,{name:'Bad\u0007',color:'#112233'}),/faction name/);
  let v=colony.createFaction('p1',r,{name:'Rust Weavers',color:'#AA3311',motto:'Mend it twice.'});
  const rust=v.factions.find(f=>f.name==='Rust Weavers');
  assert.equal(rust.color,'#aa3311');
  assert.equal(v.relations.filter(x=>x.a===rust.id||x.b===rust.id).length,3);
  colony.createFaction('p1',r,{name:'Four',color:'#000000'});colony.createFaction('p1',r,{name:'Five',color:'#000000'});
  assert.throws(()=>colony.createFaction('p1',r,{name:'Seven',color:'#000000'}),/up to 6/);
  v=colony.assignFaction('p1',r,{staff:'c3',faction:rust.id});
  assert.equal(v.crew.find(c=>c.id==='c3').faction,rust.id);
  assert.throws(()=>colony.assignFaction('p1',r,{staff:'c3',faction:'nope'}),/faction in this project/);
  assert.throws(()=>colony.truce('p1',r,{a:'choir',b:'choir'}),/two different/);
  v=colony.truce('p1',r,{a:'lantern',b:'choir'});
  assert.equal(v.resources.rations,30);
  assert.equal(v.relations.find(x=>x.a==='choir'&&x.b==='lantern').value,5);
  for(let i=0;i<3;i++)colony.truce('p1',r,{a:'lantern',b:'choir'});
  assert.throws(()=>colony.truce('p1',r,{a:'lantern',b:'choir'}),/needs 10 rations/);
  assert.deepEqual(colony.sync('p2',r).factions.length,3,'each project has its own colony');
});

test('crew who leave the roster leave the colony',t=>{
  const clock={now:1e12}, colony=make(t,clock);
  colony.sync('p1',roster());
  const v=colony.sync('p1',{profiles:[{id:'a1',label:'Ada',role:'Builder'}],sessions:[],receipts:[]});
  assert.deepEqual(v.crew.map(c=>c.id),['a1']);
  assert.equal(v.factions.reduce((n,f)=>n+f.members,0),1);
});

test('the step function rests tired crew until they recover and never leaves needs out of range',()=>{
  const s={tick:0,res:{rations:0,power:0,parts:0},relations:{},factions:{},crew:[
    {id:'a',label:'A',role:'Builder',faction:null,working:false,energy:10,mood:2,social:2,duty:'job',job:'auto'}]};
  step(s,()=>0.99);
  assert.equal(s.crew[0].duty,'rest');
  s.crew[0].energy=60;step(s,()=>0.99);
  assert.equal(s.crew[0].duty,'rest','keeps resting until energy is back near full');
  s.crew[0].energy=95;s.crew[0].social=90;s.crew[0].mood=90;step(s,()=>0.99);
  assert.equal(s.crew[0].duty,'job');
  assert.equal(s.res.parts,1,'a Builder on the role default job works the workshop');
  for(const n of ['energy','mood','social'])assert.ok(s.crew[0][n]>=0&&s.crew[0][n]<=100);
  assert.equal(rng(7)(),rng(7)());
});

test('a tick with factions gives what the fixture shared with the Godot edition says',()=>{
  // editions/godot/tests/factions_smoke.gd holds the Godot port to the same file.
  const read=(name)=>JSON.parse(fs.readFileSync(path.join(__dirname,'../editions/godot/tests/fixtures/'+name+'-parity.json'),'utf8'));
  const alone=read('factions'),guests=read('colony-guests'),{names,labels}=guests;
  assert.deepEqual([alone.names,alone.cases.length,guests.cases.length],[names,72,48]);
  assert.ok(guests.cases.some(({after})=>after.events.some((e)=>e.startsWith('Ada had'))));
  for(const {drawn,before,after} of [...alone.cases,...guests.cases]){
    const s={tick:before.tick,res:{...before.stock},relations:{...before.factions.relations},factions:names,
      crew:Object.entries(before.crew).map(([id,c])=>({id,label:labels[id],role:'Builder',faction:before.factions.members[id],working:before.busy.includes(id),...c}))};
    let n=0;
    const events=step(s,()=>drawn[n++]??0);
    assert.deepEqual({tick:s.tick,stock:s.res,relations:s.relations,events:events.map((e)=>e.text),
      crew:Object.fromEntries(s.crew.map(({id,energy,mood,social,duty})=>[id,{energy,mood,social,duty}]))},after);
  }
});
