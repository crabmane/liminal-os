'use strict';
// Read-only identity recorded when the Hub opens a Harness. An unavailable
// or ambiguous identity disables scoped reports, never existing execution.
const fs=require('node:fs'),path=require('node:path');
const captured=new WeakMap(),MAX_HANDLES=256;
const changed=()=>Error('The retained read scope is unavailable or changed.');
const validStat=s=>typeof s.dev==='bigint'&&s.dev>=0n&&typeof s.ino==='bigint'&&s.ino>0n;
function physical(folder){
 const root=fs.realpathSync(folder),directory=fs.lstatSync(root,{bigint:true}),dbPath=path.join(root,'harness.db'),db=fs.lstatSync(dbPath,{bigint:true});
 if(root!==folder||!directory.isDirectory()||!db.isFile()||db.nlink!==1n||fs.realpathSync(dbPath)!==dbPath||!validStat(directory)||!validStat(db))throw changed();
 return {root,directory:`${directory.dev}:${directory.ino}`,database:`${db.dev}:${db.ino}`};
}
const same=(a,b)=>!!a&&!!b&&a.root===b.root&&a.directory===b.directory&&a.database===b.database;
const overlap=(a,b)=>a.root===b.root||a.directory===b.directory||a.database===b.database;
function captureReadScope(h){try{captured.set(h,Object.freeze(physical(h.folder)));}catch{captured.delete(h);}}
function uniqueReadScope(worlds,id,h,root){
 try{
  if(!h?.db?.isOpen||worlds.get(id)?.harness!==h||h.folder!==root||worlds.size>MAX_HANDLES)throw changed();
  const identity=captured.get(h);if(!same(identity,physical(h.folder)))throw changed();
  for(const [otherId,w] of worlds){const other=w.harness;if(!other?.db?.isOpen)continue;const stored=captured.get(other),now=physical(other.folder);if(!same(stored,now)||otherId!==id&&(other===h||overlap(identity,stored)))throw changed();}
  return identity;
 }catch{throw changed();}
}
module.exports={captureReadScope,uniqueReadScope};
