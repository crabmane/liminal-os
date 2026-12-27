'use strict';
// Explicit Linux procfs counter read only. This file's path is derived
// from the native process identity, never supplied by renderer or agent.
const fs=require('node:fs');
const PROC='/proc',PID_DIR=PROC+'/'+process.pid,NET_DIR=PID_DIR+'/net',NET_DEV=NET_DIR+'/dev';
const PROC_MAGIC=0x9fa0n,MAX_ROWS=128,MAX_BYTES=65536,MAX_READS=64;
const MAX_U64=(1n<<64n)-1n,MAX_AGGREGATE=MAX_U64*BigInt(MAX_ROWS);
const fail=()=>Error('Local network counters unavailable.');
const sameStat=(a,b)=>!!a&&!!b&&typeof a.dev==='bigint'&&typeof a.ino==='bigint'&&
  a.dev===b.dev&&a.ino===b.ino&&a.mode===b.mode;
const trim=s=>s.replace(/^[ \t]+|[ \t]+$/g,'');
const words=s=>trim(s).split(/[ \t]+/);
const number=value=>{
  if(!/^(?:0|[1-9][0-9]{0,19})(?![\s\S])/.test(value))throw fail();
  const n=BigInt(value);if(n>MAX_U64)throw fail();return n;
};
// Accept only the kernel's two header lines, one to 128 distinct
// conventional Linux interface names, and exactly 16 u64 counters per
// row. Never retain or project names or other fields.
function parseNetworkCounters(buffer){
  if(!Buffer.isBuffer(buffer)||buffer.length===0||buffer.length>MAX_BYTES||
     !buffer.every(b=>b===9||b===10||b>=32&&b<=126)||buffer.at(-1)!==10)throw fail();
  const lines=buffer.toString('ascii').split('\n');lines.pop();
  if(lines.length<3||lines.length>MAX_ROWS+2)throw fail();
  const first=lines[0].split('|').map(trim);
  const second=lines[1].split('|').map(s=>words(s).join(' '));
  if(first.length!==3||first[0]!=='Inter-'||first[1]!=='Receive'||first[2]!=='Transmit'||
     second.length!==3||second[0]!=='face'||second[1]!=='bytes packets errs drop fifo frame compressed multicast'||
     second[2]!=='bytes packets errs drop fifo colls carrier compressed')throw fail();
  const seen=new Set();
  let received=0n,transmitted=0n;
  for(const line of lines.slice(2)){
    const fields=line.split(':');
    if(fields.length!==2)throw fail();
    const name=trim(fields[0]);
    if(!/^[A-Za-z0-9_.@-]{1,15}$/.test(name)||seen.has(name))throw fail();
    seen.add(name);
    const counters=words(fields[1]);
    if(counters.length!==16)throw fail();
    const values=counters.map(number);
    received+=values[0];transmitted+=values[8];
  }
  if(received>MAX_AGGREGATE||transmitted>MAX_AGGREGATE)throw fail();
  return {receivedBytes:String(received),transmittedBytes:String(transmitted)};
}

// This native-only function runs INSIDE the existing one-shot device-read
// lease. Scope/time checks bracket every awaited operation. Acquisition
// records the descriptor before the post-check, so cancellation retains
// the shared lease until actual cleanup (including a delayed open).
async function readNetworkCounters({io,check,cleanupFailure}){
  const step=async fn=>{check();const result=await fn();check();return result;};
  const lstat=p=>step(()=>io.lstat(p,{bigint:true}));
  const real=p=>step(()=>io.realpath(p));
  const magic=async p=>{if((await step(()=>io.statfs(p,{bigint:true})))?.type!==PROC_MAGIC)throw fail();};
  const root=await lstat(PROC);
  if(!root.isDirectory()||root.isSymbolicLink()||typeof root.dev!=='bigint'||
     typeof root.ino!=='bigint'||typeof root.mode!=='bigint'||await real(PROC)!==PROC)throw fail();
  await magic(PROC);
  const onRoot=s=>s&&s.dev===root.dev&&typeof s.ino==='bigint'&&typeof s.mode==='bigint';
  const directory=async p=>{
    const s=await lstat(p);
    if(!onRoot(s)||!s.isDirectory()||s.isSymbolicLink()||await real(p)!==p)throw fail();
    await magic(p);return s;
  };
  const processDirectory=await directory(PID_DIR),networkDirectory=await directory(NET_DIR);
  const checkDirectories=async()=>{
    if(!sameStat(root,await directory(PROC))||!sameStat(processDirectory,await directory(PID_DIR))||
       !sameStat(networkDirectory,await directory(NET_DIR)))throw fail();
  };
  const readable=s=>onRoot(s)&&s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&(s.mode&0o222n)===0n;
  const initial=await lstat(NET_DEV);
  if(!readable(initial)||await real(NET_DEV)!==NET_DEV)throw fail();
  await magic(NET_DEV);
  if(typeof fs.constants.O_NOFOLLOW!=='number'||typeof fs.constants.O_NONBLOCK!=='number')throw fail();
  const flags=fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK;
  let handle=null;
  try{
    check();handle=await io.open(NET_DEV,flags);check();
    const opened=await step(()=>handle.stat({bigint:true}));
    const checkFile=async()=>{
      const descriptor=await step(()=>handle.stat({bigint:true})),current=await lstat(NET_DEV);
      if(!readable(descriptor)||!readable(current)||!sameStat(initial,opened)||
         !sameStat(opened,descriptor)||!sameStat(descriptor,current)||await real(NET_DEV)!==NET_DEV)throw fail();
      await magic(NET_DEV);await checkDirectories();
    };
    if(!readable(opened))throw fail();
    await checkFile();
    const buffer=Buffer.alloc(MAX_BYTES+1);
    let used=0;
    for(let calls=1;;calls++){
      if(calls>MAX_READS||used>MAX_BYTES)throw fail();
      const length=Math.min(8192,buffer.length-used);
      const r=await step(()=>handle.read(buffer,used,length,null));
      if(!Number.isInteger(r?.bytesRead)||r.bytesRead<0||r.bytesRead>length)throw fail();
      if(r.bytesRead===0)break;
      used+=r.bytesRead;
    }
    await checkFile();
    check();const counts=parseNetworkCounters(buffer.subarray(0,used));check();
    return counts;
  }finally{
    if(handle!==null)try{await handle.close();}catch{cleanupFailure();throw fail();}
  }
}
module.exports={readNetworkCounters,parseNetworkCounters,PROC_MAGIC,MAX_ROWS,MAX_BYTES,MAX_READS};
