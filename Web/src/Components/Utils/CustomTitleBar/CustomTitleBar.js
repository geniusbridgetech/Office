import React, { useState, useEffect } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

export default function CustomTitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isElectron, setIsElectron] = useState(false);
  // the window's title follows the page (a browser window shows its open tab and profile)
  const [title, setTitle] = useState(() => document.title);
  useEffect(() => {
    const el = document.querySelector('title');
    if (!el) return undefined;
    const obs = new MutationObserver(() => setTitle(document.title));
    obs.observe(el, { childList: true, characterData: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  // Read theme context safely
  const themeContext = useTheme();
  const themeName = themeContext?.themeName || localStorage.getItem("themeType") || "light";
  const isDark = themeName === "dark";

  useEffect(() => {
    const checkElectron = () => {
      const detected = !!(
        (window.electronAPI && window.electronAPI.isElectron) ||
        (typeof window !== 'undefined' && window.navigator?.userAgent?.toLowerCase().includes('electron'))
      );
      setIsElectron(detected);
    };

    checkElectron();
    const timer = setTimeout(checkElectron, 100);
    const timer2 = setTimeout(checkElectron, 500);

    return () => {
      clearTimeout(timer);
      clearTimeout(timer2);
    };
  }, []);

  useEffect(() => {
    if (!isElectron || !window.electronAPI) return;

    // Initial maximized state check
    if (typeof window.electronAPI.isMaximized === 'function') {
      window.electronAPI.isMaximized().then((maxStatus) => {
        setIsMaximized(!!maxStatus);
      }).catch(() => {});
    }

    // Subscribe to real-time window maximize/unmaximize events
    let unsubscribe = null;
    if (typeof window.electronAPI.onWindowStateChange === 'function') {
      unsubscribe = window.electronAPI.onWindowStateChange((maxStatus) => {
        setIsMaximized(!!maxStatus);
      });
    }

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [isElectron]);

  const handleMinimize = () => {
    if (window.electronAPI?.minimize) {
      window.electronAPI.minimize();
    }
  };

  const handleMaximize = () => {
    if (window.electronAPI?.maximize) {
      window.electronAPI.maximize();
    }
  };

  const handleClose = () => {
    if (window.electronAPI?.close) {
      window.electronAPI.close();
    }
  };

  const handleDoubleClick = (e) => {
    // Only toggle if clicked directly on titlebar (not on buttons)
    if (e.target.closest('button')) return;
    handleMaximize();
  };

  if (!isElectron) {
    return null; // Hide title bar in standard browser
  }

  const appName = window.APP_NAME || "GeniusBridgeTech Office";
  const logoUrl = window.LOGO || "logo.png";

  return (
    <div
      onDoubleClick={handleDoubleClick}
      style={{ WebkitAppRegion: 'drag' }}
      className={`w-full h-8 flex items-center justify-between px-3 select-none z-50 relative shrink-0 font-sans border-b transition-colors duration-150 ${isDark
        ? 'bg-slate-950 text-slate-200 border-slate-800/80'
        : 'bg-white text-slate-800 border-slate-200 shadow-2xs'
        }`}
    >
      {/* Left Branding Info */}
      <div className="flex items-center gap-2">
        <img
          src={logoUrl}
          alt="Logo"
          className="w-4 h-4 object-contain rounded-xs"
          onError={(e) => { e.target.style.display = 'none'; }}
        />
        <span className={`text-xs font-semibold tracking-tight uppercase ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
          {appName}
        </span>
      </div>

      {/* Center Drag Handle Title */}
      <div className={`text-[11px] font-medium truncate max-w-[200px] sm:max-w-xs text-center pointer-events-none ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
        {title || appName}
      </div>

      {/* Right Custom Windows-Style Window Controls */}
      <div
        style={{ WebkitAppRegion: 'no-drag' }}
        className="flex items-center h-full -mr-3"
      >
        {/* Minimize Button */}
        <button
          type="button"
          onClick={handleMinimize}
          className={`w-11 h-8 flex items-center justify-center transition-colors cursor-pointer ${isDark
            ? 'text-slate-400 hover:text-white hover:bg-slate-800'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          title="Minimize"
        >
          <Minus size={13} strokeWidth={1.75} />
        </button>

        {/* Maximize / Restore Button */}
        <button
          type="button"
          onClick={handleMaximize}
          className={`w-11 h-8 flex items-center justify-center transition-colors cursor-pointer ${isDark
            ? 'text-slate-400 hover:text-white hover:bg-slate-800'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          title={isMaximized ? "Restore" : "Maximize"}
        >
          {isMaximized ? (
            <Copy size={11} strokeWidth={1.75} className="rotate-180" />
          ) : (
            <Square size={11} strokeWidth={1.75} />
          )}
        </button>

        {/* Close Button (Windows standard hover: red) */}
        <button
          type="button"
          onClick={handleClose}
          className="w-11 h-8 flex items-center justify-center transition-colors cursor-pointer text-slate-400 dark:text-slate-400 hover:text-white! hover:bg-red-600! active:bg-red-700!"
          title="Close"
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
