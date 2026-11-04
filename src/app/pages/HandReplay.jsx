import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Link, navigate } from '../router'
import { useAppT } from '../strings'
import { GlassyCard, SectionHeader, EmptyState, PillLabel, PrimaryButton, Segmented } from '../ui'
import { useSession, useHands } from '../data/useSessions'
import { buildReplay } from '../data/replay'
import { heroResult, completenessOf, isAnalyzable } from '../data/handLogic'
import { canSeeAiAnalysis } from '../access'
import { Status } from './Common'
import { exportLink } from '../exportModel'
import { bigBlindOf, makeFormatter, loadUnit, saveUnit } from '../bbFormat'
import ReplayTable from './ReplayTable'
import ExportHandButton from './ExportHandButton'
import ReplayLog from './ReplayLog'
import { resolveHandNav } from './handNav'
import { capture, consumeHandVia, markHandVia } from '../analytics'

const STREET_KEYS = { preflop: 'app.street.preflop', flop: 'app.street.flop', turn: 'app.street.turn', river: 'app.street.river', showdown: 'app.street.showdown' }

function AiCard({ analysis }) {
  const t = useAppT()
  const ai = analysis.aiAnalysis && typeof analysis.aiAnalysis === 'object' ? analysis.aiAnalysis : analysis
  const breakdown = analysis.streetBreakdown
  const paras = (s) => String(s || '').split(/\n+/).filter(Boolean)
  return (
    <GlassyCard className="fa-ai">
      {paras(ai.reasoning).map((p, i) => <p key={i}>{p}</p>)}
      {ai.learningPoint && <p><b>{t('app.ai.learning')}:</b> {ai.learningPoint}</p>}
      {breakdown && Object.keys(STREET_KEYS).filter((k) => breakdown[k]).map((k) => (
        <div key={k} className="fa-grade"><b>{breakdown[k].grade || '-'}</b><span><i>{t(STREET_KEYS[k])}</i> {breakdown[k].analysis}</span></div>
      ))}
      {analysis.exploitativeTip && <p><b>{t('app.ai.exploit')}:</b> {analysis.exploitativeTip}</p>}
    </GlassyCard>
  )
}

function stepText(t, step, replay, fmt) {
  if (step.kind === 'deal') return t('app.replay.deal')
  if (step.kind === 'result') return t('app.replay.result')
  const seat = replay.seats.find((s) => s.seat === step.seat)
  const amt = step.put > 0 ? ` ${fmt(step.put)}` : ''
  const who = seat ? (seat.isHero ? t('app.replay.hero') : seat.name) : `P${step.seat}`
  return `${who} · ${t(`app.action.${step.action}`)}${amt}`
}

const STEP_MS = 900

