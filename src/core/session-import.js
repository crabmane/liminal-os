'use strict';

const fs = require('node:fs');
const path = require('node:path');
// Supported top-level events from https://learn.chatgpt.com/docs/non-interactive-mode.
// This is an aggregate of a locally exported stdout trace, not replay/authentication.
const EVENT_TYPES = Object.freeze([
  'thread.started', 'turn.started', 'turn.completed', 'turn.failed',
  'item.started', 'item.updated', 'item.completed', 'error',
]);
const FORMATS=Object.freeze({
  codex:{id:'codex-exec-jsonl',label:'Codex',types:new Set(EVENT_TYPES)},
  // Claude Code's documented non-interactive stdout format, not internal project history:
  // https://code.claude.com/docs/en/headless#stream-responses
  // https://code.claude.com/docs/en/agent-sdk/typescript#sdkmessage
  claude:{id:'claude-stream-jsonl',label:'Claude Code',types:new Set(['system','assistant','user','result','stream_event'])},
});
function transcriptFormat(provider){
  if(typeof provider!=='string'||!Object.hasOwn(FORMATS,provider))throw Error('Choose Claude Code or Codex.');
  return FORMATS[provider];
}
const MAX_BYTES = 1_048_576;
const MAX_LINE_BYTES = 131_072;
const MAX_RECORDS = 5_000;
const remotePrefix = /^[/\\]{2}/;
const utcTime = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/;

function timestamp(value) {
  if (typeof value !== 'string') return null;
  const match = utcTime.exec(value);
  if (!match) return null;
  const canonical = match[1]+'.'+(match[2]??'').padEnd(3,'0')+'Z';
  const ms = Date.parse(canonical);
  return Number.isFinite(ms) && new Date(ms).toISOString()===canonical ? ms : null;
}
function aggregate(buf,format) {
  const events = {};
  const claude=format.id===FORMATS.claude.id;
  let marker=false,successfulResults=0,errorResults=0;
  let unknownEvents=0,totalEvents=0,timestampCount=0,first=Infinity,last=-Infinity;
  let offset=0,lineNumber=0,known=0;
  const decoder = new TextDecoder('utf-8',{fatal:true});
  while(offset<buf.length){
    let end=buf.indexOf(10,offset);
    if(end===-1)end=buf.length;
    lineNumber++;
    if(lineNumber>MAX_RECORDS||end-offset>MAX_LINE_BYTES)throw Error('The transcript exceeds the line or record limit.');
    let line;
    try{line=decoder.decode(buf.subarray(offset,end)).trim();}
    catch{throw Error('The transcript is not UTF-8 on line '+lineNumber+'.');}
    offset=end+1;
    if(!line)continue;
    let entry;
    try{entry=JSON.parse(line);}
    catch{throw Error('Invalid JSONL record on line '+lineNumber+'.');}
    if(!entry||typeof entry!=='object'||Array.isArray(entry)||!Object.hasOwn(entry,'type')||typeof entry.type!=='string')
      throw Error('Expected a typed JSONL event on line '+lineNumber+'.');
    totalEvents++;
    if(!format.types.has(entry.type)){unknownEvents++;continue;}
    if(claude){
      const init=entry.type==='system'&&entry.subtype==='init';
      const result=entry.type==='result'&&typeof entry.is_error==='boolean';
      if((init||result)&&typeof entry.session_id==='string'&&entry.session_id.length>0){
        marker=true;
        if(result){if(entry.is_error)errorResults++;else if(entry.subtype==='success')successfulResults++;}
      }
    }
    known++;
    events[entry.type]=(events[entry.type]??0)+1;
    const ms = Object.hasOwn(entry,'timestamp')?timestamp(entry.timestamp):null;
    if(ms!==null){timestampCount++;first=Math.min(first,ms);last=Math.max(last,ms);}
  }
  if(!known||(claude&&!marker))throw Error('No supported '+format.label+' events found. Choose a '+format.label+' JSONL stdout capture.');
  return {format:format.id,events,unknownEvents,totalEvents,timestampCount,
    ...(claude?{successfulResults,errorResults}:{}),
    firstTimestamp:timestampCount?new Date(first).toISOString():null,
    lastTimestamp:timestampCount?new Date(last).toISOString():null};
}
function readPickedFile(pickedPath){
  let fd;
  try{
    const source=fs.lstatSync(pickedPath);
    if(!source.isFile()||source.isSymbolicLink()||source.nlink!==1)throw Error('Choose a regular local JSONL file.');
    const canonical=fs.realpathSync(pickedPath);
    if(remotePrefix.test(canonical)||path.extname(canonical).toLowerCase()!=='.jsonl')
      throw Error('Choose a regular local JSONL file.');
    if(source.size>MAX_BYTES)throw Error('The transcript exceeds the 1 MiB limit.');
    fd=fs.openSync(canonical,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
    const snapshot=fs.fstatSync(fd);
    if(!snapshot.isFile()||snapshot.nlink!==1||source.ino!==snapshot.ino||source.dev!==snapshot.dev||snapshot.size!==source.size||snapshot.mtimeMs!==source.mtimeMs)
      throw Error('The selected transcript changed; try selecting it again.');
    const bytes=Buffer.alloc(snapshot.size+1);
    let n=0;
    while(n<bytes.length){
      const count=fs.readSync(fd,bytes,n,bytes.length-n,n);
      if(!count)break;n+=count;
    }
    const final=fs.fstatSync(fd);
    if(n!==snapshot.size||final.size!==snapshot.size||final.mtimeMs!==snapshot.mtimeMs)
      throw Error('The selected transcript changed; try selecting it again.');
    return bytes.subarray(0,n);
  }catch(err){
    if(err.code) throw Error('The selected transcript could not be read.');
    throw err;
  }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function importSessionTranscript(pickedPath,approved,provider='codex'){
  if(approved!==true)throw Error('Approve a metadata-only import first.');
  if(typeof pickedPath!=='string'||pickedPath.includes('\0')||!path.isAbsolute(pickedPath)||remotePrefix.test(pickedPath)||path.extname(pickedPath).toLowerCase()!=='.jsonl')
    throw Error('Choose a local .jsonl transcript in the file picker.');
  return aggregate(readPickedFile(pickedPath),transcriptFormat(provider));
}
module.exports={importSessionTranscript,transcriptProviderLabel:provider=>transcriptFormat(provider).label};
