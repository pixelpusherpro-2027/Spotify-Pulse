import type { SpotifyApiSnapshot } from '../analytics/types';

const DB_NAME = 'cadence_audit_db';
const DB_VERSION = 1;
const STORE_NAME = 'spotify_library_cache';
const CACHE_KEY = 'latest_snapshot';

export interface CachedSpotifyLibrary {
  snapshot: SpotifyApiSnapshot;
  lastSyncedAt: string;
  clientId: string;
  userId: string;
}

function openLibraryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Saves the full synced Spotify library snapshot and lastSyncedAt timestamp to IndexedDB.
 */
export async function saveCachedSpotifyLibrary(record: CachedSpotifyLibrary): Promise<boolean> {
  const db = await openLibraryDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record, CACHE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

/**
 * Loads the cached full Spotify library snapshot from IndexedDB for instant reload restoration.
 */
export async function loadCachedSpotifyLibrary(): Promise<CachedSpotifyLibrary | null> {
  const db = await openLibraryDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CACHE_KEY);
      req.onsuccess = () => {
        const result = req.result as CachedSpotifyLibrary | undefined;
        db.close();
        if (result && result.snapshot && typeof result.lastSyncedAt === 'string') {
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/**
 * Clears the cached Spotify library snapshot from IndexedDB (e.g. on Disconnect).
 */
export async function clearCachedSpotifyLibrary(): Promise<void> {
  const db = await openLibraryDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(CACHE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
