'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {generateKeyPairSync,createPublicKey,sign,constants}=require('node:crypto');
const {createKickWebhookVerifier,LIMITS}=require('../src/core/kick-webhook');
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const other=generateKeyPairSync('rsa',{modulusLength:2048});
const AT=Date.parse('2026-12-25T09:00:00.000Z');
const ID='01JXXXXXXXXXXXXXXXXXXXXXXX',SUB='01JYYYYYYYYYYYYYYYYYYYYYYY';
const config={enabled:true,broadcasterId:42,channelSlug:'chosen-broadcaster',subscriptionId:SUB,sessionId:'local-session',publicKey};
const fixture=(extra={})=>({message_id:'actual-message',broadcaster:{user_id:42,channel_slug:'chosen-broadcaster',username:'discard',profile_picture:'https://example.invalid/discard'},sender:{is_anonymous:false,user_id:7,username:'discard',identity:{badges:[{text:'discard'}]}},content:'!lights',created_at:new Date(AT).toISOString(),...extra});
function delivery({body=fixture(),id=ID,timestamp=new Date(AT).toISOString(),subscription=SUB,event='chat.message.sent',version='1',key=privateKey,padding=constants.RSA_PKCS1_PADDING}={}){
  const raw=Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body));
  const sig=sign('sha256',Buffer.concat([Buffer.from(id+'.'+timestamp+'.'),raw]),{key,padding}).toString('base64');
  return {raw,headers:['Kick-Event-Message-Id',id,'Kick-Event-Subscription-Id',subscription,'Kick-Event-Signature',sig,'Kick-Event-Message-Timestamp',timestamp,'Kick-Event-Type',event,'Kick-Event-Version',version]};
}
const accept=(v,d)=>v.accept(d.headers,d.raw);
const ver=()=>createKickWebhookVerifier(config,()=>AT);
test('disabled by default, explicit selected scope and trusted RSA public key required',()=>{
  assert.deepEqual(accept(createKickWebhookVerifier(),delivery()),{status:'ignored',reason:'disabled'});
  for(const fake of [{publicKey:privateKey},{publicKey:generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey},{publicKey:'bogus'},{subscriptionId:'fake'},{broadcasterId:'42'},{channelSlug:''},{sessionId:' '}])
    assert.throws(()=>createKickWebhookVerifier({...config,...fake}),/Explicit Kick/);
  assert.throws(()=>createKickWebhookVerifier({enabled:'true'}));
});
test('direct verifier boundary rejects malformed RSA parameters from KeyObject and PEM',()=>{
  const jwk=publicKey.export({format:'jwk'}),modulus=Buffer.from(jwk.n,'base64url');modulus[modulus.length-1]&=0xfe;
  for(const candidate of [{...jwk,e:'AQ'},{...jwk,e:'Ag'},{...jwk,e:'Aw'},{...jwk,n:modulus.toString('base64url')}]){
    const key=createPublicKey({key:candidate,format:'jwk'});assert.equal(key.asymmetricKeyDetails.modulusLength,2048);
    for(const value of [key,key.export({format:'pem',type:'spki'})])
      assert.throws(()=>createKickWebhookVerifier({...config,publicKey:value}),/Explicit Kick/);
  }
});
test('real signature verifies exact raw JSON and returns only documented normalized event fields',()=>{
  const raw=Buffer.from(JSON.stringify(fixture({content:'Hello 🌙'}),null,2)+'\n');
  const v=createKickWebhookVerifier({...config,publicKey:publicKey.export({type:'spki',format:'pem'})},()=>AT);
  assert.deepEqual(accept(v,delivery({body:raw})),{status:'verified',event:{schema:'liminal-chat-event/1',platform:'kick',channelId:'42',sessionId:'local-session',messageId:'actual-message',authorId:'7',receivedAtMs:AT,text:'Hello 🌙'}});
  assert.deepEqual(v.accept([],Buffer.from('x')),{status:'ignored',reason:'invalid-headers'});
  v.stop();assert.equal(accept(v,delivery()).reason,'stopped');
});
test('tampered raw bytes, wrong key, alternate padding and noncanonical signatures never verify',()=>{
  const d=delivery(),v=ver();
  for(const candidate of [{...d,raw:Buffer.concat([d.raw,Buffer.from(' ')])},delivery({key:other.privateKey}),delivery({padding:constants.RSA_PKCS1_PSS_PADDING})])
    assert.equal(accept(v,candidate).reason,'invalid-signature');
  for(const bad of [d.headers[5].slice(0,-2),d.headers[5]+'=', 'not+sig', d.headers[5].replace(/=$/,'')]){
    const h=[...d.headers];h[5]=bad;assert.equal(accept(v,{...d,headers:h}).reason,'invalid-signature');
  }
  const changed=[...d.headers];changed[1]='01JZZZZZZZZZZZZZZZZZZZZZZZ';assert.equal(accept(v,{...d,headers:changed}).reason,'invalid-signature');
});
test('strict headers, case-insensitive duplicate detection, signed broadcaster/slug and unsigned subscription check',()=>{
  const d=delivery(),v=ver();
  for(const h of [[...d.headers,'kIcK-eVeNt-TyPe','chat.message.sent'],d.headers.slice(0,-2),[...d.headers,'Kick-Event-Version'],['Kick-Event-Version',['1']]]){
    assert.equal(accept(v,{...d,headers:h}).reason,'invalid-headers');
  }
  assert.equal(accept(v,delivery({event:'livestream.status.updated'})).reason,'unsupported-event');
  assert.equal(accept(v,delivery({version:'2'})).reason,'unsupported-event');
  assert.equal(accept(v,delivery({subscription:ID})).reason,'foreign-scope');
  for(const b of [{user_id:43,channel_slug:'chosen-broadcaster'},{user_id:42,channel_slug:'other'},{user_id:'42',channel_slug:'chosen-broadcaster'}]){
    assert.equal(accept(v,delivery({body:fixture({broadcaster:b})})).reason,'foreign-scope');
  }
  const h=d.headers.map((x,i)=>i%2===0?x.toLowerCase():x);assert.equal(accept(v,{...d,headers:h}).status,'verified');
});
test('strict timestamps, bounded raw bytes and malformed signed payloads fail closed',()=>{
  const v=ver();
  for(const timestamp of [new Date(AT-LIMITS.freshnessMs).toISOString(),new Date(AT+LIMITS.freshnessMs).toISOString(),'2026-02-30T09:00:00Z','2026-12-25T09:00:00','2026-12-25T09:00:00-00:00']){
    assert.equal(accept(v,delivery({timestamp})).reason,'stale-or-future');
  }
  assert.equal(v.accept([],Buffer.alloc(LIMITS.rawBytes+1)).reason,'invalid-body');
  assert.equal(v.accept([],JSON.stringify(fixture())).reason,'invalid-body');
  for(const raw of [Buffer.from([0xff]),Buffer.from('{'),Buffer.from('null'),Buffer.from('\ufeff'+JSON.stringify(fixture())),Buffer.from('{"x":1,"x":2}'),Buffer.from('{"sender":{"user_id":7,"user\\u005fid":8}}'),Buffer.from('{"x":'+'['.repeat(33)+'0'+']'.repeat(33)+'}')]){
    assert.equal(accept(v,delivery({body:raw})).reason,'invalid-body');
  }
  for(const body of [fixture({sender:{is_anonymous:true,user_id:7}}),fixture({sender:{is_anonymous:false,user_id:'7'}}),fixture({content:'\u0000'}),fixture({content:'a'.repeat(501)}),fixture({message_id:'../../path'})]){
    assert.equal(accept(v,delivery({body})).reason,'invalid-event');
  }
  assert.equal(accept(v,delivery({body:fixture({created_at:new Date(AT-LIMITS.freshnessMs).toISOString()})})).reason,'stale-or-future');
});
test('duplicates across delivery/body ids, replay capacity and monotonic-clock expiry',()=>{
  let at=AT;
  const v=createKickWebhookVerifier(config,()=>at);
  const numberId=n=>'01J'+String(n).padStart(23,'0');
  const make=n=>delivery({id:numberId(n),body:fixture({message_id:'m'+n})});
  assert.equal(accept(v,make(0)).status,'verified');
  assert.equal(accept(v,make(0)).reason,'duplicate');
  assert.equal(accept(v,delivery({id:numberId(1),body:fixture({message_id:'m0'})})).reason,'duplicate');
  for(let i=1;i<LIMITS.replayEntries;i++)assert.equal(accept(v,make(i)).status,'verified');
  assert.equal(accept(v,make(LIMITS.replayEntries)).reason,'replay-capacity');
  assert.equal(accept(v,make(0)).reason,'duplicate');
  at=AT-1;assert.equal(accept(v,make(0)).reason,'clock-unavailable');
  at=AT+LIMITS.freshnessMs;assert.equal(accept(v,make(0)).reason,'stale-or-future');
  assert.equal(accept(v,delivery({id:numberId(999),timestamp:new Date(at).toISOString(),body:fixture({message_id:'fresh',created_at:new Date(at).toISOString()})})).status,'verified');
});
