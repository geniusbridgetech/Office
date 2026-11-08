import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Share2, X, Plus, Trash2, Globe, MessageSquare, Camera, Send, ExternalLink, CheckCircle2, User } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function UserLinkedAccountsModal({ isOpen, onClose, user, onSaveAccounts }) {
  const toast = useToast();

  const [accounts, setAccounts] = useState([]);
  const [newPlatform, setNewPlatform] = useState('LinkedIn');
  const [newHandle, setNewHandle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (user) {
      let parsed = [];
      if (user.linked_accounts) {
        try {
          parsed = typeof user.linked_accounts === 'string'
            ? JSON.parse(user.linked_accounts)
            : user.linked_accounts;
          if (!Array.isArray(parsed)) parsed = [];
        } catch (e) {
          parsed = [];
        }
      }
      setAccounts(parsed);
      setNewHandle('');
      setNewUrl('');
    }
  }, [user, isOpen]);

  if (!isOpen || !user) return null;

  const getPlatformIcon = (platform) => {
    switch (platform) {
      case 'LinkedIn':
        return <Share2 size={14} className="text-blue-600" />;
      case 'WhatsApp':
        return <MessageSquare size={14} className="text-emerald-500" />;
      case 'Instagram':
        return <Camera size={14} className="text-pink-500" />;
      case 'Telegram':
        return <Send size={14} className="text-sky-500" />;
      default:
        return <Globe size={14} className="text-purple-500" />;
    }
  };

  const handleAddAccount = (e) => {
    if (e) e.preventDefault();
    if (!newHandle.trim()) {
      toast.warning('Please enter an account username, handle ID or phone');
      return;
    }

    const newAcc = {
      id: Date.now(),
      platform: newPlatform,
      handle: newHandle.trim(),
      url: newUrl.trim() || ''
    };

    setAccounts(prev => [...prev, newAcc]);
    setNewHandle('');
    setNewUrl('');
    toast.info(`Added ${newPlatform} handle "${newAcc.handle}". Click "Save Linked Accounts" to persist.`);
  };

  const handleRemoveAccount = (index) => {
    setAccounts(prev => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const ok = await onSaveAccounts(user.id, accounts);
      if (ok) {
        toast.success(`Updated linked accounts for @${user.username}`);
        onClose();
      }
    } catch (err) {
      console.error('Save Linked Accounts Error:', err);
      toast.error('Failed to save linked accounts');
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150 overflow-y-auto">
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[90vh] flex flex-col my-auto">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/20 shrink-0">
              <Share2 size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Linked Outreach Accounts
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 font-mono font-bold border border-purple-200 dark:border-purple-800">
                  @{user.username}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Configure LinkedIn handles, WhatsApp, and outreach IDs for {user.name || user.username}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 overflow-y-auto overflow-x-hidden custom-scrollbar flex-1 text-xs">
          
          {/* Active Accounts List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Configured Accounts ({accounts.length})
              </span>
              <span className="text-[10px] text-slate-400">
                Available when logging sales leads
              </span>
            </div>

            {accounts.length === 0 ? (
              <div className="py-7 px-4 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-slate-400">
                <Share2 size={24} className="mx-auto mb-1.5 text-slate-300 dark:text-slate-600" />
                <p className="font-semibold text-xs text-slate-600 dark:text-slate-300">No linked accounts configured yet.</p>
                <p className="text-[11px] mt-0.5 text-slate-400">Add a LinkedIn handle, WhatsApp, or Instagram account below.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[220px] overflow-y-auto custom-scrollbar pr-0.5">
                {accounts.map((acc, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:border-purple-300 dark:hover:border-purple-800 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="p-2 rounded-lg bg-white dark:bg-slate-700 shadow-xs shrink-0 border border-slate-100 dark:border-slate-600">
                        {getPlatformIcon(acc.platform)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {acc.platform}:
                          </span>
                          <span className="font-mono font-bold text-purple-600 dark:text-purple-400 text-xs truncate">
                            {acc.handle}
                          </span>
                        </div>
                        {acc.url && (
                          <a
                            href={acc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-blue-500 hover:underline flex items-center gap-1 truncate max-w-full mt-0.5"
                          >
                            <span className="truncate">{acc.url}</span>
                            <ExternalLink size={9} className="shrink-0" />
                          </a>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveAccount(idx)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                      title="Remove Account"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add New Account Form Box */}
          <div className="p-4 rounded-xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200/70 dark:border-purple-800/50 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-900 dark:text-purple-300 uppercase tracking-wider">
                + Add New Outreach Account
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Platform
                </label>
                <select
                  value={newPlatform}
                  onChange={(e) => setNewPlatform(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none text-xs cursor-pointer focus:ring-1 focus:ring-purple-500"
                >
                  <option value="LinkedIn">LinkedIn</option>
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Instagram">Instagram</option>
                  <option value="Telegram">Telegram</option>
                  <option value="Skype">Skype</option>
                  <option value="Email">Email</option>
                  <option value="Other">Other App</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Username / Handle ID *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Badal, Sahil, Devang"
                  value={newHandle}
                  onChange={(e) => setNewHandle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddAccount();
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-medium outline-none text-xs focus:ring-1 focus:ring-purple-500"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Profile URL / Link (Optional)
                </label>
                <input
                  type="text"
                  placeholder="https://linkedin.com/in/username"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddAccount();
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none text-xs focus:ring-1 focus:ring-purple-500"
                />
              </div>

              <button
                type="button"
                onClick={handleAddAccount}
                className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shrink-0 flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm shadow-purple-500/20"
              >
                <Plus size={14} />
                <span>Add to List</span>
              </button>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/30 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold shadow-md shadow-purple-500/25 transition-all cursor-pointer disabled:opacity-60 flex items-center gap-1.5 text-xs"
          >
            <CheckCircle2 size={15} />
            <span>{isSaving ? 'Saving Changes...' : 'Save Linked Accounts'}</span>
          </button>
        </div>

      </div>
    </div>,
    document.body
  );
}
