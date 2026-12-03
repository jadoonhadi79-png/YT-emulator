import {
  AlarmItem,
  CalcHistoryEntry,
  CallLogEntry,
  ChromeBookmark,
  ChromeDownloadItem,
  ChromeHistoryItem,
  ContactItem,
  LocalCalendarEvent,
  NoteItem,
  PhotoItem,
  SmsThread,
  VirtualFileItem,
} from '../types/android';

const DB_NAME = 'USAVirtualAndroidProDB';
const DB_VERSION = 1;

export type StoreName =
  | 'kv_prefs'
  | 'contacts'
  | 'notes'
  | 'photos'
  | 'files'
  | 'alarms'
  | 'calendar_events'
  | 'call_logs'
  | 'sms_threads'
  | 'calc_history'
  | 'chrome_bookmarks'
  | 'chrome_history'
  | 'chrome_downloads';

const ALL_STORES: StoreName[] = [
  'kv_prefs',
  'contacts',
  'notes',
  'photos',
  'files',
  'alarms',
  'calendar_events',
  'call_logs',
  'sms_threads',
  'calc_history',
  'chrome_bookmarks',
  'chrome_history',
  'chrome_downloads',
];

let dbPromise: Promise<IDBDatabase> | null = null;

export function openAndroidDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      for (const storeName of ALL_STORES) {
        if (!db.objectStoreNames.contains(storeName)) {
          if (storeName === 'kv_prefs') {
            db.createObjectStore(storeName);
          } else {
            db.createObjectStore(storeName, { keyPath: 'id' });
          }
        }
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB.'));
    };
  });

  return dbPromise;
}

