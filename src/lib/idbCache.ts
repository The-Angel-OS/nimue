/**
 * idbCache — zero-dependency IndexedDB key-value store for the payload cache.
 *
 * localStorage capped the old cache at ~5MB per origin and FAILED SILENTLY on
 * quota — the Holy Bible (~5MB of JSON in one works-ops/get response) never
 * fit, so the Library re-downloaded it on every open and never worked offline.
 * IndexedDB holds hundreds of MB, so a Work downloads ONCE and then reads
 * instantly, Audible-style.
 *
 * API is a plain async get/set/del on one object store. Every call fails soft
 * (resolves null / false) — a webview with IndexedDB disabled just behaves
 * like the cache is cold. Reads fall back to the legacy localStorage entry so
 * caches written before this upgrade keep working.
 */

const DB_NAME = 'nimue-cache'
const STORE = 'kv'

let _db: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (_db) return _db
  _db = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return _db
}

export async function idbGet<T = unknown>(key: string): Promise<T | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(key)
      req.onsuccess = () => resolve((req.result as T) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function idbSet(key: string, value: unknown): Promise<boolean> {
  const db = await openDb()
  if (!db) return false
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(value, key)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
      tx.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

export async function idbDel(key: string): Promise<void> {
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}
