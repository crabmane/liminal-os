import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
const require=createRequire(import.meta.url);
const {HarnessHub}=require('../src/harness/desktop');
const display=require('../src/core/display');
const {tempDir}=require('./tempdir');
const until=async(ok,msg)=>{for(let i=0;i<400;i++){const v=ok();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(msg);};

import {sumSelected} from '../src/ui/spreadsheet-panel.mjs';
test('actual Station spreadsheet textarea rejects paste/drop-shaped multiline rather than concatenating',async t=>{
 keepGlobals(t,'window','document');
 const a={id:'sheet-a',root:tempDir('sheet-a-'),paused:true},b={id:'sheet-b',root:tempDir('sheet-b-'),paused:true};
 let active=a,passive,holdHarness,enteredHarness;
 const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());hub.open(a.id,a.root,{paused:true});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});
 const call=async(name,...args)=>{
  if(name==='summary')return {worldId:active.id,worldLabel:active.id,projects:[],receipts:[],jobs:[],paused:true,events:[]};
  if(name==='displayGet')return {prefs:display.normalize(),gpu:{drawing:true}};
  if(name==='harnessState'&&holdHarness){enteredHarness();await holdHarness;}
  if(Object.hasOwn(api,name))return api[name](...args);throw Error('unexpected '+name);
 };
 window.mall={call,scopedCall:async(scope,name,...args)=>{if(scope!==active.id)throw Error('World changed.');return call(name,...args);},onUpdate:fn=>{passive=fn;},onHarness:()=>{}};
 await import('../src/ui/app.mjs?spreadsheet-station');
 const panel=document.getElementById('panel'),btn=s=>[...panel.querySelectorAll('button')].find(b=>b.textContent===s);
 btn('Spreadsheet').click();const sheet=await until(()=>panel.querySelector('.local-spreadsheet'),'sheet open');
 const cell=sheet.querySelector('[aria-label="Cell A1"]'),flag=sheet.querySelector('[aria-label="Select A1"]');assert.equal(cell.tagName,'TEXTAREA');assert.equal(cell.getAttribute('rows'),'1');
 flag.checked=true;
 for(const [value,inputType] of [['1\n2','insertFromPaste'],['3\r\n4','insertFromDrop']]){
  cell.value=value;const e=new window.Event('input',{bubbles:true});Object.defineProperty(e,'inputType',{value:inputType});cell.dispatchEvent(e);
  btn('Sum selected cells').click();assert.match(sheet.textContent,/Use single-line bounded cells/);
  btn('Save spreadsheet').click();await until(()=>sheet.textContent.includes('Invalid cell'),'invalid save refused');assert.equal(api.harnessSpreadsheet().revision,null);
  await new Promise(r=>setImmediate(r));
 }
 cell.value='0.1';cell.dispatchEvent(new window.Event('input',{bubbles:true}));
 const cell2=sheet.querySelector('[aria-label="Cell B1"]');cell2.value='0.2';sheet.querySelector('[aria-label="Select B1"]').checked=true;
 btn('Sum selected cells').click();assert.match(sheet.textContent,/SUM: 0.3/);assert.equal(sumSelected(['0.1','0.2']),'0.3');
 btn('Save spreadsheet').click();await until(()=>sheet.textContent.includes('Spreadsheet saved.'),'save');assert.equal(api.harnessSpreadsheet().cells[0][0],'0.1');
 const oldSave=btn('Save spreadsheet');let resume;holdHarness=new Promise(r=>resume=r);const entered=new Promise(r=>enteredHarness=r);active=b;const updating=passive();await entered;
 try{assert.equal(sheet.textContent,'');assert.equal(cell.value,'');oldSave.click();}finally{resume();await updating;holdHarness=null;}
 assert.equal(api.harnessSpreadsheet().revision,null);active=a;await passive();assert.equal(api.harnessSpreadsheet().cells[0][0],'0.1');
});
