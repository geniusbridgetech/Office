import React, { useContext, useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import SocketContext from '../../context/SocketContext';
import { api } from '../../Screen/Office/officeCommon';
import { playSound } from '../../Sound/SoundManager';
import { useToast } from '../../context/ToastContext';
import { getCurrentUserType } from '../roles';
import { speak, getVoicePrefs } from '../../Screen/Voice/speech';

/**
 * "Call someone": when a colleague calls you, this fills the screen with who is calling and their message, plays a chime
 * and reads it out. One tap answers. The caller gets a small message with your answer.
 * Calls made while the app was closed (last 15 minutes) show when it opens.
 */
const ANSWERS = [['COMING', 'Coming'], ['LATER', 'In 5 minutes'], ['BUSY', 'Busy right now']];

export default function OfficeCallPopup() {
  const socket = useContext(SocketContext);
  const toast = useToast();
  const [calls, setCalls] = useState([]);
  const staff = [1, 2, 3, 4].includes(getCurrentUserType());

  useEffect(() => {
    if (!staff) return undefined;
    let alive = true;
    api('getOfficeCalls', {}).then((r) => { if (alive && r?.error === 'False' && r.data.waiting.length) setCalls(r.data.waiting); }).catch(() => { });
    return () => { alive = false; };
  }, [staff]);

  useEffect(() => {
    if (!socket || !staff) return undefined;
    const onCall = (c) => {
      setCalls((l) => (l.some((x) => x.id === c.id) ? l : [c, ...l]));
      try { playSound('notify', { force: true }); } catch { /* no sound */ }
      const hi = getVoicePrefs().lang === 'hi-IN';
      setTimeout(() => speak(hi ? `${c.from_name} आपको बुला रहे हैं. ${c.message}` : `${c.from_name} is calling you. ${c.message}`), 700);
    };
    const onAnswer = (a) => {
      toast.info(`${a.to_name}: ${a.answer_text}`);
      speak(`${a.to_name}: ${a.answer_text}`);
    };
    socket.on('office_call', onCall);
    socket.on('office_call_answer', onAnswer);
    return () => { socket.off('office_call', onCall); socket.off('office_call_answer', onAnswer); };
  }, [socket, staff, toast]);

  const call = calls[0];
  if (!call) return null;
  const answer = async (a) => {
    setCalls((l) => l.filter((x) => x.id !== call.id));
    const r = await api('answerOfficeCall', { id: call.id, answer: a });
    if (r?.error !== 'False') toast.error(r?.message || 'Could not send your answer.');
  };
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-5 bg-[#1d1447]/85 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-label={`${call.from_name} is calling you`}>
      <div className="w-full max-w-[400px] rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white p-6 text-center shadow-2xl">
        <span className="relative mx-auto w-20 h-20 flex items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-[#f4c145] opacity-30 motion-safe:animate-ping" aria-hidden="true" />
          <span className="relative w-20 h-20 rounded-full bg-[#f4c145] text-[#3b2a00] flex items-center justify-center"><BellRing size={34} /></span>
        </span>
        <p className="mt-5 text-[14px] font-bold uppercase tracking-wide text-white/65">Calling you</p>
        <p className="mt-1 text-[26px] font-black leading-tight">{call.from_name}</p>
        <p className="mt-3 text-[19px] font-bold leading-snug">“{call.message}”</p>
        {calls.length > 1 && <p className="mt-2 text-[13.5px] text-white/65">{calls.length - 1} more {calls.length === 2 ? 'call is' : 'calls are'} waiting</p>}
        <div className="mt-6 space-y-2.5">
          {ANSWERS.map(([id, text], i) => (
            <button key={id} type="button" autoFocus={i === 0} onClick={() => answer(id)}
              className={`w-full h-12 rounded-xl text-[16px] font-black whitespace-nowrap cursor-pointer ${i === 0 ? 'bg-white text-brand-800' : 'bg-white/10 hover:bg-white/20 text-white'}`}>{text}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
