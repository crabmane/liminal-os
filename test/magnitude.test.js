'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const providers = require('../src/harness/providers');
const { desktopProvider } = require('../src/harness/desktop');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = { kind: 'magnitude', model: 'fixture:gguf:q4' };

test('Magnitude is fixed, opt-in, local and not a Relay Tower provider', () => {
  assert.deepEqual(desktopProvider(config), config);
  assert.match(providers.label(config), /magnitude/);
  assert.throws(() => providers.validate({...config, endpoint:'https://example.com'}), /takes no/);
  assert.throws(() => providers.validate({...config, remote:true}), /takes no/);
  assert.throws(() => providers.validate({...config, keyEnv:'OPENAI_API_KEY'}), /takes no/);
  assert.throws(() => providers.validate({...config, model:'https://example.com'}), /model ID/);
  assert.throws(() => providers.validate({kind:'worker',provider:config}), /worker runs/i);
});

test('Magnitude talks only to the documented loopback API (synthetic protocol fixture)', async t => {
  const seen = [];
  let mode = 'success';
  const server = http.createServer(async (req,res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    seen.push({path:req.url,auth:req.headers.authorization,body:JSON.parse(raw)});
    if (mode === 'redirect') { res.writeHead(302,{location:'http://127.0.0.1:10100/forbidden'}); res.end(); return; }
    if (mode === 'error') { res.writeHead(401); res.end(JSON.stringify({error:'fixture-key'})); return; }
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({model:config.model,choices:[{message:{role:'assistant',content:'Protocol receipt'}}],usage:{prompt_tokens:9,completion_tokens:2}}));
  });
  await new Promise((resolve,reject) => {server.once('error',reject);server.listen(10100,'127.0.0.1',resolve);});
  t.after(() => {server.closeAllConnections(); server.close();});
  const request = {messages:[{role:'system',content:'Advisory'},{role:'user',content:'Fixture'}],tools:[],timeoutMs:3000,env:{}};
  let reply = await providers.chat(config,request);
  assert.equal(reply.text,'Protocol receipt');
  assert.deepEqual(reply.usage,{input:9,output:2,estimated:false});
  assert.equal(seen[0].path,'/inference/v1/chat/completions');
  assert.equal(seen[0].auth,undefined);
  assert.deepEqual(seen[0].body,{model:config.model,stream:false,tools:[],messages:request.messages});
  reply = await providers.chat(config,{...request,env:{MAGNITUDE_API_KEY:'fixture-key',OPENAI_API_KEY:'never-send'}});
  assert.equal(seen[1].auth,'Bearer fixture-key');
  mode = 'error';
  await assert.rejects(providers.chat(config,{...request,env:{MAGNITUDE_API_KEY:'fixture-key'}}), e => /401/.test(e.message) && !e.message.includes('fixture-key'));
  mode = 'redirect';
  // A redirect is an answer, not a server that is away, and it is never followed.
  await assert.rejects(providers.chat(config,request), e => /answered with a redirect \(HTTP 302\) and was not followed/.test(e.message) && e.unreachable !== true);
  assert.equal(seen.length,4);
  await assert.rejects(providers.chat({...config,endpoint:'http://example.com'},request), /takes no/);
  assert.equal(seen.length,4);
  mode = 'success';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'liminal-magnitude-'));
  const harness = new Harness(dir);
  const runner = new Runner(harness,{callOptions:{env:{}}});
  t.after(() => {runner.close();harness.close();fs.rmSync(dir,{recursive:true,force:true});});
  const project = harness.createProject({ name:'Fixture project' });
  const agent = harness.createAgent({ name:'Magnitude fixture', profession:'Engineer', provider:config });
  runner.start();
  const task = harness.createTask({ projectId:project.id, agentId:agent.id, title:'Fixture task', goal:'Return a receipt' });
  await runner.idle();
  assert.equal(harness.task(task.id).status,'done');
  assert.equal(harness.task(task.id).result,'Protocol receipt');
  assert.equal(harness.task(task.id).usage.tokensIn,9);
  assert.equal(harness.task(task.id).usage.tokensOut,2);
  assert.equal(seen.at(-1).path,'/inference/v1/chat/completions');
  assert.equal(harness.events.list({taskId:task.id,limit:100}).find(e=>e.type==='step.model').data.provider,'magnitude');
});
