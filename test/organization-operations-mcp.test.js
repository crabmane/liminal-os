'use strict';
// Actual MCP stdio child with real, disposable organization/Harness records.
// All provider activity used to create the fixture is scripted (not AI);
// reading counts never opens a runtime or executes queued work.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process'),{once}=require('node:events');
const readline=require('node:readline'),{DatabaseSync}=require('node:sqlite');
const {OrganizationRegistry}=require('../src/core/organizations'),{Multiverse}=require('../src/core/multiverse');
const {Harness}=require('../src/harness'),{Runner}=require('../src/harness/runner'),providers=require('../src/harness/providers');
const {tempDir}=require('./tempdir');
const SCRIPT=path.resolve(__dirname,'../scripts/mcp-receipts.js');
const MODE='--organization-operations',NAME='organization_operations';
const hello={jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'local-operations-test',version:'1'}}};
const initialized={jsonrpc:'2.0',method:'notifications/initialized'};
const list={jsonrpc:'2.0',id:2,method:'tools/list'};
const req=(id,name=NAME,args={})=>({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}});
function run(base,id,messages=[hello,initialized,list,req(3)],mode=MODE){
  return spawnSync(process.execPath,[SCRIPT,mode,base,id],{input:messages.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:15000});
}
const parse=run=>run.stdout.trim().split('\n').map(JSON.parse);
function report(reply){assert.ok(!reply.error,JSON.stringify(reply));return JSON.parse(reply.result.content[0].text);}
const expected=(projects,tasks,toolApprovals,waitingSteps=0)=>({format:'liminal-organization-operations/1',edition:'electron',scope:'selected-original-world',projects,tasks,toolApprovals,workflowApprovals:{waitingSteps}});
const emptyApprovals={total:0,pending:0,approved:0,denied:0,used:0,void:0};
const queuedTasks=n=>({total:n,queued:n,running:0,approval:0,waiting:0,done:0,failed:0,cancelled:0});
const simple=n=>expected({total:n,withUnfinishedTasks:n,withPendingToolApprovals:0},queuedTasks(n),emptyApprovals);
const sqlEdit=(file,fn)=>{const db=new DatabaseSync(file);try{return fn(db);}finally{db.close();}};
function queuedWorld(root,n,label){
  const dir=path.join(root,'harness'),h=new Harness(dir),ids=[];
  try{
    const agent=h.createAgent({name:label+' private employee',provider:{kind:'scripted',script:[{say:label+' private response'}]}});
    ids.push(agent.id);
    for(let i=0;i<n;i++){
      const p=h.createProject({name:label+' private project '+i});
      const task=h.createTask({projectId:p.id,agentId:agent.id,title:label+' private title',goal:label+' private goal'});
      ids.push(p.id,task.id);
    }
  }finally{h.close();}
  return {dir,file:path.join(dir,'harness.db'),ids};
}
const settle=async r=>{for(let i=0;i<4;i++){await r.idle();await new Promise(ok=>setImmediate(ok));}};
async function operationsWorld(root){
  const dir=path.join(root,'harness'),h=new Harness(dir);
  const ids=[],r=new Runner(h,{chat:async(config,request)=>{
    assert.equal(config.kind,'scripted');
    return providers.chat(config,request);
  }});
  try{
    const active=h.createProject({name:'ALPHA private production project'});
    const done=h.createProject({name:'ALPHA private completed project'});
    const empty=h.createProject({name:'ALPHA private empty project'});
    ids.push(active.id,done.id,empty.id);
    assert.equal(r.start(),true);
    const taskFor=(key,project)=>{
      const agent=h.createAgent({name:'ALPHA private '+key,provider:{kind:'scripted',script:[
        {tool:{name:'write_file',arguments:{path:key+'.md',content:'ALPHA private fixture '+key}}},
        {say:'ALPHA private scripted report (not AI)'},
      ]}});
      const task=h.createTask({projectId:project.id,agentId:agent.id,title:'ALPHA private task '+key,goal:'ALPHA private goal '+key});
      ids.push(agent.id,task.id);return task;
    };
    const review=async(key,decision)=>{
      const task=taskFor(key,done);await settle(r);
      const a=h.approvals().find(a=>a.taskId===task.id);
      assert.ok(a);ids.push(a.id,a.callId);
      if(decision==='void')h.cancelTask(task.id);
      else h.decide(a.id,decision);
      await settle(r);
      return {task: h.task(task.id),approval:h.approval(a.id)};
    };
    const used=await review('used','approved');assert.equal(used.approval.status,'used');assert.equal(used.task.status,'done');
    const denied=await review('denied','denied');assert.equal(denied.approval.status,'denied');assert.equal(denied.task.status,'done');
    const voided=await review('voided','void');assert.equal(voided.approval.status,'void');assert.equal(voided.task.status,'cancelled');
    const pending=taskFor('pending',active),approved=taskFor('approved',active);
    await settle(r);
    assert.equal(h.task(pending.id).status,'approval');assert.equal(h.task(approved.id).status,'approval');
    r.stopAll();
    const a=h.approvals().find(a=>a.taskId===approved.id);
    h.decide(a.id,'approved');assert.equal(h.task(approved.id).status,'queued');
    ids.push(...h.approvals().map(a=>a.id),a.id,a.callId);
    const queued=taskFor('queued',active);assert.equal(h.task(queued.id).status,'queued');
    const workflow=h.automation.create({name:'ALPHA private workflow',projectId:active.id,steps:[
      {id:'review',kind:'approval',prompt:'ALPHA private workflow decision'}
    ]});
    const gate=h.automation.start(workflow.id);assert.equal(gate.status,'waiting');ids.push(workflow.id,gate.id);
    assert.equal(fs.existsSync(path.join(active.workspace,'approved.md')),false);
    const bytes=fs.readFileSync(path.join(done.workspace,'used.md'));
    assert.equal(bytes.toString(),'ALPHA private fixture used');
    return {dir,file:path.join(dir,'harness.db'),path:path.join(done.workspace,'used.md'),bytes,ids,
      pending:pending.id,approved:approved.id,queued:queued.id};
  }finally{r.close();h.close();}
}
async function setup(){
  const base=path.join(tempDir('organization-operations-mcp-'),'profile'),registry=new OrganizationRegistry(base);
  const a=registry.create({name:'ALPHA private org',mission:'ALPHA private mission'}),b=registry.create({name:'BETA private org',mission:'BETA private mission'});
  const aRoot=registry.profileFor(a.id),bRoot=registry.profileFor(b.id);
  const aw=await operationsWorld(aRoot),bw=queuedWorld(bRoot,2,'BETA'),legacy=queuedWorld(base,1,'LEGACY');
  registry.select(a.id);
  return {base,registry,a,b,aRoot,bRoot,aw,bw,legacy};
}
const alpha=expected({total:3,withUnfinishedTasks:1,withPendingToolApprovals:1},
  {total:6,queued:2,running:0,approval:1,waiting:0,done:2,failed:0,cancelled:1},
  {total:5,pending:1,approved:1,denied:1,used:1,void:1},1);

