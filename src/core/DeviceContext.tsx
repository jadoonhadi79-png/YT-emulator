import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  AppId,
  DEFAULT_USA_REGION,
  DevicePreferences,
  RegionConfig,
} from '../types/android';
import { DEFAULT_HOME_ICONS, APPS_REGISTRY } from './appsRegistry';
import { getPref, seedInitialDeviceData, setPref } from './indexedDb';
import {
  AppManagedUser,
  disconnectGoogleAccount,
  getGoogleAccessToken,
  getTokenExpiryTime,
  initGoogleAuthListener,
  signInWithGoogleOAuth,
} from './authManager';
import { logger } from './logger';

const DEFAULT_PREFS: DevicePreferences = {
  wallpaperId: 'yosemite',
  darkMode: true,
  brightness: 95,
  volume: 75,
  wifiEnabled: true,
  bluetoothEnabled: false,
  locationEnabled: true,
  orientation: 'portrait',
  scaleFactor: 1,
  homeIconOrder: DEFAULT_HOME_ICONS,
  installedWebApps: Object.keys(APPS_REGISTRY),
  appPermissions: Object.fromEntries(
    Object.keys(APPS_REGISTRY).map((id) => [
      id,
      { camera: true, location: true, storage: true, notifications: true },
    ])
  ),
  region: DEFAULT_USA_REGION,
};

interface DeviceContextValue {
  prefs: DevicePreferences;
  isReady: boolean;
  updatePrefs: (updater: Partial<DevicePreferences> | ((prev: DevicePreferences) => DevicePreferences)) => void;
  updateRegion: (partial: Partial<RegionConfig>) => void;

  // Navigation & App Lifecycle
  activeApp: AppId | null;
  openApps: AppId[];
  recentsOpen: boolean;
  appDrawerOpen: boolean;
  quickSettingsOpen: boolean;
  setAppDrawerOpen: (open: boolean) => void;
  setRecentsOpen: (open: boolean) => void;
  setQuickSettingsOpen: (open: boolean) => void;
  launchApp: (appId: AppId, payload?: { searchQuery?: string; url?: string }) => void;
  minimizeApp: () => void;
  closeApp: (appId: AppId) => void;
  closeAllApps: () => void;
  goBack: () => void;
  goHome: () => void;

  // Cross-app launch intents (e.g. Search -> Chrome, Contacts -> Phone/Messages)
  appIntent: { target: AppId; url?: string; searchQuery?: string; phoneNumber?: string; recipientName?: string; timestamp: number } | null;
  sendAppIntent: (intent: { target: AppId; url?: string; searchQuery?: string; phoneNumber?: string; recipientName?: string }) => void;
  clearAppIntent: () => void;

  // Auth State
  googleUser: User | null;
  googleToken: string | null;
  googleTokenExpiry: number | null;
  isTokenExpired: boolean;
  authLoading: boolean;
  authError: string | null;
  connectGoogle: (switchAccount?: boolean) => Promise<void>;
  disconnectGoogle: () => Promise<void>;
  appUser: AppManagedUser | null;
  setAppUser: (user: AppManagedUser | null) => void;

  // Device Telemetry (Real)
  now: Date;
  batteryLevel: number | null;
  batteryCharging: boolean | null;
  isOnline: boolean;
  unreadBadges: Partial<Record<AppId, number>>;
  setBadgeCount: (appId: AppId, count: number) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const DeviceContext = createContext<DeviceContextValue | null>(null);

export const DeviceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<DevicePreferences>(DEFAULT_PREFS);
  const [isReady, setIsReady] = useState(false);

