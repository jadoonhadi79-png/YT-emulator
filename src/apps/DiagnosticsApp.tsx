import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Download,
  Globe,
  Play,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { logger, monitoredFetch, NetworkRequestEntry } from '../core/logger';
import { DiagnosticLogEntry } from '../types/android';
import { getStorageBreakdown, openAndroidDB } from '../core/indexedDb';

interface DiagnosticTestResult {
  name: string;
  group: 'Network' | 'Device' | 'Auth';
  status: 'pass' | 'warn' | 'fail';
  summary: string;
  actualError?: string;
  possibleCause?: string;
  recommendedFix?: string;
}

export const DiagnosticsApp: React.FC = () => {
  const { prefs, googleUser, googleToken, googleTokenExpiry, isTokenExpired, connectGoogle } = useDevice();
  const [tab, setTab] = useState<'tests' | 'network' | 'console' | 'health'>('tests');
  const [running, setRunning] = useState(false);
  const [tests, setTests] = useState<DiagnosticTestResult[]>([]);
  const [logs, setLogs] = useState<DiagnosticLogEntry[]>(() => logger.getLogs());
  const [requests, setRequests] = useState<NetworkRequestEntry[]>(() => logger.getNetworkRequests());
  const [diagSnapshot, setDiagSnapshot] = useState<any>(null);

  useEffect(() => {
    const sync = () => {
      setLogs([...logger.getLogs()]);
      setRequests([...logger.getNetworkRequests()]);
    };
    const unsub = logger.subscribe(sync);
    return unsub;
  }, []);

  const runFullSuite = async () => {
    setRunning(true);
    const results: DiagnosticTestResult[] = [];

    // 1. Network Diagnostics (Real IP, Country, ISP, DNS, HTTPS)
    try {
      const res = await monitoredFetch('/api/network/diagnostics');
      const data = await res.json();
      setDiagSnapshot(data);

      const exitInfo = data.clientIpInfo || data.serverExitIpInfo;
      results.push({
        name: 'Public IP & ISP Detection',
        group: 'Network',
        status: exitInfo?.ip ? 'pass' : 'fail',
        summary: exitInfo?.ip
          ? `Detected ${exitInfo.ip} (${exitInfo.country || 'Unknown'}, ${exitInfo.isp || 'Unknown ISP'})`
          : 'Unable to determine public exit IP.',
        actualError: exitInfo?.ip ? undefined : 'IP lookup providers returned empty or timed out',
        possibleCause: exitInfo?.ip ? undefined : 'Outbound internet blocked or rate-limited by IP lookup provider',
        recommendedFix: exitInfo?.ip ? undefined : 'Verify host internet access and retry.',
      });

      results.push({
        name: 'USA Exit IP Verification',
        group: 'Network',
        status: exitInfo?.isUsaExit ? 'pass' : 'warn',
        summary: exitInfo?.isUsaExit
          ? `Verified genuine US exit IP (${exitInfo.ip})`
          : `Actual IP country is "${exitInfo?.country || 'Unknown'}" (Device region is "${prefs.region.country}")`,
        actualError: exitInfo?.isUsaExit ? undefined : 'Non-US exit IP detected on actual network',
        possibleCause: exitInfo?.isUsaExit
          ? undefined
          : 'Changing virtual device region does not tunnel traffic through the United States.',
        recommendedFix: exitInfo?.isUsaExit
          ? undefined
          : 'Connect your host machine to a legitimate external USA VPN client if a US public IP is required.',
      });

      const dnsList = Array.isArray(data.dnsChecks) ? data.dnsChecks : [];
      const failedDns = dnsList.filter((d: any) => !d.ok);
      results.push({
        name: 'DNS Resolution (Google Hosts)',
        group: 'Network',
        status: failedDns.length === 0 && dnsList.length > 0 ? 'pass' : 'fail',
        summary:
          failedDns.length === 0
            ? `Resolved all ${dnsList.length} Google domains (${dnsList.map((d: any) => `${d.host}: ${d.latencyMs}ms`).join(', ')})`
            : `${failedDns.length} DNS lookup(s) failed`,
        actualError: failedDns.length ? failedDns.map((d: any) => `${d.host}: ${d.error}`).join('; ') : undefined,
        possibleCause: failedDns.length ? 'DNS resolver unreachable or domain blocked' : undefined,
        recommendedFix: failedDns.length ? 'Check host DNS settings or firewall rules.' : undefined,
      });

      const httpsList = Array.isArray(data.httpsChecks) ? data.httpsChecks : [];
      const failedHttps = httpsList.filter((h: any) => !h.ok);
      results.push({
        name: 'HTTPS Connectivity Probes',
        group: 'Network',
        status: failedHttps.length === 0 && httpsList.length > 0 ? 'pass' : 'fail',
        summary:
          failedHttps.length === 0
            ? `All ${httpsList.length} Google HTTPS probes succeeded`
            : `${failedHttps.length} HTTPS probe(s) failed`,
        actualError: failedHttps.length ? failedHttps.map((h: any) => `${h.name}: ${h.error || h.status}`).join('; ') : undefined,
        possibleCause: failedHttps.length ? 'TLS/HTTPS inspection proxy or outbound firewall blocking Google endpoints' : undefined,
        recommendedFix: failedHttps.length ? 'Verify outbound TLS 443 connectivity.' : undefined,
      });
    } catch (err) {
      results.push({
        name: 'Backend Network Diagnostics API',
        group: 'Network',
        status: 'fail',
        summary: 'Failed to reach /api/network/diagnostics',
        actualError: err instanceof Error ? err.message : 'Request failed',
        possibleCause: 'Express backend not running or port 3000 unreachable',
        recommendedFix: 'Verify dev server is running and refresh the app.',
      });
    }

    // 2. Device Tests
    try {
      await openAndroidDB();
      const breakdown = await getStorageBreakdown();
      results.push({
        name: 'IndexedDB Storage Engine',
        group: 'Device',
        status: 'pass',
        summary: `Connected to USAVirtualAndroidProDB (${Object.values(breakdown.counts).reduce((a, b) => a + b, 0)} records across ${Object.keys(breakdown.counts).length} stores)`,
      });
    } catch (err) {
      results.push({
        name: 'IndexedDB Storage Engine',
        group: 'Device',
        status: 'fail',
        summary: 'IndexedDB unavailable',
        actualError: err instanceof Error ? err.message : 'IndexedDB failed',
        possibleCause: 'Private browsing restriction or site storage blocked',
        recommendedFix: 'Enable browser site storage / IndexedDB for this origin.',
      });
    }

    const hasMediaDevices = typeof navigator.mediaDevices?.getUserMedia === 'function';
    results.push({
      name: 'WebRTC Camera Hardware API',
      group: 'Device',
      status: hasMediaDevices ? 'pass' : 'warn',
      summary: hasMediaDevices
        ? 'navigator.mediaDevices.getUserMedia is available'
        : 'MediaDevices API unavailable in this browser context',
      actualError: hasMediaDevices ? undefined : 'getUserMedia missing',
      possibleCause: hasMediaDevices ? undefined : 'Insecure context or unsupported browser',
      recommendedFix: hasMediaDevices ? undefined : 'Run over HTTPS or localhost with camera permissions enabled.',
    });

    // 3. Auth & Google API Tests
    results.push({
      name: 'Google OAuth 2.0 Session',
      group: 'Auth',
      status: googleUser && googleToken && !isTokenExpired ? 'pass' : 'warn',
      summary:
        googleUser && googleToken
          ? `Authenticated as ${googleUser.email} (expires ${
              googleTokenExpiry ? new Date(googleTokenExpiry).toLocaleTimeString() : 'unknown'
            })`
          : googleUser
          ? `Signed in as ${googleUser.email}, but OAuth access token expired or cleared on reload`
          : 'No Google OAuth session active',
      actualError: !googleToken ? 'In-memory OAuth access token is absent' : undefined,
      possibleCause: !googleToken ? 'User has not signed in yet or page was reloaded (tokens are kept strictly in memory)' : undefined,
      recommendedFix: !googleToken ? 'Use Google Sign-In in Gmail, Drive, or Google Account Settings.' : undefined,
    });

    if (googleToken) {
      try {
        const gmailRes = await monitoredFetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
          headers: { Authorization: `Bearer ${googleToken}` },
        });
        results.push({
          name: 'Live Gmail API Probe',
          group: 'Auth',
          status: gmailRes.ok ? 'pass' : 'fail',
          summary: gmailRes.ok ? 'Gmail API responded 200 OK' : `Gmail API returned HTTP ${gmailRes.status}`,
          actualError: gmailRes.ok ? undefined : `HTTP ${gmailRes.status}`,
          possibleCause: gmailRes.ok ? undefined : 'Missing gmail scope or token expired',
          recommendedFix: gmailRes.ok ? undefined : 'Reconnect Google Account with Gmail permissions.',
        });
      } catch (err) {
        results.push({
          name: 'Live Gmail API Probe',
          group: 'Auth',
          status: 'fail',
          summary: 'Gmail API request error',
          actualError: err instanceof Error ? err.message : 'Fetch error',
          possibleCause: 'Network or CORS interruption',
          recommendedFix: 'Verify internet connection and reconnect Google Account.',
        });
      }
    }

    setTests(results);
    setRunning(false);
  };

  useEffect(() => {
    runFullSuite();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportLogsJson = () => {
    const blob = new Blob([JSON.stringify({ logs, requests, tests }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diagnostics-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isDark = prefs.darkMode;
  const cardCls = isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';

  return (
    <div className={`h-full flex flex-col ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      {/* Top Bar */}
      <div className={`p-3 border-b space-y-2.5 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-rose-500" />
            <h2 className="text-sm font-display font-bold">Diagnostics Center</h2>
          </div>
          <button
            type="button"
            onClick={runFullSuite}
            disabled={running}
            className="px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            {running ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
            {running ? 'Running...' : 'Run All Tests'}
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 text-[11px] font-semibold">
          {(['tests', 'network', 'console', 'health'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`py-1.5 rounded-xl capitalize cursor-pointer ${
                tab === t
                  ? 'bg-rose-600 text-white'
                  : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {t === 'console' ? `Logs (${logs.length})` : t === 'network' ? `Net (${requests.length})` : t}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto android-scroll p-3 space-y-2.5">
        {tab === 'tests' && (
          <>
            {tests.map((test, idx) => (
              <div key={idx} className={`p-3 rounded-2xl border space-y-1.5 ${cardCls}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {test.status === 'pass' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : test.status === 'warn' ? (
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <span className="text-xs font-semibold truncate">{test.name}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      test.status === 'pass'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : test.status === 'warn'
                        ? 'bg-amber-500/15 text-amber-400'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {test.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">{test.summary}</p>
                {test.actualError && (
                  <div className="text-[10px] text-rose-400 font-mono bg-rose-950/25 px-2 py-1 rounded-lg">
                    Error: {test.actualError}
                  </div>
                )}
                {test.possibleCause && (
                  <div className="text-[10px] text-slate-400">
                    <strong>Cause:</strong> {test.possibleCause}
                  </div>
                )}
                {test.recommendedFix && (
                  <div className="text-[10px] text-sky-400">
                    <strong>Fix:</strong> {test.recommendedFix}
                  </div>
                )}
              </div>
            ))}
          </>
        )}

        {tab === 'network' && (
          <div className="space-y-2">
            {requests.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-10">No monitored API requests recorded yet.</p>
            ) : (
              requests.map((req) => (
                <div key={req.id} className={`p-2.5 rounded-xl border text-[11px] space-y-1 ${cardCls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-sky-400">{req.method}</span>
                    <span
                      className={`font-mono font-semibold ${
                        req.ok ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {req.status || 'ERR'} · {req.durationMs}ms
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-slate-300 break-all">{req.url}</div>
                  {req.error && <div className="text-[10px] text-rose-400">{req.error}</div>}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'console' && (
          <div className="space-y-2">
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={exportLogsJson}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-[11px] text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" /> Export
              </button>
              <button
                type="button"
                onClick={() => logger.clearAll()}
                className="px-2.5 py-1 rounded-lg bg-rose-600/20 text-rose-400 text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Clear
              </button>
            </div>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-10">
                <Terminal className="w-6 h-6 mx-auto mb-2 opacity-50" />
                Debug console is clean.
              </p>
            ) : (
              logs.map((l) => (
                <div key={l.id} className={`p-2.5 rounded-xl border text-[11px] space-y-1 ${cardCls}`}>
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-bold uppercase text-[10px] ${
                        l.level === 'error'
                          ? 'text-rose-400'
                          : l.level === 'warn'
                          ? 'text-amber-400'
                          : 'text-sky-400'
                      }`}
                    >
                      [{l.level}] {l.component}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {new Date(l.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-slate-200">{l.message}</div>
                  {l.cause && <div className="text-[10px] text-slate-400">Cause: {l.cause}</div>}
                  {l.recovery && <div className="text-[10px] text-sky-400">Recovery: {l.recovery}</div>}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'health' && (
          <div className="space-y-3">
            <div className={`p-3 rounded-2xl border space-y-2 text-xs ${cardCls}`}>
              <div className="font-semibold flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-sky-500" />
                Region vs IP Separation Summary
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Virtual Device Region</span>
                <span className="font-semibold">{prefs.region.country} ({prefs.region.timeZone})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Actual Exit IP</span>
                <span className="font-mono">
                  {diagSnapshot?.clientIpInfo?.ip || diagSnapshot?.serverExitIpInfo?.ip || 'Run tests to check'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">IP Country</span>
                <span>
                  {(diagSnapshot?.clientIpInfo || diagSnapshot?.serverExitIpInfo)?.country || 'Unknown'}
                </span>
              </div>
            </div>

            <div className={`p-3 rounded-2xl border space-y-2 text-xs ${cardCls}`}>
              <div className="font-semibold flex items-center gap-1.5">
                <Wifi className="w-4 h-4 text-emerald-500" />
                Quick Recovery Actions
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => connectGoogle(true)}
                  className="px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Reconnect Google OAuth
                </button>
                <button
                  type="button"
                  onClick={runFullSuite}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Re-run Network & IP Verification
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
