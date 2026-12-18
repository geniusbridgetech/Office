import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, ChefHat, QrCode, UserCog, Plus, Pencil, Trash2, Printer, RefreshCw, Copy, ExternalLink } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, iconBtn, mainBtn, Modal, Loading } from '../ui';
import { qrMatrix, qrPath } from '../../IdCards/qr';

/**
 * The outlet's own setup, under Outlet (Admins and Managers):
 *   Payment methods   the ways guests pay; add your own (Paytm, a second UPI…), switch one off
 *   Kitchen stations  Tandoor, Bar…; each menu category sends its dishes to one, and each station gets its own KOT
 *   QR menu           guests scan a table's code, see the menu and order; staff accept it under QR orders
 *   Captains          staff who take orders on the floor but cannot bill or see the money
 */
export default function Setup({ data, call }) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
      <PaymentMethods data={data} call={call} />
      <Stations data={data} call={call} />
      <QrMenu data={data} call={call} />
      <Captains call={call} />
    </div>
  );
}

const Card = ({ icon: Icon, title, text, action, children }) => (
  <section className={`${softCard} p-5 space-y-3`} aria-label={title}>
    <div className="flex items-start gap-3">
      <span className="w-9 h-9 rounded-xl bg-brand-800/10 text-brand-800 dark:text-fuchsia-200 flex items-center justify-center shrink-0"><Icon size={18} aria-hidden="true" /></span>
      <div className="flex-1 min-w-0"><h2 className="text-[16px] font-black">{title}</h2><p className="text-[13px] text-slate-500">{text}</p></div>
      {action}
    </div>
    {children}
  </section>
);

function PaymentMethods({ data, call }) {
  const [edit, setEdit] = useState(null);
  const list = data.payments || [];
  return (
    <Card icon={CreditCard} title="Payment methods" text="The buttons on the bill. Old bills keep the name they were paid with."
      action={<button type="button" className={quietBtn} onClick={() => setEdit({ name: '', active: true })}><Plus size={14} /> Add</button>}>
      <ul className="divide-y divide-slate-100 dark:divide-white/10">
        {list.map((p) => (
          <li key={p.id} className="py-2 flex items-center gap-2">
            <span className={`flex-1 text-[14px] font-bold ${Number(p.active) ? '' : 'text-slate-400 line-through'}`}>{p.name}</span>
            <label className="inline-flex items-center gap-1.5 text-[12px] font-bold cursor-pointer">
              <input type="checkbox" checked={!!Number(p.active)} onChange={() => call('saveRestaurantPaymentMethod', { ...p, active: !Number(p.active) }, { quiet: true })} className="w-4 h-4 accent-brand-800" /> On
            </label>
            <button type="button" className={iconBtn} aria-label={`Rename ${p.name}`} onClick={() => setEdit({ ...p, active: !!Number(p.active) })}><Pencil size={14} /></button>
          </li>
        ))}
      </ul>
      {edit && (
        <Modal title={edit.id ? `Rename ${edit.name}` : 'Add a payment method'} onClose={() => setEdit(null)} onSubmit={async () => { if (await call('saveRestaurantPaymentMethod', edit)) setEdit(null); }}>
          <div><label htmlFor="pm-name" className={label}>Name on the bill</label><input id="pm-name" autoFocus required maxLength={30} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Paytm, EazyDiner, Bank transfer…" className={field} /></div>
        </Modal>
      )}
    </Card>
  );
}

