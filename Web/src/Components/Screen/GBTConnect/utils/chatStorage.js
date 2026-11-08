/**
 * Chat Storage Manager
 * Handles local persistence for:
 * - Starred messages
 * - Pinned messages
 * - Messages deleted locally ("Delete for Me")
 * - Translations cache
 */

const STORAGE_KEYS = {
  STARS: 'gbt_chat_starred_msgs',
  PINS: 'gbt_chat_pinned_msgs',
  DELETED_FOR_ME: 'gbt_chat_deleted_for_me',
  TRANSLATIONS: 'gbt_chat_translations'
};

const getStoredJSON = (key, fallback) => {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : fallback;
  } catch (e) {
    return fallback;
  }
};

const setStoredJSON = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`[chatStorage] Failed to save key "${key}":`, e);
  }
};

export const chatStorage = {
  // Pinned Messages by Conversation ID: { [convId]: [msgId1, msgId2] }
  getPinsByConv: (convId) => {
    if (!convId) return [];
    const map = getStoredJSON(STORAGE_KEYS.PINS, {});
    const key = String(convId);
    return map[key] || map[convId] || [];
  },
  togglePin: (convId, msgId) => {
    if (!convId || !msgId) return false;
    const map = getStoredJSON(STORAGE_KEYS.PINS, {});
    const key = String(convId);
    const list = map[key] || map[convId] || [];
    let updatedList;
    const isPinned = list.some((id) => String(id) === String(msgId));
    if (isPinned) {
      updatedList = list.filter((id) => String(id) !== String(msgId));
    } else {
      updatedList = [...list, msgId];
    }
    map[key] = updatedList;
    setStoredJSON(STORAGE_KEYS.PINS, map);
    return !isPinned;
  },
  setPinState: (convId, msgId, isPinned) => {
    if (!convId || !msgId) return;
    const map = getStoredJSON(STORAGE_KEYS.PINS, {});
    const key = String(convId);
    const list = map[key] || map[convId] || [];
    let updatedList = list.filter((id) => String(id) !== String(msgId));
    if (isPinned) {
      updatedList.push(msgId);
    }
    map[key] = updatedList;
    setStoredJSON(STORAGE_KEYS.PINS, map);
  },

  // Starred Messages
  getStarredIds: () => {
    const list = getStoredJSON(STORAGE_KEYS.STARS, []);
    const set = new Set();
    list.forEach((id) => {
      set.add(id);
      set.add(String(id));
      if (!isNaN(Number(id))) set.add(Number(id));
    });
    return set;
  },
  toggleStar: (msgId) => {
    if (!msgId) return false;
    const current = getStoredJSON(STORAGE_KEYS.STARS, []);
    let updated;
    const isStarred = current.some((id) => String(id) === String(msgId));
    if (isStarred) {
      updated = current.filter((id) => String(id) !== String(msgId));
    } else {
      updated = [...current, msgId];
    }
    setStoredJSON(STORAGE_KEYS.STARS, updated);
    return !isStarred;
  },

  setStarState: (msgId, isStarred) => {
    if (!msgId) return;
    const current = getStoredJSON(STORAGE_KEYS.STARS, []);
    const updated = current.filter((id) => String(id) !== String(msgId));
    if (isStarred) updated.push(msgId);
    setStoredJSON(STORAGE_KEYS.STARS, updated);
  },

  // Messages Deleted For Me: array of msg IDs
  getDeletedForMeIds: () => {
    const list = getStoredJSON(STORAGE_KEYS.DELETED_FOR_ME, []);
    const set = new Set();
    list.forEach((id) => {
      set.add(id);
      set.add(String(id));
      if (!isNaN(Number(id))) set.add(Number(id));
    });
    return set;
  },
  addDeletedForMe: (msgId) => {
    if (!msgId) return;
    const current = getStoredJSON(STORAGE_KEYS.DELETED_FOR_ME, []);
    if (!current.some((id) => String(id) === String(msgId))) {
      setStoredJSON(STORAGE_KEYS.DELETED_FOR_ME, [...current, msgId]);
    }
  },

  // Translation Cache: { [msgId]: { [lang]: text } }
  getCachedTranslation: (msgId, lang) => {
    const cache = getStoredJSON(STORAGE_KEYS.TRANSLATIONS, {});
    return cache[msgId]?.[lang] || null;
  },
  setCachedTranslation: (msgId, lang, translatedText) => {
    const cache = getStoredJSON(STORAGE_KEYS.TRANSLATIONS, {});
    if (!cache[msgId]) cache[msgId] = {};
    cache[msgId][lang] = translatedText;
    setStoredJSON(STORAGE_KEYS.TRANSLATIONS, cache);
  }
};
