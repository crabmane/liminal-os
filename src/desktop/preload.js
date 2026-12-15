const { contextBridge, ipcRenderer } = require('electron');
async function invoke(scope,name,args){
  const response=await ipcRenderer.invoke('liminal2d:call',name,args,scope);
  if(response.error)throw new Error(response.error);
  return response.value;
}
contextBridge.exposeInMainWorld('mall',{
  call:(name,...args)=>invoke(null,name,args),
  scopedCall:(scope,name,...args)=>invoke(scope,name,args),
  onUpdate:(fn)=>{ipcRenderer.on('liminal2d:updated',(_e,note)=>fn(note));},
  onHarness:(fn)=>{ipcRenderer.on('liminal2d:harness',(_e,message)=>fn(message));}
});
