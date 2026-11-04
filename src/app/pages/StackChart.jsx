import { useRef, useState, useEffect, useCallback, useMemo, useId } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { useAppT } from '../strings'
import { formatAmount, formatNet } from '../format'
import { navigate } from '../router'
import { capture, markHandVia } from '../analytics'
import { PlayingCard } from '../../lib/hand/cards'
import '../theme/stackchart.css'

// Plottable points from stackHistory. fold_run and pending are markers (not
// plotted); unknown kinds such as stack_check are plotted when they carry a stack.
export function chartPoints(history) {
  return (Array.isArray(history) ? history : [])
    .filter((e) => e && e.changeType !== 'fold_run' && e.changeType !== 'pending' && typeof e.stackSize === 'number')
    .map((e, i) => ({ x: i, y: e.stackSize, kind: e.changeType, hand: e.handNumber }))
}

// Same link as the app: by hand NUMBER (not list position). Returns
// { position, cards[], hand } or null when the hand doc is unknown.
export function handInfo(hands, number) {
  if (number == null || !Array.isArray(hands)) return null
  const h = hands.find((x) => x && Number(x.handNumber) === Number(number))
  if (!h) return null
  const c = h.ourHoleCards || {}
  return { position: h.heroPositionName || '', cards: [c.card1, c.card2].filter(Boolean), hand: h }
}

// Stack change at point i versus the previous plotted point (null for the first).
export function pointDelta(pts, i) {
  return i > 0 && pts[i] && pts[i - 1] ? pts[i].y - pts[i - 1].y : null
}

const SPRING = { type: 'spring', stiffness: 520, damping: 42, mass: 0.6 }
const W = 600, H = 220, PAD = { l: 8, r: 8, t: 14, b: 22 }

function Tip({ pt, delta, info, isCash, t, reduce, hint }) {
  const tone = delta == null || delta === 0 ? '' : delta > 0 ? 'up' : 'down'
  return (
    <>
      <div className="fa-sc-head">
        <span className="fa-sc-hand">{pt.hand != null ? t('app.chart.hand', { n: pt.hand }) : t('app.chart.start')}</span>
        {info?.position && <span className="fa-sc-pos">{info.position}</span>}
      </div>
      {pt.hand != null && (
        <div className="fa-sc-cards">
          {info && info.cards.length > 0
            ? info.cards.map((c, i) => (
              <motion.span key={`${pt.hand}-${i}`} className="fa-sc-card"
                initial={reduce ? false : { rotateY: 90, opacity: 0, x: -6 }} animate={{ rotateY: 0, opacity: 1, x: 0 }}
                transition={reduce ? { duration: 0 } : { ...SPRING, delay: i * 0.05 }}>
                <PlayingCard card={c} size="normal" />
              </motion.span>))
            : info ? <span className="fa-sc-nocards">{t('app.chart.noCards')}</span>
              : <><span className="fa-sc-back" /><span className="fa-sc-back" /></>}
        </div>
      )}
      <div className="fa-sc-row">
        <span className="fa-sc-stack">{formatAmount(pt.y, isCash)}</span>
        {delta != null && <span className={`fa-sc-delta ${tone}`}>{formatNet(delta, isCash)}</span>}
      </div>
      {hint && <div className="fa-sc-hint">{t('app.chart.open')}</div>}
    </>
  )
}

