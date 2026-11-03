// Minimal promise wrapper over raw IndexedDB (no dependency). Every call
// rejects when IndexedDB is unavailable; callers treat the cache as best-effort.
const DB = 'ft_player_dashboard'
const STORE = 'session_hands'
let dbPromise = null

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('no-idb')); return }
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    }).catch((e) => { dbPromise = null; throw e })
  }
  return dbPromise
}

function run(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = fn(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(req && req.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
}

export const idbGet = (key) => run('readonly', (s) => s.get(key))
export const idbPut = (key, value) => run('readwrite', (s) => s.put(value, key))
export const idbDelete = (key) => run('readwrite', (s) => s.delete(key))
export const idbClear = () => run('readwrite', (s) => s.clear())