function Stations({ data, call }) {
  const [edit, setEdit] = useState(null);
  const stations = data.stations || [];
  const cats = data.categories || [];
  const open = (st) => setEdit({ id: st?.id, name: st?.name || '', categories: cats.filter((c) => st && Number(c.station_id) === st.id).map((c) => c.id) });
  return (
    <Card icon={ChefHat} title="Kitchen stations" text="Each station sees only its own dishes on the Kitchen screen and gets its own KOT slip. Dishes of a category with no station go to every station."
      action={<button type="button" className={quietBtn} onClick={() => open(null)}><Plus size={14} /> Add</button>}>
      {!stations.length ? <p className="text-[13px] text-slate-500">No stations: one kitchen makes everything.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-white/10">
          {stations.map((st) => {
            const mine = cats.filter((c) => Number(c.station_id) === st.id);
            return (
              <li key={st.id} className="py-2 flex items-center gap-2">
                <div className="flex-1 min-w-0"><p className="text-[14px] font-bold">{st.name}</p><p className="text-[12px] text-slate-500 truncate">{mine.length ? mine.map((c) => c.name).join(', ') : 'No categories yet'}</p></div>
                <button type="button" className={iconBtn} aria-label={`Edit ${st.name}`} onClick={() => open(st)}><Pencil size={14} /></button>
                <button type="button" className={iconBtn} aria-label={`Remove ${st.name}`} onClick={() => { if (window.confirm(`Remove the station ${st.name}? Its categories go to every station.`)) call('deleteRestaurantStation', { id: st.id }); }}><Trash2 size={14} /></button>
              </li>
            );
          })}
        </ul>
      )}
      {edit && (
        <Modal title={edit.id ? edit.name : 'Add a kitchen station'} onClose={() => setEdit(null)} onSubmit={async () => { if (await call('saveRestaurantStation', edit)) setEdit(null); }}>
          <div><label htmlFor="ks-name" className={label}>Name</label><input id="ks-name" autoFocus required maxLength={40} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Tandoor, Chinese, Bar…" className={field} /></div>
          <fieldset><legend className={label}>Categories it makes</legend>
            {!cats.length ? <p className="text-[13px] text-slate-500">Add menu categories under Products first.</p> : (
              <div className="grid grid-cols-2 gap-1.5">
                {cats.map((c) => {
                  const other = c.station_id && Number(c.station_id) !== edit.id ? stations.find((st) => st.id === Number(c.station_id)) : null;
                  return (
                    <label key={c.id} className="inline-flex items-center gap-2 text-[13px] font-bold cursor-pointer">
                      <input type="checkbox" checked={edit.categories.includes(c.id)} onChange={(e) => setEdit({ ...edit, categories: e.target.checked ? [...edit.categories, c.id] : edit.categories.filter((x) => x !== c.id) })} className="w-4 h-4 accent-brand-800" />
                      {c.name}{other && <span className="font-normal text-slate-400">({other.name})</span>}
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>
        </Modal>
      )}
    </Card>
  );
}

/** Where a QR code sends the guest: the live site (or this one when it is served over https). */
const LIVE_SITE = 'https://office.geniusbridgetech.com';
const siteBase = () => (window.location.protocol === 'https:' ? `${window.location.origin}${window.location.pathname}`.replace(/\/+$/, '') : LIVE_SITE);
export const menuLink = (me, key, tableId) => `${siteBase()}/#/Menu/${me.workspace}.${key}${tableId ? `?t=${tableId}` : ''}`;

export function QrSvg({ value, size = 160 }) {
  const m = qrMatrix(value);
  if (!m) return null;
  const n = m.length + 4;
  return (
    <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} shapeRendering="crispEdges" role="img" aria-label="QR code" style={{ background: '#fff', display: 'block' }}>
      <path d={qrPath(m, 2)} fill="#111" />
    </svg>
  );
}

function QrMenu({ data, call }) {
  const s = data.settings || {};
  const on = !!Number(s.qr_on);
  const takeaway = s.qr_takeaway === undefined ? true : !!Number(s.qr_takeaway);
  const tables = (data.tables || []).filter((t) => t.active);
  const save = (patch) => call('saveRestaurantQr', { on, takeaway, ...patch });
  const codes = s.qr_key ? [...tables.map((t) => [`Table ${t.name}`, menuLink(data.me, s.qr_key, t.id)]), ...(takeaway ? [['Order to pick up', menuLink(data.me, s.qr_key)]] : [])] : [];
  const printCodes = () => {
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const cards = codes.map(([name, url]) => {
      const m = qrMatrix(url); const n = m.length + 4;
      return `<div class="card"><p class="o">${esc(s.name || 'Menu')}</p><svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${qrPath(m, 2)}" fill="#111"/></svg><p class="t">${esc(name)}</p><p class="h">Scan to see the menu and order</p></div>`;
    }).join('');
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>QR codes</title><style>
      @page{size:A4;margin:10mm}body{font-family:system-ui,sans-serif;margin:0}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm}
      .card{border:1px dashed #999;border-radius:4mm;padding:5mm;text-align:center;break-inside:avoid}.card svg{width:48mm;height:48mm}
      .o{font-weight:800;font-size:14px;margin:0 0 2mm}.t{font-weight:900;font-size:20px;margin:2mm 0 0}.h{font-size:11px;color:#444;margin:1mm 0 0}
      </style></head><body><div class="grid">${cards}</div><script>setTimeout(()=>print(),300)</script></body></html>`);
    w.document.close();
  };
  return (
    <Card icon={QrCode} title="QR menu" text="Guests scan the code on their table, see the menu and order from their phone. Orders wait under QR orders until someone accepts them.">
      <div className="flex flex-wrap gap-4">
        <label className="inline-flex items-center gap-2 text-[14px] font-bold cursor-pointer"><input type="checkbox" checked={on} onChange={() => save({ on: !on })} className="w-4 h-4 accent-brand-800" /> Take orders from the QR menu</label>
        <label className="inline-flex items-center gap-2 text-[14px] font-bold cursor-pointer"><input type="checkbox" checked={takeaway} disabled={!on} onChange={() => save({ takeaway: !takeaway })} className="w-4 h-4 accent-brand-800" /> Also a code for pick-up orders</label>
      </div>
      {on && s.qr_key && (<>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={mainBtn} disabled={!codes.length} onClick={printCodes}><Printer size={15} /> Print all codes ({codes.length})</button>
          <button type="button" className={quietBtn} onClick={() => { if (window.confirm('Make new codes? Every printed code stops working and you need to print them again.')) save({ new_link: true }); }}><RefreshCw size={14} /> New codes</button>
        </div>
        {!tables.length && <p className="text-[13px] text-slate-500">Add tables under Tables to get a code for each.</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 max-h-[420px] overflow-y-auto">
          {codes.map(([name, url]) => (
            <div key={url} className="rounded-xl border border-slate-200 dark:border-white/10 p-2 flex flex-col items-center gap-1.5">
              <QrSvg value={url} size={118} />
              <p className="text-[13px] font-black text-center">{name}</p>
              <div className="flex gap-1">
                <button type="button" className={iconBtn} title="Copy link" aria-label={`Copy the link for ${name}`} onClick={() => navigator.clipboard?.writeText(url)}><Copy size={14} /></button>
                <a className={iconBtn} href={url} target="_blank" rel="noreferrer" title="Open" aria-label={`Open the menu for ${name}`}><ExternalLink size={14} /></a>
              </div>
            </div>
          ))}
        </div>
      </>)}
    </Card>
  );
}

function Captains({ call }) {
  const [rows, setRows] = useState(null);
  const load = useCallback(async () => { const r = await call('getRestaurantStaff', {}, { quiet: true, noReload: true }); setRows(r ? r.data : []); }, [call]);
  useEffect(() => { load(); }, [load]);
  return (
    <Card icon={UserCog} title="Captains" text="A captain takes orders on the floor (Billing, Tables, Kitchen, QR orders) on their own login, but cannot bill, cancel or see sales. Add staff logins under Users first.">
      {!rows ? <Loading /> : !rows.length ? <p className="text-[13px] text-slate-500">No staff logins yet. Add them under Users (as Staff), then mark them here.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-white/10 max-h-[360px] overflow-y-auto">
          {rows.map((u) => (
            <li key={u.id} className="py-2 flex items-center gap-2">
              <div className="flex-1 min-w-0"><p className="text-[14px] font-bold truncate">{u.name}</p><p className="text-[12px] text-slate-500">{u.username}</p></div>
              <label className="inline-flex items-center gap-1.5 text-[13px] font-bold cursor-pointer">
                <input type="checkbox" checked={u.captain} onChange={async () => { if (await call('setRestaurantCaptain', { user_id: u.id, on: !u.captain }, { noReload: true })) load(); }} className="w-4 h-4 accent-brand-800" /> Captain
              </label>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
