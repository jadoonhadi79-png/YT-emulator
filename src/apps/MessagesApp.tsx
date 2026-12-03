import React, { useEffect, useState } from 'react';
import { ArrowLeft, Info, Plus, Send, Trash2, User } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { ContactItem, SmsMessage, SmsThread } from '../types/android';
import { deleteRecord, getAllRecords, putRecord } from '../core/indexedDb';

export const MessagesApp: React.FC = () => {
  const { prefs, appIntent, clearAppIntent, showToast } = useDevice();
  const [threads, setThreads] = useState<SmsThread[]>([]);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [composingNew, setComposingNew] = useState(false);
  const [newRecipient, setNewRecipient] = useState('');
  const [draftText, setDraftText] = useState('');

  useEffect(() => {
    Promise.all([
      getAllRecords<SmsThread>('sms_threads'),
      getAllRecords<ContactItem>('contacts'),
    ])
      .then(([t, c]) => {
        setThreads(t.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
        setContacts(c);
      })
      .catch(() => {});
  }, []);

  const openOrCreateThread = async (number: string, name?: string) => {
    const clean = number.trim();
    if (!clean) return;
    const existing = threads.find(
      (t) => t.recipientNumber.replace(/\D/g, '') === clean.replace(/\D/g, '') || t.recipientNumber === clean
    );
    if (existing) {
      setActiveThreadId(existing.id);
      setComposingNew(false);
      return;
    }
    const created: SmsThread = {
      id: `sms-thread-${Date.now()}`,
      recipientNumber: clean,
      recipientName: name || clean,
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    await putRecord('sms_threads', created);
    setThreads((prev) => [created, ...prev]);
    setActiveThreadId(created.id);
    setComposingNew(false);
  };

  useEffect(() => {
    if (appIntent?.target === 'messages' && appIntent.phoneNumber) {
      openOrCreateThread(appIntent.phoneNumber, appIntent.recipientName).catch(() => {});
      clearAppIntent();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appIntent]);

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draftText.trim()) return;
    const msg: SmsMessage = {
      id: `sms-${Date.now()}`,
      threadId: activeThread.id,
      sender: 'me',
      text: draftText.trim(),
      timestamp: new Date().toISOString(),
      deliveryStatus: 'local_only_no_carrier',
    };
    const updated: SmsThread = {
      ...activeThread,
      updatedAt: msg.timestamp,
      messages: [...activeThread.messages, msg],
    };
    await putRecord('sms_threads', updated);
    setThreads((prev) =>
      [updated, ...prev.filter((t) => t.id !== updated.id)].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      )
    );
    setDraftText('');
  };

  const handleDeleteThread = async (id: string) => {
    await deleteRecord('sms_threads', id);
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeThreadId === id) setActiveThreadId(null);
    showToast('Conversation deleted');
  };

  const isDark = prefs.darkMode;

  return (
    <div className={`h-full flex flex-col ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      {/* Transparent SMS Gateway Notice */}
      <div
        className={`px-3 py-2 border-b text-[11px] flex items-start gap-2 shrink-0 ${
          isDark ? 'bg-sky-950/35 border-sky-800/50 text-sky-200' : 'bg-sky-50 border-sky-200 text-sky-900'
        }`}
      >
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-500" />
        <span>
          Local SMS Workspace: Messages are saved in IndexedDB. Real cellular SMS delivery requires an external carrier/SMS gateway provider.
        </span>
      </div>

      {activeThread ? (
        <>
          <div
            className={`px-3 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setActiveThreadId(null)}
                className="p-1.5 rounded-lg hover:bg-slate-800/60 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{activeThread.recipientName}</div>
                <div className="text-[11px] text-slate-400 font-mono truncate">{activeThread.recipientNumber}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleDeleteThread(activeThread.id)}
              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              title="Delete thread"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto android-scroll p-3 space-y-2.5">
            {activeThread.messages.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-10">
                Draft a message below to store it in this local thread.
              </p>
            ) : (
              activeThread.messages.map((m) => (
                <div key={m.id} className="flex flex-col items-end">
                  <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-sky-600 text-white px-3.5 py-2 text-xs leading-relaxed">
                    {m.text}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1">
                    Saved locally (no carrier gateway) ·{' '}
                    {new Date(m.timestamp).toLocaleTimeString(prefs.region.locale, {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSendMessage}
            className={`p-2.5 border-t flex items-center gap-2 shrink-0 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Text message (saved locally)..."
              className={`flex-1 rounded-full px-3.5 py-2 text-xs focus:outline-none ${
                isDark ? 'bg-slate-800 text-white placeholder:text-slate-400' : 'bg-slate-100 text-slate-900'
              }`}
            />
            <button
              type="submit"
              disabled={!draftText.trim()}
              className="p-2 rounded-full bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white cursor-pointer"
              aria-label="Save message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </>
      ) : composingNew ? (
        <div className="flex-1 flex flex-col p-3 space-y-3 overflow-y-auto android-scroll">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setComposingNew(false)}
              className="p-1.5 rounded-lg hover:bg-slate-800/50 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold">New Conversation</span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              openOrCreateThread(newRecipient);
              setNewRecipient('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newRecipient}
              onChange={(e) => setNewRecipient(e.target.value)}
              placeholder="Enter phone number e.g. +1 (212) 555-0199"
              className={`flex-1 rounded-xl px-3 py-2 text-xs border focus:outline-none ${
                isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
            <button
              type="submit"
              disabled={!newRecipient.trim()}
              className="px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              Start
            </button>
          </form>

          <div className="text-xs font-semibold text-slate-400 pt-1">Select from Contacts</div>
          <div className="space-y-1.5">
            {contacts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => openOrCreateThread(c.phone, c.name)}
                className={`w-full p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer ${
                  isDark ? 'bg-slate-900 border-slate-800 hover:bg-slate-800' : 'bg-white border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="w-8 h-8 rounded-full bg-sky-600/20 text-sky-500 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{c.name}</div>
                  <div className="text-[11px] text-slate-400 font-mono">{c.phone}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="relative flex-1 flex flex-col overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between border-b border-slate-800/40">
            <h2 className="text-base font-display font-bold">Messages</h2>
            <button
              type="button"
              onClick={() => setComposingNew(true)}
              className="px-3 py-1.5 rounded-full bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </div>

          <div className="flex-1 overflow-y-auto android-scroll p-3 space-y-2">
            {threads.length === 0 ? (
              <div className="text-center py-14 space-y-2">
                <p className="text-xs text-slate-400">No conversations yet.</p>
                <button
                  type="button"
                  onClick={() => setComposingNew(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Start a conversation
                </button>
              </div>
            ) : (
              threads.map((t) => {
                const lastMsg = t.messages[t.messages.length - 1];
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveThreadId(t.id)}
                    className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
                      isDark ? 'bg-slate-900 border-slate-800 hover:bg-slate-800' : 'bg-white border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {t.recipientName[0]?.toUpperCase() || '#'}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{t.recipientName}</div>
                        <div className="text-xs text-slate-400 truncate">
                          {lastMsg ? lastMsg.text : 'No messages yet'}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-500 shrink-0">
                      {new Date(t.updatedAt).toLocaleDateString(prefs.region.locale)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
