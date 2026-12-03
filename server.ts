import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import dns from 'dns';
import net from 'net';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_PATH = path.join(DATA_DIR, 'app_store.json');
const APP_EMAIL_DOMAIN = (process.env.APP_EMAIL_DOMAIN || 'usavirtual.local').replace(/[^a-zA-Z0-9.-]/g, '');

// Ephemeral fallback signing key in memory if SESSION_SECRET is not provided
const TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface LocalAccount {
  id: string;
  email: string;
  displayName: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface LocalMailMessage {
  id: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  folder: 'inbox' | 'sent' | 'trash';
  read: boolean;
  starred: boolean;
  createdAt: string;
}

interface AppStore {
  accounts: LocalAccount[];
  messages: LocalMailMessage[];
}

function ensureStore(): AppStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial: AppStore = { accounts: [], messages: [] };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as AppStore;
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
    };
  } catch {
    return { accounts: [], messages: [] };
  }
}

function saveStore(store: AppStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, s, 64).toString('hex');
  return { salt: s, hash };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signSessionToken(payload: { id: string; email: string; displayName: string; exp: number }): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): { id: string; email: string; displayName: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isPrivateIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/, '');
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  if (net.isIPv6(normalized)) {
    const lower = normalized.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe80:')) return true; // Link-local
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are permitted.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Access to local or internal hostnames is blocked.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Access to private or loopback IP addresses is blocked.');
    }
    return parsed;
  }
  const records = await dns.promises.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error('Hostname could not be resolved.');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Resolved destination IP is in a restricted private range.');
    }
  }
  return parsed;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)));
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

async function fetchJsonWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text, headers: res.headers };
  } finally {
    clearTimeout(timer);
  }
}

async function lookupPublicIpInfo(ip?: string) {
  const target = ip && !isPrivateIp(ip) ? encodeURIComponent(ip) : '';
  // Try ipwho.is first, then ipapi.co
  try {
    const url = target ? `https://ipwho.is/${target}` : 'https://ipwho.is/';
    const res = await fetchJsonWithTimeout(url, { headers: { Accept: 'application/json' } }, 6000);
    if (res.ok && res.json && typeof res.json === 'object') {
      const d = res.json as Record<string, any>;
      if (d.success !== false && d.ip) {
        return {
          ip: String(d.ip),
          country: String(d.country || 'Unknown'),
          countryCode: String(d.country_code || ''),
          region: String(d.region || ''),
          city: String(d.city || ''),
          isp: String(d.connection?.isp || d.connection?.org || 'Unknown ISP'),
          asn: d.connection?.asn ? `AS${d.connection.asn}` : '',
          timezone: String(d.timezone?.id || ''),
          provider: 'ipwho.is',
          isUsaExit: String(d.country_code || '').toUpperCase() === 'US',
        };
      }
    }
  } catch {
    // Fallback below
  }

  try {
    const url = target ? `https://ipapi.co/${target}/json/` : 'https://ipapi.co/json/';
    const res = await fetchJsonWithTimeout(url, { headers: { Accept: 'application/json', 'User-Agent': 'USAVirtualAndroidPro/1.0' } }, 6000);
    if (res.ok && res.json && typeof res.json === 'object') {
      const d = res.json as Record<string, any>;
      if (d.ip && !d.error) {
        return {
          ip: String(d.ip),
          country: String(d.country_name || 'Unknown'),
          countryCode: String(d.country_code || ''),
          region: String(d.region || ''),
          city: String(d.city || ''),
          isp: String(d.org || 'Unknown ISP'),
          asn: String(d.asn || ''),
          timezone: String(d.timezone || ''),
          provider: 'ipapi.co',
          isUsaExit: String(d.country_code || '').toUpperCase() === 'US',
        };
      }
    }
  } catch {
    // Fallback to ipify
  }

  const ipify = await fetchJsonWithTimeout('https://api.ipify.org?format=json', {}, 5000);
  const ipStr = (ipify.json as any)?.ip || ip || null;
  return {
    ip: ipStr,
    country: 'Unknown',
    countryCode: '',
    region: '',
    city: '',
    isp: 'Geolocation lookup rate-limited or unavailable',
    asn: '',
    timezone: '',
    provider: 'api.ipify.org',
    isUsaExit: false,
  };
}

function extractBalancedJson(source: string, startIdx: number): string | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIdx; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return source.slice(startIdx, i + 1);
      }
    }
  }
  return null;
}

