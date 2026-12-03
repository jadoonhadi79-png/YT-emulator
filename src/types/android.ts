export type AppId =
  | 'search'
  | 'chrome'
  | 'gmail'
  | 'youtube'
  | 'maps'
  | 'drive'
  | 'calendar'
  | 'photos'
  | 'contacts'
  | 'keep'
  | 'translate'
  | 'google_account'
  | 'calculator'
  | 'phone'
  | 'messages'
  | 'camera'
  | 'files'
  | 'clock'
  | 'settings'
  | 'play_store'
  | 'diagnostics';

export type AppCategory = 'Google' | 'Communication' | 'Productivity' | 'Media' | 'System';

export interface AppDefinition {
  id: AppId;
  name: string;
  shortName: string;
  category: AppCategory;
  accentColor: string;
  badgeCount?: number;
  permissions: string[];
  version: string;
  storageMb: number;
  description: string;
}

export interface RegionConfig {
  country: string;
  countryCode: string;
  regionLabel: string;
  locale: string;
  language: string;
  timeZone: string;
  dateFormat: 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD';
  timeFormat: '12h' | '24h';
  currency: 'USD' | 'EUR' | 'GBP' | 'CAD' | 'JPY';
  temperatureUnit: 'fahrenheit' | 'celsius';
  measurementSystem: 'us_customary' | 'metric';
  weatherCity: string;
  weatherLat: number;
  weatherLon: number;
}

export const DEFAULT_USA_REGION: RegionConfig = {
  country: 'United States',
  countryCode: 'US',
  regionLabel: 'New York, NY (East Coast)',
  locale: 'en-US',
  language: 'English (United States)',
  timeZone: 'America/New_York',
  dateFormat: 'MM/DD/YYYY',
  timeFormat: '12h',
  currency: 'USD',
  temperatureUnit: 'fahrenheit',
  measurementSystem: 'us_customary',
  weatherCity: 'New York, NY',
  weatherLat: 40.7128,
  weatherLon: -74.006,
};

export interface WallpaperOption {
  id: string;
  name: string;
  location: string;
  src: string;
  accent: string;
}

export const WALLPAPERS: WallpaperOption[] = [
  {
    id: 'yosemite',
    name: 'Yosemite Dawn',
    location: 'California, USA',
    src: '/src/assets/images/wallpaper_yosemite_alpine_1796304045308.jpg',
    accent: '#0ea5e9',
  },
  {
    id: 'grand_canyon',
    name: 'Grand Canyon Gold',
    location: 'Arizona, USA',
    src: '/src/assets/images/wallpaper_grand_canyon_1796304044288.jpg',
    accent: '#f59e0b',
  },
  {
    id: 'nyc_twilight',
    name: 'Manhattan Twilight',
    location: 'New York, USA',
    src: '/src/assets/images/wallpaper_nyc_twilight_1796304045248.jpg',
    accent: '#3b82f6',
  },
  {
    id: 'pacific_coast',
    name: 'Big Sur Mist',
    location: 'Pacific Coast, USA',
    src: '/src/assets/images/wallpaper_pacific_coast_1796304044695.jpg',
    accent: '#14b8a6',
  },
];

export interface DevicePreferences {
  wallpaperId: string;
  darkMode: boolean;
  brightness: number;
  volume: number;
  wifiEnabled: boolean;
  bluetoothEnabled: boolean;
  locationEnabled: boolean;
  orientation: 'portrait' | 'landscape';
  scaleFactor: number;
  homeIconOrder: AppId[];
  installedWebApps: string[];
  appPermissions: Record<string, { camera: boolean; location: boolean; storage: boolean; notifications: boolean }>;
  region: RegionConfig;
}

export interface ContactItem {
  id: string;
  name: string;
  phone: string;
  email: string;
  company?: string;
  notes?: string;
  favorite: boolean;
  source: 'local' | 'google';
  updatedAt: string;
}

export interface NoteItem {
  id: string;
  title: string;
  body: string;
  color: 'default' | 'amber' | 'sky' | 'emerald' | 'rose';
  pinned: boolean;
  updatedAt: string;
}

export interface PhotoItem {
  id: string;
  name: string;
  dataUrl: string;
  width?: number;
  height?: number;
  createdAt: string;
  source: 'camera' | 'upload';
}

export interface VirtualFileItem {
  id: string;
  name: string;
  parentId: string | null;
  type: 'folder' | 'file';
  mimeType?: string;
  size: number;
  contentDataUrl?: string;
  textContent?: string;
  updatedAt: string;
}

export interface AlarmItem {
  id: string;
  time: string; // HH:mm
  label: string;
  enabled: boolean;
  days: string[];
}

export interface LocalCalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  location?: string;
  reminderMinutes: number;
  description?: string;
  source: 'local' | 'google';
}

export interface CallLogEntry {
  id: string;
  number: string;
  contactName?: string;
  direction: 'outgoing' | 'missed' | 'simulated_attempt';
  timestamp: string;
  note: string;
}

export interface SmsMessage {
  id: string;
  threadId: string;
  sender: 'me' | 'them';
  text: string;
  timestamp: string;
  deliveryStatus: 'local_only_no_carrier';
}

export interface SmsThread {
  id: string;
  recipientNumber: string;
  recipientName: string;
  updatedAt: string;
  messages: SmsMessage[];
}

export interface CalcHistoryEntry {
  id: string;
  expression: string;
  result: string;
  angleMode: 'DEG' | 'RAD';
  timestamp: string;
}

export interface ChromeBookmark {
  id: string;
  title: string;
  url: string;
  createdAt: string;
}

export interface ChromeHistoryItem {
  id: string;
  title: string;
  url: string;
  visitedAt: string;
}

export interface ChromeDownloadItem {
  id: string;
  filename: string;
  url: string;
  sizeBytes: number;
  downloadedAt: string;
}

export interface DiagnosticLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  category: 'runtime' | 'network' | 'auth' | 'storage' | 'navigation';
  component: string;
  message: string;
  cause?: string;
  recovery?: string;
  details?: string;
}
