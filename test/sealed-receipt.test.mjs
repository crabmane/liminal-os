import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import multiverse from '../src/core/multiverse.js';
import seal from '../src/core/sealed-receipt.js';
import bridge from '../src/desktop/sealed-receipt-api.js';
import {sealedReceiptSource,sealedReceiptInbox} from '../src/ui/sealed-receipt-panel.mjs';

const {Multiverse}=multiverse;
const {sealReceipt,readReceiptFile,ReceiptInbox,listSealedReceipts}=seal;
const {sealedReceiptApi}=bridge;
function setup(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-sealed-'));
  const sourceDir=path.join(dir,'sender'),destDir=path.join(dir,'recipient');
  const sender=new Multiverse(sourceDir), b=sender.active;
  let recipient=new Multiverse(destDir);
  t.after(()=>{
    sender.close();recipient.close();
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const receipt=b.run(b.claim('single').id,true);
  const project=recipient.active.claim('single').id;
  return {dir,source:b,receipt,project,get dest(){return recipient.active;},
    reopen(){recipient.close();recipient=new Multiverse(destDir);}};
}

test('decrypts only a minimal transfer between independent installations and saves only with scoped approval',t=>{
  const f=setup(t), {source,receipt,project}=f;
  assert.notEqual(source.root,f.dest.root);
  assert.throws(()=>sealReceipt(source,{receiptId:receipt.id,approved:1}),/approve exporting/i);
  const {file,code}=sealReceipt(source,{receiptId:receipt.id,approved:true});
  const second=sealReceipt(source,{receiptId:receipt.id,approved:true});
  assert.notEqual(second.code,code);
  assert.notDeepEqual(second.file,file);
  assert.ok(!file.includes(Buffer.from('checked')));
  const other=f.dest.claim('two').id;
  const inbox=new ReceiptInbox();
  assert.throws(()=>inbox.preview(f.dest,project,{file,code,approved:false}),/approve opening/i);
  const p=inbox.preview(f.dest,project,{file,code,approved:true});
  const params={token:p.token,fingerprint:p.fingerprint,approved:true};
  assert.deepEqual(Object.keys(p.summary),['id','receipt','status','checkedAt','before','after']);
  assert.equal(p.summary.receipt,receipt.id);
  assert.deepEqual(p.summary.before,{checked:1,broken:1});
  assert.deepEqual(p.summary.after,{checked:1,broken:0});
  assert.equal(p.summary.status,receipt.status);
  assert.deepEqual(listSealedReceipts(f.dest,project),[]);
  assert.throws(()=>inbox.import(f.dest,project,{...params,approved:1}),/approve importing/i);
  assert.throws(()=>inbox.import(f.dest,project,{...params,fingerprint:'a'.repeat(64)}),/exact receipt/i);
  assert.throws(()=>inbox.import(f.dest,other,params),/another project/i);
  const originalPreview=structuredClone(p.summary);
  p.summary.status='forged by renderer';
  assert.deepEqual(inbox.import(f.dest,project,params),{alreadyImported:false});
  assert.throws(()=>inbox.import(f.dest,project,params),/expired/i);
  assert.equal(f.dest.summary().receipts.length,0);
  assert.equal(f.dest.events()[0].kind,'sealed-receipt.imported');
  assert.deepEqual(listSealedReceipts(f.dest,other),[]);
  f.reopen();
  assert.deepEqual(listSealedReceipts(f.dest,project),[{fingerprint:p.fingerprint,summary:originalPreview}]);
  const replay=inbox.preview(f.dest,project,{file,code,approved:true});
  assert.deepEqual(inbox.import(f.dest,project,{token:replay.token,fingerprint:replay.fingerprint,approved:true}),{alreadyImported:true});
  const copy=inbox.preview(f.dest,other,{file,code,approved:true});
  assert.throws(()=>inbox.import(f.dest,other,{token:copy.token,fingerprint:copy.fingerprint,approved:true}),/already belongs/);
});

test('rejects wrong keys, damaged files, large files, redirects, stale/cancelled previews',t=>{
  const f=setup(t), {file,code}=sealReceipt(f.source,{receiptId:f.receipt.id,approved:true});
  let now=0;
  const inbox=new ReceiptInbox(()=>now);
  const open=(x=file,c=code)=>inbox.preview(f.dest,f.project,{file:x,code:c,approved:true});
  const damaged=Buffer.from(file);damaged[damaged.length-1]^=1;
  assert.throws(()=>open(file,Buffer.alloc(32).toString('base64url')),/authenticate/);
  assert.throws(()=>open(damaged),/authenticate/);
  assert.throws(()=>open(file.subarray(0,file.length-1)),/authenticate/);
  assert.throws(()=>open(Buffer.alloc(2049)),/supported encrypted receipt/);
  assert.throws(()=>readReceiptFile(f.dir),/regular encrypted receipt/);
  const original=path.join(f.dir,'normal.liminalreceipt'),hard=path.join(f.dir,'hard.liminalreceipt');
  fs.writeFileSync(original,file);
  assert.deepEqual(readReceiptFile(original),file);
  fs.linkSync(original,hard);
  assert.throws(()=>readReceiptFile(hard),/regular encrypted receipt/);
  fs.unlinkSync(hard);
  const p=open();
  now=300000;
  assert.throws(()=>inbox.import(f.dest,f.project,{token:p.token,fingerprint:p.fingerprint,approved:true}),/expired/);
  const cancel=open();
  assert.equal(inbox.discard(f.dest,f.project,cancel.token),true);
  assert.deepEqual(listSealedReceipts(f.dest,f.project),[]);
});

test('renderer exports to a new file and previews then imports through real desktop actions',async t=>{
  const f=setup(t), file=path.join(f.dir,'test.liminalreceipt');
  let current=f.source, save=file, open=file, notes='';
  const api=sealedReceiptApi({scope:()=>current,selectInput:async()=>open,selectOutput:async()=>save});
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const host=document.querySelector('main');
  const node=(tag,value,attrs={})=>{
    const n=document.createElement(tag);
    if(value!=null)n.textContent=value;
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v===true?'':String(v));
    return n;
  };
  const append=(tag,...children)=>{const n=node(tag);n.append(...children);return n;};
  let work;
  const ctx={
    node,box:(...c)=>append('div',...c),text:v=>node('p',v),
    button:(label,fn)=>{const n=node('button',label);n.addEventListener('click',()=>{work=fn();});return n;},
    say:(x)=>{notes=x;},projectId:f.project,act:async fn=>{await fn();await renderInbox();},
    call:async(name,...args)=>api.actions[name](...args)
  };
  async function renderInbox(){
    host.replaceChildren();
    await sealedReceiptInbox(host,ctx);
  }
  async function click(label){
    const control=[...host.querySelectorAll('button')].find(n=>n.textContent===label);
    assert.ok(control,label);
    control.click();await work;
  }
  host.append(sealedReceiptSource(ctx,f.receipt));
  await click('Approve encrypted export…');
  assert.equal(notes,'Encrypted file saved. Nothing was sent.');
  const auth=host.querySelector('[aria-label="New receipt code"]');
  assert.equal(auth.value.length,43);
  const code=auth.value, original=fs.readFileSync(file);
  await click('Hide receipt code');
  assert.equal(host.querySelector('[aria-label="New receipt code"]'),null);
  await click('Approve encrypted export…');
  assert.match(notes,/not overwritten/);
  assert.deepEqual(fs.readFileSync(file),original);
  save=null;
  await click('Approve encrypted export…');
  assert.match(notes,/cancelled/);

  current=f.dest;
  await renderInbox();
  const enter=()=>{host.querySelector('[aria-label="Receipt code from sender"]').value=code;};
  enter();open=null;
  await click('Approve and choose encrypted receipt…');
  assert.match(notes,/cancelled/);
  assert.equal(host.querySelector('input').value,'');
  enter();open=file;
  await click('Approve and choose encrypted receipt…');
  assert.match(host.textContent,/not a locally verified receipt/);
  assert.deepEqual(listSealedReceipts(f.dest,f.project),[]);
  await click('Cancel encrypted receipt import');
  assert.doesNotMatch(host.textContent,/not a locally verified receipt/);
  enter();await click('Approve and choose encrypted receipt…');
  await click('Approve encrypted summary import into this project');
  assert.match(host.textContent,/Imported external summary/);
  assert.equal(listSealedReceipts(f.dest,f.project).length,1);
});

test('a world change while the native file dialog is open blocks export without writing',async t=>{
  const f=setup(t), file=path.join(f.dir,'stale.liminalreceipt');
  let current=f.source, pick;
  const api=sealedReceiptApi({scope:()=>current,selectOutput:()=>new Promise(resolve=>{pick=resolve;})});
  const pending=api.actions.sealedExport({receiptId:f.receipt.id,approved:true});
  current=f.dest;
  pick(file);
  await assert.rejects(pending,/world changed/);
  assert.equal(fs.existsSync(file),false);
});
