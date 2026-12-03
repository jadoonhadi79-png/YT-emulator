import React from 'react';
import {
  Wifi,
  WifiOff,
  Bluetooth,
  MapPin,
  Moon,
  Sun,
  RotateCw,
  Settings,
  SunMedium,
  Volume2,
  X,
  Activity,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';

export const QuickSettingsShade: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    quickSettingsOpen,
    setQuickSettingsOpen,
    launchApp,
    now,
    googleUser,
    isOnline,
  } = useDevice();

  if (!quickSettingsOpen) return null;

  const formattedDate = new Intl.DateTimeFormat(prefs.region.locale, {
    timeZone: prefs.region.timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(now);

  return (
    <div className="absolute inset-0 top-9 z-40 flex flex-col bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-slate-900/95 text-slate-100 rounded-b-3xl p-4 shadow-2xl border-b border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-white">{formattedDate}</p>
            <p className="text-[11px] text-slate-400">
              {prefs.region.country} · {prefs.region.timeZone}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => launchApp('settings')}
              className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              title="Device Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setQuickSettingsOpen(false)}
              className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              title="Close shade"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Tiles Grid */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => updatePrefs({ wifiEnabled: !prefs.wifiEnabled })}
            className={`flex items-center gap-2.5 p-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
              prefs.wifiEnabled && isOnline
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            {prefs.wifiEnabled ? <Wifi className="w-4 h-4 shrink-0" /> : <WifiOff className="w-4 h-4 shrink-0" />}
            <div className="min-w-0">
              <div className="text-xs truncate">Wi-Fi</div>
              <div className="text-[10px] opacity-80 truncate">
                {prefs.wifiEnabled ? (isOnline ? 'Connected' : 'No Internet') : 'Off'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => updatePrefs({ bluetoothEnabled: !prefs.bluetoothEnabled })}
            className={`flex items-center gap-2.5 p-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
              prefs.bluetoothEnabled ? 'bg-sky-500 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Bluetooth className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs truncate">Bluetooth</div>
              <div className="text-[10px] opacity-80 truncate">{prefs.bluetoothEnabled ? 'On' : 'Off'}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => updatePrefs({ locationEnabled: !prefs.locationEnabled })}
            className={`flex items-center gap-2.5 p-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
              prefs.locationEnabled ? 'bg-sky-500 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs truncate">Location</div>
              <div className="text-[10px] opacity-80 truncate">{prefs.locationEnabled ? 'Allowed' : 'Paused'}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => updatePrefs({ darkMode: !prefs.darkMode })}
            className={`flex items-center gap-2.5 p-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
              prefs.darkMode ? 'bg-indigo-500 text-white font-semibold' : 'bg-slate-800 text-slate-300'
            }`}
          >
            {prefs.darkMode ? <Moon className="w-4 h-4 shrink-0" /> : <Sun className="w-4 h-4 shrink-0" />}
            <div className="min-w-0">
              <div className="text-xs truncate">Theme</div>
              <div className="text-[10px] opacity-80 truncate">{prefs.darkMode ? 'Dark' : 'Light'}</div>
            </div>
          </button>
        </div>

        {/* Sliders */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-2.5">
            <SunMedium className="w-4 h-4 text-amber-400 shrink-0" />
            <input
              type="range"
              min={30}
              max={100}
              value={prefs.brightness}
              onChange={(e) => updatePrefs({ brightness: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
              aria-label="Screen brightness"
            />
            <span className="text-[11px] font-mono w-8 text-right text-slate-400">{prefs.brightness}%</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Volume2 className="w-4 h-4 text-sky-400 shrink-0" />
            <input
              type="range"
              min={0}
              max={100}
              value={prefs.volume}
              onChange={(e) => updatePrefs({ volume: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
              aria-label="Media volume"
            />
            <span className="text-[11px] font-mono w-8 text-right text-slate-400">{prefs.volume}%</span>
          </div>
        </div>

        {/* Quick Actions Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
          <button
            type="button"
            onClick={() =>
              updatePrefs({ orientation: prefs.orientation === 'portrait' ? 'landscape' : 'portrait' })
            }
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            {prefs.orientation === 'portrait' ? 'Rotate Landscape' : 'Rotate Portrait'}
          </button>
          <button
            type="button"
            onClick={() => launchApp('diagnostics')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-rose-300 cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5" />
            Diagnostics
          </button>
        </div>

        {/* Account Summary */}
        <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1">
          <span>Google: {googleUser?.email || 'Not signed in'}</span>
          <button
            type="button"
            onClick={() => launchApp('google_account')}
            className="text-sky-400 hover:underline cursor-pointer"
          >
            Manage
          </button>
        </div>
      </div>

      {/* Tap outside to dismiss */}
      <div className="flex-1" onClick={() => setQuickSettingsOpen(false)} />
    </div>
  );
};
