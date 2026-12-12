const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mall', { call: async (name, ...args) => {
  const response = await ipcRenderer.invoke('liminal2d:call', name, args);
  if (response.error) throw new Error(response.error);
  return response.value;
}, onUpdate: (fn) => { ipcRenderer.on('liminal2d:updated', (_e,note)=>fn(note)); } });
