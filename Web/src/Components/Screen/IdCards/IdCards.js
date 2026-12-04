import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IdCard, Search, Printer, Camera, Pencil, Loader2, ChevronLeft, ChevronRight, Trash2, Check, Plus, ZoomIn, ZoomOut } from 'lucide-react';
import { api, Modal, Btn, cx } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import ShareButton from '../../Utils/ShareButton';
import { nodeToCanvas, canvasToBlob, stackCanvases } from '../../Utils/nodeImage';
import { teamLabel, TEAMS } from '../../Utils/roles';
import { DESIGNS, designById, BANDS, bandById, BAND_WIDTHS, CardFront, CardBack, Band, cardSize, mm } from './designs';

/**
 * ID cards (Admin, HR and Managers): choose people, a card design and a lanyard band, then print at true size.
 * Cards are 86 × 54 mm. The chosen design, band and the company details on the back are remembered for the workspace.
 */
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const input = 'h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500';
const label = 'block text-[13px] font-bold text-slate-600 dark:text-slate-300 mb-1';
const h2 = 'text-[16px] font-black text-slate-900 dark:text-white';

const KIND = { 1: 'Admin', 2: 'HR', 3: 'Manager', 4: 'Employee', 5: 'Candidate', 6: 'Calling' };
const LETTER = { 1: 'A', 2: 'H', 3: 'M', 4: 'E', 5: 'C', 6: 'P' };
const ROLE_FILTERS = [['ALL', 'Everyone'], ['1', 'Admin'], ['2', 'HR'], ['3', 'Managers'], ['4', 'Staff'], ['5', 'Candidates'], ['6', 'Calling']];
const BLOOD = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const DEFAULTS = {
  design: 'aurora', band: 'gradient-name', bandWidth: 20, idPrefix: 'GBT',
  companyName: 'Genius Bridge Technologies', tagline: 'Staffing and IT Solutions', address: '', phone: '', email: 'info@geniusbridgetech.com',
  website: 'www.geniusbridgetech.com', emergency: '', foundLine: '',
  backs: 'sheet', cutLines: true, signatureId: 0, validity: 'none', validUntil: '', scanBase: '',
};
const LS_KEY = 'idCardSettings';
const readLocal = () => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch { return {}; } };

const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const defaultTitle = (u) => {
  const t = Number(u.type);
  if (t === 1) return 'Administrator';
  if (t === 2) return 'Human Resources';
  if (t === 3) return 'Manager';
  if (t === 5) return 'Candidate';
  if (t === 6) return 'Calling Executive';
  return u.team ? `${teamLabel(u.team)} Executive` : 'Recruiter';
};
const VALIDITY = [['none', 'Do not print'], ['1y', '1 year from today'], ['2y', '2 years from today'], ['3y', '3 years from today'], ['5y', '5 years from today'], ['date', 'A date I choose']];
const niceDate = (x) => x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** The "Valid until" text for the cards: the saved expiry date (worked out once, when the Admin chooses it). */
const validText = (s) => {
  if (!s.validity || s.validity === 'none') return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s.validUntil || '') ? new Date(`${s.validUntil}T00:00:00`) : null;
  return d && !Number.isNaN(d.getTime()) ? niceDate(d) : '';
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const LIVE_SITE = 'https://office.geniusbridgetech.com';
/** The web address the QR codes open: the one typed in the settings, else this site, else the company's live site. */
export const scanBase = (s) => {
  const typed = String(s.scanBase || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//.test(typed)) return typed;
  const here = window.location;
  return here.protocol === 'https:' ? `${here.origin}${here.pathname}`.replace(/\/+$/, '') : LIVE_SITE;
};
const monthYear = (d) => { const x = d ? new Date(d) : null; return x && !Number.isNaN(x.getTime()) ? x.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : ''; };

/** What a card shows for one person. */
export const toPerson = (u, s, photo, wsId) => ({
  id: u.id,
  name: u.name || u.username,
  initials: initials(u.name || u.username),
  role: u.title || defaultTitle(u),
  kind: KIND[Number(u.type)] || 'Staff',
  idNo: `${String(s.idPrefix || 'GBT').toUpperCase()}-${LETTER[Number(u.type)] || 'X'}${String(u.id).padStart(4, '0')}`,
  dept: Number(u.type) === 4 && u.team ? teamLabel(u.team) : (Number(u.type) === 5 ? '' : u.department || ''),
  mobile: u.mobile || '',
  blood: u.blood_group || '',
  joined: monthYear(u.date_created),
  valid: validText(s),
  // scanning the code opens this person's ID page; without a code yet, it is just the ID number
  qr: u.token && wsId ? `${scanBase(s)}/#/ID/${wsId}.${u.token}` : '',
  photo: photo || '',
});
const SAMPLE = { id: 0, name: 'Your Name', username: 'SAMPLE', type: 4, team: 'SALES', department: 'Recruiter', mobile: '', date_created: new Date().toISOString() };

const PHOTO_W = 480;
const PHOTO_H = 600;
/** Loads a picture file or a saved photo so it can be moved and zoomed. */
const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('That file is not a picture.'));
  img.src = src;
});
/** Draws the photo into the 4:5 card frame: zoom 1 fills the frame; x and y move it (as a share of the frame). */
const drawPhoto = (canvas, img, adj) => {
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  if (!img) return;
  const k = Math.max(W / img.width, H / img.height) * adj.zoom;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (W - img.width * k) / 2 + adj.x * W, (H - img.height * k) / 2 + adj.y * H, img.width * k, img.height * k);
};
const NO_ADJ = { zoom: 1, x: 0, y: 0 };

