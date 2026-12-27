// Recognition is a private session-only view. No archive, clipboard or save.
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
export function localOcrPanel({node,button,row,text,ocrCurrent,ocrCall}){
 const root=node('section',null,{'aria-label':'Selected local image OCR'}),status=node('div',null,{role:'status','aria-live':'polite'}),output=node('pre');
 let ticket=null,epoch=0,obsolete=false;
 const current=()=>!obsolete&&root.isConnected&&ocrCurrent();
 function reset(permanent=false){
  if(permanent)obsolete=true;epoch++;const old=ticket;ticket=null;output.textContent='';status.textContent='Selected-image result cleared.';
  run.disabled=obsolete;clear.disabled=obsolete;
  if(old)void Promise.resolve(ocrCall('localOcrCancel',{ticket:old})).catch(()=>{});
 }
 const run=button('Choose image for local OCR…',async()=>{
  if(!current()||ticket)return;reset();const mine=++epoch,id=globalThis.crypto.randomUUID();ticket=id;run.disabled=true;status.textContent='Awaiting native selection and approval.';
  try{
   const v=await ocrCall('localOcrRun',{ticket:id});
   if(mine!==epoch)return;if(!current()){reset(obsolete);return;}
   if(!exact(v,['status','ticket','text'])||v.status!=='recognized'||v.ticket!==id||typeof v.text!=='string'||!v.text.isWellFormed()||new TextEncoder().encode(v.text).length>16384||/[\p{C}\p{Default_Ignorable_Code_Point}]/u.test(v.text.replace(/[\n\t]/g,'')))throw Error();
   output.textContent=v.text;status.textContent=v.text?'Local OCR recognized text. Verify accuracy; no memory saved.':'Local OCR returned no recognized text. No memory saved.';
  }catch{if(mine===epoch&&current()){output.textContent='';status.textContent='Selected local OCR unavailable, refused or stopped. No memory saved.';}}
  finally{if(mine===epoch){ticket=null;run.disabled=obsolete;}}
 });
 const clear=button('Clear or cancel local OCR',()=>reset());
 root.addEventListener('liminal-local-ocr-close',()=>reset(true));
 root.addEventListener('liminal-local-ocr-clear',()=>reset());
 root.append(node('h3','Memory Vault · selected local image OCR'),text('Choose an authorized plain PGM or uncompressed 24-bit BMP, up to 2048 × 2048. Optional installed Linux Tesseract English OCR, with a separate Cancel-default native approval. No screen recording, background capture, clipboard read, network or automatic archive. Recognized text can be wrong or sensitive; close to clear.',true),row(run,clear),status,output);
 return root;
}
