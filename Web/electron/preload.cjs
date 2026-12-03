const { contextBridge, ipcRenderer } = require('electron');

// Expose safe, isolated API to renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  // Company time zone: the whole window (clocks, calendars, dates) runs on the zone the Admin picked
  setCompanyTimeZone: (tz) => ipcRenderer.send('set-company-time-zone', String(tz || '')),
  // Developer tools were forced open: the page reports it and signs out
  onSecurityAlert: (callback) => {
    const sub = (_e, kind) => callback(String(kind || 'DEVTOOLS'));
    ipcRenderer.on('security-alert', sub);
    return () => ipcRenderer.removeListener('security-alert', sub);
  },
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  // Close password: the page turns the guard on for recruiters, hears when someone tries to close, and confirms
  setCloseGuard: (on) => ipcRenderer.send('close-guard', !!on),
  confirmClose: () => ipcRenderer.send('close-confirmed'),
  onCloseRequested: (callback) => {
    const subscription = () => callback();
    ipcRenderer.on('close-requested', subscription);
    return () => ipcRenderer.removeListener('close-requested', subscription);
  },
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  // Work browser: is the app in front, and links that asked for a new window
  isFocused: () => ipcRenderer.invoke('window-is-focused'),
  onWorkBrowserOpenTab: (callback) => {
    const subscription = (event, url, partition) => callback(url, partition);
    ipcRenderer.on('work-browser-open-tab', subscription);
    return () => ipcRenderer.removeListener('work-browser-open-tab', subscription);
  },
  // Work browser profiles: delete a removed profile's cookies and storage
  clearWorkBrowserProfile: (partition) => ipcRenderer.invoke('work-browser-clear-profile', String(partition || '')),
  // Each profile in a browser window of its own (like Chrome); "main" brings the app's window to its Browser
  openWorkBrowserWindow: (id, newWindow) => ipcRenderer.invoke('work-browser-open-window', String(id || ''), !!newWindow),
  setWorkBrowserWindowTitle: (title) => ipcRenderer.send('work-browser-window-title', String(title || '')),
  // A profile window's own taskbar icon (PNG data URL: the app icon with the profile's letter)
  setWorkBrowserWindowIcon: (dataUrl, name) => ipcRenderer.send('work-browser-window-icon', String(dataUrl || ''), String(name || '')),
  // Ctrl/Cmd + / - / 0 changed the app's size: the new size in percent
  onAppZoom: (callback) => {
    const subscription = (event, percent) => callback(Number(percent) || 100);
    ipcRenderer.on('app-zoom', subscription);
    return () => ipcRenderer.removeListener('app-zoom', subscription);
  },
  onWorkBrowserShow: (callback) => {
    const subscription = () => callback();
    ipcRenderer.on('work-browser-show', subscription);
    return () => ipcRenderer.removeListener('work-browser-show', subscription);
  },
  // Work browser keyboard shortcuts: turned on while the Browser page is open; the page hears the key's name
  setWorkBrowserKeys: (on) => ipcRenderer.send('work-browser-keys', !!on),
  onWorkBrowserKey: (callback) => {
    const subscription = (event, name) => callback(String(name || ''));
    ipcRenderer.on('work-browser-key', subscription);
    return () => ipcRenderer.removeListener('work-browser-key', subscription);
  },
  // Work browser extensions (Chrome plugins): list, add from Chrome or a folder, turn on/off, remove, open pop-up/options
  workExtensions: {
    list: () => ipcRenderer.invoke('wbx-list'),
    chrome: () => ipcRenderer.invoke('wbx-chrome'),
    addFromChrome: (profileDir, id) => ipcRenderer.invoke('wbx-add-chrome', String(profileDir || ''), String(id || '')),
    addFolder: () => ipcRenderer.invoke('wbx-add-folder'),
    setEnabled: (id, on) => ipcRenderer.invoke('wbx-enable', String(id || ''), !!on),
    remove: (id) => ipcRenderer.invoke('wbx-remove', String(id || '')),
    open: (id, partition, kind, near) => ipcRenderer.invoke('wbx-open', String(id || ''), String(partition || ''), kind === 'options' ? 'options' : 'popup', near || null),
  },
  // Spelling: "Add to dictionary" from the app's own helper also goes into the computer's checker
  addSpellingWord: (word) => ipcRenderer.send('spelling-add-word', String(word || '').slice(0, 60)),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  showNotification: (options) => ipcRenderer.send('show-notification', options),
  requestAttention: (on) => ipcRenderer.send('request-attention', on !== false),
  onNotificationOpen: (callback) => {
    const subscription = (event, route) => callback(route);
    ipcRenderer.on('notification-open', subscription);
    return () => ipcRenderer.removeListener('notification-open', subscription);
  },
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
