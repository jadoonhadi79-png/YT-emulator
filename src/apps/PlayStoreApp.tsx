import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, Info, Search, ShoppingBag } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { ALL_APP_LIST } from '../core/appsRegistry';
import { AppIcon } from '../components/AppIcon';
import { AppId } from '../types/android';

const EXTERNAL_WEB_APPS = [
  {
    id: 'web-wikipedia',
    name: 'Wikipedia Mobile',
    publisher: 'Wikimedia Foundation',
    url: 'https://en.m.wikipedia.org/',
    description: 'Free online encyclopedia web app optimized for mobile Chrome.',
  },
  {
    id: 'web-nws',
    name: 'National Weather Service',
    publisher: 'NOAA / U.S. Government',
    url: 'https://www.weather.gov/',
    description: 'Official US weather forecasts, alerts, and radar web portal.',
  },
  {
    id: 'web-nasa',
    name: 'NASA Science',
    publisher: 'National Aeronautics and Space Administration',
    url: 'https://science.nasa.gov/',
    description: 'Missions, imagery, and earth science updates from NASA.',
  },
];

export const PlayStoreApp: React.FC = () => {
  const { prefs, updatePrefs, launchApp, sendAppIntent, showToast } = useDevice();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'apps' | 'web'>('apps');

  const filteredApps = ALL_APP_LIST.filter(
    (app) =>
      app.name.toLowerCase().includes(query.toLowerCase()) ||
      app.category.toLowerCase().includes(query.toLowerCase())
  );

  const toggleHomeShortcut = (id: AppId) => {
    const exists = prefs.homeIconOrder.includes(id);
    const next = exists ? prefs.homeIconOrder.filter((x) => x !== id) : [...prefs.homeIconOrder, id];
    updatePrefs({ homeIconOrder: next });
    showToast(exists ? 'Removed from Home Screen order' : 'Pinned to Home Screen');
  };

  const toggleExternalWebApp = (id: string, name: string) => {
    const exists = prefs.installedWebApps.includes(id);
    const next = exists
      ? prefs.installedWebApps.filter((x) => x !== id)
      : [...prefs.installedWebApps, id];
    updatePrefs({ installedWebApps: next });
    showToast(exists ? `Removed ${name} bookmark` : `Added ${name} web shortcut`);
  };

  const isDark = prefs.darkMode;

  return (
    <div className={`h-full flex flex-col ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      {/* Top Bar */}
      <div className={`p-3 border-b space-y-2.5 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-emerald-500" />
            <h2 className="text-sm font-display font-bold">Play Store · Web App Catalog</h2>
          </div>
          <span className="text-[10px] text-slate-400">US Storefront</span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search installed apps & web shortcuts..."
            className={`w-full pl-8 pr-3 py-2 rounded-full text-xs focus:outline-none ${
              isDark ? 'bg-slate-800 text-white placeholder:text-slate-400' : 'bg-slate-100 text-slate-900'
            }`}
          />
        </div>

        <div className="flex gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('apps')}
            className={`px-3 py-1 rounded-full cursor-pointer ${
              tab === 'apps' ? 'bg-emerald-600 text-white' : isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
            }`}
          >
            Simulator Apps ({ALL_APP_LIST.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('web')}
            className={`px-3 py-1 rounded-full cursor-pointer ${
              tab === 'web' ? 'bg-emerald-600 text-white' : isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
            }`}
          >
            Web Shortcuts ({EXTERNAL_WEB_APPS.length})
          </button>
        </div>
      </div>

      {/* Honest Browser Simulator Disclosure */}
      <div
        className={`px-3 py-2 border-b text-[11px] flex items-start gap-2 ${
          isDark ? 'bg-emerald-950/30 border-emerald-900/50 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
        }`}
      >
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-500" />
        <span>
          This browser-based Android simulator runs built-in React web applications and web shortcuts. Native Android .apk binaries cannot be installed in a web browser.
        </span>
      </div>

      {/* Catalog List */}
      <div className="flex-1 overflow-y-auto android-scroll p-3 space-y-2.5">
        {tab === 'apps'
          ? filteredApps.map((app) => {
              const onHome = prefs.homeIconOrder.includes(app.id);
              return (
                <div
                  key={app.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                    isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AppIcon appId={app.id} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{app.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {app.category} · v{app.version} · {app.storageMb} MB
                      </div>
                      <div className="text-[10px] text-slate-500 truncate mt-0.5">{app.description}</div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => launchApp(app.id)}
                      className="px-3 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleHomeShortcut(app.id)}
                      className="text-[10px] text-slate-400 hover:text-sky-400 cursor-pointer"
                    >
                      {onHome ? 'On Home' : 'Pin Home'}
                    </button>
                  </div>
                </div>
              );
            })
          : EXTERNAL_WEB_APPS.map((web) => {
              const added = prefs.installedWebApps.includes(web.id);
              return (
                <div
                  key={web.id}
                  className={`p-3 rounded-2xl border space-y-2 ${
                    isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        {web.name}
                        {added && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                      </div>
                      <div className="text-[10px] text-slate-400">{web.publisher}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleExternalWebApp(web.id, web.name)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          added ? 'bg-slate-800 text-slate-300' : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {added ? 'Remove' : 'Add Shortcut'}
                      </button>
                      <button
                        type="button"
                        onClick={() => sendAppIntent({ target: 'chrome', url: web.url })}
                        className="px-2.5 py-1 rounded-full bg-sky-600 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        Launch
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">{web.description}</p>
                </div>
              );
            })}
      </div>
    </div>
  );
};
