// Phase 6: existing physical construction path, actual world storage, HR directory,
// virtual-only property. No mocked successful writes or model/network calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {constructionBox} from '../src/ui/construction.mjs';
import {drawMap,stationWorld} from '../src/ui/map.mjs';
import {tileOf} from '../src/ui/world.mjs';
import {useDocument} from './dom.mjs';
const require=createRequire(import.meta.url);
const {LayoutStore}=require('../src/core/layout');
const {ConstructionStore}=require('../src/core/construction');
const {Harness}=require('../src/harness');
const {Multiverse}=require('../src/core/multiverse');
const {exportBackup,restoreBackup,inspectBackup}=require('../src/core/backup');
const {tempDir}=require('./tempdir');
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const input=(b,departmentId)=>({departmentId,expectedRevision:b.claim?.revision??null,expectedBuiltAt:b.builtAt});
const valid=(h)=>({departmentExists(id){try{return h.department(id).id===id;}catch{return false;}}});
const coord=[1,0];

test('real virtual claims persist across restart and seed, reject stale labels and retired/cross-world departments, and leave Harness unchanged',t=>{
  // Start with the actual old construction schema (one standing building), not a mocked migration.
  const root=tempDir('property-'),db=new DatabaseSync(path.join(root,'housing.db'));
  db.exec(`CREATE TABLE building (seed TEXT NOT NULL,x INTEGER NOT NULL,y INTEGER NOT NULL,kind TEXT NOT NULL,project_id TEXT,built_at TEXT NOT NULL,
    PRIMARY KEY(seed,x,y)) WITHOUT ROWID;
    INSERT INTO building VALUES('after-hours',1,0,'command_office',NULL,'2026-12-24T00:00:00.000Z')`);
  db.close();
  let layout=new LayoutStore(root),store=new ConstructionStore(layout),h=new Harness(path.join(root,'harness'));
  t.after(()=>{layout.close();h.close()});
  const seed=layout.current().seed, a=h.createDepartment({name:'Engineering'}),b=h.createDepartment({name:'Archive'});
  h.createAgent({name:'Moss',provider:{kind:'scripted',script:[{say:'demo'}]}});
  h.createProject({name:'Garden'}); const state=()=>({agents:h.agents(),departments:h.departments(),projects:h.projects(),tasks:h.tasks(),approvals:h.approvals(),events:h.events.list({limit:1000})});
  const unchanged=state();
  const old=store.list(seed)[0];
  assert.equal(old.kind,'command_office'); assert.equal(old.claim,undefined,'older building is untouched');
  assert.throws(()=>store.claimProperty(seed,coord,input(old,randomUUID()),valid(h)),/current department/);
  assert.throws(()=>store.claimProperty(seed,coord,{...input(old,a.id),permissions:['write_file']},valid(h)),/current building/);
  assert.throws(()=>store.claimProperty(seed,[2,0],input(old,a.id),valid(h)),/building changed/);
  const assigned=store.claimProperty(seed,coord,input(old,a.id),valid(h));
  assert.equal(assigned.claim.departmentId,a.id);
  assert.equal(assigned.projectId,null); assert.equal(assigned.opens,'command');
  assert.deepEqual(state(),unchanged,'assignment does not create tasks, allocations, permission-bearing events or alter HR');
  assert.throws(()=>store.claimProperty(seed,coord,input(old,b.id),valid(h)),/label changed/);
  const released=store.claimProperty(seed,coord,input(assigned,null),valid(h));
  assert.equal(released.claim.departmentId,null);
  assert.notEqual(released.claim.revision,assigned.claim.revision);
  assert.throws(()=>store.claimProperty(seed,coord,input(old,a.id),valid(h)),/label changed/,'ABA is rejected');
  const claimed=store.claimProperty(seed,coord,input(released,b.id),valid(h));
  assert.deepEqual(state(),unchanged);
  layout.close();h.close();
  layout=new LayoutStore(root);store=new ConstructionStore(layout);h=new Harness(path.join(root,'harness'));
  assert.deepEqual(store.list(seed),[claimed]); assert.deepEqual(state(),unchanged);
  layout.seed('other');
  assert.deepEqual(store.list('other'),[]);
  assert.throws(()=>store.claimProperty(seed,coord,input(claimed,null),valid(h)),/seed changed/);
  layout.seed(seed);assert.deepEqual(store.list(seed),[claimed]);
  h.removeDepartment(b.id);const replacement=h.createDepartment({name:'Archive'});assert.notEqual(replacement.id,b.id);
  assert.equal(store.list(seed)[0].claim.departmentId,b.id,'same name is not the same department');
  assert.throws(()=>store.claimProperty(seed,coord,input(claimed,b.id),valid(h)),/current department/);
  const afterRemoval=state();
  const next=store.claimProperty(seed,coord,input(claimed,null),valid(h));
  assert.equal(next.claim.departmentId,null,'retired claim can be released');
  assert.deepEqual(state(),afterRemoval);
  const sameClock=()=>old.builtAt;
  store.demolish(seed,coord);
  assert.equal(layout.db.prepare('SELECT count(*) n FROM building_claim').get().n,0);
  const rebuilt=store.build(seed,coord,{kind:'command_office'},{now:sameClock});
  assert.equal(rebuilt.builtAt,old.builtAt);
  assert.throws(()=>store.claimProperty(seed,coord,input(old,a.id),valid(h)),/label changed/);
  assert.throws(()=>store.claimProperty(seed,coord,input(next,a.id),valid(h)),/label changed/);
  const otherRoot=tempDir('other-property-'),otherLayout=new LayoutStore(otherRoot),other=new ConstructionStore(otherLayout),otherHarness=new Harness(path.join(otherRoot,'harness'));
  t.after(()=>{otherHarness.close();otherLayout.close()});
  const own=other.build(seed,coord,{kind:'command_office'});
  assert.throws(()=>other.claimProperty(seed,coord,input(own,a.id),valid(otherHarness)),/current department/,'department ID cannot cross worlds');
  assert.deepEqual(other.list(seed),[own]);
});

