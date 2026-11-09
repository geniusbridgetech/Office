import { useState, useEffect } from "react";

export default function useConfig() {
  const [config, setConfig] = useState(null);

  useEffect(() => {
    let isMounted = true;

    async function fetchConfig() {
      try {
        const res = await fetch("./config.json");
        let data = {};
        if (res.ok) {
          data = await res.json();
        }

        const hostname = typeof window !== "undefined" ? window.location.hostname : "localhost";
        const protocol = typeof window !== "undefined" ? window.location.protocol : "http:";

        let domainConfig = data[hostname];
        if (!domainConfig) {
          const matchedKey = Object.keys(data).find(key => hostname.endsWith(key) || key.endsWith(hostname));
          if (matchedKey) {
            domainConfig = data[matchedKey];
          }
        }

        if (!domainConfig) {
          domainConfig = data["default"] || data["localhost"] || Object.values(data)[0] || {};
        }

        let finalApiUrl = domainConfig.API_BASE_URL || "http://localhost:2100";
        let finalWsUrl = domainConfig.WEB_SOCKET || "http://localhost:2100";

        if (hostname !== "localhost" && hostname !== "127.0.0.1") {
          if (finalApiUrl.includes("localhost") || finalApiUrl.includes("127.0.0.1")) {
            finalApiUrl = `${protocol}//${hostname}:2100`;
          }
          if (finalWsUrl.includes("localhost") || finalWsUrl.includes("127.0.0.1")) {
            finalWsUrl = `${protocol}//${hostname}:2100`;
          }
        }

        // .env.local overrides (VITE_API_BASE_URL / VITE_WEB_SOCKET) for pointing a dev copy at the test API
        if (import.meta.env?.VITE_API_BASE_URL) finalApiUrl = import.meta.env.VITE_API_BASE_URL;
        if (import.meta.env?.VITE_WEB_SOCKET || import.meta.env?.VITE_API_BASE_URL) {
          finalWsUrl = import.meta.env.VITE_WEB_SOCKET || import.meta.env.VITE_API_BASE_URL;
        }

        const resolvedConfig = {
          ...domainConfig,
          APP_NAME: domainConfig.APP_NAME || "GeniusBridgeTech",
          THEME_COLOR: domainConfig.THEME_COLOR || "#8b2cf5",
          API_BASE_URL: finalApiUrl,
          WEB_SOCKET: finalWsUrl,
          ENTRYKEY: domainConfig.ENTRYKEY || "bc21e6484530fc9d0313cb816b733396",
          ICO: domainConfig.ICO || "/logo.png",
          LOGO192: domainConfig.LOGO192 || "/logo.png",
          LOGO512: domainConfig.LOGO512 || "/logo.png"
        };

        if (isMounted) {
          setConfig(resolvedConfig);
        }
      } catch (err) {
        if (isMounted) {
          const hostname = typeof window !== "undefined" ? window.location.hostname : "localhost";
          const protocol = typeof window !== "undefined" ? window.location.protocol : "http:";
          const dynamicUrl = hostname !== "localhost" && hostname !== "127.0.0.1" ? `${protocol}//${hostname}:2100` : "http://localhost:2100";
          console.warn("useConfig fetch error, using dynamic fallback:", err);
          setConfig({
            APP_NAME: "GeniusBridgeTech",
            THEME_COLOR: "#8b2cf5",
            API_BASE_URL: dynamicUrl,
            WEB_SOCKET: dynamicUrl,
            ENTRYKEY: "bc21e6484530fc9d0313cb816b733396",
            ICO: "/logo.png",
            LOGO192: "/logo.png",
            LOGO512: "/logo.png"
          });
        }
      }
    }

    fetchConfig();

    return () => {
      isMounted = false;
    };
  }, []);

  return config;
}
