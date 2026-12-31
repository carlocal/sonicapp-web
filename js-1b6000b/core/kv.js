/**
 * Cache chiave → valore con scadenza, in IndexedDB (più spazio di localStorage), con una copia in
 * memoria per le letture ripetute. Se IndexedDB non è disponibile resta solo la memoria.
 */
const DB_NAME = "sonicapp";
const STORE = "cache";
const MAX_MEMORY = 400;

export class KvCache {
  constructor() {
    this.mem = new Map();
    this.dbp = openDb().catch((e) => {
      console.warn("[kv] IndexedDB non disponibile, solo memoria", e);
      return null;
    });
  }

  /** Valore salvato e non scaduto, oppure undefined. */
  async get(key) {
    const m = this.mem.get(key);
    if (m) {
      if (m.exp > Date.now()) return m.val;
      this.mem.delete(key);
    }
    const db = await this.dbp;
    if (!db) return undefined;
    const rec = await req(db.transaction(STORE).objectStore(STORE).get(key)).catch(() => null);
    if (!rec || rec.exp <= Date.now()) return undefined;
    this._remember(key, rec);
    return rec.val;
  }

  /** Salva un valore per ttlMs millisecondi. */
  async set(key, val, ttlMs) {
    const rec = { val, exp: Date.now() + ttlMs };
    this._remember(key, rec);
    const db = await this.dbp;
    if (!db) return;
    await req(db.transaction(STORE, "readwrite").objectStore(STORE).put(rec, key)).catch((e) =>
      console.warn("[kv] scrittura non riuscita", key, e),
    );
  }

  /**
   * Valore dalla cache o, se manca, da `load()` (salvato poi per ttlMs).
   * Richieste uguali contemporanee condividono la stessa attesa.
   */
  async wrap(key, ttlMs, load) {
    const hit = await this.get(key);
    if (hit !== undefined) return hit;
    this.inflight = this.inflight || new Map();
    if (this.inflight.has(key)) return this.inflight.get(key);
    const p = (async () => {
      try {
        const val = await load();
        if (val !== undefined) await this.set(key, val, ttlMs);
        return val;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }

  /** Toglie una voce (per forzare il ricaricamento). */
  async delete(key) {
    this.mem.delete(key);
    const db = await this.dbp;
    if (db) await req(db.transaction(STORE, "readwrite").objectStore(STORE).delete(key)).catch(() => {});
  }

  /** Cancella tutta la cache (non la libreria). */
  async clear() {
    this.mem.clear();
    const db = await this.dbp;
    if (db) await req(db.transaction(STORE, "readwrite").objectStore(STORE).clear());
  }

  _remember(key, rec) {
    if (this.mem.size >= MAX_MEMORY) this.mem.delete(this.mem.keys().next().value);
    this.mem.set(key, rec);
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const DAY = 24 * 3600 * 1000;
export const HOUR = 3600 * 1000;
