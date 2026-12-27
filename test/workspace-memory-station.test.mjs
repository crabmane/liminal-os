import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {supported} from '../src/harness/workspace-inventory.js';
import {tempDir} from './tempdir.js';
const source='  zephyrunique literal text.\r\nSecond line.\r\n',body='zephyrunique literal text.\nSecond line.';
const digest=s=>createHash('sha256').update(s).digest('hex');
test('actual Station explicit preview, exact normalized Memory review, separate save and stale detached review/changed source refusal',{skip:!supported()},async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const world={id:'A',root:tempDir('workspace-memory-station-'),paused:true},hub=new HarnessHub(),api=hub.actions(()=>world);t.after(()=>hub.closeAll());
 const p=api.harnessProjectCreate({name:'Selected'}),q=api.harnessProjectCreate({name:'Other'}),h=hub.worlds.get(world.id).harness,file=path.join(h.project(p.id).workspace,'README.md');fs.writeFileSync(file,source);
 let previewCalls=0,reviewCalls=0,saveCalls=0,holdReview=false,release=null,lastReview=null;
 window.mall={call:async(name,...args)=>{
  if(name==='summary')return {worldId:world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
  if(name==='harnessWorkspacePreview')previewCalls++;
  if(name==='harnessWorkspaceMemoryReview'){reviewCalls++;const r=api[name](...args);lastReview=r;if(holdReview)return new Promise(resolve=>release=()=>resolve(r));return r;}
  if(name==='harnessWorkspaceMemorySave')saveCalls++;
  return api[name](...args);
 },scopedCall:async(scope,name,...args)=>{assert.equal(scope,world.id);return window.mall.call(name,...args);},onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?workspace-memory-actual');
 const panel=document.getElementById('panel'),btn=name=>[...panel.querySelectorAll('button')].find(b=>b.textContent===name),literal=()=>panel.querySelector('[aria-label="Literal file text"]'),reviewBody=()=>panel.querySelector('[aria-label="Exact reviewed Memory body"]');
 const until=async(pred,msg)=>{for(let i=0;i<400;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}assert.fail(msg+' '+panel.textContent);};
 async function open(){await until(()=>document.querySelector('[data-district="engineering"]'),'map');document.querySelector('#district-strip [data-district="engineering"]').click();btn('Engineering Evidence').click();
  await until(()=>btn('Open Engineering Evidence'),'panel');btn('Open Engineering Evidence').click();await until(()=>btn('Read safe workspace inventory'),'roster');}
 function choose(id){const select=panel.querySelector('[aria-label="Engineering evidence project"]');select.querySelector('option[selected]')?.removeAttribute('selected');select.querySelector('option[value="'+id+'"]').selected=true;select.dispatchEvent(new window.Event('change'));}
 async function scan(){choose(p.id);btn('Read safe workspace inventory').click();await until(()=>btn('Preview README.md as text')&&!btn('Preview README.md as text').disabled,'eligible file');return btn('Preview README.md as text');}
 async function preview(){const control=await scan();control.click();await until(()=>literal()&&btn('Review saving this text to project Memory'),'preview');return control;}
 async function review(){btn('Review saving this text to project Memory').click();await until(()=>reviewBody()&&btn('Save reviewed text to project Memory'),'review exact body');}
 await open();const stalePreview=await preview();const staleReview=btn('Review saving this text to project Memory');assert.equal(literal().textContent,source);assert.equal(reviewCalls,0);assert.equal(saveCalls,0);assert.equal(h.memory.count(),0);
 await review();assert.equal(reviewBody().textContent,body);assert.match(panel.textContent,new RegExp(digest(source)));assert.match(panel.textContent,new RegExp(digest(body)));assert.match(panel.textContent,/does not change access to the original workspace file/);assert.match(panel.textContent,/authorized workspace tools or user copies and ordinary ingestion may still read or share/);assert.match(panel.textContent,/not content-wide data-loss prevention/);assert.equal(saveCalls,0);assert.equal(h.memory.count(),0);
 // Old controls retained from this very same still-mounted holder must
 // never adopt a newer inventory/draft after clear and project A→B→A.
 const staleSave=btn('Save reviewed text to project Memory'),staleBody=reviewBody();
 btn('Clear text preview').click();assert.equal(staleBody.textContent,'');for(const old of [stalePreview,staleReview,staleSave]){assert.equal(old.disabled,true);assert.equal(old.textContent,'');assert.equal(old.isConnected,false);}choose(q.id);choose(p.id);
 const currentPreview=await scan(),beforePreview=previewCalls;
 stalePreview.dispatchEvent(new window.Event('click',{bubbles:true}));await new Promise(r=>setTimeout(r,15));
 assert.equal(previewCalls,beforePreview,'old detached Preview cannot consume newer row ticket');assert.equal(currentPreview.disabled,false);
 currentPreview.click();await until(()=>literal()&&btn('Review saving this text to project Memory'),'new preview');
 const currentReview=btn('Review saving this text to project Memory'),beforeReview=reviewCalls;
 staleReview.dispatchEvent(new window.Event('click',{bubbles:true}));await new Promise(r=>setTimeout(r,15));
 assert.equal(reviewCalls,beforeReview,'old detached Review cannot adopt newer draft');assert.equal(currentReview.disabled,false);
 await review();const currentSave=btn('Save reviewed text to project Memory');
 staleSave.dispatchEvent(new window.Event('click',{bubbles:true}));await new Promise(r=>setTimeout(r,15));
 assert.equal(saveCalls,0,'old detached Save cannot consume newer receipt');assert.equal(h.memory.count(),0);assert.equal(currentSave.disabled,false);assert.equal(reviewBody().textContent,body);
 // Owner reviewed but did not save: old detached button and body cannot persist or write.
 const oldButton=btn('Save reviewed text to project Memory'),oldBody=reviewBody();
 document.getElementById('desktop-open').click();assert.equal(oldBody.textContent,'');oldButton.click();assert.equal(saveCalls,0);assert.equal(h.memory.count(),0);
 assert.throws(()=>api.harnessWorkspaceMemorySave(lastReview.worldId,lastReview.scope,{saveTicket:lastReview.saveTicket,receipt:lastReview.receipt}));
 await open();await preview();holdReview=true;release=null;btn('Review saving this text to project Memory').click();await until(()=>release,'held review');
 const stale=lastReview;document.getElementById('desktop-open').click();release();await new Promise(r=>setTimeout(r,20));
 assert.equal(reviewBody(),null);assert.equal(saveCalls,0);assert.throws(()=>api.harnessWorkspaceMemorySave(stale.worldId,stale.scope,{saveTicket:stale.saveTicket,receipt:stale.receipt}));
 holdReview=false;await open();await preview();await review();fs.writeFileSync(file,source.replace('literal','altered'));btn('Save reviewed text to project Memory').click();
 await until(()=>panel.textContent.includes('Memory save not confirmed'),'changed source refused');assert.equal(h.memory.count(),0);assert.equal(saveCalls,1);
 fs.writeFileSync(file,source);await preview();await review();const originalReview=reviewBody();btn('Save reviewed text to project Memory').click();
 await until(()=>panel.textContent.includes('Saved one reviewed document'),'explicit saved');assert.equal(h.memory.count(),1);assert.equal(originalReview.textContent,'');assert.equal(saveCalls,2);
 const record=h.memory.list({scope:'project',ownerId:p.id}).memories[0];assert.equal(record.body,body);assert.equal(h.memory.list({scope:'project',ownerId:q.id}).total,0);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);
});
