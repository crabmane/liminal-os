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
const { removeLater } = require('./tempdir');

test('optional separate observer sees counts only, never task content or control routes', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-observer-'));
  removeLater(dir);
  const h = new Harness(dir);
  const agent = h.createAgent({ name:'Fixture', profession:'Engineer', provider:{kind:'scripted',script:[{say:'Synthetic result'}]} });
  const project = h.createProject({name:'Fixture'});
  const task = h.createTask({agentId:agent.id,projectId:project.id,title:'Private title',goal:'Private goal'});
  h.close();
  const child = spawn(process.execPath,[path.resolve(__dirname,'../src/harness/cli.js'),'serve','--dir',dir,'--port','0','--observer-port','0'],{stdio:['ignore','pipe','pipe']});
  let output='',errors='';
  child.stdout.setEncoding('utf8').on('data',s=>{output+=s;});
  child.stderr.setEncoding('utf8').on('data',s=>{errors+=s;});
  const exited=once(child,'exit');
  t.after(async()=>{if(child.exitCode===null && child.signalCode===null){child.kill();await exited;}});
  let observer,control;
  for(let i=0;i<100;i++){
    observer=/Read-only CORE observer on http:\/\/127\.0\.0\.1:(\d+)\//.exec(output);
    control=/Harness API on http:\/\/127\.0\.0\.1:(\d+)\//.exec(output);
    if(observer&&control) break;
    if(child.exitCode!==null) break;
    await delay(100);
  }
  assert.ok(observer&&control,errors || output);
  assert.notEqual(observer[1],control[1]);
  const obs=fs.readFileSync(path.join(dir,'observer-token'),'utf8').trim();
  const full=fs.readFileSync(path.join(dir,'harness-token'),'utf8').trim();
  assert.notEqual(obs,full);
  assert.ok(!output.includes(obs)&&!output.includes(full));
  if(process.platform!=='win32') assert.equal(fs.statSync(path.join(dir,'observer-token')).mode&0o077,0);
  const call=(port,route,token,method='GET',headers={})=>fetch('http://127.0.0.1:'+port+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...headers},signal:AbortSignal.timeout(5000)});
  assert.equal((await call(observer[1],'/v1/core-summary',null)).status,401);
  assert.equal((await call(observer[1],'/v1/core-summary',full)).status,401);
  assert.equal((await call(control[1],'/v1/core-summary',obs)).status,401);
  assert.equal((await call(observer[1],'/v1/core-summary',obs,'GET',{origin:'https://example.com'})).status,403);
  assert.equal((await call(observer[1],'/v1/state',obs)).status,404);
  assert.equal((await call(observer[1],'/v1/task-trace/'+task.id,obs)).status,404);
  assert.equal((await call(observer[1],'/v1/stop',obs,'POST')).status,404);
  let report;
  for(let i=0;i<50;i++){
    const res=await call(observer[1],'/v1/core-summary',obs);
    assert.equal(res.status,200);
    report=await res.json();
    if(report.tasks.done===1) break;
    await delay(100);
  }
  assert.deepEqual(report,{version:1,operation:'core_summary',edition:'electron',available:true,
    dispatch_paused:false,tasks:{queued:0,running:0,waiting:0,done:1,failed:0,cancelled:0,other:0}});
  assert.ok(!JSON.stringify(report).includes(task.id));
});

test('observer flag is refused outside serve and invalid ports fail before starting', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-observer-invalid-'));
  removeLater(dir);
  await assert.rejects(main(['status','--observer-port','0','--dir',dir]),/only with serve/);
  await assert.rejects(main(['serve','--observer-port','65536','--dir',dir]),/between 0 and 65535/);
  await assert.rejects(main(['serve','--observer-port','12345','--port','12345','--dir',dir]),/separate observer port/);
  assert.ok(!fs.existsSync(path.join(dir,'observer-token')));
});

test('ordinary serve does not create an observer token or announce a listener', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-observer-default-'));
  removeLater(dir);
  const child=spawn(process.execPath,[path.resolve(__dirname,'../src/harness/cli.js'),'serve','--port','0','--dir',dir],{stdio:['ignore','pipe','pipe']});
  let log='';
  child.stdout.setEncoding('utf8').on('data',s=>{log+=s;});
  const exited=once(child,'exit');
  t.after(async()=>{if(child.exitCode===null && child.signalCode===null){child.kill();await exited;}});
  for(let i=0;i<100&&!log.includes('Harness API on');i++){
    if(child.exitCode!==null) break;
    await delay(100);
  }
  assert.match(log,/Harness API on/);
  assert.doesNotMatch(log,/CORE observer/);
  assert.ok(!fs.existsSync(path.join(dir,'observer-token')));
});
