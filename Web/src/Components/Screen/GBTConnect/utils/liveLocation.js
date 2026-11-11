/**
 * Live location sharing that keeps running while the app is open (even on other screens).
 * Sends the position at most every 10 seconds and stops by itself when the time is up.
 */
const active = new Map(); // messageId -> { watchId, timer, last }

export const isSharing = (messageId) => active.has(Number(messageId));

export function startLiveLocation(socket, messageId, untilIso) {
  const id = Number(messageId);
  if (!navigator.geolocation || !socket || active.has(id)) return;
  const until = new Date(untilIso).getTime();
  const entry = { last: 0, watchId: null, timer: null };
  entry.watchId = navigator.geolocation.watchPosition(
    (p) => {
      if (Date.now() - entry.last < 10000) return;
      entry.last = Date.now();
      socket.emit('live_location_update', { message_id: id, lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
    },
    () => { /* keep trying; the last known position stays on the map */ },
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 },
  );
  entry.timer = setTimeout(() => stopLiveLocation(socket, id, true), Math.max(0, until - Date.now()));
  active.set(id, entry);
}

export function stopLiveLocation(socket, messageId, expired = false) {
  const id = Number(messageId);
  const e = active.get(id);
  if (e) {
    navigator.geolocation?.clearWatch(e.watchId);
    clearTimeout(e.timer);
    active.delete(id);
  }
  if (!expired) socket?.emit('live_location_stop', { message_id: id });
}
