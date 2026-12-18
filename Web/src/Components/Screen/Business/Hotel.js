import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BedDouble, Plus, Pencil, Trash2, LogIn, LogOut, CalendarPlus, Sparkles, Ban, DoorOpen, CalendarCheck, Users, Search, X } from 'lucide-react';
import PageHero, { heroMainBtn, heroQuietBtn, softCard } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { getCurrentUserType } from '../../Utils/roles';
import { field, label, quietBtn, iconBtn, rupees, isoDay, addDays, niceDay, Tabs, Stat, Empty, Loading, Modal, makeRun } from './ui';

/**
 * Hotel: rooms, bookings and check-in (Api/Route/Api/Business/Hotel.js).
 *   Rooms     every room as a card, coloured by status; mark a room clean or blocked
 *   Bookings  upcoming and recent stays; edit or cancel
 *   Check-in  today's arrivals and departures, and who is in the hotel now
 */
const STATUS = {
  free: ['Free', 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'],
  occupied: ['Occupied', 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900'],
  cleaning: ['Cleaning', 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900'],
  blocked: ['Blocked', 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/10'],
};
const BOOKING = {
  booked: ['Booked', 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'],
  checked_in: ['In house', 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'],
  checked_out: ['Checked out', 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-500 line-through dark:bg-white/10'],
};
const Pill = ({ map, k }) => <span className={`inline-flex items-center h-6 px-2.5 rounded-full border border-transparent text-[12px] font-bold ${map[k]?.[1] || ''}`}>{map[k]?.[0] || k}</span>;

export default function Hotel() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('rooms');
  const [room, setRoom] = useState(null);     // room form
  const [booking, setBooking] = useState(null); // booking form
  const [find, setFind] = useState('');
  const canDelete = [1, 3].includes(getCurrentUserType());
  const load = useCallback(async () => {
    const r = await api('getHotel', {}).catch(() => null);
    if (r?.error === 'False') setData(r.data); else { setData({ rooms: [], bookings: [] }); toast.error(r?.message || 'Could not load the hotel'); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  const run = makeRun(api, toast, load);
  const today = isoDay();

  const rooms = data?.rooms || [];
  const bookings = data?.bookings || [];
  const arrivals = bookings.filter((b) => b.status === 'booked' && b.check_in <= today);
  const departures = bookings.filter((b) => b.status === 'checked_in' && b.check_out <= today);
  const inHouse = bookings.filter((b) => b.status === 'checked_in');
  const count = (s) => rooms.filter((r) => r.status === s).length;
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return bookings.filter((b) => !q || `${b.guest_name} ${b.phone || ''} ${b.room_number}`.toLowerCase().includes(q));
  }, [bookings, find]);

  const BookingRow = ({ b }) => (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <span className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300 flex flex-col items-center justify-center shrink-0 leading-none">
        <span className="text-[10px] font-bold uppercase">Room</span><span className="text-[15px] font-black">{b.room_number || '—'}</span>
      </span>
      <div className="flex-1 min-w-[180px]">
        <p className="text-[15px] font-black text-slate-900 dark:text-white">{b.guest_name} <span className="font-semibold text-slate-500 text-[13px]">· {b.guests} {b.guests === 1 ? 'guest' : 'guests'}</span></p>
        <p className="text-[13px] text-slate-500">{niceDay(b.check_in)} → {niceDay(b.check_out)}{b.phone ? ` · ${b.phone}` : ''}{b.note ? ` · ${b.note}` : ''}</p>
      </div>
      <span className="text-[14px] font-black text-slate-900 dark:text-white">{rupees(b.amount)}</span>
      <Pill map={BOOKING} k={b.status} />
      <div className="flex items-center gap-1.5">
        {b.status === 'booked' && <button type="button" className={quietBtn} onClick={() => run('setHotelBookingStatus', { id: b.id, action: 'check_in' })}><LogIn size={15} /> Check in</button>}
        {b.status === 'checked_in' && <button type="button" className={quietBtn} onClick={() => run('setHotelBookingStatus', { id: b.id, action: 'check_out' })}><LogOut size={15} /> Check out</button>}
        {['booked', 'checked_in'].includes(b.status) && <button type="button" className={iconBtn} aria-label={`Edit ${b.guest_name}’s booking`} title="Edit" onClick={() => setBooking({ ...b })}><Pencil size={15} /></button>}
        {b.status === 'booked' && <button type="button" className={iconBtn} aria-label={`Cancel ${b.guest_name}’s booking`} title="Cancel booking"
          onClick={() => { if (window.confirm(`Cancel ${b.guest_name}’s booking?`)) run('setHotelBookingStatus', { id: b.id, action: 'cancel' }); }}><X size={16} /></button>}
      </div>
    </li>
  );

  return (
    <div className="w-full max-w-[1180px] mx-auto space-y-4">
      <PageHero icon={BedDouble} title="Hotel" text="Rooms, bookings and check-in in one place."
        actions={<>
          <button type="button" className={heroQuietBtn} onClick={() => setRoom({ number: '', room_type: 'Standard', floor: '', rate: '', beds: 2, status: 'free' })}><Plus size={17} /> Add room</button>
          <button type="button" className={heroMainBtn} disabled={!rooms.length} title={rooms.length ? undefined : 'Add a room first'}
            onClick={() => setBooking({ room_id: rooms.find((r) => r.status === 'free')?.id || rooms[0]?.id, guest_name: '', phone: '', guests: 1, check_in: today, check_out: addDays(today, 1), amount: '', note: '' })}><CalendarPlus size={17} /> New booking</button>
        </>}>
        <Tabs value={tab} onChange={setTab} tabs={[['rooms', 'Rooms', rooms.length], ['bookings', 'Bookings', bookings.filter((b) => b.status === 'booked').length], ['checkin', 'Check-in', arrivals.length + departures.length]]} />
      </PageHero>

      {!data ? <Loading /> : (<>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <Stat icon={DoorOpen} label="Free rooms" value={`${count('free')} of ${rooms.length}`} tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" />
          <Stat icon={Users} label="In house" value={inHouse.length} tone="bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" />
          <Stat icon={LogIn} label="Arriving today" value={arrivals.length} tone="bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300" />
          <Stat icon={Sparkles} label="To clean" value={count('cleaning')} tone="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" />
        </div>

        {tab === 'rooms' && (rooms.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
            {rooms.map((r) => {
              const guest = inHouse.find((b) => b.room_id === r.id);
              return (
                <div key={r.id} className={`${softCard} p-4`}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0">
                      <p className="text-[22px] font-black leading-none text-slate-900 dark:text-white">{r.number}</p>
                      <p className="mt-1 text-[13px] text-slate-500 truncate">{r.room_type}{r.floor ? ` · Floor ${r.floor}` : ''}</p>
                    </div>
                    <span className={`ml-auto shrink-0 h-6 px-2 rounded-full border text-[11px] font-bold leading-[22px] ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                  </div>
                  <p className="mt-3 text-[13px] text-slate-600 dark:text-slate-300">{rupees(r.rate)} a night · {r.beds} {r.beds === 1 ? 'bed' : 'beds'}</p>
                  <p className="text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate min-h-[20px]">{guest ? guest.guest_name : ''}</p>
                  <div className="mt-2 flex items-center gap-1">
                    {r.status === 'cleaning' && <button type="button" className={quietBtn} onClick={() => run('saveHotelRoom', { ...r, status: 'free' })}><Sparkles size={14} /> Mark clean</button>}
                    {r.status === 'free' && <button type="button" className={iconBtn} title="Block this room" aria-label={`Block room ${r.number}`} onClick={() => run('saveHotelRoom', { ...r, status: 'blocked' })}><Ban size={15} /></button>}
                    {r.status === 'blocked' && <button type="button" className={quietBtn} onClick={() => run('saveHotelRoom', { ...r, status: 'free' })}><DoorOpen size={14} /> Open</button>}
                    <button type="button" className={`ml-auto ${iconBtn}`} title="Edit" aria-label={`Edit room ${r.number}`} onClick={() => setRoom({ ...r })}><Pencil size={15} /></button>
                    {canDelete && <button type="button" className={iconBtn} title="Remove" aria-label={`Remove room ${r.number}`}
                      onClick={() => { if (window.confirm(`Remove room ${r.number}?`)) run('deleteHotelRoom', { id: r.id }); }}><Trash2 size={15} /></button>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : <Empty icon={BedDouble} title="No rooms yet" text="Add your rooms with their type and nightly rate." action={<button type="button" className={quietBtn} onClick={() => setRoom({ number: '', room_type: 'Standard', floor: '', rate: '', beds: 2, status: 'free' })}><Plus size={15} /> Add room</button>} />)}

        {tab === 'bookings' && (
          <section className={`${softCard} overflow-hidden`}>
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-white/10">
              <h2 className="text-[16px] font-black">Bookings</h2>
              <label className="ml-auto relative w-64 max-w-full">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a guest or room" aria-label="Find a guest or room" className={`${field} h-9 pl-9`} />
              </label>
            </div>
            {shown.length ? <ul className="divide-y divide-slate-100 dark:divide-white/10">{shown.map((b) => <BookingRow key={b.id} b={b} />)}</ul>
              : <p className="px-4 py-10 text-center text-[14px] text-slate-500">{bookings.length ? 'No booking matches.' : 'No bookings yet. Use New booking above.'}</p>}
          </section>
        )}

        {tab === 'checkin' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[['Arriving today', LogIn, arrivals, 'Nobody else is arriving today.'], ['Leaving today', LogOut, departures, 'Nobody is due to leave today.']].map(([title, Icon, list, none]) => (
              <section key={title} className={`${softCard} overflow-hidden`}>
                <h2 className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-white/10 text-[16px] font-black"><Icon size={17} className="text-slate-500" /> {title} <span className="text-slate-400">{list.length}</span></h2>
                {list.length ? <ul className="divide-y divide-slate-100 dark:divide-white/10">{list.map((b) => <BookingRow key={b.id} b={b} />)}</ul>
                  : <p className="px-4 py-8 text-center text-[14px] text-slate-500">{none}</p>}
              </section>
            ))}
            <section className={`${softCard} overflow-hidden lg:col-span-2`}>
              <h2 className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-white/10 text-[16px] font-black"><CalendarCheck size={17} className="text-slate-500" /> In the hotel now <span className="text-slate-400">{inHouse.length}</span></h2>
              {inHouse.length ? <ul className="divide-y divide-slate-100 dark:divide-white/10">{inHouse.map((b) => <BookingRow key={b.id} b={b} />)}</ul>
                : <p className="px-4 py-8 text-center text-[14px] text-slate-500">No guests are checked in.</p>}
            </section>
          </div>
        )}
      </>)}

      {room && (
        <Modal title={room.id ? `Room ${room.number}` : 'Add a room'} onClose={() => setRoom(null)} onSubmit={async () => { if (await run('saveHotelRoom', room)) setRoom(null); }}>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="hr-number" className={label}>Room number</label><input id="hr-number" autoFocus value={room.number} onChange={(e) => setRoom({ ...room, number: e.target.value })} maxLength={20} className={field} /></div>
            <div><label htmlFor="hr-floor" className={label}>Floor</label><input id="hr-floor" value={room.floor || ''} onChange={(e) => setRoom({ ...room, floor: e.target.value })} maxLength={20} className={field} /></div>
            <div><label htmlFor="hr-type" className={label}>Type</label>
              <select id="hr-type" value={room.room_type} onChange={(e) => setRoom({ ...room, room_type: e.target.value })} className={field}>
                {['Standard', 'Deluxe', 'Suite', 'Family', 'Dormitory'].map((t) => <option key={t}>{t}</option>)}
              </select></div>
            <div><label htmlFor="hr-beds" className={label}>Beds</label><input id="hr-beds" type="number" min="1" max="20" value={room.beds} onChange={(e) => setRoom({ ...room, beds: e.target.value })} className={field} /></div>
            <div className="col-span-2"><label htmlFor="hr-rate" className={label}>Rate a night (₹)</label><input id="hr-rate" type="number" min="0" step="1" value={room.rate} onChange={(e) => setRoom({ ...room, rate: e.target.value })} className={field} /></div>
          </div>
        </Modal>
      )}
      {booking && (
        <Modal title={booking.id ? `Booking: ${booking.guest_name}` : 'New booking'} onClose={() => setBooking(null)}
          onSubmit={async () => { if (await run('saveHotelBooking', booking)) setBooking(null); }}>
          <div><label htmlFor="hb-guest" className={label}>Guest’s name</label><input id="hb-guest" autoFocus value={booking.guest_name} onChange={(e) => setBooking({ ...booking, guest_name: e.target.value })} maxLength={100} className={field} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="hb-phone" className={label}>Phone</label><input id="hb-phone" type="tel" value={booking.phone || ''} onChange={(e) => setBooking({ ...booking, phone: e.target.value })} maxLength={30} className={field} /></div>
            <div><label htmlFor="hb-guests" className={label}>Guests</label><input id="hb-guests" type="number" min="1" max="20" value={booking.guests} onChange={(e) => setBooking({ ...booking, guests: e.target.value })} className={field} /></div>
            <div><label htmlFor="hb-in" className={label}>Check-in</label><input id="hb-in" type="date" value={booking.check_in} onChange={(e) => setBooking({ ...booking, check_in: e.target.value })} className={field} /></div>
            <div><label htmlFor="hb-out" className={label}>Check-out</label><input id="hb-out" type="date" value={booking.check_out} min={booking.check_in} onChange={(e) => setBooking({ ...booking, check_out: e.target.value })} className={field} /></div>
            <div><label htmlFor="hb-room" className={label}>Room</label>
              <select id="hb-room" value={booking.room_id || ''} onChange={(e) => setBooking({ ...booking, room_id: Number(e.target.value) })} className={field}>
                {rooms.map((r) => <option key={r.id} value={r.id}>{r.number} · {r.room_type} · {rupees(r.rate)}</option>)}
              </select></div>
            <div><label htmlFor="hb-amount" className={label}>Amount (₹)</label><input id="hb-amount" type="number" min="0" value={booking.amount} placeholder="Nights × rate" onChange={(e) => setBooking({ ...booking, amount: e.target.value })} className={field} /></div>
          </div>
          <div><label htmlFor="hb-note" className={label}>Note</label><input id="hb-note" value={booking.note || ''} onChange={(e) => setBooking({ ...booking, note: e.target.value })} maxLength={255} placeholder="Early check-in, extra bed…" className={field} /></div>
        </Modal>
      )}
    </div>
  );
}
