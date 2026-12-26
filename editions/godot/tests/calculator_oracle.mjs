// Source-only cross-edition fixture generator. The Electron parser is the oracle.
import { calculate } from '../../../src/ui/calculator-panel.mjs';
const inputs = [
  '2+3*4','(2+3)*4','8/4/2','8-4-2','-(-2.5 + .5)','+ 1. +\t.25',
  '3 × (2 − 1) ÷ .5','4 / -2','2--3','-0','.0','0/-3','1/3','0.1+0.2',
  '('.repeat(32)+'1'+')'.repeat(32),'+'.repeat(32)+'2','1'+' '.repeat(255),
  '', ' ', '1e2', '0x10', '1_000', 'Infinity', 'NaN', '1..3', '1 2',
  '.', '1+', '*1', '2(3)', '(2)(3)', '(2', '2)', '()', '2 ** 3', 'Math.random()',
  'globalThis', 'fetch("https://example.invalid")', 'constructor.constructor("return 1")()',
  '<svg>', '1;2', '1\n+2','1\0+2','１+2', null, 2, {}, ['1'],
  '1/0','0/0','3/(2-2)','2 ÷ -0','9'.repeat(101),
  '9'.repeat(60)+'*'+'9'.repeat(60)+'/1'+'0'.repeat(30),
  '1/.'+'0'.repeat(120)+'1','1'+' '.repeat(256),'('.repeat(33)+'1'+')'.repeat(33),
  '-'.repeat(33)+'1','1+'.repeat(129)+'1','😀'.repeat(129),'😀'.repeat(128),
  '1.'+'0'.repeat(200),'0.'+'0'.repeat(100)+'1',
  '12345678901234567','1'+'0'.repeat(100),'7/9','1.2345678901234567',
];
for (let i=1;i<=16;i++) inputs.push(`(${i}.25+${i/2})*-${i}/3`);
console.log(JSON.stringify(inputs.map(input=>{
  try{return {input,ok:true,value:calculate(input)};}
  catch(e){return {input,ok:false,error:e.message};}
})));
