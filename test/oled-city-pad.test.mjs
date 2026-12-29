import test from 'node:test';
import assert from 'node:assert/strict';
import { padThroughCover } from '../src/ui/city/pad.mjs';

const pad = (axes = [0,0,0,0], indices = []) => ({axes, buttons: Array.from({length:16}, (_,i)=>({pressed:indices.includes(i)}))});
test('city control activity wakes only on mapped input and consumes until neutral', ()=>{
  const memory = {}, latch = {};
  let covered = true, wakes = 0;
  const activity = () => { wakes++; const before = covered; covered = false; return before; };
  const read = x => padThroughCover(x,memory,latch,activity,covered);
  assert.equal(read(pad()),null);
  assert.equal(read(pad([.1,0,0,0],[6])),null);
  assert.equal(wakes,0);
  assert.equal(read(pad([0,-.8,0,0],[0])),null);
  assert.equal(wakes,1);
  assert.equal(read(pad([0,-.8,0,0],[0])),null);
  assert.deepEqual(read(pad()).pressed,[]);
  assert.deepEqual(read(pad([0,-.8,0,0],[0])).pressed,['use']);
  assert.equal(read(pad([0,-.8,0,0],[0])).held.forward,true);
});
test('a blocked or unfocused controller cannot act, and normal city input is unchanged without a cover', ()=>{
  const memory = {}, latch = {};
  assert.equal(padThroughCover(pad([0,0,0,0],[3]),memory,latch,()=>true,false),null);
  assert.equal(padThroughCover(pad([0,0,0,0],[3]),memory,latch,()=>false,false),null);
  assert.deepEqual(padThroughCover(pad(),memory,latch,()=>false,false).pressed,[]);
  assert.deepEqual(padThroughCover(pad([0,0,0,0],[3]),memory,latch,undefined,false).pressed,['camera']);
});
