import React, { Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Text, useTexture, Billboard, RoundedBox as DreiRoundedBox, useGLTF, Html, PerformanceMonitor } from '@react-three/drei';

// Speed: drei's rounded box smooths each corner 4 × 4 by default (about 1,000 triangles a box; the office has
// hundreds). At this size 2 × 1 looks the same and is about 5 times lighter.
// fast mode (MOTION.calm, set before the 3D view is built; switching rebuilds it) draws corners and balls with fewer
// triangles: an i3's built-in graphics spent most of each frame on them
const RoundedBox = ({ smoothness = 4, bevelSegments = 4, ...p }) => <DreiRoundedBox {...p} smoothness={MOTION.calm ? 1 : Math.min(2, smoothness)} bevelSegments={Math.min(1, bevelSegments)} />;
const sph = () => (MOTION.calm ? [8, 6] : [12, 10]);
// Speed: each lamp makes every lit surface do extra work on every pixel (there are 11); fast mode leaves them out
// and turns the general light up a touch instead
const Lamp = (p) => (MOTION.calm ? null : <pointLight {...p} />);
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useNavigate } from 'react-router-dom';
import { X, Send, Maximize2, MonitorPlay, Activity as ActivityIcon, Sun, Moon, Loader2, Crosshair, Bot, Zap, Sparkles } from 'lucide-react';
import Backend from '../../Backend/Backend';
import SocketContext from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import { useRemote } from '../../Remote/RemoteProvider';
import { api, apiBase } from '../Office/officeCommon';
import { getCurrentUserType, isSubAdmin } from '../../Utils/roles';
import appConfig from '../../config/appConfig';
import COUCH_URL from './assets/Couch.glb?url';
import PLANT_URL from './assets/Plant.glb?url';

/* CC0 low-poly furniture models (Quaternius couch + plant), bundled locally so the office loads instantly
   and works offline. The robot, desks, chairs and props are all built in code in the friendly stylised look. */
[COUCH_URL, PLANT_URL].forEach((u) => useGLTF.preload(u));

/* Drop a real model into the scene, auto-sized: clones it, centres it on x/z, sits its base at y=0,
   then scales so the chosen dimension (h, w or d) matches the size we want — this hides the fact that
   each kit was exported in a different unit scale. */
function Furn({ url, fit, position = [0, 0, 0], rotation = [0, 0, 0], shadow = true }) {
  const { scene } = useGLTF(url);
  const obj = useMemo(() => {
    const c = scene.clone(true);
    const box = new THREE.Box3().setFromObject(c);
    const size = new THREE.Vector3(); box.getSize(size);
    const center = new THREE.Vector3(); box.getCenter(center);
    c.position.set(-center.x, -box.min.y, -center.z);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = shadow; o.receiveShadow = true; } });
    const s = fit.h ? fit.h / size.y : fit.w ? fit.w / size.x : fit.d / size.z;
    return { c, s };
  }, [scene, fit.h, fit.w, fit.d, shadow]);
  return (
    <group position={position} rotation={rotation} scale={obj.s}>
      <primitive object={obj.c} />
    </group>
  );
}

/* Studios (the 3 team areas of the office) and their colours. */
const STUDIOS = [
  { key: 'Sales', name: 'Sales Studio', palette: ['#7F77DD', '#9b7be0', '#6a7bd8'] },
  { key: 'Recruiting', name: 'Recruiting Studio', palette: ['#1D9E75', '#2bb98c', '#17a0a0'] },
  { key: 'Operations', name: 'Operations Studio', palette: ['#2d9cdb', '#56ccf2', '#4a7bd8'] },
];
const STATUS = {
  active: { dot: '#1D9E75', label: 'Active now' },
  idle: { dot: '#EF9F27', label: 'Away from desk' },
  away: { dot: '#9aa0ac', label: 'Offline' },
};
/** Desk i of a studio, relative to its centre: two lines of desks along each side wall, an open walkway down the
 *  middle (to the door). line 0 = left wall, 1 = right wall, 2 = left inner, 3 = right inner; 7 desks from the back forward. */
const deskSpot = (i) => {
  const line = i % 4, slot = Math.floor(i / 4), left = line % 2 === 0, inner = line >= 2;
  return { x: (left ? -1 : 1) * (inner ? 2.5 : 5.4), z: -11.0 + slot * 2.05, side: left ? 1 : -1 };
};
const MIN_DESKS = 8; // a studio always shows at least two full rows; seats nobody has yet are free desks
const PER_STUDIO = 28; // 4 lines of 7 desks (2 on each side wall); extra staff shown as a "+N more" count
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function studioOf(u) {
  const team = String(u.team || '').toUpperCase();
  const t = parseInt(u.type, 10);
  if (team === 'SALES') return 'Sales';
  if (t === 4) return 'Recruiting';
  return 'Operations';
}
function roleOf(u) {
  const t = parseInt(u.type, 10);
  if (u.team) return String(u.team).replace(/^\w/, (c) => c.toUpperCase());
  return { 1: 'Admin', 2: 'HR', 3: 'Manager', 4: 'Recruiter', 6: 'Calling' }[t] || 'Staff';
}

/* ------------------------------------------------------------------ robot */
/* A friendly screen-face robot, built in code so we can tint it per team and it costs almost nothing to load.
   Rounded body + head, a dark screen face with two glowing "eye" bars, little arms, and a glowing antenna. */
/* Fast mode holds the small idle motions still (hovering, arm swings, pecking, a waving flag…). Still parts are
   joined by AutoBatch, which cuts hundreds of draws on a slow PC; walking trips, cars, doors and the clock still move. */
const MOTION = { calm: false };

/* Fast mode: a thing that moves as one (a robot walking to a break, a car on the road) has its parts of the same look
   joined into one piece in its own space, so it still moves as one but costs a few draws instead of one per part.
   seeThrough: glass of the same look is joined too (a car's three windows). Returns the undo. */
function joinOwnParts(root, seeThrough = false) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  const looks = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || Array.isArray(o.material) || o.material.map || (o.material.transparent && !seeThrough)) return;
    const k = matSig(o, true);
    if (!looks.has(k)) looks.set(k, []);
    looks.get(k).push(o);
  });
  const made = [], hidden = [];
  for (const list of looks.values()) {
    if (list.length < 2) continue;
    const geos = list.map((o) => {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
      g.clearGroups(); g.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, list[0].material);     // shared material: a colour change still shows
    mesh.castShadow = list[0].castShadow; mesh.renderOrder = list[0].renderOrder; mesh.raycast = () => {};
    root.add(mesh); made.push(mesh);
    list.forEach((o) => { o.visible = false; hidden.push(o); });   // still there for clicks
  }
  return () => { made.forEach((x) => { root.remove(x); x.geometry.dispose(); }); hidden.forEach((o) => { o.visible = true; }); };
}

function Robot({ color, oneArm = false }) {
  const ref = useRef();
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    if (ref.current) {
      const t = st.clock.elapsedTime;
      ref.current.position.y = 0.03 * Math.sin(t * 1.6 + phase);     // gentle hover
      ref.current.rotation.y = 0.12 * Math.sin(t * 0.6 + phase);     // slow look around
    }
  });
  // fast mode, for a worker who walks to breaks: join this robot's own parts into one piece per look, in its own
  // space, so it walks as one (body, metal, face, eyes: 15 parts → 4); standing still, AutoBatch joins these pieces
  // with the rest of the office. The head, antenna and its tip share the body's, metal's and eyes' finish for this,
  // and shadows are off in fast mode, so the shadow flags do not split pieces either
  useEffect(() => {
    const root = ref.current;
    if (!MOTION.calm || !root) return undefined;
    let walker = false;
    for (let p = root.parent; p; p = p.parent) if (p.userData?.walker) { walker = true; break; }
    return walker ? joinOwnParts(root) : undefined;
  }, [color, oneArm]);
  const body = color || '#7F77DD';
  const metal = '#c7ccd6';
  const eye = '#bdeee0';
  return (
    <group ref={ref} scale={0.68}>
      {/* feet */}
      <mesh position={[-0.2, 0.12, 0.04]} castShadow><sphereGeometry args={[0.15, ...sph()]} /><meshStandardMaterial color={metal} roughness={0.5} metalness={0.3} /></mesh>
      <mesh position={[0.2, 0.12, 0.04]} castShadow><sphereGeometry args={[0.15, ...sph()]} /><meshStandardMaterial color={metal} roughness={0.5} metalness={0.3} /></mesh>
      {/* body */}
      <RoundedBox args={[0.56, 0.56, 0.44]} radius={0.14} smoothness={4} position={[0, 0.66, 0]} castShadow>
        <meshStandardMaterial color={body} metalness={0.2} roughness={0.5} />
      </RoundedBox>
      {/* arms + hands */}
      {[-1, 1].filter((s) => !(oneArm && s === 1)).map((s) => (
        <group key={s}>
          <RoundedBox args={[0.15, 0.42, 0.17]} radius={0.07} smoothness={3} position={[s * 0.37, 0.7, 0]} castShadow>
            <meshStandardMaterial color={body} metalness={0.2} roughness={0.5} />
          </RoundedBox>
          <mesh position={[s * 0.37, 0.47, 0.03]} castShadow><sphereGeometry args={[0.1, ...sph()]} /><meshStandardMaterial color={metal} metalness={0.3} roughness={0.5} /></mesh>
        </group>
      ))}
      {/* neck */}
      <mesh position={[0, 1.0, 0]}><cylinderGeometry args={[0.1, 0.12, 0.12, 14]} /><meshStandardMaterial color={metal} metalness={0.3} roughness={0.5} /></mesh>
      {/* head */}
      <RoundedBox args={[0.66, 0.5, 0.48]} radius={0.16} smoothness={4} position={[0, 1.28, 0]} castShadow>
        <meshStandardMaterial color={body} metalness={0.2} roughness={0.5} />
      </RoundedBox>
      {/* screen face */}
      <RoundedBox args={[0.5, 0.3, 0.05]} radius={0.06} smoothness={3} position={[0, 1.28, 0.25]}>
        <meshStandardMaterial color="#1b2230" metalness={0.2} roughness={0.3} />
      </RoundedBox>
      {/* two glowing eye bars, just in front of the face (its rounded box reaches z 0.285, so eyes there flickered) */}
      <mesh position={[0, 1.33, 0.292]}><planeGeometry args={[0.3, 0.055]} /><meshStandardMaterial color={eye} emissive={eye} emissiveIntensity={1.3} toneMapped={false} /></mesh>
      <mesh position={[0, 1.23, 0.292]}><planeGeometry args={[0.3, 0.055]} /><meshStandardMaterial color={eye} emissive={eye} emissiveIntensity={1.3} toneMapped={false} /></mesh>
      {/* antenna */}
      <mesh position={[0, 1.6, 0]}><cylinderGeometry args={[0.02, 0.02, 0.2, 10]} /><meshStandardMaterial color={metal} metalness={0.3} roughness={0.5} /></mesh>
      <mesh position={[0, 1.73, 0]}><sphereGeometry args={[0.07, ...sph()]} /><meshStandardMaterial color={eye} emissive={eye} emissiveIntensity={1.3} toneMapped={false} /></mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ desk */
const DESK_TOP = 0.78; // height of the desk surface (world units)
/* "widgets" drawn on the big curved dashboard screen: [x, y, w, h, colour, opacity] */
const DASH_TILES = [
  [-0.74, 0.2, 0.52, 0.3, '#5aa9ff', 0.9],
  [-0.16, 0.22, 0.44, 0.28, '#7fe3c0', 0.85],
  [0.38, 0.24, 0.5, 0.24, '#bcd4ff', 0.8],
  [0.84, 0.16, 0.32, 0.4, '#9fd0ff', 0.75],
  [-0.72, -0.16, 0.46, 0.22, '#ffffff', 0.45],
  [-0.14, -0.16, 0.5, 0.18, '#86c7ff', 0.7],
  [0.5, -0.14, 0.62, 0.24, '#5aa9ff', 0.6],
];
// Speed: the tiles are solid, in the colour they used to show see-through over the lit blue screen (#1a4b89).
// See-through parts can never be joined, and these were 7 on every desk.
const DASH_BASE = new THREE.Color('#1a4b89');
const DASH_COLORS = DASH_TILES.map((t) => DASH_BASE.clone().lerp(new THREE.Color(t[4]), t[5]));
/* A padded swivel office chair with armrests and a chrome 5-star wheel base, tinted per team. */
function OfficeChair({ color }) {
  const pad = color || '#2f6fd6';
  const frame = '#9aa2ad';
  const dark = '#343a44';
  return (
    <group>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2;
        const lx = Math.sin(a) * 0.34, lz = Math.cos(a) * 0.34;
        return (
          <group key={i}>
            <mesh position={[lx / 2, 0.08, lz / 2]} rotation={[0, -a, 0]} castShadow><boxGeometry args={[0.07, 0.05, 0.4]} /><meshStandardMaterial color={frame} metalness={0.5} roughness={0.4} /></mesh>
            <mesh position={[lx, 0.05, lz]} castShadow><sphereGeometry args={[0.055, ...sph()]} /><meshStandardMaterial color={dark} roughness={0.5} /></mesh>
          </group>
        );
      })}
      <mesh position={[0, 0.31, 0]}><cylinderGeometry args={[0.045, 0.045, 0.44, 12]} /><meshStandardMaterial color={frame} metalness={0.6} roughness={0.3} /></mesh>
      <RoundedBox args={[0.52, 0.13, 0.52]} radius={0.05} smoothness={3} position={[0, 0.54, 0]} castShadow><meshStandardMaterial color={pad} roughness={0.6} /></RoundedBox>
      <RoundedBox args={[0.52, 0.62, 0.13]} radius={0.06} smoothness={3} position={[0, 0.9, -0.22]} rotation={[-0.14, 0, 0]} castShadow><meshStandardMaterial color={pad} roughness={0.6} /></RoundedBox>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.31, 0.64, 0]} castShadow><boxGeometry args={[0.06, 0.22, 0.3]} /><meshStandardMaterial color={dark} roughness={0.5} /></mesh>
          <mesh position={[s * 0.31, 0.75, 0.02]} castShadow><boxGeometry args={[0.1, 0.05, 0.36]} /><meshStandardMaterial color={dark} roughness={0.5} /></mesh>
        </group>
      ))}
    </group>
  );
}

/* ---------- live screens on the desk monitors (Admins only) ----------
   The work browser already sends a picture of each person's page (the Live screens page). Here the same pictures are
   painted on each desk's monitor. Desks refresh every few seconds; the person whose card is open streams in real time. */
const LIVE = new Map();            // user id -> { tex, url (object URL), at, title, host, live }
const LIVE_SLOW_MS = 4000;         // how often a desk that is not open may repaint
let liveFocus = 0;                 // the user whose card is open: every picture is painted
const isAdminUser = () => Number(getCurrentUserType()) === 1;
const liveHeaders = () => ({ token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' });

function paintLive(userId, blob, page) {
  const id = Number(userId);
  const cur = LIVE.get(id) || {};
  const now = Date.now();
  if (cur.at && id !== liveFocus && now - cur.at < LIVE_SLOW_MS) { LIVE.set(id, { ...cur, ...page, seen: now }); return; }
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    // read the entry as it is now: another picture may have loaded while this one was decoding
    const last = LIVE.get(id) || {};
    if (last.at && last.at > now) { URL.revokeObjectURL(url); return; }   // a newer picture is already showing
    const tex = last.tex || new THREE.Texture();
    tex.image = img; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    if (last.url && last.url !== url) URL.revokeObjectURL(last.url);   // free the picture it replaces (none left behind)
    LIVE.set(id, { ...last, ...page, tex, url, at: now, seen: now, live: true });
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

/* Local demo only (dev server, address has ?liveDemo): sample browser pages painted on every desk, so the
   live screens can be seen without anyone using the work browser. Never part of a real build. */
const DEMO_PAGES = [
  { title: 'Job board – Java developer roles', host: 'jobs.example.com', bar: '#2563c9', kind: 'list' },
  { title: 'Mail – Inbox (12)', host: 'mail.example.com', bar: '#d14b4b', kind: 'mail' },
  { title: 'Candidate tracker – Sheet', host: 'sheets.example.com', bar: '#1D9E75', kind: 'sheet' },
  { title: 'Company profile – Acme Tech', host: 'acme.example.com', bar: '#7F77DD', kind: 'site' },
  { title: 'Resume – Senior QA engineer.pdf', host: 'docs.example.com', bar: '#e08a2b', kind: 'doc' },
  { title: 'Video call – Client interview', host: 'meet.example.com', bar: '#2a2f3a', kind: 'call' },
];
function drawDemoPage(page, t, name) {
  const W = 640, H = 360, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#e9ecf1'; g.fillRect(0, 0, W, 34);                                  // browser bar
  g.fillStyle = '#ffffff'; g.fillRect(70, 7, 420, 20);
  g.fillStyle = '#64748b'; g.font = '12px sans-serif'; g.fillText(`https://${page.host}/`, 80, 21);
  ['#ef4444', '#f59e0b', '#22c55e'].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(14 + i * 16, 17, 5, 0, 7); g.fill(); });
  g.fillStyle = page.bar; g.fillRect(0, 34, W, 44);                                   // site header
  g.fillStyle = '#ffffff'; g.font = 'bold 18px sans-serif'; g.fillText(page.title, 18, 62);
  const scroll = (t * 18) % 120;
  g.save(); g.beginPath(); g.rect(0, 78, W, H - 78); g.clip();
  if (page.kind === 'sheet') {
    for (let r = 0; r < 14; r++) for (let k = 0; k < 6; k++) {
      g.strokeStyle = '#d6dbe3'; g.strokeRect(10 + k * 103, 88 + r * 22 - scroll % 22, 103, 22);
      g.fillStyle = r === 0 ? '#0f172a' : '#475569'; g.font = r === 0 ? 'bold 12px sans-serif' : '12px sans-serif';
      g.fillText(r === 0 ? ['Name', 'Role', 'Stage', 'Recruiter', 'Date', 'Notes'][k] : ['Ravi K.', 'QA', 'Screening', name, '10 Dec', '—'][k], 16 + k * 103, 103 + r * 22 - scroll % 22);
    }
  } else if (page.kind === 'call') {
    g.fillStyle = '#1f2430'; g.fillRect(0, 78, W, H - 78);
    [[30, 100], [330, 100]].forEach(([x, y], i) => { g.fillStyle = i ? '#334155' : '#3f4a5f'; g.fillRect(x, y, 280, 180); g.fillStyle = '#cbd5e1'; g.beginPath(); g.arc(x + 140, y + 80, 34 + 3 * Math.sin(t * 4 + i), 0, 7); g.fill(); });
  } else {
    for (let r = 0; r < 9; r++) {
      const y = 92 + r * 40 - scroll;
      g.fillStyle = '#f1f5f9'; g.fillRect(16, y, W - 32, 32);
      g.fillStyle = page.bar; g.fillRect(24, y + 8, 16, 16);
      g.fillStyle = '#0f172a'; g.font = 'bold 13px sans-serif'; g.fillText(`${page.kind === 'mail' ? 'Re: Interview slot' : 'Item'} ${r + 1}`, 50, y + 15);
      g.fillStyle = '#64748b'; g.font = '11px sans-serif'; g.fillText('Sample text for the live screen demo', 50, y + 28);
    }
  }
  g.restore();
  const mx = 320 + 220 * Math.sin(t * 0.9), my = 210 + 90 * Math.sin(t * 1.3);   // a moving mouse pointer
  g.fillStyle = '#111827'; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + 12, my + 16); g.lineTo(mx + 4, my + 14); g.lineTo(mx, my + 20); g.closePath(); g.fill();
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.8));
}
const liveDemoOn = () => import.meta.env.DEV && /liveDemo/.test(window.location.href);

/** Keeps LIVE filled while the 3D office is open (only for Admins). `focus` is the user whose card is open. */
function useLiveScreens(socket, focus) {
  const admin = isAdminUser();
  useEffect(() => { liveFocus = Number(focus) || 0; }, [focus]);
  // leaving the 3D page frees every screen picture (they used to stay in memory until the app was closed)
  useEffect(() => () => {
    LIVE.forEach((e) => { e.tex?.dispose(); if (e.url) URL.revokeObjectURL(e.url); });
    LIVE.clear(); liveFocus = 0;
  }, []);
  useEffect(() => {
    if (!admin) return undefined;
    let stop = false;
    const known = {};                                   // user id -> frame_at already painted
    const load = async () => {
      const r = await api('getLiveScreens', {}).catch(() => null);
      if (stop || r?.error !== 'False') return;
      for (const p of r.data?.people || []) {
        const id = Number(p.id), cur = LIVE.get(id);
        if (cur) LIVE.set(id, { ...cur, live: !!p.live || (cur.seen && Date.now() - cur.seen < 20000), title: p.page?.title || cur.title, host: p.page?.host || cur.host });
        if (p.live && p.frame_at && (known[id] || 0) < p.frame_at && (!socket?.connected || !cur)) {
          known[id] = p.frame_at;
          try {
            const res = await fetch(`${apiBase()}/liveFrame`, { method: 'POST', headers: liveHeaders(), body: JSON.stringify({ data: { user_id: id } }) });
            if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) paintLive(id, await res.blob(), { title: p.page?.title, host: p.page?.host });
          } catch { /* next round */ }
        }
      }
    };
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, socket?.connected ? 10000 : 5000);
    return () => { stop = true; clearInterval(t); };
  }, [admin, socket]);
  // local demo: sample pages on every desk (every 4 s; the open card every 0.3 s)
  useEffect(() => {
    if (!admin || !liveDemoOn()) return undefined;
    let ids = [], stop = false;
    api('getLiveScreens', {}).then((r) => { ids = (r?.data?.people || []).map((p) => Number(p.id)); }).catch(() => { });
    const tick = async (all) => {
      const t = performance.now() / 1000;
      const list = all ? ids : ids.filter((id) => id === liveFocus);
      for (const [i, id] of list.entries()) {
        const page = DEMO_PAGES[ids.indexOf(id) % DEMO_PAGES.length];
        const blob = await drawDemoPage(page, t + i, 'Me');
        if (!stop && blob) paintLive(id, blob, { title: page.title, host: page.host });
      }
    };
    const a = setInterval(() => tick(true), 4000), b = setInterval(() => tick(false), 300);
    return () => { stop = true; clearInterval(a); clearInterval(b); };
  }, [admin]);
  useEffect(() => {
    if (!admin || !socket) return undefined;
    const watch = () => socket.emit('live_watch', liveFocus ? { user_id: liveFocus } : {});
    const onFrame = (f) => { if (f?.user_id && f.image) paintLive(f.user_id, new Blob([f.image], { type: 'image/jpeg' }), { title: f.title, host: f.host }); };
    watch();
    socket.on('live_frame', onFrame);
    socket.on('connect', watch);
    const t = setInterval(watch, 10000);
    return () => { clearInterval(t); socket.off('live_frame', onFrame); socket.off('connect', watch); socket.emit('live_unwatch'); };
  }, [admin, socket, focus]);
}

/** The picture on one desk monitor: hidden until that person has a live page, then it shows their browser. */
function LiveScreen({ userId, width, height, position }) {
  const mesh = useRef(), mat = useRef();
  useFrame(() => {
    if (!mesh.current) return;
    const e = LIVE.get(Number(userId));
    const on = !!(e && e.tex && e.live);
    mesh.current.visible = on;
    if (on && mat.current.map !== e.tex) { mat.current.map = e.tex; mat.current.needsUpdate = true; }
  });
  return (
    <mesh ref={mesh} position={position} visible={false}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial ref={mat} color="#ffffff" toneMapped={false} />
    </mesh>
  );
}

/* A full workstation: a glowing blue desk pod + a wide curved dashboard screen + a padded chair. */
function Desk({ status, color, att, userId, vacant = false }) {
  const absent = !vacant && att === 'Absent';
  const screen = absent ? '#e05555' : (STATUS[status]?.dot || '#2d9cdb');
  const scr = vacant ? '#0b0f18' : absent ? '#3a1414' : '#123a6b';
  const team = vacant ? '#b9c0cb' : (color || '#3a5bd0');
  const W = 1.6, D = 0.75, Z = -0.75;   // desk size and its centre (the person sits on the +z side)
  const leg = '#8d95a1';
  return (
    <group>
      {/* light wood top on a slim metal frame */}
      <RoundedBox args={[W, 0.06, D]} radius={0.025} smoothness={3} position={[0, DESK_TOP - 0.03, Z]} castShadow receiveShadow><meshStandardMaterial color={absent ? '#e58a8a' : att === 'Late' ? '#f0b66e' : '#d9c4a0'} roughness={0.55} /></RoundedBox>
      {[-1, 1].map((sx) => [-1, 1].map((sz) => (
        <mesh key={`${sx}${sz}`} position={[sx * (W / 2 - 0.07), (DESK_TOP - 0.06) / 2, Z + sz * (D / 2 - 0.07)]} castShadow><boxGeometry args={[0.05, DESK_TOP - 0.06, 0.05]} /><meshStandardMaterial color={leg} metalness={0.6} roughness={0.35} /></mesh>
      )))}
      {/* modesty panel in the team colour (turns red when the person has not checked in) */}
      <mesh position={[0, 0.42, Z - D / 2 + 0.05]} castShadow><boxGeometry args={[W - 0.2, 0.46, 0.03]} /><meshStandardMaterial color={absent ? '#b33a3a' : att === 'Late' ? '#e08a2b' : team} roughness={0.6} /></mesh>
      {/* a drawer unit under the top, on the person's right */}
      <mesh position={[W / 2 - 0.3, 0.3, Z - 0.03]} castShadow><boxGeometry args={[0.36, 0.52, 0.5]} /><meshStandardMaterial color="#eef1f5" roughness={0.55} /></mesh>
      {[0.42, 0.25].map((y) => <mesh key={y} position={[W / 2 - 0.3, y, Z + 0.223]}><boxGeometry args={[0.16, 0.02, 0.012]} /><meshStandardMaterial color={leg} metalness={0.6} roughness={0.35} /></mesh>)}
      {/* frosted divider along the back edge, shared with the desk facing this one */}
      <mesh position={[0, DESK_TOP + 0.3, Z - D / 2 - 0.02]}><boxGeometry args={[W, 0.6, 0.03]} /><meshStandardMaterial color="#e8eef5" transparent depthWrite={false} opacity={0.55} roughness={0.3} /></mesh>
      <mesh position={[0, DESK_TOP + 0.61, Z - D / 2 - 0.02]}><boxGeometry args={[W, 0.035, 0.05]} /><meshStandardMaterial color={absent ? '#e05555' : team} roughness={0.5} /></mesh>
      {/* monitor on a stand */}
      <group position={[0, DESK_TOP, Z - 0.2]}>
        <mesh position={[0, 0.01, 0]}><boxGeometry args={[0.3, 0.02, 0.18]} /><meshStandardMaterial color="#2b2f36" metalness={0.5} roughness={0.4} /></mesh>
        <mesh position={[0, 0.16, -0.03]}><boxGeometry args={[0.05, 0.3, 0.04]} /><meshStandardMaterial color="#2b2f36" metalness={0.5} roughness={0.4} /></mesh>
        <group position={[0, 0.5, 0]}>
          <RoundedBox args={[1.0, 0.58, 0.04]} radius={0.03} smoothness={3}><meshStandardMaterial color="#0e1526" metalness={0.3} roughness={0.4} /></RoundedBox>
          <mesh position={[0, 0.01, 0.025]}><planeGeometry args={[0.94, 0.5]} /><meshStandardMaterial color={scr} emissive={scr} emissiveIntensity={vacant ? 0.15 : 0.7} toneMapped={false} /></mesh>
          {!absent && !vacant && DASH_TILES.map((t, i) => <mesh key={i} position={[t[0] * 0.46, t[1] * 0.6, 0.03]}><planeGeometry args={[t[2] * 0.46, t[3] * 0.6]} /><meshBasicMaterial color={DASH_COLORS[i]} polygonOffset polygonOffsetFactor={-2} /></mesh>)}
          {userId && <LiveScreen userId={userId} width={0.94} height={0.5} position={[0, 0.01, 0.034]} />}
          {!vacant && <mesh position={[0, -0.26, 0.03]}><planeGeometry args={[0.94, 0.035]} /><meshStandardMaterial color={screen} emissive={screen} emissiveIntensity={1.4} toneMapped={false} /></mesh>}
        </group>
      </group>
      {/* keyboard, mouse and a mug */}
      <mesh position={[0, DESK_TOP + 0.015, Z + 0.15]}><boxGeometry args={[0.55, 0.025, 0.17]} /><meshStandardMaterial color="#e9ecf1" roughness={0.5} /></mesh>
      <mesh position={[0.4, DESK_TOP + 0.015, Z + 0.16]}><boxGeometry args={[0.07, 0.025, 0.11]} /><meshStandardMaterial color="#e9ecf1" roughness={0.5} /></mesh>
      {!vacant && <mesh position={[-0.6, DESK_TOP + 0.06, Z + 0.05]}><cylinderGeometry args={[0.05, 0.045, 0.11, 14]} /><meshStandardMaterial color={team} roughness={0.5} /></mesh>}
      {/* chair (a free desk's chair is tucked in) */}
      <group position={[0, 0, vacant ? -0.15 : 0.12]} rotation={[0, Math.PI, 0]}><OfficeChair color={vacant ? '#8d95a1' : color} /></group>
    </group>
  );
}

/* ------------------------------------------------------------------ plant */
function Plant({ position }) {
  return <Furn url={PLANT_URL} fit={{ h: 1.15 }} position={position} />;
}

/* ------------------------------------------------------------- lounge area */
function Lounge({ position, rotation }) {
  return (
    <group position={position} rotation={rotation}>
      <Furn url={COUCH_URL} fit={{ w: 2.8 }} position={[0, 0, 0]} rotation={[0, 0, 0]} />
      <Plant position={[2.1, 0, 0.1]} />
    </group>
  );
}

/* A round glass meeting table ringed with team chairs, like the reference lounge. */
// where the corridor's meeting set stands (x); the rooms' corridor plants keep clear of its rug
const MEETING_X = -2;
function MeetingArea({ position }) {
  return (
    <group position={position}>
      {/* round rug under the set */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow><circleGeometry args={[2.9, 48]} /><meshStandardMaterial color="#3d4f7a" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}><ringGeometry args={[2.55, 2.68, 48]} /><meshStandardMaterial color="#d9c48f" roughness={1} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} /></mesh>
      {/* solid walnut table top with a smoked-glass centre */}
      <mesh position={[0, 0.72, 0]} castShadow><cylinderGeometry args={[1.3, 1.3, 0.07, 40]} /><meshStandardMaterial color="#6b4a2e" roughness={0.55} /></mesh>
      <mesh position={[0, 0.757, 0]}><cylinderGeometry args={[0.85, 0.85, 0.01, 40]} /><meshStandardMaterial color="#1e2633" roughness={0.1} metalness={0.3} /></mesh>
      {/* laptops, notepads and a water jug */}
      {[0, 2, 4].map((k) => {
        const a = (k / 6) * Math.PI * 2;
        return (
          <group key={'lp' + k} position={[Math.sin(a) * 0.95, 0.76, Math.cos(a) * 0.95]} rotation={[0, a + Math.PI, 0]}>
            <mesh position={[0, 0.01, 0]}><boxGeometry args={[0.42, 0.02, 0.3]} /><meshStandardMaterial color="#c9ced8" metalness={0.6} roughness={0.3} /></mesh>
            <mesh position={[0, 0.14, -0.15]} rotation={[-0.25, 0, 0]}><boxGeometry args={[0.42, 0.28, 0.015]} /><meshStandardMaterial color="#2b3242" emissive="#5b8cff" emissiveIntensity={0.25} /></mesh>
          </group>
        );
      })}
      {[1, 3, 5].map((k) => {
        const a = (k / 6) * Math.PI * 2;
        return <mesh key={'np' + k} position={[Math.sin(a) * 1.0, 0.765, Math.cos(a) * 1.0]} rotation={[0, a, 0]}><boxGeometry args={[0.22, 0.012, 0.3]} /><meshStandardMaterial color="#f7f3e6" roughness={0.9} /></mesh>;
      })}
      <mesh position={[0, 0.88, 0]}><cylinderGeometry args={[0.09, 0.11, 0.25, 16]} /><meshStandardMaterial color="#bfe3f5" transparent depthWrite={false} opacity={0.55} roughness={0.05} /></mesh>
      <mesh position={[0, 0.37, 0]}><cylinderGeometry args={[0.12, 0.2, 0.7, 18]} /><meshStandardMaterial color="#8a93a6" metalness={0.5} roughness={0.4} /></mesh>
      <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.45, 0.45, 0.06, 24]} /><meshStandardMaterial color="#8a93a6" metalness={0.5} roughness={0.4} /></mesh>
      {[...Array(6)].map((_, i) => {
        const a = (i / 6) * Math.PI * 2;
        const R = 1.95;
        return <group key={i} position={[Math.sin(a) * R, 0, Math.cos(a) * R]} rotation={[0, a + Math.PI, 0]}><OfficeChair color="#2f6fd6" /></group>;
      })}
      {/* four people in the meeting (two chairs left open) */}
      {[0, 1, 3, 4].map((i) => {
        const a = (i / 6) * Math.PI * 2, R = 1.9;
        const cols = ['#6a4ad0', '#2d9cdb', '#e08a2b', '#1D9E75'];
        return <group key={'seat' + i} position={[Math.sin(a) * R, 0.46, Math.cos(a) * R]} rotation={[0, a + Math.PI, 0]}><Robot color={cols[i % cols.length]} /></group>;
      })}
      {/* three pendant lights hanging over the table */}
      {[-0.95, 0, 0.95].map((x) => (
        <group key={'pend' + x} position={[x, 0, 0]}>
          <mesh position={[0, 3.55, 0]}><cylinderGeometry args={[0.006, 0.006, 1.3, 6]} /><meshStandardMaterial color="#2b2f36" /></mesh>
          <mesh position={[0, 2.86, 0]}><coneGeometry args={[0.17, 0.2, 18, 1, true]} /><meshStandardMaterial color="#c9a24a" metalness={0.6} roughness={0.35} side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, 2.82, 0]}><sphereGeometry args={[0.08, ...sph()]} /><meshStandardMaterial color="#fff1d0" emissive="#ffc861" emissiveIntensity={1.6} toneMapped={false} /></mesh>
        </group>
      ))}
      <Lamp position={[0, 2.9, 0]} intensity={0.45} distance={6} color="#ffe6b0" />
    </group>
  );
}

/* A water cooler: blue bottle on a white stand. */
function WaterCooler({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.55, 0]} castShadow><boxGeometry args={[0.45, 1.1, 0.45]} /><meshStandardMaterial color="#eef1f5" roughness={0.5} /></mesh>
      <mesh position={[0, 0.75, 0.23]}><boxGeometry args={[0.3, 0.14, 0.02]} /><meshStandardMaterial color="#9aa3b2" /></mesh>
      <mesh position={[-0.07, 0.73, 0.25]}><boxGeometry args={[0.05, 0.05, 0.04]} /><meshStandardMaterial color="#2d7be0" /></mesh>
      <mesh position={[0.07, 0.73, 0.25]}><boxGeometry args={[0.05, 0.05, 0.04]} /><meshStandardMaterial color="#e04b4b" /></mesh>
      <mesh position={[0, 1.38, 0]}><cylinderGeometry args={[0.19, 0.19, 0.55, 20]} /><meshStandardMaterial color="#7cc4f0" transparent depthWrite={false} opacity={0.75} roughness={0.08} /></mesh>
      <mesh position={[0, 1.68, 0]}><cylinderGeometry args={[0.06, 0.12, 0.08, 16]} /><meshStandardMaterial color="#7cc4f0" transparent depthWrite={false} opacity={0.75} /></mesh>
    </group>
  );
}

/* An office printer on a small cabinet. */
function Printer({ position, rotation = [0, 0, 0] }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.35, 0]} castShadow><boxGeometry args={[0.8, 0.7, 0.55]} /><meshStandardMaterial color="#5d6676" roughness={0.6} /></mesh>
      <mesh position={[0, 0.95, 0]} castShadow><boxGeometry args={[0.72, 0.5, 0.5]} /><meshStandardMaterial color="#e9ecf1" roughness={0.45} /></mesh>
      <mesh position={[0, 1.21, -0.05]}><boxGeometry args={[0.6, 0.02, 0.32]} /><meshStandardMaterial color="#c3c9d3" /></mesh>
      <mesh position={[0, 1.23, -0.05]}><boxGeometry args={[0.42, 0.01, 0.28]} /><meshStandardMaterial color="#ffffff" /></mesh>
      <mesh position={[0.24, 1.08, 0.26]}><boxGeometry args={[0.16, 0.1, 0.01]} /><meshStandardMaterial color="#1e2633" emissive="#3ad29f" emissiveIntensity={0.5} /></mesh>
    </group>
  );
}

/* A standing floor lamp with a warm glow. */
function FloorLamp({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.22, 0.26, 0.06, 18]} /><meshStandardMaterial color="#8a93a6" metalness={0.4} roughness={0.4} /></mesh>
      <mesh position={[0, 1.05, 0]}><cylinderGeometry args={[0.02, 0.02, 2.05, 10]} /><meshStandardMaterial color="#8a93a6" metalness={0.5} roughness={0.3} /></mesh>
      <mesh position={[0, 2.12, 0]}><coneGeometry args={[0.27, 0.36, 22, 1, true]} /><meshStandardMaterial color="#f3ead6" emissive="#ffe6b0" emissiveIntensity={0.55} side={THREE.DoubleSide} roughness={0.7} /></mesh>
      <Lamp position={[0, 2.0, 0]} intensity={0.45} distance={7} color="#ffe6b0" />
    </group>
  );
}

/* A wall-style "RIGHT NOW" status board on a stand, driven by live counts. */
function StatusScreen({ position, stats = {} }) {
  const working = stats.active || 0, waiting = stats.idle || 0, free = stats.off || 0;
  return (
    <group position={position}>
      <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.24, 0.24, 0.05, 18]} /><meshStandardMaterial color="#2b3140" /></mesh>
      <mesh position={[0, 0.75, 0]}><cylinderGeometry args={[0.04, 0.04, 1.5, 10]} /><meshStandardMaterial color="#2b3140" metalness={0.4} roughness={0.4} /></mesh>
      <group position={[0, 1.65, 0]}>
        <mesh><boxGeometry args={[1.65, 0.98, 0.06]} /><meshStandardMaterial color="#0e1526" /></mesh>
        <mesh position={[0, 0, 0.035]}><planeGeometry args={[1.54, 0.88]} /><meshStandardMaterial color="#12264d" emissive="#12264d" emissiveIntensity={0.45} toneMapped={false} /></mesh>
        <Text position={[-0.68, 0.31, 0.05]} fontSize={0.1} color="#9fb6e8" anchorX="left" anchorY="middle" letterSpacing={0.12}>RIGHT NOW</Text>
        {/* numbers in their own right-aligned column so the words line up; the last row sits inside the screen
            (it used to run past the bottom edge) */}
        {[[working, 'working now', '#58d39a', 0.1], [waiting, 'away', '#f0b24a', -0.1], [free, 'offline', '#cfd6e6', -0.3]].map(([n, word, c, y]) => (
          <group key={word}>
            <Text position={[-0.36, y, 0.05]} fontSize={0.15} color={c} anchorX="right" anchorY="middle">{String(n)}</Text>
            <Text position={[-0.27, y, 0.05]} fontSize={0.15} color={c} anchorX="left" anchorY="middle">{word}</Text>
          </group>
        ))}
      </group>
    </group>
  );
}


/* ------------------------------------------------------------ game room */
/* Two robots who are always at the pool table: one leans in with the cue, the other waits his turn. */
function PoolPlayer({ name, color, position, rotation, shooting }) {
  const arm = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    if (!arm.current) return;
    const t = st.clock.elapsedTime;
    arm.current.position.z = shooting ? 0.12 * Math.max(0, Math.sin(t * 2.2)) : 0;   // draw the cue back and strike
  });
  return (
    <group position={position} rotation={rotation}>
      <group rotation={[shooting ? 0.18 : 0, 0, 0]}><Robot color={color} /></group>
      <group ref={arm}>
        {/* the cue: aimed at the table while shooting, held upright while waiting */}
        <mesh position={shooting ? [0.18, 0.78, 0.55] : [0.32, 0.75, 0.12]} rotation={shooting ? [Math.PI / 2 - 0.12, 0, 0] : [0.08, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.022, 1.45, 8]} /><meshStandardMaterial color="#c89a5b" roughness={0.6} />
        </mesh>
      </group>
      <Billboard position={[0, 1.55, 0]}>
        <RoundedBox args={[name.length * 0.13 + 0.35, 0.3, 0.04]} radius={0.14} smoothness={3}><meshStandardMaterial color="#ffffff" /></RoundedBox>
        <Text position={[0, 0, 0.135]} fontSize={0.17} color="#2a2f3a" anchorX="center" anchorY="middle">{name}</Text>
      </Billboard>
    </group>
  );
}

function PoolTable({ position, rotation, dark }) {
  const rail = '#5a3a24';
  const cords = 4.15 - 2.55;   // the lamp hangs from the wall-top height
  return (
    <group position={position} rotation={rotation}>
      {/* a burgundy rug with a gold border */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]} receiveShadow><planeGeometry args={[6.4, 3.9]} /><meshStandardMaterial color={dark ? '#4a1d26' : '#7a2a38'} roughness={1} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}><planeGeometry args={[6.64, 4.14]} /><meshStandardMaterial color="#c8a24a" roughness={0.8} /></mesh>
      {/* billiard lamp: three green shades on a dark bar, hanging over the table */}
      <group position={[0, 2.55, 0]}>
        <mesh><boxGeometry args={[2.0, 0.06, 0.12]} /><meshStandardMaterial color="#2a2420" metalness={0.4} roughness={0.5} /></mesh>
        {[-0.85, 0.85].map((x) => <mesh key={x} position={[x, cords / 2, 0]}><cylinderGeometry args={[0.008, 0.008, cords, 6]} /><meshStandardMaterial color="#1b1b1b" /></mesh>)}
        {[-0.7, 0, 0.7].map((x) => (
          <group key={x} position={[x, -0.14, 0]}>
            <mesh><coneGeometry args={[0.24, 0.24, 20, 1, true]} /><meshStandardMaterial color="#1f6b3f" metalness={0.2} roughness={0.4} side={THREE.DoubleSide} /></mesh>
            <mesh position={[0, -0.1, 0]} rotation={[Math.PI / 2, 0, 0]}><circleGeometry args={[0.2, 20]} /><meshStandardMaterial color="#fff4d6" emissive="#ffdf9e" emissiveIntensity={dark ? 1.6 : 0.6} side={THREE.DoubleSide} /></mesh>
          </group>
        ))}
        {dark && <Lamp position={[0, -0.4, 0]} intensity={0.6} distance={4} color="#ffe6b0" />}
      </group>
      {/* a cue rack on a stand behind the table */}
      <group position={[0, 0, -1.85]}>
        <mesh position={[0, 0.85, 0]} castShadow><boxGeometry args={[1.0, 1.5, 0.06]} /><meshStandardMaterial color="#6b4a2e" roughness={0.6} /></mesh>
        <mesh position={[0, 0.05, 0.05]}><boxGeometry args={[1.1, 0.1, 0.35]} /><meshStandardMaterial color="#4a2f1d" /></mesh>
        {[-0.33, -0.11, 0.11, 0.33].map((x, i) => (
          <mesh key={x} position={[x, 0.8, 0.07]} rotation={[0.04, 0, (i - 1.5) * 0.02]}><cylinderGeometry args={[0.012, 0.02, 1.45, 8]} /><meshStandardMaterial color={i % 2 ? '#c89a5b' : '#a87a42'} roughness={0.6} /></mesh>
        ))}
      </group>
      {/* a rack of balls waiting at the far end */}
      {[[0, 0], [0.13, 0.075], [0.13, -0.075], [0.26, 0.15], [0.26, 0], [0.26, -0.15]].map(([dx, dz], i) => (
        <mesh key={`r${i}`} position={[-0.95 - dx, 0.91, dz]}><sphereGeometry args={[0.065, ...sph()]} /><meshStandardMaterial color={['#e4b400', '#2d6cdb', '#c0392b', '#1b1b1b', '#e67e22', '#27ae60'][i]} roughness={0.25} /></mesh>
      ))}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow><boxGeometry args={[2.6, 0.12, 1.4]} /><meshStandardMaterial color="#1f7a4d" roughness={0.9} /></mesh>
      <mesh position={[0, 0.87, 0.72]}><boxGeometry args={[2.78, 0.1, 0.14]} /><meshStandardMaterial color={rail} roughness={0.6} /></mesh>
      <mesh position={[0, 0.87, -0.72]}><boxGeometry args={[2.78, 0.1, 0.14]} /><meshStandardMaterial color={rail} roughness={0.6} /></mesh>
      <mesh position={[1.36, 0.87, 0]}><boxGeometry args={[0.14, 0.1, 1.6]} /><meshStandardMaterial color={rail} roughness={0.6} /></mesh>
      <mesh position={[-1.36, 0.87, 0]}><boxGeometry args={[0.14, 0.1, 1.6]} /><meshStandardMaterial color={rail} roughness={0.6} /></mesh>
      {[[-1.15, -0.55], [1.15, -0.55], [-1.15, 0.55], [1.15, 0.55]].map((p, i) => (
        <mesh key={i} position={[p[0], 0.38, p[1]]} castShadow><boxGeometry args={[0.16, 0.78, 0.16]} /><meshStandardMaterial color="#4a2f1d" /></mesh>
      ))}
      {[['#ffffff', -0.1, 0.2], ['#e4b400', 0.3, 0.0], ['#c0392b', 0.1, -0.2], ['#2d6cdb', 0.45, 0.25], ['#8e44ad', -0.35, -0.1]].map((b, i) => (
        <mesh key={i} position={[b[1], 0.91, b[2]]} castShadow><sphereGeometry args={[0.07, ...sph()]} /><meshStandardMaterial color={b[0]} roughness={0.25} metalness={0.1} /></mesh>
      ))}
    </group>
  );
}
/* A table tennis player: a robot with a paddle that swings when the ball reaches it. `hitAt` is the point in the
   rally (0..1) when this player strikes; the rally lasts RALLY seconds. */
const RALLY = 1.7;
function PingPongPlayer({ color, position, rotation, hitAt }) {
  const arm = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    if (!arm.current) return;
    const u = (st.clock.elapsedTime % RALLY) / RALLY;
    const d = Math.min(Math.abs(u - hitAt), 1 - Math.abs(u - hitAt));   // how near the moment of the hit
    arm.current.rotation.y = -0.15 + 0.9 * Math.exp(-((d * 9) ** 2));
  });
  return (
    <group position={position} rotation={rotation}>
      <Robot color={color} />
      <group ref={arm} position={[0, 0.9, 0]}>
        <group position={[0.32, 0, 0.32]} rotation={[0, 0, Math.PI / 2]}>
          <mesh><cylinderGeometry args={[0.13, 0.13, 0.025, 20]} /><meshStandardMaterial color="#c62f2f" roughness={0.6} /></mesh>
          <mesh position={[0, -0.003, 0]}><cylinderGeometry args={[0.131, 0.131, 0.012, 20]} /><meshStandardMaterial color="#1f2328" roughness={0.6} /></mesh>
          <mesh position={[-0.17, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.025, 0.025, 0.13, 8]} /><meshStandardMaterial color="#b98a55" roughness={0.6} /></mesh>
        </group>
      </group>
    </group>
  );
}

/* The table tennis corner: a rubber sports mat with court lines, the table, two players and a ball in play. */
function PingPong({ position, dark }) {
  const ball = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    if (!ball.current) return;
    const t = st.clock.elapsedTime;
    const u = (t % RALLY) / RALLY;
    const there = u < 0.5;                          // first half: left player to right player
    const s = there ? u * 2 : (u - 0.5) * 2;        // 0..1 along this shot
    const from = there ? -1.55 : 1.55;
    const x = from + (-from - from) * s;
    // high arc over the net, one bounce on the far half, then up to the paddle
    const B = 0.68;
    const y = s < B ? 1.0 + (0.8 - 1.0) * (s / B) + 0.32 * Math.sin(Math.PI * (s / B)) : 0.8 + 0.2 * ((s - B) / (1 - B)) + 0.18 * Math.sin(Math.PI * ((s - B) / (1 - B)));
    ball.current.position.set(x, y, 0.22 * Math.sin(t * 1.1));
  });
  return (
    <group position={position}>
      {/* sports mat */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
        <planeGeometry args={[6.6, 3.6]} />
        <meshStandardMaterial color={dark ? '#23394b' : '#3f7397'} roughness={0.95} />
      </mesh>
      {[[0, 1.6, 6.3, 0.06], [0, -1.6, 6.3, 0.06], [3.12, 0, 0.06, 3.26], [-3.12, 0, 0.06, 3.26]].map(([x, z, w, d], i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.036, z]}><planeGeometry args={[w, d]} /><meshBasicMaterial color="#e8f1f7" /></mesh>
      ))}
      {/* table */}
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow><boxGeometry args={[2.4, 0.06, 1.3]} /><meshStandardMaterial color="#1e4fa3" roughness={0.6} /></mesh>
      <mesh position={[0, 0.775, 0]}><boxGeometry args={[2.42, 0.02, 0.03]} /><meshStandardMaterial color="#ffffff" /></mesh>
      {[[0, 0.773, 0.64, 2.4, 0.02], [0, 0.773, -0.64, 2.4, 0.02]].map(([x, y, z, w, d], i) => (
        <mesh key={`e${i}`} position={[x, y, z]}><boxGeometry args={[w, 0.012, d]} /><meshStandardMaterial color="#ffffff" /></mesh>
      ))}
      <mesh position={[0, 0.86, 0]}><boxGeometry args={[0.02, 0.2, 1.32]} /><meshStandardMaterial color="#eef1f6" transparent depthWrite={false} opacity={0.65} side={THREE.DoubleSide} /></mesh>
      {[-0.68, 0.68].map((z) => <mesh key={z} position={[0, 0.86, z]}><boxGeometry args={[0.04, 0.22, 0.04]} /><meshStandardMaterial color="#2b3140" /></mesh>)}
      {[[-1.1, -0.55], [1.1, -0.55], [-1.1, 0.55], [1.1, 0.55]].map((p, i) => (
        <mesh key={i} position={[p[0], 0.37, p[1]]}><boxGeometry args={[0.08, 0.74, 0.08]} /><meshStandardMaterial color="#2b3140" /></mesh>
      ))}
      {/* the rally */}
      <PingPongPlayer color="#1D9E75" position={[-2.05, 0, 0]} rotation={[0, Math.PI / 2, 0]} hitAt={0} />
      <PingPongPlayer color="#e05a8a" position={[2.05, 0, 0]} rotation={[0, -Math.PI / 2, 0]} hitAt={0.5} />
      <mesh ref={ball} castShadow><sphereGeometry args={[0.045, ...sph()]} /><meshStandardMaterial color="#ff9a2e" emissive="#ff7a00" emissiveIntensity={0.25} roughness={0.4} /></mesh>
    </group>
  );
}
/* The lounge games TV: a racing game plays on the screen (drawn on a small canvas, about 12 times a second), a
   console beside it, and two robots on bean bags in front, holding controllers and leaning into the corners. */
function GameTV({ position, rotation }) {
  const screen = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 136;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { cv, g: cv.getContext('2d'), tex, last: 0 };
  }, []);
  useEffect(() => () => screen?.tex.dispose(), [screen]);
  const gamers = useRef([]);
  useFrame((st) => {
    const t = st.clock.elapsedTime;
    if (!MOTION.calm) gamers.current.forEach((g, k) => { if (g) g.rotation.z = 0.12 * Math.sin(t * 1.3 + k * 1.7); });   // fast mode: they sit still
    if (!screen || t - screen.last < (MOTION.calm ? 0.5 : 0.08)) return;   // fast mode: the game picture redraws twice a second, not 12 times
    screen.last = t;
    const { g, cv } = screen, W = cv.width, H = cv.height, hz = 48;
    const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#3a7bd5'); sky.addColorStop(1, '#a9d4ff');
    g.fillStyle = sky; g.fillRect(0, 0, W, hz);
    g.fillStyle = '#3f9a4a'; g.fillRect(0, hz, W, H - hz);
    const bend = Math.sin(t * 0.6) * 40;                       // the road curves left and right
    g.fillStyle = '#4a4f58';
    g.beginPath(); g.moveTo(W / 2 - 8 + bend, hz); g.lineTo(W / 2 + 8 + bend, hz); g.lineTo(W - 10, H); g.lineTo(10, H); g.closePath(); g.fill();
    g.fillStyle = '#f4f4f0';
    for (let k = 0; k < 7; k++) {                              // centre dashes rushing towards you
      const f = ((k / 7) + (t * 0.9) % 1 / 7) % 1, y = hz + (H - hz) * f * f, w = 1 + 4 * f;
      g.fillRect(W / 2 + bend * (1 - f * f) - w / 2, y, w, 2 + 8 * f * f);
    }
    const car = (x, c) => { g.fillStyle = c; g.fillRect(x - 14, H - 34, 28, 20); g.fillStyle = '#111'; g.fillRect(x - 15, H - 18, 7, 6); g.fillRect(x + 8, H - 18, 7, 6); g.fillStyle = '#bfe3ff'; g.fillRect(x - 9, H - 31, 18, 6); };
    car(W / 2 - 30 + Math.sin(t * 2.1) * 14, '#e04848');
    car(W / 2 + 30 + Math.sin(t * 1.7 + 1) * 14, '#2d7be0');
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, W, 16);
    g.fillStyle = '#ffffff'; g.font = 'bold 11px sans-serif';
    g.fillText(`LAP ${1 + Math.floor(t / 20) % 3}/3`, 8, 12);
    g.fillText(`${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(Math.floor(t) % 60).padStart(2, '0')}`, W - 42, 12);
    screen.tex.needsUpdate = true;
  });
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.3, 0]} castShadow><boxGeometry args={[1.7, 0.6, 0.45]} /><meshStandardMaterial color="#20283a" roughness={0.5} /></mesh>
      <mesh position={[0, 1.3, -0.02]} castShadow><boxGeometry args={[1.9, 1.08, 0.08]} /><meshStandardMaterial color="#0e1116" /></mesh>
      <mesh position={[0, 1.3, 0.03]}><planeGeometry args={[1.74, 0.92]} />
        {screen ? <meshBasicMaterial map={screen.tex} toneMapped={false} /> : <meshStandardMaterial color="#2d6cdb" emissive="#2d6cdb" emissiveIntensity={0.7} toneMapped={false} />}
      </mesh>
      {/* PS5 console (the black middle stands 5 mm proud on top, so it never flickers with the white) */}
      <mesh position={[0.55, 0.66, 0.14]} castShadow><boxGeometry args={[0.1, 0.32, 0.26]} /><meshStandardMaterial color="#f2f4f8" /></mesh>
      <mesh position={[0.55, 0.665, 0.145]}><boxGeometry args={[0.02, 0.33, 0.26]} /><meshStandardMaterial color="#111318" /></mesh>
      {/* a round rug, and two gamers on bean bags facing the TV */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 1.9]} receiveShadow><circleGeometry args={[1.45, 36]} /><meshStandardMaterial color="#3b3355" roughness={1} /></mesh>
      {[[-0.6, '#e2557a', '#7F77DD'], [0.6, '#f2c94c', '#2d9cdb']].map(([x, bag, bot], k) => (
        <group key={k} position={[x, 0, 2.0]} rotation={[0, Math.PI, 0]}>
          <mesh position={[0, 0.25, 0.05]} scale={[1, 0.55, 1]} castShadow><sphereGeometry args={[0.5, ...sph()]} /><meshStandardMaterial color={bag} roughness={0.85} /></mesh>
          <group ref={(el) => { gamers.current[k] = el; }} position={[0, 0.22, 0.1]}>
            <Robot color={bot} />
            <mesh position={[0, 0.62, 0.36]} castShadow><boxGeometry args={[0.24, 0.05, 0.12]} /><meshStandardMaterial color="#1b1e24" roughness={0.5} /></mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

/* --------------------------------------------------------- wall whiteboard */
function Whiteboard({ position }) {
  return (
    <group position={position}>
      <mesh><planeGeometry args={[2.6, 1.5]} /><meshStandardMaterial color="#ffffff" roughness={0.6} /></mesh>
      <mesh position={[0, 0.78, 0.02]}><planeGeometry args={[2.7, 0.12]} /><meshStandardMaterial color="#c9ced9" /></mesh>
      <mesh position={[-0.65, 0.18, 0.02]}><planeGeometry args={[0.95, 0.52]} /><meshBasicMaterial color="#7F77DD" /></mesh>
      <mesh position={[0.55, -0.12, 0.02]}><planeGeometry args={[1.05, 0.3]} /><meshBasicMaterial color="#2d9cdb" /></mesh>
      <mesh position={[0.4, 0.42, 0.02]}><planeGeometry args={[0.62, 0.2]} /><meshBasicMaterial color="#1D9E75" /></mesh>
    </group>
  );
}

/* --------------------------------------------------------------- station */
/* The robot (with its floating name tag) that smoothly walks between its desk and a break spot. */
/* Robots that are walking right now: id -> world position. Automatic doors look here to know when to open. */
const WALKING = new Map();
// robots that just started to walk: their parts are taken out of the joined pieces on the next frame (AutoBatch), so
// a piece never shows a copy left standing at the desk
const RELEASE = new Set();
// The status dot above a robot's head: a white disc with the status colour on top, drawn as one piece instead of two
// (24 draws fewer over the office). One shape per colour, shared by everyone; the colours ride on its corners.
const DOT_SHAPES = new Map();
const DOT_LOOK = new THREE.MeshBasicMaterial({ vertexColors: true });
const dotShape = (hex) => {
  let g = DOT_SHAPES.get(hex);
  if (g) return g;
  const back = new THREE.CircleGeometry(0.145, 20).translate(0, 0, -0.01), front = new THREE.CircleGeometry(0.1, 18);
  g = mergeGeometries([back, front], false);
  const n = back.attributes.position.count, all = g.attributes.position.count, c = new THREE.Color(hex), col = new Float32Array(all * 3);
  for (let i = 0; i < all; i++) { const w = i < n; col[i * 3] = w ? 1 : c.r; col[i * 3 + 1] = w ? 1 : c.g; col[i * 3 + 2] = w ? 1 : c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  back.dispose(); front.dispose();
  DOT_SHAPES.set(hex, g);
  return g;
};

/** The app's theme colour (brand 800) as a colour for the 3D scene. */
const themeColor = () => {
  try {
    const t = getComputedStyle(document.documentElement).getPropertyValue('--brand-800').trim().split(/[\s,]+/).map(Number);
    if (t.length >= 3 && t.every((n) => Number.isFinite(n))) return `rgb(${t[0]}, ${t[1]}, ${t[2]})`;
  } catch { /* no page */ }
  return '#3c267e';
};
const LOGO_URL = `${import.meta.env.BASE_URL || './'}logo.png`;

/** Two glass leaves that slide apart when someone walking comes near, and close again after (like a shop door). */
function SlidingDoor({ width = 2, height = 4.2, reach = 2.6 }) {
  const g = useRef(), l = useRef(), r = useRef();
  const open = useRef(0);
  const at = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    if (!g.current) return;
    g.current.getWorldPosition(at);
    let near = false;
    for (const v of WALKING.values()) { if (Math.abs(v.x - at.x) < reach && Math.abs(v.z - at.z) < reach) { near = true; break; } }
    open.current = THREE.MathUtils.damp(open.current, near ? 1 : 0, near ? 7 : 3, dt);
    if (!near && open.current < 1e-3) open.current = 0;          // shut: exactly back in place
    const shift = (width / 4) * 0.96 * open.current;
    if (l.current) l.current.position.x = -width / 4 - shift;
    if (r.current) r.current.position.x = width / 4 + shift;
    // Shut, the door is joined with the rest of the office. The moment it starts to open it is taken out of its joined
    // piece (RELEASE), so it slides open in time: before, the joined copy stayed shut for 1 to 3 seconds (up to 5 while
    // the view moved) and a robot walked through closed glass. Shut again, it is joined again.
    const ud = g.current.userData, moving = open.current > 0;
    if (moving && !ud.noBatch) { ud.noBatch = true; RELEASE.add(g.current); }
    else if (!moving && ud.noBatch) ud.noBatch = false;
  });
  const leaf = (ref, x) => (
    <group ref={ref} position={[x, 0, 0]}>
      <mesh position={[0, height / 2, 0]}><planeGeometry args={[width / 2 - 0.04, height - 0.12]} /><meshStandardMaterial color="#bfe4f2" transparent opacity={0.28} roughness={0.05} metalness={0.25} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <mesh position={[x < 0 ? width / 4 - 0.08 : -width / 4 + 0.08, height / 2, 0.04]}><boxGeometry args={[0.04, 0.8, 0.04]} /><meshStandardMaterial color="#c9ced6" metalness={0.7} roughness={0.3} /></mesh>
    </group>
  );
  return <group ref={g}>{leaf(l, -width / 4)}{leaf(r, width / 4)}</group>;
}

const WALK_SPEED = 1.7; // units per second — a brisk walk, so the trip out to the stalls isn't slow

/**
 * Where a robot is `secs` seconds into its trip: out (desk → waypoints → spot) or back (spot → waypoints → desk).
 * Returns { x, z, stage } — stage as MovingRobot counts it (waypoints passed on the way out).
 */
function placeOnTrip(home, wp, dest, out, secs) {
  const pts = out ? [home, ...wp, dest] : [dest, ...[...wp].reverse(), home];
  let left = Math.max(0, secs) * WALK_SPEED;
  for (let j = 0; j < pts.length - 1; j++) {
    const a = pts[j], b = pts[j + 1];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (left < len) {
      const f = len ? left / len : 0;
      return { x: a[0] + (b[0] - a[0]) * f, z: a[2] + (b[2] - a[2]) * f, stage: out ? j : wp.length - j };
    }
    left -= len;
  }
  const end = pts[pts.length - 1];
  return { x: end[0], z: end[2], stage: out ? wp.length : 0 };
}

function MovingRobot({ worker, home, waypoints = [], target, out, since, hover, picked = false }) {
  const ref = useRef();
  const card = useRef(null);      // the hover name card
  // short enough to fit between two desks: "Prince Vala", but "Mohammedali Rangwala" -> "Mohammedali R."
  const floorName = useMemo(() => {
    const parts = String(worker.name || '').trim().split(/\s+/);
    const full = parts.join(' ');
    if (full.length <= 13) return full;
    const short = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : full;
    return short.length <= 14 ? short : `${short.slice(0, 12)}…`;
  }, [worker.name]);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  // the same object every render, so the walking flag below stays; full quality never joins it (it hovers and looks around)
  const flags = useMemo(() => ({ walker: true, noBatch: !MOTION.calm }), []);
  useEffect(() => () => { WALKING.delete(worker.id); }, [worker.id]);
  useFrame((state, dt) => {
    if (!ref.current) return;
    const p = ref.current.position;
    // the name card follows the zoom a little: a bit bigger close up, a bit smaller far away, never huge
    if (card.current) {
      ref.current.getWorldPosition(tmp);
      const k = Math.min(1.15, Math.max(0.75, 70 / Math.max(1, state.camera.position.distanceTo(tmp))));
      card.current.style.transform = `translateY(-50%) scale(${k.toFixed(3)})`;
    }
    // Where the robot is comes straight from the real clock every frame (not from adding up small steps), so the
    // walk stays smooth and on time even on a slow computer, and the office keeps going while this page is closed
    // or in another tab. The trip follows the fixed chain of doorways:
    //   desk → aisle lane → department door → entrance door → (outside) target, and back.
    let moving = false;
    if (target && since) {
      const secs = (Date.now() - since) / 1000;
      const at = placeOnTrip(home, waypoints, target, !!out, secs);
      const ahead = placeOnTrip(home, waypoints, target, !!out, secs + 0.08);
      const dx = ahead.x - at.x, dz = ahead.z - at.z;
      p.x = at.x; p.z = at.z;
      if (dx * dx + dz * dz > 1e-6) {
        moving = true;
        ref.current.rotation.y = Math.atan2(dx, dz);                          // face the way we're walking
        ref.current.position.y = 0.04 * Math.abs(Math.sin(secs * 9));          // subtle walking bob
      }
    } else { p.x = home[0]; p.z = home[2]; }
    // development only: window.__ws3dStep = { name, dx, dz, still } moves one robot aside, walking or standing (checks
    // the walk switch, the return into its joined piece and the doors)
    if (import.meta.env.DEV && window.__ws3dStep?.name === worker.name) {
      const s = window.__ws3dStep; p.x = home[0] + (s.dx || 0); p.z = home[2] + (s.dz || 0); moving = !s.still;
    }
    if (moving) { ref.current.getWorldPosition(pos); WALKING.set(worker.id, pos); } else WALKING.delete(worker.id);
    if (!moving) {
      ref.current.position.y = 0;
      const ry = THREE.MathUtils.damp(ref.current.rotation.y, 0, 4, dt); // settle facing the camera
      ref.current.rotation.y = Math.abs(ry) < 1e-4 ? 0 : ry;
    }
    // Fast mode: standing still (at the desk or on a break) the robot is joined with the rest of the office like any
    // other part. The moment it starts to walk it is taken out again (RELEASE), and stays out until it has settled.
    const ud = ref.current.userData, still = MOTION.calm && !moving && ref.current.rotation.y === 0;
    if (!still && !ud.noBatch) { ud.noBatch = true; RELEASE.add(ref.current); }
    else if (still && ud.noBatch) ud.noBatch = false;
  });
  return (
    <group ref={ref} position={home} userData={flags}>
      <Robot color={worker.color} />
      {/* soft team-coloured ring on the floor, brighter on hover (like the reference); never joined, so hover shows at once */}
      <mesh position={[0, 0.032, 0]} rotation={[-Math.PI / 2, 0, 0]} userData={{ noBatch: true }}>
        <ringGeometry args={picked ? [0.5, 0.78, 44] : [0.5, 0.64, 44]} />
        <meshBasicMaterial color={picked ? '#7F77DD' : worker.color} transparent depthWrite={false} opacity={hover || picked ? 0.9 : 0.32} />
      </mesh>
      {/* name tag on the floor, in the gap before the next desk (the full name shows on hover) */}
      <group position={[0, 0, 0.74]}>
        <RoundedBox args={[floorName.length * 0.112 + 0.34, 0.02, 0.34]} radius={0.009} smoothness={2} position={[0, 0.07, 0]}>
          <meshStandardMaterial color="#ffffff" roughness={0.6} />
        </RoundedBox>
        <mesh position={[-(floorName.length * 0.112 + 0.34) / 2 + 0.09, 0.085, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.05, 16]} /><meshBasicMaterial color={worker.color} /></mesh>
        <Text position={[0.05, 0.086, 0]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.19} color="#2a2f3a" anchorX="center" anchorY="middle">
          {floorName}
        </Text>
      </group>
      {/* name card while the pointer is over this person */}
      {hover && <HoverCard worker={worker} cardRef={card} />}
      {/* small status dot floating above the head (it turns to face the camera, so it is never joined) */}
      <Billboard position={[0, 1.95, 0]} userData={{ noBatch: true }}>
        <mesh geometry={dotShape(STATUS[worker.status].dot)} material={DOT_LOOK} />
      </Billboard>
    </group>
  );
}

/** The name card while the pointer is over a person: follows the app theme, sits under the page's buttons and cards. */
function HoverCard({ worker, cardRef }) {
  const dark = document.documentElement.classList.contains('dark');
  const live = LIVE.get(Number(worker.userId));
  const on = live?.live ? (live.title || live.host) : '';
  const state = worker.att === 'Absent' ? 'Not in today' : worker.status === 'active' ? 'Working now' : worker.status === 'idle' ? 'Away from desk' : 'Offline';
  return (
    <Html position={[0, 2.5, 0]} center zIndexRange={[19, 0]} style={{ pointerEvents: 'none' }}>
      <div ref={cardRef} style={{ transformOrigin: 'center bottom', minWidth: 190, maxWidth: 260, padding: '10px 14px', background: dark ? '#1b1f2a' : '#ffffff', borderRadius: 14, border: `1px solid ${dark ? 'rgba(127,119,221,.35)' : '#ddd6f3'}`, boxShadow: '0 10px 28px rgba(40,20,90,.22)', font: '14px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif', color: dark ? '#eef1f6' : '#1f1b2e', whiteSpace: 'nowrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16 }}>
          <span style={{ width: 10, height: 10, borderRadius: 5, background: worker.att === 'Absent' ? '#e05555' : STATUS[worker.status].dot, flex: 'none' }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{worker.name}</span>
        </div>
        <div style={{ color: dark ? '#a9a3c4' : '#7a7391', fontSize: 13, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis' }}>{[worker.role, worker.studio].filter(Boolean).join(' · ')}</div>
        <div style={{ marginTop: 6 }}>{state}{worker.att === 'Late' ? ' · came late' : ''}</div>
        {on && <div style={{ marginTop: 4, fontSize: 12, color: dark ? '#b8c0d0' : '#475569', overflow: 'hidden', textOverflow: 'ellipsis' }}>On: {on}</div>}
        <div style={{ marginTop: 6, color: dark ? '#b7adff' : '#4c2889', fontWeight: 700 }}>Click for details and chat</div>
      </div>
    </Html>
  );
}

/** Who has their card open, as a tiny store: only that person's desk redraws (their floor ring lights up). */
const PICKED = (() => {
  let id = null; const fns = new Set();
  return { get: () => id, set: (v) => { if (v !== id) { id = v; fns.forEach((f) => f()); } }, subscribe: (f) => { fns.add(f); return () => fns.delete(f); } };
})();

const Workstation = React.memo(function Workstation({ worker, onSelect, breaks, spots, ox = 0 }) {
  const id = Number(worker.id);
  const trip = useSyncExternalStore(useMemo(() => (fn) => breaks.subscribe(id, fn), [breaks, id]), () => breaks.get(id));
  const spot = trip ? spots[trip.spot] : null;
  const [hover, setHover] = useState(false);
  const picked = useSyncExternalStore(PICKED.subscribe, () => PICKED.get() === id);
  // the hand pointer never stays stuck when this desk goes away while the mouse is on it
  useEffect(() => () => { if (document.body.style.cursor === 'pointer') document.body.style.cursor = ''; }, []);
  // Desks stand along the side walls, turned sideways: on the left the person sits on the walkway side (+x),
  // on the right on the other side (-x). So everyone has open floor behind them, and the middle stays a walkway.
  const side = worker.side || 1;               // 1 = left half of the room, -1 = right half
  const home = [side * 0.78, 0, 0.3];
  // worker.x is relative to the studio centre; ox is the studio's world x, so the walk target is in local space
  const target = spot ? [spot[0] - (ox + worker.x), 0, spot[2] - worker.z] : null;
  // the department's own door sits at studio-local [0, 0, 5]; convert to this desk's local frame
  const door = [-worker.x, 0, 5 - worker.z];
  // walk straight forward along the open lane behind the chairs to the front of the room, then to the door —
  // so the robot never walks over a desk / computer
  const lane = [home[0], 0, 4.2 - worker.z];
  // the building's single entrance/exit sits at world [20, 0, 13]; convert to this desk's local frame.
  // Break spots are all outside, so every robot leaves through: lane → dept door → entrance → outside.
  const exitDoor = [20 - (ox + worker.x), 0, 13 - worker.z];
  const waypoints = [lane, door, exitDoor];
  return (
    <group
      position={[worker.x, 0, worker.z]}
      onClick={(e) => { e.stopPropagation(); onSelect(worker); }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
    >
      <group rotation={[0, side * Math.PI / 2, 0]}><Desk status={worker.status} color={worker.color} att={worker.att} userId={worker.userId} /></group>
      <MovingRobot worker={worker} home={home} waypoints={waypoints} target={target} out={!!trip?.out} since={trip?.since || 0} hover={hover} picked={picked} />
      {/* attendance tag over the desk: only while the mouse is on this person; otherwise the desk colour tells it */}
      {hover && worker.att === 'Absent' && (
        <Billboard position={[side * -0.75, 1.75, 0]} scale={0.7}>
          <RoundedBox args={[2.9, 0.56, 0.08]} radius={0.27} smoothness={4} position={[0, 0, -0.03]}><meshBasicMaterial color="#c62f2f" /></RoundedBox>
          <Text position={[0, 0, 0.245]} fontSize={0.23} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.02}>NOT IN TODAY</Text>
        </Billboard>
      )}
      {hover && worker.att === 'Late' && (
        <Billboard position={[side * -0.75, 1.75, 0]} scale={0.7}>
          <RoundedBox args={[2.6, 0.56, 0.08]} radius={0.27} smoothness={4} position={[0, 0, -0.03]}><meshBasicMaterial color="#e08a2b" /></RoundedBox>
          <Text position={[0, 0, 0.245]} fontSize={0.23} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.02}>CAME IN LATE</Text>
        </Billboard>
      )}
    </group>
  );
});

/* Break-time rotation, worked out from the real clock (not from when this page opened), so the office carries on
   while the app is closed or another tab is open, and everyone watching sees the same thing.
   Each break spot runs in turns of SLOT; each day people are split among the spots, and each turn one of a spot's
   people who is not actively working goes out for a while, then walks back.
   Returns workerId -> { spot, out, since }: out = on the way out / at the spot since `since`, otherwise walking back
   since `since` (the moment the break ended). */
const SLOT = 130000;
const hash01 = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000003) / 1000003;
};
function breakPlan(workers, spotCount, now) {
  const out = {};
  if (!spotCount || !workers.length) return out;
  const day = Math.floor(now / 86400000);
  const groups = Array.from({ length: spotCount }, () => []);
  workers.forEach((w) => groups[Math.floor(hash01(`g${w.id}:${day}`) * spotCount)].push(w));
  const turn = (i, k) => {
    const from = k * SLOT + (i * SLOT) / spotCount;
    // only people who came in today take a break (someone not checked in is not walking around the office)
    const ready = groups[i].filter((w) => w.status !== 'active' && w.att !== 'Absent');
    if (!ready.length || hash01(`u${i}:${k}`) < 0.15) return null;          // now and then a spot stays empty
    const who = ready.slice().sort((a, b) => hash01(`p${a.id}:${i}:${k}`) - hash01(`p${b.id}:${i}:${k}`))[0];
    const start = from + hash01(`s${i}:${k}`) * 8000;
    // long enough to walk all the way out, stand at the stall a while, and walk back
    return { id: who.id, start, end: start + 80000 + hash01(`d${i}:${k}`) * 35000 };
  };
  for (let i = 0; i < spotCount; i++) {
    const k = Math.floor((now - (i * SLOT) / spotCount) / SLOT);
    for (const kk of [k - 1, k]) {                                            // this turn, and the last one's walk back
      const t = turn(i, kk);
      if (!t || now < t.start) continue;
      out[t.id] = now < t.end ? { spot: i, out: true, since: t.start } : { spot: i, out: false, since: t.end };
    }
  }
  return out;
}
/**
 * Who is out on a break, as a small store: each person's desk listens for its own person only, so a break that
 * starts or ends redraws that one person, not the whole office (that took 100+ ms each time on fast PCs).
 */
function useBreakRotation(workers, spotCount) {
  const store = useRef(null);
  if (!store.current) {
    const plan = new Map(), keys = new Map(), listeners = new Map();
    store.current = {
      get: (id) => plan.get(id) || null,
      subscribe: (id, fn) => {
        if (!listeners.has(id)) listeners.set(id, new Set());
        listeners.get(id).add(fn);
        return () => listeners.get(id)?.delete(fn);
      },
      apply: (m) => {
        const changed = [];
        for (const id of plan.keys()) if (!(id in m)) { plan.delete(id); keys.delete(id); changed.push(id); }
        for (const [k, v] of Object.entries(m)) {
          const id = Number(k), key = JSON.stringify(v);
          if (keys.get(id) !== key) { keys.set(id, key); plan.set(id, v); changed.push(id); }
        }
        changed.forEach((id) => listeners.get(id)?.forEach((fn) => fn()));
      },
    };
  }
  useEffect(() => {
    const tick = () => { if (!document.hidden) store.current.apply(breakPlan(workers, spotCount, Date.now())); };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [workers, spotCount]);
  return store.current;
}

/* roadside chai (tea) stall — where staff grab tea on a break */
/* What each stall serves, small enough to sit on the counter. */
const SERVE = {
  chai: () => (<group>
    <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.06, 0.045, 0.12, 12]} /><meshStandardMaterial color="#efe9df" /></mesh>
    <mesh position={[0, 0.115, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.055, 12]} /><meshStandardMaterial color="#b07a45" /></mesh>
  </group>),
  dosa: () => (<group>
    <mesh position={[0, 0.01, 0]}><cylinderGeometry args={[0.24, 0.22, 0.02, 20]} /><meshStandardMaterial color="#5c9c4a" /></mesh>
    <mesh position={[0, 0.07, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.06, 0.06, 0.42, 12]} /><meshStandardMaterial color="#d8973a" /></mesh>
    <mesh position={[0.1, 0.04, 0.13]}><cylinderGeometry args={[0.05, 0.04, 0.04, 10]} /><meshStandardMaterial color="#f1efe6" /></mesh>
  </group>),
  paan: () => (<group>
    <mesh position={[0, 0.04, 0]} rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[0.09, 0.08, 3]} /><meshStandardMaterial color="#3f8f3a" roughness={0.6} /></mesh>
    <mesh position={[0, 0.085, 0]}><sphereGeometry args={[0.015, 6, 6]} /><meshStandardMaterial color="#c0281f" /></mesh>
  </group>),
  puri: () => (<group>
    <mesh position={[0, 0.01, 0]}><cylinderGeometry args={[0.18, 0.15, 0.03, 16]} /><meshStandardMaterial color="#c9ced6" metalness={0.6} roughness={0.3} /></mesh>
    {[[0, 0], [0.08, 0.05], [-0.08, 0.05], [0.04, -0.07], [-0.05, -0.06], [0.1, -0.03]].map(([x, z], i) => <mesh key={i} position={[x, 0.05, z]}><sphereGeometry args={[0.04, 8, 6]} /><meshStandardMaterial color="#d9a24a" /></mesh>)}
  </group>),
  noodles: () => (<group>
    <mesh position={[0, 0.07, 0]}><cylinderGeometry args={[0.09, 0.065, 0.14, 4]} /><meshStandardMaterial color="#f4f1ea" /></mesh>
    <mesh position={[0, 0.15, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}><circleGeometry args={[0.085, 4]} /><meshStandardMaterial color="#e8b45a" /></mesh>
    <mesh position={[0.03, 0.2, 0]} rotation={[0, 0, 0.25]}><cylinderGeometry args={[0.006, 0.006, 0.18, 5]} /><meshStandardMaterial color="#c89a5b" /></mesh>
  </group>),
};

/* The person who runs a stall: stands behind the counter in a cap, cooks at `cook` (bobbing and stirring),
   then carries the finished plate or cup to the front of the counter, where it waits for the customer, again and again. */
function Vendor({ x = 0, cook = [-0.5, 1.2, 0], item, color = '#f2efe6', cap = '#ffffff', period = 6, offset = 0 }) {
  const body = useRef(), food = useRef(), spoon = useRef();
  const Item = SERVE[item];
  const front = [x + 0.25, 1.19, 0.42];
  useFrame((st) => {
    if (MOTION.calm) {                      // fast mode: a still, resting pose (no food stuck in mid-air), so it can be joined
      if (body.current) { body.current.position.y = 0.45; body.current.rotation.y = 0; }
      if (spoon.current) spoon.current.visible = false;
      if (food.current) food.current.visible = false;
      return;
    }
    const t = (st.clock.elapsedTime + offset) % period, f = t / period;
    if (body.current) {
      body.current.position.y = 0.45 + (f < 0.45 ? 0.03 * Math.abs(Math.sin(t * 8)) : 0);
      body.current.rotation.y = f < 0.45 ? -0.35 : f < 0.65 ? 0.25 : 0;           // turns to the stove, then to the customer
    }
    if (spoon.current) { spoon.current.rotation.z = f < 0.45 ? 0.6 * Math.sin(t * 7) : 0; spoon.current.visible = f < 0.45; }
    if (food.current) {
      if (f < 0.4) { food.current.visible = false; return; }
      food.current.visible = true;
      const k = Math.min(1, (f - 0.4) / 0.22), e = k * k * (3 - 2 * k);
      food.current.position.set(cook[0] + (front[0] - cook[0]) * e, cook[1] + (front[1] - cook[1]) * e + 0.18 * Math.sin(Math.PI * e), cook[2] + (front[2] - cook[2]) * e);
    }
  });
  return (
    <group>
      <group ref={body} position={[x, 0.45, -0.95]}>
        <Robot color={color} />
        <mesh position={[0, 1.2, 0]}><cylinderGeometry args={[0.2, 0.18, 0.2, 16]} /><meshStandardMaterial color={cap} roughness={0.7} /></mesh>
        <group ref={spoon} position={[-0.25, 0.65, 0.35]}><mesh position={[0, 0.15, 0]}><cylinderGeometry args={[0.012, 0.012, 0.35, 6]} /><meshStandardMaterial color="#c7ccd4" metalness={0.6} /></mesh></group>
      </group>
      <group ref={food} visible={false}>{Item && <Item />}</group>
    </group>
  );
}

/* A seated or standing guest who keeps lifting food or a drink to their mouth — a customer actually eating / drinking.
   `act`: 'eat' holds a snack or cup, 'drink' holds a glass; the right arm swings up to the mouth and back on a loop,
   the body leaning in a touch (down to eat, head back to sip). The figure reuses Robot (with its right arm hidden). */
function Guest({ position = [0, 0, 0], rotation = [0, 0, 0], color = '#6a4ad0', act = 'eat', item = 'snack', food = '#e3a94a', drink = 'cocktail', drinkColor = '#ff6b9a', period = 3.4, offset = 0 }) {
  const arm = useRef(), lean = useRef();
  const phase = useMemo(() => offset + Math.random() * period, [offset, period]);
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    const t = st.clock.elapsedTime + phase;
    const c = (Math.sin((t / period) * Math.PI * 2) + 1) / 2;
    const up = c * c * (3 - 2 * c);                       // smooth 0→1→0 raise
    if (arm.current) arm.current.rotation.x = -0.1 - up * 2.2;
    if (lean.current) lean.current.rotation.x = (act === 'drink' ? -0.14 : 0.1) * up;
  });
  const held = act === 'drink'
    ? <Drink kind={drink} color={drinkColor} position={[0, -0.56, 0.06]} />
    : item === 'cup'
      ? <group position={[0, -0.52, 0.06]}><mesh><cylinderGeometry args={[0.06, 0.05, 0.13, 12]} /><meshStandardMaterial color="#efe9df" roughness={0.6} /></mesh><mesh position={[0, 0.07, 0]}><cylinderGeometry args={[0.062, 0.062, 0.015, 12]} /><meshStandardMaterial color={food} roughness={0.5} /></mesh></group>
      : <group position={[0, -0.5, 0.06]}><mesh><cylinderGeometry args={[0.1, 0.1, 0.02, 14]} /><meshStandardMaterial color="#f3efe6" roughness={0.6} /></mesh><mesh position={[0, 0.05, 0]}><sphereGeometry args={[0.055, 10, 8]} /><meshStandardMaterial color={food} roughness={0.75} /></mesh></group>;
  return (
    <group position={position} rotation={rotation}>
      <group scale={0.68}>
        <group ref={lean}>
          <Robot color={color} oneArm />
          <group ref={arm} position={[0.37, 0.92, 0.04]}>
            <RoundedBox args={[0.15, 0.42, 0.17]} radius={0.07} smoothness={3} position={[0, -0.21, 0]} castShadow><meshStandardMaterial color={color} metalness={0.2} roughness={0.5} /></RoundedBox>
            <mesh position={[0, -0.44, 0.03]} castShadow><sphereGeometry args={[0.1, ...sph()]} /><meshStandardMaterial color="#c7ccd6" metalness={0.3} roughness={0.5} /></mesh>
            {held}
          </group>
        </group>
      </group>
    </group>
  );
}

/* warm string of bulbs under a stall awning — glows at night, pure emissive so it costs no extra light */
function StallLights({ y = 2.34, z = 0.82, span = 2.6, n = 9, color = '#ffcf7a' }) {
  return Array.from({ length: n }).map((_, i) => {
    const x = -span / 2 + (span / (n - 1)) * i;
    return (
      <mesh key={i} position={[x, y - (i % 2) * 0.06, z]}>
        <sphereGeometry args={[0.045, 8, 6]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.5} roughness={0.4} toneMapped={false} />
      </mesh>
    );
  });
}

function TeaStall({ position, rotation = [0, 0, 0] }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.55, 0]} castShadow><boxGeometry args={[2.6, 1.1, 1.1]} /><meshStandardMaterial color="#8a5a32" roughness={0.8} /></mesh>
      <mesh position={[0, 1.15, 0]}><boxGeometry args={[2.7, 0.08, 1.2]} /><meshStandardMaterial color="#b5894f" roughness={0.6} /></mesh>
      {[[-1.2, 0.6], [1.2, 0.6], [-1.2, -0.6], [1.2, -0.6]].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.5, z]}><cylinderGeometry args={[0.05, 0.05, 1.8, 10]} /><meshStandardMaterial color="#6b5030" /></mesh>
      ))}
      {/* striped awning */}
      <mesh position={[0, 2.45, 0]} rotation={[-0.18, 0, 0]}><boxGeometry args={[2.9, 0.08, 1.6]} /><meshStandardMaterial color="#d7452f" roughness={0.6} /></mesh>
      <mesh position={[0, 2.52, 0.78]} rotation={[-0.18, 0, 0]}><boxGeometry args={[2.9, 0.34, 0.04]} /><meshStandardMaterial color="#f2e3c0" roughness={0.6} /></mesh>
      {/* steel urn, kettle, cups */}
      <mesh position={[-0.7, 1.45, 0]}><cylinderGeometry args={[0.22, 0.26, 0.5, 18]} /><meshStandardMaterial color="#c7ccd4" metalness={0.7} roughness={0.3} /></mesh>
      <mesh position={[0.2, 1.33, 0.12]}><sphereGeometry args={[0.16, ...sph()]} /><meshStandardMaterial color="#d7dbe2" metalness={0.6} roughness={0.35} /></mesh>
      <Vendor item="chai" cook={[-0.7, 1.22, 0.2]} color="#d7452f" period={5} />
      {[0, 1, 2].map((i) => <mesh key={i} position={[0.55 + i * 0.22, 1.22, 0.32]}><cylinderGeometry args={[0.05, 0.04, 0.09, 10]} /><meshStandardMaterial color="#efe9df" /></mesh>)}
      <StallLights span={2.6} />
      <Billboard position={[0, 3.15, 0]}>
        <RoundedBox args={[2.1, 0.6, 0.08]} radius={0.28} smoothness={4}><meshStandardMaterial color="#1f6f3a" metalness={0.2} roughness={0.5} /></RoundedBox>
        <Text position={[0, 0, 0.255]} fontSize={0.33} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.05}>CHAI · TEA</Text>
      </Billboard>
    </group>
  );
}

/* paan & bidi kiosk — the other break-time stop */
function PaanShop({ position, rotation = [0, 0, 0] }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.55, 0]} castShadow><boxGeometry args={[2.4, 1.1, 1.0]} /><meshStandardMaterial color="#7a3f5a" roughness={0.8} /></mesh>
      <mesh position={[0, 1.15, 0]}><boxGeometry args={[2.5, 0.08, 1.1]} /><meshStandardMaterial color="#9c5a74" roughness={0.6} /></mesh>
      <mesh position={[0, 1.44, 0]}><boxGeometry args={[2.3, 0.5, 0.9]} /><meshStandardMaterial color="#cfe8f5" transparent opacity={0.22} roughness={0.05} metalness={0.2} depthWrite={false} /></mesh>
      {['#e0b23a', '#2d9cdb', '#d14b4b', '#1D9E75', '#e08a2b'].map((c, i) => (
        <mesh key={i} position={[-0.9 + i * 0.45, 1.8, 0]}><cylinderGeometry args={[0.12, 0.12, 0.3, 12]} /><meshStandardMaterial color={c} roughness={0.5} /></mesh>
      ))}
      {[[-1.1, 0.5], [1.1, 0.5], [-1.1, -0.5], [1.1, -0.5]].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.5, z]}><cylinderGeometry args={[0.05, 0.05, 1.8, 10]} /><meshStandardMaterial color="#5a3a46" /></mesh>
      ))}
      <mesh position={[0, 2.45, 0]} rotation={[-0.18, 0, 0]}><boxGeometry args={[2.7, 0.08, 1.4]} /><meshStandardMaterial color="#e0b23a" roughness={0.6} /></mesh>
      <StallLights y={2.3} z={0.72} span={2.4} n={8} color="#ffe0a0" />
      <Vendor item="paan" cook={[-0.3, 1.19, 0.05]} color="#8a2d5a" cap="#e0b23a" period={4.5} offset={1.3} />
      <Billboard position={[0, 3.1, 0]}>
        <RoundedBox args={[2.4, 0.6, 0.08]} radius={0.28} smoothness={4}><meshStandardMaterial color="#8a2d5a" metalness={0.2} roughness={0.5} /></RoundedBox>
        <Text position={[0, 0, 0.255]} fontSize={0.3} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.04}>PAAN · BIDI</Text>
      </Billboard>
    </group>
  );
}

/* a street-food stall's frame: counter, four poles, awning and a sign; the food on top is passed as children */
function StallFrame({ position, rotation = [0, 0, 0], body, top, awning, edge, pole = '#5a4632', sign, signColor, wheels, children }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.6, 0]} castShadow><boxGeometry args={[2.6, 1.0, 1.1]} /><meshStandardMaterial color={body} roughness={0.8} /></mesh>
      <mesh position={[0, 1.14, 0]}><boxGeometry args={[2.7, 0.08, 1.2]} /><meshStandardMaterial color={top} roughness={0.6} /></mesh>
      {wheels && [[-0.9, 0.58], [0.9, 0.58], [-0.9, -0.58], [0.9, -0.58]].map(([x, z], i) => (
        <mesh key={`w${i}`} position={[x, 0.22, z]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.22, 0.22, 0.08, 16]} /><meshStandardMaterial color="#2a2a2e" roughness={0.7} /></mesh>
      ))}
      {[[-1.2, 0.6], [1.2, 0.6], [-1.2, -0.6], [1.2, -0.6]].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.5, z]}><cylinderGeometry args={[0.05, 0.05, 1.8, 10]} /><meshStandardMaterial color={pole} /></mesh>
      ))}
      <mesh position={[0, 2.45, 0]} rotation={[-0.18, 0, 0]}><boxGeometry args={[2.9, 0.08, 1.6]} /><meshStandardMaterial color={awning} roughness={0.6} /></mesh>
      <mesh position={[0, 2.52, 0.78]} rotation={[-0.18, 0, 0]}><boxGeometry args={[2.9, 0.34, 0.04]} /><meshStandardMaterial color={edge} roughness={0.6} /></mesh>
      <StallLights span={2.6} />
      {children}
      <Billboard position={[0, 3.15, 0]}>
        <RoundedBox args={[sign.length * 0.2 + 0.9, 0.6, 0.08]} radius={0.28} smoothness={4}><meshStandardMaterial color={signColor} metalness={0.2} roughness={0.5} /></RoundedBox>
        <Text position={[0, 0, 0.255]} fontSize={0.3} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.04}>{sign}</Text>
      </Billboard>
    </group>
  );
}

/* Chinese stall: a wok on the fire, noodle boxes and red lanterns */
function ChineseShop(props) {
  return (
    <StallFrame {...props} body="#a8231f" top="#d9a62e" awning="#e2b52f" edge="#c0281f" pole="#5a1a16" sign="CHINESE · NOODLES" signColor="#b3261e">
      <mesh position={[-0.6, 1.3, 0]} rotation={[Math.PI, 0, 0]}><sphereGeometry args={[0.32, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#2b2b2f" metalness={0.6} roughness={0.4} side={THREE.DoubleSide} /></mesh>
      <mesh position={[-0.6, 1.33, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.28, 18]} /><meshStandardMaterial color="#e8b45a" roughness={0.7} /></mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0.3 + i * 0.3, 1.3, 0.25]}><boxGeometry args={[0.2, 0.24, 0.2]} /><meshStandardMaterial color="#f4f1ea" roughness={0.7} /></mesh>
      ))}
      <Vendor item="noodles" cook={[-0.6, 1.3, 0]} color="#b3261e" period={6} offset={2.1} />
      {[-0.9, 0, 0.9].map((x, i) => (
        <group key={`l${i}`} position={[x, 2.05, 0.72]}>
          <mesh position={[0, 0.17, 0]}><cylinderGeometry args={[0.01, 0.01, 0.2, 6]} /><meshStandardMaterial color="#3a2a1a" /></mesh>
          <mesh><sphereGeometry args={[0.15, ...sph()]} /><meshStandardMaterial color="#e23a2c" emissive="#b31d12" emissiveIntensity={0.35} roughness={0.5} /></mesh>
        </group>
      ))}
    </StallFrame>
  );
}

/* pani puri cart: a glass box of puris, the pani pot and the masala bowl */
function PaniPuriCart(props) {
  return (
    <StallFrame {...props} wheels body="#1f5f9a" top="#c9ced6" awning="#f0f0f0" edge="#2d9cdb" pole="#6b7380" sign="PANI PURI" signColor="#1f6fb5">
      <mesh position={[-0.55, 1.42, 0]}><boxGeometry args={[0.9, 0.5, 0.7]} /><meshStandardMaterial color="#cfe8f5" transparent opacity={0.25} roughness={0.05} metalness={0.2} depthWrite={false} /></mesh>
      {Array.from({ length: 9 }).map((_, i) => (
        <mesh key={i} position={[-0.85 + (i % 3) * 0.3, 1.27 + Math.floor(i / 3) * 0.09, -0.15 + (i % 2) * 0.25]}><sphereGeometry args={[0.08, 10, 8]} /><meshStandardMaterial color="#d9a24a" roughness={0.8} /></mesh>
      ))}
      <mesh position={[0.45, 1.42, 0]}><cylinderGeometry args={[0.24, 0.2, 0.46, 18]} /><meshStandardMaterial color="#c7ccd4" metalness={0.7} roughness={0.3} /></mesh>
      <mesh position={[0.45, 1.66, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.22, 18]} /><meshStandardMaterial color="#5a8a3a" roughness={0.6} /></mesh>
      <Vendor item="puri" cook={[-0.55, 1.2, 0]} color="#1f6fb5" period={5.5} offset={0.7} />
      <mesh position={[0.95, 1.24, 0.25]}><cylinderGeometry args={[0.16, 0.12, 0.12, 16]} /><meshStandardMaterial color="#b5552b" roughness={0.7} /></mesh>
    </StallFrame>
  );
}

/* dosa stall: the big flat tawa with a dosa on it, a rolled dosa, chutney and sambar pots */
function DosaShop(props) {
  return (
    <StallFrame {...props} body="#2f6b3a" top="#8a6a3a" awning="#f2a12e" edge="#2f6b3a" pole="#4a3a22" sign="DOSA · IDLI" signColor="#256b35">
      <mesh position={[-0.45, 1.22, 0]}><cylinderGeometry args={[0.55, 0.55, 0.05, 28]} /><meshStandardMaterial color="#1e1e22" metalness={0.6} roughness={0.45} /></mesh>
      <mesh position={[-0.45, 1.255, 0]}><cylinderGeometry args={[0.4, 0.4, 0.01, 24]} /><meshStandardMaterial color="#e3a94a" roughness={0.8} /></mesh>
      <mesh position={[0.4, 1.26, 0.2]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.07, 0.07, 0.6, 14]} /><meshStandardMaterial color="#d8973a" roughness={0.8} /></mesh>
      <Vendor item="dosa" cook={[-0.45, 1.26, 0]} color="#256b35" period={7} offset={3.2} />
      {[['#f1efe6', 0.4], ['#c9542b', 0.75], ['#c7ccd4', 1.05]].map(([c, x], i) => (
        <mesh key={i} position={[x, 1.28, -0.25]}><cylinderGeometry args={[0.13, 0.11, 0.2, 16]} /><meshStandardMaterial color={c} metalness={c === '#c7ccd4' ? 0.7 : 0} roughness={0.5} /></mesh>
      ))}
    </StallFrame>
  );
}

function Glass({ args, position, rotation }) {
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={args} />
      <meshStandardMaterial color="#aec0d4" transparent opacity={0.3} roughness={0.22} metalness={0.15} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

/* framed glass entry / exit door (the only way staff come and go) */
function EntryDoor({ position, rotation, dark }) {
  const fr = dark ? '#8fb6d6' : '#20242c';
  const w = 3.0, h = 4.2, t = 0.16;
  const bar = (key, p, a) => <mesh key={key} position={p}><boxGeometry args={a} /><meshStandardMaterial color={fr} metalness={0.5} roughness={0.4} /></mesh>;
  return (
    <group position={position} rotation={rotation}>
      {/* automatic glass leaves: they slide apart when someone walks up, and close after */}
      <SlidingDoor width={w - 0.2} height={h - 0.1} reach={3} />
      {/* dark frame */}
      {bar('l', [-w / 2, h / 2, 0], [t, h, t])}
      {bar('r', [w / 2, h / 2, 0], [t, h, t])}
      {bar('b', [0, 0.08, 0], [w, t, t])}
      {bar('t', [0, h, 0], [w, t, t])}

      {/* sign above */}
      <mesh position={[0, h + 0.5, 0]}><planeGeometry args={[2.4, 0.7]} /><meshStandardMaterial color={dark ? '#2a1f57' : '#6a4ad0'} /></mesh>
      <Text position={[0, h + 0.5, 0.05]} fontSize={0.34} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.08}>ENTRANCE</Text>
    </group>
  );
}

/* ----------------------------------------- private glass cabin (own door + sign) */
/* A small name plate fixed on a wall or glass: white card, thin coloured border, spaced capitals. */
function WallPlate({ text, accent, dark, position, rotation, size = 0.17 }) {
  const w = text.length * size * 0.72 + 0.4;
  // the text in a darker shade of the colour, so light colours (orange) stay readable on the white plate
  const ink = useMemo(() => (dark ? '#e6e9ff' : `#${new THREE.Color(accent).lerp(new THREE.Color('#000000'), 0.3).getHexString()}`), [accent, dark]);
  return (
    <group position={position} rotation={rotation}>
      <RoundedBox args={[w, size * 2.1, 0.04]} radius={0.05} smoothness={3}><meshStandardMaterial color={dark ? '#1a2133' : '#ffffff'} roughness={0.6} /></RoundedBox>
      <mesh position={[0, 0, -0.005]}><boxGeometry args={[w + 0.06, size * 2.1 + 0.06, 0.02]} /><meshStandardMaterial color={accent} roughness={0.6} /></mesh>
      <Text position={[0, 0, 0.045]} fontSize={size} color={ink} anchorX="center" anchorY="middle" letterSpacing={0.1}>{text}</Text>
    </group>
  );
}

function Cabin({ position, title, accent, dark, exec }) {
  const fr = dark ? '#8fb6d6' : '#20242c';
  const H = 3.5, hw = 1.9, hd = 2.3;
  const DW = 1.0, DH = 2.3;                 // the door: on the left of the front wall
  const dl = -hw + 0.14, dr = dl + DW;      // its left (hinge) and right edges
  const rw = hw - dr;                       // the glass to the right of the door
  const Pane = ({ args, pos, rot }) => <mesh position={pos} rotation={rot}><planeGeometry args={args} /><meshStandardMaterial color="#cfe8f5" transparent opacity={0.16} roughness={0.05} metalness={0.22} side={THREE.DoubleSide} depthWrite={false} /></mesh>;
  const Post = ({ pos, args }) => <mesh position={pos}><boxGeometry args={args} /><meshStandardMaterial color={fr} metalness={0.5} roughness={0.4} /></mesh>;
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}><planeGeometry args={[hw * 2, hd * 2]} /><meshStandardMaterial color={accent} transparent opacity={dark ? 0.2 : 0.13} roughness={1} depthWrite={false} /></mesh>
      {/* front wall: a door on the left, glass to its right and above it */}
      <Pane args={[rw, H]} pos={[dr + rw / 2, H / 2, hd]} rot={[0, 0, 0]} />
      <Pane args={[DW, H - DH]} pos={[dl + DW / 2, (H + DH) / 2, hd]} rot={[0, 0, 0]} />
      {/* back + side walls */}
      <Pane args={[hw * 2, H]} pos={[0, H / 2, -hd]} rot={[0, 0, 0]} />
      <Pane args={[hd * 2, H]} pos={[hw, H / 2, 0]} rot={[0, Math.PI / 2, 0]} />
      <Pane args={[hd * 2, H]} pos={[-hw, H / 2, 0]} rot={[0, Math.PI / 2, 0]} />
      {/* dark frame */}
      {[[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]].map((c, i) => <Post key={i} pos={[c[0], H / 2, c[1]]} args={[0.1, H, 0.1]} />)}
      <Post pos={[0, H, hd]} args={[hw * 2, 0.08, 0.08]} />
      <Post pos={[0, H, -hd]} args={[hw * 2, 0.08, 0.08]} />
      <Post pos={[hw, H, 0]} args={[0.08, 0.08, hd * 2]} />
      <Post pos={[-hw, H, 0]} args={[0.08, 0.08, hd * 2]} />
      {/* door frame */}
      <Post pos={[dl, H / 2, hd]} args={[0.08, H, 0.1]} />
      <Post pos={[dr, H / 2, hd]} args={[0.08, H, 0.1]} />
      <Post pos={[dl + DW / 2, DH, hd]} args={[DW, 0.08, 0.1]} />
      {/* the door: framed glass, hinged on the left, standing a little open into the cabin */}
      <group position={[dl + 0.04, 0, hd]} rotation={[0, 0.5, 0]}>
        <mesh position={[(DW - 0.08) / 2, DH / 2, 0]}><boxGeometry args={[DW - 0.1, DH - 0.06, 0.03]} /><meshStandardMaterial color="#cfe8f5" transparent opacity={0.28} roughness={0.05} metalness={0.2} depthWrite={false} /></mesh>
        {[[0.03, DH / 2, 0.06, DH - 0.04], [DW - 0.11, DH / 2, 0.06, DH - 0.04], [(DW - 0.08) / 2, 0.05, DW - 0.08, 0.1], [(DW - 0.08) / 2, DH - 0.05, DW - 0.08, 0.06]].map(([x, y, w, h], i) => (
          <mesh key={i} position={[x, y, 0]}><boxGeometry args={[w, h, 0.05]} /><meshStandardMaterial color={fr} metalness={0.5} roughness={0.4} /></mesh>
        ))}
        {/* a frosted band with the cabin colour, and a long bar handle on both faces */}
        <mesh position={[(DW - 0.08) / 2, 1.1, 0.02]}><planeGeometry args={[DW - 0.16, 0.12]} /><meshStandardMaterial color={accent} transparent opacity={0.55} side={THREE.DoubleSide} depthWrite={false} /></mesh>
        {[0.07, -0.07].map((z) => (
          <mesh key={z} position={[DW - 0.24, 1.05, z]}><boxGeometry args={[0.035, 0.6, 0.035]} /><meshStandardMaterial color="#c9ced6" metalness={0.8} roughness={0.25} /></mesh>
        ))}
      </group>
      {/* a mat at the door */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[dl + DW / 2, 0.045, hd + 0.4]}><planeGeometry args={[DW - 0.1, 0.55]} /><meshStandardMaterial color={dark ? '#3a3f4a' : '#5b6270'} roughness={1} /></mesh>
      {/* small whiteboard on the cabin's back wall */}
      <group position={[0, 2.35, -hd + 0.06]} scale={0.62}><Whiteboard position={[0, 0, 0]} /></group>
      {/* desk, with the cabin's own chair behind it (facing the door) and a visitor chair in front */}
      <group position={[0, 0, -0.75]}>
        <RoundedBox args={[2.1, 0.08, 0.85]} radius={0.03} smoothness={3} position={[0, 0.76, 0]} castShadow receiveShadow><meshStandardMaterial color="#5a4632" roughness={0.6} /></RoundedBox>
        <mesh position={[0, 0.42, 0.36]}><boxGeometry args={[1.95, 0.66, 0.05]} /><meshStandardMaterial color="#6b5440" roughness={0.7} /></mesh>
        {[-0.92, 0.92].map((x) => <mesh key={x} position={[x, 0.36, 0]}><boxGeometry args={[0.06, 0.72, 0.78]} /><meshStandardMaterial color="#6b5440" roughness={0.7} /></mesh>)}
        {/* monitor turned to the person behind the desk */}
        <group position={[0.2, 0.8, 0.12]} rotation={[0, Math.PI, 0]}>
          <mesh position={[0, 0.02, 0]}><boxGeometry args={[0.24, 0.02, 0.14]} /><meshStandardMaterial color="#2b2f36" /></mesh>
          <mesh position={[0, 0.15, -0.02]}><boxGeometry args={[0.04, 0.26, 0.03]} /><meshStandardMaterial color="#2b2f36" /></mesh>
          <RoundedBox args={[0.82, 0.48, 0.04]} radius={0.03} smoothness={3} position={[0, 0.42, 0]}><meshStandardMaterial color="#0e1526" /></RoundedBox>
          <mesh position={[0, 0.42, 0.025]}><planeGeometry args={[0.76, 0.42]} /><meshStandardMaterial color="#123a6b" emissive="#123a6b" emissiveIntensity={0.6} toneMapped={false} /></mesh>
          <mesh position={[0, 0.25, 0.03]}><planeGeometry args={[0.76, 0.03]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh>
        </group>
        <mesh position={[0.2, 0.81, -0.2]}><boxGeometry args={[0.5, 0.02, 0.15]} /><meshStandardMaterial color="#e9ecf1" /></mesh>
        {/* papers, a pen holder and a desk lamp */}
        <mesh position={[-0.55, 0.805, 0.05]} rotation={[0, 0.2, 0]}><boxGeometry args={[0.3, 0.012, 0.4]} /><meshStandardMaterial color="#ffffff" /></mesh>
        <mesh position={[-0.5, 0.815, 0.02]} rotation={[0, -0.15, 0]}><boxGeometry args={[0.3, 0.012, 0.4]} /><meshStandardMaterial color="#f3efe4" /></mesh>
        <mesh position={[0.75, 0.86, 0.15]}><cylinderGeometry args={[0.05, 0.05, 0.12, 12]} /><meshStandardMaterial color={accent} /></mesh>
        <group position={[-0.85, 0.8, 0.25]}>
          <mesh position={[0, 0.015, 0]}><cylinderGeometry args={[0.08, 0.09, 0.03, 14]} /><meshStandardMaterial color="#2b2f36" /></mesh>
          <mesh position={[0, 0.2, 0.03]} rotation={[0.25, 0, 0]}><cylinderGeometry args={[0.012, 0.012, 0.38, 8]} /><meshStandardMaterial color="#2b2f36" /></mesh>
          <mesh position={[0, 0.38, -0.04]} rotation={[-0.6, 0, 0]}><coneGeometry args={[0.09, 0.14, 16, 1, true]} /><meshStandardMaterial color="#2b2f36" emissive="#ffd98a" emissiveIntensity={dark ? 0.6 : 0.15} side={THREE.DoubleSide} /></mesh>
        </group>
      </group>
      <group position={[0, 0, -1.6]}><OfficeChair color={exec ? '#343a44' : accent} /></group>
      <group position={[0, 0, 0.25]} rotation={[0, Math.PI, 0]}><OfficeChair color="#8d95a1" /></group>
      {/* a filing cabinet in the back corner and a plant by the door */}
      <group position={[hw - 0.42, 0, -hd + 0.36]}>
        <mesh position={[0, 0.62, 0]} castShadow><boxGeometry args={[0.6, 1.24, 0.55]} /><meshStandardMaterial color={dark ? '#7b8494' : '#aeb5c0'} metalness={0.3} roughness={0.5} /></mesh>
        {[0.28, 0.66, 1.04].map((y) => (
          <group key={y}>
            <mesh position={[0, y, 0.28]}><boxGeometry args={[0.54, 0.01, 0.01]} /><meshStandardMaterial color="#5c6370" /></mesh>
            <mesh position={[0, y - 0.16, 0.285]}><boxGeometry args={[0.16, 0.025, 0.02]} /><meshStandardMaterial color="#e2e6ec" metalness={0.7} /></mesh>
          </group>
        ))}
      </group>
      <group position={[hw - 0.4, 0, hd - 0.45]} scale={0.75}><Plant position={[0, 0, 0]} /></group>
      {/* sign over the door */}
      {/* a small name plate on the glass beside the door */}
      {/* name plate standing on the front beam, tilted to the viewer: on the glass it was hidden by the cabin in front */}
      <WallPlate text={title} accent={accent} dark={dark} position={[0, H + 0.23, hd]} rotation={[-0.3, 0, 0]} size={0.15} />
    </group>
  );
}

/* a room's name: a plain white card fixed on the back wall, blue spaced-out letters and a thin border */
function RoomSign({ text, color: given, position, dark, maxWidth = Infinity }) {
  const theme = useMemo(() => given || themeColor(), [given]);
  const color = dark ? '#e6e9ff' : theme;
  const w = text.length * 0.36 + 1.2;
  const fit = Math.min(1, maxWidth / (w + 0.08));     // a very long name ("+12" on the end) is shown a little smaller
  return (
    <group position={position} scale={fit}>
      <RoundedBox args={[w + 0.08, 0.98, 0.05]} radius={0.12} smoothness={4} position={[0, 0, -0.03]}><meshStandardMaterial color={dark ? '#7d88c9' : '#c9cdf3'} roughness={0.6} /></RoundedBox>
      <RoundedBox args={[w, 0.9, 0.06]} radius={0.1} smoothness={4}><meshStandardMaterial color={dark ? '#1a2133' : '#fbfcff'} roughness={0.6} /></RoundedBox>
      <Text position={[0, 0, 0.11]} fontSize={0.36} color={color} outlineWidth={0.012} outlineColor={color} anchorX="center" anchorY="middle" letterSpacing={0.16}>{text}</Text>
    </group>
  );
}

/* the company's name standing on top of the back wall: the GBT logo and the name in capitals, in the theme colour */
function WallLogo({ position, dark }) {
  const logo = useTexture(LOGO_URL);
  const theme = useMemo(themeColor, []);
  const color = dark ? '#e6e9ff' : theme;
  return (
    <group position={position}>
      {/* a slim rooftop sign board: the name faces both ways, so it never reads backwards from behind. The logo sits
          8 mm clear of the roof beam (its face is 6 cm out), or its lower edge flickered */}
      <mesh position={[-1.15, 0.92, 0]}><boxGeometry args={[13.2, 2.3, 0.08]} /><meshStandardMaterial color={dark ? '#1b2132' : '#f6f7fb'} roughness={0.6} /></mesh>
      <mesh position={[-1.15, 0.92, 0]}><boxGeometry args={[13.36, 2.46, 0.05]} /><meshStandardMaterial color={dark ? '#8fb6d6' : theme} roughness={0.5} /></mesh>
      {[1, -1].map((f) => (
        <group key={f} rotation={[0, f === 1 ? 0 : Math.PI, 0]} position={[f === 1 ? 0 : -2.3, 0, 0]}>
          <mesh position={[-6.3, 0.95, 0.068]}><planeGeometry args={[1.9, 1.9]} /><meshBasicMaterial map={logo} transparent alphaTest={0.35} toneMapped={false} /></mesh>
          <Text position={[-5.2, 0.9, 0.06]} fontSize={0.95} color={color} outlineWidth={0.04} outlineColor={color} anchorX="left" anchorY="middle" letterSpacing={0.04}>GENIUSBRIDGETECH</Text>
        </group>
      ))}
    </group>
  );
}

/* Reception by the main entrance: a white counter with a purple RECEPTION band, a wood top, a monitor, a bell and
   flowers; the receptionist robot behind it; and a purple feature wall with the logo. Visitors stand on the +z side. */
function Reception({ position, rotation = [0, 0, 0], dark }) {
  const logo = useTexture(LOGO_URL);
  const brand = '#4b33b5';
  return (
    <group position={position} rotation={rotation}>
      {/* feature wall */}
      <mesh position={[0, 1.5, -2]} castShadow receiveShadow><boxGeometry args={[4.4, 3, 0.22]} /><meshStandardMaterial color={dark ? '#2c2170' : '#3d2a9a'} roughness={0.6} /></mesh>
      <mesh position={[0, 2.98, -1.88]}><boxGeometry args={[4.4, 0.05, 0.03]} /><meshStandardMaterial color="#b9a8ff" emissive="#9d88ff" emissiveIntensity={dark ? 1.2 : 0.5} /></mesh>
      <mesh position={[-1.35, 1.95, -1.885]}><planeGeometry args={[0.95, 0.95]} /><meshBasicMaterial map={logo} transparent alphaTest={0.35} toneMapped={false} /></mesh>
      <Text position={[-0.75, 1.97, -1.88]} fontSize={0.3} color="#ffffff" anchorX="left" anchorY="middle" letterSpacing={0.03}>GENIUSBRIDGETECH</Text>
      <Text position={[-0.75, 1.62, -1.88]} fontSize={0.15} color="#d6ccff" anchorX="left" anchorY="middle" letterSpacing={0.12}>WELCOME</Text>
      {/* receptionist, behind the counter */}
      <group position={[0, 0, -0.95]}><OfficeChair color={brand} /></group>
      <SeatedWorker name="Reception" color="#7F77DD" position={[0, 0, -0.95]} />
      {/* counter */}
      <RoundedBox args={[3.2, 1.05, 0.8]} radius={0.06} smoothness={3} position={[0, 0.525, 0]} castShadow receiveShadow><meshStandardMaterial color={dark ? '#d9dce6' : '#f7f7fa'} roughness={0.45} /></RoundedBox>
      <mesh position={[0, 0.78, 0.405]}><boxGeometry args={[3.0, 0.36, 0.02]} /><meshStandardMaterial color={brand} roughness={0.5} /></mesh>
      <Text position={[0, 0.78, 0.42]} fontSize={0.2} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.18}>RECEPTION</Text>
      <mesh position={[0, 0.06, 0.41]}><boxGeometry args={[3.1, 0.06, 0.02]} /><meshStandardMaterial color="#b9a8ff" emissive="#9d88ff" emissiveIntensity={dark ? 1 : 0.35} /></mesh>
      <RoundedBox args={[3.35, 0.07, 0.95]} radius={0.03} smoothness={3} position={[0, 1.085, 0.02]} castShadow><meshStandardMaterial color="#b98a55" roughness={0.5} /></RoundedBox>
      {/* monitor facing the receptionist */}
      <group position={[0.55, 1.12, -0.12]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, 0.02, 0]}><boxGeometry args={[0.25, 0.02, 0.15]} /><meshStandardMaterial color="#2b2f36" /></mesh>
        <mesh position={[0, 0.15, -0.02]}><boxGeometry args={[0.04, 0.26, 0.03]} /><meshStandardMaterial color="#2b2f36" /></mesh>
        <RoundedBox args={[0.8, 0.48, 0.04]} radius={0.03} smoothness={3} position={[0, 0.42, 0]}><meshStandardMaterial color="#0e1526" /></RoundedBox>
        <mesh position={[0, 0.42, 0.025]}><planeGeometry args={[0.74, 0.42]} /><meshStandardMaterial color="#1d3d75" emissive="#1d3d75" emissiveIntensity={0.7} toneMapped={false} /></mesh>
      </group>
      {/* bell and flowers for visitors */}
      <group position={[-0.9, 1.12, 0.25]}>
        <mesh position={[0, 0.015, 0]}><cylinderGeometry args={[0.09, 0.09, 0.03, 16]} /><meshStandardMaterial color="#2b2f36" /></mesh>
        <mesh position={[0, 0.06, 0]}><sphereGeometry args={[0.075, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#e2c35a" metalness={0.8} roughness={0.25} /></mesh>
      </group>
      <group position={[-1.35, 1.12, -0.1]}>
        <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.07, 0.09, 0.24, 14]} /><meshStandardMaterial color="#e8eef5" transparent depthWrite={false} opacity={0.7} roughness={0.1} /></mesh>
        {[[0, 0.36, 0, '#e2557a'], [0.08, 0.31, 0.05, '#f2c94c'], [-0.07, 0.32, -0.04, '#bb6bd9']].map(([x, y, z, c], i) => (
          <mesh key={i} position={[x, y, z]}><icosahedronGeometry args={[0.07, 0]} /><meshStandardMaterial color={c} flatShading /></mesh>
        ))}
      </group>
      <Plant position={[2.05, 0, -1.4]} />
    </group>
  );
}

/* A robot asleep on its back (on the Director's sofa), with a floating "z z z". */
function SleepingRobot({ name, color = '#6a4ad0' }) {
  const zz = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    if (!zz.current) return;
    const t = st.clock.elapsedTime;
    zz.current.position.y = 1.05 + 0.12 * Math.sin(t * 1.3);
  });
  return (
    <group>
      {/* lying on its back, head on the armrest */}
      <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.62, 0.5]}><Robot color={color} /></group>
      <Billboard ref={zz} position={[0.1, 1.05, -0.45]}>
        {['z', 'z', 'Z'].map((z, i) => (
          <Text key={i} position={[i * 0.2, i * 0.2, 0]} fontSize={0.16 + i * 0.07} color="#6a4ad0" anchorX="center" anchorY="middle">{z}</Text>
        ))}
      </Billboard>
      <Text position={[0, 0.06, 1.45]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.26} color="#2a2f3a" anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#ffffff">{name}</Text>
    </group>
  );
}

/* Junk food for the Director's coffee table (table top at y ≈ 0.49; the table is 0.8 wide on x, 1.4 long on z). */
function TableFood() {
  const M = ({ c, r = 0.6, e }) => <meshStandardMaterial color={c} roughness={r} emissive={e || '#000000'} emissiveIntensity={e ? 0.15 : 0} />;
  const top = 0.495;
  return (
    <group>
      {/* burger on a plate */}
      <group position={[0.05, top, -0.38]}>
        <mesh position={[0, 0.01, 0]}><cylinderGeometry args={[0.2, 0.17, 0.02, 24]} /><M c="#ffffff" r={0.3} /></mesh>
        <mesh position={[0, 0.045, 0]}><cylinderGeometry args={[0.12, 0.12, 0.05, 20]} /><M c="#d9963f" /></mesh>
        <mesh position={[0, 0.08, 0]}><cylinderGeometry args={[0.13, 0.13, 0.02, 20]} /><M c="#4fae3c" /></mesh>
        <mesh position={[0, 0.105, 0]}><cylinderGeometry args={[0.125, 0.125, 0.045, 20]} /><M c="#5a3220" r={0.8} /></mesh>
        <mesh position={[0, 0.132, 0]} rotation={[0, 0.4, 0]}><boxGeometry args={[0.2, 0.012, 0.2]} /><M c="#f5c542" /></mesh>
        <mesh position={[0, 0.145, 0]}><cylinderGeometry args={[0.11, 0.11, 0.015, 20]} /><M c="#d8423a" /></mesh>
        <mesh position={[0, 0.16, 0]} scale={[1, 0.62, 1]}><sphereGeometry args={[0.13, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><M c="#d9963f" /></mesh>
        {[[0.03, 0.04], [-0.05, 0.01], [0.01, -0.05], [-0.02, 0.06]].map(([x, z], i) => <mesh key={i} position={[x, 0.24, z]}><sphereGeometry args={[0.008, 6, 6]} /><M c="#fff6dc" /></mesh>)}
      </group>
      {/* fries in a red box */}
      <group position={[-0.2, top, 0.05]}>
        <mesh position={[0, 0.07, 0]}><boxGeometry args={[0.14, 0.14, 0.09]} /><M c="#d7262b" /></mesh>
        {Array.from({ length: 9 }).map((_, i) => (
          <mesh key={i} position={[-0.05 + (i % 3) * 0.05, 0.17 + (i % 2) * 0.02, -0.025 + Math.floor(i / 3) * 0.025]} rotation={[0, 0, (i % 3 - 1) * 0.15]}>
            <boxGeometry args={[0.018, 0.12, 0.018]} /><M c="#f2c14e" />
          </mesh>
        ))}
      </group>
      {/* cola with a straw */}
      <group position={[0.2, top, 0.08]}>
        <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[0.06, 0.05, 0.2, 18]} /><M c="#c8202a" /></mesh>
        <mesh position={[0, 0.205, 0]}><cylinderGeometry args={[0.062, 0.062, 0.015, 18]} /><M c="#ffffff" /></mesh>
        <mesh position={[0.015, 0.27, 0]} rotation={[0, 0, -0.2]}><cylinderGeometry args={[0.008, 0.008, 0.14, 8]} /><M c="#f4f4f4" /></mesh>
      </group>
      {/* a pizza slice */}
      <group position={[-0.05, top + 0.01, 0.45]} rotation={[0, 0.6, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.22, 3, 0, 1.0]} /><M c="#f1b23c" /></mesh>
        {[[0.08, 0.03], [0.14, 0.06], [0.11, -0.02]].map(([x, z], i) => <mesh key={i} position={[x, 0.006, z]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.022, 12]} /><M c="#b8322c" /></mesh>)}
      </group>
      {/* a pink donut */}
      <mesh position={[0.2, top + 0.025, 0.42]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[0.055, 0.03, 10, 20]} /><M c="#f07ab0" /></mesh>
    </group>
  );
}

/* A pair of slippers left outside a washroom door. */
function Slippers({ position, rotation, color = '#2d9cdb' }) {
  const one = (x, turn) => (
    <group position={[x, 0, 0]} rotation={[0, turn, 0]}>
      <RoundedBox args={[0.13, 0.035, 0.3]} radius={0.015} smoothness={2} position={[0, 0.02, 0]}><meshStandardMaterial color={color} roughness={0.8} /></RoundedBox>
      <mesh position={[0, 0.05, 0.05]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.035, 0.035, 0.13, 10, 1, true, 0, Math.PI]} /><meshStandardMaterial color="#ffffff" roughness={0.7} side={THREE.DoubleSide} /></mesh>
    </group>
  );
  return <group position={position} rotation={rotation}>{one(-0.09, 0.08)}{one(0.09, -0.06)}</group>;
}

/* The washroom for everyone, in the corridor corner: a Men's and a Women's side, each with a door
   facing the corridor (+x), toilet cubicles, basins and a mirror, and slippers waiting at each door. */
function CommonWashroom({ position, dark }) {
  const hw = 2.0, hd = 3.6, H = 2.8;
  const wall = dark ? '#3a4356' : '#eef1f5', tile = dark ? '#4a556b' : '#d6e2ec', trim = '#c9ced6';
  const W = ({ pos, args, c = wall }) => <mesh position={pos} castShadow receiveShadow><boxGeometry args={args} /><meshStandardMaterial color={c} roughness={0.7} /></mesh>;
  const side = (zc, label, accent, slip) => {
    const dz = zc + (zc < 0 ? 0.9 : -0.9);   // door near the middle divider
    return (
      <group key={label}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, zc]}><planeGeometry args={[hw * 2 - 0.1, hd - 0.1]} /><meshStandardMaterial color={tile} roughness={0.35} /></mesh>
        {/* two cubicles along the back wall */}
        {[-0.75, 0.75].map((o, i) => (
          <group key={i} position={[-1.2, 0, zc + o]}>
            <W pos={[0, 1.0, 0.72]} args={[1.5, 2.0, 0.05]} c={accent} />
            <group position={[-0.35, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <mesh position={[0, 0.22, 0]}><cylinderGeometry args={[0.18, 0.15, 0.44, 16]} /><meshStandardMaterial color="#ffffff" roughness={0.3} /></mesh>
              <mesh position={[0, 0.46, 0.03]}><cylinderGeometry args={[0.22, 0.22, 0.05, 18]} /><meshStandardMaterial color="#f4f6f8" roughness={0.3} /></mesh>
              <mesh position={[0, 0.6, -0.25]}><boxGeometry args={[0.44, 0.38, 0.16]} /><meshStandardMaterial color="#ffffff" roughness={0.3} /></mesh>
            </group>
          </group>
        ))}
        {/* basins and a mirror on the outer end wall */}
        {[-0.5, 0.5].map((o, i) => (
          <group key={'b' + i} position={[0.8 + o, 0, zc + (zc < 0 ? -hd / 2 + 0.3 : hd / 2 - 0.3)]}>
            <mesh position={[0, 0.82, 0]}><boxGeometry args={[0.5, 0.12, 0.4]} /><meshStandardMaterial color="#ffffff" roughness={0.3} /></mesh>
            <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.06, 0.06, 0.8, 10]} /><meshStandardMaterial color={trim} metalness={0.6} /></mesh>
          </group>
        ))}
        <mesh position={[0.8, 1.6, zc + (zc < 0 ? -hd / 2 + 0.11 : hd / 2 - 0.11)]} rotation={[0, zc < 0 ? 0 : Math.PI, 0]}><planeGeometry args={[1.6, 0.7]} /><meshStandardMaterial color="#dfeaf3" metalness={0.8} roughness={0.08} /></mesh>
        {/* door in the corridor wall, sign above and slippers outside */}
        <mesh position={[hw + 0.04, 1.15, dz]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[0.9, 2.3]} /><meshStandardMaterial color={accent} roughness={0.6} side={THREE.DoubleSide} /></mesh>
        <mesh position={[hw + 0.08, 1.15, dz - 0.3]}><sphereGeometry args={[0.05, 10, 10]} /><meshStandardMaterial color={trim} metalness={0.7} /></mesh>
        {/* a blade sign sticking out from the wall over the door, facing the front, like a shop sign: flat on the
            wall it faced sideways and was seen edge-on from the usual view */}
        <mesh position={[hw + 0.12, 2.55, dz]}><boxGeometry args={[0.14, 0.06, 0.06]} /><meshStandardMaterial color={trim} metalness={0.6} /></mesh>
        <group position={[hw + 0.8, 2.55, dz]}>
          <RoundedBox args={[1.3, 0.4, 0.05]} radius={0.18} smoothness={3}><meshStandardMaterial color={accent} /></RoundedBox>
          <Text position={[0, 0, 0.17]} fontSize={0.19} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.06}>{label}</Text>
          <Text position={[0, 0, -0.17]} rotation={[0, Math.PI, 0]} fontSize={0.19} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.06}>{label}</Text>
        </group>
        <Slippers position={[hw + 0.45, 0, dz - 0.15]} rotation={[0, -Math.PI / 2, 0]} color={slip} />
        <Slippers position={[hw + 0.45, 0, dz + 0.25]} rotation={[0, -Math.PI / 2 + 0.3, 0]} color={slip} />
      </group>
    );
  };
  return (
    <group position={position}>
      {/* outer walls (the building wall is behind -x), a divider in the middle, the corridor wall with two door gaps */}
      <W pos={[0, H / 2, -hd]} args={[hw * 2, H, 0.1]} />
      <W pos={[0, H / 2, hd]} args={[hw * 2, H, 0.1]} />
      <W pos={[-hw, H / 2, 0]} args={[0.1, H, hd * 2]} />
      <W pos={[0, H / 2, 0]} args={[hw * 2, H, 0.1]} />
      <W pos={[hw, H / 2, -(hd + 1.35) / 2]} args={[0.1, H, hd - 1.35]} />
      <W pos={[hw, H / 2, 0]} args={[0.1, H, 0.9]} />
      <W pos={[hw, H / 2, (hd + 1.35) / 2]} args={[0.1, H, hd - 1.35]} />
      <W pos={[hw, 2.55, -0.9]} args={[0.1, H - 2.3, 0.9]} />
      <W pos={[hw, 2.55, 0.9]} args={[0.1, H - 2.3, 0.9]} />
      {side(-hd / 2, 'MEN', '#2d6fdb', '#1f4fa8')}
      {side(hd / 2, 'WOMEN', '#d6457f', '#e06aa0')}
    </group>
  );
}

/* A robot sitting in a chair, always busy on the computer: small typing bobs and a name card. */
function SeatedWorker({ name, color = '#3c267e', position }) {
  const body = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    if (!body.current) return;
    const t = st.clock.elapsedTime;
    body.current.position.y = 0.32 + 0.015 * Math.abs(Math.sin(t * 9));
    body.current.rotation.y = 0.08 * Math.sin(t * 0.7);
  });
  return (
    <group position={position}>
      <group ref={body} position={[0, 0.32, 0]}><Robot color={color} /></group>
      <Billboard position={[0, 1.6, 0]}>
        <RoundedBox args={[name.length * 0.13 + 0.45, 0.3, 0.04]} radius={0.14} smoothness={3}><meshStandardMaterial color="#ffffff" /></RoundedBox>
        <Text position={[0, 0, 0.135]} fontSize={0.17} color="#2a2f3a" anchorX="center" anchorY="middle">{name}</Text>
      </Billboard>
    </group>
  );
}

/* A split AC unit for a wall, with its vent and a small blue power light. */
function WallAC({ position, width = 1.6 }) {
  return (
    <group position={position}>
      <RoundedBox args={[width, 0.42, 0.3]} radius={0.08} smoothness={3}><meshStandardMaterial color="#f4f6f8" roughness={0.4} /></RoundedBox>
      <mesh position={[0, -0.12, 0.16]}><boxGeometry args={[width - 0.3, 0.04, 0.02]} /><meshStandardMaterial color="#c4cad2" /></mesh>
      <mesh position={[width / 2 - 0.18, 0.08, 0.16]}><circleGeometry args={[0.03, 10]} /><meshStandardMaterial color="#4fd1ff" emissive="#4fd1ff" emissiveIntensity={1.5} toneMapped={false} /></mesh>
    </group>
  );
}

/* A round wall clock with live hands — the second hand sweeps, the minute and hour hands creep. Face points +z. */
function WallClock({ position, rotation = [0, 0, 0], dark }) {
  const sec = useRef(), min = useRef(), hr = useRef();
  // the real time on this PC (it used to count from 12:00 when the page opened)
  useFrame(() => {
    const d = new Date();
    const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    if (sec.current) sec.current.rotation.z = -s * (Math.PI * 2 / 60);
    if (min.current) min.current.rotation.z = -m * (Math.PI * 2 / 60);
    if (hr.current) hr.current.rotation.z = -h * (Math.PI * 2 / 12);
  });
  const hand = (ref, len, w, color, z) => (
    <group ref={ref} position={[0, 0, z]}><mesh position={[0, len / 2 - 0.02, 0]}><boxGeometry args={[w, len, 0.012]} /><meshStandardMaterial color={color} roughness={0.5} /></mesh></group>
  );
  return (
    <group position={position} rotation={rotation}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.3, 0.3, 0.05, 28]} /><meshStandardMaterial color={dark ? '#2a2f38' : '#2f343c'} metalness={0.4} roughness={0.5} /></mesh>
      <mesh position={[0, 0, 0.027]}><circleGeometry args={[0.27, 28]} /><meshStandardMaterial color={dark ? '#e8edf4' : '#ffffff'} roughness={0.5} /></mesh>
      {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return <mesh key={i} position={[Math.sin(a) * 0.23, Math.cos(a) * 0.23, 0.03]}><boxGeometry args={[i % 3 ? 0.012 : 0.022, i % 3 ? 0.04 : 0.055, 0.008]} /><meshStandardMaterial color="#2f343c" /></mesh>; })}
      {hand(hr, 0.15, 0.03, '#2f343c', 0.035)}
      {hand(min, 0.22, 0.022, '#2f343c', 0.04)}
      {hand(sec, 0.24, 0.01, '#d14b4b', 0.045)}
      <mesh position={[0, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.025, 0.025, 0.02, 12]} /><meshStandardMaterial color="#d14b4b" /></mesh>
    </group>
  );
}

/* ---------- parking: a car, a motorbike, an auto rickshaw and a bicycle (all built nose along +x) ---------- */
const Wheel = ({ position, r = 0.32, w = 0.22, rim = '#c7ccd4' }) => (
  <group position={position} rotation={[Math.PI / 2, 0, 0]}>
    <mesh castShadow><cylinderGeometry args={[r, r, w, 20]} /><meshStandardMaterial color="#1d1f24" roughness={0.8} /></mesh>
    <mesh><cylinderGeometry args={[r * 0.55, r * 0.55, w + 0.01, 14]} /><meshStandardMaterial color={rim} metalness={0.6} roughness={0.3} /></mesh>
  </group>
);
const Glassy = () => <meshStandardMaterial color="#9fc3dc" transparent depthWrite={false} opacity={0.55} roughness={0.08} metalness={0.3} />;

function Car({ position, rotation, color = '#c62f2f' }) {
  return (
    <group position={position} rotation={rotation}>
      <RoundedBox args={[3.7, 0.62, 1.7]} radius={0.18} smoothness={3} position={[0, 0.6, 0]} castShadow><meshStandardMaterial color={color} metalness={0.45} roughness={0.35} /></RoundedBox>
      <RoundedBox args={[2.0, 0.55, 1.5]} radius={0.2} smoothness={3} position={[-0.2, 1.12, 0]} castShadow><meshStandardMaterial color={color} metalness={0.45} roughness={0.35} /></RoundedBox>
      <mesh position={[0.81, 1.12, 0]} rotation={[0, 0, -0.5]}><boxGeometry args={[0.04, 0.5, 1.36]} /><Glassy /></mesh>
      <mesh position={[-0.2, 1.14, 0.76]}><boxGeometry args={[1.7, 0.4, 0.02]} /><Glassy /></mesh>
      <mesh position={[-0.2, 1.14, -0.76]}><boxGeometry args={[1.7, 0.4, 0.02]} /><Glassy /></mesh>
      {[-0.55, 0.55].map((z) => <mesh key={z} position={[1.86, 0.66, z]}><boxGeometry args={[0.03, 0.14, 0.3]} /><meshStandardMaterial color="#fff6d8" emissive="#fff1b8" emissiveIntensity={0.6} /></mesh>)}
      {[-0.6, 0.6].map((z) => <mesh key={'t' + z} position={[-1.86, 0.66, z]}><boxGeometry args={[0.03, 0.12, 0.28]} /><meshStandardMaterial color="#d23030" emissive="#a01010" emissiveIntensity={0.5} /></mesh>)}
      {[[1.2, 0.8], [1.2, -0.8], [-1.2, 0.8], [-1.2, -0.8]].map(([x, z], i) => <Wheel key={i} position={[x, 0.33, z]} />)}
    </group>
  );
}

function Motorbike({ position, rotation, color = '#1f4fa8' }) {
  return (
    <group position={position} rotation={rotation}>
      <Wheel position={[0.75, 0.32, 0]} r={0.32} w={0.1} />
      <Wheel position={[-0.7, 0.32, 0]} r={0.32} w={0.12} />
      <mesh position={[0, 0.55, 0]} castShadow><boxGeometry args={[0.9, 0.3, 0.26]} /><meshStandardMaterial color="#2a2d33" metalness={0.5} roughness={0.4} /></mesh>
      <RoundedBox args={[0.6, 0.26, 0.36]} radius={0.1} smoothness={3} position={[0.2, 0.82, 0]} castShadow><meshStandardMaterial color={color} metalness={0.5} roughness={0.3} /></RoundedBox>
      <mesh position={[-0.35, 0.82, 0]}><boxGeometry args={[0.6, 0.1, 0.28]} /><meshStandardMaterial color="#1b1b1f" roughness={0.8} /></mesh>
      <mesh position={[0.66, 0.68, 0]} rotation={[0, 0, -0.35]}><cylinderGeometry args={[0.03, 0.03, 0.8, 8]} /><meshStandardMaterial color="#c7ccd4" metalness={0.7} /></mesh>
      <mesh position={[0.55, 1.05, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.02, 0.02, 0.7, 8]} /><meshStandardMaterial color="#2a2d33" /></mesh>
      <mesh position={[0.74, 0.95, 0]}><sphereGeometry args={[0.09, ...sph()]} /><meshStandardMaterial color="#fff6d8" emissive="#fff1b8" emissiveIntensity={0.5} /></mesh>
      <mesh position={[-0.55, 0.45, 0.16]} rotation={[0, 0, Math.PI / 2 - 0.15]}><cylinderGeometry args={[0.04, 0.05, 0.55, 10]} /><meshStandardMaterial color="#c7ccd4" metalness={0.8} roughness={0.2} /></mesh>
    </group>
  );
}

/* A food-delivery scooter: a motorbike with a square insulated delivery box on the back rack. */
function DeliveryScooter({ position, rotation = [0, 0, 0], color = '#e23a2c', box = '#f2742f' }) {
  return (
    <group position={position} rotation={rotation}>
      <Motorbike position={[0, 0, 0]} color={color} />
      <group position={[-0.72, 1.08, 0]}>
        <RoundedBox args={[0.5, 0.5, 0.5]} radius={0.05} smoothness={3} castShadow><meshStandardMaterial color={box} roughness={0.6} /></RoundedBox>
        <mesh position={[-0.255, 0, 0]} rotation={[0, -Math.PI / 2, 0]}><planeGeometry args={[0.34, 0.34]} /><meshStandardMaterial color="#ffffff" roughness={0.7} /></mesh>
        <mesh position={[-0.256, 0, 0]} rotation={[0, -Math.PI / 2, 0]}><planeGeometry args={[0.18, 0.18]} /><meshStandardMaterial color={box} /></mesh>
      </group>
    </group>
  );
}

function AutoRickshaw({ position, rotation }) {
  return (
    <group position={position} rotation={rotation}>
      <Wheel position={[0.9, 0.25, 0]} r={0.25} w={0.14} />
      <Wheel position={[-0.7, 0.25, 0.6]} r={0.25} w={0.14} />
      <Wheel position={[-0.7, 0.25, -0.6]} r={0.25} w={0.14} />
      {/* green lower body, yellow top, black canvas roof */}
      <RoundedBox args={[2.2, 0.5, 1.3]} radius={0.12} smoothness={3} position={[-0.1, 0.55, 0]} castShadow><meshStandardMaterial color="#1f8a3a" roughness={0.5} /></RoundedBox>
      <RoundedBox args={[0.5, 0.7, 0.9]} radius={0.15} smoothness={3} position={[0.85, 0.75, 0]} castShadow><meshStandardMaterial color="#f2c230" roughness={0.5} /></RoundedBox>
      <mesh position={[0.92, 1.35, 0]} rotation={[0, 0, -0.25]}><boxGeometry args={[0.04, 0.6, 1.0]} /><Glassy /></mesh>
      <RoundedBox args={[2.1, 0.12, 1.35]} radius={0.05} smoothness={3} position={[-0.15, 1.72, 0]} castShadow><meshStandardMaterial color="#1b1b1f" roughness={0.8} /></RoundedBox>
      {[[0.75, 0.6], [0.75, -0.6], [-1.15, 0.62], [-1.15, -0.62]].map(([x, z], i) => <mesh key={i} position={[x, 1.25, z]}><cylinderGeometry args={[0.03, 0.03, 0.9, 8]} /><meshStandardMaterial color="#f2c230" /></mesh>)}
      <mesh position={[-0.75, 0.9, 0]}><boxGeometry args={[0.5, 0.2, 1.15]} /><meshStandardMaterial color="#2a2d33" roughness={0.8} /></mesh>
      <mesh position={[-0.98, 1.2, 0]}><boxGeometry args={[0.1, 0.5, 1.15]} /><meshStandardMaterial color="#2a2d33" roughness={0.8} /></mesh>
      <mesh position={[0.35, 1.05, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.02, 0.02, 0.6, 8]} /><meshStandardMaterial color="#2a2d33" /></mesh>
      <mesh position={[1.12, 0.85, 0]}><sphereGeometry args={[0.08, ...sph()]} /><meshStandardMaterial color="#fff6d8" emissive="#fff1b8" emissiveIntensity={0.5} /></mesh>
    </group>
  );
}

function Bicycle({ position, rotation, color = '#1D9E75' }) {
  const bar = (p, len, rz) => <mesh position={p} rotation={[0, 0, rz]}><cylinderGeometry args={[0.022, 0.022, len, 8]} /><meshStandardMaterial color={color} metalness={0.4} roughness={0.4} /></mesh>;
  return (
    <group position={position} rotation={rotation}>
      {[0.55, -0.55].map((x) => (
        <group key={x} position={[x, 0.33, 0]}>
          <mesh><torusGeometry args={[0.31, 0.025, 8, 28]} /><meshStandardMaterial color="#1d1f24" roughness={0.8} /></mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.04, 0.04, 0.06, 10]} /><meshStandardMaterial color="#c7ccd4" metalness={0.7} /></mesh>
        </group>
      ))}
      {bar([0.05, 0.62, 0], 0.62, Math.PI / 2 - 0.05)}
      {bar([0.25, 0.48, 0], 0.5, -0.9)}
      {bar([-0.2, 0.5, 0], 0.4, 0.35)}
      {bar([-0.36, 0.33, 0], 0.4, Math.PI / 2)}
      {bar([0.48, 0.5, 0], 0.42, -0.3)}
      <mesh position={[-0.25, 0.74, 0]}><boxGeometry args={[0.22, 0.05, 0.1]} /><meshStandardMaterial color="#1b1b1f" /></mesh>
      <mesh position={[0.4, 0.78, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.018, 0.018, 0.5, 8]} /><meshStandardMaterial color="#2a2d33" /></mesh>
    </group>
  );
}

/* the parking lot in front of the building: dark asphalt, white bay lines, a P sign and the vehicles nose-in */
/* ------------------------------------------------------------- outside */
/** A small canvas texture: `paint(g, S)` draws one tile, repeated over the surface. */
function useCanvasTex(paint, repeat, deps) {
  return useMemo(() => {
    if (typeof document === 'undefined') return null;
    const S = 256, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    paint(cv.getContext('2d'), S);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
/** The same, freeing the picture's graphics memory when it is no longer used (leaving the page, a theme change). */
function useCanvasTexFreed(paint, repeat, deps) {
  const t = useCanvasTex(paint, repeat, deps);
  useEffect(() => () => t?.dispose(), [t]);
  return t;
}

/** A round leafy tree: trunk and three clumps of leaves. `s` scales it, `tint` shifts the green a little. */
function Tree({ position, s = 1, tint = 0 }) {
  const greens = ['#4f9a45', '#5fae4f', '#3f8a3c', '#6bb95a'];
  const g = (i) => greens[(i + tint) % greens.length];
  return (
    <group position={position} scale={s}>
      <mesh position={[0, 0.9, 0]} castShadow><cylinderGeometry args={[0.13, 0.19, 1.8, 8]} /><meshStandardMaterial color="#7a5636" roughness={0.95} /></mesh>
      <mesh position={[0, 2.25, 0]} castShadow><icosahedronGeometry args={[1.05, 1]} /><meshStandardMaterial color={g(0)} roughness={0.9} flatShading /></mesh>
      <mesh position={[0.55, 1.85, 0.25]} castShadow><icosahedronGeometry args={[0.7, 1]} /><meshStandardMaterial color={g(1)} roughness={0.9} flatShading /></mesh>
      <mesh position={[-0.5, 1.95, -0.2]} castShadow><icosahedronGeometry args={[0.75, 1]} /><meshStandardMaterial color={g(2)} roughness={0.9} flatShading /></mesh>
      {/* a soft dark ring of shade on the grass */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}><circleGeometry args={[1.1, 20]} /><meshBasicMaterial color="#000000" transparent opacity={0.12} depthWrite={false} /></mesh>
    </group>
  );
}

/** A street lamp on the footpath; it glows more in dark mode. */
function StreetLamp({ position, rotation = [0, 0, 0], dark }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.08, 0]}><cylinderGeometry args={[0.14, 0.18, 0.16, 12]} /><meshStandardMaterial color="#3a404a" metalness={0.5} roughness={0.5} /></mesh>
      <mesh position={[0, 1.7, 0]}><cylinderGeometry args={[0.05, 0.06, 3.3, 10]} /><meshStandardMaterial color="#3a404a" metalness={0.6} roughness={0.4} /></mesh>
      <mesh position={[0, 3.34, 0.28]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.035, 0.035, 0.6, 8]} /><meshStandardMaterial color="#3a404a" metalness={0.6} roughness={0.4} /></mesh>
      <mesh position={[0, 3.28, 0.56]}><boxGeometry args={[0.32, 0.1, 0.22]} /><meshStandardMaterial color="#2c3138" metalness={0.5} roughness={0.5} /></mesh>
      <mesh position={[0, 3.22, 0.56]}><boxGeometry args={[0.26, 0.03, 0.16]} /><meshStandardMaterial color="#fff4d6" emissive="#ffd98a" emissiveIntensity={dark ? 1.6 : 0.5} /></mesh>
      {dark && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0.56]}><circleGeometry args={[1.6, 24]} /><meshBasicMaterial color="#ffd98a" transparent opacity={0.13} depthWrite={false} /></mesh>}
    </group>
  );
}

/** A wooden park bench with metal legs, the seat facing +z. */
/* A festoon of warm bulbs strung between two poles — a night-market canopy over the food court.
   Overhead only (sags to ~poleH − sag at the middle), so it never gets in a walking robot's way. */
function Festoon({ from, to, color = '#ffd27a', sag = 1.3, poleH = 4.0, dark }) {
  const bulbs = useMemo(() => {
    const n = Math.max(10, Math.round(Math.hypot(to[0] - from[0], to[2] - from[2]) / 0.8));
    return Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return [from[0] + (to[0] - from[0]) * t, poleH - sag * Math.sin(Math.PI * t), from[2] + (to[2] - from[2]) * t];
    });
  }, [from[0], from[2], to[0], to[2], sag, poleH]);
  const wire = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(bulbs.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    return new THREE.TubeGeometry(curve, bulbs.length * 2, 0.012, 4, false);
  }, [bulbs]);
  return (
    <group>
      {[from, to].map((p, i) => (
        <group key={i} position={[p[0], 0, p[2]]}>
          <mesh position={[0, poleH / 2, 0]}><cylinderGeometry args={[0.05, 0.07, poleH, 10]} /><meshStandardMaterial color="#3a404a" metalness={0.5} roughness={0.5} /></mesh>
          <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.16, 0.2, 0.12, 12]} /><meshStandardMaterial color="#2c3138" metalness={0.5} roughness={0.5} /></mesh>
        </group>
      ))}
      <mesh geometry={wire}><meshStandardMaterial color="#2a2f38" roughness={0.8} /></mesh>
      {bulbs.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.06, 8, 6]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={dark ? 2.0 : 1.2} toneMapped={false} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/* A little pigeon that pecks the ground and turns its head — a few scattered near the food stalls. */
function Pigeon({ position = [0, 0, 0], rotation = [0, 0, 0], color = '#9aa3b0', phase = 0 }) {
  const head = useRef(), body = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    const t = st.clock.elapsedTime * 2.2 + phase;
    const peck = Math.max(0, Math.sin(t));
    if (head.current) { head.current.position.y = 0.14 - peck * 0.12; head.current.rotation.x = peck * 1.0; }
    if (body.current) body.current.rotation.y = 0.28 * Math.sin(t * 0.15 + phase);
  });
  return (
    <group position={position} rotation={rotation} scale={0.85}>
      <group ref={body}>
        {[-0.03, 0.03].map((x) => <mesh key={x} position={[x, 0.03, -0.01]}><cylinderGeometry args={[0.006, 0.006, 0.06, 5]} /><meshStandardMaterial color="#d98a3a" /></mesh>)}
        <mesh position={[0, 0.1, 0]} rotation={[0.2, 0, 0]} castShadow><sphereGeometry args={[0.085, 10, 8]} /><meshStandardMaterial color={color} roughness={0.85} /></mesh>
        <mesh position={[0, 0.11, -0.11]} rotation={[0.5, 0, 0]}><coneGeometry args={[0.055, 0.14, 6]} /><meshStandardMaterial color={color} roughness={0.85} /></mesh>
        <group ref={head} position={[0, 0.14, 0.08]}>
          <mesh><sphereGeometry args={[0.05, 10, 8]} /><meshStandardMaterial color={color} roughness={0.85} /></mesh>
          <mesh position={[0, 0.0, 0.075]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.013, 0.05, 6]} /><meshStandardMaterial color="#e0902e" roughness={0.6} /></mesh>
        </group>
      </group>
    </group>
  );
}

/* A street dog sitting on its haunches, wagging its tail and glancing around — hangs about the food stalls. */
function Dog({ position = [0, 0, 0], rotation = [0, 0, 0], color = '#b5885a' }) {
  const tail = useRef(), head = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    const t = st.clock.elapsedTime;
    if (tail.current) tail.current.rotation.z = 0.6 * Math.sin(t * 9);
    if (head.current) head.current.rotation.y = 0.3 * Math.sin(t * 0.8);
  });
  const fur = <meshStandardMaterial color={color} roughness={0.9} />;
  const dark = '#5a4330';
  return (
    <group position={position} rotation={rotation} scale={0.75}>
      {/* front legs */}
      {[-0.09, 0.09].map((x) => <mesh key={x} position={[x, 0.15, 0.17]} castShadow><cylinderGeometry args={[0.045, 0.05, 0.3, 8]} />{fur}</mesh>)}
      {[-0.09, 0.09].map((x) => <mesh key={`p${x}`} position={[x, 0.02, 0.22]}><sphereGeometry args={[0.06, 8, 6]} /><meshStandardMaterial color={dark} roughness={0.9} /></mesh>)}
      {/* haunches + angled body up to the chest (sitting) */}
      <mesh position={[0, 0.16, -0.18]} scale={[1, 0.9, 1.1]} castShadow><sphereGeometry args={[0.18, ...sph()]} />{fur}</mesh>
      <mesh position={[0, 0.3, 0.02]} rotation={[0.5, 0, 0]} scale={[1, 1.25, 1]} castShadow><sphereGeometry args={[0.15, ...sph()]} />{fur}</mesh>
      {/* tail */}
      <group ref={tail} position={[0, 0.28, -0.32]}><mesh position={[0, 0.12, 0]} rotation={[0.4, 0, 0]}><coneGeometry args={[0.04, 0.3, 7]} />{fur}</mesh></group>
      {/* neck + head */}
      <group ref={head} position={[0, 0.52, 0.12]}>
        <mesh castShadow><sphereGeometry args={[0.12, ...sph()]} />{fur}</mesh>
        <mesh position={[0, -0.02, 0.12]} castShadow><boxGeometry args={[0.1, 0.09, 0.13]} />{fur}</mesh>
        <mesh position={[0, -0.03, 0.19]}><sphereGeometry args={[0.03, 8, 6]} /><meshStandardMaterial color={dark} roughness={0.7} /></mesh>
        {[-0.07, 0.07].map((x) => <mesh key={x} position={[x, 0.11, -0.01]} rotation={[0.2, 0, x < 0 ? 0.2 : -0.2]}><coneGeometry args={[0.04, 0.12, 6]} />{fur}</mesh>)}
        {[-0.05, 0.05].map((x) => <mesh key={`e${x}`} position={[x, 0.03, 0.1]}><sphereGeometry args={[0.018, 6, 6]} /><meshStandardMaterial color="#201a14" /></mesh>)}
      </group>
    </group>
  );
}

/* A flag on a pole, its cloth rippling in the wind (vertices waved each frame). Left edge pinned to the pole. */
function Flag({ position, poleH = 4.6, w = 1.7, h = 1.05, color = '#6a4ad0' }) {
  const geo = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    const g = geo.current; if (!g) return;
    const t = st.clock.elapsedTime, pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = (pos.getX(i) + w / 2) / w;      // 0 at pole → 1 at the tip
      pos.setZ(i, (Math.sin(k * w * 4 - t * 5) * 0.14 + Math.sin(k * w * 2.3 - t * 3) * 0.06) * k);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  });
  return (
    <group position={position}>
      <mesh position={[0, 0.08, 0]}><cylinderGeometry args={[0.3, 0.38, 0.16, 20]} /><meshStandardMaterial color="#3a404a" metalness={0.4} roughness={0.5} /></mesh>
      <mesh position={[0, poleH / 2, 0]}><cylinderGeometry args={[0.05, 0.06, poleH, 12]} /><meshStandardMaterial color="#c9ced6" metalness={0.7} roughness={0.3} /></mesh>
      <mesh position={[0, poleH + 0.05, 0]}><sphereGeometry args={[0.08, ...sph()]} /><meshStandardMaterial color="#e2c35a" metalness={0.8} roughness={0.25} /></mesh>
      <mesh position={[w / 2 + 0.05, poleH - h / 2 - 0.2, 0]} castShadow>
        <planeGeometry ref={geo} args={[w, h, 20, 10]} />
        <meshStandardMaterial color={color} side={THREE.DoubleSide} roughness={0.7} metalness={0.05} />
      </mesh>
    </group>
  );
}

function Bench({ position, rotation = [0, 0, 0] }) {
  return (
    <group position={position} rotation={rotation}>
      {[0, 1, 2].map((i) => <mesh key={`s${i}`} position={[0, 0.45, -0.16 + i * 0.16]} castShadow><boxGeometry args={[1.6, 0.05, 0.13]} /><meshStandardMaterial color="#a8743f" roughness={0.8} /></mesh>)}
      {[0, 1].map((i) => <mesh key={`b${i}`} position={[0, 0.66 + i * 0.17, -0.27]} rotation={[-0.15, 0, 0]}><boxGeometry args={[1.6, 0.11, 0.04]} /><meshStandardMaterial color="#a8743f" roughness={0.8} /></mesh>)}
      {[-0.68, 0.68].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.22, 0]}><boxGeometry args={[0.05, 0.44, 0.42]} /><meshStandardMaterial color="#2f343c" metalness={0.6} roughness={0.4} /></mesh>
          <mesh position={[0, 0.64, -0.26]} rotation={[-0.15, 0, 0]}><boxGeometry args={[0.05, 0.42, 0.05]} /><meshStandardMaterial color="#2f343c" metalness={0.6} roughness={0.4} /></mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * The ground outside the glass building: grass, a paved footpath along the front, a paved plaza under the food stalls,
 * an asphalt driveway into the parking, trees round the edge, street lamps on the footpath and benches by the stalls.
 * `left`/`right` are the ground's edges, `front` the building's front wall, `end` the far edge of the ground.
 */
/**
 * The garden on the lawn left of the parking: a round fountain with moving water, a stone ring path with four
 * spokes, flower beds between them, benches facing the fountain and small garden lights that glow at night.
 */
function Garden({ position, dark }) {
  const jet = useRef(null), ripple = useRef(null), drops = useRef(null);
  useFrame(({ clock }) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    const t = clock.elapsedTime;
    if (jet.current) jet.current.scale.y = 1 + Math.sin(t * 3) * 0.08;
    if (ripple.current) { const k = (t * 0.6) % 1; ripple.current.scale.setScalar(0.4 + k * 1.1); ripple.current.material.opacity = 0.5 * (1 - k); }
    if (drops.current) drops.current.rotation.y = t * 0.8;
  });
  const stone = dark ? '#5d616c' : '#d4ccbd', water = dark ? '#2f6f9a' : '#5fb4e6';
  const R = 4.2;                                        // ring path radius
  const bed = (a) => [Math.cos(a) * 3.0, Math.sin(a) * 3.0];
  return (
    <group position={position}>
      {/* the ring path and four spokes */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}><ringGeometry args={[R - 0.55, R + 0.55, 48]} /><meshStandardMaterial color={stone} roughness={0.9} /></mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, i * Math.PI / 2 + Math.PI / 4]} position={[0, 0.021, 0]}><planeGeometry args={[R * 2 - 0.4, 0.9]} /><meshStandardMaterial color={stone} roughness={0.9} /></mesh>
      ))}
      {/* flower beds between the spokes */}
      {[0, 1, 2, 3].map((i) => {
        const a = i * Math.PI / 2, [x, z] = bed(a);
        return (
          <group key={`b${i}`} position={[x, 0, z]}>
            <mesh position={[0, 0.09, 0]} receiveShadow><cylinderGeometry args={[0.8, 0.85, 0.18, 20]} /><meshStandardMaterial color={dark ? '#4a3a2c' : '#6b4a30'} roughness={1} /></mesh>
            {Array.from({ length: 9 }, (_, k) => {
              const r = 0.2 + (k % 3) * 0.2, b = k * 2.1 + i;
              return <mesh key={k} position={[Math.cos(b) * r, 0.28, Math.sin(b) * r]}><icosahedronGeometry args={[0.15, 0]} /><meshStandardMaterial color={['#e2557a', '#f2c94c', '#bb6bd9', '#f2994a', '#ffffff'][(k + i) % 5]} roughness={0.8} flatShading /></mesh>;
            })}
            <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.72, 0.72, 0.06, 20]} /><meshStandardMaterial color="#4f8f3f" roughness={1} /></mesh>
          </group>
        );
      })}
      {/* the fountain: a stone basin, water, a middle bowl and a jet */}
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow><cylinderGeometry args={[1.7, 1.8, 0.5, 36, 1, true]} /><meshStandardMaterial color={stone} roughness={0.7} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.5, 1.72, 36]} /><meshStandardMaterial color={stone} roughness={0.7} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[1.5, 1.5, 0.5, 36, 1, true]} /><meshStandardMaterial color={dark ? '#4b4f59' : '#bdb4a4'} roughness={0.8} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, 0.4, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[1.5, 36]} /><meshStandardMaterial color={water} roughness={0.1} metalness={0.3} emissive={water} emissiveIntensity={dark ? 0.35 : 0.08} /></mesh>
      <mesh ref={ripple} position={[0, 0.41, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.9, 1.0, 36]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.4} depthWrite={false} /></mesh>
      <mesh position={[0, 0.85, 0]}><cylinderGeometry args={[0.14, 0.2, 0.8, 14]} /><meshStandardMaterial color={stone} roughness={0.7} /></mesh>
      <mesh position={[0, 1.27, 0]}><cylinderGeometry args={[0.6, 0.3, 0.16, 24]} /><meshStandardMaterial color={stone} roughness={0.7} /></mesh>
      <mesh position={[0, 1.36, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.52, 24]} /><meshStandardMaterial color={water} roughness={0.1} emissive={water} emissiveIntensity={dark ? 0.35 : 0.08} /></mesh>
      <mesh ref={jet} position={[0, 1.36, 0]}><cylinderGeometry args={[0.03, 0.07, 0.9, 10]} /><meshStandardMaterial color="#d8f0ff" transparent opacity={0.7} emissive="#bfe6ff" emissiveIntensity={dark ? 0.6 : 0.1} depthWrite={false} /></mesh>
      <group ref={drops} position={[0, 1.2, 0]}>
        {Array.from({ length: 8 }, (_, k) => (
          <mesh key={k} position={[Math.cos(k * Math.PI / 4) * 0.62, -0.25, Math.sin(k * Math.PI / 4) * 0.62]}><cylinderGeometry args={[0.015, 0.03, 0.55, 6]} /><meshStandardMaterial color="#d8f0ff" transparent opacity={0.55} depthWrite={false} /></mesh>
        ))}
      </group>
      {dark && <Lamp position={[0, 1.2, 0]} intensity={0.5} distance={5} color="#8fd0ff" />}
      {/* benches on the ring path, facing the fountain */}
      {[Math.PI / 2, -Math.PI / 2, Math.PI].map((a) => (
        <Bench key={a} position={[Math.cos(a) * (R + 1.05), 0, Math.sin(a) * (R + 1.05)]} rotation={[0, -a - Math.PI / 2, 0]} />
      ))}
      {/* small garden lights on the spokes */}
      {[0, 1, 2, 3].map((i) => {
        const a = i * Math.PI / 2 + Math.PI / 4;
        return (
          <group key={`l${i}`} position={[Math.cos(a) * 2.2 + Math.cos(a + Math.PI / 2) * 0.62, 0, Math.sin(a) * 2.2 + Math.sin(a + Math.PI / 2) * 0.62]}>
            <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.035, 0.045, 0.5, 8]} /><meshStandardMaterial color="#2b2f36" /></mesh>
            <mesh position={[0, 0.55, 0]}><sphereGeometry args={[0.09, ...sph()]} /><meshStandardMaterial color="#fff3cf" emissive="#ffd98a" emissiveIntensity={dark ? 1.4 : 0.2} /></mesh>
          </group>
        );
      })}
    </group>
  );
}

function OutdoorYard({ dark, left, right, front, end }) {
  const grass = useCanvasTexFreed((g, S) => {
    g.fillStyle = dark ? '#33503a' : '#86b864'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const l = Math.random();
      g.fillStyle = dark ? `rgba(${l > 0.5 ? '120,170,110' : '20,40,25'},${Math.random() * 0.25})` : `rgba(${l > 0.5 ? '170,214,120' : '70,120,50'},${Math.random() * 0.3})`;
      g.fillRect(Math.random() * S, Math.random() * S, 1.2, 2.6);
    }
  }, [6, 3], [dark]);
  const pavers = useCanvasTexFreed((g, S) => {
    const base = dark ? '#4a4d57' : '#d8cfc0', joint = dark ? '#363941' : '#b9ad9a';
    g.fillStyle = joint; g.fillRect(0, 0, S, S);
    const rows = 8, h = S / rows, w = S / 4;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? w / 2 : 0;
      for (let c = -1; c < 5; c++) {
        const shade = (Math.random() - 0.5) * 14;
        const v = (hex) => Math.max(0, Math.min(255, parseInt(hex, 16) + shade));
        g.fillStyle = `rgb(${v(base.slice(1, 3))},${v(base.slice(3, 5))},${v(base.slice(5, 7))})`;
        g.fillRect(c * w + off + 2, r * h + 2, w - 4, h - 4);
      }
    }
  }, [10, 2], [dark]);
  const asphalt = dark ? '#2e3239' : '#555b64';
  const W = right - left, D = end - front;
  const walkD = 2.4;                                   // footpath depth, along the front wall
  const plaza = { l: 1.5, r: Math.min(right - 1, 38.5), f: front + walkD, b: end - 1.6 };
  const flat = (y) => ({ rotation: [-Math.PI / 2, 0, 0], receiveShadow: true, position: [0, y, 0] });
  // the ground layers are kept apart by height alone (4 mm or more), with no depth pull: a pull of even 1 hid
  // whatever lay a few centimetres above a layer (tree shadows, bay lines) and cut the feet off things standing on it
  return (
    <group>
      {/* grass over the whole outside ground */}
      <mesh {...flat(0.01)} position={[(left + right) / 2, 0.01, (front + end) / 2]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={grass} roughness={1} />
      </mesh>
      {/* footpath along the building front, with a kerb */}
      <mesh {...flat(0.016)} position={[(left + right) / 2, 0.016, front + walkD / 2]}>
        <planeGeometry args={[W, walkD]} />
        <meshStandardMaterial map={pavers} roughness={0.9} />
      </mesh>
      <mesh position={[(left + right) / 2, 0.05, front + walkD]}><boxGeometry args={[W, 0.1, 0.16]} /><meshStandardMaterial color={dark ? '#5b5f6a' : '#e9e4da'} roughness={0.8} /></mesh>
      {/* plaza under the food stalls */}
      <mesh {...flat(0.017)} position={[(plaza.l + plaza.r) / 2, 0.017, (plaza.f + plaza.b) / 2]}>
        <planeGeometry args={[plaza.r - plaza.l, plaza.b - plaza.f]} />
        <meshStandardMaterial map={pavers} roughness={0.9} />
      </mesh>
      {[[plaza.l, 0], [plaza.r, 0]].map(([x]) => (
        <mesh key={x} position={[x, 0.05, (plaza.f + plaza.b) / 2]}><boxGeometry args={[0.16, 0.1, plaza.b - plaza.f]} /><meshStandardMaterial color={dark ? '#5b5f6a' : '#e9e4da'} roughness={0.8} /></mesh>
      ))}
      <mesh position={[(plaza.l + plaza.r) / 2, 0.05, plaza.b]}><boxGeometry args={[plaza.r - plaza.l + 0.16, 0.1, 0.16]} /><meshStandardMaterial color={dark ? '#5b5f6a' : '#e9e4da'} roughness={0.8} /></mesh>
      {/* asphalt round the parking and a driveway out to the road */}
      <mesh {...flat(0.021)} position={[-8.5, 0.021, 20]}>
        <planeGeometry args={[18.4, 9.6]} />
        <meshStandardMaterial color={asphalt} roughness={0.95} />
      </mesh>
      <mesh {...flat(0.021)} position={[-14.2, 0.021, (24.8 + end) / 2]}>
        <planeGeometry args={[4.2, end - 24.8]} />
        <meshStandardMaterial color={asphalt} roughness={0.95} />
      </mesh>
      {/* trees round the edge, clear of the plaza and the driveway */}
      {[[left + 2, 16.5, 1.05, 0], [left + 2.2, 22.5, 0.9, 1], [left + 2, 26.6, 1.1, 2], [-8, 26.6, 0.95, 3], [-3.5, 26.8, 1.05, 1],
        [right - 2, 16.6, 1, 2], [right - 2.2, 22, 1.1, 0], [right - 2, 26.6, 0.95, 3]]
        .filter(([x]) => !(x > plaza.l - 1.2 && x < plaza.r + 1.2))
        .map(([x, z, s, t]) => <Tree key={`${x}-${z}`} position={[x, 0, z]} s={s} tint={t} />)}
      {/* street lamps on the footpath */}
      {Array.from({ length: Math.floor(W / 11) }, (_, i) => left + 5.5 + i * 11)
        .filter((x) => Math.abs(x - 20) > 2.5)          // keep the entrance clear
        .map((x) => <StreetLamp key={x} position={[x, 0, front + walkD - 0.35]} dark={dark} />)}
      {/* shade trees in round stone planters on the plaza, and flower boxes at its front corners */}
      {[plaza.l + 2, 26.5, plaza.r - 2].filter((x) => x > plaza.l && x < plaza.r).map((x, i) => (
        <group key={`pit${x}`} position={[x, 0, plaza.b - 1.9]}>
          <mesh position={[0, 0.17, 0]} castShadow receiveShadow><cylinderGeometry args={[0.95, 1, 0.34, 24]} /><meshStandardMaterial color={dark ? '#5b5f6a' : '#cfc7b8'} roughness={0.85} /></mesh>
          <mesh position={[0, 0.345, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.85, 24]} /><meshStandardMaterial color="#5a3d26" roughness={1} /></mesh>
          <Tree position={[0, 0.3, 0]} s={0.85} tint={i + 1} />
        </group>
      ))}
      {[plaza.l + 0.9, plaza.r - 0.9].map((x) => (
        <group key={`fl${x}`} position={[x, 0, plaza.f + 0.75]}>
          <mesh position={[0, 0.25, 0]} castShadow><boxGeometry args={[1.2, 0.5, 0.9]} /><meshStandardMaterial color={dark ? '#4c505b' : '#b8a68a'} roughness={0.85} /></mesh>
          {[[-0.35, -0.2, '#e2557a'], [0, 0.15, '#f2c94c'], [0.35, -0.15, '#e2557a'], [-0.1, -0.25, '#bb6bd9'], [0.3, 0.22, '#f2994a']].map(([dx, dz, c], k) => (
            <mesh key={k} position={[dx, 0.6, dz]}><icosahedronGeometry args={[0.17, 0]} /><meshStandardMaterial color={c} roughness={0.8} flatShading /></mesh>
          ))}
          <mesh position={[0, 0.52, 0]}><boxGeometry args={[1.1, 0.06, 0.8]} /><meshStandardMaterial color="#4f8f3f" roughness={1} /></mesh>
        </group>
      ))}
      {/* a low clipped hedge along the footpath, left of the parking */}
      {left + 1 < -19 && (
        <mesh position={[(left + 1 - 19) / 2, 0.3, front + walkD + 0.45]} castShadow>
          <boxGeometry args={[-19 - (left + 1), 0.6, 0.6]} />
          <meshStandardMaterial color={dark ? '#2f5a34' : '#4e9441'} roughness={1} />
        </mesh>
      )}
      {/* a garden with a fountain on the lawn left of the parking */}
      {left + 1 < -19 && <Garden position={[(left + 2 - 18.5) / 2 + 0.6, 0, (front + walkD + 1 + end) / 2 + 0.2]} dark={dark} />}
      {/* benches at the plaza's back edge, facing the stalls */}
      {[9.5, 16.5, 30.5].filter((x) => x < plaza.r - 1).map((x) => <Bench key={x} position={[x, 0, plaza.b - 0.6]} rotation={[0, Math.PI, 0]} />)}
    </group>
  );
}

/**
 * The site as a finished model: a solid base with earth sides under the whole ground, and a two-lane road along the
 * front (z from `roadFront` to `roadEnd`) with a dashed centre line, kerbs and a zebra crossing at the driveway.
 */
function SiteBase({ dark, left, right, back, roadFront, roadEnd, crossingX }) {
  const W = right - left, D = roadEnd - back, cz = (back + roadEnd) / 2;
  const roadD = roadEnd - roadFront, roadZ = (roadFront + roadEnd) / 2;
  const kerb = dark ? '#5b5f6a' : '#e9e4da';
  const dashes = Array.from({ length: Math.floor(W / 3) }, (_, i) => left + 1.5 + i * 3);
  return (
    <group>
      {/* the base: its top sits just under the ground, only the sides show */}
      <mesh position={[(left + right) / 2, -0.505, cz]} receiveShadow>
        <boxGeometry args={[W, 1, D]} />
        <meshStandardMaterial color={dark ? '#3a2f28' : '#8a6a4c'} roughness={1} />
      </mesh>
      {/* a thin band of topsoil and grass along the top edge of the sides */}
      <mesh position={[(left + right) / 2, -0.06, cz]}>
        <boxGeometry args={[W + 0.02, 0.1, D + 0.02]} />
        <meshStandardMaterial color={dark ? '#2f4a33' : '#6fa152'} roughness={1} />
      </mesh>
      {/* road */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(left + right) / 2, 0.004, roadZ]} receiveShadow>
        <planeGeometry args={[W, roadD]} />
        <meshStandardMaterial color={dark ? '#24272d' : '#474c54'} roughness={0.95} />
      </mesh>
      {dashes.map((x) => (
        <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.012, roadZ]}>
          <planeGeometry args={[1.5, 0.12]} />
          <meshBasicMaterial color={dark ? '#c9b25a' : '#f2d04b'} />
        </mesh>
      ))}
      {/* white edge lines, and the kerb on the far side */}
      {[roadFront + 0.25, roadEnd - 0.25].map((z) => (
        <mesh key={z} rotation={[-Math.PI / 2, 0, 0]} position={[(left + right) / 2, 0.012, z]}>
          <planeGeometry args={[W, 0.08]} />
          <meshBasicMaterial color="#f4f4f0" />
        </mesh>
      ))}
      <mesh position={[(left + right) / 2, 0.06, roadEnd + 0.08]}><boxGeometry args={[W, 0.12, 0.16]} /><meshStandardMaterial color={kerb} roughness={0.8} /></mesh>
      {/* zebra crossing in front of the driveway */}
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[crossingX + 4, 0.013, roadFront + 0.6 + i * ((roadD - 1.2) / 5)]}>
          <planeGeometry args={[2.4, 0.35]} />
          <meshBasicMaterial color="#f4f4f0" />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Traffic on the front road: each vehicle drives along its lane at its own speed and comes back in at the far end.
 * India drives on the left, so traffic going +x keeps to the lane nearer the building.
 */
// always on the move: never watched by AutoBatch (it would only find them moved, check after check)
const NO_BATCH = { noBatch: true };
const TRAFFIC = [
  { kind: 'car', color: '#2d6fd6', lane: 0, speed: 5.2, start: 0.05 },
  { kind: 'auto', lane: 0, speed: 3.6, start: 0.55 },
  { kind: 'car', color: '#f2f2f2', lane: 1, speed: 4.6, start: 0.3 },
  { kind: 'bike', color: '#c62f2f', lane: 1, speed: 6.2, start: 0.8 },
  { kind: 'car', color: '#e0a32b', lane: 1, speed: 4.1, start: 0.62 },
];
function RoadTraffic({ left, right, laneZ }) {
  const refs = useRef([]);
  const span = right - left;
  // fast mode: each car, auto and bike is drawn in a few pieces (body, glass, lights, tyres, rims) instead of one per
  // part: about 30 draws fewer while the traffic is in view, and it still drives as one
  useEffect(() => {
    if (!MOTION.calm) return undefined;
    const undo = refs.current.filter(Boolean).map((g) => joinOwnParts(g, true));
    return () => undo.forEach((u) => u());
  }, []);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    TRAFFIC.forEach((v, i) => {
      const g = refs.current[i]; if (!g) return;
      const d = (v.start * span + t * v.speed) % (span + 8);   // 8 units off the edge before coming back in
      g.position.x = v.lane === 0 ? left - 4 + d : right + 4 - d;
      g.visible = g.position.x > left + 1 && g.position.x < right - 1;   // never hanging off the model's edge
    });
  });
  return (
    <group>
      {TRAFFIC.map((v, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }} position={[0, 0, laneZ[v.lane]]} rotation={[0, v.lane === 0 ? 0 : Math.PI, 0]} userData={NO_BATCH}>
          {v.kind === 'car' && <group scale={0.85}><Car position={[0, 0, 0]} rotation={[0, 0, 0]} color={v.color} /></group>}
          {v.kind === 'auto' && <AutoRickshaw position={[0, 0, 0]} rotation={[0, 0, 0]} />}
          {v.kind === 'bike' && <Motorbike position={[0, 0, 0]} rotation={[0, 0, 0]} color={v.color} />}
        </group>
      ))}
    </group>
  );
}

function Parking({ position }) {
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} receiveShadow><planeGeometry args={[17, 8.5]} /><meshStandardMaterial color="#4a4f58" roughness={0.95} /></mesh>
      {[-8.25, -4.95, -1.65, 1.65, 4.95, 8.25].map((x) => <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.03, -1.2]}><planeGeometry args={[0.08, 5.2]} /><meshBasicMaterial color="#f4f4f0" /></mesh>)}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -3.8]}><planeGeometry args={[16.5, 0.08]} /><meshBasicMaterial color="#f4f4f0" /></mesh>
      {/* nose toward the building (-z) */}
      <Car position={[-6.6, 0, -1.3]} rotation={[0, Math.PI / 2, 0]} color="#c62f2f" />
      <Car position={[-3.3, 0, -1.3]} rotation={[0, Math.PI / 2, 0]} color="#ffffff" />
      <AutoRickshaw position={[0, 0, -1.4]} rotation={[0, Math.PI / 2, 0]} />
      <group position={[3.3, 0, -1.4]}>
        <Motorbike position={[-0.6, 0, 0]} rotation={[0, Math.PI / 2, 0]} color="#1f4fa8" />
        <Motorbike position={[0.6, 0, 0.2]} rotation={[0, Math.PI / 2, 0]} color="#2a2d33" />
      </group>
      <group position={[6.6, 0, -1.6]}>
        <Bicycle position={[-0.5, 0, 0]} rotation={[0, Math.PI / 2, 0]} color="#1D9E75" />
        <Bicycle position={[0.4, 0, 0.2]} rotation={[0, Math.PI / 2, 0]} color="#e08a2b" />
      </group>
      {/* P sign */}
      <group position={[-8.9, 0, 3.4]}>
        <mesh position={[0, 1.1, 0]}><cylinderGeometry args={[0.05, 0.05, 2.2, 10]} /><meshStandardMaterial color="#8d95a1" metalness={0.6} /></mesh>
        <Billboard position={[0, 2.35, 0]}>
          <RoundedBox args={[0.8, 0.8, 0.06]} radius={0.1} smoothness={3}><meshStandardMaterial color="#1f6fb5" /></RoundedBox>
          <Text position={[0, 0, 0.085]} fontSize={0.55} color="#ffffff" anchorX="center" anchorY="middle">P</Text>
        </Billboard>
      </group>
    </group>
  );
}

/* The Director's own suite, apart from the other cabins: glass walls, an executive desk, a sofa (where Devang is always
   asleep), a wall TV, an AC unit and a private washroom. Front (+z) has the door. */
function DirectorSuite({ position, dark }) {
  const fr = dark ? '#8fb6d6' : '#20242c';
  const accent = '#6a4ad0';
  const H = 3.6, hw = 4.4, hd = 5.6, dx = -2.6, dg = 0.75;   // size; door centre and half width on the front wall
  const Pane = ({ args, pos, rot }) => <mesh position={pos} rotation={rot}><planeGeometry args={args} /><meshStandardMaterial color="#cfe8f5" transparent opacity={0.16} roughness={0.05} metalness={0.22} side={THREE.DoubleSide} depthWrite={false} /></mesh>;
  const Post = ({ pos, args, color = fr }) => <mesh position={pos}><boxGeometry args={args} /><meshStandardMaterial color={color} metalness={0.5} roughness={0.4} /></mesh>;
  const Box = ({ pos, args, color, rough = 0.6, metal = 0 }) => <mesh position={pos} castShadow><boxGeometry args={args} /><meshStandardMaterial color={color} roughness={rough} metalness={metal} /></mesh>;
  const lw = dx - dg + hw, rw = hw - (dx + dg);
  const washWall = dark ? '#3a4356' : '#e9edf1';   // the same as the shared washroom (it stayed bright white at night)
  return (
    <group position={position}>
      {/* carpet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}><planeGeometry args={[hw * 2, hd * 2]} /><meshStandardMaterial color={accent} transparent opacity={dark ? 0.22 : 0.12} roughness={1} depthWrite={false} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-0.4, 0.04, 2.3]}><planeGeometry args={[4.2, 3.0]} /><meshStandardMaterial color={dark ? '#5e574b' : '#d9cdb4'} roughness={1} /></mesh>
      {/* glass walls, the door on the front */}
      <Pane args={[lw, H]} pos={[-hw + lw / 2, H / 2, hd]} />
      <Pane args={[rw, H]} pos={[hw - rw / 2, H / 2, hd]} />
      <Pane args={[hw * 2, H]} pos={[0, H / 2, -hd]} />
      <Pane args={[hd * 2, H]} pos={[hw, H / 2, 0]} rot={[0, Math.PI / 2, 0]} />
      <Pane args={[hd * 2, H]} pos={[-hw, H / 2, 0]} rot={[0, Math.PI / 2, 0]} />
      {[[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]].map((c, i) => <Post key={i} pos={[c[0], H / 2, c[1]]} args={[0.12, H, 0.12]} />)}
      <Post pos={[0, H, hd]} args={[hw * 2, 0.09, 0.09]} />
      <Post pos={[0, H, -hd]} args={[hw * 2, 0.09, 0.09]} />
      <Post pos={[hw, H, 0]} args={[0.09, 0.09, hd * 2]} />
      <Post pos={[-hw, H, 0]} args={[0.09, 0.09, hd * 2]} />
      <Post pos={[dx - dg, H / 2, hd]} args={[0.09, H, 0.12]} />
      <Post pos={[dx + dg, H / 2, hd]} args={[0.09, H, 0.12]} />
      <group position={[dx, 0, hd]}><SlidingDoor width={dg * 2 - 0.08} height={H - 0.1} reach={2} /></group>

      {/* executive desk (back left), big chair, two visitor chairs, a lamp */}
      <group position={[-1.8, 0, -3.9]}>
        <RoundedBox args={[2.8, 0.12, 1.1]} radius={0.05} smoothness={3} position={[0, 0.8, 0]} castShadow><meshStandardMaterial color="#4a3526" roughness={0.45} /></RoundedBox>
        <Box pos={[-1.25, 0.4, 0]} args={[0.2, 0.78, 1.0]} color="#3b2a1e" />
        <Box pos={[1.25, 0.4, 0]} args={[0.2, 0.78, 1.0]} color="#3b2a1e" />
        <Box pos={[0, 0.45, -0.45]} args={[2.3, 0.6, 0.06]} color="#3b2a1e" />
        <mesh position={[0, 1.22, 0.1]}><boxGeometry args={[1.1, 0.62, 0.05]} /><meshStandardMaterial color="#0e1526" emissive="#123a6b" emissiveIntensity={0.5} toneMapped={false} /></mesh>
        <mesh position={[0.95, 0.98, 0.1]}><cylinderGeometry args={[0.04, 0.12, 0.35, 12]} /><meshStandardMaterial color="#c9a24a" metalness={0.6} roughness={0.3} /></mesh>
        <mesh position={[0.95, 1.2, 0.1]}><coneGeometry args={[0.18, 0.2, 16, 1, true]} /><meshStandardMaterial color="#f5e9c8" emissive="#f5d98a" emissiveIntensity={0.4} side={THREE.DoubleSide} /></mesh>
        <group position={[0, 0, -1.0]}><OfficeChair color="#2b2b30" /></group>
        {/* Sahil, always at work in the main seat, with a keyboard in front */}
        <SeatedWorker name="Sahil" color="#3c267e" position={[0, 0, -0.85]} />
        <mesh position={[0, 0.875, -0.4]}><boxGeometry args={[0.6, 0.03, 0.2]} /><meshStandardMaterial color="#2a2d33" roughness={0.6} /></mesh>
        <group position={[-0.6, 0, 1.0]} rotation={[0, Math.PI, 0]}><OfficeChair color={accent} /></group>
        <group position={[0.6, 0, 1.0]} rotation={[0, Math.PI, 0]}><OfficeChair color={accent} /></group>
      </group>

      {/* AC unit high on the back wall, with a soft blue light */}
      <WallAC position={[-1.8, 3.0, -hd + 0.22]} />

      {/* wall TV on the right wall, facing the sofa */}
      <group position={[hw - 0.12, 1.9, 2.3]} rotation={[0, -Math.PI / 2, 0]}>
        <RoundedBox args={[2.4, 1.4, 0.08]} radius={0.04} smoothness={3}><meshStandardMaterial color="#121418" metalness={0.4} roughness={0.35} /></RoundedBox>
        <mesh position={[0, 0, 0.045]}><planeGeometry args={[2.28, 1.28]} /><meshStandardMaterial color="#1d3a7a" emissive="#2f5fc4" emissiveIntensity={0.55} toneMapped={false} /></mesh>
        <mesh position={[-0.5, 0.2, 0.05]}><planeGeometry args={[0.9, 0.5]} /><meshBasicMaterial color="#7F77DD" transparent depthWrite={false} opacity={0.8} /></mesh>
        <mesh position={[0.55, -0.25, 0.05]}><planeGeometry args={[0.8, 0.3]} /><meshBasicMaterial color="#1D9E75" transparent depthWrite={false} opacity={0.8} /></mesh>
        <Box pos={[0, -1.25, 0.25]} args={[2.2, 0.45, 0.45]} color="#3b2a1e" />
      </group>

      {/* sofa facing the TV, with a coffee table — Devang is always asleep here (the seat sits 1.5 cm inside the arms) */}
      <group position={[-0.6, 0, 2.3]} rotation={[0, Math.PI / 2, 0]}>
        <RoundedBox args={[2.6, 0.42, 0.92]} radius={0.1} smoothness={3} position={[0, 0.32, 0]} castShadow><meshStandardMaterial color="#3d4f7a" roughness={0.8} /></RoundedBox>
        <RoundedBox args={[2.6, 0.7, 0.25]} radius={0.1} smoothness={3} position={[0, 0.72, -0.36]} castShadow><meshStandardMaterial color="#34446b" roughness={0.8} /></RoundedBox>
        {[-1, 1].map((sx) => <RoundedBox key={sx} args={[0.25, 0.62, 0.95]} radius={0.1} smoothness={3} position={[sx * 1.3, 0.45, 0]} castShadow><meshStandardMaterial color="#34446b" roughness={0.8} /></RoundedBox>)}
        <mesh position={[0.95, 0.62, 0.05]} rotation={[0, 0, 0.2]}><boxGeometry args={[0.45, 0.14, 0.5]} /><meshStandardMaterial color="#f2efe6" roughness={0.9} /></mesh>
        <group rotation={[0, -Math.PI / 2, 0]} position={[0, 0, 0.05]}><SleepingRobot name="Devang" /></group>
      </group>
      <group position={[1.1, 0, 2.3]}>
        <RoundedBox args={[0.8, 0.08, 1.4]} radius={0.03} smoothness={3} position={[0, 0.45, 0]}><meshStandardMaterial color="#cfe8f5" transparent depthWrite={false} opacity={0.5} roughness={0.1} /></RoundedBox>
        {[-1, 1].map((sz) => <mesh key={sz} position={[0, 0.22, sz * 0.55]}><boxGeometry args={[0.06, 0.44, 0.06]} /><meshStandardMaterial color="#9aa2ad" metalness={0.6} /></mesh>)}
        {/* snacks on the table: a burger on a plate, fries, a pizza slice, a cola and a donut */}
        <TableFood />
      </group>
      <Plant position={[-hw + 0.6, 0, hd - 0.7]} />

      {/* private washroom (back right): closed walls, its own door, a toilet and a basin */}
      <group position={[2.9, 0, -3.9]}>
        <Box pos={[0, 1.4, -1.6]} args={[2.9, 2.8, 0.1]} color={washWall} />
        <Box pos={[-1.45, 1.4, 0]} args={[0.1, 2.8, 3.3]} color={washWall} />
        <Box pos={[0.55, 1.4, 1.6]} args={[1.8, 2.8, 0.1]} color={washWall} />
        <Box pos={[-1.0, 1.4, 1.6]} args={[0.08, 2.8, 0.12]} color="#c9ced6" />
        {/* the door stands 6 mm proud of the wall it overlaps, so the two never flicker */}
        <Box pos={[-0.6, 1.25, 1.626]} args={[0.75, 2.5, 0.06]} color="#a7b4c4" />
        <mesh position={[-0.35, 1.25, 1.68]}><sphereGeometry args={[0.05, 10, 10]} /><meshStandardMaterial color="#c9ced6" metalness={0.7} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}><planeGeometry args={[2.8, 3.1]} /><meshStandardMaterial color={dark ? '#4a5466' : '#cfd8e3'} roughness={0.4} /></mesh>
        {/* toilet */}
        <group position={[0.7, 0, -1.1]}>
          <mesh position={[0, 0.22, 0]}><cylinderGeometry args={[0.2, 0.16, 0.44, 18]} /><meshStandardMaterial color="#ffffff" roughness={0.3} /></mesh>
          <mesh position={[0, 0.46, 0.04]}><cylinderGeometry args={[0.24, 0.24, 0.05, 20]} /><meshStandardMaterial color="#f4f6f8" roughness={0.3} /></mesh>
          <Box pos={[0, 0.62, -0.28]} args={[0.5, 0.42, 0.18]} color="#ffffff" rough={0.3} />
        </group>
        {/* basin and mirror */}
        <group position={[-0.95, 0, -0.4]}>
          <Box pos={[0, 0.82, 0]} args={[0.45, 0.12, 0.6]} color="#ffffff" rough={0.3} />
          <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.07, 0.07, 0.8, 12]} /><meshStandardMaterial color="#d7dbe2" metalness={0.6} /></mesh>
          <mesh position={[-0.33, 1.6, 0]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[0.6, 0.8]} /><meshStandardMaterial color="#dfeaf3" metalness={0.8} roughness={0.08} /></mesh>
        </group>
        <Billboard position={[0.3, 3.15, 1.6]}>
          <RoundedBox args={[1.9, 0.42, 0.06]} radius={0.2} smoothness={4}><meshStandardMaterial color="#2d9cdb" /></RoundedBox>
          <Text position={[0, 0, 0.185]} fontSize={0.2} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.06}>WASHROOM</Text>
        </Billboard>
      </group>

      {/* name plate over the door, between the door posts (beside the door, at head height, it hid the sofa
          behind it from the usual viewing angle) */}
      <WallPlate text="DIRECTOR" accent={accent} dark={dark} size={0.15} position={[dx, 3.22, hd + 0.08]} />
    </group>
  );
}

/* ------------------------------------------------ the Private Club (Admin and Sub Admins only) */
/* Who may see the club: the main Admin (type 1) and Sub Admins (type 1 with sub_admin = 1). Nobody else gets it drawn. */
const canSeeClub = () => Number(getCurrentUserType()) === 1 || isSubAdmin();

/* A bar stool: round base, chrome post with a foot ring and a padded seat. */
function BarStool({ position, color = '#6a4ad0', h = 0.78 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[0.22, 0.24, 0.04, 20]} /><meshStandardMaterial color="#c9ced6" metalness={0.8} roughness={0.25} /></mesh>
      <mesh position={[0, h / 2, 0]}><cylinderGeometry args={[0.035, 0.035, h, 10]} /><meshStandardMaterial color="#c9ced6" metalness={0.8} roughness={0.25} /></mesh>
      <mesh position={[0, h * 0.38, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.17, 0.015, 8, 20]} /><meshStandardMaterial color="#c9ced6" metalness={0.8} roughness={0.25} /></mesh>
      <mesh position={[0, h + 0.05, 0]} castShadow><cylinderGeometry args={[0.22, 0.2, 0.1, 22]} /><meshStandardMaterial color={color} roughness={0.55} /></mesh>
    </group>
  );
}

/* Drinks for a counter or table: a cocktail glass, a whisky tumbler, a wine glass or a beer mug. */
function Drink({ kind = 'cocktail', position, color = '#ff6b9a' }) {
  const glass = <meshStandardMaterial color="#e6f4fb" transparent opacity={0.38} roughness={0.05} metalness={0.1} depthWrite={false} />;
  if (kind === 'beer') return (
    <group position={position}>
      <mesh position={[0, 0.09, 0]}><cylinderGeometry args={[0.055, 0.05, 0.17, 14]} /><meshStandardMaterial color="#e8a524" transparent opacity={0.85} roughness={0.2} /></mesh>
      <mesh position={[0, 0.185, 0]}><cylinderGeometry args={[0.057, 0.057, 0.03, 14]} /><meshStandardMaterial color="#fbf6e6" roughness={0.9} /></mesh>
      <mesh position={[0.075, 0.09, 0]} rotation={[0, 0, Math.PI / 2]}><torusGeometry args={[0.035, 0.01, 6, 12, Math.PI]} /><meshStandardMaterial color="#e6f4fb" transparent opacity={0.5} /></mesh>
    </group>
  );
  if (kind === 'whisky') return (
    <group position={position}>
      <mesh position={[0, 0.045, 0]}><cylinderGeometry args={[0.05, 0.045, 0.09, 14]} />{glass}</mesh>
      <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.044, 0.04, 0.05, 14]} /><meshStandardMaterial color="#b8641d" transparent opacity={0.85} roughness={0.15} /></mesh>
      <mesh position={[0.01, 0.06, 0.01]}><boxGeometry args={[0.04, 0.04, 0.04]} /><meshStandardMaterial color="#eaf6ff" transparent opacity={0.7} roughness={0.05} /></mesh>
    </group>
  );
  const wine = kind === 'wine';
  return (
    <group position={position}>
      <mesh position={[0, 0.005, 0]}><cylinderGeometry args={[0.045, 0.045, 0.01, 14]} />{glass}</mesh>
      <mesh position={[0, 0.07, 0]}><cylinderGeometry args={[0.007, 0.007, 0.13, 6]} />{glass}</mesh>
      {wine
        ? <mesh position={[0, 0.18, 0]}><sphereGeometry args={[0.055, 14, 10, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65]} /><meshStandardMaterial color="#7a1430" roughness={0.2} side={THREE.DoubleSide} /></mesh>
        : <mesh position={[0, 0.17, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.07, 0.08, 16]} /><meshStandardMaterial color={color} transparent opacity={0.85} roughness={0.2} /></mesh>}
      {!wine && <mesh position={[0.05, 0.215, 0]}><torusGeometry args={[0.02, 0.008, 6, 12]} /><meshStandardMaterial color="#9bd34a" roughness={0.6} /></mesh>}
    </group>
  );
}

/* The bartender: a robot behind the counter, shaking a cocktail shaker. */
function Bartender({ position, rotation = [0, 0, 0] }) {
  const shaker = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    if (!shaker.current) return;
    const t = st.clock.elapsedTime;
    const on = Math.sin(t * 0.8) > -0.2;                   // shakes for a while, then rests
    shaker.current.position.y = 0.95 + (on ? 0.07 * Math.sin(t * 18) : 0);
    shaker.current.rotation.z = on ? 0.25 * Math.sin(t * 18) : 0;
  });
  return (
    <group position={position} rotation={rotation}>
      <Robot color="#2a2f3a" />
      {/* a white shirt front and a purple bow tie */}
      <mesh position={[0, 0.5, 0.155]}><planeGeometry args={[0.16, 0.24]} /><meshStandardMaterial color="#f4f6f8" roughness={0.7} /></mesh>
      <mesh position={[0, 0.63, 0.16]}><boxGeometry args={[0.14, 0.05, 0.02]} /><meshStandardMaterial color="#6a4ad0" /></mesh>
      <group ref={shaker} position={[0.3, 0.95, 0.12]}>
        <mesh><cylinderGeometry args={[0.055, 0.045, 0.22, 14]} /><meshStandardMaterial color="#d9dde3" metalness={0.85} roughness={0.2} /></mesh>
        <mesh position={[0, 0.14, 0]}><cylinderGeometry args={[0.03, 0.055, 0.07, 14]} /><meshStandardMaterial color="#d9dde3" metalness={0.85} roughness={0.2} /></mesh>
      </group>
      <Billboard position={[0, 1.55, 0]}>
        <RoundedBox args={[1.25, 0.3, 0.04]} radius={0.14} smoothness={3}><meshStandardMaterial color="#ffffff" /></RoundedBox>
        <Text position={[0, 0, 0.135]} fontSize={0.17} color="#2a2f3a" anchorX="center" anchorY="middle">Bartender</Text>
      </Billboard>
    </group>
  );
}

/* The drinking bar: a back bar with lit shelves of bottles and a mirror, a neon BAR sign, a long counter with a marble top,
   beer taps, a purple glow under the counter, pendant lights, stools and two high tables. Built facing +z. */
function DrinkingBar({ position, dark }) {
  const BOTTLES = ['#3f7d3a', '#8a4b1c', '#c9a24a', '#e6eef5', '#6b1f3a', '#2a5c8a', '#b8641d', '#4a2d1a', '#d2e7c8', '#7a1430', '#e0b34a', '#30485c'];
  const neon = '#ff5fa2';
  return (
    <group position={position}>
      {/* back bar against the wall: cabinet, mirror, three lit shelves of bottles */}
      <group position={[0, 0, -3.25]}>
        <mesh position={[0, 0.5, 0]} castShadow><boxGeometry args={[6.6, 1.0, 0.6]} /><meshStandardMaterial color="#3b2a1e" roughness={0.55} /></mesh>
        <mesh position={[0, 1.01, 0.02]}><boxGeometry args={[6.7, 0.04, 0.66]} /><meshStandardMaterial color="#e9e6df" roughness={0.25} /></mesh>
        {[-2.2, 0, 2.2].map((x) => <mesh key={x} position={[x, 0.5, 0.305]}><planeGeometry args={[2.0, 0.8]} /><meshStandardMaterial color="#4a3526" roughness={0.5} /></mesh>)}
        <mesh position={[0, 2.05, -0.27]}><planeGeometry args={[6.4, 2.0]} /><meshStandardMaterial color="#8d9bb0" metalness={0.35} roughness={0.15} /></mesh>
        <mesh position={[0, 2.05, -0.3]}><boxGeometry args={[6.68, 2.2, 0.04]} /><meshStandardMaterial color="#2a1d14" roughness={0.6} /></mesh>
        {[1.45, 1.98, 2.51].map((y, s) => (
          <group key={y} position={[0, y, -0.1]}>
            <mesh><boxGeometry args={[6.3, 0.04, 0.3]} /><meshStandardMaterial color="#e9e6df" transparent opacity={0.6} roughness={0.1} depthWrite={false} /></mesh>
            <mesh position={[0, -0.03, 0.14]}><boxGeometry args={[6.3, 0.015, 0.015]} /><meshStandardMaterial color="#ffd98a" emissive="#ffc861" emissiveIntensity={dark ? 2 : 1.2} toneMapped={false} /></mesh>
            {Array.from({ length: 14 }, (_, k) => {
              const c = BOTTLES[(k * 5 + s * 3) % BOTTLES.length];
              const tall = 0.26 + ((k + s) % 3) * 0.05;
              return (
                <group key={k} position={[-2.9 + k * 0.445, 0.02, 0]}>
                  <mesh position={[0, tall / 2, 0]}><cylinderGeometry args={[0.055, 0.055, tall, 10]} /><meshStandardMaterial color={c} roughness={0.15} metalness={0.1} /></mesh>
                  <mesh position={[0, tall + 0.05, 0]}><cylinderGeometry args={[0.018, 0.03, 0.1, 8]} /><meshStandardMaterial color={c} roughness={0.15} /></mesh>
                  <mesh position={[0, tall * 0.45, 0.056]}><planeGeometry args={[0.07, 0.08]} /><meshStandardMaterial color="#f3efe4" roughness={0.8} /></mesh>
                </group>
              );
            })}
          </group>
        ))}
        {/* the neon sign above the mirror */}
        <group position={[-1.9, 3.38, -0.2]}>
          <RoundedBox args={[1.9, 0.62, 0.06]} radius={0.08} smoothness={3}><meshStandardMaterial color="#1a1426" roughness={0.6} /></RoundedBox>
          <Text position={[0, 0, 0.065]} fontSize={0.42} color={neon} outlineWidth={0.025} outlineColor={neon} outlineOpacity={0.5} anchorX="center" anchorY="middle" letterSpacing={0.22}>BAR</Text>
        </group>
      </group>
      {/* a raised floor behind the counter, so the bartender stands above it */}
      <mesh position={[0, 0.2, -2.25]} receiveShadow><boxGeometry args={[6.2, 0.4, 1.3]} /><meshStandardMaterial color="#2a1d14" roughness={0.7} /></mesh>
      <Bartender position={[-0.6, 0.4, -2.2]} />
      {/* the counter: dark wood slats, a marble top, a purple glow along the bottom and a brass foot rail */}
      <group position={[0, 0, -1.2]}>
        <mesh position={[0, 0.55, 0]} castShadow receiveShadow><boxGeometry args={[6.2, 1.1, 0.7]} /><meshStandardMaterial color="#2f2219" roughness={0.6} /></mesh>
        {Array.from({ length: 24 }, (_, k) => <mesh key={k} position={[-2.99 + k * 0.26, 0.6, 0.36]}><boxGeometry args={[0.16, 0.9, 0.03]} /><meshStandardMaterial color="#5a4030" roughness={0.55} /></mesh>)}
        <RoundedBox args={[6.4, 0.08, 0.9]} radius={0.03} smoothness={2} position={[0, 1.14, 0.05]} castShadow><meshStandardMaterial color="#f1efea" roughness={0.18} metalness={0.05} /></RoundedBox>
        <mesh position={[0, 1.105, 0.5]}><boxGeometry args={[6.4, 0.02, 0.02]} /><meshStandardMaterial color="#c9a24a" metalness={0.8} roughness={0.25} /></mesh>
        <mesh position={[0, 0.06, 0.37]}><boxGeometry args={[6.2, 0.04, 0.03]} /><meshStandardMaterial color="#b18cff" emissive="#8f6bff" emissiveIntensity={dark ? 2.2 : 1.3} toneMapped={false} /></mesh>
        <mesh position={[0, 0.24, 0.6]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.03, 0.03, 6.0, 10]} /><meshStandardMaterial color="#c9a24a" metalness={0.85} roughness={0.25} /></mesh>
        {[-2.8, -1.4, 0, 1.4, 2.8].map((x) => <mesh key={x} position={[x, 0.13, 0.55]}><boxGeometry args={[0.03, 0.22, 0.12]} /><meshStandardMaterial color="#c9a24a" metalness={0.85} roughness={0.25} /></mesh>)}
        {/* beer taps */}
        <group position={[-2.4, 1.18, -0.15]}>
          <mesh position={[0, 0.22, 0]}><boxGeometry args={[0.7, 0.08, 0.1]} /><meshStandardMaterial color="#d9dde3" metalness={0.85} roughness={0.2} /></mesh>
          {[[-0.22, '#e0a32b'], [0, '#2d6fd6'], [0.22, '#1D9E75']].map(([x, c]) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh position={[0, 0.11, 0]}><cylinderGeometry args={[0.025, 0.025, 0.22, 8]} /><meshStandardMaterial color="#d9dde3" metalness={0.85} roughness={0.2} /></mesh>
              <mesh position={[0, 0.36, 0.02]}><boxGeometry args={[0.05, 0.2, 0.05]} /><meshStandardMaterial color={c} roughness={0.4} /></mesh>
            </group>
          ))}
        </group>
        {/* drinks along the counter */}
        <Drink kind="cocktail" color="#ff6b9a" position={[-1.5, 1.18, 0.25]} />
        <Drink kind="beer" position={[-0.6, 1.18, 0.3]} />
        <Drink kind="whisky" position={[0.5, 1.18, 0.25]} />
        <Drink kind="wine" position={[1.2, 1.18, 0.28]} />
        <Drink kind="cocktail" color="#4fd1ff" position={[2.3, 1.18, 0.22]} />
        {/* a cocktail menu card */}
        <mesh position={[1.8, 1.26, 0.05]} rotation={[-0.25, -0.3, 0]}><boxGeometry args={[0.22, 0.28, 0.01]} /><meshStandardMaterial color="#1a1426" roughness={0.7} /></mesh>
      </group>
      {/* stools along the counter, a guest at the bar */}
      {[-2.6, -1.4, -0.2, 1.0, 2.2].map((x, k) => <BarStool key={x} position={[x, 0, -0.15]} color={k % 2 ? '#3c267e' : '#6a4ad0'} />)}
      {/* guests at the counter, sipping for real */}
      <Guest position={[1.0, 0.88, -0.15]} rotation={[0, Math.PI, 0]} color="#2d9cdb" act="drink" drink="cocktail" drinkColor="#4fd1ff" period={3.8} />
      <Guest position={[-1.4, 0.88, -0.15]} rotation={[0, Math.PI, 0]} color="#e08a2b" act="drink" drink="beer" period={4.4} offset={1.5} />
      {/* pendant lights over the counter */}
      {[-2.2, 0, 2.2].map((x) => (
        <group key={x} position={[x, 0, -1.15]}>
          <mesh position={[0, 3.7, 0]}><cylinderGeometry args={[0.008, 0.008, 1.0, 6]} /><meshStandardMaterial color="#2b2f36" /></mesh>
          <mesh position={[0, 3.12, 0]}><sphereGeometry args={[0.16, 18, 14]} /><meshStandardMaterial color="#fff1d0" emissive="#ffc861" emissiveIntensity={dark ? 1.8 : 0.9} toneMapped={false} /></mesh>
          <mesh position={[0, 3.24, 0]}><cylinderGeometry args={[0.06, 0.12, 0.08, 14]} /><meshStandardMaterial color="#c9a24a" metalness={0.8} roughness={0.25} /></mesh>
        </group>
      ))}
      <Lamp position={[0, 2.9, -0.8]} intensity={dark ? 0.9 : 0.45} distance={8} color="#ffd59a" />
      {/* two high tables with stools and drinks */}
      {[[-1.8, 2.6], [1.6, 2.9]].map(([x, z], k) => (
        <group key={k} position={[x, 0, z]}>
          <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[0.3, 0.32, 0.04, 20]} /><meshStandardMaterial color="#2b2f36" metalness={0.5} roughness={0.4} /></mesh>
          <mesh position={[0, 0.52, 0]}><cylinderGeometry args={[0.04, 0.04, 1.0, 10]} /><meshStandardMaterial color="#2b2f36" metalness={0.5} roughness={0.4} /></mesh>
          <mesh position={[0, 1.04, 0]} castShadow><cylinderGeometry args={[0.45, 0.45, 0.05, 26]} /><meshStandardMaterial color="#3b2a1e" roughness={0.45} /></mesh>
          <Drink kind={k ? 'beer' : 'cocktail'} color="#f2c94c" position={[-0.12, 1.065, 0.08]} />
          <Drink kind={k ? 'whisky' : 'wine'} position={[0.15, 1.065, -0.1]} />
          {[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI * 2 + 0.5; return <BarStool key={i} position={[Math.sin(a) * 0.75, 0, Math.cos(a) * 0.75]} color="#3c267e" />; })}
          <Guest position={[-0.75, 0.86, -0.02]} rotation={[0, Math.PI / 2, 0]} color={k ? '#1D9E75' : '#c0455f'} act="drink" drink={k ? 'whisky' : 'wine'} period={4.2} offset={k * 2} />
        </group>
      ))}
      {/* a wine fridge on the side wall; the bottle ends sit just in front of its lit glass (behind it they never showed) */}
      <group position={[-3.55, 0, 1.6]} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, 0.95, 0]} castShadow><boxGeometry args={[0.8, 1.9, 0.6]} /><meshStandardMaterial color="#1d2028" metalness={0.4} roughness={0.4} /></mesh>
        <mesh position={[0, 0.95, 0.305]}><planeGeometry args={[0.66, 1.72]} /><meshStandardMaterial color="#123a6b" emissive="#2f5fc4" emissiveIntensity={dark ? 0.9 : 0.45} toneMapped={false} /></mesh>
        {[0.35, 0.65, 0.95, 1.25, 1.55].map((y) => [-0.2, 0, 0.2].map((x) => (
          <mesh key={`${y}${x}`} position={[x, y, 0.312]}><circleGeometry args={[0.045, 10]} /><meshStandardMaterial color={y > 1 ? '#7a1430' : '#d2e7c8'} roughness={0.3} /></mesh>
        )))}
      </group>
    </group>
  );
}

/* A spa guest lying face down on a massage table, a therapist robot working beside it. Table along z. */
function MassageTable({ position, guest, therapist }) {
  const hands = useRef();
  useFrame((st) => { if (MOTION.calm) return;  // fast mode: held still, so its parts can be joined
    if (!hands.current) return;
    const t = st.clock.elapsedTime;
    hands.current.position.z = 0.25 * Math.sin(t * 1.4);
  });
  return (
    <group position={position}>
      {[[-0.32, -0.85], [0.32, -0.85], [-0.32, 0.85], [0.32, 0.85]].map(([x, z]) => <mesh key={`${x}${z}`} position={[x, 0.33, z]}><boxGeometry args={[0.07, 0.66, 0.07]} /><meshStandardMaterial color="#a8743f" roughness={0.7} /></mesh>)}
      <RoundedBox args={[0.8, 0.16, 2.0]} radius={0.06} smoothness={2} position={[0, 0.72, 0]} castShadow><meshStandardMaterial color="#efe6d6" roughness={0.85} /></RoundedBox>
      <mesh position={[0, 0.81, 0.35]}><boxGeometry args={[0.82, 0.03, 0.9]} /><meshStandardMaterial color="#ffffff" roughness={0.9} /></mesh>
      {/* a face cradle at the head end */}
      <mesh position={[0, 0.72, -1.15]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.15, 0.06, 8, 18]} /><meshStandardMaterial color="#efe6d6" roughness={0.85} /></mesh>
      {guest && <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.98, 0.35]}><group rotation={[0, Math.PI, 0]}><Robot color={guest} /></group></group>}
      {therapist && (
        <group position={[0.75, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <Robot color={therapist} />
          <group ref={hands}>
            {[-0.12, 0.12].map((x) => <mesh key={x} position={[x, 0.98, 0.45]}><sphereGeometry args={[0.07, 10, 8]} /><meshStandardMaterial color="#c7ccd6" metalness={0.3} roughness={0.5} /></mesh>)}
          </group>
        </group>
      )}
      {/* rolled towels on the foot end */}
      {[-0.15, 0.15].map((x) => <mesh key={x} position={[x, 0.88, 0.85]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.07, 0.07, 0.25, 12]} /><meshStandardMaterial color="#cfeee6" roughness={0.9} /></mesh>)}
    </group>
  );
}

/* The hot tub: a round teak rim, glowing water with bubbles and steam, a guest soaking. */
function HotTub({ position, dark }) {
  const bubbles = useRef([]), steam = useRef([]), posed = useRef(false);
  const B = useMemo(() => Array.from({ length: 10 }, (_, i) => ({ a: i * 2.4, r: 0.35 + (i % 4) * 0.3, s: 0.6 + (i % 3) * 0.25 })), []);
  useFrame((st) => {
    // fast mode: held still so its parts can be joined, the bubbles resting on the water and no steam (left where
    // they were made, all of them sat in one spot under the tub and the steam showed through the water)
    if (MOTION.calm) {
      if (posed.current) return;
      posed.current = true;
      B.forEach((b, i) => { const m = bubbles.current[i]; if (m) { m.position.set(Math.cos(b.a) * b.r, 0.52, Math.sin(b.a) * b.r); m.scale.setScalar(1); } });
      steam.current.forEach((m) => { if (m) m.visible = false; });
      return;
    }
    if (posed.current) { posed.current = false; steam.current.forEach((m) => { if (m) m.visible = true; }); }
    const t = st.clock.elapsedTime;
    B.forEach((b, i) => {
      const m = bubbles.current[i]; if (!m) return;
      const k = (t * b.s + i * 0.37) % 1;
      m.position.set(Math.cos(b.a + t * 0.3) * b.r, 0.5 + k * 0.06, Math.sin(b.a + t * 0.3) * b.r);
      m.scale.setScalar(0.6 + k);
    });
    steam.current.forEach((m, i) => {
      if (!m) return;
      const k = (t * 0.18 + i / 4) % 1;
      m.position.set(Math.cos(i * 1.7) * 0.6, 0.7 + k * 1.6, Math.sin(i * 1.7) * 0.6);
      m.scale.setScalar(0.5 + k * 0.9);
      m.material.opacity = 0.22 * (1 - k);
    });
  });
  return (
    <group position={position}>
      {/* a step round the tub, the teak rim, the water */}
      <mesh position={[0, 0.1, 0]} receiveShadow><cylinderGeometry args={[2.05, 2.1, 0.2, 40]} /><meshStandardMaterial color={dark ? '#6d7480' : '#d8d2c6'} roughness={0.8} /></mesh>
      <mesh position={[0, 0.3, 0]} castShadow><cylinderGeometry args={[1.7, 1.75, 0.6, 40, 1, true]} /><meshStandardMaterial color="#a8743f" roughness={0.6} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, 0.6, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.5, 1.78, 40]} /><meshStandardMaterial color="#8a5a32" roughness={0.55} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[1.62, 40]} /><meshStandardMaterial color="#38c6d9" emissive="#1aa6c2" emissiveIntensity={dark ? 0.9 : 0.4} roughness={0.08} metalness={0.2} transparent opacity={0.88} /></mesh>
      {B.map((b, i) => <mesh key={i} ref={(el) => { bubbles.current[i] = el; }}><sphereGeometry args={[0.04, 8, 6]} /><meshStandardMaterial color="#ffffff" transparent opacity={0.7} /></mesh>)}
      {[0, 1, 2, 3].map((i) => <mesh key={i} ref={(el) => { steam.current[i] = el; }}><sphereGeometry args={[0.35, ...sph()]} /><meshStandardMaterial color="#ffffff" transparent opacity={0.2} depthWrite={false} /></mesh>)}
      {/* a guest soaking up to the chin, a drink on the rim */}
      <group position={[-0.5, -0.12, -0.4]} rotation={[0, 0.6, 0]}><Robot color="#e08a2b" /></group>
      <Drink kind="cocktail" color="#f2c94c" position={[0.9, 0.6, -1.35]} />
      <Lamp position={[0, 1.2, 0]} intensity={dark ? 0.7 : 0.3} distance={5} color="#7fe3f0" />
    </group>
  );
}

/* A spa sun lounger with a towel, along z. */
function SpaLounger({ position, rotation = [0, 0, 0] }) {
  return (
    <group position={position} rotation={rotation}>
      {[-0.7, 0.7].map((z) => <mesh key={z} position={[0, 0.14, z]}><boxGeometry args={[0.62, 0.28, 0.06]} /><meshStandardMaterial color="#8a5a32" roughness={0.6} /></mesh>)}
      <RoundedBox args={[0.66, 0.1, 1.3]} radius={0.04} smoothness={2} position={[0, 0.32, 0.25]}><meshStandardMaterial color="#f4f1ea" roughness={0.9} /></RoundedBox>
      <RoundedBox args={[0.66, 0.1, 0.7]} radius={0.04} smoothness={2} position={[0, 0.5, -0.65]} rotation={[0.55, 0, 0]}><meshStandardMaterial color="#f4f1ea" roughness={0.9} /></RoundedBox>
      <mesh position={[0, 0.38, 0.35]}><boxGeometry args={[0.5, 0.02, 0.6]} /><meshStandardMaterial color="#1D9E75" roughness={0.9} /></mesh>
    </group>
  );
}

/* A bamboo pot: a stone pot with a few green canes. */
function BambooPot({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.22, 0]} castShadow><cylinderGeometry args={[0.26, 0.2, 0.44, 16]} /><meshStandardMaterial color="#5b5f6a" roughness={0.8} /></mesh>
      {[[-0.08, 0, 1.9], [0.07, 0.06, 2.2], [0.02, -0.08, 1.6], [-0.04, 0.09, 2.0]].map(([x, z, h], i) => (
        <group key={i} position={[x, 0.44, z]}>
          <mesh position={[0, h / 2, 0]}><cylinderGeometry args={[0.025, 0.03, h, 8]} /><meshStandardMaterial color="#6aa84f" roughness={0.6} /></mesh>
          {[0.45, 0.85, 1.25].map((y) => <mesh key={y} position={[0.08, y * h / 1.6, 0]} rotation={[0, i, 0.9]}><planeGeometry args={[0.28, 0.07]} /><meshStandardMaterial color="#4f9a45" side={THREE.DoubleSide} roughness={0.8} /></mesh>)}
        </group>
      ))}
    </group>
  );
}

/* The spa center: a teak deck with a hot tub, two massage tables, loungers, a living green wall, candles and stones,
   behind a wooden slat screen. Built facing +z, the screen on its -x side. */
function SpaCenter({ position, dark }) {
  const deck = useCanvasTexFreed((g, S) => {
    g.fillStyle = dark ? '#6b5440' : '#c8a27a'; g.fillRect(0, 0, S, S);
    const n = 8, w = S / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(${i % 2 ? '255,240,220' : '90,60,30'},${0.06 + (i % 3) * 0.03})`; g.fillRect(i * w, 0, w, S);
      g.fillStyle = dark ? 'rgba(0,0,0,.45)' : 'rgba(90,60,30,.45)'; g.fillRect(i * w, 0, 2, S);
    }
    for (let s = 0; s < 160; s++) { g.strokeStyle = `rgba(90,60,30,${Math.random() * 0.08})`; g.beginPath(); const x = Math.random() * S; g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 3, S); g.stroke(); }
  }, [3, 4], [dark]);
  const leaves = ['#3f8a3c', '#4f9a45', '#5fae4f', '#6bb95a', '#2f6f35'];
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -0.4]} receiveShadow><planeGeometry args={[7.3, 11.6]} /><meshStandardMaterial map={deck} color="#ffffff" roughness={0.85} /></mesh>
      {/* wooden slat screen between the bar and the spa, open at the front */}
      <group position={[-3.75, 0, -1.8]}>
        {Array.from({ length: 30 }, (_, k) => <mesh key={k} position={[0, 1.2, -4.35 + k * 0.3]}><boxGeometry args={[0.06, 2.4, 0.1]} /><meshStandardMaterial color="#a8743f" roughness={0.6} /></mesh>)}
        <mesh position={[0, 2.42, 0]}><boxGeometry args={[0.1, 0.06, 8.9]} /><meshStandardMaterial color="#8a5a32" roughness={0.6} /></mesh>
        <mesh position={[0, 0.03, 0]}><boxGeometry args={[0.14, 0.06, 8.9]} /><meshStandardMaterial color="#8a5a32" roughness={0.6} /></mesh>
      </group>
      {/* a living green wall on the back glass, with the SPA plate */}
      <group position={[0.2, 0, -6.05]}>
        <mesh position={[0, 1.7, 0]}><boxGeometry args={[6.2, 2.6, 0.12]} /><meshStandardMaterial color="#2f5a34" roughness={1} /></mesh>
        {Array.from({ length: 42 }, (_, k) => (
          <mesh key={k} position={[-2.9 + (k % 14) * 0.445 + ((k / 14 | 0) % 2) * 0.2, 0.7 + (k / 14 | 0) * 0.8 + (k % 3) * 0.12, 0.1]}><icosahedronGeometry args={[0.22, 0]} /><meshStandardMaterial color={leaves[k % leaves.length]} roughness={0.9} flatShading /></mesh>
        ))}
        <WallPlate text="SPA" accent="#17a0a0" dark={dark} position={[0, 3.35, 0.08]} size={0.22} />
      </group>
      <HotTub position={[0.6, 0, -3.4]} dark={dark} />
      <SpaLounger position={[3.05, 0, -4.6]} />
      <SpaLounger position={[3.05, 0, -1.9]} />
      {/* a guest relaxing on the lounger, sipping a cocktail */}
      <Guest position={[3.05, 0.42, -1.75]} rotation={[0, -Math.PI / 2, 0]} color="#17a0a0" act="drink" drink="cocktail" drinkColor="#ff8f4f" period={4.6} />
      <Drink kind="wine" position={[2.5, 0.42, -4.6]} />
      <MassageTable position={[-2.2, 0, 1.6]} guest="#6a4ad0" therapist="#17a0a0" />
      <MassageTable position={[1.0, 0, 1.6]} />
      {/* a towel shelf, candles and stacked stones */}
      <group position={[3.3, 0, 1.4]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh position={[0, 0.6, 0]} castShadow><boxGeometry args={[1.2, 1.2, 0.4]} /><meshStandardMaterial color="#a8743f" roughness={0.6} /></mesh>
        {[0.35, 0.8].map((y) => [-0.35, 0, 0.35].map((x) => (
          <mesh key={`${y}${x}`} position={[x, y, 0.12]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.13, 0.13, 0.32, 12]} /><meshStandardMaterial color={x === 0 ? '#cfeee6' : '#ffffff'} roughness={0.95} /></mesh>
        )))}
        {[-0.3, 0, 0.3].map((x, i) => (
          <group key={x} position={[x, 1.2, 0]}>
            <mesh position={[0, 0.06 + i * 0.02, 0]}><cylinderGeometry args={[0.05, 0.05, 0.12 + i * 0.04, 12]} /><meshStandardMaterial color="#f6efe0" roughness={0.8} /></mesh>
            <mesh position={[0, 0.16 + i * 0.04, 0]}><sphereGeometry args={[0.022, 8, 6]} /><meshStandardMaterial color="#ffd98a" emissive="#ffb84a" emissiveIntensity={2} toneMapped={false} /></mesh>
          </group>
        ))}
      </group>
      <group position={[-2.9, 0, -5.4]}>
        {[[0.32, 0.12], [0.24, 0.1], [0.17, 0.09], [0.1, 0.08]].reduce((acc, [r, h], i) => {
          const y = acc.y + h / 2;
          acc.list.push(<mesh key={i} position={[0, y, 0]} scale={[1, 0.6, 1]}><sphereGeometry args={[r, 14, 10]} /><meshStandardMaterial color={i % 2 ? '#7b8494' : '#4a4f5a'} roughness={0.7} /></mesh>);
          acc.y = y + h / 2; return acc;
        }, { y: 0, list: [] }).list}
      </group>
      <BambooPot position={[-3.2, 0, 3.6]} />
      <BambooPot position={[3.3, 0, 3.6]} />
      <Lamp position={[0, 2.8, 0]} intensity={dark ? 0.6 : 0.3} distance={8} color="#fff0dc" />
    </group>
  );
}

/**
 * The Private Club: a new room right after the Admin & Support wing (where the Director's suite is), with a drinking
 * bar on the left and a spa center on the right, and a VIP lounge at the front. Only Admin and Sub Admins have it
 * drawn at all; for everyone else the building simply ends at the Admin & Support wing. Its only way in is a door
 * from the front corridor of the Admin & Support wing (staff robots never walk there). Origin = the room's centre;
 * the room runs x -8..8 and z -13..13, its left side (-x) shared with the Admin & Support wing.
 */
function PrivateClub({ dark, tex }) {
  const fr = dark ? '#8fb6d6' : '#20242c';
  const WALL = 4.2, DOOR_Z = 9, DG = 1.0;
  const barFloor = useCanvasTexFreed((g, S) => {
    g.fillStyle = dark ? '#3a2a20' : '#6b4a32'; g.fillRect(0, 0, S, S);
    const rows = 8, h = S / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * S / 3;
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, r * h, S, 2);
      for (let c = 0; c < 3; c++) g.fillRect((off + c * S / 1.5) % S, r * h, 2, h);
      g.fillStyle = `rgba(255,220,180,${0.03 + (r % 3) * 0.02})`; g.fillRect(0, r * h + 2, S, h - 2);
    }
  }, [3, 4], [dark]);
  return (
    <group>
      {/* floors: dark plank floor in the bar and the lounge (the spa has its own teak deck) */}
      <RoomMat tex={tex} dark={dark} left={-8} right={8} back={-13} front={13} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-3.65, 0.03, -3.6]} receiveShadow><planeGeometry args={[8.3, 18.6]} /><meshStandardMaterial map={barFloor} color="#ffffff" roughness={0.7} /></mesh>
      {/* the glass wall shared with the Admin & Support wing, with the club's door near the front */}
      {(() => {
        const a = -13, b = DOOR_Z - DG, c = DOOR_Z + DG, d = 13;
        return (
          <group position={[-8, 0, 0]}>
            <Glass args={[b - a, WALL]} position={[0, WALL / 2, (a + b) / 2]} rotation={[0, Math.PI / 2, 0]} />
            <Glass args={[d - c, WALL]} position={[0, WALL / 2, (c + d) / 2]} rotation={[0, Math.PI / 2, 0]} />
            <mesh position={[0, WALL, 0]}><boxGeometry args={[0.09, 0.1, 26]} /><meshStandardMaterial color="#9aa2b0" metalness={0.6} roughness={0.35} /></mesh>
            {[b, c].map((z) => <mesh key={z} position={[0, WALL / 2, z]}><boxGeometry args={[0.1, WALL, 0.08]} /><meshStandardMaterial color={fr} metalness={0.5} roughness={0.4} /></mesh>)}
            <group position={[0, 0, DOOR_Z]} rotation={[0, Math.PI / 2, 0]}><SlidingDoor width={DG * 2 - 0.08} height={WALL - 0.1} reach={2.4} /></group>
            {/* a VIP mat and a name plate on the corridor side */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-0.75, 0.04, DOOR_Z]}><planeGeometry args={[1.2, 1.9]} /><meshStandardMaterial color="#7a1430" roughness={1} /></mesh>
            <group position={[-0.06, 2.75, DOOR_Z - DG - 1.0]} rotation={[0, -Math.PI / 2, 0]}><WallPlate text="PRIVATE CLUB" accent="#6a4ad0" dark={dark} size={0.15} /></group>
            <group position={[-0.06, 2.3, DOOR_Z - DG - 1.0]} rotation={[0, -Math.PI / 2, 0]}><WallPlate text="ADMINS ONLY" accent="#d14b4b" dark={dark} size={0.11} /></group>
          </group>
        );
      })()}
      <RoomSign text="PRIVATE CLUB" position={[0.6, 3.6, -13 + 0.12]} dark={dark} />
      <DrinkingBar position={[-3.9, 0, -9.2]} dark={dark} />
      <SpaCenter position={[4.2, 0, -6.6]} dark={dark} />
      {/* the VIP lounge at the front: two sofas round a low table on a rug, a lamp and plants */}
      <group position={[1.6, 0, 7.6]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}><planeGeometry args={[5.4, 3.8]} /><meshStandardMaterial color="#3c267e" roughness={1} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.037, 0]}><ringGeometry args={[1.5, 1.6, 4, 1, Math.PI / 4]} /><meshStandardMaterial color="#c9a24a" roughness={1} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} /></mesh>
        <Furn url={COUCH_URL} fit={{ w: 2.8 }} position={[0, 0, -1.35]} />
        <Furn url={COUCH_URL} fit={{ w: 2.8 }} position={[0, 0, 1.35]} rotation={[0, Math.PI, 0]} />
        <RoundedBox args={[1.6, 0.1, 0.8]} radius={0.04} smoothness={2} position={[0, 0.42, 0]} castShadow><meshStandardMaterial color="#2a1d14" roughness={0.4} /></RoundedBox>
        {[-0.65, 0.65].map((x) => <mesh key={x} position={[x, 0.19, 0]}><boxGeometry args={[0.08, 0.38, 0.7]} /><meshStandardMaterial color="#c9a24a" metalness={0.8} roughness={0.25} /></mesh>)}
        <Drink kind="whisky" position={[-0.3, 0.47, 0.1]} />
        <Drink kind="whisky" position={[-0.12, 0.47, -0.12]} />
        {/* a bottle in an ice bucket */}
        <group position={[0.4, 0.47, 0]}>
          <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[0.11, 0.09, 0.2, 16]} /><meshStandardMaterial color="#d9dde3" metalness={0.85} roughness={0.2} /></mesh>
          <mesh position={[0, 0.25, 0]} rotation={[0, 0, 0.2]}><cylinderGeometry args={[0.04, 0.05, 0.3, 10]} /><meshStandardMaterial color="#2f4a2a" roughness={0.2} /></mesh>
        </group>
        <FloorLamp position={[3.1, 0, -1.2]} />
      </group>
      <Plant position={[6.9, 0, 12]} />
      <Plant position={[-6.9, 0, 12]} />
      <BambooPot position={[6.9, 0, 4.2]} />
      <WallAC position={[-3.9, 3.85, -13 + 0.2]} width={1.3} />
    </group>
  );
}

/* front glass wall with a central door, so each department has its own entry */
// Front glass wall that spans the whole bay, from `left` to `right` (relative to the
// group origin), with the entry door kept centred on the group origin where robots walk out.
function RoomFront({ dark, left = -7.8, right = 7.8, z = 5, H = 4.2, accent }) {
  const fr = dark ? '#8fb6d6' : '#20242c';
  const dg = 1.0;
  const lw = Math.max(0.02, -dg - left);   // left pane: from `left` up to the door
  const rw = Math.max(0.02, right - dg);    // right pane: from the door to `right`
  const Pane = ({ a, p }) => <mesh position={p}><planeGeometry args={a} /><meshStandardMaterial color="#cfe8f5" transparent opacity={0.15} roughness={0.05} metalness={0.22} side={THREE.DoubleSide} depthWrite={false} /></mesh>;
  const Post = ({ p, a }) => <mesh position={p}><boxGeometry args={a} /><meshStandardMaterial color={fr} metalness={0.5} roughness={0.4} /></mesh>;
  return (
    <group position={[0, 0, z]}>
      <Pane a={[lw, H]} p={[(left - dg) / 2, H / 2, 0]} />
      <Pane a={[rw, H]} p={[(right + dg) / 2, H / 2, 0]} />
      {/* a frosted band in the room's colour across the glass, like the one on the cabin doors */}
      {accent && [[(left - dg) / 2, lw], [(right + dg) / 2, rw]].map(([x, w]) => (
        <mesh key={x} position={[x, 1.15, 0.012]}><planeGeometry args={[w - 0.16, 0.16]} /><meshStandardMaterial color={accent} transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      ))}
      {/* metal threshold under the door, in line with the glass */}
      <mesh position={[0, 0.035, 0]}><boxGeometry args={[dg * 2, 0.03, 0.22]} /><meshStandardMaterial color={dark ? '#9aa6bd' : '#b8bec8'} metalness={0.7} roughness={0.3} /></mesh>
      <Post p={[left, H / 2, 0]} a={[0.1, H, 0.1]} />
      <Post p={[right, H / 2, 0]} a={[0.1, H, 0.1]} />
      <Post p={[(left + right) / 2, H, 0]} a={[right - left, 0.08, 0.08]} />
      <Post p={[-dg, H / 2, 0]} a={[0.08, H, 0.1]} />
      <Post p={[dg, H / 2, 0]} a={[0.08, H, 0.1]} />
      <SlidingDoor width={dg * 2 - 0.08} height={H - 0.1} reach={2.4} />
    </group>
  );
}

/* A room's floor mat: fills the room wall to wall (a little in from the glass) and never runs outside it.
   left / right are the room's side walls and back / front its back wall and front glass, all in the room's own space. */
function RoomMat({ tex, dark, left, right, back, front }) {
  const inset = 0.12;
  const w = right - left - inset * 2, d = front - back - inset * 2;
  const own = useMemo(() => {
    if (!tex) return null;
    const t = tex.clone();
    t.needsUpdate = true;
    t.repeat.set(Math.max(1, Math.round(w / 6.4)), Math.max(1, Math.round(d / 6.4)));   // ~3.2-unit squares
    return t;
  }, [tex, w, d]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(left + right) / 2, 0.025, (back + front) / 2]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial map={own} color="#ffffff" roughness={0.95} />
      </mesh>
      {/* a thin edge strip so the mat reads as fitted to the room */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(left + right) / 2, 0.02, (back + front) / 2]}>
        <planeGeometry args={[w + 0.14, d + 0.14]} />
        <meshStandardMaterial color={dark ? '#1a1f2b' : '#b9c1ce'} roughness={1} />
      </mesh>
    </group>
  );
}

/* ------------------------------------- floor of the admin & support wing (was the server room) */
function ServerDepartment({ dark, tex, left, right, back, front }) {
  return <RoomMat tex={tex} dark={dark} left={left} right={right} back={back} front={front} />;
}

/* ------------------------------------------------- a department room's finishing touches */
const mixHex = (a, b, k) => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;

/* A low storage run along a side wall: white doors, a wood top, a rail in the room's colour, and a few things on top.
   x is the run's centre line, z0 its back end, n the number of 1.2-wide units; face = +1 opens towards +x, -1 towards -x. */
function WallCabinets({ x, z0, n, face, accent, dark }) {
  const U = 1.2, L = n * U, zc = z0 + L / 2;
  const body = dark ? '#343b4b' : '#f4f6f9', line = dark ? '#232936' : '#c3c9d3', wood = dark ? '#7a5c3c' : '#c9a273';
  const files = [accent, dark ? '#aab3c4' : '#ffffff', '#f0b24a', dark ? '#5d6676' : '#8d95a1'];
  return (
    <group>
      <mesh position={[x, 0.04, zc]}><boxGeometry args={[0.4, 0.08, L - 0.1]} /><meshStandardMaterial color="#3a404c" roughness={0.7} /></mesh>
      <mesh position={[x, 0.47, zc]} castShadow receiveShadow><boxGeometry args={[0.5, 0.78, L]} /><meshStandardMaterial color={body} roughness={0.55} /></mesh>
      <mesh position={[x, 0.88, zc]} castShadow><boxGeometry args={[0.58, 0.04, L + 0.06]} /><meshStandardMaterial color={wood} roughness={0.55} /></mesh>
      <mesh position={[x + face * 0.253, 0.79, zc]}><boxGeometry args={[0.012, 0.035, L - 0.12]} /><meshStandardMaterial color={accent} roughness={0.5} /></mesh>
      {Array.from({ length: n - 1 }, (_, k) => (
        <mesh key={'l' + k} position={[x + face * 0.252, 0.44, z0 + (k + 1) * U]}><boxGeometry args={[0.01, 0.62, 0.014]} /><meshStandardMaterial color={line} roughness={0.6} /></mesh>
      ))}
      {Array.from({ length: n }, (_, k) => {
        const z = z0 + (k + 0.5) * U;
        if (k === 1 || (n >= 6 && k === n - 2)) return <group key={'t' + k} position={[x, 0.9, z]} scale={0.55}><Plant position={[0, 0, 0]} /></group>;
        if (k % 2 === 0) return (          // a row of box files
          <group key={'t' + k} position={[x, 0.9, z]}>
            {[0, 1, 2, 3].map((f) => (
              <mesh key={f} position={[0, 0.16, -0.2 + f * 0.105]} rotation={[f === 3 ? 0.22 : 0, 0, 0]}><boxGeometry args={[0.3, 0.32, 0.085]} /><meshStandardMaterial color={files[(f + k / 2) % 4]} roughness={0.7} /></mesh>
            ))}
          </group>
        );
        return (                           // a storage box with a lid
          <group key={'t' + k} position={[x, 0.9, z]} rotation={[0, 0.12 * face, 0]}>
            <mesh position={[0, 0.11, 0]}><boxGeometry args={[0.36, 0.22, 0.5]} /><meshStandardMaterial color={dark ? '#8a7354' : '#d8c4a2'} roughness={0.85} /></mesh>
            <mesh position={[0, 0.235, 0]}><boxGeometry args={[0.39, 0.035, 0.53]} /><meshStandardMaterial color={dark ? '#75613f' : '#c4ad86'} roughness={0.85} /></mesh>
          </group>
        );
      })}
    </group>
  );
}

/* The sideboard at the far end of a room's walkway, under its name: a plant, a stack of books and the team's trophy. */
function Credenza({ position, accent, dark }) {
  const body = dark ? '#343b4b' : '#f4f6f9', line = dark ? '#232936' : '#c3c9d3', wood = dark ? '#7a5c3c' : '#c9a273';
  return (
    <group position={position}>
      <mesh position={[0, 0.04, 0]}><boxGeometry args={[2.2, 0.08, 0.36]} /><meshStandardMaterial color="#3a404c" roughness={0.7} /></mesh>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow><boxGeometry args={[2.4, 0.74, 0.46]} /><meshStandardMaterial color={body} roughness={0.55} /></mesh>
      <mesh position={[0, 0.84, 0]} castShadow><boxGeometry args={[2.5, 0.04, 0.54]} /><meshStandardMaterial color={wood} roughness={0.55} /></mesh>
      <mesh position={[0, 0.75, 0.233]}><boxGeometry args={[2.3, 0.035, 0.012]} /><meshStandardMaterial color={accent} roughness={0.5} /></mesh>
      {[-0.6, 0, 0.6].map((x) => <mesh key={x} position={[x, 0.42, 0.232]}><boxGeometry args={[0.014, 0.6, 0.01]} /><meshStandardMaterial color={line} roughness={0.6} /></mesh>)}
      <group position={[-0.85, 0.86, 0]} scale={0.6}><Plant position={[0, 0, 0]} /></group>
      {[[0.34, accent, 0], [0.3, dark ? '#aab3c4' : '#eef1f5', 0.18], [0.26, '#f0b24a', -0.12]].map(([w, col, r], i) => (
        <mesh key={i} position={[0.05, 0.885 + i * 0.05, 0]} rotation={[0, r, 0]}><boxGeometry args={[w, 0.05, 0.24]} /><meshStandardMaterial color={col} roughness={0.7} /></mesh>
      ))}
      {/* the trophy */}
      <group position={[0.85, 0.86, 0]}>
        <mesh position={[0, 0.03, 0]}><boxGeometry args={[0.16, 0.06, 0.16]} /><meshStandardMaterial color="#2b2f36" roughness={0.5} /></mesh>
        <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.02, 0.035, 0.12, 10]} /><meshStandardMaterial color="#d9b24a" metalness={0.7} roughness={0.3} /></mesh>
        <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.1, 0.04, 0.16, 16]} /><meshStandardMaterial color="#d9b24a" metalness={0.7} roughness={0.3} /></mesh>
      </group>
    </group>
  );
}

/* What makes a department room look finished: carpet under the desks, a runner in the room's colour from the door to
   the sideboard, low storage along the side walls, a painted skirting on the back wall and three brass pendant lights over
   the walkway. Everything stands clear of the lanes people walk (x = ±1.72 and ±4.62) and never moves, so it is joined
   with the rest of the office. rows = lines of desks shown; left / right = the room's side walls. */
function StudioDecor({ accent, dark, rows, left = -8, right = 8 }) {
  const c = useMemo(() => ({
    runner: mixHex(accent, dark ? '#0e1119' : '#2a3044', dark ? 0.6 : 0.52),
    edge: mixHex(accent, dark ? '#0e1119' : '#ffffff', dark ? 0.2 : 0.5),
    zone: mixHex(dark ? '#2b3243' : '#c5ccd8', accent, dark ? 0.2 : 0.22),
    skirt: mixHex(dark ? '#262d3c' : '#eef1f6', accent, dark ? 0.3 : 0.22),
  }), [accent, dark]);
  const Y = 0.03;                                    // just over the room's mat, under the rings around people
  const zBack = -12.62, zEnd = -11 + (rows - 1) * 2.05 + 1.42;   // the carpet ends past the last row's name tags
  const units = Math.max(3, Math.round((zEnd - zBack - 0.5) / 1.2));
  const wide = left < -9;                            // the first room runs on to the building's side wall
  const flat = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 };
  return (
    <group>
      {/* carpet under each block of desks */}
      {[-1, 1].map((s) => (
        <mesh key={'z' + s} rotation={[-Math.PI / 2, 0, 0]} position={[s * 4.0, Y, (zBack + zEnd) / 2]} receiveShadow>
          <planeGeometry args={[5.7, zEnd - zBack]} /><meshStandardMaterial color={c.zone} roughness={1} {...flat} />
        </mesh>
      ))}
      {/* the runner down the walkway, with a pale edge each side */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, Y, (zBack + 4.75) / 2]} receiveShadow>
        <planeGeometry args={[2.0, 4.75 - zBack]} /><meshStandardMaterial color={c.runner} roughness={1} {...flat} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={'e' + s} rotation={[-Math.PI / 2, 0, 0]} position={[s * 1.075, Y, (zBack + 4.75) / 2]}>
          <planeGeometry args={[0.15, 4.75 - zBack]} /><meshStandardMaterial color={c.edge} roughness={1} {...flat} />
        </mesh>
      ))}
      {/* painted skirting along the back wall, with a slim rail on top */}
      <mesh position={[(left + right) / 2, 0.5, -12.95]}><boxGeometry args={[right - left - 0.3, 1.0, 0.05]} /><meshStandardMaterial color={c.skirt} roughness={0.8} /></mesh>
      <mesh position={[(left + right) / 2, 1.02, -12.94]}><boxGeometry args={[right - left - 0.3, 0.05, 0.08]} /><meshStandardMaterial color={accent} roughness={0.5} /></mesh>
      <Credenza position={[0, 0, -12.66]} accent={accent} dark={dark} />
      {/* storage along the side walls, behind the outer desks */}
      <WallCabinets x={right - 0.34} z0={zBack + 0.1} n={units} face={-1} accent={accent} dark={dark} />
      {!wide && <WallCabinets x={left + 0.34} z0={zBack + 0.1} n={units} face={1} accent={accent} dark={dark} />}
      {/* the wider first room: a sofa corner by the side wall */}
      {wide && (
        <group position={[left + 2.3, 0, -9.6]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.2, Y, 0]} receiveShadow><circleGeometry args={[1.95, 44]} /><meshStandardMaterial color={c.runner} roughness={1} {...flat} /></mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.2, Y + 0.002, 0]}><ringGeometry args={[1.62, 1.72, 44]} /><meshStandardMaterial color={c.edge} roughness={1} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} /></mesh>
          <Furn url={COUCH_URL} fit={{ w: 2.6 }} position={[-1.35, 0, 0]} rotation={[0, Math.PI / 2, 0]} />
          {/* coffee table */}
          <mesh position={[0.35, 0.4, 0]} castShadow><cylinderGeometry args={[0.55, 0.55, 0.05, 28]} /><meshStandardMaterial color={dark ? '#7a5c3c' : '#c9a273'} roughness={0.55} /></mesh>
          <mesh position={[0.35, 0.2, 0]}><cylinderGeometry args={[0.05, 0.05, 0.38, 10]} /><meshStandardMaterial color="#8a93a6" metalness={0.5} roughness={0.4} /></mesh>
          <mesh position={[0.35, 0.015, 0]}><cylinderGeometry args={[0.3, 0.3, 0.03, 20]} /><meshStandardMaterial color="#8a93a6" metalness={0.5} roughness={0.4} /></mesh>
          <mesh position={[0.25, 0.44, 0.1]} rotation={[0, 0.4, 0]}><boxGeometry args={[0.3, 0.03, 0.22]} /><meshStandardMaterial color={accent} roughness={0.7} /></mesh>
          <mesh position={[0.52, 0.475, -0.15]}><cylinderGeometry args={[0.05, 0.045, 0.1, 12]} /><meshStandardMaterial color="#ffffff" roughness={0.5} /></mesh>
          {/* two soft stools */}
          {[-0.95, 0.95].map((z) => <mesh key={z} position={[1.25, 0.2, z]} castShadow><cylinderGeometry args={[0.3, 0.32, 0.4, 20]} /><meshStandardMaterial color={accent} roughness={0.8} /></mesh>)}
          <Plant position={[-1.55, 0, -2.3]} />
          <Plant position={[-1.55, 0, 2.3]} />
        </group>
      )}
      {/* pendant lights over the walkway, brass like the ones over the meeting table */}
      {[-9, -3.6, 1.8].map((z) => (
        <group key={'p' + z} position={[0, 0, z]}>
          <mesh position={[0, 3.72, 0]}><cylinderGeometry args={[0.012, 0.012, 0.96, 6]} /><meshStandardMaterial color="#2b2f36" /></mesh>
          <mesh position={[0, 3.14, 0]}><coneGeometry args={[0.26, 0.24, 20, 1, true]} /><meshStandardMaterial color="#c9a24a" metalness={0.6} roughness={0.35} side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, 3.07, 0]}><sphereGeometry args={[0.09, ...sph()]} /><meshStandardMaterial color="#fff1d0" emissive="#ffc861" emissiveIntensity={1.6} toneMapped={false} /></mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ room */
/**
 * The office, in parts that redraw on their own (speed: the whole office is about 3,000 parts, and redrawing all
 * of it took 100+ ms each time, far longer on slow PCs): the building (only for dark mode or more departments),
 * each department room (only when its own people change), and the "right now" screen.
 */
const Office = React.memo(function Office({ dark, studios, onSelect, stats, club = false }) {
  const GAP = 16;        // width of each bay — roomier studios
  const DEPTH = 13;      // half depth: walls sit at z = ±DEPTH
  const WALL = 4.2;      // wall height — the same as the department doors, for an even glass skyline
  const bays = studios.length + 1;    // studios + a server department
  const half = (bays - 1) / 2;
  const width = Math.max(40, bays * GAP + 8);
  const serverCx = (studios.length - half) * GAP;   // the last bay
  const frame = '#9aa2b0';
  const FRONT = DEPTH - 2;   // break-area depth line

  // break spots — all OUTSIDE the entrance, around the chai (tea) stall and the paan / bidi shop,
  // so on a break staff stream out of the building to grab tea or paan. Plenty of spots so many
  // people can be out at once.
  const spots = useMemo(() => [
    [12, 0, 15.6], [15, 0, 15.6], [13.5, 0, 17.2],   // chai stall cluster
    [25, 0, 15.6], [28, 0, 15.6], [26.5, 0, 17.2],   // paan / bidi shop cluster
    [20, 0, 16.4], [20, 0, 15],                        // just outside the entrance
    [4.5, 0, 15.6], [7.5, 0, 15.6], [6, 0, 17.2],      // Chinese stall cluster
    [18.5, 0, 20.3], [21.5, 0, 20.3], [20, 0, 21.9],   // dosa stall cluster
    [32.5, 0, 15.6], [35.5, 0, 15.6], [34, 0, 17.2],   // pani puri cart cluster
  ], []);
  const allWorkers = useMemo(() => studios.flatMap((s) => s.workers), [studios]);
  const breaks = useBreakRotation(allWorkers, spots.length);

  // procedural tiled-floor texture: a light speckled stone tile with soft grout lines
  const FLOOR = width + 6;
  const FLOOR_BACK = -DEPTH - 0.3, FLOOR_FRONT = 28;     // the ground ends at the back wall; in front it runs past the stalls
  const FLOOR_D = FLOOR_FRONT - FLOOR_BACK;
  const floorTex = useMemo(() => {
    const S = 256;
    const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (!cv) return null;
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    const base = dark ? '#2a3141' : '#dde0e4';
    const grout = dark ? '#1f2532' : '#b4bac4';
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    // fine stone speckle across the tile face
    for (let i = 0; i < 1600; i++) {
      const lite = Math.random() > 0.5;
      g.fillStyle = `rgba(${dark ? (lite ? '255,255,255' : '0,0,0') : (lite ? '255,255,255' : '150,153,160')},${Math.random() * (dark ? 0.05 : 0.07)})`;
      g.beginPath(); g.arc(Math.random() * S, Math.random() * S, Math.random() * 1.4, 0, 7); g.fill();
    }
    // grout along two edges → a clean grid once the texture repeats
    const gw = 5;
    g.fillStyle = grout;
    g.fillRect(0, 0, S, gw); g.fillRect(0, 0, gw, S);
    g.fillStyle = dark ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.5)';
    g.fillRect(0, gw, S, 1); g.fillRect(gw, 0, 1, S);   // subtle highlight next to the grout
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(Math.max(2, Math.round(FLOOR / 3.2)), Math.max(2, Math.round(FLOOR_D / 3.2)));   // ~3.2-unit tiles
    tex.anisotropy = 8;
    return tex;
  }, [dark, FLOOR, FLOOR_D]);

  // subtle two-tone checkerboard for the department floors
  const checkerTex = useMemo(() => {
    const S = 128;
    const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (!cv) return null;
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    const a = dark ? '#3b4358' : '#f2f4f8';
    const b = dark ? '#323a4d' : '#d4d9e2';
    g.fillStyle = a; g.fillRect(0, 0, S, S);
    g.fillStyle = b; g.fillRect(0, 0, S / 2, S / 2); g.fillRect(S / 2, S / 2, S / 2, S / 2);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);   // ~3.2-unit checker cells on a 13u studio floor
    tex.anisotropy = 8;
    return tex;
  }, [dark]);

  // warm wood planks for the central meeting-lounge floor
  const woodTex = useMemo(() => {
    const W = 256, H = 256;
    const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (!cv) return null;
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = dark ? '#5a4a36' : '#dcc6a2'; g.fillRect(0, 0, W, H);
    const planks = 5, ph = H / planks;
    for (let i = 0; i <= planks; i++) { g.fillStyle = dark ? 'rgba(0,0,0,0.4)' : 'rgba(120,95,60,0.4)'; g.fillRect(0, i * ph, W, 1.5); }
    for (let s = 0; s < 240; s++) { g.strokeStyle = `rgba(${dark ? '0,0,0' : '150,120,80'},${Math.random() * 0.07})`; g.lineWidth = 1; g.beginPath(); const y = Math.random() * H; g.moveTo(0, y); g.lineTo(W, y + (Math.random() - 0.5) * 3); g.stroke(); }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 2); tex.anisotropy = 8;
    return tex;
  }, [dark]);

  // the floor pictures are remade on a theme change: free the old ones' graphics memory
  useEffect(() => () => floorTex?.dispose(), [floorTex]);
  useEffect(() => () => checkerTex?.dispose(), [checkerTex]);
  useEffect(() => () => woodTex?.dispose(), [woodTex]);

  return (
    <group>
      <OfficeBuilding dark={dark} count={studios.length} floorTex={floorTex} woodTex={woodTex} checkerTex={checkerTex} club={club} />
      {studios.map((st, i) => (
        <StudioRoom key={st.key} st={st} i={i} count={studios.length} dark={dark} checkerTex={checkerTex} onSelect={onSelect} breaks={breaks} spots={spots} />
      ))}
      <StatusScreen position={[6, 0, 13 - 2]} stats={stats} />
    </group>
  );
});

/** The building, grounds, lounge, stalls and the admin wing: everything that does not change with the staff. */
const OfficeBuilding = React.memo(function OfficeBuilding({ dark, count, floorTex, woodTex, checkerTex, club = false }) {
  const GAP = 16, DEPTH = 13, WALL = 4.2;
  const bays = count + 1, half = (bays - 1) / 2;
  const width = Math.max(40, bays * GAP + 8);
  const serverCx = (count - half) * GAP;
  const frame = '#9aa2b0';
  const FRONT = DEPTH - 2;
  const FLOOR = width + 6, FLOOR_BACK = -DEPTH - 0.3, FLOOR_FRONT = 28;
  const FLOOR_D = FLOOR_FRONT - FLOOR_BACK;
  // Admin and Sub Admins: the Private Club adds one more room on the right, so the building (and the ground) grow that way
  const xl = -width / 2, xr = width / 2 + (club ? GAP : 0);
  const clubCx = width / 2 + GAP / 2;
  const gl = -FLOOR / 2, gr = xr + 3;                  // the ground's left and right edges
  return (
    <group>
      {/* floor — tiled stone ground from the back wall to past the food stalls, a little wider than the building */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(gl + gr) / 2, 0, (FLOOR_BACK + FLOOR_FRONT) / 2]} receiveShadow>
        <planeGeometry args={[gr - gl, FLOOR_D]} />
        <meshStandardMaterial map={floorTex} color={floorTex ? '#ffffff' : (dark ? '#20242f' : '#eef1f6')} roughness={0.82} metalness={0.04} />
      </mesh>
      <OutdoorYard dark={dark} left={gl} right={gr} front={DEPTH + 0.15} end={FLOOR_FRONT} />
      <RoadTraffic left={gl} right={gr} laneZ={[FLOOR_FRONT + 1.3, FLOOR_FRONT + 3.7]} />
      <SiteBase dark={dark} left={gl} right={gr} back={FLOOR_BACK} roadFront={FLOOR_FRONT} roadEnd={FLOOR_FRONT + 5} crossingX={-14.2} />
      {/* central meeting-lounge wood floor (the "extra seating" area), like the reference */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[2, 0.022, 9]} receiveShadow>
        <planeGeometry args={[18, 8]} />
        <meshStandardMaterial map={woodTex} color={woodTex ? '#ffffff' : (dark ? '#5a4a36' : '#dcc6a2')} roughness={0.85} metalness={0.02} />
      </mesh>
      {/* a dark wooden edge so the lounge floor looks laid, not pasted on (kept 6 mm under the rooms' edge strips it meets) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[2, 0.014, 9]}>
        <planeGeometry args={[18.3, 8.3]} />
        <meshStandardMaterial color={dark ? '#2e261c' : '#9c7f58'} roughness={0.9} />
      </mesh>
      {/* glass box */}
      <Glass args={[xr - xl, WALL]} position={[(xl + xr) / 2, WALL / 2, -DEPTH]} />
      <Glass args={[xr - xl, WALL]} position={[(xl + xr) / 2, WALL / 2, DEPTH]} />
      <Glass args={[DEPTH * 2, WALL]} position={[xl, WALL / 2, 0]} rotation={[0, Math.PI / 2, 0]} />
      <Glass args={[DEPTH * 2, WALL]} position={[xr, WALL / 2, 0]} rotation={[0, Math.PI / 2, 0]} />
      {/* aluminium frame */}
      {[-DEPTH, DEPTH].map((z) => <mesh key={'tb' + z} position={[(xl + xr) / 2, WALL, z]}><boxGeometry args={[xr - xl, 0.12, 0.12]} /><meshStandardMaterial color={frame} metalness={0.6} roughness={0.35} /></mesh>)}
      {[xl, xr].map((x) => <mesh key={'ts' + x} position={[x, WALL, 0]}><boxGeometry args={[0.12, 0.12, DEPTH * 2]} /><meshStandardMaterial color={frame} metalness={0.6} roughness={0.35} /></mesh>)}
      {/* rounded corner pillars with a soft domed cap */}
      {[[xl, -DEPTH], [xr, -DEPTH], [xl, DEPTH], [xr, DEPTH]].map(([x, z]) => (
        <group key={'cp' + x + z} position={[x, 0, z]}>
          <mesh position={[0, WALL / 2, 0]}><cylinderGeometry args={[0.2, 0.2, WALL, 18]} /><meshStandardMaterial color={frame} metalness={0.6} roughness={0.35} /></mesh>
          <mesh position={[0, WALL, 0]}><sphereGeometry args={[0.22, ...sph()]} /><meshStandardMaterial color={frame} metalness={0.6} roughness={0.35} /></mesh>
        </group>
      ))}
      {/* the company's name, standing on top of the back wall */}
      <WallLogo position={[0, WALL, -DEPTH]} dark={dark} />
      {/* soft overhead fill light per bay (no visible ceiling in the dollhouse view) */}
      {Array.from({ length: bays }).map((_, i) => {
        const cx = (i - half) * GAP;
        return <Lamp key={'cl' + i} position={[cx, WALL - 1, -2]} intensity={dark ? 0.32 : 0.2} distance={16} color="#eaf2ff" />;
      })}
      {/* partitions divide only the back work area, so the front corridor is open (robots walk through doors, never walls).
          Their roof beam is 1 cm narrower than the posts it meets, so the sides never flicker. */}
      {Array.from({ length: bays - 1 }).map((_, k) => {
        const px = (k + 1 - half) * GAP - GAP / 2;
        const pLen = DEPTH + 5, pCz = (-DEPTH + 5) / 2;   // from the back wall up to the department fronts (z=5)
        return (
          <group key={'part' + k}>
            <Glass args={[pLen, WALL]} position={[px, WALL / 2, pCz]} rotation={[0, Math.PI / 2, 0]} />
            <mesh position={[px, WALL, pCz]}><boxGeometry args={[0.09, 0.1, pLen]} /><meshStandardMaterial color={frame} metalness={0.6} roughness={0.35} /></mesh>
          </group>
        );
      })}
      {/* admin & support wing (last bay, where the server room was): private glass cabins, each with its own door */}
      <group position={[serverCx, 0, 0]}>
        <ServerDepartment dark={dark} tex={checkerTex} left={-GAP / 2} right={width / 2 - serverCx} back={-DEPTH} front={5} />
        {/* HR, IT and Support: a column of small cabins on the left */}
        {[['HR', '#1D9E75'], ['IT DEPT', '#2d9cdb'], ['SUPPORT', '#e08a2b']].map(([t, c], k) => (
          // 6 apart: room to walk to each door (at 5 apart each door opened onto the next cabin's back wall)
          <Cabin key={t} position={[-4.9, 0, -DEPTH + 2.6 + k * 6.0]} title={t} accent={c} dark={dark} />
        ))}
        {/* the Director's own suite on the right, apart from the other cabins */}
        <DirectorSuite position={[3.3, 0, -DEPTH + 6.5]} dark={dark} />
        <RoomFront dark={dark} left={-GAP / 2} right={width / 2 - serverCx} />
        <RoomSign text="ADMIN & SUPPORT" position={[0, 3.55, -DEPTH + 0.12]} dark={dark} />
        <Whiteboard position={[-6.4, 3.3, -DEPTH + 0.12]} />
      </group>
      {/* the Private Club, right after the Admin & Support wing (Director's suite): Admin and Sub Admins only */}
      {club && (
        <group position={[clubCx, 0, 0]}>
          <Lamp position={[0, WALL - 1, -2]} intensity={dark ? 0.32 : 0.2} distance={16} color="#ffe9d0" />
          <PrivateClub dark={dark} tex={checkerTex} />
        </group>
      )}
      {/* lounge, meeting + game room along the front (break area) */}
      {/* sofa turned to face the pool table, a little further from the washroom */}
      <Lounge position={[-width / 2 + 10, 0, FRONT + 0.6]} rotation={[0, Math.PI, 0]} />
      <FloorLamp position={[-width / 2 + 5.2, 0, FRONT + 1.3]} />
      {/* washroom for everyone in the corridor's left corner, slippers at each door */}
      <CommonWashroom position={[-width / 2 + 2.3, 0, 9]} dark={dark} />
      <MeetingArea position={[MEETING_X, 0, FRONT - 2.4]} />
      <PoolTable position={[-width / 2 + 10, 0, FRONT - 3.2]} rotation={[0, 0, 0]} dark={dark} />
      {/* Deep and Jay, always playing pool */}
      <PoolPlayer name="Deep" color="#2d9cdb" position={[-width / 2 + 10 - 1.95, 0, FRONT - 3.2]} rotation={[0, Math.PI / 2, 0]} shooting />
      <PoolPlayer name="Jay" color="#e08a2b" position={[-width / 2 + 10 + 1.95, 0, FRONT - 3.6]} rotation={[0, -Math.PI / 2, 0]} />
      <PingPong position={[width / 2 - 5, 0, FRONT - 3]} dark={dark} />
      <GameTV position={[9.4, 0, FRONT + 1.2]} rotation={[0, Math.PI, 0]} />
      {/* framed glass entry / exit door in the front wall */}
      <EntryDoor position={[20, 0, DEPTH - 0.05]} rotation={[0, 0, 0]} dark={dark} />
      {/* a welcome mat just inside the entrance */}
      <group position={[20, 0, DEPTH - 1.7]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow><planeGeometry args={[2.6, 1.5]} /><meshStandardMaterial color={dark ? '#3a2f6b' : '#4b33b5'} roughness={0.95} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}><planeGeometry args={[2.3, 1.2]} /><meshStandardMaterial color={dark ? '#4a3f7f' : '#5b45c9'} roughness={0.95} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} /></mesh>
        <Text position={[0, 0.034, 0]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.32} color="#ffffff" anchorX="center" anchorY="middle" letterSpacing={0.14}>WELCOME</Text>
      </group>
      {/* reception, just inside the entrance on the right, facing the door */}
      <Reception position={[24.6, 0, 10.6]} rotation={[0, -Math.PI / 2, 0]} dark={dark} />
      {/* break-time stalls, just outside the entrance */}
      <TeaStall position={[13, 0, 18.8]} rotation={[0, Math.PI, 0]} />
      <PaanShop position={[27, 0, 18.8]} rotation={[0, Math.PI, 0]} />
      <ChineseShop position={[6, 0, 18.8]} rotation={[0, Math.PI, 0]} />
      <DosaShop position={[20, 0, 23.5]} rotation={[0, Math.PI, 0]} />
      <PaniPuriCart position={[34, 0, 18.8]} rotation={[0, Math.PI, 0]} />
      {/* customers standing at the stalls, actually eating / drinking */}
      <Guest position={[14.6, 0, 17.1]} rotation={[0, Math.PI, 0]} color="#3c267e" act="eat" item="cup" food="#c98a3a" period={3.6} />
      <Guest position={[28.5, 0, 17.1]} rotation={[0, Math.PI, 0]} color="#1D9E75" act="eat" item="snack" food="#2f8f4f" period={3.9} offset={1.2} />
      <Guest position={[7.4, 0, 17.1]} rotation={[0, Math.PI, 0]} color="#c0455f" act="eat" item="snack" food="#f2c94c" period={3.3} offset={2.1} />
      <Guest position={[21.6, 0, 21.8]} rotation={[0, Math.PI, 0]} color="#2d9cdb" act="eat" item="snack" food="#e3a94a" period={4.1} offset={0.6} />
      <Guest position={[32.4, 0, 17.1]} rotation={[0, Math.PI, 0]} color="#e08a2b" act="eat" item="snack" food="#d98a3a" period={3.5} offset={1.7} />
      {/* night-market string lights strung over the whole food court */}
      <Festoon from={[4, 0, 16]} to={[36, 0, 16]} color="#ffd27a" sag={1.4} poleH={4.1} dark={dark} />
      <Festoon from={[4, 0, 20.5]} to={[36, 0, 20.5]} color="#ffdf9a" sag={1.3} poleH={4.3} dark={dark} />
      {/* guests sitting on the plaza benches, eating while they watch the food court */}
      <Guest position={[16.5, 0.42, 25.8]} rotation={[0, Math.PI, 0]} color="#6a4ad0" act="eat" item="snack" food="#e3a94a" period={3.8} offset={0.9} />
      <Guest position={[30.5, 0.42, 25.8]} rotation={[0, Math.PI, 0]} color="#2d9cdb" act="eat" item="cup" food="#c98a3a" period={4.0} offset={2.2} />
      {/* a few pigeons pecking crumbs around the food court */}
      {[[11, 15.6, 0.4, '#9aa3b0'], [16, 16.3, 1.6, '#8a929e'], [18.5, 15.4, 2.6, '#b4bcc6'], [24, 16.6, 0.9, '#9a8a74'], [29.5, 15.8, 3.3, '#9aa3b0'], [21, 24.5, 1.1, '#8a929e']].map(([x, z, r, c], i) => (
        <Pigeon key={i} position={[x, 0, z]} rotation={[0, r, 0]} color={c} phase={i * 1.7} />
      ))}
      {/* a street dog waiting by the stalls for a dropped bite */}
      <Dog position={[16.4, 0, 17.4]} rotation={[0, -0.7, 0]} color="#b5885a" />
      <Dog position={[30.6, 0, 17.6]} rotation={[0, 2.4, 0]} color="#8a6a44" />
      {/* company flags flanking the entrance */}
      <Flag position={[12, 0, 14.2]} color="#6a4ad0" />
      <Flag position={[28, 0, 14.2]} color="#17a0a0" poleH={4.2} />
      {/* food-delivery scooters parked at the stalls */}
      <DeliveryScooter position={[5, 0, 22.6]} rotation={[0, 0.5, 0]} color="#e23a2c" box="#f2452f" />
      <DeliveryScooter position={[37, 0, 20.5]} rotation={[0, 2.5, 0]} color="#e08a2b" box="#f2a02e" />
      {/* parking in front, left of the stalls */}
      <Parking position={[-8.5, 0, 20]} />
      <Plant position={[16.5, 0, 23.5]} />
      <Plant position={[23.5, 0, 23.5]} />
    </group>
  );
});

/** One department room with its desks and people; redrawn only when this department's list changes. */
const StudioRoom = React.memo(function StudioRoom({ st, i, count, dark, checkerTex, onSelect, breaks, spots }) {
  const GAP = 16, DEPTH = 13, WALL = 4.2;
  const bays = count + 1, half = (bays - 1) / 2;
  const width = Math.max(40, bays * GAP + 8);
  const serverCx = (count - half) * GAP;
  const frame = '#9aa2b0';
  const FRONT = DEPTH - 2;
  const FLOOR = width + 6, FLOOR_BACK = -DEPTH - 0.3, FLOOR_FRONT = 28;
  const cx = (i - half) * GAP;
  return (
    <group position={[cx, 0, 0]}>
      <RoomMat tex={checkerTex} dark={dark} left={(i === 0 ? -width / 2 : cx - GAP / 2) - cx} right={GAP / 2} back={-DEPTH} front={5} />
      <StudioDecor accent={st.color} dark={dark} rows={Math.min(PER_STUDIO, Math.max(MIN_DESKS, Math.ceil(st.workers.length / 4) * 4)) / 4} left={(i === 0 ? -width / 2 : cx - GAP / 2) - cx} right={GAP / 2} />
      <RoomSign text={(st.extra > 0 ? `${st.name}  +${st.extra}` : st.name).toUpperCase()} position={[1.9, 3.3, -DEPTH + 0.12]} dark={dark} maxWidth={8.3} />
      {st.workers.map((w) => <Workstation key={w.id} worker={w} ox={cx} onSelect={onSelect} breaks={breaks} spots={spots} />)}
      {/* free desks: at least two full rows, and the last row always complete */}
      {Array.from({ length: Math.min(PER_STUDIO, Math.max(MIN_DESKS, Math.ceil(st.workers.length / 4) * 4)) - st.workers.length }, (_, k) => {
        const d = deskSpot(st.workers.length + k);
        return <group key={`free${k}`} position={[d.x, 0, d.z]} rotation={[0, d.side * Math.PI / 2, 0]}><Desk vacant /></group>;
      })}
      <Whiteboard position={[-4.4, 3.3, -DEPTH + 0.12]} />
      <WallAC position={[6.9, 3.3, -DEPTH + 0.2]} width={1.3} />
      {/* left of the whiteboard, mirroring the AC on the right (it used to sit on top of long department signs) */}
      <WallClock position={[-6.9, 3.4, -DEPTH + 0.16]} dark={dark} />
      {/* a plant in the corridor each side of the door, but none on the meeting set's rug (with an even number of
          rooms one stood right inside the meeting table) */}
      {[-5.8, 5.8].filter((x) => Math.abs(cx + x - MEETING_X) > 3.6).map((x) => <Plant key={x} position={[x, 0, DEPTH - 4.5]} />)}
      {/* the front of each studio: a water cooler and a printer, inside the glass */}
      <WaterCooler position={[-6.9, 0, 3.9]} />
      <Printer position={[6.6, 0, 3.9]} rotation={[0, -Math.PI / 2, 0]} />
      {/* glass front wall spanning the full bay — from the outer wall / partition on the left
          to the partition on the right, so there is no gap at the side walls */}
      <RoomFront dark={dark} left={(i === 0 ? -width / 2 : cx - GAP / 2) - cx} right={GAP / 2} accent={st.color} />
    </group>
  );
});

/* ------------------------------------------------------------------ card */
/** Admins: the person's work-browser screen, live, inside their card (it streams while the card is open). */
function CardLiveScreen({ userId, dark }) {
  const [shot, setShot] = useState(null);
  useEffect(() => {
    if (!isAdminUser()) return undefined;
    // a new picture shows within 0.3 s, but the card only redraws when something changed (and once a second for
    // the "Ns ago" label), not 3 times a second
    let lastTick = 0;
    const t = setInterval(() => {
      const e = LIVE.get(Number(userId));
      const next = e && e.live && e.url ? { url: e.url, at: e.at, title: e.title, host: e.host } : null;
      const now = Date.now(), tick = now - lastTick >= 1000;
      setShot((p) => {
        const same = p && next && p.url === next.url && p.at === next.at && p.title === next.title && p.host === next.host;
        if ((same && !tick) || (!p && !next)) return p;
        if (tick) lastTick = now;
        return same ? { ...p } : next;
      });
    }, 300);
    return () => clearInterval(t);
  }, [userId]);
  if (!isAdminUser() || !shot) return null;
  const age = Math.max(0, Math.round((Date.now() - shot.at) / 1000));
  return (
    <div style={{ marginTop: 12, borderRadius: 12, overflow: 'hidden', border: '1px solid rgba(127,119,221,.25)', background: dark ? '#141824' : '#f4f6fb' }}>
      <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#000' }}>
        <img src={shot.url} alt="Live work browser screen" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} />
        <span style={{ position: 'absolute', top: 8, left: 8, fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: age < 6 ? '#dc2626' : 'rgba(0,0,0,.55)', color: '#fff' }}>{age < 6 ? '● LIVE' : `${age}s ago`}</span>
      </div>
      {(shot.title || shot.host) && <div style={{ padding: '6px 10px', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shot.title || shot.host}</div>}
    </div>
  );
}

function WorkerCard({ worker, dark, onClose }) {
  const navigate = useNavigate();
  const { startRemote } = useRemote();
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [act, setAct] = useState(null);
  const s = STATUS[worker.status];

  const [opening, setOpening] = useState(false);
  const openChat = async () => {
    if (opening) return;
    setOpening(true);
    await api('createDirectChat', { target_user_id: worker.userId }).catch(() => { });
    navigate('/GBTConnect'); onClose();
  };
  const sendMsg = async () => {
    if (!msg.trim() || sending) return;
    setSending(true); setSendErr(false);
    const dm = await api('createDirectChat', { target_user_id: worker.userId }).catch(() => null);
    const id = dm?.error === 'False' ? dm.data?.id : null;
    const sent = id ? await api('sendChatMessage', { conversation_id: id, message_type: 'text', message: msg.trim(), temp_id: `tmp_${Date.now()}` }).catch(() => null) : null;
    // not sent (no connection, server error): stay on the card with the text kept, instead of leaving for Chat
    // and losing it without a word
    if (!sent || sent.error === 'True') { setSending(false); setSendErr(true); return; }
    navigate('/GBTConnect'); onClose();
  };
  const [sendErr, setSendErr] = useState(false);
  const connect = () => { if (worker.online && startRemote) startRemote({ id: worker.userId, name: worker.name, can_control: worker.can_control }); };
  const loadActivity = async () => {
    setAct({ loading: true });
    const r = await api('getDayActivity', { user_id: worker.userId, date: ymd(new Date()) }).catch(() => null);
    setAct(r?.error === 'False' ? r.data : { error: true });
  };

  return (
    <div role="dialog" aria-label={`${worker.name}: details`} style={{
      animation: 'ws3dCard .18s ease-out', userSelect: 'text', WebkitUserSelect: 'text',
      position: 'absolute', top: 18, left: '50%', transform: 'translateX(-50%)', width: 360, maxWidth: '92%',
      background: dark ? '#1b1f2a' : '#fff', color: dark ? '#eef1f6' : '#1b2130',
      borderRadius: 18, boxShadow: '0 20px 60px rgba(10,15,30,.35)', border: '1px solid rgba(127,119,221,.2)', padding: 16, zIndex: 30,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 44, height: 44, borderRadius: '50%', background: worker.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 18, flexShrink: 0 }}>{String(worker.name || '?').trim().charAt(0).toUpperCase() || '?'}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '0 1 auto', minWidth: 0 }}>{worker.name}</span>
            {/* on a phone the status word gives way first (down to its dot), so a short name is never cut */}
            <span style={{ fontSize: 12, fontWeight: 500, color: s.dot, display: 'inline-flex', alignItems: 'center', gap: 4, flex: '0 1000 auto', minWidth: 7, overflow: 'hidden' }}>
              <span style={{ width: 7, height: 7, borderRadius: 999, background: s.dot, flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{s.label}</span>
            </span>
          </div>
          <div style={{ fontSize: 13, opacity: .7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[worker.role, worker.studio].filter(Boolean).join(' · ')}</div>
          {(worker.att === 'Absent' || worker.att === 'Late') && (
            <div style={{ fontSize: 12, fontWeight: 600, marginTop: 2, color: worker.att === 'Late' ? '#e08a2b' : '#d14b4b' }}>{worker.att === 'Late' ? 'Came in late today' : 'Not checked in today'}</div>
          )}
        </div>
        <button className="ws3d-btn" title="Open chat" aria-label={`Open chat with ${worker.name}`} onClick={openChat} disabled={opening} style={iconBtn(dark)}>{opening ? <Loader2 size={16} className="animate-spin" /> : <Maximize2 size={16} />}</button>
        <button className="ws3d-btn" title="Close (Esc)" aria-label="Close" onClick={onClose} style={iconBtn(dark)}><X size={16} /></button>
      </div>
      <CardLiveScreen userId={worker.userId} dark={dark} />

      {act ? (
        <div style={{ position: 'relative', marginTop: 12, background: dark ? '#141824' : '#f4f6fb', borderRadius: 12, padding: 12, fontSize: 14 }}>
          {!act.loading && <button className="ws3d-btn" onClick={() => setAct(null)} title="Hide activity" aria-label="Hide activity" style={{ position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 6, border: 'none', background: 'transparent', color: 'inherit', opacity: .6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={13} /></button>}
          {act.loading ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, opacity: .8 }}><Loader2 size={15} className="animate-spin" /> Loading activity…</span>
            : act.error ? 'Activity isn’t available for this person.'
              : act.has ? <div style={{ display: 'flex', gap: 10 }}>
                <Stat dark={dark} label="Active today" value={hm(act.active_mins)} tone="#1D9E75" />
                <Stat dark={dark} label="Idle today" value={hm(act.idle_mins)} tone="#EF9F27" />
              </div> : 'No activity recorded today.'}
        </div>
      ) : (
        <div style={{ marginTop: 12, background: dark ? '#141824' : '#f4f6fb', borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 1.5 }}>
          Hi, I am {worker.name}. {isAdminUser() ? 'Message me to chat, or use the buttons below to connect to my PC or see my activity.' : 'Send me a message to chat.'}
        </div>
      )}

      <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
        <input value={msg} onChange={(e) => { setMsg(e.target.value); setSendErr(false); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) sendMsg(); else if (e.key === 'Escape') onClose(); }} placeholder={`Message ${worker.name}…`}
          aria-label={`Message ${worker.name}`} maxLength={2000} style={{ flex: 1, minWidth: 0, height: 40, borderRadius: 10, border: '1px solid rgba(127,119,221,.3)', background: dark ? '#141824' : '#fff', color: 'inherit', padding: '0 12px', fontSize: 14, outline: 'none' }} />
        <button className="ws3d-btn" onClick={sendMsg} disabled={!msg.trim() || sending} title={msg.trim() ? 'Send' : 'Type a message first'} style={{ height: 40, padding: '0 16px', borderRadius: 10, border: 'none', background: '#7F77DD', color: '#fff', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', cursor: msg.trim() && !sending ? 'pointer' : 'default', opacity: msg.trim() ? 1 : 0.55 }}>{sending ? <Loader2 size={15} className="animate-spin" /> : <>Send <Send size={15} /></>}</button>
      </div>

      {sendErr && <div role="alert" style={{ marginTop: 6, fontSize: 12.5, color: '#d14b4b' }}>Could not send. Check your connection and try again.</div>}

      {isAdminUser() && <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
        <button className="ws3d-btn" onClick={connect} disabled={!worker.online} title={worker.online ? `Connect to ${worker.name}'s PC` : 'Their PC is offline'} style={{ ...chip(dark), opacity: worker.online ? 1 : 0.45, cursor: worker.online ? 'pointer' : 'not-allowed' }}><MonitorPlay size={15} /> Connect</button>
        <button className="ws3d-btn" onClick={loadActivity} disabled={act?.loading} title="Today's active and idle time" style={{ ...chip(dark), cursor: 'pointer' }}><ActivityIcon size={15} /> Activity</button>
      </div>}
    </div>
  );
}
/**
 * Speed: only big things cast shadows. Every shadow caster is drawn a second time for the shadow, and the office
 * has well over a thousand small parts (cups, pens, balls, chair wheels) whose shadows are too small to see.
 * Checks new parts every 5 s, so parts that appear later (a person sitting down) are trimmed too.
 */
/** Speed: shadows are drawn again every third frame, not every frame (people walk slowly; it cannot be seen), so
 *  most frames skip drawing the whole office a second time for the shadows. */
function ShadowEvery({ n = 3 }) {
  const gl = useThree((st) => st.gl);
  const k = useRef(0);
  useEffect(() => { gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true; return () => { gl.shadowMap.autoUpdate = true; }; }, [gl]);
  useFrame(() => { if (gl.shadowMap.enabled && ++k.current % n === 0) gl.shadowMap.needsUpdate = true; });
  return null;
}

function ShadowTrim() {
  const scene = useThree((st) => st.scene), gl = useThree((st) => st.gl);
  const next = useRef(0);
  useFrame(() => {
    if (!gl.shadowMap.enabled || nowSec() < next.current) return;   // fast mode has no shadows to trim
    next.current = nowSec() + 5;
    scene.traverse((o) => {
      if (o.isMesh) trimShadow(o);
    });
  });
  return null;
}

/**
 * Speed: the office is made of about 3,000 small parts, and the graphics card is asked to draw each one on its
 * own every frame (very slow on many Windows PCs). AutoBatch joins the parts that stay still and keep their look
 * into one piece per look (colour, shine, see-through…), so the card draws a few hundred pieces instead.
 *
 * It is careful about anything alive. A part is joined only after it stays still and unchanged for a moment.
 * Every second it checks the joined parts: one that moved, changed colour or was hidden goes back to being drawn
 * on its own, and only its own piece is rebuilt. A part that keeps moving (walking, bobbing) is never joined
 * again, so it costs nothing after that. New steady parts are joined at most every 6 seconds.
 * The original parts stay in place (only hidden), so clicking people and desks works as before.
 */
const BATCH_ATTRS = new Set(['position', 'normal', 'uv']);
const batchable = (o) => {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.batchSkip || o.userData.batched) return false;
  const m = o.material, g = o.geometry;
  if (!m || Array.isArray(m) || m.map || m.alphaMap || m.envMap || m.normalMap || !/^Mesh(Standard|Basic|Physical|Lambert|Phong)Material$/.test(m.type)) return false;
  if (!g || !g.attributes.position || !g.attributes.normal || Object.keys(g.morphAttributes || {}).length) return false;
  if (Object.keys(g.attributes).some((k) => !BATCH_ATTRS.has(k))) return false;
  if (o.matrixWorld.determinant() <= 0) return false;
  for (let p = o; p; p = p.parent) if (!p.visible && !(p === o && o.userData.batchHidden)) return false;
  return true;
};
// noShadow: for fast mode, which draws no shadows · noColour: the colour is kept per corner of the joined piece instead
const matSig = (o, noShadow = false, noColour = false) => {
  const m = o.material;
  return [m.type, noColour ? '' : m.color?.getHexString(), m.emissive?.getHexString(), m.emissiveIntensity, m.roughness, m.metalness, m.opacity, m.transparent,
    m.side, m.flatShading, m.toneMapped, m.depthWrite, m.depthTest, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits,
    m.vertexColors, m.alphaTest, m.wireframe, noShadow ? 0 : o.castShadow, noShadow ? 0 : o.receiveShadow, o.renderOrder].join('|');
};
// How parts are grouped into pieces: by finish (shine, glow, see-through, shadows…), not by colour, since each part
// keeps its own colour on the corners of the joined piece: a few hundred draws fewer. See-through parts still group by
// colour (their drawing order matters). Each half of the building and of the yard gets its own pieces, so one change
// rebuilds only a quarter of the office (a slow PC would stall rebuilding one piece of the whole office).
const _bp = new THREE.Vector3();
const batchKey = (o) => {
  _bp.setFromMatrixPosition(o.matrixWorld);
  return matSig(o, false, !o.material.transparent) + '@' + (_bp.x < 8 ? 'L' : 'R') + (_bp.z < 13 ? 'B' : 'Y');
};
const WHITE = new THREE.Color(1, 1, 1);
const _sz = new THREE.Vector3();
/** Small parts cast no shadow (the same rule ShadowTrim uses), applied before a part is watched. */
const trimShadow = (o) => {
  if (!o.castShadow || o.userData.shadowChecked) return;
  o.userData.shadowChecked = true;
  const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
  o.getWorldScale(_sz);
  if ((g.boundingSphere?.radius || 0) * Math.max(_sz.x, _sz.y, _sz.z) < 0.45) o.castShadow = false;
};

// a part's place, compared as numbers (no text built every second)
const sameMatrix = (a, m) => { const e = m.elements; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - e[i]) > 1e-4) return false; return true; };
// A joined part is hidden and its piece already holds it in place, so three.js need not work out its place again on
// every frame (it did, for about 4,000 hidden parts: a third of the time spent drawing a frame). AutoBatch works it out
// at its checks instead (placeNow), and from the moment the part is drawn on its own again it is every frame, as before.
const joinedAway = (o) => {
  o.userData.batched = true; o.userData.batchHidden = true; o.visible = false;
  if (o.userData.frozen === undefined) { o.userData.frozen = [o.matrixAutoUpdate, o.matrixWorldAutoUpdate]; o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; }
};
const drawnAlone = (o) => {
  delete o.userData.batched; delete o.userData.batchHidden; o.visible = true;
  const f = o.userData.frozen;
  if (!f) return;
  delete o.userData.frozen; o.matrixAutoUpdate = f[0]; o.matrixWorldAutoUpdate = f[1];
  if (f[0]) o.updateMatrix();
  if (o.parent && f[1]) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);   // up to date at once
};
const _place = new THREE.Matrix4();
const placeNow = (o) => {
  const f = o.userData.frozen;
  if (!f || !o.parent) return o.matrixWorld;
  if (f[0]) o.updateMatrix();
  return _place.multiplyMatrices(o.parent.matrixWorld, o.matrix);
};
// a part's look as numbers (colour, glow, shine, see-through, shadows…): checked every second without building text
const LOOK_N = 20;
const lookInto = (o, a) => {
  const m = o.material, c = m.color, e = m.emissive;
  a[0] = c ? c.r : -1; a[1] = c ? c.g : -1; a[2] = c ? c.b : -1;
  a[3] = e ? e.r : -1; a[4] = e ? e.g : -1; a[5] = e ? e.b : -1;
  a[6] = m.emissiveIntensity ?? -1; a[7] = m.roughness ?? -1; a[8] = m.metalness ?? -1; a[9] = m.opacity;
  a[10] = m.transparent ? 1 : 0; a[11] = m.side; a[12] = m.flatShading ? 1 : 0; a[13] = m.depthWrite ? 1 : 0;
  a[14] = m.wireframe ? 1 : 0; a[15] = o.castShadow ? 1 : 0; a[16] = o.receiveShadow ? 1 : 0; a[17] = o.renderOrder;
  a[18] = m.alphaTest; a[19] = m.polygonOffset ? m.polygonOffsetFactor + 1000 : 0;
  return a;
};
const _look = new Float64Array(LOOK_N);
const sameLook = (a, o) => { lookInto(o, _look); for (let i = 0; i < LOOK_N; i++) if (a[i] !== _look[i]) return false; return true; };
// real seconds since the page opened; the 3D clock starts again from 0 whenever the view pauses and resumes
const nowSec = () => performance.now() / 1000;
const parentsShown = (o, root) => { for (let p = o.parent; p && p !== root; p = p.parent) if (!p.visible) return false; return true; };
// when a part last took a new colour, and the time before: a third new colour within 30 seconds marks a blinking light
const blinking = (o, now) => now - (o.userData.lookAt2 ?? -1e9) < 30;
const lookedAt = (o, now) => { o.userData.lookAt2 = o.userData.lookAt ?? -1e9; o.userData.lookAt = now; };

function AutoBatch({ target, dark }) {
  const scene = useThree((st) => st.scene);
  // seen: part → { m (place), ms (look), mat, geo, n (checks unchanged) } · groups: look → { mesh, members: Set }
  const st = useRef({ next: 0, seen: new Map(), groups: new Map(), out: null, addAt: 0, built: false });
  useEffect(() => () => {
    const b = st.current;
    b.groups.forEach((g) => g.members.forEach(drawnAlone));
    if (b.out) { scene.remove(b.out); b.out.traverse((c) => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose(); } }); }
    // start clean: when React runs this and then mounts the helper again (development checks, Suspense), the old
    // group is gone from the scene, so keeping it would hide every joined part for good
    st.current = { next: 0, seen: new Map(), groups: new Map(), out: null, addAt: 0, built: false };
  }, [scene]);

  // A theme switch is checked on the very next frame, even while the view moves, so the joined pieces take the new
  // colours with everything else (they kept the old ones for up to 3 seconds: half the office in the old theme).
  useEffect(() => { const b = st.current; b.next = 0; b.ranAt = 0; }, [dark]);

  // the look's text key (for grouping) is made only when a part is about to be joined
  const record = (o) => ({ m: Float32Array.from(o.matrixWorld.elements), look: lookInto(o, new Float64Array(LOOK_N)), mat: o.material.uuid, geo: o.geometry.uuid, n: 0 });
  const unchanged = (o, r) => r.mat === o.material.uuid && r.geo === o.geometry.uuid && sameMatrix(r.m, o.matrixWorld) && sameLook(r.look, o);
  // A part that moved three times (walking, turning, bobbing) is drawn on its own for good, and never checked again.
  // A new colour now and then (dark mode, even switched twice in a row; a desk turning "late") is fine; a part that
  // takes a third new colour within 30 seconds (a blinking light) also stays on its own.
  const changedOnce = (o, r, now) => {
    const moved = !r || r.geo !== o.geometry.uuid || !sameMatrix(r.m, o.matrixWorld);
    if (moved) { o.userData.changes = (o.userData.changes || 0) + 1; if (o.userData.changes >= 3) o.userData.batchSkip = true; return; }
    if (blinking(o, now)) o.userData.batchSkip = true;
    lookedAt(o, now);
  };

  const rebuild = (b, key) => {
    const g = b.groups.get(key);
    if (!g) return;
    const t0 = performance.now();
    if (g.mesh) { b.out.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh.material.dispose(); g.mesh = null; g.ranges = null; }
    g.parked = null;                              // the folded corners of walking robots go with the old piece
    const list = [...g.members];
    if (list.length < 2) {                        // a lone part gains nothing: draw it on its own
      list.forEach(drawnAlone);
      b.groups.delete(key); return;
    }
    // each part's own colour goes on its corners (the piece's material is white), and where its corners sit in the
    // piece is kept, so a new colour can be painted in place later
    const ranges = new Map();
    let at = 0;
    const geos = list.map((o) => {
      const gg = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
      for (const k of Object.keys(gg.attributes)) if (k !== 'position' && k !== 'normal') gg.deleteAttribute(k);
      gg.clearGroups(); gg.applyMatrix4(o.matrixWorld);
      const n = gg.attributes.position.count, c = o.material.color || WHITE, col = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
      gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      ranges.set(o, [at, n]); at += n;
      return gg;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((gg) => gg.dispose());
    if (!merged) { list.forEach(drawnAlone); b.groups.delete(key); return; }
    const src = list[0];
    const mat = src.material.clone();
    mat.vertexColors = true; mat.color?.setRGB(1, 1, 1);
    const mesh = new THREE.Mesh(merged, mat);
    g.ranges = ranges;
    mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow; mesh.renderOrder = src.renderOrder;
    mesh.userData.shadowChecked = true; mesh.userData.batchSkip = true;
    mesh.matrixAutoUpdate = false; mesh.raycast = () => {};
    mesh.updateMatrixWorld(true);
    b.out.add(mesh);
    g.mesh = mesh;
    // the hidden originals no longer need their own copy in graphics memory (it is made again if one is shown)
    list.forEach((o) => {
      joinedAway(o);
      if (!o.userData.gpuFreed) { o.userData.gpuFreed = true; o.geometry.dispose(); }
    });
    b.rebuilds = (b.rebuilds || 0) + 1; b.rebuildMs = (b.rebuildMs || 0) + performance.now() - t0;
  };
  // A joined part whose colour alone changed (a desk turning "late", day and night): its corners are painted again
  // in place, so nothing is rebuilt. A third new colour within 30 seconds (a blinking light) is not: that part goes
  // back to being drawn on its own, as before. See-through parts are rebuilt (they group by colour).
  const recolour = (b, g, o, r) => {
    const now = nowSec(), span = g.ranges?.get(o), attr = g.mesh?.geometry.attributes.color;
    if (!span || !attr || o.material.transparent || blinking(o, now)) return false;
    lookInto(o, _look);
    for (let i = 3; i < LOOK_N; i++) if (r.look[i] !== _look[i]) return false;     // more than the colour changed
    const c = o.material.color || WHITE;
    for (let i = span[0], e = span[0] + span[1]; i < e; i++) attr.setXYZ(i, c.r, c.g, c.b);
    attr.addUpdateRange(span[0] * 3, span[1] * 3); attr.needsUpdate = true;
    r.look.set(_look);
    lookedAt(o, now);
    b.recolours = (b.recolours || 0) + 1;
    return true;
  };

  // A robot that just started to walk: its joined parts are drawn on their own again at once (see RELEASE). Their
  // corners in the joined piece are folded onto one point, so nothing shows there any more and nothing is rebuilt now
  // (rebuilding a big piece is a jolt on a slow PC). The folded corners are kept for the robot's return (unpark).
  const release = (b) => {
    RELEASE.forEach((r) => r.traverse((o) => {
      if (!o.userData.batched) return;
      for (const [key, g] of b.groups) {
        if (!g.members.delete(o)) continue;
        const span = g.ranges?.get(o), pos = g.mesh?.geometry.attributes.position;
        if (span && pos) {
          const a = pos.array, s = span[0] * 3, e = s + span[1] * 3;
          for (let i = s + 3; i < e; i += 3) { a[i] = a[s]; a[i + 1] = a[s + 1]; a[i + 2] = a[s + 2]; }
          pos.addUpdateRange(s, span[1] * 3); pos.needsUpdate = true;
          g.ranges.delete(o);
          (g.parked || (g.parked = new Map())).set(o, [span[0], span[1], o.geometry.uuid]);
        }
        if (!g.members.size && g.mesh) { b.out.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh.material.dispose(); b.groups.delete(key); }
        break;
      }
      drawnAlone(o); b.seen.delete(o);
    }));
    RELEASE.clear();
  };
  // A robot back from a walk and standing still again: each part goes straight back into the corners it had in its
  // joined piece (folded away since it left), at its new place, so nothing is rebuilt (5 big pieces at once were a
  // jolt on a slow PC). Only when its piece was not made again in the meantime; otherwise it is joined as usual.
  const unpark = (b, o) => {
    const rec = b.seen.get(o), k = rec.ms || (rec.ms = batchKey(o)), g = b.groups.get(k), span = g?.parked?.get(o);
    if (!span || !g.mesh || !g.ranges) return false;
    g.parked.delete(o);
    if (span[2] !== o.geometry.uuid) return false;
    const gg = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    if (gg.attributes.position.count !== span[1]) { gg.dispose(); return false; }
    gg.applyMatrix4(o.matrixWorld);
    const geo = g.mesh.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, col = geo.attributes.color;
    const s = span[0] * 3, n = span[1] * 3, c = o.material.color || WHITE;
    pos.array.set(gg.attributes.position.array, s);
    nor.array.set(gg.attributes.normal.array, s);
    for (let i = s; i < s + n; i += 3) { col.array[i] = c.r; col.array[i + 1] = c.g; col.array[i + 2] = c.b; }
    for (const a of [pos, nor, col]) { a.addUpdateRange(s, n); a.needsUpdate = true; }
    gg.computeBoundingSphere();
    if (geo.boundingSphere && gg.boundingSphere) geo.boundingSphere.union(gg.boundingSphere);   // it may stand elsewhere now
    gg.dispose();
    g.members.add(o); g.ranges.set(o, [span[0], span[1]]);
    joinedAway(o);
    o.userData.gpuFreed = true; o.geometry.dispose();            // drawn by the piece again: free its own copy
    b.unparked = (b.unparked || 0) + 1;
    return true;
  };

  useFrame((state) => {
    const b = st.current, root = target.current;
    if (!root) return;
    if (RELEASE.size) release(b);
    // While the view moves (dragging, zooming, a Recenter glide) the check waits: on a slow PC its few milliseconds
    // would show as a jolt in the middle of the move. It never waits more than 5 seconds.
    const e = state.camera.matrixWorld.elements, cam = b.cam || (b.cam = new Float64Array(16)), now = nowSec();
    let moved = false;
    for (let i = 0; i < 16; i++) if (cam[i] !== e[i]) { cam[i] = e[i]; moved = true; }
    if (moved) b.viewAt = now;
    if (now < b.next || (now - (b.viewAt ?? -1e9) < 0.5 && now - (b.ranAt ?? 0) < 5)) return;
    b.ranAt = now;
    // every second while things change; once the office has been still for 5 checks, every 3 seconds
    b.quiet = b.busy ? 0 : (b.quiet || 0) + 1;
    b.next = now + (b.quiet > 5 ? 3 : 1);
    const t0 = performance.now();
    try { checkParts(b, root); } finally {
      // development only: how long the check took (window.__ws3dBatch)
      if (import.meta.env.DEV) window.__ws3dBatch = { ms: +(performance.now() - t0).toFixed(1), at: Math.round(nowSec()), groups: b.groups.size, seen: b.seen.size, rebuilds: b.rebuilds || 0, rebuildMs: Math.round(b.rebuildMs || 0), recolours: b.recolours || 0, unparked: b.unparked || 0 };
    }
  });
  const checkParts = (b, root) => {
    if (!b.out) { b.out = new THREE.Group(); b.out.name = 'auto-batch'; b.out.matrixAutoUpdate = false; scene.add(b.out); }
    const dirty = new Set();

    // 1) joined parts that changed go back to being drawn on their own (their piece is rebuilt now, so nothing shows twice)
    for (const [key, g] of b.groups) {
      for (const o of g.members) {
        const r = b.seen.get(o);
        let gone = !o.parent;
        if (!gone) { let p = o; while (p && p !== root) p = p.parent; gone = !p; }
        if (!gone && !o.visible && r && parentsShown(o, root) && r.mat === o.material.uuid && r.geo === o.geometry.uuid && sameMatrix(r.m, placeNow(o))
          && (sameLook(r.look, o) || recolour(b, g, o, r))) continue;
        g.members.delete(o); dirty.add(key);
        drawnAlone(o);
        if (!gone) { changedOnce(o, r, nowSec()); b.seen.set(o, record(o)); } else b.seen.delete(o);
      }
    }
    dirty.forEach((key) => rebuild(b, key));

    // 1b) every 30 s, parts marked "keeps moving" that have stood still since the last look may be joined again.
    // Rooms shift a few times while the office fills in on opening; without this those parts were never joined.
    const t = nowSec(), recheck = t >= (b.skipAt || 0);
    if (recheck) b.skipAt = t + 30;

    // 2) new parts: joined once they stay the same for two checks in a row
    const live = new Set();
    let ready = [];
    const inPiece = new Set();
    for (const g of b.groups.values()) for (const o of g.members) inPiece.add(o);
    // a part that moves around (a robot while it walks, a ring that lights up on hover) is marked noBatch: it and
    // everything inside it are skipped (only while marked: a robot standing still again is joined again)
    const walk = (o) => {
      if (o.userData.noBatch) return;
      look(o);
      for (let i = 0, ch = o.children; i < ch.length; i++) walk(ch[i]);
    };
    const look = (o) => {
      if (o.userData.batched) {
        // marked "joined" but in none of this helper's pieces (left over after the 3D view restarted or the page
        // code was updated while open): show it again, or it would stay invisible for good
        if (!inPiece.has(o)) { drawnAlone(o); b.seen.delete(o); return; }
        live.add(o); return;
      }
      if (o.userData.batchSkip) {
        if (!recheck || !o.isMesh || o.isInstancedMesh) return;
        const sm = o.userData.skipM;
        if (sm && sameMatrix(sm, o.matrixWorld)) { delete o.userData.batchSkip; delete o.userData.changes; delete o.userData.lookAt; delete o.userData.lookAt2; delete o.userData.skipM; }
        else { o.userData.skipM = Float32Array.from(o.matrixWorld.elements); return; }
      }
      if (!batchable(o)) return;
      live.add(o);
      trimShadow(o);
      const r = b.seen.get(o);
      if (!r) { b.seen.set(o, record(o)); return; }
      if (!unchanged(o, r)) { changedOnce(o, r, nowSec()); b.seen.set(o, record(o)); return; }
      r.n++;
      if (r.n >= 2) ready.push(o);
    };
    walk(root);
    for (const o of b.seen.keys()) if (!live.has(o)) b.seen.delete(o);
    if (ready.length) ready = ready.filter((o) => !unpark(b, o));     // robots back from a walk: no rebuild

    b.busy = dirty.size > 0 || ready.length > 0;
    // joining is not urgent: all at once the first time, then at most every 6 seconds, one look's piece at a time
    if (!ready.length || (b.built && nowSec() < b.addAt)) return;
    const add = new Map();
    ready.forEach((o) => { const rec = b.seen.get(o); const k = rec.ms || (rec.ms = batchKey(o)); if (!add.has(k)) add.set(k, []); add.get(k).push(o); });
    // at most ~12 ms of joining per check, so a slow PC never freezes; the rest is joined on the next checks
    let worth = false, more = false;
    const t0 = performance.now();
    for (const [k, list] of add) {
      if (performance.now() - t0 > 12) { more = true; break; }
      const g = b.groups.get(k);
      if ((g ? g.members.size : 0) + list.length < 2) continue;
      if (!g) b.groups.set(k, { mesh: null, members: new Set() });
      list.forEach((o) => b.groups.get(k).members.add(o));
      rebuild(b, k); worth = true;
    }
    if (more) return;                       // keep going next second
    if (worth || !b.built) { b.built = true; b.addAt = nowSec() + 6; }
  };
  return null;
}

/* Fast mode: words too small to read from where the view is (a name on the floor seen from across the office, a room
   sign at the far end) are not drawn until the view comes close enough to read them. Over the whole office that is
   about 60 draws fewer on a slow PC, and nothing readable is lost: at that size the letters were a grey smudge. */
const TINY_PX = 3;   // a font smaller than this many page pixels on screen is hidden; it shows again from 15% bigger
function TinyText() {
  const st = useRef({ list: [], listAt: -1e9, at: 0, cam: new Float64Array(16) });
  useFrame((state) => {
    const b = st.current, now = nowSec(), cam = state.camera, e = cam.matrixWorld.elements;
    if (now - b.listAt > 4) {               // words come and go with the office: listed again every 4 seconds
      b.listAt = now; b.list = []; b.at = 0;
      state.scene.traverse((o) => { if (o.isMesh && typeof o.sync === 'function' && o.fontSize !== undefined) b.list.push(o); });
    }
    let moved = false;
    for (let i = 0; i < 16; i++) if (b.cam[i] !== e[i]) { b.cam[i] = e[i]; moved = true; }
    if (!moved && now - b.at < 1) return;   // walking robots carry their names: checked every second anyway
    b.at = now;
    const k = state.size.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    for (const o of b.list) {
      const m = o.matrixWorld.elements, d = Math.hypot(m[12] - e[12], m[13] - e[13], m[14] - e[14]) || 1e-6;
      const px = ((o.fontSize || 0.1) * o.matrixWorld.getMaxScaleOnAxis() * k) / d, ud = o.userData;
      if (ud.tinyMask === undefined) { if (px < TINY_PX) { ud.tinyMask = o.layers.mask; o.layers.mask = 0; } }
      else if (px >= TINY_PX * 1.15) { o.layers.mask = ud.tinyMask; delete ud.tinyMask; }
    }
  });
  return null;
}

/* ---------------------------------------------------------- speed on weak PCs */
// Fast mode: no shadows, normal sharpness, no smoothing, 30 frames a second. Chosen by the button (kept on this
// computer), or by itself on a weak PC (4 cores or fewer, 4 GB or less, Intel HD/UHD graphics) or when the frame
// rate kept dropping last time.
const QUALITY_KEY = 'ws3dQuality';      // 'light' | 'full' | missing (= automatic)
const AUTO_LOW_KEY = 'ws3dAutoLow';
const SLOW_ONCE_KEY = 'ws3dSlowOnce';   // when it was first slow (fast mode is remembered only on a second slow visit)     // '1': the frame rate dropped here before
let weakGuess = null;
const weakPC = () => {
  if (weakGuess !== null) return weakGuess;
  weakGuess = false;
  try {
    if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4) { weakGuess = true; return weakGuess; }
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/intel/i.test(name) && /(HD|UHD)\s*Graphics|GMA|Graphics\s*\d{3,4}\b/i.test(name)) weakGuess = true;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* no WebGL check */ }
  return weakGuess;
};
const readQuality = () => { try { return localStorage.getItem(QUALITY_KEY) || 'auto'; } catch { return 'auto'; } };
const startsLight = () => {
  const q = readQuality();
  if (q === 'light') return true;
  if (q === 'full') return false;
  // the frame rate kept dropping here recently (within 7 days): start light; after that, try full quality again
  try { const at = Number(localStorage.getItem(AUTO_LOW_KEY)); if (at > 1 && Date.now() - at < 7 * 86400000) return true; } catch { /* ignore */ }
  return weakPC();
};
/** Fast mode: draw 30 times a second (the canvas runs "on demand"; moving the camera draws at once). */
function FrameCap({ fps = 30, on = true }) {
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => {
    if (import.meta.env.DEV) window.__ws3dFps = on ? fps : null;   // development only: the cap in use now
    if (!on) return undefined;
    const t = setInterval(() => invalidate(), Math.round(1000 / fps));
    return () => clearInterval(t);
  }, [invalidate, fps, on]);
  return null;
}

/**
 * The camera shows the whole office, whatever the window's shape: on opening, when the window changes size (unless
 * someone has moved the view since) and on Recenter. Same viewing angle as before; only the distance and the centre
 * are worked out, leaving room at the top for the counters.
 */
const VIEW_DIR = new THREE.Vector3(-8, 41, 70).normalize();
function CameraFit({ xMin, xMax, zMin = -14, zMax = 24, fitKey = 0 }) {
  const camera = useThree((st) => st.camera), size = useThree((st) => st.size), controls = useThree((st) => st.controls), invalidate = useThree((st) => st.invalidate);
  const moved = useRef(false), lastKey = useRef(0), glideRaf = useRef(0);
  useEffect(() => {
    if (!controls) return undefined;
    const on = () => { moved.current = true; cancelAnimationFrame(glideRaf.current); };   // a manual move stops a Recenter glide
    controls.addEventListener('start', on);
    return () => controls.removeEventListener('start', on);
  }, [controls]);
  useEffect(() => { moved.current = false; }, [fitKey]);
  useEffect(() => {
    if (!controls || moved.current || !size.width || !size.height) return undefined;
    const p0 = camera.position.clone(), t0 = controls.target.clone();      // where the view is now (for the glide)
    const target = new THREE.Vector3((xMin + xMax) / 2, 1, (zMin + zMax) / 2);
    const corners = [];
    for (const x of [xMin, xMax]) for (const y of [0, 5]) for (const z of [zMin, zMax]) corners.push(new THREE.Vector3(x, y, z));
    const top = 1 - (2 * 112) / size.height;          // the counters sit in the top 112 px
    // a tall, narrow screen (phone) would make the whole office tiny: show the middle part big, drag to see the sides
    const aspect = size.width / size.height;
    const xLim = aspect >= 1 ? 0.97 : aspect >= 0.75 ? 1.3 : 2.1;
    const fits = (d) => {
      camera.position.copy(target).addScaledVector(VIEW_DIR, d);
      camera.lookAt(target); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
      return corners.every((c) => { const v = c.clone().project(camera); return Math.abs(v.x) <= xLim && v.y <= top && v.y >= -0.97; });
    };
    // closest distance that shows it all, then slide the view so the office sits in the middle of the free space
    const ground = new THREE.Vector3(-VIEW_DIR.x, 0, -VIEW_DIR.z).normalize();
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let hi = 400;
    for (let pass = 0; pass < 3; pass++) {
      let lo = 15; hi = 400;
      for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
      fits(hi);
      let yMin = 1, yMax = -1;
      corners.forEach((c) => { const v = c.clone().project(camera); yMin = Math.min(yMin, v.y); yMax = Math.max(yMax, v.y); });
      const off = (yMax + yMin) / 2 - (top - 0.97) / 2;      // how far above the middle of the free space it sits
      if (Math.abs(off) < 0.02) break;
      target.addScaledVector(ground, off * hi * tanHalf * 0.9);
    }
    controls.maxDistance = Math.max(150, hi * 1.4);
    // never let the far edge of the view cut the office off when the camera has to sit far back
    const far = Math.max(260, controls.maxDistance + 120);
    if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
    const p1 = target.clone().addScaledVector(VIEW_DIR, hi);
    // Recenter (the button or 0): glide back over half a second; opening and resizing: straight there
    const glide = fitKey !== lastKey.current && fitKey > 0;
    lastKey.current = fitKey;
    if (!glide) {
      camera.position.copy(p1); controls.target.copy(target); controls.update(); invalidate();
      return undefined;
    }
    camera.position.copy(p0); controls.target.copy(t0);
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / 500), e = 1 - (1 - k) ** 3;
      camera.position.lerpVectors(p0, p1, e); controls.target.lerpVectors(t0, target, e); controls.update(); invalidate();
      if (k < 1) glideRaf.current = requestAnimationFrame(step);
    };
    glideRaf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(glideRaf.current);
  }, [camera, controls, invalidate, size.width, size.height, xMin, xMax, zMin, zMax, fitKey]);
  return null;
}

function SceneReady({ onReady, onLost }) {
  useGLTF(COUCH_URL); useGLTF(PLANT_URL);
  const gl = useThree((st) => st.gl), scene = useThree((st) => st.scene), getState = useThree((st) => st.get);
  // development only: lets a check read how much is drawn (window.__ws3dGL.info.render, window.__ws3dScene)
  useEffect(() => { if (!import.meta.env.DEV) return undefined; window.__ws3dGL = gl; window.__ws3dScene = scene; window.__ws3dGet = getState; return () => { delete window.__ws3dGL; delete window.__ws3dScene; delete window.__ws3dGet; }; }, [gl, scene, getState]);
  useEffect(() => { onReady(); }, [onReady]);
  // the graphics chip was reset (an old Intel driver, sleep, another app): build the 3D view again instead of
  // leaving a frozen or black picture
  useEffect(() => {
    const el = gl.domElement;
    const lost = (e) => { e.preventDefault(); onLost?.(); };
    el.addEventListener('webglcontextlost', lost);
    return () => el.removeEventListener('webglcontextlost', lost);
  }, [gl, onLost]);
  return null;
}

/** Catches an error inside the 3D view, so the page shows a message with "Try again" instead of going blank. */
class SceneGuard extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.warn('3D Workspace could not draw:', err?.message || err); }
  render() {
    if (!this.state.failed) return this.props.children;
    const { dark, onRetry } = this.props;
    return (
      <div role="alert" style={{ position: 'absolute', inset: 0, zIndex: 16, background: dark ? '#1c2331' : '#eef2f8', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', color: dark ? '#cfd3dc' : '#5b6170', font: '500 15px ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif' }}>
        <div style={{ maxWidth: 380, lineHeight: 1.5 }}>The 3D office could not be shown on this PC. Fast mode or updating the graphics driver may help.</div>
        <button className="ws3d-btn" onClick={() => { this.setState({ failed: false }); onRetry(); }} style={{ height: 36, padding: '0 16px', borderRadius: 10, border: 'none', background: '#5b53c6', color: '#fff', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>Try again</button>
      </div>
    );
  }
}
const hm = (mins) => { const m = Math.max(0, Math.round(Number(mins) || 0)); return `${Math.floor(m / 60)}h ${m % 60}m`; };
function Stat({ dark, label, value, tone }) {
  return <div style={{ flex: 1 }}><div style={{ fontSize: 16, fontWeight: 600, color: tone }}>{value}</div><div style={{ fontSize: 11.5, opacity: .7 }}>{label}</div></div>;
}
const iconBtn = (dark) => ({ width: 32, height: 32, borderRadius: 8, border: '1px solid rgba(127,119,221,.25)', background: dark ? '#141824' : '#f4f6fb', color: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' });
const chip = (dark) => ({ flex: 1, height: 38, borderRadius: 10, border: '1px solid rgba(127,119,221,.25)', background: dark ? '#141824' : '#f4f6fb', color: 'inherit', fontSize: 13, fontWeight: 500, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 });

/** One count on the board ("3 Working"): the number keeps its width as it changes; hover shows what it means. */
function CountChip({ dark, n, label, color, tip }) {
  return (
    <div title={tip} style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 999, background: dark ? 'rgba(27,31,42,.85)' : 'rgba(255,255,255,.9)', boxShadow: '0 4px 14px rgba(10,15,30,.12)', fontSize: 12.5, fontWeight: 600, color: dark ? '#eef1f6' : '#1b2130', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', cursor: 'default' }}>
      <span style={{ width: 8, height: 8, borderRadius: 999, background: color }} />{n} <span style={{ fontWeight: 400, opacity: .65 }}>{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ page */
export default function Workspace3D() {
  const socket = useContext(SocketContext);
  // follow the desktop app's theme (light / dark); the toggle switches the whole app so they stay in sync
  const themeCtx = useTheme();
  const dark = themeCtx ? themeCtx.themeName === 'dark' : document.documentElement.classList.contains('dark');
  const [selected, setSelected] = useState(null);
  useLiveScreens(socket, selected?.userId);   // Admins: browser pictures on the desk monitors; the open card streams live
  const [ready, setReady] = useState(false);
  const [users, setUsers] = useState(null);
  const [presence, setPresence] = useState({}); // userId -> { active, idle_seconds, can_control }
  const [attendance, setAttendance] = useState(null); // userId -> status ('Present'|'Late'|'Absent'|...)
  const [feed, setFeed] = useState([]); // live event pop-ups (newest first), auto-dismissed
  const [loadError, setLoadError] = useState(false);
  const [loadTry, setLoadTry] = useState(0);         // bumped by "Try again", every 5 minutes and when the day changes

  // push a live pop-up onto the board; it fades out on its own after a few seconds
  const feedTimers = useRef(new Set());
  const pushFeed = useCallback((item) => {
    const id = Date.now() + Math.random();
    setFeed((f) => [{ id, ...item }, ...f].slice(0, 4));
    const t = setTimeout(() => { feedTimers.current.delete(t); setFeed((f) => f.filter((x) => x.id !== id)); }, 6500);
    feedTimers.current.add(t);
  }, []);
  useEffect(() => () => { feedTimers.current.forEach(clearTimeout); feedTimers.current.clear(); }, []);

  // live sync with office data: a new attendance / sales entry updates the board and pops a toast, with no refresh
  useEffect(() => {
    if (!socket) return undefined;
    const onAttendance = (d) => {
      if (!d) return;
      const uid = d.userId ?? d.user_id;
      const status = d.status || 'Present';
      if (uid != null) setAttendance((a) => ({ ...(a || {}), [uid]: status }));   // their robot takes its desk at once
      const who = d.name || d.username || 'A teammate';
      const late = status === 'Late';
      pushFeed({ kind: 'attendance', color: late ? '#e08a2b' : '#2d9cdb', icon: late ? '🟠' : '🟢',
        title: late ? 'Checked in — late' : 'Checked in', body: `${who} started the day` });
    };
    const onSales = (d) => {
      if (!d) return;
      const who = d.name || d.username || 'Sales';
      const raw = d.amount != null ? String(d.amount).trim() : '';
      // amount may arrive as a plain number or already formatted ("$200"); keep a currency symbol if present
      const amt = raw ? (/[^\d.,\s]/.test(raw) ? raw : `₹${Number(raw.replace(/[,\s]/g, '')).toLocaleString('en-IN')}`) : '';
      const what = d.client || d.title || d.company || 'a new deal';
      pushFeed({ kind: 'sales', color: '#1D9E75', icon: '💰',
        title: 'New sale', body: `${who} · ${what}${amt ? ` · ${amt}` : ''}` });
    };
    socket.on('attendance_live', onAttendance);
    socket.on('sales_live', onSales);
    return () => { socket.off('attendance_live', onAttendance); socket.off('sales_live', onSales); };
  }, [socket, pushFeed]);

  // dev / manual check: window.__ws3dFeed('attendance'|'sales') pops a sample toast
  useEffect(() => {
    window.__ws3dFeed = (kind) => {
      if (kind === 'sales') pushFeed({ kind: 'sales', color: '#1D9E75', icon: '💰', title: 'New sale', body: 'Priya · Acme Corp · ₹1,50,000' });
      else pushFeed({ kind: 'attendance', color: '#2d9cdb', icon: '🟢', title: 'Checked in', body: 'Rahul started the day' });
      return true;
    };
    return () => { delete window.__ws3dFeed; };
  }, [pushFeed]);

  useEffect(() => {
    let day = new Date().toDateString();
    const t = setInterval(() => {
      if (document.hidden) return;
      const now = new Date().toDateString();
      if (now !== day) { day = now; setLoadTry((k) => k + 1); return; }      // past midnight: today's attendance
      setLoadTry((k) => k + 1);
    }, 5 * 60000);
    return () => clearInterval(t);
  }, []);
  const hasList = useRef(false);   // a later refresh that fails keeps the office on screen
  const livePresence = useRef(false);   // this account gets live status updates over the connection
  // everyone on the staff sees the office: a short list (name, role, team, today's attendance, PC active or not)
  useEffect(() => {
    let alive = true;
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    (async () => {
      setLoadError(false);
      const b = await new Backend().init();
      const r = await b.call('getOfficeRoster', { date }).catch(() => null);
      if (!alive) return;
      if (r?.error === 'False' && r.data) {
        hasList.current = true;
        setUsers(Array.isArray(r.data.people) ? r.data.people : []);
        setAttendance(r.data.attendance || {});
        // Admins / Managers get live status over the connection, which stays newer; everyone else takes the
        // list's status as it is now (it used to keep the old one, so people who left stayed "Working")
        if (r.data.presence) setPresence((p) => (livePresence.current ? p : r.data.presence));
        return;
      }
      // a server without the short list yet: the older full lists (Admin / Managers see everyone there)
      const [u, a] = await Promise.all([b.getUsers().catch(() => null), b.getUserAttendance({ date }).catch(() => null)]);
      if (!alive) return;
      if (!r && !u) { if (!hasList.current) { setLoadError(true); setUsers([]); setAttendance({}); } return; }   // the server could not be reached
      hasList.current = true;
      setUsers(u?.error === 'False' && Array.isArray(u.data) ? u.data : []);
      const m = {};
      if (a?.error === 'False' && Array.isArray(a.data)) a.data.forEach((x) => { if (x.user_id != null) m[x.user_id] = x.status || 'Present'; });
      setAttendance(m);
    })().catch(() => { if (alive && !hasList.current) { setLoadError(true); setUsers([]); setAttendance({}); } });
    return () => { alive = false; };
  }, [loadTry]);

  useEffect(() => {
    if (!socket) return undefined;
    const apply = (devs) => setPresence(Object.fromEntries((devs || []).map((d) => [d.id, { active: !!d.active, idle_seconds: d.idle_seconds, can_control: d.can_control }])));
    // Admins / Managers only; others keep the list's presence. Asked again after the connection comes back,
    // or the board would stop changing after a network drop
    const watch = () => socket.emit('remote_watch', {}, (r) => { if (r?.ok) { livePresence.current = true; apply(r.devices); } });
    watch();
    socket.on('connect', watch);
    const onList = (d) => apply(d?.devices);
    // a message with no person in it is ignored (it used to stop the page with an error)
    const onGone = (d) => { const id = d?.id ?? d?.user_id; if (id == null) return; setPresence((p) => { if (!(id in p)) return p; const n = { ...p }; delete n[id]; return n; }); };
    const onActivity = (u) => {
      if (u?.user_id == null) return;
      setPresence((p) => {
        const was = p[u.user_id] || {};
        if (was.active === !!u.active && was.idle_seconds === u.idle_seconds) return p;   // nothing changed: no redraw
        return { ...p, [u.user_id]: { ...was, active: !!u.active, idle_seconds: u.idle_seconds } };
      });
    };
    socket.on('remote_devices', onList);
    socket.on('remote_device_gone', onGone);
    socket.on('remote_activity_update', onActivity);
    return () => { livePresence.current = false; socket.emit('remote_unwatch'); socket.off('connect', watch); socket.off('remote_devices', onList); socket.off('remote_device_gone', onGone); socket.off('remote_activity_update', onActivity); };
  }, [socket]);

  const lastStudios = useRef([]);
  const rawStudios = useMemo(() => {
    if (!users) return [];
    const buckets = {};
    STUDIOS.forEach((s) => { buckets[s.key] = []; });
    users.filter((u) => [1, 2, 3, 4].includes(parseInt(u.type, 10)) && parseInt(u.status, 10) !== 2)
      .forEach((u) => { buckets[studioOf(u)].push(u); });
    return STUDIOS.map((s) => {
      const list = buckets[s.key];
      const shown = list.slice(0, PER_STUDIO);
      return {
        key: s.key, name: s.name, color: s.palette[0], extra: Math.max(0, list.length - PER_STUDIO),
        workers: shown.map((u, i) => {
          const spot = deskSpot(i);
          const dev = presence[u.id];
          const status = dev ? (dev.active ? 'active' : 'idle') : 'away';
          // attendance: 'Absent' = has not come in today, 'Late' = came late; null until data loads
          const att = attendance ? (attendance[u.id] || 'Absent') : null;
          return {
            id: u.id, userId: u.id, name: u.name || u.username || 'Staff', role: roleOf(u), studio: s.name,
            color: s.palette[i % s.palette.length], status, online: !!dev, can_control: dev?.can_control, att,
            // position relative to the studio centre (Office places the studio)
            x: spot.x, z: spot.z, side: spot.side,
          };
        }),
      };
    }).filter((s) => s.workers.length > 0);
  }, [users, presence, attendance]);
  // Speed: presence updates arrive every few seconds, but mostly change nothing that is drawn (idle seconds…).
  // Keep the same staff list (and the same person objects) unless something drawn changed, so the 3D office is
  // not rebuilt by React each time (that took 100+ ms here, much longer on slower PCs).
  const studios = useMemo(() => {
    const prev = lastStudios.current;
    const prevWorkers = new Map(prev.flatMap((st) => st.workers.map((w) => [w.id, w])));
    const sameObj = (a, b) => { if (!a || !b) return false; const ka = Object.keys(a); if (ka.length !== Object.keys(b).length) return false; return ka.every((k) => a[k] === b[k]); };
    const next = rawStudios.map((st) => {
      const workers = st.workers.map((w) => { const p = prevWorkers.get(w.id); return sameObj(p, w) ? p : w; });
      const old = prev.find((x) => x.key === st.key);
      const sameWorkers = old && old.workers.length === workers.length && old.workers.every((w, i) => w === workers[i]);
      const merged = { ...st, workers };
      return old && sameWorkers && sameObj({ ...old, workers: null }, { ...merged, workers: null }) ? old : merged;
    });
    const unchanged = next.length === prev.length && next.every((st, i) => st === prev[i]);
    if (unchanged) return prev;
    lastStudios.current = next;
    return next;
  }, [rawStudios]);

  const width = Math.max(40, (studios.length + 1) * 16 + 8);
  // the Private Club (a bar and a spa) is drawn only for the Admin and Sub Admins; everyone else never gets it
  const club = useMemo(canSeeClub, []);
  const controlsRef = useRef();
  const batchRoot = useRef(null);
  // speed: fast mode on weak PCs (from the start), when the frame rate keeps dropping, or by the button;
  // no drawing while the app is hidden
  const [lowGfx, setLowGfxState] = useState(startsLight);
  MOTION.calm = lowGfx;              // read by the idle animations every frame
  const [glKey, setGlKey] = useState(0);   // smoothing (antialias) is fixed when the 3D view starts: restart it to change
  // The PerformanceMonitor saw the frame rate keep dropping. Counted only when it is real: the office is on screen
  // and finished loading 15 s ago (a hidden window or the first build is always slow), and only when no choice
  // was made with the button. Remembered for 7 days.
  const readyAt = useRef(0);
  useEffect(() => { if (ready) readyAt.current = Date.now(); }, [ready]);
  const setLowGfx = (v) => {
    if (!v || readQuality() !== 'auto') return;
    if (document.hidden || !document.hasFocus() || !readyAt.current || Date.now() - readyAt.current < 15000) return;
    setLowGfxState(true);
    setAutoNote(true);
    // remembered (7 days) only when it was slow on two separate visits; one slow moment (a video call, a big
    // download) only changes this visit
    try {
      const once = Number(localStorage.getItem(SLOW_ONCE_KEY)), now = Date.now();
      if (once && now - once > 2 * 60000 && now - once < 7 * 86400000) localStorage.setItem(AUTO_LOW_KEY, String(now));
      else localStorage.setItem(SLOW_ONCE_KEY, String(now));
    } catch { /* ignore */ }
  };
  const [autoNote, setAutoNote] = useState(false);     // "switched to fast mode by itself" notice, with Undo
  useEffect(() => { if (!autoNote) return undefined; const t = setTimeout(() => setAutoNote(false), 12000); return () => clearTimeout(t); }, [autoNote]);
  const toggleQuality = () => {
    const next = !lowGfx;
    setAutoNote(false);
    try { localStorage.setItem(QUALITY_KEY, next ? 'light' : 'full'); if (!next) localStorage.removeItem(AUTO_LOW_KEY); } catch { /* ignore */ }
    setLowGfxState(next); setReady(false); setGlKey((k) => k + 1);
  };
  const onSceneReady = useCallback(() => setReady(true), []);
  const [slowBuild, setSlowBuild] = useState(false);
  useEffect(() => {
    if (ready) { setSlowBuild(false); return undefined; }
    const t = setTimeout(() => setSlowBuild(true), 12000);
    return () => clearTimeout(t);
  }, [ready]);
  // graphics reset: a fresh 3D view a moment later (at most 3 times a minute, so a broken driver cannot loop)
  const lostAt = useRef([]), lostTimer = useRef(0);
  const onGlLost = useCallback(() => {
    const now = Date.now();
    lostAt.current = lostAt.current.filter((t) => now - t < 60000).concat(now);
    if (lostAt.current.length > 3) return;
    setReady(false);
    clearTimeout(lostTimer.current);
    lostTimer.current = setTimeout(() => setGlKey((k) => k + 1), 800);
  }, []);
  useEffect(() => () => clearTimeout(lostTimer.current), []);
  const [pageShown, setPageShown] = useState(() => typeof document === 'undefined' || !document.hidden);
  // the app window is behind other windows (not minimised): keep the office live but draw only 8 times a second,
  // so the PC stays free for the work people are doing in other apps
  const [focused, setFocused] = useState(() => typeof document === 'undefined' || document.hasFocus());
  useEffect(() => {
    const on = () => setFocused(document.hasFocus());
    window.addEventListener('focus', on); window.addEventListener('blur', on);
    return () => { window.removeEventListener('focus', on); window.removeEventListener('blur', on); };
  }, []);
  // full speed (60 a second) only while the mouse is over the office; 30 a second when it is elsewhere
  const [hot, setHot] = useState(false);
  const capped = lowGfx || !focused || !hot;
  useEffect(() => {
    const on = () => setPageShown(!document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  // development only: lets a check aim the camera exactly (window.__ws3dView([camX, camY, camZ], [targetX, targetY, targetZ]))
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    window.__ws3dView = (pos, target) => { const c = controlsRef.current; if (!c) return false; c.target.set(...target); c.object.position.set(...pos); c.update(); return true; };    return () => { delete window.__ws3dView; };
  }, []);

  // the open card shows the person as they are now (status changes while it is open), not as they were when clicked
  useEffect(() => { PICKED.set(selected ? Number(selected.id) : null); }, [selected]);
  useEffect(() => () => PICKED.set(null), []);
  const selectedLive = useMemo(() => {
    if (!selected) return null;
    for (const st of studios) { const w = st.workers.find((x) => x.id === selected.id); if (w) return w; }
    return selected;
  }, [selected, studios]);

  const lastCounts = useRef(null);
  // the counts cover all staff, also those past the 28 desks a department shows ("+N" on its sign)
  const counts = useMemo(() => {
    let active = 0, idle = 0, off = 0, inToday = 0, late = 0, absent = 0;
    (users || []).filter((u) => [1, 2, 3, 4].includes(parseInt(u.type, 10)) && parseInt(u.status, 10) !== 2).forEach((u) => {
      const dev = presence[u.id];
      if (dev?.active) active++; else if (dev) idle++; else off++;
      if (!attendance) return;
      const att = attendance[u.id] || 'Absent';
      if (att === 'Absent') absent++; else if (att === 'Late') late++; else inToday++;
    });
    const next = { active, idle, off, inToday, late, absent }, prev = lastCounts.current;
    // the same object while the numbers stay the same, or the whole 3D office would redraw on every status update
    if (prev && Object.keys(next).every((k) => next[k] === prev[k])) return prev;
    lastCounts.current = next;
    return next;
  }, [users, presence, attendance]);

  // the zoom buttons grey out at the closest / furthest distance (checked when the view moves, saved only on change)
  const [zoomEnd, setZoomEnd] = useState('');
  useEffect(() => {
    const c = controlsRef.current; if (!c) return undefined;
    const on = () => {
      const d = c.object.position.distanceTo(c.target);
      const end = d <= c.minDistance + 0.5 ? 'in' : d >= c.maxDistance - 0.5 ? 'out' : '';
      setZoomEnd((e) => (e === end ? e : end));
    };
    c.addEventListener('change', on);
    return () => c.removeEventListener('change', on);
  }, [glKey, ready]);
  // + / − glide in about a quarter of a second, within the allowed distance
  const zoomAnim = useRef(0), zoomTo = useRef(null);   // zoomTo: where a glide still running will end
  const zoom = (factor) => {
    const c = controlsRef.current; if (!c) return;
    c.dispatchEvent({ type: 'start' });          // counts as moving the view: a window resize keeps this zoom
    const t = c.target.clone(), cam = c.object;
    const dir = cam.position.clone().sub(t);
    const d0 = dir.length(), d1 = THREE.MathUtils.clamp((zoomTo.current ?? d0) * factor, c.minDistance, c.maxDistance);
    zoomTo.current = d1;                          // quick clicks add up
    dir.normalize();
    cancelAnimationFrame(zoomAnim.current);
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / 240), e = 1 - (1 - k) ** 3;
      cam.position.copy(t).addScaledVector(dir, d0 + (d1 - d0) * e);
      c.update();
      if (k < 1) zoomAnim.current = requestAnimationFrame(step); else zoomTo.current = null;
    };
    zoomAnim.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(zoomAnim.current), []);
  // double-click a spot: the view glides there and moves in a bit closer (same angle)
  const lookAt = (point) => {
    const c = controlsRef.current; if (!c || !point) return;
    c.dispatchEvent({ type: 'start' });
    const cam = c.object, t0 = c.target.clone(), p0 = cam.position.clone();
    const off = p0.clone().sub(t0);
    const len = THREE.MathUtils.clamp(off.length() * 0.6, c.minDistance, c.maxDistance);
    const t1 = new THREE.Vector3(point.x, Math.max(0, Math.min(point.y, 3)), point.z), p1 = t1.clone().add(off.setLength(len));
    cancelAnimationFrame(zoomAnim.current); zoomTo.current = null;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / 420), e = 1 - (1 - k) ** 3;
      c.target.lerpVectors(t0, t1, e); cam.position.lerpVectors(p0, p1, e); c.update();
      if (k < 1) zoomAnim.current = requestAnimationFrame(step);
    };
    zoomAnim.current = requestAnimationFrame(step);
  };
  // a soft glow in the page colour behind the title and logo, so they stay readable over a busy close-up
  const halo = dark ? '0 0 3px #1c2331, 0 0 8px #1c2331, 0 0 14px #1c2331' : '0 0 3px #eef2f8, 0 0 8px #eef2f8, 0 0 14px #eef2f8';
  const [fitKey, setFitKey] = useState(0);
  const recenter = () => setFitKey((k) => k + 1);   // CameraFit shows the whole office again
  // keys: Esc closes a person's card, + / − zoom, 0 shows the whole office (not while typing in a box)
  const keyActs = useRef(null);
  keyActs.current = {
    zoom, recenter, close: () => { setSelected(null); setAutoNote(false); },
    // arrow keys slide the view across the office, along the ground as seen on screen
    pan: (key) => {
      const c = controlsRef.current; if (!c) return;
      cancelAnimationFrame(zoomAnim.current); zoomTo.current = null;      // stop a zoom glide still running
      c.dispatchEvent({ type: 'start' });
      const cam = c.object, fwd = c.target.clone().sub(cam.position); fwd.y = 0; fwd.normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const step = Math.max(2, cam.position.distanceTo(c.target) * 0.08);
      const d = key === 'ArrowUp' ? fwd.multiplyScalar(step) : key === 'ArrowDown' ? fwd.multiplyScalar(-step) : key === 'ArrowLeft' ? right.multiplyScalar(-step) : right.multiplyScalar(step);
      c.target.add(d); cam.position.add(d); c.update();
    },
  };
  const regionRef = useRef(null);
  useEffect(() => {
    const on = (e) => {
      const el = e.target;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) return;
      // a pop-up or menu of the app is open over the page (or focus is in one): its keys are its own
      const open = [...document.querySelectorAll('[aria-modal="true"], [role="dialog"], [role="menu"], [role="listbox"]')]
        .some((d) => !regionRef.current?.contains(d) && d.getClientRects().length > 0);
      if (open) return;
      if (el instanceof Element && el !== document.body && regionRef.current && !regionRef.current.contains(el) && el.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      const a = keyActs.current;
      if (e.key === 'Escape') a.close();
      else if (e.key === '+' || e.key === '=') a.zoom(0.82);
      else if (e.key === '-' || e.key === '_') a.zoom(1.22);
      else if (e.key === '0') a.recenter();
      else if (e.key.startsWith('Arrow')) { e.preventDefault(); a.pan(e.key); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  return (
    <div ref={regionRef} role="region" aria-label="3D Workspace: the office with everyone's desk and status" onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)} style={{ position: 'relative', containerType: 'inline-size', containerName: 'ws3d', width: '100%', height: '100%', minHeight: 540, background: dark ? '#1c2331' : '#eef2f8', borderRadius: 14, overflow: 'hidden', userSelect: 'none', WebkitUserSelect: 'none' }}>
      <div className="ws3d-title" style={{ position: 'absolute', top: 15, left: 16, zIndex: 20, font: '600 15px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif', color: dark ? '#fff' : '#1b2130', textShadow: halo }}>
        3D Workspace
      </div>

      {/* brand logo, centred at the top like the reference; hidden when the view is too narrow to fit it beside the title */}
      <style>{'@container ws3d (max-width: 620px){.ws3d-logo{display:none!important}}@container ws3d (max-width: 480px){.ws3d-title{display:none}.ws3d-counts{top:12px!important}}'
        + '.ws3d-btn{transition:background .15s,border-color .15s,transform .1s}.ws3d-btn:hover:not(:disabled){border-color:#7F77DD!important;filter:brightness(1.04)}'
        + '.ws3d-btn:active:not(:disabled){transform:scale(.96)}.ws3d-btn:focus-visible{outline:2px solid #7F77DD;outline-offset:2px}'}</style>
      <div className="ws3d-logo" style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 20, display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'none' }}>
        <div style={{ width: 30, height: 30, borderRadius: 9, background: 'linear-gradient(145deg,#8f87e6,#6f66d6)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(127,119,221,.4)' }}>
          <Bot size={19} color="#fff" />
        </div>
        <span style={{ font: '800 19px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif', letterSpacing: '.02em', color: dark ? '#cdd4ff' : '#5b53c6', textShadow: halo }}>
          Genius<span style={{ color: dark ? '#fff' : '#2a2f6b' }}>Bridge</span>Tech
        </span>
      </div>

      {/* live "right now" counts, then today's attendance; they wrap on a narrow view instead of running under the buttons */}
      {studios.length > 0 && (
        <div className="ws3d-counts" style={{ position: 'absolute', top: 44, left: 16, right: 64, zIndex: 20, display: 'flex', flexDirection: 'column', gap: 8, pointerEvents: 'none' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <CountChip dark={dark} n={counts.active} label="Working" color="#1D9E75" tip="PC in use right now" />
            <CountChip dark={dark} n={counts.idle} label="Away" color="#EF9F27" tip="PC on, but no one using it for a while" />
            <CountChip dark={dark} n={counts.off} label="Offline" color="#9aa0ac" tip="PC off or GBT Office closed" />
          </div>
          {attendance && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <CountChip dark={dark} n={counts.inToday} label="In today" color="#2d9cdb" tip="Checked in on time today" />
              <CountChip dark={dark} n={counts.late} label="Late" color="#e08a2b" tip="Checked in late today" />
              <CountChip dark={dark} n={counts.absent} label="Not in" color="#d14b4b" tip="Not checked in today" />
            </div>
          )}
        </div>
      )}

      {/* live event pop-ups (new attendance / sales entries), synced from office data */}
      <style>{'@keyframes ws3dPop{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}@keyframes ws3dCard{from{opacity:0;transform:translate(-50%,-8px)}to{opacity:1;transform:translate(-50%,0)}}'
        + '@media (prefers-reduced-motion: reduce){.ws3d-btn{transition:none}[role=dialog],[role=status]{animation:none!important}}'}</style>
      <div style={{ position: 'absolute', bottom: autoNote ? 72 : 16, right: 16, zIndex: 30, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end', pointerEvents: 'none', maxWidth: 'calc(100% - 32px)' }}>
        {feed.map((f) => (
          <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 14, background: dark ? 'rgba(27,31,42,.95)' : 'rgba(255,255,255,.97)', boxShadow: '0 10px 28px rgba(10,15,30,.24)', borderLeft: `4px solid ${f.color}`, minWidth: 210, maxWidth: 300, animation: 'ws3dPop .3s ease-out' }}>
            <span style={{ fontSize: 20, lineHeight: 1 }}>{f.icon}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.01em', color: f.color }}>{f.title}</div>
              <div style={{ fontSize: 12.5, fontWeight: 500, color: dark ? '#eef1f6' : '#1b2130', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.body}</div>
            </div>
          </div>
        ))}
      </div>

      {/* controls: zoom + recenter + light/dark */}
      <div style={{ position: 'absolute', top: 12, right: 14, zIndex: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button className="ws3d-btn" onClick={(e) => themeCtx && themeCtx.toggleTheme && themeCtx.toggleTheme(e)} title={dark ? 'Switch to light theme' : 'Switch to dark theme'} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} style={{ ...iconBtn(dark), width: 36, height: 36 }}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
        <button className="ws3d-btn" onClick={() => zoom(0.82)} disabled={zoomEnd === 'in'} title={zoomEnd === 'in' ? 'As close as it goes' : 'Zoom in (+)'} aria-label="Zoom in" style={{ ...iconBtn(dark), width: 36, height: 36, fontSize: 18, fontWeight: 600, opacity: zoomEnd === 'in' ? 0.45 : 1 }}>+</button>
        <button className="ws3d-btn" onClick={() => zoom(1.22)} disabled={zoomEnd === 'out'} title={zoomEnd === 'out' ? 'As far as it goes' : 'Zoom out (−)'} aria-label="Zoom out" style={{ ...iconBtn(dark), width: 36, height: 36, fontSize: 18, fontWeight: 600, opacity: zoomEnd === 'out' ? 0.45 : 1 }}>−</button>
        <button className="ws3d-btn" onClick={recenter} title="Show the whole office (0). Arrow keys move the view; double-click a spot to look closer" aria-label="Recenter" style={{ ...iconBtn(dark), width: 36, height: 36 }}><Crosshair size={16} /></button>
        <button className="ws3d-btn" onClick={toggleQuality} aria-pressed={lowGfx} aria-label={lowGfx ? 'Fast mode is on: switch to full quality' : 'Switch to fast mode (for slow PCs)'}
          title={lowGfx ? 'Fast mode is on (fewer effects, smoother on slow PCs). Click for full quality' : 'Full quality. Click for fast mode (smoother on slow PCs)'}
          style={{ ...iconBtn(dark), width: 36, height: 36, ...(lowGfx ? { background: '#5b53c6', color: '#fff', border: '1px solid #5b53c6' } : {}) }}>
          {lowGfx ? <Zap size={16} /> : <Sparkles size={16} />}
        </button>
      </div>

      {autoNote && (
        <div role="status" style={{ position: 'absolute', left: '50%', bottom: 16, transform: 'translateX(-50%)', zIndex: 31, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px 10px 14px', borderRadius: 14, background: dark ? 'rgba(27,31,42,.96)' : 'rgba(255,255,255,.98)', color: dark ? '#eef1f6' : '#1b2130', boxShadow: '0 10px 28px rgba(10,15,30,.24)', fontSize: 13, fontWeight: 500, maxWidth: '92%', animation: 'ws3dPop .3s ease-out' }}>
          <Zap size={16} color="#5b53c6" style={{ flexShrink: 0 }} />
          <span>The 3D view was slow, so fast mode is on.</span>
          <button className="ws3d-btn" onClick={toggleQuality} style={{ height: 30, padding: '0 12px', borderRadius: 8, border: 'none', background: '#5b53c6', color: '#fff', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>Undo</button>
          <button className="ws3d-btn" onClick={() => setAutoNote(false)} title="Keep fast mode" aria-label="Keep fast mode and close" style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'transparent', color: 'inherit', opacity: .6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><X size={15} /></button>
        </div>
      )}

      {users && studios.length === 0 && (
        <div role="status" style={{ position: 'absolute', inset: 0, zIndex: 15, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center', color: dark ? '#cfd3dc' : '#5b6170', font: '500 15px ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif' }}>
          {loadError ? 'Could not load the office. Check the internet connection.' : 'No staff to show yet.'}
          {loadError && <button className="ws3d-btn" onClick={() => { setUsers(null); setLoadTry((k) => k + 1); }} style={{ height: 36, padding: '0 16px', borderRadius: 10, border: 'none', background: '#5b53c6', color: '#fff', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>Try again</button>}
        </div>
      )}
      {!ready && (
        <div role="status" aria-live="polite" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', justifyContent: 'center', color: dark ? '#cfd3dc' : '#5b6170', font: '500 15px ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif', pointerEvents: 'none' }}>
          <Loader2 size={26} className="animate-spin" /> Building the 3D office…
          {slowBuild && <span style={{ fontSize: 13, opacity: .75, maxWidth: 320, textAlign: 'center', lineHeight: 1.45 }}>Still working on it. The first time takes longer on slower PCs.</span>}
        </div>
      )}

      <SceneGuard key={'g' + glKey} dark={dark} onRetry={() => { setReady(false); setGlKey((k) => k + 1); }}>
      <Canvas key={glKey} shadows={!lowGfx} dpr={lowGfx ? 1 : [1, 1.25]} frameloop={!pageShown ? 'never' : capped ? 'demand' : 'always'} gl={{ powerPreference: lowGfx ? 'default' : 'high-performance', antialias: !lowGfx, stencil: false }} camera={{ position: [club ? 0 : -8, 42, 70], fov: 33, near: 2, far: 260 }} onPointerMissed={() => setSelected(null)}>
        {/* slower PCs: when the frame rate keeps dropping, switch to fast mode (no shadows, normal sharpness) */}
        {/* judged only while drawing at full speed (60 a second): at 30 or 8 a second it would look "slow" */}
        {!capped && <PerformanceMonitor flipflops={2} onDecline={() => setLowGfx(true)} onFallback={() => setLowGfx(true)} />}
        {/* 30 a second; in fast mode 15 while the mouse is elsewhere (the cars and clocks still move, at half the work
            for a slow PC; dragging, zooming and Recenter ask for their own frames); 8 when the window is behind others */}
        <FrameCap on={capped && pageShown} fps={!focused ? 8 : lowGfx && !hot ? 15 : 30} />
        <ShadowTrim />
        {!lowGfx && <ShadowEvery />}
        <color attach="background" args={[dark ? '#1c2331' : '#eef2f8']} />
        <hemisphereLight args={[0xffffff, 0xb6c0cf, dark ? 0.55 : 0.75]} />
        <ambientLight intensity={(dark ? 0.32 : 0.42) + (lowGfx ? (dark ? 0.24 : 0.12) : 0)} />{/* fast mode has no lamps: a little more general light, more at night */}
        <directionalLight color={dark ? '#cfe0ff' : '#fff4e2'} position={[16, 26, 14]} intensity={dark ? 1.05 : 1.25} castShadow={!lowGfx} shadow-mapSize={[1024, 1024]}>
          <orthographicCamera attach="shadow-camera" args={[-width / 2 - 2 - (club ? 16 : 0), width / 2 + 2 + (club ? 16 : 0), 18, -18, 1, 80]} />
        </directionalLight>
        <directionalLight position={[-10, 12, -6]} intensity={0.3} />
        <Suspense fallback={null}>
          <SceneReady onReady={onSceneReady} onLost={onGlLost} />
          <group ref={batchRoot} onDoubleClick={(e) => { e.stopPropagation(); lookAt(e.point); }}>{studios.length > 0 && <Office dark={dark} studios={studios} onSelect={setSelected} stats={counts} club={club} />}</group>
          <AutoBatch target={batchRoot} dark={dark} />
          {lowGfx && <TinyText />}
        </Suspense>
        <CameraFit xMin={-width / 2 - 1} xMax={width / 2 + (club ? 16 : 0) + 1} fitKey={fitKey} />
        <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.08} target={[club ? 8 : 0, 1, 0]} maxPolarAngle={Math.PI / 2.4} minDistance={14} maxDistance={150} />
      </Canvas>
      </SceneGuard>

      {selectedLive && <WorkerCard key={selectedLive.id} worker={selectedLive} dark={dark} onClose={() => setSelected(null)} />}
    </div>
  );
}
