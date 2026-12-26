'use strict';
// Native window ownership must survive the awaited confirmation. A destroyed
// or replaced owner cannot authorize the previously previewed local export.
async function confirmScreenplayExport({getOwner,dialog},preview){
 const owner=getOwner();if(!owner||owner.isDestroyed())return false;
 const result=await dialog.showMessageBox(owner,{type:'question',title:'Export new local screenplay treatment',
  message:'Create '+preview.file+' in the selected project?',
  detail:'Project: '+preview.projectName+'\nSource storyboard.json: '+preview.sourceBytes+' bytes; SHA-256 '+preview.sourceSha256+'\n'+preview.scenes+' owner-authored scenes · '+preview.durationMs+' ms · '+preview.bytes+' bytes\nOutput SHA-256: '+preview.sha256+'\nNo existing file will be overwritten. Plain text planning only; no new dialogue, footage, canon approval or publication.',
  buttons:['Cancel','Create new screenplay treatment'],defaultId:0,cancelId:0,noLink:true});
 return getOwner()===owner&&!owner.isDestroyed()&&result.response===1;
}
module.exports={confirmScreenplayExport};
