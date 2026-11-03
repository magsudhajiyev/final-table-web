import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { prepareSessions } from './sessionLogic'

const withId = (d) => ({ id: d.id, ...d.data() })

// Read-only. Two queries (owned + participated), merged and filtered in memory.
export async function fetchSessions(uid, cutoff) {
  const col = collection(db, 'poker_sessions')
  const [owned, participated] = await Promise.all([
    getDocs(query(col, where('userId', '==', uid))),
    getDocs(query(col, where('participantIds', 'array-contains', uid))),
  ])
  return prepareSessions(
    { owned: owned.docs.map(withId), participated: participated.docs.map(withId) },
    uid,
    cutoff,
  )
}

export async function fetchSession(sessionId) {
  const snap = await getDoc(doc(db, 'poker_sessions', sessionId))
  return snap.exists() ? withId(snap) : null
}

// session_results for the user (sorted in memory: no composite index needed).
export async function fetchSessionResults(uid) {
  const snap = await getDocs(query(collection(db, 'session_results'), where('userId', '==', uid)))
  return snap.docs.map(withId)
}

export async function fetchUserStats(uid) {
  const snap = await getDoc(doc(db, 'user_stats', uid))
  return snap.exists() ? snap.data() : null
}
