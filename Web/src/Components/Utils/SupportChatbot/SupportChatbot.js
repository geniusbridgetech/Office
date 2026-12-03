import React, { useState, useEffect, useRef, useMemo } from "react";
import { useLocation } from "react-router-dom";
import Backend from "../../Backend/Backend";
import { useToast } from "../../context/ToastContext";
import { useTheme } from "../../context/ThemeContext";
import { useBackPress } from "../BackPressHandler/useBackPress";

// Import Server-Specific Bot Themes
import ArrowTradBot from "./themes/ArrowTradBot";
import SaudaProBot from "./themes/SaudaProBot";
import AtmStoxBot from "./themes/AtmStoxBot";
import ApexBazaarBot from "./themes/ApexBazaarBot";

const backendPromise = new Backend().init();

const USER_TYPES = {
  0: { label: "God User", color: "bg-purple-500/15 text-purple-400 border-purple-500/30" },
  1: { label: "Admin", color: "bg-blue-500/15 text-blue-400 border-blue-500/30" },
  2: { label: "HR", color: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30" },
  3: { label: "Manager", color: "bg-amber-500/15 text-amber-400 border-amber-500/30" },
  4: { label: "Recruiter", color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" },
  5: { label: "Candidate", color: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
};

export default function SupportChatbot() {
  let locationPath = "";
  try {
    // eslint-disable-next-react-hooks/rules-of-hooks
    const location = useLocation();
    locationPath = location?.pathname || "";
  } catch (e) { }

  const [hashPath, setHashPath] = useState(() => {
    return typeof window !== "undefined" && window.location.hash ? window.location.hash.replace("#", "") : "";
  });

  useEffect(() => {
    const handleHash = () => {
      if (typeof window !== "undefined") {
        setHashPath(window.location.hash ? window.location.hash.replace("#", "") : "");
      }
    };
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  const isElectron = typeof window !== "undefined" && (
    !!window.electronAPI ||
    !!(window.navigator?.userAgent?.toLowerCase().includes("electron"))
  );
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined" || isElectron) return false;
    return window.innerWidth < 1024;
  });

  useEffect(() => {
    const handleResize = () => {
      if (isElectron) {
        setIsMobile(false);
        return;
      }
      setIsMobile(window.innerWidth < 1024);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isElectron]);

  const activePath = (locationPath || hashPath || (typeof window !== "undefined" ? window.location.pathname : "")).toLowerCase();
  const profileRoutes = ["/profile", "/userprofile", "/deposit", "/depositlist", "/withdrawal", "/withdrawallist"];
  const isProfileScreen = profileRoutes.some(route => activePath.startsWith(route));

  // On mobile (< 1024px), only show on profile screens. On desktop (>= 1024px or Electron), show on all screens.
  const isBotVisible = !isMobile || isProfileScreen;

  const toast = useToast();
  const chatEndRef = useRef(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  useBackPress(isOpen, () => setIsOpen(false), 20);
  const [inputMessage, setInputMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedTicketForGod, setSelectedTicketForGod] = useState(null);
  const [godReplyText, setGodReplyText] = useState("");

  const themeContext = useTheme();
  const themeName = themeContext?.themeName || (typeof window !== "undefined" ? localStorage.getItem("themeType") : "light");
  const isDark = themeName === "dark";

  const currentUserId = localStorage.getItem("id");
  const currentUsername = localStorage.getItem("username") || "User";
  const currentUserType = Number(localStorage.getItem("userType") || localStorage.getItem("type") || 6);
  const isGodUser = currentUserType === 0;

  // Resolve Active Server Branding
  const [activeServer, setActiveServer] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get("theme") || params.get("server");
      if (fromUrl) {
        const upper = fromUrl.toUpperCase().trim();
        if (upper.includes("ARROW")) return "ARROWTRAD";
        if (upper.includes("ATM")) return "ATMSTOX";
        if (upper.includes("SAUDA")) return "SAUDAPRO";
        if (upper.includes("APEX")) return "APEXBAZAAR";
      }
    } catch (e) { }

    const raw = String(
      (typeof window !== "undefined" && (window.SERVER || window.Server || window.APP_NAME)) ||
      localStorage.getItem("server") ||
      localStorage.getItem("active_server") ||
      ""
    ).toUpperCase().trim();

    if (raw.includes("ARROW")) return "ARROWTRAD";
    if (raw.includes("ATM")) return "ATMSTOX";
    if (raw.includes("SAUDA")) return "SAUDAPRO";
    if (raw.includes("APEX")) return "APEXBAZAAR";
    return "";
  });

  useEffect(() => {
    const resolveServer = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const fromUrl = params.get("theme") || params.get("server");
        if (fromUrl) {
          const upper = fromUrl.toUpperCase().trim();
          if (upper.includes("ARROW")) { setActiveServer("ARROWTRAD"); return; }
          if (upper.includes("ATM")) { setActiveServer("ATMSTOX"); return; }
          if (upper.includes("SAUDA")) { setActiveServer("SAUDAPRO"); return; }
          if (upper.includes("APEX")) { setActiveServer("APEXBAZAAR"); return; }
        }
      } catch (e) { }

      const raw = String(
        (typeof window !== "undefined" && (window.SERVER || window.Server || window.APP_NAME)) ||
        localStorage.getItem("server") ||
        localStorage.getItem("active_server") ||
        ""
      ).toUpperCase().trim();

      if (raw.includes("ARROW")) { setActiveServer("ARROWTRAD"); return; }
      if (raw.includes("ATM")) { setActiveServer("ATMSTOX"); return; }
      if (raw.includes("SAUDA")) { setActiveServer("SAUDAPRO"); return; }
      if (raw.includes("APEX")) { setActiveServer("APEXBAZAAR"); return; }
    };

    resolveServer();
    const timer = setInterval(resolveServer, 300);
    const timeout = setTimeout(() => clearInterval(timer), 3000);
    return () => {
      clearInterval(timer);
      clearTimeout(timeout);
    };
  }, []);

  const serverName = (typeof window !== "undefined" && (window.Server || window.server || window.APP_NAME)) || localStorage.getItem("server") || activeServer;

  // Load existing tickets from local storage and backend API
  const loadTickets = async () => {
    const token = localStorage.getItem("token");
    if (!token || !currentUserId) return;

    setIsLoading(true);
    let loadedList = [];

    // 1. Read local storage cache
    try {
      const stored = localStorage.getItem("support_tickets_cache");
      if (stored) {
        loadedList = JSON.parse(stored);
      }
    } catch (e) {
      console.warn("Error parsing stored tickets:", e);
    }

    // 2. Load from backend if available
    try {
      const payload = {
        server: localStorage.getItem("server"),
        id: currentUserId,
        username: currentUsername,
        token: token,
      };
      const backend = await backendPromise;
      const res = await backend.load_support_tickets(payload);

      if (res && res.status !== "error" && Array.isArray(res.data)) {
        const backendMap = new Map(res.data.map((t) => [t.ticket_id || t.id, t]));
        loadedList.forEach((t) => {
          if (!backendMap.has(t.ticket_id || t.id)) {
            backendMap.set(t.ticket_id || t.id, t);
          }
        });
        loadedList = Array.from(backendMap.values());
      }
    } catch (err) {
      console.warn("Backend ticket sync info:", err?.message);
    }

    setTickets(loadedList);
    setIsLoading(false);
  };

  useEffect(() => {
    if (!isOpen) return;

    loadTickets();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadTickets();
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isOpen, tickets]);

  // Handle Image Screenshot Upload
  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        const toastInstance = toast?.toast || toast;
        if (toastInstance?.error) toastInstance.error("Image file size must be under 5MB");
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  // Submit Error Ticket by User/Admin/Master/Broker/Super
  const handleSendTicket = async (customText = null) => {
    const textToSend = customText || inputMessage;
    if (!textToSend.trim() && !selectedImage) return;

    const randomNum = Math.floor(10000 + Math.random() * 90000);
    const ticketId = `TK-${randomNum}`;

    const newTicket = {
      id: Date.now(),
      ticket_id: ticketId,
      user_id: currentUserId,
      username: currentUsername,
      user_type: currentUserType,
      user_type_name: USER_TYPES[currentUserType]?.label || "User",
      server: localStorage.getItem("server") || activeServer,
      error_message: textToSend,
      screenshot: selectedImage,
      status: "Open",
      reply: null,
      created_at: new Date().toISOString(),
    };

    // Save locally
    const updatedList = [newTicket, ...tickets];
    setTickets(updatedList);
    try {
      localStorage.setItem("support_tickets_cache", JSON.stringify(updatedList));
    } catch (e) { }

    setInputMessage("");
    setSelectedImage(null);

    const toastInstance = toast?.toast || toast;
    if (toastInstance?.success) {
      toastInstance.success(`Report ${ticketId} Submitted to Support!`);
    }

    // Post to backend
    try {
      const payload = {
        server: localStorage.getItem("server"),
        id: currentUserId,
        username: currentUsername,
        token: localStorage.getItem("token"),
        error_message: textToSend,
        screenshot: selectedImage,
        subject: "System Error Report",
      };
      const backend = await backendPromise;
      await backend.add_support_ticket(payload);
    } catch (err) {
      console.warn("Backend submit fallback active");
    }
  };

  // God Admin Updates Ticket (Status / Reply)
  const handleGodUpdateTicket = async (ticket, newStatus, replyText) => {
    const updatedList = tickets.map((t) => {
      if ((t.ticket_id && t.ticket_id === ticket.ticket_id) || t.id === ticket.id) {
        return {
          ...t,
          status: newStatus || t.status,
          reply: replyText !== undefined ? replyText : t.reply,
          replied_at: new Date().toISOString(),
        };
      }
      return t;
    });

    setTickets(updatedList);
    try {
      localStorage.setItem("support_tickets_cache", JSON.stringify(updatedList));
    } catch (e) { }

    const toastInstance = toast?.toast || toast;
    if (toastInstance?.success) {
      toastInstance.success(`Ticket ${ticket.ticket_id || ticket.id} updated!`);
    }

    // Backend sync
    try {
      const payload = {
        server: localStorage.getItem("server"),
        id: currentUserId,
        username: currentUsername,
        token: localStorage.getItem("token"),
        ticket_db_id: ticket.id,
        ticket_id: ticket.ticket_id,
        status: newStatus || ticket.status,
        reply: replyText,
      };
      const backend = await backendPromise;
      await backend.update_support_ticket(payload);
    } catch (err) { }

    setSelectedTicketForGod(null);
    setGodReplyText("");
  };

  // Calculate unread / open count for badge indicator
  const openCount = tickets.filter((t) => t.status === "Open").length;
  const userTickets = isGodUser ? tickets : tickets.filter((t) => String(t.user_id) === String(currentUserId));

  // Filtered tickets for God User View
  const godFilteredTickets = tickets.filter((t) => {
    const matchesSearch =
      t.username?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.ticket_id?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.error_message?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.user_type_name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === "all" || t.status?.toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesStatus;
  });

  if (!isBotVisible) {
    return null;
  }

  const commonBotProps = {
    isOpen,
    setIsOpen,
    isExpanded,
    setIsExpanded,
    isGodUser,
    serverName,
    tickets,
    userTickets,
    godFilteredTickets,
    openCount,
    isLoading,
    loadTickets,
    inputMessage,
    setInputMessage,
    selectedImage,
    setSelectedImage,
    handleImageChange,
    handleSendTicket,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    selectedTicketForGod,
    setSelectedTicketForGod,
    godReplyText,
    setGodReplyText,
    handleGodUpdateTicket,
    currentUsername,
    currentUserId,
    currentUserType,
    isMobile,
    isDark,
    chatEndRef,
    USER_TYPES
  };

  switch (activeServer) {
    case "ARROWTRAD":
      return <ArrowTradBot {...commonBotProps} />;
    case "SAUDAPRO":
      return <SaudaProBot {...commonBotProps} />;
    case "ATMSTOX":
      return <AtmStoxBot {...commonBotProps} />;
    case "APEXBAZAAR":
      return <ApexBazaarBot {...commonBotProps} />;
    default:
      return (
        <div className="fixed bottom-32 right-4 sm:bottom-6 sm:right-6 z-[9999] select-none font-sans pointer-events-none">
          <div
            className={`pointer-events-auto px-3.5 py-2 rounded-full border ${isDark
              ? "bg-slate-900/95 border-slate-700 text-slate-200 shadow-2xl"
              : "bg-white border-slate-200 text-slate-800 shadow-lg"
              } flex items-center gap-2`}
          >
            <div className="w-3.5 h-3.5 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
            <span className="text-xs font-semibold tracking-wide opacity-80">Loading AI Bot...</span>
          </div>
        </div>
      );
  }
}
