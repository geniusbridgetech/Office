import React, { useContext, useEffect, useRef, useState } from 'react';
import { saveWorkspaceCategories } from '../Utils/workspaceCategories';
import { getCurrentUserType } from '../Utils/roles';
import { usePageEnter } from '../Utils/Motion/Motion';
import SocketContext from '../context/SocketContext';
import { api } from '../Screen/Office/officeCommon';
import { isPhoneApp } from '../Utils/platform';
import { useLocation } from 'react-router-dom';
import Navbar, { Sidebar, Rail, useSidebarHidden } from './Navbar/Navbar';
import { ChatNavProvider } from '../context/ChatNavContext';
import Footer from './Footer/Footer';
import UnsavedTray from '../Utils/UnsavedTray';
import MobileTableLabels from '../Utils/MobileTableLabels';
import HelpCenter from '../Utils/HelpTour/HelpTour';
import { FestivalProvider, FestivalBanner } from '../Utils/Festival/Festival';
import BirthdayWish from '../Utils/Birthday/BirthdayWish';
import AppCloseGuard from '../Utils/AppCloseGuard/AppCloseGuard';
import OfficeCallPopup from '../Utils/OfficeCall/OfficeCallPopup';
import ReminderAlert from '../Utils/Reminder/ReminderAlert';
import { ReminderDialogHost } from '../Utils/Reminder/SetReminder';
import PowerHourPopup from '../Utils/PowerHour/PowerHourPopup';
import ErrorBoundary from '../Utils/ErrorBoundary';
import PhonePush from '../Utils/PhonePush';
import MailAlerts from '../Utils/MailAlerts';
import DeviceApproval from '../Utils/DeviceApproval';
import { BotPanel } from '../Screen/Agents/GBTBot';

/**
 * Workspace frame: on large screens a dark aubergine top bar and sidebar with the page in a rounded white panel;
 * on phones and tablets an aubergine app bar, slide-in menu and bottom tabs.
 */
