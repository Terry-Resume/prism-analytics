// Tiny IndexedDB key-value store. Datasets can be tens of MB — too big for
// localStorage — so rows live here. Falls back to memory if IndexedDB is
// blocked (private windows, some embedded previews).

const DB = 'prism';
const STORE = 'kv';
const memory = new Map();
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function tx(mode, fn) {
  const db = await open();
  if (!db) return fn(null);
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const req = fn(store);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  });
}

export async function get(key) {
  try {
    const v = await tx('readonly', (s) => (s ? s.get(key) : null));
    return v === undefined || v === null ? memory.get(key) ?? null : v;
  } catch {
    return memory.get(key) ?? null;
  }
}
export async function set(key, value) {
  memory.set(key, value);
  try {
    await tx('readwrite', (s) => s && s.put(value, key));
  } catch {
    /* memory copy still works for this session */
  }
}
export async function del(key) {
  memory.delete(key);
  try {
    await tx('readwrite', (s) => s && s.delete(key));
  } catch {
    /* ignore */
  }
}
