import { api as baseApi } from '../officeCommon';

/**
 * Which mail address the Mail screen is working in. Empty = the signed-in person's own.
 * An Admin can pick another one (an address they made such as info@…, or a colleague's): every mail request then
 * carries as_address and the server answers for that mailbox. Kept in memory only, so a reload goes back to your own.
 */
let as = '';
export const getMailAs = () => as;
export const setMailAs = (address) => { as = address || ''; };
export const api = (endpoint, data = {}) => baseApi(endpoint, as ? { ...data, as_address: as } : data);

/** A new-mail alert remembers which address its conversation came to, so opening it lands in the right mailbox. */
const threadBox = new Map();
export const rememberThreadBox = (threadKey, address) => { if (threadKey) threadBox.set(String(threadKey), address || ''); };
// used once, for the alert's own click: opening the same conversation later (from Sent, say) stays in the mailbox you are in
export const boxOfThread = (threadKey) => {
  const k = String(threadKey);
  if (!threadBox.has(k)) return undefined;
  const box = threadBox.get(k);
  threadBox.delete(k);
  return box;
};
