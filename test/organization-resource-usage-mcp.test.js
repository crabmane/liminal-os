'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),readline=require('node:readline');
const {spawn,spawnSync}=require('node:child_process'),{once}=require('node:events'),{DatabaseSync}=require('node:sqlite');
const {OrganizationRegistry}=require('../src/core/organizations'),{Multiverse}=require('../src/core/multiverse');
const {Harness}=require('../src/harness'),{Runner}=require('../src/harness/runner'),providers=require('../src/harness/providers');
const {MAX_STEPS,MAX_MODELS,modelUsage}=require('../src/harness/model-usage'),{tempDir}=require('./tempdir');
const SCRIPT=path.resolve(__dirname,'../scripts/mcp-receipts.js'),MODE='--organization-resource-usage',NAME='organization_resource_usage';
const hello={jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'local-test',version:'1'}}};
const initialized={jsonrpc:'2.0',method:'notifications/initialized'},list={jsonrpc:'2.0',id:2,method:'tools/list'};
const req=(id,name=NAME,args={})=>({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}});
const event=(model='private-model',tokensIn=100,tokensOut=20,estimated=false,provider='ollama')=>({seq:1,provider,model,tokensIn,tokensOut,estimated,ms:2,toolCalls:0});
const expected=(reported,estimated,scriptedSteps,unknownSteps,omittedModelSteps=0,olderHistoryOmitted=false)=>({format:'liminal-organization-resource-usage/1',edition:'electron',scope:'selected-original-world',
 reported,estimated,scriptedSteps,unknownSteps,omittedModelSteps,inspectedSteps:reported.steps+estimated.steps+scriptedSteps+unknownSteps+omittedModelSteps,olderHistoryOmitted,apiCost:null});
