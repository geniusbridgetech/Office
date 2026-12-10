// Runs in every page of the work browser, before the page's own scripts.
// The Chrome Web Store is given Chrome-only features (chrome.webstorePrivate, chrome.management) that this app
// cannot answer: when an extension's page uses them the whole app closes. They are taken away here, so the store
// opens like any other website. Extensions are added from the Browser's Extensions box, not from the store.
const { contextBridge } = require('electron');

const STORE = /(^|\.)chromewebstore\.google\.com$|^chrome\.google\.com$/i;
try {
  if (STORE.test(location.hostname)) {
    contextBridge.executeInMainWorld({
      func: () => {
        const c = window.chrome;
        if (!c) return;
        ['webstorePrivate', 'management'].forEach((name) => {
          try { delete c[name]; } catch { /* fixed in place */ }
          if (c[name]) { try { Object.defineProperty(c, name, { value: undefined, configurable: true }); } catch { /* fixed in place */ } }
        });
      },
    });
  }
} catch { /* an older app without this feature: nothing to take away */ }
