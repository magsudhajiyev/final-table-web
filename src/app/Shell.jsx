import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { LayoutDashboard, ListOrdered, BarChart3, Search, Grid3x3, Download, LogOut, Spade } from 'lucide-react'
import { Link } from './router'
import { useAppT } from './strings'
import { PillLabel } from './ui'
import { signOutUser } from './auth/authApi'

const ITEMS = [
  { key: 'overview', icon: LayoutDashboard, to: '/app', label: 'app.nav.overview', routes: ['overview'] },
  { key: 'sessions', icon: ListOrdered, to: '/app/sessions', label: 'app.nav.sessions', routes: ['sessions', 'session', 'hand'] },
  { key: 'stats', icon: BarChart3, to: '/app/stats', label: 'app.nav.stats', routes: ['stats'] },
  { key: 'leaks', icon: Search, to: '/app/leaks', label: 'app.nav.leaks', routes: ['leaks'] },
  { key: 'range', icon: Grid3x3, to: '/app/range', label: 'app.nav.range', routes: ['range'] },
  { key: 'export', icon: Download, to: '/app/export', label: 'app.nav.export', routes: ['export'] },
]

// Keeps the active item centred in the scrollable nav row and tracks edge fades.
function useNavScroll(activeName) {
  const ref = useRef(null)
  const [edge, setEdge] = useState({ l: false, r: false })
  const measure = () => {
    const el = ref.current
    if (el) setEdge({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
  }
  useEffect(() => {
    const el = ref.current
    const active = el && el.querySelector('.fa-on')
    if (active) {
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      el.scrollTo({ left: active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' })
    }
    measure()
  }, [activeName])
  useEffect(() => {
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  return { ref, edge, measure }
}

export default function Shell({ route, user, tier, children }) {
  const t = useAppT()
  const { ref, edge, measure } = useNavScroll(route.name)
  const name = (user && (user.displayName || (user.email || '').split('@')[0])) || ''
  return (
    <div className="fa-shell">
      <nav className="fa-nav" aria-label={t('app.nav.label')}>
        <Link to="/app" className="fa-brand">
          <span className="fa-brand-mark" aria-hidden="true"><Spade size={16} strokeWidth={2.4} /></span>
          <span className="fa-brand-name">{t('app.brand')}</span>
        </Link>
        <div ref={ref} onScroll={measure} className={`fa-nav-links${edge.l ? ' fa-fade-l' : ''}${edge.r ? ' fa-fade-r' : ''}`}>
          {ITEMS.map((i) => {
            const on = i.routes.includes(route.name)
            const Icon = i.icon
            return (
              <Link key={i.key} to={i.to} className={`fa-nav-item${on ? ' fa-on' : ''}${i.soon ? ' fa-soon' : ''}`} aria-current={on ? 'page' : undefined}>
                {on && <motion.span layoutId="fa-nav-pill" className="fa-nav-pill" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
                <Icon className="fa-nav-icon" size={18} strokeWidth={2} aria-hidden="true" />
                <span className="fa-nav-label">{t(i.label)}{i.soon ? ` · ${t('app.nav.soon')}` : ''}</span>
              </Link>
            )
          })}
        </div>
        <div className="fa-nav-user">
          <span className="fa-avatar" aria-hidden="true">{(name[0] || '?').toUpperCase()}</span>
          <span className="fa-user-meta">
            <span className="fa-user-name">{name}</span>
            <PillLabel tone="tier">{tier}</PillLabel>
          </span>
          <button className="fa-icon-btn" onClick={signOutUser} aria-label={t('app.nav.signOut')} title={t('app.nav.signOut')}>
            <LogOut size={17} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </nav>
      <main className="fa-main">{children}</main>
    </div>
  )
}