test('explicit operations grant reads real aggregate task/approval counts from only the selected original world and preserves queued records over restart',async()=>{
  const {base,registry,a,b,aw,bw,legacy}=await setup();
  const files=[aw.file,bw.file,legacy.file,registry.catalogue],before=files.map(p=>fs.readFileSync(p));
  const selected=run(base,a.id,[hello,initialized,list,req(3),req(4,'organization_census'),req(5,'receipt_list'),req(6,NAME,{organizationId:b.id}),req(7,NAME,{world:'default'}),req(8,'approve',{decision:'approved'}),req(9,NAME,{})]);
  assert.equal(selected.status,0,selected.stderr);
  const lines=parse(selected);
  assert.equal(lines[0].result.serverInfo.name,'liminal-organization-operations');
  assert.deepEqual(lines[1].result.tools.map(t=>t.name),[NAME]);
  assert.deepEqual(lines[1].result.tools[0].inputSchema,{type:'object',properties:{},additionalProperties:false});
  assert.deepEqual(report(lines[2]),alpha);
  assert.deepEqual(lines.slice(3,8).map(x=>x.error.code),[-32602,-32602,-32602,-32602,-32602]);
  assert.deepEqual(report(lines[8]),alpha);
  assert.doesNotMatch(selected.stdout+selected.stderr,/ALPHA|BETA|LEGACY|harness\.db|routine\.md/i);
  for(const id of [a.id,b.id,...aw.ids,...bw.ids,...legacy.ids])assert.ok(!selected.stdout.includes(id));
  assert.deepEqual(report(parse(run(base,a.id))[2]),alpha,'fresh stdio process reads same records');
  const census=run(base,a.id,[hello,initialized,list,req(3)],'--organization-census');
  assert.deepEqual(parse(census)[1].result.tools.map(t=>t.name),['organization_census']);
  assert.equal(parse(census)[2].error.code,-32602,'old explicit census grant cannot add operations');
  for(const [i,p] of files.entries())assert.deepEqual(fs.readFileSync(p),before[i]);
  assert.deepEqual(fs.readFileSync(aw.path),aw.bytes);
  assert.equal(fs.existsSync(path.join(aw.dir,'harness.lock')),false,'MCP opened no runtime');
  const db=new DatabaseSync(aw.file,{readOnly:true});
  try{
    assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(aw.pending).status,'approval');
    for(const id of [aw.approved,aw.queued])assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(id).status,'queued');
  }finally{db.close();}
  for(const foreign of [b.id,'legacy','../world']){
    const denied=run(base,foreign);
    assert.notEqual(denied.status,0);assert.equal(denied.stdout,'');
    assert.doesNotMatch(denied.stderr,/ALPHA|BETA|LEGACY|harness\.db/);
  }
  registry.select(b.id);
  assert.deepEqual(report(parse(run(base,b.id))[2]),simple(2));
  assert.deepEqual(fs.readFileSync(aw.file),before[0]);
  assert.deepEqual(fs.readFileSync(bw.file),before[1]);
});

