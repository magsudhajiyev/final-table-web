import { cached, useAsync } from './useAsync'
import { fetchSessions, fetchSession, fetchUserStats, fetchSessionResults } from './sessions'
import { fetchHands } from './hands'
import { historyCutoff } from '../access'
import { normalizeSession } from './sessionLogic'

export function useSessions(uid, tier) {
  return useAsync(
    () => cached(`sessions:${uid}:${tier}`, () => fetchSessions(uid, historyCutoff(tier))),
    [uid, tier],
  )
}

export function useUserStats(uid) {
  return useAsync(() => cached(`stats:${uid}`, () => fetchUserStats(uid)), [uid])
}

export function useSessionResults(uid) {
  return useAsync(() => cached(`results:${uid}`, () => fetchSessionResults(uid)), [uid])
}

// One session, only if it is the user's and inside the tier's history window.
export function useSession(uid, tier, id) {
  return useAsync(async () => {
    const list = await cached(`sessions:${uid}:${tier}`, () => fetchSessions(uid, historyCutoff(tier)))
    const hit = list.find((s) => s.id === id)
    if (hit) return hit
    const raw = await fetchSession(id)
    if (!raw) return null
    const mine = raw.userId === uid || (raw.participantIds || []).includes(uid)
    const s = normalizeSession(raw)
    const cutoff = historyCutoff(tier)
    if (!mine || raw.isTutorial || (cutoff && s.start && s.start <= cutoff)) return null
    return s
  }, [uid, tier, id])
}

export function useHands(sessionId) {
  return useAsync(() => cached(`hands:${sessionId}`, () => fetchHands(sessionId)), [sessionId])
}
