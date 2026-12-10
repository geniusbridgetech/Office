// ─── GBT OFFICE SOUNDS ────────────────────────────────────────────────────────
// One calm, original sound set for the whole app (made by GBT/make-sounds.py).
// Respects the "Sound effects" switch in Profile (localStorage "sound" = "false" mutes everything).
import loginSrc from './GBT/login.m4a';
import logoutSrc from './GBT/logout.m4a';
import popSrc from './GBT/message.m4a';
import chimeSrc from './GBT/chime.m4a';
import notifySrc from './GBT/notify.m4a';
import successSrc from './GBT/success.m4a';
import errorSrc from './GBT/error.m4a';
import punchSrc from './GBT/punch.m4a';
import ringSrc from './GBT/ring.m4a';
import callingSrc from './GBT/calling.m4a';
import callEndSrc from './GBT/callend.m4a';
import { isNotifyQuiet, getPrefs } from '../Utils/Prefs/prefs';

export const SOUNDS = {
    login: loginSrc,     // signed in
    logout: logoutSrc,   // signed out
    message: chimeSrc,   // new GBTConnect chat message: GBT's own chime (also the Android push sound)
    pop: popSrc,         // the earlier soft pop
    notify: notifySrc,   // office announcement / notification
    success: successSrc, // saved
    error: errorSrc,     // something failed
    punch: punchSrc,     // attendance punch in / out
    ring: ringSrc,       // incoming call (loops)
    calling: callingSrc, // outgoing call ringing (loops)
    callend: callEndSrc, // call ended
};

// Default loudness per sound (0–1) so nothing is louder than it needs to be
const VOLUME = { login: 0.7, logout: 0.6, message: 0.6, pop: 0.55, notify: 0.7, success: 0.55, error: 0.6, punch: 0.6, ring: 0.8, calling: 0.45, callend: 0.55 };

export const isSoundOn = () => {
    try { return localStorage.getItem('sound') !== 'false'; } catch (e) { return true; }
};

// Chat sound only (the speaker button at the top of a chat): "off" keeps new-message sounds quiet everywhere,
// other app sounds still play. Kept on this device.
const CHAT_KEY = 'chatSound';
export const isChatSoundOn = () => {
    try { return localStorage.getItem(CHAT_KEY) !== 'off'; } catch (e) { return true; }
};
export const setChatSoundOn = (on) => {
    try { localStorage.setItem(CHAT_KEY, on ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('gbt_chat_sound', { detail: !!on }));
};

// Keep playing elements referenced so they are not garbage-collected mid-sound
const playing = typeof window !== 'undefined' ? (window.__GBT_AUDIO__ = window.__GBT_AUDIO__ || new Set()) : new Set();
const lastPlayed = {};

/**
 * Play one of the app sounds.
 * @param {'login'|'logout'|'message'|'notify'|'success'|'error'|'punch'} type
 * @param {{ volume?: number, force?: boolean, bypassQuiet?: boolean }} [opts] force = play even when muted (used by the Profile preview);
 *   bypassQuiet = a VIP's message, which sounds even while alerts are snoozed
 */
export function playSound(type, { volume, force = false, bypassQuiet = false } = {}) {
    try {
        const src = SOUNDS[type];
        if (!src || typeof Audio === 'undefined') return null;
        if (!force && !isSoundOn()) return null;
        if (!force && type === 'message' && !isChatSoundOn()) return null;
        // Notifications paused, or outside your working hours (profile menu / Preferences): no message or notification sounds
        if (!force && !bypassQuiet && (type === 'message' || type === 'notify') && isNotifyQuiet()) return null;
        // Preferences → Alerts → Silence call sounds
        if (!force && CALL_SOUNDS.includes(type) && getPrefs().muteCallSounds) return null;
        // A burst of chat messages plays one sound, not ten
        const now = Date.now();
        if (now - (lastPlayed[type] || 0) < 600) return null;
        lastPlayed[type] = now;

        const audio = new Audio(src);
        audio.volume = Math.max(0, Math.min(1, volume ?? VOLUME[type] ?? 0.6));
        playing.add(audio);
        const done = () => playing.delete(audio);
        audio.addEventListener('ended', done, { once: true });
        audio.addEventListener('error', done, { once: true });
        const p = audio.play();
        if (p && p.catch) p.catch(done); // browsers block sound until the user has clicked once — that's fine
        return audio;
    } catch (e) {
        return null;
    }
}

const CALL_SOUNDS = ['ring', 'calling', 'callend'];
/** Sounds you can pick for an incoming call (Preferences → Alerts). */
export const RING_CHOICES = [
    { id: 'ring', label: 'Ring (default)' },
    { id: 'notify', label: 'Chime' },
    { id: 'message', label: 'GBT chime' },
    { id: 'pop', label: 'Soft pop' },
];

/**
 * Play a sound on repeat (ringing). Returns a function that stops it. Rings even when app sounds are muted,
 * but not when call sounds are silenced in Preferences; an incoming call uses the sound picked there.
 */
export function loopSound(type, { volume, force = false } = {}) {
    try {
        const p = getPrefs();
        if (!force && CALL_SOUNDS.includes(type) && p.muteCallSounds) return () => {};
        const pick = type === 'ring' && RING_CHOICES.some((c) => c.id === p.ringSound) ? p.ringSound : type;
        const src = SOUNDS[pick];
        if (!src || typeof Audio === 'undefined') return () => {};
        const audio = new Audio(src);
        audio.loop = true;
        audio.volume = Math.max(0, Math.min(1, volume ?? VOLUME[pick] ?? 0.6));
        playing.add(audio);
        const pr = audio.play();
        if (pr && pr.catch) pr.catch(() => {});
        return () => { try { audio.pause(); audio.currentTime = 0; } catch (e) { /* ignore */ } playing.delete(audio); };
    } catch (e) {
        return () => {};
    }
}

// ─── Helpers (old names kept so every screen keeps working) ───
// The first argument used to be a volume; the second (old "server" brand) is ignored now.
const vol = (v) => (typeof v === 'number' ? v : undefined);
export const playLogin = (v) => playSound('login', { volume: vol(v) });
export const playLogout = (v) => playSound('logout', { volume: vol(v) });
export const playError = (v) => playSound('error', { volume: vol(v) });
export const playNotif = (v) => playSound('notify', { volume: vol(v) });
export const playMessage = (v) => playSound('message', { volume: vol(v) });
export const playSuccess = (v) => playSound('success', { volume: vol(v) });
export const playPunch = (v) => playSound('punch', { volume: vol(v) });

export default { SOUNDS, playSound, loopSound, isSoundOn, isChatSoundOn, setChatSoundOn, playLogin, playLogout, playError, playNotif, playMessage, playSuccess, playPunch };
