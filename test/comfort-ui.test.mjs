import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { applyDisplay, playCue, cueFor, CUE_NAMES, lightAt } from '../src/ui/comfort.mjs';

const require = createRequire(import.meta.url);
const display = require('../src/core/display.js');

// A pretend AudioContext that records the tones asked of it. The page keeps the first one it makes,
// so both tests share one list.
const played = [];
function fakeAudio() {
  return class {
    constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
    createGain() { const ramp = () => {}; return { gain: { setValueAtTime: ramp, exponentialRampToValueAtTime: ramp }, connect: (to) => to }; }
    createOscillator() {
      const osc = { type: '', frequency: { value: 0 }, connect: (to) => to, start: () => played.push([osc.type, osc.frequency.value]), stop: () => {} };
      return osc;
    }
  };
}

test('sound cues: which events call for one, and nothing plays unless sound is on', (t) => {
  keepGlobals(t, 'AudioContext');
  assert.equal(cueFor({ type: 'approval.requested' }), 'approval');
  assert.equal(cueFor({ type: 'task.state', data: { status: 'done' } }), 'done');
  assert.equal(cueFor({ type: 'task.state', data: { status: 'failed' } }), 'failed');
  assert.equal(cueFor({ type: 'task.state', data: { status: 'running' } }), null);
  assert.equal(cueFor({ type: 'tool.call' }), null);
  assert.equal(cueFor(null), null);
  assert.deepEqual([...CUE_NAMES].sort(), [...display.CUES].sort(), 'the window and the saved choices name the same cues');

  delete globalThis.AudioContext;
  applyDisplay(display.normalize({ sound: { on: true, volume: 60 } }));
  assert.equal(playCue('done', { now: 1e6 }), false, 'no audio output: nothing, and no error');

  globalThis.AudioContext = fakeAudio();
  applyDisplay(display.normalize({ sound: { on: false, volume: 60 } }));
  assert.equal(playCue('approval', { now: 2e6 }), false, 'sound off');
  assert.equal(played.length, 0);
  assert.equal(playCue('done', { force: true, now: 2e6 }), true, 'the test button plays even with sound off');
  assert.deepEqual(played.map(([w]) => w), ['sine', 'sine', 'sine']);

  played.length = 0;
  applyDisplay(display.normalize({ sound: { on: true, volume: 60, failed: false } }));
  assert.equal(playCue('failed', { now: 3e6 }), false, 'a cue turned off stays quiet');
  assert.equal(playCue('approval', { now: 3e6 }), true);
  assert.deepEqual(played, [['triangle', 659.3], ['triangle', 880]]);
  assert.equal(playCue('done', { now: 3e6 + 300 }), false, 'a burst of events makes one sound');
  assert.equal(playCue('done', { now: 3e6 + 1300 }), true);
  applyDisplay(display.normalize({ sound: { on: true, volume: 0 } }));
  assert.equal(playCue('done', { now: 4e6 }), false, 'volume 0 plays nothing');
  applyDisplay(display.normalize());
});

test('lighting uses local wall-clock phase boundaries', () => {
  for (const [hour, minute, expected] of [[0,0,'night'],[5,59,'night'],[6,0,'dawn'],[6,59,'dawn'],
    [7,0,'day'],[17,59,'day'],[18,0,'dusk'],[19,59,'dusk'],[20,0,'night']]) {
    assert.equal(lightAt(new Date(2026, 11, 16, hour, minute)), expected);
  }
});

