import React from 'react';
import {
  ShieldCheck,
  LogOut,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { WORKSPACE_SCOPES, clearAppUserToken } from '../core/authManager';
import { GoogleSignInButton } from '../components/GoogleSignInButton';

export const GoogleAccountApp: React.FC = () => {
  const {
    googleUser,
    googleToken,
    googleTokenExpiry,
    isTokenExpired,
    authLoading,
    authError,
    connectGoogle,
    disconnectGoogle,
    appUser,
    setAppUser,
    launchApp,
  } = useDevice();

  const remainingMin =
    googleTokenExpiry && googleToken
      ? Math.max(0, Math.round((googleTokenExpiry - Date.now()) / 60000))
      : 0;

  return (
    <div className="h-full overflow-y-auto android-scroll bg-slate-950 text-slate-100 p-4 space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
        <ShieldCheck className="w-5 h-5 text-sky-400" />
        <div>
          <h3 className="text-sm font-semibold">Accounts & Authentication</h3>
          <p className="text-[11px] text-slate-400">Official Google OAuth 2.0 & App-Managed Accounts</p>
        </div>
      </div>

      {/* Google Account Card */}
      <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-white">Google Account (OAuth 2.0)</span>
          {googleToken && !isTokenExpired ? (
            <span className="text-[11px] text-emerald-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Active ({remainingMin}m)
            </span>
          ) : (
            <span className="text-[11px] text-amber-400 inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> {isTokenExpired ? 'Expired' : 'Disconnected'}
            </span>
          )}
        </div>

        {googleUser ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              {googleUser.photoURL ? (
                <img
                  src={googleUser.photoURL}
                  alt={googleUser.displayName || 'Profile'}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-sky-600 text-white font-bold flex items-center justify-center">
                  {(googleUser.email || 'G')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{googleUser.displayName || 'Google User'}</div>
                <div className="text-[11px] text-slate-400 truncate">{googleUser.email}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => connectGoogle(true).catch(() => {})}
                disabled={authLoading}
                className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {isTokenExpired || !googleToken ? 'Reconnect / Refresh Token' : 'Switch Account'}
              </button>
              <button
                type="button"
                onClick={disconnectGoogle}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-600/80 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-400">
              Connect an existing Google account to synchronize Gmail, YouTube, Drive, Calendar, and Contacts. Tokens are kept strictly in memory.
            </p>
            <GoogleSignInButton onClick={() => connectGoogle(true).catch(() => {})} loading={authLoading} />
          </div>
        )}

        {authError && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-400">
            {authError}
          </div>
        )}
      </div>

      {/* Authorized Scopes List */}
      <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
        <h4 className="text-xs font-semibold flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5 text-sky-400" />
          Configured Google API Scopes
        </h4>
        <div className="space-y-1 text-[10px] font-mono text-slate-400">
          {WORKSPACE_SCOPES.map((s) => (
            <div key={s} className="truncate">
              {s.replace('https://www.googleapis.com/auth/', '')}
            </div>
          ))}
        </div>
      </div>

      {/* Official Google Registration Notice */}
      <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
        <h4 className="text-xs font-semibold">Official Google Account Registration</h4>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          To create a new Google account, use Google&apos;s official registration portal. If Google requires phone verification, complete it directly on Google&apos;s site.
        </p>
        <a
          href="https://accounts.google.com/signup"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:underline"
        >
          accounts.google.com/signup <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* App-Managed Account Card */}
      <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
        <h4 className="text-xs font-semibold">Independent App-Managed Account</h4>
        {appUser ? (
          <div className="flex items-center justify-between text-xs">
            <span className="text-emerald-400 truncate">{appUser.email}</span>
            <button
              type="button"
              onClick={() => {
                clearAppUserToken();
                setAppUser(null);
              }}
              className="text-rose-400 hover:underline cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">Not signed in to local app mail</span>
            <button
              type="button"
              onClick={() => launchApp('gmail')}
              className="text-xs text-sky-400 hover:underline cursor-pointer"
            >
              Open App Mail
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
