import { collection, getDocs } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { prepareHands } from './handLogic'

export async function fetchHands(sessionId) {
  const snap = await getDocs(collection(db, 'poker_sessions', sessionId, 'poker_hands'))
  const raw = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  const visible = prepareHands(raw)
  // Unfiltered docs ride along (already loaded, no extra read) for the chart tooltip.
  visible.all = raw
  return visible
}
