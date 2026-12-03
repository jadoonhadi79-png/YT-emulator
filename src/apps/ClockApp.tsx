import React, { useEffect, useRef, useState } from 'react';
import { AlarmClock, Globe, Hourglass, Pause, Play, Plus, RotateCcw, Timer, Trash2, Flag } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { AlarmItem } from '../types/android';
import { deleteRecord, getAllRecords, putRecord } from '../core/indexedDb';

const US_WORLD_CLOCKS = [
  { label: 'New York (ET)', tz: 'America/New_York' },
  { label: 'Chicago (CT)', tz: 'America/Chicago' },
  { label: 'Denver (MT)', tz: 'America/Denver' },
  { label: 'Los Angeles (PT)', tz: 'America/Los_Angeles' },
  { label: 'Anchorage (AKT)', tz: 'America/Anchorage' },
  { label: 'Honolulu (HT)', tz: 'Pacific/Honolulu' },
  { label: 'London (GMT/BST)', tz: 'Europe/London' },
  { label: 'UTC', tz: 'UTC' },
];

export const ClockApp: React.FC = () => {
  const { prefs, now, showToast } = useDevice();
  const [tab, setTab] = useState<'alarm' | 'clock' | 'stopwatch' | 'timer'>('clock');

  // Alarms
  const [alarms, setAlarms] = useState<AlarmItem[]>([]);
  const [newTime, setNewTime] = useState('08:00');
  const [newLabel, setNewLabel] = useState('');
  const lastTriggeredRef = useRef<string>('');

  // Stopwatch
  const [swRunning, setSwRunning] = useState(false);
  const [swElapsedMs, setSwElapsedMs] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const swStartRef = useRef<number | null>(null);

  // Countdown Timer
  const [timerMinutes, setTimerMinutes] = useState(5);
  const [timerRemainingSec, setTimerRemainingSec] = useState(300);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    getAllRecords<AlarmItem>('alarms')
      .then((rows) => setAlarms(rows.sort((a, b) => a.time.localeCompare(b.time))))
      .catch(() => {});
  }, []);

  // Alarm check against current regional HH:mm
  useEffect(() => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: prefs.region.timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hh = parts.find((p) => p.type === 'hour')?.value || '00';
    const mm = parts.find((p) => p.type === 'minute')?.value || '00';
    const hhmm = `${hh}:${mm}`;
    if (lastTriggeredRef.current === hhmm) return;

    const matched = alarms.find((a) => a.enabled && a.time === hhmm);
    if (matched) {
      lastTriggeredRef.current = hhmm;
      showToast(`Alarm: ${matched.label || matched.time}`);
    }
  }, [now, alarms, prefs.region.timeZone, showToast]);

  // Stopwatch loop
  useEffect(() => {
    if (!swRunning) return;
    swStartRef.current = performance.now() - swElapsedMs;
    const id = window.setInterval(() => {
      if (swStartRef.current !== null) {
        setSwElapsedMs(performance.now() - swStartRef.current);
      }
    }, 30);
    return () => window.clearInterval(id);
  }, [swRunning]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown timer loop
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemainingSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          showToast('Countdown Timer Finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, showToast]);

  const handleAddAlarm = async (e: React.FormEvent) => {
    e.preventDefault();
    const item: AlarmItem = {
      id: `alarm-${Date.now()}`,
      time: newTime,
      label: newLabel.trim() || 'Alarm',
      enabled: true,
      days: ['Daily'],
    };
    await putRecord('alarms', item);
    setAlarms((prev) => [...prev, item].sort((a, b) => a.time.localeCompare(b.time)));
    setNewLabel('');
    showToast(`Alarm set for ${newTime}`);
  };

  const toggleAlarm = async (alarm: AlarmItem) => {
    const updated = { ...alarm, enabled: !alarm.enabled };
    await putRecord('alarms', updated);
    setAlarms((prev) => prev.map((a) => (a.id === alarm.id ? updated : a)));
  };

  const removeAlarm = async (id: string) => {
    await deleteRecord('alarms', id);
    setAlarms((prev) => prev.filter((a) => a.id !== id));
  };

  const formatSw = (ms: number) => {
    const totalCs = Math.floor(ms / 10);
    const cs = totalCs % 100;
    const totalSec = Math.floor(totalCs / 100);
    const sec = totalSec % 60;
    const min = Math.floor(totalSec / 60);
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  };

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0
      ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const liveClockStr = new Intl.DateTimeFormat(prefs.region.locale, {
    timeZone: prefs.region.timeZone,
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: prefs.region.timeFormat === '12h',
  }).format(now);

  const liveDateStr = new Intl.DateTimeFormat(prefs.region.locale, {
    timeZone: prefs.region.timeZone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(now);

  const isDark = prefs.darkMode;

  return (
    <div className={`h-full flex flex-col ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      <div className="flex-1 overflow-y-auto android-scroll p-4">
        {tab === 'clock' && (
          <div className="space-y-4">
            <div className="text-center py-4">
              <div className="text-4xl font-display font-bold tabular-nums tracking-tight">{liveClockStr}</div>
              <div className="text-xs text-slate-400 mt-1">{liveDateStr}</div>
              <div className="text-[11px] text-indigo-400 mt-1">{prefs.region.timeZone}</div>
            </div>

            <div className="text-xs font-semibold text-slate-400">US & World Clocks</div>
            <div className="space-y-2">
              {US_WORLD_CLOCKS.map((wc) => {
                const t = new Intl.DateTimeFormat(prefs.region.locale, {
                  timeZone: wc.tz,
                  hour: 'numeric',
                  minute: '2-digit',
                  hour12: prefs.region.timeFormat === '12h',
                }).format(now);
                return (
                  <div
                    key={wc.tz}
                    className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between ${
                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                    }`}
                  >
                    <span className="text-xs font-medium">{wc.label}</span>
                    <span className="text-sm font-mono font-semibold tabular-nums">{t}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'alarm' && (
          <div className="space-y-4">
            <form
              onSubmit={handleAddAlarm}
              className={`p-3 rounded-2xl border space-y-2 ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div className="text-xs font-semibold">Add Alarm</div>
              <div className="flex gap-2">
                <input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs border ${
                    isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                />
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Label (optional)"
                  className={`flex-1 px-2.5 py-1.5 rounded-xl text-xs border ${
                    isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {alarms.map((a) => (
                <div
                  key={a.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between ${
                    isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                  }`}
                >
                  <div>
                    <div className="text-xl font-mono font-bold tabular-nums">{a.time}</div>
                    <div className="text-xs text-slate-400">{a.label}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleAlarm(a)}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                        a.enabled ? 'bg-indigo-600' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                          a.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeAlarm(a.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'stopwatch' && (
          <div className="flex flex-col items-center space-y-5 pt-6">
            <div className="text-4xl font-mono font-bold tabular-nums">{formatSw(swElapsedMs)}</div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSwRunning((r) => !r)}
                className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {swRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {swRunning ? 'Pause' : 'Start'}
              </button>
              <button
                type="button"
                disabled={!swRunning}
                onClick={() => setLaps((prev) => [swElapsedMs, ...prev])}
                className="px-4 py-2.5 rounded-full bg-slate-800 text-white text-xs font-semibold disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" /> Lap
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwRunning(false);
                  setSwElapsedMs(0);
                  setLaps([]);
                }}
                className="p-2.5 rounded-full bg-slate-800 text-slate-300 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {laps.length > 0 && (
              <div className="w-full space-y-1.5 pt-2">
                {laps.map((lapMs, idx) => (
                  <div
                    key={idx}
                    className={`px-3 py-2 rounded-xl border flex justify-between text-xs font-mono tabular-nums ${
                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                    }`}
                  >
                    <span className="text-slate-400">Lap {laps.length - idx}</span>
                    <span>{formatSw(lapMs)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'timer' && (
          <div className="flex flex-col items-center space-y-5 pt-6">
            <div className="text-4xl font-mono font-bold tabular-nums">{formatTimer(timerRemainingSec)}</div>

            <div className="flex items-center gap-2">
              {[1, 5, 10, 25].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerMinutes(m);
                    setTimerRemainingSec(m * 60);
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer ${
                    timerMinutes === m ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={timerRemainingSec === 0}
                onClick={() => setTimerRunning((r) => !r)}
                className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {timerRunning ? 'Pause' : 'Start'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerRemainingSec(timerMinutes * 60);
                }}
                className="p-2.5 rounded-full bg-slate-800 text-slate-300 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Tabs */}
      <div
        className={`grid grid-cols-4 border-t text-[11px] font-medium ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <button
          type="button"
          onClick={() => setTab('alarm')}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            tab === 'alarm' ? 'text-indigo-500' : 'text-slate-400'
          }`}
        >
          <AlarmClock className="w-4 h-4" />
          Alarm
        </button>
        <button
          type="button"
          onClick={() => setTab('clock')}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            tab === 'clock' ? 'text-indigo-500' : 'text-slate-400'
          }`}
        >
          <Globe className="w-4 h-4" />
          Clock
        </button>
        <button
          type="button"
          onClick={() => setTab('stopwatch')}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            tab === 'stopwatch' ? 'text-indigo-500' : 'text-slate-400'
          }`}
        >
          <Timer className="w-4 h-4" />
          Stopwatch
        </button>
        <button
          type="button"
          onClick={() => setTab('timer')}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            tab === 'timer' ? 'text-indigo-500' : 'text-slate-400'
          }`}
        >
          <Hourglass className="w-4 h-4" />
          Timer
        </button>
      </div>
    </div>
  );
};
