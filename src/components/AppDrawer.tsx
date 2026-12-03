import React, { useState } from 'react';
import { Search, X } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { ALL_APP_LIST } from '../core/appsRegistry';
import { AppCategory } from '../types/android';
import { AppIcon } from './AppIcon';

const CATEGORIES: Array<'All' | AppCategory> = [
  'All',
  'Google',
  'Communication',
  'Productivity',
  'Media',
  'System',
];

export const AppDrawer: React.FC = () => {
  const { appDrawerOpen, setAppDrawerOpen, launchApp, prefs, unreadBadges } = useDevice();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | AppCategory>('All');

  if (!appDrawerOpen) return null;

  const filtered = ALL_APP_LIST.filter((app) => {
    const isInstalled = prefs.installedWebApps.includes(app.id);
    if (!isInstalled) return false;
    const matchesCat = category === 'All' || app.category === category;
    const matchesQuery =
      !query.trim() ||
      app.name.toLowerCase().includes(query.toLowerCase()) ||
      app.description.toLowerCase().includes(query.toLowerCase());
    return matchesCat && matchesQuery;
  });

  return (
    <div className="absolute inset-0 top-9 bottom-11 z-30 bg-slate-950/95 backdrop-blur-xl text-slate-100 flex flex-col animate-in slide-in-from-bottom-6 duration-150">
      {/* Search Header */}
      <div className="px-4 pt-3 pb-2 space-y-2.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-full px-3.5 py-2">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search installed apps..."
              autoFocus
              className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setAppDrawerOpen(false)}
            className="p-2 rounded-full bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
            aria-label="Close app drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* App Grid */}
      <div className="flex-1 overflow-y-auto android-scroll p-4">
        {filtered.length === 0 ? (
          <div className="h-40 flex flex-col items-center justify-center text-slate-500 text-xs">
            No installed applications match "{query}".
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-x-2 gap-y-4">
            {filtered.map((app) => {
              const badge = unreadBadges[app.id] || 0;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => launchApp(app.id)}
                  className="flex flex-col items-center gap-1.5 p-1.5 rounded-2xl hover:bg-slate-900 active:scale-95 transition-all cursor-pointer"
                >
                  <div className="relative">
                    <AppIcon appId={app.id} size="md" />
                    {badge > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                        {badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-200 truncate max-w-[70px]">{app.shortName}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
