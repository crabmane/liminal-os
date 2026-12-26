'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {OrganizationRegistry}=require('../src/core/organizations');

function setup(t) {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-organizations-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const base=path.join(folder,'profile');
  return {folder,base,catalogue:path.join(base,'.enterprise','catalogue.json')};
}

test('construction is read only on missing and existing legacy roots',t=>{
  const {base}=setup(t);
  const fresh=new OrganizationRegistry(base);
  assert.equal(fresh.selectedId,'legacy');
  assert.equal(fresh.profileFor('legacy'),base);
  assert.equal(fs.existsSync(base),false);
  fs.mkdirSync(base);
  fs.writeFileSync(path.join(base,'existing.db'),'keep');
  const legacy=new OrganizationRegistry(base);
  assert.equal(legacy.list().organizations.length,1);
  assert.deepEqual(fs.readdirSync(base),['existing.db']);
  assert.equal(fs.readFileSync(path.join(base,'existing.db'),'utf8'),'keep');
});

test('create, update and next-start selection persist without copying operational roots',t=>{
  const {base}=setup(t);
  const registry=new OrganizationRegistry(base);
  const a=registry.create({name:'  Atelier ',mission:'Original mission',objectives:'line 1\r\nline 2',productsServices:'Services'});
  const b=registry.create({name:'Other company'});
  assert.equal(registry.selectedId,'legacy');
  assert.match(a.id,/^[0-9a-f-]{36}$/);
  assert.equal(a.name,'Atelier');
  const aRoot=registry.profileFor(a.id), bRoot=registry.profileFor(b.id);
  assert.equal(aRoot,path.join(base,'.enterprise','organizations',a.id,'profile'));
  assert.notEqual(aRoot,bRoot); assert.notEqual(aRoot,base);
  fs.writeFileSync(path.join(aRoot,'private.txt'),'A-only');
  assert.deepEqual(fs.readdirSync(bRoot),[]);
  const changed=registry.update(a.id,{mission:'Revised mission',targetCustomers:'Local'});
  assert.equal(changed.id,a.id);assert.equal(changed.name,'Atelier');
  assert.equal(changed.objectives,'line 1\nline 2');
  registry.select(b.id);
  const again=new OrganizationRegistry(base);
  assert.equal(again.selectedId,b.id);
  assert.equal(again.profileFor(a.id),aRoot);
  assert.equal(fs.readFileSync(path.join(aRoot,'private.txt'),'utf8'),'A-only');
  assert.deepEqual(fs.readdirSync(again.profileFor(b.id)),[]);
  assert.equal(again.list().organizations.find(x=>x.id===a.id).mission,'Revised mission');
  again.select('legacy'); assert.equal(new OrganizationRegistry(base).profileFor('legacy'),base);
});

test('metadata is strictly bounded, plain and copy-only',t=>{
  const {base}=setup(t); const r=new OrganizationRegistry(base);
  for(const bad of [
    null,[],{name:'ok',path:'../x'}, {name:'ok',apiKey:'foo'},
    {name:'ok',id:'legacy'}, {name:'ok',legacy:true}, {name:'\u0000'},
    {name:'\u200b'}, {name:'line\nbreak'}, {name:'x'.repeat(81)},
    {name:'ok',mission:'x'.repeat(1001)}, {name:'ok',mission:{text:'bad'}},
    JSON.parse('{"name":"ok","__proto__":{}}')
  ]) assert.throws(()=>r.create(bad));
  const credentialShape='sk-'+'a'.repeat(24);
  assert.throws(()=>r.create({name:'Company',mission:credentialShape}),/Remove credential-like text/);
  assert.equal(fs.existsSync(base),false);
  const a=r.create({name:'our company'});
  assert.throws(()=>r.update(a.id,{brandGuidelines:credentialShape}),/Remove credential-like text/);
  assert.ok(!fs.readFileSync(path.join(base,'.enterprise','catalogue.json'),'utf8').includes(credentialShape));
  assert.throws(()=>r.create({name:'Our Company'}),/already/);
  assert.throws(()=>r.update(a.id,{profile:'/tmp/x'}),/Unknown/);
  assert.throws(()=>r.update('legacy',{name:'OUR company'}),/already/);
  for(const bad of ['../profile','/tmp','__proto__',null,'0'.repeat(36)]) {
    assert.throws(()=>r.select(bad),/Unknown/);
    assert.throws(()=>r.profileFor(bad),/Unknown/);
  }
  a.name='changed locally';
  r.list().organizations[1].name='changed again';
  assert.equal(r.list().organizations[1].name,'our company');
  for(let i=2;i<12;i++)r.create({name:'Company '+i});
  assert.throws(()=>r.create({name:'Too many'}),/12 organizations/);
  assert.equal(r.list().organizations.length,12);
});