export async function getPref<T>(key: string): Promise<T | undefined> {
  const db = await openAndroidDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv_prefs', 'readonly');
    const req = tx.objectStore('kv_prefs').get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function setPref<T>(key: string, value: T): Promise<void> {
  const db = await openAndroidDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv_prefs', 'readwrite');
    tx.objectStore('kv_prefs').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllRecords<T>(store: Exclude<StoreName, 'kv_prefs'>): Promise<T[]> {
  const db = await openAndroidDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function putRecord<T extends { id: string }>(
  store: Exclude<StoreName, 'kv_prefs'>,
  record: T
): Promise<void> {
  const db = await openAndroidDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteRecord(store: Exclude<StoreName, 'kv_prefs'>, id: string): Promise<void> {
  const db = await openAndroidDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearStore(store: StoreName): Promise<void> {
  const db = await openAndroidDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function seedInitialDeviceData(): Promise<void> {
  const seeded = await getPref<boolean>('device_seeded_v1');
  if (seeded) return;

  const now = new Date().toISOString();
  const sampleContacts: ContactItem[] = [
    {
      id: 'c-support-us',
      name: 'US Emergency Info (911)',
      phone: '911',
      email: 'info@usa.gov',
      company: 'Public Safety Reference',
      notes: 'Simulated entry — browser simulator cannot place cellular emergency calls.',
      favorite: true,
      source: 'local',
      updatedAt: now,
    },
    {
      id: 'c-ny-studio',
      name: 'New York Design Desk',
      phone: '+1 (212) 555-0148',
      email: 'desk@example.com',
      company: 'Manhattan Studio',
      favorite: false,
      source: 'local',
      updatedAt: now,
    },
  ];
  for (const c of sampleContacts) await putRecord('contacts', c);

  const sampleNotes: NoteItem[] = [
    {
      id: 'n-welcome',
      title: 'USA Virtual Android Pro Setup',
      body: 'Default region is configured for United States (en-US, America/New_York, USD, °F). Connect your Google account in Settings or Gmail to synchronize live email, Calendar, Drive, Contacts, and YouTube.',
      color: 'sky',
      pinned: true,
      updatedAt: now,
    },
  ];
  for (const n of sampleNotes) await putRecord('notes', n);

  const sampleFolders: VirtualFileItem[] = [
    { id: 'folder-docs', name: 'Documents', parentId: null, type: 'folder', size: 0, updatedAt: now },
    { id: 'folder-downloads', name: 'Downloads', parentId: null, type: 'folder', size: 0, updatedAt: now },
    { id: 'folder-pictures', name: 'Pictures', parentId: null, type: 'folder', size: 0, updatedAt: now },
    {
      id: 'file-readme',
      name: 'device-readme.txt',
      parentId: 'folder-docs',
      type: 'file',
      mimeType: 'text/plain',
      size: 248,
      textContent: 'USA Virtual Android Pro\nLocal IndexedDB File System\nUpload, create, rename, search, and download files directly inside your browser.',
      updatedAt: now,
    },
  ];
  for (const f of sampleFolders) await putRecord('files', f);

  const sampleAlarms: AlarmItem[] = [
    { id: 'alarm-1', time: '07:00', label: 'East Coast Morning', enabled: false, days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
    { id: 'alarm-2', time: '09:30', label: 'Daily Sync', enabled: false, days: ['Mon', 'Wed', 'Fri'] },
  ];
  for (const a of sampleAlarms) await putRecord('alarms', a);

  const sampleBookmarks: ChromeBookmark[] = [
    { id: 'bm-1', title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/United_States', createdAt: now },
    { id: 'bm-2', title: 'National Weather Service', url: 'https://www.weather.gov/', createdAt: now },
    { id: 'bm-3', title: 'USA.gov Official Portal', url: 'https://www.usa.gov/', createdAt: now },
  ];
  for (const b of sampleBookmarks) await putRecord('chrome_bookmarks', b);

  await setPref('device_seeded_v1', true);
}

export interface FullBackupPayload {
  exportedAt: string;
  appVersion: string;
  prefs: unknown;
  contacts: ContactItem[];
  notes: NoteItem[];
  photos: PhotoItem[];
  files: VirtualFileItem[];
  alarms: AlarmItem[];
  calendar_events: LocalCalendarEvent[];
  call_logs: CallLogEntry[];
  sms_threads: SmsThread[];
  calc_history: CalcHistoryEntry[];
  chrome_bookmarks: ChromeBookmark[];
  chrome_history: ChromeHistoryItem[];
  chrome_downloads: ChromeDownloadItem[];
}

export async function exportAllDeviceData(): Promise<FullBackupPayload> {
  const [
    prefs,
    contacts,
    notes,
    photos,
    files,
    alarms,
    calendar_events,
    call_logs,
    sms_threads,
    calc_history,
    chrome_bookmarks,
    chrome_history,
    chrome_downloads,
  ] = await Promise.all([
    getPref('device_preferences'),
    getAllRecords<ContactItem>('contacts'),
    getAllRecords<NoteItem>('notes'),
    getAllRecords<PhotoItem>('photos'),
    getAllRecords<VirtualFileItem>('files'),
    getAllRecords<AlarmItem>('alarms'),
    getAllRecords<LocalCalendarEvent>('calendar_events'),
    getAllRecords<CallLogEntry>('call_logs'),
    getAllRecords<SmsThread>('sms_threads'),
    getAllRecords<CalcHistoryEntry>('calc_history'),
    getAllRecords<ChromeBookmark>('chrome_bookmarks'),
    getAllRecords<ChromeHistoryItem>('chrome_history'),
    getAllRecords<ChromeDownloadItem>('chrome_downloads'),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    appVersion: '1.0.0',
    prefs,
    contacts,
    notes,
    photos,
    files,
    alarms,
    calendar_events,
    call_logs,
    sms_threads,
    calc_history,
    chrome_bookmarks,
    chrome_history,
    chrome_downloads,
  };
}

export async function restoreAllDeviceData(payload: FullBackupPayload): Promise<void> {
  if (!payload || typeof payload !== 'object' || !payload.exportedAt) {
    throw new Error('Invalid backup archive format.');
  }
  if (payload.prefs) {
    await setPref('device_preferences', payload.prefs);
  }
  const pairs: Array<[Exclude<StoreName, 'kv_prefs'>, Array<{ id: string }> | undefined]> = [
    ['contacts', payload.contacts],
    ['notes', payload.notes],
    ['photos', payload.photos],
    ['files', payload.files],
    ['alarms', payload.alarms],
    ['calendar_events', payload.calendar_events],
    ['call_logs', payload.call_logs],
    ['sms_threads', payload.sms_threads],
    ['calc_history', payload.calc_history],
    ['chrome_bookmarks', payload.chrome_bookmarks],
    ['chrome_history', payload.chrome_history],
    ['chrome_downloads', payload.chrome_downloads],
  ];
  for (const [store, rows] of pairs) {
    if (Array.isArray(rows)) {
      await clearStore(store);
      for (const row of rows) {
        if (row && typeof row.id === 'string') {
          await putRecord(store, row);
        }
      }
    }
  }
}

export async function getStorageBreakdown(): Promise<{
  quotaBytes: number | null;
  usageBytes: number | null;
  counts: Record<string, number>;
}> {
  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota ?? null;
      usageBytes = est.usage ?? null;
    } catch {
      // ignore
    }
  }
  const counts: Record<string, number> = {};
  for (const store of ALL_STORES) {
    if (store === 'kv_prefs') continue;
    const rows = await getAllRecords(store);
    counts[store] = rows.length;
  }
  return { quotaBytes, usageBytes, counts };
}
