'use strict';
// Inert until the native shared model execution lease and renderer lifecycle
// are wired. This helper uses the existing Cancel-default native dialog lane.
function createArchivistNativeConsent({guard,dialog}={}){
  if(typeof guard?.dialog!=='function'||typeof dialog?.showMessageBox!=='function')throw Error('Semantic memory consent unavailable.');
  return async review=>{
    // review is an immutable trusted prepareLocalEmbedding preview only.
    // JSON-quoted strings preserve the exact contents, including newlines and
    // spaces; titles/IDs are local labels and not sent as additional text.
    const detail='Organization: '+review.organizationId+'\nWorld: '+review.snapshot.worldId+'\nExact project ID: '+(review.snapshot.projectId??'colony')+
      '\nDestination: '+review.destination+review.embeddingEndpoint+'\nInstalled metadata checks: '+review.metadataEndpoint+
      '\nExact model: '+review.snapshot.model+'\nDigest: '+review.snapshot.digest+'\nDimensions: '+review.snapshot.dimensions+
      '\nQuery and selected excerpt batch (JSON strings):\n'+JSON.stringify(review.body.input,null,2)+
      '\n'+review.disclosure+'\nNo vectors saved, no tool execution or publication. Cancel or closing this review before dispatch sends nothing. Review expires two minutes after preparation, including time in this dialog. Only the still-open review may later dispatch once within five seconds using the shared model lease.';
    const result=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'warning',title:'Review exact local semantic input',
      message:'Send the selected query and excerpts to the local daemon only after an explicit, later authorized dispatch?',detail,
      buttons:['Cancel','Approve exact input for one dispatch'],defaultId:0,cancelId:0,noLink:true}));
    return result?.response===1;
  };
}
module.exports={createArchivistNativeConsent};
