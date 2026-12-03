import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  Home,
  Radio,
  Tv,
  ThumbsUp,
  Share2,
  ArrowLeft,
  Bell,
  Loader2,
  AlertCircle,
  Film,
  UserCheck,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { googleApiFetch } from '../core/authManager';
import { monitoredFetch } from '../core/logger';
import { getPref, setPref } from '../core/indexedDb';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { ConfirmActionModal } from '../components/ConfirmActionModal';

type YtTab = 'trending' | 'live' | 'shorts' | 'subscriptions' | 'liked';

interface YtVideoItem {
  id: string;
  kind: 'video' | 'channel';
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  thumbnail: string;
  publishedAt: string;
  viewCount?: string;
  lengthText?: string;
  isLive?: boolean;
}

interface WatchDetail {
  title?: string;
  viewCountText?: string;
  isLive?: boolean;
  dateText?: string;
  channelTitle?: string;
  channelId?: string;
  subscriberText?: string;
  description?: string;
  relatedVideos?: YtVideoItem[];
}

export const YouTubeApp: React.FC = () => {
  const { prefs, googleUser, googleToken, connectGoogle, authLoading, appIntent, clearAppIntent, showToast } = useDevice();

  const [tab, setTab] = useState<YtTab>('trending');
  const [query, setQuery] = useState('');
  const [searchSubmitted, setSearchSubmitted] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [items, setItems] = useState<YtVideoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [activeVideo, setActiveVideo] = useState<YtVideoItem | null>(null);
  const [watchDetail, setWatchDetail] = useState<WatchDetail | null>(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [activeChannel, setActiveChannel] = useState<{ info: any; videos: YtVideoItem[] } | null>(null);

  // Google OAuth subs/likes vs Local zero-API IndexedDB subs/likes
  const [subscribedIds, setSubscribedIds] = useState<Record<string, string>>({});
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [localSubs, setLocalSubs] = useState<Array<{ channelId: string; channelTitle: string }>>([]);
  const [localLikes, setLocalLikes] = useState<YtVideoItem[]>([]);

  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    action: () => Promise<void>;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Load local zero-API subscriptions & liked videos from IndexedDB
  useEffect(() => {
    Promise.all([
      getPref<Array<{ channelId: string; channelTitle: string }>>('yt_local_subs'),
      getPref<YtVideoItem[]>('yt_local_likes'),
    ])
      .then(([subs, likes]) => {
        if (Array.isArray(subs)) setLocalSubs(subs);
        if (Array.isArray(likes)) setLocalLikes(likes);
      })
      .catch(() => {});
  }, []);

  const parseItems = useCallback((rawItems: any[]): YtVideoItem[] => {
    return rawItems.map((it: any) => {
      const id =
        typeof it.id === 'string'
          ? it.id
          : it.id?.videoId || it.id?.channelId || it.snippet?.resourceId?.channelId || '';
      const isChannel = it.id?.kind === 'youtube#channel' || it.kind === 'youtube#subscription';
      return {
        id,
        kind: isChannel ? 'channel' : 'video',
        title: it.snippet?.title || 'Untitled',
        description: it.snippet?.description || '',
        channelId: it.snippet?.channelId || it.snippet?.resourceId?.channelId || id,
        channelTitle: it.snippet?.channelTitle || it.snippet?.title || '',
        thumbnail:
          it.snippet?.thumbnails?.medium?.url ||
          it.snippet?.thumbnails?.high?.url ||
          it.snippet?.thumbnails?.default?.url ||
          '',
        publishedAt: it.snippet?.publishedAt || '',
        viewCount: it.statistics?.viewCount || it.statistics?.viewCountText,
        lengthText: it.statistics?.lengthText,
        isLive: Boolean(it.statistics?.isLive),
      };
    });
  }, []);

  const fetchYouTube = useCallback(
    async (mode: YtTab | 'search', qStr = searchSubmitted, silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const region = prefs.region.countryCode || 'US';

        // Handle local zero-API Liked tab directly from IndexedDB
        if (mode === 'liked' && !googleToken) {
          setItems(localLikes);
          setLastUpdated(new Date().toLocaleTimeString(prefs.region.locale));
          setLoading(false);
          return;
        }

        // Handle local zero-API Subscriptions tab via real-time YouTube RSS feeds
        if (mode === 'subscriptions' && !googleToken) {
          if (localSubs.length === 0) {
            setItems([]);
            setLastUpdated(new Date().toLocaleTimeString(prefs.region.locale));
            setLoading(false);
            return;
          }
          const ids = localSubs.map((s) => s.channelId).filter(Boolean).join(',');
          const res = await monitoredFetch(
            `/api/youtube/videos?mode=subscriptions_rss&channelIds=${encodeURIComponent(ids)}`
          );
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to load local RSS subscriptions');
          setItems(parseItems(data.items || []));
          setLastUpdated(new Date().toLocaleTimeString(prefs.region.locale));
          setLoading(false);
          return;
        }

        const headers: Record<string, string> = {};
        if (googleToken) headers.Authorization = `Bearer ${googleToken}`;
        const url = `/api/youtube/videos?mode=${mode}&regionCode=${encodeURIComponent(region)}${
          qStr ? `&q=${encodeURIComponent(qStr)}` : ''
        }`;
        const res = await monitoredFetch(url, { headers });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `YouTube error ${res.status}`);
        }
        const parsed = parseItems(data.items || []);
        setItems(parsed);
        setLastUpdated(new Date().toLocaleTimeString(prefs.region.locale));

        if (mode === 'subscriptions') {
          const mapObj: Record<string, string> = {};
          for (const raw of data.items || []) {
            const chId = raw.snippet?.resourceId?.channelId;
            if (chId && raw.id) mapObj[chId] = raw.id;
          }
          setSubscribedIds(mapObj);
        }
        if (mode === 'liked') {
          const lMap: Record<string, boolean> = {};
          for (const p of parsed) lMap[p.id] = true;
          setLikedIds((prev) => ({ ...prev, ...lMap }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load YouTube');
      } finally {
        setLoading(false);
      }
    },
    [googleToken, prefs.region.countryCode, prefs.region.locale, searchSubmitted, localLikes, localSubs, parseItems]
  );

  // Initial & tab-change fetch
  useEffect(() => {
    if (searchSubmitted && tab === 'trending') return;
    fetchYouTube(searchSubmitted ? 'search' : tab, searchSubmitted);
  }, [tab, googleToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real-time auto-refresh every 30s when enabled on feeds
  useEffect(() => {
    if (!autoRefresh || activeVideo || activeChannel) return;
    const id = window.setInterval(() => {
      fetchYouTube(searchSubmitted ? 'search' : tab, searchSubmitted, true);
    }, 30000);
    return () => window.clearInterval(id);
  }, [autoRefresh, activeVideo, activeChannel, tab, searchSubmitted, fetchYouTube]);

  // Live YouTube autocomplete suggestions
  useEffect(() => {
    if (!query.trim() || !showSuggestions) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      fetch(`/api/youtube/suggest?q=${encodeURIComponent(query.trim())}&regionCode=${prefs.region.countryCode || 'US'}`)
        .then((r) => r.json())
        .then((d) => setSuggestions(Array.isArray(d.suggestions) ? d.suggestions : []))
        .catch(() => setSuggestions([]));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query, showSuggestions, prefs.region.countryCode]);

  // Handle intent from Google Search app
  useEffect(() => {
    if (appIntent?.target === 'youtube' && appIntent.searchQuery) {
      const q = appIntent.searchQuery;
      clearAppIntent();
      setQuery(q);
      setSearchSubmitted(q);
      fetchYouTube('search', q);
    }
  }, [appIntent, clearAppIntent, fetchYouTube]);

  // Fetch live real-time watch metadata + related videos when a video opens
  const openVideoPlayer = async (video: YtVideoItem) => {
    setActiveVideo(video);
    setActiveChannel(null);
    setWatchDetail(null);
    setWatchLoading(true);
    try {
      const res = await monitoredFetch(`/api/youtube/watch?videoId=${encodeURIComponent(video.id)}`);
      if (res.ok) {
        const d = await res.json();
        setWatchDetail({
          title: d.title || video.title,
          viewCountText: d.viewCountText || video.viewCount,
          isLive: Boolean(d.isLive || video.isLive),
          dateText: d.dateText || video.publishedAt,
          channelTitle: d.channelTitle || video.channelTitle,
          channelId: d.channelId || video.channelId,
          subscriberText: d.subscriberText,
          description: d.description || video.description,
          relatedVideos: parseItems(d.relatedVideos || []),
        });
      }
    } catch {
      // keep base video metadata cleanly
    } finally {
      setWatchLoading(false);
    }
  };

  const openChannel = async (channelId: string) => {
    if (!channelId) return;
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (googleToken) headers.Authorization = `Bearer ${googleToken}`;
      const res = await monitoredFetch(`/api/youtube/videos?mode=channel&channelId=${encodeURIComponent(channelId)}`, {
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Channel load failed');
      const info = data.items?.[0] || null;
      const recentVideos = parseItems(info?.recentVideos || []);
      setActiveChannel({ info, videos: recentVideos });
      setActiveVideo(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open channel');
    } finally {
      setLoading(false);
    }
  };

  const isVideoLiked = (videoId: string) =>
    googleToken ? Boolean(likedIds[videoId]) : localLikes.some((v) => v.id === videoId);

  const isChannelSubscribed = (channelId: string) =>
    googleToken ? Boolean(subscribedIds[channelId]) : localSubs.some((s) => s.channelId === channelId);

  const handleLikeVideo = async (video: YtVideoItem) => {
    if (!googleToken) {
      const exists = localLikes.some((v) => v.id === video.id);
      const next = exists ? localLikes.filter((v) => v.id !== video.id) : [video, ...localLikes];
      setLocalLikes(next);
      await setPref('yt_local_likes', next);
      showToast(exists ? 'Removed from Local Liked Videos' : 'Saved to Local Liked Videos');
      return;
    }
    const alreadyLiked = Boolean(likedIds[video.id]);
    const rating = alreadyLiked ? 'none' : 'like';
    const res = await googleApiFetch(
      `https://www.googleapis.com/youtube/v3/videos/rate?id=${encodeURIComponent(video.id)}&rating=${rating}`,
      { method: 'POST' }
    );
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error?.message || `YouTube rating failed (${res.status})`);
    }
    setLikedIds((prev) => ({ ...prev, [video.id]: !alreadyLiked }));
    showToast(alreadyLiked ? 'Removed like' : 'Added to YouTube Liked videos');
  };

  const handleToggleSubscription = async (channelId: string, channelTitle: string) => {
    if (!googleToken) {
      const exists = localSubs.some((s) => s.channelId === channelId);
      const next = exists
        ? localSubs.filter((s) => s.channelId !== channelId)
        : [{ channelId, channelTitle }, ...localSubs];
      setLocalSubs(next);
      await setPref('yt_local_subs', next);
      showToast(exists ? `Unfollowed ${channelTitle}` : `Subscribed locally to ${channelTitle} (RSS live feed)`);
      return;
    }
    const existingSubId = subscribedIds[channelId];
    if (existingSubId) {
      const res = await googleApiFetch(
        `https://www.googleapis.com/youtube/v3/subscriptions?id=${encodeURIComponent(existingSubId)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error('Failed to unsubscribe');
      setSubscribedIds((prev) => {
        const copy = { ...prev };
        delete copy[channelId];
        return copy;
      });
      showToast(`Unsubscribed from ${channelTitle}`);
    } else {
      const res = await googleApiFetch(
        `https://www.googleapis.com/youtube/v3/subscriptions?part=snippet`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            snippet: { resourceId: { kind: 'youtube#channel', channelId } },
          }),
        }
      );
      const d = await res.json();
      if (!res.ok) throw new Error(d.error?.message || 'Failed to subscribe');
      setSubscribedIds((prev) => ({ ...prev, [channelId]: d.id }));
      showToast(`Subscribed to ${channelTitle}`);
    }
  };

  const runSearch = (qStr: string) => {
    const clean = qStr.trim();
    if (!clean) return;
    setShowSuggestions(false);
    setActiveVideo(null);
    setActiveChannel(null);
    setQuery(clean);
    setSearchSubmitted(clean);
    fetchYouTube('search', clean);
  };

  const effectiveChannelId = watchDetail?.channelId || activeVideo?.channelId || '';
  const effectiveChannelTitle = watchDetail?.channelTitle || activeVideo?.channelTitle || '';

  return (
    <div className="relative flex flex-col h-full bg-slate-950 text-slate-100">
      {/* Top YouTube Bar */}
      <div className="px-3 py-2 border-b border-slate-800 space-y-2 relative z-20 bg-slate-950">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(activeVideo || activeChannel || searchSubmitted) && (
              <button
                type="button"
                onClick={() => {
                  if (activeVideo) {
                    setActiveVideo(null);
                  } else if (activeChannel) {
                    setActiveChannel(null);
                  } else {
                    setSearchSubmitted('');
                    setQuery('');
                    fetchYouTube(tab, '');
                  }
                }}
                className="p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <span className="text-sm font-display font-bold tracking-tight flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px]">YT</span>
              YouTube
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAutoRefresh((a) => !a)}
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
                autoRefresh
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400'
              }`}
              title="Toggle 30s live auto-refresh"
            >
              <Clock className="w-2.5 h-2.5" />
              {autoRefresh ? 'Live 30s' : 'Paused'}
            </button>
            <button
              type="button"
              onClick={() => fetchYouTube(searchSubmitted ? 'search' : tab, searchSubmitted)}
              className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
              title="Refresh feed now"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
          className="relative"
        >
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-full px-3 py-1.5">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder="Search live YouTube videos & streams..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
          </div>

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-9 z-30 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
              {suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => runSearch(sug)}
                  className="w-full px-3 py-2 text-left text-xs hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <Search className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate">{sug}</span>
                </button>
              ))}
            </div>
          )}
        </form>
      </div>

      {/* Video Player View */}
      {activeVideo && (
        <div
          className="flex-1 overflow-y-auto android-scroll"
          onClick={() => setShowSuggestions(false)}
        >
          <div className="aspect-video w-full bg-black">
            <iframe
              src={`https://www.youtube.com/embed/${encodeURIComponent(activeVideo.id)}?autoplay=1`}
              title={activeVideo.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          </div>
          <div className="p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold leading-snug">
                {watchDetail?.title || activeVideo.title}
              </h3>
              {(watchDetail?.isLive || activeVideo.isLive) && (
                <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold shrink-0">
                  LIVE
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <button
                type="button"
                onClick={() => openChannel(effectiveChannelId)}
                className="font-semibold text-sky-400 hover:underline cursor-pointer text-left"
              >
                {effectiveChannelTitle}
                {watchDetail?.subscriberText ? ` · ${watchDetail.subscriberText}` : ''}
              </button>
              {(watchDetail?.viewCountText || activeVideo.viewCount) && (
                <span className="tabular-nums">
                  {(() => {
                    const vc = watchDetail?.viewCountText || activeVideo.viewCount || '';
                    return /^\d+$/.test(String(vc)) ? `${Number(vc).toLocaleString()} views` : vc;
                  })()}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  googleToken
                    ? setConfirmAction({
                        title: isVideoLiked(activeVideo.id) ? 'Remove Like?' : 'Like this video?',
                        description: `Update your YouTube rating for "${activeVideo.title}".`,
                        action: () => handleLikeVideo(activeVideo),
                      })
                    : handleLikeVideo(activeVideo)
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  isVideoLiked(activeVideo.id) ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-200'
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" />
                {isVideoLiked(activeVideo.id) ? 'Liked' : 'Like'}
              </button>

              {effectiveChannelId && (
                <button
                  type="button"
                  onClick={() =>
                    googleToken
                      ? setConfirmAction({
                          title: isChannelSubscribed(effectiveChannelId) ? 'Unsubscribe?' : 'Subscribe to Channel?',
                          description: `${
                            isChannelSubscribed(effectiveChannelId) ? 'Unsubscribe from' : 'Subscribe to'
                          } ${effectiveChannelTitle} on YouTube?`,
                          action: () => handleToggleSubscription(effectiveChannelId, effectiveChannelTitle),
                        })
                      : handleToggleSubscription(effectiveChannelId, effectiveChannelTitle)
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    isChannelSubscribed(effectiveChannelId)
                      ? 'bg-slate-700 text-slate-200'
                      : 'bg-red-600 text-white'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  {isChannelSubscribed(effectiveChannelId) ? 'Subscribed' : 'Subscribe'}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const link = `https://www.youtube.com/watch?v=${activeVideo.id}`;
                  navigator.clipboard?.writeText(link);
                  showToast('YouTube link copied');
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto android-scroll">
              {watchLoading ? 'Loading real-time details...' : watchDetail?.description || activeVideo.description || 'No description provided.'}
            </div>

            {watchDetail?.relatedVideos && watchDetail.relatedVideos.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-xs font-semibold text-slate-400">Up Next (Live Related)</div>
                {watchDetail.relatedVideos.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => openVideoPlayer(rel)}
                    className="w-full text-left flex gap-2.5 p-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer"
                  >
                    <img
                      src={rel.thumbnail}
                      alt={rel.title}
                      referrerPolicy="no-referrer"
                      className="w-24 h-14 rounded-lg object-cover shrink-0 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold line-clamp-2">{rel.title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {rel.channelTitle} {rel.viewCount ? `· ${rel.viewCount}` : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Channel Detail View (with Real-Time RSS Uploads) */}
      {!activeVideo && activeChannel && (
        <div
          className="flex-1 overflow-y-auto android-scroll p-3.5 space-y-3"
          onClick={() => setShowSuggestions(false)}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {activeChannel.info?.snippet?.thumbnails?.medium?.url && (
                <img
                  src={activeChannel.info.snippet.thumbnails.medium.url}
                  alt={activeChannel.info.snippet.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover bg-slate-800 shrink-0"
                />
              )}
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">{activeChannel.info?.snippet?.title}</h3>
                {activeChannel.info?.statistics?.subscriberCount && (
                  <p className="text-[11px] text-slate-400">
                    {Number(activeChannel.info.statistics.subscriberCount).toLocaleString()} subscribers
                  </p>
                )}
              </div>
            </div>
            {activeChannel.info?.id && (
              <button
                type="button"
                onClick={() =>
                  handleToggleSubscription(
                    activeChannel.info.id,
                    activeChannel.info?.snippet?.title || 'Channel'
                  )
                }
                className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer ${
                  isChannelSubscribed(activeChannel.info.id)
                    ? 'bg-slate-800 text-slate-200'
                    : 'bg-red-600 text-white'
                }`}
              >
                {isChannelSubscribed(activeChannel.info.id) ? 'Subscribed' : 'Subscribe'}
              </button>
            )}
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {activeChannel.info?.snippet?.description}
          </p>

          {activeChannel.videos.length > 0 && (
            <div className="space-y-2 pt-2">
              <div className="text-xs font-semibold text-slate-400">Latest Channel Uploads (Live RSS)</div>
              {activeChannel.videos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => openVideoPlayer(v)}
                  className="w-full text-left flex gap-2.5 p-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer"
                >
                  <img
                    src={v.thumbnail}
                    alt={v.title}
                    referrerPolicy="no-referrer"
                    className="w-28 h-16 rounded-lg object-cover shrink-0 bg-slate-800"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold line-clamp-2">{v.title}</div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      {v.publishedAt ? new Date(v.publishedAt).toLocaleDateString() : ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Feed View */}
      {!activeVideo && !activeChannel && (
        <div
          className="flex-1 overflow-y-auto android-scroll p-3 space-y-3"
          onClick={() => setShowSuggestions(false)}
        >
          <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
            <span>
              {googleUser
                ? `Signed in: ${googleUser.email}`
                : 'Real-Time Public YouTube (No API Key Required)'}
            </span>
            {lastUpdated && <span className="tabular-nums">Updated {lastUpdated}</span>}
          </div>

          {(tab === 'subscriptions' || tab === 'liked') && !googleToken && (
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">
                {tab === 'subscriptions'
                  ? `Showing ${localSubs.length} locally followed channel(s) via live RSS. Sign in for Google subs:`
                  : `Showing ${localLikes.length} locally saved video(s). Sign in for YouTube Likes:`}
              </span>
              <GoogleSignInButton
                onClick={() => connectGoogle(true).catch(() => {})}
                loading={authLoading}
              />
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-red-500" />
              <span className="text-xs">Loading real-time YouTube feed...</span>
            </div>
          ) : items.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-10">
              {tab === 'subscriptions' && !googleToken
                ? 'Subscribe to any channel while watching a video to follow its real-time uploads here.'
                : tab === 'liked' && !googleToken
                ? 'Tap Like on any video to save it here.'
                : 'No videos returned.'}
            </p>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() =>
                    item.kind === 'channel' ? openChannel(item.channelId) : openVideoPlayer(item)
                  }
                  className="w-full text-left rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden hover:border-slate-700 transition-colors cursor-pointer"
                >
                  {item.thumbnail && (
                    <div className="relative aspect-video w-full bg-slate-800 overflow-hidden">
                      <img
                        src={item.thumbnail}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {item.isLive ? (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                          LIVE
                        </span>
                      ) : item.lengthText ? (
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono">
                          {item.lengthText}
                        </span>
                      ) : null}
                    </div>
                  )}
                  <div className="p-3 space-y-1">
                    <h4 className="text-xs font-semibold line-clamp-2">{item.title}</h4>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                      <span>{item.channelTitle}</span>
                      {item.viewCount && (
                        <>
                          <span>·</span>
                          <span>
                            {/^\d+$/.test(String(item.viewCount))
                              ? `${Number(item.viewCount).toLocaleString()} views`
                              : item.viewCount}
                          </span>
                        </>
                      )}
                      {item.publishedAt && (
                        <>
                          <span>·</span>
                          <span>
                            {/^\d{4}-\d{2}-\d{2}/.test(item.publishedAt)
                              ? new Date(item.publishedAt).toLocaleDateString()
                              : item.publishedAt}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom YouTube Navigation */}
      <div className="h-12 px-2 border-t border-slate-800 bg-slate-950 grid grid-cols-5 items-center text-[10px]">
        {(
          [
            { id: 'trending', label: 'Home', icon: Home },
            { id: 'live', label: 'Live', icon: Radio },
            { id: 'shorts', label: 'Shorts', icon: Film },
            { id: 'subscriptions', label: 'Subs', icon: Tv },
            { id: 'liked', label: 'Liked', icon: UserCheck },
          ] as const
        ).map((nav) => {
          const Icon = nav.icon;
          const active = tab === nav.id && !searchSubmitted;
          return (
            <button
              key={nav.id}
              type="button"
              onClick={() => {
                setActiveVideo(null);
                setActiveChannel(null);
                setSearchSubmitted('');
                setTab(nav.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 cursor-pointer ${
                active ? 'text-white font-semibold' : 'text-slate-500'
              }`}
            >
              <Icon className={`w-4 h-4 ${nav.id === 'live' && active ? 'text-red-500' : ''}`} />
              <span>{nav.label}</span>
            </button>
          );
        })}
      </div>

      {confirmAction && (
        <ConfirmActionModal
          open={true}
          title={confirmAction.title}
          description={confirmAction.description}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            const fn = confirmAction.action;
            setConfirmAction(null);
            fn().catch((err) => showToast(err instanceof Error ? err.message : 'Action failed'));
          }}
        />
      )}
    </div>
  );
};
