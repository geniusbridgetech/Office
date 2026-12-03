import React from 'react';
import {
  BedDouble, UtensilsCrossed, Handshake, Boxes, Users, Briefcase, Receipt, MessagesSquare,
  LayoutGrid, ShieldCheck, MonitorSmartphone, TrendingUp, CalendarCheck, ChefHat,
} from 'lucide-react';

/**
 * Left side of the sign-in page (large screens): GBT Office as one suite for every kind of business:
 * hotels, restaurants, CRM, ERP, HR, hiring, billing and team chat, all behind one sign-in.
 */
const MODULES = [
  { icon: BedDouble, name: 'Hotel', note: 'Rooms, bookings, check-in', tone: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 ring-teal-500/20' },
  { icon: UtensilsCrossed, name: 'Restaurant', note: 'Tables, orders, kitchen', tone: 'bg-orange-500/12 text-orange-700 dark:text-orange-300 ring-orange-500/20' },
  { icon: Handshake, name: 'CRM', note: 'Leads, deals, follow-ups', tone: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 ring-indigo-500/20' },
  { icon: Boxes, name: 'ERP', note: 'Stock, purchase, vendors', tone: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 ring-amber-500/20' },
  { icon: Users, name: 'HR & Payroll', note: 'Attendance, leave, salary', tone: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 ring-rose-500/20' },
  { icon: Briefcase, name: 'Hiring', note: 'Candidates to placement', tone: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 ring-violet-500/20' },
  { icon: Receipt, name: 'Billing', note: 'Invoices, GST, payments', tone: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 ring-emerald-500/20' },
  { icon: MessagesSquare, name: 'Team chat', note: 'Chat, calls, mail, docs', tone: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 ring-sky-500/20' },
];

export default function SuiteShowcase() {
  return (
    <section className="hidden lg:block" aria-label="About GBT Office">
      <p className="inline-flex items-center gap-2 text-[13px] font-bold px-3 py-1 rounded-full bg-white/80 dark:bg-white/[0.06] border border-brand-200/60 dark:border-white/10 text-brand-700 dark:text-brand-200">
        <LayoutGrid size={14} aria-hidden="true" /> One sign-in · every part of your business
      </p>
      <h2 className="mt-4 text-[42px] xl:text-[46px] leading-[1.06] font-black tracking-tight">
        Run your whole business<br />
        <span className="bg-gradient-to-r from-brand-700 via-fuchsia-600 to-orange-500 bg-clip-text text-transparent dark:from-brand-200 dark:via-fuchsia-300 dark:to-orange-300">from one place.</span>
      </h2>
      <p className="mt-3 text-[16px] text-slate-600 dark:text-slate-400 max-w-lg">
        Hotel, restaurant, CRM, ERP, HR and hiring in one app, with your team chat built in. Turn on only what you need.
      </p>

      <ul className="mt-7 [@media(max-height:780px)]:mt-5 grid grid-cols-4 gap-3 max-w-[560px]">
        {MODULES.map(({ icon: Icon, name, note, tone }) => (
          <li key={name} className="rounded-2xl bg-white/85 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/10 p-3 shadow-[0_10px_30px_-18px_rgba(40,20,60,0.35)]">
            <span className={`w-9 h-9 rounded-xl ring-1 flex items-center justify-center ${tone}`}><Icon size={18} aria-hidden="true" /></span>
            <p className="mt-2 text-[13px] font-black leading-tight">{name}</p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500 dark:text-slate-400 [@media(max-height:780px)]:hidden">{note}</p>
          </li>
        ))}
      </ul>

      {/* A glance at one day across the suite */}
      <div className="mt-5 max-w-[560px] grid grid-cols-3 gap-3 [@media(max-height:860px)]:hidden" aria-hidden="true">
        {[[CalendarCheck, '42', 'Rooms booked today', 'text-teal-600 dark:text-teal-300'], [ChefHat, '128', 'Orders served', 'text-orange-600 dark:text-orange-300'], [TrendingUp, '₹3.4L', 'Deals won this week', 'text-indigo-600 dark:text-indigo-300']].map(([I, v, l, c]) => (
          <div key={l} className="rounded-2xl bg-white/70 dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/10 px-3 py-2.5 flex items-center gap-2.5">
            <I size={18} className={c} />
            <span><span className="block text-[16px] font-black leading-none">{v}</span><span className="block mt-1 text-[11px] text-slate-500 dark:text-slate-400">{l}</span></span>
          </div>
        ))}
      </div>

      <ul className="mt-6 [@media(max-height:780px)]:mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-slate-600 dark:text-slate-400">
        {[[ShieldCheck, 'Each business’s data kept private'], [MonitorSmartphone, 'Desktop, web and phone'], [Users, 'Roles for owner, manager and staff']].map(([I, t]) => (
          <li key={t} className="flex items-center gap-1.5"><I size={15} className="text-brand-700 dark:text-brand-200" aria-hidden="true" />{t}</li>
        ))}
      </ul>
    </section>
  );
}
