const test=require('node:test'), assert=require('node:assert/strict'), path=require('node:path');
const {Harness}=require('../src/harness'),{Multiverse}=require('../src/core/multiverse'),{exportBackup,restoreBackup}=require('../src/core/backup');
const {readSpreadsheet,saveSpreadsheet,KEY}=require('../src/harness/spreadsheet'),{tempDir}=require('./tempdir');
test('SQLite persistence, explicit save, malformed literal and stale rejection, backup revision',t=>{
 const root=tempDir('sheet-'), worlds=new Multiverse(path.join(root,'source')), mall=worlds.active;
 let h=new Harness(path.join(mall.root,'harness'));t.after(()=>{h.close();worlds.close();});
 const blank=readSpreadsheet(h);assert.equal(blank.revision,null);blank.cells[0][0]='12.3';blank.cells[0][1]='=SUM(A1)';
 const saved=saveSpreadsheet(h,null,blank.cells);h.close();h=new Harness(path.join(mall.root,'harness'));
 assert.deepEqual(readSpreadsheet(h),saved);assert.throws(()=>saveSpreadsheet(h,null,blank.cells),/changed/);
 for(const bad of ['1\n2','1\r2','x\0y','x'.repeat(121)]){let cells=structuredClone(saved.cells);cells[0][0]=bad;assert.throws(()=>saveSpreadsheet(h,saved.revision,cells),/Invalid/);}
 assert.deepEqual(readSpreadsheet(h),saved);
 const archive=exportBackup(mall,root),out=restoreBackup(archive.folder,path.join(root,'restored'));
 const restored=new Harness(path.join(out,'harness'));t.after(()=>restored.close());
 assert.deepEqual(readSpreadsheet(restored).cells,saved.cells);assert.notEqual(readSpreadsheet(restored).revision,saved.revision);
 h.run('UPDATE settings SET value=? WHERE key=?',JSON.stringify(saved)+'\0'+'x'.repeat(40000),KEY);assert.throws(()=>readSpreadsheet(h),/invalid/);
});
