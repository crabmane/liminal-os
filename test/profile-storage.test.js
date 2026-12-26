'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { measureProfileStorage, profileStorageAction, storageTotals } = require('../src/core/profile-storage');
const sample = { bsize: 4096n, blocks: 100n, bfree: 45n, bavail: 25n };
const temp = t => {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-storage-')));
  t.after(() => fs.rmSync(folder,{recursive:true,force:true}));
  return folder;
};
test('real filesystem totals are exact bounded decimal bytes and do not create any profile files', t => {
  const root = temp(t), measured = measureProfileStorage(root,{now:()=>0});
  assert.equal(measured.status,'measured');
  assert.equal(measured.measuredAt,'1970-01-01T00:00:00.000Z');
  const actual = fs.statfsSync(root,{bigint:true});
  const size = actual.frsize > 0n ? actual.frsize : actual.bsize;
  const total = BigInt(measured.totalBytes), free = BigInt(measured.freeBytes), available = BigInt(measured.availableBytes);
  assert.equal(total,actual.blocks*size);
  assert.ok(total>=free && free>=available && available>=0n);
  assert.equal(free%size,0n); assert.equal(available%size,0n);
  assert.deepEqual(Object.keys(measured).sort(),['availableBytes','freeBytes','measuredAt','status','totalBytes']);
  assert.deepEqual(fs.readdirSync(root),[]);
});
test('allocation counts respect fundamental block size, reservations, and exact integers beyond Number precision',()=>{
  assert.deepEqual(storageTotals(sample),{totalBytes:'409600',freeBytes:'184320',availableBytes:'102400'});
  assert.deepEqual(storageTotals({...sample,frsize:512n}),{totalBytes:'51200',freeBytes:'23040',availableBytes:'12800'});
  assert.deepEqual(storageTotals({...sample,frsize:0n}),storageTotals(sample));
  assert.equal(storageTotals({bsize:1n,blocks:9007199254740993n,bfree:0n,bavail:0n}).totalBytes,'9007199254740993');
  assert.deepEqual(storageTotals({...sample,bfree:0n,bavail:0n}),{totalBytes:'409600',freeBytes:'0',availableBytes:'0'});
});
test('malformed, zero-capacity, inconsistent, overflowed or unsupported counters have no invented reading',()=>{
  for(const invalid of [null,{}, {...sample,bsize:0n},{...sample,bsize:4096}, {...sample,frsize:null}, {...sample,frsize:-1n}, {...sample,blocks:0n}, {...sample,bfree:101n}, {...sample,bavail:46n},{...sample,bavail:-1n}, {...sample,blocks:2n**64n-1n}])assert.equal(storageTotals(invalid),null);
});
test('native fixed-scope action rejects all caller arguments before resolving a profile',t=>{
  const root=temp(t);let resolutions=0;
  const action=profileStorageAction(()=>{resolutions++;return root;});
  for(const argument of ['/',null,{},true])assert.throws(()=>action(argument),/accepts no arguments/);
  assert.equal(resolutions,0);
  assert.equal(action().status,'measured');assert.equal(resolutions,1);
  assert.deepEqual(profileStorageAction(()=>{throw Error('/private/profile');})(),{status:'unavailable'});
});
test('redirected, unavailable, missing and non-directory paths return generic unavailable',t=>{
  const root=temp(t), link=path.join(root,'redirect'), target=path.join(root,'directory'),file=path.join(root,'file');
  fs.mkdirSync(target);fs.writeFileSync(file,'untouched');
  // Windows runner may not permit normal symlinks. Directory junctions work without elevated privileges.
  fs.symlinkSync(target,link,process.platform==='win32'?'junction':'dir');
  for(const p of [link,file,path.join(root,'missing'),'relative',path.join(root,'directory')+path.sep+'.']){
    assert.deepEqual(measureProfileStorage(p),{status:'unavailable'});
  }
  assert.equal(fs.readFileSync(file,'utf8'),'untouched');
  assert.deepEqual(measureProfileStorage(target,{fileSystem:{...fs,statfsSync(){throw Error('/secret/path');}}}),{status:'unavailable'});
});
test('directory identity change during read and malformed native values discard all counts',()=>{
  const fakeRoot=path.resolve('storage-fixture');let reads=0;
  const fileSystem={realpathSync:p=>p,lstatSync:()=>({dev:1n,ino:BigInt(++reads),isDirectory:()=>true,isSymbolicLink:()=>false}),statfsSync:()=>sample};
  assert.deepEqual(measureProfileStorage(fakeRoot,{fileSystem}),{status:'unavailable'});
  const stable={...fileSystem,lstatSync:()=>({dev:1n,ino:1n,isDirectory:()=>true,isSymbolicLink:()=>false}),statfsSync:()=>({...sample,bfree:-1n})};
  assert.deepEqual(measureProfileStorage(fakeRoot,{fileSystem:stable}),{status:'unavailable'});
});
