import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { LocalCalendarEvent } from '../types/android';
import { deleteRecord, getAllRecords, putRecord } from '../core/indexedDb';
import { googleApiFetch } from '../core/authManager';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { ConfirmActionModal } from '../components/ConfirmActionModal';

export const CalendarApp: React.FC = () => {
  const { prefs, googleToken, connectGoogle, authLoading, showToast } = useDevice();
  const [viewDate, setViewDate] = useState(() => new Date());
  const [selectedDateStr, setSelectedDateStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [localEvents, setLocalEvents] = useState<LocalCalendarEvent[]>([]);
  const [googleEvents, setGoogleEvents] = useState<LocalCalendarEvent[]>([]);
  const [syncing, setSyncing] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('09:00');
  const [location, setLocation] = useState('');
  const [reminder, setReminder] = useState(15);
  const [saveToGoogle, setSaveToGoogle] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    destructive?: boolean;
    action: () => Promise<void>;
  } | null>(null);

  const loadLocal = useCallback(async () => {
    const rows = await getAllRecords<LocalCalendarEvent>('calendar_events');
    setLocalEvents(rows);
  }, []);

  const syncGoogleCalendar = useCallback(async () => {
    if (!googleToken) return;
    setSyncing(true);
    try {
      const startOfMonth = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1).toISOString();
      const endOfMonth = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0, 23, 59, 59).toISOString();
      const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
        startOfMonth
      )}&timeMax=${encodeURIComponent(endOfMonth)}&singleEvents=true&orderBy=startTime`;
      const res = await googleApiFetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Calendar API failed');
      const mapped: LocalCalendarEvent[] = (data.items || []).map((ev: any) => {
        const startRaw = ev.start?.dateTime || ev.start?.date || '';
        const date = startRaw.slice(0, 10);
        const t = ev.start?.dateTime
          ? new Date(ev.start.dateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : 'All day';
        return {
          id: ev.id,
          title: ev.summary || '(Untitled Event)',
          date,
          time: t,
          location: ev.location || '',
          reminderMinutes: 10,
          description: ev.description || '',
          source: 'google',
        };
      });
      setGoogleEvents(mapped);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Calendar sync failed');
    } finally {
      setSyncing(false);
    }
  }, [googleToken, viewDate, showToast]);

  useEffect(() => {
    loadLocal().catch(() => {});
  }, [loadLocal]);

  useEffect(() => {
    if (googleToken) syncGoogleCalendar();
  }, [googleToken, syncGoogleCalendar]);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const allEvents = [...localEvents, ...googleEvents];
  const dayEvents = allEvents.filter((e) => e.date === selectedDateStr);

  const createEvent = async () => {
    if (!title.trim()) return;
    if (saveToGoogle && googleToken) {
      const startIso = new Date(`${selectedDateStr}T${time}:00`).toISOString();
      const endIso = new Date(new Date(`${selectedDateStr}T${time}:00`).getTime() + 60 * 60 * 1000).toISOString();
      const res = await googleApiFetch(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            summary: title.trim(),
            location: location.trim() || undefined,
            start: { dateTime: startIso, timeZone: prefs.region.timeZone },
            end: { dateTime: endIso, timeZone: prefs.region.timeZone },
            reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: reminder }] },
          }),
        }
      );
      const d = await res.json();
      if (!res.ok) throw new Error(d.error?.message || 'Failed to create Google Calendar event');
      showToast('Event created in Google Calendar');
      syncGoogleCalendar();
    } else {
      const newEv: LocalCalendarEvent = {
        id: `ev-${Date.now()}`,
        title: title.trim(),
        date: selectedDateStr,
        time,
        location: location.trim(),
        reminderMinutes: reminder,
        source: 'local',
      };
      await putRecord('calendar_events', newEv);
      await loadLocal();
      showToast('Event saved locally');
    }
    setCreateOpen(false);
    setTitle('');
    setLocation('');
  };

  const removeEvent = async (ev: LocalCalendarEvent) => {
    if (ev.source === 'google') {
      const res = await googleApiFetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(ev.id)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error('Failed to delete Google Calendar event');
      syncGoogleCalendar();
    } else {
      await deleteRecord('calendar_events', ev.id);
      await loadLocal();
    }
    showToast('Event removed');
  };

  return (
    <div className="relative flex flex-col h-full bg-slate-950 text-slate-100">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-sky-400" />
          <span className="text-sm font-semibold">
            {viewDate.toLocaleDateString(prefs.region.locale, { month: 'long', year: 'numeric' })}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month - 1, 1))}
            className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewDate(new Date(year, month + 1, 1))}
            className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {googleToken && (
            <button
              type="button"
              onClick={syncGoogleCalendar}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-sky-400 cursor-pointer"
              title="Sync Google Calendar"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Month Grid */}
      <div className="p-3 border-b border-slate-800">
        <div className="grid grid-cols-7 text-center text-[10px] font-semibold text-slate-500 mb-1.5">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
            <div key={`empty-${idx}`} />
          ))}
          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const dayNum = idx + 1;
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            const hasEvents = allEvents.some((e) => e.date === dateStr);
            const selected = selectedDateStr === dateStr;
            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => setSelectedDateStr(dateStr)}
                className={`h-8 rounded-xl flex flex-col items-center justify-center relative cursor-pointer tabular-nums ${
                  selected ? 'bg-sky-600 text-white font-bold' : 'hover:bg-slate-900 text-slate-200'
                }`}
              >
                <span>{dayNum}</span>
                {hasEvents && (
                  <span className={`w-1 h-1 rounded-full ${selected ? 'bg-white' : 'bg-sky-400'}`} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Agenda */}
      <div className="flex-1 overflow-y-auto android-scroll p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300">
            Agenda · {selectedDateStr}
          </span>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Event
          </button>
        </div>

        {!googleToken && (
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">Sync live Google Calendar events</span>
            <GoogleSignInButton
              onClick={() => connectGoogle(true).catch(() => {})}
              loading={authLoading}
              label="Connect"
              className="!h-8 !px-3 !text-xs"
            />
          </div>
        )}

        {dayEvents.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No events scheduled for this day.</p>
        ) : (
          dayEvents.map((ev) => (
            <div
              key={`${ev.source}-${ev.id}`}
              className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-2"
            >
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <span className="truncate">{ev.title}</span>
                  <span className="text-[10px] text-sky-400 font-normal">
                    {ev.source === 'google' ? 'Google' : 'Local'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {ev.time}
                  </span>
                  {ev.location && (
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3" /> {ev.location}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    title: 'Delete Event?',
                    description: `Remove "${ev.title}" from ${ev.source === 'google' ? 'Google Calendar' : 'local calendar'}?`,
                    destructive: true,
                    action: () => removeEvent(ev),
                  })
                }
                className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Create Event Modal */}
      {createOpen && (
        <div className="absolute inset-0 z-40 bg-slate-950 p-4 flex flex-col space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h4 className="text-sm font-semibold">New Event ({selectedDateStr})</h4>
            <button type="button" onClick={() => setCreateOpen(false)} className="text-xs text-slate-400 cursor-pointer">
              Cancel
            </button>
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Event title"
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
          />
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
          />
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Location (optional)"
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs focus:outline-none"
          />
          <label className="text-xs text-slate-400 flex items-center justify-between">
            <span>Reminder before event (min):</span>
            <select
              value={reminder}
              onChange={(e) => setReminder(Number(e.target.value))}
              className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-white"
            >
              <option value={5}>5 min</option>
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
              <option value={60}>1 hour</option>
            </select>
          </label>
          {googleToken && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={saveToGoogle}
                onChange={(e) => setSaveToGoogle(e.target.checked)}
              />
              Save directly to Google Calendar
            </label>
          )}
          <button
            type="button"
            disabled={!title.trim()}
            onClick={() => {
              if (saveToGoogle && googleToken) {
                setConfirmState({
                  title: 'Add Event to Google Calendar?',
                  description: `Create "${title}" on ${selectedDateStr} at ${time} in your primary Google Calendar?`,
                  action: createEvent,
                });
              } else {
                createEvent().catch((e) => showToast(e.message));
              }
            }}
            className="mt-auto py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
          >
            Save Event
          </button>
        </div>
      )}

      {confirmState && (
        <ConfirmActionModal
          open={true}
          title={confirmState.title}
          description={confirmState.description}
          destructive={confirmState.destructive}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => {
            const fn = confirmState.action;
            setConfirmState(null);
            fn().catch((e) => showToast(e instanceof Error ? e.message : 'Calendar action failed'));
          }}
        />
      )}
    </div>
  );
};
