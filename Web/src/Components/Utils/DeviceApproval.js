import { useEffect, useState } from 'react';

/**
 * Encrypted chats on a second phone or computer: my devices pass the chat key to each other on their own
 * (see loadRequests in e2e.js), so nothing is shown here: no "Is this you?" popup and no code to compare.
 * It stays mounted on every screen so the live device updates keep being heard.
 */
export default function DeviceApproval() {
  const [, tick] = useState(0);
  useEffect(() => {
    const on = () => tick((n) => n + 1);
    window.addEventListener('gbt_e2e', on);
    return () => window.removeEventListener('gbt_e2e', on);
  }, []);
  return null;
}
