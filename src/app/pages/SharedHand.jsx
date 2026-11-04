import { useEffect, useMemo, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { MotionConfig } from 'framer-motion'
import { onAuthStateChanged } from 'firebase/auth'
import { db, auth } from '../../lib/firebase'
import { initAnalytics, syncIdentity, capture } from '../analytics'
import '../theme/tokens.css'
import '../theme/app.css'
import '../theme/motion.css'
import '../theme/pages.css'
import '../theme/shared.css'
import { useAppT } from '../strings'
import { GlassyCard, PillLabel, EmptyState } from '../ui'
import { sharedToHand, winnerLabel } from '../sharedHand'
import { heroResult } from '../data/handLogic'
import { formatStakes, formatAmount } from '../format'
import { ReplayBody } from './HandReplay'
import StoreBadges from './StoreBadges'

function Header({ t }) {
  return (
    <header className="fa-sh-top">
      <a href="/" className="fa-sh-brand" aria-label="Final Table">
        <img src="/app-assets/logo.png" alt="" width="32" height="32" />
        <b>Final Table</b>
      </a>
      <a href="#get-app" className="fa-btn small" onClick={() => capture('shared_hand_get_app_clicked', { store: 'cta' })}>{t('app.shared.getApp')}</a>
    </header>
  )
}

export default function SharedHand({ shareId }) {
  const t = useAppT()
  const [state, setState] = useState({ loading: true, data: null })
  // Anonymous visitors are allowed; identify only if a real signed-in user is already present.
  useEffect(() => {
    initAnalytics({ surface: 'shared_hand' })
    capture('shared_hand_viewed')
    try { return onAuthStateChanged(auth, (u) => { if (u && !u.isAnonymous) syncIdentity(u) }) } catch { return undefined }
  }, [])
  useEffect(() => {
    document.body.classList.add('fa-body')
    return () => document.body.classList.remove('fa-body')
  }, [])
  useEffect(() => {
    let live = true
    getDoc(doc(db, 'shared_hands', shareId))
      .then((snap) => {
        if (!live) return
        if (!snap.exists()) return setState({ loading: false, data: null })
        const d = snap.data()
        document.title = `Hand #${d.handNumber} - ${d.result || ''} - Final Table`
        setState({ loading: false, data: d })
      })
      .catch(() => live && setState({ loading: false, data: null }))
    return () => { live = false }
  }, [shareId])

  const raw = state.data
  const hand = useMemo(() => (raw ? sharedToHand(raw) : null), [raw])
  const isCash = !!raw && raw.gameType === 'cash'
  const result = hand ? heroResult(hand) : 'Lost'
  const winner = hand ? winnerLabel(hand) : null
  return (
    <MotionConfig reducedMotion="user">
      <div className="fa-root fa-shared">
        <div className="fa-sh-wrap">
          <Header t={t} />
          {state.loading && <p className="fa-muted fa-sh-center">{t('app.shared.loading')}</p>}
          {!state.loading && !hand && <EmptyState title={t('app.shared.notFound')} body={t('app.shared.notFoundBody')} />}
          {hand && (
            <>
              <div className="fa-sh-title">
                <div>
                  <h1 className="fa-title">{t('app.replay.title', { n: hand.handNumber || '?' })}</h1>
                  <p className="fa-muted">{[raw.sessionName, hand.heroPositionName && t('app.shared.position', { p: hand.heroPositionName })].filter(Boolean).join(' · ')}</p>
                </div>
                <PillLabel tone={result.toLowerCase()}>{t(`app.hand.${result.toLowerCase()}`)}</PillLabel>
              </div>
              <GlassyCard className="fa-sh-stats">
                <div><span className="fa-num">{formatAmount(hand.potAmount, isCash)}</span><small>{t('app.shared.pot')}</small></div>
                <div><span className="fa-num">{formatStakes(hand.smallBlind, hand.bigBlind, isCash)}</span><small>{t('app.shared.blinds')}</small></div>
                {winner && <div><span className="fa-num fa-sh-winner">{winner}</span><small>{t('app.shared.winner')}</small></div>}
              </GlassyCard>
              {hand.hideHoleCards && <p className="fa-muted fa-sh-note">{t('app.shared.hidden')}</p>}
              <ReplayBody hand={hand} tier="free" session={{ isCash }} />
            </>
          )}
          <section className="fa-sh-cta" id="get-app">
            <p>{t('app.shared.tagline')}</p>
            <StoreBadges onStore={(store) => capture('shared_hand_get_app_clicked', { store })} />
          </section>
        </div>
      </div>
    </MotionConfig>
  )
}
