import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {FINDER_SHORTCUT_CHOICES,finderShortcutMatches} from '../src/ui/finder-shortcut.mjs';
const require=createRequire(import.meta.url);
const display=require('../src/core/display.js');
const {removeLater}=require('./tempdir.js');

test('fixed Finder binding options preserve the rest of the device profile; old and malformed profiles use default',()=>{
  assert.deepEqual(FINDER_SHORTCUT_CHOICES,display.CHOICES.finderShortcut);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-shortcut-'));removeLater(dir);
  fs.writeFileSync(path.join(dir,display.FILE),JSON.stringify({motion:'reduce',desktopPins:['memory']}));
  assert.equal(display.load(dir).finderShortcut,'standard');
  const previous=display.load(dir);
  for(const binding of FINDER_SHORTCUT_CHOICES){
    const chosen=display.save(dir,display.merge(previous,{finderShortcut:binding}));
    assert.deepEqual(chosen,{...previous,finderShortcut:binding});
    assert.deepEqual(display.load(dir),chosen);
    for(const invalid of ['Ctrl+Q','F6','constructor','__proto__',null,[],{action:'dispatch'}])
      assert.deepEqual(display.merge(chosen,{finderShortcut:invalid}),chosen);
  }
  fs.writeFileSync(path.join(dir,display.FILE),JSON.stringify({finderShortcut:'arbitrary'}));
  assert.equal(display.load(dir).finderShortcut,'standard');
});

test('only the selected window-local chord matches, with no typing, repeat, IME or mixed modifiers',()=>{
  const base={key:'k',ctrlKey:true};
  assert.equal(finderShortcutMatches(base,'standard'),true);
  assert.equal(finderShortcutMatches({...base,ctrlKey:false,metaKey:true},'standard'),true);
  assert.equal(finderShortcutMatches({...base,key:'K',shiftKey:true},'shifted'),true);
  assert.equal(finderShortcutMatches({...base,ctrlKey:false,metaKey:true,key:'K',shiftKey:true},'shifted'),true);
  assert.equal(finderShortcutMatches(base,'shifted'),false);
  assert.equal(finderShortcutMatches({...base,shiftKey:true},'standard'),false);
  assert.equal(finderShortcutMatches(base,'disabled'),false);
  for(const refused of [
    {key:'p'},{ctrlKey:false},{metaKey:true},{altKey:true},{repeat:true},{isComposing:true},
    {defaultPrevented:true},{getModifierState:()=>true},{target:{closest:()=>({})}}
  ])assert.equal(finderShortcutMatches({...base,...refused},'standard'),false,JSON.stringify(refused));
});

