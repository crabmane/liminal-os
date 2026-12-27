'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {Readable,PassThrough}=require('node:stream');
const {createKickSubscriptions,EVENT,VERSION,METHOD,USER_SCOPE,LIMITS}=require('../src/core/kick-subscriptions');
const AT=Date.parse('2026-12-25T09:00:00Z');
const TOKEN='inert-test-token+slash/abcdefghijklmnopqrstuvwxyz';
const OTHER='another-inert-token-abcdefghijklmnopqrstuvwxyz';
const ID='01JXXXXXXXXXXXXXXXXXXXXXXX',OTHER_ID='01JYYYYYYYYYYYYYYYYYYYYYYY';
const relay={authorized:true,ownerId:'local-owner',routeId:'relay-1',clientId:'synthetic-client',appId:'synthetic-app',broadcasterId:42,channelSlug:'chosen-channel',sessionId:'local-session'};
const config={enabled:true,relay};
const attestation=(extra={})=>({data:{active:true,client_id:relay.clientId,token_type:'app',scope:'',exp:Math.floor(AT/1000)+3600,...extra},message:'OK'});
const row=(extra={})=>({id:ID,app_id:relay.appId,broadcaster_user_id:42,event:EVENT,method:METHOD,version:VERSION,created_at:'inert',updated_at:'inert',...extra});
const listing=(rows=[])=>({data:rows,message:'OK'});
const created=(extra={})=>({data:[{name:EVENT,version:VERSION,subscription_id:ID,...extra}],message:'OK'});
const response=(data,status=200,headers=null)=>({status,bytes:data===undefined?Buffer.alloc(0):Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data)),headers});
function fixture(plans){
  const calls=[],requests=[];let index=0;
  function request(options,callback){
    const req=new EventEmitter();requests.push(req);
    req.destroyed=false;req.destroy=()=>{req.destroyed=true;req.emit('close');};
    req.end=body=>{
      calls.push({options,body:body?Buffer.from(body):null});
      const plan=plans[index++];
      assert.ok(plan,'Unexpected request: '+options.method+' '+options.path);
      if(plan.hold){plan.deliver=()=>deliver(plan.response);return;}
      if(plan.onSend)plan.onSend();
      deliver(plan);
      function deliver(p){
        queueMicrotask(()=>{
          if(req.destroyed)return;
          if(p.error){req.emit('error',Error('synthetic error with '+TOKEN));return;}
          const bytes=p.bytes??Buffer.alloc(0);
          const res=p.stream??Readable.from(bytes.length?[bytes.subarray(0,9),bytes.subarray(9)]:[]);
          res.statusCode=p.status;
          res.rawHeaders=p.headers??(p.status===204?['Content-Length','0']:['Content-Type','application/json','Content-Length',String(bytes.length)]);
          callback(res);
        });
      }
    };
    return req;
  }
  return {calls,requests,request};
}
function manager(f,overrides={}){return createKickSubscriptions(config,{request:f.request,now:()=>AT,...overrides});}
const out={status:'verified',subscriptionId:ID,broadcasterId:42,event:EVENT,version:VERSION,method:METHOD};
const methods=f=>f.calls.map(c=>[c.options.hostname,c.options.method,c.options.path]);
const createPlans=()=>[response(attestation()),response(listing()),response(created()),response(listing([row()]))];
test('disabled and unauthorized config inert; getter, malformed token or reflected config refused',async()=>{
  const f=fixture([]),d=createKickSubscriptions(undefined,{request:f.request});
  assert.equal((await d.create(TOKEN)).status,'refused');d.stop();assert.equal(d.status().stopped,true);
  for(const r of [{...relay,authorized:false},{...relay,broadcasterId:'42'},{...relay,ownerId:'bad value'},{...relay,routeId:'../../url'},{...relay,publicUrl:'https://example.invalid'}])
    assert.throws(()=>createKickSubscriptions({enabled:true,relay:r},{request:f.request}));
  let called=0;assert.throws(()=>createKickSubscriptions({get enabled(){called++;return true;}},{request:f.request}));assert.equal(called,0);
  const m=manager(f);assert.equal((await m.create('bad')).status,'refused');
  const reflected=createKickSubscriptions({enabled:true,relay:{...relay,clientId:'synthetic-reflection-token-abcdefghijklmnopqrstuvwxyz'}},{request:f.request});
  assert.equal((await reflected.create('synthetic-reflection-token-abcdefghijklmnopqrstuvwxyz')).reason,'credential-reflection');
  assert.equal(f.calls.length,0);m.stop();
});
test('official app token introspection and exact GET→single POST→GET verification, owner projection only',async()=>{
  const f=fixture(createPlans()),m=manager(f);
  assert.deepEqual(await m.create(TOKEN),out);
  assert.deepEqual(methods(f),[
    ['id.kick.com','POST','/oauth/token/introspect'],
    ['api.kick.com','GET','/public/v1/events/subscriptions?broadcaster_user_id=42'],
    ['api.kick.com','POST','/public/v1/events/subscriptions'],
    ['api.kick.com','GET','/public/v1/events/subscriptions?broadcaster_user_id=42']]);
  for(const c of f.calls){assert.equal(c.options.protocol,'https:');assert.equal(c.options.port,443);assert.equal(c.options.rejectUnauthorized,true);assert.equal(c.options.agent,false);assert.equal(c.options.minVersion,'TLSv1.2');assert.equal(c.options.headers.Authorization,'Bearer '+TOKEN);assert.equal(c.options.headers['Accept-Encoding'],'identity');}
  assert.deepEqual(JSON.parse(f.calls[2].body),{broadcaster_user_id:42,events:[{name:EVENT,version:VERSION}],method:METHOD});
  assert.equal(f.calls[2].options.headers['Content-Length'],String(f.calls[2].body.length));assert.ok(!f.calls[0].body&&!f.calls[1].body&&!f.calls[3].body);
  assert.doesNotMatch(JSON.stringify(m.status()),/inert|synthetic|token|01JX/);
  assert.equal((await m.create(TOKEN)).reason,'not-ready');assert.equal(f.calls.length,4);
  m.stop();
});
test('user token with minimum scope is refused: Kick ignores selected broadcaster, no mutation; bad client/expiry also fail',async()=>{
  for(const token of [attestation({token_type:'user',scope:USER_SCOPE}),attestation({token_type:'user',scope:''}),attestation({client_id:'other-client'}),attestation({active:false}),attestation({exp:Math.floor(AT/1000)}),attestation({token_type:'unknown'})]){
    const f=fixture([response(token)]),m=manager(f);
    const r=await m.create(TOKEN);assert.equal(r.status,'refused');assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.hostname,'id.kick.com');assert.equal(m.status().phase,'ready');m.stop();
  }
});
test('existing/foreign/malformed/duplicate scoped lists refuse before POST, no reflected response data',async()=>{
  for(const entries of [[row()],[row({version:2})],[row({app_id:'foreign'})],[row({broadcaster_user_id:43})],[row({id:'bad'})],[row({event:'other.event'}),row({event:'other.event'})],Array.from({length:LIMITS.rows+1},(_,i)=>row({id:'01J'+String(i).padStart(23,'0')}))]){
    const f=fixture([response(attestation()),response(listing(entries))]),m=manager(f);
    assert.equal((await m.create(TOKEN)).status,'refused');assert.equal(f.calls.length,2);m.stop();
  }
  for(const body of [attestation({scope:TOKEN}),{...attestation(),extra:encodeURIComponent(TOKEN)},{...attestation(),extra:[...TOKEN].map(c=>'%'+c.charCodeAt(0).toString(16)).join('')}]){
    const f=fixture([response(body)]),m=manager(f);assert.equal((await m.create(TOKEN)).status,'refused');assert.equal(f.calls.length,1);
    assert.doesNotMatch(JSON.stringify(m.status()),/inert-test-token/);m.stop();
  }
});
test('create response outcome uncertain or pending is not retried; explicit same-token read-only reconciliation',async()=>{
  for(const plan of [response(created({error:'provider declined'})),response(created({subscription_id:'bad'})),response(undefined,500),{error:true},response(Buffer.from('{"data":[{"name":"chat.message.sent","version":1,"subscription_id":"'+ID+'","subscription_id":"'+OTHER_ID+'"}]}'))]){
    const f=fixture([response(attestation()),response(listing()),plan]),m=manager(f);
    assert.equal((await m.create(TOKEN)).status,'uncertain');assert.equal(m.status().phase,'uncertain-create');assert.equal((await m.create(TOKEN)).status,'refused');assert.equal((await m.remove(TOKEN,ID)).status,'refused');assert.equal(f.calls.length,3);m.stop();
  }
  const f=fixture([response(attestation()),response(listing()),response(created()),response(listing()),response(attestation()),response(listing([row()]))]),m=manager(f);
  assert.deepEqual(await m.create(TOKEN),{status:'pending',reason:'scope-not-yet-verified'});assert.equal(m.status().phase,'pending-verification');
  assert.equal((await m.create(TOKEN)).status,'refused');assert.equal((await m.verifyPending(OTHER)).reason,'different-token');assert.equal((await m.remove(TOKEN,ID)).status,'refused');assert.equal(f.calls.length,4);
  assert.deepEqual(await m.verifyPending(TOKEN),out);assert.equal(f.calls.filter(c=>c.options.hostname==='api.kick.com'&&c.options.method==='POST').length,1);m.stop();
});
test('delete requires exact verified own ID, same token and fresh scope; sole query ID, 204 only',async()=>{
  const f=fixture([...createPlans(),response(attestation()),response(listing([row()])),response(undefined,204)]),m=manager(f);
  await m.create(TOKEN);
  assert.equal((await m.remove(TOKEN,OTHER_ID)).reason,'not-verified-owned-id');
  assert.equal((await m.remove(OTHER,ID)).reason,'different-token');assert.equal(f.calls.length,4);
  assert.deepEqual(await m.remove(TOKEN,ID),{...out,status:'deleted'});
  assert.deepEqual(methods(f).at(-1),['api.kick.com','DELETE','/public/v1/events/subscriptions?id='+ID]);assert.equal(f.calls.at(-1).body,null);
  assert.equal(m.status().phase,'deleted');assert.equal((await m.remove(TOKEN,ID)).status,'refused');assert.equal(f.calls.length,7);m.stop();
  const foreign=fixture([...createPlans(),response(attestation()),response(listing([row({id:OTHER_ID})]))]),q=manager(foreign);
  await q.create(TOKEN);assert.equal((await q.remove(TOKEN,ID)).reason,'scope-not-verified');assert.equal(q.status().phase,'pending-verification');assert.ok(!foreign.calls.some(c=>c.options.method==='DELETE'));q.stop();
  const error=fixture([...createPlans(),response(attestation()),response(listing([row()])),response(undefined,500)]),e=manager(error);
  await e.create(TOKEN);assert.equal((await e.remove(TOKEN,ID)).status,'uncertain');assert.equal(e.status().phase,'uncertain-delete');assert.equal((await e.remove(TOKEN,ID)).status,'refused');assert.equal(error.calls.filter(c=>c.options.method==='DELETE').length,1);e.stop();
});
test('fixed HTTPS response bounds, duplicate metadata, invalid JSON/UTF8/redirect/compression and clock fail closed',async()=>{
  for(const p of [
    response(attestation(),302,['Location','https://example.invalid/']),
    response(attestation(),200,['Content-Type','application/json','Content-Encoding','gzip']),
    response(attestation(),200,['Content-Type','application/json','Content-Length','1','content-length','1']),
    response(attestation(),200,['Content-Type','application/json','Content-Length',String(LIMITS.responseBytes+1)]),
    response(Buffer.alloc(LIMITS.responseBytes+1),200,['Content-Type','application/json','Transfer-Encoding','chunked']),
    response(Buffer.from([0xff])),response(Buffer.from('{"data":{"active":true,"active":true}}')),
    response(attestation(),200,['Content-Type','text/html']),
    response(attestation(),200,['Content-Type','application/json','Content-Length','1']),
    {status:200,headers:['Content-Type','application/json','Transfer-Encoding','chunked'],stream:Readable.from(Array.from({length:LIMITS.chunks+1},()=>Buffer.from('a')))}
  ]){
    const f=fixture([p]),m=manager(f);assert.equal((await m.create(TOKEN)).status,'refused');assert.equal(f.calls.length,1);m.stop();
  }
  let at=AT;const f=fixture([{...response(attestation()),onSend(){at=AT-1;}}]),m=manager(f,{now:()=>at});
  assert.equal((await m.create(TOKEN)).status,'refused');assert.equal(f.calls.length,1);m.stop();
});
test('absolute deadline, stop in flight, no second POST after ambiguous transmission',async()=>{
  const held={hold:true,response:response(created())},f=fixture([response(attestation()),response(listing()),held]),m=manager(f,{timeoutMs:100});
  const result=await m.create(TOKEN);assert.equal(result.status,'uncertain');assert.equal(f.calls.length,3);assert.equal(f.requests.at(-1).destroyed,true);assert.equal((await m.create(TOKEN)).status,'refused');m.stop();
  const held2={hold:true,response:response(created())},q=fixture([response(attestation()),response(listing()),held2]),r=manager(q);
  const pending=r.create(TOKEN);
  while(q.calls.length<3)await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await r.create(TOKEN)).status,'refused');r.stop();assert.equal((await pending).status,'uncertain');
  held2.deliver();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(q.calls.length,3);assert.equal(r.status().stopped,true);assert.equal((await r.remove(TOKEN,ID)).status,'refused');
});

test('single monotonic deadline covers all rounds; token expiry and reflected subscription ID fail closed',async()=>{
  let tick=0;const p=fixture([{...response(attestation()),onSend(){tick=3000;}},{...response(listing()),onSend(){tick=6000;}},{...response(created()),onSend(){tick=9000;}}]),m=manager(p,{monotonic:()=>tick});
  assert.equal((await m.create(TOKEN)).status,'uncertain');assert.equal(p.calls.length,3);assert.equal(m.status().phase,'uncertain-create');m.stop();
  let at=AT;const f=fixture([response(attestation({exp:Math.floor(AT/1000)+1})),{...response(listing()),onSend(){at=AT+1000;}}]),r=manager(f,{now:()=>at});
  assert.equal((await r.create(TOKEN)).status,'refused');assert.equal(f.calls.length,2);assert.equal(r.status().phase,'ready');r.stop();
  const reflected=fixture([response(attestation()),response(listing()),response(created())]),q=manager(reflected);
  assert.equal((await q.create(ID)).status,'uncertain');assert.equal(reflected.calls.length,3);assert.equal((await q.remove(ID,ID)).status,'refused');q.stop();
});
