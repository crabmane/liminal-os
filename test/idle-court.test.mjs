import test from 'node:test';
import assert from 'node:assert/strict';
import { idleCourt } from '../src/ui/idle-court.mjs';
import { createCourt } from '../src/ui/palm-court.mjs';
import { applyDisplay, applySky } from '../src/ui/comfort.mjs';
import display from '../src/core/display.js';
import { useDocument } from './dom.mjs';

function fixture(t, preferences = {}) {
  let time = 0, pending = false, queued = null;
  const frames = [], canvas = {};
  const modal = Object.assign(new EventTarget(), {
    dataset: {}, label: 'Palm Court', getAttribute() { return this.label; },
    setAttribute(_, value) { this.label = value; },
    open: false, showModal() { this.open = true; }, close() { this.open = false; },
    querySelector: () => canvas,
  });
  const doc = useDocument(t, Object.assign(new EventTarget(), {
    hidden: false, hasFocus: () => true, getElementById: () => modal,
    documentElement: { dataset: {} },
  }));
  applyDisplay(display.normalize(preferences));
  t.after(() => applyDisplay(display.normalize()));
  const win = Object.assign(new EventTarget(), {
    document: doc, performance: { now: () => time },
    requestAnimationFrame(fn) { queued = fn; return 1; },
    cancelAnimationFrame() { queued = null; },
  });
  const saver = idleCourt(win, () => pending, () => ({
    frame: value => frames.push(value), resize() {},
  }));
  return {
    modal, saver, frames, doc,
    elapse(ms) { time += ms; saver.tick(); queued?.(time); },
    pending(value) { pending = value; },
    event(type, props) { return win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)); },
  };
}

test('Palm Court waits for actual inactivity, draws continuously and releases the frame loop on wake', t => {
  const f = fixture(t);
  f.elapse(299999);
  assert.equal(f.event('pointermove', { movementX: 4 }), true);
  f.elapse(299999);
  assert.equal(f.modal.open, false);
  f.elapse(1);
  assert.equal(f.modal.open, true);
  f.elapse(500); f.elapse(60);
  assert.deepEqual(f.frames.slice(-2), [.5,.56]);
  assert.equal(f.event('keydown', {code:'ArrowRight'}), false);
  assert.equal(f.event('keydown', {code:'ArrowRight', repeat:true}), false);
  assert.equal(f.event('keyup', {code:'ArrowRight'}), false);
  assert.equal(f.event('keydown', {code:'ArrowRight'}), true);
  const n = f.frames.length;
  f.elapse(1000);
  assert.equal(f.frames.length, n);
  assert.equal(f.modal.open, false);
});

test('Off still permits preview, Enter release keeps it open and the wake gesture cannot click through', t => {
  const f = fixture(t, { idleMinutes: 0 });
  f.elapse(1e7);
  assert.equal(f.modal.open, false);
  assert.ok(f.saver.preview());
  f.event('keyup',{code:'Enter'});
  assert.ok(f.modal.open);
  for (const type of ['pointerdown','pointerup','click']) assert.equal(f.event(type), false);
  assert.equal(f.modal.open, false);
  for (const type of ['pointerdown','pointerup','click']) assert.equal(f.event(type), true);
  f.saver.preview();
  assert.equal(f.event('wheel'), false);
  assert.equal(f.event('wheel'), false);
  f.elapse(500);
  assert.equal(f.event('wheel'), true);
});

test('A busy desk, approval, blur or hidden window interrupts the scene and resets idle time', t => {
  const f = fixture(t, { idleMinutes: 1 });
  f.pending(true); f.elapse(61000);
  assert.equal(f.modal.open, false);
  f.pending(false); f.elapse(59999);
  assert.equal(f.modal.open, false);
  f.elapse(1);
  assert.ok(f.modal.open);
  f.pending(true); f.elapse(500);
  assert.equal(f.modal.open, false);
  f.pending(false); f.saver.preview(); f.event('blur');
  assert.equal(f.modal.open, false);
  f.saver.preview(); f.doc.hidden = true; f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.modal.open, false);
  assert.equal(f.saver.preview(), false);
});

test('Low effects and reduced motion draw a still and never start a frame loop', t => {
  const f = fixture(t, { effects: 'low' });
  f.saver.preview(); f.elapse(5000);
  assert.deepEqual(f.frames,[0]);
  f.saver.wake();
  applyDisplay(display.normalize({motion:'reduce'}));
  f.saver.preview(); f.elapse(5000);
  assert.deepEqual(f.frames,[0,0]);
});

