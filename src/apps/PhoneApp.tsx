import React, { useEffect, useState } from 'react';
import { Phone, Delete, Clock, Users, Info, MessageSquare, Trash2, PhoneOff } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { CallLogEntry, ContactItem } from '../types/android';
import { clearStore, getAllRecords, putRecord } from '../core/indexedDb';

const DIAL_KEYS = [
  { d: '1', sub: '' },
  { d: '2', sub: 'ABC' },
  { d: '3', sub: 'DEF' },
  { d: '4', sub: 'GHI' },
  { d: '5', sub: 'JKL' },
  { d: '6', sub: 'MNO' },
  { d: '7', sub: 'PQRS' },
  { d: '8', sub: 'TUV' },
  { d: '9', sub: 'WXYZ' },
  { d: '*', sub: '' },
  { d: '0', sub: '+' },
  { d: '#', sub: '' },
];

export const PhoneApp: React.FC = () => {
  const { prefs, appIntent, clearAppIntent, sendAppIntent, showToast } = useDevice();
  const [tab, setTab] = useState<'keypad' | 'recents' | 'contacts'>('keypad');
  const [dialNumber, setDialNumber] = useState('');
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>([]);
  const [callAttemptNotice, setCallAttemptNotice] = useState<{ number: string; contactName?: string } | null>(null);

  const loadData = async () => {
    const [c, l] = await Promise.all([
      getAllRecords<ContactItem>('contacts'),
      getAllRecords<CallLogEntry>('call_logs'),
    ]);
    setContacts(c.sort((a, b) => a.name.localeCompare(b.name)));
    setCallLogs(l.sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
  };

  useEffect(() => {
    loadData().catch(() => {});
  }, []);

  useEffect(() => {
    if (appIntent?.target === 'phone' && appIntent.phoneNumber) {
      setDialNumber(appIntent.phoneNumber);
      setTab('keypad');
      clearAppIntent();
    }
  }, [appIntent, clearAppIntent]);

  const matchedContact = contacts.find(
    (c) => c.phone.replace(/\D/g, '') && c.phone.replace(/\D/g, '') === dialNumber.replace(/\D/g, '')
  );

  const handleDialAttempt = async (targetNumber?: string, targetName?: string) => {
    const num = (targetNumber ?? dialNumber).trim();
    if (!num) {
      showToast('Enter a phone number first');
      return;
    }
    const contact =
      targetName ||
      contacts.find((c) => c.phone.replace(/\D/g, '') === num.replace(/\D/g, ''))?.name;

    const entry: CallLogEntry = {
      id: `call-${Date.now()}`,
      number: num,
      contactName: contact,
      direction: 'simulated_attempt',
      timestamp: new Date().toISOString(),
      note: 'Browser simulator cannot place live PSTN/cellular voice calls without VoIP/carrier infrastructure.',
    };
    await putRecord('call_logs', entry);
    setCallLogs((prev) => [entry, ...prev]);
    setCallAttemptNotice({ number: num, contactName: contact });
  };

  const handleClearLogs = async () => {
    await clearStore('call_logs');
    setCallLogs([]);
    showToast('Call log cleared');
  };

  const isDark = prefs.darkMode;

  return (
    <div className={`h-full flex flex-col ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      {/* Honest Carrier Capability Notice */}
      <div
        className={`px-3 py-2 border-b text-[11px] flex items-start gap-2 ${
          isDark ? 'bg-amber-950/35 border-amber-800/50 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'
        }`}
      >
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
        <span>
          Virtual Phone Dialer: Live PSTN/cellular voice calling requires external carrier or VoIP SIP infrastructure. Dial attempts are logged locally.
        </span>
      </div>

      {/* Call Attempt Disclosure Overlay */}
      {callAttemptNotice && (
        <div className="mx-3 mt-2 p-3 rounded-2xl bg-slate-900 border border-slate-700 text-white space-y-2 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5 text-amber-300">
              <PhoneOff className="w-4 h-4" />
              Carrier Calling Unavailable
            </span>
            <button
              type="button"
              onClick={() => setCallAttemptNotice(null)}
              className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-slate-300">
            Attempted to dial <span className="font-mono font-semibold text-white">{callAttemptNotice.contactName || callAttemptNotice.number}</span>. Web browsers cannot connect to mobile carrier networks or 911 without a configured VoIP backend.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCallAttemptNotice(null);
                sendAppIntent({
                  target: 'messages',
                  phoneNumber: callAttemptNotice.number,
                  recipientName: callAttemptNotice.contactName,
                });
              }}
              className="px-3 py-1 rounded-xl bg-sky-600 hover:bg-sky-500 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <MessageSquare className="w-3 h-3" />
              Open in Messages
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto android-scroll">
        {tab === 'keypad' && (
          <div className="h-full flex flex-col justify-between p-4">
            <div className="text-center pt-2 pb-1">
              <div className="text-2xl font-mono font-semibold tracking-wider min-h-[34px] tabular-nums">
                {dialNumber || <span className="text-slate-500 text-base font-sans">Enter US or intl number</span>}
              </div>
              <div className="text-xs text-sky-500 min-h-[18px] mt-0.5">
                {matchedContact ? matchedContact.name : ''}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 max-w-[270px] mx-auto w-full my-auto">
              {DIAL_KEYS.map((k) => (
                <button
                  key={k.d}
                  type="button"
                  onClick={() => setDialNumber((p) => p + k.d)}
                  className={`h-14 rounded-2xl flex flex-col items-center justify-center active:scale-95 transition-transform cursor-pointer ${
                    isDark ? 'bg-slate-900 hover:bg-slate-800 border border-slate-800' : 'bg-white hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <span className="text-xl font-semibold tabular-nums leading-none">{k.d}</span>
                  {k.sub && <span className="text-[9px] text-slate-400 tracking-widest mt-0.5">{k.sub}</span>}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-center gap-6 pt-2">
              <div className="w-11" />
              <button
                type="button"
                onClick={() => handleDialAttempt()}
                className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg active:scale-95 cursor-pointer"
                aria-label="Attempt call"
              >
                <Phone className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={() => setDialNumber((p) => p.slice(0, -1))}
                aria-label="Delete digit"
                className="w-11 h-11 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {tab === 'recents' && (
          <div className="p-3 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-slate-400">Call History</span>
              {callLogs.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearLogs}
                  className="text-xs text-rose-500 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>
            {callLogs.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-12">No call attempts logged yet.</p>
            ) : (
              callLogs.map((log) => (
                <div
                  key={log.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                    isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{log.contactName || log.number}</div>
                    <div className="text-[11px] text-slate-400 font-mono">{log.number}</div>
                    <div className="text-[10px] text-amber-400 mt-0.5">
                      Simulated attempt · {new Date(log.timestamp).toLocaleString(prefs.region.locale)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDialAttempt(log.number, log.contactName)}
                    className="p-2 rounded-xl bg-emerald-600/15 text-emerald-500 hover:bg-emerald-600/25 cursor-pointer"
                    title="Attempt call again"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'contacts' && (
          <div className="p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-400 px-1">Device Contacts ({contacts.length})</div>
            {contacts.map((c) => (
              <div
                key={c.id}
                className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{c.name}</div>
                  <div className="text-xs text-slate-400 font-mono">{c.phone}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => sendAppIntent({ target: 'messages', phoneNumber: c.phone, recipientName: c.name })}
                    className="p-2 rounded-xl bg-sky-600/15 text-sky-500 hover:bg-sky-600/25 cursor-pointer"
                    title="Message"
                  >
                    <MessageSquare className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDialAttempt(c.phone, c.name)}
                    className="p-2 rounded-xl bg-emerald-600/15 text-emerald-500 hover:bg-emerald-600/25 cursor-pointer"
                    title="Dial"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Tab Bar */}
      <div
        className={`grid grid-cols-3 border-t text-xs font-medium ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <button
          type="button"
          onClick={() => setTab('keypad')}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            tab === 'keypad' ? 'text-sky-500' : 'text-slate-400'
          }`}
        >
          <Phone className="w-4 h-4" />
          Keypad
        </button>
        <button
          type="button"
          onClick={() => setTab('recents')}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            tab === 'recents' ? 'text-sky-500' : 'text-slate-400'
          }`}
        >
          <Clock className="w-4 h-4" />
          Recents
        </button>
        <button
          type="button"
          onClick={() => setTab('contacts')}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            tab === 'contacts' ? 'text-sky-500' : 'text-slate-400'
          }`}
        >
          <Users className="w-4 h-4" />
          Contacts
        </button>
      </div>
    </div>
  );
};
