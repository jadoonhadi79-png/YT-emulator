import React, { useEffect, useState, useRef } from 'react';
import { Search, CloudSun, ChevronUp, MapPin, ShieldCheck, Globe } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { ALL_APP_LIST, APPS_REGISTRY, DOCK_APP_IDS } from '../core/appsRegistry';
import { AppId, WALLPAPERS } from '../types/android';
import { AppIcon } from './AppIcon';
import { monitoredFetch } from '../core/logger';

interface WeatherData {
  temp: number;
  unitLabel: string;
  wind: number;
  humidity: number;
  condition: string;
}

function describeWeatherCode(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Fog';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  return 'Storm';
}

export const HomeScreen: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    launchApp,
    setAppDrawerOpen,
    now,
    unreadBadges,
    googleUser,
    sendAppIntent,
  } = useDevice();

  const [page, setPage] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [draggedId, setDraggedId] = useState<AppId | null>(null);
  const pagerRef = useRef<HTMLDivElement | null>(null);

  const wallpaper = WALLPAPERS.find((w) => w.id === prefs.wallpaperId) || WALLPAPERS[0];

  // Fetch live US weather for weather widget
  useEffect(() => {
    let active = true;
    const unit = prefs.region.temperatureUnit;
    monitoredFetch(
      `/api/weather?lat=${prefs.region.weatherLat}&lon=${prefs.region.weatherLon}&unit=${unit}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.current) return;
        setWeather({
          temp: Math.round(data.current.temperature_2m),
          unitLabel: unit === 'fahrenheit' ? '°F' : '°C',
          wind: Math.round(data.current.wind_speed_10m),
          humidity: Math.round(data.current.relative_humidity_2m),
          condition: describeWeatherCode(Number(data.current.weather_code)),
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [prefs.region.weatherLat, prefs.region.weatherLon, prefs.region.temperatureUnit]);

  const timeFormatted = new Intl.DateTimeFormat(prefs.region.locale, {
    timeZone: prefs.region.timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: prefs.region.timeFormat === '12h',
  }).format(now);

  const dateFormatted = new Intl.DateTimeFormat(prefs.region.locale, {
    timeZone: prefs.region.timeZone,
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(now);

  // Page 1 shows first 12 home icons; Page 2 shows remaining home icons + extra apps
  const remainingApps = ALL_APP_LIST.map((a) => a.id).filter(
    (id) => !prefs.homeIconOrder.includes(id) && !DOCK_APP_IDS.includes(id)
  );
  const allHomeIcons = [...prefs.homeIconOrder, ...remainingApps];
  const page1Icons = allHomeIcons.slice(0, 12);
  const page2Icons = allHomeIcons.slice(12);

  const handleDropOnIcon = (targetId: AppId) => {
    if (!draggedId || draggedId === targetId) return;
    const list = [...allHomeIcons];
    const fromIdx = list.indexOf(draggedId);
    const toIdx = list.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    list.splice(fromIdx, 1);
    list.splice(toIdx, 0, draggedId);
    updatePrefs({ homeIconOrder: list });
    setDraggedId(null);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) {
      launchApp('search');
      return;
    }
    setSearchInput('');
    sendAppIntent({ target: 'search', searchQuery: q });
  };

  const scrollToPage = (targetPage: number) => {
    setPage(targetPage);
    if (pagerRef.current) {
      pagerRef.current.scrollTo({
        left: targetPage * pagerRef.current.clientWidth,
        behavior: 'smooth',
      });
    }
  };

  const handlePagerScroll = () => {
    if (!pagerRef.current) return;
    const idx = Math.round(pagerRef.current.scrollLeft / Math.max(1, pagerRef.current.clientWidth));
    if (idx !== page) setPage(idx);
  };

  const renderAppTile = (appId: AppId) => {
    const app = APPS_REGISTRY[appId];
    if (!app) return null;
    const badge = unreadBadges[appId] || 0;
    return (
      <button
        key={appId}
        type="button"
        draggable
        onDragStart={() => setDraggedId(appId)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={() => handleDropOnIcon(appId)}
        onClick={() => launchApp(appId)}
        className="group relative flex flex-col items-center gap-1.5 p-1.5 rounded-2xl hover:bg-white/10 active:scale-95 transition-all cursor-pointer select-none"
      >
        <div className="relative">
          <AppIcon appId={appId} size="md" />
          {badge > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow">
              {badge > 99 ? '99+' : badge}
            </span>
          )}
        </div>
        <span className="text-[11px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] truncate max-w-[68px]">
          {app.shortName}
        </span>
      </button>
    );
  };

  return (
    <div className="relative flex-1 flex flex-col overflow-hidden select-none">
      {/* Wallpaper Backdrop */}
      <img
        src={wallpaper.src}
        alt={wallpaper.name}
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/15 to-black/55 pointer-events-none" />

      {/* Scrollable Horizontal Home Pager */}
      <div
        ref={pagerRef}
        onScroll={handlePagerScroll}
        className="relative z-10 flex-1 flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
      >
        {/* Home Page 1 */}
        <div className="w-full shrink-0 snap-center px-4 pt-3 pb-2 flex flex-col justify-between overflow-y-auto android-scroll">
          {/* Clock + Weather At-a-Glance Widget */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3 px-1">
              <button
                type="button"
                onClick={() => launchApp('clock')}
                className="text-left group cursor-pointer"
              >
                <div className="text-4xl font-display font-bold text-white tracking-tight tabular-nums drop-shadow-md">
                  {timeFormatted}
                </div>
                <div className="text-xs font-medium text-white/85 drop-shadow">
                  {dateFormatted}
                </div>
              </button>

              <button
                type="button"
                onClick={() => launchApp('settings')}
                className="bg-black/35 backdrop-blur-md border border-white/15 rounded-2xl px-3 py-2 text-right text-white hover:bg-black/45 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-end gap-1.5 text-sm font-semibold tabular-nums">
                  <CloudSun className="w-4 h-4 text-amber-300" />
                  <span>{weather ? `${weather.temp}${weather.unitLabel}` : '--°F'}</span>
                </div>
                <div className="text-[10px] text-white/80 flex items-center justify-end gap-1">
                  <MapPin className="w-2.5 h-2.5" />
                  <span>{prefs.region.weatherCity}</span>
                </div>
              </button>
            </div>

            {/* Google Search Pill Widget */}
            <form onSubmit={handleSearchSubmit} className="relative">
              <div className="flex items-center gap-2.5 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md rounded-full px-4 py-2.5 shadow-lg border border-white/20">
                <Search className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search Google or type URL..."
                  className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => launchApp('google_account')}
                  className="w-6 h-6 rounded-full bg-sky-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 cursor-pointer"
                  title={googleUser?.email || 'Manage Google Account'}
                >
                  {googleUser?.email ? googleUser.email[0].toUpperCase() : 'G'}
                </button>
              </div>
            </form>
          </div>

          {/* Page 1 App Grid (4x3) */}
          <div className="grid grid-cols-4 gap-x-2 gap-y-3 my-auto pt-3">
            {page1Icons.map((id) => renderAppTile(id))}
          </div>
        </div>

        {/* Home Page 2 */}
        <div className="w-full shrink-0 snap-center px-4 pt-3 pb-2 flex flex-col justify-between overflow-y-auto android-scroll">
          {/* Device & Region Info Card */}
          <div className="bg-black/45 backdrop-blur-md border border-white/15 rounded-2xl p-3.5 text-white space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                Device Region: {prefs.region.country}
              </span>
              <button
                type="button"
                onClick={() => launchApp('diagnostics')}
                className="text-[11px] text-sky-300 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Diagnostics
              </button>
            </div>
            <p className="text-[11px] text-white/75 leading-relaxed">
              {prefs.region.locale} · {prefs.region.timeZone} · {prefs.region.currency} · Drag any app icon to reorder.
            </p>
          </div>

          <div className="grid grid-cols-4 gap-x-2 gap-y-3 my-auto pt-3">
            {page2Icons.map((id) => renderAppTile(id))}
          </div>
        </div>
      </div>

      {/* Page Indicator + App Drawer Handle */}
      <div className="relative z-10 flex items-center justify-center gap-3 py-1.5">
        <button
          type="button"
          onClick={() => scrollToPage(0)}
          className={`w-2 h-2 rounded-full transition-all cursor-pointer ${
            page === 0 ? 'bg-white w-4' : 'bg-white/40'
          }`}
          aria-label="Home page 1"
        />
        <button
          type="button"
          onClick={() => scrollToPage(1)}
          className={`w-2 h-2 rounded-full transition-all cursor-pointer ${
            page === 1 ? 'bg-white w-4' : 'bg-white/40'
          }`}
          aria-label="Home page 2"
        />
        <button
          type="button"
          onClick={() => setAppDrawerOpen(true)}
          className="ml-2 px-2.5 py-0.5 rounded-full bg-black/35 hover:bg-black/50 text-white/90 text-[10px] font-medium flex items-center gap-1 backdrop-blur-sm cursor-pointer"
        >
          <ChevronUp className="w-3 h-3" />
          All Apps
        </button>
      </div>

      {/* Bottom Persistent Dock */}
      <div className="relative z-10 mx-3 mb-2 px-3 py-2 rounded-3xl bg-black/40 backdrop-blur-md border border-white/15 grid grid-cols-4 gap-2">
        {DOCK_APP_IDS.map((id) => {
          const app = APPS_REGISTRY[id];
          const badge = unreadBadges[id] || 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => launchApp(id)}
              className="relative flex flex-col items-center justify-center py-1 rounded-2xl hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
              title={app.name}
            >
              <AppIcon appId={id} size="md" />
              {badge > 0 && (
                <span className="absolute top-0 right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
