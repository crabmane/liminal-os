'use strict';
const {restoreBackup}=require('../src/core/backup');
try {
  const [source,target]=process.argv.slice(2);
  if(!source||!target)throw Error('Usage: node scripts/restore-backup.js BACKUP_FOLDER NEW_PROFILE_FOLDER');
  console.log('Restored and verified: '+restoreBackup(source,target));
}catch(e){console.error(e.message);process.exitCode=1;}
