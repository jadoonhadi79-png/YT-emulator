import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Globe,
  Image as ImageIcon,
  Video,
  Newspaper,
  Clock,
  Trash2,
  ExternalLink,
  X,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { getPref, setPref } from '../core/indexedDb';
import { monitoredFetch } from '../core/logger';

type SearchTab = 'web' | 'images' | 'videos' | 'news';

export const GoogleSearchApp: React.FC = () => {
  const { prefs, appIntent, clearAppIntent, sendAppIntent, googleToken, connectGoogle } = useDevice();
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('web');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchData, setSearchData] = useState<any>(null);

  useEffect(() => {
    getPref<string[]>('search_history').then((saved) => {
      if (Array.isArray(saved)) setHistory(saved);
    }).catch(() => {});
  }, []);

  const executeSearch = useCallback(
    async (qRaw: string, tab: SearchTab = activeTab) => {
      const q = qRaw.trim();
      if (!q) return;
      setQuery(q);
      setShowSuggestions(false);
      setLoading(true);
      setError(null);

      // Save search history to IndexedDB
      setHistory((prev) => {
        const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 15);
        setPref('search_history', next).catch(() => {});
        return next;
      });

      try {
        const gl = (prefs.region.countryCode || 'US').toLowerCase();
        const headers: Record<string, string> = {};
        if (googleToken) {
          headers.Authorization = `Bearer ${googleToken}`;
        }
        const res = await monitoredFetch(
          `/api/search?q=${encodeURIComponent(q)}&type=${tab}&gl=${gl}&hl=en`,
          { headers }
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Search returned HTTP ${res.status}`);
        }
        setSearchData(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Search request failed.');
      } finally {
        setLoading(false);
      }
    },
    [activeTab, prefs.region.countryCode, googleToken]
  );

  // Handle search intent from Home Screen widget
  useEffect(() => {
    if (appIntent?.target === 'search' && appIntent.searchQuery) {
      const q = appIntent.searchQuery;
      clearAppIntent();
      executeSearch(q, 'web');
    }
  }, [appIntent, clearAppIntent, executeSearch]);

  // Autocomplete suggestions debounce
  useEffect(() => {
    if (!query.trim() || !showSuggestions) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      fetch(`/api/search/suggest?q=${encodeURIComponent(query.trim())}`)
        .then((r) => r.json())
        .then((d) => setSuggestions(Array.isArray(d.suggestions) ? d.suggestions : []))
        .catch(() => setSuggestions([]));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, showSuggestions]);

  const openInChrome = (url: string) => {
    sendAppIntent({ target: 'chrome', url });
  };

  const clearHistory = () => {
    setHistory([]);
    setPref('search_history', []).catch(() => {});
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Search Header */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-slate-950">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeSearch(query, activeTab);
          }}
          className="relative"
        >
          <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-full px-3.5 py-2">
            <Search className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <input
              type="text"
              value={query}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder="Search the web, news, images..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSearchData(null);
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-11 z-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden">
              {suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => executeSearch(sug, activeTab)}
                  className="w-full px-3.5 py-2.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{sug}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Vertical Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'web', label: 'All', icon: Globe },
              { id: 'images', label: 'Images', icon: ImageIcon },
              { id: 'videos', label: 'Videos', icon: Video },
              { id: 'news', label: 'News', icon: Newspaper },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (query.trim()) executeSearch(query, tab.id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Body */}
      <div
        className="flex-1 overflow-y-auto android-scroll p-3.5 space-y-3"
        onClick={() => setShowSuggestions(false)}
      >
        {loading && (
          <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-sky-500" />
            <span className="text-xs">Searching live web index ({prefs.region.countryCode})...</span>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Search Error</p>
              <p className="mt-0.5 opacity-90">{error}</p>
            </div>
          </div>
        )}

        {!loading && !searchData && !error && (
          <div className="space-y-4 pt-2">
            <div className="text-center py-4">
              <div className="text-2xl font-display font-bold tracking-tight">
                <span className="text-sky-500">G</span>
                <span className="text-rose-500">o</span>
                <span className="text-amber-500">o</span>
                <span className="text-sky-500">g</span>
                <span className="text-emerald-500">l</span>
                <span className="text-rose-500">e</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Region: {prefs.region.country} ({prefs.region.locale})
              </p>
            </div>

            {/* Trending Quick Queries */}
            <div>
              <p className="text-[11px] font-semibold text-slate-500 mb-2">Suggested US Searches</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'US National Parks',
                  'NASA Artemis mission',
                  'New York City weather',
                  'Federal Reserve interest rates',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => executeSearch(sample, 'web')}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            {/* Search History */}
            {history.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-slate-500">Recent Searches</span>
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="text-[11px] text-rose-500 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  {history.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => executeSearch(h, activeTab)}
                      className="w-full px-3.5 py-2.5 text-left text-xs flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{h}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Live Search Results */}
        {!loading && searchData && (
          <div className="space-y-3">
            <div className="text-[11px] text-slate-500 flex items-center justify-between">
              <span>{searchData.engine}</span>
              <span>{searchData.results?.length || 0} results</span>
            </div>

            {/* Instant Answer */}
            {activeTab === 'web' && searchData.instantAnswer && (
              <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/20 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-sky-600 dark:text-sky-400">
                    {searchData.instantAnswer.heading}
                  </h4>
                  <span className="text-[10px] text-slate-500">{searchData.instantAnswer.source}</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {searchData.instantAnswer.abstract}
                </p>
                <button
                  type="button"
                  onClick={() => openInChrome(searchData.instantAnswer.url)}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Read source in Chrome <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Video Auth Notice */}
            {activeTab === 'videos' && searchData.requiresAuth && (
              <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-xs text-slate-700 dark:text-slate-300">{searchData.message}</p>
                <button
                  type="button"
                  onClick={() => connectGoogle(true).then(() => executeSearch(query, 'videos')).catch(() => {})}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium cursor-pointer"
                >
                  Sign in with Google for YouTube Video Search
                </button>
              </div>
            )}

            {/* Image Grid */}
            {activeTab === 'images' && (
              <div className="grid grid-cols-2 gap-2.5">
                {(searchData.results || []).map((img: any, i: number) => (
                  <button
                    key={`${img.imageUrl}-${i}`}
                    type="button"
                    onClick={() => openInChrome(img.url)}
                    className="group text-left rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 cursor-pointer"
                  >
                    <div className="aspect-video bg-slate-800 overflow-hidden">
                      <img
                        src={img.thumbnailUrl}
                        alt={img.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-medium truncate">{img.title}</p>
                      <p className="text-[10px] text-slate-500 truncate">{img.source}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Video List */}
            {activeTab === 'videos' && !searchData.requiresAuth && (
              <div className="space-y-2.5">
                {(searchData.results || []).map((vid: any) => (
                  <button
                    key={vid.videoId}
                    type="button"
                    onClick={() => sendAppIntent({ target: 'youtube', searchQuery: vid.title })}
                    className="w-full text-left flex gap-3 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-500/40 cursor-pointer"
                  >
                    <img
                      src={vid.thumbnailUrl}
                      alt={vid.title}
                      referrerPolicy="no-referrer"
                      className="w-28 h-16 rounded-xl object-cover shrink-0 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs font-semibold line-clamp-2">{vid.title}</h4>
                      <p className="text-[11px] text-slate-500 mt-1 truncate">{vid.channelTitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Web & News List */}
            {(activeTab === 'web' || activeTab === 'news') && (
              <div className="space-y-2.5">
                {(searchData.results || []).length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    No live results returned for "{searchData.query}". Try broader keywords.
                  </p>
                ) : (
                  (searchData.results || []).map((item: any, idx: number) => (
                    <button
                      key={`${item.url}-${idx}`}
                      type="button"
                      onClick={() => openInChrome(item.url)}
                      className="w-full text-left p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 hover:border-sky-500/50 transition-colors space-y-1 cursor-pointer"
                    >
                      <div className="text-[10px] text-slate-500 flex items-center gap-1.5 truncate">
                        <span>{item.source || item.displayUrl}</span>
                        {item.publishedAt && (
                          <>
                            <span>·</span>
                            <span>{new Date(item.publishedAt).toLocaleDateString()}</span>
                          </>
                        )}
                      </div>
                      <h4 className="text-xs font-semibold text-sky-700 dark:text-sky-400 leading-snug">
                        {item.title}
                      </h4>
                      {item.snippet && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {item.snippet}
                        </p>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
