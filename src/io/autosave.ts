// Autosave: debounced writes of the serialized project to a key-value store (IndexedDB in the browser).
import { parseFile, serialize, type WbsFile } from './file.js';
import type { Tree } from '../model/tree.js';

export interface Store { get(key: string): Promise<unknown>; put(key: string, value: unknown): Promise<unknown> }
interface Record_ { savedAt: string; project: WbsFile }
interface Backup { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export interface AutosaveOptions {
  delay?: number;
  onSaved?: (at: Date) => void;
  onError?: (e: unknown) => void;
  backup?: Backup | undefined;
}

const KEY = 'current';
const PENDING = 'wbs-builder-pending';

export function idbStore(dbName = 'wbs-builder', storeName = 'projects'): Store {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(storeName);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open the database'));
    });
  const run = async (mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<unknown> => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const req = fn(db.transaction(storeName, mode).objectStore(storeName));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('The database request failed'));
    });
  };
  return {
    get: (key: string) => run('readonly', (s) => s.get(key)),
    put: (key: string, value: unknown) => run('readwrite', (s) => s.put(value, key)),
  };
}

export function memoryStore(): Store {
  const m = new Map<string, unknown>();
  return {
    get: (k) => Promise.resolve(m.get(k)),
    put: (k, v) => {
      m.set(k, v);
      return Promise.resolve();
    },
  };
}

// localStorage can be missing (no DOM) or blocked, so the default backup may be undefined
const defaultBackup = (): Backup | undefined => globalThis.localStorage;

export function createAutosave(store: Store,
  { delay = 1000, onSaved = () => {}, onError = () => {}, backup: backupOption }: AutosaveOptions = {}) {
  const backup = backupOption ?? defaultBackup();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: Tree | null = null;

  async function flush() {
    if (timer) {
      clearTimeout(timer);
    }
    timer = null;
    if (!pending) {
      return;
    }
    const tree = pending;
    pending = null;
    try {
      const savedAt = new Date();
      await store.put(KEY, { savedAt: savedAt.toISOString(), project: serialize(tree) });
      onSaved(savedAt);
    }
    catch (e) {
      onError(e);
    }
  }

  return {
    // On pagehide an IndexedDB write may not finish, so the unsaved state is also parked synchronously and picked up on
    // the next start
    parkSync() {
      if (!pending) {
        return;
      }
      try {
        backup?.setItem(PENDING,
          JSON.stringify({ savedAt: new Date().toISOString(),
            project: serialize(pending) }));
      }
      catch { /* storage full or blocked */ }
    },
    schedule(tree: Tree) {
      pending = tree;
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => void flush(), delay);
    },
    flush,
    async restore(): Promise<{ tree: Tree; savedAt: Date } | null> {
      let rec = (await store.get(KEY).catch(() => null)) as Record_ | null | undefined;
      try {
        const parked = JSON.parse(backup?.getItem(PENDING) ?? 'null') as Record_ | null;
        backup?.removeItem(PENDING);
        if (parked && (!rec || parked.savedAt >= rec.savedAt)) {
          rec = parked;
        }
      }
      catch { /* an unreadable parked copy is dropped */ }
      if (!rec) {
        return null;
      }
      try {
        return { tree: parseFile(rec.project), savedAt: new Date(rec.savedAt) };
      }
      catch {
        return null; // a corrupt record must never block starting fresh
      }
    },
  };
}
