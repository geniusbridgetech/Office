import React from 'react';
import Workspace3D from './Workspace3D';

/**
 * The live 3D office for the company website (no login): /#/LiveOffice
 * Put it on any website with:
 *   <iframe src="https://office.geniusbridgetech.com/#/LiveOffice" style="width:100%;height:600px;border:0;border-radius:16px" loading="lazy" title="GeniusBridgeTech live office"></iframe>
 * View only: names and who is working come from the public feed; nothing opens, no private details.
 */
export default function LiveOffice() {
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: '#1c2331' }}>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <Workspace3D publicView />
      </div>
      {/* who this is, and that it is live */}
      <a href="https://geniusbridgetech.com" target="_blank" rel="noopener noreferrer"
        style={{ position: 'absolute', left: 12, bottom: 12, zIndex: 40, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderRadius: 999, background: 'rgba(20,18,32,0.82)', color: '#fff', font: '600 13px/1.2 system-ui, sans-serif', textDecoration: 'none', backdropFilter: 'blur(6px)', boxShadow: '0 4px 14px rgba(0,0,0,0.25)' }}>
        <span style={{ width: 9, height: 9, borderRadius: 5, background: '#ff4d4f', boxShadow: '0 0 0 3px rgba(255,77,79,0.25)', animation: 'liveDot 1.4s ease-in-out infinite' }} />
        LIVE from the GeniusBridgeTech office
      </a>
      <style>{'@keyframes liveDot { 0%,100% { opacity: 1 } 50% { opacity: .35 } }'}</style>
    </div>
  );
}
