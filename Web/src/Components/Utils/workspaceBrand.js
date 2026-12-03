// Workspace logo and colours. The workspace's creator / Admin uploads a logo (workspace menu → Logo and colours);
// the app shows it at the top of the rail and its colours become everyone's default theme ("Workspace colours"
// in Preferences → Look). Anyone who picks another theme keeps their own pick.
import { useSyncExternalStore } from 'react';
import { api } from '../Screen/Office/officeCommon';
import { getPrefs, applyFrameTheme, whiteContrast } from './Prefs/prefs';

const KEY = 'gbt_ws_brand';
const HEX = /^#[0-9a-f]{6}$/i;
const listeners = new Set();

const read = () => {
  try {
    const b = JSON.parse(localStorage.getItem(KEY) || 'null');
    return b && typeof b === 'object' ? { logo: b.logo || null, side: HEX.test(b.side) ? b.side : null, accent: HEX.test(b.accent) ? b.accent : null } : null;
  } catch { return null; }
};
let brand = read();

/** { logo, side, accent } of this workspace, or null when it has none. */
export const workspaceBrand = () => brand;
export const hasWorkspaceColors = () => !!(brand?.side && brand?.accent);

const reapplyTheme = () => { try { const p = getPrefs(); applyFrameTheme(p.frameTheme, p.customTheme); } catch { /* not ready */ } };

export function setWorkspaceBrand(b) {
  brand = b && (b.logo || b.accent) ? { logo: b.logo || null, side: HEX.test(b.side || '') ? b.side : null, accent: HEX.test(b.accent || '') ? b.accent : null } : null;
  try { if (brand) localStorage.setItem(KEY, JSON.stringify(brand)); else localStorage.removeItem(KEY); } catch { /* storage full */ }
  reapplyTheme();
  listeners.forEach((fn) => { try { fn(); } catch { /* listener failed */ } });
}

/** Ask the server for this workspace's logo and colours (signed-in only). */
export async function loadWorkspaceBrand() {
  try {
    if (!localStorage.getItem('token') || localStorage.getItem('IsLoggedIn') !== '1') return;
    const r = await api('getWorkspaceBrand', {});
    if (r?.error === 'False') setWorkspaceBrand(r.data);
  } catch { /* keep the last known */ }
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
/** React: the workspace brand, updating when it changes. */
export const useWorkspaceBrand = () => useSyncExternalStore(subscribe, workspaceBrand);

// ─── Pictures ───
const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('This picture could not be read')); i.src = src; });

/** A logo file as a small PNG data URL (longest side 256 px) so it stays light. */
export async function fileToLogo(file) {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file?.type || '')) throw new Error('Use a PNG, JPG, WebP or SVG picture');
  if (file.size > 5 * 1024 * 1024) throw new Error('The picture is larger than 5 MB');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, 256 / Math.max(img.naturalWidth || 256, img.naturalHeight || 256));
    const w = Math.max(1, Math.round((img.naturalWidth || 256) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 256) * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

const toHex = (r, g, b) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const mixBlack = (hex, t) => { const n = parseInt(hex.slice(1), 16); return toHex(((n >> 16) & 255) * (1 - t), ((n >> 8) & 255) * (1 - t), (n & 255) * (1 - t)); };
/** Darken a colour until white text on it is readable (contrast ≥ min). */
const readable = (hex, min) => { let c = hex; for (let i = 0; i < 12 && whiteContrast(c) < min; i++) c = mixBlack(c, 0.12); return c; };

/** The logo's main colour as the accent, and a deep shade of it for the sidebar. */
export async function colorsFromLogo(src) {
  const img = await loadImage(src);
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 64, 64);
  const px = g.getImageData(0, 0, 64, 64).data;
  const buckets = new Map();
  let dark = null;
  for (let i = 0; i < px.length; i += 4) {
    const [r, gr, b, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]];
    if (a < 128) continue;
    const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
    const light = (max + min) / 510, sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255) || 1);
    if (light > 0.93) continue; // white background
    if (sat < 0.18) { if (light < 0.35) dark = dark || [r, gr, b]; continue; } // greys and black
    const k = `${r >> 4},${gr >> 4},${b >> 4}`;
    const e = buckets.get(k) || { n: 0, w: 0, r: 0, g: 0, b: 0 };
    const w = 0.4 + sat; // colourful pixels count more
    e.n++; e.w += w; e.r += r * w; e.g += gr * w; e.b += b * w;
    buckets.set(k, e);
  }
  const top = [...buckets.values()].sort((a, b) => b.w - a.w)[0];
  let accent = top ? toHex(top.r / top.w, top.g / top.w, top.b / top.w) : dark ? toHex(...dark) : '#5a3bbd';
  accent = readable(accent, 3.2);
  const side = readable(mixBlack(accent, 0.45), 8);
  return { side, accent };
}
