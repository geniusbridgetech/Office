import React from 'react';
import { useLocation } from 'react-router-dom';
import Navbar, { Sidebar, Rail, useSidebarHidden } from './Navbar/Navbar';
import { ChatNavProvider } from '../context/ChatNavContext';
import Footer from './Footer/Footer';
import MobileTableLabels from '../Utils/MobileTableLabels';
import HelpCenter from '../Utils/HelpTour/HelpTour';

/**
 * Workspace frame: on large screens a dark aubergine top bar and sidebar with the page in a rounded white panel;
 * on phones and tablets an aubergine app bar, slide-in menu and bottom tabs.
 */
export default function AuthLayout({ children }) {
  const location = useLocation();
  const sidebarHidden = useSidebarHidden();
  const isFullScreenApp = ['/gbtconnect', '/chat', '/connect', '/mail', '/docs', '/sheets'].some((path) => location.pathname.toLowerCase().startsWith(path));

  return (
    <ChatNavProvider>
    <div className="flex flex-col h-full min-h-0 w-full overflow-hidden bg-white dark:bg-[#1a1d21] lg:bg-aub-rail lg:dark:bg-aub-darkRail text-slate-900 dark:text-slate-100">
      <Navbar />

      <div className="flex-1 min-h-0 flex">
        <Rail onProfile={() => window.dispatchEvent(new Event('gbt_toggle_profile'))} />
        <Sidebar />
        <main className={`flex-1 min-w-0 min-h-0 flex flex-col bg-white dark:bg-[#1a1d21] lg:mr-1.5 lg:mb-1.5 lg:rounded-r-lg ${sidebarHidden ? 'lg:rounded-l-lg' : ''} lg:border lg:border-black/5 dark:lg:border-white/10 lg:shadow-sm ${isFullScreenApp ? 'overflow-hidden' : 'overflow-y-auto custom-scrollbar'}`}>
          <div className={`flex-1 w-full flex flex-col min-h-0 ${isFullScreenApp ? 'h-full max-w-none' : 'max-w-7xl mx-auto p-3 sm:p-6 lg:p-8'}`}>
            {children}
          </div>
        </main>
      </div>

      <MobileTableLabels />
      <HelpCenter />
      <Footer />
    </div>
    </ChatNavProvider>
  );
}
