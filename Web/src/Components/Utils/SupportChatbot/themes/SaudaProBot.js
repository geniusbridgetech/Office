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
  Sparkles,
  Maximize2,
  Minimize2,
  GraduationCap
} from "lucide-react";

export default function SaudaProBot({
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
  const primaryColor = "#435abd";

  return (
    <>
      {/* ─── SAUDAPRO GLASS TRIGGER BUTTON ─── */}
      <div className="fixed bottom-32 right-4 sm:bottom-6 sm:right-6 z-[9999] select-none font-sans pointer-events-none">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={`pointer-events-auto relative group px-3 py-2 sm:px-4 sm:py-2.5 rounded-full ${isDark
              ? "bg-[#101726]/95 border-[#435abd]/50 text-white shadow-[0_8px_25px_rgba(67,90,189,0.35)]"
              : "bg-white/95 border-[#435abd]/40 text-slate-900 shadow-xl shadow-[#435abd]/20"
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
              <div className="relative flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-tr from-[#435abd] to-indigo-400 text-white shadow-md shrink-0">
                <Bot size={15} />
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#101726]" />
              </div>
              <div className="flex flex-col text-left leading-tight pr-1">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-[11px] sm:text-xs tracking-tight text-[var(--text)]">
                    {isGodUser ? "God Error Desk" : "AI Support"}
                  </span>
                  <Sparkles size={11} className="text-amber-400" />
                </div>
                <span className="text-[8px] text-[var(--textSecondary)] font-medium">Online Bot</span>
              </div>
            </div>
          )}

          {openCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-semibold text-white shadow-md ring-2 ring-[#435abd] animate-pulse">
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

      {/* ─── SAUDAPRO MODAL (DARK & LIGHT) ─── */}
      {isOpen && (
        <div
          className={`fixed z-[99999] font-sans ${isExpanded
              ? "inset-2 sm:inset-6"
              : "inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-20 sm:right-6 w-full sm:w-[470px] h-[88dvh] sm:h-[640px] max-h-[92dvh] sm:max-h-[85vh] rounded-t-3xl sm:rounded-3xl"
            } ${isDark
              ? "bg-[#0F1626] border-t sm:border border-[#232F47] text-slate-100 shadow-[0_20px_60px_rgba(0,0,0,0.8)]"
              : "bg-[#F3F6FC] border-t sm:border border-indigo-200 text-slate-900 shadow-2xl"
            } flex flex-col overflow-hidden overscroll-contain transition-all duration-200`}
        >
          {/* HEADER */}
          <div
            className={`p-3 sm:p-3.5 border-b ${isDark ? "border-[#232F47] bg-[#141D30]" : "border-slate-200 bg-white shadow-sm"
              } flex items-center justify-between shrink-0`}
          >
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div
                className="p-1.5 sm:p-2 rounded-2xl text-white shadow-md flex items-center justify-center"
                style={{ backgroundColor: primaryColor }}
              >
                {isGodUser ? <ShieldCheck size={18} /> : <GraduationCap size={18} />}
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <h2
                    className={`text-xs font-semibold tracking-tight ${isDark ? "text-white" : "text-slate-900"
                      } truncate`}
                  >
                    {isGodUser ? "God Incident Hub" : "SaudaPro AI Assistant"}
                  </h2>
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                  </span>
                </div>
                <p className={`text-[10px] ${isDark ? "text-slate-400" : "text-slate-500"} truncate`}>
                  {isGodUser
                    ? `Live error tickets (${tickets.length})`
                    : "Virtual trading support & error reporting"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={loadTickets}
                className={`p-1.5 rounded-xl ${isDark ? "text-slate-400 hover:bg-white/10 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  } transition-all cursor-pointer`}
                title="Refresh Tickets"
              >
                <RefreshCw size={14} className={isLoading ? "animate-spin text-blue-500" : ""} />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                className={`hidden sm:inline-flex p-1.5 rounded-xl ${isDark ? "text-slate-400 hover:bg-white/10 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  } transition-all cursor-pointer`}
                title={isExpanded ? "Minimize" : "Maximize"}
              >
                {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className={`p-1.5 rounded-xl ${isDark ? "text-slate-400 hover:bg-rose-500/20 hover:text-rose-400" : "text-slate-500 hover:bg-rose-100 hover:text-rose-600"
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
              className={`flex-1 flex flex-col min-h-0 ${isDark ? "bg-[#0F1626]" : "bg-[#F3F6FC]"
                } overflow-hidden`}
            >
              {/* TOP STATS */}
              <div
                className={`p-2.5 ${isDark ? "bg-[#131B2D] border-[#232F47]" : "bg-white border-slate-200 shadow-sm"
                  } border-b grid grid-cols-4 gap-1.5 text-center text-xs shrink-0`}
              >
                <div
                  className={`p-1.5 rounded-xl ${isDark ? "bg-[#172136] border-[#2B3B59]" : "bg-slate-50 border-slate-200"
                    } border`}
                >
                  <span
                    className={`text-[9px] uppercase font-semibold ${isDark ? "text-slate-400" : "text-slate-500"
                      } block`}
                  >
                    Total
                  </span>
                  <span
                    className={`font-semibold text-sm ${isDark ? "text-white" : "text-slate-900"
                      }`}
                  >
                    {tickets.length}
                  </span>
                </div>
                <div className="p-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500">
                  <span className="text-[9px] uppercase font-semibold block">Open</span>
                  <span className="font-semibold text-sm">{tickets.filter((t) => t.status === "Open").length}</span>
                </div>
                <div className="p-1.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-500">
                  <span className="text-[9px] uppercase font-semibold block">Review</span>
                  <span className="font-semibold text-sm">{tickets.filter((t) => t.status === "In Progress").length}</span>
                </div>
                <div className="p-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500">
                  <span className="text-[9px] uppercase font-semibold block">Resolved</span>
                  <span className="font-semibold text-sm">{tickets.filter((t) => t.status === "Resolved").length}</span>
                </div>
              </div>

              {/* SEARCH & FILTERS */}
              <div
                className={`p-2 ${isDark ? "bg-[#141D30] border-[#232F47]" : "bg-white border-slate-200"
                  } border-b flex items-center gap-1.5 shrink-0 flex-wrap`}
              >
                <div className="flex-1 min-w-[130px] relative">
                  <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search member, ticket, error..."
                    className={`w-full pl-8 pr-3 py-1.5 ${isDark
                        ? "bg-[#0F1626] border-[#243147] text-white placeholder:text-slate-500"
                        : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400"
                      } border rounded-xl text-xs outline-none focus:border-[#435abd]`}
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`px-2.5 py-1.5 ${isDark
                      ? "bg-[#0F1626] border-[#243147] text-slate-200"
                      : "bg-slate-50 border-slate-200 text-slate-800"
                    } border rounded-xl text-xs font-semibold outline-none cursor-pointer`}
                >
                  <option value="all">All Statuses</option>
                  <option value="open">Open 🔴</option>
                  <option value="in progress">In Progress 🔵</option>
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
                    className={`flex flex-col items-center justify-center h-48 ${isDark ? "text-slate-400" : "text-slate-500"
                      } text-center p-4`}
                  >
                    <CheckCircle2 size={36} className="text-emerald-500 mb-2 opacity-60" />
                    <p className="text-xs font-semibold">No Pending Issues</p>
                    <p className="text-[10px] text-slate-400">All member support inquiries are currently resolved.</p>
                  </div>
                ) : (
                  godFilteredTickets.map((t) => {
                    const badge = USER_TYPES[t.user_type] || USER_TYPES[6];
                    return (
                      <div
                        key={t.id || t.ticket_id}
                        className={`p-3 rounded-2xl ${isDark
                            ? "bg-[#141D30] border-[#243147] text-slate-100"
                            : "bg-white border-slate-200 text-slate-900 shadow-sm"
                          } border hover:border-[#435abd]/70 transition-all space-y-2`}
                      >
                        <div
                          className={`flex items-center justify-between gap-2 border-b ${isDark ? "border-white/5" : "border-slate-100"
                            } pb-1.5 flex-wrap`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-semibold text-xs ${isDark ? "text-white" : "text-slate-900"
                                } truncate`}
                            >
                              {t.username}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded-lg text-[8px] font-semibold border ${badge.color}`}>
                              {t.user_type_name || badge.label}
                            </span>
                            <span
                              className={`text-[9px] font-semibold ${isDark ? "text-slate-400" : "text-slate-500"
                                }`}
                            >
                              #{t.ticket_id || t.id}
                            </span>
                          </div>

                          <select
                            value={t.status || "Open"}
                            onChange={(e) => handleGodUpdateTicket(t, e.target.value, t.reply)}
                            className={`px-2 py-0.5 rounded-lg text-[9px] font-semibold uppercase border cursor-pointer ${t.status === "Resolved"
                                ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                                : t.status === "In Progress"
                                  ? "bg-blue-500/15 text-blue-500 border-blue-500/30"
                                  : "bg-rose-500/15 text-rose-500 border-rose-500/30"
                              }`}
                          >
                            <option value="Open">Open 🔴</option>
                            <option value="In Progress">In Progress 🔵</option>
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
                              className={`max-h-40 rounded-xl border ${isDark ? "border-[#243147] bg-black/40" : "border-slate-200 bg-slate-100"
                                } object-contain`}
                              loading="lazy"
                            />
                          </div>
                        )}

                        <div
                          className={`pt-2 border-t ${isDark ? "border-white/5" : "border-slate-100"
                            } flex flex-col gap-1.5`}
                        >
                          {t.reply && (
                            <div
                              className={`p-2 rounded-xl border ${isDark
                                  ? "bg-indigo-500/10 border-indigo-500/20"
                                  : "bg-indigo-50 border-indigo-200"
                                } text-[11px]`}
                            >
                              <span
                                className={`font-semibold text-[9px] uppercase ${isDark ? "text-indigo-300" : "text-indigo-700"
                                  } block mb-0.5`}
                              >
                                Official Support Reply:
                              </span>
                              <p className={isDark ? "text-slate-100" : "text-slate-900"}>{t.reply}</p>
                            </div>
                          )}

                          {selectedTicketForGod?.id === t.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={godReplyText}
                                onChange={(e) => setGodReplyText(e.target.value)}
                                placeholder="Type answer..."
                                className={`flex-1 px-3 py-1.5 ${isDark
                                    ? "bg-[#0F1626] border-[#243147] text-white"
                                    : "bg-slate-50 border-slate-300 text-slate-900"
                                  } border rounded-xl text-xs outline-none focus:border-[#435abd]`}
                              />
                              <button
                                type="button"
                                onClick={() => handleGodUpdateTicket(t, t.status, godReplyText)}
                                className="px-3 py-1.5 rounded-xl bg-[#435abd] text-white text-xs font-semibold hover:bg-blue-600 cursor-pointer"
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
                              className="self-start text-[10px] font-semibold text-indigo-500 hover:underline cursor-pointer"
                            >
                              {t.reply ? "Edit Reply" : "+ Add Support Response"}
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
            /* TRADER CHAT STREAM */
            <div
              className={`flex-1 flex flex-col min-h-0 ${isDark ? "bg-[#0F1626]" : "bg-[#F3F6FC]"
                } overflow-hidden`}
            >
              <div
                className="flex-1 overflow-y-auto p-3 space-y-2.5 touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {/* WELCOME BANNER */}
                <div
                  className={`p-3 rounded-2xl border ${isDark
                      ? "bg-[#141D30] border-[#232F47] text-slate-300"
                      : "bg-white border-slate-200 text-slate-800 shadow-sm"
                    } space-y-1.5`}
                >
                  <div className="flex items-center gap-2 text-indigo-500">
                    <Sparkles size={15} />
                    <span
                      className={`font-semibold text-xs tracking-tight ${isDark ? "text-white" : "text-slate-900"
                        }`}
                    >
                      Hello {currentUsername}!
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Need help with paper trading, order placement, or reporting a bug? Send your message or attach a screenshot below for fast assistance.
                  </p>

                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    {[
                      "⚠️ Report Issue",
                      "⚡ Speed & Latency",
                      "📉 Paper Order Help",
                      "💳 Wallet & Demo Funds",
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => handleSendTicket(chip)}
                        className={`px-2.5 py-1.5 rounded-xl border ${isDark
                            ? "bg-[#0F1626] border-[#232F47] text-slate-200 hover:border-[#435abd]"
                            : "bg-slate-50 border-slate-200 text-slate-800 hover:border-[#435abd]"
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
                      <div className="max-w-[90%] sm:max-w-[85%] p-2.5 sm:p-3 rounded-2xl bg-[#435abd] text-white shadow-md text-xs space-y-1 border border-indigo-400/20">
                        <div className="flex items-center justify-between gap-2 border-b border-white/20 pb-1">
                          <span className="text-[9px] font-semibold uppercase opacity-90">
                            Ticket #{t.ticket_id || t.id}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase ${t.status === "Resolved"
                                ? "bg-emerald-500 text-white"
                                : t.status === "In Progress"
                                  ? "bg-amber-400 text-black"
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
                      <div className="p-1.5 rounded-xl bg-indigo-600 text-white shrink-0">
                        <Bot size={13} />
                      </div>
                      <div
                        className={`max-w-[90%] sm:max-w-[85%] p-2.5 sm:p-3 rounded-2xl border ${isDark
                            ? "bg-[#141D30] border-[#232F47] text-slate-100"
                            : "bg-white border-slate-200 text-slate-900 shadow-sm"
                          } text-xs space-y-1`}
                      >
                        <span className="font-semibold text-[10px] uppercase text-indigo-500 block">
                          SaudaPro AI Desk:
                        </span>
                        {t.reply ? (
                          <p className="font-semibold text-emerald-500">{t.reply}</p>
                        ) : (
                          <p className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                            We received ticket{" "}
                            <strong className={isDark ? "text-white" : "text-slate-900"}>
                              #{t.ticket_id || t.id}
                            </strong>
                            . Status is{" "}
                            <strong className="text-amber-500">{t.status || "Open"}</strong>. We are on it.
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
                className={`p-2.5 sm:p-3 border-t ${isDark ? "bg-[#141D30] border-[#232F47]" : "bg-white border-slate-200"
                  } shrink-0 space-y-2`}
              >
                {selectedImage && (
                  <div className="relative inline-block">
                    <img
                      src={selectedImage}
                      alt="Preview"
                      className="h-12 rounded-xl border border-[#243147] object-cover"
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
                    htmlFor="sauda-screenshot-upload"
                    className={`p-2 rounded-xl border ${isDark
                        ? "bg-[#0F1626] border-[#243147] text-slate-400 hover:text-white"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900"
                      } cursor-pointer shrink-0`}
                    title="Attach Screenshot"
                  >
                    <ImageIcon size={16} />
                    <input
                      id="sauda-screenshot-upload"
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
                    placeholder="Describe question or issue..."
                    className={`flex-1 min-w-0 px-3 py-2 border ${isDark
                        ? "bg-[#0F1626] border-[#243147] text-white placeholder:text-slate-500"
                        : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400"
                      } rounded-xl text-xs outline-none focus:border-[#435abd]`}
                  />

                  <button
                    type="button"
                    onClick={() => handleSendTicket()}
                    disabled={!inputMessage.trim() && !selectedImage}
                    className="p-2 rounded-xl text-white font-semibold disabled:opacity-30 cursor-pointer active:scale-95 transition-transform shadow-md shrink-0"
                    style={{ backgroundColor: primaryColor }}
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
