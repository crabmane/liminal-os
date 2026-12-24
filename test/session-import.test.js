'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {importSessionTranscript}=require('../src/core/session-import');
const { removeLater } = require('./tempdir');

function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-session-'));
  removeLater(dir);
  return (name,body)=>{const file=path.join(dir,name);fs.writeFileSync(file,body);return file;};
}
test('native-selected JSONL yields only allowlisted counts and validated UTC dates',t=>{
  const write=temp(t);
  const jsonl=[
    {type:'thread.started',thread_id:'private-id'},
    {type:'turn.started',timestamp:'2026-12-12T10:01:00Z'},
    {type:'item.completed',timestamp:'2026-12-12T10:01:03.5Z',item:{command:'private command',text:'/private/project'}},
    {type:'item.completed',timestamp:'2026-02-30T00:00:00Z',item:{text:'private prompt'}},
    {type:'__proto__',timestamp:'2027-01-01T00:00:00Z'},
    {type:'turn.completed',timestamp:'2026-12-12T10:01:09.250Z',usage:{secret:100}},
  ].map(x=>JSON.stringify(x)).join('\r\n')+'\r\n';
  const file=write('sensitive-name.jsonl',jsonl);
  assert.deepEqual(importSessionTranscript(file,true),{
    format:'codex-exec-jsonl',events:{'thread.started':1,'turn.started':1,'item.completed':2,'turn.completed':1},
    unknownEvents:1,totalEvents:6,timestampCount:3,
    firstTimestamp:'2026-12-12T10:01:00.000Z',lastTimestamp:'2026-12-12T10:01:09.250Z'
  });
  assert.equal(fs.readFileSync(file,'utf8'),jsonl);
});
test('format, bounds and approval fail closed without path or transcript leakage',t=>{
  const write=temp(t);
  const file=write('test.jsonl','{"type":"item.completed"}\n');
  assert.throws(()=>importSessionTranscript(file,1),/Approve/);
  assert.throws(()=>importSessionTranscript('test.jsonl',true),/file picker/);
  assert.throws(()=>importSessionTranscript('//external-host/not.jsonl',true),/file picker/);
  assert.throws(()=>importSessionTranscript(write('a.txt','{}'),true),/file picker/);
  if(process.platform!=='win32'){
    const link=file.replace('test','link');fs.symlinkSync(file,link);
    assert.throws(()=>importSessionTranscript(link,true),/regular local/);
  }
  assert.deepEqual(importSessionTranscript(file,true).firstTimestamp,null);
  assert.throws(()=>importSessionTranscript(write('bad.jsonl','invalid-secret'),true),{message:'Invalid JSONL record on line 1.'});
  assert.throws(()=>importSessionTranscript(write('unknown.jsonl','{"type":"session_meta"}'),true),/No supported Codex/);
  assert.throws(()=>importSessionTranscript(write('large.jsonl',Buffer.alloc(1048577)),true),/1 MiB/);
  assert.throws(()=>importSessionTranscript(write('long.jsonl',' '.repeat(131073)),true),/line or record/);
  assert.throws(()=>importSessionTranscript(write('many.jsonl','{"type":"error"}\n'.repeat(5001)),true),/line or record/);
  assert.throws(()=>importSessionTranscript(write('broken.jsonl',Buffer.from([0xff])),true),/UTF-8/);
});

test('Claude Code stdout JSONL exposes record counts and bounded outcome metadata, never content',t=>{
  const write=temp(t);
  const id='private-provider-session-id';
  const records=[
    {type:'system',subtype:'init',session_id:id,cwd:'/private-project',tools:['private-tool']},
    {type:'assistant',message:{content:[{type:'thinking',thinking:'private thought'}]},timestamp:'2026-12-12T12:21:00Z'},
    {type:'user',message:{content:[{type:'tool_result',content:'private tool result'}]},timestamp:'2026-12-12T12:21:01Z'},
    {type:'result',subtype:'success',session_id:id,is_error:false,result:'private answer',total_cost_usd:12},
    {type:'stream_event',event:{delta:{text:'private delta'}}},
    {type:'result',subtype:'error_during_execution',session_id:id,is_error:true,errors:['private error']},
    {type:'unrecognized-private-key',timestamp:'2026-12-13T01:01:00Z'},
  ].map(x=>JSON.stringify(x)).join('\n');
  const file=write('private-filename.jsonl',records);
  assert.deepEqual(importSessionTranscript(file,true,'claude'),{
    format:'claude-stream-jsonl',events:{system:1,assistant:1,user:1,result:2,stream_event:1},
    unknownEvents:1,totalEvents:7,timestampCount:2,successfulResults:1,errorResults:1,
    firstTimestamp:'2026-12-12T12:21:00.000Z',lastTimestamp:'2026-12-12T12:21:01.000Z'
  });
  assert.equal(fs.readFileSync(file,'utf8'),records);
  assert.throws(()=>importSessionTranscript(file,true,'codex'),/No supported Codex/);
  assert.throws(()=>importSessionTranscript(file,true,'__proto__'),/Choose Claude Code or Codex/);
  const partial=write('partial.jsonl',records.split('\n')[0]);
  assert.equal(importSessionTranscript(partial,true,'claude').successfulResults,0);
  const native=write('private-history.jsonl',JSON.stringify({type:'user',sessionId:id,message:{content:'not a stdout export'}}));
  assert.throws(()=>importSessionTranscript(native,true,'claude'),/No supported Claude Code/);
  if(process.platform!=='win32'){
    const linked=path.join(path.dirname(file),'hardlink.jsonl');
    fs.linkSync(file,linked);
    assert.throws(()=>importSessionTranscript(linked,true,'claude'),/regular local/);
  }
});

test('the shared captures give the counts that the Godot edition is held to as well',t=>{
  const {cases}=JSON.parse(fs.readFileSync(path.join(__dirname,'../editions/godot/tests/fixtures/capture-parity.json'),'utf8'));
  assert.ok(cases.length>30);
  const write=temp(t);
  for(const {name,tool,text,found} of cases){
    const file=write('case.jsonl',text);
    if(found.error)assert.throws(()=>importSessionTranscript(file,true,tool),{message:found.error},name);
    else assert.deepEqual(importSessionTranscript(file,true,tool),found,name);
    assert.ok(!JSON.stringify(found).includes('secret'),name);
  }
});
