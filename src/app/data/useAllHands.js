import { useEffect, useState } from 'react'
import { loadUserHands } from './allHands'

// -> { hands: [{ sessionId, session, hand }], loadedSessions, totalSessions, done, error }
// Streams in as batches finish; safe to render partial results.
// opts.ownedOnly defaults to true (analysis pages); false adds participated sessions.
export function useAllHands(uid, tier, { ownedOnly = true, enabled = true } = {}) {
  const [state, setState] = useState({ hands: [], loadedSessions: 0, totalSessions: 0, done: false, error: null })
  useEffect(() => {
    let cancelled = false
    if (!enabled) return undefined
    setState({ hands: [], loadedSessions: 0, totalSessions: 0, done: false, error: null })
    loadUserHands({
      uid, tier, ownedOnly, isCancelled: () => cancelled,
      onProgress: (p) => !cancelled && setState({ ...p, error: null }),
    }).catch((error) => !cancelled && setState((s) => ({ ...s, error })))
    return () => { cancelled = true }
  }, [uid, tier, ownedOnly, enabled])
  return state
}
