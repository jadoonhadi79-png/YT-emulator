import React, { useEffect } from 'react';
import {
  Activity,
  ChevronLeft,
  Circle,
  Globe,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { AppId } from '../types/android';
import { APPS_REGISTRY } from '../core/appsRegistry';
import { ErrorBoundary } from './ErrorBoundary';
import { StatusBar } from './StatusBar';
import { HomeScreen } from './HomeScreen';
import { AppDrawer } from './AppDrawer';
import { RecentAppsOverlay } from './RecentAppsOverlay';
import { QuickSettingsShade } from './QuickSettingsShade';
import { NavigationBar } from './NavigationBar';

// Applications
import { GoogleSearchApp } from '../apps/GoogleSearchApp';
import { ChromeApp } from '../apps/ChromeApp';
import { GmailApp } from '../apps/GmailApp';
import { YouTubeApp } from '../apps/YouTubeApp';
import { MapsApp } from '../apps/MapsApp';
import { DriveApp } from '../apps/DriveApp';
import { CalendarApp } from '../apps/CalendarApp';
import { PhotosApp } from '../apps/PhotosApp';
import { ContactsApp } from '../apps/ContactsApp';
import { KeepNotesApp } from '../apps/KeepNotesApp';
import { TranslateApp } from '../apps/TranslateApp';
import { GoogleAccountApp } from '../apps/GoogleAccountApp';
import { CalculatorApp } from '../apps/CalculatorApp';
import { PhoneApp } from '../apps/PhoneApp';
import { MessagesApp } from '../apps/MessagesApp';
import { CameraApp } from '../apps/CameraApp';
import { FilesApp } from '../apps/FilesApp';
import { ClockApp } from '../apps/ClockApp';
import { SettingsApp } from '../apps/SettingsApp';
import { PlayStoreApp } from '../apps/PlayStoreApp';
import { DiagnosticsApp } from '../apps/DiagnosticsApp';

function renderAppComponent(appId: AppId): React.ReactNode {
  switch (appId) {
    case 'search':
      return <GoogleSearchApp />;
    case 'chrome':
      return <ChromeApp />;
    case 'gmail':
      return <GmailApp />;
    case 'youtube':
      return <YouTubeApp />;
    case 'maps':
      return <MapsApp />;
    case 'drive':
      return <DriveApp />;
    case 'calendar':
      return <CalendarApp />;
    case 'photos':
      return <PhotosApp />;
    case 'contacts':
      return <ContactsApp />;
    case 'keep':
      return <KeepNotesApp />;
    case 'translate':
      return <TranslateApp />;
    case 'google_account':
      return <GoogleAccountApp />;
    case 'calculator':
      return <CalculatorApp />;
    case 'phone':
      return <PhoneApp />;
    case 'messages':
      return <MessagesApp />;
    case 'camera':
      return <CameraApp />;
    case 'files':
      return <FilesApp />;
    case 'clock':
      return <ClockApp />;
    case 'settings':
      return <SettingsApp />;
    case 'play_store':
      return <PlayStoreApp />;
    case 'diagnostics':
      return <DiagnosticsApp />;
    default:
      return null;
  }
}

export const PhoneShell: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    activeApp,
    openApps,
    goBack,
    goHome,
    setRecentsOpen,
    recentsOpen,
    launchApp,
    toastMessage,
  } = useDevice();

  // Global Android keyboard shortcuts: Alt+ArrowLeft = Back, Alt+H = Home, Alt+R = Recents
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
      } else if (e.altKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        goHome();
      } else if (e.altKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        setRecentsOpen(!recentsOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goBack, goHome, setRecentsOpen, recentsOpen]);

  const isLandscape = prefs.orientation === 'landscape';
  const dimOpacity = Math.max(0, (100 - prefs.brightness) / 140);

  return (
    <div className="min-h-screen w-full bg-slate-950 bg-[radial-gradient(ellipse_at_top,_rgba(14,165,233,0.14),_transparent_55%)] text-slate-100 flex flex-col items-center justify-between py-3 px-3 overflow-x-hidden">
      {/* Desktop Simulator Control Strip (Outside Phone Bezel) */}
      <header className="w-full max-w-5xl flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-900/80 border border-slate-800/90 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <Smartphone className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-xs sm:text-sm font-display font-bold tracking-tight text-white">
              USA Virtual Android Pro
            </h1>
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Globe className="w-3 h-3 text-sky-400" />
                {prefs.region.country} ({prefs.region.locale})
              </span>
              <span>·</span>
              <span>{prefs.region.timeZone}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => updatePrefs({ orientation: isLandscape ? 'portrait' : 'landscape' })}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
            title="Rotate Device"
          >
            <RotateCw className="w-3.5 h-3.5 text-sky-400" />
            {isLandscape ? 'Portrait' : 'Landscape'}
          </button>

          <div className="hidden sm:flex items-center rounded-xl bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => updatePrefs({ scaleFactor: Math.max(0.8, Number((prefs.scaleFactor - 0.1).toFixed(1))) })}
              className="p-1 rounded-lg hover:bg-slate-700 cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono tabular-nums">{Math.round(prefs.scaleFactor * 100)}%</span>
            <button
              type="button"
              onClick={() => updatePrefs({ scaleFactor: Math.min(1.15, Number((prefs.scaleFactor + 0.1).toFixed(1))) })}
              className="p-1 rounded-lg hover:bg-slate-700 cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => launchApp('diagnostics')}
            className="px-2.5 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5" />
            Diagnostics
          </button>

          <button
            type="button"
            onClick={() => launchApp('settings')}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Region
          </button>
        </div>
      </header>

      {/* Realistic Smartphone Chassis */}
      <main className="my-auto py-3 flex items-center justify-center w-full">
        <div
          style={{ transform: `scale(${prefs.scaleFactor})`, transformOrigin: 'center center' }}
          className="relative transition-transform duration-200"
        >
          {/* Side Hardware Buttons */}
          {!isLandscape && (
            <>
              <div className="absolute -right-1.5 top-28 w-1.5 h-14 rounded-r-md bg-slate-700" title="Volume" />
              <div className="absolute -right-1.5 top-48 w-1.5 h-10 rounded-r-md bg-slate-600" title="Power" />
            </>
          )}

          {/* Outer Bezel */}
          <div
            className={`relative bg-gradient-to-b from-slate-800 via-slate-900 to-slate-800 p-[10px] shadow-[0_25px_70px_-15px_rgba(0,0,0,0.85)] ring-1 ring-white/15 transition-all duration-300 ${
              isLandscape
                ? 'w-[760px] max-w-[95vw] h-[396px] rounded-[40px]'
                : 'w-[392px] max-w-[95vw] h-[770px] max-h-[84vh] rounded-[46px]'
            }`}
          >
            {/* Inner Display Glass */}
            <div className="relative w-full h-full rounded-[36px] overflow-hidden bg-black flex flex-col">
              {/* Top Camera Punch-Hole (Portrait) */}
              {!isLandscape && (
                <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-40 w-3 h-3 rounded-full bg-slate-950 ring-1 ring-slate-700/80 flex items-center justify-center">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-950" />
                </div>
              )}

              {/* Android Status Bar */}
              <StatusBar />

              {/* Viewport Stage */}
              <div className="relative flex-1 flex flex-col overflow-hidden">
                {/* Base Home Screen */}
                <HomeScreen />

                {/* Persistent Task Stack: Minimized apps remain mounted (hidden) to preserve live state */}
                {openApps.map((appId) => {
                  const isVisible = activeApp === appId;
                  const meta = APPS_REGISTRY[appId];
                  return (
                    <div
                      key={appId}
                      aria-hidden={!isVisible}
                      className={`absolute inset-0 z-20 flex flex-col ${isVisible ? 'flex' : 'hidden'}`}
                    >
                      <ErrorBoundary
                        componentName={meta?.name || appId}
                        onReturnHome={goHome}
                      >
                        {renderAppComponent(appId)}
                      </ErrorBoundary>
                    </div>
                  );
                })}

                {/* Overlays */}
                <AppDrawer />
                <RecentAppsOverlay />
                <QuickSettingsShade />

                {/* Android Toast Notification */}
                {toastMessage && (
                  <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/95 border border-slate-700 text-white text-xs font-medium shadow-xl whitespace-nowrap max-w-[90%] truncate">
                    {toastMessage}
                  </div>
                )}

                {/* Screen Brightness Dimming Layer */}
                {dimOpacity > 0 && (
                  <div
                    style={{ opacity: dimOpacity }}
                    className="pointer-events-none absolute inset-0 bg-black z-50"
                  />
                )}
              </div>

              {/* System Navigation Bar */}
              <NavigationBar />
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Desktop Shortcut Hints */}
      <footer className="hidden sm:flex items-center gap-4 text-[11px] text-slate-500">
        <button type="button" onClick={goBack} className="hover:text-slate-300 flex items-center gap-1 cursor-pointer">
          <ChevronLeft className="w-3.5 h-3.5" /> Back (Alt+←)
        </button>
        <button type="button" onClick={goHome} className="hover:text-slate-300 flex items-center gap-1 cursor-pointer">
          <Circle className="w-3 h-3" /> Home (Alt+H)
        </button>
        <button
          type="button"
          onClick={() => setRecentsOpen(!recentsOpen)}
          className="hover:text-slate-300 flex items-center gap-1 cursor-pointer"
        >
          <Square className="w-3 h-3" /> Recents (Alt+R)
        </button>
      </footer>
    </div>
  );
};
