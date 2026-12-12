import React from 'react';
import { QrCode, Check, X, Clock3 } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { mainBtn, quietBtn, rupees, Empty } from '../ui';
import { pill, ago } from './common';

/**
 * Orders guests placed from the QR menu. Accept sends them to the kitchen as a KOT (on their table, or as a pick-up
 * with a token); Reject tells the guest's phone why. Decided orders stay listed for a day.
 */
export default function QrOrders({ data, call }) {
  const list = data.qrOrders || [];
  const menu = data.menu || [];
  const nameOf = (x) => { const m = menu.find((d) => d.id === Number(x.menu_id)); return `${m?.name || 'Dish'}${x.variant ? ` (${x.variant})` : ''}`; };
  if (!list.length) {
    return <Empty icon={QrCode} title="No QR orders" text={Number(data.settings?.qr_on) ? 'Orders guests place by scanning the QR code show here for you to accept.' : 'Switch on the QR menu under Outlet to let guests order from their phones.'} />;
  }
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3 items-start">
      {list.map((q) => (
        <article key={q.id} aria-label={`QR order ${q.id}`} className={`${softCard} p-4 space-y-2 ${q.status === 'new' ? 'ring-2 ring-amber-300' : 'opacity-75'}`}>
          <div className="flex items-center gap-2">
            <p className="text-[16px] font-black">{q.table_id ? `Table ${q.table_name || '?'}` : 'Pick up'}</p>
            <span className={`${pill} ${q.status === 'new' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' : q.status === 'accepted' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300'}`}>
              {q.status === 'new' ? 'Waiting' : q.status === 'accepted' ? 'Accepted' : 'Rejected'}</span>
            <span className="ml-auto text-[12px] text-slate-500 inline-flex items-center gap-1"><Clock3 size={12} aria-hidden="true" /> {ago(q.created_at)}</span>
          </div>
          {(q.customer_name || q.customer_phone) && <p className="text-[13px] text-slate-600 dark:text-slate-300">{[q.customer_name, q.customer_phone].filter(Boolean).join(' · ')}</p>}
          <ul className="text-[14px] divide-y divide-slate-100 dark:divide-white/10">
            {q.items.map((x, n) => <li key={n} className="py-1"><b>{x.qty} ×</b> {nameOf(x)}{x.note && <span className="block text-[12px] text-amber-700 dark:text-amber-300">› {x.note}</span>}</li>)}
          </ul>
          {q.note && <p className="text-[13px] font-bold text-amber-700 dark:text-amber-300">Note: {q.note}</p>}
          <p className="text-[14px]">Total <b>{rupees(q.total)}</b></p>
          {q.status === 'rejected' && q.reason && <p className="text-[12px] text-slate-500">Reason: {q.reason}</p>}
          {q.status === 'new' && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={quietBtn} onClick={() => { const reason = window.prompt('Reject this order? Tell the guest why (optional):', ''); if (reason !== null) call('rejectRestaurantQrOrder', { id: q.id, reason }); }}><X size={15} /> Reject</button>
              <button type="button" className={mainBtn} onClick={() => call('acceptRestaurantQrOrder', { id: q.id })}><Check size={15} /> Accept</button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
