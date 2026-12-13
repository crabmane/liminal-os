'use strict';
const {spawn}=require('node:child_process');
const path=require('node:path');
const VERSION='2025-11-25';
const server=path.resolve(__dirname,'..','..','scripts','mcp-receipts.js');
function mcpEvidence({profile,receipt,approved}={}){
  if(approved!==true||typeof profile!=='string'||!path.isAbsolute(profile)||!Number.isSafeInteger(receipt)||receipt<1)throw Error('Approve one local receipt lookup.');
  const hello={id:1,method:'initialize',params:{protocolVersion:VERSION,capabilities:{},clientInfo:{name:'liminal-desktop',version:'0.3.1'}}};
  return new Promise((resolve,reject)=>{
    const env=process.platform==='win32'&&process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{};
    if(process.versions.electron) env.ELECTRON_RUN_AS_NODE='1';
    const child=spawn(process.execPath,[server,profile],{shell:false,windowsHide:true,env,
      stdio:['pipe','pipe','ignore']});
    let wait=1, settled=false, buffer='', count=0;
    const timer=setTimeout(()=>finish(null),3500);
    function finish(value){
      if(settled)return;
      settled=true;clearTimeout(timer);
      child.stdin.end();
      child.kill();
      const done=()=>value?resolve(value):reject(Error('The bundled MCP server did not return verified receipt evidence.'));
      // Settle only once the child has exited, so it no longer holds the profile open (Windows locks it).
      if(child.pid===undefined||child.exitCode!==null||child.signalCode!==null)done();
      else child.once('close',done);
    }
    function send(r){child.stdin.write(JSON.stringify({jsonrpc:'2.0',...r})+'\n');}
    child.on('error',()=>finish(null));
    child.on('close',()=>finish(null));
    child.stdin.on('error',()=>finish(null));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',text=>{
      if(settled)return;
      count+=Buffer.byteLength(text);if(count>64000){finish(null);return;}
      buffer+=text;
      let line;
      while(!settled&&(line=buffer.indexOf('\n'))>=0){
        const raw=buffer.slice(0,line);buffer=buffer.slice(line+1);
        try{
          const res=JSON.parse(raw);
          if(res.jsonrpc!=='2.0'||res.id!==wait||res.error)throw Error();
          if(wait===1 && res.result.protocolVersion===VERSION){
            wait=2;send({method:'notifications/initialized'});send({id:2,method:'tools/list'});
          }else if(wait===2&&res.result.tools.some(t=>t.name==='receipt_evidence')){
            wait=3;send({id:3,method:'tools/call',params:{name:'receipt_evidence',arguments:{id:receipt}}});
          }else if(wait===3&&!res.result.isError){
            const value=JSON.parse(res.result.content[0].text);
            if(value.id!==receipt||!Number.isInteger(value.brokenBefore)||!Number.isInteger(value.checkedAfter))throw Error();
            finish(value);
          }else throw Error();
        }catch{finish(null);}
      }
    });
    send(hello);
  });
}
module.exports={mcpEvidence};
