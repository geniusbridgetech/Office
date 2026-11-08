/**
 * Chat Helper Functions & Utilities
 */

export const getRoleBadge = (type) => {
  const t = parseInt(type, 10);
  if (t === 1) return { label: 'Admin', color: 'bg-rose-500/10 text-rose-500 border-rose-500/20' };
  if (t === 2) return { label: 'HR', color: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' };
  if (t === 3) return { label: 'Manager', color: 'bg-amber-500/10 text-amber-500 border-amber-500/20' };
  if (t === 4) return { label: 'Staff', color: 'bg-blue-500/10 text-blue-500 border-blue-500/20' };
  return { label: 'Candidate', color: 'bg-slate-500/10 text-slate-500 border-slate-500/20' };
};

const parseDateSafe = (dateStr) => {
  if (!dateStr) return null;
  let date = new Date(dateStr);
  if (isNaN(date.getTime())) {
    const num = Number(dateStr);
    if (!isNaN(num) && num > 0) {
      date = new Date(num);
    }
  }
  return isNaN(date.getTime()) ? null : date;
};

export const formatMessageDate = (dateStr) => {
  const date = parseDateSafe(dateStr) || new Date();
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

export const formatMessageTime = (dateStr) => {
  const date = parseDateSafe(dateStr);
  if (!date) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export const formatFullDateTime = (dateStr) => {
  const date = parseDateSafe(dateStr);
  if (!date) return '';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
};

export const getInitials = (name = 'User') => {
  if (!name) return 'U';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
};

export const copyToClipboard = (text) => {
  if (!text) return Promise.reject(new Error('No text to copy'));
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    try {
      document.execCommand('copy');
      document.body.removeChild(textarea);
      resolve();
    } catch (err) {
      document.body.removeChild(textarea);
      reject(err);
    }
  });
};

// Quick multi-language translation dictionary / free engine
export const SUPPORTED_LANGUAGES = [
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'gu', name: 'Gujarati (ગુજરાતી)' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'fr', name: 'French (Français)' },
  { code: 'de', name: 'German (Deutsch)' },
  { code: 'ar', name: 'Arabic (العربية)' },
  { code: 'mr', name: 'Marathi (मराठी)' },
  { code: 'ta', name: 'Tamil (தமிழ்)' }
];

export async function translateText(text, targetLang = 'en') {
  if (!text || !text.trim()) return text;
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=autodetect|${targetLang}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data && data.responseData && data.responseData.translatedText) {
      return data.responseData.translatedText;
    }
    return text;
  } catch (e) {
    console.warn('[translateText] fallback error:', e);
    return text;
  }
}
