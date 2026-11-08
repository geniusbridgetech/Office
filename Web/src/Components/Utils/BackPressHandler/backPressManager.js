import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

class BackPressManager {
    constructor() {
        this.handlers = []; // Array of { id, handler, priority, timestamp }
        this.isInitialized = false;
        this.lastActionTime = 0;
        this.lastExitPromptTime = 0;
        this.navigate = null;
        this.location = null;
        this.toast = null;
        this.listenerRemovePromise = null;
    }

    init(navigate, location, toast) {
        this.navigate = navigate;
        this.location = location;
        this.toast = toast;

        if (this.isInitialized) return;
        this.isInitialized = true;

        if (Capacitor.isNativePlatform()) {
            this.setupNativeListener();
        }

        // Setup popstate for mobile web browsers
        if (typeof window !== 'undefined') {
            window.addEventListener('popstate', this.handleWebPopState);
        }
    }

    updateContext(navigate, location, toast) {
        this.navigate = navigate;
        this.location = location;
        this.toast = toast;
    }

    async setupNativeListener() {
        try {
            const listener = await App.addListener('backButton', () => {
                this.executeBackAction(true);
            });
            this.listenerRemovePromise = listener;
        } catch (e) {
            console.warn('Native backButton listener error:', e);
        }
    }

    handleWebPopState = (e) => {
        // Native Capacitor handles back via native App listener.
        // Ignore popstate in native mode to avoid double-processing.
        if (Capacitor.isNativePlatform()) {
            return;
        }

        if (this.handlers.length > 0) {
            const handled = this.executeBackAction(false);
            if (handled) {
                // Re-push state so web browser history is not popped while closing a modal
                window.history.pushState(null, document.title, window.location.href);
            }
        }
    };

    register(id, handler, priority = 10) {
        this.unregister(id);
        this.handlers.push({
            id,
            handler,
            priority,
            timestamp: Date.now()
        });
        // Sort highest priority first; if equal priority, most recently opened first (LIFO stack)
        this.handlers.sort((a, b) => {
            if (b.priority !== a.priority) {
                return b.priority - a.priority;
            }
            return b.timestamp - a.timestamp;
        });
    }

    unregister(id) {
        this.handlers = this.handlers.filter(h => h.id !== id);
    }

    executeBackAction(allowNavigation = true) {
        const now = Date.now();
        // Prevent double/rapid backpress events within 400ms window
        if (now - this.lastActionTime < 400) {
            return true;
        }

        // 1. Check registered modal / sheet / drawer handlers
        while (this.handlers.length > 0) {
            const top = this.handlers[0];
            if (top && typeof top.handler === 'function') {
                const topId = top.id;
                const handlerToRun = top.handler;
                this.unregister(topId);
                this.lastActionTime = Date.now();

                try {
                    const result = handlerToRun();
                    // Unless handler explicitly returns false, modal/overlay is successfully handled
                    if (result !== false) {
                        return true;
                    }
                } catch (err) {
                    console.error('Error executing back handler:', err);
                }
            } else {
                this.handlers.shift();
            }
        }

        // 2. Check global legacy flags (e.g. Buy/Sell Modal)
        if (window.isEditBuySellOpen) {
            this.lastActionTime = Date.now();
            if (typeof window.EditBuySellClose === 'function') {
                window.EditBuySellClose();
            }
            window.isEditBuySellOpen = false;
            return true;
        }

        // 3. Fallback: check mobile drawer open state
        if (typeof window.CloseDrawer === 'function') {
            const isDrawerDomOpen = typeof document !== 'undefined' && (
                document.querySelector('aside[data-drawer-open="true"]')
            );
            if (isDrawerDomOpen) {
                this.lastActionTime = Date.now();
                window.CloseDrawer();
                return true;
            }
        }

        // 4. Fallback: check any DOM modal close buttons or overlays with data-back-close
        if (typeof document !== 'undefined') {
            const domModalCloseBtn = document.querySelector('[data-back-close]');
            if (domModalCloseBtn && typeof domModalCloseBtn.click === 'function') {
                this.lastActionTime = Date.now();
                domModalCloseBtn.click();
                return true;
            }
        }

        if (!allowNavigation) return false;

        // 5. Route navigation check (only when NO modal/drawer was active)
        const currentPath = (this.location?.pathname || window.location.pathname || "").toLowerCase();
        const isRootPath = currentPath === '/watchlist' || currentPath === '/' || currentPath === '/home' || currentPath === '';

        if (!isRootPath && this.navigate) {
            this.lastActionTime = Date.now();
            this.navigate(-1);
            return true;
        }

        // 6. Root route exit app / double tap confirmation
        this.lastActionTime = Date.now();
        if (now - this.lastExitPromptTime < 2000) {
            if (Capacitor.isNativePlatform()) {
                App.exitApp();
            }
        } else {
            this.lastExitPromptTime = now;
            const toastInstance = this.toast?.toast || this.toast;
            if (toastInstance?.info) {
                toastInstance.info("Press back again to exit");
            }
        }

        return true;
    }

    destroy() {
        if (this.listenerRemovePromise) {
            this.listenerRemovePromise.then(l => {
                if (l && typeof l.remove === 'function') l.remove();
            });
        }
        if (typeof window !== 'undefined') {
            window.removeEventListener('popstate', this.handleWebPopState);
        }
        this.handlers = [];
        this.isInitialized = false;
    }
}

export const backPressManager = new BackPressManager();