test('physical Passage Gate controls claim and release an actual persisted building, label map, and never start work',async t=>{
  const {window}=parseHTML('<html><body><svg id="map"></svg></body></html>');
  const doc=window.document; useDocument(t,doc);
  const root=tempDir('property-ui-');
  const layout=new LayoutStore(root),store=new ConstructionStore(layout),h=new Harness(path.join(root,'harness'));
  t.after(()=>{layout.close();h.close()});
  const dept=h.createDepartment({name:'Engineering'}),seed=layout.current().seed;
  const saved=store.build(seed,coord,{kind:'command_office'});
  const before=h.state(),events=h.events.list({limit:1000});
  const world=stationWorld(seed,'local',()=>true),buildings=new Map([['1:0',saved]]);
  const node=(tag,label,attrs={})=>{const n=doc.createElement(tag);if(label!=null)n.textContent=label;for(const[k,v]of Object.entries(attrs))if(v!==false&&v!=null)n.setAttribute(k,v===true?'':String(v));return n};
  const group=(tag,...args)=>{const el=node(tag);el.append(...args);return el;};
  const opened=[],writes=[];
  const call=async(name,...args)=>{
    if(name==='buildingCatalog')return store.catalog();
    if(name==='harnessState')return h.state();
    if(name==='buildings')return store.list(...args);
    if(name==='claimProperty'){writes.push(args);return store.claimProperty(...args,valid(h));}
    throw Error('unexpected '+name);
  };
  const panel=constructionBox({node,button:(label,action)=>{const b=node('button',label);b.addEventListener('click',action);return b;},
    row:(...a)=>group('div',...a),text:x=>node('p',x),box:(...a)=>group('section',...a),world,call,buildings,
    onChange:(x,y,b)=>buildings.set(x+':'+y,b),onOpen:b=>opened.push(b.opens)});
  doc.body.append(panel.element);
  const tick=()=>new Promise(r=>setTimeout(r,0)); const click=(label)=>[...panel.element.querySelectorAll('button')].find(b=>b.textContent===label).click();
  panel.update(tileOf(1,0,3,3));await tick();await tick();
  assert.match(panel.element.textContent,/Virtual claim: unassigned/);
  assert.match(panel.element.textContent,/never changes permissions/);
  const choose=panel.element.querySelector('[aria-label="Department owning virtual property"]');
  for(const option of choose.children)option.selected=option.value===dept.id;
  choose.dispatchEvent(new window.Event('change'));click('Claim for department');await tick();await tick();
  assert.equal(store.list(seed)[0].claim.departmentId,dept.id);
  assert.equal(writes.length,1);assert.match(panel.element.textContent,/Virtual claim: Engineering/);
  const claim=store.list(seed)[0]; const map=doc.getElementById('map');
  const visible=new Map([['1:0',{...claim,ownership:dept.name}]]);
  drawMap(map,tileOf(1,0,3,3),'passage',{},()=>{},undefined,undefined,{world,nooks:new Map(),buildings:visible,onBuilding:()=>{}});
  const sign=map.querySelector('[data-building="command_office"]');
  assert.match(sign.textContent,/CLAIM: Engineering/);assert.match(sign.getAttribute('aria-label'),/Virtual claim: Engineering/);
  click('Open Command Office');assert.deepEqual(opened,['command']);
  click('Release virtual claim');await tick();await tick();
  assert.equal(writes.length,2);assert.equal(store.list(seed)[0].claim.departmentId,null);
  assert.match(panel.element.textContent,/Virtual claim: unassigned/);
  assert.deepEqual(h.state(),before);assert.deepEqual(h.events.list({limit:1000}),events);
  click('Claim for department');await tick();await tick();
  assert.equal(store.list(seed)[0].claim.departmentId,dept.id);
  h.removeDepartment(dept.id);h.createDepartment({name:'Engineering'});
  click('Refresh property record');await tick();await tick();
  assert.match(panel.element.textContent,/Virtual claim: Former or unavailable department/);
  click('Release virtual claim');await tick();await tick();
  assert.equal(store.list(seed)[0].claim.departmentId,null);assert.deepEqual(h.tasks(),[]);assert.deepEqual(h.approvals(),[]);
});

