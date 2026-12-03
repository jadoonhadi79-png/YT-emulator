import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Plus,
  X,
  Star,
  Bookmark,
  History,
  Download,
  Shield,
  EyeOff,
  ExternalLink,
  Lock,
  Loader2,
  ZoomIn,
  ZoomOut,
  Globe,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import {
  ChromeBookmark,
  ChromeDownloadItem,
  ChromeHistoryItem,
} from '../types/android';
import { deleteRecord, getAllRecords, putRecord, clearStore } from '../core/indexedDb';
import { monitoredFetch } from '../core/logger';

interface BrowserTab {
  id: string;
  title: string;
  url: string;
  history: string[];
  historyIndex: number;
  incognito: boolean;
  loading: boolean;
  error: string | null;
  pageData: {
    mode: 'home' | 'iframe' | 'reader_proxy' | 'external_auth_required';
    finalUrl?: string;
    title?: string;
    reason?: string;
    paragraphs?: string[];
    links?: Array<{ text: string; href: string }>;
  };
}

type DrawerPanel = 'none' | 'tabs' | 'bookmarks' | 'history' | 'downloads' | 'permissions';

const QUICK_SITES = [
  { title: 'Wikipedia USA', url: 'https://en.wikipedia.org/wiki/United_States' },
  { title: 'USA.gov', url: 'https://www.usa.gov/' },
  { title: 'Weather.gov', url: 'https://www.weather.gov/' },
  { title: 'NASA', url: 'https://www.nasa.gov/' },
  { title: 'Example.com', url: 'https://example.com' },
];

function createEmptyTab(incognito = false): BrowserTab {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: incognito ? 'Private Tab' : 'New Tab',
    url: '',
    history: [''],
    historyIndex: 0,
    incognito,
    loading: false,
    error: null,
    pageData: { mode: 'home' },
  };
}

