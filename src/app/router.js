// Tiny pushState router for /app/*.
import { useEffect, useState, createElement } from 'react'

const ROUTES = [
  { name: 'overview', re: /^\/app\/?$/ },
  { name: 'sessions', re: /^\/app\/sessions\/?$/ },
  { name: 'session', re: /^\/app\/sessions\/([^/]+)\/?$/, keys: ['id'] },
  { name: 'hand', re: /^\/app\/hands\/([^/]+)\/(\d+)\/?$/, keys: ['sessionId', 'handNumber'] },
  { name: 'stats', re: /^\/app\/stats\/?$/ },
  { name: 'leaks', re: /^\/app\/leaks\/?$/ },
  { name: 'range', re: /^\/app\/range\/?$/ },
  { name: 'export', re: /^\/app\/export\/?$/ },
]

export function matchRoute(path) {
  for (const r of ROUTES) {
    const m = r.re.exec(path)
    if (m) {
      const params = {}
      ;(r.keys || []).forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]) })
      return { name: r.name, params }
    }
  }
  return { name: 'notfound', params: {} }
}

export function navigate(path, { replace = false } = {}) {
  window.history[replace ? 'replaceState' : 'pushState']({}, '', path)
  window.dispatchEvent(new Event('fa-navigate'))
  window.scrollTo(0, 0)
}

export function usePath() {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const on = () => setPath(window.location.pathname)
    window.addEventListener('popstate', on)
    window.addEventListener('fa-navigate', on)
    return () => { window.removeEventListener('popstate', on); window.removeEventListener('fa-navigate', on) }
  }, [])
  return path
}

export function Link({ to, children, ...rest }) {
  const onClick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navigate(to)
  }
  return createElement('a', { href: to, onClick, ...rest }, children)
}
