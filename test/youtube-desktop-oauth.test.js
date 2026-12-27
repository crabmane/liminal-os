'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createHash}=require('node:crypto');
const {createYouTubeDesktopOAuth,AUTH,TOKEN,SCOPE,LIMITS}=require('../src/core/youtube-desktop-oauth');
const ID='123456789012-fixture.apps.googleusercontent.com',SECRET='fictional-local-secret-12345',CODE='4/fixture-code-01234567890',ACCESS='ya29.fixture-local-bearer-12345678',REFRESH='fixture-refresh-12345678';
const config={enabled:true,clientId:ID};
const token={access_token:ACCESS,expires_in:3600,scope:SCOPE,token_type:'Bearer',refresh_token:REFRESH};
const json=(status,data,headers={})=>({status,headers:{'content-type':'application/json',...headers},chunks:[Buffer.from(JSON.stringify(data))]});
const fail=e=>e.message==='YouTube desktop authorization failed or was refused.';
function fixture(responses=[],overrides={},cfg=config){
  let w=1800000000000,e=1000,n=0;const calls=[],accepted=[],requests=[],timers=new Map(),streams=[];
  function request(options,onResponse){
    const req=new EventEmitter();requests.push(req);req.destroyed=false;req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error(ACCESS)));};
    req.end=payload=>{
      calls.push({options,payload});const spec=responses.shift();if(!spec||spec.hold)return;
      queueMicrotask(()=>{
        const res=new EventEmitter();streams.push(res);res.statusCode=spec.status;res.headers=spec.headers;res.destroyed=false;res.destroy=()=>{res.destroyed=true;};onResponse(res);
        for(const chunk of spec.chunks??[]){if(res.destroyed)break;res.emit('data',chunk);}
        if(!res.destroyed)res.emit(spec.abort?'aborted':'end');
      });
    };return req;
  }
  const helper=createYouTubeDesktopOAuth(cfg,{request,wallNow:()=>w,elapsedNow:()=>e,onToken:x=>accepted.push(x),
    setTimer(fn,ms){const k=++n;timers.set(k,{fn,ms});return k;},clearTimer(k){timers.delete(k);},...overrides});
  let url;
  const start=(port=49152)=>{url=new URL(helper.begin(port).authorizationUrl);return url;};
  const callback=(params={},changes={})=>({method:'GET',remoteAddress:'127.0.0.1',host:'127.0.0.1:49152',
    target:'/?'+new URLSearchParams({state:url.searchParams.get('state'),code:CODE,...params}),...changes});
  return {helper,start,callback,calls,accepted,requests,timers,streams,tick(ms,both=true){e+=ms;if(both)w+=ms;},wall:()=>w};
}
test('default disabled, privileged explicit configuration and valid loopback port only',async()=>{
  let calls=0;const off=createYouTubeDesktopOAuth({enabled:false},{request:()=>calls++});
  assert.throws(()=>off.begin(49152),fail);await assert.rejects(off.acceptCallback({}),fail);off.stop();assert.equal(off.status().state,'disabled');assert.equal(calls,0);
  for(const cfg of [{...config,clientId:'bad'},{...config,scope:'write'},{...config,redirectUri:'https://evil.invalid'},{...config,clientSecret:'\n'},{enabled:false,clientId:ID}])assert.throws(()=>fixture([],{},cfg),fail);
  assert.throws(()=>createYouTubeDesktopOAuth(config),fail);
  const f=fixture();for(const port of ['49152',0,80,65536,NaN])assert.throws(()=>f.helper.begin(port),fail);
  assert.equal(f.calls.length,0);assert.equal(f.helper.status().state,'idle');
});
test('actual random S256 challenge and state, official endpoint only, private token receipt',async()=>{
  const f=fixture([json(200,token)]);
  const url=f.start(),p=url.searchParams;assert.equal(url.origin+url.pathname,AUTH);
  assert.equal(p.get('client_id'),ID);assert.equal(p.get('redirect_uri'),'http://127.0.0.1:49152');assert.equal(p.get('scope'),SCOPE);
  assert.equal(p.get('response_type'),'code');assert.equal(p.get('code_challenge_method'),'S256');assert.match(p.get('state'),/^[A-Za-z0-9_-]{43}$/);
  assert.equal(p.has('client_secret'),false);assert.equal(p.has('code_verifier'),false);assert.equal(p.has('access_type'),false);
  assert.equal(f.calls.length,0);assert.throws(()=>f.helper.begin(49152),fail);
  assert.deepEqual(await f.helper.acceptCallback(f.callback({scope:SCOPE,authuser:'0',prompt:'consent',iss:'https://accounts.google.com'})),{status:'authorized'});
  const {options,payload}=f.calls[0],form=new URLSearchParams(payload.toString());
  assert.equal(options.protocol+'//'+options.hostname+options.path,TOKEN);assert.equal(options.port,443);assert.equal(options.method,'POST');
  assert.equal(options.rejectUnauthorized,true);assert.equal(options.agent,false);assert.equal(options.headers['Content-Type'],'application/x-www-form-urlencoded');
  assert.equal(form.get('client_id'),ID);assert.equal(form.get('code'),CODE);assert.equal(form.get('grant_type'),'authorization_code');assert.equal(form.get('redirect_uri'),p.get('redirect_uri'));assert.equal(form.has('client_secret'),false);
  assert.match(form.get('code_verifier'),/^[A-Za-z0-9_-]{64}$/);assert.equal(createHash('sha256').update(form.get('code_verifier'),'ascii').digest('base64url'),p.get('code_challenge'));
  assert.deepEqual(f.accepted,[{accessToken:ACCESS,scopes:[SCOPE],expiresAtMs:f.wall()+3600000}]);assert.deepEqual(f.helper.status(),{state:'authorized'});
  await assert.rejects(f.helper.acceptCallback(f.callback()),fail);assert.equal(f.calls.length,1);assert.equal(f.timers.size,0);
  const g=fixture();const next=g.start();assert.notEqual(next.searchParams.get('state'),p.get('state'));assert.notEqual(next.searchParams.get('code_challenge'),p.get('code_challenge'));g.helper.stop();
});
test('optional privileged registered native secret never in browser URL or status',async()=>{
  const f=fixture([json(200,{...token,refresh_token_expires_in:60})],{},{...config,clientSecret:SECRET});
  const url=f.start();assert.ok(!url.href.includes(SECRET));await f.helper.acceptCallback(f.callback());
  assert.equal(new URLSearchParams(f.calls[0].payload.toString()).get('client_secret'),SECRET);
  assert.ok(!JSON.stringify(f.helper.status()).includes(SECRET));assert.equal(f.accepted[0].refreshToken,undefined);
});
test('optional native secret must not correlate with any browser URL, status or non-secret callback field',async()=>{
  // Actual regression: the old helper returned a client_id containing the
  // complete configured secret to the system-browser coordinator.
  for(const clientSecret of ['123456789012-fixture','apps.googleusercontent.com','www.googleapis.com/auth/youtube.readonly','awaiting-authorization','authorization_code','code_challenge_method']){
    assert.throws(()=>fixture([],{}, {...config,clientSecret}),fail);
  }
  const localSecret='http://127.0.0.1'; // ":" is not a valid configured secret
  assert.throws(()=>fixture([],{}, {...config,clientSecret:localSecret}),fail);
  for(const value of [SECRET,Array.from(SECRET,c=>'%'+c.charCodeAt(0).toString(16)).join(''),Array.from(SECRET,c=>'%25'+c.charCodeAt(0).toString(16)).join('')]){
    const f=fixture([],{}, {...config,clientSecret:SECRET});const url=f.start();
    const target='/?'+new URLSearchParams({state:url.searchParams.get('state'),error:'access_denied'})+'&error_description='+value;
    await assert.rejects(f.helper.acceptCallback(f.callback({}, {target})),fail);
    assert.deepEqual(f.helper.status(),{state:'failed'});assert.equal(f.calls.length,0);assert.deepEqual(f.accepted,[]);
  }
});
test('callback state, host, literal local request path, duplicate keys, reflected code and denial fail closed without exchange',async()=>{
  for(const bad of [
    f=>f.callback({state:'x'.repeat(43)}),f=>f.callback({}, {method:'POST'}),f=>f.callback({}, {remoteAddress:'192.168.0.2'}),
    f=>f.callback({}, {host:'localhost:49152'}),f=>f.callback({}, {host:'127.0.0.1:49153'}),f=>f.callback({}, {target:'https://evil.invalid/?code='+CODE}),
    f=>f.callback({}, {target:'//evil.invalid/?code='+CODE}),f=>f.callback({}, {target:f.callback().target+'&code='+CODE}),
    f=>f.callback({}, {target:f.callback().target+'&%73tate=x'}),f=>f.callback({}, {target:f.callback().target+'#fragment'}),
    f=>f.callback({}, {target:f.callback().target+'&x=%FF'}),f=>f.callback({scope:SCOPE+' write'}),f=>f.callback({iss:'https://evil.invalid'}),f=>f.callback({code:'bad'}),
    f=>f.callback({code:'prefix-'+ID}),f=>f.callback({error:'access_denied'}),f=>f.callback({}, {target:'/?'+new URLSearchParams({code:CODE})})
  ]){const f=fixture();f.start();await assert.rejects(f.helper.acceptCallback(bad(f)),fail);assert.equal(f.calls.length,0);assert.deepEqual(f.accepted,[]);}
  const f=fixture();const url=f.start();await assert.rejects(f.helper.acceptCallback(f.callback({}, {target:'/?'+new URLSearchParams({state:url.searchParams.get('state'),error:'access_denied',error_description:SECRET})})),fail);
  assert.equal(f.helper.status().state,'denied');assert.equal(f.calls.length,0);
});
test('token scope, kind, expiry, no identity token or reflected secret',async()=>{
  for(const response of [
    {...token,scope:SCOPE+' https://www.googleapis.com/auth/youtube'}, {...token,token_type:'bearer'},
    {...token,expires_in:0},{...token,expires_in:LIMITS.tokenSeconds+1},{...token,access_token:CODE},{...token,access_token:ACCESS+SECRET},
    {...token,refresh_token:ACCESS},{...token,id_token:'fake-identity-token'}, {...token,access_token:ACCESS+'\n'},
    {...token,refresh_token_expires_in:0}
  ]){const f=fixture([json(200,response)],{},{...config,clientSecret:SECRET});f.start();await assert.rejects(f.helper.acceptCallback(f.callback()),fail);assert.deepEqual(f.accepted,[]);assert.equal(f.helper.status().state,'failed');}
});
test('bounded streamed response, strict UTF-8 and no redirects, duplicate fields or reflected errors',async()=>{
  for(const response of [
    json(302,token,{location:'https://evil.invalid'}),json(400,{error:ACCESS}),json(200,token,{'content-encoding':'gzip'}),
    json(200,token,{'content-length':'1'}),json(200,token,{'content-length':String(LIMITS.responseBytes+1)}),
    {status:200,headers:{'content-type':'application/json'},chunks:[Buffer.alloc(LIMITS.responseBytes),Buffer.from('x')]},
    {status:200,headers:{'content-type':'application/json'},chunks:[Buffer.from([0xff])]},
    {status:200,headers:{'content-type':'application/json'},chunks:[Buffer.from(JSON.stringify(token).replace('"expires_in":3600','"expires_in":3600,"expires_\\u0069n":5'))]},
    {...json(200,token),abort:true}
  ]){const f=fixture([response]);f.start();await assert.rejects(f.helper.acceptCallback(f.callback()),fail);assert.equal(f.calls.length,1);assert.deepEqual(f.accepted,[]);}
});
test('single flight, no replay, timer/clock expiry, rollback and cancel discard late reply',async()=>{
  const f=fixture([{hold:true}]);f.start();const p=f.helper.acceptCallback(f.callback());await assert.rejects(f.helper.acceptCallback(f.callback()),fail);
  assert.equal(f.calls.length,1);[...f.timers.values()].find(x=>x.ms===LIMITS.requestMs).fn();await assert.rejects(p,fail);assert.equal(f.requests[0].destroyed,true);assert.equal(f.timers.size,0);
  const g=fixture([{hold:true}]);g.start();const q=g.helper.acceptCallback(g.callback());g.helper.stop();await assert.rejects(q,fail);assert.equal(g.requests[0].destroyed,true);assert.deepEqual(g.accepted,[]);
  const h=fixture();h.start();h.tick(LIMITS.sessionMs,false);await assert.rejects(h.helper.acceptCallback(h.callback()),fail);assert.equal(h.helper.status().state,'expired');assert.equal(h.calls.length,0);
  const i=fixture([{hold:true}]);i.start();const r=i.helper.acceptCallback(i.callback());[...i.timers.values()].find(x=>x.ms===LIMITS.sessionMs).fn();await assert.rejects(r,fail);assert.equal(i.helper.status().state,'expired');assert.equal(i.requests[0].destroyed,true);
  const j=fixture();j.start();j.tick(-1);await assert.rejects(j.helper.acceptCallback(j.callback()),fail);assert.equal(j.calls.length,0);
});
