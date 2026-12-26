import test from 'node:test';
import assert from 'node:assert/strict';
import { idleCourt } from '../src/ui/idle-court.mjs';
import { createCourt } from '../src/ui/palm-court.mjs';
import { applyDisplay } from '../src/ui/comfort.mjs';
import display from '../src/core/display.js';
import { useDocument } from './dom.mjs';

function fixture(t, preferences = {}, beforeModal) {
  let time = 0, pending = false, queued = null;
  const frames = [], canvas = {};
  const modal = Object.assign(new EventTarget(), {
    open: false, showModal() { this.open = true; }, close() { this.open = false; },
    querySelector: () => canvas,
  });
  const doc = useDocument(t, Object.assign(new EventTarget(), {
    hidden: false, hasFocus: () => true, getElementById: id => id==='idle-court'?modal:null,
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
  }),beforeModal);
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

test('idle preview and automatic activation scrub prior temporary content before modal ownership',t=>{
  let f, calls=0;
  f=fixture(t,{idleMinutes:1},()=>{assert.equal(f.modal.open,false);calls++;});
  assert.ok(f.saver.preview());assert.equal(calls,1);
  f.saver.wake();f.pending(true);f.elapse(61000);assert.equal(calls,1);
  f.pending(false);f.elapse(60000);assert.equal(calls,2);assert.ok(f.modal.open);
});
