import { useEffect, useMemo, useRef } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { useAppT } from '../strings'
import { AppCard } from './ReplayTableParts'
import { buildLog, rowState, STREET_TONE, ACTION_TONE } from './replayLogModel'

const STREET_KEYS = { preflop: 'app.street.preflop', flop: 'app.street.flop', turn: 'app.street.turn', river: 'app.street.river', showdown: 'app.street.showdown' }

function StreetCards({ cards, reached, reduce }) {
  return (
    <span className="fa-log-cards">
      {cards.map((c, i) => (
        reached
          ? (
            <motion.span key={c} className="fa-log-card" initial={reduce ? false : { rotateY: 90, opacity: 0 }}
              animate={{ rotateY: 0, opacity: 1 }} transition={{ duration: 0.35, delay: reduce ? 0 : i * 0.08, ease: 'easeOut' }}>
              <AppCard card={c} />
            </motion.span>
          )
          : <span key={c} className="fa-log-card fa-log-card-back" aria-hidden="true" />
      ))}
    </span>
  )
}

function Row({ row, state, seat, fmt, onPick, reduce, t, rowRef, order }) {
  const { step, idx } = row
  const light = step.kind !== 'action' || step.action === 'blind'
  const cls = `fa-log-row fa-${state}${light ? ' fa-light' : ''}${seat && seat.isHero ? ' fa-hero' : ''}`
  const enter = reduce ? {} : { initial: { x: -8 }, animate: { x: 0 }, transition: { duration: 0.25, delay: Math.min(order * 0.025, 0.4) } }
  return (
    <motion.button ref={rowRef} role="listitem" className={cls} onClick={() => onPick(idx)} aria-current={state === 'active' ? 'step' : undefined} {...enter}>
      {state === 'active' && (
        <motion.span layoutId="fa-row-hl" className="fa-hl" aria-hidden="true" transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }} />
      )}
      <span className="fa-log-dot" aria-hidden="true" />
      {step.kind === 'deal' && <span className="fa-log-txt">{t('app.replay.deal')}</span>}
      {step.kind === 'result' && <span className="fa-log-txt">{t('app.replay.result')}</span>}
      {step.kind === 'action' && (
        <>
          <span className="fa-log-pos">{seat ? seat.position : `P${step.seat}`}</span>
          <span className="fa-log-name">{seat ? (seat.isHero ? t('app.replay.hero') : seat.name) : `P${step.seat}`}</span>
          <span className={`fa-log-chip fa-act-${ACTION_TONE[step.action] || 'check'}`}>{t(`app.action.${step.action}`)}</span>
          {step.put > 0 && <span className="fa-log-amt">{fmt(step.put)}</span>}
        </>
      )}
    </motion.button>
  )
}

export default function ReplayLog({ replay, index, onPick, fmt }) {
  const t = useAppT()
  const reduce = !!useReducedMotion()
  const boxRef = useRef(null)
  const rowRefs = useRef([])
  const groups = useMemo(() => buildLog(replay.steps), [replay])
  const seatOf = useMemo(() => new Map(replay.seats.map((s) => [s.seat, s])), [replay])
  useEffect(() => {
    const box = boxRef.current, row = rowRefs.current[index]
    if (!box || !row) return
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    const bottom = top + row.offsetHeight
    const behavior = reduce ? 'auto' : 'smooth'
    if (top < box.scrollTop + 4) box.scrollTo({ top: Math.max(0, top - 40), behavior })
    else if (bottom > box.scrollTop + box.clientHeight - 4) box.scrollTo({ top: bottom - box.clientHeight + 24, behavior })
  }, [index, reduce])
  let order = 0
  return (
    <motion.div layoutScroll className="fa-actions fa-log" role="list" ref={boxRef} style={{ position: 'relative' }}>
      {groups.map((g, gi) => {
        const reached = index >= g.startIdx
        return (
          <motion.section key={g.street} className={`fa-log-group fa-st-${STREET_TONE[g.street] || 'pre'}${reached ? '' : ' fa-unreached'}`}
            initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: reduce ? 0 : Math.min(gi * 0.06, 0.3) }}>
            <header className="fa-log-head">
              <span className="fa-log-marker" aria-hidden="true" />
              <b>{t(STREET_KEYS[g.street] || 'app.street.preflop')}</b>
              {g.cards.length > 0 && <StreetCards cards={g.cards} reached={reached} reduce={reduce} />}
              {g.street !== 'preflop' && g.potStart > 0 && <span className="fa-log-pot">{t('app.hand.pot', { v: fmt(g.potStart) })}</span>}
            </header>
            <div className="fa-log-rows">
              {g.rows.map((row) => (
                <Row key={row.idx} row={row} order={order++} state={rowState(row.idx, index)} seat={seatOf.get(row.step.seat)} fmt={fmt}
                  onPick={onPick} reduce={reduce} t={t} rowRef={(el) => { rowRefs.current[row.idx] = el }} />
              ))}
            </div>
          </motion.section>
        )
      })}
    </motion.div>
  )
}