  const [activeApp, setActiveApp] = useState<AppId | null>(null);
  const [openApps, setOpenApps] = useState<AppId[]>([]);
  const [navHistory, setNavHistory] = useState<Array<AppId | null>>([]);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [appDrawerOpen, setAppDrawerOpen] = useState(false);
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);

  const [appIntent, setAppIntent] = useState<DeviceContextValue['appIntent']>(null);

  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [googleTokenExpiry, setGoogleTokenExpiry] = useState<number | null>(null);
  const [isTokenExpired, setIsTokenExpired] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [appUser, setAppUser] = useState<AppManagedUser | null>(null);

  const [now, setNow] = useState(() => new Date());
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [batteryCharging, setBatteryCharging] = useState<boolean | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [unreadBadges, setUnreadBadges] = useState<Partial<Record<AppId, number>>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  // Initialize IndexedDB preferences & global error capture
  useEffect(() => {
    logger.initGlobalHandlers();
    let mounted = true;
    (async () => {
      try {
        await seedInitialDeviceData();
        const saved = await getPref<DevicePreferences>('device_preferences');
        if (mounted && saved) {
          setPrefs({
            ...DEFAULT_PREFS,
            ...saved,
            region: { ...DEFAULT_USA_REGION, ...(saved.region || {}) },
          });
        }
      } catch (err) {
        logger.log({
          level: 'error',
          category: 'storage',
          component: 'IndexedDB',
          message: err instanceof Error ? err.message : 'Failed to initialize IndexedDB storage',
          cause: 'IndexedDB blocked or corrupted in browser profile',
          recovery: 'Device will run with volatile defaults; check browser site storage permissions.',
        });
      } finally {
        if (mounted) setIsReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    if (prefs.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [prefs.darkMode]);

  // Listen to Google Auth changes
  useEffect(() => {
    const unsubscribe = initGoogleAuthListener((state) => {
      setGoogleUser(state.user);
      setGoogleToken(state.accessToken);
      setGoogleTokenExpiry(state.expiresAt);
      setIsTokenExpired(state.isTokenExpired);
    });
    return unsubscribe;
  }, []);

  // Periodically check token expiry and live clock
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
      const exp = getTokenExpiryTime();
      if (exp && Date.now() >= exp && googleToken) {
        setGoogleToken(null);
        setIsTokenExpired(true);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [googleToken]);

  // Network online/offline + Battery API (real browser telemetry)
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const navAny = navigator as any;
    if (typeof navAny.getBattery === 'function') {
      navAny.getBattery().then((bat: any) => {
        const sync = () => {
          setBatteryLevel(Math.round(bat.level * 100));
          setBatteryCharging(Boolean(bat.charging));
        };
        sync();
        bat.addEventListener('levelchange', sync);
        bat.addEventListener('chargingchange', sync);
      }).catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const updatePrefs = useCallback(
    (updater: Partial<DevicePreferences> | ((prev: DevicePreferences) => DevicePreferences)) => {
      setPrefs((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        setPref('device_preferences', next).catch((err) => {
          logger.log({
            level: 'error',
            category: 'storage',
            component: 'DevicePreferences',
            message: `Failed to persist preference update: ${err instanceof Error ? err.message : 'Unknown'}`,
          });
        });
        return next;
      });
    },
    []
  );

  const updateRegion = useCallback(
    (partial: Partial<RegionConfig>) => {
      updatePrefs((prev) => ({
        ...prev,
        region: { ...prev.region, ...partial },
      }));
    },
    [updatePrefs]
  );

  const launchApp = useCallback(
    (appId: AppId, payload?: { searchQuery?: string; url?: string }) => {
      setAppDrawerOpen(false);
      setRecentsOpen(false);
      setQuickSettingsOpen(false);
      setOpenApps((prev) => (prev.includes(appId) ? prev : [...prev, appId]));
      setNavHistory((prev) => [...prev.slice(-15), activeApp]);
      setActiveApp(appId);
      if (payload?.url || payload?.searchQuery) {
        setAppIntent({ target: appId, ...payload, timestamp: Date.now() });
      }
    },
    [activeApp]
  );

  const sendAppIntent = useCallback(
    (intent: { target: AppId; url?: string; searchQuery?: string; phoneNumber?: string; recipientName?: string }) => {
      setAppDrawerOpen(false);
      setRecentsOpen(false);
      setOpenApps((prev) => (prev.includes(intent.target) ? prev : [...prev, intent.target]));
      setNavHistory((prev) => [...prev.slice(-15), activeApp]);
      setActiveApp(intent.target);
      setAppIntent({ ...intent, timestamp: Date.now() });
    },
    [activeApp]
  );

  const clearAppIntent = useCallback(() => setAppIntent(null), []);

  const minimizeApp = useCallback(() => {
    setActiveApp(null);
    setRecentsOpen(false);
    setAppDrawerOpen(false);
    setQuickSettingsOpen(false);
  }, []);

  const closeApp = useCallback(
    (appId: AppId) => {
      setOpenApps((prev) => prev.filter((id) => id !== appId));
      if (activeApp === appId) {
        setActiveApp(null);
      }
    },
    [activeApp]
  );

  const closeAllApps = useCallback(() => {
    setOpenApps([]);
    setActiveApp(null);
    setRecentsOpen(false);
    setNavHistory([]);
  }, []);

  const goHome = useCallback(() => {
    setRecentsOpen(false);
    setAppDrawerOpen(false);
    setQuickSettingsOpen(false);
    setActiveApp(null);
  }, []);

  const goBack = useCallback(() => {
    if (quickSettingsOpen) {
      setQuickSettingsOpen(false);
      return;
    }
    if (recentsOpen) {
      setRecentsOpen(false);
      return;
    }
    if (appDrawerOpen) {
      setAppDrawerOpen(false);
      return;
    }
    if (activeApp) {
      const prev = navHistory[navHistory.length - 1] ?? null;
      setNavHistory((h) => h.slice(0, -1));
      setActiveApp(prev);
    }
  }, [quickSettingsOpen, recentsOpen, appDrawerOpen, activeApp, navHistory]);

  const connectGoogle = useCallback(async (switchAccount = true) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const state = await signInWithGoogleOAuth(switchAccount);
      setGoogleUser(state.user);
      setGoogleToken(state.accessToken);
      setGoogleTokenExpiry(state.expiresAt);
      setIsTokenExpired(false);
      showToast(`Connected ${state.user?.email || 'Google Account'}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  }, [showToast]);

  const disconnectGoogle = useCallback(async () => {
    await disconnectGoogleAccount();
    setGoogleUser(null);
    setGoogleToken(null);
    setGoogleTokenExpiry(null);
    setIsTokenExpired(false);
    setAuthError(null);
    showToast('Disconnected Google account');
  }, [showToast]);

  const setBadgeCount = useCallback((appId: AppId, count: number) => {
    setUnreadBadges((prev) => ({ ...prev, [appId]: count }));
  }, []);

  // Expose live token getter check
  useEffect(() => {
    const current = getGoogleAccessToken();
    if (!current && googleToken) {
      setGoogleToken(null);
      setIsTokenExpired(true);
    }
  }, [now, googleToken]);

  return (
    <DeviceContext.Provider
      value={{
        prefs,
        isReady,
        updatePrefs,
        updateRegion,
        activeApp,
        openApps,
        recentsOpen,
        appDrawerOpen,
        quickSettingsOpen,
        setAppDrawerOpen,
        setRecentsOpen,
        setQuickSettingsOpen,
        launchApp,
        minimizeApp,
        closeApp,
        closeAllApps,
        goBack,
        goHome,
        appIntent,
        sendAppIntent,
        clearAppIntent,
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
        now,
        batteryLevel,
        batteryCharging,
        isOnline,
        unreadBadges,
        setBadgeCount,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </DeviceContext.Provider>
  );
};

export function useDevice() {
  const ctx = useContext(DeviceContext);
  if (!ctx) throw new Error('useDevice must be used inside DeviceProvider');
  return ctx;
}
