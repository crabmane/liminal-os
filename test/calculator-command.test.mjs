import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, CALCULATOR_LIMITS } from '../src/ui/calculator.mjs';

test('calculator parses decimal literals, arithmetic precedence, nested grouping and unary signs', () => {
  for (const [input, expected] of [
    ['2+3*4',14], ['(2+3)*4',20], ['8/4/2',1], ['8-4-2',2], ['-(-2.5 + .5)',2],
    ['+ 1. +\t.25',1.25], ['3 × (2 − 1) ÷ .5',6], ['4 / -2',-2], ['2--3',5],
    ['-0',0], ['.0',0], ['0/-3',0], ['1/3',1/3], ['0.1+0.2',0.30000000000000004],
    ['('.repeat(32)+'1'+')'.repeat(32),1], ['+'.repeat(32)+'2',2],
    ['1'+' '.repeat(255),1],
  ]) assert.equal(calculate(input),expected,input);
});

test('calculator refuses arbitrary code, invalid syntax, malformed decimal and unsupported grammar', () => {
  for (const input of ['', ' ', '1e2', '0x10', '1_000', 'Infinity', 'NaN', '1..3', '1 2',
    '.','1+','*1','2(3)','(2)(3)','(2','2)','()', '2 ** 3', 'Math.random()', 'globalThis',
    'fetch("https://example.invalid")', 'constructor.constructor("return 1")()', '<svg>', '1;2',
    '1\n+2','1\0+2','１+2', null, undefined, 2, {}, ['1']]) {
    assert.throws(() => calculate(input), /valid arithmetic expression/);
  }
});

test('calculator rejects zero divisors and bounded intermediate overflow, length and recursion', () => {
  for (const input of ['1/0','0/0','3/(2-2)','2 ÷ -0']) assert.throws(() => calculate(input), /divide by zero/);
  assert.throws(() => calculate('9'.repeat(101)), /outside the supported range/);
  assert.throws(() => calculate('9'.repeat(60)+'*'+'9'.repeat(60)+'/1'+'0'.repeat(30)), /outside the supported range/);
  assert.throws(() => calculate('1/.'+'0'.repeat(120)+'1'), /outside the supported range/);
  assert.throws(() => calculate('1'+' '.repeat(CALCULATOR_LIMITS.characters)), /256 characters/);
  assert.throws(() => calculate('('.repeat(33)+'1'+')'.repeat(33)), /32 nested/);
  assert.throws(() => calculate('-'.repeat(33)+'1'), /32 nested/);
  assert.throws(() => calculate('1+'.repeat(129)+'1'), /256 characters/);
});

import { commandCalculation } from '../src/ui/calculator.mjs';
import { stationFinder } from '../src/ui/station-finder.mjs';

test('command calculator keeps navigation queries distinct and handles length, mass, temperature and decimal/binary data conversions', () => {
  for (const q of ['>MEM', '@crew', '#04', 'km', '2+3']) assert.equal(commandCalculation(q), null);
  for (const [q, result] of [
    ['=2+3*4', '14'], ['= (2+3) km to m', '5000 m'],
    ['= 1 in to cm', '2.54 cm'], ['= 1 lb to g', '453.59237 g'],
    ['= 32 F to C', '0 C'], ['= -40 C to F', '-40 F'], ['= 0 C to K', '273.15 K'],
    ['= 1 GB to MB', '1000 MB'], ['= 1 GiB to MiB', '1024 MiB'], ['= 1 MiB to B', '1048576 B'],
    ['= 1 KiB to kB', '1.024 kB'], ['= 5 km to km', '5 km'],
  ]) assert.deepEqual(commandCalculation(q), { ok: true, text: 'Result: '+result }, q);
});
test('command calculator refuses bad units, markup, code, bad syntax, line breaks and excessive magnitude', () => {
  for (const q of ['=', '= 1 m to kg', '= 1 __proto__ to m', '= 1 m to constructor', '= 1 MB to mb',
    '= 1 m to M', '= 1 m to cm\n', '= 1\r m to cm', '= fetch("https://example.invalid")',
    '= <img>', '= globalThis', '= 1/0', '= '+'9'.repeat(100)+' km to mm', '= '+' '.repeat(256)+'1',
    '= '+'('.repeat(33)+'1'+')'.repeat(33)]) {
    const result = commandCalculation(q);
    assert.equal(result.ok, false, q);
    assert.match(result.text, /^Error: /);
    assert.doesNotMatch(result.text, /<img>|example.invalid|globalThis/);
  }
});

// Mount the actual production widget with a minimal event/DOM adapter. No network,
// dependencies, browser or native package are needed to test the input boundary.
class Element {
  constructor(attrs={}) { this.children=[]; this.attrs={...attrs}; this.id=attrs.id; this.textContent=''; this.listeners={}; this.value=''; this.open=false; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children=items; }
  setAttribute(k,v) { this.attrs[k]=v; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k,f) { this.listeners[k]=f; }
  focus() {}
  showModal() { this.open=true; }
  close() { this.open=false; }
  fire(k,data={}) { const e={preventDefault(){this.prevented=true;}, ...data}; this.listeners[k]?.(e); return e; }
}
test('mounted Station Finder renders calculations as inert live text, never navigates or saves them, and clears on close', () => {
  const previous=globalThis.document;
  const fields=Object.fromEntries(['dialog','query','results','route','action','preview','clear','count','close'].map(k=>['finder-'+k,new Element()]));
  globalThis.document={getElementById:k=>fields[k]};
  try {
    let reads=0; const calls=[];
    const finder=stationFinder({
      node: (_tag,text,attrs)=>Object.assign(new Element(attrs),{textContent:text??''}),
      snapshot:()=>{reads++;return {world:'a',from:'nexus',crew:[],pins:[]}},
      navigate:(...args)=>calls.push(args),
    });
    const query=fields['finder-query'], results=fields['finder-results'], route=fields['finder-route'], preview=fields['finder-preview'];
    finder.open(); assert.ok(results.children.length);
    const type=value=>{query.value=value;query.fire('input');};
    type('= 2+3*4'); assert.equal(preview.textContent,'Result: 14');
    assert.equal(results.children.length,0); assert.equal(route.hidden,true);
    assert.equal(query.attrs['aria-activedescendant'],undefined);
    assert.equal(query.fire('keydown',{key:'Enter'}).prevented,true);
    route.fire('click'); assert.equal(calls.length,0); assert.equal(reads,1); assert.equal(finder.active(),true);
    type('= 1 m to kg'); assert.match(preview.textContent,/Error:/); assert.equal(query.attrs['aria-invalid'],'true');
    type('= 1 m to cm'); assert.equal(preview.textContent,'Result: 100 cm'); assert.equal(query.attrs['aria-invalid'],undefined);
    type('>MEM'); assert.ok(results.children.length); assert.ok(query.attrs['aria-activedescendant']);
    type('= 2+2'); fields['finder-close'].fire('click'); assert.equal(query.value,''); assert.equal(preview.textContent,'');
    finder.open(); assert.notEqual(preview.textContent,'Result: 4'); finder.forget();
    assert.equal(finder.active(),false); assert.equal(calls.length,0);
  } finally { if(previous===undefined) delete globalThis.document; else globalThis.document=previous; }
});