test('actual Station loads saved chord, changes it in Comfort, opens Finder only on current binding and keeps Find accessible',async t=>{
  keepGlobals(t,'window','document');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-shortcut-mounted-'));removeLater(dir);
  const starting=display.save(dir,display.normalize({finderShortcut:'shifted',lighting:'dusk',desktopPins:['memory']}));
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  let focused;
  window.Element.prototype.focus=function(){focused=this;};
  Object.defineProperty(document,'activeElement',{configurable:true,get:()=>focused});
  const $=id=>document.getElementById(id),dialog=$('finder-dialog'),find=$('finder-open'),panel=$('panel');
  dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
  const calls=[];
  const reply=()=>{const prefs=display.load(dir);return {prefs,appearance:display.appearanceText(prefs),gpu:{drawing:true}};};
  let hold=false,release,fail=false;
  window.mall={call:async(name,...args)=>{
    calls.push([name,...args]);
    if(name==='summary')return {worldId:'w1',worldLabel:'World',projects:[],receipts:[],jobs:[],paused:false,events:[]};
    if(name==='displayGet')return reply();
    if(name==='cinematicGet')return {opening:false,closing:false,tutorial:false,shortened:false};
    if(name==='presenceGet')return {prefs:{on:false,world:false},available:false,state:'off',code:0,preview:{plain:['a'],world:['b']}};
    if(name==='displaySet'){
      if(fail){fail=false;throw Error('write denied');}
      display.save(dir,display.merge(display.load(dir),args[0]));
      const saved=reply();
      if(hold){hold=false;return new Promise(resolve=>release=()=>resolve(saved));}
      return saved;
    }
    throw Error(name);
  },onUpdate:()=>{}};
  const key=(target,value,extra={})=>{
    const event=Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:value,...extra});
    target.dispatchEvent(event);return event;
  };
  const until=async(fn,why)=>{for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(why);};
  const openSettings=async()=>{key(window,'?');await until(()=>panel.querySelector('.settings'),'settings');};
  const pick=mode=>{const el=$('display-finderShortcut-'+mode);el.checked=true;el.dispatchEvent(new window.Event('change'));return el;};
  const observe=mode=>until(()=>display.load(dir).finderShortcut===mode&&
    panel.querySelector('#display-finderShortcut-'+mode)?.checked===true&&
    panel.querySelector('.keys dt')?.textContent===({
       standard:'Ctrl / Cmd + K',shifted:'Ctrl / Cmd + Shift + K',disabled:'Shortcut off'
    })[mode],'confirmed selection '+mode);
  await import('../src/ui/app.mjs?finder-shortcuts');
  assert.equal(find.getAttribute('aria-keyshortcuts'),'Control+Shift+k Meta+Shift+k','read saved binding on actual startup');
  assert.match(find.title,/Shift/);
  calls.length=0;
  key(window,'k',{ctrlKey:true});assert.ok(!dialog.open);
  // Future idle-court integration consumes wake events in capture; this
  // direct open-dialog guard also refuses a shortcut before that handler.
  const idle=document.createElement('dialog');idle.id='idle-court';idle.open=true;document.body.append(idle);
  key(window,'K',{ctrlKey:true,shiftKey:true});assert.ok(!dialog.open,'no navigation while idle dialog is open');
  idle.remove();
  key(window,'K',{ctrlKey:true,shiftKey:true});assert.ok(dialog.open);
  dialog.dispatchEvent(new window.Event('cancel',{cancelable:true}));assert.ok(!dialog.open);
  key(window,'K',{metaKey:true,shiftKey:true});assert.ok(dialog.open);
  dialog.dispatchEvent(new window.Event('cancel',{cancelable:true}));assert.ok(!dialog.open);
  assert.deepEqual(calls,[],'shortcut is navigation only');
  await openSettings();
  assert.ok($('display-finderShortcut-shifted').hasAttribute('checked'));
  assert.equal(panel.querySelector('.keys dt').textContent,'Ctrl / Cmd + Shift + K');
  key($('appearance-import'),'K',{ctrlKey:true,shiftKey:true});assert.ok(!dialog.open,'typed text field never opens Finder');
  pick('standard');await observe('standard');
  assert.equal(find.getAttribute('aria-keyshortcuts'),'Control+k Meta+k');
  assert.deepEqual(display.load(dir),{...starting,finderShortcut:'standard'});
  key(window,'K',{ctrlKey:true,shiftKey:true});assert.ok(!dialog.open);
  key(window,'k',{ctrlKey:true});assert.ok(dialog.open);
  dialog.dispatchEvent(new window.Event('cancel',{cancelable:true}));assert.ok(!dialog.open);
  assert.ok(panel.querySelector('.settings'),'return to settings after navigation modal');
  pick('disabled');await observe('disabled');
  assert.equal(find.hasAttribute('aria-keyshortcuts'),false);
  key(window,'k',{ctrlKey:true});key(window,'K',{metaKey:true,shiftKey:true});assert.ok(!dialog.open);
  find.click();assert.ok(dialog.open,'always retain the explicit button');
  dialog.dispatchEvent(new window.Event('cancel',{cancelable:true}));assert.ok(!dialog.open);
  // A detached choice must not save. The old held success cannot repaint a newer choice.
  const detached=$('display-finderShortcut-shifted');
  key(window,'Escape');await until(()=>!panel.querySelector('.settings'),'closed');
  const count=calls.filter(c=>c[0]==='displaySet').length;
  detached.checked=true;detached.dispatchEvent(new window.Event('change'));
  assert.equal(calls.filter(c=>c[0]==='displaySet').length,count);
  await openSettings();
  hold=true;pick('shifted');await until(()=>release,'held success');
  key(window,'Escape');await until(()=>!panel.querySelector('.settings'),'closed pending');
  await openSettings();pick('standard');await observe('standard');
  release();await new Promise(r=>setTimeout(r,0));
  assert.equal(find.getAttribute('aria-keyshortcuts'),'Control+k Meta+k');
  assert.equal(panel.querySelector('.keys dt').textContent,'Ctrl / Cmd + K');
  fail=true;pick('disabled');await until(()=>/Change failed/.test($('display-save-status').textContent),'failed write reconciled');
  assert.equal(display.load(dir).finderShortcut,'standard');
  assert.equal(find.getAttribute('aria-keyshortcuts'),'Control+k Meta+k');
  assert.ok($('display-finderShortcut-standard').checked);
  assert.ok(calls.filter(c=>c[0]==='displaySet').every(c=>Object.keys(c[1]).join()==='finderShortcut'));
});
