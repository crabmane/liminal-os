'use strict';
// This explicitly opted-in smoke uses synthetic fixtures and an already-installed
// local GGUF tag. It does not install, pull, log prompts or verify daemon egress.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Mall}=require('../src/core/shift');
const {localTag}=require('../src/core/ollama');
async function acceptance(model,confirmation,extra=[],createMall=(dir)=>new Mall(dir)){
  if(!localTag(model)||confirmation!=='--ollama-cloud-disabled'||extra.length) {
    throw Error('Usage: node scripts/smoke-local-model.js MODEL:TAG --ollama-cloud-disabled');
  }
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-m2-live-'));
  let mall;
  try {
    mall=createMall(dir);
    const installed=(await mall.models(true)).find(x=>x.name===model);
    if(!installed)throw Error('No matching installed local GGUF tag was found. Nothing was downloaded.');
    const cases=[['single','docs/getting-started.md'],['varied','docs/orientation.md'],['two',null]];
    const rows=[];
    for(const [fixture,expected] of cases){
      const p=mall.claim(fixture),before=mall.snapshot(p.id).digest;
      const receipt=await mall.runModel(p.id,{model,approved:true,cloudDisabled:true});
      const sameOriginal=mall.snapshot(p.id).digest===before;
      const verified=expected?
        receipt.mode==='local-ollama'&&receipt.status==='review'&&receipt.after?.[0]?.target===expected&&
          receipt.model?.model===model&&receipt.model?.digest===installed.digest&&typeof receipt.patch==='string':
        receipt.status==='choice'&&receipt.mode==='scripted-offline'&&!receipt.model&&!receipt.patch;
      rows.push({fixture,mode:receipt.mode,status:receipt.status,passed:verified&&sameOriginal,originalUnchanged:sameOriginal,
        promptTokens:receipt.model?.promptTokens??null,outputTokens:receipt.model?.outputTokens??null});
    }
    const report={test:'M2 local model acceptance',completedAt:new Date().toISOString(),platform:process.platform,arch:process.arch,
      model,modelDigest:installed.digest,passed:rows.every(x=>x.passed),daemonEgressVerified:false,cases:rows};
    return report;
  }finally{try{mall?.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}}
}
if(require.main===module)acceptance(process.argv[2],process.argv[3],process.argv.slice(4))
  .then(report=>{console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;})
  .catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={acceptance};