/** Shows something drawn in millimetres at another size on the screen. */
export function Scaled({ w, h, scale, children, className, style }) {
  return (
    <div className={className} style={{ width: mm(w * scale), height: mm(h * scale), flex: 'none', ...style }}>
      <div style={{ width: mm(w), height: mm(h), transform: `scale(${scale})`, transformOrigin: 'top left' }}>{children}</div>
    </div>
  );
}

/** The lanyard above the card: two straps down to a clip. */
function Lanyard({ band, width, company, scale }) {
  const len = 46;
  const strap = (deg) => (
    <div style={{ position: 'absolute', left: '50%', bottom: 0, width: mm(width * scale), height: mm(len * scale), marginLeft: mm(-(width * scale) / 2), transform: `rotate(${deg}deg)`, transformOrigin: 'bottom center', overflow: 'hidden' }}>
      <div style={{ transform: `scale(${scale}) rotate(90deg) translateY(-100%)`, transformOrigin: 'top left', width: mm(len), height: mm(width) }}>
        <Band band={band} width={width} length={len} company={company} />
      </div>
    </div>
  );
  return (
    <div aria-hidden="true" className="flex flex-col items-center">
      <div style={{ position: 'relative', width: mm(60 * scale), height: mm(len * scale), overflow: 'hidden' }}>{strap(-16)}{strap(16)}</div>
      <div style={{ width: mm(9 * scale), height: mm(5 * scale), background: 'linear-gradient(180deg,#d4d4d8,#8b8b92)', borderRadius: mm(1) }} />
      <div style={{ width: mm(4 * scale), height: mm(6 * scale), border: `${mm(0.8 * scale)} solid #9d9da1`, borderTop: 'none', borderRadius: `0 0 ${mm(2)} ${mm(2)}`, marginBottom: mm(-2 * scale), zIndex: 1 }} />
    </div>
  );
}

function PersonDialog({ u, photo, onClose, onSaved }) {
  const toast = useToast();
  const [title, setTitle] = useState(u.title || '');
  const [blood, setBlood] = useState(u.blood_group || '');
  const [img, setImg] = useState(null); // the picture being arranged (a new file, or the saved photo)
  const [adj, setAdj] = useState(NO_ADJ);
  const [picChanged, setPicChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const canvasRef = useRef(null);
  const drag = useRef(null);
  // the saved photo may arrive a moment after the window opens
  useEffect(() => {
    if (picChanged || !photo) return;
    loadImage(photo).then(setImg).catch(() => { });
  }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (canvasRef.current) drawPhoto(canvasRef.current, img, adj); }, [img, adj]);

  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const url = URL.createObjectURL(f);
    try { setImg(await loadImage(url)); setAdj(NO_ADJ); setPicChanged(true); } catch (err) { toast.error(err.message); }
  };
  const move = (patch) => { setAdj((a) => ({ ...a, ...patch })); setPicChanged(true); };
  const clamp = (n) => Math.max(-1.5, Math.min(1.5, n));
  const onDown = (e) => { if (!img) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { px: e.clientX, py: e.clientY, x: adj.x, y: adj.y, w: e.currentTarget.clientWidth, h: e.currentTarget.clientHeight }; };
  const onMove = (e) => { const d = drag.current; if (!d) return; move({ x: clamp(d.x + (e.clientX - d.px) / d.w), y: clamp(d.y + (e.clientY - d.py) / d.h) }); };
  const onUp = () => { drag.current = null; };
  const onKey = (e) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!by || !img) return;
    e.preventDefault();
    move({ x: clamp(adj.x + by[0]), y: clamp(adj.y + by[1]) });
  };

  const save = async () => {
    setBusy(true);
    const data = { user_id: u.id, title: title.trim(), blood_group: blood };
    let pic = '';
    if (picChanged) {
      if (img) { const c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H; drawPhoto(c, img, adj); pic = c.toDataURL('image/jpeg', 0.85); }
      data.photo = pic;
    }
    const r = await api('saveIdCardPerson', data).catch(() => null);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save.'); return; }
    onSaved({ ...u, title: title.trim(), blood_group: blood, has_photo: picChanged ? !!pic : u.has_photo }, picChanged ? pic : undefined);
    onClose();
  };
  const small = 'h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
  return (
    <Modal wide title={`Card details: ${u.name || u.username}`} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn></>}>
      <div className="flex flex-wrap gap-5">
        <div className="shrink-0 w-[200px]">
          <div className="relative w-[200px] h-[250px] rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600">
            <canvas ref={canvasRef} width={PHOTO_W} height={PHOTO_H} tabIndex={img ? 0 : -1} role="img"
              aria-label={img ? 'Card photo. Drag it, or use the arrow keys, to move it.' : 'No card photo'}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey}
              className={cx('w-full h-full block touch-none focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500', img ? 'cursor-move' : 'hidden')} />
            {!img && <div className="absolute inset-0 flex items-center justify-center text-4xl font-black text-slate-400">{initials(u.name || u.username)}</div>}
            {/* what the round card designs keep */}
            {img && <div aria-hidden="true" className="pointer-events-none absolute left-0 w-[200px] h-[200px] rounded-full border-2 border-dashed border-white/90" style={{ top: 10, boxShadow: '0 0 0 1px rgba(0,0,0,.35)' }} />}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pick} />
          <div className="mt-2 flex gap-2">
            <Btn className="flex-1 justify-center" onClick={() => fileRef.current?.click()}><Camera size={14} /> {img ? 'Change' : 'Add photo'}</Btn>
            {img && <button type="button" onClick={() => { setImg(null); setAdj(NO_ADJ); setPicChanged(true); }} aria-label="Remove the photo" title="Remove the photo" className={cx(small, 'text-rose-600 dark:text-rose-400')}><Trash2 size={14} /></button>}
          </div>
        </div>
        <div className="flex-1 min-w-[240px] space-y-3">
          <div>
            <p className={label}>Arrange the photo</p>
            <p className="text-[13px] text-slate-600 dark:text-slate-400">Drag the photo to move it. The dotted circle shows what round designs keep, so put the whole face inside it.</p>
            <label className="mt-2 flex items-center gap-2 text-[13px] font-bold text-slate-700 dark:text-slate-200">
              <ZoomOut size={15} aria-hidden="true" />
              <input type="range" min="0.5" max="3" step="0.01" value={adj.zoom} disabled={!img} onChange={(e) => move({ zoom: Number(e.target.value) })} aria-label="Zoom" className="flex-1 accent-[#3c267e]" />
              <ZoomIn size={15} aria-hidden="true" />
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={small} disabled={!img} onClick={() => move({ zoom: Math.max(0.5, +(adj.zoom - 0.1).toFixed(2)) })}>Smaller</button>
              <button type="button" className={small} disabled={!img} onClick={() => move({ zoom: Math.min(3, +(adj.zoom + 0.1).toFixed(2)) })}>Bigger</button>
              <button type="button" className={small} disabled={!img} onClick={() => move({ y: clamp(adj.y + 0.03) })}>Move down</button>
              <button type="button" className={small} disabled={!img} onClick={() => move({ y: clamp(adj.y - 0.03) })}>Move up</button>
              <button type="button" className={small} disabled={!img} onClick={() => move(NO_ADJ)}>Reset</button>
            </div>
          </div>
          <div>
            <label className={label} htmlFor="idc-title">Job title on the card</label>
            <input id="idc-title" className={cx(input, 'w-full')} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder={defaultTitle(u)} />
            <p className="text-[12px] text-slate-500 mt-1">Leave empty to print “{defaultTitle(u)}”.</p>
          </div>
          <div>
            <label className={label} htmlFor="idc-blood">Blood group (optional)</label>
            <select id="idc-blood" className={cx(input, 'w-full')} value={blood} onChange={(e) => setBlood(e.target.value)}>
              {BLOOD.map((b) => <option key={b} value={b}>{b || 'Do not print'}</option>)}
            </select>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ what goes to the printer */
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

