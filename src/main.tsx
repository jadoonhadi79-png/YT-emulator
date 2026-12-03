import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Mandatory Google Maps Platform Case A (Demo Project Key) Quota Exceeded Listener
(function installGmpQuotaWatcher() {
  const notifyQuotaExceeded = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  };

  const prevAuthFailure = (window as any).gm_authFailure;
  (window as any).gm_authFailure = function (...args: unknown[]) {
    notifyQuotaExceeded();
    if (typeof prevAuthFailure === 'function') {
      prevAuthFailure.apply(this, args);
    }
  };

  const origConsoleError = console.error;
  console.error = function (...args: unknown[]) {
    const joined = args.map((a) => (typeof a === 'string' ? a : String(a ?? ''))).join(' ');
    if (
      joined.includes('OverQuotaMapError') ||
      joined.includes('QuotaExceededError') ||
      joined.includes('RESOURCE_EXHAUSTED')
    ) {
      notifyQuotaExceeded();
    }
    return origConsoleError.apply(console, args);
  };
})();

createRoot(document.getElementById('root')!).render(<App />);
