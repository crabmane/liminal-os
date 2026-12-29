'use strict';
// Restores a version 2 backup folder or a version 3 backup file into a new profile folder. A sealed
// file's passphrase comes from LIMINAL_BACKUP_PASSPHRASE or a prompt that shows nothing, never from
// an argument, which other programs and the shell's history could read.
const fs=require('node:fs'),readline=require('node:readline'),{Writable}=require('node:stream');
const {restoreBackup,restoreWorld,FILES_NOTE}=require('../src/core/backup');
const {peekVault,CHANGED}=require('../src/core/vault');

function ask(input=process.stdin,prompt=process.stderr){
  prompt.write('Passphrase: ');
  const rl=readline.createInterface({input,output:new Writable({write(c,e,done){done();}}),terminal:true});
  return new Promise((resolve,reject)=>{
    rl.once('SIGINT',()=>rl.close());
    // Ctrl-C and end of input (Ctrl-D) both close before an answer; after one, this changes nothing.
    rl.once('close',()=>reject(Error('Cancelled. Nothing was restored.')));
    rl.question('',(answer)=>{resolve(answer);rl.close();});
  }).finally(()=>prompt.write('\n'));
}
async function main(){
  const [source,target,...more]=process.argv.slice(2);
  if(!source||!target||more.length)throw Error('Usage: node scripts/restore-backup.js BACKUP_FOLDER_OR_FILE NEW_PROFILE_FOLDER');
  const NOT_SEALED=CHANGED+' It is not sealed: unset LIMINAL_BACKUP_PASSPHRASE only if you expected that.';
  const UNSIGNED='This backup was not sealed: nothing shows who wrote it.';
  // A passphrase set for an unsealed backup, file or folder, is refused: it was expected to be sealed.
  if(fs.statSync(source).isDirectory()){
    if(process.env.LIMINAL_BACKUP_PASSPHRASE)throw Error(NOT_SEALED);
    console.log('Restored and verified: '+restoreBackup(source,target));
    return console.log(UNSIGNED);
  }
  let passphrase=process.env.LIMINAL_BACKUP_PASSPHRASE||null;
  const {sealed}=await peekVault(source);
  if(!sealed&&passphrase)throw Error(NOT_SEALED);
  if(sealed){
    if(!passphrase&&process.stdin.isTTY)passphrase=await ask();
    if(!passphrase)throw Error('This backup is sealed. Run this in a terminal, or set LIMINAL_BACKUP_PASSPHRASE.');
  }
  console.log('Restored and verified: '+await restoreWorld(source,target,{passphrase}));
  if(!sealed)console.log(UNSIGNED);
  console.log(FILES_NOTE);
}
if(require.main===module)main().catch((e)=>{console.error(e.message);process.exitCode=1;});
module.exports={ask};
