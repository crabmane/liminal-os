'use strict';
const {createHash}=require('node:crypto');
// Geometry is regenerated, not saved. This version is part of the saved identity.
const VERSION=1, SIZE=32, MAX_BLOCK=4095;
const GATES=Object.freeze({
  N:['Skylight Galleries','Planetarium','#b9d4ed',['Experiment studio','Public exhibition']],
  E:['Freight Annex','Service railway','#e7a675',['Project team bay','Shared automation lab']],
  S:['Lower Concourse','Flooded food court','#6fe0d1',['Commuter interchange','Water garden']],
  W:['After Hours','Midnight arcade','#dca6ff',['Housing bay','Cinema and case room']],
});
function generateWing(seed,side,block){
  if(typeof seed!=='string'||!seed||seed.length>32||typeof side!=='string'||!Object.hasOwn(GATES,side)||!Number.isInteger(block)||block<0||block>MAX_BLOCK)throw Error('Invalid gate block.');
  const [name,landmark,color,uses]=GATES[side];
  const digest=createHash('sha256').update(JSON.stringify([seed,side,block,0,VERSION])).digest();
  const tiles=Array.from({length:SIZE},()=>Array(SIZE).fill('#'));
  const put=(x,y,value)=>{tiles[y][x]=value;};
  const hall=14+digest[0]%5;
  // Each threshold is centered. Its joining corridor and through path are carved first.
  for(let y=0;y<SIZE;y++)put(hall,y,'.');
  for(const y of [1,30])for(let x=Math.min(16,hall);x<=Math.max(16,hall);x++)put(x,y,'.');
  put(hall,0,'#');put(hall,31,'#');put(16,0,'R');put(16,31,'X');
  const rooms=[];
  for(let i=0;i<6;i++){
    const left=i%2===0,y=4+Math.floor(i/2)*9,x=left?2+digest[2+i]%3:21+digest[2+i]%3;
    const w=5+digest[8+i]%3,h=4+digest[14+i]%3,dy=y+Math.floor(h/2);
    for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)put(xx,yy,i===0?'L':',');
    const door=left?x+w:x-1;
    for(let xx=Math.min(door,hall);xx<=Math.max(door,hall);xx++)put(xx,dy,'.');
    put(door,dy,'D');rooms.push({id:i,x,y,w,h,door:[door,dy],label:i===0?landmark:'Bay '+i});
  }
  return {version:VERSION,size:SIZE,block,side,name,landmark,color,uses:[...uses],rooms,tiles:tiles.map(row=>row.join('')),back:[16,0],out:[16,31]};
}
class ColonyExpansion {
  constructor(db){
    this.db=db;
    db.exec(`CREATE TABLE IF NOT EXISTS gate_block (
      seed TEXT NOT NULL, side TEXT NOT NULL CHECK(side IN ('N','E','S','W')),
      block INTEGER NOT NULL CHECK(block BETWEEN 0 AND 4095), version INTEGER NOT NULL CHECK(version=1),
      discoveries INTEGER NOT NULL DEFAULT 0 CHECK(discoveries BETWEEN 0 AND 63),
      PRIMARY KEY(seed,side,block,version));
      CREATE TABLE IF NOT EXISTS gate_bay (
        seed TEXT NOT NULL, side TEXT NOT NULL, block INTEGER NOT NULL, version INTEGER NOT NULL,
        room INTEGER NOT NULL CHECK(room BETWEEN 1 AND 5), name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 40),
        use INTEGER NOT NULL CHECK(use IN (0,1)), PRIMARY KEY(seed,side,block,version,room));`);
  }
  open(seed,side,block,{discover=false}={}){
    const w=generateWing(seed,side,block), k=[seed,side,block,VERSION];
    if(discover)this.db.prepare('INSERT OR IGNORE INTO gate_block(seed,side,block,version) VALUES(?,?,?,?)').run(...k);
    const record=this.db.prepare('SELECT discoveries FROM gate_block WHERE seed=? AND side=? AND block=? AND version=?').get(...k);
    const updates=this.db.prepare('SELECT room,name,use FROM gate_bay WHERE seed=? AND side=? AND block=? AND version=?').all(...k);
    return {...w,visited:!!record,rooms:w.rooms.map(r=>{
      const saved=updates.find(u=>u.room===r.id);
      return {...r,discovered:!!((record?.discoveries??0)&(1<<r.id)),name:saved?.name??r.label,use:saved?.use??null};
    })};
  }
  change(seed,input){
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Choose a gate action.');
    const allowed={visit:['action','side','block'],discover:['action','side','block','room'],build:['action','side','block','room','name','use']};
    const {action,side,block,room}=input;
    if(!Object.hasOwn(allowed,action)||typeof action!=='string'||Object.keys(input).some(k=>!allowed[action].includes(k)))throw Error('Choose a gate action.');
    if(action==='visit')return this.open(seed,side,block,{discover:true});
    const w=this.open(seed,side,block), k=[seed,side,block,VERSION];
    if(!w.visited||!Number.isInteger(room)||room<0||room>5)throw Error('Visit this block first and choose a room.');
    if(action==='discover'){
      this.db.prepare('UPDATE gate_block SET discoveries=discoveries|? WHERE seed=? AND side=? AND block=? AND version=?').run(1<<room,...k);
    }else{
      const name=typeof input.name==='string'?input.name.trim():'';
      if(room===0||!w.rooms[room].discovered||!name||name.length>40||/[\p{C}]/u.test(name)||![0,1].includes(input.use))throw Error('Survey a bay first. Enter a 1–40 character name and choose a use.');
      this.db.prepare(`INSERT INTO gate_bay(seed,side,block,version,room,name,use) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(seed,side,block,version,room) DO UPDATE SET name=excluded.name,use=excluded.use`).run(...k,room,name,input.use);
    }
    return this.open(seed,side,block);
  }
}
module.exports={generateWing,ColonyExpansion,MAX_BLOCK};
