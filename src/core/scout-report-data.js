'use strict';
// Same-process, data-only local inputs. No accessors, proxies, coercion, or
// unrecognized fields; this is not a sandbox or authentication boundary.
const {types}=require('node:util');
function fields(value,allowed){
  if(!value||typeof value!=='object'||types.isProxy(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))
    throw new TypeError('Expected a plain data object');
  const keys=Reflect.ownKeys(value), result=Object.create(null);
  if(keys.length>allowed.length)throw new TypeError('Expected exact bounded data fields');
  for(const key of keys){
    if(!allowed.includes(key))throw new TypeError('Expected exact bounded data fields');
    const d=Object.getOwnPropertyDescriptor(value,key);
    if(!Object.hasOwn(d,'value'))throw new TypeError('Expected exact bounded data fields');
    result[key]=d.value;
  }
  return result;
}
function string(value,label,max,multiline=false){
  if(typeof value!=='string'||value.length>max||value.trim()===''||(multiline?/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value):/[\x00-\x1f\x7f]/.test(value)))
    throw new TypeError(`${label} must be a non-empty bounded string`);
  return value;
}
function time(value){
  if(value===undefined||value===null)return null;
  if(typeof value!=='number'||!Number.isFinite(value))throw new TypeError('at must be finite or null (unknown)');
  return value;
}
module.exports={fields,string,time};
