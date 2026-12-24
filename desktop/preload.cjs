const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("officeHost", {
  save: (name, bytes) => ipcRenderer.invoke("office:save", name, bytes),
  ready: callback => {
    ipcRenderer.on("office:action", (_, action, file) => callback(action, file));
    ipcRenderer.send("office:ready");
  }
});
