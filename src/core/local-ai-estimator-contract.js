'use strict';
// Data-only advisory interchange; not an installed-model proof or consent token.
// Call only with a current owner-reviewed catalog and memory snapshot.
const {types}=require('node:util');
const {recommend}=require('./local-ai-setup');
const {localTag}=require('./ollama');
const FORMAT='liminal-local-ai-estimator/1';
const refuse=()=>({error:'Invalid local AI estimator input.'});
function exact(value,fields){
  if(!value||typeof value!=='object'||types.isProxy(value)||Array.isArray(value)||
     ![Object.prototype,null].includes(Object.getPrototypeOf(value)))return false;
  const descriptors=Object.getOwnPropertyDescriptors(value);
  return Reflect.ownKeys(descriptors).length===fields.length&&fields.every(k=>Object.hasOwn(descriptors,k)&&Object.hasOwn(descriptors[k],'value'));
}
const count=(n,min)=>n===null||Number.isSafeInteger(n)&&n>=min;
function evaluate(input){
  if(!exact(input,['format','machine','models','settings'])||input.format!==FORMAT||
     !exact(input.machine,['totalMB','freeMB'])||!count(input.machine.totalMB,1)||!count(input.machine.freeMB,0)||
     !exact(input.settings,['task','preference','gaming'])||types.isProxy(input.models)||!Array.isArray(input.models)||input.models.length>128)return refuse();
  // No sparse arrays, accessors, unrelated properties or ambiguous model names.
  const rows=[],seen=new Set(),descriptors=Object.getOwnPropertyDescriptors(input.models);
  if(Reflect.ownKeys(descriptors).length!==input.models.length+1)return refuse();
  for(let i=0;i<input.models.length;i++){
    const d=descriptors[i];
    if(!d||!Object.hasOwn(d,'value'))return refuse();
    const m=d.value;
    if(!exact(m,['name','sizeBytes'])||!localTag(m.name)||!count(m.sizeBytes,1)||seen.has(m.name.toLowerCase()))return refuse();
    seen.add(m.name.toLowerCase());rows.push({name:m.name,sizeBytes:m.sizeBytes});
  }
  try{return {format:FORMAT,...recommend(input.machine,rows,input.settings)};}catch{return refuse();}
}
module.exports={FORMAT,evaluate};
