import test from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../src/core/city/index.mjs';

const seed = city.DEFAULT_SEED, a = city.busStop(seed, null, -3, -2), b = city.busStop(seed, null, -3, 4);
const route = (from, to, edits = null) => city.routeTo(seed, edits, { x: from.x, z: from.z }, { door: [to.x, to.z] });
test('the planner compares a direct selectable bus ride with walk, subway and monorail', () => {
  for (const [from,to,direction] of [[a,b,'south'],[b,a,'north']]) {
    const r = route(from,to);
    assert.equal(r.best,'bus');
    assert.deepEqual([r.bus.from.id,r.bus.to.id],[from.id,to.id]);
    assert.ok(city.busLine(seed,null,from.line,from.block[1]).some(s=>s.id===to.id));
    assert.ok(r.bus.minutes < r.feet.minutes);
    assert.match(r.words,new RegExp('By bus:.*Bus W3 '+direction));
    assert.deepEqual(route(from,to),r);
  }
});
test('the planner does not offer a bus across a closed street or a distant unsupported direct ride', () => {
  const closed = city.validEdits({...city.emptyEdits(),blocks:{'-3,0':{street:'walk'}}});
  const r = route(a,b,closed);
  assert.notEqual(r.best,'bus');
  if (r.bus) assert.notEqual(r.bus.from.line,-3);
  const far = {x:b.x,z:b.z+10000};
  assert.equal(route(a,far).bus,null);
});
test('short journeys prefer walking and ties keep the existing preferred modes', () => {
  const r=route(a,a);assert.equal(r.best,'feet');
  const stops=city.busLine(seed,null,-3,0);
  for(const from of stops)for(const to of stops){
    const r=route(from,to);
    if(r.bus){
      let prev=Math.min(r.feet.minutes,r.subway?.minutes??Infinity,r.monorail?.minutes??Infinity);
      if(r.bus.minutes>=prev)assert.notEqual(r.best,'bus');
    }
  }
});
