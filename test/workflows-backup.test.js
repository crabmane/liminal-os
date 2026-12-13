const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {Mall}=require('../src/core/shift'),{Workflows}=require('../src/core/workflows');
const {exportBackup,inspectBackup,restoreBackup}=require('../src/core/backup');
function make(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-release-')), profile=path.join(dir,'profile');
  const mall=new Mall(profile);
  const workflow=new Workflows(mall);
  t.after(()=>{mall.close();fs.rmSync(dir,{recursive:true,force:true});});
  return {dir,profile,mall,workflow};
}
test('versioned workflow preview, execution, and side-effect-free replay with project-scoped notes',t=>{
  const {mall,workflow}=make(t),a=mall.claim('single'),b=mall.claim('two');
  const v1=workflow.save({name:'Night review',criterion:'Broken link followed up'});
  const v2=workflow.save({name:'Night review',criterion:'Patch must pass',previous:v1.id});
  assert.equal(v2.version,2);
  const dry=workflow.dryRun(a.id,v2.id);
  assert.equal(dry.network,false);
  assert.equal(mall.summary().receipts.length,0);
  assert.throws(()=>workflow.execute(a.id,{id:v2.id,approved:false}),/approve/);
  const r=workflow.execute(a.id,{id:v2.id,approved:true});
  assert.equal(r.receipt.status,'review');
  assert.equal(workflow.replay(a.id,r.runId).receipt.patch,r.receipt.patch);
  assert.throws(()=>workflow.replay(b.id,r.runId),/not found/);
  assert.equal(mall.summary().receipts.length,1);
  workflow.note(a.id,'Fountain inspection notes');workflow.note(b.id,'Secret from separate project');
  assert.equal(workflow.search(a.id,'fountain').length,1);
  assert.equal(workflow.search(a.id,'secret').length,0);
});
test('backup, tamper refusal, non-overwriting restore, and real SQLite reopen',t=>{
  const {dir,mall,workflow}=make(t),p=mall.claim('varied');
  const recipe=workflow.save({name:'Archival',criterion:'Evidence retained'});
  const r=workflow.execute(p.id,{id:recipe.id,approved:true});
  mall.schedule(p.id,{due:Date.now()+60000,approved:true});
  const archive=exportBackup(mall,dir);
  assert.ok(archive.files>=4);
  const output=path.join(dir,'restored');
  restoreBackup(archive.folder,output);
  assert.throws(()=>restoreBackup(archive.folder,output),/EEXIST/);
  const restored=new Mall(output);
  try{
    assert.equal(restored.snapshot(p.id).digest,mall.snapshot(p.id).digest);
    assert.equal(restored.receipt(r.receipt.id).patch,r.receipt.patch);
    assert.equal(new Workflows(restored).replay(p.id,r.runId).run.id,r.runId);
    assert.equal(restored.isPaused(),true);
    assert.equal(restored.jobs()[0].status,'cancelled');
  }finally{restored.close();}
  fs.appendFileSync(path.join(archive.folder,p.id,'README.md'),'tampered');
  assert.throws(()=>inspectBackup(archive.folder),/checksum/);
});
test('MCP stdio handshake and redacted evidence through a real child process',t=>{
  const {profile,mall}=make(t);
  const r=mall.run(mall.claim('single').id,true);
  const rows=[
    {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'smoke',version:'1'}}},
    {jsonrpc:'2.0',method:'notifications/initialized'},
    {jsonrpc:'2.0',id:2,method:'tools/list'},
    {jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'receipt_evidence',arguments:{id:r.id}}},
    {jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'shell',arguments:{command:'echo example'}}},
  ];
  const child=spawnSync(process.execPath,[path.resolve('scripts/mcp-receipts.js'),profile],
    {input:rows.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:5000});
  assert.equal(child.status,0,child.stderr);
  const results=child.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(results.length,4);
  assert.equal(results[0].result.protocolVersion,'2025-11-25');
  assert.deepEqual(results[1].result.tools.map(x=>x.name),['receipt_list','receipt_evidence']);
  assert.deepEqual(JSON.parse(results[2].result.content[0].text),
    {id:r.id,status:'review',mode:'scripted-offline',brokenBefore:1,checkedAfter:1,patchAvailable:true});
  assert.equal(results[3].error.code,-32602);
});

test('local release drafting preserves verified provenance and flags marketing claims',t=>{
  const {mall,workflow}=make(t),a=mall.claim('single'),b=mall.claim('two');
  const r=mall.run(a.id,true);
  assert.throws(()=>workflow.releaseDraft(b.id,{notes:'A note',receiptId:r.id,approved:true}),/this project/);
  assert.throws(()=>workflow.releaseDraft(a.id,{notes:'A note',receiptId:r.id,approved:false}),/approve/);
  const report=workflow.releaseDraft(a.id,{notes:'Added room labels.\n100% faster for all users.\n<button>Not active</button>',receiptId:r.id,approved:true});
  assert.deepEqual(report.flags,[2]);
  assert.match(report.markdown,/Documentation receipt #/);
  assert.match(report.markdown,/VERIFY CLAIM/);
  assert.match(report.markdown,/&lt;button&gt;/);
  assert.throws(()=>workflow.releaseRead(b.id,report.id),/not found/);
  assert.equal(workflow.list(a.id).drafts.length,1);
});

test('the desktop MCP client runs the bundled subprocess only and reads redacted evidence',async t=>{
  const {profile,mall}=make(t);
  const {mcpEvidence}=require('../src/core/mcp-client');
  const r=mall.run(mall.claim('single').id,true);
  assert.throws(()=>mcpEvidence({profile,receipt:r.id,approved:false}),/Approve/);
  const result=await mcpEvidence({profile,receipt:r.id,approved:true});
  assert.equal(result.status,'review');
  assert.equal(result.patchAvailable,true);
  assert.equal(result.patch,undefined);
});
