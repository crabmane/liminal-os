'use strict';
// Read only SQLite's logical main-database page counters using the existing
// already-open handle. No file contents, PRAGMA writes, fs probing or repair.
const FORMAT='liminal-agent-db-allocation/1',MAX_PAGES=4294967294;
function allocationCounters(pageSize,pageCount,freePages){
 if(!Number.isSafeInteger(pageSize)||pageSize<512||pageSize>65536||(pageSize&(pageSize-1))!==0||
    !Number.isSafeInteger(pageCount)||pageCount<1||pageCount>MAX_PAGES||
    !Number.isSafeInteger(freePages)||freePages<0||freePages>=pageCount)throw Error('The agent database allocation is unavailable.');
 // Preserve exact integers across IPC; no OS disk allocation is inferred.
 const logical=BigInt(pageSize)*BigInt(pageCount),reusable=BigInt(pageSize)*BigInt(freePages);
 return {pageSize,pageCount,freePages,logicalBytes:logical.toString(),reusableBytes:reusable.toString()};
}
function databaseAllocation(h){
 const unavailable=()=>Error('The agent database allocation is unavailable.');
 if(!h?.db?.isOpen||h.db.isTransaction)throw unavailable();
 h.db.exec('BEGIN');
 try{
  const pageSize=h.get('PRAGMA main.page_size')?.page_size;
  const pageCount=h.get('PRAGMA main.page_count')?.page_count;
  const freePages=h.get('PRAGMA main.freelist_count')?.freelist_count;
  const values=allocationCounters(pageSize,pageCount,freePages),stamp=Date.now();
  if(!Number.isSafeInteger(stamp)||stamp<0||stamp>8640000000000000)throw unavailable();
  h.db.exec('COMMIT');return {format:FORMAT,measuredAt:new Date(stamp).toISOString(),...values};
 }catch{try{h.db.exec('ROLLBACK');}catch{}throw unavailable();}
}
module.exports={databaseAllocation,allocationCounters,FORMAT,MAX_PAGES};
