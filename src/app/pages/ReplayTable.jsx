import { useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useAppT } from '../strings'
import { formatAmount } from '../format'
import '../theme/replay.css'
import { metrics, seatBlock, chipSize, placeChip, placeDealer, chipRect } from './replayLayout'
import { ActionPop, AnimatedAmount, AppCard, BetChip, Ring, useBoxSize, useLandscape, useStepDir } from './ReplayTableParts'

// Seat anchors ride the neon rail of the app's table art (public/app-assets/table-neon-*.webp),
// a stadium shape, so positions use a superellipse. Radii are the rail centre-line in % of
// the wrapper; they must match the .fa-felt insets in app.css (portrait vs landscape art).
const RAIL = { land: { rx: 38.7, ry: 32.2 }, port: { rx: 23.9, ry: 38.7 } }
const SQ = 2 / 3 // superellipse exponent 2/n with n = 3

// Avatar is a small circle: shorten the long positions (UTG+1 -> U+1).
const shortPos = (p) => String(p || '').replace('UTG+', 'U+').replace('MP+', 'M+')

const sgn = (v) => (v < 0 ? -1 : 1)

function makePolar(land) {
  const { rx, ry } = land ? RAIL.land : RAIL.port
  return (k, n, f = 1, offsetDeg = 0) => {
    const a = ((90 + (k * 360) / n + offsetDeg) * Math.PI) / 180
    const c = Math.cos(a), s = Math.sin(a)
    return { x: 50 + rx * f * sgn(c) * Math.abs(c) ** SQ, y: 50 + ry * f * sgn(s) * Math.abs(s) ** SQ, cos: c, sin: s }
  }
}

// Seats clockwise by seat number, hero (or lowest seat) at the bottom.
export function layoutSeats(seats) {
  const sorted = [...seats].sort((a, b) => a.seat - b.seat)
  const heroIdx = Math.max(0, sorted.findIndex((s) => s.isHero))
  const rotated = [...sorted.slice(heroIdx), ...sorted.slice(0, heroIdx)]
  return rotated.map((s, k) => ({ ...s, k, n: rotated.length }))
}


// Board card: flop cards stagger, turn/river deal alone. Remounts only when the card changes.
function BoardCard({ card, i, fwd, reduce }) {
  const delay = i < 3 ? i * 0.09 : 0
  return (
    <motion.div initial={fwd ? { opacity: 0, y: reduce ? 0 : -14, scaleX: reduce ? 1 : 0.2 } : false}
      animate={{ opacity: 1, y: 0, scaleX: 1 }} transition={{ duration: reduce ? 0.15 : 0.35, delay: reduce ? 0 : delay, ease: 'easeOut' }}>
      <AppCard card={card} />
    </motion.div>
  )
}

// Hole / showdown cards tuck behind the avatar like the app's online-poker pods.
function SeatCards({ cards, flip, deal, reduce }) {
  return (
    <div className="fa-seat-cards">
      {cards.filter(Boolean).map((c, i) => (
        <span key={c} className={i === 0 ? 'fa-tilt-l' : 'fa-tilt-r'}>
          <motion.span style={{ display: 'block' }}
            initial={deal ? { opacity: 0, y: reduce ? 0 : 14 } : flip ? { opacity: 0, scaleX: reduce ? 1 : 0 } : false}
            animate={{ opacity: 1, y: 0, scaleX: 1 }}
            transition={{ duration: reduce ? 0.15 : 0.35, delay: reduce ? 0 : (deal ? 0.15 : 0.05) + i * 0.1, ease: 'easeOut' }}>
            <AppCard card={c} />
          </motion.span>
        </span>
      ))}
    </div>
  )
}

