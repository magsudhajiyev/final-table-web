import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { watchAuth } from './authApi'
import { resolveAccess, flagMode, flagAllows } from '../access'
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

// status: 'loading' | 'ready'. Result: { flagOpen, allowed, tier, source }.
export function useAccess(user) {
  const [state, setState] = useState({ status: 'loading' })
  const uid = user ? user.uid : null
  useEffect(() => {
    if (!user) { setState({ status: 'loading' }); return undefined }
    let live = true
    setState({ status: 'loading' })
    Promise.all([
      readDoc(['users', user.uid]),
      readDoc(['partner_grants', user.uid]),
      readDoc(['app_config', 'feature_flags']),
    ]).then(([userDoc, grant, flags]) => {
      if (!live) return
      const access = resolveAccess({ user, userDoc, grant })
      setState({
        status: 'ready',
        flags,
        currency: userDoc ? userDoc.currency : null,
        flagOpen: flagAllows(flagMode(flags), user),
        ...access,
      })
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])
  return state
}
