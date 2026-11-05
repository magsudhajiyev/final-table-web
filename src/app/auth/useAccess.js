import { useCallback, useEffect, useRef, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { watchAuth } from './authApi'
import { resolveAccess } from '../access'
import { fetchSyncedTier, mergeAccess, recheckResult } from '../data/planCheck'
import { syncIdentity } from '../analytics'

export function useAuthUser() {
  const [state, setState] = useState({ user: null, loading: true })
  useEffect(() => watchAuth((user) => { syncIdentity(user); setState({ user, loading: false }) }), [])
  return state
}

async function readDoc(path) {
  try {
    const snap = await getDoc(doc(db, ...path))
    return snap.exists() ? snap.data() : null
  } catch { return null } // permission-denied etc. -> treated as absent
}

// Local rules first (subscription mirror, partner grant, super admin); only
// when those say "no" is the plan re-read from RevenueCat via the Cloud Function.
async function checkPlan(user, local) {
  if (local.allowed || user.isAnonymous) return mergeAccess(local, null)
  return mergeAccess(local, await fetchSyncedTier(() => user.getIdToken()))
}

// status: 'loading' | 'ready'. Result: { allowed, tier, source, checkFailed, flags, currency, recheck }.
// recheck() re-runs the plan check without leaving the plans screen and resolves
// to 'subscribed' | 'still_free' | 'failed'.
export function useAccess(user) {
  const [state, setState] = useState({ status: 'loading' })
  const localRef = useRef(null)
  const uid = user ? user.uid : null
  useEffect(() => {
    if (!user) { setState({ status: 'loading' }); return undefined }
    let live = true
    setState({ status: 'loading' })
    Promise.all([
      readDoc(['users', user.uid]),
      readDoc(['partner_grants', user.uid]),
      readDoc(['app_config', 'feature_flags']),
    ]).then(async ([userDoc, grant, flags]) => {
      const local = resolveAccess({ user, userDoc, grant })
      localRef.current = local
      const merged = await checkPlan(user, local)
      if (!live) return
      setState({ status: 'ready', flags, currency: userDoc ? userDoc.currency : null, ...merged })
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])

  const recheck = useCallback(async () => {
    if (!user || !localRef.current) return 'failed'
    const merged = await checkPlan(user, localRef.current)
    setState((s) => ({ ...s, ...merged }))
    return recheckResult(merged)
  }, [user])

  return { ...state, recheck }
}
