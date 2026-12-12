import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Loader2, Search, Plus, Minus, ShoppingBag, X, CheckCircle2, ChefHat, BellRing, UtensilsCrossed, Star } from 'lucide-react';
import appConfig from '../../../config/appConfig';

/**
 * The QR menu on a guest's phone (no login): /Menu/<workspace>.<key>?t=<table>.
 * The guest picks dishes (and sizes), adds a note and sends the order; the staff accept it under QR orders.
 * After sending, the page follows the order: waiting → accepted (cooking, ready) or rejected.
 * Built for a phone: large tap targets, the cart as a bar at the bottom.
 */
const base = () => String(appConfig.API_BASE_URL || '').replace(/\/$/, '');
const call = (endpoint, data) => fetch(`${base()}/${endpoint}`, { method: 'POST', headers: { EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
  .then((r) => r.json()).catch(() => ({ error: 'True', message: 'Cannot reach the restaurant. Check your internet and try again.' }));
const rupees = (n) => `₹${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const btn = 'h-11 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer';
const input = 'w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-[15px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/40';

const Veg = ({ veg }) => (
  <span className={`w-3.5 h-3.5 rounded-[3px] border-2 flex items-center justify-center shrink-0 ${veg ? 'border-emerald-600' : 'border-rose-700'}`} aria-label={veg ? 'Veg' : 'Non-veg'}>
    <span className={`w-1.5 h-1.5 rounded-full ${veg ? 'bg-emerald-600' : 'bg-rose-700'}`} />
  </span>
);

export default function QrMenu() {
  const { pathname, search } = useLocation();
  const token = pathname.replace(/^\/Menu\//, '');
  const table = new URLSearchParams(search).get('t') || '';
  const sentKey = `qr.sent.${token}.${table}`;
  const [state, setState] = useState({ loading: true });
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [cart, setCart] = useState([]); // [{ key, menu_id, variant, name, price, qty }]
  const [sizeOf, setSizeOf] = useState(null);
  const [checkout, setCheckout] = useState(false);
  const [guest, setGuest] = useState({ customer_name: '', customer_phone: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(() => { try { return JSON.parse(sessionStorage.getItem(sentKey) || 'null'); } catch { return null; } });
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let alive = true;
    call('publicRestaurantMenu', { token, table }).then((r) => { if (alive) setState(r?.error === 'False' ? { data: r.data } : { error: r?.message || 'This menu is not available.' }); });
    return () => { alive = false; };
  }, [token, table]);

  // follow a sent order until it is ready (or rejected)
  useEffect(() => {
    if (!sent) return undefined;
    let alive = true;
    const check = () => call('publicRestaurantOrderStatus', { token, key: sent.key }).then((r) => { if (alive && r?.error === 'False') setStatus(r.data); });
    check();
    const t = setInterval(check, 8000);
    return () => { alive = false; clearInterval(t); };
  }, [sent, token]);

  const d = state.data;
  const menu = useMemo(() => d?.menu || [], [d]);
  const cats = useMemo(() => (d ? d.categories.filter((c) => menu.some((m) => m.category === c)) : []), [d, menu]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return menu.filter((m) => (s ? m.name.toLowerCase().includes(s) : !cat || m.category === cat));
  }, [menu, q, cat]);
  const count = cart.reduce((s, x) => s + x.qty, 0);
  const total = cart.reduce((s, x) => s + x.qty * x.price, 0);
  const add = (m, n = 1, v = null) => setCart((c) => {
    const key = v ? `${m.id}:${v.name}` : `${m.id}`;
    const i = c.findIndex((x) => x.key === key);
    if (i < 0) return n > 0 ? [...c, { key, menu_id: m.id, variant: v?.name || null, name: v ? `${m.name} (${v.name})` : m.name, price: Number(v ? v.price : m.price), qty: n }] : c;
    const qty = Math.min(20, c[i].qty + n);
    return qty > 0 ? c.map((x, j) => (j === i ? { ...x, qty } : x)) : c.filter((_, j) => j !== i);
  });
  const qtyOf = (m) => cart.filter((x) => x.menu_id === m.id).reduce((s, x) => s + x.qty, 0);

  const send = async () => {
    setError('');
    if (!table && (!guest.customer_name.trim() || guest.customer_phone.replace(/\D/g, '').length < 10)) { setError('Enter your name and 10-digit mobile number.'); return; }
    setBusy(true);
    const r = await call('publicRestaurantOrder', { token, table, ...guest, items: cart.map((x) => ({ menu_id: x.menu_id, variant: x.variant, qty: x.qty })) });
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Could not send your order.'); return; }
    const s = { key: r.data.key, items: cart, total: r.data.total, at: Date.now() };
    try { sessionStorage.setItem(sentKey, JSON.stringify(s)); } catch { /* storage blocked */ }
    setSent(s); setStatus(null); setCart([]); setCheckout(false);
  };
  const orderMore = () => { try { sessionStorage.removeItem(sentKey); } catch { /* storage blocked */ } setSent(null); setStatus(null); };

  if (state.loading) return <Page><p className="mt-20 flex items-center justify-center gap-2 text-slate-500"><Loader2 size={18} className="animate-spin" /> Opening the menu…</p></Page>;
  if (state.error) return <Page><div role="alert" className="mt-16 mx-4 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center"><UtensilsCrossed size={30} className="mx-auto text-rose-600" aria-hidden="true" /><p className="mt-2 text-[16px] font-bold text-rose-700">{state.error}</p></div></Page>;

  const header = (
    <header className="px-4 pt-5 pb-3 bg-white border-b border-slate-200">
      <h1 className="text-[22px] font-black leading-tight">{d.outlet.name}</h1>
      <p className="text-[13px] text-slate-500">{d.table ? `Table ${d.table.name}` : 'Order to pick up'}{d.outlet.phone ? ` · ${d.outlet.phone}` : ''}</p>
    </header>
  );

  if (sent) {
    const st = status?.status;
    const steps = [['Sent', true], ['Accepted', st === 'accepted'], ['Cooking', ['cooking', 'ready', 'served'].includes(status?.kitchen)], ['Ready', ['ready', 'served'].includes(status?.kitchen)]];
    return (
      <Page>{header}
        <main className="p-4 space-y-4">
          {st === 'rejected' ? (
            <div role="alert" className="rounded-2xl bg-rose-50 border border-rose-200 p-5 text-center">
              <p className="text-[18px] font-black text-rose-700">The restaurant could not take this order</p>
              {status.reason && <p className="mt-1 text-[14px] text-slate-700">{status.reason}</p>}
              <p className="mt-2 text-[14px] text-slate-600">Please ask the staff.</p>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-slate-200 p-5 text-center">
              {['ready', 'served'].includes(status?.kitchen) ? <BellRing size={36} className="mx-auto text-emerald-600" aria-hidden="true" />
                : st === 'accepted' ? <ChefHat size={36} className="mx-auto text-orange-600" aria-hidden="true" /> : <CheckCircle2 size={36} className="mx-auto text-orange-600" aria-hidden="true" />}
              <p className="mt-2 text-[19px] font-black" aria-live="polite">{['ready', 'served'].includes(status?.kitchen) ? (d.table ? 'Your food is ready' : 'Your order is ready to pick up') : st === 'accepted' ? 'The kitchen has your order' : 'Order sent. Waiting for the staff to accept it…'}</p>
              {status?.token && <p className="mt-1 text-[15px]">Your token: <b className="text-[22px]">{status.token}</b></p>}
              <ol className="mt-4 grid grid-cols-4 gap-1 text-[12px] font-bold">
                {steps.map(([t, on]) => <li key={t} className={`py-2 rounded-lg ${on ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-500'}`}>{t}</li>)}
              </ol>
            </div>
          )}
          <section className="rounded-2xl bg-white border border-slate-200 p-4" aria-label="Your order">
            <ul className="divide-y divide-slate-100 text-[15px]">{sent.items.map((x) => <li key={x.key} className="py-2 flex"><span className="flex-1">{x.qty} × {x.name}</span><span className="font-bold">{rupees(x.qty * x.price)}</span></li>)}</ul>
            <p className="pt-2 flex text-[16px] font-black"><span>Total</span><span className="ml-auto">{rupees(sent.total)}</span></p>
            <p className="text-[12px] text-slate-500">Taxes, if any, are added on the bill.</p>
          </section>
          <button type="button" className={`w-full ${btn}`} onClick={orderMore}><Plus size={17} /> Order something more</button>
        </main>
      </Page>
    );
  }

  return (
    <Page>{header}
      <div className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur px-4 pt-3 pb-2 space-y-2 border-b border-slate-200">
        <label className="relative block"><span className="sr-only">Search the menu</span><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes" className={`${input} pl-10`} /></label>
        {!q && (
          <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Categories">
            {[['', 'All'], ...cats.map((c) => [c, c])].map(([id, t]) => (
              <button key={id || 'all'} type="button" role="tab" aria-selected={cat === id} onClick={() => setCat(id)}
                className={`shrink-0 h-9 px-3.5 rounded-full text-[14px] font-bold cursor-pointer ${cat === id ? 'bg-orange-600 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>{t}</button>
            ))}
          </div>
        )}
      </div>
      <main className="p-4 pb-32 space-y-2">
        {!list.length && <p className="py-10 text-center text-slate-500">No dish matches.</p>}
        {list.map((m) => {
          const n = qtyOf(m);
          const sizes = m.variants || [];
          return (
            <article key={m.id} className="rounded-2xl bg-white border border-slate-200 p-3.5 flex gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5"><Veg veg={!!m.veg} />{!!m.favourite && <Star size={13} className="text-amber-500 fill-amber-400" aria-label="Popular" />}</div>
                <h2 className="mt-1 text-[16px] font-bold leading-snug">{m.name}</h2>
                {m.includes && <p className="text-[13px] text-slate-500">{m.includes}</p>}
                <p className="mt-1 text-[15px] font-black">{sizes.length ? sizes.map((v) => `${v.name} ${rupees(v.price)}`).join(' · ') : rupees(m.price)}</p>
              </div>
              <div className="self-center">
                {sizes.length ? <button type="button" className="h-10 px-4 rounded-xl border-2 border-orange-600 text-orange-700 text-[14px] font-black cursor-pointer" onClick={() => setSizeOf(m)}>{n ? `${n} · Add` : 'Add'}</button>
                  : n ? (
                    <div className="flex items-center rounded-xl bg-orange-600 text-white">
                      <button type="button" className="w-10 h-10 flex items-center justify-center cursor-pointer" aria-label={`One less ${m.name}`} onClick={() => add(m, -1)}><Minus size={16} /></button>
                      <span className="w-6 text-center text-[15px] font-black" aria-live="polite">{n}</span>
                      <button type="button" className="w-10 h-10 flex items-center justify-center cursor-pointer" aria-label={`One more ${m.name}`} onClick={() => add(m)}><Plus size={16} /></button>
                    </div>
                  ) : <button type="button" className="h-10 px-5 rounded-xl border-2 border-orange-600 text-orange-700 text-[14px] font-black cursor-pointer" onClick={() => add(m)} aria-label={`Add ${m.name}`}>Add</button>}
              </div>
            </article>
          );
        })}
      </main>

      {count > 0 && !checkout && (
        <div className="fixed bottom-0 inset-x-0 p-3 bg-white border-t border-slate-200">
          <button type="button" className={`w-full ${btn} h-12`} onClick={() => setCheckout(true)}><ShoppingBag size={18} /> {count} item{count === 1 ? '' : 's'} · {rupees(total)} · View order</button>
        </div>
      )}

      {sizeOf && (
        <Sheet title={sizeOf.name} onClose={() => setSizeOf(null)}>
          <ul className="space-y-2">
            {sizeOf.variants.map((v) => {
              const n = cart.find((x) => x.key === `${sizeOf.id}:${v.name}`)?.qty || 0;
              return (
                <li key={v.name} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                  <span className="flex-1 text-[15px] font-bold">{v.name}<span className="block text-[14px] font-black">{rupees(v.price)}</span></span>
                  {n ? (
                    <div className="flex items-center rounded-xl bg-orange-600 text-white">
                      <button type="button" className="w-10 h-10 flex items-center justify-center cursor-pointer" aria-label={`One less ${v.name}`} onClick={() => add(sizeOf, -1, v)}><Minus size={16} /></button>
                      <span className="w-6 text-center text-[15px] font-black">{n}</span>
                      <button type="button" className="w-10 h-10 flex items-center justify-center cursor-pointer" aria-label={`One more ${v.name}`} onClick={() => add(sizeOf, 1, v)}><Plus size={16} /></button>
                    </div>
                  ) : <button type="button" className="h-10 px-5 rounded-xl border-2 border-orange-600 text-orange-700 text-[14px] font-black cursor-pointer" onClick={() => add(sizeOf, 1, v)}>Add</button>}
                </li>
              );
            })}
          </ul>
          <button type="button" className={`mt-3 w-full ${btn}`} onClick={() => setSizeOf(null)}>Done</button>
        </Sheet>
      )}

      {checkout && (
        <Sheet title="Your order" onClose={() => setCheckout(false)}>
          <ul className="divide-y divide-slate-100">
            {cart.map((x) => (
              <li key={x.key} className="py-2 flex items-center gap-2">
                <span className="flex-1 text-[15px] font-bold">{x.name}<span className="block text-[13px] font-normal text-slate-500">{rupees(x.price)}</span></span>
                <div className="flex items-center rounded-xl border border-slate-200">
                  <button type="button" className="w-9 h-9 flex items-center justify-center cursor-pointer" aria-label={`One less ${x.name}`} onClick={() => setCart((c) => c.map((y) => (y.key === x.key ? { ...y, qty: y.qty - 1 } : y)).filter((y) => y.qty > 0))}><Minus size={15} /></button>
                  <span className="w-6 text-center font-black">{x.qty}</span>
                  <button type="button" className="w-9 h-9 flex items-center justify-center cursor-pointer" aria-label={`One more ${x.name}`} onClick={() => setCart((c) => c.map((y) => (y.key === x.key ? { ...y, qty: Math.min(20, y.qty + 1) } : y)))}><Plus size={15} /></button>
                </div>
              </li>
            ))}
          </ul>
          <p className="py-2 flex text-[17px] font-black"><span>Total</span><span className="ml-auto">{rupees(total)}</span></p>
          {!d.table && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="block text-[13px] font-bold mb-1">Your name</span><input value={guest.customer_name} onChange={(e) => setGuest({ ...guest, customer_name: e.target.value })} maxLength={80} autoComplete="name" className={input} /></label>
              <label className="block"><span className="block text-[13px] font-bold mb-1">Mobile</span><input type="tel" inputMode="numeric" value={guest.customer_phone} onChange={(e) => setGuest({ ...guest, customer_phone: e.target.value })} maxLength={14} autoComplete="tel" className={input} /></label>
            </div>
          )}
          <label className="block mt-2"><span className="block text-[13px] font-bold mb-1">Anything for the kitchen?</span>
            <input value={guest.note} onChange={(e) => setGuest({ ...guest, note: e.target.value })} maxLength={200} placeholder="Less spicy, no onion…" className={input} /></label>
          {error && <p role="alert" className="mt-2 text-[14px] font-bold text-rose-600">{error}</p>}
          <button type="button" disabled={busy || !cart.length} className={`mt-3 w-full ${btn} h-12`} onClick={send}>{busy ? <><Loader2 size={17} className="animate-spin" /> Sending…</> : `Place order · ${rupees(total)}`}</button>
          <p className="mt-2 text-center text-[12px] text-slate-500">The staff confirm your order. Taxes, if any, are added on the bill.</p>
        </Sheet>
      )}
    </Page>
  );
}

function Page({ children }) {
  return <div className="min-h-screen bg-slate-50 text-slate-900 max-w-xl mx-auto">{children}</div>;
}

function Sheet({ title, onClose, children }) {
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-t-3xl bg-white p-4 text-slate-900">
        <div className="flex items-center mb-2"><h2 className="text-[18px] font-black">{title}</h2><button type="button" onClick={onClose} aria-label="Close" className="ml-auto w-9 h-9 rounded-full flex items-center justify-center hover:bg-slate-100 cursor-pointer"><X size={18} /></button></div>
        {children}
      </div>
    </div>
  );
}
