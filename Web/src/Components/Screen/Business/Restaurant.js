import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Utensils, Plus, LayoutGrid, Package } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import PageHero, { heroMainBtn } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { getCurrentUserType } from '../../Utils/roles';
import { rupees, Tabs, Loading } from './ui';
import Dashboard from './restaurant/Dashboard';
import Pos from './restaurant/Pos';
import Floor, { OrderPanel } from './restaurant/Floor';
import BillModal from './restaurant/BillModal';
import Kitchen, { Display, Tokens } from './restaurant/Kitchen';
import { Takeaway, Pending, History, Customers } from './restaurant/Orders';
import Products, { Settings } from './restaurant/Products';
import Stock from './restaurant/Stock';
import QrOrders from './restaurant/QrOrders';
import Expenses from './restaurant/Expenses';
import DayEnd from './restaurant/DayEnd';
import Reports from './restaurant/Reports';
import Purchases from './restaurant/Purchases';
import Setup from './restaurant/Setup';
import { setPayments } from './restaurant/common';

/**
 * Restaurant point of sale (Api/Route/Api/Business/Restaurant.js), only in a workspace made for a restaurant;
 * its data lives in that workspace's own database.
 *   Dashboard   sales for a day or range, running orders, pending payments
 *   Billing     the menu and a new order: dine in on a table, delivery or pick up → KOT to the kitchen
 *   Tables      the floor by area: free, running, bill printed, switched off; a table opens its running order
 *   Pick up     running pick-up and delivery orders
 *   Kitchen     KOT tickets until every dish is served
 *   Pending     bills saved as Due, until paid
 *   History     every order and bill; view and reprint
 *   Customers   guests by mobile number: visits, spend, last visit
 *   Products    dishes and categories
 *   Stock       raw materials, recipes; a bill takes its dishes' raw materials off stock
 *   QR orders   orders guests place from the QR menu on their table, until accepted
 *   Purchases   suppliers' bills for stock bought, and what is still owed
 *   Expenses    the outlet's daily spends
 *   Reports     sales by item, category, table, waiter; guests, GST, credit, cooking time, cancelled, recipe cost
 *   Day end     the day's summary and the cash counted
 *   Outlet      details on bills, payment methods, kitchen stations, QR menu, captains
 * A captain (a waiter's login) sees only Billing, Tables, Pick up, Kitchen and QR orders.
 * The Kitchen tab opens a full-screen kitchen display and a token screen for a wall screen.
 */
const EMPTY = { settings: {}, tables: [], categories: [], menu: [], orders: [], cooking: [], stations: [], payments: [], qrOrders: [], due: {}, today: {}, lowStock: 0, me: {} };
const CAPTAIN_TABS = ['pos', 'tables', 'takeaway', 'kitchen', 'qr'];

/** The Home screen of a restaurant workspace: today's sales and what is running, nothing else. */
export function RestaurantHome() { return <Restaurant home />; }