function PrintArea({ job, design, band, bandWidth, company, cutLines, backs }) {
  if (!job) return null;
  const { w, h } = cardSize(design);
  const slot = { outline: cutLines ? `${mm(0.2)} dashed #9ca3af` : 'none', width: mm(w), height: mm(h) };
  let css = '';
  let pages = null;

  if (job.kind === 'band') {
    const n = Math.max(1, Math.floor(277 / (bandWidth + 4)));
    css = '@page { size: A4 portrait; margin: 10mm; }';
    pages = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: mm(4), padding: `${mm(1)} 0` }}>
        {Array.from({ length: n }, (_, i) => <Band key={i} band={band} width={bandWidth} length={190} company={company} cut={cutLines} />)}
      </div>
    );
  } else if (job.kind === 'single') {
    css = `@page { size: ${w}mm ${h}mm; margin: 0; } #idc-print .idc-card { border-radius: 0 !important; }`;
    pages = job.people.flatMap((p) => [
      <div key={`f${p.id}`} className="idc-page"><CardFront design={design} person={p} company={company} /></div>,
      backs !== 'none' && <div key={`b${p.id}`} className="idc-page"><CardBack design={design} person={p} company={company} /></div>,
    ]);
  } else {
    css = '@page { size: A4 portrait; margin: 10mm; }';
    const grid = (cols, children, key) => (
      <div key={key} className="idc-page" style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, ${mm(w)})`, gap: mm(5), justifyContent: 'center', alignContent: 'start', padding: `${mm(1)} 0` }}>{children}</div>
    );
    if (backs === 'beside') {
      // front and back next to each other, to fold and glue
      const rows = design.orient === 'L' ? 4 : 3;
      pages = chunk(job.people, rows).map((list, i) => grid(2, list.flatMap((p) => [
        <div key={`f${p.id}`} style={slot}><CardFront design={design} person={p} company={company} /></div>,
        <div key={`b${p.id}`} style={slot}><CardBack design={design} person={p} company={company} /></div>,
      ]), i));
    } else {
      const cols = design.orient === 'L' ? 2 : 3;
      const per = design.orient === 'L' ? 8 : 9;
      pages = chunk(job.people, per).flatMap((list, i) => {
        const front = grid(cols, list.map((p) => <div key={p.id} style={slot}><CardFront design={design} person={p} company={company} /></div>), `f${i}`);
        if (backs === 'none') return [front];
        // the back sheet is mirrored left to right, so each back lands behind its own front when the paper is turned over
        const mirrored = chunk(list, cols).flatMap((row) => [...row, ...new Array(cols - row.length).fill(null)].reverse());
        const back = grid(cols, mirrored.map((p, k) => (p
          ? <div key={p.id} style={slot}><CardBack design={design} person={p} company={company} /></div>
          : <div key={`e${k}`} style={{ width: mm(w), height: mm(h) }} />)), `b${i}`);
        return [front, back];
      });
    }
  }

  return createPortal(
    <div id="idc-print">
      <style>{`
        #idc-print { display: none; }
        @media print {
          ${css}
          html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; height: auto !important; overflow: visible !important; }
          body > *:not(#idc-print) { display: none !important; }
          #idc-print { display: block !important; }
          #idc-print, #idc-print * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          #idc-print .idc-page { break-after: page; page-break-after: always; break-inside: avoid; }
          #idc-print .idc-page:last-child { break-after: auto; page-break-after: auto; }
        }
      `}</style>
      {pages}
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ the screen */
export default function IdCards() {
  const toast = useToast();
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(() => ({ ...DEFAULTS, ...readLocal() }));
  const [photos, setPhotos] = useState({});
  const [selected, setSelected] = useState(() => new Set());
  const [focus, setFocus] = useState(null);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('ALL');
  const [team, setTeam] = useState('ALL');
  const [side, setSide] = useState('front');
  const [edit, setEdit] = useState(null);
  const [job, setJob] = useState(null);
  const [printing, setPrinting] = useState(false);
  const loaded = useRef(false);
  const [moreDesigns, setMoreDesigns] = useState(0); // how many designs past the first set are showing
  const [shape, setShape] = useState('ALL'); // ALL | L (wide) | P (tall)
  const [wsId, setWsId] = useState(0);
  const [sigs, setSigs] = useState([]); // the company's saved signatures (the same ones agreements use)
  const sigFile = useRef(null);
  const loadSigs = useCallback(() => api('getCompanySignatures', {}).then((r) => { if (r?.error === 'False') setSigs(r.data.signatures || []); }).catch(() => { }), []);
  useEffect(() => { loadSigs(); }, [loadSigs]);

  useEffect(() => {
    let alive = true;
    api('getIdCardPeople', {}).then((r) => {
      if (!alive) return;
      if (r?.error !== 'False') { setError(r?.message || 'Could not load the people.'); setPeople([]); return; }
      setPeople(r.data.people || []);
      setWsId(r.data.workspace_id || 0);
      setSettings((s) => ({ ...s, ...(r.data.settings || {}) }));
      loaded.current = true;
    }).catch(() => { if (alive) { setError('Could not reach the server.'); setPeople([]); } });
    return () => { alive = false; };
  }, []);

  // remember the choices: at once on this device, and a moment later for the workspace
  const saveTimer = useRef(null);
  const change = useCallback((patch) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      localStorage.setItem(LS_KEY, JSON.stringify(next));
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => { if (loaded.current) api('saveIdCardSettings', { settings: next }).catch(() => { }); }, 700);
      return next;
    });
  }, []);

  const design = designById(settings.design);
  const band = bandById(settings.band);
  const bandWidth = BAND_WIDTHS.includes(Number(settings.bandWidth)) ? Number(settings.bandWidth) : 20;
  const company = useMemo(() => ({
    name: settings.companyName || DEFAULTS.companyName, tagline: settings.tagline, address: settings.address, phone: settings.phone,
    email: settings.email, website: settings.website, emergency: settings.emergency, foundLine: settings.foundLine,
    signature: sigs.find((x) => Number(x.id) === Number(settings.signatureId))?.data || '',
  }), [settings, sigs]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (people || []).filter((u) => {
      if (role !== 'ALL' && String(u.type) !== role) return false;
      if (team !== 'ALL' && (Number(u.type) !== 4 || (team === 'NONE' ? !!u.team : String(u.team || '').toUpperCase() !== team))) return false;
      if (!q) return true;
      return [u.name, u.username, u.email, u.mobile, u.title].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [people, search, role, team]);

  const chosen = useMemo(() => (people || []).filter((u) => selected.has(u.id)), [people, selected]);
  const focusUser = chosen.find((u) => u.id === focus) || chosen[0] || null;
  const focusIndex = focusUser ? chosen.indexOf(focusUser) : -1;
  const previewPerson = toPerson(focusUser || SAMPLE, settings, focusUser ? photos[focusUser.id] : '', wsId);
  // Share: a picture of the card (front and back, one under the other), drawn from a copy kept off screen
  const shareRef = useRef(null);
  const shareCard = useCallback(async () => {
    const el = shareRef.current;
    if (!el) throw new Error('Choose a person first.');
    const sides = [...el.querySelectorAll('[data-side]')].map((x) => x.firstElementChild).filter(Boolean);
    const canvases = [];
    for (const node of sides) canvases.push(await nodeToCanvas(node, { scale: 4 }));
    return canvasToBlob(canvases.length > 1 ? stackCanvases(canvases, { gap: 60, pad: 60, background: '#ffffff' }) : canvases[0]);
  }, []);
  const shareText = focusUser ? `${previewPerson.name} · ${previewPerson.role}${company.name ? ` · ${company.name}` : ''} · ID ${previewPerson.idNo}` : '';


  // photos of the chosen people, fetched when needed
  const asked = useRef(new Set());
  const loadPhotos = useCallback(async (ids) => {
    const need = ids.filter((id) => !asked.current.has(id));
    if (!need.length) return {};
    need.forEach((id) => asked.current.add(id));
    const r = await api('getIdCardPhotos', { ids: need }).catch(() => null);
    const got = r?.error === 'False' ? r.data || {} : {};
    if (Object.keys(got).length) setPhotos((p) => ({ ...p, ...got }));
    return got;
  }, []);
  useEffect(() => {
    const ids = chosen.filter((u) => u.has_photo).map((u) => u.id);
    if (ids.length) loadPhotos(ids);
  }, [chosen, loadPhotos]);

  const toggle = (u) => {
    setSelected((s) => { const n = new Set(s); if (n.has(u.id)) n.delete(u.id); else n.add(u.id); return n; });
    setFocus(u.id);
  };
  const allShownSelected = shown.length > 0 && shown.every((u) => selected.has(u.id));
  const toggleAll = () => setSelected((s) => {
    const n = new Set(s);
    shown.forEach((u) => (allShownSelected ? n.delete(u.id) : n.add(u.id)));
    return n;
  });

  const onSaved = (u, photo) => {
    setPeople((list) => list.map((x) => (x.id === u.id ? u : x)));
    if (photo !== undefined) { asked.current.add(u.id); setPhotos((p) => ({ ...p, [u.id]: photo })); }
    toast.success('Saved');
  };

  const print = async (kind) => {
    if (kind !== 'band' && !chosen.length) { toast.error('Choose at least one person first.'); return; }
    setPrinting(true);
    let all = photos;
    if (kind !== 'band') {
      const got = await loadPhotos(chosen.filter((u) => u.has_photo).map((u) => u.id));
      all = { ...photos, ...got };
    }
    setJob({ kind, people: kind === 'band' ? [] : chosen.map((u) => toPerson(u, settings, all[u.id], wsId)) });
    // let the print pages draw (and their pictures load) before the print window opens
    setTimeout(() => { setPrinting(false); window.print(); }, 350);
  };
  useEffect(() => {
    const done = () => setJob(null);
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);

  // the design picker: the first 14, then "Show more"; the chosen design always shows
  const designList = DESIGNS.filter((x) => shape === 'ALL' || x.orient === shape);
  const designsShown = Math.min(designList.length, Math.max(14 + moreDesigns, designList.indexOf(design) + 1));
  const { w, h } = cardSize(design);
  const previewScale = design.orient === 'L' ? 1.2 : 1.05;
  const perSheet = settings.backs === 'beside' ? (design.orient === 'L' ? 4 : 3) : (design.orient === 'L' ? 8 : 9);
  const strips = Math.max(1, Math.floor(277 / (bandWidth + 4)));
  const set = (k) => (e) => change({ [k]: e.target.value });
  const addSignature = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type) || f.size > 3 * 1024 * 1024) { toast.error('Choose a PNG or JPG picture of the signature (up to 3 MB).'); return; }
    let name = '';
    try { name = window.prompt('Whose signature is this? (for example the director\'s name)', '') ?? ''; } catch { name = ''; }
    const image = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(''); r.readAsDataURL(f); });
    const r = await api('saveCompanySignature', { label: String(name || 'Company signature').trim().slice(0, 100), image }).catch(() => null);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save the signature.'); return; }
    await loadSigs();
    change({ signatureId: r.data.id });
    toast.success('Signature saved');
  };

  return (
    <div className="w-full">
      {/* the card at real size, off screen: what "Share" turns into a picture */}
      {focusUser && (
        <div ref={shareRef} aria-hidden="true" style={{ position: 'fixed', left: -20000, top: 0, pointerEvents: 'none' }}>
          <div data-side="front"><CardFront design={design} person={previewPerson} company={company} /></div>
          {settings.backs !== 'none' && <div data-side="back" style={{ marginTop: 20 }}><CardBack design={design} person={previewPerson} company={company} /></div>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-[#3c267e] text-white flex items-center justify-center shrink-0"><IdCard size={22} /></span>
        <div className="flex-1 min-w-[220px]">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">ID Cards</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">Choose people, a card design and a lanyard band, then print. Each card prints at 86 × 54 mm.</p>
        </div>
        <ShareButton getBlob={shareCard} text={shareText} link={focusUser ? previewPerson.qr : ''}
          fileName={`ID card - ${previewPerson.name}.png`.replace(/[\\/:*?"<>|]+/g, ' ')}
          disabled={!focusUser} title={focusUser ? `Share ${previewPerson.name}'s ID card` : 'Tick a person to share their card'} />
        <Btn onClick={() => print('band')} disabled={printing}><Printer size={16} /> Print band</Btn>
        <Btn onClick={() => print('single')} disabled={printing || !chosen.length} title="One card on each page, for an ID card printer"><Printer size={16} /> One card per page</Btn>
        <Btn primary onClick={() => print('a4')} disabled={printing || !chosen.length}>{printing ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />} Print {chosen.length || ''} on A4</Btn>
      </div>

      {error && <p role="alert" className={cx(card, 'mt-4 p-4 text-rose-700 dark:text-rose-300 font-bold')}>{error}</p>}

      <div className="mt-4 grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)] items-start">
        {/* ---------------- people ---------------- */}
        <section className={cx(card, 'p-3 xl:sticky xl:top-3')} aria-label="People">
          <div className="flex items-center justify-between">
            <h2 className={h2}>People</h2>
            <span className="text-[13px] font-bold text-slate-500" aria-live="polite">{chosen.length} chosen</span>
          </div>
          <div className="relative mt-2">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input className={cx(input, 'w-full pl-9')} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, username, phone" aria-label="Search people" />
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2" role="group" aria-label="Role">
            {ROLE_FILTERS.map(([id, text]) => (
              <button key={id} type="button" aria-pressed={role === id} onClick={() => { setRole(id); if (id !== '4' && id !== 'ALL') setTeam('ALL'); }}
                className={cx('h-7 px-2.5 rounded-full text-[13px] font-bold cursor-pointer border', role === id ? 'bg-[#3c267e] border-[#3c267e] text-white' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10')}>{text}</button>
            ))}
          </div>
          {(role === 'ALL' || role === '4') && (
            <select className={cx(input, 'w-full mt-2')} value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team">
              <option value="ALL">All teams</option>
              {TEAMS.map((t) => <option key={t.id} value={t.id}>{t.label} team</option>)}
              <option value="NONE">Staff with no team</option>
            </select>
          )}
          <label className="flex items-center gap-2 mt-3 px-2 text-[14px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-[#3c267e]" checked={allShownSelected} onChange={toggleAll} disabled={!shown.length} />
            Select all {shown.length} shown
            {selected.size > 0 && <button type="button" onClick={(e) => { e.preventDefault(); setSelected(new Set()); }} className="ml-auto text-[13px] text-brand-600 dark:text-brand-300 hover:underline cursor-pointer">Clear</button>}
          </label>
          <ul className="mt-1 max-h-[56vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/60">
            {!people ? <li className="p-3 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</li>
              : !shown.length ? <li className="p-3 text-sm text-slate-500">No one matches.</li>
                : shown.map((u) => {
                  const on = selected.has(u.id);
                  return (
                    <li key={u.id} className={cx('flex items-center gap-2 px-2 py-1.5 rounded-md', focusUser?.id === u.id && 'bg-brand-50 dark:bg-white/[.06]')}>
                      <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 accent-[#3c267e] shrink-0" checked={on} onChange={() => toggle(u)} />
                        <span className="min-w-0">
                          <span className="block text-[14px] font-bold text-slate-900 dark:text-white truncate">{u.name || u.username}</span>
                          <span className="block text-[12px] text-slate-500 truncate">{u.title || defaultTitle(u)} · {toPerson(u, settings).idNo}{Number(u.status) === 0 ? ' · Off' : ''}</span>
                        </span>
                      </label>
                      {u.has_photo && <Camera size={13} className="text-ok-600 shrink-0" aria-label="Has a photo" />}
                      <button type="button" onClick={() => { loadPhotos([u.id]); setEdit(u); }} aria-label={`Photo and title for ${u.name || u.username}`} title="Photo and job title"
                        className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"><Pencil size={14} /></button>
                    </li>
                  );
                })}
          </ul>
        </section>

        <div className="space-y-4 min-w-0">
          {/* ---------------- preview ---------------- */}
          <section className={cx(card, 'p-4')} aria-label="Preview">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className={cx(h2, 'flex-1')}>Preview: {design.name} <span className="font-bold text-slate-500 text-[13px]">{w} × {h} mm</span></h2>
              {chosen.length > 1 && (
                <div className="flex items-center gap-1 text-[13px] font-bold text-slate-600 dark:text-slate-300">
                  <button type="button" aria-label="Previous person" onClick={() => setFocus(chosen[(focusIndex - 1 + chosen.length) % chosen.length].id)} className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><ChevronLeft size={16} /></button>
                  {focusIndex + 1} of {chosen.length}
                  <button type="button" aria-label="Next person" onClick={() => setFocus(chosen[(focusIndex + 1) % chosen.length].id)} className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><ChevronRight size={16} /></button>
                </div>
              )}
              <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden" role="group" aria-label="Side">
                {[['front', 'Front'], ['back', 'Back'], ['both', 'Both']].map(([id, text]) => (
                  <button key={id} type="button" aria-pressed={side === id} onClick={() => setSide(id)}
                    className={cx('h-8 px-3 text-[13px] font-bold cursor-pointer', side === id ? 'bg-[#3c267e] text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10')}>{text}</button>
                ))}
              </div>
            </div>
            <div className="mt-3 rounded-lg bg-slate-100 dark:bg-black/30 p-4 overflow-x-auto">
              <div className="flex items-end justify-center gap-6 min-w-min">
                {side !== 'back' && (
                  <div className="flex flex-col items-center">
                    <Lanyard band={band} width={bandWidth} company={company} scale={previewScale * 0.55} />
                    <Scaled w={w} h={h} scale={previewScale} style={{ filter: 'drop-shadow(0 6px 14px rgba(0,0,0,.22))' }}><CardFront design={design} person={previewPerson} company={company} /></Scaled>
                  </div>
                )}
                {side !== 'front' && (
                  <Scaled w={w} h={h} scale={previewScale} style={{ filter: 'drop-shadow(0 6px 14px rgba(0,0,0,.22))' }}><CardBack design={design} person={previewPerson} company={company} /></Scaled>
                )}
              </div>
            </div>
            {!focusUser && <p className="mt-2 text-[13px] text-slate-500">This is a sample. Tick people on the left to see their cards.</p>}
            {focusUser && !focusUser.has_photo && <p className="mt-2 text-[13px] text-slate-500">{focusUser.name || focusUser.username} has no card photo yet. <button type="button" onClick={() => setEdit(focusUser)} className="font-bold text-brand-600 dark:text-brand-300 hover:underline cursor-pointer">Add a photo</button></p>}
          </section>

          {/* ---------------- designs ---------------- */}
          <section className={cx(card, 'p-4')} aria-label="Card design">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className={cx(h2, 'flex-1')}>Card design <span className="font-bold text-slate-500 text-[13px]">{DESIGNS.length} to choose from</span></h2>
              <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden" role="group" aria-label="Card shape">
                {[['ALL', 'All'], ['L', 'Wide'], ['P', 'Tall']].map(([id, text]) => (
                  <button key={id} type="button" aria-pressed={shape === id} onClick={() => setShape(id)}
                    className={cx('h-8 px-3 text-[13px] font-bold cursor-pointer', shape === id ? 'bg-[#3c267e] text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10')}>{text}</button>
                ))}
              </div>
            </div>
            <div className="mt-3 grid gap-3 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]" role="radiogroup" aria-label="Card design">
              {designList.slice(0, designsShown).map((d) => {
                const s = cardSize(d);
                const on = d.id === design.id;
                return (
                  <button key={d.id} type="button" role="radio" aria-checked={on} onClick={() => change({ design: d.id })}
                    className={cx('relative rounded-lg border-2 p-2 flex flex-col items-center gap-1.5 cursor-pointer bg-slate-50 dark:bg-black/20', on ? 'border-[#8C46DC] ring-2 ring-[#8C46DC]/30' : 'border-transparent hover:border-slate-300 dark:hover:border-slate-600')}>
                    <span className="h-[124px] flex items-center justify-center">
                      <Scaled w={s.w} h={s.h} scale={d.orient === 'L' ? 0.42 : 0.37}><CardFront design={d} person={previewPerson} company={company} /></Scaled>
                    </span>
                    <span className="text-[13px] font-black text-slate-900 dark:text-white leading-tight">{d.name}</span>
                    <span className="text-[11.5px] text-slate-500 leading-tight text-center">{d.orient === 'L' ? 'Wide' : 'Tall'} · {d.note}</span>
                    {on && <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#8C46DC] text-white flex items-center justify-center"><Check size={13} aria-hidden="true" /></span>}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {designsShown < designList.length && <Btn onClick={() => setMoreDesigns(designsShown - 14 + 18)}>Show more designs ({designList.length - designsShown} more)</Btn>}
              {designsShown < designList.length && <Btn onClick={() => setMoreDesigns(designList.length)}>Show all</Btn>}
              {moreDesigns > 0 && <Btn onClick={() => setMoreDesigns(0)}>Show fewer</Btn>}
            </div>
          </section>

          {/* ---------------- band ---------------- */}
          <section className={cx(card, 'p-4')} aria-label="Lanyard band">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className={cx(h2, 'flex-1')}>Lanyard band <span className="font-bold text-slate-500 text-[13px]">{BANDS.length} to choose from</span></h2>
              <div className="flex items-center gap-2 text-[13px] font-bold text-slate-600 dark:text-slate-300">
                Width
                <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden" role="group" aria-label="Band width">
                  {BAND_WIDTHS.map((bw) => (
                    <button key={bw} type="button" aria-pressed={bandWidth === bw} onClick={() => change({ bandWidth: bw })}
                      className={cx('h-8 px-3 cursor-pointer', bandWidth === bw ? 'bg-[#3c267e] text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10')}>{bw} mm{bw === 20 ? ' (usual)' : ''}</button>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 2xl:grid-cols-3" role="radiogroup" aria-label="Band design">
              {BANDS.map((b) => {
                const on = b.id === band.id;
                return (
                  <button key={b.id} type="button" role="radio" aria-checked={on} onClick={() => change({ band: b.id })}
                    className={cx('rounded-lg border-2 p-2 text-left cursor-pointer bg-slate-50 dark:bg-black/20 min-w-0', on ? 'border-[#8C46DC] ring-2 ring-[#8C46DC]/30' : 'border-transparent hover:border-slate-300 dark:hover:border-slate-600')}>
                    <span className="block overflow-hidden rounded-sm"><Scaled w={260} h={20} scale={0.4}><Band band={b} width={20} length={260} company={company} /></Scaled></span>
                    <span className="mt-1.5 flex items-center gap-1 text-[13px] font-bold text-slate-900 dark:text-white">{on && <Check size={13} className="text-[#8C46DC]" aria-hidden="true" />}{b.name}</span>
                  </button>
                );
              })}
            </div>
            <p className={cx(label, 'mt-4')}>Your band at true size ({bandWidth} mm wide)</p>
            <div className="overflow-x-auto rounded-md"><Band band={band} width={bandWidth} length={190} company={company} /></div>
            <p className="mt-2 text-[13px] text-slate-500">“Print band” puts {strips} strips of 190 mm on one A4 page (about {((strips * 190) / 1000).toFixed(1)} m in all; one lanyard needs about 0.9 m). For woven lanyards, send that page to your lanyard maker as the artwork.</p>
          </section>

          {/* ---------------- print and back-of-card details ---------------- */}
          <section className={cx(card, 'p-4')} aria-label="Printing and card details">
            <h2 className={h2}>Printing</h2>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="idc-backs">Back of the card</label>
                <select id="idc-backs" className={cx(input, 'w-full')} value={settings.backs} onChange={set('backs')}>
                  <option value="sheet">On the next page (print on both sides)</option>
                  <option value="beside">Next to the front (fold and glue)</option>
                  <option value="none">Do not print the back</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 h-9 text-[14px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-[#3c267e]" checked={!!settings.cutLines} onChange={(e) => change({ cutLines: e.target.checked })} /> Dotted cutting lines
                </label>
              </div>
            </div>
            <p className="mt-2 text-[13px] text-slate-500">A4 holds {perSheet} of these cards on a page. In the print window keep Scale at 100% (not “Fit to page”) and turn on “Background graphics”, so the size and colours come out right. To save a PDF, choose “Save as PDF” as the printer.</p>

            <h2 className={cx(h2, 'mt-5')}>Signature and validity</h2>
            <p className={cx(label, 'mt-2')}>Signature on the back (above “Authorised signatory”)</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Signature">
              <button type="button" role="radio" aria-checked={!company.signature} onClick={() => change({ signatureId: 0 })}
                className={cx('h-[64px] px-4 rounded-lg border-2 text-[13px] font-bold cursor-pointer text-slate-700 dark:text-slate-200', !company.signature ? 'border-[#8C46DC] ring-2 ring-[#8C46DC]/30' : 'border-slate-300 dark:border-slate-600 hover:border-slate-400')}>No signature</button>
              {sigs.map((x) => {
                const on = Number(x.id) === Number(settings.signatureId);
                return (
                  <button key={x.id} type="button" role="radio" aria-checked={on} onClick={() => change({ signatureId: x.id })} title={x.label}
                    className={cx('h-[64px] w-[150px] rounded-lg border-2 p-1.5 cursor-pointer bg-white flex flex-col items-center justify-between', on ? 'border-[#8C46DC] ring-2 ring-[#8C46DC]/30' : 'border-slate-300 dark:border-slate-600 hover:border-slate-400')}>
                    <img src={x.data} alt="" className="h-8 max-w-full object-contain" />
                    <span className="text-[12px] font-bold text-slate-700 truncate max-w-full">{x.label}</span>
                  </button>
                );
              })}
              <input ref={sigFile} type="file" accept="image/png,image/jpeg" className="hidden" onChange={addSignature} />
              <button type="button" onClick={() => sigFile.current?.click()}
                className="h-[64px] px-4 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 text-[13px] font-bold cursor-pointer text-slate-700 dark:text-slate-200 hover:border-slate-400 inline-flex items-center gap-1.5"><Plus size={15} /> Add a signature</button>
            </div>
            <p className="mt-1 text-[12px] text-slate-500">These are the company signatures saved for agreements. A signature added here can be used on agreements too.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={label} htmlFor="idc-scan">Web address the QR code opens</label>
                <input id="idc-scan" className={cx(input, 'w-full')} maxLength={80} value={settings.scanBase} onChange={set('scanBase')} placeholder={scanBase({})} />
                <p className="text-[12px] text-slate-500 mt-1">Scanning a card opens that person’s ID page here (photo, name, job title, ID number and whether the card is still valid). No login is needed, and phone, email and address are not shown. Leave empty to use {scanBase({})}.</p>
              </div>
              <div>
                <label className={label} htmlFor="idc-validity">Valid until (expiry date on the card)</label>
                <select id="idc-validity" className={cx(input, 'w-full')} value={settings.validity} onChange={(e) => {
                  const v = e.target.value; const years = parseInt(v, 10);
                  if (years) { const d = new Date(); d.setFullYear(d.getFullYear() + years); change({ validity: v, validUntil: ymd(d) }); } else change({ validity: v });
                }}>
                  {VALIDITY.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                </select>
              </div>
              {settings.validity !== 'none' && (
                <div><label className={label} htmlFor="idc-valid-date">Expiry date</label><input id="idc-valid-date" type="date" className={cx(input, 'w-full')} value={settings.validUntil} onChange={(e) => change({ validUntil: e.target.value, validity: 'date' })} /></div>
              )}
              {settings.validity !== 'none' && <p className="sm:col-span-2 text-[13px] text-slate-500">{previewPerson.valid ? `Cards will show “Valid until ${previewPerson.valid}” on the front and the back.` : 'Choose the expiry date.'}</p>}
            </div>

            <h2 className={cx(h2, 'mt-5')}>Company details on the card</h2>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div><label className={label} htmlFor="idc-co">Company name</label><input id="idc-co" className={cx(input, 'w-full')} maxLength={60} value={settings.companyName} onChange={set('companyName')} /></div>
              <div><label className={label} htmlFor="idc-tag">Line under the name</label><input id="idc-tag" className={cx(input, 'w-full')} maxLength={60} value={settings.tagline} onChange={set('tagline')} /></div>
              <div className="sm:col-span-2"><label className={label} htmlFor="idc-addr">Office address (back)</label><input id="idc-addr" className={cx(input, 'w-full')} maxLength={160} value={settings.address} onChange={set('address')} placeholder="Building, street, city, PIN code" /></div>
              <div><label className={label} htmlFor="idc-phone">Office phone (back)</label><input id="idc-phone" className={cx(input, 'w-full')} maxLength={30} value={settings.phone} onChange={set('phone')} /></div>
              <div><label className={label} htmlFor="idc-email">Email (back)</label><input id="idc-email" className={cx(input, 'w-full')} maxLength={80} value={settings.email} onChange={set('email')} /></div>
              <div><label className={label} htmlFor="idc-web">Website</label><input id="idc-web" className={cx(input, 'w-full')} maxLength={80} value={settings.website} onChange={set('website')} /></div>
              <div><label className={label} htmlFor="idc-emg">Emergency phone (back)</label><input id="idc-emg" className={cx(input, 'w-full')} maxLength={30} value={settings.emergency} onChange={set('emergency')} /></div>
              <div><label className={label} htmlFor="idc-found">“If found” line (back)</label><input id="idc-found" className={cx(input, 'w-full')} maxLength={140} value={settings.foundLine} onChange={set('foundLine')} placeholder={`If found, please return this card to ${company.name}.`} /></div>
              <div><label className={label} htmlFor="idc-prefix">ID number starts with</label><input id="idc-prefix" className={cx(input, 'w-full')} maxLength={6} value={settings.idPrefix} onChange={(e) => change({ idPrefix: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() })} />
                <p className="text-[12px] text-slate-500 mt-1">Example: {previewPerson.idNo}. The letter shows the role (A Admin, H HR, M Manager, E Employee, C Candidate) and the number never changes for a person.</p></div>
            </div>
          </section>
        </div>
      </div>

      {edit && <PersonDialog u={edit} photo={photos[edit.id]} onClose={() => setEdit(null)} onSaved={onSaved} />}
      <PrintArea job={job} design={design} band={band} bandWidth={bandWidth} company={company} cutLines={!!settings.cutLines} backs={settings.backs} />
    </div>
  );
}