const zero={steps:0,tokensIn:0,tokensOut:0};
function run(base,id,messages=[hello,initialized,list,req(3)],mode=MODE){
 const input=Buffer.isBuffer(messages)?messages:messages.map(x=>JSON.stringify(x)).join('\n')+'\n';
 return spawnSync(process.execPath,[SCRIPT,mode,base,id],{input,encoding:'utf8',timeout:15000});
}
const parse=r=>r.stdout.trim().split('\n').map(JSON.parse);
function report(r){assert.ok(!r.error,JSON.stringify(r));return JSON.parse(r.result.content[0].text);}
const sqlEdit=(file,fn)=>{const db=new DatabaseSync(file);try{return fn(db);}finally{db.close();}};
const settle=async runner=>{for(let i=0;i<4;i++){await runner.idle();await new Promise(r=>setImmediate(r));}};
async function world(root,label,withRunner=false){
 const dir=path.join(root,'harness'),h=new Harness(dir);let ids=[],runner,fixtureCalls=0;
 try{
  const p=h.createProject({name:label+' private project'});
  const a=h.createAgent({name:label+' private employee',provider:{kind:'ollama',model:'fixture:v1'}});
  const s=h.createAgent({name:label+' private scripted',provider:{kind:'scripted',script:[{say:label+' private text'}]}});
  ids.push(p.id,a.id,s.id);
  if(withRunner){
   runner=new Runner(h,{chat:async(config,request)=>{
    if(config.kind==='scripted')return providers.chat(config,request);
    assert.equal(config.kind,'ollama');fixtureCalls++;
    return {text:label+' private fixture result',model:'fixture:v1',toolCalls:[],usage:{input:fixtureCalls===1?100:7,output:fixtureCalls===1?20:3,estimated:fixtureCalls!==1}};
   }});
   assert(runner.start());
   for(const agent of [a,a,s]){
    const t=h.createTask({projectId:p.id,agentId:agent.id,title:label+' private task',goal:label+' private goal'});
    ids.push(t.id);await settle(runner);assert.equal(h.task(t.id).status,'done');
   }
   assert.equal(fixtureCalls,2);
  }else h.events.append('step.model',event(label+'-private-model',5,2,false));
  // Unknown provider, malformed numeric spelling, duplicate field and oversized raw event.
  if(withRunner){
   h.events.append('step.model',event('unrecognized',13,1,false,'external-unknown'));
   h.events.append('step.model',event('sk-synthetic-secret-abcdefghijklmnopqrstuvwxyz',1,1,false));
   for(const raw of [
    JSON.stringify(event()).replace('"tokensIn":100','"tokensIn":1.0000000000000001'),
    JSON.stringify(event()).replace('"tokensIn":100','"tokensIn":100,"tokensIn":101'),
    JSON.stringify({...event(),hidden:label+' '.repeat(4096)}),
    '{invalid'
   ])h.run("INSERT INTO events(at,type,data) VALUES(1,'step.model',?)",raw);
  }
  const ledger=modelUsage(h);
  return {dir,file:path.join(dir,'harness.db'),ids,ledger};
 }finally{runner?.close();h.close();}
}
async function setup(){
 const base=path.join(tempDir('organization-resource-usage-mcp-'),'profile'),registry=new OrganizationRegistry(base);
 const a=registry.create({name:'ALPHA private org'}),b=registry.create({name:'BETA private org'});
 const aw=await world(registry.profileFor(a.id),'ALPHA',true),bw=await world(registry.profileFor(b.id),'BETA');
 const legacy=await world(base,'LEGACY');registry.select(a.id);return {base,registry,a,b,aw,bw,legacy};
}
const alpha=expected({steps:1,tokensIn:100,tokensOut:20},{steps:1,tokensIn:7,tokensOut:3},1,6);
const beta=expected({steps:1,tokensIn:5,tokensOut:2},zero,0,0);
test('selected original-world stdio real stored Runner fixture + separate grants, unknown and scripted counts, no record writes',async()=>{
 const {base,registry,a,b,aw,bw,legacy}=await setup();
 const files=[aw.file,bw.file,legacy.file,registry.catalogue],before=files.map(p=>fs.readFileSync(p));
 const r=run(base,a.id,[hello,initialized,list,req(3),req(4,'organization_census'),req(5,'organization_operations'),req(6,'receipt_list'),req(7,NAME,{organizationId:b.id}),req(8)]);
 assert.equal(r.status,0,r.stderr);const lines=parse(r);
 assert.equal(lines[0].result.serverInfo.name,'liminal-organization-resource-usage');
 assert.deepEqual(lines[1].result.tools.map(t=>t.name),[NAME]);assert.equal(lines[1].result.tools[0].inputSchema.additionalProperties,false);
 assert.deepEqual(report(lines[2]),alpha);assert.deepEqual(lines.slice(3,7).map(r=>r.error.code),[-32602,-32602,-32602,-32602]);assert.deepEqual(report(lines[7]),alpha);
 assert.doesNotMatch(r.stdout+r.stderr,/ALPHA|BETA|LEGACY|private-model|fixture:v1|synthetic-secret|harness\.db|workspace|ollama/i);
 for(const id of [a.id,b.id,...aw.ids,...bw.ids,...legacy.ids])assert(!r.stdout.includes(id));
 for(const mode of ['--organization-census','--organization-operations']){
  const old=parse(run(base,a.id,[hello,initialized,list,req(3)],mode));assert(!old[1].result.tools.some(t=>t.name===NAME));assert.equal(old[2].error.code,-32602);
 }
 for(const [i,p] of files.entries())assert.deepEqual(fs.readFileSync(p),before[i]);
 for(const wrong of [b.id,'legacy','../world']){const denied=run(base,wrong);assert.notEqual(denied.status,0);assert.equal(denied.stdout,'');}
 registry.select(b.id);assert.deepEqual(report(parse(run(base,b.id))[2]),beta);
 assert.deepEqual(fs.readFileSync(aw.file),before[0]);assert.deepEqual(fs.readFileSync(bw.file),before[1]);assert.equal(fs.existsSync(path.join(aw.dir,'harness.lock')),false);
});
function live(t,base,id){
 const proc=spawn(process.execPath,[SCRIPT,MODE,base,id],{stdio:['pipe','pipe','pipe']});const ended=once(proc,'close');t.after(async()=>{proc.stdin.end();proc.kill();await ended;});
 const reader=readline.createInterface({input:proc.stdout})[Symbol.asyncIterator]();
 return {send:x=>proc.stdin.write(JSON.stringify(x)+'\n'),receive:async()=>{const r=await reader.next();assert(!r.done);return JSON.parse(r.value);},close:async()=>{proc.stdin.end();assert.equal((await ended)[0],0);}};
}
test('same-user reselection/replacement and damaged schema permanently revoke one resource grant',async t=>{
 const {base,registry,a,b,aw,bw}=await setup();
 let c=live(t,base,a.id);c.send(hello);await c.receive();c.send(initialized);c.send(req(2));assert.deepEqual(report(await c.receive()),alpha);
 registry.select(b.id);registry.select(a.id);c.send(req(3));assert.equal((await c.receive()).error.code,-32603);c.send(req(4));assert.equal((await c.receive()).error.code,-32603);await c.close();
 c=live(t,base,a.id);c.send(hello);await c.receive();c.send(initialized);c.send(req(2));assert.deepEqual(report(await c.receive()),alpha);
 fs.renameSync(aw.file,aw.file+'.kept');fs.copyFileSync(bw.file,aw.file);c.send(req(3));assert.equal((await c.receive()).error.code,-32603);fs.unlinkSync(aw.file);fs.renameSync(aw.file+'.kept',aw.file);c.send(req(4));assert.equal((await c.receive()).error.code,-32603);await c.close();
 c=live(t,base,a.id);c.send(hello);await c.receive();c.send(initialized);c.send(req(2));assert.deepEqual(report(await c.receive()),alpha);
 const version=sqlEdit(aw.file,db=>{const v=db.prepare('PRAGMA user_version').get().user_version;db.exec('PRAGMA user_version=1');return v;});
 c.send(req(3));assert.equal((await c.receive()).error.code,-32603);sqlEdit(aw.file,db=>db.exec('PRAGMA user_version='+version));
 c.send(req(4));assert.equal((await c.receive()).error.code,-32603);await c.close();assert.deepEqual(report(parse(run(base,a.id))[2]),alpha);
});
test('strict stdio invalid UTF8, duplicate JSON keys/args, oversize, and uninitialized read are refused',async()=>{
 const {base,a}=await setup();
 const lines=[JSON.stringify(req(0)),JSON.stringify(hello),JSON.stringify(initialized),
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"organization_operations","n\\u0061me":"organization_resource_usage","arguments":{}}}',
  JSON.stringify(req(4,NAME,{provider:'ollama'})), 'x'.repeat(33000),
  JSON.stringify(req(5)),JSON.stringify(req(6)).replace('"arguments":{}','"arguments":null')].join('\n');
 const r=run(base,a.id,Buffer.concat([Buffer.from(lines+'\n'),Buffer.from([255,10])]));assert.equal(r.status,0,r.stderr);
 const out=parse(r);assert.equal(out[0].error.code,-32002);assert.deepEqual(out.slice(2,5).map(x=>x.error.code),[-32700,-32602,-32700]);
 assert.deepEqual(report(out[5]),alpha);assert.equal(out[6].error.code,-32602);assert.equal(out[7].error.code,-32700);
});
test('original world excludes active child; empty valid ledger and bounded omitted/older/overflow semantics',async()=>{
 const base=path.join(tempDir('organization-resource-usage-legacy-'),'profile');
 const worlds=new Multiverse(base),child=worlds.create('Child');worlds.switch(child.id);worlds.close();
 const original=await world(base,'ORIGINAL'),other=await world(path.join(base,'.multiverse',child.id),'CHILD',true);
 const before=fs.readFileSync(other.file);assert.deepEqual(report(parse(run(base,'legacy'))[2]),beta);assert.deepEqual(fs.readFileSync(other.file),before);
 const file=original.file;
 sqlEdit(file,db=>db.exec("DELETE FROM events WHERE type='step.model'"));
 assert.deepEqual(report(parse(run(base,'legacy'))[2]),expected(zero,zero,0,0));
 sqlEdit(file,db=>{const insert=db.prepare("INSERT INTO events(at,type,data) VALUES(1,'step.model',?)");db.exec('BEGIN');for(let i=0;i<MAX_MODELS+1;i++)insert.run(JSON.stringify(event('fixture'+i,1,2)));db.exec('COMMIT');});
 assert.deepEqual(report(parse(run(base,'legacy'))[2]),expected({steps:64,tokensIn:64,tokensOut:128},zero,0,0,1));
 sqlEdit(file,db=>{db.exec("DELETE FROM events WHERE type='step.model'; BEGIN");const insert=db.prepare("INSERT INTO events(at,type,data) VALUES(1,'step.model',?)");for(let i=0;i<MAX_STEPS+1;i++)insert.run(JSON.stringify(event('fixture',1,2)));db.exec('COMMIT');});
 assert.deepEqual(report(parse(run(base,'legacy'))[2]),expected({steps:MAX_STEPS,tokensIn:MAX_STEPS,tokensOut:2*MAX_STEPS},zero,0,0,0,true));
 // Each separate model group is safe on its own; aggregation must still refuse overflow.
 sqlEdit(file,db=>{db.exec("DELETE FROM events WHERE type='step.model'");const insert=db.prepare("INSERT INTO events(at,type,data) VALUES(1,'step.model',?)");insert.run(JSON.stringify(event('one',Number.MAX_SAFE_INTEGER,0)));insert.run(JSON.stringify(event('two',1,0)));});
 assert.equal(parse(run(base,'legacy')).at(-1).error.code,-32603);
 assert.deepEqual(fs.readFileSync(other.file),before);
});
test('missing or linked storage, nonordinary table, corrupt DB and unknown token values do not masquerade as measured usage',async t=>{
 const base=path.join(tempDir('organization-resource-usage-hostile-'),'profile'),registry=new OrganizationRegistry(base);
 const org=registry.create({name:'Hostile fixture'});registry.select(org.id);
 const root=registry.profileFor(org.id);assert.notEqual(run(base,org.id).status,0);assert(!fs.existsSync(path.join(root,'harness')));
 const {file}=await world(root,'HOSTILE');
 const link=file+'.linked';
 try{fs.linkSync(file,link);const denied=run(base,org.id);assert.notEqual(denied.status,0);assert.equal(denied.stdout,'');fs.unlinkSync(link);}
 catch(e){if(!['EPERM','EACCES','ENOSYS','EXDEV','ENOTSUP'].includes(e.code))throw e;t.diagnostic('Filesystem did not support hardlink fixture.');}
 sqlEdit(file,db=>{
  const ins=db.prepare("INSERT INTO events(at,type,data) VALUES(1,'step.model',?)");
  ins.run(JSON.stringify({...event(),estimated:0}));
  ins.run(JSON.stringify({...event(),tokensIn:true}));
  ins.run(JSON.stringify(event()).replace('"tokensIn":100','"tokensIn":100,"tokens\\u0049n":101'));
 });
 assert.deepEqual(report(parse(run(base,org.id))[2]),expected({steps:1,tokensIn:5,tokensOut:2},zero,0,3));
 sqlEdit(file,db=>{db.exec('ALTER TABLE events RENAME TO saved_events; CREATE VIEW events AS SELECT * FROM saved_events');});
 assert.equal(parse(run(base,org.id)).at(-1).error.code,-32603);
 sqlEdit(file,db=>{db.exec('DROP VIEW events; ALTER TABLE saved_events RENAME TO events');});
 fs.renameSync(file,file+'.kept');fs.writeFileSync(file,'HOSTILE private invalid sqlite');
 const failed=run(base,org.id);assert.equal(parse(failed).at(-1).error.code,-32603);assert.doesNotMatch(failed.stderr+failed.stdout,/HOSTILE|sqlite|harness\.db/i);
 assert.equal(fs.readFileSync(file,'utf8'),'HOSTILE private invalid sqlite');
 assert(!fs.existsSync(path.join(root,'mall.db')));
});

