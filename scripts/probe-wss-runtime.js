'use strict';
// Run only against a verified portable app folder (including from the
// extracted bundled Electron in Node mode). No sockets or network.
const path=require('node:path'),{createRequire}=require('node:module'),assert=require('node:assert/strict');
const runtime=require('./runtime-dependencies');
async function probe(appRoot){
  const verified=runtime.verifyRuntime(appRoot);
  assert.deepEqual(verified,{packages:1,files:19,version:'8.23.4'});
  // Prevent the package from loading an optional host-native peer.
  process.env.WS_NO_BUFFER_UTIL='1';process.env.WS_NO_UTF_8_VALIDATE='1';
  const req=createRequire(path.join(appRoot,'package.json')),ws=req('ws');
  assert.equal(req.resolve('ws'),path.join(appRoot,'node_modules','ws','index.js'));
  assert.equal(req('ws/package.json').version,runtime.pin.version);
  assert.equal(typeof ws.WebSocket,'function');
  const good=new ws.Receiver({isServer:false,maxPayload:65536,maxFragments:64,maxBufferedChunks:128,skipUTF8Validation:false});
  let received=false;
  good.on('message',(data,binary)=>{assert.equal(data.toString(),'ok');assert.equal(binary,false);received=true;});
  good.write(Buffer.from([0x81,0x02,0x6f,0x6b]));assert.equal(received,true);
  const bad=new ws.Receiver({isServer:false,maxPayload:65536,maxFragments:64,maxBufferedChunks:128});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Pinned receiver did not enforce its payload bound.')),3000);
    bad.once('error',e=>{clearTimeout(timer);if(e.code==='WS_ERR_UNSUPPORTED_MESSAGE_LENGTH')resolve();else reject(Error('Unexpected receiver refusal.'));});
    // Declared message length is one byte over the cap; no oversized body.
    const header=Buffer.alloc(10);header[0]=0x81;header[1]=127;header.writeUInt32BE(65537,6);bad.write(header);
  });
  return {version:runtime.pin.version,validFrame:true,oversizeRefused:true};
}
if(require.main===module){
  if(process.argv.length!==3){console.error('Usage: probe-wss-runtime.js <verified-app-root>');process.exitCode=1;}
  else probe(path.resolve(process.argv[2])).then(r=>console.log(JSON.stringify(r)),()=>{console.error('Pinned runtime probe failed.');process.exitCode=1;});
}
module.exports={probe};
