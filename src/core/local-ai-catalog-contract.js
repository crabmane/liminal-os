'use strict';
// Typed, in-process metadata projection. Not a raw JSON parser, network
// authority, proof of installation, or a grant to run a model.
const {types}=require('node:util');
const {setupCatalog}=require('./ollama');
const FORMAT='liminal-local-ai-catalog/1';
const refuse=()=>({error:'Invalid or ambiguous local AI catalog.'});
function isRecord(value){
  return value!==null&&typeof value==='object'&&!types.isProxy(value)&&!Array.isArray(value)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(value));
}
function data(value,key){
  const descriptor=Object.getOwnPropertyDescriptor(value,key);
  if(!descriptor)return undefined;
  if(!Object.hasOwn(descriptor,'value'))throw Error('Not data');
  return descriptor.value;
}
const bounded=(value,limit)=>typeof value==='string'&&value.length<=limit?value:null;
function inspect(input){
  try{
    if(!isRecord(input)||Reflect.ownKeys(input).length!==2||data(input,'format')!==FORMAT)return refuse();
    const catalog=data(input,'catalog');
    if(!isRecord(catalog))return refuse();
    const models=data(catalog,'models');
    if(types.isProxy(models)||!Array.isArray(models)||models.length>1024||
       Reflect.ownKeys(models).length!==models.length+1)return refuse();
    const projected=[];
    for(let i=0;i<models.length;i++){
      if(!Object.hasOwn(models,i))return refuse();
      const row=data(models,String(i));
      if(row===null||typeof row!=='object'||Array.isArray(row)&&!types.isProxy(row)){projected.push(null);continue;}
      if(!isRecord(row))return refuse();
      const detail=data(row,'details'),size=data(row,'size');
      if(detail!==null&&typeof detail==='object'&&!Array.isArray(detail)&&!isRecord(detail))return refuse();
      // Only fields the production validator needs. In particular, aliases
      // from filtered-out rows remain present to detect ambiguous local tags.
      projected.push({name:bounded(data(row,'name'),123),model:bounded(data(row,'model'),123),
        digest:bounded(data(row,'digest'),64),size:Number.isSafeInteger(size)&&size>0?size:null,
        details:{format:isRecord(detail)?bounded(data(detail,'format'),4):null},
        remote_host:!!data(row,'remote_host'),remote_model:!!data(row,'remote_model')});
    }
    // Exact production rules, not another Electron catalog implementation.
    return {format:FORMAT,models:setupCatalog({models:projected})};
  }catch{return refuse();}
}
module.exports={FORMAT,inspect};