test('corrupt or replaced catalogue never opens legacy as a fallback',t=>{
  const {base,catalogue}=setup(t);
  const r=new OrganizationRegistry(base); const a=r.create({name:'A'});r.select(a.id);
  const good=JSON.parse(fs.readFileSync(catalogue,'utf8'));
  for(const bad of [
    '{',Buffer.from([0xc0,0x80]),JSON.stringify({...good,version:2}),
    JSON.stringify({...good,selectedId:'../../etc'}),
    JSON.stringify({...good,organizations:[...good.organizations,good.organizations[1]]}),
    JSON.stringify({...good,organizations:[good.organizations[1]]}),
    JSON.stringify({...good,organizations:good.organizations.map(x=>({...x,secret:'x'}))}),
    JSON.stringify({...good,organizations:good.organizations.map(x=>({...x,name:' A '}))}),
    'x'.repeat(256*1024+1)
  ]) {
    fs.writeFileSync(catalogue,bad);
    assert.throws(()=>new OrganizationRegistry(base));
    assert.throws(()=>r.list(),/changed|regular/);
  }
  fs.unlinkSync(catalogue);
  assert.throws(()=>new OrganizationRegistry(base),/catalogue is missing/);
  fs.writeFileSync(catalogue,JSON.stringify(good));
  fs.renameSync(path.join(r.base,'.enterprise','organizations',a.id,'profile'),
                path.join(r.base,'.enterprise','organizations',a.id,'lost'));
  assert.throws(()=>new OrganizationRegistry(base),/storage/);
});

test('registry rejects a stale writer and preserves failed-create state',t=>{
  const {base,catalogue}=setup(t);
  const r=new OrganizationRegistry(base), stale=new OrganizationRegistry(base);
  const a=r.create({name:'A'});
  assert.throws(()=>stale.create({name:'Stale'}),/changed/);
  const before=fs.readFileSync(catalogue,'utf8');
  const original=fs.renameSync;
  fs.renameSync=(from,to)=>{if(to===catalogue) throw Error('fixture publication failure');return original(from,to);};
  try {assert.throws(()=>r.create({name:'Interrupted'}),/fixture publication failure/);}
  finally {fs.renameSync=original;}
  assert.equal(fs.readFileSync(catalogue,'utf8'),before);
  const again=new OrganizationRegistry(base);
  assert.equal(again.list().organizations.length,2);
  assert.equal(again.list().organizations[1].id,a.id);
  assert.deepEqual(fs.readdirSync(path.join(base,'.enterprise')).sort(),['catalogue.json','organizations']);
  const b=again.create({name:'B'});
  assert.notEqual(a.id,b.id);assert.equal(again.list().organizations.length,3);
});

test('linked directory and linked catalogue are refused',t=>{
  const {base,catalogue,folder}=setup(t);
  const r=new OrganizationRegistry(base),a=r.create({name:'A'}),profile=r.profileFor(a.id);
  fs.mkdirSync(path.join(folder,'outside'));
  fs.renameSync(profile,profile+'-kept');
  try {fs.symlinkSync(path.join(folder,'outside'),profile,'junction');}
  catch(err) {if(['EPERM','EACCES','ENOSYS'].includes(err.code))return t.skip('Host cannot create directory links');throw err;}
  assert.throws(()=>r.profileFor(a.id),/redirected/);
  assert.throws(()=>new OrganizationRegistry(base),/redirected/);
  fs.unlinkSync(profile);fs.renameSync(profile+'-kept',profile);
  const backup=path.join(folder,'linked.json');
  fs.linkSync(catalogue,backup);
  assert.throws(()=>new OrganizationRegistry(base),/private bounded regular/);
  fs.unlinkSync(backup);
  fs.renameSync(catalogue,backup);
  try{fs.symlinkSync(backup,catalogue,'file');}
  catch(err){if(['EPERM','EACCES','ENOSYS'].includes(err.code))return t.skip('Host cannot create file links');throw err;}
  assert.throws(()=>new OrganizationRegistry(base),/private bounded regular/);
});

