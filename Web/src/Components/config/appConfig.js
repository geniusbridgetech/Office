// App settings for every build (website, desktop app, Android, iOS).
// The app always talks to the live GBT Office server.
// For a local test copy, set VITE_API_BASE_URL in Web/.env.local to point it at a test API instead.
// const LIVE_SERVER = "https://office.geniusbridgetech.com:2100";
const LIVE_SERVER = "http://localhost:2100";

const env = import.meta.env || {};
const apiUrl = env.VITE_API_BASE_URL || LIVE_SERVER;

const appConfig = Object.freeze({
  APP_NAME: "GeniusBridgeTech",
  THEME_COLOR: "#8b2cf5",
  API_BASE_URL: apiUrl,
  WEB_SOCKET: env.VITE_WEB_SOCKET || apiUrl,
  ENTRYKEY: "bc21e6484530fc9d0313cb816b733396",
  ICO: "/logo.png",
  LOGO192: "/logo.png",
  LOGO512: "/logo.png",
});

if (typeof window !== "undefined") window.API_BASE_URL = appConfig.API_BASE_URL;

export default appConfig;
