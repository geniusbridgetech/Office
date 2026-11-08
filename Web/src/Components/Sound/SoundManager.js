// ─── SERVER-BASED SOUND MANAGER ──────────────────────────────────────────────
// Dynamically resolves and plays server-specific sounds for ArrowTrad, SaudaPro, AtmStox, and ApexBazaar

// 1. ApexBazaar Sounds
import ApexBuy from './ApexBazaar/buyapexbazaar.mp3';
import ApexSell from './ApexBazaar/sellapexbazaar.mp3';
import ApexLogin from './ApexBazaar/loginapexbazaar.mp3';
import ApexLogout from './ApexBazaar/logoutapexbazaar.mp3';
import ApexError from './ApexBazaar/errorapexbazaar.mp3';
import ApexNotif from './ApexBazaar/notifapexbazaar.mp3';

// 2. ArrowTrad Sounds
import ArrowBuy from './ArrowTrad/buy.mp3';
import ArrowSell from './ArrowTrad/sell.mp3';
import ArrowLogin from './ArrowTrad/login.mp3';
import ArrowLogout from './ArrowTrad/logout.mp3';
import ArrowError from './ArrowTrad/error.mp3';
import ArrowNotif from './ArrowTrad/notif.mp3';

// 3. AtmStox Sounds
import AtmBuy from './AtmStox/buy.mp3';
import AtmSell from './AtmStox/sell.mp3';
import AtmLogin from './AtmStox/login.mp3';
import AtmLogout from './AtmStox/logout.mp3';
import AtmError from './AtmStox/error.mp3';
import AtmNotif from './AtmStox/notif.mp3';

// 4. SaudaPro Sounds
import SaudaBuy from './SaudaPro/buy.mp3';
import SaudaSell from './SaudaPro/sell.mp3';
import SaudaLogin from './SaudaPro/login.mp3';
import SaudaLogout from './SaudaPro/logout.mp3';
import SaudaError from './SaudaPro/error.mp3';
import SaudaNotif from './SaudaPro/notif.mp3';

const SERVER_SOUNDS = {
    APEXBAZAAR: {
        buy: ApexBuy,
        sell: ApexSell,
        login: ApexLogin,
        logout: ApexLogout,
        error: ApexError,
        notif: ApexNotif,
    },
    ARROWTRAD: {
        buy: ArrowBuy,
        sell: ArrowSell,
        login: ArrowLogin,
        logout: ArrowLogout,
        error: ArrowError,
        notif: ArrowNotif,
    },
    ATMSTOX: {
        buy: AtmBuy,
        sell: AtmSell,
        login: AtmLogin,
        logout: AtmLogout,
        error: AtmError,
        notif: AtmNotif,
    },
    SAUDAPRO: {
        buy: SaudaBuy,
        sell: SaudaSell,
        login: SaudaLogin,
        logout: SaudaLogout,
        error: SaudaError,
        notif: SaudaNotif,
    },
};

/**
 * Resolves the currently active server brand
 */
export function getActiveServerName() {
    try {
        if (typeof window !== "undefined" && window.location?.search) {
            const params = new URLSearchParams(window.location.search);
            const fromUrl = params.get("theme") || params.get("server");
            if (fromUrl) {
                const upper = fromUrl.toUpperCase().trim();
                if (upper.includes("ARROW")) return "ARROWTRAD";
                if (upper.includes("ATM")) return "ATMSTOX";
                if (upper.includes("SAUDA")) return "SAUDAPRO";
                if (upper.includes("APEX")) return "APEXBAZAAR";
            }
        }
    } catch (e) { }

    const raw = String(
        (typeof window !== "undefined" && (window.SERVER || window.Server || window.APP_NAME)) ||
        (typeof localStorage !== "undefined" && (localStorage.getItem("server") || localStorage.getItem("active_server"))) ||
        "SAUDAPRO"
    ).toUpperCase().trim();

    if (raw.includes("ARROW")) return "ARROWTRAD";
    if (raw.includes("ATM")) return "ATMSTOX";
    if (raw.includes("SAUDA")) return "SAUDAPRO";
    if (raw.includes("APEX")) return "APEXBAZAAR";
    return "SAUDAPRO";
}

/**
 * Returns the sound asset URL for a given type and server
 * @param {'buy' | 'sell' | 'login' | 'logout' | 'error' | 'notif'} type
 * @param {string} [serverOverride]
 */
export function getServerSound(type, serverOverride = null) {
    const serverKey = (serverOverride || getActiveServerName()).toUpperCase();
    const serverPack = SERVER_SOUNDS[serverKey] || SERVER_SOUNDS.SAUDAPRO;
    return serverPack[type] || SERVER_SOUNDS.SAUDAPRO[type] || SaudaNotif;
}

// Active audio pool attached to window to survive garbage collection during navigation & auth state switches
if (typeof window !== "undefined" && !window.__ACTIVE_AUDIO_POOL__) {
    window.__ACTIVE_AUDIO_POOL__ = new Set();
}

/**
 * Direct Audio player with server-based resolution
 * Safe for all Web & Capacitor mobile environments
 */
export function playServerSound(type, { volume = 1, server = null } = {}) {
    try {
        const soundSrc = getServerSound(type, server);
        if (!soundSrc) return;

        const audio = new Audio(soundSrc);
        audio.volume = Math.max(0, Math.min(1, volume));

        if (typeof window !== "undefined" && window.__ACTIVE_AUDIO_POOL__) {
            window.__ACTIVE_AUDIO_POOL__.add(audio);
            const removeAudio = () => {
                window.__ACTIVE_AUDIO_POOL__?.delete(audio);
            };
            audio.addEventListener('ended', removeAudio, { once: true });
            audio.addEventListener('error', removeAudio, { once: true });
        }

        const promise = audio.play();
        if (promise !== undefined) {
            promise.catch((err) => {
                console.warn(`[SoundManager] ${type} audio play prevented:`, err?.message);
            });
        }
        return audio;
    } catch (e) {
        console.warn(`[SoundManager] Audio play error:`, e);
    }
}

// ─── Convenience Helper Methods ───
export const playBuy = (vol = 1, srv = null) => playServerSound('buy', { volume: vol, server: srv });
export const playSell = (vol = 1, srv = null) => playServerSound('sell', { volume: vol, server: srv });
export const playLogin = (vol = 0.8, srv = null) => playServerSound('login', { volume: vol, server: srv });
export const playLogout = (vol = 0.8, srv = null) => playServerSound('logout', { volume: vol, server: srv });
export const playError = (vol = 0.8, srv = null) => playServerSound('error', { volume: vol, server: srv });
export const playNotif = (vol = 0.8, srv = null) => playServerSound('notif', { volume: vol, server: srv });

export default {
    getServerSound,
    playServerSound,
    getActiveServerName,
    playBuy,
    playSell,
    playLogin,
    playLogout,
    playError,
    playNotif,
};
