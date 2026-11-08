import React, { useEffect } from "react";

export default function BackGroundLoad({ config }) {
  useEffect(() => {
    // Background worker for sound preloading, theme synchronization or cached metadata
    if (!config) return;
  }, [config]);

  return null;
}
