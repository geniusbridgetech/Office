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
  // An extension asked to switch to a tab that is already open (the tab's page id)
  onWorkBrowserFocusTab: (callback) => {
    const subscription = (event, id) => callback(Number(id) || 0);
    ipcRenderer.on('work-browser-focus-tab', subscription);
    return () => ipcRenderer.removeListener('work-browser-focus-tab', subscription);
  },
  onWorkBrowserOpenTab: (callback) => {
    const subscription = (event, url, partition, background) => callback(url, partition, !!background);
    ipcRenderer.on('work-browser-open-tab', subscription);
    return () => ipcRenderer.removeListener('work-browser-open-tab', subscription);
  },
  // An extension asked for its side panel: it opens beside the page
  onWorkBrowserSidePanel: (callback) => {
    const subscription = (event, panel) => callback(panel);
    ipcRenderer.on('work-browser-side-panel', subscription);
    return () => ipcRenderer.removeListener('work-browser-side-panel', subscription);
  },
  // Files from this computer in the work browser: pick some ("Open file"), turn a typed path into a tab address,
  // and the files the computer's "Open with" list sent to the app
  pickWorkBrowserFiles: () => ipcRenderer.invoke('work-browser-pick-file'),
  workBrowserFileUrl: (text) => ipcRenderer.invoke('work-browser-file-url', String(text || '')),
  takeWorkBrowserFiles: () => ipcRenderer.invoke('work-browser-take-files'),
  waitingWorkBrowserFiles: () => ipcRenderer.invoke('work-browser-waiting-files'),
  onWorkBrowserFiles: (callback) => {
    const subscription = () => callback();
    ipcRenderer.on('work-browser-files', subscription);
    return () => ipcRenderer.removeListener('work-browser-files', subscription);
  },
  // Downloads of the work browser: the list, what to do with one (open, show, cancel, pause, resume, remove, clear), live changes
  workBrowserDownloads: () => ipcRenderer.invoke('work-browser-downloads'),
  workBrowserDownloadDo: (what, id) => ipcRenderer.invoke('work-browser-download-do', String(what || ''), String(id || '')),
  onWorkBrowserDownloads: (callback) => {
    const subscription = (event, list) => callback(Array.isArray(list) ? list : []);
    ipcRenderer.on('work-browser-downloads', subscription);
    return () => ipcRenderer.removeListener('work-browser-downloads', subscription);
  },
  onWorkBrowserDownloadStarted: (callback) => {
    const subscription = (event, name) => callback(String(name || ''));
    ipcRenderer.on('work-browser-download-started', subscription);
    return () => ipcRenderer.removeListener('work-browser-download-started', subscription);
  },
  // Saved passwords of the work browser: the "Save password?" question, the list, and show / delete one
  onWorkBrowserPasswordOffer: (callback) => {
    const subscription = (event, offer) => callback(offer);
    ipcRenderer.on('work-browser-password-offer', subscription);
    return () => ipcRenderer.removeListener('work-browser-password-offer', subscription);
  },
  answerWorkBrowserPassword: (id, what) => ipcRenderer.invoke('work-browser-password-answer', String(id || ''), String(what || '')),
  workBrowserPasswords: (partition) => ipcRenderer.invoke('work-browser-passwords', String(partition || '')),
  workBrowserPasswordDo: (what, key, partition) => ipcRenderer.invoke('work-browser-password-do', String(what || ''), String(key || ''), String(partition || '')),
  // Autofill of the work browser (cards, contact info, identity docs, travel): the list, and get / save / delete one
  workBrowserAutofill: (partition) => ipcRenderer.invoke('work-browser-autofill', String(partition || '')),
  workBrowserAutofillDo: (what, payload, partition) => ipcRenderer.invoke('work-browser-autofill-do', String(what || ''), payload ?? null, String(partition || '')),
  // Clear browsing data of one profile: { cookies, site, cache, downloads }
  clearWorkBrowserData: (partition, what) => ipcRenderer.invoke('work-browser-clear-data', String(partition || ''), what || {}),
  // Work browser profiles: delete a removed profile's cookies and storage
  clearWorkBrowserProfile: (partition) => ipcRenderer.invoke('work-browser-clear-profile', String(partition || '')),
  // Auto Apply: open a candidate's own Google Chrome profile at Google sign-in, or at a website from its list (key: [a-z0-9], name: the candidate)
  // the candidates' Chrome profiles: { chrome: installed?, list: [{ key, name }] }; create(name) gives the one named after them, or a new one
  listCandidateChrome: () => ipcRenderer.invoke('candidate-chrome-list'),
  // { signedIn, email }: is a Google account signed in in that Chrome profile
  candidateChromeStatus: (key) => ipcRenderer.invoke('candidate-chrome-status', String(key || '')),
  createCandidateChrome: (name) => ipcRenderer.invoke('candidate-chrome-create', String(name || '')),
  captureScreen: (width, quality) => ipcRenderer.invoke('screen-capture-frame', Number(width) || 640, Number(quality) || 55),
  // Capture → Watch websites: { app, url, title } of the website in front (Mac: browser address; Windows: window title)
  activeSite: () => ipcRenderer.invoke('active-site'),
  saveHtmlPdf: (html, fileName) => ipcRenderer.invoke('save-html-pdf', String(html || ''), String(fileName || '')),
  screenCaptureStatus: () => ipcRenderer.invoke('screen-capture-status'),
  askScreenCapture: () => ipcRenderer.invoke('screen-capture-ask'),
  restartApp: () => ipcRenderer.send('app-restart'),
  openScreenRecordingSettings: () => ipcRenderer.send('screen-capture-permission'),
  openWorkChrome: (key, name, color, url, partition, bookmarks) => ipcRenderer.invoke('work-chrome-open', String(key || ''), String(name || ''), String(color || ''), String(url || ''), String(partition || ''), Array.isArray(bookmarks) ? bookmarks.slice(0, 300).map((b) => ({ url: String(b?.url || ''), title: String(b?.title || '') })) : []),
  // Auto Apply in the candidate's own stored profile (Gmail sign-in kept): status opens nothing
  autoApplyBrowser: {
    status: (cand) => ipcRenderer.invoke('aa-browser-status', String(cand || '')),
    signIn: (cand, name) => ipcRenderer.invoke('aa-browser-signin', String(cand || ''), String(name || '')),
    goto: (cand, name, url) => ipcRenderer.invoke('aa-browser-goto', String(cand || ''), String(name || ''), String(url || '')),
    read: (cand) => ipcRenderer.invoke('aa-browser-read', String(cand || '')),
    act: (cand, act) => ipcRenderer.invoke('aa-browser-act', String(cand || ''), act || {}),
    show: (cand, name) => ipcRenderer.invoke('aa-browser-show', String(cand || ''), String(name || '')),
    close: (cand) => ipcRenderer.invoke('aa-browser-close', String(cand || '')),
    makePdf: (html) => ipcRenderer.invoke('aa-make-pdf', String(html || '')),
  },
  openCandidateChrome: (key, name, url) => ipcRenderer.invoke('candidate-chrome-open', String(key || ''), String(name || ''), url ? String(url) : ''),
  // Each profile in a browser window of its own (like Chrome); "main" brings the app's window to its Browser
  openWorkBrowserWindow: (id, newWindow) => ipcRenderer.invoke('work-browser-open-window', String(id || ''), !!newWindow),
  setWorkBrowserWindowTitle: (title) => ipcRenderer.send('work-browser-window-title', String(title || '')),
  // A profile window's own taskbar icon (PNG data URL: the app icon with the profile's letter)
  setWorkBrowserWindowIcon: (dataUrl, name, badge) => ipcRenderer.send('work-browser-window-icon', String(dataUrl || ''), String(name || ''), String(badge || '')),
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
    addFromStore: (id) => ipcRenderer.invoke('wbx-add-store', String(id || '')),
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
  // the answer typed in a chat notification's Reply box (Mac): { route, text }
  onNotificationReply: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('notification-reply', subscription);
    return () => ipcRenderer.removeListener('notification-reply', subscription);
  },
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
  // { enabled, current, status: idle | downloading | ready | up-to-date | error, version, percent }
  getUpdateState: () => ipcRenderer.invoke('update-state'),
  onWindowStateChange: (callback) => {
    const subscription = (event, isMaximized) => callback(isMaximized);
    ipcRenderer.on('window-state-changed', subscription);
    return () => ipcRenderer.removeListener('window-state-changed', subscription);
  },
  // Remote connect and activity (desktop only)
  remote: {
    idleSeconds: () => ipcRenderer.invoke('remote-idle'),
    screens: () => ipcRenderer.invoke('remote-screens'),
    permissions: (prompt) => ipcRenderer.invoke('remote-permissions', !!prompt),
    // open the macOS Screen Recording settings page so the person can allow GBT Office
    openScreenSettings: () => ipcRenderer.invoke('remote-open-screen-settings'),
    // this PC is being viewed / controlled: show or hide the "Admin is connected" banner
    setBanner: (on, name) => ipcRenderer.send('remote-banner', !!on, String(name || '')),
    // one mouse / keyboard event from the admin to apply on this PC
    sendInput: (ev) => ipcRenderer.send('remote-input', ev),
  }
});
