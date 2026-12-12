import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { isSecure } from '../../../Utils/e2e';

/**
 * A small lock beside an encrypted chat's name (hover or tap-and-hold shows the note). It used to be a strip across
 * the top of the chat, which took a line of space on every screen. Nothing to do for anyone: a new phone or computer
 * opens the chats by itself (the key safe, Utils/e2e.js).
 */
export default function SecureLock({ conversationId, className = '' }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const on = () => tick((n) => n + 1);
    window.addEventListener('gbt_e2e', on);
    return () => window.removeEventListener('gbt_e2e', on);
  }, []);
  if (!isSecure(conversationId)) return null;
  const note = 'End-to-end encrypted. Only the members of this chat can read it.';
  return (
    <span className={`inline-flex items-center shrink-0 ${className}`} title={note} role="img" aria-label={note}>
      <Lock size={13} strokeWidth={2.4} aria-hidden="true" />
    </span>
  );
}
