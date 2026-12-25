'use strict';
// Ephemeral keyed fingerprints for exact known native-only values. A rolling
// prefilter limits expensive confirmations. This is not generic secret
// classification or arbitrary obfuscation detection.
const {randomBytes,createHmac,timingSafeEqual}=require('node:crypto');
const BASE=257,LIMITS=Object.freeze({pins:6,valueChars:4096,inputChars:8192,confirmations:64});
function decodePercent(text){
  // Independently decode valid percent octets, including complete UTF-8
  // sequences for Unicode file paths. Malformed adjacent bytes cannot
  // prevent valid ASCII or valid UTF-8 sequences from being checked.
  return text.replace(/(?:%[0-9a-f]{2})+/gi,run=>{
    let out='';
    for(let i=0;i<run.length;){
      const b=parseInt(run.slice(i+1,i+3),16),width=b>=0xc2&&b<=0xdf?2:b>=0xe0&&b<=0xef?3:b>=0xf0&&b<=0xf4?4:1;
      if(width>1&&i+width*3<=run.length){
        try{out+=decodeURIComponent(run.slice(i,i+width*3));i+=width*3;continue;}catch{}
      }
      out+=String.fromCharCode(b);i+=3;
    }
    return out;
  });
}
function createPrivateProjectionGuard(values=[]){
  const key=randomBytes(32),pins=[];let cleared=false;
  const digest=value=>createHmac('sha256',key).update(value,'utf16le').digest();
  function add(value){
    if(cleared||typeof value!=='string'||value.length<1||value.length>LIMITS.valueChars||pins.length>=LIMITS.pins)throw Error('Private projection guard refused.');
    let rolling=0,power=1;
    for(let i=0;i<value.length;i++){rolling=(Math.imul(rolling,BASE)+value.charCodeAt(i))>>>0;if(i)power=Math.imul(power,BASE)>>>0;}
    pins.push({length:value.length,rolling,power,tag:digest(value)});value=null;
  }
  function matches(text,p,budget){
    if(text.length<p.length)return false;let rolling=0;
    for(let i=0;i<p.length;i++)rolling=(Math.imul(rolling,BASE)+text.charCodeAt(i))>>>0;
    for(let i=0;;i++){
      if(rolling===p.rolling){
        if(budget.left<=0)return true;
        budget.left--;const val=digest(text.slice(i,i+p.length)),same=timingSafeEqual(val,p.tag);val.fill(0);if(same)return true;
      }
      if(i+p.length===text.length)return false;
      rolling=(Math.imul((rolling-Math.imul(text.charCodeAt(i),p.power))>>>0,BASE)+text.charCodeAt(i+p.length))>>>0;
    }
  }
  function has(text,budget={left:LIMITS.confirmations}){
    if(cleared||typeof text!=='string')return false;
    if(text.length>LIMITS.inputChars)return true;
    for(let pass=0;pass<=2;pass++){
      if(pins.some(p=>matches(text,p,budget)))return true;
      const next=decodePercent(text);if(next===text)break;text=next;
    }
    return false;
  }
  function clear(){if(!cleared){cleared=true;key.fill(0);for(const p of pins){p.tag.fill(0);p.length=p.rolling=p.power=0;}pins.length=0;}}
  try{if(!Array.isArray(values)||values.length>LIMITS.pins)throw Error('Private projection guard refused.');for(const value of values)add(value);}
  catch(error){clear();throw error;}finally{values=null;}
  return Object.freeze({add,has,clear});
}
module.exports={createPrivateProjectionGuard,LIMITS};
