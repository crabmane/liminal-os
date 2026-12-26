'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),{Readable}=require('node:stream');
const {generateKeyPairSync,createPublicKey,createHash,sign,constants}=require('node:crypto');
const {createKickAppAuth,createKickPublicKeyFetch,TOKEN,INTROSPECT,PUBLIC_KEY,LIMITS}=require('../src/core/kick-app-auth');
const {createKickWebhookVerifier}=require('../src/core/kick-webhook');
const AT=Date.parse('2026-12-25T09:00:00Z'),ID='01JXXXXXXXXXXXXXXXXXXXXXXX',SECRET='fixture-local-client-secret-0123456',BEARER='fixture-local-app-bearer-abcdefghijklmnopqrstuvwxyz';
const config={enabled:true,clientId:ID,clientSecret:SECRET};
const auth={access_token:BEARER,token_type:'Bearer',expires_in:3600};
const attest=(extra={})=>({data:{active:true,client_id:ID,token_type:'app',scope:'',exp:Math.floor(AT/1000)+3500,...extra},message:'OK'});
const pair=generateKeyPairSync('rsa',{modulusLength:2048}),rotation=generateKeyPairSync('rsa',{modulusLength:2048}),ec=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),small=generateKeyPairSync('rsa',{modulusLength:1024});
const pem=pair.publicKey.export({format:'pem',type:'spki'});
const keyData=(value=pem)=>({data:{public_key:value},message:'OK'});
const response=(data,status=200,headers=null)=>({status,bytes:Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data)),headers});
const failure=e=>e.message==='Kick app credential or key request failed or was refused.';
function fixture(plans=[],options={},cfg=config,kind='token'){
  let wall=AT,elapsed=1000;const calls=[],requests=[],received=[];
  function request(opts,callback){
    const req=new EventEmitter();requests.push(req);req.destroyed=false;
    req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error(SECRET)));};
    req.end=body=>{
      calls.push({options:opts,body:body?Buffer.from(body):null});const p=plans.shift();assert.ok(p,'Unexpected HTTP request');
      req.deliver=plan=>queueMicrotask(()=>{
        if(plan.error){req.emit('error',Error(SECRET));return;}
        const bytes=plan.bytes??Buffer.alloc(0),res=plan.stream??Readable.from([bytes.subarray(0,7),bytes.subarray(7)]);
        res.statusCode=plan.status;res.rawHeaders=plan.headers??['Content-Type','application/json','Content-Length',String(bytes.length)];
        callback(res);
      });
      if(p.hold)return;p.onSend?.();req.deliver(p);
    };return req;
  }
  const deps={request,now:()=>wall,monotonic:()=>elapsed,onToken:x=>received.push(x),onKey:x=>received.push(x),...options};
  const helper=kind==='key'?createKickPublicKeyFetch(cfg,deps):createKickAppAuth(cfg,deps);
  return {helper,calls,requests,received,tick(ms,both=true){elapsed+=ms;if(both)wall+=ms;}};
}
const begin=f=>f.helper.begin({approved:true});
const keyFixture=(plans=[],opts={})=>fixture(plans,opts,{enabled:true},'key');
function noReflection(value){const s=JSON.stringify(value);for(const v of [SECRET,BEARER,ID])assert.ok(!s.includes(v));}
test('disabled and owner approval/configuration gate; no user token, scopes, arbitrary destinations or correlated secret',async()=>{
 for(const helper of [createKickAppAuth(),createKickPublicKeyFetch()]){
   await assert.rejects(helper.begin({approved:true}),failure);helper.stop();assert.deepEqual(helper.status(),{state:'disabled'});
 }
 const f=fixture([]);await assert.rejects(f.helper.begin(),failure);await assert.rejects(f.helper.begin({approved:true,extra:true}),failure);assert.equal(f.calls.length,0);
 for(const bad of [{...config,scope:'chat:write'},{...config,accessToken:BEARER},{...config,url:'https://evil.invalid'},{...config,clientSecret:'bad\n'},{...config,clientSecret:ID},{...config,clientSecret:'client_credentials'},{...config,clientId:'prefix'+SECRET}]){
   assert.throws(()=>fixture([],{},bad),failure);
 }
 assert.throws(()=>createKickPublicKeyFetch({enabled:true,accessToken:BEARER},{onKey(){}}),failure);
 assert.throws(()=>createKickAppAuth(config),failure);assert.throws(()=>createKickPublicKeyFetch({enabled:true}),failure);
 let getter=0;assert.throws(()=>createKickAppAuth({get enabled(){getter++;return true;}}),failure);assert.equal(getter,0);
});
test('actual client_credentials POST and exact app introspection, private receipt only and conservative lifetime',async()=>{
 const f=fixture([response({...auth,expires_in:'3600'}),response(attest())]);
 assert.deepEqual(await begin(f),{status:'authorized'});
 assert.deepEqual(f.calls.map(x=>x.options.protocol+'//'+x.options.hostname+x.options.path),[TOKEN,INTROSPECT]);
 for(const {options} of f.calls){assert.equal(options.method,'POST');assert.equal(options.port,443);assert.equal(options.rejectUnauthorized,true);assert.equal(options.minVersion,'TLSv1.2');assert.equal(options.agent,false);}
 const form=Object.fromEntries(new URLSearchParams(f.calls[0].body.toString()));
 assert.deepEqual(form,{client_id:ID,grant_type:'client_credentials',client_secret:SECRET});
 assert.equal(f.calls[0].options.headers['Content-Type'],'application/x-www-form-urlencoded');assert.equal(f.calls[0].options.headers.Authorization,undefined);
 assert.equal(f.calls[1].body,null);assert.equal(f.calls[1].options.headers.Authorization,'Bearer '+BEARER);
 assert.ok(!JSON.stringify(f.calls[0].options).includes(SECRET));assert.ok(!JSON.stringify(f.calls[1]).includes(SECRET));
 assert.deepEqual(f.received,[{accessToken:BEARER,clientId:ID,tokenType:'app',scopes:[],expiresAtMs:AT+3500000}]);
 noReflection(f.helper.status());await assert.rejects(begin(f),failure);assert.equal(f.calls.length,2);
});
test('unattested, user, wrong client, scoped, expired or reflected token never handed off',async()=>{
 for(const bad of [{...auth,refresh_token:'fixture-refresh-secret'},{...auth,scope:'chat:write'},{...auth,token_type:'user'},{...auth,expires_in:0},{...auth,expires_in:LIMITS.tokenSeconds+1},{...auth,expires_in:'03600'},{...auth,access_token:SECRET},{...auth,access_token:'prefix-'+ID}]){
   const f=fixture([response(bad)]);await assert.rejects(begin(f),failure);assert.equal(f.calls.length,1);assert.deepEqual(f.received,[]);noReflection(f.helper.status());
 }
 for(const bad of [attest({active:false}),attest({client_id:'another-registered-client'}),attest({token_type:'user'}),attest({scope:'events:subscribe'}),attest({exp:Math.floor(AT/1000)}),attest({scope:SECRET}),attest({scope:Array.from(BEARER,c=>'%25'+c.charCodeAt(0).toString(16)).join('')})]){
   const f=fixture([response(auth),response(bad)]);await assert.rejects(begin(f),failure);assert.equal(f.calls.length,2);assert.deepEqual(f.received,[]);noReflection(f.helper.status());
 }
});
test('public key GET has no credentials; genuine SPKI RSA key validates signed webhook and explicit rotation yields new fingerprint',async()=>{
 const a=keyFixture([response(keyData())]);assert.deepEqual(await begin(a),{status:'retrieved'});
 const {options,body}=a.calls[0];assert.equal(options.protocol+'//'+options.hostname+options.path,PUBLIC_KEY);assert.equal(options.method,'GET');assert.equal(body,null);
 assert.equal(options.headers.Authorization,undefined);assert.equal(options.headers['Content-Type'],undefined);assert.equal(options.rejectUnauthorized,true);assert.equal(options.agent,false);
 const got=a.received[0],der=pair.publicKey.export({format:'der',type:'spki'});
 assert.equal(got.publicKey.type,'public');assert.deepEqual(got.publicKey.export({format:'der',type:'spki'}),der);
 assert.equal(got.fingerprintSha256,createHash('sha256').update(der).digest('hex'));assert.equal(got.retrievedAtMs,AT);
 const stamp=new Date(AT).toISOString(),delivery='01J'+String(2).padStart(23,'0'),subscription='01J'+String(3).padStart(23,'0');
 const raw=Buffer.from(JSON.stringify({message_id:'synthetic-chat',broadcaster:{user_id:42,channel_slug:'local-fixture'},sender:{user_id:7,is_anonymous:false},content:'fixture signed chat',created_at:stamp}));
 const signature=sign('sha256',Buffer.concat([Buffer.from(delivery+'.'+stamp+'.'),raw]),{key:pair.privateKey,padding:constants.RSA_PKCS1_PADDING}).toString('base64');
 const headers=['Kick-Event-Message-Id',delivery,'Kick-Event-Subscription-Id',subscription,'Kick-Event-Signature',signature,'Kick-Event-Message-Timestamp',stamp,'Kick-Event-Type','chat.message.sent','Kick-Event-Version','1'];
 const v=createKickWebhookVerifier({enabled:true,broadcasterId:42,channelSlug:'local-fixture',subscriptionId:subscription,sessionId:'fixture',publicKey:got.publicKey},()=>AT);
 assert.equal(v.accept(headers,raw).status,'verified');v.stop();
 await assert.rejects(begin(a),failure);assert.equal(a.calls.length,1);
 const b=keyFixture([response(keyData(rotation.publicKey.export({format:'pem',type:'spki'})))]);await begin(b);
 assert.notEqual(b.received[0].fingerprintSha256,got.fingerprintSha256);assert.equal(b.received[0].publicKey.type,'public');
});
test('key shape rejects private keys, EC, weak RSA, trailing DER junk, extra PEM, raw PEM ambiguity and malformed envelopes',async()=>{
 const der=Buffer.concat([pair.publicKey.export({format:'der',type:'spki'}),Buffer.from([0,0])]);
 const over='-----BEGIN PUBLIC KEY-----\n'+der.toString('base64')+'\n-----END PUBLIC KEY-----\n';
 for(const v of [keyData(pair.privateKey.export({format:'pem',type:'pkcs8'})),keyData(ec.publicKey.export({format:'pem',type:'spki'})),keyData(small.publicKey.export({format:'pem',type:'spki'})),keyData(over),keyData(pem+pem),keyData(pem+'trailing data'),keyData('x'.repeat(LIMITS.keyBytes+1)),{public_key:pem},{data:{public_key:pem,private_key:'fixture'}}]){
   const f=keyFixture([response(v)]);await assert.rejects(begin(f),failure);assert.deepEqual(f.received,[]);
 }
 const raw=keyFixture([response(Buffer.from(pem),200,['Content-Type','text/plain','Content-Length',String(Buffer.byteLength(pem))])]);
 await assert.rejects(begin(raw),failure);assert.deepEqual(raw.received,[]);
});
test('fetch boundary rejects structurally parseable RSA exponent one/two, unsupported exponent three, even modulus and noncanonical DER',async()=>{
 const jwk=pair.publicKey.export({format:'jwk'}),modulus=Buffer.from(jwk.n,'base64url');modulus[modulus.length-1]&=0xfe;
 const malformed=[{...jwk,e:'AQ'},{...jwk,e:'Ag'},{...jwk,e:'Aw'},{...jwk,n:modulus.toString('base64url')}];
 for(const bad of malformed){
   const parsed=createPublicKey({key:bad,format:'jwk'});
   assert.equal(parsed.asymmetricKeyDetails.modulusLength,2048,'OpenSSL parses malformed fixture before our trust policy');
   const f=keyFixture([response(keyData(parsed.export({format:'pem',type:'spki'})))]);
   await assert.rejects(begin(f),failure);assert.deepEqual(f.received,[]);
 }
 // Build an SPKI with redundant signed INTEGER zero padding, not just a
 // malformed PEM label. Whether OpenSSL normalizes or rejects it, our
 // canonical DER trust boundary must refuse the original encoding.
 const tlv=(tag,data)=>{const n=data.length;return Buffer.concat([Buffer.from(n<128?[tag,n]:[tag,0x82,n>>8,n&255]),data]);};
 const canonicalN=Buffer.from(jwk.n,'base64url'),encodedN=tlv(2,Buffer.concat([Buffer.from([0,0]),canonicalN]));
 const rsa=tlv(0x30,Buffer.concat([encodedN,tlv(2,Buffer.from([1,0,1]))]));
 const spki=tlv(0x30,Buffer.concat([Buffer.from('300d06092a864886f70d0101010500','hex'),tlv(3,Buffer.concat([Buffer.from([0]),rsa]))]));
 const malformedPem='-----BEGIN PUBLIC KEY-----\n'+spki.toString('base64')+'\n-----END PUBLIC KEY-----\n';
 const f=keyFixture([response(keyData(malformedPem))]);await assert.rejects(begin(f),failure);assert.deepEqual(f.received,[]);
});
test('both transports strict bounded raw headers/body, duplicates, non-UTF8, compression, redirects and private errors',async()=>{
 const bad=[
   response(auth,302,['Location','https://evil.invalid']),response(auth,400),response(auth,200,['Content-Type','application/json','Content-Encoding','gzip']),
   response(auth,200,['Content-Type','application/json','Content-Length','1','content-length','1']),
   response(auth,200,['Content-Type','application/json','Content-Length',String(LIMITS.bytes+1)]),
   response(auth,200,['Content-Type','application/json','Content-Length','1','Transfer-Encoding','chunked']),
   response(Buffer.alloc(LIMITS.bytes+1),200,['Content-Type','application/json','Transfer-Encoding','chunked']),
   response(Buffer.from([0xff])),response(Buffer.from('{"data":1,"d\\u0061ta":2}')),response(auth,200,['Content-Type','text/html']),
   {status:200,headers:['Content-Type','application/json','Transfer-Encoding','chunked'],stream:Readable.from(Array.from({length:LIMITS.chunks+1},()=>Buffer.from('a')))}, {error:true}
 ];
 for(const p of bad)for(const kind of ['token','key']){
   // A stream fixture is single use.
   const entry=p.stream?{...p,stream:Readable.from(Array.from({length:LIMITS.chunks+1},()=>Buffer.from('a')))}:p;
   const f=kind==='key'?keyFixture([entry]):fixture([entry]);await assert.rejects(begin(f),failure);assert.equal(f.calls.length,1);assert.deepEqual(f.received,[]);
 }
});
test('one total deadline across token and introspection, stop and rollback fail closed; key lookup is single-flight',async()=>{
 let f;f=fixture([response(auth),{...response(attest()),onSend(){f.tick(80,false);}}],{timeoutMs:50});
 await assert.rejects(begin(f),failure);assert.equal(f.calls.length,2);assert.deepEqual(f.received,[]);
 const held=fixture([{hold:true}],{timeoutMs:30});await assert.rejects(begin(held),failure);assert.equal(held.requests[0].destroyed,true);
 const midway=fixture([response(auth),{hold:true}]);const acquire=begin(midway);while(midway.calls.length<2)await new Promise(resolve=>setImmediate(resolve));
 midway.helper.stop();await assert.rejects(acquire,failure);assert.equal(midway.requests[1].destroyed,true);midway.requests[1].deliver(response(attest()));await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(midway.received,[]);
 const g=keyFixture([{hold:true}]);const p=begin(g);await assert.rejects(begin(g),failure);g.helper.stop();await assert.rejects(p,failure);
 g.requests[0].deliver(response(keyData()));await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(g.received,[]);assert.equal(g.helper.status().state,'stopped');
 let q;q=fixture([{...response(auth),onSend(){q.tick(-1);}}]);await assert.rejects(begin(q),failure);assert.equal(q.calls.length,1);assert.deepEqual(q.received,[]);
});
