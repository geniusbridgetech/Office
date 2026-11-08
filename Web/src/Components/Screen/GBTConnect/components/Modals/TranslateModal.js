import React, { useState } from 'react';
import { Globe, X, Sparkles, Check } from 'lucide-react';
import { SUPPORTED_LANGUAGES, translateText } from '../../utils/chatHelpers';

export default function TranslateModal({
  isOpen,
  message,
  onClose,
  onApplyTranslation
}) {
  const [selectedLang, setSelectedLang] = useState('hi');
  const [translatedContent, setTranslatedContent] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen || !message) return null;

  const handleTranslate = async (langCode) => {
    setSelectedLang(langCode);
    setLoading(true);
    try {
      const res = await translateText(message.message, langCode);
      setTranslatedContent(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleApply = () => {
    if (translatedContent) {
      onApplyTranslation(message.id, translatedContent, selectedLang);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 select-none">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 font-bold text-sm">
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 flex items-center justify-center">
              <Globe className="w-4 h-4" />
            </div>
            <span>Translate Message</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-3">
          {/* Original snippet */}
          <div>
            <span className="text-[11px] font-semibold text-slate-400 block mb-1">Original Text:</span>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs text-slate-700 dark:text-slate-200">
              {message.message}
            </div>
          </div>

          {/* Language Selector */}
          <div>
            <span className="text-[11px] font-semibold text-slate-400 block mb-1">Translate into:</span>
            <div className="grid grid-cols-3 gap-1.5 max-h-32 overflow-y-auto">
              {SUPPORTED_LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleTranslate(lang.code)}
                  className={`px-2 py-1.5 rounded-xl text-xs font-semibold border transition text-center cursor-pointer ${
                    selectedLang === lang.code
                      ? 'bg-purple-600 border-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {lang.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Translated Result */}
          {loading ? (
            <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center gap-2 text-purple-600 text-xs">
              <div className="w-4 h-4 border-2 border-purple-500/30 border-t-purple-600 rounded-full animate-spin" />
              <span>Translating...</span>
            </div>
          ) : translatedContent ? (
            <div>
              <span className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 block mb-1 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> Translation:
              </span>
              <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-xs text-purple-900 dark:text-purple-100 font-medium">
                {translatedContent}
              </div>
            </div>
          ) : null}

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!translatedContent || loading}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-purple-500/20 transition cursor-pointer"
            >
              <Check className="w-4 h-4" /> Apply in Chat
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
