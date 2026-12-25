'use strict';
// A bounded, read-only projection of immutable returned model steps. No
// provider configuration, task text, or endpoint is used to infer a price.
const { redact } = require('./tools');
const MAX_STEPS = 10000, MAX_MODELS = 64;
const providers = new Set(['ollama','openai-compatible','magnitude','claude-code','worker']);
const count = n => Number.isSafeInteger(n) && n >= 0;
function modelUsage(h) {
  // Bound individual payloads and total history read; never export event data.
  const rows = h.all(`WITH limited AS (
    SELECT CASE WHEN length(CAST(data AS BLOB))<=4096 THEN data END AS data FROM events WHERE type='step.model' ORDER BY id DESC LIMIT ?
  ) SELECT CASE WHEN json_valid(data) THEN CASE
    WHEN json_type(data,'$.tokensIn')='integer' AND json_type(data,'$.tokensOut')='integer' THEN data END END AS data FROM limited`, MAX_STEPS+1);
  return summarizeModelUsageRows(rows);
}
// Shared ledger partition for a separately scoped, SQL-projected counts-only reader.
function summarizeModelUsageRows(rows) {
  const partial = rows.length > MAX_STEPS, groups = new Map();
  let unknownSteps=0, omittedModelSteps=0, scriptedSteps=0;
  const unavailable=()=>({version:1,available:false,reason:'Recorded model usage exceeds the exact integer range.',models:[],apiCost:null});
  for(const row of rows.slice(0,MAX_STEPS)){
    let d;try{d=JSON.parse(row.data);}catch{}
    if(!d||typeof d!=='object'||Array.isArray(d)||!count(d.tokensIn)||!count(d.tokensOut)||typeof d.estimated!=='boolean'){
      unknownSteps++;continue;
    }
    if(d.provider==='scripted'){scriptedSteps++;continue;}
    // Match the recorded provider and model, never the current agent configuration.
    // Do not display unknown labels, paths, controls or data resembling secrets.
    if(!providers.has(d.provider)||typeof d.model!=='string'||!d.model.length||d.model.length>120||
       !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*(?![\s\S])/.test(d.model)||redact(d.model)!==d.model||
       d.model.includes(':/')||d.model.split('/').includes('..')){
      unknownSteps++;continue;
    }
    const key=d.provider+'\0'+d.model;
    let g=groups.get(key);
    if(!g){
      if(groups.size>=MAX_MODELS){omittedModelSteps++;continue;}
      g={provider:d.provider,model:d.model,reportedSteps:0,estimatedSteps:0,reportedTokensIn:0,reportedTokensOut:0,estimatedTokensIn:0,estimatedTokensOut:0};
      groups.set(key,g);
    }
    const kind=d.estimated?'estimated':'reported';
    g[kind+'Steps']++;g[kind+'TokensIn']+=d.tokensIn;g[kind+'TokensOut']+=d.tokensOut;
    if(!count(g[kind+'TokensIn'])||!count(g[kind+'TokensOut']))return unavailable();
  }
  return {version:1,available:true,models:[...groups.values()],scriptedSteps,unknownSteps,omittedModelSteps,
    inspectedSteps:Math.min(rows.length,MAX_STEPS),olderHistoryOmitted:partial,apiCost:null};
}
module.exports={modelUsage,summarizeModelUsageRows,MAX_STEPS,MAX_MODELS};
