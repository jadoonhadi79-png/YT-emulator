import React from 'react';
import { X, Trash2, ArrowUpRight } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { APPS_REGISTRY } from '../core/appsRegistry';
import { AppIcon } from './AppIcon';

export const RecentAppsOverlay: React.FC = () => {
  const { recentsOpen, setRecentsOpen, openApps, launchApp, closeApp, closeAllApps } = useDevice();

  if (!recentsOpen) return null;

  return (
    <div className="absolute inset-0 top-9 bottom-11 z-35 bg-slate-950/92 backdrop-blur-xl text-slate-100 flex flex-col animate-in fade-in duration-150">
      <div className="px-4 py-3 flex items-center justify-between border-b border-slate-800/80">
        <div>
          <h3 className="text-sm font-semibold text-white">Recent Apps</h3>
          <p className="text-[11px] text-slate-400">
            {openApps.length} active {openApps.length === 1 ? 'task' : 'tasks'} with preserved state
          </p>
        </div>
        <div className="flex items-center gap-2">
          {openApps.length > 0 && (
            <button
              type="button"
              onClick={closeAllApps}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-600/80 text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear all
            </button>
          )}
          <button
            type="button"
            onClick={() => setRecentsOpen(false)}
            className="p-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto android-scroll p-4 space-y-3">
        {openApps.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 text-xs px-6">
            <p className="font-medium text-slate-400 mb-1">No recent apps</p>
            <p>Apps you open remain suspended here so you can switch back without losing state.</p>
          </div>
        ) : (
          [...openApps].reverse().map((appId) => {
            const app = APPS_REGISTRY[appId];
            return (
              <div
                key={appId}
                className="rounded-2xl bg-slate-900 border border-slate-800 p-3 flex items-center justify-between gap-3 hover:border-slate-700 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => launchApp(appId)}
                  className="flex-1 flex items-center gap-3 text-left cursor-pointer"
                >
                  <AppIcon appId={appId} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{app.name}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {app.category} · Running in memory
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => launchApp(appId)}
                    className="p-2 rounded-xl bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 cursor-pointer"
                    title="Restore app"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => closeApp(appId)}
                    className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-rose-500/25 hover:text-rose-300 cursor-pointer"
                    title="Close app"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