test('actual backup restores a virtual claim; malformed labels are omitted and orphan labels cannot attach to new buildings',t=>{
  const parent=tempDir('claim-recovery-'),worlds=new Multiverse(path.join(parent,'source')),mall=worlds.active;
  const layout=new LayoutStore(mall.root),store=new ConstructionStore(layout),h=new Harness(path.join(mall.root,'harness'));
  t.after(()=>{layout.close();h.close();worlds.close()});
  const dept=h.createDepartment({name:'Infrastructure'}),seed=layout.current().seed;
  const building=store.build(seed,coord,{kind:'server_room'}),assigned=store.claimProperty(seed,coord,input(building,dept.id),valid(h));
  const backup=exportBackup(mall,parent);assert.ok(inspectBackup(backup.folder).data.has('housing.db'));
  const clean=path.join(parent,'clean');restoreBackup(backup.folder,clean);
  const recovered=new LayoutStore(clean),rstore=new ConstructionStore(recovered),rh=new Harness(path.join(clean,'harness'));
  t.after(()=>{recovered.close();rh.close()});
  assert.deepEqual(rstore.list(seed),[assigned]);assert.equal(rh.department(dept.id).name,'Infrastructure');
  assert.deepEqual(rh.tasks(),[]);assert.deepEqual(rh.approvals(),[]);
  // Edit a copy of the backup with internally matching checksums: the existing backup format
  // verifies integrity, not department claims. The claim decoder must not trust row contents.
  const hostile=exportBackup(mall,parent), file=path.join(hostile.folder,'housing.db'),db=new DatabaseSync(file);
  db.prepare('UPDATE building_claim SET department_id=? WHERE seed=? AND x=1 AND y=0').run('file://private',seed);
  db.prepare('INSERT INTO building_claim(seed,x,y,department_id,revision) VALUES(?,?,?,?,?)').run(seed,2,0,dept.id,randomUUID());
  db.close();
  const bytes=fs.readFileSync(file),manifest=path.join(hostile.folder,'manifest.json'),m=JSON.parse(fs.readFileSync(manifest));
  Object.assign(m.entries.find(e=>e.file==='housing.db'),{bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
  fs.writeFileSync(manifest,JSON.stringify(m));
  const out=path.join(parent,'hostile');restoreBackup(hostile.folder,out);
  const bad=new LayoutStore(out),bstore=new ConstructionStore(bad);
  t.after(()=>bad.close());
  assert.equal(bstore.list(seed)[0].claim,undefined);
  assert.equal(bstore.build(seed,[2,0],{kind:'server_room'}).claim.departmentId,null);
  assert.deepEqual(store.list(seed),[assigned],'source not mutated');
});
