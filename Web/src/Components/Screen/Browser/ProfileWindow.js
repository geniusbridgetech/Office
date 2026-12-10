import React from 'react';
import { loadProfiles } from './Profiles';
import WorkBrowser from './WorkBrowser';

/**
 * A browser profile's own window in the desktop app (like a Chrome window for that profile): only the browser,
 * with that profile's tabs, sign-ins and cookies. The app opens one window per profile; Main stays in the app.
 */
export default function ProfileWindow({ id, n = 1 }) {
  // Main's extra windows (New window) are numbered from 2; Main's first window is the app itself
  const known = id === 'incognito' ? true : id === 'main' ? n > 1 : loadProfiles().some((p) => p.id === id);
  if (!known) {
    return (
      <div className="h-full flex-1 flex items-center justify-center p-6 bg-[#f8f8f8] dark:bg-[#16151c] text-center">
        <p className="text-[15px] text-slate-700 dark:text-slate-200">This browser profile was removed. Close this window.</p>
      </div>
    );
  }
  return (
    <div className="h-full min-h-0 flex-1 flex flex-col overflow-hidden bg-white dark:bg-[#16151c]">
      <WorkBrowser visible windowProfile={id} windowNumber={n} />
    </div>
  );
}