export default function Restaurant({ home = false }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [version, setVersion] = useState(0);
  const [tab, setTabRaw] = useState(() => localStorage.getItem('rest.tab') || 'pos');
  const [openId, setOpenId] = useState(null);   // running order in the side panel
  const [billId, setBillId] = useState(null);   // order being billed
  const [target, setTarget] = useState(null);   // Billing adds to this table / order
  const [historyQ, setHistoryQ] = useState(''); // History opened from a customer
  const [display, setDisplay] = useState(null);  // 'kitchen' | 'tokens': a full-screen wall display
  const canDelete = [1, 3].includes(getCurrentUserType());
  const setTab = (t) => { setTabRaw(t); localStorage.setItem('rest.tab', t); if (t !== 'history') setHistoryQ(''); };
  const dataRef = useRef(null);

  const load = useCallback(async () => {
    const r = await api('getRestaurant', {}).catch(() => null);
    if (r?.error === 'False') {
      const d = { ...EMPTY, ...(r.data || {}) };
      for (const k of ['tables', 'categories', 'menu', 'orders', 'cooking', 'stations', 'payments', 'qrOrders']) if (!Array.isArray(d[k])) d[k] = [];
      const full = (o) => ({ ...o, items: Array.isArray(o.items) ? o.items : [], kots: Array.isArray(o.kots) ? o.kots : [] });
      d.orders = d.orders.map(full);
      d.cooking = d.cooking.map(full);
      d.me = d.me || {};
      setPayments(d.payments);
      if (!d.categories.length && d.menu.length) d.categories = [...new Set(d.menu.map((m) => m.category).filter(Boolean))].map((name, i) => ({ id: -1 - i, name, sort: i }));
      dataRef.current = d; setData(d); setVersion((v) => v + 1); return d;
    }
    if (!dataRef.current) setData(EMPTY);
    toast.error(r?.message || 'Could not load the restaurant');
    return null;
  }, [toast]);
  // the sidebar's Table View button
  useEffect(() => { const go = (e) => { setTabRaw(e.detail); localStorage.setItem('rest.tab', e.detail); }; window.addEventListener('gbt_rest_tab', go); return () => window.removeEventListener('gbt_rest_tab', go); }, []);
  // every 15 s; every 5 s while a wall display is open
  useEffect(() => { load(); const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, display ? 5000 : 15000); return () => clearInterval(t); }, [load, display]);

  /** Calls the API with a toast; returns { data, reload } when it worked, else false. Reloads the screen unless noReload. */
  const call = useCallback(async (endpoint, body, { quiet, noReload } = {}) => {
    const r = await api(endpoint, body).catch(() => null);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save. Try again.'); return false; }
    if (!quiet && r.message && r.message !== 'OK') toast.success(r.message);
    if (!noReload) await load();
    return { data: r.data, reload: load };
  }, [toast, load]);
  const fetchOrder = useCallback(async (id) => { const r = await call('getRestaurantOrder', { id }, { quiet: true, noReload: true }); return r ? r.data : null; }, [call]);

  if (!data) return <div className="w-full max-w-[1280px] mx-auto"><Loading /></div>;
  const { orders, tables } = data;
  const open = orders.find((o) => o.id === openId);
  const billing = orders.find((o) => o.id === billId);
  const captain = !!data.me?.captain;
  const kitchenCount = [...orders, ...data.cooking].reduce((s, o) => s + o.items.filter((i) => i.kitchen_status !== 'served').length, 0);
  const qrWaiting = data.qrOrders.filter((q) => q.status === 'new').length;
  const tabs = [
    ['dashboard', 'Dashboard'],
    ['pos', 'Billing'],
    ['tables', 'Tables', orders.filter((o) => o.type === 'dine_in').length],
    ['takeaway', 'Pick up & delivery', orders.filter((o) => o.type !== 'dine_in').length],
    ['kitchen', 'Kitchen', kitchenCount],
    ...(Number(data.settings?.qr_on) || data.qrOrders.length ? [['qr', 'QR orders', qrWaiting]] : []),
    ['pending', 'Pending payments', Number(data.due?.bills || 0)],
    ['history', 'History'],
    ['customers', 'Customers'],
    ['products', 'Products'],
    ['stock', 'Stock', data.lowStock ? Number(data.lowStock) : undefined],
    ['purchases', 'Purchases'],
    ['expenses', 'Expenses'],
    ['reports', 'Reports'],
    ['dayend', 'Day end'],
    ['outlet', 'Outlet'],
  ].filter(([id]) => !captain || CAPTAIN_TABS.includes(id));
  const shown = tabs.some(([id]) => id === tab) ? tab : 'pos';

  if (display) {
    return (
      <Display title={display === 'tokens' ? 'Orders' : 'Kitchen'} onClose={() => setDisplay(null)}>
        {display === 'tokens' ? <Tokens data={data} /> : <Kitchen data={data} call={call} big />}
      </Display>
    );
  }

  if (home && captain) return <Navigate to="/Restaurant" replace />;
  if (home) {
    const go = (t) => { setTab(t); navigate('/Restaurant'); };
    const low = Number(data.lowStock || 0);
    return (
      <div className="w-full max-w-[1280px] mx-auto space-y-4">
        <PageHero icon={Utensils} title={data.settings?.name || 'Restaurant'}
          text={`Today: ${Number(data.today?.bills || 0)} bills · ${rupees(data.today?.total)} · ${orders.length} running`}
          actions={<div className="flex flex-wrap gap-2">
            <button type="button" className={heroMainBtn} onClick={() => go('tables')}><LayoutGrid size={17} /> Table View</button>
            <button type="button" className={heroMainBtn} onClick={() => go('pos')}><Plus size={17} /> New order</button>
          </div>} />
        {low > 0 && (
          <button type="button" onClick={() => go('stock')} className="w-full text-left rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 flex items-center gap-3 text-[14px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer">
            <Package size={18} aria-hidden="true" /> {low} raw material{low === 1 ? ' is' : 's are'} low or out of stock. Open Stock
          </button>
        )}
        <Dashboard data={data} call={call} version={version} onGo={go} />
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1280px] mx-auto space-y-4">
      <PageHero icon={Utensils} title={data.settings?.name || 'Restaurant'} text={captain ? `Captain${data.me.name ? ` · ${data.me.name}` : ''} · ${orders.length} running` : `Today: ${Number(data.today?.bills || 0)} bills · ${rupees(data.today?.total)}`}
        actions={<button type="button" className={heroMainBtn} onClick={() => { setTarget(null); setTab('pos'); }}><Plus size={17} /> New order</button>}>
        <Tabs value={shown} onChange={setTab} tabs={tabs} />
      </PageHero>

      {shown === 'dashboard' && <Dashboard data={data} call={call} version={version} onGo={setTab} />}
      {shown === 'pos' && <Pos data={data} call={call} target={target} setTarget={setTarget} onBill={setBillId} />}
      {shown === 'tables' && <Floor data={data} call={call} canDelete={canDelete} onOpen={setOpenId} onTakeOrder={(id) => { setTarget({ table_id: id }); setTab('pos'); }} />}
      {shown === 'takeaway' && <Takeaway data={data} onOpen={setOpenId} onNew={() => { setTarget(null); setTab('pos'); }} />}
      {shown === 'kitchen' && <Kitchen data={data} call={call} onDisplay={setDisplay} />}
      {shown === 'qr' && <QrOrders data={data} call={call} />}
      {shown === 'purchases' && <Purchases call={call} version={version} />}
      {shown === 'expenses' && <Expenses call={call} version={version} canDelete={canDelete} />}
      {shown === 'reports' && <Reports call={call} />}
      {shown === 'dayend' && <DayEnd call={call} settings={data.settings} canDelete={canDelete} />}
      {shown === 'pending' && <Pending call={call} fetchOrder={fetchOrder} settings={data.settings} tables={tables} version={version} />}
      {shown === 'history' && <History key={historyQ} initialQ={historyQ} call={call} fetchOrder={fetchOrder} settings={data.settings} tables={tables} version={version} />}
      {shown === 'customers' && <Customers call={call} version={version} onHistory={(phone) => { setHistoryQ(phone); setTab('history'); }} />}
      {shown === 'products' && <Products data={data} call={call} canDelete={canDelete} />}
      {shown === 'stock' && <Stock data={data} call={call} canDelete={canDelete} version={version} />}
      {shown === 'outlet' && <div className="space-y-3">
        <Settings key={version ? 'loaded' : 'empty'} data={data} call={call} canDelete={canDelete} />
        {canDelete ? <Setup data={data} call={call} /> : <p className="text-[13px] text-slate-500">Payment methods, kitchen stations, the QR menu and captains are set by an Admin or a Manager.</p>}
      </div>}

      {open && <OrderPanel order={open} data={data} call={call} canDelete={canDelete} onClose={() => setOpenId(null)}
        onAddItems={(o) => { setOpenId(null); setTarget({ order_id: o.id }); setTab('pos'); }}
        onBill={(id) => { setOpenId(null); setBillId(id); }} />}
      {billing && <BillModal key={billing.id} order={billing} data={data} call={call} fetchOrder={fetchOrder} canDelete={canDelete}
        onClose={() => setBillId(null)} onDone={() => setBillId(null)} />}
    </div>
  );
}
