import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { DeviceProvider } from './core/DeviceContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PhoneShell } from './components/PhoneShell';

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ErrorBoundary componentName="System UI">
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-[100] w-full bg-amber-500 text-slate-950 px-4 py-2 text-xs font-medium flex items-center justify-between gap-3 shadow-md"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              The Google Maps Platform free tier quota for this app has been exceeded.{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold"
              >
                Learn more about Google Maps quota &amp; billing
              </a>
              .
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="p-1 rounded hover:bg-amber-600/20 cursor-pointer"
            aria-label="Dismiss Maps quota notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <DeviceProvider>
        <PhoneShell />
      </DeviceProvider>
    </ErrorBoundary>
  );
}