async function scrapePublicYouTube(
  query: string,
  options: { shortsOnly?: boolean; liveOnly?: boolean; regionCode?: string } = {}
) {
  const { shortsOnly = false, liveOnly = false, regionCode = 'US' } = options;
  const searchStr = shortsOnly ? `${query} #shorts` : query;
  const spParam = liveOnly ? '&sp=EgJAAQ%3D%3D' : '';
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    searchStr
  )}&hl=en&gl=${encodeURIComponent(regionCode.toUpperCase())}${spParam}`;
  const r = await fetchJsonWithTimeout(
    url,
    {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    },
    9000
  );
  if (!r.ok || !r.text) {
    throw new Error(`Public YouTube fetch returned HTTP ${r.status}`);
  }
  const marker = 'var ytInitialData = ';
  const idx = r.text.indexOf(marker);
  if (idx === -1) {
    throw new Error('Could not locate YouTube feed data.');
  }
  const jsonStart = r.text.indexOf('{', idx + marker.length);
  if (jsonStart === -1) {
    throw new Error('Malformed YouTube feed structure.');
  }
  const rawJson = extractBalancedJson(r.text, jsonStart);
  if (!rawJson) {
    throw new Error('Failed to parse YouTube feed payload.');
  }
  const parsed = JSON.parse(rawJson);
  const sections =
    parsed?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

  const videos: Array<{
    videoId: string;
    title: string;
    channelTitle: string;
    channelId: string;
    thumbnailUrl: string;
    publishedAt: string;
    viewCountText: string;
    lengthText: string;
    isLive: boolean;
    description: string;
  }> = [];

  for (const sec of sections) {
    const items = sec?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      const vr = item.videoRenderer;
      if (!vr || !vr.videoId) continue;
      const title =
        vr.title?.runs?.map((run: any) => run.text).join('') ||
        vr.title?.simpleText ||
        'Untitled';
      const channelTitle =
        vr.ownerText?.runs?.[0]?.text ||
        vr.longBylineText?.runs?.[0]?.text ||
        'YouTube Creator';
      const channelId =
        vr.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '';
      const thumbs = vr.thumbnail?.thumbnails || [];
      const thumbnailUrl =
        thumbs[thumbs.length - 1]?.url ||
        `https://i.ytimg.com/vi/${vr.videoId}/mqdefault.jpg`;
      const viewCountText =
        vr.viewCountText?.simpleText ||
        vr.viewCountText?.runs?.map((x: any) => x.text).join('') ||
        vr.shortViewCountText?.simpleText ||
        vr.shortViewCountText?.runs?.map((x: any) => x.text).join('') ||
        '';
      const lengthText = vr.lengthText?.simpleText || '';
      const hasLiveBadge =
        Array.isArray(vr.badges) &&
        vr.badges.some(
          (b: any) =>
            b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW' ||
            String(b?.metadataBadgeRenderer?.label || '').toUpperCase() === 'LIVE'
        );
      const hasLiveOverlay =
        Array.isArray(vr.thumbnailOverlays) &&
        vr.thumbnailOverlays.some(
          (o: any) => o?.thumbnailOverlayTimeStatusRenderer?.style === 'LIVE'
        );
      const isLive = Boolean(hasLiveBadge || hasLiveOverlay || /watching/i.test(viewCountText));
      const publishedAt = vr.publishedTimeText?.simpleText || (isLive ? 'Streaming Live' : '');
      const description =
        vr.detailedMetadataSnippets?.[0]?.snippetText?.runs?.map((x: any) => x.text).join('') || '';

      videos.push({
        videoId: vr.videoId,
        title,
        channelTitle,
        channelId,
        thumbnailUrl,
        publishedAt,
        viewCountText,
        lengthText,
        isLive,
        description,
      });
      if (videos.length >= 18) break;
    }
    if (videos.length >= 18) break;
  }

  return videos;
}

