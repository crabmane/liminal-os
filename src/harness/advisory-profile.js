'use strict';
// Stateless mapping of an already persisted ordinary provider profile to a
// distinct advisory-only configuration. This is not permission to run it.
const {types:{isProxy}}=require('node:util');
const {validateOpenAI}=require('./openai-advisory');
const {validateAnthropic}=require('./anthropic-advisory');
const {createGeminiAdvisory}=require('./gemini-advisory');
const {redact}=require('./tools');

// The ordinary provider validator persists a slashless base URL, rather
// than the SDK's trailing-slash base or full /chat/completions URL.
// No URL parsing or normalization of a raw input here.
const CANONICAL=Object.freeze({
  'https://api.openai.com/v1':'openai-advisory',
  'https://api.anthropic.com/v1':'anthropic-advisory',
  'https://generativelanguage.googleapis.com/v1beta/openai':'gemini-advisory',
});
const keys=['kind','model','endpoint','keyEnv','remote'];
const unavailable=()=>{throw Error('Advisory profile selection does not access credentials or network.');};
function mapPersistedAdvisoryProfile(provider){
  try {
    if(!provider||typeof provider!=='object'||isProxy(provider)||
       ![Object.prototype,null].includes(Object.getPrototypeOf(provider)))return null;
    if(Reflect.ownKeys(provider).length!==keys.length)return null;
    const snapshot=Object.create(null);
    for(const k of keys){
      const d=Object.getOwnPropertyDescriptor(provider,k);
      if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;
      snapshot[k]=d.value;
    }
    const {kind,model,endpoint,keyEnv,remote}=snapshot;
    if(kind!=='openai-compatible'||remote!==true||typeof endpoint!=='string'||
       !Object.hasOwn(CANONICAL,endpoint)||typeof model!=='string'||!model||model.length>128||
       model.trim()!==model||/[\s\p{Cf}\p{Cs}]/u.test(model)||redact(model)!==model||
       // Never reinterpret a bare/"latest"/"default" alias as a model.
       /(?:^|[-.])(?:latest|default|current)(?:$|[-.])/i.test(model)||
       typeof keyEnv!=='string'||!keyEnv||keyEnv.length>64||
       keyEnv.trim()!==keyEnv||!/^[A-Z][A-Z0-9_]{1,63}$/.test(keyEnv))return null;
    const profile={kind:CANONICAL[endpoint],model,keyEnv};
    if(profile.kind==='openai-advisory')return Object.freeze(validateOpenAI(profile));
    if(profile.kind==='anthropic-advisory')return Object.freeze(validateAnthropic(profile));
    // Official Gemini env names; allow clearly provider-specific named
    // launch variable too, never unrelated secrets or automatic fallback.
    if(keyEnv!=='GOOGLE_API_KEY'&&!/^GEMINI(?:_[A-Z0-9]+)*_API_KEY$/.test(keyEnv))return null;
    createGeminiAdvisory({enabled:true,model,keyEnv},{currentScope:unavailable,readEnv:unavailable,fetch:unavailable});
    return Object.freeze(profile);
  }catch{return null;}
}
module.exports={mapPersistedAdvisoryProfile,CANONICAL};
