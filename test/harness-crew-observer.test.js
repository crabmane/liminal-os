'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { Harness } = require('../src/harness');
const { main } = require('../src/harness/cli');
const { crewObserverScope } = require('../src/harness/api');
const { removeLater } = require('./tempdir');

test('one explicitly chosen UUID, distinct scope, actual per-agent counts and no control', async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-crew-observer-'));
  removeLater(dir);
  const h=new Harness(dir);
  const a=h.createAgent({name:'Ada',provider:{kind:'scripted',script:[{say:'Synthetic Ada'}]}});
  const b=h.createAgent({name:'Bea',provider:{kind:'scripted',script:[{say:'Synthetic Bea'}]}});
  const p=h.createProject({name:'Fixture'});
  for(let i=0;i<3;i++) h.createTask({agentId:i===0?a.id:b.id,projectId:p.id,title:'Private '+i,goal:'Private goal'});
  const scope=crewObserverScope(h,a.id).routes[0];
  assert.equal(scope.run().tasks.queued,1);
  assert.throws(()=>crewObserverScope(h,'Ada'),/UUID/);
  assert.throws(()=>crewObserverScope(h,'00000000-0000-0000-0000-000000000000'),/active/);
  h.close();
  const child=spawn(process.execPath,[path.resolve(__dirname,'../src/harness/cli.js'),'serve','--dir',dir,'--port','0','--observer-port','0','--crew-observer-port','0','--crew-observer-agent',a.id],{stdio:['ignore','pipe','pipe']});
  let log='',err='';
  child.stdout.setEncoding('utf8').on('data',x=>log+=x);
  child.stderr.setEncoding('utf8').on('data',x=>err+=x);
  const exited=once(child,'exit');
  t.after(async()=>{if(child.exitCode===null && child.signalCode===null){child.kill();await exited;}});
  let crew,aggregate,control;
  for(let i=0;i<100;i++){
    crew=/Read-only crew observer on http:\/\/127\.0\.0\.1:(\d+)\//.exec(log);
    aggregate=/Read-only CORE observer on http:\/\/127\.0\.0\.1:(\d+)\//.exec(log);
    control=/Harness API on http:\/\/127\.0\.0\.1:(\d+)\//.exec(log);
    if(crew&&aggregate&&control) break;
    if(child.exitCode!==null) break;
    await delay(100);
  }
  assert.ok(crew&&aggregate&&control,err||log);
  const getToken=name=>fs.readFileSync(path.join(dir,name),'utf8').trim();
  const token=getToken('crew-observer-token-'+a.id+'-v0'), obs=getToken('observer-token'), full=getToken('harness-token');
  assert.equal(new Set([token,obs,full]).size,3);
  assert.ok(!log.includes(token)&&!log.includes(obs)&&!log.includes(full));
  if(process.platform!=='win32') assert.equal(fs.statSync(path.join(dir,'crew-observer-token-'+a.id+'-v0')).mode&0o077,0);
  assert.ok(!fs.existsSync(path.join(dir,'crew-observer-token-'+b.id+'-v0')));
  const call=(port,route,secret,method='GET',headers={})=>fetch('http://127.0.0.1:'+port+route,{method,headers:{...(secret?{authorization:'Bearer '+secret}:{}),...headers},signal:AbortSignal.timeout(5000)});
  for(const wrong of [null,obs,full]) assert.equal((await call(crew[1],'/v1/crew-summary',wrong)).status,401);
  assert.equal((await call(control[1],'/v1/state',token)).status,401);
  assert.equal((await call(aggregate[1],'/v1/core-summary',token)).status,401);
  assert.equal((await call(crew[1],'/v1/crew-summary',token,'GET',{origin:'https://example.com'})).status,403);
  for(const route of ['/v1/core-summary','/v1/state','/v1/crew-summary/'+b.id,'/v1/agents/'+a.id]) assert.equal((await call(crew[1],route,token)).status,404);
  assert.equal((await call(crew[1],'/v1/stop',token,'POST')).status,404);
  assert.equal((await call(aggregate[1],'/v1/crew-summary',obs)).status,404);
  let report;
  for(let i=0;i<50;i++){
    const res=await call(crew[1],'/v1/crew-summary?agent='+b.id,token);
    assert.equal(res.status,200);
    report=await res.json();
    if(report.tasks.done===1) break;
    await delay(100);
  }
  assert.deepEqual(report,{version:1,operation:'crew_summary',edition:'electron',agent_id:a.id,available:true,tasks:{queued:0,running:0,waiting:0,done:1,failed:0,cancelled:0,other:0}});
  assert.ok(!JSON.stringify(report).includes(b.id));
});
test('crew listener options require explicit matching scope and distinct ports',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-crew-observer-invalid-'));
  removeLater(dir);
  const id='00000000-0000-0000-0000-000000000000';
  await assert.rejects(main(['status','--crew-observer-port','0','--crew-observer-agent',id,'--dir',dir]),/only with serve/);
  await assert.rejects(main(['serve','--crew-observer-port','0','--dir',dir]),/Provide both/);
  await assert.rejects(main(['serve','--crew-observer-port','65536','--crew-observer-agent',id,'--dir',dir]),/between 0 and 65535/);
  await assert.rejects(main(['serve','--crew-observer-port','12000','--observer-port','12000','--crew-observer-agent',id,'--dir',dir]),/separate observer ports/);
  await assert.rejects(main(['serve','--crew-observer-port','0','--crew-observer-agent',id,'--dir',dir]),/active agent/);
  assert.ok(!fs.existsSync(path.join(dir,'crew-observer-token-'+id+'-v0')));
});

test('dismissal invalidates the observer permanently across rehire',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-crew-observer-hr-'));
  removeLater(dir);
  const h=new Harness(dir);
  try {
    const provider={kind:'scripted',script:[{say:'Synthetic'}]};
    const lead=h.createAgent({name:'Lead',provider});
    const agent=h.hr.hire({leadId:lead.id,name:'Staff',profession:'Engineer'},()=>provider);
    const before=crewObserverScope(h,agent.id);
    assert.equal(before.routes[0].run().available,true);
    h.hr.fire(h.hr.review(agent.id));
    assert.equal(before.routes[0].run().available,false);
    assert.equal(before.routes[0].run().tasks,null);
    assert.throws(()=>crewObserverScope(h,agent.id),/active/);
    h.hr.rehire(agent.id,h.agent(agent.id).employmentVersion);
    assert.equal(before.routes[0].run().available,false);
    const after=crewObserverScope(h,agent.id);
    assert.notEqual(before.tokenName,after.tokenName);
    assert.equal(after.routes[0].run().available,true);
  } finally { h.close(); }
});
