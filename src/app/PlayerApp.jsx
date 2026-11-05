import { useEffect, useRef } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { pageVariants } from './motion'
import './theme/tokens.css'
import './theme/app.css'
import './theme/motion.css'
import './theme/pages.css'
import { usePath, matchRoute } from './router'
import { useAppT } from './strings'
import { useAuthUser, useAccess } from './auth/useAccess'
import { SignInScreen, LoadingScreen } from './auth/AuthScreens'
import PlansScreen from './auth/PlansScreen'
import Shell from './Shell'
import Overview from './pages/Overview'
import Sessions from './pages/Sessions'
import SessionDetail from './pages/SessionDetail'
import HandReplay from './pages/HandReplay'
import Stats from './pages/Stats'
import Leaks from './pages/Leaks'
import Range from './pages/Range'
import Export from './pages/Export'
import { flagMode, flagAllows } from './access'
import { useCurrency, setCurrencyCode, resolveCurrencyCode } from './currency'
import { EmptyState } from './ui'
import { initAnalytics, capture, pageview, setPersonProps } from './analytics'

// Route -> id-free path for $pageview (session / hand ids are not sent).
const ROUTE_PATHS = { overview: '/app', sessions: '/app/sessions', session: '/app/sessions/:id', hand: '/app/hands/:sessionId/:n', stats: '/app/stats', leaks: '/app/leaks', range: '/app/range', export: '/app/export' }

function Page({ route, user, tier, flags }) {
  const t = useAppT()
  switch (route.name) {
    case 'overview': return <Overview user={user} tier={tier} />
    case 'sessions': return <Sessions user={user} tier={tier} />
    case 'session': return <SessionDetail user={user} tier={tier} id={route.params.id} />
    case 'hand': return <HandReplay user={user} tier={tier} sessionId={route.params.sessionId} handNumber={route.params.handNumber} />
    case 'stats': return <Stats user={user} tier={tier} />
    case 'leaks': return <Leaks user={user} tier={tier} flagOpen={flagAllows(flagMode(flags, 'leak_detector'), user)} />
    case 'range': return <Range user={user} tier={tier} />
    case 'export': return <Export user={user} tier={tier} />
    default: return <EmptyState title={t('app.notFound')} />
  }
}

export default function PlayerApp() {
  const t = useAppT()
  const path = usePath()
  const { user, loading } = useAuthUser()
  const access = useAccess(user)
  const currency = useCurrency()
  const docCurrency = access.status === 'ready' ? access.currency : undefined

  useEffect(() => {
    if (docCurrency === undefined) return
    setCurrencyCode(resolveCurrencyCode(docCurrency))
  }, [docCurrency])

  useEffect(() => { initAnalytics({ surface: 'dashboard' }) }, [])

  useEffect(() => {
    document.body.classList.add('fa-body')
    document.title = t('app.docTitle')
    return () => document.body.classList.remove('fa-body')
  }, [t])

  let stage, body
  if (loading || (user && access.status === 'loading')) { stage = 'loading'; body = <LoadingScreen /> }
  else if (!user) { stage = 'signin'; body = <SignInScreen /> }
  else if (!access.allowed) {
    stage = 'plans'
    const onRecheck = async () => {
      const result = await access.recheck()
      capture('web_plans_recheck', { result })
      return result
    }
    body = <PlansScreen user={user} checkFailed={access.checkFailed} onRecheck={onRecheck} />
  }
  else {
    stage = 'shell'
    const route = matchRoute(path)
    body = (
      <Shell key={currency.code} route={route} user={user} tier={access.tier}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={path} variants={pageVariants} initial="initial" animate="animate" exit="exit">
            <Page route={route} user={user} tier={access.tier} flags={access.flags} />
          </motion.div>
        </AnimatePresence>
      </Shell>
    )
  }
  const openedRef = useRef(false)
  const deniedRef = useRef(null)
  const ready = !!user && access.status === 'ready'
  const tierNow = ready ? access.tier : undefined
  const reason = stage === 'plans' ? 'no_tier' : null
  useEffect(() => {
    if (!ready || openedRef.current) return
    openedRef.current = true
    capture('web_dashboard_opened', { tier: tierNow || 'free', access_granted: !!access.allowed })
    setPersonProps({ tier: tierNow || 'free', ...(docCurrency ? { currency: docCurrency } : {}) })
  }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && docCurrency) setPersonProps({ currency: docCurrency }) }, [ready, docCurrency])
  useEffect(() => {
    if (stage === 'plans') capture('web_plans_viewed', { check_failed: !!access.checkFailed })
  }, [stage]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!reason || deniedRef.current === reason) return
    deniedRef.current = reason
    capture('web_access_denied', { reason, tier: tierNow || 'free' })
  }, [reason]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (stage !== 'shell') return
    pageview(ROUTE_PATHS[matchRoute(path).name] || '/app/notfound')
  }, [stage, path])

  // Stage swap (sign-in -> dashboard etc.) is a plain cross-fade.
  return (
    <MotionConfig reducedMotion="user">
      <div className="fa-root">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={stage} className="fa-stage" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.2 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
            {body}
          </motion.div>
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