// The panel from the window: open it from Station tools, change choices, see the page follow them and
// each change saved; then the keys: ? opens the keyboard list, Escape closes the panel, F6 moves on.
test('Comfort and display: choices apply at once and are saved; ? Escape and F6 work', async (t) => {
  keepGlobals(t, 'window', 'document', 'AudioContext', 'Date');
  const RealDate = Date;
  let now = new RealDate(2026, 11, 16, 5, 59, 59);
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now.getTime()])); }
    static now() { return now.getTime(); }
  };
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let focused = null;
  window.Element.prototype.focus = function () { focused = this; };
  Object.defineProperty(window.document, 'activeElement', { configurable: true, get: () => focused });
  globalThis.AudioContext = fakeAudio();

  let prefs = display.normalize({ motion: 'reduce', lighting: 'dusk' });
  const sets = [];
  let holdNextSet=false, releaseHeldSet=null, failNextSet=false, failNextRead=false;
  let listener = () => {};
  const view = () => ({ prefs, appearance:display.appearanceText(prefs), gpu: { drawing: true, byEnv: false, restart: prefs.gpu === 'off' } });
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w1', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (name === 'displayGet') {if(failNextRead){failNextRead=false;throw Error('display read unavailable');}return view();}
      if (name === 'presenceGet') return { prefs: { on: false, world: false }, available: false, state: 'off', code: 0, preview: { plain: ['a'], world: ['b'] } };
      if(name==='displayAppearancePreview')return display.parseAppearance(args[0]);
      if (name === 'displaySet') {
        sets.push(args[0]); if(failNextSet){failNextSet=false;throw Error('display write unavailable');}prefs=display.merge(prefs,args[0]);
        const saved=view();
        if(holdNextSet){holdNextSet=false;return new Promise(resolve=>{releaseHeldSet=()=>resolve(saved);});}
        return saved;
      }
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  const originalInterval = globalThis.setInterval;
  let clockTick;
  globalThis.setInterval = (fn, ms, ...args) => {
    if (ms === 1000) { clockTick = fn; return { unref() {} }; }
    return originalInterval(fn, ms, ...args);
  };
  try { await import('../src/ui/app.mjs?comfort'); }
  finally { globalThis.setInterval = originalInterval; }
  const root = window.document.documentElement.dataset;
  const panel = window.document.getElementById('panel');
  const until = async (ok, label) => { for (let i = 0; i < 400; i++) { const v = ok(); if (v) return v; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const btn = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text);
  const press = (key, shiftKey = false) => {
    const e = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'key', { value: key }); Object.defineProperty(e, 'shiftKey', { value: shiftKey });
    window.dispatchEvent(e);
  };
  const pick = async (id, on = true) => {
    const input = panel.querySelector('#' + id);
    input.checked = on;
    const before = sets.length;
    input.dispatchEvent(new window.Event('change'));
    await until(() => sets.length > before, id);
    await new Promise((r) => setTimeout(r, 0)); // the saved answer is applied a moment later
  };

  await until(() => btn('Comfort and display'), 'station tools');
  assert.equal(root.motion, 'reduce', 'saved choices are applied before the first draw');
  assert.equal(root.lighting, 'dusk');
  assert.equal(root.effects, 'full');

  btn('Comfort and display').click();
  await until(() => panel.querySelector('.settings'), 'panel opened');
  assert.match(panel.textContent, /^Comfort and display/);
  assert.ok(panel.querySelector('#display-motion-reduce').hasAttribute('checked'), 'the saved choice is marked');
  assert.ok(panel.querySelector('#display-lighting-dusk').hasAttribute('checked'));
  assert.equal(panel.querySelector('#display-motion-full').hasAttribute('checked'), false);
  let shown = panel.querySelector('.settings');
  for (const aesthetic of display.CHOICES.aesthetic.slice(1)) {
    await pick('display-aesthetic-'+aesthetic);
    assert.deepEqual(sets.at(-1), { aesthetic });
    assert.equal(root.aesthetic, aesthetic);
  }
  await pick('display-aesthetic-classic');
  assert.equal(root.aesthetic, 'classic');

  const choose=(id,value)=>{
    const element=panel.querySelector('#'+id);
    for(const o of element.options)o.selected=false;
    [...element.options].find(o=>o.value===value).selected=true;
    element.dispatchEvent(new window.Event('change'));
  };
  choose('aesthetic-district','mall');
  choose('aesthetic-district-preset','midnight-ballroom');
  const holder=shown.parentElement;
  const beforeInert=sets.length;
  holder.inert=true;
  btn('Save district aesthetic').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(sets.length,beforeInert,'superseded same-holder redraw cannot initiate write');
  holder.inert=false;
  btn('Save district aesthetic').click();
  await until(()=>prefs.districtAesthetics.mall==='midnight-ballroom','saved district override');
  assert.equal(root.aesthetic,'classic','editing another district does not change current palette');
  const staleClear=btn('Clear district override'), staleSave=btn('Save district aesthetic');
  const mallButton=[...document.querySelectorAll('#district-strip button')].find(b=>b.title.includes('Infinite Mall'));
  mallButton.click();
  await until(()=>root.aesthetic==='midnight-ballroom','directory navigation applies district override');
  await until(()=>btn('Enter Storefront'),'mall room available');
  btn('Enter Storefront').click();
  await until(()=>document.body.dataset.map==='local','entered mall room');
  assert.equal(root.aesthetic,'midnight-ballroom','mapped local storefront keeps district aesthetic');
  const beforeStale=sets.length;
  assert.equal(staleClear.isConnected,false,'old control detached');
  staleClear.click();staleSave.click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(sets.length,beforeStale,'detached controls cannot initiate any display mutation');
  assert.equal(prefs.districtAesthetics.mall,'midnight-ballroom');
  assert.equal(root.aesthetic,'midnight-ballroom');
  press('c');
  await until(()=>document.body.dataset.map==='colony','returned to directory');
  const nexusButton=[...document.querySelectorAll('#district-strip button')].find(b=>b.title.includes('The Nexus'));
  nexusButton.click();
  await until(()=>root.aesthetic==='classic','directory navigation inherits global preset');
  if(!panel.querySelector('.settings')) { press('?'); await until(()=>panel.querySelector('.settings'),'settings reopened'); }
  choose('aesthetic-district','mall');
  holdNextSet=true;
  btn('Clear district override').click();
  await until(()=>releaseHeldSet!==null,'older saved response held');
  // Open another holder and make a newer explicit choice. Delivering the old
  // saved response must not repaint this newer choice or reset its controls.
  press('Escape');
  await until(()=>!panel.querySelector('.settings'),'closed pending panel');
  press('?');
  await until(()=>panel.querySelector('.settings'),'new settings');
  choose('aesthetic-district','mall');
  choose('aesthetic-district-preset','bossa-nova-lounge');
  btn('Save district aesthetic').click();
  await until(()=>prefs.districtAesthetics.mall==='bossa-nova-lounge','newer saved rule');
  mallButton.click();
  await until(()=>root.aesthetic==='bossa-nova-lounge','newer saved rule applied');
  releaseHeldSet();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(root.aesthetic,'bossa-nova-lounge','older completed reply cannot overwrite newer palette');
  nexusButton.click();
  if(!panel.querySelector('.settings')){press('?');await until(()=>panel.querySelector('.settings'),'settings reopened for current clear');}
  choose('aesthetic-district','mall');
  btn('Clear district override').click();
  await until(()=>!Object.hasOwn(prefs.districtAesthetics,'mall'),'clear district override');
  mallButton.click();
  await until(()=>root.aesthetic==='classic','cleared district inherits');
  nexusButton.click();
  // Continue in the same comfort panel using the existing controls.
  if(!panel.querySelector('.settings')) { press('?'); await until(()=>panel.querySelector('.settings'),'settings reopened after clear'); }
  shown=panel.querySelector('.settings');
  assert.ok(panel.querySelector('#display-idleMinutes-5').hasAttribute('checked'));
  assert.ok(btn('Preview Palm Court'));
  await pick('display-idleMinutes-3');
  assert.deepEqual(sets.at(-1), { idleMinutes: 3 });
  await pick('display-effects-low');
  assert.deepEqual(sets.at(-1), { effects: 'low' });
  assert.equal(root.effects, 'low', 'the page follows the choice at once');
  await pick('display-lighting-day');
  assert.equal(root.lighting, 'day');
  await pick('display-scale-125');
  assert.deepEqual(sets.at(-1), { scale: 125 });
  await pick('display-sound-on');
  assert.deepEqual(sets.at(-1), { sound: { on: true } });
  await pick('display-sound-failed', false);
  assert.deepEqual(sets.at(-1), { sound: { failed: false } });
  await pick('display-gpu-off');
  assert.deepEqual(sets.at(-1), { gpu: 'off' });
  assert.match(panel.textContent, /takes effect the next time the app starts/);
  assert.equal(panel.querySelector('.settings'), shown, 'the panel is not redrawn, so focus stays put');
  assert.deepEqual({ ...prefs, sound: undefined }, { motion: 'reduce', effects: 'low', lighting: 'day', scale: 125, idleMinutes: 3, gpu: 'off', aesthetic: 'classic', sound: undefined, districtAesthetics: {}, appearanceLibrary: [], desktopPins: [], finderShortcut:'standard', powerProfile:null });

  // A failed newer attempt must reconcile the actual saved profile, not
  // discard an earlier accepted write whose response is still held.
  holdNextSet=true;releaseHeldSet=null;
  await pick('display-aesthetic-rain-archive');
  await until(()=>releaseHeldSet!==null,'successful earlier response held');
  failNextSet=true;
  await pick('display-aesthetic-midnight-ballroom');
  await until(()=>root.aesthetic==='rain-archive','failed newer write recovered authoritative earlier value');
  assert.equal(prefs.aesthetic,'rain-archive');
  assert.equal(panel.querySelector('#display-aesthetic-rain-archive').checked,true);
  releaseHeldSet();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(root.aesthetic,'rain-archive');
  failNextSet=true;
  await pick('display-lighting-night');
  await until(()=>panel.querySelector('#display-lighting-day').checked===true,'lighting radio restored');
  assert.equal(root.lighting,'day');
  failNextSet=true;
  await pick('display-motion-full');
  await until(()=>panel.querySelector('#display-motion-reduce').checked===true,'motion radio restored');
  assert.equal(root.motion,'reduce');
  failNextSet=true;failNextRead=true;
  await pick('display-aesthetic-frutiger-aero');
  await until(()=>panel.querySelector('#display-save-status').textContent.includes('could not be confirmed'),'refresh failure explained');
  assert.equal(root.aesthetic,'rain-archive');
  assert.match(panel.querySelector('[data-setting="district-aesthetic"] [role="status"]').textContent,/unconfirmed/);
  await pick('display-aesthetic-classic');
  assert.doesNotMatch(panel.querySelector('[data-setting="district-aesthetic"] [role="status"]').textContent,/unconfirmed/);
  assert.equal(root.aesthetic,'classic');

  // Export, preview and apply use the existing authoritative profile. A
  // detached or edited preview cannot issue an import mutation.
  const previous=JSON.stringify(prefs), beforePreview=sets.length;
  const profileText=display.appearanceText(display.normalize({aesthetic:'frutiger-aero',districtAesthetics:{mall:'classic',nexus:'midnight-ballroom'}}));
  const paste=()=>panel.querySelector('#appearance-import');
  const consent=()=>panel.querySelector('#appearance-profile-approved');
  const previewStatus=()=>panel.querySelector('#appearance-profile-status').textContent;
  btn('Export appearance text').click();
  await until(()=>panel.querySelector('#appearance-export').value===display.appearanceText(prefs),'export copied exact representation');
  paste().value=profileText.replace('"schema": 1','"schema": 1, "schema": 1');
  btn('Preview appearance text').click();
  await until(()=>previewStatus().includes('duplicates'),'duplicate preview rejected');
  assert.equal(JSON.stringify(prefs),previous);
  assert.equal(sets.length,beforePreview);
  paste().value=profileText;
  btn('Preview appearance text').click();
  await until(()=>previewStatus().includes('Preview only'),'preview accepted');
  assert.equal(JSON.stringify(prefs),previous);
  assert.equal(sets.length,beforePreview);
  assert.match(panel.querySelector('#appearance-profile-preview').textContent,/Global: Frutiger Aero/);
  assert.match(panel.querySelector('#appearance-profile-preview').textContent,/Infinite Mall: Classic station/);
  btn('Apply reviewed appearance').click();
  assert.equal(sets.length,beforePreview,'confirmation required');
  consent().checked=true;
  consent().dispatchEvent(new window.Event('change'));
  paste().value=profileText.replace('frutiger-aero','rain-archive');
  btn('Apply reviewed appearance').click();
  assert.equal(sets.length,beforePreview,'changed raw text not approved');
  paste().value=profileText;paste().dispatchEvent(new window.Event('input'));
  btn('Preview appearance text').click();
  await until(()=>previewStatus().includes('Preview only'),'fresh preview accepted');
  consent().checked=true;
  consent().dispatchEvent(new window.Event('change'));
  btn('Apply reviewed appearance').click();
  await until(()=>previewStatus().includes('profile applied'),'profile atomically applied');
  assert.equal(sets.length,beforePreview+1);
  assert.equal(root.aesthetic,'midnight-ballroom','selected Nexus override takes effect');
  assert.deepEqual(prefs,{...JSON.parse(previous),aesthetic:'frutiger-aero',districtAesthetics:{nexus:'midnight-ballroom',mall:'classic'}});
  const detachedApply=btn('Apply reviewed appearance');
  paste().value=display.appearanceText(display.normalize());
  btn('Preview appearance text').click();
  await until(()=>previewStatus().includes('Preview only'),'reset preview accepted');
  consent().checked=true;consent().dispatchEvent(new window.Event('change'));
  press('Escape');
  await until(()=>!panel.querySelector('.settings'),'old profile holder closed');
  detachedApply.click();
  assert.equal(sets.length,beforePreview+1,'detached import blocked');
  press('?');await until(()=>panel.querySelector('.settings'),'new profile holder');
  paste().value=display.appearanceText(display.normalize());
  btn('Preview appearance text').click();
  await until(()=>previewStatus().includes('Preview only'),'reset preview rechecked');
  consent().checked=true;consent().dispatchEvent(new window.Event('change'));
  btn('Apply reviewed appearance').click();
  await until(()=>previewStatus().includes('profile applied'),'reset approved');
  assert.equal(root.aesthetic,'classic');
  assert.deepEqual(prefs,JSON.parse(previous));
  paste().value=profileText;
  btn('Preview appearance text').click();
  await until(()=>previewStatus().includes('Preview only'),'preview before separate preference change');
  consent().checked=true;consent().dispatchEvent(new window.Event('change'));
  await pick('display-lighting-night');
  const afterOtherChange=sets.length;
  btn('Apply reviewed appearance').click();
  assert.equal(sets.length,afterOtherChange,'other saved setting invalidates preview');
  assert.equal(prefs.aesthetic,'classic');
  await pick('display-lighting-day');
  shown=panel.querySelector('.settings');

  // Named snapshots are real local profile records. No selection or review
  // may mutate the current palette, and all destructive actions are confirmed.
  const labelInput=()=>panel.querySelector('#appearance-library-name');
  const renameInput=()=>panel.querySelector('#appearance-library-rename');
  const namedStatus=()=>panel.querySelector('#appearance-library-status').textContent;
  const approveNamed=()=>{const box=panel.querySelector('#appearance-library-approve');box.checked=true;box.dispatchEvent(new window.Event('change'));};
  await pick('display-aesthetic-rain-archive');
  labelInput().value='Rain snapshot';
  btn('Save current appearance snapshot').click();
  await until(()=>namedStatus().includes('Snapshot saved'),'named snapshot saved');
  assert.equal(prefs.appearanceLibrary[0].label,'Rain snapshot');
  const savedText=prefs.appearanceLibrary[0].text;
  await pick('display-aesthetic-frutiger-aero');
  choose('appearance-library-select','Rain snapshot');
  const beforeReview=sets.length;
  btn('Review named appearance').click();
  await until(()=>namedStatus().includes('Review only'),'named review');
  assert.equal(root.aesthetic,'frutiger-aero');
  assert.equal(sets.length,beforeReview);
  btn('Apply named appearance').click();
  assert.equal(sets.length,beforeReview,'unconfirmed apply blocked');
  approveNamed();
  btn('Apply named appearance').click();
  await until(()=>namedStatus().includes('Named appearance applied'),'named apply');
  assert.equal(root.aesthetic,'rain-archive');
  assert.equal(prefs.appearanceLibrary[0].text,savedText);
  btn('Review named appearance').click();
  await until(()=>namedStatus().includes('Review only'),'review for rename');
  renameInput().value='Archive evening';
  approveNamed();
  renameInput().value='Unapproved rename';
  const beforeRename=sets.length;
  btn('Rename reviewed appearance').click();
  assert.equal(sets.length,beforeRename,'unapproved rename edit blocked');
  renameInput().value='Archive evening';
  approveNamed();
  failNextSet=true;
  btn('Rename reviewed appearance').click();
  await until(()=>namedStatus().includes('not confirmed'),'failed rename reconciled');
  assert.equal(prefs.appearanceLibrary[0].label,'Rain snapshot');
  assert.equal(root.aesthetic,'rain-archive');
  choose('appearance-library-select','Rain snapshot');
  btn('Review named appearance').click();
  await until(()=>namedStatus().includes('Review only'),'fresh review after failed rename');
  renameInput().value='Archive evening';
  approveNamed();
  // The rename succeeds in storage but its reply is held. A newer ordinary
  // lighting save carries the authoritative renamed library. The UI must
  // reconcile it immediately and must not depend on the old callback.
  holdNextSet=true;releaseHeldSet=null;
  btn('Rename reviewed appearance').click();
  await until(()=>releaseHeldSet!==null,'rename persisted, reply held');
  await pick('display-lighting-night');
  const names=()=>[...panel.querySelector('#appearance-library-select').options].map(o=>o.value);
  assert.ok(names().includes('Archive evening'),'newer lighting reply reconciled renamed library');
  assert.ok(!names().includes('Rain snapshot'),'renamed obsolete label no longer selectable');
  assert.equal(panel.querySelector('#appearance-library-select').value,'','missing former selection falls back explicitly to none');
  releaseHeldSet();await new Promise(resolve=>setTimeout(resolve,0));
  assert.ok(names().includes('Archive evening'),'delayed rename cannot revert selector');
  assert.equal(root.lighting,'night');
  await pick('display-lighting-day');
  assert.equal(prefs.appearanceLibrary[0].label,'Archive evening');
  assert.equal(root.aesthetic,'rain-archive');
  choose('appearance-library-select','Archive evening');
  btn('Review named appearance').click();
  await until(()=>namedStatus().includes('Review only'),'review for remove');
  const beforeRemove=sets.length;
  btn('Remove reviewed appearance').click();
  assert.equal(sets.length,beforeRemove,'unconfirmed remove blocked');
  approveNamed();
  const detachedRemove=btn('Remove reviewed appearance');
  press('Escape');await until(()=>!panel.querySelector('.settings'),'named panel closed');
  detachedRemove.click();
  assert.equal(sets.length,beforeRemove,'detached removal blocked');
  press('?');await until(()=>panel.querySelector('.settings'),'named panel reopened');
  choose('appearance-library-select','Archive evening');
  btn('Review named appearance').click();await until(()=>namedStatus().includes('Review only'),'review reopened snapshot');
  approveNamed();
  btn('Remove reviewed appearance').click();
  await until(()=>namedStatus().includes('Snapshot removed'),'confirmed removal');
  assert.deepEqual(prefs.appearanceLibrary,[]);
  assert.equal(root.aesthetic,'rain-archive','removal does not change active appearance');
  // Exercise the same overtaking path for Save, Apply and Remove, not only Rename.
  labelInput().value='Overtaken snapshot';
  holdNextSet=true;releaseHeldSet=null;
  btn('Save current appearance snapshot').click();
  await until(()=>releaseHeldSet!==null,'save persisted, reply held');
  await pick('display-lighting-night');
  assert.ok(names().includes('Overtaken snapshot'),'newer lighting reply reveals persisted save');
  releaseHeldSet();await new Promise(resolve=>setTimeout(resolve,0));
  assert.ok(names().includes('Overtaken snapshot'));
  await pick('display-aesthetic-frutiger-aero');
  choose('appearance-library-select','Overtaken snapshot');
  btn('Review named appearance').click();
  await until(()=>namedStatus().includes('Review only'),'review overtaken snapshot for apply');
  approveNamed();holdNextSet=true;releaseHeldSet=null;
  btn('Apply named appearance').click();
  await until(()=>releaseHeldSet!==null,'apply persisted, reply held');
  await pick('display-lighting-day');
  assert.equal(root.aesthetic,'rain-archive');
  assert.equal(panel.querySelector('#display-aesthetic-rain-archive').checked,true,'newer lighting reply reconciled active preset controls');
  assert.equal(panel.querySelector('#appearance-library-select').value,'Overtaken snapshot','unchanged valid selection retained');
  releaseHeldSet();await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(root.aesthetic,'rain-archive');
  btn('Review named appearance').click();
  await until(()=>namedStatus().includes('Review only'),'review overtaken snapshot for remove');
  approveNamed();holdNextSet=true;releaseHeldSet=null;
  btn('Remove reviewed appearance').click();
  await until(()=>releaseHeldSet!==null,'remove persisted, reply held');
  await pick('display-lighting-night');
  assert.ok(!names().includes('Overtaken snapshot'),'newer lighting reply drops removed snapshot');
  assert.equal(panel.querySelector('#appearance-library-select').value,'');
  releaseHeldSet();await new Promise(resolve=>setTimeout(resolve,0));
  assert.ok(!names().includes('Overtaken snapshot'));
  assert.deepEqual(prefs.appearanceLibrary,[]);
  await pick('display-lighting-day');
  await pick('display-aesthetic-classic');
  shown=panel.querySelector('.settings');
  assert.deepEqual({ ...prefs, sound: undefined }, { motion: 'reduce', effects: 'low', lighting: 'day', scale: 125, gpu: 'off', sound: undefined, desktopPins: [], idleMinutes: 3, aesthetic:'classic', appearanceLibrary:[], districtAesthetics:{}, finderShortcut:'standard', powerProfile:null });

  // The seconds, lighting and resume path share the same live local clock.
  const face = window.document.getElementById('station-clock-value');
  const local = () => now.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'});
  assert.equal(face.textContent, local());
  now = new RealDate(2026, 11, 16, 6, 0, 0);
  clockTick();
  assert.equal(face.textContent, local());
  assert.equal(root.lighting, 'day', 'the override keeps the map bright');
  await pick('display-lighting-local');
  assert.equal(prefs.lighting, 'local');
  assert.equal(root.lighting, 'dawn');
  now = new RealDate(2026, 11, 16, 20, 15, 38);
  window.dispatchEvent(new window.Event('focus'));
  assert.equal(face.textContent, local(), 'focus catches up immediately after time jumps');
  assert.equal(root.lighting, 'night', 'resume also catches up map lighting');
  now = new RealDate(2026, 11, 17, 12, 8, 9);
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(face.textContent, local());
  assert.equal(root.lighting, 'day');
  assert.equal(panel.querySelector('.settings'), shown, 'clock ticks do not rebuild the panel');

  // Harness events make the cues the user left on.
  played.length = 0;
  listener({ worldId: 'w1', event: { id: 1, at: Date.now(), type: 'approval.requested', data: {} } });
  assert.deepEqual(played.map(([w]) => w), ['triangle', 'triangle'], 'approval cue');
  played.length = 0;
  listener({ worldId: 'w1', event: { id: 2, at: Date.now() + 5000, type: 'task.state', data: { status: 'failed' } } });
  listener({ worldId: 'other', event: { id: 3, at: Date.now(), type: 'approval.requested', data: {} } });
  assert.equal(played.length, 0, 'a cue turned off, and another world, stay quiet');

  // Escape closes the panel; ? opens it again at the keyboard list.
  press('Escape');
  await until(() => !panel.querySelector('.settings'), 'Escape closed the panel');
  press('?');
  await until(() => panel.querySelector('.settings') && focused?.id === 'keyboard-help', '? opened the keyboard list');
  assert.match(panel.querySelector('dl.keys').textContent, /F6.*Escape/s);
  assert.match(panel.querySelector('dl.keys').textContent, /colony map and the local view.*1 to 4.*show or hide a layer/s, 'the colony map keys are listed');
  assert.match(panel.querySelector('dl.keys').textContent, /T.*ride picker of the selected district/s, 'and the transit key');

  // F6 walks the regions: map, colonists (none here, so skipped), directory, console; Shift+F6 goes back.
  // On the colony map the directory is the district quick reference; on the local floor it is the station directory.
  focused = null;
  press('F6');
  assert.equal(focused?.id, 'mall-map', 'F6 starts at the map');
  assert.equal(focused.getAttribute('tabindex'), '0', 'the map can take focus');
  press('F6');
  assert.ok(window.document.getElementById('district-strip').contains(focused), 'then the district directory');
  press('F6');
  assert.ok(window.document.getElementById('desk').contains(focused), 'then the console');
  press('F6', true);
  assert.ok(window.document.getElementById('district-strip').contains(focused), 'Shift+F6 goes back');
  press('c');
  assert.equal(window.document.getElementById('mall-map').dataset.mode, 'local', 'C switches to the local floor');
  focused = null;
  press('F6'); press('F6');
  assert.ok(window.document.getElementById('directory').contains(focused), 'where the directory is the station directory');
  press('c');
  assert.equal(window.document.getElementById('mall-map').dataset.mode, 'colony', 'and C switches back');
  applyDisplay(display.normalize());
});