function live(t,base,id){
  const proc=spawn(process.execPath,[SCRIPT,MODE,base,id],{stdio:['pipe','pipe','pipe']});
  const ended=once(proc,'close');
  t.after(async()=>{proc.stdin.end();proc.kill();await ended;});
  const reader=readline.createInterface({input:proc.stdout})[Symbol.asyncIterator]();
  const send=x=>proc.stdin.write(JSON.stringify(x)+'\n');
  const receive=async()=>{const {done,value}=await reader.next();assert.equal(done,false);return JSON.parse(value);};
  return {send,receive,async close(){proc.stdin.end();assert.equal((await ended)[0],0);}};
}

test('operations scope permanently expires on reselect and DB identity replacement', {timeout:18000},async t=>{
  const {base,registry,a,b,aw,bw}=await setup();
  let connection=live(t,base,a.id);
  connection.send(hello);await connection.receive();connection.send(initialized);connection.send(req(2));
  assert.deepEqual(report(await connection.receive()),alpha);
  registry.select(b.id);registry.select(a.id);
  connection.send(req(3));assert.equal((await connection.receive()).error.code,-32603);
  connection.send(req(4));assert.equal((await connection.receive()).error.code,-32603);
  await connection.close();
  connection=live(t,base,a.id);
  connection.send(hello);await connection.receive();connection.send(initialized);connection.send(req(2));
  assert.deepEqual(report(await connection.receive()),alpha);
  fs.renameSync(aw.file,aw.file+'.kept');fs.copyFileSync(bw.file,aw.file);
  connection.send(req(3));assert.equal((await connection.receive()).error.code,-32603);
  fs.unlinkSync(aw.file);fs.renameSync(aw.file+'.kept',aw.file);
  connection.send(req(4));assert.equal((await connection.receive()).error.code,-32603);
  await connection.close();
});

