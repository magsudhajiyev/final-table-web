import { collection, getDocs } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { cached } from './useAsync'
import { fetchSessions } from './sessions'
import { historyCutoff } from '../access'
import { idbGet, idbPut, idbClear } from './idb'
import { loadAllHands, storeKey } from './allHandsLogic'

// JSON round-trip so cached and fresh hands have the same plain shape
// (Firestore Timestamps become {seconds, nanoseconds}).
async function fetchRawHands(sessionId) {
  const snap = await getDocs(collection(db, 'poker_sessions', sessionId, 'poker_hands'))
  return JSON.parse(JSON.stringify(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
}

// Loads hands for every accessible session (tier cutoff applied), newest
// session first, 5 sessions at a time, with IndexedDB caching.
// onProgress({ loadedSessions, totalSessions, hands, done }).
// ownedOnly (default true, for analysis) matches the app's Leak Detector, which
// reads only sessions the user owns; pass false to include participated ones.
export async function loadUserHands({ uid, tier, ownedOnly = true, onProgress, isCancelled }) {
  const all = await cached(`sessions:${uid}:${tier}`, () => fetchSessions(uid, historyCutoff(tier)))
  const sessions = ownedOnly ? all.filter((s) => s.userId === uid) : all
  const io = {
    getCached: (sid) => idbGet(storeKey(uid, sid)),
    putCached: (sid, entry) => idbPut(storeKey(uid, sid), entry),
    fetchHands: fetchRawHands,
  }
  return loadAllHands({ sessions, io, onProgress, batchSize: 5, isCancelled })
}

export const clearHandsCache = () => idbClear().catch(() => {})
