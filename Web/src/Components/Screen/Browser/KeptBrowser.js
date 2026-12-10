import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import WorkBrowser from './WorkBrowser';
import MobileBrowser from './MobileBrowser';
import { Capacitor } from '@capacitor/core';

// The phone app (iPhone / Android) has its own start page; sites open in the in-app browser
const isPhoneApp = (() => { try { return Capacitor.isNativePlatform() && !window.electronAPI?.isElectron; } catch { return false; } })();

/**
 * The work browser stays open in the background once it has been opened, like Chrome: going to another screen
 * (Candidates, Chat, a different profile …) does not close or reload any tab. It is moved out of sight instead of
 * being removed (a hidden <webview> that is removed or set to display:none loses its page).
 */
export default function KeptBrowser() {
  const { pathname } = useLocation();
  const shown = pathname.toLowerCase() === '/browser';
  const [opened, setOpened] = useState(shown);
  useEffect(() => { if (shown) setOpened(true); }, [shown]);
  // Desktop app: a file sent by the computer's "Open with" list opens the Browser, where it gets a tab
  const nav = useNavigate();
  useEffect(() => {
    const el = window.electronAPI;
    if (!el?.isElectron || !el.onWorkBrowserFiles) return undefined;
    const show = () => nav('/Browser');
    el.waitingWorkBrowserFiles?.().then((n) => { if (n > 0) show(); }).catch(() => {});
    return el.onWorkBrowserFiles(show);
  }, [nav]);
  if (isPhoneApp) return shown ? <div className="flex-1 min-h-0 h-full flex flex-col"><MobileBrowser /></div> : null;
  if (!opened) return null;
  return (
    <div aria-hidden={!shown} inert={shown ? undefined : ''}
      className={shown ? 'flex-1 min-h-0 h-full flex flex-col' : ''}
      style={shown ? undefined : { position: 'fixed', left: -20000, top: 0, width: '100vw', height: '100vh', visibility: 'hidden', pointerEvents: 'none' }}>
      <WorkBrowser visible={shown} />
    </div>
  );
}
