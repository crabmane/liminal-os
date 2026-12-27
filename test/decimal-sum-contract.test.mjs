import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {sumSelected} from '../src/ui/spreadsheet-panel.mjs';

const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cases=[
  [],[''],['','',''],['0.1','0.2'],['-0','+0.000000'],['0001.230000','-0001.23'],
  ['0.000001','-0.000002'],['999999999.999999','0.000001'],
  Array(30).fill('999999999.999999'),Array(30).fill('-999999999.999999'),
  [...Array(15).fill('999999999.999999'),...Array(15).fill('-999999999.999999')],
  ['+1','2.123456','-0.123456',''],['1.000001','2.999999'],['000000000','+000000001'],
  [' 1'],['1 '],['\t1'],['1\n2'],['1\r2'],['\u000b'],['\u200b'],['\u202e'],['\u2028'],['\u2029'],['\ufffd'],
  ['１２３'],['١٢٣'],['😀'],['a'.repeat(121)],['😀'.repeat(61)],['好'.repeat(81)],
  ['1e2'],['1/2'],['=SUM(A1)'],['1,000'],['1_000'],['.1'],['1.'],['--1'],['+'],['-'],
  ['1000000000'],['1.1234567'],['1.000000','abc'],[null],[true],[12],[{}],[[]]
];
for(let i=1;i<=32;i++){
  cases.push([String(i)+'.123456','-'+String(i-1)+'.023455','-0.1','']);
}
function reference(values){
  try{return {ok:true,value:sumSelected(values)};}
  catch(error){return {ok:false,error:error.message};}
}
test('Electron selected cell decimal sums pin exact fixed-point and refusal behavior',()=>{
  assert.equal(reference(['0.1','0.2']).value,'0.3');
  assert.equal(reference(Array(30).fill('999999999.999999')).value,'29999999999.99997');
  assert.equal(reference(Array(30).fill('-999999999.999999')).value,'-29999999999.99997');
  assert.deepEqual(reference(['1\n2']),{ok:false,error:'Use single-line bounded cells.'});
  assert.deepEqual(reference([' 1']),{ok:false,error:'Selected nonnumeric cell. Use up to 9 whole and 6 decimal digits.'});
});
test('both actual Godot editions match Electron exact decimal selected-values vectors',{skip:!process.env.LIMINAL_DECIMAL_GODOT},()=>{
  const two=path.join(ROOT,'editions/godot'),three=path.join(ROOT,'editions/godot-3d');
  for(const name of ['decimal_sum.gd','decimal_sum_panel.gd','decimal_sum_entry.gd']){
    assert.deepEqual(fs.readFileSync(path.join(two,'src',name)),fs.readFileSync(path.join(three,name)));
  }
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-decimal-sum-'));
  try{
    const file=path.join(temp,'vectors.json'),source=JSON.stringify(cases);
    fs.writeFileSync(file,source);
    for(const [project,script] of [[two,'res://tests/decimal_sum_vectors.gd'],[three,'res://smoke_decimal_sum_vectors.gd']]){
      const run=spawnSync(process.env.LIMINAL_DECIMAL_GODOT,['--headless','--path',project,'--script',script,'--',file],{encoding:'utf8',timeout:30000,env:{...process.env,XDG_DATA_HOME:temp,XDG_CONFIG_HOME:temp,XDG_CACHE_HOME:temp}});
      assert.equal(run.status,0,run.stdout+run.stderr);
      assert.doesNotMatch(run.stdout+run.stderr,/SCRIPT ERROR|Parse Error/);
      const row=run.stdout.split('\n').find(x=>x.startsWith('DECIMAL_SUM_VECTORS:'));
      assert.ok(row,run.stdout+run.stderr);
      assert.deepEqual(JSON.parse(row.slice('DECIMAL_SUM_VECTORS:'.length)),cases.map(reference));
    }
    assert.equal(fs.readFileSync(file,'utf8'),source);
    console.log('Cross-edition decimal SUM vectors:',cases.length);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
