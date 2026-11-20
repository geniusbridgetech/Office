const { contextBridge, ipcRenderer } = require('electron');

// Only what the update loader window needs.
contextBridge.exposeInMainWorld('updateLoader', {
  onStatus: (callback) => ipcRenderer.on('update-status', (_event, data) => callback(data)),
  skip: () => ipcRenderer.send('loader-skip'),
});
