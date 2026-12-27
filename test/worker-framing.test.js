'use strict';
// Shared protocol-1 framing only. EventEmitter raw-byte fixtures; actual
// TLS compatibility is exercised by the existing scripted worker suite.
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {frames,send,MAX_FRAME,MAX_FRAME_BYTES}=require('../src/harness/workers');
class Wire extends EventEmitter {
  constructor(){super();this.destroyed=false;this.writable=true;this.writableEnded=false;this.writes=[];}
  setEncoding(){assert.fail('raw TLS bytes must not be decoded by the socket');}
  write(line,encoding){this.writes.push({line,encoding});return true;}
  bytes(chunk){this.emit('data',Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk,'utf8'));}
  end(){this.writableEnded=true;this.writable=false;}
  destroy(){this.destroyed=true;this.writable=false;this.emit('close');}
}
const prefix='{"t":"beat","text":"',suffix='"}',overhead=prefix.length+suffix.length;
function line(units=MAX_FRAME,ch='x'){
  assert.equal((units-overhead)%ch.length,0);
  return prefix+ch.repeat((units-overhead)/ch.length)+suffix;
}
function fixture(action){const wire=new Wire(),seen=[],bad=[];frames(wire,f=>{seen.push(f);action?.(wire,f)},why=>bad.push(why));return {wire,seen,bad};}
const small='{"t":"hello"}\n';
function assertTerminal(f){const seen=f.seen.length,bad=f.bad.length;f.wire.bytes(small);f.wire.bytes(small);assert.equal(f.seen.length,seen);assert.equal(f.bad.length,bad);}

test('complete line at legacy unit ceiling passes, one more is terminal before a trailing or later valid frame',()=>{
  let f=fixture();f.wire.bytes(line()+'\n');assert.equal(f.seen.length,1);assert.equal(f.seen[0].text.length,MAX_FRAME-overhead);assert.deepEqual(f.bad,[]);
  f=fixture();f.wire.bytes(line(MAX_FRAME+1)+'\n'+small);assert.equal(f.seen.length,0);assert.match(f.bad[0],/larger/);assert.equal(f.bad.length,1);assertTerminal(f);
});

test('fragmented exact unit ceiling waits for delimiter; an extra unit with or without delimiter refuses immediately',()=>{
  const data=Buffer.from(line());let f=fixture();f.wire.bytes(data.subarray(0,MAX_FRAME-5));f.wire.bytes(data.subarray(MAX_FRAME-5));assert.equal(f.seen.length,0);assert.deepEqual(f.bad,[]);f.wire.bytes('\n');assert.equal(f.seen.length,1);
  for(const ending of ['x','x\n'+small]){f=fixture();f.wire.bytes(data);f.wire.bytes(ending);assert.equal(f.seen.length,0);assert.match(f.bad[0],/larger/);assertTerminal(f);}
  f=fixture();f.wire.bytes(line(MAX_FRAME+1));assert.equal(f.seen.length,0);assert.match(f.bad[0],/larger/);assertTerminal(f);
});

test('preserved multibyte legacy maximum and per-frame rather than aggregate raw bound',()=>{
  const text=line(MAX_FRAME,'界');const raw=Buffer.from(text+'\n');assert.equal(text.length,MAX_FRAME);assert(Buffer.byteLength(text)>MAX_FRAME);assert(Buffer.byteLength(text)<MAX_FRAME_BYTES);
  let f=fixture();const coalesced=Buffer.concat([raw,raw]);assert(coalesced.length>MAX_FRAME_BYTES);f.wire.bytes(coalesced);assert.equal(f.seen.length,2);assert.equal(f.seen[0].text.length,MAX_FRAME-overhead);assert.deepEqual(f.bad,[]);
  const units=MAX_FRAME-((MAX_FRAME-overhead)%2);const astral=line(units,'😀');f=fixture();f.wire.bytes(astral+'\n');assert.equal(f.seen.length,1);assert.equal(f.seen[0].text.length,units-overhead);assert.deepEqual(f.bad,[]);
  f=fixture();f.wire.bytes(astral+' '.repeat(MAX_FRAME-units+1)+'\n');assert.equal(f.seen.length,0);assert.match(f.bad[0],/larger/);
});

test('exact raw ceiling is not an oversize error, one extra raw byte complete or fragmented is terminal',()=>{
  assert.equal(MAX_FRAME_BYTES,MAX_FRAME*3);
  // All 3-byte scalar data can reach exactly both ceilings. It is deliberately
  // not JSON: at N the normal JSON error is the decision, not oversize.
  const raw=Buffer.from('界'.repeat(MAX_FRAME));assert.equal(raw.length,MAX_FRAME_BYTES);
  let f=fixture();f.wire.bytes(Buffer.concat([raw,Buffer.from('\n')]));assert.deepEqual(f.bad,['A message was not JSON.']);assert.equal(f.seen.length,0);
  f=fixture();f.wire.bytes(Buffer.concat([raw,Buffer.from('x\n'+small)]));assert.match(f.bad[0],/larger/);assert.equal(f.seen.length,0);assertTerminal(f);
  // The raw limit is checked before attempting even a malformed decode.
  f=fixture();f.wire.bytes(Buffer.alloc(MAX_FRAME_BYTES+1,0xff));assert.match(f.bad[0],/larger/);assert.equal(f.seen.length,0);assertTerminal(f);
  for(const extra of [Buffer.from('x'),Buffer.from('x\n'+small)]){f=fixture();f.wire.bytes(raw.subarray(0,raw.length-2));f.wire.bytes(raw.subarray(raw.length-2));assert.deepEqual(f.bad,[]);f.wire.bytes(extra);assert.match(f.bad[0],/larger/);assert.equal(f.seen.length,0);assertTerminal(f);}
});

