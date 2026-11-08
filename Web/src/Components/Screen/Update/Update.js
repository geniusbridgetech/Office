import React, { useState } from "react";

export default function Update() {
  const [updateAvailable] = useState(false);

  if (!updateAvailable) return null;

  return (
    <div className="bg-purple-600 text-white text-xs px-4 py-2 flex items-center justify-between z-50">
      <span>A new update is available for GeniusBridgeTech Platform.</span>
      <button
        onClick={() => window.location.reload()}
        className="px-2.5 py-1 bg-white text-purple-700 rounded-md font-bold text-[11px] hover:bg-purple-50 transition"
      >
        Update Now
      </button>
    </div>
  );
}