test('Projected geometry stays finite through bay crossings and the canvas has a resolution cap', () => {
  let count = 0;
  const draw = (...args) => {
    count++;
    for (const x of args) if (typeof x === 'number') assert.ok(Number.isFinite(x));
  };
  const gradient = () => ({ addColorStop() {} });
  const context = { createLinearGradient: gradient, createRadialGradient: gradient,
    beginPath: draw, moveTo: draw, lineTo: draw, fill: draw, fillRect: draw, quadraticCurveTo: draw,
    drawImage: draw, save: draw, restore: draw, scale: draw, translate: draw, stroke: draw, fillText: draw, closePath: draw };
  const canvas = { clientWidth:3840, clientHeight:2160, getContext:()=>context,
    ownerDocument:{ createElement:()=>({ getContext:()=>context }) } };
  const court = createCourt(canvas);
  assert.equal(canvas.width,1440);
  for (const s of [0, 4.9999/1.12, 5/1.12, 5.0001/1.12, 86400]) court.frame(s);
  assert.ok(count > 1000);
});

test('still Palm Court relights in place only when the visible weather changes', t => {
  const f = fixture(t, {motion:'reduce', lighting:'local'});
  t.after(() => applySky(null,null));
  applySky('day',null);
  f.saver.preview();
  f.elapse(1000);
  applySky('dusk',null);
  f.elapse(1000);
  const rain = {clouds:90,mist:.08,fall:'rain',drift:-30,strength:.35};
  applySky('dusk',rain);
  f.elapse(1000);
  applySky('dusk',{...rain});
  f.elapse(1000);
  assert.deepEqual(f.frames,[0,0,0]);
  applySky('dusk',{...rain,drift:30});
  f.elapse(1000);
  applySky('dusk',null);
  f.elapse(1000);
  assert.deepEqual(f.frames,[0,0,0,0,0]);
  f.pending(true);
  applySky('night',null);
  f.elapse(1000);
  assert.equal(f.modal.open,false);
  assert.equal(f.frames.length,5);
});

test('OLED dims at 30 seconds, respects activity and blacks out even with Palm Court off', t => {
  const f = fixture(t, { oledMinutes: 1, idleMinutes: 0, motion: 'reduce' });
  const root = f.doc.documentElement.dataset;
  f.elapse(29999);
  assert.equal(root.oledDim, undefined);
  f.elapse(1);
  assert.equal(root.oledDim, 'true');
  assert.equal(f.event('keydown', {code:'KeyA'}), true);
  assert.equal(root.oledDim, undefined);
  f.elapse(59999);
  assert.equal(f.modal.open, false);
  f.elapse(1);
  assert.ok(f.modal.open && f.modal.dataset.black);
  assert.equal(root.oledDim, undefined);
  f.event('resize');
  f.elapse(10000);
  assert.deepEqual(f.frames, []);
  for (const action of ['pointerdown','pointerup','click']) assert.equal(f.event(action), false);
  assert.equal(f.modal.open, false);
  assert.equal(f.modal.label, 'Palm Court');
  assert.equal(f.event('pointerdown'), true);
});

test('OLED covers an unfocused visible desk, yields to approvals and restores the saver when disabled', t => {
  const f = fixture(t, { oledMinutes: 3, idleMinutes: 1 });
  f.doc.hasFocus = () => false;
  f.event('blur');
  f.elapse(60000);
  assert.equal(f.modal.open, false);
  f.elapse(120000);
  assert.ok(f.modal.dataset.black);
  f.pending(true);
  f.elapse(1000);
  assert.equal(f.modal.open, false);
  f.elapse(200000);
  assert.equal(f.modal.open, false);
  f.pending(false);
  f.doc.hasFocus = () => true;
  f.elapse(30000);
  applyDisplay(display.normalize({idleMinutes:1}));
  assert.equal(f.doc.documentElement.dataset.oledDim, undefined);
  f.elapse(30000);
  assert.ok(f.modal.open);
  assert.equal(f.modal.dataset.black, undefined);
  assert.ok(f.frames.length);
});

test('OLED preview consumes wake keys and an idle Palm Court preview stops rendering at blackout', t => {
  const f = fixture(t, {oledMinutes: 1});
  assert.ok(f.saver.preview(true));
  assert.equal(f.event('keydown',{code:'Enter'}),false);
  assert.equal(f.event('keyup',{code:'Enter'}),false);
  assert.ok(f.saver.preview());
  f.elapse(1000);
  const count = f.frames.length;
  f.elapse(59000);
  f.elapse(30000);
  assert.equal(f.frames.length, count);
  assert.ok(f.modal.dataset.black);
  f.event('pointermove',{movementX:2});
  assert.equal(f.modal.open,false);
});

test('existing controller activity resets OLED idle and consumes the covering gesture', t => {
  const f = fixture(t,{oledMinutes:1,idleMinutes:0});
  f.elapse(30000);
  assert.equal(f.doc.documentElement.dataset.oledDim,'true');
  assert.equal(f.saver.controllerActivity(),false);
  assert.equal(f.doc.documentElement.dataset.oledDim,undefined);
  f.elapse(60000);
  assert.equal(f.modal.open,true);
  assert.equal(f.saver.controllerActivity(),true);
  assert.equal(f.modal.open,false);
  f.doc.hidden=true;
  assert.equal(f.saver.controllerActivity(),true);
});
