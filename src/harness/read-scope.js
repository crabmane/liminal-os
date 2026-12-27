'use strict';
// Read-only identity recorded when the Hub opens a Harness or LayoutStore. An unavailable
// or ambiguous identity disables scoped reports, never existing execution.
const fs=require('node:fs'),path=require('node:path');
const captured=new WeakMap(),MAX_HANDLES=256;
const changed=()=>Error('The retained read scope is unavailable or changed.');
const validStat=s=>typeof s.dev==='bigint'&&s.dev>=0n&&typeof s.ino==='bigint'&&s.ino>0n;
function physical(folder,filename){
 const root=fs.realpathSync(folder),directory=fs.lstatSync(root,{bigint:true}),dbPath=path.join(root,filename),db=fs.lstatSync(dbPath,{bigint:true});
 if(root!==folder||!directory.isDirectory()||!db.isFile()||db.nlink!==1n||fs.realpathSync(dbPath)!==dbPath||!validStat(directory)||!validStat(db))throw changed();
 return {root,directory:`${directory.dev}:${directory.ino}`,database:`${db.dev}:${db.ino}`};
}
const same=(a,b)=>!!a&&!!b&&a.root===b.root&&a.directory===b.directory&&a.database===b.database;
const overlap=(a,b)=>a.root===b.root||a.directory===b.directory||a.database===b.database;
function capture(h,filename){try{captured.set(h,Object.freeze(physical(h.folder,filename)));}catch{captured.delete(h);}}
function unique(worlds,id,h,root,filename){
 try{
  if(!h?.db?.isOpen||worlds.get(id)?.harness!==h||h.folder!==root||worlds.size>MAX_HANDLES)throw changed();
  const identity=captured.get(h);if(!same(identity,physical(h.folder,filename)))throw changed();
  for(const [otherId,w] of worlds){const other=w.harness;if(!other?.db?.isOpen)continue;const stored=captured.get(other),now=physical(other.folder,filename);if(!same(stored,now)||otherId!==id&&(other===h||overlap(identity,stored)))throw changed();}
  return identity;
 }catch{throw changed();}
}
// Fixed internal store names only; existing Harness call signatures remain unchanged.
const captureReadScope=h=>capture(h,'harness.db');
const assertReadScope=h=>{const i=captured.get(h);if(!h?.db?.isOpen||!same(i,physical(h.folder,'harness.db')))throw changed();return i;};
const uniqueReadScope=(worlds,id,h,root)=>unique(worlds,id,h,root,'harness.db');
const captureLayoutReadScope=h=>capture(h,'housing.db');
const uniqueLayoutReadScope=(worlds,id,h,root)=>unique(worlds,id,h,root,'housing.db');
module.exports={captureReadScope,assertReadScope,uniqueReadScope,captureLayoutReadScope,uniqueLayoutReadScope};
