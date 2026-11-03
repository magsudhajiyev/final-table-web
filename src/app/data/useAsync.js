import { useEffect, useState } from 'react'

const cache = new Map()

// Memoised per-key loader so navigating between pages does not refetch.
export function cached(key, loader) {
  if (!cache.has(key)) {
    const p = loader().catch((e) => { cache.delete(key); throw e })
    cache.set(key, p)
  }
  return cache.get(key)
}
export function clearCache() { cache.clear() }

export function useAsync(loader, deps) {
  const [state, setState] = useState({ loading: true, error: null, data: null })
  useEffect(() => {
    let live = true
    setState({ loading: true, error: null, data: null })
    loader().then(
      (data) => live && setState({ loading: false, error: null, data }),
      (error) => live && setState({ loading: false, error, data: null }),
    )
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return state
}
