'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {Mall} = require('./shift');
const DEFAULT='default';
const DEFAULT_LABEL='Closing Shift';
const WORLD_CAP=12;
const worldPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validId=(id)=>typeof id==='string'&&(id===DEFAULT||worldPattern.test(id));
const labelFor=(label)=>{
  if(typeof label!=='string') throw Error('Enter a name for this world.');
  const clean=label.trim();
  if(!clean||[...clean].length>48||/[\p{Cc}\p{Cf}]/u.test(clean)) throw Error('Use a world name of 1–48 visible characters.');
  return clean;
};
const checkDirectory=(p)=>{
  const st=fs.lstatSync(p);
  if(!st.isDirectory()||st.isSymbolicLink()||fs.realpathSync(p)!==p) throw Error('World storage was redirected.');
};
function checkExistingFile(p,maxSize=Infinity){
  let st;
  try{st=fs.lstatSync(p);}catch(err){if(err.code==='ENOENT')return false;throw err;}
  if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>maxSize) throw Error('World storage is not a private regular file.');
  return true;
}
class Multiverse {
  #malls=new Map(); #records=new Map(); #activeId=DEFAULT; #closed=false;
  constructor(profile,{now=Date.now, mallFactory=(folder)=>new Mall(folder,{now})}={}){
    fs.mkdirSync(profile,{recursive:true});
    this.root=fs.realpathSync(profile);
    this.catalogueDir=path.join(this.root,'.multiverse');
    try{fs.mkdirSync(this.catalogueDir,{mode:0o700});}catch(err){if(err.code!=='EEXIST')throw err;}
    checkDirectory(this.catalogueDir);
    this.catalogue=path.join(this.catalogueDir,'catalogue.json');
    this.mallFactory=mallFactory;
    // `world` on an error says what could not be opened, for the message shown before any window exists.
    try{this.#read();}catch(err){err.world??={list:true};throw err;}
    // The existing profile remains where it is: legacy jobs and receipts are neither copied nor reset.
    try { this.get(DEFAULT); } catch(err) { err.world={label:DEFAULT_LABEL}; throw err; }
    try { this.get(this.#activeId); } catch(err) { err.world={label:this.#records.get(this.#activeId).label}; this.close(); throw err; }
  }
  get activeId(){ return this.#activeId; }
  get active(){ return this.get(this.#activeId); }
  #read(){
    let state={version:1,activeId:DEFAULT,worlds:[]};
    if(checkExistingFile(this.catalogue,16*1024)){
      try{state=JSON.parse(fs.readFileSync(this.catalogue,'utf8'));}catch{throw Error('World catalogue is unreadable. Restore it from a known backup.');}
    }
    if(state?.version!==1||!validId(state.activeId)||!Array.isArray(state.worlds)||state.worlds.length>=WORLD_CAP) throw Error('Unrecognized world catalogue.');
    this.#records.set(DEFAULT,Object.freeze({id:DEFAULT,label:DEFAULT_LABEL,legacy:true,archived:false}));
    for(const item of state.worlds){
      if(!item||!validId(item.id)||this.#records.has(item.id)) throw Error('World catalogue contains an invalid or repeated world.');
      const label=labelFor(item.label);
      if(item.archived!==undefined&&typeof item.archived!=='boolean')throw Error('Invalid world archive state.');
      this.#records.set(item.id,Object.freeze({id:item.id,label,legacy:false,archived:item.archived===true}));
      try{checkDirectory(this.#folder(item.id));}catch(err){err.world={label,missing:err.code==='ENOENT'};throw err;}
    }
    if(!this.#records.has(state.activeId)||this.#records.get(state.activeId).archived) throw Error('The saved active world no longer exists.');
    this.#activeId=state.activeId;
  }
  #folder(id){return id===DEFAULT?this.root:path.join(this.catalogueDir,id);}
  #record(id){
    if(this.#closed) throw Error('World catalogue is closed.');
    if(!validId(id)||!this.#records.has(id)) throw Error('Unknown world.');
    return this.#records.get(id);
  }
  #persist(){
    checkDirectory(this.catalogueDir);
    checkExistingFile(this.catalogue,16*1024);
    const state={version:1,activeId:this.#activeId,worlds:[...this.#records.values()].filter(x=>!x.legacy).map(({id,label,archived})=>({id,label,archived}))};
    const temp=path.join(this.catalogueDir,'.write-'+randomUUID());
    try{
      const fd=fs.openSync(temp,'wx',0o600);
      try{fs.writeFileSync(fd,JSON.stringify(state)+'\n','utf8');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      fs.renameSync(temp,this.catalogue);
    } finally { try{fs.unlinkSync(temp);}catch(err){if(err.code!=='ENOENT')throw err;} }
  }
  get(id){
    if(this.#record(id).archived)throw Error('Restore this archived world before opening it.');
    if(this.#malls.has(id))return this.#malls.get(id);
    const folder=this.#folder(id);
    checkDirectory(folder);
    for(const name of ['mall.db','mall.db-wal','mall.db-shm','mall.db-journal']) checkExistingFile(path.join(folder,name));
    // SQLite queues and capabilities belong to the physical world folder. Never share a Mall instance across IDs.
    const mall=this.mallFactory(folder);
    this.#malls.set(id,mall);
    return mall;
  }
  list(){
    this.#record(this.#activeId);
    return {activeId:this.#activeId,worlds:[...this.#records.values()].map(x=>({...x}))};
  }
  create(label){
    this.#record(this.#activeId);
    if(this.#records.size>=WORLD_CAP) throw Error('This installation already has 12 worlds.');
    const name=labelFor(label);
    if([...this.#records.values()].some(x=>x.label.toLowerCase()===name.toLowerCase())) throw Error('A world already has that name.');
    const id=randomUUID();
    const folder=this.#folder(id);
    checkDirectory(this.catalogueDir);
    fs.mkdirSync(folder,{mode:0o700});
    const record=Object.freeze({id,label:name,legacy:false,archived:false});
    this.#records.set(id,record);
    try{
      const mall=this.get(id);
      // Newly created workspaces start paused and require an explicit Resume.
      mall.pause(true);
      this.#persist();
    }catch(err){
      this.#malls.get(id)?.close();
      this.#malls.delete(id);
      this.#records.delete(id);
      // Do not delete a directory during error recovery, in case it contains diagnostic records.
      throw err;
    }
    return {...record};
  }
  // A restored world takes its place as a new one: `folderMaker(folder)` makes the folder in the
  // catalogue (restoreWorld does), and it is registered paused. Name and limit are told before that.
  async adopt(folderMaker,label){
    this.#record(this.#activeId);
    const room=()=>{
      if(this.#records.size>=WORLD_CAP) throw Error('This installation already has 12 worlds.');
      const name=labelFor(label);
      if([...this.#records.values()].some(x=>x.label.toLowerCase()===name.toLowerCase())) throw Error('A world already has that name.');
      return name;
    };
    room();
    checkDirectory(this.catalogueDir);
    const id=randomUUID(), folder=this.#folder(id);
    await folderMaker(folder);
    let record;
    try{
      record=Object.freeze({id,label:room(),legacy:false,archived:false});
      this.#records.set(id,record);
      this.get(id).pause(true);
      this.#persist();
    }catch(err){
      this.#malls.get(id)?.close();
      this.#malls.delete(id);
      this.#records.delete(id);
      fs.rmSync(folder,{recursive:true,force:true});
      throw err;
    }
    return {...record};
  }
  switch(id){
    this.get(id);
    if(this.#activeId===id)return this.list();
    const previous=this.#activeId;
    this.#activeId=id;
    try{this.#persist();}catch(err){this.#activeId=previous;throw err;}
    return this.list();
  }
  archive(id){
    const record=this.#record(id);
    if(record.legacy)throw Error('The original world cannot be archived.');
    if(record.archived)return this.list();
    const mall=this.get(id);
    mall.pause(true); // Abort in-flight local inference and keep stored jobs on disk.
    const previous=this.#activeId;
    if(previous===id)this.get(DEFAULT);
    this.#records.set(id,Object.freeze({...record,archived:true}));
    if(previous===id)this.#activeId=DEFAULT;
    try{this.#persist();}catch(err){
      this.#records.set(id,record);
      this.#activeId=previous;
      throw err;
    }
    this.#malls.delete(id);
    mall.close();
    return this.list();
  }
  restore(id){
    const record=this.#record(id);
    if(!record.archived)return this.list();
    checkDirectory(this.#folder(id));
    if(!checkExistingFile(path.join(this.#folder(id),'mall.db')))throw Error('The archived world database is missing.');
    this.#records.set(id,Object.freeze({...record,archived:false}));
    try{this.#persist();}catch(err){this.#records.set(id,record);throw err;}
    return this.list();
  }
  authorizeProject(worldId,projectId){
    try{
      const mall=this.get(worldId);
      if(mall.isPaused())return false;
      return mall.project(projectId).id===projectId;
    }catch{return false;}
  }
  stopAll(){
    this.#record(this.#activeId);
    const errors=[];
    for(const [id,record] of this.#records){
      if(record.archived)continue;
      try{this.get(id).pause(true);}catch(err){errors.push(err);}
    }
    if(errors.length)throw Error('Some worlds could not pause. Restart and verify their dispatch state.');
    return this.list();
  }
  tick(){
    this.#record(this.#activeId);
    const changed=[];
    for(const [id,record] of this.#records){
      if(record.archived)continue;
      const mall=this.get(id);
      const old=mall.events()[0]?.id;
      mall.tick();
      if(old!==mall.events()[0]?.id)changed.push(id);
    }
    return changed;
  }
  close(){
    if(this.#closed)return;
    this.#closed=true;
    let error;
    for(const mall of this.#malls.values()){
      try{mall.close();}catch(err){error??=err;}
    }
    this.#malls.clear();
    if(error)throw error;
  }
}
module.exports={Multiverse,DEFAULT,DEFAULT_LABEL};
