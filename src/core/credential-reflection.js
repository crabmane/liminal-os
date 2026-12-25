'use strict';
// Conservative bounded raw/ASCII percent reflection check. This is not
// arbitrary obfuscation detection or a secret classifier.
function reflectsCredential(value,secret){
  if(typeof value==='number'&&Number.isSafeInteger(value))value=String(value);
  if(typeof value!=='string'||typeof secret!=='string'||!secret)return false;
  if(value.length>65536||secret.length>4096)return true;
  let text=value;
  const encoded=encodeURIComponent(secret);
  for(let pass=0;pass<=2;pass++){
    if(text.includes(secret)||text.includes(encoded))return true;
    // Each well-formed byte escape is decoded independently. One invalid
    // escape cannot hide adjacent selective/mixed-case/double encoding.
    const decoded=text.replace(/%([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
    if(decoded===text)break;
    text=decoded;
  }
  return false;
}
// One-way fingerprints of consumed OAuth material. A cheap rolling hash
// identifies candidate substrings; SHA-256 confirms full exact matches. The
// returned closure retains lengths/hashes, not the raw unused credentials.
const {createHash}=require('node:crypto');
const BASE=257;
const sha=v=>createHash('sha256').update(v).digest('hex');
function fingerprints(values){
  if(!Array.isArray(values)||values.length>6)throw Error('Credential guard refused.');
  return values.filter(v=>v!=null).map(v=>{
    if(typeof v!=='string'||v.length<16||v.length>4096)throw Error('Credential guard refused.');
    let rolling=0,power=1;
    for(let i=0;i<v.length;i++){rolling=(Math.imul(rolling,BASE)+v.charCodeAt(i))>>>0;if(i)power=Math.imul(power,BASE)>>>0;}
    return {length:v.length,rolling,power,digest:sha(v)};
  });
}
function matchesFingerprint(text,f,budget){
  if(text.length<f.length)return false;
  let rolling=0;
  for(let i=0;i<f.length;i++)rolling=(Math.imul(rolling,BASE)+text.charCodeAt(i))>>>0;
  for(let i=0;;i++){
    if(rolling===f.rolling){
      if(--budget.left<0||sha(text.slice(i,i+f.length))===f.digest)return true;
    }
    if(i+f.length===text.length)return false;
    rolling=(Math.imul((rolling-Math.imul(text.charCodeAt(i),f.power))>>>0,BASE)+text.charCodeAt(i+f.length))>>>0;
  }
}
function privateFingerprintGuard(pins){
  return value=>{
    if(typeof value==='number'&&Number.isSafeInteger(value))value=String(value);
    if(typeof value!=='string')return false;
    if(value.length>8192)return true;
    let text=value;const budget={left:64};
    for(let pass=0;pass<=2;pass++){
      if(pins.some(f=>matchesFingerprint(text,f,budget)))return true;
      const decoded=text.replace(/%([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
      if(decoded===text)break;text=decoded;
    }
    return false;
  };
}
const credentialFingerprintGuard=values=>privateFingerprintGuard(fingerprints(values));
module.exports={reflectsCredential,credentialFingerprintGuard};
