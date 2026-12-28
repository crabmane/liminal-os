import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { settingsPanel } from '../src/ui/settings-panel.mjs';

const require = createRequire(import.meta.url);
const display = require('../src/core/display.js');
const cinematic = require('../src/core/cinematic.js');
const idle = () => new Promise(resolve => setImmediate(resolve));

function fixture(t, initial = {}) {
  keepGlobals(t, 'window', 'document');
  const { window } = parseHTML('<!doctype html><html><body></body></html>');
  Object.assign(globalThis, { window, document: window.document });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cinematic-settings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  cinematic.save(dir, initial);
  const node = (tag, value, attrs = {}) => {
    const e = document.createElement(tag);
    if (value != null) e.textContent = value;
    for (const [k,v] of Object.entries(attrs)) if (typeof v === 'boolean') e[k]=v; else if (v != null) e.setAttribute(k,v);
    return e;
  };
  const writes = [], calls = [];
  // These hooks produce transport failures or delays only. All successful
  // values come from the real canonical on-disk preferences API.
  const transport = {
    read: () => cinematic.load(dir),
    write: change => cinematic.save(dir, cinematic.merge(cinematic.load(dir), change)),
  };
  const call = async (name, change) => {
    calls.push(name);
    if (name === 'displayGet') return { prefs:display.normalize({}), gpu:{drawing:true} };
    if (name === 'presenceGet') return { prefs:{on:false,world:false}, available:true, state:'off', code:0, preview:{plain:[],world:[]} };
    if (name === 'cinematicGet') return transport.read();
    if (name === 'cinematicSet') { writes.push(change); return transport.write(change); }
    throw Error(name);
  };
  const open = async (mount=true, more={}) => {
    if (mount) document.body.replaceChildren(); // An explicit close/reopen detaches the old holder.
    const panel = await settingsPanel({
      call, say:() => {}, node,
      button:(label,fn) => { const b=node('button',label); b.addEventListener('click',fn); return b; },
      row:(...items) => { const r=node('div'); r.append(...items); return r; },
      text:value => node('p',value),
      resumeOrientation:async () => {}, ...more,
    });
    if (mount) document.body.replaceChildren(panel);
    const part = panel.querySelector('[data-setting="cinematics"]');
    const input = name => part.querySelector('#cinematic-'+name);
    const buttons = [...part.querySelectorAll('button')];
    const state = () => ['opening','closing','tutorial','reduced'].map(name=>input(name).checked);
    const fire = (name,value) => { input(name).checked=value; input(name).dispatchEvent(new window.Event('change')); };
    const notice = () => part.querySelector('[role="status"]').textContent;
    return { panel, input, buttons, state, fire, notice };
  };
  return { open, writes, calls, transport, saved:()=>cinematic.load(dir) };
}

test('Comfort loads persisted non-default arrival settings and shows canonical saved values on reopen', async t => {
  const f = fixture(t,{opening:false,closing:false,tutorial:false,shortened:true,openingSeen:true});
  let v = await f.open();
  assert.deepEqual(v.state(),[false,false,false,true]);
  assert.ok(f.calls.includes('cinematicGet'));
  assert.deepEqual(f.writes,[],'opening never changes preferences');
  v.fire('opening',true);
  await idle();
  assert.equal(f.saved().opening,true);
  assert.match(v.notice(),/saved/);
  assert.deepEqual(v.state(),[true,false,false,true]);
  assert.deepEqual(f.writes,[{opening:true}]);
  // The actual canonical reply may differ from the optimistic control.
  const write=f.transport.write;
  f.transport.write=change=>write({...change,shortened:false});
  v.fire('tutorial',true);
  await idle();
  assert.deepEqual(v.state(),[true,false,true,false]);
  v.buttons.find(b=>b.textContent==='Replay arrival').click();
  await idle();
  assert.equal(f.saved().openingSeen,false);
  v=await f.open();
  assert.deepEqual(v.state(),[true,false,true,false]);
  write({shortened:true}); // An independently saved local preference is read on a genuine reopen.
  v=await f.open();
  assert.deepEqual(v.state(),[true,false,true,true]);
});

