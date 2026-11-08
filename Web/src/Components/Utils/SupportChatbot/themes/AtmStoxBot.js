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
  Lock,
  Sparkles
} from "lucide-react";

export default function AtmStoxBot({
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
      {/* ─── ATMSTOX INSTITUTIONAL TRIGGER BUTTON ─── */}
      <div className="fixed bottom-32 right-4 sm:bottom-6 sm:right-6 z-[9999] select-none font-sans pointer-events-none">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={`pointer-events-auto relative group px-3 py-2 sm:px-4 sm:py-2.5 rounded-full ${isDark
              ? "bg-gradient-to-r from-slate-900 via-[#0D182E] to-blue-950 text-white border-blue-500/50 shadow-[0_8px_25px_rgba(27,91,189,0.35)]"
              : "bg-white text-slate-900 shadow-xl shadow-blue-500/20 border-blue-400/40"
            } backdrop-blur-md hover:scale-105 transition-all duration-200 active:scale-95 flex items-center gap-2 border cursor-pointer ring-1 ring-white/10`}
          aria-label="Open AI Support Chatbot"
        >
          {isOpen ? (
            <div className="flex items-center gap-1.5 px-1 py-0.5">
              <X size={18} className={isDark ? "text-slate-200" : "text-slate-900"} />
              <span className="font-semibold text-[11px] sm:text-xs">Close</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="relative flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 text-white shadow-md shrink-0">
                <Bot size={15} />
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#0D182E]" />
              </div>
              <div className="flex flex-col text-left leading-tight pr-1">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-[11px] sm:text-xs tracking-tight text-[var(--text)]">
                    {isGodUser ? "Vault Audit Desk" : "AI Support"}
                  </span>
                  <Sparkles size={11} className="text-cyan-400" />
                </div>
                <span className="text-[8px] text-[var(--textSecondary)] font-medium">Online Bot</span>
              </div>
            </div>
          )}

          {openCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-rose-600 text-[10px] font-semibold text-white shadow-md ring-1 ring-blue-400 animate-pulse">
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

      {/* ─── ATMSTOX INSTITUTIONAL MODAL (DARK & LIGHT) ─── */}
      {isOpen && (
        <div
          className={`fixed z-[99999] font-sans ${isExpanded
              ? "inset-2 sm:inset-6"
              : "inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-20 sm:right-6 w-full sm:w-[470px] h-[88dvh] sm:h-[640px] max-h-[92dvh] sm:max-h-[85vh] rounded-t-2xl sm:rounded-2xl"
            } ${isDark
              ? "bg-[#0A0F1D] border-t sm:border border-slate-700/80 text-slate-200 shadow-[0_25px_60px_rgba(0,0,0,0.8)]"
              : "bg-[#F1F5F9] border-t sm:border border-slate-300 text-slate-900 shadow-2xl"
            } flex flex-col overflow-hidden overscroll-contain transition-all duration-200`}
        >
          {/* INSTITUTIONAL HEADER */}
          <div
            className={`p-3 sm:p-3.5 border-b ${isDark ? "border-slate-800 bg-[#0F172A]" : "border-slate-200 bg-white shadow-sm"
              } flex items-center justify-between shrink-0`}
          >
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div
                className={`p-1.5 sm:p-2 rounded-xl ${isDark
                    ? "bg-blue-600/20 border border-blue-500/40 text-blue-400"
                    : "bg-blue-50 border border-blue-200 text-blue-600"
                  } shadow-sm`}
              >
                <Lock size={17} />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <h2
                    className={`text-xs font-semibold uppercase tracking-wider ${isDark ? "text-slate-100" : "text-slate-900"
                      } truncate`}
                  >
                    {isGodUser ? "AtmStox Vault" : "AtmStox Institutional Desk"}
                  </h2>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-blue-500/20 border border-blue-500/40 text-blue-500 font-mono">
                    256-BIT SSL
                  </span>
                </div>
                <p className={`text-[10px] ${isDark ? "text-slate-400" : "text-slate-500"} truncate`}>
                  {isGodUser
                    ? `Enterprise Telemetry (${tickets.length} records)`
                    : "Encrypted institutional support & assistance"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={loadTickets}
                className={`p-1.5 rounded-lg ${isDark
                    ? "text-slate-400 hover:bg-slate-800 hover:text-white"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  } transition-all cursor-pointer`}
                title="Sync Audit Records"
              >
                <RefreshCw size={14} className={isLoading ? "animate-spin text-blue-500" : ""} />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                className={`hidden sm:inline-flex p-1.5 rounded-lg ${isDark
                    ? "text-slate-400 hover:bg-slate-800 hover:text-white"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  } transition-all cursor-pointer`}
                title={isExpanded ? "Minimize" : "Maximize"}
              >
                {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className={`p-1.5 rounded-lg ${isDark
                    ? "text-slate-400 hover:bg-rose-900/30 hover:text-rose-400"
                    : "text-slate-500 hover:bg-rose-100 hover:text-rose-600"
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
              className={`flex-1 flex flex-col min-h-0 ${isDark ? "bg-[#0A0F1D]" : "bg-[#F1F5F9]"
                } overflow-hidden`}
            >
              {/* STATS STRIP */}
              <div
                className={`p-2.5 ${isDark ? "bg-[#0D1527] border-slate-800" : "bg-white border-slate-200 shadow-sm"
                  } border-b grid grid-cols-4 gap-1.5 text-center text-xs shrink-0`}
              >
                <div
                  className={`p-1.5 rounded-lg ${isDark ? "bg-[#080E1C] border-slate-800" : "bg-slate-50 border-slate-200"
                    } border`}
                >
                  <span
                    className={`text-[9px] uppercase font-semibold ${isDark ? "text-slate-400" : "text-slate-500"
                      } block`}
                  >
                    Audited
                  </span>
                  <span
                    className={`font-semibold text-sm ${isDark ? "text-slate-100" : "text-slate-900"
                      }`}
                  >
                    {tickets.length}
                  </span>
                </div>
                <div className="p-1.5 rounded-lg bg-rose-950/30 border border-rose-500/30 text-rose-500">
                  <span className="text-[9px] uppercase font-semibold block">Critical</span>
                  <span className="font-semibold text-sm">{tickets.filter((t) => t.status === "Open").length}</span>
                </div>
                <div className="p-1.5 rounded-lg bg-blue-950/30 border border-blue-500/30 text-blue-500">
                  <span className="text-[9px] uppercase font-semibold block">Assigned</span>
                  <span className="font-semibold text-sm">{tickets.filter((t) => t.status === "In Progress").length}</span>
                </div>
                <div className="p-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-emerald-500">
                  <span className="text-[9px] uppercase font-semibold block">Resolved</span>
                  <span className="font-semibold text-sm">{tickets.filter((t) => t.status === "Resolved").length}</span>
                </div>
              </div>

              {/* SEARCH & FILTERS */}
              <div
                className={`p-2 ${isDark ? "bg-[#0F172A] border-slate-800" : "bg-white border-slate-200"
                  } border-b flex items-center gap-1.5 shrink-0 flex-wrap`}
              >
                <div className="flex-1 min-w-[130px] relative">
                  <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search ID, Audit Code, Error..."
                    className={`w-full pl-8 pr-3 py-1.5 ${isDark
                        ? "bg-[#080E1C] border-slate-800 text-slate-100 placeholder:text-slate-600"
                        : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400"
                      } border rounded-lg text-xs outline-none focus:border-blue-500`}
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`px-2.5 py-1.5 ${isDark
                      ? "bg-[#080E1C] border-slate-800 text-slate-300"
                      : "bg-slate-50 border-slate-200 text-slate-800"
                    } border rounded-lg text-xs font-semibold outline-none cursor-pointer uppercase`}
                >
                  <option value="all">All Statuses</option>
                  <option value="open">Critical 🔴</option>
                  <option value="in progress">In Process 🔵</option>
                  <option value="resolved">Certified 🟢</option>
                </select>
              </div>

              {/* TICKETS LIST */}
              <div
                className="flex-1 overflow-y-auto p-3 space-y-2.5 touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {godFilteredTickets.length === 0 ? (
                  <div
                    className={`flex flex-col items-center justify-center h-48 ${isDark ? "text-slate-500" : "text-slate-400"
                      } text-center p-4`}
                  >
                    <CheckCircle2 size={36} className="text-blue-500 mb-2 opacity-60" />
                    <p className="text-xs font-semibold uppercase tracking-wider">All Clear</p>
                    <p className="text-[10px] opacity-75">No unresolved system discrepancies reported.</p>
                  </div>
                ) : (
                  godFilteredTickets.map((t) => {
                    const badge = USER_TYPES[t.user_type] || USER_TYPES[6];
                    return (
                      <div
                        key={t.id || t.ticket_id}
                        className={`p-3 rounded-xl ${isDark
                            ? "bg-[#0D1527] border-slate-800 text-slate-200"
                            : "bg-white border-slate-200 text-slate-900 shadow-sm"
                          } border hover:border-blue-500/60 transition-all space-y-2`}
                      >
                        <div
                          className={`flex items-center justify-between gap-2 border-b ${isDark ? "border-slate-800" : "border-slate-100"
                            } pb-1.5 flex-wrap`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-semibold text-xs ${isDark ? "text-slate-200" : "text-slate-900"
                                } uppercase truncate`}
                            >
                              {t.username}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[8px] font-semibold border ${badge.color}`}>
                              {t.user_type_name || badge.label}
                            </span>
                            <span className="text-[9px] font-mono opacity-70">
                              REF: #{t.ticket_id || t.id}
                            </span>
                          </div>

                          <select
                            value={t.status || "Open"}
                            onChange={(e) => handleGodUpdateTicket(t, e.target.value, t.reply)}
                            className={`px-2 py-0.5 rounded text-[9px] font-semibold uppercase border cursor-pointer ${t.status === "Resolved"
                                ? "bg-emerald-950/50 text-emerald-400 border-emerald-600"
                                : t.status === "In Progress"
                                  ? "bg-blue-950/50 text-blue-400 border-blue-600"
                                  : "bg-rose-950/50 text-rose-400 border-rose-600"
                              }`}
                          >
                            <option value="Open">Critical 🔴</option>
                            <option value="In Progress">Assigned 🔵</option>
                            <option value="Resolved">Certified 🟢</option>
                          </select>
                        </div>

                        <p className="text-xs leading-relaxed whitespace-pre-wrap font-sans">
                          {t.error_message}
                        </p>

                        {t.screenshot && (
                          <div className="mt-1">
                            <img
                              src={t.screenshot}
                              alt="Audit Artifact"
                              className={`max-h-40 rounded-lg border ${isDark ? "border-slate-800 bg-black/60" : "border-slate-200 bg-slate-100"
                                } object-contain`}
                              loading="lazy"
                            />
                          </div>
                        )}

                        <div
                          className={`pt-2 border-t ${isDark ? "border-slate-800" : "border-slate-100"
                            } flex flex-col gap-1.5`}
                        >
                          {t.reply && (
                            <div
                              className={`p-2 rounded-lg border ${isDark
                                  ? "bg-blue-950/40 border-blue-800/50 text-slate-200"
                                  : "bg-blue-50 border-blue-200 text-slate-900"
                                } text-[11px]`}
                            >
                              <span className="font-semibold text-[9px] uppercase text-blue-500 block mb-0.5 font-mono">
                                Officer Directive:
                              </span>
                              <p className="font-medium">{t.reply}</p>
                            </div>
                          )}

                          {selectedTicketForGod?.id === t.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={godReplyText}
                                onChange={(e) => setGodReplyText(e.target.value)}
                                placeholder="Issue directive..."
                                className={`flex-1 px-3 py-1.5 ${isDark
                                    ? "bg-[#080E1C] border-slate-800 text-slate-200"
                                    : "bg-slate-50 border-slate-300 text-slate-900"
                                  } border rounded-lg text-xs outline-none focus:border-blue-500`}
                              />
                              <button
                                type="button"
                                onClick={() => handleGodUpdateTicket(t, t.status, godReplyText)}
                                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 cursor-pointer uppercase"
                              >
                                Submit
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTicketForGod(t);
                                setGodReplyText(t.reply || "");
                              }}
                              className="self-start text-[10px] font-semibold text-blue-500 hover:underline cursor-pointer uppercase font-mono"
                            >
                              {t.reply ? "Modify Directive" : "+ Add Directive"}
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
            /* TRADER VAULT CHAT */
            <div
              className={`flex-1 flex flex-col min-h-0 ${isDark ? "bg-[#0A0F1D]" : "bg-[#F1F5F9]"
                } overflow-hidden`}
            >
              <div
                className="flex-1 overflow-y-auto p-3 space-y-2.5 touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {/* WELCOME CARD */}
                <div
                  className={`p-3 rounded-xl border ${isDark
                      ? "bg-[#0F172A] border-slate-800 text-slate-300"
                      : "bg-white border-slate-200 text-slate-800 shadow-sm"
                    } space-y-1.5`}
                >
                  <div className="flex items-center gap-2 text-blue-500">
                    <ShieldCheck size={16} />
                    <span
                      className={`font-semibold text-xs uppercase tracking-wider ${isDark ? "text-slate-100" : "text-slate-900"
                        }`}
                    >
                      Terminal Desk: {currentUsername}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed opacity-80">
                    Official channel for margin inquiries, trade execution errors, or terminal anomalies. Provide full incident details below for review.
                  </p>

                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    {[
                      "⚠️ Terminal Anomaly",
                      "⚡ Latency & Delay",
                      "📉 Margin / Position Query",
                      "💳 Settlement Inquiries",
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => handleSendTicket(chip)}
                        className={`px-2 py-1.5 rounded-lg border ${isDark
                            ? "bg-[#080E1C] border-slate-800 text-slate-300 hover:border-blue-500"
                            : "bg-slate-50 border-slate-200 text-slate-800 hover:border-blue-500"
                          } text-[10px] font-semibold text-left transition-colors cursor-pointer`}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>

                {/* USER TICKETS STREAM */}
                {userTickets.map((t) => (
                  <div key={t.id || t.ticket_id} className="space-y-1.5">
                    <div className="flex flex-col items-end">
                      <div className="max-w-[90%] sm:max-w-[85%] p-2.5 sm:p-3 rounded-xl bg-[#1D4ED8] text-white shadow-md text-xs space-y-1 border border-blue-400/30">
                        <div className="flex items-center justify-between gap-2 border-b border-white/20 pb-1">
                          <span className="text-[9px] font-mono uppercase font-semibold text-blue-200">
                            AUDIT #{t.ticket_id || t.id}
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
                        <p className="leading-relaxed whitespace-pre-wrap font-sans">{t.error_message}</p>
                        {t.screenshot && (
                          <img
                            src={t.screenshot}
                            alt="Screenshot"
                            className="max-h-32 rounded-lg border border-white/30 object-contain bg-black/40"
                            loading="lazy"
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <div className="p-1.5 rounded-lg bg-blue-600 text-white shrink-0">
                        <Bot size={13} />
                      </div>
                      <div
                        className={`max-w-[90%] sm:max-w-[85%] p-2.5 sm:p-3 rounded-xl border ${isDark
                            ? "bg-[#0F172A] border-slate-800 text-slate-200"
                            : "bg-white border-slate-200 text-slate-900 shadow-sm"
                          } text-xs space-y-1`}
                      >
                        <span className="font-semibold text-[10px] uppercase text-blue-500 block font-mono">
                          AtmStox Desk:
                        </span>
                        {t.reply ? (
                          <p className="font-semibold text-emerald-500">{t.reply}</p>
                        ) : (
                          <p className="text-[11px] opacity-80">
                            Discrepancy registered under <strong className="font-mono">#{t.ticket_id || t.id}</strong>. Status: <strong className="text-amber-500">{t.status || "Open"}</strong>. Review is active.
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
                className={`p-2.5 sm:p-3 border-t ${isDark ? "bg-[#0F172A] border-slate-800" : "bg-white border-slate-200"
                  } shrink-0 space-y-2`}
              >
                {selectedImage && (
                  <div className="relative inline-block">
                    <img
                      src={selectedImage}
                      alt="Preview"
                      className="h-12 rounded-lg border border-slate-700 object-cover"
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
                    htmlFor="atm-screenshot-upload"
                    className={`p-2 rounded-lg border ${isDark
                        ? "bg-[#080E1C] border-slate-800 text-slate-400 hover:text-slate-200"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900"
                      } cursor-pointer shrink-0`}
                    title="Attach Incident Artifact"
                  >
                    <ImageIcon size={16} />
                    <input
                      id="atm-screenshot-upload"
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
                    placeholder="Enter issue or order audit query..."
                    className={`flex-1 min-w-0 px-3 py-2 border ${isDark
                        ? "bg-[#080E1C] border-slate-800 text-slate-100 placeholder:text-slate-600"
                        : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400"
                      } rounded-lg text-xs outline-none focus:border-blue-500`}
                  />

                  <button
                    type="button"
                    onClick={() => handleSendTicket()}
                    disabled={!inputMessage.trim() && !selectedImage}
                    className="p-2 rounded-lg bg-blue-600 text-white font-semibold disabled:opacity-30 cursor-pointer active:scale-95 transition-transform shadow-md shrink-0"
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
