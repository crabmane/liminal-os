import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'overlay-world-'));for(const id of ['one','two'])fs.mkdirSync(path.join(root,id));
 let selected='one';const hub=new HarnessHub({chat:async()=>assert.fail('No inference')});t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 const api=hub.actions(()=>({id:selected,root:path.join(root,selected),paused:true}));
 return {hub,api,world:()=>selected,move:id=>{selected=id;}};
}
const until=async(fn,label)=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
test('actual Calendar and DreamNotes private records/drafts disappear at accepted held world summary, passive refresh preserves edits, detached late note read cannot repaint',async t=>{
 keepGlobals(t,'window','document');
 const f=fixture(t);f.api.harnessProjectCreate({name:'Project one'});
 const note=f.api.harnessNoteCreate({scope:'colony',projectId:null,title:'PRIVATE_NOTE_TITLE',body:'PRIVATE_NOTE_BODY'});
 f.api.harnessCalendarChange({op:'create',expectedRevision:f.api.harnessCalendar().revision,title:'PRIVATE_APPOINTMENT',start:Date.UTC(2027,1,1,13),end:Date.UTC(2027,1,1,14)});
 const h=f.hub.worlds.get('one').harness,count=h.get('SELECT total_changes() n').n;
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let update,holdRefresh=false,releaseRefresh,holdNote=false,releaseNote;const calls=[];
 const call=async(name,...args)=>{
  calls.push([name,...args]);
  if(name==='summary')return {worldId:f.world(),worldLabel:f.world(),projects:[],receipts:[],jobs:[],events:[],paused:true};
  if(name==='harnessState'&&holdRefresh)return new Promise(resolve=>releaseRefresh=()=>resolve({agents:[],tasks:[],projects:[]}));
  if(name==='displayGet')return {prefs:{},gpu:{}};
  if(Object.hasOwn(f.api,name)){const result=f.api[name](...args);if(name==='harnessNote'&&holdNote)return new Promise(resolve=>releaseNote=()=>resolve(result));return result;}
  throw Error('Unavailable');
 };
 window.mall={call,scopedCall:(w,...args)=>{if(w!==f.world())throw Error('Foreign world');return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?world-overlay-invalidation');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),field=x=>panel.querySelector('[aria-label="'+x+'"]');
 const launch=async id=>{document.getElementById('desktop-open').click();const b=await until(()=>panel.querySelector('[data-launch-app="'+id+'"]'),'launcher '+id);b.click();};
 const switchHeld=async id=>{
   f.move(id);holdRefresh=true;releaseRefresh=null;const p=update();await until(()=>releaseRefresh,'held harness refresh');return {finish:async()=>{holdRefresh=false;releaseRefresh();await p;}};
 };
 await launch('calendar');await until(()=>btn('PRIVATE_APPOINTMENT'),'calendar data');
 field('Appointment title').value='PRIVATE_CALENDAR_DRAFT';const calendarField=field('Appointment title');await update();
 assert.equal(field('Appointment title'),calendarField);assert.equal(calendarField.value,'PRIVATE_CALENDAR_DRAFT');
 const oldCalendar=panel.querySelector('.local-calendar'),go=await switchHeld('two');
 assert.equal(oldCalendar.isConnected,false);assert.equal(panel.querySelector('.local-calendar'),null);assert.doesNotMatch(panel.textContent,/PRIVATE_APPOINTMENT/);assert.equal(field('Appointment title'),null);
 await go.finish();f.move('one');await update();
 await launch('notes');await until(()=>btn('PRIVATE_NOTE_TITLE'),'notebook data');btn('PRIVATE_NOTE_TITLE').click();await until(()=>field('Note body')?.value==='PRIVATE_NOTE_BODY','private note read');
 field('Note body').value='PRIVATE_UNSAVED_NOTE';const noteField=field('Note body');await update();assert.equal(field('Note body'),noteField);assert.equal(noteField.value,'PRIVATE_UNSAVED_NOTE');
 const oldNotes=panel.querySelector('.dream-notes'),next=await switchHeld('two');assert.equal(oldNotes.isConnected,false);assert.equal(field('Note body'),null);assert.doesNotMatch(panel.textContent,/PRIVATE_NOTE_TITLE/);await next.finish();
 f.move('one');await update();await launch('notes');await until(()=>btn('PRIVATE_NOTE_TITLE'),'reopened notebook');
 holdNote=true;btn('PRIVATE_NOTE_TITLE').click();await until(()=>releaseNote,'held note');
 const last=await switchHeld('two');releaseNote();await new Promise(r=>setImmediate(r));assert.equal(panel.querySelector('.dream-notes'),null);assert.doesNotMatch(panel.textContent,/PRIVATE_NOTE_TITLE|PRIVATE_NOTE_BODY/);await last.finish();
 assert.equal(h.get('SELECT total_changes() n').n,count);assert.equal(f.hub.worlds.size,1);assert.equal(calls.filter(([name])=>['harnessCalendarChange','harnessNoteUpdate','harnessNoteCreate'].includes(name)).length,0);
});
