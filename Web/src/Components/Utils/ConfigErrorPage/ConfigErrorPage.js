import React from "react";
import { RefreshCw, ServerOff } from "lucide-react";

export default function ConfigErrorPage({ error }) {
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";

  return (
    <div className="min-h-screen w-screen flex items-center justify-center bg-slate-950 text-white p-4 font-sans antialiased relative overflow-hidden">
      {/* Background Ambient Glows */}

      <div className="max-w-md w-full bg-slate-900/90 border border-slate-800 rounded-xl p-8 shadow-xl text-center relative z-10 space-y-6">
        {/* Error Visual Icon */}
        <div className="mx-auto w-16 h-16 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500 shadow-inner">
          <ServerOff size={32} />
        </div>

        {/* Title & Description */}
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Configuration Error
          </h1>
          <p className="text-sm text-slate-400 font-medium leading-relaxed">
            {error || "Unable to load site configuration (config.json)."}
          </p>
        </div>

        {/* Domain Badge Details */}
        <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3 text-xs text-slate-400 flex items-center justify-between font-mono">
          <span className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold">Domain</span>
          <span className="text-slate-200 font-semibold">{hostname || "Unknown"}</span>
        </div>

        {/* Retry Button */}
        <button
          onClick={() => window.location.reload()}
          className="w-full h-11 bg-red-600 hover:bg-red-500 text-white font-semibold text-sm rounded-xl transition-all duration-200 shadow-lg active:scale-[0.98] flex items-center justify-center gap-2 group"
        >
          <RefreshCw size={16} className=" transition-transform duration-500" />
          <span>Retry Loading</span>
        </button>
      </div>
    </div>
  );
}
