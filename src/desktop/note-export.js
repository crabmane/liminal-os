'use strict';
const fs=require('node:fs');

// Main-only entry point. The renderer supplies a citation, never a filesystem
// path. Native dialog authorizes only a new file; reread after the dialog to
// avoid writing an unavailable, changed or foreign-world revision.
async function exportNoteRevision(input,{world,read,pick}) {
  const worldId=world(), reviewed=read(input);
  const selected=await pick({title:'Export one private stored note revision',
    defaultPath:`note-version-${reviewed.version}.json`,filters:[{name:'Note revision with citation',extensions:['json']}]});
  if(selected.canceled||!selected.filePath)return null;
  if(world()!==worldId)throw Error('The active world changed. Reopen the note before exporting.');
  const data=read(input);
  if(JSON.stringify(data)!==JSON.stringify(reviewed))throw Error('The selected revision changed. Reopen the note before exporting.');
  try{fs.writeFileSync(selected.filePath,JSON.stringify(data,null,2),{encoding:'utf8',flag:'wx',mode:0o600});}
  catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not export the note revision.');}
  return {version:data.version,sha256:data.citation.sha256};
}
module.exports={exportNoteRevision};
