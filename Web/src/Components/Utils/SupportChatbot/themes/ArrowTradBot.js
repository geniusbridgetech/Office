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
  Terminal,
  Zap,
  Cpu,
  Sparkles
} from "lucide-react";

export default function ArrowTradBot({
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
      {/* ─── ARROWTRAD CYBER TRIGGER BUTTON ─── */}
      <div className="fixed bottom-32 right-4 sm:bottom-6 sm:right-6 z-[9999] select-none font-mono pointer-events-none">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          style={{
            borderColor: "var(--primary)",
            boxShadow: isDark ? "0 8px 25px rgba(0, 128, 0, 0.35)" : "0 8px 25px rgba(0, 128, 0, 0.2)"
          }}
          className={`pointer-events-auto relative group px-3 py-2 sm:px-4 sm:py-2.5 rounded-full ${isDark
              ? "bg-[#0B1E16]/95 text-white"
              : "bg-white text-slate-900 shadow-xl"
            } backdrop-blur-md hover:scale-105 transition-all duration-200 active:scale-95 flex items-center gap-2 border cursor-pointer ring-1 ring-white/10`}
          aria-label="Open AI Support Chatbot"
        >
          {isOpen ? (
            <div className="flex items-center gap-1.5 px-1 py-0.5">
              <X size={18} style={{ color: "var(--primary)" }} />
              <span className="font-semibold text-[11px] sm:text-xs">Close</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div
                className="relative flex items-center justify-center w-7 h-7 rounded-full text-white shadow-md shrink-0"
                style={{ backgroundColor: "var(--primary)" }}
              >
                <Bot size={15} />
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-black animate-ping" />
              </div>
              <div className="flex flex-col text-left leading-tight pr-1">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-[11px] sm:text-xs tracking-wider uppercase text-[var(--text)]">
                    {isGodUser ? "Cyber Ops Hub" : "AI Support"}
                  </span>
                  <Sparkles size={11} style={{ color: "var(--primary)" }} />
                </div>
                <span className="text-[8px] text-[var(--textSecondary)] font-medium">Online Bot</span>
              </div>
            </div>
          )}

          {openCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-rose-600 text-[10px] font-black text-white shadow-md ring-1 ring-[var(--primary)] animate-pulse">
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

      {/* ─── ARROWTRAD CYBERNETIC MODAL (DARK & LIGHT) ─── */}
      {isOpen && (
        <div
          style={{ borderColor: "var(--primary)" }}
          className={`fixed z-[99999] font-mono ${isExpanded
              ? "inset-2 sm:inset-6"
              : "inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-20 sm:right-6 w-full sm:w-[470px] h-[88dvh] sm:h-[640px] max-h-[92dvh] sm:max-h-[85vh] rounded-t-2xl sm:rounded-2xl"
            } ${isDark
              ? "bg-[#070D12] border-t sm:border-2 text-[var(--text)] shadow-[0_10px_50px_rgba(0,0,0,0.8)]"
              : "bg-white border-t sm:border-2 text-[var(--text)] shadow-2xl"
            } flex flex-col overflow-hidden overscroll-contain transition-all duration-200`}
        >
          {/* TOP HUD HEADER */}
          <div
            className={`p-3 sm:p-3.5 border-b border-[var(--border)] ${isDark ? "bg-[#0B151D]" : "bg-[var(--surface)]"
              } flex items-center justify-between shrink-0`}
          >
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div
                className="p-1.5 sm:p-2 rounded-xl border shadow-sm"
                style={{
                  backgroundColor: "rgba(var(--primary-rgb, 0, 128, 0), 0.15)",
                  borderColor: "var(--primary)",
                  color: "var(--primary)"
                }}
              >
                {isGodUser ? <ShieldCheck size={18} /> : <Terminal size={18} />}
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <h2
                    className="text-xs font-black uppercase tracking-wider truncate"
                    style={{ color: "var(--primary)" }}
                  >
                    {isGodUser ? "⚡ Arrow Incident Hub" : "ArrowTrad AI Sentinel"}
                  </h2>
                  <span className="flex h-2 w-2 relative">
                    <span
                      className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                      style={{ backgroundColor: "var(--primary)" }}
                    />
                    <span
                      className="relative inline-flex rounded-full h-2 w-2"
                      style={{ backgroundColor: "var(--primary)" }}
                    />
                  </span>
                </div>
                <p className="text-[10px] text-[var(--textSecondary)] truncate">
                  {isGodUser
                    ? `Live Telemetry Stream (${tickets.length} incidents)`
                    : "Real-time automated execution diagnostics"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={loadTickets}
                style={{ color: "var(--primary)" }}
                className="p-1.5 rounded-lg hover:bg-[var(--surface)] transition-all cursor-pointer"
                title="Sync Feed"
              >
                <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                style={{ color: "var(--primary)" }}
                className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-[var(--surface)] transition-all cursor-pointer"
                title={isExpanded ? "Minimize" : "Maximize"}
              >
                {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-[var(--textSecondary)] hover:bg-rose-500/20 hover:text-rose-400 transition-all cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* BODY: GOD USER vs REGULAR TRADER */}
          {isGodUser ? (
            <div
              className={`flex-1 flex flex-col min-h-0 ${isDark ? "bg-[#070D12]" : "bg-[var(--background)]"
                } overflow-hidden`}
            >
              {/* TELEMETRY STATS */}
              <div
                className={`p-2.5 ${isDark ? "bg-[#0B151D] border-[var(--border)]" : "bg-white border-[var(--border)]"
                  } border-b grid grid-cols-4 gap-1.5 text-center text-xs shrink-0`}
              >
                <div
                  className={`p-1.5 rounded-lg border ${isDark
                      ? "bg-[#050A0E] border-[var(--border)]"
                      : "bg-[var(--surface)] border-[var(--border)]"
                    }`}
                >
                  <span className="text-[9px] uppercase font-semibold text-[var(--textSecondary)] block">
                    Total
                  </span>
                  <span className="font-black text-sm text-[var(--text)]">
                    {tickets.length}
                  </span>
                </div>
                <div className="p-1.5 rounded-lg bg-rose-950/40 border border-rose-500/40 text-rose-400">
                  <span className="text-[9px] uppercase font-semibold block">Open</span>
                  <span className="font-black text-sm">{tickets.filter((t) => t.status === "Open").length}</span>
                </div>
                <div className="p-1.5 rounded-lg bg-cyan-950/40 border border-cyan-500/40 text-cyan-400">
                  <span className="text-[9px] uppercase font-semibold block">Active</span>
                  <span className="font-black text-sm">{tickets.filter((t) => t.status === "In Progress").length}</span>
                </div>
                <div
                  className="p-1.5 rounded-lg border"
                  style={{
                    backgroundColor: "rgba(var(--primary-rgb, 0, 128, 0), 0.15)",
                    borderColor: "var(--primary)",
                    color: "var(--primary)"
                  }}
                >
                  <span className="text-[9px] uppercase font-semibold block">Resolved</span>
                  <span className="font-black text-sm">{tickets.filter((t) => t.status === "Resolved").length}</span>
                </div>
              </div>

              {/* SEARCH & FILTERS */}
              <div
                className={`p-2 border-b border-[var(--border)] ${isDark ? "bg-[#091218]" : "bg-white"
                  } flex items-center gap-1.5 shrink-0 flex-wrap`}
              >
                <div className="flex-1 min-w-[130px] relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-2.5 text-[var(--textSecondary)]"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="QUERY INCIDENT / ID..."
                    className={`w-full pl-8 pr-3 py-1.5 ${isDark
                        ? "bg-[#050A0E] border-[var(--border)] text-[var(--text)] placeholder:text-[var(--textSecondary)]"
                        : "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] placeholder:text-[var(--textSecondary)]"
                      } border rounded-lg text-xs outline-none focus:border-[var(--primary)] uppercase font-mono`}
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`px-2 py-1.5 ${isDark
                      ? "bg-[#050A0E] border-[var(--border)] text-[var(--text)]"
                      : "bg-[var(--surface)] border-[var(--border)] text-[var(--text)]"
                    } border rounded-lg text-xs font-semibold outline-none cursor-pointer uppercase`}
                >
                  <option value="all">ALL</option>
                  <option value="open">OPEN 🔴</option>
                  <option value="in progress">ACTIVE 🔵</option>
                  <option value="resolved">FIXED 🟢</option>
                </select>
              </div>

              {/* INCIDENTS LIST */}
              <div
                className="flex-1 overflow-y-auto p-3 space-y-2.5 touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {godFilteredTickets.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-[var(--textSecondary)] text-center p-4">
                    <CheckCircle2 size={36} style={{ color: "var(--primary)" }} className="mb-2 opacity-60" />
                    <p className="text-xs font-semibold uppercase tracking-wider">Zero Pending Incidents</p>
                    <p className="text-[10px] opacity-75">All systems operating at optimal speeds.</p>
                  </div>
                ) : (
                  godFilteredTickets.map((t) => {
                    const badge = USER_TYPES[t.user_type] || USER_TYPES[6];
                    return (
                      <div
                        key={t.id || t.ticket_id}
                        className={`p-3 rounded-xl ${isDark
                            ? "bg-[#09141B] border-[var(--border)] text-[var(--text)]"
                            : "bg-white border-[var(--border)] text-[var(--text)] shadow-sm"
                          } border hover:border-[var(--primary)] transition-all space-y-2`}
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-1.5 flex-wrap">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-xs text-[var(--text)] uppercase truncate">
                              {t.username}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[8px] font-black border ${badge.color}`}>
                              {t.user_type_name || badge.label}
                            </span>
                            <span className="text-[9px] font-semibold text-[var(--textSecondary)]">
                              #{t.ticket_id || t.id}
                            </span>
                          </div>

                          <select
                            value={t.status || "Open"}
                            onChange={(e) => handleGodUpdateTicket(t, e.target.value, t.reply)}
                            className={`px-2 py-0.5 rounded text-[9px] font-semibold uppercase border cursor-pointer ${t.status === "Resolved"
                                ? "border-emerald-500 text-emerald-400 bg-emerald-500/20"
                                : t.status === "In Progress"
                                  ? "bg-cyan-500/20 text-cyan-400 border-cyan-500"
                                  : "bg-rose-500/20 text-rose-400 border-rose-500"
                              }`}
                          >
                            <option value="Open">OPEN 🔴</option>
                            <option value="In Progress">ACTIVE 🔵</option>
                            <option value="Resolved">FIXED 🟢</option>
                          </select>
                        </div>

                        <p className="text-xs leading-relaxed whitespace-pre-wrap">
                          {t.error_message}
                        </p>

                        {t.screenshot && (
                          <div className="mt-1">
                            <img
                              src={t.screenshot}
                              alt="Telemetry Snap"
                              className="max-h-40 rounded-lg border border-[var(--border)] bg-black/60 object-contain"
                              loading="lazy"
                            />
                          </div>
                        )}

                        <div className="pt-2 border-t border-[var(--border)] flex flex-col gap-1.5">
                          {t.reply && (
                            <div
                              className="p-2 rounded-lg border text-[11px]"
                              style={{
                                backgroundColor: "rgba(var(--primary-rgb, 0, 128, 0), 0.1)",
                                borderColor: "var(--primary)"
                              }}
                            >
                              <span
                                className="font-semibold text-[9px] uppercase block mb-0.5"
                                style={{ color: "var(--primary)" }}
                              >
                                Sentinel Admin Dispatch:
                              </span>
                              <p className="text-[var(--text)]">{t.reply}</p>
                            </div>
                          )}

                          {selectedTicketForGod?.id === t.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={godReplyText}
                                onChange={(e) => setGodReplyText(e.target.value)}
                                placeholder="Transmit reply..."
                                className="flex-1 px-3 py-1 bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] rounded-lg text-xs outline-none focus:border-[var(--primary)]"
                              />
                              <button
                                type="button"
                                onClick={() => handleGodUpdateTicket(t, t.status, godReplyText)}
                                style={{ backgroundColor: "var(--primary)" }}
                                className="px-3 py-1 rounded-lg text-white text-xs font-black hover:opacity-90 cursor-pointer uppercase shadow-sm"
                              >
                                Dispatch
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTicketForGod(t);
                                setGodReplyText(t.reply || "");
                              }}
                              style={{ color: "var(--primary)" }}
                              className="self-start text-[10px] font-semibold hover:underline cursor-pointer uppercase tracking-wider"
                            >
                              {t.reply ? "Modify Dispatch" : "+ Dispatch Reply"}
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
            /* TRADER SENTINEL CHAT STREAM */
            <div
              className={`flex-1 flex flex-col min-h-0 ${isDark ? "bg-[#070D12]" : "bg-[var(--background)]"
                } overflow-hidden`}
            >
              <div
                className="flex-1 overflow-y-auto p-3 space-y-2.5 touch-pan-y"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {/* WELCOME HUD BANNER */}
                <div
                  className={`p-3 rounded-xl border ${isDark
                      ? "bg-[#09151D] border-[var(--border)] text-[var(--text)]"
                      : "bg-white border-[var(--border)] text-[var(--text)] shadow-sm"
                    } space-y-1.5`}
                >
                  <div className="flex items-center gap-2" style={{ color: "var(--primary)" }}>
                    <Zap size={15} />
                    <span className="font-black text-xs uppercase tracking-wider">
                      Sentinel Active: {currentUsername}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--textSecondary)] leading-relaxed">
                    Experiencing slippage, lag, or execution errors? Send your incident description or screenshot below for immediate terminal priority dispatch.
                  </p>

                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    {[
                      "⚡ [EXEC] Execution Lag",
                      "⚠️ [CRASH] Interface Glitch",
                      "📉 [FEED] Chart Discrepancy",
                      "💳 [FUNDS] Deposit & Payout",
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => handleSendTicket(chip)}
                        className="px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--primary)] text-[10px] font-semibold text-left transition-colors cursor-pointer"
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
                      <div
                        style={{ backgroundColor: "var(--primary)" }}
                        className="max-w-[90%] sm:max-w-[85%] p-2.5 sm:p-3 rounded-xl text-white shadow-md text-xs space-y-1 border border-white/20"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-white/20 pb-1">
                          <span className="text-[9px] font-black uppercase text-white/90">
                            INCIDENT #{t.ticket_id || t.id}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${t.status === "Resolved"
                                ? "bg-white text-black"
                                : t.status === "In Progress"
                                  ? "bg-cyan-300 text-black"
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
                            className="max-h-32 rounded border border-white/30 object-contain bg-black/50"
                            loading="lazy"
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <div
                        style={{ backgroundColor: "var(--primary)" }}
                        className="p-1.5 rounded-lg text-white shrink-0 font-black shadow-sm"
                      >
                        <Bot size={13} />
                      </div>
                      <div
                        className={`max-w-[90%] sm:max-w-[85%] p-2.5 sm:p-3 rounded-xl border ${isDark
                            ? "bg-[#0B151D] border-[var(--border)] text-[var(--text)]"
                            : "bg-white border-[var(--border)] text-[var(--text)] shadow-sm"
                          } text-xs space-y-1`}
                      >
                        <span
                          className="font-black text-[10px] uppercase block"
                          style={{ color: "var(--primary)" }}
                        >
                          ArrowTrad Sentinel Feed:
                        </span>
                        {t.reply ? (
                          <p className="font-semibold text-[var(--text)]">
                            {t.reply}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[var(--textSecondary)]">
                            Incident logged as{" "}
                            <strong className="text-[var(--text)]">
                              #{t.ticket_id || t.id}
                            </strong>
                            . Priority:{" "}
                            <strong style={{ color: "var(--primary)" }}>{t.status || "Open"}</strong>. Monitoring active.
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
                className={`p-2.5 sm:p-3 border-t border-[var(--border)] ${isDark ? "bg-[#0B151D]" : "bg-white"
                  } shrink-0 space-y-2`}
              >
                {selectedImage && (
                  <div className="relative inline-block">
                    <img
                      src={selectedImage}
                      alt="Preview"
                      className="h-12 rounded-lg border border-[var(--border)] object-cover"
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
                    htmlFor="arrow-screenshot-upload"
                    className="p-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:text-[var(--text)] cursor-pointer shrink-0"
                    title="Upload Capture"
                  >
                    <ImageIcon size={16} />
                    <input
                      id="arrow-screenshot-upload"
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
                    placeholder="DESCRIBE INCIDENT / QUERY..."
                    className="flex-1 min-w-0 px-3 py-2 border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--textSecondary)] rounded-lg text-xs outline-none focus:border-[var(--primary)] font-mono"
                  />

                  <button
                    type="button"
                    onClick={() => handleSendTicket()}
                    disabled={!inputMessage.trim() && !selectedImage}
                    style={{ backgroundColor: "var(--primary)" }}
                    className="p-2 rounded-lg text-white font-black disabled:opacity-30 cursor-pointer active:scale-95 transition-transform shrink-0 shadow-md"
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
