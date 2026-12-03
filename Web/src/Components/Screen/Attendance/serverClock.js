// The office clock, taken from the server — never the device's own clock.
// Staff can change their computer/phone time, so punch screens show (and the server records)
// the server's time instead. The device clock is only used to keep the display ticking between syncs.
import { useEffect, useState } from 'react';
import Backend from '../../Backend/Backend';
import { applyCompanyZone } from '../../Utils/companyTime';

const RESYNC_MS = 60 * 1000;
let offsetMs = 0;          // server time − device time
let timeZone;              // office time zone reported by the server (e.g. Asia/Kolkata)
let synced = false;
let attendanceDate = null; // the signed-in person's attendance day (a night shift keeps the day it started on)
let pending = null;

export const syncServerClock = () => {
  if (pending) return pending;
  pending = (async () => {
    try {
      const backend = await new Backend().init();
      const t0 = Date.now();
      const res = await backend.getServerTime();
      const t1 = Date.now();
      if (res?.error === 'False' && res.data?.now) {
        offsetMs = new Date(res.data.now).getTime() - (t0 + t1) / 2;
        timeZone = res.data.time_zone || timeZone;
        if (res.data.date) attendanceDate = res.data.date;
        if (res.data.time_zone) applyCompanyZone(res.data.time_zone);
        synced = true;
      }
    } catch (e) {
      // keep the last known offset
    } finally {
      pending = null;
    }
  })();
  return pending;
};

export const serverNow = () => new Date(Date.now() + offsetMs);
export const officeTimeZone = () => timeZone;
export const serverAttendanceDate = () => attendanceDate;
export const isServerClockSynced = () => synced;

/** "HH:MM" (24 h) of a date in the office time zone. */
export const hhmmOf = (d) => {
  const parts = {};
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).forEach((p) => { parts[p.type] = p.value; });
  return `${parts.hour}:${parts.minute}`;
};

/** Ticking server time (a Date), re-synced with the server every minute. */
export function useServerNow(tickMs = 1000) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    let alive = true;
    syncServerClock().then(() => alive && setNow(serverNow()));
    const tick = setInterval(() => setNow(serverNow()), tickMs);
    const resync = setInterval(() => { syncServerClock(); }, RESYNC_MS);
    // Coming back to the tab (or waking the computer) can follow a clock change: re-sync right away
    const onVisible = () => { if (document.visibilityState === 'visible') syncServerClock().then(() => alive && setNow(serverNow())); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearInterval(tick);
      clearInterval(resync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [tickMs]);
  return now;
}