test('malformed or corrupt state, unknown status and orphan references fail closed, without private data in the response', {timeout:18000},async t=>{
  const {base,a,aw,aRoot,registry}=await setup();
  const c=live(t,base,a.id);
  c.send(hello);await c.receive();c.send(initialized);c.send(req(2));assert.deepEqual(report(await c.receive()),alpha);
  sqlEdit(aw.file,db=>db.prepare('UPDATE tasks SET status=? WHERE id=?').run('ALPHA private invalid state',aw.queued));
  c.send(req(3));const bad=await c.receive();assert.equal(bad.error.code,-32603);assert.doesNotMatch(JSON.stringify(bad),/ALPHA|harness\.db|private invalid state/);
  sqlEdit(aw.file,db=>db.prepare('UPDATE tasks SET status=? WHERE id=?').run('queued',aw.queued));
  c.send(req(4));assert.equal((await c.receive()).error.code,-32603,'failure revokes this explicit grant even if repaired');
  await c.close();assert.deepEqual(report(parse(run(base,a.id))[2]),alpha);
  // These are intentionally corrupt test-only DB rows, not app commands.
  sqlEdit(aw.file,db=>db.prepare("UPDATE approvals SET status='ALPHA secret approval' WHERE task_id=?").run(aw.pending));
  assert.equal(parse(run(base,a.id)).at(-1).error.code,-32603);
  sqlEdit(aw.file,db=>db.prepare("UPDATE approvals SET status='pending' WHERE task_id=?").run(aw.pending));
  const prev=sqlEdit(aw.file,db=>{
    const row=db.prepare('SELECT project_id FROM tasks WHERE id=?').get(aw.queued);
    db.exec('PRAGMA foreign_keys=OFF');
    db.prepare('UPDATE tasks SET project_id=? WHERE id=?').run('missing-project',aw.queued);return row.project_id;
  });
  assert.equal(parse(run(base,a.id)).at(-1).error.code,-32603);
  sqlEdit(aw.file,db=>db.prepare('UPDATE tasks SET project_id=? WHERE id=?').run(prev,aw.queued));
  assert.deepEqual(report(parse(run(base,a.id))[2]),alpha);
  fs.renameSync(aw.file,aw.file+'.kept');fs.writeFileSync(aw.file,'ALPHA not a database');
  const corrupt=run(base,a.id);assert.equal(parse(corrupt).at(-1).error.code,-32603);
  assert.doesNotMatch(corrupt.stdout+corrupt.stderr,/ALPHA|not a database|harness\.db/);
  assert.equal(fs.readFileSync(aw.file,'utf8'),'ALPHA not a database');assert.equal(fs.existsSync(path.join(aRoot,'mall.db')),false);
  const empty=registry.create({name:'Empty fixture'});registry.select(empty.id);
  assert.notEqual(run(base,empty.id).status,0);
  assert.equal(fs.existsSync(path.join(registry.profileFor(empty.id),'harness')),false);
});
test('original-world operations ignore a selected child world and preserve its actual records',()=>{
  const base=path.join(tempDir('organization-operations-legacy-'),'profile');
  const worlds=new Multiverse(base),child=worlds.create('Child');worlds.switch(child.id);worlds.close();
  const original=queuedWorld(base,1,'ORIGINAL'),other=queuedWorld(path.join(base,'.multiverse',child.id),3,'CHILD');
  const before=fs.readFileSync(other.file),saved=fs.readFileSync(path.join(base,'.multiverse','catalogue.json'));
  assert.deepEqual(report(parse(run(base,'legacy'))[2]),simple(1));
  assert.deepEqual(fs.readFileSync(other.file),before);
  assert.deepEqual(fs.readFileSync(path.join(base,'.multiverse','catalogue.json')),saved);
  assert.equal(fs.existsSync(path.join(base,'.enterprise')),false);
});
test('operations grant rejects missing or linked storage, incompatible schema and a view masquerading as a store',t=>{
  const base=path.join(tempDir('organization-operations-hostile-'),'profile');
  const registry=new OrganizationRegistry(base),org=registry.create({name:'Hostile fixture'});
  registry.select(org.id);
  const {file}=queuedWorld(registry.profileFor(org.id),1,'HIDDEN');
  for(const p of ['relative-profile',path.join(base,'missing')]){
    const result=run(p,org.id);assert.notEqual(result.status,0);assert.equal(result.stdout,'');
  }
  assert.equal(fs.existsSync(path.join(base,'missing')),false);
  assert.notEqual(spawnSync(process.execPath,[SCRIPT,MODE,base,org.id,'extra'],{encoding:'utf8'}).status,0);
  const link=file+'.hardlink';
  let linked=false;
  try{fs.linkSync(file,link);linked=true;}
  catch(e){if(!['EPERM','EACCES','ENOSYS','EXDEV','ENOTSUP'].includes(e.code))throw e;t.diagnostic('Host unavailable for hardlink fixture; existing shared scope test also covers it.');}
  if(linked){
    const result=run(base,org.id);assert.notEqual(result.status,0);assert.equal(result.stdout,'');
    fs.unlinkSync(link);
  }
  const version=sqlEdit(file,db=>{
    const v=db.prepare('PRAGMA user_version').get().user_version;
    db.exec('PRAGMA user_version=1');return v;
  });
  assert.equal(parse(run(base,org.id)).at(-1).error.code,-32603);
  assert.equal(sqlEdit(file,db=>db.prepare('PRAGMA user_version').get().user_version),1,'never migrate incompatible data');
  sqlEdit(file,db=>db.exec('PRAGMA user_version='+version));
  assert.deepEqual(report(parse(run(base,org.id))[2]),simple(1));
  sqlEdit(file,db=>db.exec("DROP TABLE workflow_steps; CREATE VIEW workflow_steps AS SELECT 'HIDDEN' AS status"));
  const forged=run(base,org.id);assert.equal(parse(forged).at(-1).error.code,-32603);
  assert.doesNotMatch(forged.stdout+forged.stderr,/HIDDEN|workflow_steps|harness\.db/);
});
