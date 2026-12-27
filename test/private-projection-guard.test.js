'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createPrivateProjectionGuard,LIMITS}=require('../src/core/private-projection-guard');
test('exact short and Unicode native values match raw, selective/mixed/double percent and adjacent malformed encodings',()=>{
 const guard=createPrivateProjectionGuard(['/x.json','/tmp/Café.json','/private/'+('x'.repeat(600))]);
 for(const v of ['/x.json','before %2fx.json after','%252Fx.json','/tmp/Café.json','/tmp/Caf%c3%A9.json','/tmp/Caf%25c3%25A9.json','%ff/tmp/Caf%c3%A9.json'])
   assert.equal(guard.has(v),true);
 for(const v of ['ordinary x.json','/tmp/Cafe.json','x'.repeat(500),'literal <img>'])assert.equal(guard.has(v),false);
 guard.clear();assert.equal(guard.has('/x.json'),false);assert.throws(()=>guard.add('new-value'));
});
test('keyed exact confirmation budget shared across all pins and calls, fail closed only for colliding candidates',()=>{
 const raw='AB'+'x'.repeat(14),collision='@'+String.fromCharCode(66+257)+'x'.repeat(14),guard=createPrivateProjectionGuard([raw,'other exact value']);
 const budget={left:LIMITS.confirmations};
 for(let i=0;i<LIMITS.confirmations;i++)assert.equal(guard.has(collision,budget),false);
 assert.equal(budget.left,0);assert.equal(guard.has(collision,budget),true);assert.equal(guard.has(raw,budget),true);assert.equal(guard.has('ordinary noncandidate',budget),false);
 guard.clear();
});