export const ChromeApp: React.FC = () => {
  const { appIntent, clearAppIntent, showToast } = useDevice();
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createEmptyTab(false)]);
  const [activeTabId, setActiveTabId] = useState<string>(() => '');
  const [addressInput, setAddressInput] = useState('');
  const [drawer, setDrawer] = useState<DrawerPanel>('none');
  const [bookmarks, setBookmarks] = useState<ChromeBookmark[]>([]);
  const [historyList, setHistoryList] = useState<ChromeHistoryItem[]>([]);
  const [downloads, setDownloads] = useState<ChromeDownloadItem[]>([]);
  const [zoomPercent, setZoomPercent] = useState(100);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  useEffect(() => {
    if (!activeTabId && tabs[0]) setActiveTabId(tabs[0].id);
  }, [activeTabId, tabs]);

  // Load IndexedDB bookmarks, history, downloads
  const refreshStorage = useCallback(async () => {
    const [bms, hist, dls] = await Promise.all([
      getAllRecords<ChromeBookmark>('chrome_bookmarks'),
      getAllRecords<ChromeHistoryItem>('chrome_history'),
      getAllRecords<ChromeDownloadItem>('chrome_downloads'),
    ]);
    setBookmarks(bms.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setHistoryList(hist.sort((a, b) => b.visitedAt.localeCompare(a.visitedAt)));
    setDownloads(dls.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt)));
  }, []);

  useEffect(() => {
    refreshStorage().catch(() => {});
  }, [refreshStorage]);

  const navigateTab = useCallback(
    async (tabId: string, rawInput: string, pushHistory = true) => {
      const trimmed = rawInput.trim();
      if (!trimmed) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? { ...t, url: '', title: t.incognito ? 'Private Tab' : 'New Tab', error: null, pageData: { mode: 'home' } }
              : t
          )
        );
        setAddressInput('');
        return;
      }

      // Normalize URL or treat as search query
      let targetUrl = trimmed;
      const looksLikeUrl =
        /^https?:\/\//i.test(trimmed) ||
        (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed) && !trimmed.includes(' '));

      if (looksLikeUrl) {
        if (!/^https?:\/\//i.test(trimmed)) {
          targetUrl = `https://${trimmed}`;
        }
      } else {
        targetUrl = `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(trimmed)}`;
      }

      setAddressInput(targetUrl);
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const nextHist = pushHistory
            ? [...t.history.slice(0, t.historyIndex + 1), targetUrl]
            : t.history;
          return {
            ...t,
            url: targetUrl,
            history: nextHist,
            historyIndex: pushHistory ? nextHist.length - 1 : t.historyIndex,
            loading: true,
            error: null,
          };
        })
      );

      try {
        const res = await monitoredFetch(`/api/browser/inspect?url=${encodeURIComponent(targetUrl)}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }

        const resolvedTitle = data.title || targetUrl;
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  loading: false,
                  title: resolvedTitle,
                  url: data.finalUrl || targetUrl,
                  pageData: data,
                }
              : t
          )
        );
        setAddressInput(data.finalUrl || targetUrl);

        // Save history unless incognito
        const tabObj = tabs.find((t) => t.id === tabId);
        if (!tabObj?.incognito) {
          const entry: ChromeHistoryItem = {
            id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: resolvedTitle,
            url: data.finalUrl || targetUrl,
            visitedAt: new Date().toISOString(),
          };
          await putRecord('chrome_history', entry);
          refreshStorage().catch(() => {});
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load website';
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? { ...t, loading: false, error: msg }
              : t
          )
        );
      }
    },
    [tabs, refreshStorage]
  );

  // Receive URL intent from Google Search or other apps
  useEffect(() => {
    if (appIntent?.target === 'chrome' && appIntent.url && activeTab) {
      const target = appIntent.url;
      clearAppIntent();
      setDrawer('none');
      navigateTab(activeTab.id, target, true);
    }
  }, [appIntent, clearAppIntent, activeTab, navigateTab]);

  useEffect(() => {
    if (activeTab) {
      setAddressInput(activeTab.url);
    }
  }, [activeTabId]);

  const handleBack = () => {
    if (!activeTab || activeTab.historyIndex <= 0) return;
    const nextIdx = activeTab.historyIndex - 1;
    const targetUrl = activeTab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, historyIndex: nextIdx } : t))
    );
    navigateTab(activeTab.id, targetUrl, false);
  };

  const handleForward = () => {
    if (!activeTab || activeTab.historyIndex >= activeTab.history.length - 1) return;
    const nextIdx = activeTab.historyIndex + 1;
    const targetUrl = activeTab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, historyIndex: nextIdx } : t))
    );
    navigateTab(activeTab.id, targetUrl, false);
  };

  const toggleBookmark = async () => {
    if (!activeTab?.url) return;
    const existing = bookmarks.find((b) => b.url === activeTab.url);
    if (existing) {
      await deleteRecord('chrome_bookmarks', existing.id);
      showToast('Bookmark removed');
    } else {
      await putRecord('chrome_bookmarks', {
        id: `bm-${Date.now()}`,
        title: activeTab.title || activeTab.url,
        url: activeTab.url,
        createdAt: new Date().toISOString(),
      });
      showToast('Bookmarked in Chrome');
    }
    refreshStorage().catch(() => {});
  };

  const savePageAsDownload = async () => {
    if (!activeTab?.url) return;
    const content =
      activeTab.pageData.mode === 'reader_proxy' && activeTab.pageData.paragraphs
        ? `${activeTab.title}\nSource: ${activeTab.url}\n\n${activeTab.pageData.paragraphs.join('\n\n')}`
        : `Saved URL snapshot: ${activeTab.url}`;
    const filename = `${(activeTab.title || 'page').replace(/[^a-z0-9]/gi, '_').slice(0, 28)}.txt`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);

    await putRecord('chrome_downloads', {
      id: `dl-${Date.now()}`,
      filename,
      url: activeTab.url,
      sizeBytes: blob.size,
      downloadedAt: new Date().toISOString(),
    });
    refreshStorage().catch(() => {});
    showToast(`Downloaded ${filename}`);
  };

  const addTab = (incognito: boolean) => {
    const t = createEmptyTab(incognito);
    setTabs((prev) => [...prev, t]);
    setActiveTabId(t.id);
    setAddressInput('');
    setDrawer('none');
  };

  const closeTab = (id: string) => {
    if (tabs.length === 1) {
      const fresh = createEmptyTab(false);
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      setAddressInput('');
      return;
    }
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) {
      setActiveTabId(remaining[remaining.length - 1].id);
    }
  };

  const isBookmarked = Boolean(activeTab?.url && bookmarks.some((b) => b.url === activeTab.url));

  return (
    <div
      className={`flex flex-col h-full ${
        activeTab?.incognito
          ? 'bg-slate-950 text-slate-100'
          : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
      }`}
    >
      {/* Chrome Top Toolbar */}
      <div
        className={`p-2 border-b space-y-1.5 ${
          activeTab?.incognito
            ? 'bg-slate-900 border-slate-800'
            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleBack}
            disabled={!activeTab || activeTab.historyIndex <= 0}
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleForward}
            disabled={!activeTab || activeTab.historyIndex >= activeTab.history.length - 1}
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
            title="Forward"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => activeTab && navigateTab(activeTab.id, activeTab.url, false)}
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            title="Refresh"
          >
            <RotateCw className={`w-4 h-4 ${activeTab?.loading ? 'animate-spin text-sky-500' : ''}`} />
          </button>

          {/* Address Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (activeTab) navigateTab(activeTab.id, addressInput, true);
            }}
            className="flex-1 flex items-center gap-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-full px-2.5 py-1.5"
          >
            {activeTab?.incognito ? (
              <EyeOff className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            )}
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="Search or type URL"
              className="flex-1 bg-transparent text-xs focus:outline-none min-w-0"
            />
            {activeTab?.url && (
              <button
                type="button"
                onClick={toggleBookmark}
                className="text-slate-400 hover:text-amber-500 cursor-pointer"
                title="Bookmark page"
              >
                <Star className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-amber-400 text-amber-400' : ''}`} />
              </button>
            )}
          </form>

          {/* Tab Counter Button */}
          <button
            type="button"
            onClick={() => setDrawer(drawer === 'tabs' ? 'none' : 'tabs')}
            className="w-7 h-7 rounded-lg border border-slate-400 dark:border-slate-600 text-[11px] font-bold flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer tabular-nums"
            title="Tabs"
          >
            {tabs.length}
          </button>
        </div>

        {/* Browser Utility Bar */}
        <div className="flex items-center justify-between px-1 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setDrawer(drawer === 'bookmarks' ? 'none' : 'bookmarks')}
              className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                drawer === 'bookmarks' ? 'bg-sky-500/20 text-sky-400' : 'hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Bookmark className="w-3 h-3" />
              Bookmarks
            </button>
            <button
              type="button"
              onClick={() => setDrawer(drawer === 'history' ? 'none' : 'history')}
              className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                drawer === 'history' ? 'bg-sky-500/20 text-sky-400' : 'hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <History className="w-3 h-3" />
              History
            </button>
            <button
              type="button"
              onClick={() => setDrawer(drawer === 'downloads' ? 'none' : 'downloads')}
              className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                drawer === 'downloads' ? 'bg-sky-500/20 text-sky-400' : 'hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Download className="w-3 h-3" />
              Downloads
            </button>
            <button
              type="button"
              onClick={() => setDrawer(drawer === 'permissions' ? 'none' : 'permissions')}
              className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                drawer === 'permissions' ? 'bg-sky-500/20 text-sky-400' : 'hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Shield className="w-3 h-3" />
              Site Info
            </button>
          </div>
          {activeTab?.url && (
            <button
              type="button"
              onClick={savePageAsDownload}
              className="px-2 py-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-sky-500 cursor-pointer"
              title="Download page snapshot"
            >
              Save
            </button>
          )}
        </div>
      </div>

      {/* Overlay Drawers (Tabs, Bookmarks, History, Downloads, Permissions) */}
      {drawer !== 'none' && (
        <div className="flex-1 overflow-y-auto android-scroll p-3.5 space-y-3 bg-slate-950 text-slate-100">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold capitalize">{drawer}</h3>
            <button
              type="button"
              onClick={() => setDrawer('none')}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {drawer === 'tabs' && (
            <div className="space-y-2.5">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => addTab(false)}
                  className="flex-1 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> New Tab
                </button>
                <button
                  type="button"
                  onClick={() => addTab(true)}
                  className="flex-1 py-2 rounded-xl bg-purple-600/80 hover:bg-purple-600 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <EyeOff className="w-4 h-4" /> Private Tab
                </button>
              </div>
              {tabs.map((t) => (
                <div
                  key={t.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    t.id === activeTab?.id ? 'border-sky-500 bg-sky-500/10' : 'border-slate-800 bg-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTabId(t.id);
                      setAddressInput(t.url);
                      setDrawer('none');
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="text-xs font-semibold flex items-center gap-1.5 truncate">
                      {t.incognito && <EyeOff className="w-3.5 h-3.5 text-purple-400 shrink-0" />}
                      <span className="truncate">{t.title}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{t.url || 'New Tab'}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => closeTab(t.id)}
                    className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {drawer === 'bookmarks' && (
            <div className="space-y-2">
              {bookmarks.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">No bookmarks saved yet.</p>
              ) : (
                bookmarks.map((bm) => (
                  <div key={bm.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawer('none');
                        if (activeTab) navigateTab(activeTab.id, bm.url, true);
                      }}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-medium truncate">{bm.title}</div>
                      <div className="text-[10px] text-slate-400 truncate">{bm.url}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteRecord('chrome_bookmarks', bm.id).then(refreshStorage);
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {drawer === 'history' && (
            <div className="space-y-2">
              {historyList.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearStore('chrome_history').then(refreshStorage)}
                  className="text-xs text-rose-400 hover:underline cursor-pointer"
                >
                  Clear browsing history
                </button>
              )}
              {historyList.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">Browsing history is empty.</p>
              ) : (
                historyList.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setDrawer('none');
                      if (activeTab) navigateTab(activeTab.id, h.url, true);
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-left cursor-pointer"
                  >
                    <div className="text-xs font-medium truncate">{h.title}</div>
                    <div className="text-[10px] text-slate-400 truncate">{h.url}</div>
                  </button>
                ))
              )}
            </div>
          )}

          {drawer === 'downloads' && (
            <div className="space-y-2">
              {downloads.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">No downloads recorded yet.</p>
              ) : (
                downloads.map((dl) => (
                  <div key={dl.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-xs font-medium truncate">{dl.filename}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {(dl.sizeBytes / 1024).toFixed(1)} KB · {new Date(dl.downloadedAt).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {drawer === 'permissions' && (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5">
                <p className="font-semibold text-white">Active Site Security & Storage</p>
                <p className="text-slate-400">URL: {activeTab?.url || 'chrome://newtab'}</p>
                <p className="text-slate-400">Mode: {activeTab?.incognito ? 'Incognito (No history saved)' : 'Standard'}</p>
                <p className="text-slate-400">Cookies & LocalStorage: Browser-managed</p>
                <p className="text-slate-400">IndexedDB: Active (USAVirtualAndroidProDB)</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
                <p className="font-semibold text-white">External Authentication Policy</p>
                <p className="text-slate-400 leading-relaxed">
                  Sites that forbid embedded framing (X-Frame-Options / CSP) or require login open safely via reader preview or official external browser tabs without spoofing device identity.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Page Viewport */}
      {drawer === 'none' && activeTab && (
        <div className="flex-1 flex flex-col overflow-hidden relative">
          {activeTab.loading && (
            <div className="h-0.5 w-full bg-slate-800 overflow-hidden">
              <div className="h-full w-1/2 bg-sky-500 animate-pulse" />
            </div>
          )}

          {activeTab.error && (
            <div className="p-5 space-y-3">
              <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs space-y-1.5">
                <p className="font-semibold text-rose-500">This site could not be loaded</p>
                <p className="text-slate-400">{activeTab.error}</p>
              </div>
              <a
                href={activeTab.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-medium"
              >
                Open in External Browser <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {!activeTab.error && activeTab.pageData.mode === 'home' && (
            <div className="flex-1 overflow-y-auto android-scroll p-5 space-y-5">
              <div className="text-center pt-4">
                {activeTab.incognito ? (
                  <>
                    <div className="w-12 h-12 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center mx-auto mb-2">
                      <EyeOff className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-semibold">You&apos;ve gone Incognito</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Pages you view in this tab won&apos;t appear in Chrome browsing history.
                    </p>
                  </>
                ) : (
                  <>
                    <Globe className="w-10 h-10 text-sky-500 mx-auto mb-2" />
                    <h3 className="text-base font-display font-semibold">Chrome for Android</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Enter any HTTPS URL above or pick a quick destination
                    </p>
                  </>
                )}
              </div>

              <div>
                <p className="text-[11px] font-semibold text-slate-500 mb-2">Quick Destinations</p>
                <div className="grid grid-cols-2 gap-2">
                  {QUICK_SITES.map((site) => (
                    <button
                      key={site.url}
                      type="button"
                      onClick={() => navigateTab(activeTab.id, site.url, true)}
                      className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-sky-500/50 text-left cursor-pointer"
                    >
                      <div className="text-xs font-semibold truncate">{site.title}</div>
                      <div className="text-[10px] text-slate-500 truncate">{site.url}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!activeTab.error && activeTab.pageData.mode === 'iframe' && (
            <div className="flex-1 flex flex-col bg-white">
              <div className="px-3 py-1 bg-slate-100 text-slate-600 text-[10px] flex items-center justify-between border-b border-slate-200">
                <span className="truncate">Live Frame: {activeTab.pageData.finalUrl}</span>
                <a
                  href={activeTab.pageData.finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-600 hover:underline inline-flex items-center gap-1 shrink-0 ml-2"
                >
                  Pop out <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
              <iframe
                src={activeTab.pageData.finalUrl}
                title={activeTab.title}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="flex-1 w-full border-0 bg-white"
              />
            </div>
          )}

          {!activeTab.error && activeTab.pageData.mode === 'reader_proxy' && (
            <div className="flex-1 overflow-y-auto android-scroll p-4 space-y-4">
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-700 dark:text-amber-300 space-y-2">
                <p>{activeTab.pageData.reason}</p>
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={activeTab.pageData.finalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline"
                  >
                    Open full interactive site <ExternalLink className="w-3 h-3" />
                  </a>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setZoomPercent((z) => Math.max(80, z - 10))}
                      className="p-1 rounded bg-black/10 dark:bg-white/10 cursor-pointer"
                      title="Zoom out"
                    >
                      <ZoomOut className="w-3 h-3" />
                    </button>
                    <span className="font-mono text-[10px]">{zoomPercent}%</span>
                    <button
                      type="button"
                      onClick={() => setZoomPercent((z) => Math.min(150, z + 10))}
                      className="p-1 rounded bg-black/10 dark:bg-white/10 cursor-pointer"
                      title="Zoom in"
                    >
                      <ZoomIn className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ fontSize: `${zoomPercent}%` }} className="space-y-3">
                <h2 className="text-base font-display font-bold leading-snug">
                  {activeTab.pageData.title}
                </h2>
                {(activeTab.pageData.paragraphs || []).map((p, idx) => (
                  <p key={idx} className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {p}
                  </p>
                ))}
              </div>

              {(activeTab.pageData.links || []).length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">Links on this page</p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeTab.pageData.links!.map((lnk, idx) => (
                      <button
                        key={`${lnk.href}-${idx}`}
                        type="button"
                        onClick={() => navigateTab(activeTab.id, lnk.href, true)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 hover:bg-sky-500/15 text-[11px] text-sky-600 dark:text-sky-400 truncate max-w-full cursor-pointer"
                      >
                        {lnk.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!activeTab.error && activeTab.pageData.mode === 'external_auth_required' && (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <Shield className="w-10 h-10 text-amber-400" />
              <h3 className="text-sm font-semibold">External Browser Required</h3>
              <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                {activeTab.pageData.reason}
              </p>
              <a
                href={activeTab.pageData.finalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                Open {activeTab.pageData.title} Externally <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {activeTab.loading && (
            <div className="absolute inset-0 bg-slate-950/35 backdrop-blur-[1px] flex items-center justify-center pointer-events-none">
              <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