function useReplayControls(total) {
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [hovered, setHovered] = useState(false) // mouse over the table suspends autoplay
  const next = useCallback(() => setI((v) => Math.min(total - 1, v + 1)), [total])
  const prev = useCallback(() => setI((v) => Math.max(0, v - 1)), [])
  useEffect(() => {
    const on = (e) => {
      if (e.target && /input|textarea/i.test(e.target.tagName)) return
      if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
      else if (e.key !== 'Escape') return
      setPlaying(false) // arrows / Escape pause autoplay
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [next, prev])
  useEffect(() => {
    if (!playing || hovered) return undefined
    if (i >= total - 1) { setPlaying(false); return undefined }
    const id = setTimeout(next, STEP_MS)
    return () => clearTimeout(id)
  }, [playing, hovered, i, total, next])
  return { i, setI, playing, setPlaying, next, prev, setHovered }
}

export function ReplayBody({ hand, tier, session }) {
  const t = useAppT()
  const replay = useMemo(() => buildReplay(hand), [hand])
  const ctl = useReplayControls(replay.steps.length)
  const step = replay.steps[ctl.i]
  const isCash = session.isCash
  const showAi = hand.aiAnalysis && canSeeAiAnalysis(tier) && isAnalyzable(completenessOf(hand))
  const result = heroResult(hand)
  const bb = bigBlindOf(hand)
  const [unit, setUnit] = useState(loadUnit)
  const eff = bb > 0 ? unit : 'chips'
  const fmt = useMemo(() => makeFormatter(eff, bb, isCash), [eff, bb, isCash])
  const pickUnit = (u) => { setUnit(u); saveUnit(u); capture('web_bb_mode_toggled', { unit: u }) }
  return (
    <>
      <div className="fa-replay">
        <div>
          <div onPointerEnter={(e) => { if (e.pointerType === 'mouse') ctl.setHovered(true) }} onPointerLeave={() => ctl.setHovered(false)}>
            <ReplayTable replay={replay} step={step} hand={hand} isCash={isCash} index={ctl.i} fmt={fmt} />
          </div>
          <div className="fa-step-info" aria-live="polite">
            <PillLabel>{t(STREET_KEYS[step.street] || 'app.street.preflop')}</PillLabel>{' '}
            {stepText(t, step, replay, fmt)}
          </div>
          <div className="fa-controls">
            <PrimaryButton small variant="ghost" onClick={() => ctl.setI(0)} disabled={ctl.i === 0}>{t('app.replay.start')}</PrimaryButton>
            <PrimaryButton small variant="ghost" onClick={ctl.prev} disabled={ctl.i === 0} aria-label={t('app.replay.prev')}>←</PrimaryButton>
            <PrimaryButton small onClick={() => { if (ctl.i >= replay.steps.length - 1) ctl.setI(0); ctl.setPlaying(!ctl.playing) }}>
              {ctl.playing ? t('app.replay.pause') : t('app.replay.play')}
            </PrimaryButton>
            <PrimaryButton small variant="ghost" onClick={ctl.next} disabled={ctl.i >= replay.steps.length - 1} aria-label={t('app.replay.next')}>→</PrimaryButton>
          </div>
          <div className="fa-replay-tools">
            <div aria-disabled={bb > 0 ? undefined : 'true'} className="fa-seg-wrap">
              <Segmented name="replay-unit" label={t('app.replay.unit')} value={eff} onChange={pickUnit}
                options={[{ value: 'chips', label: isCash ? t('app.replay.unitCash') : t('app.replay.unitChips') }, { value: 'bb', label: t('app.replay.unitBB') }]} />
            </div>
          </div>
        </div>
        <GlassyCard flat>
          <ReplayLog replay={replay} index={ctl.i} onPick={ctl.setI} fmt={fmt} />
        </GlassyCard>
      </div>
      <SectionHeader>{t('app.replay.summary')}</SectionHeader>
      <GlassyCard>
        <PillLabel tone={result.toLowerCase()}>{t(`app.hand.${result.toLowerCase()}`)}</PillLabel>{' '}
        <span className="fa-num">{t('app.hand.pot', { v: fmt(hand.potAmount) })}</span>
      </GlassyCard>
      {showAi && (<><SectionHeader>{t('app.ai.title')}</SectionHeader><AiCard analysis={hand.aiAnalysis} /></>)}
    </>
  )
}

const handPath = (sessionId, n) => `/app/hands/${encodeURIComponent(sessionId)}/${n}`

function HandNav({ nav, sessionId, t }) {
  const go = (n, via = 'button') => {
    if (n == null) return
    capture('web_hand_nav', { direction: n === nav.prev ? 'prev' : 'next', via })
    markHandVia('nav')
    navigate(handPath(sessionId, n))
  }
  useEffect(() => {
    const on = (e) => {
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '[') go(nav.prev, 'key')
      else if (e.key === ']') go(nav.next, 'key')
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [nav.prev, nav.next, sessionId]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fa-hand-nav">
      <PrimaryButton small variant="ghost" disabled={nav.prev == null} onClick={() => go(nav.prev)} aria-label={t('app.replay.prevHand')} title={`${t('app.replay.prevHand')} [`}>
        ‹ <span className="fa-nav-lbl">{t('app.replay.prevShort')}</span>
      </PrimaryButton>
      {nav.index >= 0 && <span className="fa-hand-of">{t('app.replay.handOf', { n: nav.index + 1, m: nav.total })}</span>}
      <PrimaryButton small variant="ghost" disabled={nav.next == null} onClick={() => go(nav.next)} aria-label={t('app.replay.nextHand')} title={`${t('app.replay.nextHand')} ]`}>
        <span className="fa-nav-lbl">{t('app.replay.nextShort')}</span> ›
      </PrimaryButton>
    </div>
  )
}

export default function HandReplay({ user, tier, sessionId, handNumber }) {
  const t = useAppT()
  const reduce = !!useReducedMotion()
  const sState = useSession(user.uid, tier, sessionId)
  const hState = useHands(sessionId)
  const hand = (hState.data || []).find((h) => Number(h.handNumber) === Number(handNumber))
  const nav = useMemo(() => resolveHandNav(hState.data, handNumber), [hState.data, handNumber])
  const viewedRef = useRef(null)
  const handId = hand ? hand.id : null
  useEffect(() => {
    if (!handId || viewedRef.current === handId) return
    viewedRef.current = handId
    capture('web_hand_replay_viewed', { via: consumeHandVia() })
  }, [handId])
  const loading = { loading: sState.loading || hState.loading, error: sState.error || hState.error }
  // Direction of travel (1 = later hand) for the slide; mutating refs in render is idempotent.
  const prevN = useRef(Number(handNumber)), dir = useRef(1)
  if (Number(handNumber) !== prevN.current) { dir.current = Number(handNumber) > prevN.current ? 1 : -1; prevN.current = Number(handNumber) }
  const variants = {
    enter: (d) => (reduce ? { opacity: 0 } : { opacity: 0, x: 28 * d }),
    show: { opacity: 1, x: 0, transition: { duration: reduce ? 0.12 : 0.25, ease: 'easeOut' } },
    exit: (d) => (reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, x: -28 * d, transition: { duration: 0.14, ease: 'easeIn' } }),
  }
  return (
    <>
      <Link to={`/app/sessions/${encodeURIComponent(sessionId)}`} className="fa-crumb">← {t('app.replay.back')}</Link>
      <div className="fa-hand-head">
        <h1 className="fa-title">{t('app.replay.title', { n: handNumber })}</h1>
        {hand && <HandNav nav={nav} sessionId={sessionId} t={t} />}
      </div>
      <Status state={loading}>
        {!sState.data || !hand
          ? <EmptyState title={t('app.replay.notFound')} />
          : (
            <>
              <div className="fa-export-row">
                <ExportHandButton key={hand.id} hand={hand} session={sState.data} sessionId={sessionId} tier={tier} />
                <Link className="fa-btn ghost small" to={exportLink({ scope: 'hand', sessionId, handNumber })}>{t('app.replay.exportMore')}</Link>
              </div>
              <AnimatePresence mode="wait" initial={false} custom={dir.current}>
                <motion.div key={hand.id} custom={dir.current} variants={variants} initial="enter" animate="show" exit="exit">
                  <ReplayBody hand={hand} tier={tier} session={sState.data} />
                </motion.div>
              </AnimatePresence>
            </>
          )}
      </Status>
    </>
  )
}
