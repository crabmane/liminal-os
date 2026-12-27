'use strict';
// Native confirmation is tied to the same live owner window after await.
async function confirmWebpageArchive({getOwner,dialog},draft){
 const owner=getOwner();if(!owner||owner.isDestroyed())return false;
 const result=await dialog.showMessageBox(owner,{type:'question',title:'Save private webpage text snapshot',
  message:'File this exact supplied text in the selected project’s Memory Archive?',
  detail:'Project: '+draft.projectName+'\nProject ID: '+draft.projectId+'\nSnapshot title: '+draft.title+'\nRecorded source URL (not verified): '+draft.url+'\nPasted UTF-8: '+draft.bytes+' bytes\nSHA-256: '+draft.bodySha256+'\nThis saves only the exact reviewed pasted text as a new owner-only local record. Nothing is fetched, executed, sent, published or overwritten.',
  buttons:['Cancel','Save exact text snapshot'],defaultId:0,cancelId:0,noLink:true});
 return getOwner()===owner&&!owner.isDestroyed()&&result.response===1;
}
module.exports={confirmWebpageArchive};
