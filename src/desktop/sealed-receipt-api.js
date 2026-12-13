'use strict';
const fs=require('node:fs');
const {sealReceipt,readReceiptFile,ReceiptInbox,listSealedReceipts}=require('../core/sealed-receipt');

function sealedReceiptApi({scope,selectInput,selectOutput}){
  const inbox=new ReceiptInbox();
  let epoch=0,busy=false;
  const choose=async(fn)=>{
    if(busy)throw Error('Close the current receipt file dialog first.');
    busy=true;
    const origin=scope(),before=epoch;
    try{
      const file=await fn();
      if(!file)return null;
      if(before!==epoch||origin!==scope())throw Error('The world changed while choosing a file. Start again.');
      return {file,origin,before};
    }finally{busy=false;}
  };
  return {
    clear(){epoch++;inbox.clear();},
    actions:{
      sealedList:project=>listSealedReceipts(scope(),project),
      sealedExport:async({receiptId,approved}={})=>{
        if(approved!==true)throw Error('Approve the encrypted export first.');
        scope().receipt(receiptId);
        const picked=await choose(()=>selectOutput(receiptId));
        if(!picked)return null;
        if(picked.before!==epoch||picked.origin!==scope())throw Error("The world changed while choosing a file. Start again.");
        const packaged=sealReceipt(picked.origin,{receiptId,approved});
        try{fs.writeFileSync(picked.file,packaged.file,{flag:'wx',mode:0o600});}
        catch(err){throw Error(err.code==='EEXIST'?'Choose a new name; the existing file was not overwritten.':'Could not save the encrypted receipt.');}
        return {code:packaged.code};
      },
      sealedPreview:async(project,{code,approved}={})=>{
        if(approved!==true)throw Error('Approve opening the receipt file first.');
        if(typeof code!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error('Enter the 43-character receipt code.');
        scope().project(project);
        const picked=await choose(selectInput);
        if(!picked)return null;
        if(picked.before!==epoch||picked.origin!==scope())throw Error("The world changed while choosing a file. Start again.");
        return inbox.preview(picked.origin,project,{file:readReceiptFile(picked.file),code,approved});
      },
      sealedImport:(project,input)=>inbox.import(scope(),project,input),
      sealedDiscard:(project,token)=>inbox.discard(scope(),project,token)
    }
  };
}
module.exports={sealedReceiptApi};
