'use strict';
// Run manually only on a machine already configured with a local-only Ollama daemon.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Mall}=require('../src/core/shift');
(async()=>{
  const model=process.argv[2];
  if(!model || process.argv[3]!=='--ollama-cloud-disabled') throw Error('Usage: node scripts/smoke-local-model.js MODEL:TAG --ollama-cloud-disabled');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-m2-live-'));
  const mall=new Mall(dir);
  try {
    const rows=[];
    for(const mode of ['single','varied','two']){
      const p=mall.claim(mode);
      rows.push(await mall.runModel(p.id,{model,approved:true,cloudDisabled:true}));
    }
    console.log(JSON.stringify({profile:dir,rows},null,2));
    if(rows[0].mode!=='local-ollama'||rows[0].status!=='review'||rows[0].after[0].target!=='docs/getting-started.md'||
       rows[1].mode!=='local-ollama'||rows[1].status!=='review'||rows[1].after[0].target!=='docs/orientation.md'||
       rows[2].status!=='choice'||rows[2].mode!=='scripted-offline')process.exitCode=1;
  }finally{mall.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
