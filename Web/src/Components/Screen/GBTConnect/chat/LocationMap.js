import React from 'react';

/** A small, clean map (OpenStreetMap tiles) with a pin in the middle. No buttons or scroll inside the chat. */
export default function LocationMap({ lat, lng, zoom = 15, height = 144, live = false }) {
  const n = 2 ** zoom;
  const xf = ((lng + 180) / 360) * n;
  const latR = (lat * Math.PI) / 180;
  const yf = ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n;
  const tx = Math.floor(xf);
  const ty = Math.floor(yf);
  // Position of the point inside the 3×3 block of tiles around it (pixels)
  const px = (xf - tx + 1) * 256;
  const py = (yf - ty + 1) * 256;
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) tiles.push([dx, dy]);
  return (
    <div className="relative w-full overflow-hidden bg-slate-200 dark:bg-slate-700" style={{ height }} aria-label={`Map at ${lat.toFixed(4)}, ${lng.toFixed(4)}`} role="img">
      <div className="absolute" style={{ width: 768, height: 768, left: `calc(50% - ${px}px)`, top: height / 2 - py }}>
        {tiles.map(([dx, dy]) => (
          <img key={`${dx},${dy}`} alt="" draggable="false" loading="lazy" className="absolute w-64 h-64 max-w-none select-none"
            style={{ left: (dx + 1) * 256, top: (dy + 1) * 256 }}
            src={`https://tile.openstreetmap.org/${zoom}/${((tx + dx) % n + n) % n}/${ty + dy}.png`} />
        ))}
      </div>
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full" aria-hidden="true">
        {live && <span className="absolute left-1/2 top-full -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-emerald-500/30 animate-ping motion-reduce:animate-none" />}
        <svg width="28" height="36" viewBox="0 0 28 36"><path d="M14 0C6.3 0 0 6.1 0 13.7 0 24 14 36 14 36s14-12 14-22.3C28 6.1 21.7 0 14 0z" fill="#16a34a" /><circle cx="14" cy="13.5" r="5.5" fill="#fff" /></svg>
      </span>
      <span className="absolute right-1 bottom-0.5 text-[9px] text-slate-600 bg-white/70 px-1 rounded-sm">© OpenStreetMap</span>
    </div>
  );
}