test('actual Multiverse and Harness data stay isolated after next-start selection',t=>{
  const {base}=setup(t);
  const {Multiverse}=require('../src/core/multiverse');
  const {Harness}=require('../src/harness');
  let registry=new OrganizationRegistry(base);
  function work(profile,label){
    const worlds=new Multiverse(profile);
    const h=new Harness(worlds.active.root);
    try {
      const project=worlds.active.claim('single');
      worlds.active.run(project.id,true); // deterministic local check, not AI.
      const agent=h.createAgent({name:label,profession:'Architect',provider:{kind:'scripted',script:[{say:'Local test fixture'}]}});
      return {project:project.id,agent:agent.id};
    } finally {h.close();worlds.close();}
  }
  const legacy=work(registry.profileFor('legacy'),'Legacy staff');
  const a=registry.create({name:'Alpha'}), b=registry.create({name:'Beta'});
  registry.select(a.id);
  registry=new OrganizationRegistry(base);
  const alpha=work(registry.profileFor(registry.selectedId),'Alpha staff');
  registry.select(b.id);
  registry=new OrganizationRegistry(base);
  const beta=work(registry.profileFor(registry.selectedId),'Beta staff');
  for(const [org,expect] of [['legacy',legacy],[a.id,alpha],[b.id,beta]]){
    registry.select(org);
    const reopened=new OrganizationRegistry(base);
    const worlds=new Multiverse(reopened.profileFor(reopened.selectedId));
    const h=new Harness(worlds.active.root);
    try{
      assert.deepEqual(worlds.active.summary().projects.map(x=>x.id),[expect.project]);
      assert.deepEqual(worlds.active.summary().receipts.map(x=>x.project),[expect.project]);
      assert.deepEqual(h.all('SELECT id FROM agents').map(x=>x.id),[expect.agent]);
    }finally{h.close();worlds.close();}
    registry=reopened;
  }
});

test('activation rejects redirected harness, hard-linked database and workspace roots across orgs',t=>{
  const {base}=setup(t);
  const r=new OrganizationRegistry(base);
  const a=r.create({name:'Alpha'}),b=r.create({name:'Beta'});
  const aRoot=r.profileFor(a.id),bRoot=r.profileFor(b.id);
  const ah=path.join(aRoot,'harness'),bh=path.join(bRoot,'harness');
  fs.mkdirSync(bh);
  fs.writeFileSync(path.join(bh,'harness.db'),'B-only');
  try {fs.symlinkSync(bh,ah,'junction');}
  catch(err){if(['EPERM','EACCES','ENOSYS'].includes(err.code))return t.skip('Host cannot create directory links');throw err;}
  assert.throws(()=>r.select(a.id),/redirected/);
  assert.equal(r.selectedId,'legacy');
  fs.unlinkSync(ah);
  fs.mkdirSync(ah);
  fs.linkSync(path.join(bh,'harness.db'),path.join(ah,'harness.db'));
  assert.throws(()=>r.profileFor(a.id),/private regular file/);
  assert.throws(()=>r.select(a.id),/private regular file/);
  assert.equal(r.selectedId,'legacy');
  fs.unlinkSync(path.join(ah,'harness.db'));
  const bw=path.join(bh,'workspaces');fs.mkdirSync(bw);
  fs.symlinkSync(bw,path.join(ah,'workspaces'),'junction');
  assert.throws(()=>r.select(a.id),/redirected/);
  fs.unlinkSync(path.join(ah,'workspaces'));
  // A failed validation cannot switch the saved selection or touch B data.
  assert.equal(new OrganizationRegistry(base).selectedId,'legacy');
  assert.equal(fs.readFileSync(path.join(bh,'harness.db'),'utf8'),'B-only');
});

test('activation covers known SQLite sidecars and child-world storage without scanning project trees',t=>{
  const {base,folder}=setup(t);
  const r=new OrganizationRegistry(base);
  const a=r.create({name:'Alpha'}),b=r.create({name:'Beta'});
  const aRoot=r.profileFor(a.id),bRoot=r.profileFor(b.id);
  const {randomUUID}=require('node:crypto');
  const cat=path.join(aRoot,'.multiverse'),world=path.join(cat,randomUUID());
  fs.mkdirSync(world,{recursive:true});
  fs.writeFileSync(path.join(bRoot,'mall.db-wal'),'B sidecar');
  fs.linkSync(path.join(bRoot,'mall.db-wal'),path.join(world,'mall.db-wal'));
  assert.throws(()=>r.profileFor(a.id),/private regular file/);
  fs.unlinkSync(path.join(world,'mall.db-wal'));
  // A linked catalogue itself is a known file and must not be opened.
  const bCat=path.join(bRoot,'.multiverse');fs.mkdirSync(bCat);
  fs.writeFileSync(path.join(bCat,'catalogue.json'),'fixture');
  fs.linkSync(path.join(bCat,'catalogue.json'),path.join(cat,'catalogue.json'));
  assert.throws(()=>r.profileFor(a.id),/private regular file/);
  fs.unlinkSync(path.join(cat,'catalogue.json'));
  fs.unlinkSync(path.join(bCat,'catalogue.json'));
  fs.unlinkSync(path.join(bRoot,'mall.db-wal'));
  const arbitrary=path.join(aRoot,'user-project');fs.mkdirSync(arbitrary);
  try{fs.symlinkSync(folder,path.join(arbitrary,'link'),'junction');}
  catch(err){if(!['EPERM','EACCES','ENOSYS'].includes(err.code))throw err;}
  assert.equal(r.profileFor(a.id),aRoot); // Not a recursive project scan.
  for(let i=1;i<12;i++)fs.mkdirSync(path.join(cat,randomUUID()));
  assert.throws(()=>r.profileFor(a.id),/world cap/);
});
