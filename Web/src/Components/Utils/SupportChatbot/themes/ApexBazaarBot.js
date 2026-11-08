import React from "react";
import {
  X,
  Send,
  Bot,
  ShieldCheck,
  CheckCircle2,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Maximize2,
  Minimize2,
  Crown,
  Sparkles
} from "lucide-react";

export default function ApexBazaarBot({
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
  isMobile,
  isDark = true,
  chatEndRef,
  USER_TYPES
}) {
  return (
    <>
      {/* ─── APEXBAZAAR LUXURY TRIGGER BUTTON ─── */}
      <div className="fixed bottom-32 right-4 sm:bottom-6 sm:right-6 z-[9999] select-none font-sans pointer-events-none">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={`pointer-events-auto relative group px-3 py-2 sm:px-4 sm:py-2.5 rounded-full ${isDark
              ? "bg-gradient-to-r from-[#0d1624] via-[#101f38] to-[#152747] text-white border-amber-400/50 shadow-[0_8px_25px_rgba(245,158,11,0.3)]"
              : "bg-white text-slate-900 shadow-xl shadow-amber-500/20 border-amber-400/40"
            } backdrop-blur-md hover:scale-105 transition-all duration-200 active:scale-95 flex items-center gap-2 border cursor-pointer ring-1 ring-white/10`}
          aria-label="Open AI Support Chatbot"
        >
          {isOpen ? (
            <div className="flex items-center gap-1.5 px-1 py-0.5">
              <X size={18} className={isDark ? "text-white" : "text-slate-900"} />
              <span className="font-semibold text-[11px] sm:text-xs">Close</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="relative flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 text-white shadow-md shrink-0">
                <Bot size={15} />
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#0d1624]" />
              </div>
              <div className="flex flex-col text-left leading-tight pr-1">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-[11px] sm:text-xs tracking-tight text-[var(--text)]">
                    {isGodUser ? "VIP Incident Desk" : "AI Support"}
                  </span>
                  <Sparkles size={11} className="text-amber-400" />
                </div>
                <span className="text-[8px] text-[var(--textSecondary)] font-medium">Online Bot</span>
              </div>
            </div>
          )}

          {openCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[10px] font-black text-black shadow-md ring-2 ring-amber-300 animate-pulse">
              {openCount}
            </span>
          )}
        </button>
      </div>

      {/* ─── MOBILE BACKDROP ─── */}
      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 bg-black/60 z-[99998] transition-opacity"
        />
      )}

      {/* ─── APEXBAZAAR VIP CONCIERGE DRAWER (DARK & LIGHT) ─── */}
      {isOpen && (
        <div
          className={`fixed z-[99999] font-sans ${isExpanded
              ? "inset-2 sm:inset-6"
              : "inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-20 sm:right-6 w-full sm:w-[470px] h-[88dvh] sm:h-[640px] max-h-[92dvh] sm:max-h-[85vh] rounded-t-3xl sm:rounded-3xl"
            } ${isDark
              ? "bg-[#140B11] border-t sm:border border-amber-500/40 text-rose-50 shadow-[0_25px_60px_rgba(0,0,0,0.8)]"
              : "bg-[#FFF8F6] border-t sm:border border-amber-300 text-stone-900 shadow-2xl"
            } flex flex-col overflow-hidden overscroll-contain transition-all duration-200`}
        >
          {/* HEADER */}
          <div
            className={`p-3 sm:p-3.5 border-b ${isDark ? "border-amber-500/30 bg-[#1E0F18]" : "border-amber-200 bg-white shadow-sm"
              } flex items-center justify-between shrink-0`}
          >
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div className="p-1.5 sm:p-2 rounded-2xl bg-gradient-to-tr from-amber-500 to-rose-600 text-white shadow-md">
                {isGodUser ? <ShieldCheck size={18} /> : <Crown size={18} />}
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <h2
                    className={`text-xs font-semibold uppercase tracking-wider ${isDark ? "text-amber-300" : "text-amber-900"
                      } truncate`}
                  >
                    {isGodUser ? "ApexBazaar Command" : "ApexBazaar VIP Concierge"}
                  </h2>
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400"></span>
                  </span>
                </div>
                <p className={`text-[10px] ${isDark ? "text-amber-200/60" : "text-amber-700"} truncate`}>
                  {isGodUser
                    ? `Live Trader Error Desk (${tickets.length} tickets)`
                    : "Priority luxury support & rapid trade resolution"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={loadTickets}
                className={`p-1.5 rounded-xl ${isDark
                    ? "text-amber-300/70 hover:bg-white/10 hover:text-amber-200"
                    : "text-amber-700 hover:bg-amber-100 hover:text-amber-950"
                  } transition-all cursor-pointer`}
                title="Refresh Stream"
              >
                <RefreshCw size={14} className={isLoading ? "animate-spin text-amber-500" : ""} />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                className={`hidden sm:inline-flex p-1.5 rounded-xl ${isDark
                    ? "text-amber-300/70 hover:bg-white/10 hover:text-amber-200"
                    : "text-amber-700 hover:bg-amber-100 hover:text-amber-950"
                  } transition-all cursor-pointer`}
                title={isExpanded ? "Minimize" : "Maximize"}
              >
                {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className={`p-1.5 rounded-xl ${isDark
                    ? "text-amber-300/70 hover:bg-rose-500/20 hover:text-rose-300"
                    : "text-amber-700 hover:bg-rose-100 hover:text-rose-600"
                  } transition-all cursor-pointer`}
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* BODY */}
          {isGodUser ? (
            <div
              className={`flex-1 flex flex-col min-h-0 ${isDark ? "bg-[#140B11]" : "bg-[#FFF8F6]"
                } overflow-hidden`}
            >
              {/* STATS */}
              <div
                className={`p-2.5 ${isDark ? "bg-[#1C0E17] border-amber-500/20" : "bg-white border-amber-200 shadow-sm"
                  } border-b grid grid-cols-4 gap-1.5 text-center text-xs shrink-0`}
              >
                <div
                  className={`p-1.5 rounded-xl ${isDark ? "bg-[#26131F] border-amber-500/30" : "bg-amber-50 border-amber-200"
                    } border`}
                >
                  <span
                    className={`text-[9px] uppercase font-semibold ${isDark ? "text-amber-300/60" : "text-amber-700"
                      } block`}
                  >
                    Total
                  </span>
                  <span
                    className={`font-black text-sm ${isDark ? "text-amber-200" : "text-amber-900"
                      }`}
                  >
                    {tickets.length}
                  </span>
                </div>
                <div className="p-1.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-500">
                  <span className="text-[9px] uppercase font-semibold block">Open</span>
                  <span className="font-black text-sm">{tickets.filter((t) => t.status === "Open").length}</span>
                </div>
                <div className="p-1.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-500">
                  <span className="text-[9px] uppercase font-semibold block">Active</span>
                  <span className="font-black text-sm">{tickets.filter((t) => t.status === "In Progress").length}</span>
                </div>
                <div className="p-1.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-500">
                  <span className="text-[9px] uppercase font-semibold block">Resolved</span>
                  <span className="font-black text-sm">{tickets.filter((t) => t.status === "Resolved").length}</span>
                </div>
              </div>

              {/* SEARCH & FILTER */}
              <div
                className={`p-2 ${isDark ? "bg-[#1E0F18] border-amber-500/20" : "bg-white border-amber-200"
                  } border-b flex items-center gap-1.5 shrink-0 flex-wrap`}
              >
                <div className="flex-1 min-w-[130px] relative">
                  <Search size={13} className="absolute left-2.5 top-2.5 text-amber-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search VIP User, ID, Error..."
                    className={`w-full pl-8 pr-3 py-1.5 ${isDark
                        ? "bg-[#12090F] border-amber-500/30 text-amber-100 placeholder:text-amber-700"
                        : "bg-amber-50/50 border-amber-200 text-stone-900 placeholder:text-amber-700/60"
                      } border rounded-xl text-xs outline-none focus:border-amber-400`}
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`px-2 py-1.5 ${isDark
                      ? "bg-[#12090F] border-amber-500/30 text-amber-200"
                      : "bg-amber-50/50 border-amber-200 text-amber-900"
                    } border rounded-xl text-xs font-semibold outline-none cursor-pointer uppercase`}
                >
                  <option value="all">All Statuses</option>
                  <option value="open">Open 🔴</option>
                  <option value="in progress">In Review 🟡</option>
                  <option value="resolved">Resolved 🟢</option>
                </select>
              </div>

              {/* TICKETS STREAM */}
              <div
                className="flex-1 overflow-y-auto p-3 space-y-2.5 touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {godFilteredTickets.length === 0 ? (
                  <div
                    className={`flex flex-col items-center justify-center h-48 ${isDark ? "text-amber-200/50" : "text-amber-700/60"
                      } text-center p-4`}
                  >
                    <CheckCircle2 size={36} className="text-amber-500 mb-2 opacity-60" />
                    <p className="text-xs font-semibold uppercase tracking-wider">All VIP Inquiries Clear</p>
                    <p className="text-[10px] opacity-75">No pending reports across the ApexBazaar trading network.</p>
                  </div>
                ) : (
                  godFilteredTickets.map((t) => {
                    const badge = USER_TYPES[t.user_type] || USER_TYPES[6];
                    return (
                      <div
                        key={t.id || t.ticket_id}
                        className={`p-3 rounded-2xl ${isDark
                            ? "bg-[#20101B] border-amber-500/30 text-rose-50"
                            : "bg-white border-amber-200 text-stone-900 shadow-sm"
                          } border hover:border-amber-400 transition-all space-y-2`}
                      >
                        <div
                          className={`flex items-center justify-between gap-2 border-b ${isDark ? "border-amber-500/20" : "border-amber-100"
                            } pb-1.5 flex-wrap`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-semibold text-xs ${isDark ? "text-amber-200" : "text-amber-950"
                                } uppercase truncate`}
                            >
                              {t.username}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[8px] font-black border ${badge.color}`}>
                              {t.user_type_name || badge.label}
                            </span>
                            <span
                              className={`text-[9px] font-semibold ${isDark ? "text-amber-400/70" : "text-amber-700"
                                }`}
                            >
                              #{t.ticket_id || t.id}
                            </span>
                          </div>

                          <select
                            value={t.status || "Open"}
                            onChange={(e) => handleGodUpdateTicket(t, e.target.value, t.reply)}
                            className={`px-2 py-0.5 rounded-lg text-[9px] font-semibold uppercase border cursor-pointer ${t.status === "Resolved"
                                ? "bg-emerald-500/20 text-emerald-500 border-emerald-500"
                                : t.status === "In Progress"
                                  ? "bg-amber-500/20 text-amber-500 border-amber-500"
                                  : "bg-rose-500/20 text-rose-500 border-rose-500"
                              }`}
                          >
                            <option value="Open">Open 🔴</option>
                            <option value="In Progress">In Review 🟡</option>
                            <option value="Resolved">Resolved 🟢</option>
                          </select>
                        </div>

                        <p className="text-xs leading-relaxed whitespace-pre-wrap">
                          {t.error_message}
                        </p>

                        {t.screenshot && (
                          <div className="mt-1">
                            <img
                              src={t.screenshot}
                              alt="Screenshot"
                              className={`max-h-40 rounded-xl border ${isDark ? "border-amber-500/30 bg-black/40" : "border-amber-200 bg-slate-100"
                                } object-contain`}
                              loading="lazy"
                            />
                          </div>
                        )}

                        <div
                          className={`pt-2 border-t ${isDark ? "border-amber-500/20" : "border-amber-100"
                            } flex flex-col gap-1.5`}
                        >
                          {t.reply && (
                            <div
                              className={`p-2 rounded-xl border ${isDark
                                  ? "bg-amber-500/15 border-amber-500/30"
                                  : "bg-amber-50 border-amber-200"
                                } text-[11px]`}
                            >
                              <span
                                className={`font-semibold text-[9px] uppercase ${isDark ? "text-amber-300" : "text-amber-800"
                                  } block mb-0.5`}
                              >
                                Executive VIP Resolution:
                              </span>
                              <p className={isDark ? "text-rose-100" : "text-stone-900"}>{t.reply}</p>
                            </div>
                          )}

                          {selectedTicketForGod?.id === t.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={godReplyText}
                                onChange={(e) => setGodReplyText(e.target.value)}
                                placeholder="Issue VIP reply..."
                                className={`flex-1 px-3 py-1.5 ${isDark
                                    ? "bg-[#12090F] border-amber-500/30 text-amber-100"
                                    : "bg-amber-50/60 border-amber-300 text-stone-900"
                                  } border rounded-xl text-xs outline-none focus:border-amber-400`}
                              />
                              <button
                                type="button"
                                onClick={() => handleGodUpdateTicket(t, t.status, godReplyText)}
                                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 text-white text-xs font-semibold hover:brightness-110 cursor-pointer"
                              >
                                Send
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTicketForGod(t);
                                setGodReplyText(t.reply || "");
                              }}
                              className="self-start text-[10px] font-semibold text-amber-500 hover:underline cursor-pointer uppercase"
                            >
                              {t.reply ? "Edit VIP Resolution" : "+ Add VIP Resolution"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            /* TRADER VIP CHAT STREAM */
            <div
              className={`flex-1 flex flex-col min-h-0 ${isDark ? "bg-[#140B11]" : "bg-[#FFF8F6]"
                } overflow-hidden`}
            >
              <div
                className="flex-1 overflow-y-auto p-3 space-y-2.5 touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {/* WELCOME BANNER */}
                <div
                  className={`p-3 rounded-2xl border ${isDark
                      ? "bg-[#20101B] border-amber-500/40 text-amber-200/80"
                      : "bg-white border-amber-200 text-stone-900 shadow-sm"
                    } space-y-1.5`}
                >
                  <div className="flex items-center gap-2 text-amber-500">
                    <Crown size={16} />
                    <span
                      className={`font-semibold text-xs uppercase tracking-wider ${isDark ? "text-amber-100" : "text-amber-950"
                        }`}
                    >
                      Welcome to VIP Desk, {currentUsername}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Experiencing order issues, fund settlement delays, or technical errors? Post your query below for immediate concierge handling.
                  </p>

                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    {[
                      "👑 VIP Trade Help",
                      "⚡ Latency & Speed",
                      "📉 Chart / Ticks Query",
                      "💳 Deposit & Payout",
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => handleSendTicket(chip)}
                        className={`px-2 py-1.5 rounded-xl border ${isDark
                            ? "bg-[#12090F] border-amber-500/30 text-amber-200 hover:border-amber-400"
                            : "bg-amber-50 border-amber-200 text-amber-950 hover:border-amber-400"
                          } text-[10px] font-semibold text-left transition-colors cursor-pointer`}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>

                {/* USER TICKETS HISTORY */}
                {userTickets.map((t) => (
                  <div key={t.id || t.ticket_id} className="space-y-1.5">
                    <div className="flex flex-col items-end">
                      <div className="max-w-[90%] sm:max-w-[85%] p-2.5 sm:p-3 rounded-2xl bg-gradient-to-r from-rose-700 to-amber-700 text-white shadow-md text-xs space-y-1 border border-amber-400/30">
                        <div className="flex items-center justify-between gap-2 border-b border-white/20 pb-1">
                          <span className="text-[9px] font-semibold uppercase text-amber-200">
                            VIP #{t.ticket_id || t.id}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase ${t.status === "Resolved"
                                ? "bg-emerald-400 text-black"
                                : t.status === "In Progress"
                                  ? "bg-amber-300 text-black"
                                  : "bg-rose-500 text-white"
                              }`}
                          >
                            {t.status || "Open"}
                          </span>
                        </div>
                        <p className="leading-relaxed whitespace-pre-wrap">{t.error_message}</p>
                        {t.screenshot && (
                          <img
                            src={t.screenshot}
                            alt="Screenshot"
                            className="max-h-32 rounded-xl border border-white/20 object-contain bg-black/40"
                            loading="lazy"
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <div className="p-1.5 rounded-xl bg-gradient-to-tr from-amber-500 to-rose-600 text-white shrink-0">
                        <Crown size={13} />
                      </div>
                      <div
                        className={`max-w-[90%] sm:max-w-[85%] p-2.5 sm:p-3 rounded-2xl border ${isDark
                            ? "bg-[#20101B] border-amber-500/30 text-rose-50"
                            : "bg-white border-amber-200 text-stone-900 shadow-sm"
                          } text-xs space-y-1`}
                      >
                        <span className="font-semibold text-[10px] uppercase text-amber-500 block">
                          ApexBazaar Concierge:
                        </span>
                        {t.reply ? (
                          <p
                            className={`font-semibold ${isDark ? "text-amber-300" : "text-amber-700"
                              }`}
                          >
                            {t.reply}
                          </p>
                        ) : (
                          <p
                            className={`text-[11px] ${isDark ? "text-amber-200/70" : "text-amber-700/80"
                              }`}
                          >
                            Ticket <strong className="text-amber-500">#{t.ticket_id || t.id}</strong> registered. Status: <strong className="text-amber-500">{t.status || "Open"}</strong>. Standby for resolution.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>

              {/* INPUT BAR */}
              <div
                className={`p-2.5 sm:p-3 border-t ${isDark ? "bg-[#1E0F18] border-amber-500/30" : "bg-white border-amber-200"
                  } shrink-0 space-y-2`}
              >
                {selectedImage && (
                  <div className="relative inline-block">
                    <img
                      src={selectedImage}
                      alt="Preview"
                      className="h-12 rounded-xl border border-amber-500/40 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedImage(null)}
                      className="absolute -top-1 -right-1 p-1 rounded-full bg-rose-600 text-white cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5 sm:gap-2">
                  <label
                    htmlFor="apex-screenshot-upload"
                    className={`p-2 rounded-xl border ${isDark
                        ? "bg-[#12090F] border-amber-500/30 text-amber-300 hover:text-white"
                        : "bg-amber-50 border-amber-200 text-amber-700 hover:text-amber-950"
                      } cursor-pointer shrink-0`}
                    title="Attach Incident Screenshot"
                  >
                    <ImageIcon size={16} />
                    <input
                      id="apex-screenshot-upload"
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="text"
                    value={inputMessage}
                    onChange={(e) => setInputMessage(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSendTicket()}
                    placeholder="Describe VIP trade query or error..."
                    className={`flex-1 min-w-0 px-3 py-2 border ${isDark
                        ? "bg-[#12090F] border-amber-500/30 text-amber-100 placeholder:text-amber-700"
                        : "bg-amber-50/50 border-amber-200 text-stone-900 placeholder:text-amber-700/60"
                      } rounded-xl text-xs outline-none focus:border-amber-400`}
                  />

                  <button
                    type="button"
                    onClick={() => handleSendTicket()}
                    disabled={!inputMessage.trim() && !selectedImage}
                    className="p-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 text-white font-semibold disabled:opacity-30 cursor-pointer active:scale-95 transition-transform shadow-md shrink-0"
                  >
                    <Send size={16} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
