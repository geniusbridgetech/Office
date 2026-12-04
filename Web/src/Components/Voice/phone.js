/** Phone number and call helpers shared by the screens. */

/** "+12145550199" → "+1 (214) 555-0199"; other numbers are shown as they are. */
export const pretty = (n) => {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(n || '');
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : (n || '');
};

/** 75 → "1:15" */
export const duration = (sec) => {
  const s = Math.max(0, Number(sec) || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Date and time in the reader's own language and time zone. */
export const when = (d) => {
  if (!d) return '';
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

/** Call status → words and a Badge tone (Utils/ui.js). */
export const CALL_STATUS = {
  noted: { label: 'Noted (test)', tone: 'neutral' },
  queued: { label: 'Starting', tone: 'blue' },
  ringing: { label: 'Ringing', tone: 'blue' },
  answered: { label: 'On call', tone: 'green' },
  completed: { label: 'Completed', tone: 'green' },
  noanswer: { label: 'No answer', tone: 'amber' },
  missed: { label: 'Missed', tone: 'red' },
  busy: { label: 'Busy', tone: 'amber' },
  failed: { label: 'Failed', tone: 'red' },
};
export const callStatus = (s) => CALL_STATUS[s] || { label: s || 'Unknown', tone: 'neutral' };
