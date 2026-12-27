'use strict';
// Convert the fixed original Godot PCM bytes into a renderer-only inline source.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const bytes=fs.readFileSync(path.join(root,'editions/godot/data/radio/skylight-at-887.wav.raw'));
if(bytes.length!==729976||createHash('sha256').update(bytes).digest('hex')!=='e5cdc707367660a6b60f025322008d73dec1b1ae07551e0e79907eed72a68217')throw Error('The fixed original recording did not match its reviewed bytes.');
const target=path.join(root,'src/ui/dream-radio-recording.mjs');
const expected='// Generated from the exact original Godot WAV; see docs/multiverse/DREAM_RADIO.md.\nexport const RECORDING = "'+bytes.toString('base64')+'";\n';

const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--check'){
  if(fs.readFileSync(target,'utf8')!==expected)throw Error('The generated Electron recording is stale.');
  console.log('Electron original recording matches exact generated source.');
}else if(args.length===0)fs.writeFileSync(target,expected);
else throw Error('Usage: node scripts/generate-electron-radio.js [--check]');
