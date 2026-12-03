// App.jsx
import React, { useEffect, useMemo } from "react";
import { loadCompanyTimeZone } from "./Components/Utils/companyTime";
import { loadWorkspaceBrand } from "./Components/Utils/workspaceBrand";
import { upgradeDeviceSession } from "./Components/Utils/deviceSession";
import { startSecurityGuard } from "./Components/Utils/securityGuard";
import io from "socket.io-client";
import "./App.css";

// Layout & Context System Imports
import { ThemeProvider } from "./Components/context/ThemeContext";
import { AuthProvider } from "./Components/context/AuthContext";
import { ToastProvider } from "./Components/context/ToastContext";
import SocketContext from "./Components/context/SocketContext";
import useConfig from "./Components/config/useConfig";

// Global Background Worker Components
import GlobalSocketListeners from "./Components/Utils/GlobalSocketListeners/GlobalSocketListeners";
import DynamicBrand from "./Components/Utils/DynamicBrand/DynamicBrand";
import BackGroundLoad from "./Components/Utils/BackGroundLoad/BackGroundLoad";
import Location from "./Components/Utils/Location/Location";
import Loader from "./Components/Utils/Loader/Loader";
import Navigation from "./Components/Navigation/Navigation";
import Update from "./Components/Screen/Update/Update";
import CustomTitleBar from "./Components/Utils/CustomTitleBar/CustomTitleBar";
import ZoomToast from "./Components/Utils/ZoomToast/ZoomToast";
import ConfigErrorPage from "./Components/Utils/ConfigErrorPage/ConfigErrorPage";
import BiometricLockHandler from "./Components/Utils/Biometric/BiometricLockHandler";
import TouchTracker from "./Components/Utils/TouchLogger/TouchTracker";
import { getPrefs } from "./Components/Utils/Prefs/prefs";
import { isTextBox, startSpelling } from "./Components/Utils/Spelling/spelling";
import SpellingHelper from "./Components/Utils/Spelling/SpellingHelper";

// Desktop app: a browser profile's own window shows the title bar and that browser only (no chat sockets or background jobs;
// the app's main window does those)
const isProfileWindow = typeof window !== "undefined" && /^#\/BrowserWindow\//.test(window.location.hash || "");

// Spelling in every text box (follows Preferences → Check spelling)
startSpelling();

export default function App() {
  const config = useConfig();
  // Initialize socket client connection once
  const socket = useMemo(() => {
    if (!config?.WEB_SOCKET || isProfileWindow) return null;
    return io(config.WEB_SOCKET, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });
  }, [config?.WEB_SOCKET]);

  // Company time zone (Admin setting): load it now and again whenever the app comes back to the front
  useEffect(() => {
    loadCompanyTimeZone();
    loadWorkspaceBrand(); // the workspace's logo and colours (its default theme)
    upgradeDeviceSession(); // older sign-ins get a token of their own (Profile menu → Devices)
    startSecurityGuard(); // desktop app: developer tools forced open → flag and sign out
    const again = () => { if (document.visibilityState === "visible") { loadCompanyTimeZone(); loadWorkspaceBrand(); } };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("storage", again);
    return () => { document.removeEventListener("visibilitychange", again); window.removeEventListener("storage", again); };
  }, []);

  // Handle baseline account status synchronization hooks
  useEffect(() => {
    if (!socket) return;

    const sendActivePayload = () => {
      const id = localStorage.getItem("id");
      const token = localStorage.getItem("token");
      if (!id || !token || localStorage.getItem("IsLoggedIn") !== "1") return;
      let userLoc = {};
      try {
        userLoc = JSON.parse(localStorage.getItem("user_location") || "{}");
      } catch (e) { }

      socket.emit("active", {
        id,
        token,
        username: localStorage.getItem("username"),
        server: localStorage.getItem("server"),
        latitude: userLoc.latitude || 0,
        longitude: userLoc.longitude || 0,
        away: !!getPrefs().away, // "Set yourself as away" (profile menu): others keep seeing you offline
      });
    };

    const onConnect = () => {
      sendActivePayload();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (!socket.connected) {
          socket.connect();
        } else {
          sendActivePayload();
        }
      }
    };

    if (socket.connected) {
      onConnect();
    }
    socket.on("connect", onConnect);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("user_location_updated", sendActivePayload);
    window.addEventListener("auth_state_changed", sendActivePayload);

    return () => {
      window.removeEventListener("auth_state_changed", sendActivePayload);
      socket.off("connect", onConnect);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("user_location_updated", sendActivePayload);
    };
  }, [socket]);

  // Global Security Guard: Disable DevTools shortcuts & right-click inspect element
  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key ? e.key.toLowerCase() : '';
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;
      const isShift = e.shiftKey;
      const isAlt = e.altKey;

      if (
        e.key === 'F12' ||
        (isCtrlOrCmd && isShift && (key === 'i' || key === 'j' || key === 'c')) ||
        (isCtrlOrCmd && isAlt && (key === 'i' || key === 'j' || key === 'c' || key === 'u')) ||
        (isCtrlOrCmd && (key === 'u' || key === 's'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    };

    const handleContextMenu = (e) => {
      // Text boxes keep their right-click menu: spelling suggestions, Cut / Copy / Paste
      if (isTextBox(e.target)) return;
      e.preventDefault();
      return false;
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('contextmenu', handleContextMenu, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('contextmenu', handleContextMenu, true);
    };
  }, []);

  if (config?.isError) return <ConfigErrorPage error={config.message} />;
  if (!config) return <Loader />;

  return (
    <ThemeProvider>
      <ToastProvider position="top-right">
        <SocketContext.Provider value={socket}>
          <Location>
            <AuthProvider>
              <BiometricLockHandler />
              {!isProfileWindow && <GlobalSocketListeners />}
              {!isProfileWindow && <TouchTracker />}
              <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[var(--background)] safe-area-top">
                <CustomTitleBar />
                <ZoomToast />
                <SpellingHelper />
                <div className="flex-1 flex flex-col min-h-0 w-full overflow-hidden relative">
                  {!isProfileWindow && <Update />}
                  <DynamicBrand config={config} />
                  {!isProfileWindow && <BackGroundLoad config={config} />}
                  <Navigation />
                </div>
              </div>
            </AuthProvider>
          </Location>
        </SocketContext.Provider>
      </ToastProvider>
    </ThemeProvider>
  );
}