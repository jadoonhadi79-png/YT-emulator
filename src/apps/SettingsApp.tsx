import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ChevronRight,
  Download,
  Globe,
  HardDrive,
  Info,
  MapPin,
  Monitor,
  RefreshCw,
  Shield,
  Smartphone,
  Upload,
  UserCheck,
  Volume2,
  Wifi,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { DEFAULT_USA_REGION, RegionConfig, WALLPAPERS } from '../types/android';
import { ALL_APP_LIST } from '../core/appsRegistry';
import { exportAllDeviceData, getStorageBreakdown, restoreAllDeviceData } from '../core/indexedDb';
import { AppIcon } from '../components/AppIcon';

type SettingsSection =
  | 'root'
  | 'region'
  | 'network'
  | 'display'
  | 'sound'
  | 'accounts'
  | 'apps'
  | 'storage'
  | 'about';

const REGION_PRESETS: Array<{ label: string; config: Partial<RegionConfig> }> = [
  {
    label: 'United States — New York (East Coast)',
    config: {
      ...DEFAULT_USA_REGION,
    },
  },
  {
    label: 'United States — Los Angeles (Pacific)',
    config: {
      country: 'United States',
      countryCode: 'US',
      regionLabel: 'Los Angeles, CA (Pacific)',
      locale: 'en-US',
      language: 'English (United States)',
      timeZone: 'America/Los_Angeles',
      dateFormat: 'MM/DD/YYYY',
      timeFormat: '12h',
      currency: 'USD',
      temperatureUnit: 'fahrenheit',
      measurementSystem: 'us_customary',
      weatherCity: 'Los Angeles, CA',
      weatherLat: 34.0522,
      weatherLon: -118.2437,
    },
  },
  {
    label: 'United States — Chicago (Central)',
    config: {
      country: 'United States',
      countryCode: 'US',
      regionLabel: 'Chicago, IL (Central)',
      locale: 'en-US',
      language: 'English (United States)',
      timeZone: 'America/Chicago',
      dateFormat: 'MM/DD/YYYY',
      timeFormat: '12h',
      currency: 'USD',
      temperatureUnit: 'fahrenheit',
      measurementSystem: 'us_customary',
      weatherCity: 'Chicago, IL',
      weatherLat: 41.8781,
      weatherLon: -87.6298,
    },
  },
  {
    label: 'United States — Denver (Mountain)',
    config: {
      country: 'United States',
      countryCode: 'US',
      regionLabel: 'Denver, CO (Mountain)',
      locale: 'en-US',
      language: 'English (United States)',
      timeZone: 'America/Denver',
      dateFormat: 'MM/DD/YYYY',
      timeFormat: '12h',
      currency: 'USD',
      temperatureUnit: 'fahrenheit',
      measurementSystem: 'us_customary',
      weatherCity: 'Denver, CO',
      weatherLat: 39.7392,
      weatherLon: -104.9903,
    },
  },
  {
    label: 'United Kingdom — London',
    config: {
      country: 'United Kingdom',
      countryCode: 'GB',
      regionLabel: 'London, UK',
      locale: 'en-GB',
      language: 'English (United Kingdom)',
      timeZone: 'Europe/London',
      dateFormat: 'DD/MM/YYYY',
      timeFormat: '24h',
      currency: 'GBP',
      temperatureUnit: 'celsius',
      measurementSystem: 'metric',
      weatherCity: 'London, UK',
      weatherLat: 51.5072,
      weatherLon: -0.1276,
    },
  },
  {
    label: 'Canada — Toronto',
    config: {
      country: 'Canada',
      countryCode: 'CA',
      regionLabel: 'Toronto, ON',
      locale: 'en-CA',
      language: 'English (Canada)',
      timeZone: 'America/Toronto',
      dateFormat: 'YYYY-MM-DD',
      timeFormat: '12h',
      currency: 'CAD',
      temperatureUnit: 'celsius',
      measurementSystem: 'metric',
      weatherCity: 'Toronto, ON',
      weatherLat: 43.6532,
      weatherLon: -79.3832,
    },
  },
];