export default function AuthLayout({ children }) {
  const location = useLocation();
  const sidebarHidden = useSidebarHidden();
  const isFullScreenApp = ['/gbtconnect', '/chat', '/connect', '/mail', '/docs', '/sheets', '/browser', '/bot', '/voice'].some((path) => location.pathname.toLowerCase().startsWith(path));
  // Phone app: ask what this person may use (Chat only when an Admin allowed it), on open and when coming back to the app
  const [, setAccessTick] = useState(0);
  useEffect(() => {
    if (!isPhoneApp()) return undefined;
    const check = () => api('getMyAppAccess', {}).then((r) => {
      if (r?.error !== 'False') return;
      const v = r.data?.phone_chat ? '1' : '0';
      let old = null;
      try { old = localStorage.getItem('phoneChat'); localStorage.setItem('phoneChat', v); } catch { /* storage blocked */ }
      if (old !== v) setAccessTick((n) => n + 1);   // redraw the menus with or without Chat
    }).catch(() => {});
    check();
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') check(); }, 30000); // fallback if the live message is missed
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(timer); };
  }, []);
  // Live: an Admin turned Chat on / off for me -> redraw now
  const socket = useContext(SocketContext);
  useEffect(() => {
    if (!isPhoneApp() || !socket) return undefined;
    const on = (d) => {
      if (d?.phone_chat === undefined) return;   // another switch changed (Cloud Voice)
      const v = d?.phone_chat ? '1' : '0';
      let old = null;
      try { old = localStorage.getItem('phoneChat'); localStorage.setItem('phoneChat', v); } catch { /* storage blocked */ }
      if (old !== v) setAccessTick((n) => n + 1);
    };
    socket.on('app_access_changed', on);
    return () => socket.off('app_access_changed', on);
  }, [socket]);
  // GBT Cloud Voice (every platform): does an Admin let me use the company phone? Asked on open, and live when it changes
  useEffect(() => {
    const save = (on, ready) => {
      const v = on ? '1' : '0';
      let old = null; let oldReady = null;
      try {
        old = localStorage.getItem('cloudVoice'); localStorage.setItem('cloudVoice', v);
        oldReady = localStorage.getItem('cloudVoiceReady');
        if (ready !== undefined) localStorage.setItem('cloudVoiceReady', ready ? '1' : '0');
      } catch { /* storage blocked */ }
      if (old !== v || (ready !== undefined && oldReady !== (ready ? '1' : '0'))) { setAccessTick((n) => n + 1); window.dispatchEvent(new Event('cloud_voice_changed')); }
    };
    // a server without Cloud Voice (or an older one) answers without cloud_voice_ready: Phone stays hidden
    // Payroll for HR: an Admin switches it on or off (Payroll settings)
    const savePayroll = (on) => {
      const v = on ? '1' : '0';
      let old = null;
      try { old = localStorage.getItem('payrollAccess'); localStorage.setItem('payrollAccess', v); } catch { /* storage blocked */ }
      if (old !== v) setAccessTick((n) => n + 1);
    };
    api('getMyAppAccess', {}).then((r) => {
      if (r?.error !== 'False') return;
      save(!!r.data?.cloud_voice, !!r.data?.cloud_voice_ready); savePayroll(!!r.data?.payroll);
      // what this workspace is for: redraw the menus when it changed (an older server sends nothing: keep what sign-in saved)
      if (Array.isArray(r.data?.workspace_categories) && saveWorkspaceCategories(r.data.workspace_categories)) setAccessTick((n) => n + 1);
    }).catch(() => {});
    if (!socket) return undefined;
    const on = (d) => {
      if (d?.cloud_voice !== undefined) save(!!d.cloud_voice);
      if (d?.payroll_hr !== undefined && Number(getCurrentUserType()) === 2) savePayroll(!!d.payroll_hr);
    };
    socket.on('app_access_changed', on);
    return () => socket.off('app_access_changed', on);
  }, [socket]);
  // Motion: a short entrance when a different page opens (not while moving inside chat, mail, a document…)
  const pageRef = useRef(null);
  usePageEnter(pageRef, location.pathname.split('/')[1] || 'home', !isFullScreenApp);
  // Compact form fields across the signed-in app (index.css: body.app-compact), also inside pop-ups
  useEffect(() => {
    document.body.classList.add('app-compact');
    return () => document.body.classList.remove('app-compact');
  }, []);

  return (
    <ChatNavProvider>
    <FestivalProvider>
      {/* Desktop app: recruiters need the close password to close it */}
      <AppCloseGuard />
      {/* "Call someone": a colleague's call fills the screen with a chime */}
      <OfficeCallPopup />
      {/* GBT Bot reminders: fill the screen and ring when their time comes */}
      <ReminderAlert />
      <ReminderDialogHost />
      {/* Power hours (Shifts): fills the screen when a quiet, fast-work time starts */}
      <PowerHourPopup />
      {/* Birthdays: a full-screen wish from 5 days before a colleague's birthday, at a random time */}
      <BirthdayWish />
      {/* iPhone app: register for chat push notifications */}
      <PhonePush />
    <div className="flex flex-col h-full min-h-0 w-full overflow-hidden bg-white dark:bg-[#16151c] lg:bg-aub-rail lg:dark:bg-aub-darkRail aub-frame-gradient text-slate-900 dark:text-slate-100">
      <Navbar />

      <div className="flex-1 min-h-0 flex">
        <Rail onProfile={() => window.dispatchEvent(new Event('gbt_toggle_profile'))} />
        <Sidebar />
        <main className={`aub-main flex-1 min-w-0 min-h-0 flex flex-col bg-white dark:bg-[#16151c] lg:mr-1.5 lg:mb-1.5 lg:rounded-xl lg:border lg:border-black/5 dark:lg:border-white/10 lg:shadow-sm ${isFullScreenApp ? 'overflow-hidden' : 'overflow-y-auto custom-scrollbar'}`}>
          {!isFullScreenApp && <FestivalBanner />}
          <div ref={pageRef} className={`flex-1 w-full flex flex-col min-h-0 ${isFullScreenApp ? 'h-full max-w-none' : 'gbt-motion max-w-7xl mx-auto p-3 sm:p-6 lg:p-8'}`}>
            {/* a crashing screen shows a card, never a white window */}
            <ErrorBoundary name={location.pathname} resetKey={location.pathname}>{children}</ErrorBoundary>
          </div>
        </main>
      </div>

      <MobileTableLabels />
      <HelpCenter />
      {/* GBT Bot: the assistant panel (top-bar button / Direct messages) and to-do reminders */}
      <BotPanel />
      {/* New mail: a card in the corner and a notification from the computer */}
      <MailAlerts />
      {/* Encrypted chats on a second phone or computer: approve it from a device that already has them */}
      <DeviceApproval />
      {/* forms left unsaved (Utils/keepUnsaved.js): Continue / Discard */}
      <UnsavedTray />
      <Footer />
    </div>
    </FestivalProvider>
    </ChatNavProvider>
  );
}
