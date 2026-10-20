// Autosave: debounced writes of the serialized project to a key-value store (IndexedDB in the browser).
import { parseFile, serialize } from './file.js';

const KEY = 'current';
const PENDING = 'wbs-builder-pending';

export function idbStore(dbName = 'wbs-builder', storeName = 'projects') {
  const open = () =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(storeName);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const req = fn(db.transaction(storeName, mode).objectStore(storeName));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  };
  return {
    get: (key) => run('readonly', (s) => s.get(key)),
    put: (key, value) => run('readwrite', (s) => s.put(value, key)),
  };
}

export function memoryStore() {
  const m = new Map();
  return { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v) };
}

export function createAutosave(store, { delay = 1000, onSaved = () => {}, onError = () => {}, backup = globalThis.localStorage } = {}) {
  let timer = null;
  let pending = null;

  async function flush() {
    clearTimeout(timer);
    timer = null;
    if (!pending) return;
    const tree = pending;
    pending = null;
    try {
      const savedAt = new Date();
      await store.put(KEY, { savedAt: savedAt.toISOString(), project: serialize(tree) });
      onSaved(savedAt);
    } catch (e) {
      onError(e);
    }
  }

  return {
    // On pagehide an IndexedDB write may not finish, so the unsaved state is also parked synchronously and picked up on the next start
    parkSync() {
      if (!pending) return;
      try { backup?.setItem(PENDING, JSON.stringify({ savedAt: new Date().toISOString(), project: serialize(pending) })); } catch { /* storage full or blocked */ }
    },
    schedule(tree) {
      pending = tree;
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    flush,
    async restore() {
      let rec = await store.get(KEY).catch(() => null);
      try {
        const parked = JSON.parse(backup?.getItem(PENDING) ?? 'null');
        backup?.removeItem(PENDING);
        if (parked && (!rec || parked.savedAt >= rec.savedAt)) rec = parked;
      } catch { /* an unreadable parked copy is dropped */ }
      if (!rec) return null;
      try {
        return { tree: parseFile(rec.project), savedAt: new Date(rec.savedAt) };
      } catch {
        return null; // a corrupt record must never block starting fresh
      }
    },
  };
}