export default function ReplayTable({ replay, step, hand, isCash, index = 0, fmt: fmtProp }) {
  const t = useAppT()
  const fmt = fmtProp || ((v) => formatAmount(v, isCash))
  const reduce = !!useReducedMotion()
  const dir = useStepDir(index)
  const fwd = dir > 0
  const instant = reduce || dir <= 0
  const wrapRef = useRef(null)
  const { w, h } = useBoxSize(wrapRef)
  const land = useLandscape()
  const polar = makePolar(land)
  const seats = layoutSeats(replay.seats)
  const showdown = (hand.showdownData && (hand.showdownData.playerCards || hand.showdownData)) || {}
  const hero = hand.ourHoleCards || {}
  const isResult = step.kind === 'result'
  const px = (p) => ({ x: ((p.x - 50) * w) / 100, y: ((p.y - 50) * h) / 100 }) // offset from table centre
  const potLabel = t('app.hand.pot', { v: '' }).trim()
  const hasCards = (s) => {
    if (s.isHero) return !!(hero.card1 || hero.card2)
    const sc = isResult ? showdown[s.seat] || showdown[String(s.seat)] : null
    return !!sc
  }
  const m = metrics(w, land)
  // Seat block (avatar + plate + cards) and the chip / dealer offsets that clear it (see replayLayout.js).
  const place = (s, label) => {
    const sp = polar(s.k, s.n, 1)
    const base = px(sp)
    const toCentre = { x: -base.x, y: -base.y }
    const block = seatBlock(m, { cx: sp.cos, hasCards: hasCards(s), isHero: s.isHero })
    const size = chipSize(m, label.length)
    const off = placeChip(m, block, toCentre, size)
    return { sp, base, off, block, toCentre, size, vars: { '--fa-ox': `${off.x.toFixed(1)}px`, '--fa-oy': `${off.y.toFixed(1)}px` } }
  }
  const foldWord = t('app.action.fold')
  const chipLabel = (s) => (step.folded.includes(s.seat) ? foldWord : step.bets[s.seat] > 0 ? fmt(step.bets[s.seat]) : '')
  const foldChips = seats.filter((s) => step.folded.includes(s.seat)).map((s) => {
    const pl = place(s, foldWord)
    return <BetChip key={`${s.seat}:fold`} pos={pl.sp} vars={pl.vars} reduce={reduce} fwd={false} tone="fold" from={{ x: 0, y: 0 }} sweep={{ x: 0, y: 0 }}>{foldWord}</BetChip>
  })
  const chips = seats.filter((s) => step.bets[s.seat] > 0 && !step.folded.includes(s.seat)).map((s) => {
    const pl = place(s, fmt(step.bets[s.seat]))
    return (
      <BetChip key={`${s.seat}:${step.bets[s.seat]}`} pos={pl.sp} vars={pl.vars} reduce={reduce} fwd={fwd}
        from={{ x: -pl.off.x, y: -pl.off.y }} sweep={{ x: -(pl.base.x + pl.off.x), y: -(pl.base.y + pl.off.y) }}>
        {fmt(step.bets[s.seat])}
      </BetChip>
    )
  })
  const winners = isResult && fwd && !reduce ? seats.filter((s) => (step.winners || []).includes(s.seat)) : []
  return (
    <div className="fa-table-wrap" ref={wrapRef} aria-label={t('app.replay.table')}>
      <div className={`fa-felt ${land ? 'fa-land' : 'fa-port'}`}>
        <div className="fa-board">
          {Array.from({ length: 5 }).map((_, i) => (
            step.board[i]
              ? <BoardCard key={`${i}${step.board[i]}`} card={step.board[i]} i={i} fwd={fwd} reduce={reduce} />
              : <span key={i} className="fa-board-slot" />
          ))}
        </div>
        <div className="fa-pot"><AnimatedAmount value={step.pot} fmt={fmt} instant={instant} /></div>
        <div className="fa-pot-label">{potLabel}</div>
      </div>
      <AnimatePresence initial={false} custom={dir}>{[...foldChips, ...chips]}</AnimatePresence>
      {winners.map((s) => {
        const to = px(polar(s.k, s.n, 1))
        return (
          <span key={`win${index}:${s.seat}`} className="fa-bet-pos" style={{ left: '50%', top: '50%' }}>
            <motion.span className="fa-bet" initial={{ x: 0, y: 0, opacity: 1 }} animate={{ x: to.x, y: to.y, opacity: [1, 1, 0] }}
              transition={{ duration: 0.8, delay: 0.5, ease: 'easeInOut' }}>
              {fmt(step.pot / Math.max(1, (step.winners || []).length))}
            </motion.span>
          </span>
        )
      })}
      {seats.map((s) => {
        const p = polar(s.k, s.n)
        const folded = step.folded.includes(s.seat)
        const active = step.seat === s.seat && !isResult
        const won = isResult && (step.winners || []).includes(s.seat)
        const sc = isResult ? showdown[s.seat] || showdown[String(s.seat)] : null
        const cards = s.isHero ? [hero.card1, hero.card2] : sc ? [sc.card1, sc.card2] : []
        const showPop = fwd && step.kind === 'action' && step.seat === s.seat
        return (
          <div key={s.seat}>
            <div className={`fa-seat${s.isHero ? ' fa-is-hero' : ''}${active ? ' fa-is-active' : ''}${folded ? ' fa-is-folded' : ''}${won ? ' fa-is-winner' : ''}`}
              style={{ left: `${p.x}%`, top: `${p.y}%`, '--fa-cx': p.cos.toFixed(3) }}>
              {cards.some(Boolean) && <SeatCards cards={cards} deal={s.isHero} flip={!s.isHero && fwd} reduce={reduce} />}
              <span className="fa-av">
                {active && <Ring kind="act" reduce={reduce} />}
                {won && <Ring key={index} kind="win" reduce={reduce} />}
                {shortPos(s.position)}
              </span>
              {showPop && (
                <ActionPop key={index} reduce={reduce} tone={step.action}>
                  {t(`app.action.${step.action}`)}{step.put > 0 ? ` ${fmt(step.put)}` : ''}
                </ActionPop>
              )}
              <div className="fa-plate">
                <div className="fa-seat-name" title={s.isHero ? undefined : s.name}>{s.isHero ? t('app.replay.hero') : s.name}</div>
                <div className="fa-seat-stack"><AnimatedAmount value={step.stacks[s.seat]} fmt={fmt} instant={instant} /></div>
              </div>
            </div>
            {replay.buttonSeat === s.seat && (() => {
              const pl = place(s, chipLabel(s) || 'x')
              const chipBox = chipLabel(s) ? chipRect(pl.off, pl.size) : null
              const d = placeDealer(m, pl.block, pl.toCentre, chipBox)
              return (
                <span className="fa-dealer" role="img" aria-label={t('app.replay.dealer')}
                  style={{ left: `${p.x}%`, top: `${p.y}%`, '--fa-ox': `${d.x.toFixed(1)}px`, '--fa-oy': `${d.y.toFixed(1)}px` }}>D</span>
              )
            })()}
          </div>
        )
      })}
    </div>
  )
}
