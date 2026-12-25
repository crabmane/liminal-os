'use strict';
// Only main-owned native chooser/confirmation callbacks can authorize file
// transfer. Renderer arguments can neither provide paths nor grant approval.
const {exportOrganizationBackup,inspectOrganizationBackup,restoreOrganizationBackup}=require('../core/organization-backup');
function organizationRecoveryApi({registry,activeId,worlds,chooseExport,chooseImport,confirm}){
  let busy=false;
  const run=async work=>{
    if(busy)throw Error('An organization backup or recovery choice is open.');
    busy=true;
    try{
      const current=worlds(),id=current.activeId,mall=current.active;
      const check=()=>{
        if(worlds()!==current||current.activeId!==id||current.active!==mall)throw Error('Current world changed. Reopen Executive HQ.');
      };
      return await work({current,check});
    }finally{busy=false;}
  };
  return {
    organizationsExport:()=>run(async({current,check})=>{
      const parent=await chooseExport();
      if(!parent)return null;
      check();
      const approved=await confirm({kind:'export'});
      if(approved!==true)return null;
      check();
      return exportOrganizationBackup(registry,activeId,current,parent);
    }),
    organizationsRecover:(newName)=>run(async({check})=>{
      const selected=await chooseImport();
      if(!selected)return null;
      check();
      const review=inspectOrganizationBackup(registry,selected,newName);
      const approved=await confirm({kind:'recover',...review});
      if(approved!==true)return null;
      check();
      const record=restoreOrganizationBackup(registry,selected,review.name,review.envelopeSha256);
      return {id:record.id,name:record.name};
    }),
  };
}
module.exports={organizationRecoveryApi};
