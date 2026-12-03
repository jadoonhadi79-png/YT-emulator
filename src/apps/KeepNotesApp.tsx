import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Search, Pin, Trash2, ArrowLeft, Check } from 'lucide-react';
import { NoteItem } from '../types/android';
import { deleteRecord, getAllRecords, putRecord } from '../core/indexedDb';
import { useDevice } from '../core/DeviceContext';

const NOTE_COLORS: Record<NoteItem['color'], string> = {
  default: 'bg-slate-900 border-slate-800',
  amber: 'bg-amber-950/60 border-amber-700/40',
  sky: 'bg-sky-950/60 border-sky-700/40',
  emerald: 'bg-emerald-950/60 border-emerald-700/40',
  rose: 'bg-rose-950/60 border-rose-700/40',
};

export const KeepNotesApp: React.FC = () => {
  const { showToast } = useDevice();
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [search, setSearch] = useState('');
  const [activeNote, setActiveNote] = useState<NoteItem | null>(null);
  const [saveIndicator, setSaveIndicator] = useState('Saved');

  const loadNotes = useCallback(async () => {
    const rows = await getAllRecords<NoteItem>('notes');
    setNotes(
      rows.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      })
    );
  }, []);

  useEffect(() => {
    loadNotes().catch(() => {});
  }, [loadNotes]);

  // Auto-save active note on edits
  useEffect(() => {
    if (!activeNote) return;
    setSaveIndicator('Saving...');
    const timer = window.setTimeout(async () => {
      const updated = { ...activeNote, updatedAt: new Date().toISOString() };
      await putRecord('notes', updated);
      await loadNotes();
      setSaveIndicator('Auto-saved');
    }, 350);
    return () => window.clearTimeout(timer);
  }, [activeNote?.title, activeNote?.body, activeNote?.color, activeNote?.pinned]);

  const createNote = async () => {
    const fresh: NoteItem = {
      id: `note-${Date.now()}`,
      title: '',
      body: '',
      color: 'default',
      pinned: false,
      updatedAt: new Date().toISOString(),
    };
    await putRecord('notes', fresh);
    await loadNotes();
    setActiveNote(fresh);
  };

  const removeNote = async (id: string) => {
    await deleteRecord('notes', id);
    await loadNotes();
    setActiveNote(null);
    showToast('Note deleted');
  };

  const filtered = notes.filter((n) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q);
  });

  if (activeNote) {
    return (
      <div className={`h-full flex flex-col p-3.5 text-slate-100 ${NOTE_COLORS[activeNote.color]}`}>
        <div className="flex items-center justify-between pb-2 border-b border-white/10">
          <button
            type="button"
            onClick={() => setActiveNote(null)}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
            <Check className="w-3 h-3 text-emerald-400" />
            {saveIndicator}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveNote({ ...activeNote, pinned: !activeNote.pinned })}
              className={`p-1.5 rounded-lg hover:bg-white/10 cursor-pointer ${
                activeNote.pinned ? 'text-amber-400' : 'text-slate-400'
              }`}
              title="Pin note"
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => removeNote(activeNote.id)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-rose-400 cursor-pointer"
              title="Delete note"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <input
          type="text"
          value={activeNote.title}
          onChange={(e) => setActiveNote({ ...activeNote, title: e.target.value })}
          placeholder="Title"
          className="mt-3 bg-transparent text-base font-bold focus:outline-none"
        />
        <textarea
          value={activeNote.body}
          onChange={(e) => setActiveNote({ ...activeNote, body: e.target.value })}
          placeholder="Start typing your note (auto-saved)..."
          className="flex-1 mt-2 bg-transparent text-xs leading-relaxed resize-none focus:outline-none"
        />

        <div className="flex items-center gap-2 pt-2 border-t border-white/10">
          {(Object.keys(NOTE_COLORS) as NoteItem['color'][]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setActiveNote({ ...activeNote, color: c })}
              className={`w-6 h-6 rounded-full border cursor-pointer ${NOTE_COLORS[c]} ${
                activeNote.color === c ? 'ring-2 ring-white' : ''
              }`}
              aria-label={`Color ${c}`}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-full bg-slate-950 text-slate-100">
      <div className="p-3 border-b border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Keep Notes</h3>
          <button
            type="button"
            onClick={createNote}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> New Note
          </button>
        </div>
        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes..."
            className="flex-1 bg-transparent text-xs focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto android-scroll p-3 grid grid-cols-2 gap-2.5 content-start">
        {filtered.length === 0 ? (
          <div className="col-span-2 text-xs text-slate-500 text-center py-10">
            No notes yet. Tap New Note to start.
          </div>
        ) : (
          filtered.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setActiveNote(n)}
              className={`p-3 rounded-2xl border text-left space-y-1.5 cursor-pointer ${NOTE_COLORS[n.color]}`}
            >
              <div className="flex items-center justify-between gap-1">
                <h4 className="text-xs font-semibold truncate">{n.title || 'Untitled'}</h4>
                {n.pinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
              </div>
              <p className="text-[11px] text-slate-300 line-clamp-4 leading-relaxed">
                {n.body || 'Empty note'}
              </p>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