async function fetchYouTubeChannelRss(channelId: string) {
  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const feedRes = await fetchJsonWithTimeout(
    feedUrl,
    { headers: { 'User-Agent': 'USAVirtualAndroidPro/1.0' } },
    7000
  );
  if (!feedRes.ok || !feedRes.text) {
    return { channelTitle: 'YouTube Channel', videos: [] as any[] };
  }
  const chTitle = stripTags(
    (feedRes.text.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/) || [])[1] || 'YouTube Channel'
  );
  const videos: any[] = [];
  const entries = feedRes.text.matchAll(/<entry>([\s\S]*?)<\/entry>/g);
  for (const m of entries) {
    const block = m[1];
    const vidId = stripTags((block.match(/<yt:videoId>([\s\S]*?)<\/yt:videoId>/) || [])[1] || '');
    const title = stripTags((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const published = stripTags((block.match(/<published>([\s\S]*?)<\/published>/) || [])[1] || '');
    const thumb = (block.match(/<media:thumbnail[^>]+url="([^"]+)"/) || [])[1] || `https://i.ytimg.com/vi/${vidId}/mqdefault.jpg`;
    const desc = stripTags((block.match(/<media:description>([\s\S]*?)<\/media:description>/) || [])[1] || '');
    if (vidId && title) {
      videos.push({
        id: vidId,
        snippet: {
          title,
          description: desc.slice(0, 260),
          channelId,
          channelTitle: chTitle,
          publishedAt: published,
          thumbnails: { medium: { url: thumb } },
        },
        statistics: {},
      });
    }
    if (videos.length >= 10) break;
  }
  return { channelTitle: chTitle, videos };
}

function authenticateAppUser(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired app session token' });
    return;
  }
  (req as any).appUser = payload;
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  // 1. Network & IP Diagnostics Endpoint (Real DNS, HTTPS, and IP verification)
  app.get('/api/network/diagnostics', async (req: Request, res: Response) => {
    const startTime = Date.now();
    const xff = req.headers['x-forwarded-for'];
    const rawClientIp = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0].trim() : req.ip || '';
    const cleanClientIp = rawClientIp.replace(/^::ffff:/, '');
    const clientIsPublic = cleanClientIp && net.isIP(cleanClientIp) !== 0 && !isPrivateIp(cleanClientIp);

    const [serverIpInfo, clientIpInfo, dnsChecks, httpsChecks] = await Promise.all([
      lookupPublicIpInfo().catch((err) => ({
        ip: null,
        country: 'Unavailable',
        countryCode: '',
        region: '',
        city: '',
        isp: err instanceof Error ? err.message : 'Lookup failed',
        asn: '',
        timezone: '',
        provider: 'error',
        isUsaExit: false,
      })),
      clientIsPublic
        ? lookupPublicIpInfo(cleanClientIp).catch(() => null)
        : Promise.resolve(null),
      Promise.all(
        ['www.google.com', 'gmail.googleapis.com', 'www.googleapis.com', 'maps.googleapis.com'].map(async (host) => {
          const t0 = Date.now();
          try {
            const addrs = await dns.promises.lookup(host, { all: true });
            return {
              host,
              ok: true,
              latencyMs: Date.now() - t0,
              addresses: addrs.slice(0, 3).map((a) => a.address),
              error: null,
            };
          } catch (err) {
            return {
              host,
              ok: false,
              latencyMs: Date.now() - t0,
              addresses: [] as string[],
              error: err instanceof Error ? err.message : 'DNS lookup failed',
            };
          }
        })
      ),
      Promise.all(
        [
          { name: 'Google Connectivity Probe', url: 'https://www.google.com/generate_204' },
          { name: 'Google APIs Discovery', url: 'https://www.googleapis.com/discovery/v1/apis?preferred=true' },
          { name: 'Gmail API Endpoint', url: 'https://gmail.googleapis.com/$discovery/rest?version=v1' },
        ].map(async (probe) => {
          const t0 = Date.now();
          try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 5000);
            const r = await fetch(probe.url, { method: 'HEAD', signal: controller.signal });
            clearTimeout(timer);
            return {
              name: probe.name,
              url: probe.url,
              ok: r.status >= 200 && r.status < 500,
              status: r.status,
              latencyMs: Date.now() - t0,
              error: null,
            };
          } catch (err) {
            return {
              name: probe.name,
              url: probe.url,
              ok: false,
              status: 0,
              latencyMs: Date.now() - t0,
              error: err instanceof Error ? err.message : 'HTTPS request failed',
            };
          }
        })
      ),
    ]);

    res.json({
      timestamp: new Date().toISOString(),
      totalDurationMs: Date.now() - startTime,
      clientObservedIp: clientIsPublic ? cleanClientIp : null,
      clientIpInfo,
      serverExitIpInfo: serverIpInfo,
      dnsChecks,
      httpsChecks,
      vpnNote:
        'Virtual device region does not alter your network IP address. A genuine USA exit IP appears only when your actual internet connection or external VPN exits in the United States.',
    });
  });

  // 2. Real Google Search Suggestions proxy
  app.get('/api/search/suggest', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ suggestions: [] });
      return;
    }
    try {
      const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=us&q=${encodeURIComponent(q)}`;
      const r = await fetchJsonWithTimeout(url, { headers: { 'User-Agent': 'USAVirtualAndroidPro/1.0' } }, 4000);
      if (r.ok && Array.isArray(r.json) && Array.isArray(r.json[1])) {
        res.json({ suggestions: (r.json[1] as string[]).slice(0, 8) });
        return;
      }
      res.json({ suggestions: [] });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  // 3. Real Multi-Vertical Search API (Web, Images, Videos, News)
  app.get('/api/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    const type = String(req.query.type || 'web').toLowerCase();
    const gl = String(req.query.gl || 'us').toLowerCase();
    const hl = String(req.query.hl || 'en').toLowerCase();

    if (!q) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }

    try {
      // Optional: Google Programmable Search Engine if user configured keys
      const cseKey = process.env.GOOGLE_CSE_API_KEY;
      const cseId = process.env.GOOGLE_CSE_ID;
      if (cseKey && cseId && (type === 'web' || type === 'images')) {
        const searchTypeParam = type === 'images' ? '&searchType=image' : '';
        const cseUrl = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(cseKey)}&cx=${encodeURIComponent(cseId)}&q=${encodeURIComponent(q)}&gl=${encodeURIComponent(gl)}&hl=${encodeURIComponent(hl)}${searchTypeParam}`;
        const cseRes = await fetchJsonWithTimeout(cseUrl, {}, 8000);
        if (cseRes.ok && cseRes.json && typeof cseRes.json === 'object') {
          const data = cseRes.json as any;
          if (type === 'images') {
            return res.json({
              engine: 'Google Custom Search API',
              query: q,
              type,
              results: (data.items || []).map((item: any) => ({
                title: item.title,
                url: item.image?.contextLink || item.link,
                imageUrl: item.link,
                thumbnailUrl: item.image?.thumbnailLink || item.link,
                source: item.displayLink,
              })),
            });
          }
          return res.json({
            engine: 'Google Custom Search API',
            query: q,
            type,
            results: (data.items || []).map((item: any) => ({
              title: item.title,
              url: item.link,
              displayUrl: item.displayLink,
              snippet: item.snippet,
              source: 'Google Search',
            })),
          });
        }
      }

      if (type === 'news') {
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-${gl.toUpperCase()}&gl=${gl.toUpperCase()}&ceid=${gl.toUpperCase()}:en`;
        const rssRes = await fetchJsonWithTimeout(rssUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } }, 8000);
        if (!rssRes.ok) {
          throw new Error(`Google News RSS returned HTTP ${rssRes.status}`);
        }
        const items: Array<{ title: string; url: string; publishedAt: string; source: string; snippet: string }> = [];
        const itemMatches = rssRes.text.matchAll(/<item>([\s\S]*?)<\/item>/g);
        for (const match of itemMatches) {
          const block = match[1];
          const title = stripTags((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
          const link = stripTags((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
          const pubDate = stripTags((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '');
          const source = stripTags((block.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || 'Google News');
          const desc = stripTags((block.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '');
          if (title && link) {
            items.push({ title, url: link, publishedAt: pubDate, source, snippet: desc });
          }
          if (items.length >= 15) break;
        }
        res.json({ engine: 'Google News RSS (Live US)', query: q, type, results: items });
        return;
      }

      if (type === 'images') {
        const wikiImgUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=15&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=480&format=json`;
        const imgRes = await fetchJsonWithTimeout(wikiImgUrl, { headers: { 'User-Agent': 'USAVirtualAndroidPro/1.0' } }, 8000);
        const pages = (imgRes.json as any)?.query?.pages || {};
        const results = Object.values(pages)
          .map((p: any) => {
            const info = p.imageinfo?.[0];
            if (!info || !info.mime?.startsWith('image/')) return null;
            return {
              title: String(p.title || '').replace(/^File:/, ''),
              url: info.descriptionurl || info.url,
              imageUrl: info.url,
              thumbnailUrl: info.thumburl || info.url,
              source: 'Wikimedia Commons',
              width: info.width,
              height: info.height,
            };
          })
          .filter(Boolean);
        res.json({ engine: 'Wikimedia Commons Media Search (Live)', query: q, type, results });
        return;
      }

      if (type === 'videos') {
        const authHeader = req.headers.authorization;
        const ytKey = process.env.YOUTUBE_API_KEY;
        const headers: Record<string, string> = {};
        let ytUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=12&regionCode=${encodeURIComponent(gl.toUpperCase())}&q=${encodeURIComponent(q)}`;
        if (authHeader && authHeader.startsWith('Bearer ')) {
          headers.Authorization = authHeader;
        } else if (ytKey) {
          ytUrl += `&key=${encodeURIComponent(ytKey)}`;
        } else {
          // Zero-API-key fallback using live public YouTube search results
          const scraped = await scrapePublicYouTube(q);
          res.json({
            engine: 'YouTube Public Web Index (No API Key)',
            query: q,
            type,
            results: scraped.map((v) => ({
              videoId: v.videoId,
              title: v.title,
              channelTitle: v.channelTitle,
              publishedAt: v.publishedAt,
              thumbnailUrl: v.thumbnailUrl,
              description: v.description,
              url: `https://www.youtube.com/watch?v=${v.videoId}`,
            })),
          });
          return;
        }
        const ytRes = await fetchJsonWithTimeout(ytUrl, { headers }, 8000);
        if (!ytRes.ok) {
          const scraped = await scrapePublicYouTube(q).catch(() => null);
          if (scraped && scraped.length > 0) {
            res.json({
              engine: 'YouTube Public Web Index (Fallback)',
              query: q,
              type,
              results: scraped.map((v) => ({
                videoId: v.videoId,
                title: v.title,
                channelTitle: v.channelTitle,
                publishedAt: v.publishedAt,
                thumbnailUrl: v.thumbnailUrl,
                description: v.description,
                url: `https://www.youtube.com/watch?v=${v.videoId}`,
              })),
            });
            return;
          }
          const errMsg = (ytRes.json as any)?.error?.message || `YouTube API error ${ytRes.status}`;
          res.status(ytRes.status).json({ error: errMsg, requiresAuth: ytRes.status === 401 || ytRes.status === 403 });
          return;
        }
        const items = ((ytRes.json as any)?.items || []).map((item: any) => ({
          videoId: item.id?.videoId,
          title: decodeHtmlEntities(item.snippet?.title || ''),
          channelTitle: item.snippet?.channelTitle || '',
          publishedAt: item.snippet?.publishedAt || '',
          thumbnailUrl: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url,
          description: item.snippet?.description || '',
          url: `https://www.youtube.com/watch?v=${item.id?.videoId}`,
        }));
        res.json({ engine: 'YouTube Data API v3 (Live)', query: q, type, results: items });
        return;
      }

      // Default: Web Search combining live DuckDuckGo Instant Answer + Wikipedia Search + DuckDuckGo HTML Lite
      const [ddgRes, wikiRes, ddgHtmlRes] = await Promise.allSettled([
        fetchJsonWithTimeout(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`, { headers: { 'User-Agent': 'USAVirtualAndroidPro/1.0' } }, 6000),
        fetchJsonWithTimeout(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=8&srprop=snippet`, { headers: { 'User-Agent': 'USAVirtualAndroidPro/1.0' } }, 6000),
        fetchJsonWithTimeout(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=us-en`, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        }, 7000),
      ]);

      const results: Array<{ title: string; url: string; displayUrl: string; snippet: string; source: string }> = [];
      let instantAnswer: { heading: string; abstract: string; url: string; source: string; image?: string } | null = null;

      if (ddgRes.status === 'fulfilled' && ddgRes.value.ok && ddgRes.value.json) {
        const ddg = ddgRes.value.json as any;
        if (ddg.AbstractText && ddg.AbstractURL) {
          instantAnswer = {
            heading: ddg.Heading || q,
            abstract: ddg.AbstractText,
            url: ddg.AbstractURL,
            source: ddg.AbstractSource || 'Reference',
            image: ddg.Image ? (ddg.Image.startsWith('http') ? ddg.Image : `https://duckduckgo.com${ddg.Image}`) : undefined,
          };
        }
        if (Array.isArray(ddg.Results)) {
          for (const r of ddg.Results) {
            if (r.FirstURL && r.Text) {
              results.push({
                title: r.Text,
                url: r.FirstURL,
                displayUrl: r.FirstURL,
                snippet: r.Text,
                source: 'Web Directory',
              });
            }
          }
        }
      }

      // Parse DuckDuckGo HTML organic results if available
      if (ddgHtmlRes.status === 'fulfilled' && ddgHtmlRes.value.ok && ddgHtmlRes.value.text) {
        const html = ddgHtmlRes.value.text;
        const linkRegex = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>)?/g;
        let m: RegExpExecArray | null;
        while ((m = linkRegex.exec(html)) !== null) {
          let rawHref = decodeHtmlEntities(m[1]);
          if (rawHref.includes('uddg=')) {
            try {
              const u = new URL(rawHref.startsWith('//') ? `https:${rawHref}` : rawHref);
              const target = u.searchParams.get('uddg');
              if (target) rawHref = target;
            } catch {
              // keep rawHref
            }
          }
          const title = stripTags(m[2]);
          const snippet = m[3] ? stripTags(m[3]) : '';
          if (rawHref.startsWith('http') && title) {
            let host = rawHref;
            try {
              host = new URL(rawHref).hostname;
            } catch {
              // ignore
            }
            results.push({
              title,
              url: rawHref,
              displayUrl: host,
              snippet,
              source: 'Live Web Index',
            });
          }
          if (results.length >= 12) break;
        }
      }

      if (wikiRes.status === 'fulfilled' && wikiRes.value.ok && wikiRes.value.json) {
        const wikiItems = (wikiRes.value.json as any)?.query?.search || [];
        for (const w of wikiItems) {
          const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(String(w.title).replace(/ /g, '_'))}`;
          if (!results.some((r) => r.url === url)) {
            results.push({
              title: `${w.title} - Wikipedia`,
              url,
              displayUrl: 'en.wikipedia.org',
              snippet: stripTags(w.snippet || ''),
              source: 'Wikipedia',
            });
          }
        }
      }

      res.json({
        engine: 'Live Web Index + Wikipedia + Instant Answer',
        query: q,
        type,
        instantAnswer,
        results: results.slice(0, 15),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Live search request failed.',
      });
    }
  });

  // 4. Chrome Safe Website Inspector & Reader Proxy (Respects site security & auth policies)
  app.get('/api/browser/inspect', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'URL parameter is required.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = await assertSafePublicUrl(rawUrl);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid URL' });
      return;
    }

    const authHosts = ['accounts.google.com', 'myaccount.google.com', 'login.microsoftonline.com', 'appleid.apple.com', 'github.com'];
    if (authHosts.some((h) => parsedUrl.hostname === h || parsedUrl.hostname.endsWith(`.${h}`)) && parsedUrl.pathname.includes('login')) {
      res.json({
        mode: 'external_auth_required',
        finalUrl: parsedUrl.toString(),
        title: parsedUrl.hostname,
        reason: 'This website requires direct external browser authentication and prohibits embedded framing for your security.',
      });
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const response = await fetch(parsedUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      clearTimeout(timer);

      const finalUrl = response.url || parsedUrl.toString();
      const xfo = (response.headers.get('x-frame-options') || '').toLowerCase();
      const csp = (response.headers.get('content-security-policy') || '').toLowerCase();
      const contentType = (response.headers.get('content-type') || '').toLowerCase();

      const blocksIframe =
        xfo.includes('deny') ||
        xfo.includes('sameorigin') ||
        (csp.includes('frame-ancestors') && !csp.includes('frame-ancestors *'));

      if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
        res.json({
          mode: 'external_auth_required',
          finalUrl,
          title: finalUrl,
          contentType,
          reason: `Content type (${contentType || 'binary'}) cannot be rendered inline as HTML.`,
        });
        return;
      }

      const html = (await response.text()).slice(0, 350000);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? stripTags(titleMatch[1]) : new URL(finalUrl).hostname;

      if (!blocksIframe) {
        return res.json({
          mode: 'iframe',
          finalUrl,
          title,
          status: response.status,
          contentType,
        });
      }

      // Extract clean reader preview (no raw untrusted script execution!)
      const cleaned = html
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
        .replace(/<svg[\s\S]*?<\/svg>/gi, '');

      const paragraphs: string[] = [];
      const pMatches = cleaned.matchAll(/<(p|h1|h2|h3|li)[^>]*>([\s\S]*?)<\/\1>/gi);
      for (const m of pMatches) {
        const text = stripTags(m[2]);
        if (text.length > 20) {
          paragraphs.push(text);
        }
        if (paragraphs.length >= 40) break;
      }

      const links: Array<{ text: string; href: string }> = [];
      const aMatches = cleaned.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi);
      for (const m of aMatches) {
        const text = stripTags(m[2]);
        const rawHref = decodeHtmlEntities(m[1]);
        if (text.length > 2 && !rawHref.startsWith('#') && !rawHref.toLowerCase().startsWith('javascript:')) {
          try {
            const abs = new URL(rawHref, finalUrl).toString();
            if (abs.startsWith('http://') || abs.startsWith('https://')) {
              links.push({ text: text.slice(0, 80), href: abs });
            }
          } catch {
            // skip invalid url
          }
        }
        if (links.length >= 20) break;
      }

      res.json({
        mode: 'reader_proxy',
        finalUrl,
        title,
        status: response.status,
        reason: 'This website sets X-Frame-Options/CSP frame-ancestors restricting embedded iframes. Showing safe server-extracted page content.',
        paragraphs,
        links,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to reach website.',
      });
    }
  });

  // 5. Real Weather Proxy (Open-Meteo)
  app.get('/api/weather', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat) || 40.7128; // Default NYC
    const lon = Number(req.query.lon) || -74.006;
    const unit = req.query.unit === 'celsius' ? 'celsius' : 'fahrenheit';
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(lat))}&longitude=${encodeURIComponent(String(lon))}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&temperature_unit=${unit}&wind_speed_unit=mph&timezone=auto`;
      const r = await fetchJsonWithTimeout(url, {}, 6000);
      if (!r.ok || !r.json) {
        throw new Error('Weather service unavailable');
      }
      res.json(r.json);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Weather fetch failed' });
    }
  });

  // 6. Real-Time YouTube Endpoints (Works Zero-API-Key + Upgrades to OAuth/API Key when present)
  app.get('/api/youtube/suggest', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    const regionCode = String(req.query.regionCode || 'US').toUpperCase();
    if (!q) {
      res.json({ suggestions: [] });
      return;
    }
    try {
      const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=en&gl=${encodeURIComponent(
        regionCode
      )}&q=${encodeURIComponent(q)}`;
      const r = await fetchJsonWithTimeout(url, { headers: { 'User-Agent': 'USAVirtualAndroidPro/1.0' } }, 4000);
      if (r.ok && Array.isArray(r.json) && Array.isArray(r.json[1])) {
        res.json({ suggestions: (r.json[1] as string[]).slice(0, 8) });
        return;
      }
      res.json({ suggestions: [] });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  app.get('/api/youtube/watch', async (req: Request, res: Response) => {
    const videoId = String(req.query.videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      res.status(400).json({ error: 'Valid videoId is required.' });
      return;
    }
    try {
      const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`;
      const r = await fetchJsonWithTimeout(
        url,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        },
        9000
      );
      if (!r.ok || !r.text) {
        throw new Error(`Watch page returned HTTP ${r.status}`);
      }
      const marker = 'var ytInitialData = ';
      const idx = r.text.indexOf(marker);
      if (idx === -1) throw new Error('Watch metadata unavailable');
      const jsonStart = r.text.indexOf('{', idx + marker.length);
      const rawJson = jsonStart !== -1 ? extractBalancedJson(r.text, jsonStart) : null;
      if (!rawJson) throw new Error('Unable to parse watch metadata');

      const parsed = JSON.parse(rawJson);
      const twoCol = parsed?.contents?.twoColumnWatchNextResults;
      const primaryResults = twoCol?.results?.results?.contents || [];
      const primaryInfo = primaryResults.find((c: any) => c.videoPrimaryInfoRenderer)?.videoPrimaryInfoRenderer;
      const secondaryInfo = primaryResults.find((c: any) => c.videoSecondaryInfoRenderer)?.videoSecondaryInfoRenderer;

      const title =
        primaryInfo?.title?.runs?.map((x: any) => x.text).join('') || '';
      const viewCountText =
        primaryInfo?.viewCount?.videoViewCountRenderer?.viewCount?.simpleText ||
        primaryInfo?.viewCount?.videoViewCountRenderer?.viewCount?.runs?.map((x: any) => x.text).join('') ||
        '';
      const isLive = Boolean(primaryInfo?.viewCount?.videoViewCountRenderer?.isLive);
      const dateText = primaryInfo?.dateText?.simpleText || '';

      const owner = secondaryInfo?.owner?.videoOwnerRenderer;
      const channelTitle = owner?.title?.runs?.[0]?.text || '';
      const channelId = owner?.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '';
      const subscriberText = owner?.subscriberCountText?.simpleText || '';
      const description =
        secondaryInfo?.attributedDescription?.content ||
        secondaryInfo?.description?.runs?.map((x: any) => x.text).join('') ||
        '';

      const secondaryResults = twoCol?.secondaryResults?.secondaryResults?.results || [];
      const relatedVideos: any[] = [];
      for (const sr of secondaryResults) {
        const cvr = sr.compactVideoRenderer;
        if (!cvr || !cvr.videoId) continue;
        const thumbs = cvr.thumbnail?.thumbnails || [];
        relatedVideos.push({
          id: cvr.videoId,
          snippet: {
            title: cvr.title?.simpleText || cvr.title?.runs?.map((x: any) => x.text).join('') || 'Video',
            channelId: cvr.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '',
            channelTitle: cvr.longBylineText?.runs?.[0]?.text || cvr.shortBylineText?.runs?.[0]?.text || '',
            publishedAt: cvr.publishedTimeText?.simpleText || '',
            thumbnails: { medium: { url: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${cvr.videoId}/mqdefault.jpg` } },
          },
          statistics: {
            viewCountText: cvr.viewCountText?.simpleText || cvr.shortViewCountText?.simpleText || '',
            lengthText: cvr.lengthText?.simpleText || '',
            isLive: Boolean(
              Array.isArray(cvr.badges) &&
                cvr.badges.some((b: any) => b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW')
            ),
          },
        });
        if (relatedVideos.length >= 10) break;
      }

      res.json({
        videoId,
        title,
        viewCountText,
        isLive,
        dateText,
        channelTitle,
        channelId,
        subscriberText,
        description,
        relatedVideos,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Watch metadata failed' });
    }
  });

  app.get('/api/youtube/videos', async (req: Request, res: Response) => {
    const mode = String(req.query.mode || 'trending');
    const q = String(req.query.q || '');
    const channelId = String(req.query.channelId || '');
    const channelIdsParam = String(req.query.channelIds || '');
    const regionCode = String(req.query.regionCode || 'US').toUpperCase();
    const authHeader = req.headers.authorization;
    const ytKey = process.env.YOUTUBE_API_KEY;

    const headers: Record<string, string> = {};
    const authParam = !authHeader && ytKey ? `&key=${encodeURIComponent(ytKey)}` : '';
    const hasOAuth = Boolean(authHeader && authHeader.startsWith('Bearer '));
    if (hasOAuth && authHeader) {
      headers.Authorization = authHeader;
    }

    // Local RSS aggregation for followed channels when browsing without OAuth
    if (mode === 'subscriptions_rss') {
      const ids = channelIdsParam
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[a-zA-Z0-9_-]{10,40}$/.test(s))
        .slice(0, 8);
      if (ids.length === 0) {
        res.json({ mode: 'public_rss', items: [], fetchedAt: new Date().toISOString() });
        return;
      }
      const feeds = await Promise.allSettled(ids.map((id) => fetchYouTubeChannelRss(id)));
      const merged = feeds
        .filter((f): f is PromiseFulfilledResult<{ channelTitle: string; videos: any[] }> => f.status === 'fulfilled')
        .flatMap((f) => f.value.videos)
        .sort((a, b) => String(b.snippet?.publishedAt || '').localeCompare(String(a.snippet?.publishedAt || '')))
        .slice(0, 20);
      res.json({ mode: 'public_rss', items: merged, fetchedAt: new Date().toISOString() });
      return;
    }

    if ((mode === 'subscriptions' || mode === 'liked') && !hasOAuth) {
      res.status(401).json({
        error: `Viewing your Google ${mode} requires signing in with Google OAuth.`,
        requiresAuth: true,
      });
      return;
    }

    // Zero-API-Key Real-Time Public Mode when neither OAuth nor YOUTUBE_API_KEY is available (or live mode)
    if ((!hasOAuth && !ytKey) || mode === 'live') {
      try {
        if (mode === 'channel' && channelId) {
          const rss = await fetchYouTubeChannelRss(channelId);
          res.json({
            mode: 'public',
            fetchedAt: new Date().toISOString(),
            items: [
              {
                id: channelId,
                snippet: {
                  title: rss.channelTitle,
                  description: `Real-time public YouTube RSS channel feed (${channelId}). Latest uploads shown below.`,
                  thumbnails: { medium: { url: rss.videos[0]?.snippet?.thumbnails?.medium?.url || '' } },
                },
                statistics: {},
                recentVideos: rss.videos,
              },
            ],
          });
          return;
        }

        const effectiveQuery =
          mode === 'search' && q
            ? q
            : mode === 'live'
            ? q || `${regionCode === 'US' ? 'USA' : regionCode} live news weather space`
            : mode === 'shorts'
            ? q || 'USA trending shorts'
            : `${regionCode === 'US' ? 'USA' : regionCode} trending news tech music`;
        const scraped = await scrapePublicYouTube(effectiveQuery, {
          shortsOnly: mode === 'shorts',
          liveOnly: mode === 'live',
          regionCode,
        });
        res.json({
          mode: mode === 'live' ? 'public_live' : 'public',
          fetchedAt: new Date().toISOString(),
          items: scraped.map((v) => ({
            id: v.videoId,
            snippet: {
              title: v.title,
              description: v.description,
              channelId: v.channelId,
              channelTitle: v.channelTitle,
              publishedAt: v.publishedAt,
              thumbnails: { medium: { url: v.thumbnailUrl } },
            },
            statistics: {
              viewCountText: v.viewCountText,
              lengthText: v.lengthText,
              isLive: v.isLive,
            },
          })),
        });
        return;
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Public YouTube feed failed' });
        return;
      }
    }

    try {
      let targetUrl = '';
      if (mode === 'search' && q) {
        targetUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video,channel&maxResults=16&regionCode=${encodeURIComponent(regionCode)}&q=${encodeURIComponent(q)}${authParam}`;
      } else if (mode === 'shorts') {
        targetUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoDuration=short&maxResults=12&regionCode=${encodeURIComponent(regionCode)}&q=${encodeURIComponent(q || 'USA trending shorts')}${authParam}`;
      } else if (mode === 'channel' && channelId) {
        targetUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(channelId)}${authParam}`;
      } else if (mode === 'subscriptions') {
        targetUrl = `https://www.googleapis.com/youtube/v3/subscriptions?part=snippet,contentDetails&mine=true&maxResults=25`;
      } else if (mode === 'liked') {
        targetUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&myRating=like&maxResults=16`;
      } else {
        targetUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&chart=mostPopular&regionCode=${encodeURIComponent(regionCode)}&maxResults=16${authParam}`;
      }

      const r = await fetchJsonWithTimeout(targetUrl, { headers }, 8000);
      if (!r.ok) {
        const msg = (r.json as any)?.error?.message || `YouTube API returned ${r.status}`;
        return res.status(r.status).json({ error: msg, details: r.json });
      }
      res.json({ ...(r.json as object), fetchedAt: new Date().toISOString() });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'YouTube request failed' });
    }
  });

  // 6b. OpenStreetMap Nominatim Geocoding & OSRM Routing (Zero-API-Key Maps Endpoints)
  app.get('/api/maps/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    const countryCode = String(req.query.countryCode || 'us').toLowerCase();
    if (!q) {
      res.json({ results: [] });
      return;
    }
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        q
      )}&format=json&addressdetails=1&limit=6&countrycodes=${encodeURIComponent(countryCode)}`;
      const r = await fetchJsonWithTimeout(
        url,
        { headers: { 'User-Agent': 'USAVirtualAndroidPro/1.0 (https://localhost)' } },
        7000
      );
      if (!r.ok || !Array.isArray(r.json)) {
        res.json({ results: [] });
        return;
      }
      const results = (r.json as any[]).map((item) => ({
        id: String(item.place_id),
        name: String(item.name || item.display_name.split(',')[0]),
        address: String(item.display_name),
        lat: Number(item.lat),
        lng: Number(item.lon),
      }));
      res.json({ results });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Map search failed' });
    }
  });

  app.get('/api/maps/route', async (req: Request, res: Response) => {
    const origin = String(req.query.origin || '').trim();
    const destination = String(req.query.destination || '').trim();
    const mode = String(req.query.mode || 'driving').toLowerCase();
    if (!origin || !destination) {
      res.status(400).json({ error: 'Origin and destination are required.' });
      return;
    }

    const resolvePoint = async (input: string): Promise<{ lat: number; lng: number } | null> => {
      const coordMatch = input.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
      if (coordMatch) {
        return { lat: Number(coordMatch[1]), lng: Number(coordMatch[2]) };
      }
      const r = await fetchJsonWithTimeout(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(input)}&format=json&limit=1`,
        { headers: { 'User-Agent': 'USAVirtualAndroidPro/1.0 (https://localhost)' } },
        7000
      );
      const first = Array.isArray(r.json) ? r.json[0] : null;
      if (!first) return null;
      return { lat: Number(first.lat), lng: Number(first.lon) };
    };

    try {
      const [p1, p2] = await Promise.all([resolvePoint(origin), resolvePoint(destination)]);
      if (!p1 || !p2) {
        res.status(404).json({ error: 'Could not geocode origin or destination.' });
        return;
      }
      const profile = mode === 'walking' ? 'foot' : mode === 'bicycling' ? 'bike' : 'driving';
      const osrmUrl = `https://router.project-osrm.org/route/v1/${profile}/${p1.lng},${p1.lat};${p2.lng},${p2.lat}?overview=full&geometries=geojson`;
      const routeRes = await fetchJsonWithTimeout(osrmUrl, {}, 8000);
      const route = (routeRes.json as any)?.routes?.[0];
      if (!route) {
        res.status(404).json({ error: 'No route found between those points.' });
        return;
      }
      const coordinates: Array<[number, number]> = (route.geometry?.coordinates || []).map(
        (c: [number, number]) => [c[1], c[0]]
      );
      res.json({
        origin: p1,
        destination: p2,
        distanceMeters: Number(route.distance || 0),
        durationSeconds: Number(route.duration || 0),
        coordinates,
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Routing failed' });
    }
  });

  // 7. Independent App-Managed Account & Local Mail System (Not Gmail!)
  app.get('/api/app-auth/config', (_req: Request, res: Response) => {
    res.json({
      domain: APP_EMAIL_DOMAIN,
      providerLabel: 'USA Virtual Local Mail Infrastructure',
      note: 'Independent app-managed accounts use your configured local domain and are separate from Google/Gmail accounts.',
    });
  });

  app.post('/api/app-auth/register', (req: Request, res: Response) => {
    const usernameRaw = String(req.body?.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const displayName = String(req.body?.displayName || '').trim() || usernameRaw;
    const password = String(req.body?.password || '');

    if (!usernameRaw || usernameRaw.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 alphanumeric characters.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const email = `${usernameRaw}@${APP_EMAIL_DOMAIN}`;
    const store = ensureStore();
    if (store.accounts.some((a) => a.email === email)) {
      res.status(409).json({ error: `Account ${email} already exists.` });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const account: LocalAccount = {
      id: crypto.randomUUID(),
      email,
      displayName: displayName.slice(0, 60),
      salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };
    store.accounts.push(account);
    store.messages.push({
      id: crypto.randomUUID(),
      from: `postmaster@${APP_EMAIL_DOMAIN}`,
      to: email,
      subject: `Welcome to ${APP_EMAIL_DOMAIN} App-Managed Mail`,
      body: `Hello ${account.displayName},\n\nYour independent app-managed account (${email}) is ready. Note: this is a local application-managed mailbox on ${APP_EMAIL_DOMAIN}, not a Gmail account. You can exchange messages with other accounts on ${APP_EMAIL_DOMAIN} or connect an official Google account via OAuth 2.0 for Gmail.`,
      folder: 'inbox',
      read: false,
      starred: false,
      createdAt: new Date().toISOString(),
    });
    saveStore(store);

    const token = signSessionToken({
      id: account.id,
      email: account.email,
      displayName: account.displayName,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      token,
      user: { id: account.id, email: account.email, displayName: account.displayName, type: 'app_managed' },
    });
  });

  app.post('/api/app-auth/login', (req: Request, res: Response) => {
    const emailInput = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const email = emailInput.includes('@') ? emailInput : `${emailInput}@${APP_EMAIL_DOMAIN}`;

    const store = ensureStore();
    const account = store.accounts.find((a) => a.email === email);
    if (!account || !verifyPassword(password, account.salt, account.passwordHash)) {
      res.status(401).json({ error: 'Invalid credentials for app-managed account.' });
      return;
    }

    const token = signSessionToken({
      id: account.id,
      email: account.email,
      displayName: account.displayName,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });

    res.json({
      token,
      user: { id: account.id, email: account.email, displayName: account.displayName, type: 'app_managed' },
    });
  });

  app.get('/api/app-auth/me', authenticateAppUser, (req: Request, res: Response) => {
    const user = (req as any).appUser;
    res.json({ user: { id: user.id, email: user.email, displayName: user.displayName, type: 'app_managed' } });
  });

  app.get('/api/local-mail/messages', authenticateAppUser, (req: Request, res: Response) => {
    const user = (req as any).appUser;
    const store = ensureStore();
    const mine = store.messages
      .filter((m) => (m.folder === 'sent' ? m.from === user.email : m.to === user.email))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ messages: mine });
  });

  app.post('/api/local-mail/send', authenticateAppUser, (req: Request, res: Response) => {
    const user = (req as any).appUser;
    const to = String(req.body?.to || '').trim().toLowerCase();
    const subject = String(req.body?.subject || '').trim() || '(No Subject)';
    const body = String(req.body?.body || '');

    if (!to.endsWith(`@${APP_EMAIL_DOMAIN}`)) {
      res.status(400).json({
        error: `App-managed local mail can only deliver to @${APP_EMAIL_DOMAIN} addresses. Connect an official Gmail account via Google OAuth to send external emails.`,
      });
      return;
    }

    const store = ensureStore();
    if (!store.accounts.some((a) => a.email === to)) {
      res.status(404).json({ error: `Recipient ${to} does not exist on ${APP_EMAIL_DOMAIN}.` });
      return;
    }

    const now = new Date().toISOString();
    const sentMsg: LocalMailMessage = {
      id: crypto.randomUUID(),
      from: user.email,
      to,
      subject,
      body,
      folder: 'sent',
      read: true,
      starred: false,
      createdAt: now,
    };
    const inboxMsg: LocalMailMessage = {
      id: crypto.randomUUID(),
      from: user.email,
      to,
      subject,
      body,
      folder: 'inbox',
      read: false,
      starred: false,
      createdAt: now,
    };
    store.messages.push(sentMsg, inboxMsg);
    saveStore(store);

    res.status(201).json({ message: sentMsg });
  });

  // Vite middleware in dev, static dist in prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`USA Virtual Android Pro server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
