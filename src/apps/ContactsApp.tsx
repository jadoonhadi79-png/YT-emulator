import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Plus,
  Star,
  Phone,
  MessageSquare,
  Mail,
  Trash2,
  Edit3,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { ContactItem } from '../types/android';
import { deleteRecord, getAllRecords, putRecord } from '../core/indexedDb';
import { googleApiFetch } from '../core/authManager';
import { ConfirmActionModal } from '../components/ConfirmActionModal';

export const ContactsApp: React.FC = () => {
  const { googleToken, sendAppIntent, showToast } = useDevice();
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'favorites'>('all');
  const [selected, setSelected] = useState<ContactItem | null>(null);
  const [editing, setEditing] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<ContactItem | null>(null);

  const loadContacts = useCallback(async () => {
    const rows = await getAllRecords<ContactItem>('contacts');
    setContacts(rows.sort((a, b) => a.name.localeCompare(b.name)));
  }, []);

  useEffect(() => {
    loadContacts().catch(() => {});
  }, [loadContacts]);

  const syncGoogleContacts = async () => {
    if (!googleToken) {
      showToast('Connect Google Account to sync Google Contacts');
      return;
    }
    setSyncing(true);
    try {
      const res = await googleApiFetch(
        'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations&pageSize=50'
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'People API failed');
      const conns = data.connections || [];
      let count = 0;
      for (const p of conns) {
        const name = p.names?.[0]?.displayName;
        if (!name) continue;
        const c: ContactItem = {
          id: `g-${p.resourceName.replace(/[^a-zA-Z0-9]/g, '_')}`,
          name,
          phone: p.phoneNumbers?.[0]?.value || '',
          email: p.emailAddresses?.[0]?.value || '',
          company: p.organizations?.[0]?.name || '',
          favorite: false,
          source: 'google',
          updatedAt: new Date().toISOString(),
        };
        await putRecord('contacts', c);
        count++;
      }
      await loadContacts();
      showToast(`Synced ${count} Google Contacts`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const openEditor = (c?: ContactItem) => {
    setFormName(c?.name || '');
    setFormPhone(c?.phone || '');
    setFormEmail(c?.email || '');
    setFormCompany(c?.company || '');
    setFormNotes(c?.notes || '');
    setEditing(true);
  };

  const saveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    const item: ContactItem = {
      id: selected?.id || `c-${Date.now()}`,
      name: formName.trim(),
      phone: formPhone.trim(),
      email: formEmail.trim(),
      company: formCompany.trim(),
      notes: formNotes.trim(),
      favorite: selected?.favorite ?? false,
      source: selected?.source ?? 'local',
      updatedAt: new Date().toISOString(),
    };
    await putRecord('contacts', item);
    await loadContacts();
    setSelected(item);
    setEditing(false);
    showToast('Contact saved');
  };

  const toggleFavorite = async (c: ContactItem) => {
    const updated = { ...c, favorite: !c.favorite, updatedAt: new Date().toISOString() };
    await putRecord('contacts', updated);
    await loadContacts();
    if (selected?.id === c.id) setSelected(updated);
  };

  const filtered = contacts.filter((c) => {
    if (tab === 'favorites' && !c.favorite) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q)
    );
  });

  if (editing) {
    return (
      <form onSubmit={saveContact} className="h-full flex flex-col bg-slate-950 text-slate-100 p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h3 className="text-sm font-semibold">{selected ? 'Edit Contact' : 'New Contact'}</h3>
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-slate-400 cursor-pointer">
            Cancel
          </button>
        </div>
        <input
          type="text"
          value={formName}
          onChange={(e) => setFormName(e.target.value)}
          placeholder="Full Name *"
          required
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
        />
        <input
          type="tel"
          value={formPhone}
          onChange={(e) => setFormPhone(e.target.value)}
          placeholder="Phone (e.g. +1 212 555 0199)"
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
        />
        <input
          type="email"
          value={formEmail}
          onChange={(e) => setFormEmail(e.target.value)}
          placeholder="Email address"
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
        />
        <input
          type="text"
          value={formCompany}
          onChange={(e) => setFormCompany(e.target.value)}
          placeholder="Company / Organization"
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
        />
        <textarea
          value={formNotes}
          onChange={(e) => setFormNotes(e.target.value)}
          placeholder="Notes"
          rows={3}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none resize-none"
        />
        <button
          type="submit"
          className="mt-auto py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
        >
          Save Contact
        </button>
      </form>
    );
  }

  if (selected) {
    return (
      <div className="relative h-full flex flex-col bg-slate-950 text-slate-100">
        <div className="p-3 border-b border-slate-800 flex items-center justify-between">
          <button type="button" onClick={() => setSelected(null)} className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => toggleFavorite(selected)} className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer">
              <Star className={`w-4 h-4 ${selected.favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`} />
            </button>
            <button type="button" onClick={() => openEditor(selected)} className="p-1.5 rounded-lg hover:bg-slate-800 text-sky-400 cursor-pointer">
              <Edit3 className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => setConfirmDelete(selected)} className="p-1.5 rounded-lg hover:bg-slate-800 text-rose-400 cursor-pointer">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto android-scroll">
          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-full bg-sky-600 text-white text-2xl font-bold flex items-center justify-center mx-auto">
              {selected.name[0]?.toUpperCase()}
            </div>
            <h3 className="text-base font-bold">{selected.name}</h3>
            {selected.company && <p className="text-xs text-slate-400">{selected.company}</p>}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!selected.phone}
              onClick={() =>
                sendAppIntent({ target: 'phone', phoneNumber: selected.phone, recipientName: selected.name })
              }
              className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-emerald-500/40 disabled:opacity-40 flex flex-col items-center gap-1 text-[11px] cursor-pointer"
            >
              <Phone className="w-4 h-4 text-emerald-400" />
              Call
            </button>
            <button
              type="button"
              disabled={!selected.phone}
              onClick={() =>
                sendAppIntent({ target: 'messages', phoneNumber: selected.phone, recipientName: selected.name })
              }
              className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-sky-500/40 disabled:opacity-40 flex flex-col items-center gap-1 text-[11px] cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-sky-400" />
              Text
            </button>
            <button
              type="button"
              disabled={!selected.email}
              onClick={() => sendAppIntent({ target: 'gmail' })}
              className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-rose-500/40 disabled:opacity-40 flex flex-col items-center gap-1 text-[11px] cursor-pointer"
            >
              <Mail className="w-4 h-4 text-rose-400" />
              Email
            </button>
          </div>

          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5 text-xs">
            <div>
              <div className="text-[10px] text-slate-500">Phone</div>
              <div className="font-mono mt-0.5">{selected.phone || 'Not provided'}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">Email</div>
              <div className="mt-0.5">{selected.email || 'Not provided'}</div>
            </div>
            {selected.notes && (
              <div>
                <div className="text-[10px] text-slate-500">Notes</div>
                <div className="mt-0.5 text-slate-300">{selected.notes}</div>
              </div>
            )}
          </div>
        </div>

        {confirmDelete && (
          <ConfirmActionModal
            open={true}
            title="Delete Contact?"
            description={`Remove ${confirmDelete.name} from device contacts?`}
            destructive={true}
            onCancel={() => setConfirmDelete(null)}
            onConfirm={async () => {
              await deleteRecord('contacts', confirmDelete.id);
              setConfirmDelete(null);
              setSelected(null);
              loadContacts();
              showToast('Contact deleted');
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 relative">
      <div className="p-3 border-b border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Contacts ({contacts.length})</h3>
          <div className="flex items-center gap-1.5">
            {googleToken && (
              <button
                type="button"
                onClick={syncGoogleContacts}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                Sync
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                openEditor();
              }}
              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contacts..."
            className="flex-1 bg-transparent text-xs focus:outline-none"
          />
        </div>

        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setTab('all')}
            className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
              tab === 'all' ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-400'
            }`}
          >
            All Contacts
          </button>
          <button
            type="button"
            onClick={() => setTab('favorites')}
            className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
              tab === 'favorites' ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-400'
            }`}
          >
            Favorites
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto android-scroll divide-y divide-slate-800/70">
        {filtered.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-10">No contacts found.</p>
        ) : (
          filtered.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelected(c)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-900 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-slate-800 text-sky-400 text-xs font-bold flex items-center justify-center shrink-0">
                  {c.name[0]?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{c.name}</div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {c.phone || c.email || 'No contact info'}
                  </div>
                </div>
              </div>
              {c.favorite && <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />}
            </button>
          ))
        )}
      </div>
    </div>
  );
};
