// Autosave: debounced writes of the serialized project to a key-value store (IndexedDB in the browser).
import { parseFile, serialize } from './file.js';

const KEY = 'current';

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

export function createAutosave(store, { delay = 1000, onSaved = () => {}, onError = () => {} } = {}) {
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
    schedule(tree) {
      pending = tree;
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    flush,
    async restore() {
      const rec = await store.get(KEY);
      if (!rec) return null;
      try {
        return { tree: parseFile(rec.project), savedAt: new Date(rec.savedAt) };
      } catch {
        return null; // a corrupt record must never block starting fresh
      }
    },
  };
}
