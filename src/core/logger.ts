import { DiagnosticLogEntry } from '../types/android';

export interface NetworkRequestEntry {
  id: string;
  timestamp: string;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  ok: boolean;
  error?: string;
}

type Listener = () => void;

class CentralLogger {
  private logs: DiagnosticLogEntry[] = [];
  private networkRequests: NetworkRequestEntry[] = [];
  private listeners = new Set<Listener>();
  private initialized = false;

  initGlobalHandlers() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    window.addEventListener('error', (event) => {
      this.log({
        level: 'error',
        category: 'runtime',
        component: event.filename ? event.filename.split('/').pop() || 'Window' : 'Window',
        message: event.message || 'Unhandled runtime JavaScript error',
        cause: event.error?.stack?.split('\n')[1]?.trim() || 'Uncaught exception',
        recovery: 'Reload the active app or inspect stack trace in Diagnostics Console.',
        details: event.error?.stack,
      });
    });

    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;
      const message = reason instanceof Error ? reason.message : String(reason || 'Unhandled promise rejection');
      this.log({
        level: 'error',
        category: message.toLowerCase().includes('fetch') || message.toLowerCase().includes('network') ? 'network' : 'runtime',
        component: 'AsyncPromise',
        message,
        cause: 'Promise rejected without a local catch handler',
        recovery: 'Retry the operation or verify network/authentication status.',
        details: reason instanceof Error ? reason.stack : undefined,
      });
    });
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  log(entry: Omit<DiagnosticLogEntry, 'id' | 'timestamp'>) {
    const full: DiagnosticLogEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    };
    this.logs = [full, ...this.logs].slice(0, 150);
    this.notify();
  }

  recordNetwork(entry: Omit<NetworkRequestEntry, 'id' | 'timestamp'>) {
    const full: NetworkRequestEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    };
    this.networkRequests = [full, ...this.networkRequests].slice(0, 120);
    if (!entry.ok) {
      this.log({
        level: 'error',
        category: entry.status === 401 || entry.status === 403 ? 'auth' : 'network',
        component: 'NetworkMonitor',
        message: `${entry.method} ${entry.url} failed (${entry.status || 'NETWORK_ERROR'})`,
        cause: entry.error || `HTTP ${entry.status}`,
        recovery:
          entry.status === 401
            ? 'Reconnect or refresh your Google OAuth session.'
            : entry.status === 403
            ? 'Verify API permissions/scopes or quota limits.'
            : 'Check internet connectivity or run Diagnostics Center tests.',
      });
    }
    this.notify();
  }

  getLogs(): DiagnosticLogEntry[] {
    return this.logs;
  }

  getNetworkRequests(): NetworkRequestEntry[] {
    return this.networkRequests;
  }

  clearAll() {
    this.logs = [];
    this.networkRequests = [];
    this.notify();
  }
}

export const logger = new CentralLogger();

export async function monitoredFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const t0 = performance.now();
  const safeUrl = input.replace(/([?&]key=)[^&]+/gi, '$1***');
  try {
    const res = await fetch(input, init);
    const durationMs = Math.round(performance.now() - t0);
    logger.recordNetwork({
      method,
      url: safeUrl,
      status: res.status,
      durationMs,
      ok: res.ok,
      error: res.ok ? undefined : `HTTP ${res.status} ${res.statusText}`,
    });
    return res;
  } catch (err) {
    const durationMs = Math.round(performance.now() - t0);
    const msg = err instanceof Error ? err.message : 'Network request failed';
    logger.recordNetwork({
      method,
      url: safeUrl,
      status: 0,
      durationMs,
      ok: false,
      error: msg,
    });
    throw err;
  }
}
