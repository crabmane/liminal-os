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
module.exports={reflectsCredential};
