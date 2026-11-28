// Autosave: debounced writes of the serialized project to a key-value store (IndexedDB in the browser).
import { parseFile, serialize, type WbsFile } from '../formats/file.js';
import type { Tree } from '../../model/tree.js';

export interface Store { get(key: string): Promise<unknown>; put(key: string, value: unknown): Promise<unknown> }
interface SavedRecord { savedAt: string; project: WbsFile }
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

// a corrupt record must never block starting fresh
function revive(rec: SavedRecord): { tree: Tree; savedAt: Date } | null {
  try {
    return { tree: parseFile(rec.project), savedAt: new Date(rec.savedAt) };
  }
  catch {
    return null;
  }
}

class Autosave {
  private readonly backup: Backup | undefined;
  private readonly delay: number;
  private readonly onSaved: (at: Date) => void;
  private readonly onError: (e: unknown) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: Tree | null = null;

  constructor(private readonly store: Store,
    { delay = 1000, onSaved = () => {}, onError = () => {}, backup }: AutosaveOptions) {
    this.backup = backup ?? defaultBackup();
    this.delay = delay;
    this.onSaved = onSaved;
    this.onError = onError;
  }

  readonly flush = async (): Promise<void> => {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = null;
    if (!this.pending) {
      return;
    }
    const tree = this.pending;
    this.pending = null;
    try {
      const savedAt = new Date();
      await this.store.put(KEY, { savedAt: savedAt.toISOString(), project: serialize(tree) });
      this.onSaved(savedAt);
    }
    catch (e) {
      this.onError(e);
    }
  };

  // On pagehide an IndexedDB write may not finish, so the unsaved state is also parked synchronously and picked up on
  // the next start
  parkSync(): void {
    if (!this.pending) {
      return;
    }
    try {
      this.backup?.setItem(PENDING,
        JSON.stringify({ savedAt: new Date().toISOString(), project: serialize(this.pending) }));
    }
    catch { /* storage full or blocked */ }
  }

  schedule(tree: Tree): void {
    this.pending = tree;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => void this.flush(), this.delay);
  }

  async restore(): Promise<{ tree: Tree; savedAt: Date } | null> {
    const stored = (await this.store.get(KEY).catch(() => null)) as SavedRecord | null | undefined;
    const rec = this.newerOfParked(stored);
    return rec ? revive(rec) : null;
  }

  // the copy parked on the way out, when it is at least as new as the stored one; it is used once
  private newerOfParked(stored: SavedRecord | null | undefined): SavedRecord | null | undefined {
    try {
      const parked = JSON.parse(this.backup?.getItem(PENDING) ?? 'null') as SavedRecord | null;
      this.backup?.removeItem(PENDING);
      if (parked && (!stored || parked.savedAt >= stored.savedAt)) {
        return parked;
      }
    }
    catch { /* an unreadable parked copy is dropped */ }
    return stored;
  }
}

export const createAutosave = (store: Store, options: AutosaveOptions = {}): Autosave => new Autosave(store, options);
