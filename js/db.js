// Local storage: analyses live in IndexedDB on the device; settings in localStorage. Nothing is uploaded.
const DB = 'analyse-muscu', VER = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('analyses')) {
        const s = db.createObjectStore('analyses', { keyPath: 'id' });
        s.createIndex('createdAt', 'createdAt');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction('analyses', mode);
    const store = t.objectStore('analyses');
    let out;
    Promise.resolve(fn(store)).then((r) => { out = r; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction annulée'));
  });
}
const req2p = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const store = {
  put: (rec) => tx('readwrite', (s) => req2p(s.put(rec))),
  get: (id) => tx('readonly', (s) => req2p(s.get(id))),
  del: (id) => tx('readwrite', (s) => req2p(s.delete(id))),
  clear: () => tx('readwrite', (s) => req2p(s.clear())),
  /** Light list for history screens (no landmarks, no video). */
  async list() {
    const all = await tx('readonly', (s) => req2p(s.getAll()));
    return all.map(({ pose, video, keyframes, rawFrames, ...rest }) => ({ ...rest, hasVideo: !!video }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
};

const DEFAULTS = { coach: '', unit: 'kg', precision: 'full', keepVideo: true, panel: 'auto', privacyAck: false, maxFps: 30, theme: 'dark' };
export const settings = {
  get() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('am-settings') || '{}') }; } catch { return { ...DEFAULTS }; } },
  set(patch) { const v = { ...settings.get(), ...patch }; localStorage.setItem('am-settings', JSON.stringify(v)); return v; },
};

export async function storageInfo() {
  if (!navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: e.usage || 0, quota: e.quota || 0, persisted };
}
