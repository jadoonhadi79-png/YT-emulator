import React from 'react';
import { Wifi, WifiOff, Battery, BatteryCharging, Mail, MessageSquare, AlertCircle, Signal } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';

export const StatusBar: React.FC = () => {
  const {
    prefs,
    now,
    batteryLevel,
    batteryCharging,
    isOnline,
    unreadBadges,
    quickSettingsOpen,
    setQuickSettingsOpen,
    activeApp,
  } = useDevice();

  let timeStr = '';
  let dateStr = '';
  try {
    timeStr = new Intl.DateTimeFormat(prefs.region.locale, {
      timeZone: prefs.region.timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: prefs.region.timeFormat === '12h',
    }).format(now);

    dateStr = new Intl.DateTimeFormat(prefs.region.locale, {
      timeZone: prefs.region.timeZone,
      month: 'short',
      day: 'numeric',
    }).format(now);
  } catch {
    timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    dateStr = now.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  const isLightHeader = activeApp !== null && !prefs.darkMode;
  const textClass = isLightHeader ? 'text-slate-900' : 'text-white';

  return (
    <button
      type="button"
      onClick={() => setQuickSettingsOpen(!quickSettingsOpen)}
      title="Open Quick Settings & Notifications"
      className={`w-full h-9 px-5 flex items-center justify-between text-[11px] font-medium select-none shrink-0 z-30 transition-colors cursor-pointer ${
        activeApp === null
          ? 'bg-gradient-to-b from-black/55 to-transparent text-white'
          : prefs.darkMode
          ? 'bg-slate-950/95 text-slate-100 border-b border-slate-800/70'
          : 'bg-white/95 text-slate-900 border-b border-slate-200/80'
      }`}
    >
      {/* Left: Time, Date & Notification icons */}
      <div className={`flex items-center gap-2 ${textClass}`}>
        <span className="font-semibold tabular-nums tracking-tight">{timeStr}</span>
        <span className="opacity-65 text-[10px] hidden sm:inline">{dateStr}</span>
        {(unreadBadges.gmail || 0) > 0 && (
          <Mail className="w-3 h-3 text-rose-400" aria-label="Unread Gmail" />
        )}
        {(unreadBadges.messages || 0) > 0 && (
          <MessageSquare className="w-3 h-3 text-sky-400" aria-label="Unread Messages" />
        )}
        {(unreadBadges.diagnostics || 0) > 0 && (
          <AlertCircle className="w-3 h-3 text-amber-400" aria-label="Diagnostic Alert" />
        )}
      </div>

      {/* Center: Punch-hole camera space */}
      <div className="w-4 h-4 rounded-full bg-black ring-1 ring-slate-800/90 shadow-inner mx-auto pointer-events-none" />

      {/* Right: Signal, Wi-Fi, Battery */}
      <div className={`flex items-center gap-1.5 ${textClass}`}>
        <span className="text-[10px] opacity-75 font-mono">{prefs.region.countryCode}</span>
        <Signal className="w-3.5 h-3.5 opacity-90" />
        {isOnline && prefs.wifiEnabled ? (
          <Wifi className="w-3.5 h-3.5" />
        ) : (
          <WifiOff className="w-3.5 h-3.5 text-amber-400" />
        )}
        <div className="flex items-center gap-0.5 tabular-nums">
          {batteryCharging ? (
            <BatteryCharging className="w-4 h-4 text-emerald-400" />
          ) : (
            <Battery className="w-4 h-4" />
          )}
          <span className="text-[10px]">{batteryLevel !== null ? `${batteryLevel}%` : 'AC'}</span>
        </div>
      </div>
    </button>
  );
};
