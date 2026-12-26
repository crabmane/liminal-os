'use strict';
// Actual disposable files and descriptors. Only procfs magic is synthetic.
// Never read this host's /proc/net or contact a network from these fixtures.
const fs=require('node:fs'),path=require('node:path');
const {tempDir}=require('./tempdir');
const {PROC_MAGIC}=require('../src/core/network-counters');
const header='Inter-|   Receive                                                |  Transmit\n face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed\n';
const row=(name,rx='0',tx='0')=>' '+name+': '+[rx,0,0,0,0,0,0,0,tx,0,0,0,0,0,0,0].join(' ')+'\n';
const body=header+row('local-private','2147483648','8589934592');
function fixture(contents=body){
 const root=tempDir('liminal-net-counters-'),proc=path.join(root,'proc'),pid=path.join(proc,String(process.pid)),net=path.join(pid,'net'),dev=path.join(net,'dev');
 fs.mkdirSync(net,{recursive:true});fs.writeFileSync(dev,contents);fs.chmodSync(dev,0o444);
 const virtualDev='/proc/'+process.pid+'/net/dev';
 const translate=p=>{
   if(p!=='/proc'&&p!=='/proc/'+process.pid&&p!=='/proc/'+process.pid+'/net'&&p!==virtualDev)throw Error('Fixture refuses path outside exact procfs namespace');
   return path.join(proc,p.slice(5));
 };
 const virtual=p=>p===proc?'/proc':p.startsWith(proc+path.sep)?'/proc/'+path.relative(proc,p).split(path.sep).join('/'):p;
 const probes=[],opens=[],reads=[],closes=[],overrides={};
 const io={
   async lstat(p,o){probes.push(['lstat',p]);if(overrides.lstat)await overrides.lstat(p);return fs.promises.lstat(translate(p),o);},
   async realpath(p){probes.push(['realpath',p]);return virtual(await fs.promises.realpath(translate(p)));},
   async statfs(p){probes.push(['statfs',p]);await fs.promises.statfs(translate(p));return {type:overrides.magic??PROC_MAGIC};},
   async open(p,flags){
     opens.push({path:p,flags});if(overrides.beforeOpen)await overrides.beforeOpen(p);
     const h=await fs.promises.open(translate(p),flags);
     return {stat:o=>h.stat(o),async read(buffer,offset,length,position){
       reads.push({path:p,offset,length,position});if(overrides.beforeRead)await overrides.beforeRead(p);
       const r=await h.read(buffer,offset,Math.min(length,overrides.chunk??length),position);
       if(overrides.afterRead)await overrides.afterRead(p,r);return r;
     },async close(){await h.close();closes.push(p);if(overrides.closeFailure)throw Error('synthetic close error');}};
   }
 };
 return {root,proc,pid,net,dev,virtualDev,io,probes,opens,reads,closes,overrides};
}
module.exports={header,row,body,fixture};
