const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('liminal', {
  // call('listProjects') → value, or throws with the kernel's error message.
  call: async (method, ...args) => {
    const r = await ipcRenderer.invoke('kernel', method, args);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  },
  onEvent: (fn) => {
    const handler = (_e, event) => fn(event);
    ipcRenderer.on('kernel:event', handler);
    return () => ipcRenderer.removeListener('kernel:event', handler);
  },
});