export const SettingsApp: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    updateRegion,
    googleUser,
    connectGoogle,
    disconnectGoogle,
    appUser,
    launchApp,
    showToast,
  } = useDevice();

  const [section, setSection] = useState<SettingsSection>('root');
  const [netInfo, setNetInfo] = useState<any>(null);
  const [netLoading, setNetLoading] = useState(false);
  const [geoResult, setGeoResult] = useState<string | null>(null);
  const [storageStats, setStorageStats] = useState<{
    quotaBytes: number | null;
    usageBytes: number | null;
    counts: Record<string, number>;
  } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const loadNetworkStatus = async () => {
    setNetLoading(true);
    try {
      const r = await fetch('/api/network/diagnostics');
      if (r.ok) {
        setNetInfo(await r.json());
      }
    } catch {
      // handled cleanly in UI
    } finally {
      setNetLoading(false);
    }
  };

  useEffect(() => {
    if (section === 'network' && !netInfo) {
      loadNetworkStatus();
    }
    if (section === 'storage') {
      getStorageBreakdown().then(setStorageStats).catch(() => {});
    }
  }, [section, netInfo]);

  const handleCheckGeolocation = () => {
    if (!navigator.geolocation) {
      setGeoResult('Browser Geolocation API is not supported.');
      return;
    }
    setGeoResult('Requesting browser geolocation permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoResult(
          `Browser GPS: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(
            4
          )} (±${Math.round(pos.coords.accuracy)}m)`
        );
      },
      (err) => {
        setGeoResult(`Geolocation error: ${err.message}`);
      },
      { timeout: 8000 }
    );
  };

  const handleExportBackup = async () => {
    const payload = await exportAllDeviceData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `usa-virtual-android-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Device backup exported');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        await restoreAllDeviceData(parsed);
        if (parsed.prefs) {
          updatePrefs(parsed.prefs);
        }
        showToast('Backup restored! Reloading stats...');
        getStorageBreakdown().then(setStorageStats).catch(() => {});
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Invalid backup file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const isDark = prefs.darkMode;
  const cardCls = isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const inputCls = isDark
    ? 'bg-slate-800 border-slate-700 text-white'
    : 'bg-slate-50 border-slate-300 text-slate-900';

  const menuItems: Array<{ id: SettingsSection; title: string; subtitle: string; icon: React.ReactNode; color: string }> = [
    {
      id: 'region',
      title: 'Device Region & Language',
      subtitle: `${prefs.region.country} · ${prefs.region.timeZone} · ${prefs.region.currency}`,
      icon: <Globe className="w-4 h-4 text-white" />,
      color: 'bg-sky-600',
    },
    {
      id: 'network',
      title: 'Network, IP & VPN Verification',
      subtitle: 'Separate device region, browser GPS, and actual public IP',
      icon: <Wifi className="w-4 h-4 text-white" />,
      color: 'bg-emerald-600',
    },
    {
      id: 'display',
      title: 'Display, Wallpaper & Layout',
      subtitle: `${prefs.darkMode ? 'Dark' : 'Light'} theme · ${prefs.orientation} · ${prefs.brightness}% brightness`,
      icon: <Monitor className="w-4 h-4 text-white" />,
      color: 'bg-indigo-600',
    },
    {
      id: 'sound',
      title: 'Sound & Media Volume',
      subtitle: `Device volume ${prefs.volume}%`,
      icon: <Volume2 className="w-4 h-4 text-white" />,
      color: 'bg-amber-600',
    },
    {
      id: 'accounts',
      title: 'Accounts & Google Sign-In',
      subtitle: googleUser?.email || 'No Google account connected',
      icon: <UserCheck className="w-4 h-4 text-white" />,
      color: 'bg-blue-600',
    },
    {
      id: 'apps',
      title: 'Apps & Permissions',
      subtitle: `${ALL_APP_LIST.length} system & Google apps installed`,
      icon: <Shield className="w-4 h-4 text-white" />,
      color: 'bg-teal-600',
    },
    {
      id: 'storage',
      title: 'Storage, Backup & Restore',
      subtitle: 'IndexedDB usage breakdown & JSON archive',
      icon: <HardDrive className="w-4 h-4 text-white" />,
      color: 'bg-violet-600',
    },
    {
      id: 'about',
      title: 'About Virtual Phone',
      subtitle: 'USA Virtual Android Pro · System Diagnostics',
      icon: <Smartphone className="w-4 h-4 text-white" />,
      color: 'bg-slate-600',
    },
  ];

  return (
    <div className={`h-full flex flex-col ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      {/* Top Header */}
      <div className={`px-3 py-3 border-b flex items-center gap-2 shrink-0 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
        {section !== 'root' && (
          <button
            type="button"
            onClick={() => setSection('root')}
            className="p-1.5 rounded-lg hover:bg-slate-800/40 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <h2 className="text-sm font-display font-bold">
          {section === 'root'
            ? 'Settings'
            : menuItems.find((m) => m.id === section)?.title || 'Settings'}
        </h2>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto android-scroll p-3 space-y-3">
        {section === 'root' && (
          <>
            <div className="space-y-2">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full p-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors hover:border-sky-500/50 cursor-pointer ${cardCls}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-9 h-9 rounded-xl ${item.color} flex items-center justify-center shrink-0`}>
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => launchApp('diagnostics')}
              className={`w-full p-3 rounded-2xl border flex items-center justify-between cursor-pointer ${cardCls}`}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-600 flex items-center justify-center">
                  <Activity className="w-4 h-4 text-white" />
                </div>
                <div className="text-left">
                  <div className="text-xs font-semibold">Open Diagnostics Center</div>
                  <div className="text-[11px] text-slate-400">Run live IP, DNS, API & device health checks</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </>
        )}

        {section === 'region' && (
          <div className="space-y-3">
            <div className={`p-3 rounded-2xl border text-[11px] flex items-start gap-2 ${isDark ? 'bg-sky-950/30 border-sky-800/50 text-sky-200' : 'bg-sky-50 border-sky-200 text-sky-900'}`}>
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-500" />
              <span>
                Changing Virtual Device Region updates locale, clock, time zone, currency, and temperature units. It does <strong>not</strong> spoof or alter your actual public network IP address.
              </span>
            </div>

            <div className={`p-3 rounded-2xl border space-y-2.5 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Regional Preset</span>
                <button
                  type="button"
                  onClick={() => {
                    updateRegion(DEFAULT_USA_REGION);
                    showToast('Reset to United States default');
                  }}
                  className="text-[11px] text-sky-500 hover:underline cursor-pointer"
                >
                  Reset to USA Default
                </button>
              </div>
              <select
                value={prefs.region.regionLabel}
                onChange={(e) => {
                  const found = REGION_PRESETS.find((p) => p.config.regionLabel === e.target.value);
                  if (found) {
                    updateRegion(found.config);
                    showToast(`Region set to ${found.config.regionLabel}`);
                  }
                }}
                className={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
              >
                {REGION_PRESETS.map((p) => (
                  <option key={p.label} value={p.config.regionLabel}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={`p-3 rounded-2xl border space-y-2.5 ${cardCls}`}>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Country</label>
                  <input
                    type="text"
                    value={prefs.region.country}
                    onChange={(e) => updateRegion({ country: e.target.value })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Locale</label>
                  <input
                    type="text"
                    value={prefs.region.locale}
                    onChange={(e) => updateRegion({ locale: e.target.value })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Language</label>
                  <input
                    type="text"
                    value={prefs.region.language}
                    onChange={(e) => updateRegion({ language: e.target.value })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Time Zone</label>
                  <select
                    value={prefs.region.timeZone}
                    onChange={(e) => updateRegion({ timeZone: e.target.value })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="America/New_York">America/New_York (ET)</option>
                    <option value="America/Chicago">America/Chicago (CT)</option>
                    <option value="America/Denver">America/Denver (MT)</option>
                    <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                    <option value="America/Anchorage">America/Anchorage (AKT)</option>
                    <option value="Pacific/Honolulu">Pacific/Honolulu (HT)</option>
                    <option value="Europe/London">Europe/London</option>
                    <option value="America/Toronto">America/Toronto</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Date Format</label>
                  <select
                    value={prefs.region.dateFormat}
                    onChange={(e) => updateRegion({ dateFormat: e.target.value as RegionConfig['dateFormat'] })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="MM/DD/YYYY">MM/DD/YYYY (US)</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Time Format</label>
                  <select
                    value={prefs.region.timeFormat}
                    onChange={(e) => updateRegion({ timeFormat: e.target.value as '12h' | '24h' })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="12h">12-hour (US AM/PM)</option>
                    <option value="24h">24-hour</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Currency</label>
                  <select
                    value={prefs.region.currency}
                    onChange={(e) => updateRegion({ currency: e.target.value as RegionConfig['currency'] })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="USD">USD ($)</option>
                    <option value="CAD">CAD (CA$)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="JPY">JPY (¥)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Temperature</label>
                  <select
                    value={prefs.region.temperatureUnit}
                    onChange={(e) => updateRegion({ temperatureUnit: e.target.value as 'fahrenheit' | 'celsius' })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="fahrenheit">Fahrenheit (°F)</option>
                    <option value="celsius">Celsius (°C)</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="text-[10px] text-slate-400 block mb-1">Measurement System</label>
                  <select
                    value={prefs.region.measurementSystem}
                    onChange={(e) => updateRegion({ measurementSystem: e.target.value as 'us_customary' | 'metric' })}
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="us_customary">US Customary (miles, lbs, fl oz)</option>
                    <option value="metric">Metric (km, kg, ml)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'network' && (
          <div className="space-y-3">
            <div className={`p-3 rounded-2xl border space-y-2 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">1. Virtual Device Region</span>
                <span className="text-xs font-mono text-sky-500">{prefs.region.countryCode}</span>
              </div>
              <p className="text-[11px] text-slate-400">
                {prefs.region.country} ({prefs.region.locale}, {prefs.region.timeZone})
              </p>
            </div>

            <div className={`p-3 rounded-2xl border space-y-2 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">2. Browser Geolocation</span>
                <button
                  type="button"
                  onClick={handleCheckGeolocation}
                  className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3 h-3" /> Check GPS
                </button>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                {geoResult || 'Tap Check GPS to query browser location permissions.'}
              </p>
            </div>

            <div className={`p-3 rounded-2xl border space-y-2.5 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">3. Actual Public Network IP</span>
                <button
                  type="button"
                  onClick={loadNetworkStatus}
                  disabled={netLoading}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${netLoading ? 'animate-spin' : ''}`} /> Verify
                </button>
              </div>

              {netInfo ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Exit IP Address</span>
                    <span className="font-mono font-semibold">
                      {netInfo.clientIpInfo?.ip || netInfo.serverExitIpInfo?.ip || 'Unavailable'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Detected Country</span>
                    <span className="font-semibold">
                      {(netInfo.clientIpInfo || netInfo.serverExitIpInfo)?.country || 'Unknown'} (
                      {(netInfo.clientIpInfo || netInfo.serverExitIpInfo)?.countryCode || '--'})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">ISP / Organization</span>
                    <span className="truncate max-w-[180px] text-right">
                      {(netInfo.clientIpInfo || netInfo.serverExitIpInfo)?.isp || 'Unknown'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">USA Exit Verified</span>
                    <span
                      className={`font-semibold ${
                        (netInfo.clientIpInfo || netInfo.serverExitIpInfo)?.isUsaExit
                          ? 'text-emerald-500'
                          : 'text-amber-400'
                      }`}
                    >
                      {(netInfo.clientIpInfo || netInfo.serverExitIpInfo)?.isUsaExit
                        ? 'Yes (Genuine US IP)'
                        : 'No (Non-US Exit IP)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1 leading-relaxed">
                    {netInfo.vpnNote} To obtain a genuine US public IP, connect your host device through a trusted external USA VPN client and re-verify.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-400">{netLoading ? 'Querying live IP telemetry...' : 'Tap Verify to inspect live IP.'}</p>
              )}
            </div>
          </div>
        )}

        {section === 'display' && (
          <div className="space-y-3">
            <div className={`p-3 rounded-2xl border space-y-3 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Dark Mode</span>
                <button
                  type="button"
                  onClick={() => updatePrefs({ darkMode: !prefs.darkMode })}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                    prefs.darkMode ? 'bg-sky-600' : 'bg-slate-400'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                      prefs.darkMode ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold">Screen Brightness</span>
                  <span className="font-mono">{prefs.brightness}%</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={100}
                  value={prefs.brightness}
                  onChange={(e) => updatePrefs({ brightness: Number(e.target.value) })}
                  className="w-full accent-sky-500"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Orientation</span>
                <div className="flex gap-1.5">
                  {(['portrait', 'landscape'] as const).map((ori) => (
                    <button
                      key={ori}
                      type="button"
                      onClick={() => updatePrefs({ orientation: ori })}
                      className={`px-3 py-1 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                        prefs.orientation === ori ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {ori}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={`p-3 rounded-2xl border space-y-2.5 ${cardCls}`}>
              <div className="text-xs font-semibold">USA Home Wallpapers</div>
              <div className="grid grid-cols-2 gap-2.5">
                {WALLPAPERS.map((wp) => {
                  const selected = prefs.wallpaperId === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => {
                        updatePrefs({ wallpaperId: wp.id });
                        showToast(`Wallpaper: ${wp.name}`);
                      }}
                      className={`relative rounded-xl overflow-hidden border-2 text-left cursor-pointer ${
                        selected ? 'border-sky-500' : 'border-transparent'
                      }`}
                    >
                      <img src={wp.src} alt={wp.name} className="w-full h-24 object-cover" />
                      <div className="p-1.5 bg-black/70 text-white">
                        <div className="text-[11px] font-semibold truncate">{wp.name}</div>
                        <div className="text-[9px] text-slate-300 truncate">{wp.location}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {section === 'sound' && (
          <div className={`p-3 rounded-2xl border space-y-3 ${cardCls}`}>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold">Media & Notification Volume</span>
                <span className="font-mono">{prefs.volume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={prefs.volume}
                onChange={(e) => updatePrefs({ volume: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>
          </div>
        )}

        {section === 'accounts' && (
          <div className="space-y-3">
            <div className={`p-3 rounded-2xl border space-y-2.5 ${cardCls}`}>
              <div className="text-xs font-semibold">Google OAuth 2.0 Account</div>
              {googleUser ? (
                <div className="space-y-2">
                  <div className="text-xs text-slate-300">{googleUser.email}</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => launchApp('google_account')}
                      className="px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Manage Scopes
                    </button>
                    <button
                      type="button"
                      onClick={() => disconnectGoogle()}
                      className="px-3 py-1.5 rounded-xl bg-rose-600/20 text-rose-400 text-xs font-semibold cursor-pointer"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => connectGoogle(true)}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Connect Google Account
                </button>
              )}
            </div>

            <div className={`p-3 rounded-2xl border space-y-1.5 ${cardCls}`}>
              <div className="text-xs font-semibold">App-Managed Local Account</div>
              <p className="text-xs text-slate-400">
                {appUser ? `${appUser.displayName} (${appUser.email})` : 'Not signed into local @usavirtual.local mail account.'}
              </p>
              <button
                type="button"
                onClick={() => launchApp('gmail')}
                className="text-xs text-sky-500 hover:underline cursor-pointer"
              >
                Open Gmail to create or manage local account →
              </button>
            </div>
          </div>
        )}

        {section === 'apps' && (
          <div className="space-y-2">
            {ALL_APP_LIST.map((app) => {
              const perms = prefs.appPermissions[app.id] || {
                camera: true,
                location: true,
                storage: true,
                notifications: true,
              };
              const togglePerm = (key: keyof typeof perms) => {
                updatePrefs((prev) => ({
                  ...prev,
                  appPermissions: {
                    ...prev.appPermissions,
                    [app.id]: { ...perms, [key]: !perms[key] },
                  },
                }));
              };
              return (
                <div key={app.id} className={`p-3 rounded-2xl border space-y-2 ${cardCls}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <AppIcon appId={app.id} size="sm" />
                      <div>
                        <div className="text-xs font-semibold">{app.name}</div>
                        <div className="text-[10px] text-slate-400">
                          v{app.version} · {app.storageMb} MB
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => launchApp(app.id)}
                      className="px-2.5 py-1 rounded-lg bg-sky-600/15 text-sky-500 text-[11px] font-semibold cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(['camera', 'location', 'storage', 'notifications'] as const).map((permKey) => (
                      <button
                        key={permKey}
                        type="button"
                        onClick={() => togglePerm(permKey)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-medium capitalize cursor-pointer ${
                          perms[permKey]
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-slate-800 text-slate-500 border border-slate-700'
                        }`}
                      >
                        {permKey}: {perms[permKey] ? 'Allow' : 'Deny'}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {section === 'storage' && (
          <div className="space-y-3">
            <div className={`p-3 rounded-2xl border space-y-2 ${cardCls}`}>
              <div className="text-xs font-semibold">IndexedDB Device Storage</div>
              {storageStats ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Origin Usage</span>
                    <span className="font-mono">
                      {storageStats.usageBytes !== null
                        ? `${(storageStats.usageBytes / (1024 * 1024)).toFixed(2)} MB`
                        : 'Unavailable'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-2">
                    {Object.entries(storageStats.counts).map(([k, count]) => (
                      <div key={k} className="flex justify-between px-2.5 py-1 rounded-lg bg-slate-800/40 text-[11px]">
                        <span className="text-slate-400">{k}</span>
                        <span className="font-mono font-semibold">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">Calculating storage...</p>
              )}
            </div>

            <div className={`p-3 rounded-2xl border space-y-2.5 ${cardCls}`}>
              <div className="text-xs font-semibold">Backup & Restore</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="flex-1 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Restore JSON
                </button>
                <input ref={restoreInputRef} type="file" accept="application/json" onChange={handleRestoreFile} className="hidden" />
              </div>
            </div>
          </div>
        )}

        {section === 'about' && (
          <div className={`p-4 rounded-2xl border space-y-2.5 text-xs ${cardCls}`}>
            <div className="text-sm font-display font-bold">USA Virtual Android Pro</div>
            <div className="flex justify-between">
              <span className="text-slate-400">Default Market</span>
              <span>United States (en-US)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Active Locale / TZ</span>
              <span className="font-mono">{prefs.region.locale} · {prefs.region.timeZone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Persistence Layer</span>
              <span>IndexedDB + Server Auth Store</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Browser Engine</span>
              <span className="truncate max-w-[180px]">{navigator.platform || 'Web'}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
