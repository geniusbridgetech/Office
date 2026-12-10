// Runs before the scripts of every extension page (pop-up, options) and of every extension's background worker
// in the work browser. Chrome extensions expect Chrome features this app does not have (opening a tab, the right-click
// menu, the side panel, cookies …). Without them many extensions stop at their first line. Here the missing ones are
// filled in: the useful ones really work through the app (open a page, read cookies), the rest quietly do nothing.
const { contextBridge, ipcRenderer } = require('electron');

// a page of an extension, or a background worker (which has no address here; the check for an extension is made inside)
const isExtension = (() => { try { return !globalThis.location || String(globalThis.location.protocol) === 'chrome-extension:'; } catch { return true; } })();
if (isExtension) {
  try {
    contextBridge.exposeInMainWorld('__gbtExt', { call: (name, arg) => ipcRenderer.invoke('gbt-ext', String(name), arg === undefined ? null : arg) });
    contextBridge.executeInMainWorld({
      func: () => {
        const c = globalThis.chrome;
        const bridge = globalThis.__gbtExt;
        if (!c || !c.runtime || !c.runtime.id || !bridge) return;
        const event = () => ({ addListener() {}, removeListener() {}, hasListener() { return false; }, hasListeners() { return false; }, addRules() {}, removeRules() {}, getRules() {} });
        const callbackOf = (args) => (typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null);
        // answer the Chrome way: through the callback when one was given, else as a promise
        const answer = (promise, cb) => {
          if (!cb) return promise;
          promise.then((v) => { try { cb(v); } catch { /* the extension's own error */ } }, () => { try { cb(undefined); } catch { /* same */ } });
          return undefined;
        };
        // a Chrome feature the app does not have: every event can be listened to and every call answers with nothing
        const quiet = (own = {}) => new Proxy(own, {
          get(t, k) {
            if (k in t || typeof k !== 'string') return t[k];
            t[k] = /^on[A-Z]/.test(k) ? event() : (...args) => answer(Promise.resolve(undefined), callbackOf(args));
            return t[k];
          },
        });
        const add = (name, make) => { try { if (!c[name]) c[name] = make(); } catch { /* fixed by Chrome */ } };
        const ask = (name, arg) => Promise.resolve(bridge.call(name, arg)).catch(() => undefined);
        const full = (url) => { try { return new URL(String(url || ''), c.runtime.getURL('/')).href; } catch { return ''; } };

        // Settings that Chrome syncs with a Google account: there is no account here, so they are kept on this
        // computer instead (without this, every read fails and many extensions stop).
        try {
          if (c.storage && c.storage.local) {
            const local = c.storage.local;
            try { c.storage.sync = local; } catch { /* read-only: replaced below */ }
            if (c.storage.sync !== local) Object.defineProperty(c.storage, 'sync', { value: local, configurable: true });
            if (!c.storage.managed) { try { c.storage.managed = quiet({ get: (k, cb) => answer(Promise.resolve({}), typeof cb === 'function' ? cb : callbackOf([k])) }); } catch { /* fixed by Chrome */ } }
          }
        } catch { /* fixed by Chrome */ }

        // opening pages: the extension's own pages get a tab of the browser, websites too
        const createTab = (props, cb) => {
          const url = full(props && props.url);
          return answer(ask('open', url).then(() => ({ id: -1, index: 0, windowId: -1, active: true, highlighted: true, pinned: false, incognito: false, url })), typeof cb === 'function' ? cb : null);
        };
        try { if (c.tabs && !c.tabs.create) c.tabs.create = createTab; } catch { /* fixed by Chrome */ }
        // switching to a tab that is already open: tabs.update(id, { active: true }) (the app's own version of it
        // changes the address or the sound only, and leaves the tab where it is)
        try {
          if (c.tabs) {
            const own = typeof c.tabs.update === 'function' ? c.tabs.update.bind(c.tabs) : null;
            c.tabs.update = (...args) => {
              const cb = callbackOf(args);
              const tabId = typeof args[0] === 'number' ? args[0] : null;
              const props = (tabId === null ? args[0] : args[1]) || {};
              const front = props && typeof props === 'object' && (props.active === true || props.highlighted === true || props.selected === true);
              if (front && tabId !== null) ask('tab.focus', tabId);
              const rest = props && typeof props === 'object' && Object.keys(props).some((k) => !['active', 'highlighted', 'selected'].includes(k));
              if (own && (rest || !front)) return own(...args);
              return answer(Promise.resolve({ id: tabId === null ? -1 : tabId, active: true, highlighted: true }), cb);
            };
          }
        } catch { /* fixed by Chrome */ }
        add('tabs', () => quiet({ create: createTab, query: (q, cb) => answer(Promise.resolve([]), typeof cb === 'function' ? cb : null) }));
        try { if (!c.runtime.openOptionsPage) c.runtime.openOptionsPage = (cb) => answer(ask('options', null).then(() => undefined), typeof cb === 'function' ? cb : null); } catch { /* fixed by Chrome */ }
        // windows: the app has one browser window; an extension that asks gets that one
        const oneWindow = () => ({ id: 1, focused: true, top: 0, left: 0, width: 1280, height: 800, incognito: false, type: 'normal', state: 'normal', alwaysOnTop: false, tabs: [] });
        add('windows', () => quiet({
          create: (props, cb) => answer(ask('open', full(props && (Array.isArray(props.url) ? props.url[0] : props.url))).then(() => ({ id: -1, focused: true, tabs: [] })), typeof cb === 'function' ? cb : null),
          WINDOW_ID_NONE: -1, WINDOW_ID_CURRENT: -2,
        }));
        try {
          ['getCurrent', 'getLastFocused', 'get'].forEach((k) => { if (!Object.prototype.hasOwnProperty.call(c.windows, k) || typeof c.windows[k] !== 'function') c.windows[k] = (...args) => answer(Promise.resolve(oneWindow()), callbackOf(args)); });
          if (!Object.prototype.hasOwnProperty.call(c.windows, 'getAll') || typeof c.windows.getAll !== 'function') c.windows.getAll = (...args) => answer(Promise.resolve([oneWindow()]), callbackOf(args));
        } catch { /* fixed by Chrome */ }
        try { if (c.extension && typeof c.extension.getViews !== 'function') c.extension.getViews = () => []; } catch { /* fixed by Chrome */ }

        // cookies of the browser profile the extension runs in
        add('cookies', () => quiet({
          get: (d, cb) => answer(ask('cookies.get', d).then((v) => v || null), typeof cb === 'function' ? cb : null),
          getAll: (d, cb) => answer(ask('cookies.getAll', d).then((v) => v || []), typeof cb === 'function' ? cb : null),
          set: (d, cb) => answer(ask('cookies.set', d).then((v) => v || null), typeof cb === 'function' ? cb : null),
          remove: (d, cb) => answer(ask('cookies.remove', d).then((v) => v || null), typeof cb === 'function' ? cb : null),
        }));

        // the side panel opens at the right of the browser, beside the page
        add('sidePanel', () => quiet({ open: (...args) => answer(ask('sidepanel', null).then(() => undefined), callbackOf(args)) }));
        // the right-click menu: accepted, but the browser does not show the extension's entries
        add('contextMenus', () => quiet({ create: (props, cb) => { if (typeof cb === 'function') { try { cb(); } catch { /* the extension's own error */ } } return (props && props.id) || 1; }, ACTION_MENU_TOP_LEVEL_LIMIT: 6 }));
        // the rest: present, and quiet
        ['notifications', 'alarms', 'webNavigation', 'commands', 'idle', 'offscreen', 'declarativeNetRequest', 'scripting', 'permissions', 'identity', 'history', 'bookmarks', 'downloads', 'omnibox', 'tts', 'power', 'privacy', 'topSites', 'sessions', 'tabGroups', 'webRequest', 'action', 'browserAction', 'pageAction',
          'debugger', 'system', 'tabCapture', 'desktopCapture', 'pageCapture', 'proxy', 'browsingData', 'contentSettings', 'fontSettings', 'gcm', 'instanceID', 'userScripts', 'search', 'readingList', 'nativeMessaging', 'printing', 'processes', 'ttsEngine', 'declarativeContent']
          .forEach((name) => add(name, () => quiet(name === 'permissions' ? { contains: (p, cb) => answer(Promise.resolve(true), typeof cb === 'function' ? cb : null), request: (p, cb) => answer(Promise.resolve(true), typeof cb === 'function' ? cb : null) } : {})));
      },
    });
  } catch (e) { if (process.env.GBT_EXT_DEBUG) console.log('GBT ext shim failed: ' + (e && e.message)); /* the extension runs as before */ }
}
