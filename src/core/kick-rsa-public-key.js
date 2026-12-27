'use strict';
// Shared public-key trust boundary for retrieval and direct verifier settings.
// Public key shape alone does not establish its provenance or prove it is a
// correctly generated RSA semiprime. Use the authorized provider key path.
const {createPublicKey,KeyObject}=require('node:crypto');
const KEY_BYTES=8192;
const uint=value=>{
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value)||value.length>KEY_BYTES)return null;
  const bytes=Buffer.from(value,'base64url');
  // JWK Base64urlUInt excludes sign padding, leading zeros and non-minimal
  // encodings. Node/OpenSSL can parse other invalid RSA parameter values.
  return bytes.length&&bytes[0]!==0&&bytes.toString('base64url')===value?bytes:null;
};
function validatedKickPublicKey(value){
  try{
    let key,original=null;
    if(value instanceof KeyObject)key=value;
    else{
      if(typeof value!=='string'||Buffer.byteLength(value)>KEY_BYTES)return null;
      const m=/^-----BEGIN PUBLIC KEY-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END PUBLIC KEY-----(?:\r?\n)?$/.exec(value);
      if(!m||m[0]!==value)return null;
      const b64=m[1].replace(/\r?\n/g,'');
      if(!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))return null;
      original=Buffer.from(b64,'base64');if(!original.length||original.toString('base64')!==b64)return null;
      key=createPublicKey({key:original,format:'der',type:'spki'});
    }
    const details=key.asymmetricKeyDetails,bits=details?.modulusLength;
    // Conservative local policy: 65537 is an odd nontrivial, widely used
    // exponent. The Kick docs specify RSA, not a guaranteed exponent;
    // unsupported rotation is refused for review rather than weakened.
    if(key.type!=='public'||key.asymmetricKeyType!=='rsa'||!Number.isInteger(bits)||bits<2048||bits>8192||details.publicExponent!==65537n)return null;
    const jwk=key.export({format:'jwk'}),modulus=uint(jwk.n),exponent=uint(jwk.e);
    if(jwk.kty!=='RSA'||!modulus||!exponent||jwk.e!=='AQAB'||!(modulus.at(-1)&1)||
      (modulus.length-1)*8+32-Math.clz32(modulus[0])!==bits)return null;
    const der=key.export({format:'der',type:'spki'});
    // Strict re-encoding comparison refuses trailing bytes, noncanonical
    // DER structure and redundant signed-integer padding in provided PEM.
    if(der.length>KEY_BYTES||(original&&!der.equals(original)))return null;
    return {publicKey:key,der};
  }catch{return null;}
}
module.exports={KEY_BYTES,validatedKickPublicKey};