export default function StackChart({ history, isCash, hands, visibleHands, sessionId }) {
  const t = useAppT()
  const reduce = useReducedMotion()
  const gid = useId().replace(/:/g, '')
  const [hover, setHover] = useState(null)
  const [armed, setArmed] = useState(null)
  const wrapRef = useRef(null)
  const raf = useRef(0)
  const pending = useRef(null)
  const pts = useMemo(() => chartPoints(history), [history])
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const n = pts.length
  const idxAt = useCallback((clientX) => {
    const r = wrapRef.current.getBoundingClientRect()
    const x = ((clientX - r.left) / r.width) * W
    return Math.max(0, Math.min(n - 1, Math.round(((x - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1))))
  }, [n])
  const move = useCallback((e) => {
    pending.current = e.clientX
    if (raf.current) return
    raf.current = requestAnimationFrame(() => {
      raf.current = 0
      if (pending.current != null && wrapRef.current) setHover(idxAt(pending.current))
    })
  }, [idxAt])
  const leave = useCallback(() => { pending.current = null; setHover(null); setArmed(null) }, [])
  const open = (i) => {
    const num = pts[i]?.hand
    if (sessionId != null && num != null && handInfo(visibleHands || hands, num)) { capture('web_stack_chart_hand_clicked'); markHandVia('stack_chart'); navigate(`/app/hands/${encodeURIComponent(sessionId)}/${num}`) }
  }
  const click = (e) => {
    const i = idxAt(e.clientX)
    if (e.pointerType === 'touch' || e.nativeEvent?.pointerType === 'touch') {
      if (armed === i) open(i); else setArmed(i)
    } else open(i)
  }

  if (n < 2) return <p className="fa-muted">{t('app.chart.notEnough')}</p>
  const ys = pts.map((p) => p.y)
  const min = Math.min(...ys), max = Math.max(...ys)
  const span = max - min || 1
  const sx = (i) => PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r)
  const sy = (v) => PAD.t + (1 - (v - min) / span) * (H - PAD.t - PAD.b)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')
  const area = `${line} L${sx(n - 1)},${H - PAD.b} L${sx(0)},${H - PAD.b} Z`
  const up = pts[n - 1].y >= pts[0].y
  const color = up ? 'var(--ds-profit, #5AC95A)' : 'var(--ds-loss, #FF4444)'
  const hp = hover == null ? null : pts[hover]
  const info = hp ? handInfo(hands, hp.hand) : null
  const draw = reduce ? { duration: 0 } : { duration: 0.9, ease: [0.22, 0.61, 0.36, 1] }
  const glide = reduce ? { duration: 0 } : SPRING
  const leftPct = hp ? (sx(hover) / W) * 100 : 0
  const topPct = hp ? (sy(hp.y) / H) * 100 : 0
  const flip = leftPct > 55
  const below = topPct < 45

  return (
    <div className="fa-sc" ref={wrapRef} onPointerMove={move} onPointerDown={move} onPointerLeave={leave} onClick={click}>
      <svg className="fa-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('app.chart.label')}>
        <defs>
          <linearGradient id={`${gid}-a`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.2" /><stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={PAD.l} x2={W - PAD.r} y1={sy(pts[0].y)} y2={sy(pts[0].y)} stroke="rgba(255,255,255,0.12)" strokeDasharray="4 4" />
        <motion.path d={area} fill={`url(#${gid}-a)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: reduce ? 0 : 0.5 }} />
        <motion.path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={draw} />
        <text x={PAD.l} y={10}>{formatAmount(max, isCash)}</text>
        <text x={PAD.l} y={H - 6}>{formatAmount(min, isCash)}</text>
        {hp && (
          <>
            <motion.line y1={PAD.t - 4} y2={H - PAD.b} stroke="rgba(255,255,255,0.35)" strokeWidth="1" strokeDasharray="3 3"
              initial={false} animate={{ x1: sx(hover), x2: sx(hover) }} transition={glide} style={{ pointerEvents: 'none' }} />
            <motion.g initial={false} animate={{ x: sx(hover), y: sy(hp.y) }} transition={glide} style={{ pointerEvents: 'none' }}>
              <circle r="8" fill={color} opacity="0.18" />
              <circle r="4.5" fill={color} stroke="#fff" strokeWidth="1.5" />
            </motion.g>
          </>
        )}
      </svg>
      <AnimatePresence>
        {hp && (
          <motion.div key="tip" className="fa-sc-tip"
            initial={reduce ? false : { opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1, left: `${leftPct}%`, top: `${topPct}%`,
              x: flip ? 'calc(-100% - 14px)' : '14px', y: below ? 12 : 'calc(-100% - 12px)' }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: reduce ? 0 : 0.12 } }}
            transition={reduce ? { duration: 0 } : { ...SPRING, opacity: { duration: 0.15 } }}>
            <Tip pt={hp} delta={pointDelta(pts, hover)} info={info} isCash={isCash} t={t} reduce={reduce}
              hint={armed === hover && !!handInfo(visibleHands || hands, hp.hand) && sessionId != null} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
