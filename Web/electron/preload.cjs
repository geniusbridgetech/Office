const { contextBridge, ipcRenderer } = require('electron');

// Expose safe, isolated API to renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  showNotification: (options) => ipcRenderer.send('show-notification', options),
  // Auto-update: status = checking | downloading | ready | error (with version / percent)
  onUpdateStatus: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('update-status', subscription);
    return () => ipcRenderer.removeListener('update-status', subscription);
  },
  checkForUpdates: () => ipcRenderer.invoke('update-check'),
  restartToUpdate: () => ipcRenderer.send('update-restart'),
  onWindowStateChange: (callback) => {
    const subscription = (event, isMaximized) => callback(isMaximized);
    ipcRenderer.on('window-state-changed', subscription);
    return () => ipcRenderer.removeListener('window-state-changed', subscription);
  }
});