test('a failed write reads canonical preferences back instead of showing an optimistic value', async t => {
  const f=fixture(t,{opening:false,shortened:true});
  const v=await f.open();
  const write=f.transport.write;
  f.transport.write=()=>{throw Error('disk unavailable');};
  v.fire('opening',true);
  await idle();
  assert.equal(v.input('opening').checked,false);
  assert.equal(f.saved().opening,false);
  assert.match(v.notice(),/could not be confirmed.*saved choices/);
  assert.equal(v.input('opening').disabled,false);
  // A corrupted response after a real commit still requires a read-back.
  f.transport.write=change=>{write(change);return {};};
  v.fire('opening',true);
  await idle();
  assert.equal(v.input('opening').checked,true);
  assert.equal(f.saved().opening,true);
  assert.match(v.notice(),/saved choices/);
});

test('an unavailable or malformed local preference response disables only cinematic controls', async t => {
  const f=fixture(t);
  f.transport.read=()=>({opening:'true'});
  const v=await f.open();
  assert.match(v.notice(),/unavailable/);
  assert.equal(v.input('opening').disabled,true);
  assert.ok(v.buttons.every(b=>b.disabled));
  assert.equal(v.panel.querySelector('#display-motion-reduce').disabled,false);
  v.fire('opening',false);
  await idle();
  assert.deepEqual(f.writes,[]);
});

test('reopening while a save is pending waits for the canonical result; detached panels cannot write',async t=>{
  const f=fixture(t,{opening:false});
  const old=await f.open();
  const write=f.transport.write;
  let resolve;
  f.transport.write=change=>new Promise(done=>{resolve=()=>done(write(change));});
  old.fire('opening',true);
  await idle();
  assert.equal(old.input('opening').disabled,true);
  old.fire('tutorial',false); // A queued/programmatic change while saving is ignored.
  assert.deepEqual(f.writes,[{opening:true}]);
  const current=await f.open();
  await idle();
  assert.equal(current.input('opening').disabled,true,'unrelated settings remain accessible while arrival preferences wait');
  assert.match(current.notice(),/(?:Saving|Loading) arrival preferences/);
  resolve();
  await idle();
  assert.equal(current.input('opening').checked,true);
  assert.equal(current.input('tutorial').checked,true);
  assert.equal(current.input('opening').disabled,false);
  old.fire('opening',false);
  await idle();
  assert.deepEqual(f.writes,[{opening:true}]);
  assert.equal(f.saved().opening,true);
});

test('a discarded passive redraw does not reread or disable the mounted section and still receives canonical saves',async t=>{
  const f=fixture(t,{opening:false});
  const old=await f.open();
  const reads=f.calls.filter(name=>name==='cinematicGet').length;
  const discarded=await f.open(false);
  assert.equal(old.input('opening').disabled,false);
  assert.equal(f.calls.filter(name=>name==='cinematicGet').length,reads);
  old.fire('opening',true);
  await idle();
  assert.equal(old.input('opening').checked,true);
  assert.equal(discarded.input('opening').checked,true);
  assert.deepEqual(f.writes,[{opening:true}]);
});

test('Comfort offers End shift and quit and a separate replay, and says what closing does', async t => {
  const f=fixture(t,{closing:false}), pressed=[];
  const v=await f.open(true,{endShift:() => pressed.push('end'), replayDeparture:() => pressed.push('replay')});
  const press=label=>v.buttons.find(b=>b.textContent===label).click();
  press('Replay departure');
  assert.deepEqual(pressed,['replay'],'a replay never reaches the button that quits');
  press('End shift and quit');
  assert.deepEqual(pressed,['replay','end']);
  assert.deepEqual(f.writes,[],'neither button changes a saved choice');
  const said=v.panel.querySelector('[data-setting="cinematics"]').textContent;
  assert.match(said,/never runs past five/);
  assert.match(said,/Text you typed but did not save is not kept/);
  assert.match(said,/Closing the window or quitting from the system is always immediate/);
});
