import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, CALCULATOR_LIMITS } from '../src/ui/calculator-panel.mjs';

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