test('SQLite NUL-key aliases cannot masquerade as any valid stored ledger field',async()=>{
 const {base,a,aw}=await setup();
 const malformed=[];
 // Alias-only, alias before true field and alias after true field. Exercise
 // every projected field and an unrelated key, including escaped NUL at both
 // positions; SQLite text paths may match a NUL-delimited prefix.
 for(const key of ['tokensIn','tokensOut','estimated','provider','model']){
  const raw=JSON.stringify(event()),field=JSON.stringify(key)+':'+JSON.stringify(event()[key]);
  for(const alias of [JSON.stringify(key+'\u0000secret')+':'+JSON.stringify(event()[key]),JSON.stringify('\u0000'+key)+':'+JSON.stringify(event()[key])]){
   malformed.push(raw.replace(field,alias),raw.replace(field,alias+','+field),raw.replace(field,field+','+alias));
  }
 }
 malformed.push(JSON.stringify({...event(),['other\u0000private']:'hidden fixture'}));
 sqlEdit(aw.file,db=>{const insert=db.prepare("INSERT INTO events(at,type,data) VALUES(1,'step.model',?)");for(const raw of malformed)insert.run(raw);});
 const before=fs.readFileSync(aw.file),result=run(base,a.id);
 assert.equal(result.status,0,result.stderr);
 assert.deepEqual(report(parse(result)[2]),expected({steps:1,tokensIn:100,tokensOut:20},{steps:1,tokensIn:7,tokensOut:3},1,6+malformed.length));
 assert.doesNotMatch(result.stdout+result.stderr,/secret|private-model|hidden fixture|fixture:v1|ollama/i);
 assert.deepEqual(fs.readFileSync(aw.file),before);
});
test('unread stdout closes a real pipelined stdio scope instead of accumulating responses',async t=>{
 const {base,a}=await setup();
 const child=spawn(process.execPath,[SCRIPT,MODE,base,a.id],{stdio:['pipe','pipe','pipe']});
 t.after(()=>child.kill());
 // Deliberately do not consume stdout. Pipelined tools/list responses
 // exceed OS pipe plus Node stream buffers long before these requests end.
 child.stdin.on('error',()=>{});
 const payload=[hello,initialized,...Array.from({length:20000},(_,i)=>({...list,id:i+100}))].map(x=>JSON.stringify(x)).join('\n')+'\n';
 child.stdin.end(payload);
 const [code]=await Promise.race([once(child,'exit'),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('unread stdio scope failed to close')),5000);timer.unref();})]);
 assert.equal(code,1);
 child.stdout.resume();child.stderr.resume();
});