test('raw UTF-8 is streamed across arbitrary split code points; malformed bytes, incomplete scalar and BOM refuse',()=>{
  const valid=Buffer.from(JSON.stringify({t:'beat',text:'é界😀\nplus'})+'\r\n'+small);let f=fixture();for(const byte of valid)f.wire.bytes(Buffer.from([byte]));assert.deepEqual(f.seen,[{t:'beat',text:'é界😀\nplus'},{t:'hello'}]);assert.deepEqual(f.bad,[]);
  const left=Buffer.from(prefix),right=Buffer.from(suffix+'\n'+small);
  for(const invalid of [[0xc0,0xaf],[0xed,0xa0,0x80],[0xf4,0x90,0x80,0x80],[0xe2,0x28,0xa1],[0xe2,0x82],[0x80]]){
    f=fixture();f.wire.bytes(left);for(const b of invalid)f.wire.bytes(Buffer.from([b]));f.wire.bytes(right);assert.equal(f.seen.length,0);assert.deepEqual(f.bad,['A message was not valid UTF-8.']);assertTerminal(f);
  }
  // Incomplete scalar immediately before LF must fail during decoder flush.
  f=fixture();f.wire.bytes(Buffer.concat([left,Buffer.from([0xe2,0x82,0x0a]),Buffer.from(small)]));assert.deepEqual(f.bad,['A message was not valid UTF-8.']);assert.equal(f.seen.length,0);assertTerminal(f);
  f=fixture();f.wire.bytes(Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(small)]));assert.deepEqual(f.bad,['A message was not JSON.']);assertTerminal(f);
  // Well-formed replacement scalar/BOM inside a JSON string and the old
  // sender's ASCII escaped surrogate are still legal wire JSON.
  const compatible={t:'beat',text:'\ufffd\ufeff\ud800'};f=fixture();f.wire.bytes(JSON.stringify(compatible)+'\n');assert.deepEqual(f.seen,[compatible]);assert.deepEqual(f.bad,[]);
});

test('valid prefix survives, bad later frame stops coalesced and later data; blank, null and array invalid',()=>{
  for(const badLine of ['{broken','null','[]','{"t":2}','']){const f=fixture();f.wire.bytes(small+badLine+'\n'+small);assert.deepEqual(f.seen,[{t:'hello'}]);assert.equal(f.bad.length,1);assertTerminal(f);}
  const f=fixture();f.wire.bytes(small+line(MAX_FRAME+1)+'\n'+small);assert.deepEqual(f.seen,[{t:'hello'}]);assert.match(f.bad[0],/larger/);assertTerminal(f);
});

test('callback failure, synchronous reentry and terminal close/end never process a trailing valid frame',()=>{
  let f=fixture(()=>{throw Error('fixture callback rejected');});f.wire.bytes(small+small);assert.deepEqual(f.bad,['fixture callback rejected']);assert.equal(f.seen.length,1);assertTerminal(f);
  f=fixture(w=>w.bytes(small));f.wire.bytes(small+small);assert.deepEqual(f.bad,['A message arrived during another message.']);assert.equal(f.seen.length,1);assertTerminal(f);
  for(const action of [w=>w.destroy(),w=>w.end(),w=>w.emit('end')]){f=fixture(action);f.wire.bytes(small+small);assert.equal(f.seen.length,1);assert.deepEqual(f.bad,[]);assertTerminal(f);}
  f=fixture();f.wire.bytes(small.slice(0,-1));f.wire.emit('close');f.wire.bytes('\n'+small);assert.equal(f.seen.length,0);assert.deepEqual(f.bad,[]);
});

test('sender preserves protocol-1 Unicode unit maximum, exact UTF-8 LF and symmetric refusal',()=>{
  const w=new Wire(),frame={t:'beat',text:'界'.repeat(MAX_FRAME-overhead)};send(w,frame);assert.equal(w.writes.length,1);let {line:output,encoding}=w.writes[0];assert.equal(encoding,'utf8');assert.equal(output.length,MAX_FRAME+1);assert(output.endsWith('\n'));assert(Buffer.byteLength(output)-1>MAX_FRAME);assert(Buffer.byteLength(output)-1<=MAX_FRAME_BYTES);
  const f=fixture();f.wire.bytes(output);assert.equal(f.seen.length,1);assert.equal(f.seen[0].text.length,frame.text.length);assert.deepEqual(f.bad,[]);
  assert.throws(()=>send(w,{...frame,text:frame.text+'界'}),/larger/);assert.equal(w.writes.length,1);w.destroy();assert.throws(()=>send(w,{t:'beat'}),/closed/);
});
