import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { formatAmount } from '../format'

// All motion here is cosmetic: callers render state straight from replay.js
// and these helpers only decorate transitions (transform + opacity only).

// Direction of the last index change: 1 forward, -1 backward, 0 none yet.
// Mutating refs in render is idempotent here (same index -> same result).
export function useStepDir(index) {
  const idx = useRef(index)
  const dir = useRef(0)
  if (index !== idx.current) {
    dir.current = index > idx.current ? 1 : -1
    idx.current = index
  }
  return dir.current
}

// Card face = the app's PlayingCardFace: white, mono rank over suit, red hearts/diamonds.
// Size comes from the --fa-cw custom property so it scales with the table.
export function AppCard({ card, w }) {
  if (!card || card.length < 2) return null
  const rank = card.slice(0, -1), suit = card.slice(-1)
  const red = suit === '\u2665' || suit === '\u2666'
  return (
    <span className={`fa-cardface${red ? ' fa-red' : ''}`} style={w ? { '--fa-cw': w } : undefined} role="img" aria-label={card}>
      <b>{rank}</b><i>{suit}</i>
    </span>
  )
}

export function useLandscape() {
  const q = '(min-width: 600px)'
  const [v, setV] = useState(() => (typeof window === 'undefined' || !window.matchMedia ? true : window.matchMedia(q).matches))
  useEffect(() => {
    if (!window.matchMedia) return undefined
    const m = window.matchMedia(q)
    const on = () => setV(m.matches)
    on(); m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return v
}

export function useBoxSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

// Counts to `value`; always lands exactly on it. `instant` snaps (reverse / reduced motion).
export function AnimatedAmount({ value, isCash, fmt, instant }) {
  const show = fmt || ((v) => formatAmount(v, isCash))
  const mv = useMotionValue(value == null ? 0 : value)
  const text = useTransform(mv, (v) => show(Math.round(v * 100) / 100))
  useEffect(() => {
    if (value == null) return undefined
    if (instant) { mv.set(value); return undefined }
    const c = animate(mv, value, { duration: 0.45, ease: 'easeOut' })
    return () => c.stop()
  }, [value, instant, mv])
  useEffect(() => { if (value != null) mv.set(value) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (value == null) return <>-</>
  return <motion.span>{text}</motion.span>
}

// Bet chip: slides from the seat to its spot, sweeps to the pot centre on exit.
export function BetChip({ pos, vars, from, sweep, fwd, reduce, tone = 'bet', children }) {
  const variants = {
    enter: reduce ? { opacity: 0 } : { x: from.x, y: from.y, opacity: 0, scale: 0.8 },
    show: { x: 0, y: 0, opacity: 1, scale: 1, transition: { duration: reduce ? 0.15 : 0.42, ease: [0.22, 1, 0.36, 1] } },
    out: (dir) => (reduce || dir < 0
      ? { opacity: 0, transition: { duration: reduce ? 0.12 : 0 } }
      : { x: sweep.x, y: sweep.y, opacity: 0, scale: 0.6, transition: { duration: 0.4, ease: 'easeIn' } }),
  }
  return (
    <span className="fa-bet-pos fa-bet-seat" style={{ left: `${pos.x}%`, top: `${pos.y}%`, ...vars }}>
      <motion.span className={`fa-bet fa-bet-${tone}`} variants={variants} initial={fwd ? 'enter' : false} animate="show" exit="out">{children}</motion.span>
    </span>
  )
}

// Transient action label above a seat ("Raise $8"); fades out by itself.
export function ActionPop({ reduce, tone, children }) {
  return (
    <motion.div className={`fa-pop fa-pop-${tone}`} aria-hidden="true"
      initial={{ opacity: 0, y: reduce ? 0 : 6 }}
      animate={{ opacity: [0, 1, 1, 0], y: reduce ? 0 : [6, -2, -2, -8] }}
      transition={{ duration: reduce ? 0.9 : 1.4, times: [0, 0.15, 0.7, 1], ease: 'easeOut' }}>
      {children}
    </motion.div>
  )
}

export function Ring({ kind, reduce }) {
  const win = kind === 'win'
  return (
    <motion.span className={`fa-ring ${win ? 'fa-ring-win' : 'fa-ring-act'}`} aria-hidden="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: reduce ? 1 : win ? [0, 1, 0.75, 1] : [1, 0.5, 1], scale: reduce || !win ? 1 : [1, 1.06, 1] }}
      transition={reduce ? { duration: 0.15 } : win ? { duration: 1.1 } : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }} />
  )
}
