'use strict';
// Privileged local listener for a trusted, explicitly approved Desktop OAuth
// attempt. No browser, Electron IPC, data files, or account selection here.
const http=require('node:http');
const {createYouTubeDesktopOAuth,AUTH,SCOPE,LIMITS}=require('./youtube-desktop-oauth');
const BIND_MS=5000,SOCKET_LIMIT=8,HEADER_FIELDS=64,FLUSH_MS=1000;
const generic=()=>Error('YouTube local authorization could not be completed.');
const SUCCESS='Authorization received. Return to LIMINAL OS.';
const FAILURE='Authorization could not be completed. Return to LIMINAL OS.';
const activeStates=new Set(['binding','awaiting-authorization','receiving-callback','exchanging']);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function approved(v){return !!v&&Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===1&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,'approved')??{},'value')&&v.approved===true;}
function authorizationUrl(raw,port,clientId){
  if(typeof raw!=='string'||raw.length>4096)throw generic();
  const u=new URL(raw),p=u.searchParams;
  if(u.origin+u.pathname!==AUTH||u.hash||u.username||u.password||[...p].length!==7||
    p.get('client_id')!==clientId||p.get('redirect_uri')!=='http://127.0.0.1:'+port||
    p.get('response_type')!=='code'||p.get('scope')!==SCOPE||p.get('code_challenge_method')!=='S256'||
    !/^[A-Za-z0-9_-]{43}$/.test(p.get('state')??'')||!/^[A-Za-z0-9_-]{43}$/.test(p.get('code_challenge')??''))throw generic();
  return u.href;
}
function callbackFacts(req,port){
  if(!req||req.method!=='GET'||req.socket?.remoteAddress!=='127.0.0.1'||req.socket.localAddress!=='127.0.0.1'||req.socket.localPort!==port||
    typeof req.url!=='string'||req.url.length>LIMITS.callbackBytes||!req.url.startsWith('/?')||/[^\x21-\x7e]|#|%(?![0-9a-f]{2})/i.test(req.url))throw generic();
  const raw=req.rawHeaders;
  if(!Array.isArray(raw)||raw.length%2||raw.length>HEADER_FIELDS*2)throw generic();
  const names=new Set();let size=0,host=null;
  for(let i=0;i<raw.length;i+=2){
    const n=raw[i],v=raw[i+1];
    if(typeof n!=='string'||typeof v!=='string'||!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(n)||/[^\x20-\x7e]/.test(v))throw generic();
    size+=n.length+v.length+4;if(size>LIMITS.headerBytes)throw generic();
    const name=n.toLowerCase();
    if(names.has(name))throw generic();names.add(name);
    if(name==='host')host=v;
    if(['transfer-encoding','expect','upgrade','forwarded','proxy-connection'].includes(name)||name.startsWith('x-forwarded-')||
      (name==='content-length'&&v!=='0')||(name==='connection'&&/(?:^|,)\s*upgrade\s*(?:,|$)/i.test(v)))throw generic();
  }
  if(host!=='127.0.0.1:'+port)throw generic();
  return {method:req.method,remoteAddress:req.socket.remoteAddress,host,target:req.url};
}
function createYouTubeLoopbackCoordinator(config={enabled:false},deps={}){
  if(!config||typeof config!=='object')throw generic();
  const clientId=config.clientId;
  const makeServer=deps.createServer??http.createServer,schedule=deps.setTimer??setTimeout,clear=deps.clearTimer??clearTimeout,onToken=deps.onToken,canAccept=deps.canAccept??(()=>true);
  if(typeof makeServer!=='function'||typeof schedule!=='function'||typeof clear!=='function'||typeof canAccept!=='function'||(config.enabled===true&&typeof onToken!=='function'))throw generic();
  let state=config.enabled?'ready':'disabled',server=null,port=null,timer=null,flushTimer=null,resolveStart=null,response=null,callbackSocket=null,cleanupFailed=false,bindingPending=false,closeIssued=false;
  const sockets=new Set();
  const helper=createYouTubeDesktopOAuth(config,{...deps,onToken:receipt=>{
    if(state!=='exchanging')throw generic();
    onToken(receipt); // privileged caller only; coordinator never stores it
  }});
  function status(){return {state,cleanupFailed,listenerOpen:server?.listening===true,bindingPending,trackedSockets:sockets.size};}
  function clearDeadline(){if(timer!==null){clear(timer);timer=null;}}
  function deadline(fn,ms){clearDeadline();timer=schedule(fn,ms);timer?.unref?.();}
  function destroy(socket){
    if(!socket)return;
    try{socket.destroy();}catch{cleanupFailed=true;}
  }
  function closeServer(){
    if(!server||closeIssued)return;
    closeIssued=true;
    try{server.close(err=>{
      if(!err)bindingPending=false;
      if(err&&err.code!=='ERR_SERVER_NOT_RUNNING')cleanupFailed=true;
      if(err?.code==='ERR_SERVER_NOT_RUNNING'&&bindingPending)closeIssued=false;
    });}catch{cleanupFailed=true;if(bindingPending)closeIssued=false;}
  }
  function closeOthers(keep=null){for(const s of sockets)if(s!==keep)destroy(s);}
  function reply(ok){
    const res=response,socket=callbackSocket;response=null;callbackSocket=null;
    if(!res){destroy(socket);return;}
    try{
      const body=ok?SUCCESS:FAILURE;
      res.writeHead(ok?200:400,{'Content-Type':'text/plain; charset=utf-8','Content-Length':String(Buffer.byteLength(body)),
        'Cache-Control':'no-store','Pragma':'no-cache','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'",
        'X-Content-Type-Options':'nosniff','Connection':'close'});
      flushTimer=schedule(()=>{flushTimer=null;destroy(socket);},FLUSH_MS);flushTimer?.unref?.();
      res.end(body,()=>{if(flushTimer!==null){clear(flushTimer);flushTimer=null;}destroy(socket);});
    }catch{cleanupFailed=true;if(flushTimer!==null){clear(flushTimer);flushTimer=null;}destroy(socket);}
  }
  function finish(to,respond=false){
    if(!activeStates.has(state)&&state!=='ready')return status();
    state=to;clearDeadline();
    try{helper.stop();}catch{cleanupFailed=true;}
    closeServer();
    const pending=resolveStart;resolveStart=null;
    if(respond){closeOthers(callbackSocket);reply(to==='authorized');}
    else{response=null;callbackSocket=null;closeOthers();}
    if(pending)pending({status:state});
    return status();
  }
  function fail(){return finish('failed',!!response);}
  function onConnection(socket){
    if(!activeStates.has(state)||socket?.remoteAddress!=='127.0.0.1'||sockets.size>=SOCKET_LIMIT){destroy(socket);return;}
    sockets.add(socket);socket.once('close',()=>sockets.delete(socket));
    socket.on('error',()=>{}); // never propagate private request details
  }
  function onRequest(req,res){
    if(state!=='awaiting-authorization'){
      // Never respond with or act on a second or stale callback.
      destroy(req?.socket);return;
    }
    response=res;callbackSocket=req?.socket;
    try{
      if(canAccept()!==true)throw generic();
      const facts=callbackFacts(req,port);
      if(!sockets.has(callbackSocket))throw generic();
      state='receiving-callback';
      // Stop accepting a second request before any exchange. Existing socket
      // stays just long enough to receive the fixed local response.
      closeServer();closeOthers(callbackSocket);
      req.once('aborted',()=>{if(['receiving-callback','exchanging'].includes(state))finish('failed');});
      req.once('error',()=>{if(['receiving-callback','exchanging'].includes(state))finish('failed');});
      res.once('close',()=>{if(['receiving-callback','exchanging'].includes(state))finish('failed');});
      req.on('data',()=>{if(state==='receiving-callback')fail();});
      req.once('end',async()=>{
        if(state!=='receiving-callback')return;
        try{if(req.complete!==true||canAccept()!==true){fail();return;}}catch{fail();return;}
        state='exchanging';
        try{
          const r=await helper.acceptCallback(facts);
          if(state==='exchanging'&&r.status==='authorized')finish('authorized',true);
          else if(state==='exchanging')fail();
        }catch{
          if(state==='exchanging'){
            const h=helper.status().state;
            finish(h==='denied'||h==='expired'?h:'failed',true);
          }
        }
      });
    }catch{fail();}
  }
  function onListening(){
    bindingPending=false;
    if(state!=='binding'){closeIssued=false;closeServer();closeOthers();return;}
    try{
      const a=server.address();
      if(!a||a.address!=='127.0.0.1'||!['IPv4',4].includes(a.family)||!integer(a.port,1024,65535))throw generic();
      port=a.port;
      const r=helper.begin(port),url=authorizationUrl(r.authorizationUrl,port,clientId);
      state='awaiting-authorization';deadline(()=>finish('expired',!!response),LIMITS.sessionMs);
      const pending=resolveStart;resolveStart=null;if(pending)pending({status:state,authorizationUrl:url});
    }catch{fail();}
  }
  async function start(approval){
    if(state!=='ready')return {status:state};
    if(!approved(approval)){finish('stopped');return {status:state};}
    state='binding';bindingPending=true;
    return new Promise(resolve=>{
      resolveStart=resolve;
      try{
        server=makeServer({maxHeaderSize:LIMITS.headerBytes,headersTimeout:BIND_MS,requestTimeout:BIND_MS,keepAliveTimeout:1000,connectionsCheckingInterval:1000},onRequest);
        // Do not let Node truncate rawHeaders before duplicate Host checks.
        // maxHeaderSize bounds parser memory; callbackFacts enforces field count.
        server.maxRequestsPerSocket=1;server.maxHeadersCount=0;server.maxConnections=SOCKET_LIMIT;
        server.on('connection',onConnection);
        // Suppress Node's automatic 100-Continue and any upgraded/tunneled path.
        server.on('checkContinue',onRequest);server.on('checkExpectation',onRequest);
        for(const event of ['upgrade','connect'])server.on(event,(_req,socket)=>{destroy(socket);if(activeStates.has(state))fail();});
        server.on('clientError',(_err,socket)=>{destroy(socket);if(activeStates.has(state))fail();});
        server.on('error',()=>{bindingPending=false;if(activeStates.has(state))fail();});
        server.once('listening',onListening);
        deadline(()=>finish('failed'),BIND_MS);
        server.listen({host:'127.0.0.1',port:0,exclusive:true});
      }catch{bindingPending=false;fail();}
    });
  }
  function stop(){
    if(activeStates.has(state)||state==='ready')return finish('stopped');
    if(flushTimer!==null){clear(flushTimer);flushTimer=null;}
    closeServer();closeOthers();return status();
  }
  return Object.freeze({start,stop,status});
}
module.exports={createYouTubeLoopbackCoordinator};
