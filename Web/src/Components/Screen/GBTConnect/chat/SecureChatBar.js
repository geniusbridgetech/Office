import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { isSecure } from '../../../Utils/e2e';

/**
 * The strip above an open encrypted chat: a one-line note. Nothing to do for anyone: a new phone or computer opens
 * the chats by itself (the key safe, Utils/e2e.js), so there is no backup code or "allow it" step to show.
 */
export default function SecureChatBar({ conversationId }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const on = () => tick((n) => n + 1);
    window.addEventListener('gbt_e2e', on);
    return () => window.removeEventListener('gbt_e2e', on);
  }, []);

  if (isSecure(conversationId)) {
    return (
      <p className="shrink-0 flex items-center justify-center gap-1.5 px-4 py-1 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#1b1a22] border-b border-slate-200 dark:border-slate-800">
        <Lock size={11} aria-hidden="true" /> End-to-end encrypted. Only the members of this chat can read it.
      </p>
    );
  }
  return null;
}
