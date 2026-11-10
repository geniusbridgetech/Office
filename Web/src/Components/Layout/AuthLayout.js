import React from 'react';
import { useLocation } from 'react-router-dom';
import Navbar from './Navbar/Navbar';
import Footer from './Footer/Footer';
import MobileTableLabels from '../Utils/MobileTableLabels';

export default function AuthLayout({ children }) {
  const location = useLocation();
  const isFullScreenApp = ['/gbtconnect', '/chat', '/connect'].some(path => 
    location.pathname.toLowerCase().startsWith(path)
  );

  return (
    <div className="flex flex-col h-full min-h-0 w-full overflow-hidden bg-[var(--background)] text-[var(--text)] transition-colors duration-200">
      {/* Fixed Top Navbar */}
      <Navbar />

      {/* Central Viewport */}
      <main className={`flex-1 min-h-0 w-full flex flex-col ${isFullScreenApp ? 'overflow-hidden p-0 md:p-2 sm:p-3' : 'overflow-y-auto custom-scrollbar'}`}>
        <div className={`flex-1 w-full flex flex-col min-h-0 ${isFullScreenApp ? 'h-full max-w-none' : 'max-w-7xl mx-auto p-3 sm:p-6 lg:p-8'}`}>
          {children}
        </div>
      </main>

      <MobileTableLabels />

      {/* Fixed Bottom Footer */}
      <Footer />
    </div>
  );
}
